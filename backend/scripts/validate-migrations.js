#!/usr/bin/env node

/**
 * Migration Validator — Gulistan Marriage Bureau
 * Validates migration file naming, sequential order, duplicate versions,
 * PostgreSQL transaction boundaries, and unsafe destructive SQL operations.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

const VALID_IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)?$/;
const MIGRATION_FILENAME_RE = /^(\d{5})_([a-z0-9_]+)\.sql$/;

/**
 * @typedef {Object} MigrationValidationResult
 * @property {boolean} valid
 * @property {number} totalFiles
 * @property {string[]} errors
 * @property {string[]} warnings
 * @property {string[]} files
 */

/**
 * Validates that a SQL table identifier is safe to interpolate into DDL/queries.
 * @param {string} tableName
 * @returns {string}
 */
export function validateTableIdentifier(tableName) {
  if (typeof tableName !== 'string' || !VALID_IDENTIFIER_RE.test(tableName.trim())) {
    throw new Error(`Invalid SQL table identifier: "${tableName}"`);
  }
  return tableName.trim();
}

/**
 * Lexically scans PostgreSQL SQL into top-level statements separated by top-level `;`,
 * tracking comments (-- and nested /* * /), quoted strings/identifiers, and dollar-quoted blocks ($tag$...$tag$).
 * @param {string} sqlInput
 */
export function scanTopLevelSqlStatements(sqlInput) {
  const sql = typeof sqlInput === 'string' ? sqlInput.replace(/^\uFEFF/, '') : '';
  const statements = [];
  const doBlocks = [];

  let stmtStart = 0;
  let topLevelBuf = '';
  let execTopLevelStart = -1;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    // 1. Line comment: -- ... \n
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < sql.length && sql[i] !== '\n') {
        i++;
      }
      topLevelBuf += ' ';
      continue;
    }

    // 2. Block comment (supports PostgreSQL nesting): /* ... */
    if (ch === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      if (depth > 0) {
        return { validSyntax: false, error: 'Unterminated block comment (/* ... */)', statements: [], doBlocks: [] };
      }
      topLevelBuf += ' ';
      continue;
    }

    // 3. Escape-aware single-quoted literal: E'...' or '...'
    if (ch === "'" || ((ch === 'e' || ch === 'E') && next === "'")) {
      const isEscaped = (ch === 'e' || ch === 'E');
      if (execTopLevelStart === -1) execTopLevelStart = i;
      i += isEscaped ? 2 : 1;
      let closed = false;
      while (i < sql.length) {
        if (isEscaped && sql[i] === '\\') {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return { validSyntax: false, error: 'Unterminated single-quoted string literal', statements: [], doBlocks: [] };
      }
      topLevelBuf += " '' ";
      continue;
    }

    // 4. Double-quoted identifier: "..."
    if (ch === '"') {
      if (execTopLevelStart === -1) execTopLevelStart = i;
      const identStart = i;
      i++;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) {
        return { validSyntax: false, error: 'Unterminated double-quoted identifier', statements: [], doBlocks: [] };
      }
      topLevelBuf += sql.slice(identStart, i);
      continue;
    }

    // 5. Dollar-quoted block: $tag$ ... $tag$
    if (ch === '$') {
      const tagMatch = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (tagMatch) {
        const delimiter = tagMatch[0];
        if (execTopLevelStart === -1) execTopLevelStart = i;
        const beforeBlock = topLevelBuf.trim().toUpperCase();
        const isDoBlock = /\bDO(?:\s+LANGUAGE\s+[A-Z0-9_]+)?$/.test(beforeBlock);

        i += delimiter.length;
        const bodyStart = i;
        const endIdx = sql.indexOf(delimiter, i);
        if (endIdx === -1) {
          return { validSyntax: false, error: `Unterminated dollar-quoted block (${delimiter})`, statements: [], doBlocks: [] };
        }
        const body = sql.slice(bodyStart, endIdx);
        if (isDoBlock) {
          doBlocks.push(body);
        }
        i = endIdx + delimiter.length;
        topLevelBuf += ' $__DOLLAR_BLOCK__$ ';
        continue;
      }
    }

    // 6. Top-level statement terminator ';'
    if (ch === ';') {
      const normalized = topLevelBuf.replace(/\s+/g, ' ').trim();
      if (normalized.length > 0) {
        statements.push({
          normalized,
          upper: normalized.toUpperCase(),
          startOffset: execTopLevelStart === -1 ? stmtStart : execTopLevelStart,
          endOffset: i,
          semicolonOffset: i,
          rawSlice: sql.slice(stmtStart, i + 1)
        });
      }
      i++;
      stmtStart = i;
      topLevelBuf = '';
      execTopLevelStart = -1;
      continue;
    }

    if (!/\s/.test(ch) && execTopLevelStart === -1) {
      execTopLevelStart = i;
    }
    topLevelBuf += ch;
    i++;
  }

  const trailing = topLevelBuf.replace(/\s+/g, ' ').trim();
  if (trailing.length > 0) {
    statements.push({
      normalized: trailing,
      upper: trailing.toUpperCase(),
      startOffset: execTopLevelStart === -1 ? stmtStart : execTopLevelStart,
      endOffset: sql.length,
      semicolonOffset: sql.length,
      rawSlice: sql.slice(stmtStart)
    });
  }

  return { validSyntax: true, error: null, statements, doBlocks, normalizedSql: sql };
}

