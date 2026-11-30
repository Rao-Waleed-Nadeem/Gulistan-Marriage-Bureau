/**
 * @file t044_storage_policies.test.js
 * @description Storage authorization, reproducible policy contract, live
 * PostgreSQL storage.objects RLS, and live Storage HTTP checks for Task T-044 (GMB-STOR-01).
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
  '00016_reproducible_storage_and_photo_policies.sql'
);
const SUPABASE_CONFIG_PATH = join(REPO_ROOT, 'supabase', 'config.toml');
const PHOTOS_TS_PATH = join(REPO_ROOT, 'frontend', 'src', 'lib', 'photos.ts');
const ENV_PATH = join(BACKEND_ROOT, '.env');

function loadEnvConfig() {
  const config = {
    DATABASE_URL: process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || '',
    SUPABASE_URL: process.env.SUPABASE_URL || '',
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || '',
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || '',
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
      if (key === 'SUPABASE_SECRET_KEY' && !config.SUPABASE_SECRET_KEY) config.SUPABASE_SECRET_KEY = val;
    }
  }

  return config;
}

const ENV_CFG = loadEnvConfig();

// =============================================================================
// 1. Offline Contract Verification (Runs everywhere incl. CI)
// =============================================================================

test('T-044 Contract: Migration 00016 defines reproducible storage.objects policies without modifying managed schemas', () => {
  const sql = readFileSync(MIGRATION_PATH, 'utf8');
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /\bCOMMIT;\s*$/m);

  const executableSql = sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\r\n]*/g, '');

  // Never alter internal Supabase Storage table structures, ownership, or table grants
  assert.doesNotMatch(executableSql, /ALTER\s+TABLE\s+storage\./i);
  assert.doesNotMatch(executableSql, /CREATE\s+TABLE\s+storage\./i);
  assert.doesNotMatch(executableSql, /DROP\s+TABLE\s+storage\./i);
  assert.doesNotMatch(executableSql, /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+storage\./i);
  assert.doesNotMatch(executableSql, /GRANT\s+.*\s+ON\s+storage\./i);

  // Must define helper and all 4 scoped storage.objects policies
  assert.match(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.can_access_candidate_photo_object/i);
  assert.match(sql, /SET\s+search_path\s*=\s*public,\s*pg_temp/i);
  assert.match(sql, /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.can_access_candidate_photo_object[\s\S]+?FROM\s+PUBLIC,\s*anon/i);
  assert.match(sql, /CREATE\s+POLICY\s+candidate_photos_objects_select\s+ON\s+storage\.objects/i);
  assert.match(sql, /CREATE\s+POLICY\s+candidate_photos_objects_insert\s+ON\s+storage\.objects/i);
  assert.match(sql, /CREATE\s+POLICY\s+candidate_photos_objects_update_deny\s+ON\s+storage\.objects/i);
  assert.match(sql, /CREATE\s+POLICY\s+candidate_photos_objects_delete\s+ON\s+storage\.objects/i);
});

test('T-044 Contract: supabase/config.toml declares private candidate-photos bucket and photos.ts fails closed', () => {
  const configToml = readFileSync(SUPABASE_CONFIG_PATH, 'utf8');
  assert.match(configToml, /\[storage\.buckets\.candidate-photos\]/);
  assert.match(configToml, /public\s*=\s*false/);
  assert.match(configToml, /file_size_limit\s*=\s*"5MiB"/);
  assert.match(configToml, /allowed_mime_types\s*=\s*\["image\/jpeg",\s*"image\/png",\s*"image\/webp"\]/);

  const photosTs = readFileSync(PHOTOS_TS_PATH, 'utf8');
  assert.match(photosTs, /STORAGE_PURGE_FAILED/);
  assert.match(photosTs, /INVALID_PROFILE_ID/);
  assert.match(photosTs, /cacheControl:\s*'0'/);
  assert.match(photosTs, /Never leak raw private Storage paths/i);
});

// =============================================================================
// 2. Live Staging PostgreSQL storage.objects & profile_photos RLS Suite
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
  await client.query('SAVEPOINT sp_t044_assert');
  try {
    await assert.rejects(queryFn, validator, msg);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_t044_assert');
    await client.query('RELEASE SAVEPOINT sp_t044_assert');
  }
}

