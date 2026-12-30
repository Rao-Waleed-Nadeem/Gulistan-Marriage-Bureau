import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseHeightToInches,
  formatInchesToHeight,
  formatFixedHeight,
  parseFixedHeightParts,
  toTitleCaseInput,
  isValidPersonName,
  isValidTaxonomyText,
  isValidCareerEduText,
  isValidGeneralNotesText,
  generateReferenceCode,
  isCanonicalUuid,
  validateProfileInput,
  validateSiblingRecord,
  validatePropertyDetails,
  validatePreferencesInput,
  enrichPropertyDetails,
  canTransitionStatus,
  sanitizeProfileForRole,
  profileDTOToRow,
  profileRowToDTO,
  profilePreferencesRowToDTO,
  profilePreferencesDTOToRow,
  profileSiblingRowToDTO,
  profileSiblingDTOToRow,
  profilePropertyRowToDTO,
  profilePropertyDTOToRow,
  fetchProfiles,
  createProfile,
  updateProfileStatus,
  resetDemoProfilesForTesting,
  ProfileRow,
  ProfilePreferencesRow,
  ProfileSiblingRow,
  ProfilePropertyRow,
} from './profiles';
import { ProfileRecord } from '../types';
import { AuthSession } from './auth';

const sampleValidDTO: Partial<ProfileRecord> = {
  fullName: 'Tariq Mehmood',
  displayName: 'Tariq M.',
  gender: 'male',
  age: 28,
  height: "5'10\"",
  maritalStatus: 'never_married',
  religion: 'Islam',
  aqeedah: 'Sunni / Hanafi',
  caste: 'Rajput',
  education: 'Bachelors in Engineering',
  educationField: 'Mechanical',
  occupation: 'Design Engineer',
  jobTitle: 'Lead CAD Engineer',
  monthlyIncomePKR: 180000,
  monthlyIncomeDisclosed: false,
  fatherStatus: 'alive',
  fatherOccupation: 'Retired Civil Engineer',
  motherStatus: 'alive',
  motherOccupation: 'Homemaker',
  hometown: 'Faisalabad',
  currentCity: 'Lahore',
  residenceArea: 'Model Town',
  contactPerson: 'Chaudhry Mehmood (Father)',
  contactPhone: '+92 300 1234567',
  contactEmail: 'tariq.family@example.com',
  preferredContactMethod: 'whatsapp',
  photoPermissionGranted: true,
};

const staffSession: AuthSession = {
  user: {
    id: 'usr-nadeem',
    email: 'nadeem@gulistan.pk',
    displayName: 'Rao Nadeem Iqbal',
    role: 'nadeem',
    preferredLanguage: 'ur',
  },
  role: 'nadeem',
  token: 'mock-staff-token',
  expiresAt: Date.now() + 3600000,
  isAuthenticated: true,
};

const customerSession: AuthSession = {
  user: {
    id: 'usr-customer-1',
    email: 'customer@example.com',
    displayName: 'Family Representative',
    role: 'customer',
    preferredLanguage: 'ur',
  },
  role: 'customer',
  token: 'mock-customer-token',
  expiresAt: Date.now() + 3600000,
  isAuthenticated: true,
};

test('Height conversion helpers handle feet/inches strings and conversions', () => {
  assert.equal(parseHeightToInches("5'4\""), 64);
  assert.equal(parseHeightToInches("6'1\""), 73);
  assert.equal(parseHeightToInches("5'0\""), 60);
  assert.equal(formatInchesToHeight(64), "5'4\"");
  assert.equal(formatInchesToHeight(73), "6'1\"");
});

test('validateProfileInput succeeds on complete valid profile payload', () => {
  const result = validateProfileInput(sampleValidDTO);
  assert.equal(result.valid, true);
  assert.equal(result.errors.length, 0);
});

