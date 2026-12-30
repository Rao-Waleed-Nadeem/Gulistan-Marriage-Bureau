/**
 * Public External Matchmaker Application Client — GMB-EMM Option B
 * Posts exclusively to the rate-limited serverless endpoint `/api/partner-application`.
 * Never accesses Supabase directly as `anon`.
 * Reuses the exact Profile form field validators from `./profiles`.
 */

import {
  isValidGeneralNotesText,
  isValidPersonName,
  isValidTaxonomyText,
} from './profiles';

export interface PartnerApplicationInput {
  applicantName: string;
  agencyName?: string;
  phone: string;
  city: string;
  email: string;
  experienceSummary?: string;
  /** Honeypot anti-bot field — must remain empty for legitimate submissions */
  website?: string;
}

export interface PartnerApplicationResult {
  referenceCode: string;
  status: string;
  submittedAt: string;
}

/** Matches profile form phone rule (digits, optional leading +, at most one space). */
export const PARTNER_PHONE_REGEX = /^\+?[0-9]+(?: [0-9]+)?$/;

export function sanitizePartnerPhoneInput(value: string): string {
  const cleaned = value.replace(/[^\d+ ]/g, '');
  const hasLeadingPlus = cleaned.startsWith('+');
  const withoutPluses = cleaned.replace(/\+/g, '');
  const parts = withoutPluses.split(' ');
  const singleSpace = parts.length > 1 ? `${parts[0]} ${parts.slice(1).join('')}` : parts[0];
  return (hasLeadingPlus ? `+${singleSpace}` : singleSpace).slice(0, 20);
}

export function validatePartnerApplication(input: PartnerApplicationInput): {
  valid: boolean;
  errorEn?: string;
  errorUr?: string;
} {
  const name = (input.applicantName || '').trim();
  const agency = (input.agencyName || '').trim();
  const phone = (input.phone || '').trim();
  const digits = phone.replace(/[^0-9]/g, '');
  const city = (input.city || '').trim();
  const email = (input.email || '').trim();
  const exp = (input.experienceSummary || '').trim();

  if (!name || name.length > 150 || !isValidPersonName(name)) {
    return {
      valid: false,
      errorEn: 'Please enter a valid full name (letters and spaces only, no numbers).',
      errorUr: 'براہ کرم درست پورا نام درج کریں (صرف حروف اور خالی جگہ، ہندسے نہیں)۔',
    };
  }
  if (agency && (agency.length > 180 || !isValidTaxonomyText(agency))) {
    return {
      valid: false,
      errorEn: 'Please enter a valid agency/bureau name (must contain letters, balanced brackets).',
      errorUr: 'براہ کرم درست ایجنسی یا بیورو کا نام درج کریں۔',
    };
  }
  if (!PARTNER_PHONE_REGEX.test(phone) || digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      errorEn: 'Phone number must contain 7-15 digits (optional leading + and at most one space).',
      errorUr: 'فون نمبر 7 سے 15 ہندسوں پر مشتمل ہونا چاہیے (شروع میں اختیاری + اور صرف ایک اسپیس)۔',
    };
  }
  if (!city || city.length > 100 || !isValidTaxonomyText(city)) {
    return {
      valid: false,
      errorEn: 'Please enter a valid city name (letters required, no punctuation-only values).',
      errorUr: 'براہ کرم درست شہر کا نام درج کریں۔',
    };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      valid: false,
      errorEn: 'Please enter a valid email address (required for approval updates and login invite).',
      errorUr: 'براہ کرم درست ای میل پتہ درج کریں (منظوری اور لاگ اِن دعوت نامے کے لیے ضروری ہے)۔',
    };
  }
  if (exp && (exp.length > 1000 || !/\p{L}/u.test(exp) || !isValidGeneralNotesText(exp))) {
    return {
      valid: false,
      errorEn: 'Experience summary must contain valid text (max 1000 characters, not punctuation-only).',
      errorUr: 'تجربے کی تفصیل درست عبارت ہونی چاہیے (زیادہ سے زیادہ 1000 حروف)۔',
    };
  }
  return { valid: true };
}

export interface PartnerApplicationOtpResult {
  otpSent: boolean;
  otpToken: string;
  expiresAt: number;
}

export async function requestPartnerApplicationOtp(
  input: PartnerApplicationInput
): Promise<PartnerApplicationOtpResult> {
  const check = validatePartnerApplication(input);
  if (!check.valid) {
    throw new Error(check.errorEn || 'Invalid application input.');
  }

  const response = await fetch('/api/partner-application', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'send_otp',
      applicantName: input.applicantName.trim(),
      agencyName: input.agencyName?.trim() || '',
      phone: input.phone.trim(),
      city: input.city.trim(),
      email: input.email.trim(),
      experienceSummary: input.experienceSummary?.trim() || '',
      website: input.website || '',
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    otpSent?: boolean;
    otpToken?: string;
    expiresAt?: number;
    message?: string;
  };

  if (!response.ok || !payload.otpToken || !payload.expiresAt) {
    throw new Error(payload.message || 'Could not send verification code. Please try again later.');
  }

  return {
    otpSent: Boolean(payload.otpSent),
    otpToken: String(payload.otpToken),
    expiresAt: Number(payload.expiresAt),
  };
}

export async function verifyAndSubmitPartnerApplication(
  input: PartnerApplicationInput,
  otpCode: string,
  otpToken: string,
  expiresAt: number
): Promise<PartnerApplicationResult> {
  const cleanCode = (otpCode || '').trim();
  if (!/^[0-9]{6}$/.test(cleanCode)) {
    throw new Error('Please enter the 6-digit verification code sent to your email.');
  }

  const response = await fetch('/api/partner-application', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'verify_and_submit',
      applicantName: input.applicantName.trim(),
      agencyName: input.agencyName?.trim() || '',
      phone: input.phone.trim(),
      city: input.city.trim(),
      email: input.email.trim(),
      experienceSummary: input.experienceSummary?.trim() || '',
      website: input.website || '',
      otpCode: cleanCode,
      otpToken,
      expiresAt,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    referenceCode?: string;
    status?: string;
    submittedAt?: string;
    message?: string;
  };

  if (!response.ok) {
    throw new Error(payload.message || 'Could not verify code and submit application.');
  }

  return {
    referenceCode: String(payload.referenceCode || ''),
    status: String(payload.status || 'submitted'),
    submittedAt: String(payload.submittedAt || new Date().toISOString()),
  };
}

export async function submitPublicPartnerApplication(
  input: PartnerApplicationInput
): Promise<PartnerApplicationResult> {
  const otp = await requestPartnerApplicationOtp(input);
  throw new Error(otp.otpToken ? 'OTP_REQUIRED' : 'Could not start email verification.');
}