test('T-044 Live PostgreSQL: bucket config, reproducible storage.objects policies, and role-switched RLS', async (t) => {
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
  const suspStaffId = randomUUID();

  try {
    // 1. Verify live bucket metadata & RLS policies
    const { rows: [bucket] } = await client.query(`
      SELECT id, name, public, file_size_limit, allowed_mime_types
      FROM storage.buckets
      WHERE id = 'candidate-photos'
    `);
    assert.ok(bucket, 'candidate-photos bucket must exist in live storage.buckets');
    assert.equal(bucket.public, false, 'candidate-photos must remain private');
    assert.equal(Number(bucket.file_size_limit), 5242880, 'candidate-photos file limit must be 5 MB');
    assert.deepEqual(bucket.allowed_mime_types, ['image/jpeg', 'image/png', 'image/webp']);

    const { rows: storageTables } = await client.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'storage' AND tablename IN ('buckets', 'objects')
      ORDER BY tablename
    `);
    assert.equal(storageTables.length, 2);
    for (const st of storageTables) {
      assert.equal(st.rowsecurity, true, `storage.${st.tablename} must have RLS enabled`);
    }

    const { rows: storagePolicies } = await client.query(`
      SELECT policyname, cmd, qual, with_check
      FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname IN (
          'candidate_photos_objects_select',
          'candidate_photos_objects_insert',
          'candidate_photos_objects_update_deny',
          'candidate_photos_objects_delete'
        )
      ORDER BY policyname
    `);
    assert.equal(storagePolicies.length, 4, 'All 4 reproducible storage.objects policies must exist in live DB');
    const policyMap = Object.fromEntries(storagePolicies.map((p) => [p.policyname, p]));
    assert.equal(policyMap.candidate_photos_objects_select?.cmd, 'SELECT');
    assert.match(policyMap.candidate_photos_objects_select?.qual || '', /can_access_candidate_photo_object.*'SELECT'/);
    assert.equal(policyMap.candidate_photos_objects_insert?.cmd, 'INSERT');
    assert.match(policyMap.candidate_photos_objects_insert?.with_check || '', /can_access_candidate_photo_object.*'INSERT'/);
    assert.equal(policyMap.candidate_photos_objects_update_deny?.cmd, 'UPDATE');
    assert.match(policyMap.candidate_photos_objects_update_deny?.qual || '', /bucket_id = 'candidate-photos'.*AND false/i);
    assert.equal(policyMap.candidate_photos_objects_delete?.cmd, 'DELETE');
    assert.match(policyMap.candidate_photos_objects_delete?.qual || '', /can_access_candidate_photo_object.*'DELETE'/);

    const { rows: [fnMeta] } = await client.query(`
      SELECT p.proname, p.prosecdef, p.proconfig, p.proacl::text AS acl
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'can_access_candidate_photo_object'
    `);
    assert.ok(fnMeta);
    assert.equal(fnMeta.prosecdef, true);
    assert.ok(Array.isArray(fnMeta.proconfig) && fnMeta.proconfig.some((c) => c.startsWith('search_path=public, pg_temp')));
    assert.doesNotMatch(fnMeta.acl || '', /(?:^|[{,])=X\//);
    assert.doesNotMatch(fnMeta.acl || '', /anon=X\//);

    // 2. Rolled-back role-switched storage.objects + profile_photos RLS checks
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status) VALUES
       ($1, 'nadeem.t044@example.invalid', 'Nadeem Synthetic', 'ur', 'active'),
       ($2, 'admin.t044@example.invalid', 'Admin Synthetic', 'en', 'active'),
       ($3, 'custa.t044@example.invalid', 'Customer A Synthetic', 'en', 'active'),
       ($4, 'custb.t044@example.invalid', 'Customer B Synthetic', 'en', 'active'),
       ($5, 'susp.t044@example.invalid', 'Suspended Staff Synthetic', 'en', 'suspended')`,
      [nadeemId, adminId, custAId, custBId, suspStaffId]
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

    const { rows: [profA] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         hometown, current_city, residence_area, status, source, contact_person, contact_phone,
         photo_permission_granted, representative_consent_certified, created_by, account_id
       ) VALUES (
         $1, 'Sana Owner Synthetic', 'Sana S.', 'female', 24, 63, '5''3"',
         'never_married', 'Islam', 'Sunni', 'Sheikh', 'BS', 'IT', 'Designer', 'UI Designer',
         'Lahore', 'Lahore', 'Model Town', 'active', 'direct_web', 'Father', '+92 300 4440001',
         TRUE, TRUE, $2, $2
       ) RETURNING id`,
      [`GLS-T44A-${suffix}`, custAId]
    );

    const { rows: [profB] } = await client.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         hometown, current_city, residence_area, status, source, contact_person, contact_phone,
         photo_permission_granted, representative_consent_certified, created_by, account_id
       ) VALUES (
         $1, 'Hina Other Synthetic', 'Hina B.', 'female', 26, 64, '5''4"',
         'never_married', 'Islam', 'Sunni', 'Malik', 'MA', 'English', 'Teacher', 'Teacher',
         'Multan', 'Multan', 'Cantt', 'active', 'direct_web', 'Self', '+92 300 4440002',
         TRUE, TRUE, $2, $2
       ) RETURNING id`,
      [`GLS-T44B-${suffix}`, custBId]
    );

    await client.query(
      `INSERT INTO public.candidate_consents (profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status) VALUES
       ($1, 'profile_intake', TRUE, 'self', 'Sana Synthetic', NOW(), 'granted'),
       ($1, 'photo_storage', TRUE, 'self', 'Sana Synthetic', NOW(), 'granted'),
       ($2, 'profile_intake', TRUE, 'self', 'Hina Synthetic', NOW(), 'granted'),
       ($2, 'photo_storage', TRUE, 'self', 'Hina Synthetic', NOW(), 'granted')`,
      [profA.id, profB.id]
    );

    const pathA = `private-photos/${profA.id}/${randomUUID()}.jpg`;
    const pathAdminUpload = `private-photos/${profA.id}/${randomUUID()}.png`;
    const pathB = `private-photos/${profB.id}/${randomUUID()}.jpg`;
    const badNamedPath = `private-photos/${profA.id}/Sana-Owner-Phone.jpg`;
    const traversalPath = `private-photos/${profA.id}/../other.jpg`;

    // Seed pathB directly via postgres/service context to verify cross-customer isolation
    await client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [pathB, custBId]);
    await client.query(
      `INSERT INTO public.profile_photos (profile_id, storage_bucket, storage_path, file_name, mime_type, file_size_bytes)
       VALUES ($1, 'candidate-photos', $2, 'portrait-b.jpg', 'image/jpeg', 102400)`,
      [profB.id, pathB]
    );

    // Supabase's built-in protect_delete() trigger forbids raw SQL DELETE on storage.objects;
    // Storage API HTTP handles actual binary removal while RLS candidate_photos_objects_delete
    // gates authorization via can_access_candidate_photo_object(bucket_id, name, 'DELETE').
    await client.query('SAVEPOINT sp_t044_protect_del');
    await expectSqlRejects(
      client,
      () => client.query(`DELETE FROM storage.objects WHERE name = $1`, [pathB]),
      /Direct deletion from storage tables is not allowed/i,
      'Direct SQL DELETE on storage.objects must stay guarded by Supabase protect_delete trigger'
    );
    await client.query('ROLLBACK TO SAVEPOINT sp_t044_protect_del');
    await client.query('RELEASE SAVEPOINT sp_t044_protect_del');

    // A. ANON denied helper, storage.objects, and profile_photos
    await setJwtContext(client, 'anon');
    await expectSqlRejects(
      client,
      () => client.query(`SELECT public.can_access_candidate_photo_object('candidate-photos', $1, 'SELECT')`, [pathA]),
      /permission denied/i,
      'anon must not execute storage access helper'
    );
    const anonStorageRows = await client.query(`SELECT name FROM storage.objects WHERE bucket_id = 'candidate-photos'`);
    assert.equal(anonStorageRows.rows.length, 0, 'anon sees zero objects in private bucket');
    await expectSqlRejects(
      client,
      () => client.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('candidate-photos', $1)`, [pathA]),
      /row-level security/i,
      'anon cannot insert into storage.objects'
    );
    await resetJwtContext(client);

    // B. CUSTOMER A (owner) positive upload/select/metadata & negative path/cross-customer checks
    await setJwtContext(client, 'customer', custAId);
    await client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [pathA, custAId]);
    await client.query(
      `INSERT INTO public.profile_photos (profile_id, storage_bucket, storage_path, file_name, mime_type, file_size_bytes)
       VALUES ($1, 'candidate-photos', $2, 'portrait.jpg', 'image/jpeg', 102400)`,
      [profA.id, pathA]
    );

    const ownerSelect = await client.query(`SELECT name FROM storage.objects WHERE bucket_id = 'candidate-photos' ORDER BY name`);
    assert.deepEqual(ownerSelect.rows.map((r) => r.name), [pathA], 'Owner sees only own object, never Customer B object');
    const ownerPhotoRows = await client.query(`SELECT storage_path FROM public.profile_photos ORDER BY storage_path`);
    assert.deepEqual(ownerPhotoRows.rows.map((r) => r.storage_path), [pathA], 'Owner sees only own profile_photos metadata');
    const { rows: [ownerDelPred] } = await client.query(
      `SELECT
         public.can_access_candidate_photo_object('candidate-photos', $1, 'DELETE') AS allow_own,
         public.can_access_candidate_photo_object('candidate-photos', $2, 'DELETE') AS allow_other`,
      [pathA, pathB]
    );
    assert.equal(ownerDelPred.allow_own, true, 'Owner allowed DELETE predicate on own object');
    assert.equal(ownerDelPred.allow_other, false, 'Owner denied DELETE predicate on Customer B object');

    await expectSqlRejects(
      client,
      () => client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [badNamedPath, custAId]),
      /row-level security/i,
      'Must reject non-UUID object names that could leak PII'
    );
    await expectSqlRejects(
      client,
      () => client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [traversalPath, custAId]),
      /row-level security/i,
      'Must reject path traversal object names'
    );
    await expectSqlRejects(
      client,
      () => client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [pathB, custAId]),
      /row-level security/i,
      'Customer A cannot upload into Customer B profile folder'
    );
    await expectSqlRejects(
      client,
      () => client.query(
        `INSERT INTO public.profile_photos (profile_id, storage_bucket, storage_path, file_name, mime_type, file_size_bytes)
         VALUES ($1, 'candidate-photos', $2, 'hijack.jpg', 'image/jpeg', 1024)`,
        [profB.id, pathB]
      ),
      /row-level security/i,
      'Customer A cannot insert profile_photos metadata for Customer B'
    );
    const updRes = await client.query(
      `UPDATE storage.objects SET name = $1 WHERE name = $2 RETURNING name`,
      [badNamedPath, pathA]
    );
    assert.equal(updRes.rows.length, 0, 'In-place UPDATE on storage.objects must update 0 rows (immutable UUID paths)');
    await resetJwtContext(client);

    // C. CUSTOMER B (unrelated customer) denied reading or deleting Customer A object/metadata
    await setJwtContext(client, 'customer', custBId);
    const custBSelect = await client.query(`SELECT name FROM storage.objects WHERE name = $1`, [pathA]);
    assert.equal(custBSelect.rows.length, 0, 'Unrelated Customer B cannot read Customer A storage object');
    const { rows: [custBDelPred] } = await client.query(
      `SELECT public.can_access_candidate_photo_object('candidate-photos', $1, 'DELETE') AS allow`,
      [pathA]
    );
    assert.equal(custBDelPred.allow, false, 'Unrelated Customer B denied Storage DELETE predicate on Customer A object');
    const custBDelMeta = await client.query(`DELETE FROM public.profile_photos WHERE storage_path = $1 RETURNING id`, [pathA]);
    assert.equal(custBDelMeta.rows.length, 0, 'Unrelated Customer B cannot delete Customer A profile_photos row');
    await resetJwtContext(client);

    // D. SUSPENDED STAFF denied read/upload/delete
    await setJwtContext(client, 'matchmaker', suspStaffId);
    const suspSelect = await client.query(`SELECT name FROM storage.objects WHERE name = $1`, [pathA]);
    assert.equal(suspSelect.rows.length, 0, 'Suspended staff must not read storage objects');
    const { rows: [suspDelPred] } = await client.query(
      `SELECT public.can_access_candidate_photo_object('candidate-photos', $1, 'DELETE') AS allow`,
      [pathA]
    );
    assert.equal(suspDelPred.allow, false, 'Suspended staff denied Storage DELETE predicate');
    const suspDelMeta = await client.query(`DELETE FROM public.profile_photos WHERE storage_path = $1 RETURNING id`, [pathA]);
    assert.equal(suspDelMeta.rows.length, 0, 'Suspended staff cannot delete profile_photos rows');
    await expectSqlRejects(
      client,
      () => client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [pathAdminUpload, suspStaffId]),
      /row-level security/i,
      'Suspended staff must not upload storage objects'
    );
    await resetJwtContext(client);

    // E. ACTIVE MATCHMAKER & ADMIN allowed when consented
    await setJwtContext(client, 'matchmaker', nadeemId);
    const mmSelect = await client.query(`SELECT name FROM storage.objects WHERE name = $1`, [pathA]);
    assert.equal(mmSelect.rows.length, 1);
    const { rows: [mmDelPred] } = await client.query(
      `SELECT public.can_access_candidate_photo_object('candidate-photos', $1, 'DELETE') AS allow`,
      [pathA]
    );
    assert.equal(mmDelPred.allow, true);
    await client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [pathAdminUpload, nadeemId]);
    await resetJwtContext(client);

    await setJwtContext(client, 'admin', adminId);
    const admSelect = await client.query(`SELECT name FROM storage.objects WHERE name = $1`, [pathA]);
    assert.equal(admSelect.rows.length, 1);
    const { rows: [admDelPred] } = await client.query(
      `SELECT public.can_access_candidate_photo_object('candidate-photos', $1, 'DELETE') AS allow`,
      [pathA]
    );
    assert.equal(admDelPred.allow, true);
    await resetJwtContext(client);

    // F. Consent withdrawal immediately blocks SELECT & INSERT, while owner/staff DELETE purge still works
    await client.query(`SAVEPOINT sp_t044_withdraw`);
    await setJwtContext(client, 'matchmaker', nadeemId);
    await client.query(`SELECT public.execute_candidate_privacy_erasure($1, FALSE)`, [profA.id]);
    const mmPostWithdrawSelect = await client.query(`SELECT name FROM storage.objects WHERE name = $1`, [pathA]);
    assert.equal(mmPostWithdrawSelect.rows.length, 0, 'Consent withdrawal blocks Storage SELECT immediately');
    await expectSqlRejects(
      client,
      () => client.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('candidate-photos', $1, $2)`, [`private-photos/${profA.id}/${randomUUID()}.jpg`, nadeemId]),
      /row-level security/i,
      'Consent withdrawal blocks new Storage uploads immediately'
    );
    const { rows: [mmPurgePred] } = await client.query(
      `SELECT public.can_access_candidate_photo_object('candidate-photos', $1, 'DELETE') AS allow`,
      [pathA]
    );
    assert.equal(mmPurgePred.allow, true, 'Authorized Storage purge DELETE remains allowed after consent withdrawal');
    const mmPurgeMeta = await client.query(`DELETE FROM public.profile_photos WHERE storage_path = $1 RETURNING id`, [pathA]);
    assert.equal(mmPurgeMeta.rows.length, 1, 'Authorized profile_photos metadata purge succeeds after consent withdrawal');
    await resetJwtContext(client);
    await client.query(`ROLLBACK TO SAVEPOINT sp_t044_withdraw`);
    await client.query(`RELEASE SAVEPOINT sp_t044_withdraw`);

    // Owner self-delete allowed on own profile_photos + Storage DELETE predicate
    await setJwtContext(client, 'customer', custAId);
    const { rows: [ownerPurgePred] } = await client.query(
      `SELECT public.can_access_candidate_photo_object('candidate-photos', $1, 'DELETE') AS allow`,
      [pathA]
    );
    assert.equal(ownerPurgePred.allow, true);
    const ownerDelMeta = await client.query(`DELETE FROM public.profile_photos WHERE storage_path = $1 RETURNING id`, [pathA]);
    assert.equal(ownerDelMeta.rows.length, 1, 'Owner self-delete succeeds on own profile_photos');
    await resetJwtContext(client);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end().catch(() => {});
  }
});

