/**
 * Partner Discovery Client Boundary — GMB-EMM (EMM-032 + Migration 00052)
 *
 * Security & privacy invariants:
 * 1. Calls dedicated allowlisted RPC `search_partner_discovery_profiles`.
 * 2. Never calls or widens staff-only `search_profiles_paginated`.
 * 3. Strictly strips any unallowlisted/PII keys (names, phones, emails,
 *    photos, internal notes, source partner identity).
 * 4. Supports per-profile `visible_fields` configured by Rao Nadeem Iqbal.
 */

import { AuthSession, validateSession } from './auth';
import { getClientConfig } from './config';
import { getSupabaseClient } from './supabaseClient';

export const ALLOWED_DISCOVERY_FIELDS = [
  'gender',
  'age',
  'height_display',
  'marital_status',
  'religion',
  'aqeedah',
  'caste',
  'sub_caste',
  'education_level',
  'education_field',
  'occupation',
  'job_title',
  'company_or_sector',
  'hometown',
  'current_city',
  'residence_area',
  'monthly_income_pkr',
] as const;

export type DiscoveryFieldKey = (typeof ALLOWED_DISCOVERY_FIELDS)[number];

export const DISCOVERY_FIELD_META: Array<{
  key: DiscoveryFieldKey;
  labelEn: string;
  labelUr: string;
}> = [
  { key: 'gender', labelEn: 'Gender', labelUr: 'صنف' },
  { key: 'age', labelEn: 'Age', labelUr: 'عمر' },
  { key: 'height_display', labelEn: 'Height', labelUr: 'قد' },
  { key: 'marital_status', labelEn: 'Marital Status', labelUr: 'ازدواجی حیثیت' },
  { key: 'religion', labelEn: 'Religion', labelUr: 'مذہب' },
  { key: 'aqeedah', labelEn: 'Aqeedah / Sect', labelUr: 'عقیدہ / مسلک' },
  { key: 'caste', labelEn: 'Caste', labelUr: 'ذات' },
  { key: 'sub_caste', labelEn: 'Sub-caste', labelUr: 'ذیلی ذات' },
  { key: 'education_level', labelEn: 'Education Level', labelUr: 'تعلیم' },
  { key: 'education_field', labelEn: 'Education Field', labelUr: 'تعلیمی شعبہ' },
  { key: 'occupation', labelEn: 'Occupation', labelUr: 'پیشہ' },
  { key: 'job_title', labelEn: 'Job Title', labelUr: 'عہدہ' },
  { key: 'company_or_sector', labelEn: 'Company / Sector', labelUr: 'ادارہ / شعبہ' },
  { key: 'hometown', labelEn: 'Hometown', labelUr: 'آبائی شہر' },
  { key: 'current_city', labelEn: 'Current City', labelUr: 'موجودہ شہر' },
  { key: 'residence_area', labelEn: 'Residence Area', labelUr: 'علاقہ' },
  { key: 'monthly_income_pkr', labelEn: 'Monthly Income (PKR)', labelUr: 'ماہانہ آمدنی' },
];

export const DEFAULT_DISCOVERY_FIELDS: DiscoveryFieldKey[] = [
  'gender',
  'age',
  'marital_status',
  'current_city',
  'education_level',
  'occupation',
];

export interface PartnerDiscoveryProfile {
  id: string;
  referenceCode: string;
  gender?: 'male' | 'female';
  age?: number;
  heightDisplay?: string;
  maritalStatus?: string;
  religion?: string;
  aqeedah?: string;
  caste?: string;
  subCaste?: string;
  educationLevel?: string;
  educationField?: string;
  occupation?: string;
  jobTitle?: string;
  companyOrSector?: string;
  hometown?: string;
  currentCity?: string;
  residenceArea?: string;
  monthlyIncomePKR?: number;
  visibleFields?: DiscoveryFieldKey[];
  sourceLabel: 'Gulistan Network Profile';
}

export interface PartnerDiscoveryFilters {
  gender?: 'male' | 'female' | '';
  city?: string;
  minAge?: number;
  maxAge?: number;
  maritalStatus?: string;
  educationLevel?: string;
  limit?: number;
  offset?: number;
}

