/**
 * @file t046_internal_notes.test.js
 * @description Security, contract, and live PostgreSQL / PostgREST integration tests
 * for Task T-046 (GMB-PROF-01):
 * - Fixes patch.notes -> patch.internal_notes persistence mapping in frontend repositories.
 * - Verifies staff create/update/read round-trip against public.profiles.internal_notes
 *   without modifying unrelated profile fields.
 * - Verifies customers, anonymous callers, roleless users, and suspended staff cannot
 *   read or modify staff-only internal notes via direct SQL, PostgREST, or RPCs.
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
  '00018_protect_internal_notes_staff_only.sql'
);
const MIGRATION_019_PATH = join(
  BACKEND_ROOT,
  'migrations',
  '00019_revoke_excess_profiles_privileges.sql'
);
const MIGRATION_020_PATH = join(
  BACKEND_ROOT,
  'migrations',
  '00020_allow_postgres_owner_in_notes_trigger.sql'
);
const REPOSITORIES_PATH = join(REPO_ROOT, 'frontend', 'src', 'lib', 'repositories.ts');
const WIZARD_PATH = join(REPO_ROOT, 'frontend', 'src', 'features', 'matchmaker', 'ProfileWizard.tsx');
const DETAIL_MODAL_PATH = join(REPO_ROOT, 'frontend', 'src', 'components', 'ui', 'ProfileDetailModal.tsx');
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
  await client.query('SAVEPOINT sp_t046_assert');
  try {
    await assert.rejects(queryFn, validator, msg);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_t046_assert');
    await client.query('RELEASE SAVEPOINT sp_t046_assert');
  }
}

// =============================================================================
// 1. Offline Contract Verification
// =============================================================================

test('T-046 Contract: Migration 00018 hardens internal_notes column privileges, trigger, and staff RPCs', () => {
  assert.ok(existsSync(MIGRATION_PATH), 'Migration 00018 must exist');
  const sql = readFileSync(MIGRATION_PATH, 'utf8');

  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /\bCOMMIT;\s*$/m);
  assert.match(sql, /REVOKE\s+SELECT,\s*INSERT,\s*UPDATE\s+ON\s+TABLE\s+public\.profiles\s+FROM\s+authenticated/i);
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.guard_profiles_internal_notes_mutation/i);
  assert.match(sql, /CREATE\s+TRIGGER\s+trg_guard_profiles_internal_notes/i);
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.update_profile_details/i);
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.get_staff_profile_internal_notes/i);
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.create_profile_bundle/i);
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.search_profiles_paginated/i);
  assert.match(sql, /UNAUTHORIZED_INTERNAL_NOTES/);
  assert.match(sql, /INVALID_UPDATE_FIELD/);
  assert.doesNotMatch(sql, /INSERT\s+INTO\s+public\.profiles\s*\([\s\S]*VALUES\s*\([^;]*example\./i);

  assert.ok(existsSync(MIGRATION_019_PATH), 'Migration 00019 must exist');
  const sql019 = readFileSync(MIGRATION_019_PATH, 'utf8');
  assert.match(sql019, /^\s*BEGIN;/m);
  assert.match(sql019, /\bCOMMIT;\s*$/m);
  assert.match(sql019, /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.profiles\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
  assert.match(sql019, /GRANT\s+ALL\s+ON\s+TABLE\s+public\.profiles\s+TO\s+service_role/i);

  assert.ok(existsSync(MIGRATION_020_PATH), 'Migration 00020 must exist');
  const sql020 = readFileSync(MIGRATION_020_PATH, 'utf8');
  assert.match(sql020, /^\s*BEGIN;/m);
  assert.match(sql020, /\bCOMMIT;\s*$/m);
  assert.match(sql020, /SECURITY\s+INVOKER/i);
  assert.match(sql020, /current_user\s+IN\s*\(\s*'postgres'/i);
});

test('T-046 Contract: repositories, ProfileWizard, and ProfileDetailModal align internalNotes cleanly', () => {
  const repoSrc = readFileSync(REPOSITORIES_PATH, 'utf8');
  const wizardSrc = readFileSync(WIZARD_PATH, 'utf8');
  const modalSrc = readFileSync(DETAIL_MODAL_PATH, 'utf8');

  assert.doesNotMatch(repoSrc, /\bpatch\.notes\b/, 'Must remove stale patch.notes assignment');
  assert.match(repoSrc, /patch\.internal_notes\s*=/, 'Must assign internal_notes column');
  assert.match(repoSrc, /PROFILE_SAFE_SELECT_COLUMNS/, 'Must use explicit safe column list without internal_notes');
  assert.match(repoSrc, /update_profile_details/, 'Must invoke hardened update_profile_details RPC');
  assert.match(repoSrc, /get_staff_profile_internal_notes/, 'Must invoke staff-only internal notes RPC');
  assert.match(repoSrc, /UNAUTHORIZED_INTERNAL_NOTES/, 'Must block customer internalNotes submission on create');
  assert.match(wizardSrc, /isStaffSession\s*\?/s, 'ProfileWizard must only attach default internalNotes for staff');
  assert.match(modalSrc, /showInternalNotes\s*=\s*false/, 'ProfileDetailModal must default showInternalNotes to false');
});

// =============================================================================
// 2. Live PostgreSQL Role-Switched RLS, Privilege & Round-Trip Integration
// =============================================================================

test('T-046 Live PostgreSQL: internal_notes staff round-trip and non-staff read/write denial across all roles', async (t) => {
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
  const rolelessId = randomUUID();
  const suspStaffId = randomUUID();

  function makePayload(refCode, overrides = {}) {
    return JSON.stringify({
      reference_code: refCode,
      full_name: 'Khadija Synthetic T046',
      display_name: 'Khadija S.',
      gender: 'female',
      age: 26,
      height_inches: 64,
      height_display: '5\'4"',
      marital_status: 'never_married',
      religion: 'Islam',
      aqeedah: 'Sunni',
      caste: 'Arain',
      education_level: 'MS',
      education_field: 'Computer Science',
      occupation: 'Lecturer',
      job_title: 'Senior Lecturer',
      monthly_income_pkr: 240000,
      hometown: 'Lahore',
      current_city: 'Lahore',
      residence_area: 'Model Town Block K',
      contact_person: 'Father Synthetic',
      contact_phone: '+92 300 4600100',
      preferred_contact_method: 'whatsapp',
      photo_permission_granted: false,
      representative_consent_certified: true,
      ...overrides,
    });
  }

  try {
    // 1. Verify catalog security metadata on functions and column privileges on internal_notes
    const { rows: procs } = await client.query(`
      SELECT p.proname, p.prosecdef, p.proconfig, p.proacl::text AS acl
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN (
          'update_profile_details',
          'get_staff_profile_internal_notes',
          'guard_profiles_internal_notes_mutation',
          'create_profile_bundle',
          'search_profiles_paginated'
        )
      ORDER BY p.proname
    `);
    assert.equal(procs.length, 5);
    for (const fn of procs) {
      if (fn.proname === 'guard_profiles_internal_notes_mutation') {
        assert.equal(fn.prosecdef, false, 'guard_profiles_internal_notes_mutation must be SECURITY INVOKER');
      } else {
        assert.equal(fn.prosecdef, true, `${fn.proname} must be SECURITY DEFINER`);
      }
      assert.ok(
        Array.isArray(fn.proconfig) && fn.proconfig.some((c) => c.startsWith('search_path=public, pg_temp')),
        `${fn.proname} must pin search_path = public, pg_temp`
      );
      assert.doesNotMatch(fn.acl || '', /(?:^|[{,])=X\//, `${fn.proname} must revoke PUBLIC EXECUTE`);
      assert.doesNotMatch(fn.acl || '', /anon=X\//, `${fn.proname} must revoke anon EXECUTE`);
    }

    const { rows: colPrivs } = await client.query(`
      SELECT grantee, privilege_type
      FROM information_schema.column_privileges
      WHERE table_schema = 'public'
        AND table_name = 'profiles'
        AND column_name = 'internal_notes'
        AND grantee IN ('PUBLIC', 'anon', 'authenticated')
    `);
    assert.equal(
      colPrivs.length,
      0,
      `internal_notes column must have zero direct privileges for PUBLIC/anon/authenticated, got: ${JSON.stringify(colPrivs)}`
    );

    const { rows: tablePrivs } = await client.query(`
      SELECT grantee, privilege_type
      FROM information_schema.table_privileges
      WHERE table_schema = 'public'
        AND table_name = 'profiles'
        AND grantee IN ('PUBLIC', 'anon', 'authenticated')
    `);
    assert.equal(
      tablePrivs.length,
      0,
      `public.profiles must hold zero table-wide privileges (including DELETE/REFERENCES/TRIGGER/TRUNCATE) for PUBLIC/anon/authenticated, got: ${JSON.stringify(tablePrivs)}`
    );

    // 2. Rolled-back integration transaction
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES
       ($1, 'nadeem.t046@example.invalid', 'Nadeem Synthetic', 'ur', 'active'),
       ($2, 'admin.t046@example.invalid', 'Admin Synthetic', 'en', 'active'),
       ($3, 'custa.t046@example.invalid', 'Customer A Synthetic', 'en', 'active'),
       ($4, 'custb.t046@example.invalid', 'Customer B Synthetic', 'en', 'active'),
       ($5, 'roleless.t046@example.invalid', 'Roleless Synthetic', 'en', 'active'),
       ($6, 'susp.t046@example.invalid', 'Suspended Staff Synthetic', 'en', 'suspended')`,
      [nadeemId, adminId, custAId, custBId, rolelessId, suspStaffId]
    );

    await client.query(
      `INSERT INTO public.user_roles (user_id, role) VALUES
       ($1, 'matchmaker'::public.app_role),
       ($2, 'admin'::public.app_role),
       ($3, 'customer'::public.app_role),
       ($4, 'customer'::public.app_role),
       ($5, 'matchmaker'::public.app_role)`,
      [nadeemId, adminId, custAId, custBId, suspStaffId]
    );

    // A. Matchmaker creates profile with internal_notes linked to Customer A account
    await setJwtContext(client, 'matchmaker', nadeemId);
    const { rows: [{ create_profile_bundle: createdBundle }] } = await client.query(
      `SELECT public.create_profile_bundle($1::jsonb)`,
      [makePayload(`GLS-46S-${suffix}`, {
        account_id: custAId,
        status: 'pending_review',
        source: 'walk_in',
        internal_notes: '  Initial confidential intake note T-046  ',
      })]
    );
    const profId = createdBundle.profile.id;
    const profRef = createdBundle.profile.reference_code;
    assert.equal(createdBundle.profile.internal_notes, 'Initial confidential intake note T-046');

    // Update ONLY internal_notes by UUID and confirm unrelated fields stay identical
    const { rows: [{ update_profile_details: updatedByUuid }] } = await client.query(
      `SELECT public.update_profile_details($1, $2::jsonb)`,
      [profId, JSON.stringify({ internal_notes: '  Updated bureau assessment phase 2  ' })]
    );
    assert.equal(updatedByUuid.internal_notes, 'Updated bureau assessment phase 2');
    assert.equal(updatedByUuid.full_name, 'Khadija Synthetic T046');
    assert.equal(updatedByUuid.caste, 'Arain');
    assert.equal(updatedByUuid.education_level, 'MS');
    assert.equal(updatedByUuid.occupation, 'Lecturer');
    assert.equal(Number(updatedByUuid.monthly_income_pkr), 240000);
    assert.equal(updatedByUuid.contact_phone, '+92 300 4600100');
    assert.equal(updatedByUuid.status, 'pending_review');
    assert.equal(updatedByUuid.assigned_matchmaker_id, nadeemId);

    // Read back via staff-only get_staff_profile_internal_notes & search_profiles_paginated
    const { rows: staffNotes } = await client.query(
      `SELECT * FROM public.get_staff_profile_internal_notes(ARRAY[$1::uuid])`,
      [profId]
    );
    assert.equal(staffNotes.length, 1);
    assert.equal(staffNotes[0].internal_notes, 'Updated bureau assessment phase 2');

    const { rows: [{ search_profiles_paginated: pageRes }] } = await client.query(
      `SELECT public.search_profiles_paginated(p_city => 'Lahore', p_limit => 50)`
    );
    const pagedItem = pageRes.items.find((i) => i.id === profId);
    assert.ok(pagedItem);
    assert.equal(pagedItem.internal_notes, 'Updated bureau assessment phase 2');

    // Reject wrong key (`notes`) or protected fields (`status`) cleanly
    await expectSqlRejects(
      client,
      () => client.query(
        `SELECT public.update_profile_details($1, '{"notes":"wrong column"}'::jsonb)`,
        [profId]
      ),
      (err) => err.code === '22023' && /INVALID_UPDATE_FIELD/i.test(err.message),
      'update_profile_details must reject obsolete "notes" key'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `SELECT public.update_profile_details($1, '{"status":"active"}'::jsonb)`,
        [profId]
      ),
      (err) => err.code === '22023' && /INVALID_UPDATE_FIELD/i.test(err.message),
      'update_profile_details must reject unauthorized lifecycle/ownership fields'
    );
    await resetJwtContext(client);

    // Verify directly as table owner (service_role) that PostgreSQL column internal_notes updated & unrelated fields stayed identical
    const { rows: [directRowBeforeClear] } = await client.query(
      `SELECT internal_notes, full_name, caste, education_level, occupation, monthly_income_pkr, contact_phone, status
       FROM public.profiles WHERE id = $1`,
      [profId]
    );
    assert.equal(directRowBeforeClear.internal_notes, 'Updated bureau assessment phase 2');
    assert.equal(directRowBeforeClear.caste, 'Arain');
    assert.equal(directRowBeforeClear.education_level, 'MS');

    // B. Admin can also update via reference_code and clear empty notes to NULL cleanly
    await setJwtContext(client, 'admin', adminId);
    const { rows: [{ update_profile_details: updatedByAdmin }] } = await client.query(
      `SELECT public.update_profile_details($1, '{"internal_notes":"Admin verified assessment."}'::jsonb)`,
      [profRef]
    );
    assert.equal(updatedByAdmin.internal_notes, 'Admin verified assessment.');

    const { rows: [{ update_profile_details: clearedByAdmin }] } = await client.query(
      `SELECT public.update_profile_details($1, '{"internal_notes":"   "}'::jsonb)`,
      [profRef]
    );
    assert.equal(clearedByAdmin.internal_notes, null, 'Whitespace-only update must clear internal_notes to NULL');
    assert.equal(clearedByAdmin.caste, 'Arain', 'Clearing internal_notes must preserve unrelated fields');

    // Re-set a secret confidential note before testing customer & non-staff denials
    await client.query(
      `SELECT public.update_profile_details($1, '{"internal_notes":"TOP SECRET STAFF ONLY NOTE"}'::jsonb)`,
      [profId]
    );
    await resetJwtContext(client);

    // C. Customer A (actual profile owner while in pending_review!) CANNOT read or modify internal_notes
    await setJwtContext(client, 'customer', custAId);

    // Direct column read MUST fail (even SELECT * fails because internal_notes is revoked!)
    await expectSqlRejects(
      client,
      () => client.query(`SELECT internal_notes FROM public.profiles WHERE id = $1`, [profId]),
      (err) => err.code === '42501',
      'Customer A must be denied direct SQL SELECT on internal_notes'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT * FROM public.profiles WHERE id = $1`, [profId]),
      (err) => err.code === '42501',
      'Customer A must be denied wildcard SELECT * on profiles'
    );

    // Safe explicit columns work for Customer A on own row
    const { rows: ownSafe } = await client.query(
      `SELECT id, reference_code, full_name, caste, status FROM public.profiles WHERE id = $1`,
      [profId]
    );
    assert.equal(ownSafe.length, 1);
    assert.equal(ownSafe[0].caste, 'Arain');

    // Legitimate customer create_profile_bundle without internal_notes succeeds & omits internal_notes from JSON result
    const { rows: [{ create_profile_bundle: custCleanBundle }] } = await client.query(
      `SELECT public.create_profile_bundle($1::jsonb)`,
      [makePayload(`GLS-46CC-${suffix}`)]
    );
    const custSelfId = custCleanBundle.profile.id;
    assert.equal('internal_notes' in custCleanBundle.profile, false, 'Customer bundle result must omit internal_notes key');

    // Direct INSERT / UPDATE of internal_notes MUST fail on both staff-created AND customer-editable pending_review profiles
    await expectSqlRejects(
      client,
      () => client.query(
        `UPDATE public.profiles SET internal_notes = 'Customer tampered' WHERE id = $1`,
        [profId]
      ),
      (err) => err.code === '42501',
      'Customer A must be denied direct SQL UPDATE of internal_notes on linked profile'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `UPDATE public.profiles SET internal_notes = 'Customer self tampered' WHERE id = $1`,
        [custSelfId]
      ),
      (err) => err.code === '42501',
      'Customer A must be denied direct SQL UPDATE of internal_notes on own pending_review profile'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.profiles (reference_code, full_name, display_name, gender, age, height_inches, height_display, marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title, hometown, current_city, residence_area, status, source, contact_person, contact_phone, representative_consent_certified, internal_notes, account_id, created_by)
         VALUES ($1,'Forged','Forged','female',24,63,'5''3"','never_married','Islam','Sunni','Sheikh','BS','IT','Dev','Dev','Lahore','Lahore','DHA','pending_review','direct_web','Self','+92 300 4600111',TRUE,'Customer note',$2,$2)`,
        [`GLS-46CI-${suffix}`, custAId]
      ),
      (err) => err.code === '42501',
      'Customer A must be denied direct SQL INSERT of internal_notes'
    );

    // RPC denials for Customer A
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.update_profile_details($1, '{"internal_notes":"bypass"}'::jsonb)`, [profId]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer A must fail update_profile_details RPC'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT * FROM public.get_staff_profile_internal_notes(ARRAY[$1::uuid])`, [profId]),
      (err) => err.code === '42501' && /UNAUTHORIZED/i.test(err.message),
      'Customer A must fail get_staff_profile_internal_notes RPC'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.create_profile_bundle($1::jsonb)`, [
        makePayload(`GLS-46CJ-${suffix}`, { internal_notes: 'Injected on customer bundle' }),
      ]),
      (err) => err.code === '42501' && /UNAUTHORIZED_INTERNAL_NOTES/i.test(err.message),
      'Customer A must be blocked from passing internal_notes into create_profile_bundle'
    );
    await resetJwtContext(client);

    // Staff attaches a private note to custSelfId too, then Customer A performs a permitted safe UPDATE on residence_area
    await setJwtContext(client, 'matchmaker', nadeemId);
    await client.query(
      `SELECT public.update_profile_details($1, '{"internal_notes":"Staff intake review note"}'::jsonb)`,
      [custSelfId]
    );
    await resetJwtContext(client);

    await setJwtContext(client, 'customer', custAId);
    await client.query(`UPDATE public.profiles SET residence_area = 'Model Town Block C' WHERE id = $1`, [custSelfId]);
    await expectSqlRejects(
      client,
      () => client.query(`UPDATE public.profiles SET internal_notes = 'Wipe note' WHERE id = $1`, [custSelfId]),
      (err) => err.code === '42501',
      'Customer A cannot wipe staff note even on own editable pending_review profile'
    );
    await resetJwtContext(client);

    // Verify Customer A's safe update succeeded AND preserved staff's private note intact
    const { rows: [afterCustSafeUpdate] } = await client.query(
      `SELECT residence_area, internal_notes FROM public.profiles WHERE id = $1`,
      [custSelfId]
    );
    assert.equal(afterCustSafeUpdate.residence_area, 'Model Town Block C');
    assert.equal(afterCustSafeUpdate.internal_notes, 'Staff intake review note');

    // D. Unrelated Customer B, Roleless Authenticated, Suspended Staff, and Anon fail closed
    for (const [label, roleArg, userIdArg, expectedPattern] of [
      ['Customer B', 'customer', custBId, /UNAUTHORIZED/i],
      ['Roleless', 'authenticated', rolelessId, /UNAUTHORIZED/i],
      ['Suspended Staff', 'matchmaker', suspStaffId, /ACCOUNT_INACTIVE/i],
    ]) {
      await setJwtContext(client, roleArg, userIdArg);
      await expectSqlRejects(
        client,
        () => client.query(`SELECT internal_notes FROM public.profiles WHERE id = $1`, [profId]),
        (err) => err.code === '42501',
        `${label} must be denied direct internal_notes SELECT`
      );
      await expectSqlRejects(
        client,
        () => client.query(`SELECT public.update_profile_details($1, '{"internal_notes":"hack"}'::jsonb)`, [profId]),
        (err) => err.code === '42501' && expectedPattern.test(err.message),
        `${label} must fail update_profile_details RPC`
      );
      await expectSqlRejects(
        client,
        () => client.query(`SELECT * FROM public.get_staff_profile_internal_notes(ARRAY[$1::uuid])`, [profId]),
        (err) => err.code === '42501' && expectedPattern.test(err.message),
        `${label} must fail get_staff_profile_internal_notes RPC`
      );
      await resetJwtContext(client);
    }

    await setJwtContext(client, 'anon');
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.update_profile_details($1, '{}'::jsonb)`, [profId]),
      /permission denied/i,
      'anon must be denied EXECUTE on update_profile_details'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT * FROM public.get_staff_profile_internal_notes(ARRAY[$1::uuid])`, [profId]),
      /permission denied/i,
      'anon must be denied EXECUTE on get_staff_profile_internal_notes'
    );
    await expectSqlRejects(
      client,
      () => client.query(`SELECT id FROM public.profiles`),
      /permission denied/i,
      'anon must be denied SELECT on public.profiles'
    );
    await resetJwtContext(client);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end().catch(() => {});
  }
});

// =============================================================================
// 3. Live PostgREST HTTP + Supabase Auth End-to-End Verification
// =============================================================================

test('T-046 Live PostgREST HTTP: end-to-end internal_notes staff round-trip and customer isolation', async (t) => {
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
    const email = `t046.${role}.${tag}.${randomUUID().slice(0, 4)}@example.invalid`;
    const password = `T046!${randomUUID()}`;
    const { data, error } = await sbAdmin.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(error, null);
    const userId = data.user.id;
    createdUserIds.push(userId);
    await pgClient.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES ($1,$2,'T046 Synth','en','active')`,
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

  try {
    const staff = await makeActor('matchmaker');
    const cust = await makeActor('customer');

    // 1. Staff creates profile via PostgREST create_profile_bundle with internal_notes
    const refCode = `GLS-46H-${tag.slice(0, 5).toUpperCase()}`;
    const { data: created, error: createErr } = await staff.client.rpc('create_profile_bundle', {
      p_profile: {
        reference_code: refCode,
        full_name: 'Zainab HTTP Synthetic',
        display_name: 'Zainab H.',
        gender: 'female',
        age: 27,
        height_inches: 65,
        height_display: '5\'5"',
        marital_status: 'never_married',
        religion: 'Islam',
        aqeedah: 'Sunni',
        caste: 'Qureshi',
        education_level: 'MBA',
        education_field: 'Finance',
        occupation: 'Banker',
        job_title: 'Relationship Manager',
        monthly_income_pkr: 210000,
        hometown: 'Islamabad',
        current_city: 'Islamabad',
        residence_area: 'F-8/3',
        status: 'pending_review',
        source: 'walk_in',
        account_id: cust.userId,
        contact_person: 'Father Synthetic',
        contact_phone: '+92 300 4600222',
        preferred_contact_method: 'whatsapp',
        photo_permission_granted: false,
        representative_consent_certified: true,
        internal_notes: 'HTTP initial confidential staff note.',
      },
    });
    assert.equal(createErr, null);
    const profId = created.profile.id;
    createdProfileIds.push(profId);
    assert.equal(created.profile.internal_notes, 'HTTP initial confidential staff note.');

    // 2. Staff updates internal_notes via PostgREST update_profile_details RPC
    const { data: updated, error: updateErr } = await staff.client.rpc('update_profile_details', {
      p_profile_id: profId,
      p_updates: { internal_notes: 'HTTP updated confidential staff note.' },
    });
    assert.equal(updateErr, null);
    assert.equal(updated.internal_notes, 'HTTP updated confidential staff note.');
    assert.equal(updated.caste, 'Qureshi');
    assert.equal(updated.education_level, 'MBA');
    assert.equal(Number(updated.monthly_income_pkr), 210000);

    // 3. Staff reads back via get_staff_profile_internal_notes & search_profiles_paginated
    const { data: notesRows, error: notesErr } = await staff.client.rpc('get_staff_profile_internal_notes', {
      p_profile_ids: [profId],
    });
    assert.equal(notesErr, null);
    assert.equal(notesRows.length, 1);
    assert.equal(notesRows[0].internal_notes, 'HTTP updated confidential staff note.');

    const { data: searchPage, error: searchErr } = await staff.client.rpc('search_profiles_paginated', {
      p_city: 'Islamabad',
      p_limit: 50,
    });
    assert.equal(searchErr, null);
    const hit = searchPage.items.find((item) => item.id === profId);
    assert.ok(hit);
    assert.equal(hit.internal_notes, 'HTTP updated confidential staff note.');

    // 4. Customer owning the profile cannot read OR modify internal_notes via PostgREST REST or RPC
    const custSelectSecret = await cust.client.from('profiles').select('id, internal_notes').eq('id', profId);
    assert.ok(custSelectSecret.error, 'Customer direct SELECT of internal_notes over PostgREST must fail');

    const custSelectStar = await cust.client.from('profiles').select('*').eq('id', profId);
    assert.ok(custSelectStar.error, 'Customer wildcard SELECT * over PostgREST must fail');

    const custSelectSafe = await cust.client
      .from('profiles')
      .select('id, reference_code, full_name, caste, residence_area')
      .eq('id', profId)
      .single();
    assert.equal(custSelectSafe.error, null);
    assert.equal('internal_notes' in custSelectSafe.data, false);

    const custPatchSecret = await cust.client
      .from('profiles')
      .update({ internal_notes: 'PostgREST customer overwrite' })
      .eq('id', profId);
    assert.ok(custPatchSecret.error, 'Customer direct PATCH of internal_notes over PostgREST must fail');

    const custRpcUpdate = await cust.client.rpc('update_profile_details', {
      p_profile_id: profId,
      p_updates: { internal_notes: 'PostgREST customer RPC tamper' },
    });
    assert.ok(custRpcUpdate.error, 'Customer update_profile_details RPC must fail');

    const custRpcRead = await cust.client.rpc('get_staff_profile_internal_notes', {
      p_profile_ids: [profId],
    });
    assert.ok(custRpcRead.error, 'Customer get_staff_profile_internal_notes RPC must fail');

    // Verify stored row in PostgreSQL still retains staff note intact
    const { rows: [dbCheck] } = await pgClient.query(
      `SELECT internal_notes, caste, education_level, full_name FROM public.profiles WHERE id = $1`,
      [profId]
    );
    assert.equal(dbCheck.internal_notes, 'HTTP updated confidential staff note.');
    assert.equal(dbCheck.caste, 'Qureshi');
    assert.equal(dbCheck.education_level, 'MBA');
    assert.equal(dbCheck.full_name, 'Zainab HTTP Synthetic');

    // 5. Anonymous HTTP probes fail closed
    const anonClient = createClient(ENV_CFG.SUPABASE_URL, ENV_CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const anonRpcUpdate = await anonClient.rpc('update_profile_details', {
      p_profile_id: profId,
      p_updates: { internal_notes: 'Anon tamper' },
    });
    assert.ok(anonRpcUpdate.error, 'Anonymous update_profile_details must fail');
    const anonRpcRead = await anonClient.rpc('get_staff_profile_internal_notes', {
      p_profile_ids: [profId],
    });
    assert.ok(anonRpcRead.error, 'Anonymous get_staff_profile_internal_notes must fail');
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
