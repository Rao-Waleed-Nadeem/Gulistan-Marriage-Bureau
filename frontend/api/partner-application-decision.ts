/**
 * Vercel Serverless Function: POST /api/partner-application-decision
 * Sends a polite, Gulistan-branded HTML email to the external matchmaker
 * when Nadeem/Admin approves or rejects their application.
 *
 * Strictly authenticated: verifies caller Supabase JWT and requires
 * role IN ('matchmaker', 'admin') in public.user_roles.
 */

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

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const authHeader = req.headers.authorization;
  const token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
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
    .select('reference_code, applicant_name, email')
    .eq('id', applicationId)
    .maybeSingle();

  if (!app || !app.email) {
    res.status(404).json({ error: 'APPLICATION_OR_EMAIL_NOT_FOUND' });
    return;
  }

  const mailRes = await sendEmail({
    to: app.email,
    subject:
      decision === 'approve'
        ? `Application Approved (${app.reference_code}) — Gulistan Marriage Bureau`
        : `Application Update (${app.reference_code}) — Gulistan Marriage Bureau`,
    html: buildPartnerDecisionEmailHtml({
      applicantName: app.applicant_name,
      referenceCode: app.reference_code,
      decision,
    }),
  });

  res.status(200).json({
    sent: mailRes.sent,
    reason: mailRes.reason || null,
  });
}
