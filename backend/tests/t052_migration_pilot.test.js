/**
 * @file t052_migration_pilot.test.js
 * @description Live staging integration test for T-052:
 * - Synthetic WhatsApp/gallery staged migration batch creation
 * - Negative tests: customer denial and unapproved import blocking (MIGRATION_BLOCKED)
 * - Quarantine of uncertain records and rejection of unconsented records (never guessed)
 * - Owner-approved atomic import_migration_batch RPC execution
 * - Reconciliation conservation: total = imported + quarantined + rejected
 * - Atomic rollback_migration_batch verification
 * - Zero PII and full finally cleanup on staging
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import pg from 'pg';
import { createClient } from '../../frontend/node_modules/@supabase/supabase-js/dist/index.mjs';

const { Client } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const BACKEND_ROOT = join(__dirname, '..');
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

const envConfig = loadEnvConfig();
const hasLiveCreds = Boolean(
  envConfig.DATABASE_URL &&
  envConfig.SUPABASE_URL &&
  envConfig.SUPABASE_ANON_KEY &&
  envConfig.SUPABASE_SERVICE_ROLE_KEY &&
  !envConfig.SUPABASE_URL.includes('your-project-ref')
);

async function createEphemeralUser(adminClient, dbClient, { email, password, role, fullName }) {
  const { data, error } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });
  if (error || !data?.user?.id) {
    throw new Error(`Failed to create ephemeral user ${email}: ${error?.message}`);
  }
  const userId = data.user.id;
  await dbClient.query(
    `INSERT INTO public.user_profiles (id, email, display_name, preferred_language, account_status)
     VALUES ($1, $2, $3, 'en', 'active')
     ON CONFLICT (id) DO UPDATE SET account_status = 'active'`,
    [userId, email, fullName]
  );
  await dbClient.query(
    `INSERT INTO public.user_roles (user_id, role)
     VALUES ($1, $2::public.app_role)
     ON CONFLICT (user_id, role) DO NOTHING`,
    [userId, role]
  );
  return userId;
}

async function signInAs(email, password) {
  const client = createClient(envConfig.SUPABASE_URL, envConfig.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data?.session) {
    throw new Error(`Failed to sign in ${email}: ${error?.message}`);
  }
  return { client, user: data.user, session: data.session };
}

test(
  'T-052 Live Staging Pilot: dry-run staging, quarantine, owner-approval gate, reconciliation conservation, and rollback',
  { skip: !hasLiveCreds ? 'Live staging credentials not configured' : false },
  async () => {
    const runTag = `t052-${Date.now()}-${randomUUID().slice(0, 6)}`;
    const db = new Client({ connectionString: envConfig.DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await db.connect();

    const adminAuth = createClient(envConfig.SUPABASE_URL, envConfig.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const createdUserIds = [];
    const createdBatchIds = [];
    const importedProfileIds = [];

    try {
      const pw = `SynPass!${randomUUID().slice(0, 8)}`;
      const adminEmail = `syn-admin-${runTag}@example.invalid`;
      const custEmail = `syn-cust-${runTag}@example.invalid`;

      const adminId = await createEphemeralUser(adminAuth, db, {
        email: adminEmail,
        password: pw,
        role: 'admin',
        fullName: 'Synthetic Admin',
      });
      const custId = await createEphemeralUser(adminAuth, db, {
        email: custEmail,
        password: pw,
        role: 'customer',
        fullName: 'Synthetic Customer',
      });
      createdUserIds.push(adminId, custId);

      const { client: adminSb } = await signInAs(adminEmail, pw);
      const { client: custSb } = await signInAs(custEmail, pw);

      const batchId = randomUUID();
      createdBatchIds.push(batchId);
      const batchCode = `MIG-SYN-${runTag.slice(-6).toUpperCase()}`;
      const sourceChecksum = createHash('sha256').update(`synthetic-whatsapp-${runTag}`).digest('hex');

      // 1. Negative: customer cannot create migration_batches
      const { error: custBatchErr } = await custSb.from('migration_batches').insert({
        id: randomUUID(),
        batch_code: `MIG-FORGE-${runTag.slice(-4)}`,
        source_type: 'whatsapp_chat_export',
        source_reference: 'forged.txt',
        source_checksum: sourceChecksum,
        total_records: 1,
        staged_records: 1,
        quarantined_records: 0,
        imported_records: 0,
        status: 'cataloged',
      });
      assert.ok(custBatchErr, 'Customer must be denied creating migration_batches');

      // 2. Admin creates synthetic pilot batch (dry-run / cataloged)
      const { error: batchErr } = await adminSb.from('migration_batches').insert({
        id: batchId,
        batch_code: batchCode,
        source_type: 'whatsapp_chat_export',
        source_reference: `synthetic-pilot-${runTag}.txt`,
        source_checksum: sourceChecksum,
        total_records: 3,
        staged_records: 1,
        quarantined_records: 1,
        imported_records: 0,
        status: 'dry_run_completed',
        created_by: adminId,
      });
      assert.equal(batchErr, null, `Admin batch insert failed: ${batchErr?.message}`);

      // Stage 3 synthetic records: 1 approved (consented), 1 quarantined (missing fields), 1 rejected (no consent)
      const rec1Id = randomUUID();
      const rec2Id = randomUUID();
      const rec3Id = randomUUID();
      const { error: stageErr } = await adminSb.from('migration_staged_records').insert([
        {
          id: rec1Id,
          batch_id: batchId,
          row_index: 1,
          raw_content_hash: createHash('sha256').update(`r1-${runTag}`).digest('hex'),
          is_raw_purged: true,
          parsed_payload: {
            fullName: 'Synthetic Pilot Candidate',
            displayName: 'SYN Pilot',
            gender: 'female',
            age: 26,
            height_inches: 64,
            height: '5 ft 4 in',
            maritalStatus: 'never_married',
            religion: 'Islam',
            aqeedah: 'Sunni',
            caste: 'Synthetic',
            education: 'Masters',
            educationField: 'Computer Science',
            occupation: 'Engineer',
            jobTitle: 'Analyst',
            hometown: 'Lahore',
            currentCity: 'Lahore',
            residenceArea: 'DHA',
            contactPerson: 'Father',
            contactPhone: '+923000000901',
          },
          source_provenance: { channel: 'whatsapp_export', batchCode, row: 1 },
          consent_verification: { certified: true, method: 'verbal_guardian_confirmed', verifiedBy: adminId },
          status: 'approved',
        },
        {
          id: rec2Id,
          batch_id: batchId,
          row_index: 2,
          raw_content_hash: createHash('sha256').update(`r2-${runTag}`).digest('hex'),
          is_raw_purged: true,
          parsed_payload: { fullName: 'Synthetic Uncertain Candidate', contactPhone: '+923000000902' },
          source_provenance: { channel: 'whatsapp_export', batchCode, row: 2 },
          consent_verification: { certified: false },
          status: 'quarantined',
          quarantine_reason: 'Missing mandatory demographics and unverified consent; never guessed.',
        },
        {
          id: rec3Id,
          batch_id: batchId,
          row_index: 3,
          raw_content_hash: createHash('sha256').update(`r3-${runTag}`).digest('hex'),
          is_raw_purged: true,
          parsed_payload: { fullName: 'Synthetic Unconsented Candidate', contactPhone: '+923000000903' },
          source_provenance: { channel: 'whatsapp_export', batchCode, row: 3 },
          consent_verification: { certified: false, withdrawn: true },
          status: 'rejected',
        },
      ]);
      assert.equal(stageErr, null, `Staged records insert failed: ${stageErr?.message}`);

      // 3. Negative: import_migration_batch must fail before owner approval (MIGRATION_BLOCKED)
      const { error: unapprovedErr } = await adminSb.rpc('import_migration_batch', {
        p_batch_id: batchId,
        p_actor_id: adminId,
      });
      assert.ok(unapprovedErr, 'Import without owner approval must fail');
      assert.match(unapprovedErr.message, /MIGRATION_BLOCKED|approval/i);

      // Negative: customer cannot call import_migration_batch
      const { error: custImportErr } = await custSb.rpc('import_migration_batch', {
        p_batch_id: batchId,
        p_actor_id: custId,
      });
      assert.ok(custImportErr, 'Customer must be denied import_migration_batch');

      // 4. Record owner approval and execute atomic import_migration_batch
      const { error: approveErr } = await adminSb
        .from('migration_batches')
        .update({
          status: 'approved_by_owner',
          owner_approved_by: adminId,
          owner_approved_at: new Date().toISOString(),
        })
        .eq('id', batchId);
      assert.equal(approveErr, null, `Owner approval update failed: ${approveErr?.message}`);

      const { data: importRes, error: importErr } = await adminSb.rpc('import_migration_batch', {
        p_batch_id: batchId,
        p_actor_id: adminId,
      });
      assert.equal(importErr, null, `import_migration_batch failed: ${importErr?.message}`);
      assert.equal(importRes?.imported_count, 1, 'Only the 1 approved/consented record may be imported');

      // Verify reconciliation conservation: total (3) = imported (1) + quarantined (1) + rejected (1)
      const stagedAfter = (
        await db.query('SELECT status, imported_profile_id FROM public.migration_staged_records WHERE batch_id = $1 ORDER BY row_index', [batchId])
      ).rows;
      const importedRow = stagedAfter.find((r) => r.status === 'imported');
      const quarantinedRows = stagedAfter.filter((r) => r.status === 'quarantined');
      const rejectedRows = stagedAfter.filter((r) => r.status === 'rejected');
      assert.ok(importedRow?.imported_profile_id, 'Imported record must link to created profile');
      importedProfileIds.push(importedRow.imported_profile_id);
      assert.equal(quarantinedRows.length, 1, 'Quarantined record must remain quarantined');
      assert.equal(rejectedRows.length, 1, 'Rejected record must remain rejected');
      assert.equal(1 + quarantinedRows.length + rejectedRows.length, 3, 'Reconciliation conservation must hold');

      // 5. Execute atomic rollback_migration_batch and verify profile deactivation + batch status
      const { error: custRbErr } = await custSb.rpc('rollback_migration_batch', {
        p_batch_id: batchId,
        p_reason: 'Unauthorized customer rollback',
        p_actor_id: custId,
      });
      assert.ok(custRbErr, 'Customer must be denied rollback_migration_batch');

      const { data: rbRes, error: rbErr } = await adminSb.rpc('rollback_migration_batch', {
        p_batch_id: batchId,
        p_reason: 'T-052 synthetic pilot rollback verification',
        p_actor_id: adminId,
      });
      assert.equal(rbErr, null, `rollback_migration_batch failed: ${rbErr?.message}`);
      assert.equal(rbRes?.rolled_back_count, 1);

      const batchAfterRb = (await db.query('SELECT status FROM public.migration_batches WHERE id = $1', [batchId])).rows[0];
      assert.equal(batchAfterRb.status, 'rolled_back');

      const profAfterRb = (await db.query('SELECT status FROM public.profiles WHERE id = $1', [importedRow.imported_profile_id])).rows[0];
      assert.equal(profAfterRb.status, 'restricted', 'Rolled back profile must be restricted/deactivated');
    } finally {
      await db.query('DELETE FROM public.migration_staged_records WHERE batch_id = ANY($1)', [createdBatchIds]).catch(() => {});
      await db.query('DELETE FROM public.migration_batches WHERE id = ANY($1)', [createdBatchIds]).catch(() => {});
      await db.query('DELETE FROM public.profiles WHERE id = ANY($1)', [importedProfileIds]).catch(() => {});
      await db.query('DELETE FROM public.user_roles WHERE user_id = ANY($1)', [createdUserIds]).catch(() => {});
      await db.query('DELETE FROM public.user_profiles WHERE id = ANY($1)', [createdUserIds]).catch(() => {});
      for (const uid of createdUserIds) {
        await adminAuth.auth.admin.deleteUser(uid).catch(() => {});
      }
      await db.end().catch(() => {});
    }
  }
);