test('validateProfileInput detects invariant violations (age, gender, income, phone)', () => {
  // Age under 18
  const underAge = validateProfileInput({ ...sampleValidDTO, age: 17 });
  assert.equal(underAge.valid, false);
  assert.ok(underAge.errors.some((e) => e.field === 'age'));

  // Age over 100
  const overAge = validateProfileInput({ ...sampleValidDTO, age: 105 });
  assert.equal(overAge.valid, false);
  assert.ok(overAge.errors.some((e) => e.field === 'age'));

  // Negative Income
  const negativeIncome = validateProfileInput({ ...sampleValidDTO, monthlyIncomePKR: -5000 });
  assert.equal(negativeIncome.valid, false);
  assert.ok(negativeIncome.errors.some((e) => e.field === 'monthlyIncomePKR'));

  // Invalid Gender
  const badGender = validateProfileInput({ ...sampleValidDTO, gender: 'other' as any });
  assert.equal(badGender.valid, false);
  assert.ok(badGender.errors.some((e) => e.field === 'gender'));

  // Empty Name with Bilingual Error
  const emptyName = validateProfileInput({ ...sampleValidDTO, fullName: '' });
  assert.equal(emptyName.valid, false);
  const nameErr = emptyName.errors.find((e) => e.field === 'fullName');
  assert.ok(nameErr?.messageEn.length! > 0);
  assert.ok(nameErr?.messageUrdu.length! > 0);
});

test('profileDTOToRow and profileRowToDTO accurately translate between DTO and database row', () => {
  const row = profileDTOToRow(sampleValidDTO, 'usr-test-123');
  assert.equal(row.full_name, 'Tariq Mehmood');
  assert.equal(row.monthly_income_pkr, 180000);
  assert.equal(row.height_inches, 70); // 5'10" = 70 in
  assert.equal(row.created_by, 'usr-test-123');

  const reconstructedDTO = profileRowToDTO(row as ProfileRow);
  assert.equal(reconstructedDTO.fullName, 'Tariq Mehmood');
  assert.equal(reconstructedDTO.monthlyIncomePKR, 180000);
  assert.equal(reconstructedDTO.height, "5'10\"");
});

test('canTransitionStatus enforces state machine graph and blocks illegal transitions', () => {
  // Valid transitions for staff
  assert.equal(canTransitionStatus('pending_review', 'approved', 'nadeem').allowed, true);
  assert.equal(canTransitionStatus('approved', 'active', 'nadeem').allowed, true);
  assert.equal(canTransitionStatus('active', 'introduction_authorized', 'admin').allowed, true);
  assert.equal(canTransitionStatus('active', 'inactive', 'nadeem').allowed, true);
  assert.equal(canTransitionStatus('inactive', 'active', 'nadeem').allowed, true);
  assert.equal(canTransitionStatus('inactive', 'restricted', 'admin').allowed, true);
  assert.equal(canTransitionStatus('restricted', 'pending_review', 'admin').allowed, true);

  // Illegal transitions (cannot jump straight to introduction_authorized without approval)
  const illegalJump = canTransitionStatus('pending_review', 'introduction_authorized', 'nadeem');
  assert.equal(illegalJump.allowed, false);
  assert.ok(illegalJump.reasonEn);
  assert.ok(illegalJump.reasonUrdu);

  // Non-staff actors are completely blocked from changing review status
  const customerBlocked = canTransitionStatus('pending_review', 'approved', 'customer');
  assert.equal(customerBlocked.allowed, false);

  const publicBlocked = canTransitionStatus('pending_review', 'approved', 'public');
  assert.equal(publicBlocked.allowed, false);
});

test('sanitizeProfileForRole scrubs sensitive private details for unauthorized callers', () => {
  const mockProfile: ProfileRecord = {
    ...sampleValidDTO as ProfileRecord,
    id: 'GLS-101',
    internalNotes: 'Confidential staff note: Family requires prompt follow up.',
  };

  // Staff sees everything
  const staffView = sanitizeProfileForRole(mockProfile, 'nadeem');
  assert.equal(staffView.contactPhone, '+92 300 1234567');
  assert.equal(staffView.internalNotes, 'Confidential staff note: Family requires prompt follow up.');

  // Owner sees own phone, but not internal bureau notes
  const ownerView = sanitizeProfileForRole(mockProfile, 'customer', true);
  assert.equal(ownerView.contactPhone, '+92 300 1234567');
  assert.equal(ownerView.internalNotes, undefined);

  // Third-party viewer (other customer or public) has sensitive fields completely scrubbed
  const publicView = sanitizeProfileForRole(mockProfile, 'public', false);
  assert.equal(publicView.fullName, mockProfile.displayName);
  assert.ok(publicView.contactPhone.includes('Protected Phone'));
  assert.equal(publicView.contactEmail, undefined);
  assert.equal(publicView.internalNotes, undefined);
  assert.equal(publicView.residenceArea, mockProfile.currentCity);
});