export interface PartnerDiscoveryPage {
  items: PartnerDiscoveryProfile[];
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export function clampDiscoveryLimit(limit?: number): number {
  const n = typeof limit === 'number' && Number.isFinite(limit) ? Math.floor(limit) : 20;
  return Math.min(Math.max(n, 1), 50);
}

interface RawDiscoveryRow {
  id: string;
  reference_code: string;
  gender?: 'male' | 'female';
  age?: number;
  height_display?: string;
  marital_status?: string;
  religion?: string;
  aqeedah?: string;
  caste?: string;
  sub_caste?: string;
  education_level?: string;
  education_field?: string;
  occupation?: string;
  job_title?: string;
  company_or_sector?: string;
  hometown?: string;
  current_city?: string;
  residence_area?: string;
  monthly_income_pkr?: number | string | null;
  visible_fields?: string[] | null;
  source_label?: string;
}

interface RawDiscoveryPage {
  items: RawDiscoveryRow[];
  total_count: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

/**
 * Explicitly projects ONLY the owner-approved allowlist — strips any unexpected keys.
 */
export function sanitizeDiscoveryItem(raw: RawDiscoveryRow): PartnerDiscoveryProfile {
  const visible = Array.isArray(raw.visible_fields)
    ? raw.visible_fields.filter((f): f is DiscoveryFieldKey =>
        (ALLOWED_DISCOVERY_FIELDS as readonly string[]).includes(f)
      )
    : undefined;

  const item: PartnerDiscoveryProfile = {
    id: String(raw.id),
    referenceCode: String(raw.reference_code),
    sourceLabel: 'Gulistan Network Profile',
  };

  if (raw.gender === 'female' || raw.gender === 'male') item.gender = raw.gender;
  if (raw.age !== undefined && raw.age !== null) item.age = Number(raw.age);
  if (raw.height_display) item.heightDisplay = String(raw.height_display);
  if (raw.marital_status) item.maritalStatus = String(raw.marital_status);
  if (raw.religion) item.religion = String(raw.religion);
  if (raw.aqeedah) item.aqeedah = String(raw.aqeedah);
  if (raw.caste) item.caste = String(raw.caste);
  if (raw.sub_caste) item.subCaste = String(raw.sub_caste);
  if (raw.education_level) item.educationLevel = String(raw.education_level);
  if (raw.education_field) item.educationField = String(raw.education_field);
  if (raw.occupation) item.occupation = String(raw.occupation);
  if (raw.job_title) item.jobTitle = String(raw.job_title);
  if (raw.company_or_sector) item.companyOrSector = String(raw.company_or_sector);
  if (raw.hometown) item.hometown = String(raw.hometown);
  if (raw.current_city) item.currentCity = String(raw.current_city);
  if (raw.residence_area) item.residenceArea = String(raw.residence_area);
  if (raw.monthly_income_pkr !== undefined && raw.monthly_income_pkr !== null && raw.monthly_income_pkr !== '') {
    const parsedIncome = Number(raw.monthly_income_pkr);
    if (Number.isFinite(parsedIncome)) item.monthlyIncomePKR = parsedIncome;
  }
  if (visible && visible.length > 0) item.visibleFields = visible;

  return item;
}

export async function searchPartnerDiscoveryProfiles(
  session: AuthSession | null,
  filters: PartnerDiscoveryFilters = {}
): Promise<PartnerDiscoveryPage> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required for partner discovery.');
  }

  const limit = clampDiscoveryLimit(filters.limit);
  const offset = Math.max(Math.floor(filters.offset ?? 0), 0);

  if (getClientConfig().mode === 'demo') {
    return { items: [], totalCount: 0, limit, offset, hasMore: false };
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('SUPABASE_UNAVAILABLE: Backend client is not initialized.');
  }

  const { data, error } = await client.rpc('search_partner_discovery_profiles', {
    p_gender: filters.gender || null,
    p_city: filters.city?.trim() || null,
    p_min_age: filters.minAge ?? null,
    p_max_age: filters.maxAge ?? null,
    p_marital_status: filters.maritalStatus || null,
    p_education_level: filters.educationLevel?.trim() || null,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    throw new Error(`DISCOVERY_FETCH_FAILED: ${error.message}`);
  }

  const page = (data || {}) as RawDiscoveryPage;
  const rows = Array.isArray(page.items) ? page.items : [];

  return {
    items: rows.map(sanitizeDiscoveryItem),
    totalCount: Number(page.total_count ?? rows.length),
    limit: Number(page.limit ?? limit),
    offset: Number(page.offset ?? offset),
    hasMore: Boolean(page.has_more),
  };
}