// =============================================================================
// 3. Live Storage HTTP Anonymous Negative Verification
// =============================================================================

test('T-044 Live Storage HTTP: anonymous upload, download, signed URL, and public URL are denied', async (t) => {
  if (!ENV_CFG.SUPABASE_URL || !ENV_CFG.SUPABASE_ANON_KEY) {
    t.skip('SUPABASE_URL or SUPABASE_ANON_KEY not configured');
    return;
  }

  const sbAnon = createClient(ENV_CFG.SUPABASE_URL, ENV_CFG.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const probePath = `private-photos/${randomUUID()}/${randomUUID()}.jpg`;

  const listRes = await sbAnon.storage.from('candidate-photos').list('');
  assert.equal(listRes.error, null);
  assert.deepEqual(listRes.data, []);

  const uploadRes = await sbAnon.storage
    .from('candidate-photos')
    .upload(probePath, new Uint8Array([0xff, 0xd8, 0xff]), { contentType: 'image/jpeg' });
  assert.ok(uploadRes.error, 'Anonymous Storage upload must fail');
  assert.equal(String(uploadRes.error.statusCode), '403');

  const downloadRes = await sbAnon.storage.from('candidate-photos').download(probePath);
  assert.ok(downloadRes.error, 'Anonymous Storage download must fail');

  const signRes = await sbAnon.storage.from('candidate-photos').createSignedUrl(probePath, 60);
  assert.ok(signRes.error || !signRes.data?.signedUrl, 'Anonymous signed URL creation must fail');

  const pubUrl = sbAnon.storage.from('candidate-photos').getPublicUrl(probePath).data.publicUrl;
  const pubResp = await fetch(pubUrl);
  assert.ok([400, 401, 403, 404].includes(pubResp.status), `Private bucket public URL must deny access (got ${pubResp.status})`);
});

// =============================================================================
// 4. Live Authenticated HTTP Storage Lifecycle (Signed URL Expiry / Purge)
// =============================================================================

test('T-044 Live Storage HTTP (Authenticated Lifecycle): owner/staff upload, signed URL expiry, revocation, and purge', async (t) => {
  const adminKey = ENV_CFG.SUPABASE_SERVICE_ROLE_KEY || ENV_CFG.SUPABASE_SECRET_KEY;
  if (!ENV_CFG.SUPABASE_URL || !ENV_CFG.SUPABASE_ANON_KEY || !adminKey || !ENV_CFG.DATABASE_URL) {
    t.skip('BLOCKED: Valid SUPABASE_SERVICE_ROLE_KEY / DATABASE_URL missing in environment.');
    return;
  }

  // Probe whether configured admin key is accepted by Supabase Auth Admin and Storage APIs
  const sbAdmin = createClient(ENV_CFG.SUPABASE_URL, adminKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const authProbe = await sbAdmin.auth.admin.listUsers({ page: 1, perPage: 1 });
  const storageProbe = await sbAdmin.storage.getBucket('candidate-photos');

  if (authProbe.error || storageProbe.error) {
    t.skip(
      `BLOCKED: Configured admin credential cannot execute live authenticated HTTP Storage tests (auth="${authProbe.error?.message || 'ok'}", storage="${storageProbe.error?.message || 'ok'}"). Owner must supply valid staging SUPABASE_SERVICE_ROLE_KEY and/or synthetic staging Auth identities.`
    );
    return;
  }

  // Verify live bucket metadata via Storage API matches approved privacy contract
  assert.equal(storageProbe.data.public, false, 'Live Storage bucket candidate-photos must be private');
  assert.equal(Number(storageProbe.data.file_size_limit), 5242880, 'Live bucket size limit must be 5 MiB');
  assert.deepEqual(
    storageProbe.data.allowed_mime_types,
    ['image/jpeg', 'image/png', 'image/webp'],
    'Live bucket allowed_mime_types must strictly restrict to JPEG/PNG/WebP'
  );

  const pgClient = await createPgClient();
  const tag = randomUUID().slice(0, 8);
  const createdUserIds = [];
  const uploadedPaths = [];
  const createdProfileIds = [];

  async function createSignedInSyntheticActor(role, accountStatus = 'active') {
    const email = `t044.http.${role}.${tag}.${randomUUID().slice(0, 4)}@example.invalid`;
    const password = `T044!${randomUUID()}`;
    const { data, error } = await sbAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(error, null, `Failed creating synthetic Auth user (${role}): ${error?.message}`);
    const userId = data.user.id;
    createdUserIds.push(userId);

    await pgClient.query(
      `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status)
       VALUES ($1, $2, $3, 'en', $4)`,
      [userId, email, `Synth ${role}`, accountStatus]
    );
    await pgClient.query(
      `INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2::public.app_role)`,
      [userId, role]
    );

    const client = createClient(ENV_CFG.SUPABASE_URL, ENV_CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, `Failed signing in synthetic user (${role}): ${signIn.error?.message}`);
    return { userId, client };
  }

  try {
    const custA = await createSignedInSyntheticActor('customer', 'active');
    const custB = await createSignedInSyntheticActor('customer', 'active');
    const matchmaker = await createSignedInSyntheticActor('matchmaker', 'active');
    const admin = await createSignedInSyntheticActor('admin', 'active');
    const suspStaff = await createSignedInSyntheticActor('matchmaker', 'suspended');

    const { rows: [profA] } = await pgClient.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         hometown, current_city, residence_area, status, source, contact_person, contact_phone,
         photo_permission_granted, representative_consent_certified, created_by, account_id
       ) VALUES (
         $1, 'Sana HTTP Synthetic', 'Sana H.', 'female', 24, 63, '5''3"',
         'never_married', 'Islam', 'Sunni', 'Sheikh', 'BS', 'IT', 'Designer', 'UI Designer',
         'Lahore', 'Lahore', 'Model Town', 'active', 'direct_web', 'Father', '+92 300 4441001',
         TRUE, TRUE, $2, $2
       ) RETURNING id`,
      [`GLS-T44HA-${tag}`, custA.userId]
    );
    createdProfileIds.push(profA.id);

    const { rows: [profB] } = await pgClient.query(
      `INSERT INTO public.profiles (
         reference_code, full_name, display_name, gender, age, height_inches, height_display,
         marital_status, religion, aqeedah, caste, education_level, education_field, occupation, job_title,
         hometown, current_city, residence_area, status, source, contact_person, contact_phone,
         photo_permission_granted, representative_consent_certified, created_by, account_id
       ) VALUES (
         $1, 'Hina HTTP Synthetic', 'Hina H.', 'female', 26, 64, '5''4"',
         'never_married', 'Islam', 'Sunni', 'Malik', 'MA', 'English', 'Teacher', 'Teacher',
         'Multan', 'Multan', 'Cantt', 'active', 'direct_web', 'Self', '+92 300 4441002',
         TRUE, TRUE, $2, $2
       ) RETURNING id`,
      [`GLS-T44HB-${tag}`, custB.userId]
    );
    createdProfileIds.push(profB.id);

    await pgClient.query(
      `INSERT INTO public.candidate_consents (profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status) VALUES
       ($1, 'profile_intake', TRUE, 'self', 'Sana Synthetic', NOW(), 'granted'),
       ($1, 'photo_storage', TRUE, 'self', 'Sana Synthetic', NOW(), 'granted'),
       ($2, 'profile_intake', TRUE, 'self', 'Hina Synthetic', NOW(), 'granted'),
       ($2, 'photo_storage', TRUE, 'self', 'Hina Synthetic', NOW(), 'granted')`,
      [profA.id, profB.id]
    );

    const validJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const oversizedBuf = new Uint8Array(5 * 1024 * 1024 + 1024);

    const pathA = `private-photos/${profA.id}/${randomUUID()}.jpg`;
    const pathPurgeCheck = `private-photos/${profA.id}/${randomUUID()}.jpg`;
    const pathMM = `private-photos/${profA.id}/${randomUUID()}.png`;
    const pathBCold = `private-photos/${profB.id}/${randomUUID()}.jpg`;
    const pathBWarm = `private-photos/${profB.id}/${randomUUID()}.jpg`;
    const pathBadName = `private-photos/${profA.id}/Sana-Leaked-Name.jpg`;
    const pathTraversal = `private-photos/${profA.id}/../escape.jpg`;
    const pathWrongFolder = `private-photos/${profB.id}/${randomUUID()}.jpg`;
    uploadedPaths.push(pathA, pathPurgeCheck, pathMM, pathBCold, pathBWarm, pathBadName, pathWrongFolder);

    // 1. Negative MIME, size limit, and path validation via live Storage HTTP
    const badMime = await custA.client.storage
      .from('candidate-photos')
      .upload(`private-photos/${profA.id}/${randomUUID()}.jpg`, new TextEncoder().encode('plain-text'), { contentType: 'text/plain' });
    assert.ok(badMime.error, 'Live bucket must reject unsupported MIME type');

    const badSize = await custA.client.storage
      .from('candidate-photos')
      .upload(`private-photos/${profA.id}/${randomUUID()}.jpg`, oversizedBuf, { contentType: 'image/jpeg' });
    assert.ok(badSize.error, 'Live bucket must reject objects larger than 5 MiB');

    const badName = await custA.client.storage
      .from('candidate-photos')
      .upload(pathBadName, validJpg, { contentType: 'image/jpeg' });
    assert.ok(badName.error, 'Live Storage RLS must reject non-UUID object filenames');

    const badTraversal = await custA.client.storage
      .from('candidate-photos')
      .upload(pathTraversal, validJpg, { contentType: 'image/jpeg' });
    assert.ok(badTraversal.error, 'Live Storage must reject path traversal object names');

    const wrongFolder = await custA.client.storage
      .from('candidate-photos')
      .upload(pathWrongFolder, validJpg, { contentType: 'image/jpeg' });
    assert.ok(wrongFolder.error, 'Customer A must be denied HTTP upload into Customer B profile folder');

    // 2. Owner upload (no-cache), metadata write, overwrite denial, download & signed URL expiry wait
    const upA = await custA.client.storage
      .from('candidate-photos')
      .upload(pathA, validJpg, { contentType: 'image/jpeg', cacheControl: '0', upsert: false });
    assert.equal(upA.error, null, `Owner upload failed: ${upA.error?.message}`);

    const upPurgeCheck = await custA.client.storage
      .from('candidate-photos')
      .upload(pathPurgeCheck, validJpg, { contentType: 'image/jpeg', cacheControl: '0', upsert: false });
    assert.equal(upPurgeCheck.error, null, `Owner second upload failed: ${upPurgeCheck.error?.message}`);

    const metaInsert = await custA.client.from('profile_photos').insert([
      { profile_id: profA.id, storage_bucket: 'candidate-photos', storage_path: pathA, file_name: 'a.jpg', mime_type: 'image/jpeg', file_size_bytes: validJpg.length },
      { profile_id: profA.id, storage_bucket: 'candidate-photos', storage_path: pathPurgeCheck, file_name: 'purge.jpg', mime_type: 'image/jpeg', file_size_bytes: validJpg.length },
    ]);
    assert.equal(metaInsert.error, null, `Owner profile_photos insert failed: ${metaInsert.error?.message}`);

    const overwriteRes = await custA.client.storage
      .from('candidate-photos')
      .upload(pathA, validJpg, { contentType: 'image/jpeg', cacheControl: '0', upsert: true });
    assert.ok(overwriteRes.error, 'In-place upsert overwrite must fail under immutable update-deny RLS');

    const dlA = await custA.client.storage.from('candidate-photos').download(pathA);
    assert.equal(dlA.error, null, `Owner download failed: ${dlA.error?.message}`);
    assert.equal(dlA.data.size, validJpg.length);

    const shortSign = await custA.client.storage.from('candidate-photos').createSignedUrl(pathA, 2);
    assert.equal(shortSign.error, null, `Signed URL issuance failed: ${shortSign.error?.message}`);
    assert.ok(shortSign.data?.signedUrl);

    const beforeExpResp = await fetch(shortSign.data.signedUrl);
    assert.equal(beforeExpResp.status, 200, 'Signed URL must serve bytes before expiry');
    const beforeExpBytes = new Uint8Array(await beforeExpResp.arrayBuffer());
    assert.equal(beforeExpBytes.length, validJpg.length);

    await new Promise((resolve) => setTimeout(resolve, 3200));
    const afterExpResp = await fetch(shortSign.data.signedUrl);
    assert.ok([400, 401, 403, 404].includes(afterExpResp.status), `Expired signed URL must fail (got ${afterExpResp.status})`);

    // 3. Cross-customer (Customer B) and suspended staff HTTP denials
    const custBDl = await custB.client.storage.from('candidate-photos').download(pathA);
    assert.ok(custBDl.error, 'Customer B must not download Customer A object');
    const custBSign = await custB.client.storage.from('candidate-photos').createSignedUrl(pathA, 60);
    assert.ok(custBSign.error || !custBSign.data?.signedUrl, 'Customer B must not mint signed URL for Customer A object');
    const custBList = await custB.client.storage.from('candidate-photos').list(`private-photos/${profA.id}`);
    assert.equal(custBList.error, null);
    assert.deepEqual(custBList.data, [], 'Customer B must list zero objects under Customer A folder');
    const custBRemove = await custB.client.storage.from('candidate-photos').remove([pathA]);
    assert.equal(custBRemove.data?.length ?? 0, 0, 'Customer B must remove zero Customer A objects');

    const suspDl = await suspStaff.client.storage.from('candidate-photos').download(pathA);
    assert.ok(suspDl.error, 'Suspended staff must not download candidate photos');
    const suspSign = await suspStaff.client.storage.from('candidate-photos').createSignedUrl(pathA, 60);
    assert.ok(suspSign.error || !suspSign.data?.signedUrl, 'Suspended staff must not create signed URLs');
    const suspUp = await suspStaff.client.storage
      .from('candidate-photos')
      .upload(`private-photos/${profA.id}/${randomUUID()}.jpg`, validJpg, { contentType: 'image/jpeg' });
    assert.ok(suspUp.error, 'Suspended staff must not upload candidate photos');
    const suspRemove = await suspStaff.client.storage.from('candidate-photos').remove([pathA]);
    assert.equal(suspRemove.data?.length ?? 0, 0, 'Suspended staff must remove zero objects');

    // 4. Active matchmaker & admin HTTP operations
    const mmDl = await matchmaker.client.storage.from('candidate-photos').download(pathA);
    assert.equal(mmDl.error, null, `Matchmaker download failed: ${mmDl.error?.message}`);
    const mmUp = await matchmaker.client.storage
      .from('candidate-photos')
      .upload(pathMM, validPng, { contentType: 'image/png', cacheControl: '0', upsert: false });
    assert.equal(mmUp.error, null, `Matchmaker upload failed: ${mmUp.error?.message}`);
    const mmMetaInsert = await matchmaker.client.from('profile_photos').insert({
      profile_id: profA.id,
      storage_bucket: 'candidate-photos',
      storage_path: pathMM,
      file_name: 'mm.png',
      mime_type: 'image/png',
      file_size_bytes: validPng.length,
    });
    assert.equal(mmMetaInsert.error, null, `Matchmaker metadata insert failed: ${mmMetaInsert.error?.message}`);

    const admDl = await admin.client.storage.from('candidate-photos').download(pathMM);
    assert.equal(admDl.error, null, `Admin download failed: ${admDl.error?.message}`);
    assert.equal(admDl.data.size, validPng.length);

    const pubUrlResp = await fetch(admin.client.storage.from('candidate-photos').getPublicUrl(pathMM).data.publicUrl);
    assert.ok([400, 401, 403, 404].includes(pubUrlResp.status), 'Public URL must remain denied on private bucket');

    // 5. Full OPEN-008 Privacy Erasure & Purge HTTP flow (matching photos.ts order: owner & staff remove -> RPC withdraw -> metadata delete)
    const signBeforePurgeFetched = await matchmaker.client.storage.from('candidate-photos').createSignedUrl(pathPurgeCheck, 120);
    const signBeforePurgeCold = await matchmaker.client.storage.from('candidate-photos').createSignedUrl(pathPurgeCheck, 120);
    assert.equal(signBeforePurgeFetched.error, null);
    assert.equal(signBeforePurgeCold.error, null);
    assert.equal((await fetch(signBeforePurgeFetched.data.signedUrl)).status, 200);

    // Owner self-delete succeeds for own object
    const ownerRemoveRes = await custA.client.storage.from('candidate-photos').remove([pathA]);
    assert.equal(ownerRemoveRes.error, null, `Owner Storage delete failed: ${ownerRemoveRes.error?.message}`);
    assert.equal(ownerRemoveRes.data?.length, 1, 'Owner self-delete must remove 1 object over HTTP');

    const preRows = await matchmaker.client.from('profile_photos').select('storage_path').eq('profile_id', profA.id);
    assert.equal(preRows.error, null);
    assert.equal(preRows.data.length, 3);

    const remainingPathsToPurge = preRows.data.map((r) => r.storage_path).filter((p) => p !== pathA);
    const purgeRes = await matchmaker.client.storage
      .from('candidate-photos')
      .remove(remainingPathsToPurge);
    assert.equal(purgeRes.error, null, `Matchmaker Storage purge failed: ${purgeRes.error?.message}`);
    assert.equal(purgeRes.data?.length, 2, 'Remaining 2 profile A Storage objects must physically purge over HTTP');

    const eraseRpc = await matchmaker.client.rpc('execute_candidate_privacy_erasure', {
      p_profile_id: profA.id,
      p_erase_profile: false,
    });
    assert.equal(eraseRpc.error, null, `Privacy erasure RPC failed: ${eraseRpc.error?.message}`);
    assert.equal(eraseRpc.data?.success, true);

    const metaDel = await matchmaker.client.from('profile_photos').delete().eq('profile_id', profA.id);
    assert.equal(metaDel.error, null);

    // Uncached pre-issued signed URL & new signed URL/download must immediately fail after physical object purge
    const postPurgeColdSignedResp = await fetch(signBeforePurgeCold.data.signedUrl);
    assert.ok(
      [400, 401, 403, 404].includes(postPurgeColdSignedResp.status),
      `Uncached signed URL issued before object purge must fail immediately (got ${postPurgeColdSignedResp.status})`
    );
    const postPurgeNewSign = await matchmaker.client.storage.from('candidate-photos').createSignedUrl(pathPurgeCheck, 60);
    assert.ok(postPurgeNewSign.error || !postPurgeNewSign.data?.signedUrl, 'New signed URL after purge must fail');
    const postPurgeDl = await matchmaker.client.storage.from('candidate-photos').download(pathPurgeCheck);
    assert.ok(postPurgeDl.error, 'Authenticated download after purge must fail');

    const { rows: [remainingA] } = await pgClient.query(
      `SELECT
         (SELECT count(*) FROM storage.objects WHERE bucket_id = 'candidate-photos' AND name LIKE $1)::int AS objects_left,
         (SELECT count(*) FROM public.profile_photos WHERE profile_id = $2)::int AS rows_left`,
      [`private-photos/${profA.id}/%`, profA.id]
    );
    assert.equal(remainingA.objects_left, 0, 'Zero storage.objects must remain for purged Profile A');
    assert.equal(remainingA.rows_left, 0, 'Zero profile_photos metadata must remain for purged Profile A');

    // 6. Consent withdrawal immediately revokes Storage read/sign/list/info/upload on existing objects
    await custB.client.storage.from('candidate-photos').upload(pathBWarm, validJpg, { contentType: 'image/jpeg', cacheControl: '0' });
    await custB.client.storage.from('candidate-photos').upload(pathBCold, validJpg, { contentType: 'image/jpeg', cacheControl: '0' });
    const warmSignBefore = await custB.client.storage.from('candidate-photos').createSignedUrl(pathBWarm, 60);
    assert.equal(warmSignBefore.error, null);

    const withdrawB = await custB.client.rpc('execute_candidate_privacy_erasure', {
      p_profile_id: profB.id,
      p_erase_profile: false,
    });
    assert.equal(withdrawB.error, null, `Customer B withdrawal RPC failed: ${withdrawB.error?.message}`);

    const dlColdPost = await custB.client.storage.from('candidate-photos').download(pathBCold);
    assert.ok(dlColdPost.error, 'Cold authenticated download must immediately fail after consent withdrawal');
    const signWarmPost = await custB.client.storage.from('candidate-photos').createSignedUrl(pathBWarm, 60);
    assert.ok(signWarmPost.error || !signWarmPost.data?.signedUrl, 'Signed URL minting must fail immediately after consent withdrawal');
    const listPost = await custB.client.storage.from('candidate-photos').list(`private-photos/${profB.id}`);
    assert.equal(listPost.error, null);
    assert.deepEqual(listPost.data, [], 'Storage folder listing must return zero objects after consent withdrawal');
    const infoPost = await matchmaker.client.storage.from('candidate-photos').info(pathBWarm);
    assert.ok(infoPost.error, 'Storage metadata lookup must fail after consent withdrawal');
    const upPostWithdraw = await custB.client.storage
      .from('candidate-photos')
      .upload(`private-photos/${profB.id}/${randomUUID()}.jpg`, validJpg, { contentType: 'image/jpeg', cacheControl: '0' });
    assert.ok(upPostWithdraw.error, 'New upload must immediately fail after consent withdrawal');
  } finally {
    await sbAdmin.storage.from('candidate-photos').remove(uploadedPaths).catch(() => {});
    for (const pid of createdProfileIds) {
      await pgClient.query(`DELETE FROM public.profiles WHERE id = $1`, [pid]).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await pgClient.query(`DELETE FROM public.audit_events WHERE actor_id = $1`, [uid]).catch(() => {});
      await pgClient.query(`DELETE FROM public.user_roles WHERE user_id = $1`, [uid]).catch(() => {});
      await pgClient.query(`DELETE FROM public.user_profiles WHERE id = $1`, [uid]).catch(() => {});
      await sbAdmin.auth.admin.deleteUser(uid).catch(() => {});
    }
    await pgClient.end().catch(() => {});
  }
});
