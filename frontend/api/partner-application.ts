/**
 * Vercel Serverless Function: POST /api/partner-application
 *
 * Security invariants:
 * 1. Keeps public `anon` database access 100% CLOSED — calls
 *    public.submit_external_matchmaker_application using server-only
 *    SUPABASE_SERVICE_ROLE_KEY (never exposed to browser / VITE_*).
 * 2. Enforces POST-only, JSON body validation, honeypot bot trap, and
 *    per-IP rate limiting (5 submissions / 15 minutes).
 * 3. Returns ONLY safe confirmation fields (referenceCode, status, submittedAt);
 *    never leaks duplicate flags, internal notes, or raw DB errors.
 */

import { createClient } from '@supabase/supabase-js';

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

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const rateBuckets = new Map<string, number[]>();

function getClientIp(req: VercelRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  if (raw) {
    return raw.split(',')[0].trim() || 'unknown';
  }
  const realIp = req.headers['x-real-ip'];
  return (Array.isArray(realIp) ? realIp[0] : realIp) || 'unknown';
}

function isRateLimited(ip: string, now = Date.now()): boolean {
  const prev = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, prev);
    return true;
  }
  prev.push(now);
  rateBuckets.set(ip, prev);
  return false;
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    res.status(429).json({
      error: 'RATE_LIMITED',
      message: 'Too many applications submitted recently. Please try again later.',
    });
    return;
  }

  let body: Record<string, unknown>;
  try {
    if (typeof req.body === 'string') {
      body = JSON.parse(req.body) as Record<string, unknown>;
    } else if (req.body && typeof req.body === 'object') {
      body = req.body as Record<string, unknown>;
    } else {
      res.status(400).json({ error: 'INVALID_BODY' });
      return;
    }
  } catch {
    res.status(400).json({ error: 'INVALID_JSON' });
    return;
  }

  // Honeypot anti-bot field: silently accept without writing to DB
  const honeypot = cleanText(body.website, 200);
  if (honeypot.length > 0) {
    res.status(200).json({
      referenceCode: 'APP-RECEIVED',
      status: 'submitted',
      submittedAt: new Date().toISOString(),
    });
    return;
  }

  const applicantName = cleanText(body.applicantName, 150);
  const agencyName = cleanText(body.agencyName, 180) || null;
  const phone = cleanText(body.phone, 40);
  const phoneDigits = phone.replace(/[^0-9]/g, '');
  const city = cleanText(body.city, 100);
  const email = cleanText(body.email, 255) || null;
  const experienceSummary = cleanText(body.experienceSummary, 1000) || null;

  const hasLetter = (s: string) => /\p{L}/u.test(s);
  const isValidName = (s: string) => hasLetter(s) && /^[\p{L}\p{M}\s.'-]+$/u.test(s);
  const isValidPhone = /^\+?[0-9]+(?: [0-9]+)?$/.test(phone) && phoneDigits.length >= 7 && phoneDigits.length <= 15;

  if (!applicantName || !isValidName(applicantName)) {
    res.status(400).json({
      error: 'INVALID_NAME',
      message: 'Please provide a valid full name (letters and spaces only, no numbers).',
    });
    return;
  }

  if (agencyName && !hasLetter(agencyName)) {
    res.status(400).json({
      error: 'INVALID_AGENCY',
      message: 'Agency/bureau name must contain valid letters.',
    });
    return;
  }

  if (!isValidPhone) {
    res.status(400).json({
      error: 'INVALID_PHONE',
      message: 'Phone number must contain 7-15 digits (optional leading + and at most one space).',
    });
    return;
  }

  if (!city || !hasLetter(city)) {
    res.status(400).json({
      error: 'INVALID_CITY',
      message: 'Please provide a valid city name.',
    });
    return;
  }

  if (experienceSummary && !hasLetter(experienceSummary)) {
    res.status(400).json({
      error: 'INVALID_EXPERIENCE',
      message: 'Experience summary must contain valid text.',
    });
    return;
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({
      error: 'INVALID_EMAIL',
      message: 'A valid email address is required so Gulistan Bureau can send approval updates and your login invite.',
    });
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    res.status(503).json({
      error: 'SERVICE_NOT_CONFIGURED',
      message: 'Online partner applications are temporarily unavailable. Please contact Gulistan Bureau directly.',
    });
    return;
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.rpc('submit_external_matchmaker_application', {
      p_applicant_name: applicantName,
      p_agency_name: agencyName,
      p_phone: phone,
      p_city: city,
      p_email: email,
      p_experience_summary: experienceSummary,
    });

    if (error || !data) {
      res.status(500).json({
        error: 'SUBMISSION_FAILED',
        message: 'Could not submit application. Please try again later.',
      });
      return;
    }

    const row = data as {
      id?: string;
      reference_code?: string;
      status?: string;
      submitted_at?: string;
    };

    const referenceCode = String(row.reference_code || '');

    // Notify all Bureau Staff (matchmaker / admin) in persistent Notification Inbox (zero PII)
    if (row.id && referenceCode) {
      const { data: staffRoles } = await supabase
        .from('user_roles')
        .select('user_id')
        .in('role', ['matchmaker', 'admin']);

      const uniqueStaffIds = Array.from(
        new Set((staffRoles || []).map((r: { user_id: string }) => r.user_id).filter(Boolean))
      );

      await Promise.allSettled(
        uniqueStaffIds.map((staffUserId) =>
          supabase.rpc('create_notification', {
            p_recipient_user_id: staffUserId,
            p_event_type: 'new_external_matchmaker_application',
            p_safe_title: 'New partner application',
            p_safe_body: `Partner application ${referenceCode} requires review.`,
            p_idempotency_key: `emm-app-${row.id}-${staffUserId}`,
            p_resource_type: 'emm_application',
            p_resource_id: referenceCode,
          })
        )
      );
    }

    res.status(201).json({
      referenceCode,
      status: String(row.status || 'submitted'),
      submittedAt: String(row.submitted_at || new Date().toISOString()),
    });
  } catch {
    res.status(500).json({
      error: 'SUBMISSION_FAILED',
      message: 'Could not submit application. Please try again later.',
    });
  }
}