function classifyTxStatement(upperText) {
  if (/^(?:BEGIN(?:\s+(?:WORK|TRANSACTION))?(?:\s+(?:ISOLATION\s+LEVEL\s+[^;]+|READ\s+(?:ONLY|WRITE)|(?:NOT\s+)?DEFERRABLE))*|START\s+TRANSACTION(?:\s+.*)?)$/.test(upperText)) {
    return 'TX_BEGIN';
  }
  if (/^(?:COMMIT|END)(?:\s+(?:WORK|TRANSACTION))?$/.test(upperText)) {
    return 'TX_COMMIT';
  }
  if (/^(?:ROLLBACK|ABORT)(?:\s+(?:WORK|TRANSACTION))?$/.test(upperText)) {
    return 'TX_ROLLBACK';
  }
  return 'DDL_DML';
}

function detectDestructiveStatements(statements, doBlocks) {
  const issues = [];
  const checkTopLevel = (upperText) => {
    if (/\bDROP\s+DATABASE\b/.test(upperText)) {
      issues.push('Destructive statement "DROP DATABASE" is forbidden.');
    }
    if (/\bDROP\s+SCHEMA\b/.test(upperText)) {
      issues.push('Destructive statement "DROP SCHEMA" is forbidden in production migrations.');
    }
    if (/\bDROP\s+TABLE\b/.test(upperText)) {
      issues.push('Destructive statement "DROP TABLE" is forbidden in production migrations.');
    }
    if (/\bTRUNCATE\b/.test(upperText)) {
      issues.push('Destructive statement "TRUNCATE" is forbidden in production migrations.');
    }
    if (/\bDISABLE\s+ROW\s+LEVEL\s+SECURITY\b/.test(upperText)) {
      issues.push('Unsafe operation "DISABLE ROW LEVEL SECURITY" is forbidden.');
    }
    if (/^DELETE\s+FROM\b/.test(upperText) && !/\bWHERE\b/.test(upperText)) {
      issues.push('Unguarded destructive "DELETE FROM" without WHERE clause is forbidden.');
    }
    if (/\bALTER\s+TABLE\b/.test(upperText)) {
      const cleaned = upperText
        .replace(/\bALTER\s+(?:COLUMN\s+)?(?:"[^"]+"|[A-Z_][A-Z0-9_]*)\s+DROP\s+(?:DEFAULT|NOT\s+NULL)\b/g, '')
        .replace(/\bDROP\s+(?:CONSTRAINT|POLICY|TRIGGER)(?:\s+IF\s+EXISTS)?\s+(?:"[^"]+"|[A-Z_][A-Z0-9_]*)\b/g, '');
      if (/\bDROP\s+COLUMN\b/.test(cleaned) || /\bDROP\s+(?!CONSTRAINT\b|POLICY\b|TRIGGER\b)[A-Z_"]/.test(cleaned)) {
        issues.push('Destructive column drop ("ALTER TABLE ... DROP COLUMN") is forbidden without explicit data migration.');
      }
    }
  };

  for (const stmt of statements) {
    checkTopLevel(stmt.upper);
  }

  for (const block of doBlocks) {
    const innerScan = scanTopLevelSqlStatements(block);
    if (innerScan.validSyntax) {
      for (const innerStmt of innerScan.statements) {
        if (/\b(DROP\s+DATABASE|DROP\s+SCHEMA|DROP\s+TABLE|TRUNCATE|DISABLE\s+ROW\s+LEVEL\s+SECURITY)\b/.test(innerStmt.upper)) {
          issues.push('Destructive DDL inside DO block is forbidden in production migrations.');
        }
      }
    }
  }

  return issues;
}

/**
 * Inspects a migration's SQL structure, transaction boundaries, and safety invariants,
 * and derives an inner SQL string safe for single-transaction runner execution.
 * @param {string} sqlInput
 * @param {string} [filename]
 */
export function analyzeMigrationSql(sqlInput, filename = 'migration.sql') {
  const scan = scanTopLevelSqlStatements(sqlInput);
  const errors = [];
  const warnings = [];

  if (!scan.validSyntax) {
    errors.push(`Syntax error in "${filename}": ${scan.error}`);
    return { valid: false, errors, warnings, hasOuterTransaction: false, isEmpty: true, innerSql: '' };
  }

  const classified = scan.statements.map((stmt) => ({
    ...stmt,
    kind: classifyTxStatement(stmt.upper)
  }));

  const bodyStatements = classified.filter((s) => s.kind === 'DDL_DML');
  if (bodyStatements.length === 0) {
    errors.push(`Migration "${filename}" contains no executable SQL statements.`);
  }

  const beginIndices = [];
  const commitIndices = [];
  const rollbackIndices = [];

  classified.forEach((stmt, idx) => {
    if (stmt.kind === 'TX_BEGIN') beginIndices.push(idx);
    if (stmt.kind === 'TX_COMMIT') commitIndices.push(idx);
    if (stmt.kind === 'TX_ROLLBACK') rollbackIndices.push(idx);
  });

  if (rollbackIndices.length > 0) {
    errors.push(`Invalid transaction control in "${filename}": top-level ROLLBACK/ABORT is not permitted.`);
  }

  // Detect non-transactional PostgreSQL commands
  for (const stmt of bodyStatements) {
    if (/\b(?:CREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY|DROP\s+INDEX\s+CONCURRENTLY|REINDEX\b[^;]*\bCONCURRENTLY|VACUUM\b|ALTER\s+SYSTEM\b)/.test(stmt.upper)) {
      errors.push(`Non-transactional statement in "${filename}" cannot execute inside an atomic transaction block.`);
    }
  }

  let hasOuterTransaction = false;
  let innerSql = scan.normalizedSql;

  if (beginIndices.length > 1 || commitIndices.length > 1) {
    errors.push(`Invalid transaction boundaries in "${filename}": multiple BEGIN/COMMIT blocks cannot execute atomically inside one PostgreSQL transaction.`);
  } else if (beginIndices.length !== commitIndices.length) {
    errors.push(`Unbalanced transaction wrapper in "${filename}": found ${beginIndices.length} BEGIN and ${commitIndices.length} COMMIT statements.`);
  } else if (beginIndices.length === 1 && commitIndices.length === 1) {
    const bIdx = beginIndices[0];
    const cIdx = commitIndices[0];
    if (bIdx !== 0 || cIdx !== classified.length - 1 || cIdx <= bIdx) {
      errors.push(`Invalid transaction boundaries in "${filename}": BEGIN must be the first statement and COMMIT must be the final statement.`);
    } else {
      hasOuterTransaction = true;
      const beginStmt = classified[bIdx];
      const commitStmt = classified[cIdx];
      // Slice out only the outer top-level BEGIN; and COMMIT; tokens while keeping all internal blocks intact
      const afterBegin = scan.normalizedSql.slice(0, beginStmt.startOffset) +
        scan.normalizedSql.slice(Math.min(beginStmt.semicolonOffset + 1, commitStmt.startOffset), commitStmt.startOffset) +
        scan.normalizedSql.slice(Math.min(commitStmt.semicolonOffset + 1, scan.normalizedSql.length));
      innerSql = afterBegin.trim();
    }
  } else {
    errors.push(`Missing transaction wrapper in "${filename}": migration must be wrapped in BEGIN; ... COMMIT;.`);
  }

  const destructiveIssues = detectDestructiveStatements(bodyStatements, scan.doBlocks);
  for (const issue of destructiveIssues) {
    errors.push(`${issue} (File: "${filename}")`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    hasOuterTransaction,
    isEmpty: bodyStatements.length === 0,
    innerSql
  };
}

/**
 * Prepares migration SQL for single-transaction execution (stripping balanced outer BEGIN/COMMIT
 * if present so the runner owns the enclosing transaction covering SQL + history insert).
 * Rejects unbalanced, nested, or multiple transaction blocks and unsafe SQL.
 * @param {string} sqlInput
 * @param {string} [filename]
 * @returns {{ sql: string, hadOuterTransaction: boolean }}
 */
export function prepareMigrationSqlForTransaction(sqlInput, filename = 'migration.sql') {
  const scan = scanTopLevelSqlStatements(sqlInput);
  if (!scan.validSyntax) {
    throw new Error(`Invalid SQL syntax in "${filename}": ${scan.error}`);
  }

  const classified = scan.statements.map((stmt) => ({
    ...stmt,
    kind: classifyTxStatement(stmt.upper)
  }));

  const bodyStatements = classified.filter((s) => s.kind === 'DDL_DML');
  if (bodyStatements.length === 0) {
    throw new Error(`Migration "${filename}" contains no executable SQL statements.`);
  }

  const beginIndices = [];
  const commitIndices = [];
  const rollbackIndices = [];

  classified.forEach((stmt, idx) => {
    if (stmt.kind === 'TX_BEGIN') beginIndices.push(idx);
    if (stmt.kind === 'TX_COMMIT') commitIndices.push(idx);
    if (stmt.kind === 'TX_ROLLBACK') rollbackIndices.push(idx);
  });

  if (rollbackIndices.length > 0) {
    throw new Error(`Invalid transaction control in "${filename}": top-level ROLLBACK/ABORT is not permitted.`);
  }
  if (beginIndices.length > 1 || commitIndices.length > 1) {
    throw new Error(`Multiple top-level BEGIN/COMMIT blocks detected in "${filename}". PostgreSQL does not support nested transactions.`);
  }
  if (beginIndices.length !== commitIndices.length) {
    throw new Error(`Unbalanced transaction wrapper in "${filename}": BEGIN count (${beginIndices.length}) does not match COMMIT count (${commitIndices.length}).`);
  }

  for (const stmt of bodyStatements) {
    if (/\b(?:CREATE\s+(?:UNIQUE\s+)?INDEX\s+CONCURRENTLY|DROP\s+INDEX\s+CONCURRENTLY|REINDEX\b[^;]*\bCONCURRENTLY|VACUUM\b|ALTER\s+SYSTEM\b)/.test(stmt.upper)) {
      throw new Error(`Non-transactional statement in "${filename}" cannot execute inside an atomic transaction.`);
    }
  }

  const destructiveIssues = detectDestructiveStatements(bodyStatements, scan.doBlocks);
  if (destructiveIssues.length > 0) {
    throw new Error(`Unsafe destructive operation rejected in "${filename}": ${destructiveIssues.join(' ')}`);
  }

  if (beginIndices.length === 1 && commitIndices.length === 1) {
    const bIdx = beginIndices[0];
    const cIdx = commitIndices[0];
    if (bIdx !== 0 || cIdx !== classified.length - 1 || cIdx <= bIdx) {
      throw new Error(`Invalid transaction wrapper positions in "${filename}": outer BEGIN/COMMIT must enclose the entire migration.`);
    }
    const beginStmt = classified[bIdx];
    const commitStmt = classified[cIdx];
    const strippedSql = (
      scan.normalizedSql.slice(0, beginStmt.startOffset) +
      scan.normalizedSql.slice(Math.min(beginStmt.semicolonOffset + 1, commitStmt.startOffset), commitStmt.startOffset) +
      scan.normalizedSql.slice(Math.min(commitStmt.semicolonOffset + 1, scan.normalizedSql.length))
    ).trim();

    return { sql: strippedSql, hadOuterTransaction: true };
  }

  return { sql: scan.normalizedSql.trim(), hadOuterTransaction: false };
}

/**
 * Validates a list of SQL migration files for naming, sequence ordering, duplicates,
 * transaction boundaries, and unsafe destructive operations.
 * @param {string[]} fileList Array of filenames to validate
 * @param {string} [baseDir] Base directory containing migration files
 * @returns {MigrationValidationResult}
 */
export function validateMigrationFiles(fileList, baseDir = MIGRATIONS_DIR) {
  const errors = [];
  const warnings = [];
  const rawSqlFiles = fileList.filter((f) => typeof f === 'string' && f.endsWith('.sql'));

  if (rawSqlFiles.length === 0) {
    return {
      valid: true,
      totalFiles: 0,
      errors: [],
      warnings: ['No SQL migration files found in migrations directory.'],
      files: [],
    };
  }

  const sqlFiles = [...rawSqlFiles].sort();
  const versionToFiles = new Map();
  const validEntries = [];

  for (const filename of sqlFiles) {
    const match = filename.match(MIGRATION_FILENAME_RE);
    if (!match) {
      errors.push(`Invalid filename "${filename}". Expected format: NNNNN_description.sql (e.g. 00001_initial_schema.sql)`);
      continue;
    }

    const version = match[1];
    const fileIndex = parseInt(version, 10);
    if (fileIndex < 1) {
      errors.push(`Invalid migration number "${version}" in "${filename}". Sequential numbering must start at 00001.`);
      continue;
    }

    if (!versionToFiles.has(version)) {
      versionToFiles.set(version, []);
    }
    versionToFiles.get(version).push(filename);
    validEntries.push({ filename, version, fileIndex });
  }

  // Explicit duplicate version check
  for (const [version, matchedFiles] of versionToFiles.entries()) {
    if (matchedFiles.length > 1) {
      errors.push(`Duplicate migration version "${version}" detected across files: ${matchedFiles.join(', ')}.`);
    }
  }

  // Strict sequential order & gap check across unique sorted entries
  let expectedIndex = 1;
  const seenVersions = new Set();
  for (const entry of validEntries) {
    if (seenVersions.has(entry.version)) {
      continue;
    }
    seenVersions.add(entry.version);
    if (entry.fileIndex !== expectedIndex) {
      errors.push(`Sequence gap detected for "${entry.filename}". Expected prefix: ${String(expectedIndex).padStart(5, '0')}, found: ${entry.version}`);
      expectedIndex = entry.fileIndex + 1;
    } else {
      expectedIndex++;
    }
  }

  // Content validation (transaction boundaries + destructive checks) when files exist on disk
  for (const filename of sqlFiles) {
    const filePath = path.join(baseDir, filename);
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      const analysis = analyzeMigrationSql(content, filename);
      errors.push(...analysis.errors);
      warnings.push(...analysis.warnings);
    }
  }

  return {
    valid: errors.length === 0,
    totalFiles: sqlFiles.length,
    errors,
    warnings,
    files: sqlFiles,
  };
}

/**
 * CLI execution entrypoint
 */
export function runCli() {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    console.error(`Migrations directory does not exist at: ${MIGRATIONS_DIR}`);
    process.exit(1);
  }

  const allEntries = fs.readdirSync(MIGRATIONS_DIR);
  const result = validateMigrationFiles(allEntries, MIGRATIONS_DIR);

  console.log('--- Migration Validation Report ---');
  console.log(`Directory: ${MIGRATIONS_DIR}`);
  console.log(`SQL files inspected: ${result.totalFiles}`);

  if (result.warnings.length > 0) {
    console.log('\n[Warnings]:');
    result.warnings.forEach((w) => console.warn(`  ⚠️  ${w}`));
  }

  if (!result.valid) {
    console.error('\n[Validation Errors]:');
    result.errors.forEach((e) => console.error(`  ❌ ${e}`));
    console.error('\nValidation FAILED.');
    process.exit(1);
  }

  console.log('\n✅ Validation PASSED.');
  process.exit(0);
}

// Run CLI when invoked directly from any working directory
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli();
}
