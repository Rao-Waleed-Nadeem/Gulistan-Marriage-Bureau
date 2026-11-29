#!/usr/bin/env node

/**
 * Migration Status Inspector — Gulistan Marriage Bureau
 * Strictly read-only inspector listing all migration files, disk validation health,
 * and live schema_migrations history when DATABASE_URL is configured.
 * Never creates tables, indexes, or modifies database state.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMigrationPlan,
  getAppliedMigrations,
  maskDatabaseUrl,
  sanitizeCredentialsFromText,
  validateDatabaseUrl,
  DEFAULT_MIGRATIONS_TABLE
} from './deploy-migrations.js';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

export function getMigrationStatus(baseDir = MIGRATIONS_DIR) {
  if (!fs.existsSync(baseDir)) {
    return { count: 0, migrations: [] };
  }

  const files = fs
    .readdirSync(baseDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const migrations = files.map((filename) => {
    const filePath = path.join(baseDir, filename);
    const stats = fs.statSync(filePath);
    return {
      filename,
      sizeBytes: stats.size,
      updatedAt: stats.mtime.toISOString(),
    };
  });

  return {
    count: migrations.length,
    migrations,
  };
}

export async function runStatusCli() {
  const status = getMigrationStatus();
  console.log('=== Database Migration Status (Read-Only) ===');
  console.log(`Directory: ${MIGRATIONS_DIR}`);
  console.log(`Total Migrations: ${status.count}\n`);

  if (status.count === 0) {
    console.log('No migration files found yet.');
    return;
  }

  const dbUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  let validDbUrl = null;
  if (dbUrl && dbUrl.trim()) {
    try {
      validDbUrl = validateDatabaseUrl(dbUrl);
    } catch (_) {
      validDbUrl = null;
    }
  }

  if (!validDbUrl) {
    console.log('[Mode: Offline Disk Inspection]');
    console.log('| Sequence | Filename | Size (bytes) | Last Modified |');
    console.log('|---|---|---|---|');
    status.migrations.forEach((m) => {
      console.log(`| ${m.filename.slice(0, 5)} | ${m.filename} | ${m.sizeBytes} | ${m.updatedAt} |`);
    });
    return;
  }

  // Strictly read-only live database inspection
  console.log(`[Mode: Live Read-Only Inspection] (${maskDatabaseUrl(validDbUrl)})`);
  const isLocal = validDbUrl.includes('localhost') || validDbUrl.includes('127.0.0.1');
  const client = new pg.Client({
    connectionString: validDbUrl,
    ssl: isLocal ? false : { rejectUnauthorized: false }
  });

  try {
    await client.connect();
    const appliedRows = await getAppliedMigrations(client, DEFAULT_MIGRATIONS_TABLE);
    const plan = getMigrationPlan(appliedRows, MIGRATIONS_DIR);

    console.log(`Applied: ${appliedRows.length} | Pending: ${plan.filter(p => !p.isApplied).length}\n`);
    console.log('| Sequence | Filename | Checksum (prefix) | Status | Applied At |');
    console.log('|---|---|---|---|---|');
    plan.forEach((item) => {
      const dbRow = appliedRows.find(r => r.version === item.version);
      const appliedAt = dbRow?.applied_at ? new Date(dbRow.applied_at).toISOString() : '—';
      console.log(`| ${item.version} | ${item.file} | ${item.checksum.slice(0, 10)}... | ${item.status} | ${appliedAt} |`);
    });
  } catch (err) {
    if (err?.code === 'MIGRATION_HISTORY_MISSING') {
      console.log(`[Status] ${err.message}`);
      console.log(`Applied: 0 | Pending: ${status.count}\n`);
    } else {
      console.warn(`[Warning] Could not inspect live database: ${sanitizeCredentialsFromText(err?.message || String(err), validDbUrl)}`);
    }
    console.log('| Sequence | Filename | Size (bytes) | Last Modified |');
    console.log('|---|---|---|---|');
    status.migrations.forEach((m) => {
      console.log(`| ${m.filename.slice(0, 5)} | ${m.filename} | ${m.sizeBytes} | ${m.updatedAt} |`);
    });
  } finally {
    await client.end().catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runStatusCli().catch(err => {
    console.error('Failed to run migration status:', sanitizeCredentialsFromText(err?.message || String(err)));
    process.exit(1);
  });
}
