/**
 * Public External Matchmaker Application Client — GMB-EMM Option B
 * Posts exclusively to the rate-limited serverless endpoint `/api/partner-application`.
 * Never accesses Supabase directly as `anon`.
 */

export interface PartnerApplicationInput {
  applicantName: string;
  agencyName: string;
  phone: string;
  city: string;
  email?: string;
  experienceSummary?: string;
  /** Honeypot anti-bot field — must remain empty for legitimate submissions */
  website?: string;
}

export interface PartnerApplicationResult {
  referenceCode: string;
  status: string;
  submittedAt: string;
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

  if (!name || name.length > 150) {
    return {
      valid: false,
      errorEn: 'Please enter your full name (max 150 characters).',
      errorUr: 'براہ کرم اپنا پورا نام درج کریں (زیادہ سے زیادہ 150 حروف)۔',
    };
  }
  if (!agency || agency.length > 180) {
    return {
      valid: false,
      errorEn: 'Please enter your bureau or agency name.',
      errorUr: 'براہ کرم اپنی ایجنسی یا بیورو کا نام درج کریں۔',
    };
  }
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      errorEn: 'Please enter a valid contact phone number (7-15 digits).',
      errorUr: 'براہ کرم درست رابطہ نمبر درج کریں (7 سے 15 ہندسے)۔',
    };
  }
  if (!city || city.length > 100) {
    return {
      valid: false,
      errorEn: 'Please enter your city.',
      errorUr: 'براہ کرم اپنا شہر درج کریں۔',
    };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      valid: false,
      errorEn: 'Please enter a valid email address (required for approval updates and login invite).',
      errorUr: 'براہ کرم درست ای میل پتہ درج کریں (منظوری اور لاگ اِن دعوت نامے کے لیے ضروری ہے)۔',
    };
  }
  if (exp.length > 1000) {
    return {
      valid: false,
      errorEn: 'Experience summary must be at most 1000 characters.',
      errorUr: 'تجربے کی تفصیل زیادہ سے زیادہ 1000 حروف ہونی چاہیے۔',
    };
  }
  return { valid: true };
}

export async function submitPublicPartnerApplication(
  input: PartnerApplicationInput
): Promise<PartnerApplicationResult> {
  const check = validatePartnerApplication(input);
  if (!check.valid) {
    throw new Error(check.errorEn || 'Invalid application input.');
  }

  const response = await fetch('/api/partner-application', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      applicantName: input.applicantName.trim(),
      agencyName: input.agencyName.trim(),
      phone: input.phone.trim(),
      city: input.city.trim(),
      email: input.email?.trim() || '',
      experienceSummary: input.experienceSummary?.trim() || '',
      website: input.website || '',
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    referenceCode?: string;
    status?: string;
    submittedAt?: string;
    message?: string;
  };

  if (!response.ok) {
    throw new Error(payload.message || 'Could not submit application. Please try again later.');
  }

  return {
    referenceCode: String(payload.referenceCode || ''),
    status: String(payload.status || 'submitted'),
    submittedAt: String(payload.submittedAt || new Date().toISOString()),
  };
}
