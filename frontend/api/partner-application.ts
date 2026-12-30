/**
 * Vercel Serverless Function: POST /api/partner-application
 *
 * Two-step verified partner application flow:
 *   1. { action: 'send_otp', applicantName, email, ... } -> generates 6-digit OTP,
 *      returns stateless HMAC-SHA256 otpToken + expiresAt (never raw OTP), emails OTP.
 *   2. { action: 'verify_and_submit', otpCode, otpToken, expiresAt, ... } -> verifies
 *      OTP via timingSafeEqual, calls submit_external_matchmaker_application with
 *      service_role, notifies Nadeem/Admin in-app AND sends Nadeem a clean HTML email.
 */

import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  buildNadeemNewApplicationHtml,
  buildOtpEmailHtml,
  isEmailProviderConfigured,
  sendEmail,
} from './_email.js';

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
const RATE_MAX_REQUESTS = 10;
const OTP_TTL_MS = 10 * 60 * 1000;
const rateBuckets = new Map<string, number[]>();

function getClientIp(req: VercelRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  if (raw) return raw.split(',')[0].trim() || 'unknown';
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

function signOtp(secret: string, email: string, code: string, expiresAt: number): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${email.toLowerCase()}:${code}:${expiresAt}`)
    .digest('hex');
}

function verifyOtpToken(
  secret: string,
  email: string,
  code: string,
  expiresAt: number,
  providedToken: string
): boolean {
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;
  if (!/^[0-9]{6}$/.test(code) || !/^[0-9a-f]{64}$/i.test(providedToken)) return false;
  const expected = Buffer.from(signOtp(secret, email, code, expiresAt), 'hex');
  const actual = Buffer.from(providedToken.toLowerCase(), 'hex');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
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
      message: 'Too many requests recently. Please try again later.',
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

  // Honeypot anti-bot field
  if (cleanText(body.website, 200).length > 0) {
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
  const email = cleanText(body.email, 255).toLowerCase();
  const experienceSummary = cleanText(body.experienceSummary, 1000) || null;

  const hasLetter = (s: string) => /\p{L}/u.test(s);
  const isValidName = (s: string) => hasLetter(s) && /^[\p{L}\p{M}\s.'-]+$/u.test(s);
  const isValidPhone =
    /^\+?[0-9]+(?: [0-9]+)?$/.test(phone) && phoneDigits.length >= 7 && phoneDigits.length <= 15;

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
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({
      error: 'INVALID_EMAIL',
      message: 'A valid email address is required for verification and approval updates.',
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

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const otpSecret = process.env.OTP_HMAC_SECRET || serviceRoleKey;

  if (!supabaseUrl || !serviceRoleKey || !otpSecret) {
    res.status(503).json({
      error: 'SERVICE_NOT_CONFIGURED',
      message: 'Online partner applications are temporarily unavailable. Please contact Gulistan Bureau directly.',
    });
    return;
  }

  const action = cleanText(body.action, 40) || 'send_otp';

  // Check if email is already used (approved, rejected, suspended, or currently in review)
  // before sending OTP or submitting a duplicate application.
  const supabaseCheck = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: existingApp } = await supabaseCheck
    .from('external_matchmaker_applications')
    .select('status')
    .ilike('email', email)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingApp?.status) {
    const st = String(existingApp.status);
    if (st === 'active' || st === 'approved_activation_pending') {
      res.status(409).json({
        error: 'EMAIL_ALREADY_APPROVED',
        message: 'This email is already approved as a Gulistan partner. Please sign in to your account instead.',
      });
      return;
    }
    if (st === 'rejected' || st === 'revoked') {
      res.status(409).json({
        error: 'EMAIL_ALREADY_REJECTED',
        message: 'An application with this email was previously rejected. Please contact Gulistan Marriage Bureau directly for any questions.',
      });
      return;
    }
    if (st === 'suspended') {
      res.status(409).json({
        error: 'EMAIL_ACCOUNT_SUSPENDED',
        message: 'The partner account for this email is currently suspended. Please contact Gulistan Marriage Bureau directly.',
      });
      return;
    }
    if (st === 'submitted' || st === 'under_review' || st === 'more_information_required') {
      res.status(409).json({
        error: 'EMAIL_UNDER_REVIEW',
        message: 'An application with this email has already been submitted and is currently under review. Please wait for our decision email.',
      });
      return;
    }
  }

  const { data: existingPartner } = await supabaseCheck
    .from('external_matchmakers')
    .select('status')
    .ilike('email', email)
    .limit(1)
    .maybeSingle();

  if (existingPartner?.status) {
    const pStatus = String(existingPartner.status);
    if (pStatus === 'active') {
      res.status(409).json({
        error: 'EMAIL_ALREADY_APPROVED',
        message: 'This email is already registered and approved as a Gulistan partner. Please sign in to your account.',
      });
      return;
    }
    if (pStatus === 'suspended') {
      res.status(409).json({
        error: 'EMAIL_ACCOUNT_SUSPENDED',
        message: 'The partner account for this email is currently suspended. Please contact Gulistan Marriage Bureau directly.',
      });
      return;
    }
  }

  // STEP 1: Send 6-digit OTP to applicant email
  if (action === 'send_otp') {
    if (!isEmailProviderConfigured()) {
      res.status(503).json({
        error: 'EMAIL_NOT_CONFIGURED',
        message: 'Email verification service is not configured yet. Please add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = Date.now() + OTP_TTL_MS;
    const otpToken = signOtp(otpSecret, email, code, expiresAt);

    const mailRes = await sendEmail({
      to: email,
      subject: 'Your Verification Code — Gulistan Marriage Bureau',
      html: buildOtpEmailHtml(applicantName, code),
    });

    if (!mailRes.sent) {
      res.status(502).json({
        error: 'EMAIL_SEND_FAILED',
        message: 'Could not send verification email right now. Please check your email address and try again.',
      });
      return;
    }

    res.status(200).json({
      otpSent: true,
      otpToken,
      expiresAt,
    });
    return;
  }

  // STEP 2: Verify OTP & submit application
  if (action !== 'verify_and_submit') {
    res.status(400).json({ error: 'INVALID_ACTION' });
    return;
  }

  const otpCode = cleanText(body.otpCode, 10);
  const otpToken = cleanText(body.otpToken, 128);
  const expiresAt = Number(body.expiresAt);

  if (!verifyOtpToken(otpSecret, email, otpCode, expiresAt, otpToken)) {
    res.status(400).json({
      error: 'INVALID_OTP',
      message: 'The verification code is incorrect or expired. Please request a new code.',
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

    // In-app notification for all Bureau Staff (matchmaker / admin)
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

      // Email notification to Nadeem with clean formatted card
      let nadeemEmail = (process.env.NADEEM_NOTIFICATION_EMAIL || '').trim();
      if (!nadeemEmail) {
        const { data: matchmakerRole } = await supabase
          .from('user_roles')
          .select('user_id')
          .eq('role', 'matchmaker')
          .limit(1)
          .maybeSingle();
        if (matchmakerRole?.user_id) {
          const { data: authUser } = await supabase.auth.admin.getUserById(matchmakerRole.user_id);
          nadeemEmail = authUser?.user?.email || '';
        }
      }

      if (nadeemEmail) {
        await sendEmail({
          to: nadeemEmail,
          subject: `New Partner Application (${referenceCode}) — Gulistan Bureau`,
          html: buildNadeemNewApplicationHtml({
            referenceCode,
            applicantName,
            agencyName,
            phone,
            email,
            city,
            experienceSummary,
          }),
        });
      }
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
