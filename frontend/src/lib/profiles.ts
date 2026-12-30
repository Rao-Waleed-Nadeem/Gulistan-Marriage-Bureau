/**
 * Profile Domain Service, DTOs & Lifecycle Management — Gulistan Marriage Bureau
 * 
 * ARCHITECTURAL INVARIANTS:
 * 1. DTO Separation: API/Client DTOs are kept distinct from Database Rows.
 * 2. Invariant Validation: Age (18-100), Height (48-96 in), Gender, Marital Status,
 *    and non-negative monthly income are strictly validated.
 * 3. State Machine Lifecycle: Strict transition rules prevent arbitrary status jumps.
 *    Review transitions are enforced and auditable.
 * 4. Least Privilege / Sanitization: Contact phones, emails, and internal notes are
 *    scrubbed for unauthorized callers or third-party customers.
 * 5. Safe Demo Mode: Operates offline on synthetic fixtures with local mutation support.
 */

import { ProfileRecord, ProfileStatus, Role, Gender, MaritalStatus, SiblingRecord, PropertyDetails, PartnerPreference } from '../types';
import { AuthSession, canAccessRole } from './auth';
import { getClientConfig } from './config';
import { INITIAL_PROFILES } from '../data/mockData';
import { convertMarlaToKanal } from '../utils/units';

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validates whether a candidate identifier is a canonical UUID string,
 * preventing human labels ('nadeem', 'usr-nadeem') or reference codes ('GLS-101')
 * from entering UUID database columns.
 */
export function isCanonicalUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

/**
 * Database Row Model representing `public.profiles` table in PostgreSQL.
 */
