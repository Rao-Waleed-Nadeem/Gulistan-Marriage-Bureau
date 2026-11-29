/**
 * @file t041_search_disclosure.test.js
 * @description Security & PostgreSQL integration tests for Task T-041 (GMB-SEC-01):
 * - Verifies migration 00013 structural contracts and privilege hardening.
 * - Executes real role-switched PostgreSQL integration tests across anon,
 *   customer A, customer B, matchmaker (Nadeem), admin, suspended staff, and
 *   service_role inside a rolled-back transaction whenever DATABASE_URL is available.
 * - Verifies pg_proc ACLs/search_path and live PostgREST anonymous endpoint denials.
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
const MIGRATION_PATH = join(BACKEND_ROOT, 'migrations', '00013_restrict_search_and_customer_disclosure.sql');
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
// 1. Offline Migration Contract Verification (Runs everywhere incl. CI)
// =============================================================================

test('T-041 Contract: Migration 00013 exists, wraps in transaction, and seeds zero mock PII', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  assert.match(sql, /^\s*BEGIN;/m, 'Migration 00013 must begin a transaction');
  assert.match(sql, /\bCOMMIT;\s*$/m, 'Migration 00013 must end with COMMIT');
  assert.doesNotMatch(sql, /INSERT\s+INTO\s+public\.profiles/i, 'Must not seed candidate profiles');
  assert.doesNotMatch(sql, /INSERT\s+INTO\s+public\.user_roles/i, 'Must not seed users or roles');
});

test('T-041 Contract: search_profiles_paginated rejects non-staff and removes customer enumeration path', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  assert.match(
    sql,
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.search_profiles_paginated[\s\S]+?IF\s+NOT\s+public\.auth_is_staff\(\)\s+THEN[\s\S]+?RAISE\s+EXCEPTION\s+'UNAUTHORIZED:[\s\S]+?USING\s+ERRCODE\s*=\s*'42501'/i,
    'search_profiles_paginated must raise 42501 UNAUTHORIZED for non-staff callers'
  );

  assert.doesNotMatch(
    sql,
    /v_is_staff\s+OR\s+p\.status\s+IN\s*\(/i,
    'Customer fallback status predicate (v_is_staff OR p.status IN (...)) must be completely removed'
  );

  assert.match(
    sql,
    /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.search_profiles_paginated[\s\S]+?FROM\s+PUBLIC,\s*anon;/i,
    'Must revoke PUBLIC and anon EXECUTE from search_profiles_paginated'
  );
});

test('T-041 Contract: security helpers pin search_path and revoke PUBLIC/anon EXECUTE grants', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  for (const helper of ['auth_has_role', 'auth_is_account_active', 'auth_is_staff']) {
    assert.match(
      sql,
      new RegExp(`ALTER\\s+FUNCTION\\s+public\\.${helper}[\\s\\S]+?SET\\s+search_path\\s*=\\s*public,\\s*pg_temp`, 'i'),
      `${helper} must pin immutable search_path`
    );
    assert.match(
      sql,
      new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${helper}[\\s\\S]+?FROM\\s+PUBLIC,\\s*anon`, 'i'),
      `${helper} must revoke PUBLIC and anon EXECUTE grants`
    );
  }
});

test('T-041 Contract: get_customer_recommendations binds persisted approval/consent and excludes private paths/PII', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  const recSection = sql.slice(sql.search(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_customer_recommendations/i));

  assert.match(recSection, /latest_eval\.mandatory_satisfied\s+IS\s+TRUE/i, 'Must require satisfied persisted evaluation');
  assert.match(recSection, /latest_dec\.decision\s*=\s*'approved'/i, 'Must require persisted approved decision');
  assert.match(recSection, /consent_type\s*=\s*'third_party_share'/i, 'Must require persisted third_party_share consent');
  assert.match(recSection, /'photoPermissionGranted',\s*FALSE/i, 'Must keep photos locked in recommendation list');
  assert.doesNotMatch(recSection, /photo_storage_path/i, 'Must never reference raw photo storage paths');
  assert.doesNotMatch(recSection, /other_p\.contact_phone/i, 'Must never expose contact_phone column');
  assert.doesNotMatch(recSection, /other_p\.contact_email/i, 'Must never expose contact_email column');
  assert.doesNotMatch(recSection, /other_p\.monthly_income_pkr/i, 'Must never expose income column');
  assert.doesNotMatch(recSection, /other_p\.internal_notes/i, 'Must never expose internal_notes column');
});

// =============================================================================
// 2. Real PostgreSQL Role-Switched Integration Suite (Rolled-Back Isolation)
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
  await client.query('SAVEPOINT sp_neg_assert');
  try {
    await assert.rejects(queryFn, validator, msg);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_neg_assert');
    await client.query('RELEASE SAVEPOINT sp_neg_assert');
  }
}

test('T-041 Live PostgreSQL: catalog privileges, anon, customer A/B, matchmaker, admin, suspended staff, and consent gates', async (t) => {
  if (!ENV_CFG.DATABASE_URL) {
    t.skip('DATABASE_URL not configured in environment or backend/.env');
    return;
  }

  const client = await createPgClient();
  const suffix = randomUUID().slice(0, 6).toUpperCase();

  // Synthetic UUIDs (rolled back at end of test; zero persisted records)
  const nadeemId = randomUUID();
  const adminId = randomUUID();
  const custAId = randomUUID();
  const custBId = randomUUID();
  const suspendedStaffId = randomUUID();

  try {
    // 1. Verify applied effective PostgreSQL catalog metadata & ACLs
    const aclRes = await client.query(`
      SELECT p.proname,
             p.prosecdef,
             p.proconfig,
             p.proacl::text AS acl
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'search_profiles_paginated',
          'get_customer_recommendations',
          'auth_has_role',
          'auth_is_account_active',
          'auth_is_staff'
        )
      ORDER BY p.proname
    `);

    assert.equal(aclRes.rows.length, 5, 'All 5 security-relevant functions must exist in live PostgreSQL');
    for (const fn of aclRes.rows) {
      assert.equal(fn.prosecdef, true, `${fn.proname} must be SECURITY DEFINER`);
      assert.ok(
        Array.isArray(fn.proconfig) && fn.proconfig.some((c) => c.startsWith('search_path=public, pg_temp')),
        `${fn.proname} must pin search_path=public, pg_temp in live pg_proc`
      );
      assert.doesNotMatch(fn.acl || '', /(?:^|[{,])=X\//, `${fn.proname} must NOT grant EXECUTE to PUBLIC`);
      assert.doesNotMatch(fn.acl || '', /anon=X\//, `${fn.proname} must NOT grant EXECUTE to anon`);
      assert.match(fn.acl || '', /authenticated=X\//, `${fn.proname} must grant EXECUTE to authenticated`);
      assert.match(fn.acl || '', /service_role=X\//, `${fn.proname} must grant EXECUTE to service_role`);
    }

    // Begin strictly rolled-back test transaction
    await client.query('BEGIN');

    // Seed synthetic identities (profiles/roles/accounts) inside rolled-back TX
    await client.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES
       ($1, 'nadeem.synthetic@example.invalid', 'Nadeem Synthetic', 'ur', 'active'),
       ($2, 'admin.synthetic@example.invalid', 'Admin Synthetic', 'en', 'active'),
       ($3, 'custa.synthetic@example.invalid', 'Customer A Synthetic', 'en', 'active'),
       ($4, 'custb.synthetic@example.invalid', 'Customer B Synthetic', 'en', 'active'),
       ($5, 'susp.synthetic@example.invalid', 'Suspended Staff Synthetic', 'en', 'suspended')`,
      [nadeemId, adminId, custAId, custBId, suspendedStaffId]
    );

    await client.query(
      `INSERT INTO public.user_roles (user_id, role) VALUES
       ($1, 'matchmaker'::public.app_role),
       ($2, 'admin'::public.app_role),
       ($3, 'customer'::public.app_role),
       ($4, 'customer'::public.app_role),
       ($5, 'matchmaker'::public.app_role)`,
      [nadeemId, adminId, custAId, custBId, suspendedStaffId]
    );

    // Seed 3 synthetic candidate profiles: A (owned by custA), B (owned by custB), C (owned by custB, unapproved/unconsented)
    const { rows: [profA] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         monthly_income_pkr, hometown, current_city, residence_area, status, source,
         contact_person, contact_phone, contact_email, photo_permission_granted,
         representative_consent_certified, internal_notes, created_by, account_id
       ) VALUES (
         $1, 'Ayesha Legal Synthetic', 'Ayesha S.', 'female', 25, 64, '5''4"',
         'never_married', 'Islam', 'Sunni', 'Sheikh', 'MBBS', 'Medicine', 'Doctor', 'Medical Officer',
         180000, 'Lahore', 'Lahore', 'Model Town Block B', 'active', 'direct_web',
         'Father Synthetic', '+92 300 0000101', 'a.synthetic@example.invalid', TRUE,
         TRUE, 'INTERNAL STAFF NOTE A ONLY', $2, $2
       ) RETURNING id, reference_code`,
      [`GLS-T41A-${suffix}`, custAId]
    );

    const { rows: [profB] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         monthly_income_pkr, hometown, current_city, residence_area, status, source,
         contact_person, contact_phone, contact_email, photo_permission_granted,
         representative_consent_certified, internal_notes, created_by, account_id
       ) VALUES (
         $1, 'Bilal Secret Full Legal Name', 'Bilal K.', 'male', 28, 70, '5''10"',
         'never_married', 'Islam', 'Sunni', 'Sheikh', 'LLB', 'Law', 'Lawyer', 'Advocate High Court',
         350000, 'Rawalpindi', 'Islamabad', 'F-7/2 Secret Street', 'active', 'walk_in',
         'Self', '+92 300 0000202', 'b.synthetic@example.invalid', TRUE,
         TRUE, 'CONFIDENTIAL STAFF NOTE B', $2, $3
       ) RETURNING id, reference_code`,
      [`GLS-T41B-${suffix}`, nadeemId, custBId]
    );

    const { rows: [profC] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         monthly_income_pkr, hometown, current_city, residence_area, status, source,
         contact_person, contact_phone, contact_email, photo_permission_granted,
         representative_consent_certified, internal_notes, created_by, account_id
       ) VALUES (
         $1, 'Usman Unshared Synthetic', 'Usman U.', 'male', 29, 71, '5''11"',
         'never_married', 'Islam', 'Sunni', 'Qureshi', 'MS CS', 'Computer Science', 'Engineer', 'Architect',
         420000, 'Multan', 'Lahore', 'Gulberg III', 'active', 'walk_in',
         'Self', '+92 300 0000303', 'c.synthetic@example.invalid', FALSE,
         TRUE, 'CONFIDENTIAL STAFF NOTE C', $2, $3
       ) RETURNING id, reference_code`,
      [`GLS-T41C-${suffix}`, nadeemId, custBId]
    );

    // Attach primary photos with raw private Storage paths
    await client.query(
      `INSERT INTO public.profile_photos (profile_id, storage_path, file_name, is_primary, mime_type, file_size_bytes) VALUES
       ($1, 'private-photos/t041-b/secret-portrait.jpg', 'secret-portrait.jpg', TRUE, 'image/jpeg', 20480),
       ($2, 'private-photos/t041-c/secret-portrait-c.jpg', 'secret-portrait-c.jpg', TRUE, 'image/jpeg', 20480)`,
      [profB.id, profC.id]
    );

    // Case 1: (A, B) -> initially 'suggested' without evaluation/decision/consent
    const { rows: [mcAB] } = await client.query(
      `INSERT INTO public.match_cases (case_code, profile_a_id, profile_b_id, status, created_by)
       VALUES ($1, $2, $3, 'suggested', $4) RETURNING id`,
      [`MC-T41AB-${suffix}`, profA.id, profB.id, nadeemId]
    );

    // Case 2: (A, C) -> suggested only (must NEVER leak to Customer A)
    await client.query(
      `INSERT INTO public.match_cases (case_code, profile_a_id, profile_b_id, status, created_by)
       VALUES ($1, $2, $3, 'suggested', $4)`,
      [`MC-T41AC-${suffix}`, profA.id, profC.id, nadeemId]
    );

    // -------------------------------------------------------------------------
    // A. ANON negative tests
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'anon');
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.search_profiles_paginated()`),
      /permission denied/i,
      'anon must be denied EXECUTE on search_profiles_paginated'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.get_customer_recommendations($1)`, [profA.id]),
      /permission denied/i,
      'anon must be denied EXECUTE on get_customer_recommendations'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.auth_is_staff()`),
      /permission denied/i,
      'anon must be denied EXECUTE on auth_is_staff'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.auth_is_account_active($1)`, [custAId]),
      /permission denied/i,
      'anon must be denied EXECUTE on auth_is_account_active'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT id FROM public.profiles`),
      /permission denied/i,
      'anon must be denied direct SELECT on profiles'
    );
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // B. CUSTOMER A negative tests (enumeration, cross-recipient, missing prerequisites)
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'customer', custAId);

    // Direct table query: customer A sees ONLY own profile A (not B or C)
    const custADirect = await client.query(`SELECT id FROM public.profiles ORDER BY created_at`);
    assert.equal(custADirect.rows.length, 1, 'Customer A must only see own profile via RLS');
    assert.equal(custADirect.rows[0].id, profA.id);

    // search_profiles_paginated must reject customer A cleanly with 42501
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.search_profiles_paginated()`),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer A must be blocked from search_profiles_paginated with 42501 UNAUTHORIZED'
    );

    // Cross-recipient attempt: customer A requesting customer B's recommendations
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.get_customer_recommendations($1)`, [profB.id]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer A cannot query recommendations for Customer B profile'
    );

    // Nonexistent random UUID probe fails with identical 42501 UNAUTHORIZED (no existence oracle)
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.get_customer_recommendations($1)`, [randomUUID()]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Unowned or missing profile UUID must fail uniformly with 42501'
    );

    // Case AB in 'suggested' status returns []
    const recsSuggested = await client.query(`SELECT public.get_customer_recommendations($1) AS recs`, [profA.id]);
    assert.deepEqual(recsSuggested.rows[0].recs, [], 'Unapproved suggested matches must not be returned');
    await resetJwtContext(client);

    // Advance status WITHOUT match_decisions or consent -> STILL []
    await client.query(`UPDATE public.match_cases SET status = 'approved_by_nadeem' WHERE id = $1`, [mcAB.id]);
    await setJwtContext(client, 'customer', custAId);
    const recsNoDecision = await client.query(`SELECT public.get_customer_recommendations($1) AS recs`, [profA.id]);
    assert.deepEqual(recsNoDecision.rows[0].recs, [], 'Match status without persisted decision/eval/consent must return []');
    await resetJwtContext(client);

    // Add evaluation (mandatory_satisfied = TRUE) and decision ('approved'), STILL without third_party_share consent -> STILL []
    await client.query(
      `INSERT INTO public.match_evaluations (match_case_id, algorithm_version, compatibility_score, mandatory_satisfied, evaluation_notes)
       VALUES ($1, 'v1.0.0-deterministic', 91, TRUE, 'All hard gates aligned.')`,
      [mcAB.id]
    );
    await client.query(
      `INSERT INTO public.match_decisions (match_case_id, decision, decided_by, reason_code, notes)
       VALUES ($1, 'approved', $2, 'NADEEM_APPROVED', 'Persisted Nadeem approval.')`,
      [mcAB.id, nadeemId]
    );
    await setJwtContext(client, 'customer', custAId);
    const recsNoConsent = await client.query(`SELECT public.get_customer_recommendations($1) AS recs`, [profA.id]);
    assert.deepEqual(recsNoConsent.rows[0].recs, [], 'Match without persisted third_party_share consent must return []');
    await resetJwtContext(client);

    // Grant persisted third_party_share consent for B (leaving C unconsented/suggested)
    await client.query(
      `INSERT INTO public.candidate_consents (
         profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status
       ) VALUES (
         $1, 'third_party_share', TRUE, 'self', 'Bilal Synthetic', NOW(), 'granted'
       )`,
      [profB.id]
    );

    // -------------------------------------------------------------------------
    // C. CUSTOMER A positive verified projection + zero private leakage checks
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'customer', custAId);
    const recsApproved = await client.query(`SELECT public.get_customer_recommendations($1) AS recs`, [profA.id]);
    const listA = recsApproved.rows[0].recs;
    assert.equal(listA.length, 1, 'Customer A receives exactly the 1 approved & consented match (B), never C');

    const rec = listA[0];
    assert.equal(rec.candidateProfileId, profB.reference_code, 'Top-level candidateProfileId uses reference code');
    const cp = rec.candidateProfile;
    assert.equal(cp.referenceCode, profB.reference_code);
    assert.equal(cp.displayName, 'Bilal K.');
    assert.equal(cp.currentCity, 'Islamabad');
    assert.equal(cp.residenceArea, null, 'Precise neighborhood must remain withheld before introduction_authorized');
    assert.equal(cp.photoPermissionGranted, false, 'Recommendation projection keeps photos locked');
    assert.equal(cp.contactPhone, '[Protected Phone - Introduction Required]');
    assert.deepEqual(cp.siblings, []);
    assert.equal(cp.familyBackgroundNotes, null);

    // Ensure private keys / storage paths / PII never exist in serialized output
    const serialized = JSON.stringify(rec);
    assert.equal('fullName' in cp, false, 'fullName key must not exist');
    assert.equal('contactEmail' in cp, false, 'contactEmail key must not exist');
    assert.equal('monthlyIncomePKR' in cp, false, 'monthlyIncomePKR key must not exist');
    assert.equal('internalNotes' in cp, false, 'internalNotes key must not exist');
    assert.equal('databaseId' in cp, false, 'counterpart internal UUID must not leak in candidateProfile');
    assert.equal('photoUrl' in cp, false, 'photoUrl must not leak');
    assert.equal('photo_storage_path' in cp, false, 'photo_storage_path must not leak');
    assert.equal(serialized.includes('private-photos'), false, 'Serialized output must not contain private storage path');
    assert.equal(serialized.includes('Bilal Secret Full Legal Name'), false, 'Legal full name must not appear');
    assert.equal(serialized.includes('+92 300 0000202'), false, 'Raw phone must not appear');
    assert.equal(serialized.includes('b.synthetic@example.invalid'), false, 'Raw email must not appear');
    assert.equal(serialized.includes('F-7/2 Secret Street'), false, 'Pre-introduction address must not appear');
    assert.equal(serialized.includes('CONFIDENTIAL STAFF NOTE'), false, 'Internal notes must not appear');
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // D. Consent withdrawal immediately revokes access
    // -------------------------------------------------------------------------
    await client.query(
      `INSERT INTO public.candidate_consents (
         profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status
       ) VALUES (
         $1, 'third_party_share', FALSE, 'self', 'Bilal Synthetic', NOW() + interval '1 second', 'withdrawn'
       )`,
      [profB.id]
    );
    await setJwtContext(client, 'customer', custAId);
    const recsWithdrawn = await client.query(`SELECT public.get_customer_recommendations($1) AS recs`, [profA.id]);
    assert.deepEqual(recsWithdrawn.rows[0].recs, [], 'Withdrawn disclosure consent must immediately block recommendation');
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // E. CUSTOMER B negative checks
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'customer', custBId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.search_profiles_paginated()`),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer B must be blocked from search_profiles_paginated'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.get_customer_recommendations($1)`, [profA.id]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer B must be denied Customer A recommendations'
    );
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // F. SUSPENDED STAFF fails closed
    // -------------------------------------------------------------------------
    await setJwtContext(client, 'matchmaker', suspendedStaffId);
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.search_profiles_paginated()`),
      (err) => err.code === '42501' && /ACCOUNT_INACTIVE/i.test(err.message),
      'Suspended staff must fail closed on search_profiles_paginated'
    );
    await resetJwtContext(client);

    // -------------------------------------------------------------------------
    // G. AUTHORIZED MATCHMAKER (Nadeem), ADMIN & SERVICE_ROLE staff search preserved
    // -------------------------------------------------------------------------
    for (const [label, staffUuid] of [['matchmaker', nadeemId], ['admin', adminId], ['service_role', null]]) {
      await setJwtContext(client, label, staffUuid);
      const staffRes = await client.query(
        `SELECT public.search_profiles_paginated(
           p_city => 'Islamabad',
           p_limit => 500,
           p_offset => 0
         ) AS page`
      );
      const page = staffRes.rows[0].page;
      assert.equal(Number(page.limit), 100, `${label} search limit must clamp max to 100`);
      assert.ok(Number(page.total_count) >= 1, `${label} must find seeded Islamabad profile`);
      const foundB = page.items.find((item) => item.reference_code === profB.reference_code);
      assert.ok(foundB, `${label} search results must include profB`);
      assert.equal(foundB.full_name, 'Bilal Secret Full Legal Name', `${label} sees full legal name`);
      assert.equal(Number(foundB.monthly_income_pkr), 350000, `${label} sees monthly income`);
      assert.equal(foundB.photo_storage_path, 'private-photos/t041-b/secret-portrait.jpg');
      await resetJwtContext(client);
    }

    // -------------------------------------------------------------------------
    // H. Live PostgREST anonymous gateway checks (if SUPABASE_URL + ANON_KEY configured)
    // -------------------------------------------------------------------------
    if (ENV_CFG.SUPABASE_URL && ENV_CFG.SUPABASE_ANON_KEY) {
      const headers = {
        apikey: ENV_CFG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${ENV_CFG.SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      };

      const rpcSearchRes = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/rpc/search_profiles_paginated`, {
        method: 'POST',
        headers,
        body: '{}',
      });
      assert.ok(
        rpcSearchRes.status === 401 || rpcSearchRes.status === 403 || rpcSearchRes.status === 404,
        `Anonymous PostgREST RPC search_profiles_paginated must be denied (got HTTP ${rpcSearchRes.status})`
      );

      const rpcRecRes = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/rpc/get_customer_recommendations`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ p_profile_id: profA.id }),
      });
      assert.ok(
        rpcRecRes.status === 401 || rpcRecRes.status === 403 || rpcRecRes.status === 404,
        `Anonymous PostgREST RPC get_customer_recommendations must be denied (got HTTP ${rpcRecRes.status})`
      );

      const restProfilesRes = await fetch(`${ENV_CFG.SUPABASE_URL}/rest/v1/profiles?select=id&limit=1`, {
        headers,
      });
      if (restProfilesRes.status === 200) {
        const body = await restProfilesRes.json();
        assert.deepEqual(body, [], 'Anonymous REST profiles query must return empty array if HTTP 200');
      } else {
        assert.ok(restProfilesRes.status === 401 || restProfilesRes.status === 403);
      }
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
