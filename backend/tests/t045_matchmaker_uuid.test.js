/**
 * @file t045_matchmaker_uuid.test.js
 * @description Integration, security, and contract tests for Task T-045 (GMB-PROF-02):
 * - Removes hardcoded matchmaker identities ('nadeem', 'usr-nadeem') across intake paths.
 * - Enforces canonical UUID staff assignment and verified identity derivation in
 *   public.create_profile_bundle and direct public.profiles RLS.
 * - Preserves UUID primary keys vs GLS-* reference codes and demo isolation.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createClient } from '../../frontend/node_modules/@supabase/supabase-js/dist/index.mjs';

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const BACKEND_ROOT = join(__dirname, '..');
const REPO_ROOT = join(BACKEND_ROOT, '..');
const MIGRATION_PATH = join(
  BACKEND_ROOT,
  'migrations',
  '00017_harden_profile_matchmaker_uuid_assignment.sql'
);
const WIZARD_PATH = join(REPO_ROOT, 'frontend', 'src', 'features', 'matchmaker', 'ProfileWizard.tsx');
const APP_PATH = join(REPO_ROOT, 'frontend', 'src', 'App.tsx');
const REPOSITORIES_PATH = join(REPO_ROOT, 'frontend', 'src', 'lib', 'repositories.ts');
const ENV_PATH = join(BACKEND_ROOT, '.env');

function loadEnvConfig() {
  const config = {
    DATABASE_URL: process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '',
    SUPABASE_URL: process.env.SUPABASE_URL || '',
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || '',
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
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
      if (key === 'SUPABASE_SERVICE_ROLE_KEY' && !config.SUPABASE_SERVICE_ROLE_KEY) config.SUPABASE_SERVICE_ROLE_KEY = val;
    }
  }

  return config;
}

const ENV_CFG = loadEnvConfig();

async function createPgClient() {
  const client = new Client({
    connectionString: ENV_CFG.DATABASE_URL,
    ssl:
      ENV_CFG.DATABASE_URL.includes('localhost') || ENV_CFG.DATABASE_URL.includes('127.0.0.1')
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
  await client.query('SAVEPOINT sp_t045_assert');
  try {
    await assert.rejects(queryFn, validator, msg);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_t045_assert');
    await client.query('RELEASE SAVEPOINT sp_t045_assert');
  }
}

// =============================================================================
// 1. Offline Contract Verification
// =============================================================================

test('T-045 Contract: Migration 00017 hardens create_profile_bundle and profiles RLS for UUID matchmaker assignment', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /\bCOMMIT;\s*$/m);
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.validate_assigned_matchmaker_uuid/i);
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.create_profile_bundle/i);
  assert.match(sql, /SET\s+search_path\s*=\s*public,\s*pg_temp/i);
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.create_profile_bundle[\s\S]+?FROM\s+PUBLIC,\s*anon/i);
  assert.match(sql, /INVALID_MATCHMAKER_ID/);
  assert.match(sql, /UNAUTHORIZED_MATCHMAKER_ASSIGNMENT/);
  assert.match(sql, /CREATE\s+POLICY\s+profiles_customer_insert\s+ON\s+public\.profiles[\s\S]+?assigned_matchmaker_id\s+IS\s+NULL/i);
  assert.match(sql, /CREATE\s+POLICY\s+profiles_staff_insert\s+ON\s+public\.profiles[\s\S]+?validate_assigned_matchmaker_uuid/i);
  assert.doesNotMatch(sql, /INSERT\s+INTO\s+public\.user_(?:roles|profiles)/i);
});

test('T-045 Contract: ProfileWizard, App, and repositories remove hardcoded nadeem labels from backend persistence paths', () => {
  const wizardSrc = readFileSync(WIZARD_PATH, 'utf8');
  const appSrc = readFileSync(APP_PATH, 'utf8');
  const repoSrc = readFileSync(REPOSITORIES_PATH, 'utf8');

  assert.doesNotMatch(wizardSrc, /assignedMatchmakerId:\s*['"]nadeem['"]/);
  assert.doesNotMatch(wizardSrc, /usr-nadeem/);
  assert.match(wizardSrc, /session\?:\s*AuthSession\s*\|\s*null/);
  assert.equal((appSrc.match(/<ProfileWizard[\s\S]*?session=\{session\}/g) || []).length, 3);
  assert.match(repoSrc, /INVALID_STAFF_IDENTITY/);
  assert.match(repoSrc, /INVALID_MATCHMAKER_ID/);
});

// =============================================================================
// 2. Live PostgreSQL Role-Switched RLS & create_profile_bundle Verification
// =============================================================================

test('T-045 Live PostgreSQL: create_profile_bundle and direct profiles RLS enforce UUID staff derivation across all roles', async (t) => {
  if (!ENV_CFG.DATABASE_URL) {
    t.skip('DATABASE_URL not configured in environment or backend/.env');
    return;
  }

  const client = await createPgClient();
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const nadeemId = randomUUID();
  const otherStaffId = randomUUID();
  const adminId = randomUUID();
  const custAId = randomUUID();
  const custBId = randomUUID();
  const rolelessId = randomUUID();
  const suspStaffId = randomUUID();
  const randomGhostUuid = randomUUID();

  function makePayload(refCode, overrides = {}) {
    return JSON.stringify({
      reference_code: refCode,
      full_name: 'Nadia Synthetic',
      display_name: 'Nadia S.',
      gender: 'female',
      age: 25,
      height_inches: 64,
      height_display: '5\'4"',
      marital_status: 'never_married',
      religion: 'Islam',
      aqeedah: 'Sunni',
      caste: 'Arain',
      education_level: 'MS',
      education_field: 'Economics',
      occupation: 'Lecturer',
      job_title: 'Lecturer',
      hometown: 'Lahore',
      current_city: 'Lahore',
      residence_area: 'DHA',
      contact_person: 'Father Synthetic',
      contact_phone: '+92 300 5550001',
      preferred_contact_method: 'whatsapp',
      photo_permission_granted: false,
      representative_consent_certified: true,
      ...overrides,
    });
  }

  try {
    // 1. Verify catalog metadata on hardened functions
    const { rows: procs } = await client.query(`
      SELECT p.proname, p.prosecdef, p.proconfig, p.proacl::text AS acl
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN ('create_profile_bundle', 'validate_assigned_matchmaker_uuid')
      ORDER BY p.proname
    `);
    assert.equal(procs.length, 2);
    for (const fn of procs) {
      assert.equal(fn.prosecdef, true, `${fn.proname} must be SECURITY DEFINER`);
      assert.ok(
        Array.isArray(fn.proconfig) && fn.proconfig.some((c) => c.startsWith('search_path=public, pg_temp')),
        `${fn.proname} must pin search_path = public, pg_temp`
      );
      assert.doesNotMatch(fn.acl || '', /(?:^|[{,])=X\//, `${fn.proname} must revoke PUBLIC EXECUTE`);
      assert.doesNotMatch(fn.acl || '', /anon=X\//, `${fn.proname} must revoke anon EXECUTE`);
    }

    // 2. Rolled-back synthetic fixture transaction
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES
       ($1, 'nadeem.t045@example.invalid', 'Nadeem Synthetic', 'ur', 'active'),
       ($2, 'staff2.t045@example.invalid', 'Second Staff Synthetic', 'en', 'active'),
       ($3, 'admin.t045@example.invalid', 'Admin Synthetic', 'en', 'active'),
       ($4, 'custa.t045@example.invalid', 'Customer A Synthetic', 'en', 'active'),
       ($5, 'custb.t045@example.invalid', 'Customer B Synthetic', 'en', 'active'),
       ($6, 'roleless.t045@example.invalid', 'Roleless Synthetic', 'en', 'active'),
       ($7, 'susp.t045@example.invalid', 'Suspended Staff Synthetic', 'en', 'suspended')`,
      [nadeemId, otherStaffId, adminId, custAId, custBId, rolelessId, suspStaffId]
    );

    await client.query(
      `INSERT INTO public.user_roles (user_id, role) VALUES
       ($1, 'matchmaker'::public.app_role),
       ($2, 'matchmaker'::public.app_role),
       ($3, 'admin'::public.app_role),
       ($4, 'customer'::public.app_role),
       ($5, 'customer'::public.app_role),
       ($6, 'matchmaker'::public.app_role)`,
      [nadeemId, otherStaffId, adminId, custAId, custBId, suspStaffId]
    );

    // A. ANON denied both RPC & direct insert
    await setJwtContext(client, 'anon');
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.create_profile_bundle($1::jsonb)`, [makePayload(`GLS-45AN-${suffix}`)]),
      /permission denied/i,
      'anon must not execute create_profile_bundle'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.validate_assigned_matchmaker_uuid($1)`, [nadeemId]),
      /permission denied/i,
      'anon must not execute validate_assigned_matchmaker_uuid'
    );
    await resetJwtContext(client);

    // B. ROLELESS AUTHENTICATED & SUSPENDED STAFF denied
    await setJwtContext(client, 'authenticated', rolelessId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.create_profile_bundle($1::jsonb)`, [makePayload(`GLS-45RL-${suffix}`)]),
      /UNAUTHORIZED/i,
      'Roleless authenticated caller must be rejected'
    );
    await resetJwtContext(client);

    await setJwtContext(client, 'matchmaker', suspStaffId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.create_profile_bundle($1::jsonb)`, [makePayload(`GLS-45SU-${suffix}`)]),
      /ACCOUNT_INACTIVE/i,
      'Suspended staff caller must be rejected'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.profiles (reference_code, full_name, display_name, gender, age, height_inches, height_display, marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title, hometown, current_city, residence_area, status, source, contact_person, contact_phone, representative_consent_certified, created_by)
         VALUES ($1,'Susp','Susp','male',29,70,'5''10"','never_married','Islam','Sunni','Jatt','BS','CS','Eng','Eng','Lahore','Lahore','DHA','pending_review','walk_in','Self','+92 300 0000011',TRUE,$2)`,
        [`GLS-45SD-${suffix}`, suspStaffId]
      ),
      /row-level security/i,
      'Suspended staff direct profile insert must fail RLS'
    );
    await resetJwtContext(client);

    // C. MATCHMAKER (Nadeem): derives own UUID when omitted, rejects labels/refcodes/forged UUIDs
    await setJwtContext(client, 'matchmaker', nadeemId);
    const { rows: [{ create_profile_bundle: mmCreated }] } = await client.query(
      `SELECT public.create_profile_bundle($1::jsonb)`,
      [makePayload(`GLS-45MM1-${suffix}`)]
    );
    assert.equal(mmCreated.profile.assigned_matchmaker_id, nadeemId, 'Omitted assigned_matchmaker_id must derive caller UUID');
    assert.equal(mmCreated.profile.created_by, nadeemId);
    assert.equal(mmCreated.profile.reference_code, `GLS-45MM1-${suffix}`);
    assert.notEqual(mmCreated.profile.id, mmCreated.profile.reference_code);

    for (const badLabel of ['nadeem', 'usr-nadeem', `GLS-45BAD-${suffix}`]) {
      await expectSqlRejects(
        client,
        () => client.query(
          `SELECT public.create_profile_bundle($1::jsonb)`,
          [makePayload(`GLS-45LB-${suffix}`, { assigned_matchmaker_id: badLabel })]
        ),
        /INVALID_MATCHMAKER_ID/i,
        `Non-UUID matchmaker label "${badLabel}" must be rejected cleanly`
      );
    }

    await expectSqlRejects(
      client,
      () => client.query(
        `SELECT public.create_profile_bundle($1::jsonb)`,
        [makePayload(`GLS-45FG-${suffix}`, { assigned_matchmaker_id: otherStaffId })]
      ),
      /UNAUTHORIZED_MATCHMAKER_ASSIGNMENT/i,
      'Non-admin matchmaker must not forge assignment to another staff UUID'
    );

    // Direct SQL RLS checks for matchmaker
    await client.query(
      `INSERT INTO public.profiles (reference_code, full_name, display_name, gender, age, height_inches, height_display, marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title, hometown, current_city, residence_area, status, source, contact_person, contact_phone, representative_consent_certified, assigned_matchmaker_id, created_by)
       VALUES ($1,'Direct Staff','Direct S.','female',24,63,'5''3"','never_married','Islam','Sunni','Syed','BS','IT','Dev','Dev','Lahore','Lahore','Gulberg','pending_review','walk_in','Father','+92 300 5550009',TRUE,$2,$2)`,
      [`GLS-45DS-${suffix}`, nadeemId]
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.profiles (reference_code, full_name, display_name, gender, age, height_inches, height_display, marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title, hometown, current_city, residence_area, status, source, contact_person, contact_phone, representative_consent_certified, assigned_matchmaker_id, created_by)
         VALUES ($1,'Direct Forged','Direct F.','female',24,63,'5''3"','never_married','Islam','Sunni','Syed','BS','IT','Dev','Dev','Lahore','Lahore','Gulberg','pending_review','walk_in','Father','+92 300 5550010',TRUE,$2,$3)`,
        [`GLS-45DF-${suffix}`, custAId, nadeemId]
      ),
      /row-level security/i,
      'Direct SQL insert with customer UUID in assigned_matchmaker_id must fail RLS'
    );
    await resetJwtContext(client);

    // D. ADMIN: can omit (derives adminId) or assign active staff UUID; rejects customer/suspended/non-existent UUID
    await setJwtContext(client, 'admin', adminId);
    const { rows: [{ create_profile_bundle: admAssigned }] } = await client.query(
      `SELECT public.create_profile_bundle($1::jsonb)`,
      [makePayload(`GLS-45AD1-${suffix}`, { assigned_matchmaker_id: nadeemId })]
    );
    assert.equal(admAssigned.profile.assigned_matchmaker_id, nadeemId);
    assert.equal(admAssigned.profile.created_by, adminId);

    for (const invalidTarget of [custAId, suspStaffId, randomGhostUuid]) {
      await expectSqlRejects(
        client,
        () => client.query(
          `SELECT public.create_profile_bundle($1::jsonb)`,
          [makePayload(`GLS-45ADB-${suffix}`, { assigned_matchmaker_id: invalidTarget })]
        ),
        /INVALID_MATCHMAKER_IDENTITY/i,
        `Admin cannot assign invalid/customer/suspended UUID (${invalidTarget})`
      );
    }
    await resetJwtContext(client);

    // E. CUSTOMER A: NULL assigned_matchmaker_id permitted; forging staff UUID or 'nadeem' denied
    await setJwtContext(client, 'customer', custAId);
    const { rows: [{ create_profile_bundle: custCreated }] } = await client.query(
      `SELECT public.create_profile_bundle($1::jsonb)`,
      [makePayload(`GLS-45CA1-${suffix}`, { status: 'active', source: 'walk_in', account_id: custBId })]
    );
    assert.equal(custCreated.profile.assigned_matchmaker_id, null);
    assert.equal(custCreated.profile.status, 'pending_review');
    assert.equal(custCreated.profile.source, 'direct_web');
    assert.equal(custCreated.profile.account_id, custAId);
    assert.equal(custCreated.profile.created_by, custAId);

    await expectSqlRejects(
      client,
      () => client.query(
        `SELECT public.create_profile_bundle($1::jsonb)`,
        [makePayload(`GLS-45CAB-${suffix}`, { assigned_matchmaker_id: nadeemId })]
      ),
      /UNAUTHORIZED_MATCHMAKER_ASSIGNMENT/i,
      'Customer cannot self-assign a matchmaker UUID'
    );

    await expectSqlRejects(
      client,
      () => client.query(
        `SELECT public.create_profile_bundle($1::jsonb)`,
        [makePayload(`GLS-45CAL-${suffix}`, { assigned_matchmaker_id: 'nadeem' })]
      ),
      /INVALID_MATCHMAKER_ID/i,
      'Customer sending human label must be rejected'
    );

    // Direct SQL INSERT & UPDATE by customer A must also forbid assigned_matchmaker_id
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.profiles (reference_code, full_name, display_name, gender, age, height_inches, height_display, marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title, hometown, current_city, residence_area, status, source, contact_person, contact_phone, representative_consent_certified, assigned_matchmaker_id, account_id, created_by)
         VALUES ($1,'Cust Forge','Cust F.','female',24,63,'5''3"','never_married','Islam','Sunni','Syed','BS','IT','Dev','Dev','Lahore','Lahore','Gulberg','pending_review','direct_web','Self','+92 300 5550011',TRUE,$2,$3,$3)`,
        [`GLS-45CF-${suffix}`, nadeemId, custAId]
      ),
      /row-level security/i,
      'Customer direct insert cannot forge assigned_matchmaker_id'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `UPDATE public.profiles SET assigned_matchmaker_id = $1 WHERE id = $2`,
        [nadeemId, custCreated.profile.id]
      ),
      /row-level security/i,
      'Customer update cannot mutate assigned_matchmaker_id'
    );
    await resetJwtContext(client);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end().catch(() => {});
  }
});

// =============================================================================
// 3. Live PostgREST HTTP Integration (Staff, Customer, Missing Session)
// =============================================================================

test('T-045 Live PostgREST HTTP: create_profile_bundle enforces UUID derivation and denies labels/forgeries end-to-end', async (t) => {
  if (!ENV_CFG.SUPABASE_URL || !ENV_CFG.SUPABASE_ANON_KEY || !ENV_CFG.SUPABASE_SERVICE_ROLE_KEY || !ENV_CFG.DATABASE_URL) {
    t.skip('Staging PostgREST / Auth / DB credentials missing');
    return;
  }

  const sbAdmin = createClient(ENV_CFG.SUPABASE_URL, ENV_CFG.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const authProbe = await sbAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (authProbe.error) {
    t.skip(`Staging Auth admin unavailable: ${authProbe.error.message}`);
    return;
  }

  const pgClient = await createPgClient();
  const tag = randomUUID().slice(0, 8);
  const createdUserIds = [];
  const createdProfileIds = [];

  async function makeActor(role) {
    const email = `t045.${role}.${tag}.${randomUUID().slice(0, 4)}@example.invalid`;
    const password = `T045!${randomUUID()}`;
    const { data, error } = await sbAdmin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(error, null);
    const userId = data.user.id;
    createdUserIds.push(userId);
    await pgClient.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES ($1,$2,'T045 Synth','en','active')`,
      [userId, email]
    );
    await pgClient.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1,$2::public.app_role)`, [userId, role]);

    const client = createClient(ENV_CFG.SUPABASE_URL, ENV_CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null);
    return { userId, client };
  }

  const baseProfile = (refCode, extra = {}) => ({
    reference_code: refCode,
    full_name: 'Hira Synthetic T045',
    display_name: 'Hira T.',
    gender: 'female',
    age: 26,
    height_inches: 64,
    height_display: '5\'4"',
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Sunni',
    caste: 'Qureshi',
    education_level: 'BS',
    education_field: 'CS',
    occupation: 'Engineer',
    job_title: 'QA Engineer',
    hometown: 'Islamabad',
    current_city: 'Islamabad',
    residence_area: 'F-10',
    contact_person: 'Father Synthetic',
    contact_phone: '+92 300 4550001',
    preferred_contact_method: 'whatsapp',
    photo_permission_granted: false,
    representative_consent_certified: true,
    ...extra,
  });

  try {
    const sbAnon = createClient(ENV_CFG.SUPABASE_URL, ENV_CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const mm = await makeActor('matchmaker');
    const cust = await makeActor('customer');

    // Missing session (anon) denied
    const anonRes = await sbAnon.rpc('create_profile_bundle', {
      p_profile: baseProfile(`GLS-H45AN-${tag}`),
    });
    assert.ok(anonRes.error, 'Anonymous caller must fail closed over PostgREST');

    // Staff omitting assigned_matchmaker_id -> derives matchmaker auth.uid()
    const mmOk = await mm.client.rpc('create_profile_bundle', {
      p_profile: baseProfile(`GLS-H45MM-${tag}`),
    });
    assert.equal(mmOk.error, null, `Staff intake failed: ${mmOk.error?.message}`);
    assert.equal(mmOk.data.profile.assigned_matchmaker_id, mm.userId);
    assert.equal(mmOk.data.profile.reference_code, `GLS-H45MM-${tag}`);
    createdProfileIds.push(mmOk.data.profile.id);

    // Staff sending human label 'nadeem' denied cleanly over PostgREST
    const mmLabelErr = await mm.client.rpc('create_profile_bundle', {
      p_profile: baseProfile(`GLS-H45LB-${tag}`, { assigned_matchmaker_id: 'nadeem' }),
    });
    assert.ok(mmLabelErr.error);
    assert.match(mmLabelErr.error.message, /INVALID_MATCHMAKER_ID/i);

    // Customer self-service succeeds with assigned_matchmaker_id: null and rejects forged staff UUID
    const custForge = await cust.client.rpc('create_profile_bundle', {
      p_profile: baseProfile(`GLS-H45FG-${tag}`, { assigned_matchmaker_id: mm.userId }),
    });
    assert.ok(custForge.error);
    assert.match(custForge.error.message, /UNAUTHORIZED_MATCHMAKER_ASSIGNMENT/i);

    const custOk = await cust.client.rpc('create_profile_bundle', {
      p_profile: baseProfile(`GLS-H45CU-${tag}`),
    });
    assert.equal(custOk.error, null, `Customer self-service intake failed: ${custOk.error?.message}`);
    assert.equal(custOk.data.profile.assigned_matchmaker_id, null);
    assert.equal(custOk.data.profile.status, 'pending_review');
    assert.equal(custOk.data.profile.source, 'direct_web');
    assert.equal(custOk.data.profile.account_id, cust.userId);
    createdProfileIds.push(custOk.data.profile.id);
  } finally {
    for (const pid of createdProfileIds) {
      await pgClient.query(`DELETE FROM public.profiles WHERE id = $1`, [pid]).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await pgClient.query(`DELETE FROM public.user_roles WHERE user_id = $1`, [uid]).catch(() => {});
      await pgClient.query(`DELETE FROM public.user_profiles WHERE id = $1`, [uid]).catch(() => {});
      await sbAdmin.auth.admin.deleteUser(uid).catch(() => {});
    }
    await pgClient.end().catch(() => {});
  }
});