test('createProfile enforces staff role authorization and adds to demo repository', async () => {
  resetDemoProfilesForTesting();

  // Public/unauthenticated caller cannot create profiles (fails closed)
  const unauthRes = await createProfile(sampleValidDTO, null);
  assert.equal(unauthRes.success, false);
  assert.equal(unauthRes.data, null);

  // Customer cannot create profile directly (concierge intake policy)
  const custRes = await createProfile(sampleValidDTO, customerSession);
  assert.equal(custRes.success, false);

  // Staff (Nadeem) creates candidate profile
  const staffRes = await createProfile(sampleValidDTO, staffSession);
  assert.equal(staffRes.success, true);
  assert.ok(staffRes.data);
  assert.equal(staffRes.data?.fullName, 'Tariq Mehmood');
  assert.equal(staffRes.data?.status, 'pending_review');

  // Unauthorized callers (public and customer) are denied registry listing (T-041 / GMB-SEC-01)
  const publicList = await fetchProfiles(null);
  assert.equal(publicList.success, false);
  assert.equal(publicList.data.length, 0);

  const customerList = await fetchProfiles(customerSession);
  assert.equal(customerList.success, false);
  assert.equal(customerList.data.length, 0);

  // Verify fetchProfiles returns the newly created profile for staff
  const list = await fetchProfiles(staffSession);
  assert.equal(list.success, true);
  assert.ok(list.data.some((p) => p.fullName === 'Tariq Mehmood'));
});

test('updateProfileStatus enforces transition validation on repository records', async () => {
  resetDemoProfilesForTesting();

  // Initially GLS-404 is active in mockData. Transition to introduction_authorized is valid:
  const updateRes = await updateProfileStatus('GLS-404', 'introduction_authorized', staffSession);
  assert.equal(updateRes.success, true);
  assert.equal(updateRes.previousStatus, 'active');
  assert.equal(updateRes.newStatus, 'introduction_authorized');

  // Attempting an illegal transition from introduction_authorized to pending_review fails
  const illegalRes = await updateProfileStatus('GLS-404', 'pending_review', staffSession);
  assert.equal(illegalRes.success, false);
  assert.equal(illegalRes.error?.code, 'INVALID_TRANSITION');
});

test('validateSiblingRecord enforces valid Pakistani matrimonial sibling invariants (OPEN-011)', () => {
  // Valid sibling
  const validSib = validateSiblingRecord({
    relation: 'brother',
    name: 'Hamza Tariq',
    age: 26,
    maritalStatus: 'married',
    occupation: 'Doctor',
    childrenCount: 1,
  });
  assert.equal(validSib.length, 0);

  // Invalid relation
  const invalidRel = validateSiblingRecord({ relation: 'cousin' as any });
  assert.ok(invalidRel.some((e) => e.code === 'INVALID_SIBLING_RELATION'));

  // Negative children count
  const negChildren = validateSiblingRecord({ relation: 'sister', childrenCount: -2 });
  assert.ok(negChildren.some((e) => e.code === 'INVALID_CHILDREN_COUNT'));

  // Invalid age
  const invalidAge = validateSiblingRecord({ relation: 'brother', age: 150 });
  assert.ok(invalidAge.some((e) => e.code === 'INVALID_SIBLING_AGE'));
});

test('validatePropertyDetails and enrichPropertyDetails handle Pakistani land units (OPEN-011)', () => {
  // Valid property
  const validProp = validatePropertyDetails({
    ownership: 'owned',
    propertyType: 'house',
    areaMarlas: 10,
    approxValuePKR: 35000000,
  });
  assert.equal(validProp.length, 0);

  // Negative marlas
  const negMarlas = validatePropertyDetails({ areaMarlas: -5 });
  assert.ok(negMarlas.some((e) => e.code === 'INVALID_PROPERTY_AREA'));

  // Negative PKR value
  const negVal = validatePropertyDetails({ approxValuePKR: -100000 });
  assert.ok(negVal.some((e) => e.code === 'INVALID_PROPERTY_VALUE'));

  // enrichPropertyDetails converts 25 Marlas to 1 Kanal, 5 Marla (20 Marla = 1 Kanal)
  const enriched = enrichPropertyDetails({
    ownership: 'owned',
    propertyType: 'house',
    areaMarlas: 25,
    city: 'Lahore',
    locality: 'DHA Phase 5',
    householdArrangement: 'independent',
  });
  assert.equal(enriched.areaKanalDisplay, '1 Kanal, 5 Marla');
  assert.equal(enriched.areaKanalDisplayUrdu, '1 کنال، 5 مرلہ');
});

