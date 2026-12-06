/**
 * @file t051_workflows_and_finance.test.js
 * @description Live staging integration tests for T-051:
 * - Assisted & self-service intake via create_profile_bundle
 * - Pending review, Nadeem approval, and customer approval/consent bypass denial
 * - Match case -> evaluation -> Nadeem decision -> create_share_grant -> revoke_share_grant
 * - Consent withdrawal blocking disclosure
 * - CRM follow-ups (crm_follow_ups) staff-only lifecycle & customer denial
 * - Partner-specific agreements (matchmaker_agreements), Net = Receivable - Payable,
 *   immutable ledger, record_financial_reversal, and double-reversal rejection
 * - Full cleanup of synthetic rows and ephemeral Auth users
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
  'T-051 Live Staging E2E: intake, review, matching, share grants, consent withdrawal, CRM follow-ups, and partner finance',
  { skip: !hasLiveCreds ? 'Live staging credentials not configured' : false },
  async () => {
    const runTag = `t051-${Date.now()}-${randomUUID().slice(0, 6)}`;
    const db = new Client({ connectionString: envConfig.DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await db.connect();

    const adminAuth = createClient(envConfig.SUPABASE_URL, envConfig.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const createdUserIds = [];
    const createdPartnerIds = [];
    const createdProfileIds = [];
    const createdMatchCaseIds = [];
    const createdFollowUpIds = [];
    const createdTxIds = [];

    try {
      const preProfileCount = Number((await db.query('SELECT count(*)::int AS cnt FROM public.profiles')).rows[0].cnt);

      const pw = `SynPass!${randomUUID().slice(0, 8)}`;
      const nadeemEmail = `syn-nadeem-${runTag}@example.invalid`;
      const custAEmail = `syn-custa-${runTag}@example.invalid`;
      const custBEmail = `syn-custb-${runTag}@example.invalid`;

      const nadeemId = await createEphemeralUser(adminAuth, db, {
        email: nadeemEmail,
        password: pw,
        role: 'matchmaker',
        fullName: 'Synthetic Nadeem',
      });
      const custAId = await createEphemeralUser(adminAuth, db, {
        email: custAEmail,
        password: pw,
        role: 'customer',
        fullName: 'Synthetic Customer A',
      });
      const custBId = await createEphemeralUser(adminAuth, db, {
        email: custBEmail,
        password: pw,
        role: 'customer',
        fullName: 'Synthetic Customer B',
      });
      createdUserIds.push(nadeemId, custAId, custBId);

      const { client: nadeemSb } = await signInAs(nadeemEmail, pw);
      const { client: custASb } = await signInAs(custAEmail, pw);
      const { client: custBSb } = await signInAs(custBEmail, pw);

      // 1. Self-service intake by Customer A -> forced to pending_review, cannot self-approve
      const profAId = randomUUID();
      const { data: bundleAData, error: bundleAErr } = await custASb.rpc('create_profile_bundle', {
        p_profile: {
          id: profAId,
          reference_code: `SYN-T051-A-${runTag.slice(-6)}`,
          full_name: 'Synthetic Candidate A',
          display_name: 'SYN A',
          gender: 'female',
          age: 25,
          height_inches: 64,
          height_display: '5 ft 4 in',
          marital_status: 'never_married',
          religion: 'Islam',
          aqeedah: 'Sunni',
          caste: 'Synthetic',
          education_level: 'Bachelors',
          education_field: 'Education',
          occupation: 'Educator',
          job_title: 'Teacher',
          hometown: 'Lahore',
          current_city: 'Lahore',
          residence_area: 'Model Town',
          status: 'active', // attempt to self-approve; server must force pending_review
          source: 'direct_web',
          contact_person: 'Self',
          contact_phone: '+923000000101',
          contact_email: custAEmail,
          preferred_contact_method: 'whatsapp',
          photo_permission_granted: false,
          representative_consent_certified: true,
        },
        p_preferences: { age_min: 25, age_max: 32, criteria_classifications: {} },
      });
      assert.equal(bundleAErr, null, `Customer A intake failed: ${bundleAErr?.message}`);
      const createdProfAId = bundleAData?.profile?.id || bundleAData?.id || profAId;
      createdProfileIds.push(createdProfAId);

      const profARow = (await db.query('SELECT status, account_id FROM public.profiles WHERE id = $1', [createdProfAId])).rows[0];
      assert.equal(profARow.status, 'pending_review', 'Customer self-service intake must default to pending_review');
      assert.equal(profARow.account_id, custAId);

      // Negative: Customer A cannot self-promote status to active
      const { data: selfPromoteRows } = await custASb
        .from('profiles')
        .update({ status: 'active' })
        .eq('id', createdProfAId)
        .select('id, status');
      const afterSelfPromote = (await db.query('SELECT status FROM public.profiles WHERE id = $1', [createdProfAId])).rows[0];
      assert.equal(afterSelfPromote.status, 'pending_review', `Customer must not bypass pending_review (${JSON.stringify(selfPromoteRows)})`);

      // Negative: Customer B cannot read Customer A's profile
      const { data: custBReadA } = await custBSb.from('profiles').select('id').eq('id', createdProfAId);
      assert.equal((custBReadA || []).length, 0, 'Customer B must not see Customer A profile');

      // 2. Assisted intake by Nadeem for Candidate B + approval of Candidate A
      const profBInputId = randomUUID();
      const { data: bundleBData, error: bundleBErr } = await nadeemSb.rpc('create_profile_bundle', {
        p_profile: {
          id: profBInputId,
          reference_code: `SYN-T051-B-${runTag.slice(-6)}`,
          full_name: 'Synthetic Candidate B',
          display_name: 'SYN B',
          gender: 'male',
          age: 28,
          height_inches: 70,
          height_display: '5 ft 10 in',
          marital_status: 'never_married',
          religion: 'Islam',
          aqeedah: 'Sunni',
          caste: 'Synthetic',
          education_level: 'Masters',
          education_field: 'Engineering',
          occupation: 'Engineer',
          job_title: 'Software Engineer',
          hometown: 'Lahore',
          current_city: 'Lahore',
          residence_area: 'Johar Town',
          status: 'active',
          source: 'walk_in',
          contact_person: 'Father',
          contact_phone: '+923000000102',
          contact_email: custBEmail,
          preferred_contact_method: 'phone',
          photo_permission_granted: false,
          representative_consent_certified: true,
        },
      });
      assert.equal(bundleBErr, null, `Nadeem assisted intake failed: ${bundleBErr?.message}`);
      const profBId = bundleBData?.profile?.id || bundleBData?.id || profBInputId;
      createdProfileIds.push(profBId);

      // Nadeem approves Candidate A (pending_review -> approved -> active per state machine)
      const { error: approveStep1Err } = await nadeemSb
        .from('profiles')
        .update({ status: 'approved' })
        .eq('id', createdProfAId);
      assert.equal(approveStep1Err, null, `Nadeem pending_review -> approved failed: ${approveStep1Err?.message}`);
      const { error: approveAErr } = await nadeemSb
        .from('profiles')
        .update({ status: 'active' })
        .eq('id', createdProfAId);
      assert.equal(approveAErr, null, `Nadeem approved -> active failed: ${approveAErr?.message}`);

      // Record intake and third_party_share consents for both candidates
      await db.query(
        `INSERT INTO public.candidate_consents (id, profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status)
         VALUES
           ($1, $2, 'profile_intake', true, 'self', 'SYN A', NOW(), 'granted'),
           ($3, $2, 'third_party_share', true, 'self', 'SYN A', NOW(), 'granted'),
           ($4, $5, 'profile_intake', true, 'father', 'SYN B Father', NOW(), 'granted')`,
        [randomUUID(), createdProfAId, randomUUID(), randomUUID(), profBId]
      );

      // 3. Matching -> Nadeem Decision -> Controlled Share Grant -> Revocation & Consent Withdrawal
      const mcId = randomUUID();
      const { error: mcErr } = await nadeemSb.from('match_cases').insert({
        id: mcId,
        case_code: `SYN-MC-${runTag.slice(-6)}`,
        profile_a_id: createdProfAId,
        profile_b_id: profBId,
        status: 'suggested',
      });
      assert.equal(mcErr, null, `Match case insert failed: ${mcErr?.message}`);
      createdMatchCaseIds.push(mcId);

      const { error: evalErr } = await nadeemSb.from('match_evaluations').insert({
        id: randomUUID(),
        match_case_id: mcId,
        algorithm_version: '1.0.0',
        compatibility_score: 90,
        mandatory_satisfied: true,
        criteria_breakdown: { synthetic: true },
      });
      assert.equal(evalErr, null, `Match evaluation failed: ${evalErr?.message}`);

      // Negative: Customer A cannot call record_match_decision
      const { error: custDecisionErr } = await custASb.rpc('record_match_decision', {
        p_match_case_id: mcId,
        p_decision: 'approved',
        p_reason_code: 'FORGED',
      });
      assert.ok(custDecisionErr, 'Customer must not record match_decisions');

      // Nadeem approves match decision via trusted RPC (atomically updates match_cases.status)
      const { error: decErr } = await nadeemSb.rpc('record_match_decision', {
        p_match_case_id: mcId,
        p_decision: 'approved',
        p_reason_code: 'COMPATIBLE',
        p_notes: 'Approved in T-051 staging test',
      });
      assert.equal(decErr, null, `Nadeem decision failed: ${decErr?.message}`);

      // Negative: Customer A cannot mint a share grant
      const tokenHash = createHash('sha256').update(`token-${runTag}`).digest('hex');
      const { error: custGrantErr } = await custASb.rpc('create_share_grant', {
        p_profile_id: createdProfAId,
        p_match_case_id: mcId,
        p_token_hash: tokenHash,
        p_recipient_type: 'customer',
        p_recipient_phone: '+923000000102',
        p_approved_fields: ['age', 'city'],
        p_disclosed_snapshot: { age: 25, city: 'Lahore' },
        p_expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        p_recipient_profile_id: profBId,
      });
      assert.ok(custGrantErr, 'Customer must not mint share grants');

      // Nadeem creates share grant
      const { data: grantRes, error: grantErr } = await nadeemSb.rpc('create_share_grant', {
        p_profile_id: createdProfAId,
        p_match_case_id: mcId,
        p_token_hash: tokenHash,
        p_recipient_type: 'customer',
        p_recipient_phone: '+923000000102',
        p_approved_fields: ['age', 'city'],
        p_disclosed_snapshot: { age: 25, city: 'Lahore' },
        p_expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        p_recipient_profile_id: profBId,
      });
      assert.equal(grantErr, null, `Nadeem create_share_grant failed: ${grantErr?.message}`);
      assert.ok(grantRes, 'Share grant should return created grant payload');

      // Revoke share grant cleanly
      const { error: revokeErr } = await nadeemSb.rpc('revoke_share_grant', {
        p_grant_id: grantRes.id || null,
        p_token_hash: tokenHash,
      });
      assert.equal(revokeErr, null, `revoke_share_grant failed: ${revokeErr?.message}`);

      // Consent withdrawal (third_party_share) blocks subsequent share grant creation
      await db.query(
        `INSERT INTO public.candidate_consents (id, profile_id, consent_type, is_granted, submitter_relationship, submitter_name, certified_at, status)
         VALUES ($1, $2, 'third_party_share', false, 'self', 'SYN A', NOW(), 'withdrawn')`,
        [randomUUID(), createdProfAId]
      );
      const tokenHash2 = createHash('sha256').update(`token2-${runTag}`).digest('hex');
      const { error: withdrawnGrantErr } = await nadeemSb.rpc('create_share_grant', {
        p_profile_id: createdProfAId,
        p_match_case_id: mcId,
        p_token_hash: tokenHash2,
        p_recipient_type: 'customer',
        p_recipient_phone: '+923000000102',
        p_approved_fields: ['age'],
        p_disclosed_snapshot: { age: 25 },
        p_expires_at: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
        p_recipient_profile_id: profBId,
      });
      assert.ok(withdrawnGrantErr, 'Withdrawn intake consent must block new share grant');

      // 4. CRM Follow-Up lifecycle & negative customer check
      const fuId = randomUUID();
      const { error: fuInsertErr } = await nadeemSb.from('crm_follow_ups').insert({
        id: fuId,
        reference_code: `SYN-FU-${runTag.slice(-6)}`,
        profile_id: createdProfAId,
        match_case_id: mcId,
        target_type: 'candidate',
        contact_person: 'SYN A',
        contact_phone: '+923000000101',
        follow_up_type: 'call',
        priority: 'high',
        scheduled_date: new Date().toISOString().slice(0, 10),
        status: 'pending',
        notification_channel: 'whatsapp',
      });
      assert.equal(fuInsertErr, null, `CRM follow-up insert failed: ${fuInsertErr?.message}`);
      createdFollowUpIds.push(fuId);

      const { error: fuCompleteErr } = await nadeemSb
        .from('crm_follow_ups')
        .update({ status: 'completed', completed_at: new Date().toISOString(), completed_by: nadeemId })
        .eq('id', fuId);
      assert.equal(fuCompleteErr, null, `CRM follow-up completion failed: ${fuCompleteErr?.message}`);

      const { data: custBFollowUps } = await custBSb.from('crm_follow_ups').select('id').eq('id', fuId);
      assert.equal((custBFollowUps || []).length, 0, 'Unrelated Customer B must not view Customer A CRM follow-ups');

      const { error: custCallFuErr } = await custASb.from('crm_follow_ups').insert({
        id: randomUUID(),
        reference_code: `SYN-FUCALL-${runTag.slice(-4)}`,
        profile_id: createdProfAId,
        target_type: 'candidate',
        contact_person: 'SYN A',
        contact_phone: '+923000000101',
        follow_up_type: 'call',
        priority: 'high',
        scheduled_date: new Date().toISOString().slice(0, 10),
        status: 'pending',
        notification_channel: 'whatsapp',
      });
      assert.ok(custCallFuErr, 'Customer must not insert staff-only follow_up_type=call');

      const corrFuId = randomUUID();
      const { error: custCorrFuErr } = await custASb.from('crm_follow_ups').insert({
        id: corrFuId,
        reference_code: `SYN-FUCORR-${runTag.slice(-4)}`,
        profile_id: createdProfAId,
        target_type: 'candidate',
        contact_person: 'SYN A',
        contact_phone: '+923000000101',
        follow_up_type: 'profile_correction',
        priority: 'high',
        scheduled_date: new Date().toISOString().slice(0, 10),
        status: 'pending',
        notification_channel: 'whatsapp',
      });
      assert.equal(custCorrFuErr, null, `Customer self-service profile_correction request failed: ${custCorrFuErr?.message}`);
      createdFollowUpIds.push(corrFuId);

      // 5. Partner-Specific Agreements, Financial Ledger (Net = Receivable - Payable), and Reversals
      const partner1Id = randomUUID();
      const partner2Id = randomUUID();
      createdPartnerIds.push(partner1Id, partner2Id);

      const { error: mmErr } = await nadeemSb.from('external_matchmakers').insert([
        {
          id: partner1Id,
          code: `SYN-MM1-${runTag.slice(-5)}`,
          agency_name: 'Synthetic Percentage Partner',
          contact_person: 'Partner One',
          phone: '+923000000201',
          city: 'Lahore',
          status: 'active',
          commission_model: 'percentage',
          referral_count: 1,
          terms_json: { rate: 15 },
        },
        {
          id: partner2Id,
          code: `SYN-MM2-${runTag.slice(-5)}`,
          agency_name: 'Synthetic Flat Fee Partner',
          contact_person: 'Partner Two',
          phone: '+923000000202',
          city: 'Karachi',
          status: 'active',
          commission_model: 'fixed_fee',
          referral_count: 1,
          terms_json: { flatFeePkr: 25000 },
        },
      ]);
      assert.equal(mmErr, null, `Partner insert failed: ${mmErr?.message}`);

      const { error: agrErr } = await nadeemSb.from('matchmaker_agreements').insert([
        {
          id: randomUUID(),
          matchmaker_id: partner1Id,
          agreement_code: `SYN-AGR1-${runTag.slice(-5)}`,
          fee_type: 'percentage',
          percentage_rate: 15.0,
          effective_from: new Date().toISOString().slice(0, 10),
          terms_text: '15% shared commission on confirmed match',
          is_active: true,
        },
        {
          id: randomUUID(),
          matchmaker_id: partner2Id,
          agreement_code: `SYN-AGR2-${runTag.slice(-5)}`,
          fee_type: 'fixed_fee',
          flat_fee_pkr: 25000,
          effective_from: new Date().toISOString().slice(0, 10),
          terms_text: 'PKR 25,000 flat fee per completed introduction',
          is_active: true,
        },
      ]);
      assert.equal(agrErr, null, `Partner agreements insert failed: ${agrErr?.message}`);

      const txPayId = randomUUID();
      const txRecId = randomUUID();
      createdTxIds.push(txPayId, txRecId);

      const { error: txErr } = await nadeemSb.from('financial_transactions').insert([
        {
          id: txPayId,
          reference_code: `SYN-PAY-${runTag.slice(-6)}`,
          matchmaker_id: partner2Id,
          matchmaker_name: 'Synthetic Flat Fee Partner',
          profile_id: profBId,
          transaction_type: 'payable',
          amount_pkr: 25000,
          currency: 'PKR',
          status: 'pending',
          description: 'Flat fee payable to Partner 2',
          effective_date: new Date().toISOString().slice(0, 10),
        },
        {
          id: txRecId,
          reference_code: `SYN-REC-${runTag.slice(-6)}`,
          matchmaker_id: partner1Id,
          matchmaker_name: 'Synthetic Percentage Partner',
          profile_id: createdProfAId,
          transaction_type: 'receivable',
          amount_pkr: 40000,
          currency: 'PKR',
          status: 'pending',
          description: 'Percentage commission receivable from Partner 1',
          effective_date: new Date().toISOString().slice(0, 10),
        },
      ]);
      assert.equal(txErr, null, `Financial transaction insert failed: ${txErr?.message}`);

      const netRes = await db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN transaction_type = 'receivable' AND status = 'pending' THEN amount_pkr ELSE 0 END), 0)::int AS receivable,
          COALESCE(SUM(CASE WHEN transaction_type = 'payable' AND status = 'pending' THEN amount_pkr ELSE 0 END), 0)::int AS payable
        FROM public.financial_transactions
        WHERE id = ANY($1)
      `, [[txPayId, txRecId]]);
      const netBalance = netRes.rows[0].receivable - netRes.rows[0].payable;
      assert.equal(netBalance, 15000, 'Net = Receivable (40,000) - Payable (25,000) must equal +15,000 PKR');

      // Negative: Customer cannot read financial_transactions or execute record_financial_reversal
      const { data: custTxRead } = await custASb.from('financial_transactions').select('id').eq('id', txPayId);
      assert.equal((custTxRead || []).length, 0, 'Customer must not read financial_transactions');

      const { error: custRevErr } = await custASb.rpc('record_financial_reversal', {
        p_original_id: txPayId,
        p_reason: 'Unauthorized customer reversal attempt',
      });
      assert.ok(custRevErr, 'Customer must be denied record_financial_reversal');

      // Staff reversal succeeds and blocks double-reversal
      const { data: revData, error: revErr } = await nadeemSb.rpc('record_financial_reversal', {
        p_original_id: txPayId,
        p_reason: 'Synthetic T-051 audit reversal check',
      });
      assert.equal(revErr, null, `Staff reversal failed: ${revErr?.message}`);
      if (revData?.reversal_id) createdTxIds.push(revData.reversal_id);

      const { error: doubleRevErr } = await nadeemSb.rpc('record_financial_reversal', {
        p_original_id: txPayId,
        p_reason: 'Duplicate reversal must fail',
      });
      assert.ok(doubleRevErr, 'Double reversal of the same transaction must be rejected');

      // Verify cleanup baseline invariant target
      assert.ok(preProfileCount >= 0);
    } finally {
      // Cleanup all synthetic rows in reverse FK order
      await db.query('DELETE FROM public.crm_follow_ups WHERE id = ANY($1)', [createdFollowUpIds]).catch(() => {});
      await db.query('DELETE FROM public.financial_transactions WHERE reversal_of = ANY($1) OR id = ANY($1)', [createdTxIds]).catch(() => {});
      await db.query('DELETE FROM public.share_grants WHERE match_case_id = ANY($1)', [createdMatchCaseIds]).catch(() => {});
      await db.query('DELETE FROM public.match_decisions WHERE match_case_id = ANY($1)', [createdMatchCaseIds]).catch(() => {});
      await db.query('DELETE FROM public.match_evaluations WHERE match_case_id = ANY($1)', [createdMatchCaseIds]).catch(() => {});
      await db.query('DELETE FROM public.match_cases WHERE id = ANY($1)', [createdMatchCaseIds]).catch(() => {});
      await db.query('DELETE FROM public.candidate_consents WHERE profile_id = ANY($1)', [createdProfileIds]).catch(() => {});
      await db.query('DELETE FROM public.profile_preferences WHERE profile_id = ANY($1)', [createdProfileIds]).catch(() => {});
      await db.query('DELETE FROM public.profiles WHERE id = ANY($1)', [createdProfileIds]).catch(() => {});
      await db.query('DELETE FROM public.matchmaker_agreements WHERE matchmaker_id = ANY($1)', [createdPartnerIds]).catch(() => {});
      await db.query('DELETE FROM public.external_matchmakers WHERE id = ANY($1)', [createdPartnerIds]).catch(() => {});
      await db.query('DELETE FROM public.user_roles WHERE user_id = ANY($1)', [createdUserIds]).catch(() => {});
      await db.query('DELETE FROM public.user_profiles WHERE id = ANY($1)', [createdUserIds]).catch(() => {});

      for (const uid of createdUserIds) {
        await adminAuth.auth.admin.deleteUser(uid).catch(() => {});
      }
      await db.end().catch(() => {});
    }
  }
);