export interface ProfileRow {
  id: string; // UUID
  reference_code: string; // e.g. 'GLS-101'
  full_name: string;
  display_name: string;
  gender: string;
  age: number;
  dob: string | null;
  height_inches: number;
  height_display: string;
  marital_status: string;
  religion: string;
  aqeedah: string;
  caste: string;
  sub_caste: string | null;
  education_level: string;
  education_field: string;
  occupation: string;
  job_title: string;
  company_or_sector: string | null;
  monthly_income_pkr: number | null;
  monthly_income_disclosed?: boolean | null;
  hometown: string;
  current_city: string;
  residence_area: string;
  status: string;
  source: string;
  assigned_matchmaker_id: string | null;
  contact_person: string;
  contact_phone: string;
  contact_email: string | null;
  preferred_contact_method: string;
  photo_permission_granted: boolean;
  representative_consent_certified: boolean;
  internal_notes: string | null;
  created_by: string | null;
  account_id?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Raw database row models for child tables in PostgreSQL.
 */
export interface ProfilePreferencesRow {
  id?: string;
  profile_id?: string;
  age_min: number | null;
  age_max: number | null;
  height_min_inches: number | null;
  height_max_inches: number | null;
  marital_status: string | null;
  religion: string | null;
  aqeedah: string | null;
  caste: string | null;
  education: string | null;
  occupations: string[] | null;
  cities: string[] | null;
  property_expectation: string | null;
  family_arrangement: string | null;
  relocation_preference?: string | null;
  work_after_marriage_preference?: string | null;
  lifestyle_notes: string | null;
  criteria_classifications: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

export interface ProfileSiblingRow {
  id?: string;
  profile_id?: string;
  relation: string;
  name: string | null;
  gender?: string;
  age: number | null;
  marital_status: string | null;
  occupation: string | null;
  education: string | null;
  marriage_details: string | null;
  spouse_family_details: string | null;
  children_count: number;
  created_at?: string;
}

export interface ProfilePropertyRow {
  id?: string;
  profile_id?: string;
  ownership: string;
  property_type: string;
  area_marlas: number;
  area_kanal_display: string | null;
  approx_value_pkr: number | null;
  city: string;
  locality: string;
  household_arrangement: string;
  created_at?: string;
  updated_at?: string;
}

/**
 * Sanitized profile summary for listings and match cards.
 */
export interface ProfileSummaryDTO {
  id: string;
  displayName: string;
  gender: Gender;
  age: number;
  height: string;
  maritalStatus: MaritalStatus;
  religion: string;
  aqeedah: string;
  caste: string;
  education: string;
  occupation: string;
  currentCity: string;
  status: ProfileStatus;
  photoUrl: string;
}

export interface ValidationError {
  field: string;
  code: string;
  messageEn: string;
  messageUrdu: string;
}

export interface ProfileValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

/**
 * Permitted State Machine Lifecycle Transitions (Per DECIDED: OPEN-007)
 */
export const PERMITTED_STATUS_TRANSITIONS: Record<ProfileStatus, ProfileStatus[]> = {
  pending_review: ['approved', 'restricted'],
  approved: ['active', 'restricted'],
  active: ['introduction_authorized', 'inactive', 'restricted'],
  introduction_authorized: ['active', 'inactive'],
  inactive: ['active', 'restricted'],
  restricted: ['pending_review'],
};

/**
 * Height Conversion Helpers
 */
export function parseHeightToInches(heightStr: string): number {
  if (!heightStr) return 66; // default 5'6"
  const match = heightStr.match(/(\d+)'\s*(\d+)?/);
  if (match) {
    const feet = parseInt(match[1], 10);
    const inches = match[2] ? parseInt(match[2], 10) : 0;
    return feet * 12 + inches;
  }
  const numeric = parseInt(heightStr, 10);
  if (!isNaN(numeric) && numeric >= 48 && numeric <= 96) {
    return numeric;
  }
  return 66;
}

export function formatInchesToHeight(inches: number): string {
  const feet = Math.floor(inches / 12);
  const remainingInches = inches % 12;
  return `${feet}'${remainingInches}"`;
}

/**
 * Formats fixed feet (4-7) and inches (0-11) into canonical height display string.
 */
export function formatFixedHeight(feet: number, inches: number): string {
  const safeFeet = Math.min(7, Math.max(4, Math.trunc(feet)));
  const safeInches = Math.min(11, Math.max(0, Math.trunc(inches)));
  return `${safeFeet}'${safeInches}"`;
}

/**
 * Extracts fixed feet and inches parts from a stored height string (e.g. "5'6\"").
 */
export function parseFixedHeightParts(heightStr?: string): { feet: number | ''; inches: number | '' } {
  if (!heightStr || !heightStr.trim()) {
    return { feet: '', inches: '' };
  }
  const match = heightStr.trim().match(/^(\d+)'\s*(\d+)"?$/);
  if (!match) {
    return { feet: '', inches: '' };
  }
  const feet = parseInt(match[1], 10);
  const inches = parseInt(match[2], 10);
  if (feet < 4 || feet > 7 || inches < 0 || inches > 11) {
    return { feet: '', inches: '' };
  }
  return { feet, inches };
}

function hasUnicodeLetter(value: string): boolean {
  return /\p{L}/u.test(value);
}

function hasBalancedParentheses(value: string): boolean {
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function hasControlOrMarkup(value: string): boolean {
  return /[\u0000-\u001F\u007F<>]/u.test(value);
}

function hasMalformedSeparators(value: string): boolean {
  const trimmed = value.trim();
  if (/^[-/,&']|[-/,&]$/.test(trimmed)) return true;
  if (/(\.\.|--|\/\/|,,|&&|\(\s*\))/.test(trimmed)) return true;
  return false;
}

/**
 * Validates person names (fullName, displayName, fatherName, contactPerson):
 * - Requires at least one Unicode letter (Latin/Urdu + combining marks).
 * - Rejects digits, emoji, markup, control chars, unbalanced parens, and punctuation-only strings.
 * - Supports spaces, dots (e.g. Dr.), hyphens, apostrophes, and balanced parentheses.
 */
export function isValidPersonName(value: string): boolean {
  if (!value || !value.trim()) return false;
  const trimmed = value.trim();
  if (hasControlOrMarkup(trimmed) || !hasUnicodeLetter(trimmed)) return false;
  if (!hasBalancedParentheses(trimmed) || hasMalformedSeparators(trimmed)) return false;
  return /^[\p{L}\p{M}\s.'()-]+$/u.test(trimmed);
}

/**
 * Validates caste, religion, sect, and city names:
 * - Requires at least one Unicode letter (Latin/Urdu + combining marks).
 * - Allows spaces, balanced parentheses, hyphens, slashes, dots, commas, and apostrophes.
 * - Rejects digits, punctuation-only strings, unbalanced parens, and disallowed symbols.
 */
export function isValidTaxonomyText(value: string): boolean {
  if (!value || !value.trim()) return false;
  const trimmed = value.trim();
  if (hasControlOrMarkup(trimmed) || !hasUnicodeLetter(trimmed)) return false;
  if (!hasBalancedParentheses(trimmed) || hasMalformedSeparators(trimmed)) return false;
  return /^[\p{L}\p{M}\s()\/.,'-]+$/u.test(trimmed);
}

/**
 * Validates education, occupation, job title, and residence area (e.g. BS-4 (Hons), Phase 5, Grade-17):
 * - Requires at least one Unicode letter (Latin/Urdu + combining marks).
 * - Allows letters, digits (for degrees/grades), spaces, balanced parentheses, hyphens, slashes, dots, commas, and ampersands.
 * - Rejects numeric-only, punctuation-only, unbalanced parens, and disallowed symbols.
 */
export function isValidCareerEduText(value: string): boolean {
  if (!value || !value.trim()) return false;
  const trimmed = value.trim();
  if (hasControlOrMarkup(trimmed) || !hasUnicodeLetter(trimmed)) return false;
  if (!hasBalancedParentheses(trimmed) || hasMalformedSeparators(trimmed)) return false;
  return /^[\p{L}\p{M}0-9\s()\/.,&'-]+$/u.test(trimmed);
}

/**
 * Validates general free-text narrative notes (family background, lifestyle, marriage details):
 * - Allows normal punctuation, numbers, and Urdu/Latin prose.
 * - Rejects control characters and HTML/script angle-bracket markup.
 */
export function isValidGeneralNotesText(value: string): boolean {
  if (!value || !value.trim()) return true;
  return !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/u.test(value);
}
export function toTitleCaseInput(value: string): string {
  if (typeof value !== 'string' || !value) return '';
  return value.replace(/(^|\s)([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
}

/**
 * Collision-resistant candidate reference code generator (P1-14).
 * Generates a unique reference code e.g. "GLS-7K9M2P" with 36^6 entropy.
 */
export function generateReferenceCode(prefix = 'GLS-'): string {
  const chars = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let token = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      token += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      token += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `${prefix}${token}`;
}

/**
 * Converts a database snake_case row to the domain camelCase PartnerPreference DTO (P1-10, P1-11).
 */
export function profilePreferencesRowToDTO(row: Partial<ProfilePreferencesRow>): PartnerPreference {
  const maritalStatusArr: MaritalStatus[] = [];
  if (row.marital_status) {
    maritalStatusArr.push(row.marital_status as MaritalStatus);
  }

  return {
    ageMin: row.age_min ?? 0,
    ageMax: row.age_max ?? 0,
    heightMin: row.height_min_inches ? formatInchesToHeight(row.height_min_inches) : '',
    maritalStatus: maritalStatusArr,
    religion: row.religion || '',
    aqeedah: row.aqeedah || '',
    caste: row.caste || '',
    educationMin: row.education || '',
    preferredOccupations: row.occupations || [],
    cityPreferences: row.cities || [],
    propertyExpectation: row.property_expectation || '',
    familyArrangement: (row.family_arrangement as any) || 'any',
    relocationPreference: (row.relocation_preference as any) || 'willing_to_relocate',
    workAfterMarriagePreference: (row.work_after_marriage_preference as any) || 'optional',
    lifestyleNotes: row.lifestyle_notes || undefined,
    criteriaClassifications: row.criteria_classifications || {},
  };
}

/**
 * Converts a domain PartnerPreference DTO to a database snake_case row (P1-10, P1-11).
 */
export function profilePreferencesDTOToRow(
  dto: Partial<PartnerPreference>,
  profileId?: string
): Partial<ProfilePreferencesRow> {
  return {
    profile_id: profileId,
    age_min: dto.ageMin !== undefined ? dto.ageMin : null,
    age_max: dto.ageMax !== undefined ? dto.ageMax : null,
    height_min_inches: dto.heightMin ? parseHeightToInches(dto.heightMin) : null,
    height_max_inches: null,
    marital_status: dto.maritalStatus && dto.maritalStatus.length > 0 ? dto.maritalStatus[0] : null,
    religion: dto.religion?.trim() || null,
    aqeedah: dto.aqeedah?.trim() || null,
    caste: dto.caste?.trim() || null,
    education: dto.educationMin?.trim() || null,
    occupations: dto.preferredOccupations && dto.preferredOccupations.length > 0 ? dto.preferredOccupations : null,
    cities: dto.cityPreferences && dto.cityPreferences.length > 0 ? dto.cityPreferences : null,
    property_expectation: dto.propertyExpectation?.trim() || null,
    family_arrangement: dto.familyArrangement || null,
    relocation_preference: dto.relocationPreference || null,
    work_after_marriage_preference: dto.workAfterMarriagePreference || null,
    lifestyle_notes: dto.lifestyleNotes?.trim() || null,
    criteria_classifications: dto.criteriaClassifications || {},
  };
}

/**
 * Converts a database snake_case row to the domain SiblingRecord DTO (P1-10, P1-12).
 */
export function profileSiblingRowToDTO(row: Partial<ProfileSiblingRow>): SiblingRecord {
  return {
    id: row.id || `sib-${Math.random().toString(36).substring(2, 9)}`,
    relation: (row.relation as ('brother' | 'sister')) || 'brother',
    name: row.name || undefined,
    age: row.age ?? undefined,
    maritalStatus: (row.marital_status as any) || 'never_married',
    occupation: row.occupation || undefined,
    education: row.education || undefined,
    marriageDetails: row.marriage_details || undefined,
    spouseFamilyDetails: row.spouse_family_details || undefined,
    childrenCount: row.children_count ?? 0,
  };
}

/**
 * Converts a domain SiblingRecord DTO to a database snake_case row (P1-10, P1-12).
 */
export function profileSiblingDTOToRow(
  dto: Partial<SiblingRecord>,
  profileId?: string
): Partial<ProfileSiblingRow> {
  return {
    profile_id: profileId,
    relation: dto.relation || 'brother',
    name: dto.name?.trim() || null,
    gender: dto.relation === 'brother' ? 'male' : 'female',
    age: dto.age !== undefined ? dto.age : null,
    marital_status: dto.maritalStatus || 'never_married',
    occupation: dto.occupation?.trim() || null,
    education: dto.education?.trim() || null,
    marriage_details: dto.marriageDetails?.trim() || null,
    spouse_family_details: dto.spouseFamilyDetails?.trim() || null,
    children_count: dto.childrenCount ?? 0,
  };
}

/**
 * Converts a database snake_case row to the domain PropertyDetails DTO (P1-09, P1-10, P1-12).
 */
export function profilePropertyRowToDTO(row: Partial<ProfilePropertyRow>): PropertyDetails {
  return {
    ownership: (row.ownership as any) || 'owned',
    propertyType: (row.property_type as any) || 'house',
    areaMarlas: Number(row.area_marlas ?? 0),
    areaKanalDisplay: row.area_kanal_display || undefined,
    approxValuePKR: row.approx_value_pkr != null ? Number(row.approx_value_pkr) : undefined,
    city: row.city || '',
    locality: row.locality || '',
    householdArrangement: (row.household_arrangement as any) || 'independent',
  };
}

/**
 * Converts a domain PropertyDetails DTO to a database snake_case row (P1-09, P1-10, P1-12).
 */
export function profilePropertyDTOToRow(
  dto: Partial<PropertyDetails>,
  profileId?: string
): Partial<ProfilePropertyRow> {
  return {
    profile_id: profileId,
    ownership: dto.ownership || 'owned',
    property_type: dto.propertyType || 'house',
    area_marlas: dto.areaMarlas ?? 0,
    area_kanal_display: dto.areaKanalDisplay || null,
    approx_value_pkr: dto.approxValuePKR !== undefined ? dto.approxValuePKR : null,
    city: dto.city?.trim() || '',
    locality: dto.locality?.trim() || '',
    household_arrangement: dto.householdArrangement || 'independent',
  };
}

/**
 * Converts a database row to the rich application domain DTO.
 * Supports raw database rows or pre-mapped DTOs in nested fields.
 * If property details are absent, `property` remains undefined (P1-09).
 */
export function profileRowToDTO(
  row: ProfileRow,
  nested?: {
    siblings?: (SiblingRecord | ProfileSiblingRow)[];
    property?: PropertyDetails | ProfilePropertyRow;
    properties?: (PropertyDetails | ProfilePropertyRow)[];
    preferences?: PartnerPreference | ProfilePreferencesRow;
    photoUrl?: string;
    fatherStatus?: 'alive' | 'deceased';
    motherStatus?: 'alive' | 'deceased';
    familyBackgroundNotes?: string;
  }
): ProfileRecord {
  // Map preferences losslessly from row or pass DTO
  let mappedPreferences: PartnerPreference;
  if (nested?.preferences) {
    if ('age_min' in nested.preferences || 'criteria_classifications' in nested.preferences) {
      mappedPreferences = profilePreferencesRowToDTO(nested.preferences as ProfilePreferencesRow);
    } else {
      mappedPreferences = nested.preferences as PartnerPreference;
    }
  } else {
    mappedPreferences = {
      ageMin: 0,
      ageMax: 0,
      heightMin: '',
      maritalStatus: [],
      religion: '',
      aqeedah: '',
      caste: '',
      educationMin: '',
      preferredOccupations: [],
      cityPreferences: [],
      propertyExpectation: '',
      familyArrangement: 'any',
      criteriaClassifications: {},
    };
  }

  // Map property / properties: absent property details are strictly undefined (P1-09)
  let mappedProperties: PropertyDetails[] | undefined = undefined;
  if (nested?.properties && nested.properties.length > 0) {
    mappedProperties = nested.properties.map((prop) =>
      'property_type' in prop || 'area_marlas' in (prop as any)
        ? profilePropertyRowToDTO(prop as ProfilePropertyRow)
        : (prop as PropertyDetails)
    );
  }

  let mappedProperty: PropertyDetails | undefined = mappedProperties?.[0];
  if (!mappedProperty && nested?.property) {
    if ('property_type' in nested.property || 'area_marlas' in (nested.property as any)) {
      mappedProperty = profilePropertyRowToDTO(nested.property as ProfilePropertyRow);
    } else {
      mappedProperty = nested.property as PropertyDetails;
    }
    mappedProperties = [mappedProperty];
  }

  // Map siblings losslessly
  const mappedSiblings: SiblingRecord[] = (nested?.siblings || []).map((s) => {
    if ('marital_status' in s || 'children_count' in s || 'marriage_details' in s) {
      return profileSiblingRowToDTO(s as ProfileSiblingRow);
    }
    return s as SiblingRecord;
  });

  return {
    id: row.reference_code || row.id,
    databaseId: row.id,
    referenceCode: row.reference_code,
    accountId: row.account_id || undefined,
    createdBy: row.created_by || undefined,
    fullName: row.full_name,
    displayName: row.display_name,
    gender: row.gender as Gender,
    age: row.age,
    dob: row.dob || undefined,
    height: row.height_display || formatInchesToHeight(row.height_inches),
    maritalStatus: row.marital_status as MaritalStatus,
    religion: row.religion,
    aqeedah: row.aqeedah,
    caste: row.caste,
    subCaste: row.sub_caste || undefined,
    education: row.education_level,
    educationField: row.education_field,
    occupation: row.occupation,
    jobTitle: row.job_title,
    companyOrSector: row.company_or_sector || undefined,
    monthlyIncomePKR: row.monthly_income_pkr !== null && row.monthly_income_pkr !== undefined ? Number(row.monthly_income_pkr) : undefined,
    monthlyIncomeDisclosed: row.monthly_income_disclosed ?? false,
    hometown: row.hometown,
    currentCity: row.current_city,
    residenceArea: row.residence_area,
    photoUrl: nested?.photoUrl || '',
    photoPermissionGranted: row.photo_permission_granted ?? false,
    representativeConsentCertified: row.representative_consent_certified ?? false,
    fatherStatus: nested?.fatherStatus,
    motherStatus: nested?.motherStatus,
    siblings: mappedSiblings,
    familyBackgroundNotes: nested?.familyBackgroundNotes,
    property: mappedProperty,
    properties: mappedProperties,
    preferences: mappedPreferences,
    status: row.status as ProfileStatus,
    source: row.source as any,
    assignedMatchmakerId: row.assigned_matchmaker_id || undefined,
    contactPerson: row.contact_person,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email || undefined,
    preferredContactMethod: row.preferred_contact_method as any,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    internalNotes: row.internal_notes || undefined,
  };
}

/**
 * Converts an application DTO to a database row for persistence.
 */
export function profileDTOToRow(
  dto: Partial<ProfileRecord>,
  createdById?: string | null
): Partial<ProfileRow> {
  const heightInches = dto.height ? parseHeightToInches(dto.height) : 66;
  const rawAssignedMatchmaker = dto.assignedMatchmakerId?.trim();
  if (rawAssignedMatchmaker && !isCanonicalUuid(rawAssignedMatchmaker)) {
    throw new Error(
      'INVALID_MATCHMAKER_ID: assignedMatchmakerId must be a canonical UUID, never a human label or reference code.'
    );
  }

  return {
    reference_code: dto.referenceCode || dto.id || generateReferenceCode(),
    full_name: dto.fullName?.trim(),
    display_name: dto.displayName?.trim() || dto.fullName?.trim(),
    gender: dto.gender,
    age: dto.age,
    dob: dto.dob || null,
    height_inches: heightInches,
    height_display: dto.height || formatInchesToHeight(heightInches),
    marital_status: dto.maritalStatus,
    religion: dto.religion?.trim() || '',
    aqeedah: dto.aqeedah?.trim() || '',
    caste: dto.caste?.trim() || '',
    sub_caste: dto.subCaste?.trim() || null,
    education_level: dto.education?.trim(),
    education_field: dto.educationField?.trim(),
    occupation: dto.occupation?.trim(),
    job_title: dto.jobTitle?.trim(),
    company_or_sector: dto.companyOrSector?.trim() || null,
    monthly_income_pkr: dto.monthlyIncomePKR !== undefined ? dto.monthlyIncomePKR : null,
    monthly_income_disclosed: dto.monthlyIncomeDisclosed ?? false,
    hometown: dto.hometown?.trim(),
    current_city: dto.currentCity?.trim(),
    residence_area: dto.residenceArea?.trim(),
    status: dto.status || 'pending_review',
    source: dto.source || 'walk_in',
    assigned_matchmaker_id: rawAssignedMatchmaker || null,
    contact_person: dto.contactPerson?.trim() || dto.fullName?.trim(),
    contact_phone: dto.contactPhone?.trim(),
    contact_email: dto.contactEmail?.trim() || null,
    preferred_contact_method: dto.preferredContactMethod || 'whatsapp',
    photo_permission_granted: dto.photoPermissionGranted ?? false,
    representative_consent_certified: dto.representativeConsentCertified ?? false,
    internal_notes: dto.internalNotes?.trim() || null,
    created_by: createdById || dto.createdBy || null,
    account_id: dto.accountId || null,
  };
}

/**
 * Validates an individual sibling entry per OPEN-011.
 */
export function validateSiblingRecord(sibling: Partial<SiblingRecord>): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!sibling.relation || !['brother', 'sister'].includes(sibling.relation)) {
    errors.push({
      field: 'sibling.relation',
      code: 'INVALID_SIBLING_RELATION',
      messageEn: 'Sibling relation must be brother or sister.',
      messageUrdu: 'بہن بھائی کے رشتے کا درست انتخاب لازمی ہے۔',
    });
  }

  if (!sibling.name || sibling.name.trim().length < 2) {
    errors.push({
      field: 'sibling.name',
      code: 'REQUIRED_SIBLING_NAME',
      messageEn: 'Sibling name is required.',
      messageUrdu: 'بہن یا بھائی کا نام درج کرنا لازمی ہے۔',
    });
  } else if (!isValidPersonName(sibling.name)) {
    errors.push({
      field: 'sibling.name',
      code: 'INVALID_SIBLING_NAME',
      messageEn: 'Sibling name may only contain letters, spaces, dots, hyphens, and parentheses.',
      messageUrdu: 'بہن بھائی کے نام میں صرف حروف، وقفہ، ڈاٹ اور ہائفن کی اجازت ہے۔',
    });
  }

  const validSiblingMarital = ['never_married', 'unmarried', 'married', 'divorced', 'widowed', 'khula'];
  if (!sibling.maritalStatus || !validSiblingMarital.includes(sibling.maritalStatus)) {
    errors.push({
      field: 'sibling.maritalStatus',
      code: 'REQUIRED_SIBLING_MARITAL_STATUS',
      messageEn: 'Sibling marital status is required.',
      messageUrdu: 'بہن بھائی کی ازدواجی حیثیت کا انتخاب لازمی ہے۔',
    });
  }

  if (!sibling.occupation || sibling.occupation.trim().length === 0) {
    errors.push({
      field: 'sibling.occupation',
      code: 'REQUIRED_SIBLING_OCCUPATION',
      messageEn: 'Sibling occupation is required.',
      messageUrdu: 'بہن یا بھائی کا پیشہ درج کرنا لازمی ہے۔',
    });
  } else if (!isValidCareerEduText(sibling.occupation)) {
    errors.push({
      field: 'sibling.occupation',
      code: 'INVALID_SIBLING_OCCUPATION',
      messageEn: 'Sibling occupation contains disallowed special characters.',
      messageUrdu: 'بہن بھائی کے پیشے میں غیر مجاز علامات موجود ہیں۔',
    });
  }

  if (sibling.age === undefined || isNaN(sibling.age) || sibling.age < 0 || sibling.age > 120) {
    errors.push({
      field: 'sibling.age',
      code: 'INVALID_SIBLING_AGE',
      messageEn: 'Sibling age is required and must be between 0 and 120.',
      messageUrdu: 'بہن بھائی کی عمر (۰ سے ۱۲۰ سال) درج کرنا لازمی ہے۔',
    });
  }

  if (sibling.childrenCount !== undefined && (isNaN(sibling.childrenCount) || sibling.childrenCount < 0)) {
    errors.push({
      field: 'sibling.childrenCount',
      code: 'INVALID_CHILDREN_COUNT',
      messageEn: 'Children count cannot be negative.',
      messageUrdu: 'بچوں کی تعداد منفی نہیں ہو سکتی۔',
    });
  }

  return errors;
}

/**
 * Validates property holdings and land units per OPEN-011.
 */
export function validatePropertyDetails(property: Partial<PropertyDetails>): ValidationError[] {
  const errors: ValidationError[] = [];

  if (property.areaMarlas !== undefined && (isNaN(property.areaMarlas) || property.areaMarlas < 0)) {
    errors.push({
      field: 'property.areaMarlas',
      code: 'INVALID_PROPERTY_AREA',
      messageEn: 'Property area in marlas must be a non-negative number.',
      messageUrdu: 'پراپرٹی کا رقبہ مرلوں میں درست اور مثبت ہونا چاہیے۔',
    });
  }

  if (property.approxValuePKR !== undefined && (isNaN(property.approxValuePKR) || property.approxValuePKR < 0)) {
    errors.push({
      field: 'property.approxValuePKR',
      code: 'INVALID_PROPERTY_VALUE',
      messageEn: 'Property estimated value cannot be negative.',
      messageUrdu: 'پراپرٹی کی تخمینی مالیت منفی نہیں ہو سکتی۔',
    });
  }

  return errors;
}

/**
 * Validates partner preference fields (logical age bounds and character rules).
 */
export function validatePreferencesInput(prefs: Partial<PartnerPreference>): ValidationError[] {
  const errors: ValidationError[] = [];

  if (prefs.ageMin !== undefined && prefs.ageMin !== 0) {
    if (isNaN(prefs.ageMin) || prefs.ageMin < 18 || prefs.ageMin > 100) {
      errors.push({
        field: 'preferences.ageMin',
        code: 'INVALID_PREFERENCE_AGE',
        messageEn: 'Preferred minimum age must be between 18 and 100 years.',
        messageUrdu: 'شریکِ حیات کی کم از کم عمر ۱۸ سے ۱۰۰ سال کے درمیان ہونی چاہیے۔',
      });
    }
  }

  if (prefs.ageMax !== undefined && prefs.ageMax !== 0) {
    if (isNaN(prefs.ageMax) || prefs.ageMax < 18 || prefs.ageMax > 100) {
      errors.push({
        field: 'preferences.ageMax',
        code: 'INVALID_PREFERENCE_AGE',
        messageEn: 'Preferred maximum age must be between 18 and 100 years.',
        messageUrdu: 'شریکِ حیات کی زیادہ سے زیادہ عمر ۱۸ سے ۱۰۰ سال کے درمیان ہونی چاہیے۔',
      });
    }
  }

  if (
    prefs.ageMin !== undefined &&
    prefs.ageMin > 0 &&
    prefs.ageMax !== undefined &&
    prefs.ageMax > 0 &&
    prefs.ageMin > prefs.ageMax
  ) {
    errors.push({
      field: 'preferences.ageRange',
      code: 'INVALID_PREFERENCE_AGE_RANGE',
      messageEn: 'Preferred minimum age cannot be greater than maximum age.',
      messageUrdu: 'کم از کم عمر زیادہ سے زیادہ عمر سے زیادہ نہیں ہو سکتی۔',
    });
  }

  if (prefs.heightMin && prefs.heightMin.trim()) {
    const inches = parseHeightToInches(prefs.heightMin);
    if (inches < 48 || inches > 96) {
      errors.push({
        field: 'preferences.heightMin',
        code: 'INVALID_PREFERENCE_HEIGHT',
        messageEn: 'Preferred minimum height must be between 4\'0" and 8\'0".',
        messageUrdu: 'ترجیحی قد ۴ فٹ سے ۸ فٹ کے درمیان ہونا چاہیے۔',
      });
    }
  }

  if (prefs.religion && prefs.religion.trim() && !isValidTaxonomyText(prefs.religion)) {
    errors.push({
      field: 'preferences.religion',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Preferred religion contains disallowed characters.',
      messageUrdu: 'ترجیحی مذہب میں غیر مجاز علامات موجود ہیں۔',
    });
  }

  if (prefs.aqeedah && prefs.aqeedah.trim() && !isValidTaxonomyText(prefs.aqeedah)) {
    errors.push({
      field: 'preferences.aqeedah',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Preferred aqeedah / sect may only contain letters, spaces, (), -, /, and dots (no numbers or special symbols).',
      messageUrdu: 'ترجیحی مسلک میں صرف حروف، ()، -، / کی اجازت ہے (نمبر ممنوع ہیں)۔',
    });
  }

  if (prefs.caste && prefs.caste.trim() && !isValidTaxonomyText(prefs.caste)) {
    errors.push({
      field: 'preferences.caste',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Preferred caste may only contain letters, spaces, (), -, /, and dots (no numbers or special symbols).',
      messageUrdu: 'ترجیحی ذات میں صرف حروف، ()، -، / کی اجازت ہے (نمبر ممنوع ہیں)۔',
    });
  }

  if (prefs.educationMin && prefs.educationMin.trim() && !isValidCareerEduText(prefs.educationMin)) {
    errors.push({
      field: 'preferences.educationMin',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Preferred education contains disallowed special characters.',
      messageUrdu: 'ترجیحی تعلیم میں غیر مجاز علامات موجود ہیں۔',
    });
  }

  if (prefs.cityPreferences && Array.isArray(prefs.cityPreferences)) {
    for (const city of prefs.cityPreferences) {
      if (city && city.trim() && !isValidTaxonomyText(city)) {
        errors.push({
          field: 'preferences.cityPreferences',
          code: 'INVALID_CHARACTERS',
          messageEn: `Preferred city "${city}" may only contain letters, spaces, (), -, /, and dots (no numbers).`,
          messageUrdu: `پسندیدہ شہر "${city}" میں صرف حروف، ()، -، / کی اجازت ہے (نمبر ممنوع ہیں)۔`,
        });
        break;
      }
    }
  }

  return errors;
}

/**
 * Enriches property details with formatted Kanal strings per OPEN-011 (20 Marla = 1 Kanal).
 */
export function enrichPropertyDetails(property: PropertyDetails): PropertyDetails {
  if (property.areaMarlas !== undefined && property.areaMarlas >= 0) {
    const conversion = convertMarlaToKanal(property.areaMarlas);
    return {
      ...property,
      areaKanalDisplay: conversion.formattedEn,
      areaKanalDisplayUrdu: conversion.formattedUrdu,
    };
  }
  return property;
}

/**
 * Validates candidate profile inputs against database constraints and business invariants.
 */
export function validateProfileInput(data: Partial<ProfileRecord>): ProfileValidationResult {
  const errors: ValidationError[] = [];

  // Full Name
  if (!data.fullName || data.fullName.trim().length < 2) {
    errors.push({
      field: 'fullName',
      code: 'REQUIRED_FIELD',
      messageEn: 'Full legal name is required (at least 2 characters).',
      messageUrdu: 'امیدوار کا مکمل نام درج کرنا لازمی ہے۔',
    });
  } else if (!isValidPersonName(data.fullName)) {
    errors.push({
      field: 'fullName',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Full name may only contain letters, spaces, dots, hyphens, and parentheses (no numbers or special symbols).',
      messageUrdu: 'مکمل نام میں صرف حروف، وقفہ، ڈاٹ اور ہائفن کی اجازت ہے (نمبر یا خاص علامات ممنوع ہیں)۔',
    });
  }

  // Display Name
  if (!data.displayName || data.displayName.trim().length < 2) {
    errors.push({
      field: 'displayName',
      code: 'REQUIRED_FIELD',
      messageEn: 'Display name for privacy protection is required.',
      messageUrdu: 'رازداری کے لیے ظاہری نام درج کرنا لازمی ہے۔',
    });
  } else if (!isValidPersonName(data.displayName)) {
    errors.push({
      field: 'displayName',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Display name must not contain numbers or disallowed special characters.',
      messageUrdu: 'ظاہری نام میں نمبر یا غیر مجاز علامات شامل نہیں ہو سکتیں۔',
    });
  }

  // Gender
  if (!data.gender || !['male', 'female'].includes(data.gender)) {
    errors.push({
      field: 'gender',
      code: 'INVALID_GENDER',
      messageEn: 'Gender must be male or female.',
      messageUrdu: 'جنس کا درست انتخاب لازمی ہے۔',
    });
  }

  // Age (18 - 100)
  if (data.age === undefined || isNaN(data.age) || data.age < 18 || data.age > 100) {
    errors.push({
      field: 'age',
      code: 'INVALID_AGE',
      messageEn: 'Candidate age must be between 18 and 100 years.',
      messageUrdu: 'امیدوار کی عمر ۱۸ سے ۱۰۰ سال کے درمیان ہونی چاہیے۔',
    });
  }

  // Height (48 - 96 inches)
  if (data.height) {
    const inches = parseHeightToInches(data.height);
    if (inches < 48 || inches > 96) {
      errors.push({
        field: 'height',
        code: 'INVALID_HEIGHT',
        messageEn: 'Height must be between 4\'0" and 8\'0".',
        messageUrdu: 'قد ۴ فٹ سے ۸ فٹ کے درمیان ہونا چاہیے۔',
      });
    }
  }

  // Marital Status
  const validMaritalStatuses = ['never_married', 'divorced', 'widowed', 'khula'];
  if (!data.maritalStatus || !validMaritalStatuses.includes(data.maritalStatus)) {
    errors.push({
      field: 'maritalStatus',
      code: 'INVALID_MARITAL_STATUS',
      messageEn: 'Valid marital status is required.',
      messageUrdu: 'ازدواجی حیثیت کا درست انتخاب لازمی ہے۔',
    });
  }

  // Religion & Aqeedah
  if (!data.religion || data.religion.trim().length === 0) {
    errors.push({
      field: 'religion',
      code: 'REQUIRED_FIELD',
      messageEn: 'Religion is required.',
      messageUrdu: 'مذہب درج کرنا لازمی ہے۔',
    });
  } else if (!isValidTaxonomyText(data.religion)) {
    errors.push({
      field: 'religion',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Religion must contain valid letters without numbers or disallowed symbols.',
      messageUrdu: 'مذہب میں صرف درست حروف کی اجازت ہے (نمبر یا غیر مجاز علامات ممنوع ہیں)۔',
    });
  }
  if (!data.aqeedah || data.aqeedah.trim().length === 0) {
    errors.push({
      field: 'aqeedah',
      code: 'REQUIRED_FIELD',
      messageEn: 'Aqeedah / Sect is required.',
      messageUrdu: 'مسلک / عقیدہ درج کرنا لازمی ہے۔',
    });
  } else if (!isValidTaxonomyText(data.aqeedah)) {
    errors.push({
      field: 'aqeedah',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Aqeedah / sect may only contain letters, spaces, (), -, /, and dots (no numbers or punctuation-only values).',
      messageUrdu: 'مسلک / عقیدہ میں صرف حروف، ()، -، / کی اجازت ہے (نمبر یا صرف علامات ممنوع ہیں)۔',
    });
  }
  if (data.subCaste && data.subCaste.trim() && !isValidTaxonomyText(data.subCaste)) {
    errors.push({
      field: 'subCaste',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Sub-caste may only contain letters, spaces, (), -, /, and dots.',
      messageUrdu: 'ذیلی ذات میں صرف حروف، ()، -، / کی اجازت ہے۔',
    });
  }

  // Caste / Biradari
  if (!data.caste || data.caste.trim().length === 0) {
    errors.push({
      field: 'caste',
      code: 'REQUIRED_FIELD',
      messageEn: 'Caste / Biradari is required.',
      messageUrdu: 'قوم / برادری درج کرنا لازمی ہے۔',
    });
  } else if (!isValidTaxonomyText(data.caste)) {
    errors.push({
      field: 'caste',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Caste may only contain letters, spaces, (), -, /, and dots (no numbers or special symbols).',
      messageUrdu: 'ذات / برادری میں صرف حروف، ()، -، / کی اجازت ہے (نمبر ممنوع ہیں)۔',
    });
  }

  // Education & Career
  if (!data.education || data.education.trim().length === 0) {
    errors.push({
      field: 'education',
      code: 'REQUIRED_FIELD',
      messageEn: 'Education degree is required.',
      messageUrdu: 'تعلیمی ڈگری درج کرنا لازمی ہے۔',
    });
  } else if (!isValidCareerEduText(data.education)) {
    errors.push({
      field: 'education',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Education contains disallowed special characters.',
      messageUrdu: 'تعلیم میں غیر مجاز علامات موجود ہیں۔',
    });
  }
  if (data.educationField && data.educationField.trim() && !isValidCareerEduText(data.educationField)) {
    errors.push({
      field: 'educationField',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Education field contains disallowed characters or lacks letters.',
      messageUrdu: 'تعلیمی شعبہ میں غیر مجاز علامات موجود ہیں یا حروف شامل نہیں ہیں۔',
    });
  }
  if (data.jobTitle && data.jobTitle.trim() && !isValidCareerEduText(data.jobTitle)) {
    errors.push({
      field: 'jobTitle',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Job title contains disallowed characters or lacks letters.',
      messageUrdu: 'ملازمت کے عنوان میں غیر مجاز علامات موجود ہیں۔',
    });
  }
  if (data.companyOrSector && data.companyOrSector.trim() && !isValidCareerEduText(data.companyOrSector)) {
    errors.push({
      field: 'companyOrSector',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Company or sector contains disallowed characters.',
      messageUrdu: 'ادارہ / شعبہ میں غیر مجاز علامات موجود ہیں۔',
    });
  }
  if (!data.occupation || data.occupation.trim().length === 0) {
    errors.push({
      field: 'occupation',
      code: 'REQUIRED_FIELD',
      messageEn: 'Occupation is required.',
      messageUrdu: 'پیشہ / ملازمت درج کرنا لازمی ہے۔',
    });
  } else if (!isValidCareerEduText(data.occupation)) {
    errors.push({
      field: 'occupation',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Occupation contains disallowed special characters.',
      messageUrdu: 'پیشہ میں غیر مجاز علامات موجود ہیں۔',
    });
  }

  const isLegacyMigration = data.source === 'whatsapp_migration' || data.source === 'gallery_migration';

  // Monthly Income (Mandatory for intake & Non-negative; privacy controlled by monthlyIncomeDisclosed)
  if (!isLegacyMigration && (data.monthlyIncomePKR === undefined || data.monthlyIncomePKR === null || isNaN(data.monthlyIncomePKR))) {
    errors.push({
      field: 'monthlyIncomePKR',
      code: 'REQUIRED_FIELD',
      messageEn: 'Monthly income (PKR) is required (you may choose whether to disclose it publicly).',
      messageUrdu: 'ماہانہ آمدنی درج کرنا لازمی ہے (رازداری کا انتخاب دستیاب ہے)۔',
    });
  } else if (data.monthlyIncomePKR !== undefined && data.monthlyIncomePKR !== null && data.monthlyIncomePKR < 0) {
    errors.push({
      field: 'monthlyIncomePKR',
      code: 'INVALID_INCOME',
      messageEn: 'Monthly income cannot be negative.',
      messageUrdu: 'ماہانہ آمدنی منفی نہیں ہو سکتی۔',
    });
  }

  // Parents' status & occupation (mandatory for standard intake whether alive or deceased)
  if (!isLegacyMigration) {
    if (!data.fatherStatus || !['alive', 'deceased'].includes(data.fatherStatus)) {
      errors.push({
        field: 'fatherStatus',
        code: 'REQUIRED_FIELD',
        messageEn: "Father's status (Alive or Deceased) is required.",
        messageUrdu: 'والد کی حیثیت (حیات یا مرحوم) منتخب کرنا لازمی ہے۔',
      });
    }
    if (!data.fatherOccupation || data.fatherOccupation.trim().length === 0) {
      errors.push({
        field: 'fatherOccupation',
        code: 'REQUIRED_FIELD',
        messageEn: "Father's occupation is required (even if deceased, enter previous occupation).",
        messageUrdu: 'والد کا پیشہ درج کرنا لازمی ہے (مرحوم ہونے کی صورت میں سابقہ پیشہ درج کریں)۔',
      });
    } else if (!isValidCareerEduText(data.fatherOccupation)) {
      errors.push({
        field: 'fatherOccupation',
        code: 'INVALID_CHARACTERS',
        messageEn: "Father's occupation must contain valid letters without disallowed symbols.",
        messageUrdu: 'والد کے پیشے میں درست حروف درج کریں (غیر مجاز علامات ممنوع ہیں)۔',
      });
    }
    if (!data.motherStatus || !['alive', 'deceased'].includes(data.motherStatus)) {
      errors.push({
        field: 'motherStatus',
        code: 'REQUIRED_FIELD',
        messageEn: "Mother's status (Alive or Deceased) is required.",
        messageUrdu: 'والدہ کی حیثیت (حیات یا مرحومہ) منتخب کرنا لازمی ہے۔',
      });
    }
    if (!data.motherOccupation || data.motherOccupation.trim().length === 0) {
      errors.push({
        field: 'motherOccupation',
        code: 'REQUIRED_FIELD',
        messageEn: "Mother's occupation is required (even if deceased, enter previous occupation).",
        messageUrdu: 'والدہ کا پیشہ درج کرنا لازمی ہے (مرحومہ ہونے کی صورت میں سابقہ پیشہ درج کریں)۔',
      });
    } else if (!isValidCareerEduText(data.motherOccupation)) {
      errors.push({
        field: 'motherOccupation',
        code: 'INVALID_CHARACTERS',
        messageEn: "Mother's occupation must contain valid letters without disallowed symbols.",
        messageUrdu: 'والدہ کے پیشے میں درست حروف درج کریں (غیر مجاز علامات ممنوع ہیں)۔',
      });
    }
  }
  if (data.fatherName && data.fatherName.trim() && !isValidPersonName(data.fatherName)) {
    errors.push({
      field: 'fatherName',
      code: 'INVALID_CHARACTERS',
      messageEn: "Father's name may only contain letters, spaces, dots, hyphens, and parentheses.",
      messageUrdu: 'والد کے نام میں صرف حروف، وقفہ، ڈاٹ اور ہائفن کی اجازت ہے۔',
    });
  }
  if (data.familyBackgroundNotes && !isValidGeneralNotesText(data.familyBackgroundNotes)) {
    errors.push({
      field: 'familyBackgroundNotes',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Family background notes contain disallowed markup or control characters.',
      messageUrdu: 'خاندانی پس منظر کے نوٹس میں غیر مجاز علامات شامل ہیں۔',
    });
  }

  // Location
  if (data.hometown && data.hometown.trim() && !isValidTaxonomyText(data.hometown)) {
    errors.push({
      field: 'hometown',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Hometown may only contain letters, spaces, (), -, /, and dots.',
      messageUrdu: 'آبائی شہر میں صرف حروف، ()، -، / کی اجازت ہے (نمبر ممنوع ہیں)۔',
    });
  }
  if (!data.currentCity || data.currentCity.trim().length === 0) {
    errors.push({
      field: 'currentCity',
      code: 'REQUIRED_FIELD',
      messageEn: 'Current city is required.',
      messageUrdu: 'موجودہ شہر درج کرنا لازمی ہے۔',
    });
  } else if (!isValidTaxonomyText(data.currentCity)) {
    errors.push({
      field: 'currentCity',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Current city may only contain letters, spaces, (), -, /, and dots.',
      messageUrdu: 'موجودہ شہر میں صرف حروف، ()، -، / کی اجازت ہے۔',
    });
  }
  if (data.residenceArea && data.residenceArea.trim() && !isValidCareerEduText(data.residenceArea)) {
    errors.push({
      field: 'residenceArea',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Residence area contains disallowed characters or lacks letters.',
      messageUrdu: 'رہائشی علاقہ میں غیر مجاز علامات موجود ہیں۔',
    });
  }

  // Contact Details
  if (!data.contactPerson || data.contactPerson.trim().length === 0) {
    errors.push({
      field: 'contactPerson',
      code: 'REQUIRED_FIELD',
      messageEn: 'Contact person name is required.',
      messageUrdu: 'رابطہ کار کا نام درج کرنا لازمی ہے۔',
    });
  } else if (!isValidPersonName(data.contactPerson)) {
    errors.push({
      field: 'contactPerson',
      code: 'INVALID_CHARACTERS',
      messageEn: 'Contact person name may only contain letters, spaces, dots, hyphens, and parentheses.',
      messageUrdu: 'رابطہ کار کے نام میں صرف حروف، وقفہ، ڈاٹ اور ہائفن کی اجازت ہے۔',
    });
  }
  if (!data.contactPhone || data.contactPhone.replace(/\D/g, '').length < 7) {
    errors.push({
      field: 'contactPhone',
      code: 'INVALID_PHONE',
      messageEn: 'Valid contact phone number is required (at least 7 digits).',
      messageUrdu: 'درست رابطہ فون نمبر درج کرنا لازمی ہے۔',
    });
  }

  // Sibling records (OPEN-011)
  if (data.siblings && Array.isArray(data.siblings)) {
    data.siblings.forEach((sib, idx) => {
      const sibErrors = validateSiblingRecord(sib);
      sibErrors.forEach((err) => {
        errors.push({
          ...err,
          field: `siblings[${idx}].${err.field.replace('sibling.', '')}`,
        });
      });
    });
  }

  // Property details (OPEN-011) - supports single property or multiple properties
  if (data.properties && Array.isArray(data.properties)) {
    data.properties.forEach((prop, idx) => {
      const propErrors = validatePropertyDetails(prop);
      propErrors.forEach((err) => {
        errors.push({
          ...err,
          field: `properties[${idx}].${err.field.replace('property.', '')}`,
        });
      });
    });
  } else if (data.property) {
    const propErrors = validatePropertyDetails(data.property);
    errors.push(...propErrors);
  }

  // Partner preferences validation
  if (data.preferences) {
    errors.push(...validatePreferencesInput(data.preferences));
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Checks whether a proposed profile status transition is permitted.
 */
export function canTransitionStatus(
  currentStatus: ProfileStatus,
  targetStatus: ProfileStatus,
  actorRole: Role
): { allowed: boolean; reasonEn?: string; reasonUrdu?: string } {
  // Public users and customers CANNOT change profile review statuses
  if (actorRole === 'public' || actorRole === 'customer') {
    return {
      allowed: false,
      reasonEn: 'Customers and public visitors cannot modify profile statuses.',
      reasonUrdu: 'کسٹمرز یا عام صارفین پروفائل کی حیثیت تبدیل کرنے کے مجاز نہیں ہیں۔',
    };
  }

  // Identity transition (no change)
  if (currentStatus === targetStatus) {
    return { allowed: true };
  }

  const permitted = PERMITTED_STATUS_TRANSITIONS[currentStatus] || [];
  if (!permitted.includes(targetStatus)) {
    return {
      allowed: false,
      reasonEn: `Status transition from ${currentStatus} to ${targetStatus} is not permitted.`,
      reasonUrdu: `اس کیفیت (${currentStatus}) سے (${targetStatus}) میں منتقلی کی اجازت نہیں ہے۔`,
    };
  }

  return { allowed: true };
}

/**
 * Scrubs sensitive private fields based on viewer role and ownership.
 */
export function sanitizeProfileForRole(
  profile: ProfileRecord,
  viewerRole: Role,
  isOwner: boolean = false
): ProfileRecord {
  // Staff (Nadeem & Admin) can view full operational profile
  if (viewerRole === 'admin' || viewerRole === 'nadeem') {
    return { ...profile };
  }

  // Profile owner can view own data, but internal bureau notes are stripped
  if (viewerRole === 'customer' && isOwner) {
    const copy = { ...profile };
    delete copy.internalNotes;
    return copy;
  }

  // Third-party customer or public viewer: scrub all private contact details, exact address, and internal notes
  return {
    ...profile,
    fullName: profile.displayName, // scrub real legal name
    contactPerson: '[Protected Contact]',
    contactPhone: '[Protected Phone - Introduction Required]',
    contactEmail: undefined,
    internalNotes: undefined,
    familyBackgroundNotes: '[Disclosed upon authorized introduction]',
    residenceArea: profile.currentCity, // only disclose city, not precise neighborhood
    monthlyIncomePKR: profile.monthlyIncomeDisclosed ? profile.monthlyIncomePKR : undefined,
    siblings: profile.siblings ? profile.siblings.map((s) => ({
      ...s,
      name: undefined, // scrub sibling real name for third parties per OPEN-011
      marriageDetails: undefined, // scrub specific spouse family details
    })) : [],
    property: profile.property ? {
      ...profile.property,
      approxValuePKR: undefined, // scrub monetary net worth for third parties per OPEN-011
      locality: '[Disclosed upon introduction]',
    } : profile.property,
    properties: profile.properties ? profile.properties.map((prop) => ({
      ...prop,
      approxValuePKR: undefined,
      locality: '[Disclosed upon introduction]',
    })) : profile.properties,
  };
}

// -----------------------------------------------------------------------------
// In-Memory Repository for Safe Local Demo Mode
// -----------------------------------------------------------------------------
let demoProfiles: ProfileRecord[] = [...INITIAL_PROFILES];

export function resetDemoProfilesForTesting(): void {
  demoProfiles = [...INITIAL_PROFILES];
}

/**
 * Fetches candidate profiles filtered by status and accessible to the viewer.
 */
export async function fetchProfiles(
  session: AuthSession | null,
  filters?: { status?: string; gender?: string; city?: string }
): Promise<{ success: boolean; data: ProfileRecord[]; error?: { messageEn: string; messageUrdu: string } }> {
  if (!canAccessRole(session, 'nadeem')) {
    return {
      success: false,
      data: [],
      error: {
        code: 'UNAUTHORIZED',
        messageEn: 'Candidate registry listing is restricted to authorized bureau staff.',
        messageUrdu: 'امیدواروں کی فہرست تک رسائی صرف مجاز بیورو اسٹاف تک محدود ہے۔',
      } as any,
    };
  }

  const viewerRole: Role = session?.isAuthenticated && session.user ? session.user.role : 'public';

  const clientConfig = getClientConfig();

  // If live backend is active, query would invoke Supabase REST with JWT
  if (clientConfig.mode === 'backend') {
    return {
      success: false,
      data: [],
      error: {
        code: 'BACKEND_NOT_PROVISIONED',
        messageEn: 'Live backend service is not provisioned. Switch to demo mode.',
        messageUrdu: 'لائیو سروس ابھی فعال نہیں ہے۔ ڈیمو موڈ استعمال کریں۔',
      } as any,
    };
  }

  // Demo Mode Filter & Sanitization
  let results = [...demoProfiles];

  if (filters?.status && filters.status !== 'all') {
    results = results.filter((p) => p.status === filters.status);
  }
  if (filters?.gender && filters.gender !== 'all') {
    results = results.filter((p) => p.gender === filters.gender);
  }
  if (filters?.city && filters.city !== 'all') {
    results = results.filter((p) => p.currentCity.toLowerCase() === filters.city!.toLowerCase());
  }

  // Sanitize each profile according to viewer permissions
  const sanitized = results.map((p) => {
    const isOwner = session?.user?.id === p.id || session?.user?.email === p.contactEmail;
    return sanitizeProfileForRole(p, viewerRole, isOwner);
  });

  return {
    success: true,
    data: sanitized,
  };
}

/**
 * Creates a new candidate profile after strict validation and authorization.
 */
export async function createProfile(
  profileData: Partial<ProfileRecord>,
  session: AuthSession | null
): Promise<{ success: boolean; data: ProfileRecord | null; error?: ValidationError | { code: string; messageEn: string; messageUrdu: string } }> {
  const viewerRole: Role = session?.isAuthenticated && session.user ? session.user.role : 'public';

  // Per Closed Concierge Intake policy (OPEN-003): Only authorized staff can register profiles
  if (!canAccessRole(session, 'nadeem')) {
    return {
      success: false,
      data: null,
      error: {
        code: 'UNAUTHORIZED',
        messageEn: 'Only authorized bureau matchmakers can register candidate profiles.',
        messageUrdu: 'صرف مجاز بیورو عملہ ہی نئے امیدوار کا اندراج کر سکتا ہے۔',
      },
    };
  }

  // Validate Invariants
  const validation = validateProfileInput(profileData);
  if (!validation.valid) {
    return {
      success: false,
      data: null,
      error: validation.errors[0],
    };
  }

  const clientConfig = getClientConfig();
  if (clientConfig.mode === 'backend') {
    return {
      success: false,
      data: null,
      error: {
        code: 'BACKEND_NOT_PROVISIONED',
        messageEn: 'Live backend service is not provisioned. Switch to demo mode.',
        messageUrdu: 'لائیو سروس ابھی فعال نہیں ہے۔',
      },
    };
  }

  // Demo Mode Persistence
  const newRefCode = `GLS-${100 + demoProfiles.length + 1}`;
  const now = new Date().toISOString().split('T')[0];

  const newProfile: ProfileRecord = {
    id: newRefCode,
    fullName: profileData.fullName!.trim(),
    displayName: profileData.displayName!.trim(),
    gender: profileData.gender!,
    age: profileData.age!,
    dob: profileData.dob,
    height: profileData.height || "5'6\"",
    maritalStatus: profileData.maritalStatus!,
    religion: profileData.religion!.trim(),
    aqeedah: profileData.aqeedah!.trim(),
    caste: profileData.caste!.trim(),
    subCaste: profileData.subCaste?.trim(),
    education: profileData.education!.trim(),
    educationField: profileData.educationField!.trim(),
    occupation: profileData.occupation!.trim(),
    jobTitle: profileData.jobTitle!.trim(),
    companyOrSector: profileData.companyOrSector?.trim(),
    monthlyIncomePKR: profileData.monthlyIncomePKR,
    hometown: profileData.hometown!.trim(),
    currentCity: profileData.currentCity!.trim(),
    residenceArea: profileData.residenceArea!.trim(),
    photoUrl: profileData.photoUrl || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=400&q=80',
    photoPermissionGranted: profileData.photoPermissionGranted ?? true,
    fatherStatus: profileData.fatherStatus || 'alive',
    motherStatus: profileData.motherStatus || 'alive',
    siblings: profileData.siblings || [],
    familyBackgroundNotes: profileData.familyBackgroundNotes || 'Respectable family background.',
    property: profileData.property || {
      ownership: 'owned',
      propertyType: 'house',
      areaMarlas: 10,
      city: profileData.currentCity!.trim(),
      locality: profileData.residenceArea!.trim(),
      householdArrangement: 'independent',
    },
    preferences: profileData.preferences || ({} as any),
    status: 'pending_review', // Always starts in pending_review
    source: profileData.source || 'walk_in',
    assignedMatchmakerId: session?.user?.id,
    assignedMatchmakerName: session?.user?.displayName || 'Rao Nadeem Iqbal',
    contactPerson: profileData.contactPerson!.trim(),
    contactPhone: profileData.contactPhone!.trim(),
    contactEmail: profileData.contactEmail?.trim(),
    preferredContactMethod: profileData.preferredContactMethod || 'whatsapp',
    createdAt: now,
    updatedAt: now,
    internalNotes: profileData.internalNotes?.trim() || 'Newly registered profile awaiting verification.',
  };

  demoProfiles = [newProfile, ...demoProfiles];

  return {
    success: true,
    data: newProfile,
  };
}

/**
 * Transitions a candidate profile's review status through the state machine.
 */
export async function updateProfileStatus(
  id: string,
  newStatus: ProfileStatus,
  session: AuthSession | null
): Promise<{ success: boolean; previousStatus?: ProfileStatus; newStatus?: ProfileStatus; error?: { code: string; messageEn: string; messageUrdu: string } }> {
  const viewerRole: Role = session?.isAuthenticated && session.user ? session.user.role : 'public';

  if (!canAccessRole(session, 'nadeem')) {
    return {
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        messageEn: 'Only bureau staff can update profile lifecycle statuses.',
        messageUrdu: 'صرف بیورو عملہ ہی پروفائل کی کیفیت تبدیل کر سکتا ہے۔',
      },
    };
  }

  const targetProfile = demoProfiles.find((p) => p.id === id);
  if (!targetProfile) {
    return {
      success: false,
      error: {
        code: 'NOT_FOUND',
        messageEn: `Profile ${id} was not found.`,
        messageUrdu: `پروفائل ${id} نہیں ملا۔`,
      },
    };
  }

  const transitionCheck = canTransitionStatus(targetProfile.status, newStatus, viewerRole);
  if (!transitionCheck.allowed) {
    return {
      success: false,
      error: {
        code: 'INVALID_TRANSITION',
        messageEn: transitionCheck.reasonEn || 'Invalid status transition.',
        messageUrdu: transitionCheck.reasonUrdu || 'ناجائز کیفیت تبدیلی۔',
      },
    };
  }

  const previousStatus = targetProfile.status;
  targetProfile.status = newStatus;
  targetProfile.updatedAt = new Date().toISOString().split('T')[0];

  return {
    success: true,
    previousStatus,
    newStatus,
  };
}