test('sanitizeProfileForRole scrubs sibling real names and exact property values for third parties (OPEN-011)', () => {
  const fullProfile: ProfileRecord = {
    ...sampleValidDTO,
    id: 'GLS-TEST-1',
    fullName: 'Hamza Tariq',
    displayName: 'Hamza T.',
    siblings: [
      {
        id: 'sib-1',
        relation: 'brother',
        name: 'Bilal Tariq',
        maritalStatus: 'married',
        occupation: 'Software Engineer',
        marriageDetails: 'Married into Arain family in Faisalabad',
      },
    ],
    property: {
      ownership: 'owned',
      propertyType: 'house',
      areaMarlas: 10,
      approxValuePKR: 45000000,
      city: 'Lahore',
      locality: 'Johar Town Block G',
      householdArrangement: 'independent',
    },
  } as ProfileRecord;

  // Staff sees everything
  const staffView = sanitizeProfileForRole(fullProfile, 'nadeem');
  assert.equal(staffView.siblings[0].name, 'Bilal Tariq');
  assert.ok(staffView.property);
  assert.equal(staffView.property.approxValuePKR, 45000000);
  assert.equal(staffView.property.locality, 'Johar Town Block G');

  // Third-party customer has sensitive details scrubbed
  const publicView = sanitizeProfileForRole(fullProfile, 'customer', false);
  assert.equal(publicView.siblings[0].name, undefined); // Real sibling name scrubbed
  assert.equal(publicView.siblings[0].marriageDetails, undefined); // In-law details scrubbed
  assert.equal(publicView.siblings[0].relation, 'brother'); // Relation preserved
  assert.ok(publicView.property);
  assert.equal(publicView.property.approxValuePKR, undefined); // Exact net worth scrubbed
  assert.equal(publicView.property.locality, '[Disclosed upon introduction]');
});

test('generateReferenceCode produces collision-resistant identifiers (P1-14)', () => {
  const codes = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const code = generateReferenceCode();
    assert.match(code, /^GLS-[0-9A-Z]{6}$/, 'Must match GLS- prefix with 6 alphanumeric chars');
    assert.equal(codes.has(code), false, `Collision detected on iteration ${i}: ${code}`);
    codes.add(code);
  }
  assert.equal(codes.size, 500);
});

