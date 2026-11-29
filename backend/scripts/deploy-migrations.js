#!/usr/bin/env node

/**
 * @file deploy-migrations.js
 * @description Production-safe PostgreSQL & Supabase migration runner.
 * Enforces sequential 5-digit validation, duplicate-version and transaction-boundary
 * verification, read-only status/verify inspection, single-transaction atomic DDL +
 * immutable history recording (ON CONFLICT DO NOTHING), SHA-256 verification, and
 * explicit --live / credential gating without credential leakage.
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import pg from 'pg';
import {
  validateMigrationFiles,
  validateTableIdentifier,
  prepareMigrationSqlForTransaction
} from './validate-migrations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const MIGRATIONS_DIR = resolve(__dirname, '../migrations');
export const DEFAULT_MIGRATIONS_TABLE = 'public.schema_migrations';

/**
 * Calculates deterministic SHA-256 checksum for raw migration file content.
 * Normalizes CRLF to LF to ensure consistent hashes across OS environments.
 * @param {string} content
 * @returns {string} 64-char lowercase hex hash
 */
export function calculateMigrationChecksum(content) {
  if (typeof content !== 'string') {
    throw new TypeError('Migration content must be a string');
  }
  const normalized = content.replace(/\r\n/g, '\n').trim();
  return createHash('sha256').update(normalized).digest('hex');
}

/**
 * Masks sensitive passwords in database connection strings (including URL-encoded or
 * special characters) and libpq key-value connection strings for safe logging.
 * @param {string} url
 * @returns {string}
 */
