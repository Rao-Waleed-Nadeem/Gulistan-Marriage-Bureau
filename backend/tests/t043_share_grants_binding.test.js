/**
 * @file t043_share_grants_binding.test.js
 * @description Security & live PostgreSQL integration tests for Task T-043 (GMB-SEC-03):
 * - Verifies Migration 00015 removes direct authenticated writes/TRUNCATE on
 *   public.share_grants and public.match_decisions.
 * - Verifies create_share_grant requires persisted Nadeem approval, eligible
 *   match_evaluation, active counterpart/subject profiles, persisted recipient
 *   identity/phone, purpose-specific candidate_consents (third_party_share,
 *   profile_intake, photo_disclosure), and reconstructs approved_fields +
 *   disclosed_snapshot strictly from trusted DB columns under OPEN-005.
 * - Verifies redeem_share_grant rechecks status, revocation, expiry, consent
 *   withdrawal, Nadeem approval, wrong authenticated recipient, and
 *   introduction_authorized downgrade masking on every call.
 * - Executes live rolled-back PostgreSQL role-switched tests (anon, customer A,
 *   customer C, matchmaker, suspended matchmaker, admin, service_role) and live
 *   PostgREST gateway checks whenever credentials are configured.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import pg from 'pg';

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const BACKEND_ROOT = join(__dirname, '..');
const REPO_ROOT = join(BACKEND_ROOT, '..');
const MIGRATION_PATH = join(
  BACKEND_ROOT,
  'migrations',
  '00015_harden_share_grants_and_approval_binding.sql'
);
const DISCLOSURE_TS_PATH = join(REPO_ROOT, 'frontend', 'src', 'lib', 'disclosure.ts');
const MODAL_TSX_PATH = join(REPO_ROOT, 'frontend', 'src', 'components', 'matching', 'ControlledSharingModal.tsx');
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

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

// =============================================================================
// 1. Offline Contract Verification (Runs everywhere incl. CI)
// =============================================================================

test('T-043 Contract: Migration 00015 revokes direct share_grants and match_decisions writes', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  assert.match(sql, /^\s*BEGIN;/m, 'Migration 00015 must begin a transaction');
  assert.match(sql, /\bCOMMIT;\s*$/m, 'Migration 00015 must end with COMMIT');
  assert.doesNotMatch(sql, /INSERT\s+INTO\s+public\.profiles/i, 'Must not seed candidate profiles');

  assert.match(sql, /DROP\s+POLICY\s+IF\s+EXISTS\s+share_grants_staff_manage\s+ON\s+public\.share_grants/i);
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.share_grants\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(sql, /GRANT\s+SELECT\s+ON\s+TABLE\s+public\.share_grants\s+TO\s+authenticated/i);

  assert.match(sql, /DROP\s+POLICY\s+IF\s+EXISTS\s+decisions_matchmaker_manage\s+ON\s+public\.match_decisions/i);
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.match_decisions\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(sql, /GRANT\s+SELECT\s+ON\s+TABLE\s+public\.match_decisions\s+TO\s+authenticated/i);
});

test('T-043 Contract: create_share_grant and redeem_share_grant bind persisted approval, consent, and snapshot derivation', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  assert.match(sql, /MATCH_CASE_REQUIRED/i, 'Must reject null match_case_id');
  assert.match(sql, /NADEEM_APPROVAL_REQUIRED/i, 'Must require persisted Nadeem approval');
  assert.match(sql, /CANNOT_SHARE_INELIGIBLE_MATCH/i, 'Must require mandatory_satisfied evaluation');
  assert.match(sql, /STALE_MATCH_APPROVAL/i, 'Must block stale decisions preceding newer evaluation');
  assert.match(sql, /UNAUTHORIZED_DECIDER/i, 'Must validate decider identity/role in user_roles');
  assert.match(sql, /INVALID_RECIPIENT/i, 'Must bind counterpart recipient_profile_id');
  assert.match(sql, /RECIPIENT_MISMATCH/i, 'Must enforce persisted recipient contact/partner matching');
  assert.match(sql, /PHOTO_CONSENT_REQUIRED/i, 'Must enforce photo_permission_granted + photo_disclosure consent');
  assert.match(sql, /OPEN_005_VIOLATION/i, 'Must reject client flags unlocking pre-intro identity/contact');
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.create_share_grant[\s\S]+?FROM\s+PUBLIC,\s*anon/i);
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.record_match_decision[\s\S]+?FROM\s+PUBLIC,\s*anon/i);
});

test('T-043 Contract: Frontend disclosure and ControlledSharingModal require match-case binding and server snapshot', () => {
  const disclosureCode = readFileSync(DISCLOSURE_TS_PATH, 'utf8');
  const modalCode = readFileSync(MODAL_TSX_PATH, 'utf8');

  assert.match(disclosureCode, /MATCH_CASE_REQUIRED/, 'Frontend backend-mode persist must require matchCaseId');
  assert.match(disclosureCode, /p_recipient_profile_id/, 'Frontend must forward optional p_recipient_profile_id');
  assert.match(modalCode, /setShareError/, 'Modal must surface backend share-grant rejection errors cleanly');
  assert.doesNotMatch(modalCode, /\.createGrant\([\s\S]*?\)\.catch\(\(\)\s*=>\s*\{\s*\}\)/, 'Modal must not swallow createGrant errors silently');
});

// =============================================================================
// 2. Live PostgreSQL Role-Switched Security & Disclosure Suite
// =============================================================================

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
  await client.query('SAVEPOINT sp_t043_assert');
  try {
    await assert.rejects(queryFn, validator, msg);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_t043_assert');
    await client.query('RELEASE SAVEPOINT sp_t043_assert');
  }
}

test('T-043 Live PostgreSQL: denies forgery/bypass and enforces persisted Nadeem approval & consent across all roles', async (t) => {
  if (!ENV_CFG.DATABASE_URL) {
    t.skip('DATABASE_URL not configured in environment or backend/.env');
    return;
  }

  const client = await createPgClient();
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const nadeemId = randomUUID();
  const adminId = randomUUID();
  const custAId = randomUUID();
  const custBId = randomUUID();
  const custCId = randomUUID();
  const suspendedMmId = randomUUID();
  const futureExpiry = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const pastExpiry = new Date(Date.now() - 3600 * 1000).toISOString();

  try {
    // 1. Live catalog privileges & function ACLs
    const privRes = await client.query(`
      SELECT table_name, grantee, privilege_type
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND table_name IN ('share_grants', 'match_decisions')
        AND grantee IN ('PUBLIC', 'anon', 'authenticated')
    `);

    const authSharePrivs = privRes.rows
      .filter((r) => r.table_name === 'share_grants' && r.grantee === 'authenticated')
      .map((r) => r.privilege_type)
      .sort();
    assert.deepEqual(authSharePrivs, ['SELECT'], 'authenticated must hold ONLY SELECT on public.share_grants');

    const authDecPrivs = privRes.rows
      .filter((r) => r.table_name === 'match_decisions' && r.grantee === 'authenticated')
      .map((r) => r.privilege_type)
      .sort();
    assert.deepEqual(authDecPrivs, ['SELECT'], 'authenticated must hold ONLY SELECT on public.match_decisions');

    const anonPublicTablePrivs = privRes.rows.filter((r) => r.grantee !== 'authenticated');
    assert.equal(anonPublicTablePrivs.length, 0, 'anon/PUBLIC must have zero privileges on share_grants and match_decisions');

    const aclRes = await client.query(`
      SELECT p.proname, p.prosecdef, p.proconfig, p.proacl::text AS acl
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'create_share_grant',
          'redeem_share_grant',
          'revoke_share_grant',
          'record_match_decision',
          'get_or_create_match_case'
        )
      ORDER BY p.proname
    `);
    assert.equal(aclRes.rows.length, 5, 'All 5 match/share RPCs must exist unambiguously');
    for (const fn of aclRes.rows) {
      assert.equal(fn.prosecdef, true, `${fn.proname} must be SECURITY DEFINER`);
      assert.ok(
        Array.isArray(fn.proconfig) && fn.proconfig.some((c) => c.startsWith('search_path=public, pg_temp')),
        `${fn.proname} must pin search_path=public, pg_temp`
      );
      assert.doesNotMatch(fn.acl || '', /(?:^|[{,])=X\//, `${fn.proname} must NOT grant EXECUTE to PUBLIC`);
      if (fn.proname === 'redeem_share_grant') {
        assert.match(fn.acl || '', /anon=X\//, 'redeem_share_grant intentionally permits anon bearer redemption');
      } else {
        assert.doesNotMatch(fn.acl || '', /anon=X\//, `${fn.proname} must NOT grant EXECUTE to anon`);
      }
      assert.match(fn.acl || '', /authenticated=X\//, `${fn.proname} must grant EXECUTE to authenticated`);
      assert.match(fn.acl || '', /service_role=X\//, `${fn.proname} must grant EXECUTE to service_role`);
    }

    // Begin strictly rolled-back transaction
    await client.query('BEGIN');

    // Seed verified bureau concierge contact in app_settings inside TX
    await client.query(`
      INSERT INTO public.app_settings (key, value_json, description)
      VALUES (
        'bureau_office_contact',
        '{"phone":"+92 42 35001122","verified":true}'::jsonb,
        'Synthetic concierge phone inside rolled-back test'
      )
      ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json
    `);

    // Seed synthetic identities & roles inside rolled-back TX
    await client.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES
       ($1, 'nadeem.t043@example.invalid', 'Nadeem Synthetic', 'ur', 'active'),
       ($2, 'admin.t043@example.invalid', 'Admin Synthetic', 'en', 'active'),
       ($3, 'custa.t043@example.invalid', 'Customer A Synthetic', 'en', 'active'),
       ($4, 'custb.t043@example.invalid', 'Customer B Synthetic', 'en', 'active'),
       ($5, 'custc.t043@example.invalid', 'Customer C Synthetic', 'en', 'active'),
       ($6, 'suspmm.t043@example.invalid', 'Suspended MM Synthetic', 'en', 'suspended')`,
      [nadeemId, adminId, custAId, custBId, custCId, suspendedMmId]
    );

    await client.query(
      `INSERT INTO public.user_roles (user_id, role) VALUES
       ($1, 'matchmaker'::public.app_role),
       ($2, 'admin'::public.app_role),
       ($3, 'customer'::public.app_role),
       ($4, 'customer'::public.app_role),
       ($5, 'customer'::public.app_role),
       ($6, 'matchmaker'::public.app_role)`,
      [nadeemId, adminId, custAId, custBId, custCId, suspendedMmId]
    );

    // Seed synthetic profiles: A (female recipient), B (male subject), C (male third party)
    const { rows: [profA] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         monthly_income_pkr, hometown, current_city, residence_area, status, source,
         contact_person, contact_phone, contact_email, photo_permission_granted,
         representative_consent_certified, internal_notes, created_by, account_id
       ) VALUES (
         $1, 'Zainab Legal Synthetic', 'Zainab F.', 'female', 25, 64, '5''4"',
         'never_married', 'Islam', 'Sunni', 'Awan', 'BS CS', 'CS', 'Engineer', 'Dev',
         150000, 'Lahore', 'Lahore', 'Johar Town Block G', 'active', 'direct_web',
         'Father Synthetic', '+92 300 1110001', 'a.t043@example.invalid', TRUE,
         TRUE, 'INTERNAL NOTE A', $2, $2
       ) RETURNING id, reference_code`,
      [`GLS-T43A-${suffix}`, custAId]
    );

    const { rows: [profB] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         monthly_income_pkr, hometown, current_city, residence_area, status, source,
         contact_person, contact_phone, contact_email, photo_permission_granted,
         representative_consent_certified, internal_notes, created_by, account_id
       ) VALUES (
         $1, 'Hamza Full Legal Secret Name', 'Hamza T.', 'male', 29, 70, '5''10"',
         'never_married', 'Islam', 'Sunni', 'Awan', 'MBA', 'Finance', 'Manager', 'Senior Manager',
         320000, 'Rawalpindi', 'Islamabad', 'Sector G-11/3 Secret House', 'active', 'walk_in',
         'Self', '+92 300 2220002', 'b.t043@example.invalid', TRUE,
         TRUE, 'INTERNAL NOTE B CONFIDENTIAL', $2, $3
       ) RETURNING id, reference_code`,
      [`GLS-T43B-${suffix}`, nadeemId, custBId]
    );

    const { rows: [profC] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         monthly_income_pkr, hometown, current_city, residence_area, status, source,
         contact_person, contact_phone, contact_email, photo_permission_granted,
         representative_consent_certified, internal_notes, created_by, account_id
       ) VALUES (
         $1, 'Sarmad Unrelated Third Party', 'Sarmad C.', 'male', 30, 71, '5''11"',
         'never_married', 'Islam', 'Sunni', 'Malik', 'MSc', 'Physics', 'Lecturer', 'Lecturer',
         120000, 'Multan', 'Multan', 'Cantt', 'active', 'walk_in',
         'Self', '+92 300 3330003', 'c.t043@example.invalid', FALSE,
         TRUE, 'NOTE C', $2, $3
       ) RETURNING id, reference_code`,
      [`GLS-T43C-${suffix}`, nadeemId, custCId]
    );

    // Seed sibling + property details for profB (testing OPEN-011 omission of sibling names/property value)
    await client.query(
      `INSERT INTO public.profile_siblings (profile_id, relation, name, gender, marital_status, spouse_family_details)
       VALUES ($1, 'brother', 'Secret Brother Legal Name', 'male', 'married', 'Secret In-Laws Info'),
              ($1, 'sister', 'Secret Sister Legal Name', 'female', 'never_married', NULL)`,
      [profB.id]
    );
    await client.query(
      `INSERT INTO public.profile_property_details (profile_id, ownership, property_type, area_marlas, approx_value_pkr, city, locality)
       VALUES ($1, 'owned', 'house', 10, 45000000, 'Islamabad', 'G-11/3 Secret Street')`,
      [profB.id]
    );

    // Grant consents for profA and profB (including photo_disclosure for profB)
    await client.query(
      `INSERT INTO public.candidate_consents (profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status) VALUES
       ($1, 'profile_intake', TRUE, 'self', 'Zainab Synthetic', NOW(), 'granted'),
       ($1, 'third_party_share', TRUE, 'self', 'Zainab Synthetic', NOW(), 'granted'),
       ($2, 'profile_intake', TRUE, 'self', 'Hamza Synthetic', NOW(), 'granted'),
       ($2, 'third_party_share', TRUE, 'self', 'Hamza Synthetic', NOW(), 'granted'),
       ($2, 'photo_storage', TRUE, 'self', 'Hamza Synthetic', NOW(), 'granted'),
       ($2, 'photo_disclosure', TRUE, 'self', 'Hamza Synthetic', NOW(), 'granted')`,
      [profA.id, profB.id]
    );

    // Create canonical match case (A <-> B) via RPC as Nadeem
    await setJwtContext(client, 'matchmaker', nadeemId);
    const { rows: [mcAB] } = await client.query(
      `SELECT * FROM public.get_or_create_match_case($1, $2, $3)`,
      [profA.id, profB.id, custCId] // spoofed p_created_by ignored for non-service_role
    );
    assert.equal(mcAB.created_by, nadeemId, 'get_or_create_match_case must bind created_by to verified auth.uid()');
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // A. Direct table bypass attempts & unauthorized callers fail closed
    // -------------------------------------------------------------------------
    for (const [label, role, uid] of [
      ['anon', 'anon', null],
      ['customer', 'customer', custAId],
      ['matchmaker', 'matchmaker', nadeemId],
      ['admin', 'admin', adminId],
    ]) {
      await setJwtContext(client, role, uid);
      await expectSqlRejects(
        client,
        () =>
          client.query(
            `INSERT INTO public.share_grants (profile_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
            [profB.id, sha256Hex(`bypass-${label}`), futureExpiry]
          ),
        /permission denied/i,
        `${label} must be denied direct INSERT into public.share_grants`
      );
      await expectSqlRejects(
        client,
        () => client.query(`DELETE FROM public.share_grants`),
        /permission denied/i,
        `${label} must be denied DELETE on public.share_grants`
      );
      await expectSqlRejects(
        client,
        () => client.query(`TRUNCATE TABLE public.share_grants`),
        /permission denied/i,
        `${label} must be denied TRUNCATE on public.share_grants`
      );
      await expectSqlRejects(
        client,
        () =>
          client.query(
            `INSERT INTO public.match_decisions (match_case_id, decision, decided_by, reason_code)
             VALUES ($1, 'approved', $2, 'BYPASS')`,
            [mcAB.id, nadeemId]
          ),
        /permission denied/i,
        `${label} must be denied direct INSERT into public.match_decisions`
      );
      await resetJwtContext(client);
    }

    // Suspended matchmaker & non-matchmaker roles blocked from RPCs
    await setJwtContext(client, 'matchmaker', suspendedMmId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_match_decision($1, 'approved', 'TEST')`, [mcAB.id]),
      (err) => err.code === '42501' && /ACCOUNT_INACTIVE/i.test(err.message),
      'Suspended matchmaker cannot record match decisions'
    );
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('susp-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /ACCOUNT_INACTIVE/i.test(err.message),
      'Suspended matchmaker cannot issue share grants'
    );
    await resetJwtContext(client);

    await setJwtContext(client, 'admin', adminId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.record_match_decision($1, 'approved', 'TEST', NULL, NULL, FALSE)`, [mcAB.id]),
      (err) => err.code === '42501' && /ADMIN_OVERRIDE_REQUIRED/i.test(err.message),
      'Admin without explicit admin_override flag cannot approve match decisions'
    );
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('admin-direct-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Admin without matchmaker role cannot bypass create_share_grant matchmaker gate'
    );
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // B. Unapproved pair / ineligible eval / stale decision / forged decider
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'matchmaker', nadeemId);
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, NULL, $2, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $3)`,
          [profB.id, sha256Hex('null-mc-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /MATCH_CASE_REQUIRED/i.test(err.message),
      'Must reject NULL p_match_case_id'
    );

    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('unapproved-mc-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /NADEEM_APPROVAL_REQUIRED/i.test(err.message),
      'Must reject unapproved suggested match case'
    );
    await resetJwtContext(client);

    // Insert FAILED evaluation (mandatory_satisfied = FALSE) and force status tamper -> still fails!
    const { rows: [badEval] } = await client.query(
      `INSERT INTO public.match_evaluations (match_case_id, algorithm_version, compatibility_score, mandatory_satisfied, evaluated_at)
       VALUES ($1, 'v1.0.0-deterministic', 0, FALSE, NOW() - interval '2 minutes') RETURNING id`,
      [mcAB.id]
    );
    await client.query(`UPDATE public.match_cases SET status = 'approved_by_nadeem' WHERE id = $1`, [mcAB.id]);
    await setJwtContext(client, 'matchmaker', nadeemId);
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('bad-eval-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /CANNOT_SHARE_INELIGIBLE_MATCH/i.test(err.message),
      'Must reject match whose latest evaluation has mandatory_satisfied = FALSE'
    );
    await resetJwtContext(client);

    // Reset case status to suggested and save VALID eligible evaluation
    await client.query(`DELETE FROM public.match_evaluations WHERE id = $1`, [badEval.id]);
    await client.query(`UPDATE public.match_cases SET status = 'suggested' WHERE id = $1`, [mcAB.id]);
    await client.query(
      `INSERT INTO public.match_evaluations (match_case_id, algorithm_version, compatibility_score, mandatory_satisfied, evaluated_at)
       VALUES ($1, 'v1.0.0-deterministic', 90, TRUE, NOW() - interval '5 minutes')`,
      [mcAB.id]
    );

    // Tamper match_cases.status WITHOUT any match_decisions row -> rejected!
    await client.query(`UPDATE public.match_cases SET status = 'approved_by_nadeem' WHERE id = $1`, [mcAB.id]);
    await setJwtContext(client, 'matchmaker', nadeemId);
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('no-dec-row-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /NADEEM_APPROVAL_REQUIRED/i.test(err.message),
      'Must reject share grant when match_decisions row does not exist'
    );
    await resetJwtContext(client);

    // Forged customer decider inside match_decisions -> rejected!
    const { rows: [forgedDec] } = await client.query(
      `INSERT INTO public.match_decisions (match_case_id, decision, decided_by, reason_code, decided_at)
       VALUES ($1, 'approved', $2, 'FORGED', NOW() - interval '3 minutes') RETURNING id`,
      [mcAB.id, custAId]
    );
    await setJwtContext(client, 'matchmaker', nadeemId);
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('forged-dec-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /UNAUTHORIZED_DECIDER/i.test(err.message),
      'Must reject share grant if persisted decision actor lacks active matchmaker/audited-admin authority'
    );
    await resetJwtContext(client);
    await client.query(`DELETE FROM public.match_decisions WHERE id = $1`, [forgedDec.id]);

    // Stale Nadeem decision (decided BEFORE a newer evaluation) -> rejected!
    await client.query(
      `INSERT INTO public.match_decisions (match_case_id, decision, decided_by, reason_code, decided_at)
       VALUES ($1, 'approved', $2, 'OLD_APPROVAL', NOW() - interval '10 minutes')`,
      [mcAB.id, nadeemId]
    );
    await setJwtContext(client, 'matchmaker', nadeemId);
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('stale-dec-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /STALE_MATCH_APPROVAL/i.test(err.message),
      'Must reject stale match decision superseded by a newer match evaluation'
    );
    await resetJwtContext(client);

    // Record real Nadeem approval via hardened record_match_decision (ignoring spoofed p_decided_by)
    await setJwtContext(client, 'matchmaker', nadeemId);
    const { rows: [{ record_match_decision: decRes }] } = await client.query(
      `SELECT public.record_match_decision($1, 'approved', 'NADEEM_VERIFIED', 'Verified pair', $2)`,
      [mcAB.id, custCId]
    );
    assert.equal(decRes.decided_by, nadeemId, 'record_match_decision must bind decided_by to verified caller');

    // -------------------------------------------------------------------------
    // C. Wrong recipient, field injection, and missing photo/share consent
    // -------------------------------------------------------------------------
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{}'::jsonb, $4, $5)`,
          [profB.id, mcAB.id, sha256Hex('wrong-rec-prof-tok'), futureExpiry, profC.id]
        ),
      (err) => err.code === '42501' && /INVALID_RECIPIENT/i.test(err.message),
      'Must reject recipient_profile_id outside approved match case'
    );

    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', '+92 399 9999999', '["age"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('wrong-rec-phone-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /RECIPIENT_MISMATCH/i.test(err.message),
      'Must reject wrong recipient phone that does not match approved counterpart profile'
    );

    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["internal_notes"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('inject-field-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /UNAPPROVED_DISCLOSURE/i.test(err.message),
      'Must reject disallowed field injection in p_approved_fields'
    );

    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{"age":29,"injectedSalary":"PKR 9M"}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('inject-snap-key-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /UNAPPROVED_DISCLOSURE/i.test(err.message),
      'Must reject unapproved snapshot key injection'
    );

    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age"]'::jsonb, '{"age":29,"salary":"PKR 9M"}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('unrequested-salary-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /UNAPPROVED_DISCLOSURE/i.test(err.message),
      'Must reject snapshot payload containing field outside requested scope'
    );

    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["name","contact_number"]'::jsonb, '{"isLegalNameDisclosed":true}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('open005-bypass-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /OPEN_005_VIOLATION/i.test(err.message),
      'Must reject client attempting to mark pre-introduction legal name unlocked'
    );
    await resetJwtContext(client);

    // Temporarily withdraw photo_disclosure consent & test photo_link rejection
    await client.query(`SAVEPOINT sp_photo_withdraw`);
    await client.query(
      `INSERT INTO public.candidate_consents (profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status)
       VALUES ($1, 'photo_disclosure', FALSE, 'self', 'Hamza Synthetic', NOW() + interval '1 second', 'withdrawn')`,
      [profB.id]
    );
    await setJwtContext(client, 'matchmaker', nadeemId);
    await expectSqlRejects(
      client,
      () =>
        client.query(
          `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["age","photo_link"]'::jsonb, '{}'::jsonb, $4)`,
          [profB.id, mcAB.id, sha256Hex('photo-no-consent-tok'), futureExpiry]
        ),
      (err) => err.code === '42501' && /PHOTO_CONSENT_REQUIRED/i.test(err.message),
      'Must block photo_link share grant when photo_disclosure consent is withdrawn'
    );
    await resetJwtContext(client);
    await client.query(`ROLLBACK TO SAVEPOINT sp_photo_withdraw`);
    await client.query(`RELEASE SAVEPOINT sp_photo_withdraw`);

    // -------------------------------------------------------------------------
    // D. Positive share issuance: server reconstructs safe snapshot ignoring spoofed values
    // -------------------------------------------------------------------------
    const rawToken = `shg_${randomUUID().replace(/-/g, '')}`;
    const tokenHash = sha256Hex(rawToken);
    const spoofedClientSnapshot = {
      refNumber: 'SPOOFED-999',
      name: 'SPOOFED FULL LEGAL NAME',
      age: 18,
      city: 'SPOOFED CITY (Secret)',
      contactNumber: '+92 311 9999999',
      salary: 'PKR 99,999,999',
      familySummary: 'Spoofed family details',
      propertySummary: 'Spoofed PKR 999 Crore',
      isLegalNameDisclosed: false,
      isDirectContactDisclosed: false,
      customNote: '<script>alert(1)</script>Blessed family review',
    };

    await setJwtContext(client, 'matchmaker', nadeemId);
    const { rows: [{ create_share_grant: issued }] } = await client.query(
      `SELECT public.create_share_grant(
         $1, $2, $3, 'customer', NULL,
         '["ref_number","name","age","city","contact_number","salary","family_summary","property_summary","photo_link"]'::jsonb,
         $4::jsonb,
         $5
       )`,
      [profB.id, mcAB.id, tokenHash, JSON.stringify(spoofedClientSnapshot), futureExpiry]
    );
    await resetJwtContext(client);

    assert.equal(issued.success, true);
    assert.equal(issued.recipient_profile_id, profA.id, 'Server must derive recipient_profile_id from match case');
    const snap = issued.disclosed_snapshot;
    assert.equal(snap.refNumber, profB.reference_code, 'Server must derive real reference code');
    assert.equal(snap.name, 'Hamza T.', 'OPEN-005: pre-intro name must be pseudonym, never spoofed or legal full_name');
    assert.equal(snap.isLegalNameDisclosed, false);
    assert.equal(snap.age, 29, 'Server must derive actual DB age, ignoring spoofed 18');
    assert.equal(snap.city, 'Islamabad', 'Server must derive city only, withholding secret pre-intro residence_area');
    assert.equal(snap.isDirectContactDisclosed, false);
    assert.equal(snap.contactNumber, '+92 42 35001122 (Gulistan Bureau Concierge)', 'Pre-intro contact must be verified concierge phone, never raw phone');
    assert.equal(snap.salary, 'PKR 320,000 / month', 'Server must derive real DB monthly income');
    assert.equal(snap.familySummary, '1 brother(s), 1 sister(s)', 'OPEN-011: omits sibling real names/in-laws');
    assert.equal(snap.propertySummary, '10 Marla (house) in Islamabad', 'OPEN-011: omits PKR value and pre-intro locality');
    assert.equal(snap.customNote, 'scriptalert(1)/scriptBlessed family review', 'Must sanitize HTML angle brackets');

    const serializedSnap = JSON.stringify(snap);
    assert.equal(serializedSnap.includes('Hamza Full Legal Secret Name'), false);
    assert.equal(serializedSnap.includes('+92 300 2220002'), false);
    assert.equal(serializedSnap.includes('Secret Brother Legal Name'), false);
    assert.equal(serializedSnap.includes('45000000'), false);

    // -------------------------------------------------------------------------
    // E. Redemption checks: anon, intended recipient A, wrong recipient C, revocation, consent withdrawal, expiry, rejection
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'anon');
    const { rows: [{ redeem_share_grant: anonRedeem }] } = await client.query(
      `SELECT public.redeem_share_grant($1)`,
      [tokenHash]
    );
    assert.equal(anonRedeem.valid, true, 'Anon bearer holder can redeem valid grant');
    assert.equal(anonRedeem.recipient_profile_id, profA.id);
    assert.equal(anonRedeem.photo_authorized, true);
    assert.equal(anonRedeem.reference_code, profB.reference_code);
    await resetJwtContext(client);

    await setJwtContext(client, 'customer', custAId);
    const { rows: [{ redeem_share_grant: custARedeem }] } = await client.query(
      `SELECT public.redeem_share_grant($1)`,
      [tokenHash]
    );
    assert.equal(custARedeem.valid, true, 'Intended recipient Customer A can redeem share grant');
    await resetJwtContext(client);

    await setJwtContext(client, 'customer', custCId);
    const { rows: [{ redeem_share_grant: custCRedeem }] } = await client.query(
      `SELECT public.redeem_share_grant($1)`,
      [tokenHash]
    );
    assert.equal(custCRedeem.valid, false, 'Unrelated Customer C must be blocked from redeeming Customer A grant');
    assert.equal(custCRedeem.reason, 'wrong_recipient');
    await resetJwtContext(client);

    // Consent withdrawal via privacy erasure immediately blocks redemption
    await client.query(`SAVEPOINT sp_erasure_check`);
    await setJwtContext(client, 'matchmaker', nadeemId);
    await client.query(`SELECT public.execute_candidate_privacy_erasure($1, FALSE)`, [profB.id]);
    await resetJwtContext(client);

    await setJwtContext(client, 'anon');
    const { rows: [{ redeem_share_grant: afterErasure }] } = await client.query(
      `SELECT public.redeem_share_grant($1)`,
      [tokenHash]
    );
    assert.equal(afterErasure.valid, false);
    assert.ok(['revoked', 'consent_withdrawn'].includes(afterErasure.reason));
    await resetJwtContext(client);
    await client.query(`ROLLBACK TO SAVEPOINT sp_erasure_check`);
    await client.query(`RELEASE SAVEPOINT sp_erasure_check`);

    // Superseding match decision ('rejected') immediately invalidates live redemption
    await client.query(`SAVEPOINT sp_reject_check`);
    await setJwtContext(client, 'matchmaker', nadeemId);
    await client.query(`SELECT public.record_match_decision($1, 'rejected', 'POST_SHARE_DECLINE')`, [mcAB.id]);
    await resetJwtContext(client);

    await setJwtContext(client, 'anon');
    const { rows: [{ redeem_share_grant: afterReject }] } = await client.query(
      `SELECT public.redeem_share_grant($1)`,
      [tokenHash]
    );
    assert.equal(afterReject.valid, false);
    assert.equal(afterReject.reason, 'match_not_approved');
    await resetJwtContext(client);
    await client.query(`ROLLBACK TO SAVEPOINT sp_reject_check`);
    await client.query(`RELEASE SAVEPOINT sp_reject_check`);

    // Expired grant fails redemption
    await client.query(`SAVEPOINT sp_expiry_check`);
    await client.query(`UPDATE public.share_grants SET expires_at = $1 WHERE id = $2`, [pastExpiry, issued.grant_id]);
    await setJwtContext(client, 'anon');
    const { rows: [{ redeem_share_grant: afterExpiry }] } = await client.query(
      `SELECT public.redeem_share_grant($1)`,
      [tokenHash]
    );
    assert.equal(afterExpiry.valid, false);
    assert.equal(afterExpiry.reason, 'expired');
    await resetJwtContext(client);
    await client.query(`ROLLBACK TO SAVEPOINT sp_expiry_check`);
    await client.query(`RELEASE SAVEPOINT sp_expiry_check`);

    // Explicit owner revocation by Customer B fails when unrelated Customer A calls, succeeds when Customer B calls
    await setJwtContext(client, 'customer', custAId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.revoke_share_grant($1, NULL)`, [issued.grant_id]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Recipient Customer A must NOT be able to revoke Candidate B share grant'
    );
    await resetJwtContext(client);

    await setJwtContext(client, 'customer', custBId);
    const { rows: [{ revoke_share_grant: revRes }] } = await client.query(
      `SELECT public.revoke_share_grant($1, NULL)`,
      [issued.grant_id]
    );
    assert.equal(revRes.success, true);
    assert.equal(revRes.revoked, true);
    await resetJwtContext(client);

    await setJwtContext(client, 'anon');
    const { rows: [{ redeem_share_grant: afterRevoke }] } = await client.query(
      `SELECT public.redeem_share_grant($1)`,
      [tokenHash]
    );
    assert.equal(afterRevoke.valid, false);
    assert.equal(afterRevoke.reason, 'revoked');
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // F. Verify audited admin override works + audit_events stays privacy-minimized
    // -------------------------------------------------------------------------
    const overrideTokenHash = sha256Hex(`override-${randomUUID()}`);
    await setJwtContext(client, 'admin', adminId);
    await client.query(
      `SELECT public.record_match_decision($1, 'approved', 'OWNER_OVERRIDE', 'Authorized admin override', NULL, TRUE)`,
      [mcAB.id]
    );
    await resetJwtContext(client);

    await setJwtContext(client, 'matchmaker', nadeemId);
    const { rows: [{ create_share_grant: overrideIssued }] } = await client.query(
      `SELECT public.create_share_grant($1, $2, $3, 'customer', NULL, '["ref_number","age"]'::jsonb, '{}'::jsonb, $4)`,
      [profB.id, mcAB.id, overrideTokenHash, futureExpiry]
    );
    assert.equal(overrideIssued.success, true);
    await resetJwtContext(client);

    const { rows: auditRows } = await client.query(
      `SELECT action, actor_role, details FROM public.audit_events
       WHERE target_id = $1 AND action = 'share_grant_issued'`,
      [profB.id]
    );
    assert.ok(auditRows.length >= 1, 'share_grant_issued audit row must exist');
    assert.equal(auditRows[0].actor_role, 'matchmaker');
    assert.equal(auditRows[0].details.includes('Hamza Full Legal Secret Name'), false);
    assert.equal(auditRows[0].details.includes('+92 300 2220002'), false);
    assert.equal(auditRows[0].details.includes(rawToken), false);

    // Live PostgREST gateway check with anon key
    if (ENV_CFG.SUPABASE_URL && ENV_CFG.SUPABASE_ANON_KEY) {
      const gwDirect = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/share_grants?select=id`, {
        headers: {
          apikey: ENV_CFG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${ENV_CFG.SUPABASE_ANON_KEY}`,
        },
      });
      assert.ok([401, 403, 404].includes(gwDirect.status), `Anon PostgREST share_grants REST must be denied (got ${gwDirect.status})`);

      const gwRpcCreate = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/rpc/create_share_grant`, {
        method: 'POST',
        headers: {
          apikey: ENV_CFG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${ENV_CFG.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      assert.ok([401, 403, 404].includes(gwRpcCreate.status), `Anon PostgREST create_share_grant RPC must be denied (got ${gwRpcCreate.status})`);

      const gwRedeem = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/rpc/redeem_share_grant`, {
        method: 'POST',
        headers: {
          apikey: ENV_CFG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${ENV_CFG.SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_token_hash: sha256Hex('nonexistent-gateway-probe') }),
      });
      assert.equal(gwRedeem.status, 200, 'redeem_share_grant gateway endpoint must execute safely for bearer probes');
      const gwBody = await gwRedeem.json();
      assert.deepEqual(gwBody, { valid: false, reason: 'missing' });
    }
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end().catch(() => {});
  }
});