test('Bidirectional child table DTO converters translate between snake_case and camelCase (P1-10, P1-11, P1-12)', () => {
  // 1. Preferences conversion
  const prefRow: ProfilePreferencesRow = {
    id: 'pref-001',
    profile_id: 'prof-001',
    age_min: 22,
    age_max: 28,
    height_min_inches: 64,
    height_max_inches: null,
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Sunni / Hanafi',
    caste: 'Rajput',
    education: 'Masters',
    occupations: ['Software Engineer', 'Data Scientist'],
    cities: ['Lahore', 'Islamabad'],
    property_expectation: 'Owned Home',
    family_arrangement: 'independent',
    lifestyle_notes: 'Values family gatherings and career development.',
    criteria_classifications: { religion: 'mandatory', caste: 'preferred' },
  };

  const prefDTO = profilePreferencesRowToDTO(prefRow);
  assert.equal(prefDTO.ageMin, 22);
  assert.equal(prefDTO.ageMax, 28);
  assert.equal(prefDTO.heightMin, '5\'4"');
  assert.deepEqual(prefDTO.maritalStatus, ['never_married']);
  assert.deepEqual(prefDTO.preferredOccupations, ['Software Engineer', 'Data Scientist']);
  assert.deepEqual(prefDTO.cityPreferences, ['Lahore', 'Islamabad']);
  assert.equal(prefDTO.familyArrangement, 'independent');
  assert.equal(prefDTO.lifestyleNotes, 'Values family gatherings and career development.');

  const reRowPref = profilePreferencesDTOToRow(prefDTO, 'prof-001');
  assert.equal(reRowPref.age_min, 22);
  assert.equal(reRowPref.age_max, 28);
  assert.equal(reRowPref.height_min_inches, 64);
  assert.equal(reRowPref.marital_status, 'never_married');
  assert.deepEqual(reRowPref.occupations, ['Software Engineer', 'Data Scientist']);
  assert.deepEqual(reRowPref.cities, ['Lahore', 'Islamabad']);

  // 2. Sibling conversion
  const sibRow: ProfileSiblingRow = {
    id: 'sib-001',
    profile_id: 'prof-001',
    relation: 'sister',
    name: 'Ayesha Tariq',
    gender: 'female',
    age: 26,
    marital_status: 'married',
    occupation: 'Dentist',
    education: 'BDS',
    marriage_details: 'Married into civil service family in Islamabad',
    spouse_family_details: 'Father-in-law retired federal secretary',
    children_count: 1,
  };

  const sibDTO = profileSiblingRowToDTO(sibRow);
  assert.equal(sibDTO.relation, 'sister');
  assert.equal(sibDTO.name, 'Ayesha Tariq');
  assert.equal(sibDTO.age, 26);
  assert.equal(sibDTO.maritalStatus, 'married');
  assert.equal(sibDTO.education, 'BDS');
  assert.equal(sibDTO.marriageDetails, 'Married into civil service family in Islamabad');
  assert.equal(sibDTO.spouseFamilyDetails, 'Father-in-law retired federal secretary');
  assert.equal(sibDTO.childrenCount, 1);

  const reRowSib = profileSiblingDTOToRow(sibDTO, 'prof-001');
  assert.equal(reRowSib.relation, 'sister');
  assert.equal(reRowSib.gender, 'female');
  assert.equal(reRowSib.age, 26);
  assert.equal(reRowSib.education, 'BDS');
  assert.equal(reRowSib.children_count, 1);

  // 3. Property conversion
  const propRow: ProfilePropertyRow = {
    id: 'prop-001',
    profile_id: 'prof-001',
    ownership: 'family_owned',
    property_type: 'house',
    area_marlas: 25,
    area_kanal_display: '1 Kanal 5 Marla',
    approx_value_pkr: 75000000,
    city: 'Rawalpindi',
    locality: 'Bahria Town Phase 4',
    household_arrangement: 'joint_family',
  };

  const propDTO = profilePropertyRowToDTO(propRow);
  assert.equal(propDTO.ownership, 'family_owned');
  assert.equal(propDTO.propertyType, 'house');
  assert.equal(propDTO.areaMarlas, 25);
  assert.equal(propDTO.approxValuePKR, 75000000);
  assert.equal(propDTO.householdArrangement, 'joint_family');

  const reRowProp = profilePropertyDTOToRow(propDTO, 'prof-001');
  assert.equal(reRowProp.ownership, 'family_owned');
  assert.equal(reRowProp.area_marlas, 25);
  assert.equal(reRowProp.approx_value_pkr, 75000000);
  assert.equal(reRowProp.household_arrangement, 'joint_family');
});

test('profileRowToDTO: strictly preserves absent property as undefined without fabrication (P1-09)', () => {
  const bareRow: ProfileRow = {
    id: '11111111-2222-3333-4444-555555555555',
    reference_code: 'GLS-999',
    account_id: 'usr-customer-123',
    created_by: 'usr-customer-123',
    full_name: 'Zainab Bibi',
    display_name: 'Zainab B.',
    gender: 'female',
    age: 23,
    dob: null,
    height_inches: 63,
    height_display: "5'3\"",
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Sunni',
    caste: 'Arain',
    sub_caste: null,
    education_level: 'Bachelors',
    education_field: 'Computer Science',
    occupation: 'Software Engineer',
    job_title: 'Frontend Engineer',
    company_or_sector: 'Tech Corp',
    monthly_income_pkr: 150000,
    hometown: 'Faisalabad',
    current_city: 'Lahore',
    residence_area: 'Model Town',
    status: 'pending_review',
    source: 'direct_web',
    assigned_matchmaker_id: null,
    contact_person: 'Self',
    contact_phone: '+92 300 1122334',
    contact_email: 'zainab@example.com',
    preferred_contact_method: 'whatsapp',
    photo_permission_granted: false,
    representative_consent_certified: true,
    internal_notes: null,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
  };

  // Convert without nested property details
  const dtoWithoutProperty = profileRowToDTO(bareRow, {
    preferences: undefined,
    property: undefined,
    siblings: [],
  });

  // Verify P1-09 invariant: property must NOT be fabricated into house/0-marla/independent
  assert.equal(dtoWithoutProperty.property, undefined, 'Absent property must remain undefined');
  assert.equal(dtoWithoutProperty.databaseId, '11111111-2222-3333-4444-555555555555');
  assert.equal(dtoWithoutProperty.referenceCode, 'GLS-999');
  assert.equal(dtoWithoutProperty.accountId, 'usr-customer-123');
  assert.equal(dtoWithoutProperty.createdBy, 'usr-customer-123');
});

