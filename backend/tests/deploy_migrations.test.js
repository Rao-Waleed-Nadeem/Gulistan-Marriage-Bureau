/**
 * @file deploy_migrations.test.js
 * @description Comprehensive unit, contract, and mock-integration tests for
 * the PostgreSQL migration runner and schema_migrations tracking (T-031).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  calculateMigrationChecksum,
  maskDatabaseUrl,
  sanitizeCredentialsFromText,
  validateDatabaseUrl,
  getMigrationPlan,
  ensureMigrationTable,
  getAppliedMigrations,
  verifyChecksums,
  applySingleMigration,
  runMigrationDeployment
} from '../scripts/deploy-migrations.js';
import {
  validateMigrationFiles,
  analyzeMigrationSql,
  prepareMigrationSqlForTransaction
} from '../scripts/validate-migrations.js';

test('Deploy Migrations: calculateMigrationChecksum handles CRLF and LF identically', () => {
  const unixSql = 'CREATE TABLE test (\n  id serial primary key\n);\n';
  const windowsSql = 'CREATE TABLE test (\r\n  id serial primary key\r\n);\r\n';

  const hashUnix = calculateMigrationChecksum(unixSql);
  const hashWindows = calculateMigrationChecksum(windowsSql);

  assert.equal(hashUnix, hashWindows, 'Hash must be identical across LF and CRLF');
  assert.equal(hashUnix.length, 64);
  assert.match(hashUnix, /^[a-f0-9]{64}$/);
});

test('Deploy Migrations: maskDatabaseUrl conceals passwords safely', () => {
  assert.equal(
    maskDatabaseUrl('postgres://postgres:mySecretPass123@db.supabase.co:5432/postgres'),
    'postgres://postgres:****@db.supabase.co:5432/postgres'
  );
  assert.equal(
    maskDatabaseUrl('postgresql://admin:superSecret@localhost:5432/testdb'),
    'postgresql://admin:****@localhost:5432/testdb'
  );
  assert.equal(maskDatabaseUrl(''), '');
  assert.equal(maskDatabaseUrl('in-memory-simulation'), 'in-memory-simulation');
});

test('Deploy Migrations: getMigrationPlan discovers all migrations in sequence with status', () => {
  const plan = getMigrationPlan([]);

  assert.ok(plan.length >= 4, 'Must discover sequential migrations');
  assert.equal(plan[0].version, '00001');
  assert.equal(plan[1].version, '00002');
  assert.equal(plan[2].version, '00003');
  assert.equal(plan[3].version, '00004');

  for (const item of plan) {
    assert.equal(item.status, 'PENDING');
    assert.equal(item.isApplied, false);
    assert.equal(item.checksum.length, 64);
  }

  // When partially applied
  const partialPlan = getMigrationPlan([
    { version: '00001', checksum: plan[0].checksum },
    { version: '00002', checksum: plan[1].checksum }
  ]);

  assert.equal(partialPlan[0].status, 'ALREADY_APPLIED');
  assert.equal(partialPlan[1].status, 'ALREADY_APPLIED');
  assert.equal(partialPlan[2].status, 'PENDING');
  assert.equal(partialPlan[3].status, 'PENDING');
});

test('Deploy Migrations: verifyChecksums detects tampering of applied migrations', () => {
  const plan = getMigrationPlan([]);
  const validChecksumMap = new Map();
  validChecksumMap.set('00001', plan[0].checksum);
  validChecksumMap.set('00002', plan[1].checksum);

  const appliedPlan = plan.map((p, idx) => ({
    ...p,
    isApplied: idx < 2
  }));

  // Valid verification
  const verified = verifyChecksums(appliedPlan, validChecksumMap);
  assert.equal(verified.length, 2);
  assert.equal(verified[0].verified, true);

  // Tampered verification: recorded checksum does not match disk checksum
  const tamperedMap = new Map();
  tamperedMap.set('00001', '0000000000000000000000000000000000000000000000000000000000000000'); // altered

  assert.throws(() => {
    verifyChecksums(appliedPlan, tamperedMap);
  }, /Checksum mismatch for migration version 00001/);
});

test('Deploy Migrations: ensureMigrationTable issues CREATE TABLE IF NOT EXISTS for schema_migrations', async () => {
  const executedQueries = [];
  const mockClient = {
    async query(sql) {
      executedQueries.push(sql);
      return { rows: [] };
    }
  };

  await ensureMigrationTable(mockClient);

  assert.equal(executedQueries.length, 1);
  assert.ok(executedQueries[0].includes('CREATE TABLE IF NOT EXISTS public.schema_migrations'));
  assert.ok(executedQueries[0].includes('version VARCHAR(20) PRIMARY KEY'));
  assert.ok(executedQueries[0].includes('checksum VARCHAR(64) NOT NULL'));
  assert.ok(executedQueries[0].includes('applied_at TIMESTAMPTZ'));
  assert.ok(executedQueries[0].includes('execution_time_ms INTEGER'));
});

test('Deploy Migrations: getAppliedMigrations queries schema_migrations in ascending order', async () => {
  const mockRows = [
    { version: '00001', name: '00001_initial_schema_baseline.sql', checksum: 'hash1', applied_at: '2026-10-24T00:00:00Z', execution_time_ms: 15 },
    { version: '00002', name: '00002_financial_ledger.sql', checksum: 'hash2', applied_at: '2026-10-24T01:00:00Z', execution_time_ms: 8 }
  ];

  const queries = [];
  const mockClient = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes('SELECT version, name, checksum')) {
        return { rows: mockRows };
      }
      return { rows: [] };
    }
  };

  const rows = await getAppliedMigrations(mockClient);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].version, '00001');
  assert.equal(rows[1].version, '00002');
  assert.ok(queries.some(q => q.includes('ORDER BY version ASC')));
});

test('Deploy Migrations: applySingleMigration executes SQL and inserts record into schema_migrations', async () => {
  const executed = [];
  const mockClient = {
    async query(sql, params) {
      executed.push({ sql, params });
      return { rows: [] };
    }
  };

  const plan = getMigrationPlan([]);
  const item = plan[0]; // 00001

  const res = await applySingleMigration(mockClient, item);

  assert.equal(res.version, '00001');
  assert.equal(res.status, 'APPLIED');
  assert.ok(typeof res.executionTimeMs === 'number');

  // Verify single PostgreSQL transaction sequence: BEGIN -> SQL -> INSERT -> COMMIT
  assert.equal(executed.length, 4);
  assert.equal(executed[0].sql, 'BEGIN;');
  assert.ok(executed[1].sql.includes('Initial Schema & Access Baseline'));
  assert.ok(executed[2].sql.includes('INSERT INTO public.schema_migrations'));
  assert.ok(executed[2].sql.includes('ON CONFLICT (version) DO NOTHING'));
  assert.equal(executed[2].params[0], '00001');
  assert.equal(executed[2].params[1], item.file);
  assert.equal(executed[2].params[2], item.checksum);
  assert.equal(executed[3].sql, 'COMMIT;');
});

test('Deploy Migrations: applySingleMigration issues ROLLBACK on SQL error', async () => {
  const executed = [];
  const mockClient = {
    async query(sql, params) {
      executed.push({ sql, params });
      if (sql.includes('Initial Schema')) {
        throw new Error('syntax error at or near "BROKEN"');
      }
      return { rows: [] };
    }
  };

  const plan = getMigrationPlan([]);
  const item = plan[0];

  await assert.rejects(async () => {
    await applySingleMigration(mockClient, item);
  }, /Failed to apply migration 00001.*syntax error/);

  // Must have called ROLLBACK;
  assert.ok(executed.some(e => e.sql === 'ROLLBACK;'));
});

test('Deploy Migrations: runMigrationDeployment with mock client applies all 4 migrations on fresh database', async () => {
  const executedSql = [];
  const appliedRecords = [];

  const mockClient = {
    async query(sql, params) {
      executedSql.push({ sql, params });
      if (sql.includes('SELECT version, name, checksum')) {
        return { rows: [...appliedRecords] };
      }
      if (sql.includes('INSERT INTO public.schema_migrations')) {
        appliedRecords.push({
          version: params[0],
          name: params[1],
          checksum: params[2],
          execution_time_ms: params[3]
        });
        return { rows: [] };
      }
      return { rows: [] };
    }
  };

  const report = await runMigrationDeployment({
    client: mockClient,
    dryRun: false
  });

  assert.equal(report.success, true);
  assert.equal(report.mode, 'LIVE_DATABASE_EXECUTION');
  assert.equal(report.dryRun, false);
  assert.ok(report.totalDiscovered >= 4);
  assert.equal(report.alreadyApplied, 0);
  assert.equal(report.pendingCount, report.totalDiscovered);
  assert.equal(report.appliedInThisRun.length, report.totalDiscovered);

  assert.equal(report.appliedInThisRun[0].version, '00001');
  assert.equal(report.appliedInThisRun[1].version, '00002');
  assert.equal(report.appliedInThisRun[2].version, '00003');
  assert.equal(report.appliedInThisRun[3].version, '00004');

  for (const item of report.appliedInThisRun) {
    assert.equal(item.status, 'APPLIED');
  }
});

test('Deploy Migrations: runMigrationDeployment with verifyOnly skips pending migrations', async () => {
  const plan = getMigrationPlan([]);
  const mockRows = [
    { version: '00001', name: plan[0].file, checksum: plan[0].checksum, applied_at: new Date().toISOString(), execution_time_ms: 10 }
  ];

  const mockClient = {
    async query(sql) {
      if (sql.includes('SELECT version, name, checksum')) {
        return { rows: mockRows };
      }
      return { rows: [] };
    }
  };

  const report = await runMigrationDeployment({
    client: mockClient,
    verifyOnly: true
  });

  assert.equal(report.success, true);
  assert.equal(report.mode, 'LIVE_DATABASE_EXECUTION');
  assert.equal(report.readOnly, true);
  assert.equal(report.verifiedChecksums.length, 1);
  assert.equal(report.appliedInThisRun.length, 0, 'Must not apply pending migrations in verify-only mode');
  assert.ok(report.message.includes('Checksum verification complete'));
});

// =============================================================================
// Helper: Stateful Transactional Mock PostgreSQL Client (Simulates ACID Tx)
// =============================================================================

function createTransactionalMockPgClient({
  historyTableExists = true,
  initialApplied = [],
  failOnSqlMatch = null,
  failOnHistoryInsert = false,
  conflictOnHistoryInsert = false,
  failOnCommit = false
} = {}) {
  const executedQueries = [];
  let inTx = false;
  let committedTables = new Set();
  let committedHistory = [...initialApplied];
  let stagedTables = new Set(committedTables);
  let stagedHistory = [...committedHistory];

  const client = {
    executedQueries,
    getState() {
      return {
        inTx,
        historyTableExists,
        committedTables: [...committedTables],
        committedHistory: [...committedHistory]
      };
    },
    async query(sql, params) {
      executedQueries.push({ sql, params });
      const trimmed = (sql || '').trim().toUpperCase();

      if (trimmed === 'BEGIN;') {
        if (inTx) throw new Error('WARNING: nested BEGIN not supported');
        inTx = true;
        stagedTables = new Set(committedTables);
        stagedHistory = [...committedHistory];
        return { rows: [] };
      }

      if (trimmed === 'COMMIT;') {
        if (failOnCommit) {
          throw new Error('forced COMMIT failure');
        }
        if (inTx) {
          committedTables = new Set(stagedTables);
          committedHistory = [...stagedHistory];
          inTx = false;
        }
        return { rows: [] };
      }

      if (trimmed === 'ROLLBACK;') {
        inTx = false;
        stagedTables = new Set(committedTables);
        stagedHistory = [...committedHistory];
        return { rows: [] };
      }

      if (sql.includes('SELECT to_regclass')) {
        return { rows: [{ table_oid: historyTableExists ? 'public.schema_migrations' : null }] };
      }

      if (sql.includes('CREATE TABLE IF NOT EXISTS public.schema_migrations')) {
        historyTableExists = true;
        return { rows: [] };
      }

      if (sql.includes('SELECT version, name, checksum')) {
        if (!historyTableExists) {
          const err = new Error('relation "public.schema_migrations" does not exist');
          err.code = '42P01';
          throw err;
        }
        return { rows: [...(inTx ? stagedHistory : committedHistory)] };
      }

      if (sql.includes('INSERT INTO public.schema_migrations')) {
        if (failOnHistoryInsert) {
          throw new Error('history table insert failure (permission denied or connection lost)');
        }
        const version = params[0];
        if (conflictOnHistoryInsert || stagedHistory.some(r => r.version === version)) {
          return { rows: [], rowCount: 0 };
        }
        const record = {
          version: params[0],
          name: params[1],
          checksum: params[2],
          execution_time_ms: params[3],
          applied_at: new Date().toISOString()
        };
        if (inTx) {
          stagedHistory.push(record);
        } else {
          committedHistory.push(record);
        }
        return { rows: [{ version }], rowCount: 1 };
      }

      if (failOnSqlMatch && sql.includes(failOnSqlMatch)) {
        throw new Error(`SQL error matched "${failOnSqlMatch}"`);
      }

      // Track simulated DDL table creation effects
      const tableMatch = sql.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_.]+)/i);
      if (tableMatch) {
        if (inTx) {
          stagedTables.add(tableMatch[1]);
        } else {
          committedTables.add(tableMatch[1]);
        }
      }

      return { rows: [], rowCount: 0 };
    }
  };

  return client;
}

// =============================================================================
// 1. Read-Only Verification & Missing Migration History Table Tests
// =============================================================================

test('Read-Only: getAppliedMigrations throws MIGRATION_HISTORY_MISSING via to_regclass without creating tables', async () => {
  const client = createTransactionalMockPgClient({ historyTableExists: false });

  await assert.rejects(
    async () => getAppliedMigrations(client),
    (err) => err.code === 'MIGRATION_HISTORY_MISSING' && /does not exist/i.test(err.message)
  );

  // Must NOT execute CREATE, INSERT, UPDATE, DELETE, ALTER, or DROP
  assert.equal(
    client.executedQueries.some(q => /\b(CREATE|INSERT|UPDATE|DELETE|ALTER|DROP|BEGIN|COMMIT)\b/i.test(q.sql)),
    false,
    'getAppliedMigrations must be strictly read-only'
  );
  assert.equal(client.getState().historyTableExists, false, 'History table must not be created');
});

test('Read-Only: getAppliedMigrations handles PostgreSQL 42P01 missing relation error cleanly', async () => {
  const mock42P01Client = {
    queries: [],
    async query(sql) {
      this.queries.push(sql);
      if (sql.includes('SELECT version')) {
        const err = new Error('relation "public.schema_migrations" does not exist');
        err.code = '42P01';
        throw err;
      }
      return { rows: [] };
    }
  };

  await assert.rejects(
    async () => getAppliedMigrations(mock42P01Client),
    (err) => err.code === 'MIGRATION_HISTORY_MISSING'
  );
  assert.equal(
    mock42P01Client.queries.some(q => /CREATE/i.test(q)),
    false,
    'Must not call ensureMigrationTable'
  );
});

test('Read-Only: runMigrationDeployment with verifyOnly fails clearly when history table is missing', async () => {
  const client = createTransactionalMockPgClient({ historyTableExists: false });

  await assert.rejects(
    async () => runMigrationDeployment({ client, verifyOnly: true }),
    /MIGRATION_HISTORY_MISSING/
  );

  assert.equal(
    client.executedQueries.some(q => /\b(CREATE|INSERT|UPDATE|DELETE|ALTER|DROP)\b/i.test(q.sql)),
    false,
    'verifyOnly must never create or modify database objects'
  );
  assert.equal(client.getState().historyTableExists, false);
});

test('Read-Only: runMigrationDeployment with verifyOnly executes zero mutating SQL statements', async () => {
  const plan = getMigrationPlan([]);
  const client = createTransactionalMockPgClient({
    historyTableExists: true,
    initialApplied: [
      { version: '00001', name: plan[0].file, checksum: plan[0].checksum }
    ]
  });

  const report = await runMigrationDeployment({ client, verifyOnly: true });
  assert.equal(report.success, true);
  assert.equal(report.readOnly, true);
  assert.equal(report.verifiedChecksums.length, 1);
  assert.equal(
    client.executedQueries.some(q => /\b(CREATE|INSERT|UPDATE|DELETE|ALTER|DROP|BEGIN|COMMIT)\b/i.test(q.sql)),
    false
  );
});

// =============================================================================
// 2. Immutable History: Missing Checksum, Mismatch & ON CONFLICT DO NOTHING
// =============================================================================

test('Immutable History: missing checksum causes verification failure', async () => {
  const plan = getMigrationPlan([]);
  const appliedPlan = plan.map((p, idx) => ({ ...p, isApplied: idx === 0 }));

  assert.throws(
    () => verifyChecksums(appliedPlan, new Map([['00001', null]])),
    /MISSING_CHECKSUM/
  );

  assert.throws(
    () => verifyChecksums(appliedPlan, new Map([['00001', '']])),
    /MISSING_CHECKSUM/
  );

  assert.throws(
    () => verifyChecksums(appliedPlan, new Map()),
    /MISSING_CHECKSUM/
  );

  assert.throws(
    () => verifyChecksums(appliedPlan, new Map([['00001', 'not-a-sha256-hash']])),
    /INVALID_CHECKSUM/
  );

  // Also test via runMigrationDeployment when DB row has NULL checksum
  const client = createTransactionalMockPgClient({
    historyTableExists: true,
    initialApplied: [{ version: '00001', name: plan[0].file, checksum: null }]
  });

  await assert.rejects(
    async () => runMigrationDeployment({ client, verifyOnly: true }),
    /MISSING_CHECKSUM/
  );
});

test('Immutable History: checksum mismatch and out-of-order applied history abort deployment', async () => {
  const plan = getMigrationPlan([]);
  const tamperedClient = createTransactionalMockPgClient({
    historyTableExists: true,
    initialApplied: [{ version: '00001', name: plan[0].file, checksum: 'f'.repeat(64) }]
  });

  await assert.rejects(
    async () => runMigrationDeployment({ client: tamperedClient, live: true }),
    /Checksum mismatch for migration version 00001/
  );
  // Pending migration 00002 must never run after checksum failure
  assert.equal(tamperedClient.getState().committedHistory.length, 1);

  // Out-of-order applied check: 00002 applied while 00001 pending
  const outOfOrderPlan = plan.map((p, idx) => ({ ...p, isApplied: idx === 1 }));
  assert.throws(
    () => verifyChecksums(outOfOrderPlan, new Map([['00002', plan[1].checksum]])),
    /OUT_OF_ORDER_MIGRATION/
  );
});

test('Immutable History: conflict on ON CONFLICT DO NOTHING aborts cleanly and rolls back', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'gulistan-conflict-'));
  try {
    writeFileSync(join(tempDir, '00001_create_widget.sql'), 'BEGIN;\nCREATE TABLE public.widget (id INT);\nCOMMIT;\n');
    const plan = getMigrationPlan([], tempDir);
    const client = createTransactionalMockPgClient({
      historyTableExists: true,
      conflictOnHistoryInsert: true
    });

    await assert.rejects(
      async () => applySingleMigration(client, plan[0]),
      /IMMUTABLE_HISTORY_CONFLICT/
    );

    // Must NEVER use ON CONFLICT ... DO UPDATE and must ROLLBACK the DDL
    assert.equal(client.executedQueries.some(q => /DO\s+UPDATE/i.test(q.sql)), false);
    assert.ok(client.executedQueries.some(q => q.sql === 'ROLLBACK;'));
    assert.equal(client.getState().committedTables.includes('public.widget'), false);
    assert.equal(client.getState().committedHistory.length, 0);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

// =============================================================================
// 3. Atomic Execution & Rollback Behavior (SQL failure, History failure, Commit failure)
// =============================================================================

test('Atomic Execution: successful single-transaction migration commits DDL and history together', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'gulistan-atomic-ok-'));
  try {
    writeFileSync(join(tempDir, '00001_atomic_ok.sql'), 'BEGIN;\nCREATE TABLE public.atomic_ok (id INT PRIMARY KEY);\nCOMMIT;\n');
    const plan = getMigrationPlan([], tempDir);
    const client = createTransactionalMockPgClient({ historyTableExists: true });

    const res = await applySingleMigration(client, plan[0]);
    assert.equal(res.status, 'APPLIED');
    assert.equal(client.getState().inTx, false);
    assert.deepEqual(client.getState().committedTables, ['public.atomic_ok']);
    assert.equal(client.getState().committedHistory.length, 1);
    assert.equal(client.getState().committedHistory[0].version, '00001');
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Atomic Execution: migration SQL failure triggers ROLLBACK with zero DDL or history committed', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'gulistan-sql-fail-'));
  try {
    writeFileSync(
      join(tempDir, '00001_first_ok.sql'),
      'BEGIN;\nCREATE TABLE public.first_table (id INT);\nCOMMIT;\n'
    );
    writeFileSync(
      join(tempDir, '00002_second_fail.sql'),
      'BEGIN;\nCREATE TABLE public.partial_table (id INT);\nCREATE TABLE public.broken_syntax (id INT);\nCOMMIT;\n'
    );
    writeFileSync(
      join(tempDir, '00003_third_never.sql'),
      'BEGIN;\nCREATE TABLE public.third_table (id INT);\nCOMMIT;\n'
    );

    const client = createTransactionalMockPgClient({
      historyTableExists: true,
      failOnSqlMatch: 'broken_syntax'
    });

    await assert.rejects(
      async () => runMigrationDeployment({ client, live: true, migrationsDir: tempDir }),
      /Failed to apply migration 00002.*broken_syntax/
    );

    const state = client.getState();
    assert.equal(state.inTx, false);
    assert.deepEqual(state.committedTables, ['public.first_table']);
    assert.equal(state.committedHistory.length, 1);
    assert.equal(state.committedHistory[0].version, '00001');
    assert.ok(client.executedQueries.some(q => q.sql === 'ROLLBACK;'));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Atomic Execution: history insertion failure rolls back entire migration DDL atomically', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'gulistan-hist-fail-'));
  try {
    writeFileSync(
      join(tempDir, '00001_ddl_then_hist_fail.sql'),
      'BEGIN;\nCREATE TABLE public.must_rollback (id INT);\nCOMMIT;\n'
    );
    const plan = getMigrationPlan([], tempDir);
    const client = createTransactionalMockPgClient({
      historyTableExists: true,
      failOnHistoryInsert: true
    });

    await assert.rejects(
      async () => applySingleMigration(client, plan[0]),
      /Failed to apply migration 00001.*history table insert failure/
    );

    const state = client.getState();
    assert.equal(state.inTx, false);
    assert.equal(state.committedTables.length, 0, 'DDL must roll back if history insert fails');
    assert.equal(state.committedHistory.length, 0);
    assert.equal(client.executedQueries.some(q => q.sql === 'COMMIT;'), false);
    assert.ok(client.executedQueries.some(q => q.sql === 'ROLLBACK;'));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Atomic Execution: COMMIT failure rolls back transaction and never records APPLIED', async () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'gulistan-commit-fail-'));
  try {
    writeFileSync(
      join(tempDir, '00001_commit_fail.sql'),
      'BEGIN;\nCREATE TABLE public.never_committed (id INT);\nCOMMIT;\n'
    );
    const plan = getMigrationPlan([], tempDir);
    const client = createTransactionalMockPgClient({
      historyTableExists: true,
      failOnCommit: true
    });

    await assert.rejects(
      async () => applySingleMigration(client, plan[0]),
      /Failed to apply migration 00001.*forced COMMIT failure/
    );

    const state = client.getState();
    assert.equal(state.inTx, false);
    assert.equal(state.committedTables.length, 0);
    assert.equal(state.committedHistory.length, 0);
    assert.ok(client.executedQueries.some(q => q.sql === 'ROLLBACK;'));
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

// =============================================================================
// 4. Migration Validation, Duplicate Versions & Existing Transaction Wrappers
// =============================================================================

test('Validation: detects duplicate migration versions and rejects in getMigrationPlan', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'gulistan-dupes-'));
  try {
    writeFileSync(join(tempDir, '00001_init.sql'), 'BEGIN;\nCREATE TABLE public.a (id INT);\nCOMMIT;\n');
    writeFileSync(join(tempDir, '00001_duplicate.sql'), 'BEGIN;\nCREATE TABLE public.b (id INT);\nCOMMIT;\n');

    const validation = validateMigrationFiles(['00001_init.sql', '00001_duplicate.sql'], tempDir);
    assert.equal(validation.valid, false);
    assert.ok(validation.errors.some(e => e.includes('Duplicate migration version "00001"')));

    assert.throws(
      () => getMigrationPlan([], tempDir),
      /MIGRATION_VALIDATION_FAILED.*Duplicate migration version "00001"/
    );
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Validation: handles existing BEGIN/COMMIT wrappers across all 13 real migrations without nested TX', () => {
  const plan = getMigrationPlan([]);
  assert.equal(plan.length, 13, 'All 13 repository migrations must pass strict validation cleanly');

  for (const item of plan) {
    assert.ok(item.fullPath.endsWith('.sql'));
    const rawSql = readFileSync(item.fullPath, 'utf8');
    const analysis = analyzeMigrationSql(rawSql, item.file);
    assert.equal(analysis.valid, true, `Migration ${item.file} failed validation: ${analysis.errors.join('; ')}`);
    assert.equal(analysis.hasOuterTransaction, true, `Migration ${item.file} must have outer BEGIN/COMMIT`);

    const prepared = prepareMigrationSqlForTransaction(rawSql, item.file);
    assert.equal(prepared.hadOuterTransaction, true);
    // Inner prepared SQL must NOT have trailing outer COMMIT; (which would break outer BEGIN/COMMIT!)
    assert.doesNotMatch(prepared.sql, /\bCOMMIT\s*;?\s*$/i);
    // Check DO $$ BEGIN ... END $$; and PL/pgSQL function bodies remain intact!
    if (item.version === '00001') {
      assert.ok(prepared.sql.includes('DO $$ BEGIN'), 'DO $$ BEGIN block must remain preserved in 00001');
    }
    if (item.version === '00007') {
      assert.ok(prepared.sql.includes('CREATE OR REPLACE FUNCTION public.create_share_grant'), 'PL/pgSQL function in 00007 must stay intact');
    }
  }
});

test('Validation: rejects unbalanced, nested/multiple BEGIN/COMMIT, ROLLBACK, CONCURRENTLY, and destructive SQL', () => {
  // 1. Multiple BEGIN/COMMIT blocks (nested/mid-file commits)
  const multiTx = analyzeMigrationSql(
    'BEGIN;\nCREATE TABLE public.a (id INT);\nCOMMIT;\nBEGIN;\nCREATE TABLE public.b (id INT);\nCOMMIT;',
    '00001_multi.sql'
  );
  assert.equal(multiTx.valid, false);
  assert.ok(multiTx.errors.some(e => e.includes('multiple BEGIN/COMMIT')));

  // 2. Unbalanced BEGIN without COMMIT
  const unbalanced = analyzeMigrationSql('BEGIN;\nCREATE TABLE public.a (id INT);', '00001_unbalanced.sql');
  assert.equal(unbalanced.valid, false);
  assert.ok(unbalanced.errors.some(e => e.includes('Unbalanced transaction wrapper')));

  // 3. Top-level ROLLBACK
  const withRollback = analyzeMigrationSql('BEGIN;\nCREATE TABLE public.a (id INT);\nROLLBACK;\nCOMMIT;', '00001_rb.sql');
  assert.equal(withRollback.valid, false);

  // 4. CREATE INDEX CONCURRENTLY inside transaction
  const concurrent = analyzeMigrationSql('BEGIN;\nCREATE INDEX CONCURRENTLY idx_x ON public.a(id);\nCOMMIT;', '00001_conc.sql');
  assert.equal(concurrent.valid, false);

  // 5. Destructive statements (DROP DATABASE, DROP TABLE, TRUNCATE, DROP COLUMN, DELETE without WHERE)
  const dropTable = analyzeMigrationSql('BEGIN;\nDROP TABLE IF EXISTS public.profiles;\nCOMMIT;', '00001_drop.sql');
  assert.equal(dropTable.valid, false);
  assert.ok(dropTable.errors.some(e => e.includes('DROP TABLE')));

  const dropCol = analyzeMigrationSql('BEGIN;\nALTER TABLE public.profiles DROP COLUMN phone;\nCOMMIT;', '00001_dropcol.sql');
  assert.equal(dropCol.valid, false);
  assert.ok(dropCol.errors.some(e => e.includes('DROP COLUMN')));

  const truncate = analyzeMigrationSql('BEGIN;\nTRUNCATE TABLE public.profiles;\nCOMMIT;', '00001_trunc.sql');
  assert.equal(truncate.valid, false);

  // 6. SQL comment mentioning DROP TABLE or DELETE FROM must NOT cause false positive
  const commentOnly = analyzeMigrationSql(
    'BEGIN;\n-- Do NOT DROP TABLE public.profiles or DELETE FROM profiles;\nCREATE TABLE public.safe_tbl (id INT);\nCOMMIT;',
    '00001_safe.sql'
  );
  assert.equal(commentOnly.valid, true);
});

// =============================================================================
// 5. Production Safety, Credential Masking & Root CLI Execution
// =============================================================================

test('Production Safety: requires explicit --live, rejects placeholders, and never falls back to dry-run', async () => {
  // Missing --live without dryRun or injected client
  await assert.rejects(
    async () => runMigrationDeployment({ databaseUrl: 'postgresql://user:RealPass99@db.example.com:5432/prod' }),
    /EXPLICIT_LIVE_FLAG_REQUIRED/
  );

  // Conflicting flags
  await assert.rejects(
    async () => runMigrationDeployment({ live: true, dryRun: true }),
    /CONFLICTING_OPTIONS/
  );
  await assert.rejects(
    async () => runMigrationDeployment({ verifyOnly: true, dryRun: true }),
    /CONFLICTING_OPTIONS/
  );

  // --live with missing URL MUST fail (never dry-run fallback)
  await assert.rejects(
    async () => runMigrationDeployment({ live: true, databaseUrl: '' }),
    /INVALID_DATABASE_URL/
  );

  // --live with placeholder URL MUST fail (never dry-run fallback)
  await assert.rejects(
    async () => runMigrationDeployment({
      live: true,
      databaseUrl: 'postgresql://postgres:your-db-password-placeholder@db.your-project-ref.supabase.co:5432/postgres'
    }),
    /INVALID_DATABASE_URL/
  );

  // --verify-only with missing URL MUST fail (never dry-run fallback)
  await assert.rejects(
    async () => runMigrationDeployment({ verifyOnly: true, databaseUrl: '' }),
    /INVALID_DATABASE_URL/
  );

  // validateDatabaseUrl accepts valid non-placeholder PostgreSQL URL
  assert.equal(
    validateDatabaseUrl('postgresql://postgres:RealPass!99@db.abc.supabase.co:5432/postgres'),
    'postgresql://postgres:RealPass!99@db.abc.supabase.co:5432/postgres'
  );
});

test('Production Safety: masks passwords with special characters and libpq secrets in logs/errors', () => {
  assert.equal(
    maskDatabaseUrl('postgresql://postgres:p@ss:w0rd#123@db.supabase.co:5432/postgres'),
    'postgresql://postgres:****@db.supabase.co:5432/postgres'
  );
  assert.equal(
    maskDatabaseUrl('host=localhost dbname=prod user=postgres password=topsecretpass'),
    'host=localhost dbname=prod user=postgres password=****'
  );

  const rawUrl = 'postgresql://postgres:SuperSecret!@42@db.prod.supabase.co:5432/postgres';
  const sanitized = sanitizeCredentialsFromText(
    `Connection error to ${rawUrl} with password SuperSecret!@42`,
    rawUrl
  );
  assert.equal(sanitized.includes('SuperSecret'), false, 'Sanitized output must never leak password');
  assert.ok(sanitized.includes('****'));
});

test('CLI Root Execution: deploy-migrations.js CLI safety flags work accurately from repo root', () => {
  const repoRoot = resolve(import.meta.dirname, '../..');
  const scriptPath = 'backend/scripts/deploy-migrations.js';

  // 1. Bare invocation without flags must fail safely (exit 1)
  const bareRun = spawnSync('node', [scriptPath], { cwd: repoRoot, encoding: 'utf8' });
  assert.notEqual(bareRun.status, 0);
  assert.match(bareRun.stderr, /Execution mode flag required/);

  // 2. --live without DATABASE_URL must fail loudly (exit 1), never fall back to dry-run
  const liveNoUrl = spawnSync('node', [scriptPath, '--live'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: '', SUPABASE_DB_URL: '' }
  });
  assert.notEqual(liveNoUrl.status, 0);
  assert.match(liveNoUrl.stderr, /INVALID_DATABASE_URL/);

  // 3. --verify-only without DATABASE_URL must fail loudly (exit 1), never fall back to dry-run
  const verifyNoUrl = spawnSync('node', [scriptPath, '--verify-only'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: '', SUPABASE_DB_URL: '' }
  });
  assert.notEqual(verifyNoUrl.status, 0);
  assert.match(verifyNoUrl.stderr, /INVALID_DATABASE_URL/);

  // 4. --dry-run succeeds cleanly from repository root without DB connection
  const dryRun = spawnSync('node', [scriptPath, '--dry-run'], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: '', SUPABASE_DB_URL: '' }
  });
  assert.equal(dryRun.status, 0);
  assert.match(dryRun.stdout, /DRY_RUN_OR_SIMULATION/);
});