export function maskDatabaseUrl(url) {
  if (!url || typeof url !== 'string') return '';

  // Mask URL credentials using the last '@' before host/port so passwords with '@' are handled safely.
  let masked = url.replace(
    /([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^:/\s]+:)([^/\s]+)(@[^/\s]+)/g,
    '$1****$3'
  );

  // Also mask key=value libpq passwords if present
  masked = masked.replace(/(\bpassword\s*=\s*)([^\s'"]+|'[^']*'|"[^"]*")/gi, '$1****');

  return masked;
}

/**
 * Redacts raw connection URLs or embedded credentials from arbitrary error/log strings.
 * @param {string} text
 * @param {string} [databaseUrl]
 * @returns {string}
 */
export function sanitizeCredentialsFromText(text, databaseUrl) {
  if (typeof text !== 'string') return '';
  let clean = text;
  if (databaseUrl && typeof databaseUrl === 'string') {
    const masked = maskDatabaseUrl(databaseUrl);
    if (masked && databaseUrl !== masked) {
      clean = clean.split(databaseUrl).join(masked);
    }
    const passMatch = databaseUrl.match(/[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^:/\s]+:([^/\s]+)@/);
    if (passMatch && passMatch[1] && passMatch[1].length >= 4) {
      clean = clean.split(passMatch[1]).join('****');
    }
  }
  return maskDatabaseUrl(clean);
}

/**
 * Validates that an explicit non-placeholder PostgreSQL connection URL is provided.
 * @param {string} url
 * @returns {string}
 */
export function validateDatabaseUrl(url) {
  if (!url || typeof url !== 'string' || url.trim().length === 0) {
    throw new Error(
      'INVALID_DATABASE_URL: Missing database connection URL. Configure DATABASE_URL or SUPABASE_DB_URL explicitly.'
    );
  }

  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();

  if (
    lower.includes('placeholder') ||
    lower.includes('your-db-password') ||
    lower.includes('your-project-ref') ||
    lower.includes('[your-password]') ||
    lower.includes('[password]') ||
    lower.includes('<password>')
  ) {
    throw new Error(
      'INVALID_DATABASE_URL: Placeholder database URL detected. Configure real non-placeholder DATABASE_URL or SUPABASE_DB_URL.'
    );
  }

  if (!/^postgres(?:ql)?:\/\//i.test(trimmed)) {
    throw new Error(
      'INVALID_DATABASE_URL: Database URL must use postgres:// or postgresql:// scheme.'
    );
  }

  // Extract host section cleanly after the last '@'
  const afterScheme = trimmed.replace(/^postgres(?:ql)?:\/\//i, '');
  const authorityAndPath = afterScheme.split('/')[0] || '';
  const atIdx = authorityAndPath.lastIndexOf('@');
  const hostPort = atIdx >= 0 ? authorityAndPath.slice(atIdx + 1) : authorityAndPath;
  const hostOnly = hostPort.replace(/:\d+$/, '').trim();

  if (!hostOnly) {
    throw new Error('INVALID_DATABASE_URL: Database URL must include a valid database hostname.');
  }

  return trimmed;
}

/**
 * Discovers, validates, and plans migration execution against applied history.
 * Validates 5-digit filenames, sequential ordering, duplicate versions,
 * transaction boundaries, and unsafe destructive SQL operations.
 * @param {string[]|Array<{version: string, checksum?: string}>} appliedHistory
 * @param {string} [migrationsDir]
 */
export function getMigrationPlan(appliedHistory = [], migrationsDir = MIGRATIONS_DIR) {
  if (!existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const allEntries = readdirSync(migrationsDir);
  const files = allEntries.filter(f => f.endsWith('.sql')).sort();

  const validation = validateMigrationFiles(files, migrationsDir);
  if (!validation.valid) {
    throw new Error(
      `MIGRATION_VALIDATION_FAILED: ${validation.errors.join(' | ')}`
    );
  }

  const appliedVersionSet = new Set();
  const appliedChecksumMap = new Map();

  for (const item of appliedHistory) {
    if (typeof item === 'string') {
      appliedVersionSet.add(item);
    } else if (item && typeof item === 'object' && item.version) {
      appliedVersionSet.add(item.version);
      appliedChecksumMap.set(item.version, item.checksum);
    }
  }

  const plan = [];

  for (const file of files) {
    const version = file.split('_')[0];
    const fullPath = join(migrationsDir, file);
    const content = readFileSync(fullPath, 'utf8');
    const checksum = calculateMigrationChecksum(content);
    const isApplied = appliedVersionSet.has(version);
    const recordedChecksum = appliedChecksumMap.get(version);

    plan.push({
      file,
      version,
      fullPath,
      checksum,
      recordedChecksum,
      isApplied,
      status: isApplied ? 'ALREADY_APPLIED' : 'PENDING'
    });
  }

  return plan;
}

/**
 * Creates the schema_migrations tracking table if it does not already exist.
 * Must ONLY be invoked during explicit live deployment (--live), never during
 * read-only status checks or --verify-only operations.
 * @param {pg.ClientBase|object} client
 * @param {string} [tableName]
 */
export async function ensureMigrationTable(client, tableName = DEFAULT_MIGRATIONS_TABLE) {
  const safeTable = validateTableIdentifier(tableName);
  const query = `
    CREATE TABLE IF NOT EXISTS ${safeTable} (
      version VARCHAR(20) PRIMARY KEY,
      name TEXT NOT NULL,
      checksum VARCHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      execution_time_ms INTEGER NOT NULL DEFAULT 0,
      applied_by TEXT DEFAULT CURRENT_USER
    );
    CREATE INDEX IF NOT EXISTS idx_schema_migrations_applied_at ON ${safeTable}(applied_at);
  `;
  await client.query(query);
}

/**
 * Retrieves all applied migrations in strict READ-ONLY mode.
 * Never creates or modifies the migration history table or indexes.
 * Fails clearly if the migration history table does not exist.
 * @param {pg.ClientBase|object} client
 * @param {string} [tableName]
 * @returns {Promise<Array<{version: string, name: string, checksum: string, applied_at: string, execution_time_ms: number}>>}
 */
export async function getAppliedMigrations(client, tableName = DEFAULT_MIGRATIONS_TABLE) {
  const safeTable = validateTableIdentifier(tableName);

  // Read-only existence probe using PostgreSQL to_regclass()
  const existsResult = await client.query('SELECT to_regclass($1) AS table_oid;', [safeTable]);
  const existsRow = existsResult?.rows?.[0];
  if (
    existsRow &&
    (('table_oid' in existsRow && existsRow.table_oid === null) ||
      ('exists' in existsRow && existsRow.exists === false))
  ) {
    const missingErr = new Error(
      `MIGRATION_HISTORY_MISSING: Migration history table "${safeTable}" does not exist. ` +
      `Read-only inspection and verification cannot initialize schema objects.`
    );
    missingErr.code = 'MIGRATION_HISTORY_MISSING';
    throw missingErr;
  }

  try {
    const result = await client.query(
      `SELECT version, name, checksum, applied_at, execution_time_ms FROM ${safeTable} ORDER BY version ASC;`
    );
    return result?.rows || [];
  } catch (err) {
    if (err?.code === '42P01' || /relation\s+["']?[^"']*["']?\s+does not exist/i.test(err?.message || '')) {
      const missingErr = new Error(
        `MIGRATION_HISTORY_MISSING: Migration history table "${safeTable}" does not exist.`
      );
      missingErr.code = 'MIGRATION_HISTORY_MISSING';
      missingErr.cause = err;
      throw missingErr;
    }
    throw err;
  }
}

/**
 * Validates that every applied migration has a valid recorded SHA-256 checksum
 * matching the immutable disk file, verifies no applied migration file is missing,
 * and rejects out-of-order applied history.
 * @param {Array<object>} plan
 * @param {Map<string, string>|Record<string, string>} appliedChecksumMap
 */
export function verifyChecksums(plan, appliedChecksumMap) {
  const getRecorded = (version, fallback) => {
    if (appliedChecksumMap && typeof appliedChecksumMap.get === 'function') {
      return appliedChecksumMap.has(version) ? appliedChecksumMap.get(version) : fallback;
    }
    if (appliedChecksumMap && Object.prototype.hasOwnProperty.call(appliedChecksumMap, version)) {
      return appliedChecksumMap[version];
    }
    return fallback;
  };

  const getAllAppliedKeys = () => {
    if (appliedChecksumMap && typeof appliedChecksumMap.keys === 'function') {
      return Array.from(appliedChecksumMap.keys());
    }
    if (appliedChecksumMap && typeof appliedChecksumMap === 'object') {
      return Object.keys(appliedChecksumMap);
    }
    return [];
  };

  const planVersions = new Set(plan.map(p => p.version));
  for (const appliedVer of getAllAppliedKeys()) {
    if (!planVersions.has(appliedVer)) {
      throw new Error(
        `MISSING_MIGRATION_FILE: Database records applied migration version ${appliedVer}, ` +
        `but no matching migration file exists on disk.`
      );
    }
  }

  let seenPending = false;
  const verified = [];

  for (const item of plan) {
    if (!item.isApplied) {
      seenPending = true;
      continue;
    }

    if (seenPending) {
      throw new Error(
        `OUT_OF_ORDER_MIGRATION: Migration ${item.version} (${item.file}) is already marked applied ` +
        `while an earlier migration version is still pending.`
      );
    }

    const recordedRaw = getRecorded(item.version, item.recordedChecksum);
    const recorded = typeof recordedRaw === 'string' ? recordedRaw.trim() : '';

    if (!recorded) {
      throw new Error(
        `MISSING_CHECKSUM: Applied migration version ${item.version} (${item.file}) is missing a recorded SHA-256 checksum.`
      );
    }

    if (!/^[a-f0-9]{64}$/i.test(recorded)) {
      throw new Error(
        `INVALID_CHECKSUM: Applied migration version ${item.version} (${item.file}) has invalid SHA-256 checksum "${recorded}".`
      );
    }

    if (recorded.toLowerCase() !== item.checksum.toLowerCase()) {
      throw new Error(
        `Checksum mismatch for migration version ${item.version} (${item.file}). ` +
        `Database recorded: ${recorded}, Disk file computed: ${item.checksum}. ` +
        `Applied migrations must be immutable.`
      );
    }

    verified.push({
      version: item.version,
      file: item.file,
      checksum: item.checksum,
      verified: true
    });
  }

  return verified;
}

/**
 * Executes a single migration file and its history insertion inside ONE PostgreSQL
 * transaction (`BEGIN; ... migration SQL ... INSERT ... ON CONFLICT DO NOTHING ... COMMIT;`).
 * Handles outer transaction wrappers safely without nesting, and rolls back completely
 * if either the SQL body or history insertion/commit fails.
 * @param {pg.ClientBase|object} client
 * @param {object} item
 * @param {string} [tableName]
 */
export async function applySingleMigration(client, item, tableName = DEFAULT_MIGRATIONS_TABLE) {
  const safeTable = validateTableIdentifier(tableName);
  const rawContent = readFileSync(item.fullPath, 'utf8');
  const prepared = prepareMigrationSqlForTransaction(rawContent, item.file);
  const startTime = Date.now();
  let txActive = false;

  try {
    await client.query('BEGIN;');
    txActive = true;

    // 1. Execute migration DDL/DML inside the open transaction
    await client.query(prepared.sql);
    const executionTimeMs = Date.now() - startTime;

    // 2. Insert immutable history record inside the exact same transaction
    const insertResult = await client.query(
      `INSERT INTO ${safeTable} (version, name, checksum, execution_time_ms)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (version) DO NOTHING
       RETURNING version;`,
      [item.version, item.file, item.checksum, executionTimeMs]
    );

    if (typeof insertResult?.rowCount === 'number' && insertResult.rowCount === 0) {
      throw new Error(
        `IMMUTABLE_HISTORY_CONFLICT: History record for migration version ${item.version} (${item.file}) already exists in ${safeTable}. ` +
        `Refusing to overwrite immutable migration history.`
      );
    }

    // 3. Commit DDL/DML + history atomically
    await client.query('COMMIT;');
    txActive = false;

    return {
      version: item.version,
      file: item.file,
      checksum: item.checksum,
      status: 'APPLIED',
      executionTimeMs
    };
  } catch (err) {
    if (txActive) {
      try {
        await client.query('ROLLBACK;');
      } catch (_) {
        // Ignore rollback transport error while surfacing original migration failure
      }
    }
    const safeMsg = sanitizeCredentialsFromText(err?.message || String(err));
    const enhancedError = new Error(
      `Failed to apply migration ${item.version} (${item.file}): ${safeMsg}`
    );
    enhancedError.cause = err;
    throw enhancedError;
  }
}

/**
 * Deploys or verifies migrations with strict production safety guards.
 * Requires explicit `dryRun: true`, `verifyOnly: true`, or `live: true` (when not using an injected test client).
 * Never silently falls back to dry-run when live deployment or verify-only is requested.
 * @param {object} [options]
 * @param {string} [options.databaseUrl]
 * @param {string[]} [options.appliedVersions]
 * @param {boolean} [options.dryRun]
 * @param {boolean} [options.verifyOnly]
 * @param {boolean} [options.live]
 * @param {pg.ClientBase|object} [options.client]
 * @param {string} [options.tableName]
 * @param {string} [options.migrationsDir]
 */
export async function runMigrationDeployment(options = {}) {
  const {
    databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL,
    appliedVersions = [],
    dryRun = false,
    verifyOnly = false,
    live = false,
    client: injectedClient = null,
    tableName = DEFAULT_MIGRATIONS_TABLE,
    migrationsDir = MIGRATIONS_DIR
  } = options;

  const safeTable = validateTableIdentifier(tableName);

  if (live && dryRun) {
    throw new Error('CONFLICTING_OPTIONS: Cannot combine --live and --dry-run flags.');
  }
  if (verifyOnly && dryRun) {
    throw new Error('CONFLICTING_OPTIONS: Cannot combine --verify-only and --dry-run flags.');
  }

  // DRY-RUN / VALIDATION MODE (only when explicitly requested)
  if (dryRun) {
    const plan = getMigrationPlan(appliedVersions, migrationsDir);
    const pending = plan.filter(p => p.status === 'PENDING');
    const applied = plan.filter(p => p.isApplied);

    const report = {
      timestamp: new Date().toISOString(),
      mode: 'DRY_RUN_OR_SIMULATION',
      dryRun: true,
      database: 'in-memory-simulation',
      totalDiscovered: plan.length,
      alreadyApplied: applied.length,
      pendingCount: pending.length,
      appliedInThisRun: [],
      verifiedChecksums: [],
      success: true,
      message: 'Dry-run migration plan validated successfully. No live database connection was opened and no schema changes were executed.'
    };

    for (const item of pending) {
      report.appliedInThisRun.push({
        version: item.version,
        file: item.file,
        checksum: item.checksum,
        status: 'SIMULATED_SUCCESS',
        executionTimeMs: 0
      });
    }

    return report;
  }

  // LIVE EXECUTION OR READ-ONLY VERIFICATION MODE
  if (!verifyOnly && !live && !injectedClient) {
    throw new Error(
      'EXPLICIT_LIVE_FLAG_REQUIRED: Live migration deployment requires explicit --live (or { live: true }). ' +
      'Pass --dry-run for offline validation or --verify-only for read-only verification.'
    );
  }

  let validatedUrl = null;
  if (!injectedClient) {
    validatedUrl = validateDatabaseUrl(databaseUrl);
  }

  let client = injectedClient;
  let ownClient = false;

  if (!client) {
    const isLocalhost = validatedUrl.includes('localhost') || validatedUrl.includes('127.0.0.1');
    const sslConfig = isLocalhost ? false : { rejectUnauthorized: false };

    client = new pg.Client({
      connectionString: validatedUrl,
      ssl: sslConfig
    });
    await client.connect();
    ownClient = true;
  }

  try {
    // Only create schema_migrations when explicitly applying migrations (never during verify-only)
    if (!verifyOnly) {
      await ensureMigrationTable(client, safeTable);
    }

    // Read-only fetch of applied migrations (fails cleanly in verify-only if table doesn't exist)
    const appliedDbRows = await getAppliedMigrations(client, safeTable);
    const appliedChecksumMap = new Map();
    for (const row of appliedDbRows) {
      if (appliedChecksumMap.has(row.version)) {
        throw new Error(
          `DUPLICATE_HISTORY_RECORD: Migration version ${row.version} appears multiple times in ${safeTable}.`
        );
      }
      appliedChecksumMap.set(row.version, row.checksum);
    }

    // Discover & validate local files and build plan
    const plan = getMigrationPlan(appliedDbRows, migrationsDir);

    // Verify checksums and applied ordering before running anything
    const verifiedChecksums = verifyChecksums(plan, appliedChecksumMap);

    const pending = plan.filter(p => p.status === 'PENDING');
    const appliedInThisRun = [];

    if (!verifyOnly) {
      for (const item of pending) {
        const result = await applySingleMigration(client, item, safeTable);
        appliedInThisRun.push(result);
      }
    }

    return {
      timestamp: new Date().toISOString(),
      mode: 'LIVE_DATABASE_EXECUTION',
      readOnly: Boolean(verifyOnly),
      verifyOnly: Boolean(verifyOnly),
      dryRun: false,
      database: validatedUrl ? maskDatabaseUrl(validatedUrl) : 'injected-client',
      totalDiscovered: plan.length,
      alreadyApplied: appliedDbRows.length,
      pendingCount: pending.length,
      appliedInThisRun,
      verifiedChecksums,
      success: true,
      message: verifyOnly
        ? `Checksum verification complete (read-only). All ${verifiedChecksums.length} applied migrations match disk files (${pending.length} pending).`
        : `Successfully applied ${appliedInThisRun.length} migration(s) to live database.`
    };
  } catch (err) {
    if (err && typeof err.message === 'string') {
      err.message = sanitizeCredentialsFromText(err.message, validatedUrl);
    }
    throw err;
  } finally {
    if (ownClient && client) {
      await client.end().catch(() => {});
    }
  }
}

// CLI Execution (supports invocation from repo root or backend directory)
if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  const isDryRun = process.argv.includes('--dry-run');
  const isVerifyOnly = process.argv.includes('--verify-only');
  const isLive = process.argv.includes('--live');
  const urlArg = process.argv.find(a => a.startsWith('--url='));
  const customUrl = urlArg ? urlArg.slice('--url='.length) : undefined;
  const dbUrl = customUrl || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;

  if (!isDryRun && !isVerifyOnly && !isLive) {
    console.error(
      'ERROR: Execution mode flag required. Specify --dry-run (offline validation), ' +
      '--verify-only (read-only DB check), or --live (apply pending migrations).'
    );
    process.exit(1);
  }

  if (isLive && isDryRun) {
    console.error('ERROR: Cannot combine --live and --dry-run.');
    process.exit(1);
  }

  if (isVerifyOnly && isDryRun) {
    console.error('ERROR: Cannot combine --verify-only and --dry-run.');
    process.exit(1);
  }

  console.log('=== Gulistan Migration Deployment Runner ===');
  if (isDryRun) {
    console.log('[Mode: --dry-run] Validating local migration files without opening database connections.');
  } else if (isVerifyOnly) {
    console.log('[Mode: --verify-only] Performing strictly read-only checksum and history verification.');
  } else if (isLive) {
    console.log('[Mode: --live] Executing transactional live migration deployment.');
  }

  runMigrationDeployment({
    databaseUrl: dbUrl,
    dryRun: isDryRun,
    verifyOnly: isVerifyOnly,
    live: isLive
  }).then(report => {
    console.log(JSON.stringify(report, null, 2));
    console.log('=== Migration Operation Complete ===');
  }).catch(err => {
    const safeMessage = sanitizeCredentialsFromText(err?.message || String(err), dbUrl);
    console.error('Migration operation failed:', safeMessage);
    process.exit(1);
  });
}