test('isCanonicalUuid and profileDTOToRow reject non-UUID matchmaker labels and preserve reference code separation (T-045 / GMB-PROF-02)', () => {
  const validStaffUuid = 'a1b2c3d4-e5f6-4a7b-8c9d-0123456789ab';
  assert.equal(isCanonicalUuid(validStaffUuid), true);
  assert.equal(isCanonicalUuid('nadeem'), false);
  assert.equal(isCanonicalUuid('usr-nadeem'), false);
  assert.equal(isCanonicalUuid('GLS-101'), false);

  assert.throws(
    () => profileDTOToRow({ ...sampleValidDTO, assignedMatchmakerId: 'nadeem' }, validStaffUuid),
    /INVALID_MATCHMAKER_ID/
  );
  assert.throws(
    () => profileDTOToRow({ ...sampleValidDTO, assignedMatchmakerId: 'usr-nadeem' }, validStaffUuid),
    /INVALID_MATCHMAKER_ID/
  );
  assert.throws(
    () => profileDTOToRow({ ...sampleValidDTO, assignedMatchmakerId: 'GLS-101' }, validStaffUuid),
    /INVALID_MATCHMAKER_ID/
  );

  const rowWithUuid = profileDTOToRow(
    { ...sampleValidDTO, referenceCode: 'GLS-T450', assignedMatchmakerId: validStaffUuid },
    validStaffUuid
  );
  assert.equal(rowWithUuid.assigned_matchmaker_id, validStaffUuid);
  assert.equal(rowWithUuid.reference_code, 'GLS-T450');
  assert.notEqual(rowWithUuid.assigned_matchmaker_id, rowWithUuid.reference_code);
});

test('toTitleCaseInput capitalizes after spaces while preserving acronyms and trailing space', () => {
  assert.equal(toTitleCaseInput('muhammad ali khan'), 'Muhammad Ali Khan');
  assert.equal(toTitleCaseInput('bs software engineering '), 'Bs Software Engineering ');
  assert.equal(toTitleCaseInput('BS computer science'), 'BS Computer Science');
  assert.equal(toTitleCaseInput('sheikh / arain'), 'Sheikh / Arain');
  assert.equal(toTitleCaseInput(''), '');
});

test('formatFixedHeight and parseFixedHeightParts handle bounded feet (4-7) and inches (0-11)', () => {
  assert.equal(formatFixedHeight(5, 6), `5'6"`);
  assert.deepEqual(parseFixedHeightParts(`5'6"`), { feet: 5, inches: 6 });
  assert.deepEqual(parseFixedHeightParts(''), { feet: '', inches: '' });
  assert.deepEqual(parseFixedHeightParts(`9'2"`), { feet: '', inches: '' });
});

test('character validators reject numbers in names/caste while allowing (), -, / in caste/education/job', () => {
  assert.equal(isValidPersonName('Muhammad Ali (Tariq)'), true);
  assert.equal(isValidPersonName('Ali 123'), false);
  assert.equal(isValidPersonName('Ali@Khan'), false);

  assert.equal(isValidTaxonomyText('Sheikh / Arain (Lahore)'), true);
  assert.equal(isValidTaxonomyText('Arain-123'), false);

  assert.equal(isValidCareerEduText('BS-4 (Hons) & Software Engineer'), true);
  assert.equal(isValidCareerEduText('Engineer <script>'), false);

  const badNameRes = validateProfileInput({ ...sampleValidDTO, fullName: 'Fatima 99' });
  assert.equal(badNameRes.valid, false);
  assert.ok(badNameRes.errors.some((e) => e.field === 'fullName' && e.code === 'INVALID_CHARACTERS'));
});

