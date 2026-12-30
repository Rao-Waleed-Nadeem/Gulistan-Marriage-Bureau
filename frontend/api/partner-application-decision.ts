/**
 * Vercel Serverless Function: POST /api/partner-application-decision
 *
 * Strictly authenticated (verifies Supabase JWT + role IN ('matchmaker', 'admin')).
 *   - On `approve`: automatically creates the external partner's Auth account with
 *     a cryptographically strong 16-char temporary password, creates the
 *     `external_matchmakers` record + 1:1 `external_matchmaker_users` link
 *     (NEVER assigns staff `matchmaker` role!), sets status active, and sends the
 *     branded approval email containing email + temporary password.
 *   - On `reject`: sends a polite, branded rejection email to the applicant.
 */

import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { buildPartnerDecisionEmailHtml, sendEmail } from './_email.js';

interface VercelRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function generateStrongPassword(length = 16): string {
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const specials = '!@#$%&*?-_';
  const all = lower + upper + digits + specials;

  const chars = [
    lower[crypto.randomInt(0, lower.length)],
    upper[crypto.randomInt(0, upper.length)],
    digits[crypto.randomInt(0, digits.length)],
    specials[crypto.randomInt(0, specials.length)],
  ];

  while (chars.length < length) {
    chars.push(all[crypto.randomInt(0, all.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const authHeader = req.headers.authorization;
  const token =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';

  if (!token) {
    res.status(401).json({ error: 'UNAUTHENTICATED' });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    res.status(503).json({ error: 'SERVICE_NOT_CONFIGURED' });
    return;
  }

  let body: { applicationId?: string; decision?: string };
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as {
      applicationId?: string;
      decision?: string;
    };
  } catch {
    res.status(400).json({ error: 'INVALID_JSON' });
    return;
  }

  const applicationId = (body.applicationId || '').trim();
  const decision = (body.decision || '').trim().toLowerCase();

  if (!applicationId || (decision !== 'approve' && decision !== 'reject')) {
    res.status(400).json({ error: 'INVALID_INPUT' });
    return;
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verify caller identity and staff role
  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user?.id) {
    res.status(401).json({ error: 'UNAUTHENTICATED' });
    return;
  }

  const { data: roleRow } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id)
    .in('role', ['matchmaker', 'admin'])
    .limit(1)
    .maybeSingle();

  if (!roleRow) {
    res.status(403).json({ error: 'UNAUTHORIZED' });
    return;
  }

  const { data: app } = await supabase
    .from('external_matchmaker_applications')
    .select('id, reference_code, applicant_name, agency_name, phone, email, city, linked_matchmaker_id')
    .eq('id', applicationId)
    .maybeSingle();

  if (!app || !app.email) {
    res.status(404).json({ error: 'APPLICATION_OR_EMAIL_NOT_FOUND' });
    return;
  }

  const appUrl =
    process.env.PRODUCTION_APP_URL ||
    process.env.VITE_APP_URL ||
    (typeof req.headers.origin === 'string' ? req.headers.origin : '');

  if (decision === 'reject') {
    const mailRes = await sendEmail({
      to: app.email,
      subject: `Application Update (${app.reference_code}) — Gulistan Marriage Bureau`,
      html: buildPartnerDecisionEmailHtml({
        applicantName: app.applicant_name,
        referenceCode: app.reference_code,
        decision: 'reject',
      }),
    });
    res.status(200).json({ sent: mailRes.sent, provisioned: false, reason: mailRes.reason || null });
    return;
  }

  // APPROVE: auto-provision partner Auth user + external_matchmakers + 1:1 link
  const temporaryPassword = generateStrongPassword(16);
  let provisioned = false;

  try {
    // 1. Create Auth user (or fail safely if already exists)
    const { data: createdAuth, error: createAuthErr } = await supabase.auth.admin.createUser({
      email: app.email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        full_name: app.applicant_name,
        account_type: 'external_partner',
      },
    });

    if (createAuthErr || !createdAuth?.user?.id) {
      res.status(409).json({
        sent: false,
        provisioned: false,
        reason: createAuthErr?.message || 'AUTH_USER_CREATE_FAILED',
      });
      return;
    }

    const authUserId = createdAuth.user.id;

    // 2. Ensure active user_profiles row + non-staff `customer` role (NEVER `matchmaker`)
    await supabase.from('user_profiles').upsert(
      {
        id: authUserId,
        full_name: app.applicant_name,
        account_status: 'active',
      },
      { onConflict: 'id' }
    );

    await supabase.from('user_roles').upsert(
      {
        user_id: authUserId,
        role: 'customer',
        assigned_by: userData.user.id,
      },
      { onConflict: 'user_id,role' }
    );

    // 3. Create external_matchmakers directory record
    let matchmakerId = app.linked_matchmaker_id as string | null;
    if (!matchmakerId) {
      const cityCode = (app.city || 'GEN').replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase() || 'GEN';
      const partnerCode = `MM-${cityCode}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const { data: mmRow, error: mmErr } = await supabase
        .from('external_matchmakers')
        .insert({
          code: partnerCode,
          agency_name: app.agency_name || app.applicant_name,
          contact_person: app.applicant_name,
          phone: app.phone,
          email: app.email,
          city: app.city,
          status: 'active',
          commission_model: 'percentage',
          referral_count: 0,
        })
        .select('id')
        .single();

      if (mmErr || !mmRow?.id) {
        throw new Error(mmErr?.message || 'PARTNER_RECORD_CREATE_FAILED');
      }
      matchmakerId = mmRow.id;
    }

    // 4. Create strict 1:1 external_matchmaker_users link (least-privilege partner capabilities)
    await supabase.from('external_matchmaker_users').insert({
      external_matchmaker_id: matchmakerId,
      auth_user_id: authUserId,
      application_id: app.id,
      status: 'active',
      can_submit_profiles: true,
      can_discover_profiles: true,
      can_request_matches: true,
      can_view_own_finance: false,
      activated_at: new Date().toISOString(),
      created_by: userData.user.id,
    });

    // 5. Update application status -> active & link matchmaker ID
    await supabase
      .from('external_matchmaker_applications')
      .update({
        status: 'active',
        linked_matchmaker_id: matchmakerId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', app.id);

    provisioned = true;

    // 6. Send branded approval email containing email + generated temporary password
    const mailRes = await sendEmail({
      to: app.email,
      subject: `Application Approved — Your Login Details (${app.reference_code})`,
      html: buildPartnerDecisionEmailHtml({
        applicantName: app.applicant_name,
        referenceCode: app.reference_code,
        decision: 'approve',
        loginEmail: app.email,
        temporaryPassword,
        loginUrl: appUrl || undefined,
      }),
    });

    res.status(200).json({
      sent: mailRes.sent,
      provisioned,
      reason: mailRes.reason || null,
    });
  } catch {
    res.status(500).json({
      sent: false,
      provisioned,
      reason: 'PROVISIONING_FAILED',
    });
  }
}
