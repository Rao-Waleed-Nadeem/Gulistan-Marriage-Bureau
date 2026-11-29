/**
 * @file t042_audit_forgery.test.js
 * @description Security & PostgreSQL integration tests for Task T-042 (GMB-SEC-02):
 * - Verifies Migration 00014 removes direct authenticated write/TRUNCATE access on
 *   public.audit_events and routes writes through hardened public.record_audit_event().
 * - Verifies frontend AuditRepositoryImpl calls record_audit_event RPC without direct insert.
 * - Executes live rolled-back PostgreSQL role-switched tests across anon, customer A,
 *   customer B, orphan authenticated account, suspended staff, matchmaker (Nadeem),
 *   admin, service_role, internal SECURITY DEFINER audit writes, and live PostgREST anon gateway.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const BACKEND_ROOT = join(__dirname, '..');
const REPO_ROOT = join(BACKEND_ROOT, '..');
const MIGRATION_PATH = join(BACKEND_ROOT, 'migrations', '00014_harden_audit_events_and_rpc.sql');
const ENV_PATH = join(BACKEND_ROOT, '.env');

function loadEnvConfig() {
  const config = {
    DATABASE_URL: process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '',
    SUPABASE_URL: process.env.SUPABASE_URL || '',
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || '',
  };

  if (existsSync(ENV_PATH)) {
    const raw = readFileSync(ENV_PATH, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
      const eqIdx = trimmed.indexOf('=');
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key === 'DATABASE_URL' && !config.DATABASE_URL) config.DATABASE_URL = val;
      if (key === 'SUPABASE_DB_URL' && !config.DATABASE_URL) config.DATABASE_URL = val;
      if (key === 'SUPABASE_URL' && !config.SUPABASE_URL) config.SUPABASE_URL = val;
      if (key === 'SUPABASE_ANON_KEY' && !config.SUPABASE_ANON_KEY) config.SUPABASE_ANON_KEY = val;
    }
  }

  return config;
}

const ENV_CFG = loadEnvConfig();

// =============================================================================
// 1. Offline Migration & Caller Contract Checks
// =============================================================================

test('T-042 Contract: Migration 00014 revokes direct audit_events writes and avoids UPDATE/DELETE policies', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  assert.match(sql, /^\s*BEGIN;/m, 'Migration 00014 must begin a transaction');
  assert.match(sql, /\bCOMMIT;\s*$/m, 'Migration 00014 must end with COMMIT');
  assert.doesNotMatch(sql, /INSERT\s+INTO\s+public\.profiles/i, 'Must not seed profiles');
  assert.doesNotMatch(sql, /INSERT\s+INTO\s+public\.audit_events\s+VALUES/i, 'Must not seed static audit rows');

  assert.match(sql, /DROP\s+POLICY\s+IF\s+EXISTS\s+audit_events_insert\s+ON\s+public\.audit_events;/i);
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.audit_events\s+FROM\s+PUBLIC,\s*anon,\s*authenticated;/i);
  assert.match(sql, /GRANT\s+SELECT\s+ON\s+TABLE\s+public\.audit_events\s+TO\s+authenticated;/i);
  assert.doesNotMatch(sql, /FOR\s+UPDATE\b/i, 'audit_events must never define UPDATE policy');
  assert.doesNotMatch(sql, /FOR\s+DELETE\b/i, 'audit_events must never define DELETE policy');
});

test('T-042 Contract: record_audit_event derives role from user_roles, validates inputs, and scopes privileges', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.record_audit_event/i);
  assert.match(sql, /SET\s+search_path\s*=\s*public,\s*pg_temp/i);
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.record_audit_event[\s\S]+?FROM\s+PUBLIC,\s*anon;/i);
  assert.match(sql, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.record_audit_event[\s\S]+?TO\s+authenticated,\s*service_role;/i);
  assert.match(sql, /FROM\s+public\.user_roles/i, 'Must resolve actor role from trusted user_roles table');
  assert.match(sql, /v_actor_role\s*=\s*'customer'/i, 'Must explicitly restrict customer audit actions');
  assert.match(sql, /ERRCODE\s*=\s*'42501'/i);
  assert.match(sql, /ERRCODE\s*=\s*'22023'/i);
});

test('T-042 Contract: Frontend AuditRepositoryImpl writes strictly via record_audit_event RPC', () => {
  const repoSrc = readFileSync(join(REPO_ROOT, 'frontend', 'src', 'lib', 'repositories.ts'), 'utf8');
  const auditClass = repoSrc.slice(repoSrc.indexOf('class AuditRepositoryImpl'));
  const afterClass = auditClass.slice(0, auditClass.indexOf('export let profileRepository'));

  assert.match(afterClass, /\.rpc\(\s*['"]record_audit_event['"]/, 'AuditRepositoryImpl.record must invoke record_audit_event RPC');
  assert.doesNotMatch(afterClass, /\.from\(\s*['"]audit_events['"]\s*\)\.insert\(/, 'AuditRepositoryImpl must not directly insert into audit_events');
});

// =============================================================================
// 2. Real PostgreSQL Role-Switched Integration Tests (Rolled-Back Isolation)
// =============================================================================

async function createPgClient() {
  const client = new Client({
    connectionString: ENV_CFG.DATABASE_URL,
    ssl: ENV_CFG.DATABASE_URL.includes('localhost') || ENV_CFG.DATABASE_URL.includes('127.0.0.1')
      ? false
      : { rejectUnauthorized: false },
  });
  await client.connect();
  return client;
}

async function setJwtContext(client, role, userId = null) {
  const pgRole = role === 'anon' ? 'anon' : role === 'service_role' ? 'service_role' : 'authenticated';
  await client.query(`SET LOCAL ROLE ${pgRole}`);
  if (role === 'anon') {
    await client.query(`SELECT set_config('request.jwt.claims', '{"role":"anon"}', true)`);
    await client.query(`SELECT set_config('request.jwt.claim.role', 'anon', true)`);
    await client.query(`SELECT set_config('request.jwt.claim.sub', '', true)`);
  } else {
    const jwtRole = role === 'service_role' ? 'service_role' : 'authenticated';
    const claims = JSON.stringify(userId ? { sub: userId, role: jwtRole } : { role: jwtRole });
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [claims]);
    await client.query(`SELECT set_config('request.jwt.claim.role', $1, true)`, [jwtRole]);
    await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [userId || '']);
  }
}

async function resetJwtContext(client) {
  await client.query('RESET ROLE');
  await client.query(`SELECT set_config('request.jwt.claims', '', true)`);
  await client.query(`SELECT set_config('request.jwt.claim.role', '', true)`);
  await client.query(`SELECT set_config('request.jwt.claim.sub', '', true)`);
}

async function expectSqlRejects(client, queryFn, validator, msg) {
  await client.query('SAVEPOINT sp_t042_neg');
  try {
    await assert.rejects(queryFn, validator, msg);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_t042_neg');
    await client.query('RELEASE SAVEPOINT sp_t042_neg');
  }
}

test('T-042 Live PostgreSQL: denies direct audit_events writes/forgery and enforces trusted record_audit_event across all roles', async (t) => {
  if (!ENV_CFG.DATABASE_URL) {
    t.skip('DATABASE_URL not configured in environment or backend/.env');
    return;
  }

  const client = await createPgClient();
  const suffix = randomUUID().slice(0, 6).toUpperCase();

  const adminId = randomUUID();
  const nadeemId = randomUUID();
  const custAId = randomUUID();
  const custBId = randomUUID();
  const orphanId = randomUUID();
  const suspendedId = randomUUID();

  try {
    // 1. Live PostgreSQL catalog grants, policies & routine checks
    const grantsRes = await client.query(
      `SELECT grantee, privilege_type
       FROM information_schema.role_table_grants
       WHERE table_schema = 'public' AND table_name = 'audit_events' AND grantee IN ('anon', 'PUBLIC', 'authenticated')
       ORDER BY grantee, privilege_type`
    );
    assert.deepEqual(
      grantsRes.rows,
      [{ grantee: 'authenticated', privilege_type: 'SELECT' }],
      'Only authenticated SELECT must remain on public.audit_events (zero INSERT/UPDATE/DELETE/TRUNCATE)'
    );

    const policiesRes = await client.query(
      `SELECT policyname, cmd FROM pg_policies WHERE schemaname = 'public' AND tablename = 'audit_events' ORDER BY policyname`
    );
    assert.deepEqual(
      policiesRes.rows,
      [{ policyname: 'audit_events_staff_select', cmd: 'SELECT' }],
      'Direct INSERT/UPDATE/DELETE policies must be absent; only audit_events_staff_select remains'
    );

    const fnRes = await client.query(
      `SELECT prosecdef, proconfig, proacl::text AS acl
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'record_audit_event'`
    );
    assert.equal(fnRes.rows.length, 1);
    const fn = fnRes.rows[0];
    assert.equal(fn.prosecdef, true);
    assert.ok(fn.proconfig?.some((c) => c.startsWith('search_path=public, pg_temp')));
    assert.doesNotMatch(fn.acl || '', /(?:^|[{,])=X\//, 'PUBLIC must not have EXECUTE on record_audit_event');
    assert.doesNotMatch(fn.acl || '', /anon=X\//, 'anon must not have EXECUTE on record_audit_event');
    assert.match(fn.acl || '', /authenticated=X\//);
    assert.match(fn.acl || '', /service_role=X\//);

    // 2. Rolled-back transaction with synthetic identities and profiles
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES
       ($1, 'admin.t042@example.invalid', 'Admin T042', 'en', 'active'),
       ($2, 'nadeem.t042@example.invalid', 'Nadeem T042', 'ur', 'active'),
       ($3, 'custa.t042@example.invalid', 'Customer A T042', 'en', 'active'),
       ($4, 'custb.t042@example.invalid', 'Customer B T042', 'en', 'active'),
       ($5, 'orphan.t042@example.invalid', 'Orphan T042', 'en', 'active'),
       ($6, 'susp.t042@example.invalid', 'Suspended T042', 'en', 'suspended')`,
      [adminId, nadeemId, custAId, custBId, orphanId, suspendedId]
    );

    await client.query(
      `INSERT INTO public.user_roles (user_id, role) VALUES
       ($1, 'admin'::public.app_role),
       ($2, 'matchmaker'::public.app_role),
       ($3, 'customer'::public.app_role),
       ($4, 'customer'::public.app_role),
       ($5, 'matchmaker'::public.app_role)`,
      [adminId, nadeemId, custAId, custBId, suspendedId]
    );

    const { rows: [profA] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         hometown, current_city, residence_area, status, source, contact_person, contact_phone,
         representative_consent_certified, created_by, account_id
       ) VALUES (
         $1, 'Customer A Legal', 'Cust A', 'female', 25, 64, '5''4"',
         'never_married', 'Islam', 'Sunni', 'Sheikh', 'BS', 'CS', 'Engineer', 'Dev',
         'Lahore', 'Lahore', 'Johar Town', 'active', 'direct_web', 'Father', '+92 300 0000401',
         TRUE, $2, $2
       ) RETURNING id, reference_code`,
      [`GLS-T42A-${suffix}`, custAId]
    );

    const { rows: [profB] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         hometown, current_city, residence_area, status, source, contact_person, contact_phone,
         representative_consent_certified, created_by, account_id
       ) VALUES (
         $1, 'Customer B Legal', 'Cust B', 'male', 28, 70, '5''10"',
         'never_married', 'Islam', 'Sunni', 'Rajput', 'MBA', 'Finance', 'Analyst', 'Analyst',
         'Karachi', 'Karachi', 'Clifton', 'active', 'direct_web', 'Self', '+92 300 0000402',
         TRUE, $2, $2
       ) RETURNING id, reference_code`,
      [`GLS-T42B-${suffix}`, custBId]
    );

    // -------------------------------------------------------------------------
    // A. ANON negative tests
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'anon');
    await expectSqlRejects(
      client,
      () => client.query(`INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id) VALUES (NULL, 'admin', 'FORGED', 'system', '1')`),
      /permission denied/i,
      'anon must be denied direct INSERT into audit_events'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_audit_event('NEW_PROFILE_SAVED', 'profile', $1, 'anon')`, [profA.reference_code]),
      /permission denied/i,
      'anon must be denied EXECUTE on record_audit_event'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT id FROM public.audit_events`),
      /permission denied/i,
      'anon must be denied SELECT on audit_events'
    );
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // B. CUSTOMER A & CUSTOMER B forgery / negative tests
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'customer', custAId);

    // 1. Direct table INSERT attempting admin actor_role must fail
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
         VALUES ($1, 'admin', 'ROLE_GRANTED', 'user_role', 'admin', 'Forged admin role via direct table insert')`,
        [custAId]
      ),
      /permission denied/i,
      'Customer direct INSERT with actor_role=admin must be rejected'
    );

    // 2. Direct table INSERT with own role, another actor UUID, or NULL actor_id must fail
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id)
         VALUES ($1, 'customer', 'NEW_PROFILE_SAVED', 'profile', $2)`,
        [custAId, profA.reference_code]
      ),
      /permission denied/i,
      'Customer direct INSERT even with own actor_id/role must be denied'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id)
         VALUES ($1, 'matchmaker', 'STATUS_UPDATED', 'profile', $2)`,
        [nadeemId, profA.reference_code]
      ),
      /permission denied/i,
      'Customer direct INSERT with mismatched actor_id must be denied'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id)
         VALUES (NULL, 'admin', 'SYSTEM_OVERRIDE', 'system', '0')`
      ),
      /permission denied/i,
      'Customer direct INSERT with NULL actor_id must be denied'
    );

    // 3. Direct mutation/TRUNCATE checks on append-only audit_events
    await expectSqlRejects(client, () => client.query(`TRUNCATE public.audit_events`), /permission denied|must be owner/i);
    await expectSqlRejects(client, () => client.query(`DELETE FROM public.audit_events`), /permission denied/i);
    await expectSqlRejects(client, () => client.query(`UPDATE public.audit_events SET actor_role = 'x'`), /permission denied/i);

    // 4. Customer SELECT on audit_events yields 0 rows
    const custAuditRead = await client.query(`SELECT id FROM public.audit_events`);
    assert.deepEqual(custAuditRead.rows, [], 'Customer must not read audit_events');

    // 5. RPC claiming privileged staff/admin actions must fail with 42501
    for (const [act, tType, tId] of [
      ['FINANCIAL_TRANSACTION_RECORDED', 'financial_transaction', 'FIN-1'],
      ['STATUS_UPDATED', 'profile', profA.reference_code],
      ['REGIONAL_CONVENTIONS_UPDATED', 'settings', 'regional_conventions'],
      ['ROLE_GRANTED', 'user_role', custAId],
    ]) {
      await expectSqlRejects(
        client,
        () => client.query(`SELECT public.record_audit_event($1, $2, $3, 'Forged action')`, [act, tType, tId]),
        (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
        `Customer RPC claim of privileged action ${act} must fail with 42501`
      );
    }

    // 6. Cross-customer target forgery even with allowed action must fail with 42501
    await expectSqlRejects(
      client,
      () => client.query(
        `SELECT public.record_audit_event('NEW_PROFILE_SAVED', 'profile', $1, 'Spoofed cross-user target')`,
        [profB.reference_code]
      ),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer cannot log self-registration audit event targeting Customer B profile'
    );

    // 7. Malformed action/target input rejected with 22023 VALIDATION_ERROR
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_audit_event('bad action with spaces!', 'profile', $1, 'x')`, [profA.reference_code]),
      (err) => err.code === '22023' && /VALIDATION_ERROR/i.test(err.message),
      'Invalid action characters must raise 22023 VALIDATION_ERROR'
    );

    // 8. Legitimate customer self-service RPC audit + internal update_profile_preferences RPC write succeed
    const { rows: [custEvtRow] } = await client.query(
      `SELECT public.record_audit_event('NEW_PROFILE_SAVED', 'profile', $1, 'Registered own profile') AS event_id`,
      [profA.reference_code]
    );
    assert.ok(custEvtRow.event_id);

    const { rows: [prefUpdateRes] } = await client.query(
      `SELECT (public.update_profile_preferences($1, '{"age_min":26}'::jsonb)->>'id') AS pref_id`,
      [profA.id]
    );
    assert.ok(prefUpdateRes.pref_id);
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // C. Customer B cross-check, orphan user & suspended staff fail closed
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'customer', custBId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_audit_event('NEW_PROFILE_SAVED', 'profile', $1, 'Cross-target')`, [profA.reference_code]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer B cannot record audit event against Customer A profile'
    );
    await resetJwtContext(client);

    await setJwtContext(client, 'customer', orphanId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_audit_event('NEW_PROFILE_SAVED', 'profile', $1, 'Orphan')`, [profA.reference_code]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Orphan user without user_roles row must fail closed'
    );
    await resetJwtContext(client);

    await setJwtContext(client, 'matchmaker', suspendedId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_audit_event('STATUS_UPDATED', 'profile', $1, 'Suspended')`, [profA.reference_code]),
      (err) => err.code === '42501' && /ACCOUNT_INACTIVE/i.test(err.message),
      'Suspended staff must fail closed on record_audit_event'
    );
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // D. MATCHMAKER (Nadeem) & ADMIN trusted writes & append-only checks
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'matchmaker', nadeemId);
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id)
         VALUES ($1, 'admin', 'FORGED', 'settings', '1')`,
        [nadeemId]
      ),
      /permission denied/i,
      'Even matchmaker cannot bypass record_audit_event via direct table INSERT'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_audit_event('MIGRATION_BATCH_ROLLED_BACK', 'migration_batch', 'MIG-01', 'Forbid admin op')`),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Matchmaker cannot record admin-only rollback action'
    );
    const { rows: [mmEvtRow] } = await client.query(
      `SELECT public.record_audit_event('STATUS_UPDATED', 'profile', $1, 'Approved to active') AS event_id`,
      [profA.reference_code]
    );
    assert.ok(mmEvtRow.event_id);
    await resetJwtContext(client);

    await setJwtContext(client, 'admin', adminId);
    await expectSqlRejects(
      client,
      () => client.query(`TRUNCATE public.audit_events`),
      /permission denied|must be owner/i,
      'Even admin cannot TRUNCATE append-only audit_events'
    );
    const { rows: [admEvtRow] } = await client.query(
      `SELECT public.record_audit_event('REGIONAL_CONVENTIONS_UPDATED', 'settings', 'regional_conventions', '20 marlas/kanal') AS event_id`
    );
    assert.ok(admEvtRow.event_id);

    // Inspect persisted audit events as admin and confirm exact trusted server-bound actor_id/actor_role
    const verifiedRows = await client.query(
      `SELECT id, actor_id, actor_role, action, target_type, target_id
       FROM public.audit_events
       WHERE id IN ($1, $2, $3)
       ORDER BY created_at`,
      [custEvtRow.event_id, mmEvtRow.event_id, admEvtRow.event_id]
    );
    assert.equal(verifiedRows.rows.length, 3);
    const byId = Object.fromEntries(verifiedRows.rows.map((r) => [r.id, r]));
    assert.equal(byId[custEvtRow.event_id].actor_id, custAId);
    assert.equal(byId[custEvtRow.event_id].actor_role, 'customer');
    assert.equal(byId[mmEvtRow.event_id].actor_id, nadeemId);
    assert.equal(byId[mmEvtRow.event_id].actor_role, 'matchmaker');
    assert.equal(byId[admEvtRow.event_id].actor_id, adminId);
    assert.equal(byId[admEvtRow.event_id].actor_role, 'admin');

    const prefAudit = await client.query(
      `SELECT actor_id, actor_role, action FROM public.audit_events WHERE target_id = $1 AND action = 'profile_preferences_updated'`,
      [prefUpdateRes.pref_id]
    );
    assert.equal(prefAudit.rows.length, 1, 'Internal SECURITY DEFINER preference RPC must still write audit row');
    assert.equal(prefAudit.rows[0].actor_id, custAId);
    assert.equal(prefAudit.rows[0].actor_role, 'customer');

    // Append-only enforcement for admin via UPDATE/DELETE attempt
    await expectSqlRejects(
      client,
      () => client.query(`DELETE FROM public.audit_events WHERE id = $1`, [custEvtRow.event_id]),
      /permission denied/i,
      'Admin DELETE on audit_events must be denied (append-only)'
    );
    await expectSqlRejects(
      client,
      () => client.query(`UPDATE public.audit_events SET action = 'TAMPERED' WHERE id = $1`, [custEvtRow.event_id]),
      /permission denied/i,
      'Admin UPDATE on audit_events must be denied (append-only)'
    );
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // E. service_role worker write works
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'service_role');
    const { rows: [srvEvtRow] } = await client.query(
      `SELECT public.record_audit_event('SYSTEM_HEALTH_CHECK', 'system', 'baseline', 'Service role verified') AS event_id`
    );
    assert.ok(srvEvtRow.event_id);
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // F. Live PostgREST anonymous HTTP gateway checks
    // -------------------------------------------------------------------------
    if (ENV_CFG.SUPABASE_URL && ENV_CFG.SUPABASE_ANON_KEY) {
      const headers = {
        apikey: ENV_CFG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${ENV_CFG.SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      };

      const directInsertRes = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/audit_events`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          actor_id: custAId,
          actor_role: 'admin',
          action: 'FORGED',
          target_type: 'system',
          target_id: '1',
        }),
      });
      assert.ok(
        directInsertRes.status === 401 || directInsertRes.status === 403 || directInsertRes.status === 404,
        `Anonymous REST INSERT on audit_events must be denied (got HTTP ${directInsertRes.status})`
      );

      const rpcRes = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/rpc/record_audit_event`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          p_action: 'FORGED',
          p_target_type: 'system',
          p_target_id: '1',
        }),
      });
      assert.ok(
        rpcRes.status === 401 || rpcRes.status === 403 || rpcRes.status === 404,
        `Anonymous PostgREST RPC record_audit_event must be denied (got HTTP ${rpcRes.status})`
      );
    }
  } finally {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors if connection dropped
    }
    await client.end();
  }
});