test('validateProfileInput enforces mandatory salary, parent occupations (even if deceased), required sibling fields, and multi-property', () => {
  // Missing monthlyIncomePKR fails on standard intake
  const missingSalary = validateProfileInput({ ...sampleValidDTO, monthlyIncomePKR: undefined });
  assert.equal(missingSalary.valid, false);
  assert.ok(missingSalary.errors.some((e) => e.field === 'monthlyIncomePKR'));

  // Deceased parent still requires occupation
  const missingDeceasedFatherOcc = validateProfileInput({
    ...sampleValidDTO,
    fatherStatus: 'deceased',
    fatherOccupation: '',
  });
  assert.equal(missingDeceasedFatherOcc.valid, false);
  assert.ok(missingDeceasedFatherOcc.errors.some((e) => e.field === 'fatherOccupation'));

  // Valid deceased parents with previous occupations pass
  const deceasedParentsValid = validateProfileInput({
    ...sampleValidDTO,
    fatherStatus: 'deceased',
    fatherOccupation: 'Retired Principal',
    motherStatus: 'deceased',
    motherOccupation: 'Homemaker',
  });
  assert.equal(deceasedParentsValid.valid, true);

  // Sibling missing required fields (name, occupation, age) fails, while marriageDetails stays optional
  const incompleteSib = validateSiblingRecord({ relation: 'sister', maritalStatus: 'never_married' });
  assert.ok(incompleteSib.some((e) => e.field === 'sibling.name'));
  assert.ok(incompleteSib.some((e) => e.field === 'sibling.occupation'));
  assert.ok(incompleteSib.some((e) => e.field === 'sibling.age'));

  const completeSibWithoutMarriageDetails = validateSiblingRecord({
    relation: 'sister',
    name: 'Ayesha Tariq',
    maritalStatus: 'married',
    occupation: 'Lecturer',
    age: 29,
  });
  assert.equal(completeSibWithoutMarriageDetails.length, 0);

  // Multiple properties validated
  const multiProp = validateProfileInput({
    ...sampleValidDTO,
    properties: [
      {
        ownership: 'owned',
        propertyType: 'house',
        areaMarlas: 20,
        city: 'Lahore',
        locality: 'Model Town',
        householdArrangement: 'independent',
      },
      {
        ownership: 'family_owned',
        propertyType: 'plot',
        areaMarlas: 10,
        city: 'Islamabad',
        locality: 'DHA',
        householdArrangement: 'independent',
      },
    ],
  });
  assert.equal(multiProp.valid, true);
});

test('sanitizeProfileForRole respects monthlyIncomeDisclosed privacy flag and scrubs multi-property monetary values', () => {
  const baseProfile: any = {
    ...sampleValidDTO,
    id: 'GLS-999',
    status: 'active',
    source: 'walk_in',
    siblings: [],
    preferences: {
      ageMin: 22,
      ageMax: 30,
      heightMin: "5'2\"",
      maritalStatus: ['never_married'],
      religion: 'Islam',
      aqeedah: 'Sunni',
      caste: 'Any',
      educationMin: 'Bachelors',
      preferredOccupations: [],
      cityPreferences: ['Lahore'],
      propertyExpectation: '',
      familyArrangement: 'any',
      criteriaClassifications: {},
    },
    monthlyIncomePKR: 350000,
    monthlyIncomeDisclosed: false,
    properties: [
      {
        ownership: 'owned',
        propertyType: 'house',
        areaMarlas: 20,
        approxValuePKR: 90000000,
        city: 'Lahore',
        locality: 'DHA Phase 5',
        householdArrangement: 'independent',
      },
    ],
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };

  const thirdPartyWithheld = sanitizeProfileForRole(baseProfile, 'customer', false);
  assert.equal(thirdPartyWithheld.monthlyIncomePKR, undefined);
  assert.equal(thirdPartyWithheld.properties?.[0]?.approxValuePKR, undefined);

  const staffView = sanitizeProfileForRole(baseProfile, 'nadeem', false);
  assert.equal(staffView.monthlyIncomePKR, 350000);
  assert.equal(staffView.properties?.[0]?.approxValuePKR, 90000000);

  const thirdPartyDisclosed = sanitizeProfileForRole({ ...baseProfile, monthlyIncomeDisclosed: true }, 'customer', false);
  assert.equal(thirdPartyDisclosed.monthlyIncomePKR, 350000);
});

test('validatePreferencesInput enforces logical age bounds and character rules', () => {
  // Valid preferences allowing (), -, /, . in aqeedah/caste/cities and BS-4 in education
  const valid = validatePreferencesInput({
    ageMin: 22,
    ageMax: 30,
    religion: 'Islam',
    aqeedah: 'Sunni / Hanafi (Moderate)',
    caste: 'Rajput / Arain-Chaudhry',
    educationMin: 'BS-4 (Hons) / Masters',
    cityPreferences: ['Lahore', 'Islamabad (Twin Cities)'],
    heightMin: "5'4\"",
  });
  assert.equal(valid.length, 0);

  // Under-18 or inverted age range rejected
  assert.ok(validatePreferencesInput({ ageMin: 16, ageMax: 25 }).some((e) => e.field === 'preferences.ageMin'));
  assert.ok(validatePreferencesInput({ ageMin: 32, ageMax: 25 }).some((e) => e.field === 'preferences.ageRange'));

  // Numbers / disallowed special symbols rejected in aqeedah, caste, and cities
  assert.ok(validatePreferencesInput({ aqeedah: 'Sunni 123' }).some((e) => e.field === 'preferences.aqeedah'));
  assert.ok(validatePreferencesInput({ caste: 'Rajput@99' }).some((e) => e.field === 'preferences.caste'));
  assert.ok(validatePreferencesInput({ cityPreferences: ['Lahore-1'] }).some((e) => e.field === 'preferences.cityPreferences'));

  // Disallowed special symbols rejected in education
  assert.ok(validatePreferencesInput({ educationMin: 'Masters <script>' }).some((e) => e.field === 'preferences.educationMin'));
});

test('GMB-UI-057 Issue A: mandatory edge-case validation matrix across person names, taxonomy, and education/career', () => {
  const matrix: Array<{
    input: string;
    person: boolean;
    taxonomy: boolean;
    career: boolean;
  }> = [
    { input: 'Ali Khan', person: true, taxonomy: true, career: true },
    { input: 'Muhammad Ali (Tariq)', person: true, taxonomy: true, career: true },
    { input: 'Sheikh / Arain', person: false, taxonomy: true, career: true },
    { input: 'BS-4 (Hons)', person: false, taxonomy: false, career: true },
    { input: '-', person: false, taxonomy: false, career: false },
    { input: '()', person: false, taxonomy: false, career: false },
    { input: '(', person: false, taxonomy: false, career: false },
    { input: '))', person: false, taxonomy: false, career: false },
    { input: '/', person: false, taxonomy: false, career: false },
    { input: '...', person: false, taxonomy: false, career: false },
    { input: '12345', person: false, taxonomy: false, career: false },
    { input: 'Ali123', person: false, taxonomy: false, career: true },
    { input: 'Ali@Khan', person: false, taxonomy: false, career: false },
    { input: '   ', person: false, taxonomy: false, career: false },
    { input: 'فاطمہ زہرا', person: true, taxonomy: true, career: true },
    { input: 'Ali (Khan', person: false, taxonomy: false, career: false },
    { input: '  Tariq-Mehmood  ', person: true, taxonomy: true, career: true },
  ];

  for (const row of matrix) {
    assert.equal(isValidPersonName(row.input), row.person, `Person name check failed for "${row.input}"`);
    assert.equal(isValidTaxonomyText(row.input), row.taxonomy, `Taxonomy check failed for "${row.input}"`);
    assert.equal(isValidCareerEduText(row.input), row.career, `Career/Edu check failed for "${row.input}"`);
  }

  assert.equal(isValidGeneralNotesText('Respectable family from Lahore, 20+ years in education.'), true);
  assert.equal(isValidGeneralNotesText('<script>alert(1)</script>'), false);

  // Direct validateProfileInput rejects punctuation-only values even when bypassing UI
  const punctuationProfile = validateProfileInput({
    ...sampleValidDTO,
    fullName: '-',
    caste: '()',
    education: '...',
    aqeedah: '/',
  });
  assert.equal(punctuationProfile.valid, false);
  assert.ok(punctuationProfile.errors.some((e) => e.field === 'fullName'));
  assert.ok(punctuationProfile.errors.some((e) => e.field === 'caste'));
  assert.ok(punctuationProfile.errors.some((e) => e.field === 'education'));
  assert.ok(punctuationProfile.errors.some((e) => e.field === 'aqeedah'));
});

