import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  profileRepository,
  financeRepository,
  crmRepository,
  matchmakerRepository,
  settingsRepository,
  auditRepository,
  photoRepository,
  shareGrantRepository,
  matchRepository,
  resetRepositoriesForTesting,
} from './repositories';
import {
  profileRowToDTO,
  profileDTOToRow,
  ProfileRow,
} from './profiles';
import { AuthSession } from './auth';
import { setClientConfigForTesting, resetClientConfigForTesting } from './config';
import { setSupabaseClientForTesting, resetSupabaseClientForTesting, SupabaseClient } from './supabaseClient';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProfileRecord, SiblingRecord, PropertyDetails, PartnerPreference } from '../types';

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
    displayName: 'Family User',
    role: 'customer',
    preferredLanguage: 'ur',
  },
  role: 'customer',
  token: 'mock-customer-token',
  expiresAt: Date.now() + 3600000,
  isAuthenticated: true,
};

const adminSession: AuthSession = {
  user: {
    id: 'usr-admin',
    email: 'admin@gulistan.pk',
    displayName: 'System Admin',
    role: 'admin',
    preferredLanguage: 'en',
  },
  role: 'admin',
  token: 'mock-admin-token',
  expiresAt: Date.now() + 3600000,
  isAuthenticated: true,
};

test('ProfileRepository: findAll returns candidate profiles and supports filters', async () => {
  resetRepositoriesForTesting();
  const all = await profileRepository.findAll(staffSession);
  assert.ok(all.length > 0, 'Should return demo profiles in demo mode');

  const males = await profileRepository.findAll(staffSession, { gender: 'male' });
  assert.ok(males.every((p) => p.gender === 'male'), 'Gender filter must only return males');

  const pending = await profileRepository.findAll(staffSession, { status: 'pending_review' });
  assert.ok(pending.every((p) => p.status === 'pending_review'), 'Status filter must only return pending');
});

test('ProfileRepository: findById enforces staff/ownership scoping and rejects unauthenticated/third-party access (T-041)', async () => {
  resetRepositoriesForTesting();
  const profile = await profileRepository.findById('GLS-401', staffSession);
  assert.ok(profile, 'Profile GLS-401 must exist');
  assert.ok(profile.contactPhone, 'Staff can view full contact phone');

  // Unauthenticated caller fails closed
  await assert.rejects(
    () => profileRepository.findById('GLS-401', null),
    /UNAUTHORIZED/
  );

  // Unrelated third-party customer cannot read another candidate profile directly
  const thirdPartyView = await profileRepository.findById('GLS-401', customerSession);
  assert.equal(thirdPartyView, null, 'Third-party customer must not read unowned candidate profiles');

  // Unrelated customer cannot call findAll
  await assert.rejects(
    () => profileRepository.findAll(customerSession),
    /UNAUTHORIZED/
  );

  // Actual profile owner can retrieve own profile without internal bureau notes
  const ownerSession: AuthSession = {
    user: {
      id: 'GLS-401',
      email: 'tariq.mehmood@example.com',
      displayName: 'Tariq Mehmood',
      role: 'customer',
      preferredLanguage: 'en',
    },
    role: 'customer',
    token: 'owner-gls401-token',
    expiresAt: Date.now() + 3600000,
    isAuthenticated: true,
  };
  const ownerView = await profileRepository.findById('GLS-401', ownerSession);
  assert.ok(ownerView, 'Owner can retrieve own profile');
  assert.equal(ownerView.internalNotes, undefined, 'Internal notes remain hidden from customer owner');
});

test('ProfileRepository: create enforces validation and role authorization', async () => {
  resetRepositoriesForTesting();

  // 1. Unauthenticated caller fails closed
  await assert.rejects(
    async () => {
      await profileRepository.create(
        {
          fullName: 'Test Candidate',
          gender: 'female',
          age: 24,
          contactPhone: '+92 300 1112233',
        },
        null
      );
    },
    /UNAUTHORIZED/
  );

  // 2. Customer self-service intake: allowed, but forces pending_review & direct_web (GMB-DEC-004 / PROF-03)
  const customerCreated = await profileRepository.create(
    {
      fullName: 'Fatima Zahra',
      displayName: 'Fatima Z.',
      gender: 'female',
      age: 26,
      maritalStatus: 'never_married',
      religion: 'Islam',
      aqeedah: 'Sunni',
      caste: 'Ansari',
      education: 'MSc Computer Science',
      educationField: 'Computer Science',
      occupation: 'Software Engineer',
      jobTitle: 'Frontend Engineer',
      monthlyIncomePKR: 150000,
      monthlyIncomeDisclosed: false,
      fatherStatus: 'alive',
      fatherOccupation: 'Business Owner',
      motherStatus: 'alive',
      motherOccupation: 'Homemaker',
      hometown: 'Lahore',
      currentCity: 'Lahore',
      residenceArea: 'Johar Town',
      contactPerson: 'Father (Mr. Ansari)',
      contactPhone: '+92 321 4455667',
      // Attacker/customer attempts to bypass review or claim walk-in:
      status: 'active',
      source: 'walk_in',
    },
    customerSession
  );

  assert.ok(customerCreated.id.startsWith('GLS-'), 'Should assign GLS ID');
  assert.equal(customerCreated.status, 'pending_review', 'Customer intake MUST force status to pending_review');
  assert.equal(customerCreated.source, 'direct_web', 'Customer intake MUST force source to direct_web');
  assert.equal(customerCreated.fullName, 'Fatima Zahra');
  assert.equal(customerCreated.accountId, customerSession.user!.id, 'Customer intake MUST link accountId to authenticated user');
  assert.equal(customerCreated.createdBy, customerSession.user!.id, 'Customer intake MUST link createdBy to authenticated user');
  assert.equal(customerCreated.property, undefined, 'Absent property details must remain undefined (P1-09)');

  // Verify findById works via both UUID and human reference code (P0-06, P1-14)
  assert.ok(customerCreated.databaseId, 'Must assign databaseId UUID');
  const foundByUUID = await profileRepository.findById(customerCreated.databaseId!, customerSession);
  assert.ok(foundByUUID, 'Must retrieve profile by databaseId UUID');
  assert.equal(foundByUUID.id, customerCreated.id);

  const foundByCode = await profileRepository.findById(customerCreated.referenceCode!, customerSession);
  assert.ok(foundByCode, 'Must retrieve profile by reference code');
  assert.equal(foundByCode.fullName, 'Fatima Zahra');

  // 3. Staff can create profile with assisted intake
  const created = await profileRepository.create(
    {
      fullName: 'Ayesha Siddiqua',
      displayName: 'Ayesha S.',
      gender: 'female',
      age: 25,
      height: "5'4\"",
      maritalStatus: 'never_married',
      religion: 'Islam',
      aqeedah: 'Sunni / Hanafi',
      caste: 'Siddiqui',
      education: 'Pharm D',
      educationField: 'Pharmacy',
      occupation: 'Pharmacist',
      jobTitle: 'Hospital Pharmacist',
      monthlyIncomePKR: 160000,
      monthlyIncomeDisclosed: false,
      fatherStatus: 'alive',
      fatherOccupation: 'Doctor',
      motherStatus: 'alive',
      motherOccupation: 'Educator',
      hometown: 'Islamabad',
      currentCity: 'Islamabad',
      residenceArea: 'F-8',
      contactPerson: 'Father (Dr. Siddiqui)',
      contactPhone: '+92 300 9988776',
      source: 'walk_in',
    },
    staffSession
  );

  assert.ok(created.id.startsWith('GLS-'));
  assert.equal(created.status, 'pending_review');
  assert.equal(created.source, 'walk_in');
  assert.equal(created.fullName, 'Ayesha Siddiqua');
});

test('ProfileRepository: updateStatus enforces state machine lifecycle', async () => {
  resetRepositoriesForTesting();

  // Valid transition: approved -> active
  const updated = await profileRepository.updateStatus('GLS-401', 'active', staffSession);
  assert.equal(updated.status, 'active');

  // Invalid transition: customer cannot transition
  await assert.rejects(
    async () => {
      await profileRepository.updateStatus('GLS-401', 'active', customerSession);
    },
    /UNAUTHORIZED/
  );

  // Invalid jump: active -> approved is not in PERMITTED_STATUS_TRANSITIONS (active can go to introduction_authorized or inactive)
  await assert.rejects(
    async () => {
      await profileRepository.updateStatus('GLS-401', 'approved', staffSession);
    },
    /INVALID_TRANSITION/
  );
});

test('FinanceRepository: enforces role security, records transactions, reversals, partner summaries, and reconciliation (OPEN-010, FIN-01..FIN-05)', async () => {
  resetRepositoriesForTesting();

  // Customer denied access
  await assert.rejects(
    async () => {
      await financeRepository.findAll(customerSession);
    },
    /UNAUTHORIZED/
  );

  // Staff can read all
  const txs = await financeRepository.findAll(staffSession);
  assert.ok(txs.length > 0);

  // Staff can find by ID
  const firstTx = txs[0];
  const found = await financeRepository.findById(firstTx.id, staffSession);
  assert.ok(found);
  assert.equal(found.id, firstTx.id);

  // Staff can append transaction
  const paidTx = await financeRepository.record(
    {
      matchmakerId: 'mm-rep-test',
      matchmakerName: 'Rawalpindi Associates',
      type: 'paid',
      amount: 25000,
      description: 'Settled partner invoice',
    },
    staffSession
  );
  assert.equal(paidTx.status, 'settled', 'Paid transaction must default to settled (P1-37)');

  const newTx = await financeRepository.record(
    {
      matchmakerId: 'mm-rep-test',
      matchmakerName: 'Rawalpindi Associates',
      type: 'receivable',
      amount: 45000,
      description: 'Match commission for case MC-440',
    },
    staffSession
  );
  assert.ok(newTx.id);
  assert.equal(newTx.amount, 45000);
  assert.equal(newTx.status, 'pending', 'Receivable transaction must default to pending (P1-37)');

  // getPartnerSummary computes OPEN-010 formula (Receivable - Payable)
  const summaryBefore = await financeRepository.getPartnerSummary('mm-rep-test', staffSession);
  assert.equal(summaryBefore.totalPendingReceivable, 45000);
  assert.equal(summaryBefore.totalPendingPayable, 0);
  assert.equal(summaryBefore.netBalance, 45000, 'OPEN-010: Receivable 45k - Payable 0 = +45k asset');

  // Staff can reverse transaction
  const reversal = await financeRepository.reverse(newTx.id, 'Duplicate entry correction', staffSession);
  assert.equal(reversal.type, 'reversal');
  assert.equal(reversal.reversalOf, newTx.id);
  assert.equal(reversal.status, 'settled', 'Reversal must have status settled');

  // Reversing again fails with ALREADY_REVERSED (P1-36)
  await assert.rejects(
    async () => {
      await financeRepository.reverse(newTx.id, 'Duplicate reversal attempt', staffSession);
    },
    /ALREADY_REVERSED/
  );

  // Attempting to reverse a reversal transaction must fail (P1-36)
  await assert.rejects(
    async () => {
      await financeRepository.reverse(reversal.id, 'Cannot reverse a reversal', staffSession);
    },
    /CANNOT_REVERSE_REVERSAL/
  );

  // getPartnerSummary after reversal reconciles to 0
  const summaryAfter = await financeRepository.getPartnerSummary('mm-rep-test', staffSession);
  assert.equal(summaryAfter.netBalance, 0);
  assert.equal(summaryAfter.reversedTransactionCount, 1);

  // Bureau reconciliation
  const recon = await financeRepository.reconcile(staffSession);
  assert.equal(recon.currency, 'PKR');
  assert.equal(recon.reconciled, true);
});

test('CRMRepository: enforces role security, creates and completes follow-ups (CRM-01, CRM-03)', async () => {
  resetRepositoriesForTesting();

  // Customer denied general findAll
  await assert.rejects(
    async () => {
      await crmRepository.findAll(customerSession);
    },
    /UNAUTHORIZED/
  );

  // Staff can create follow-up
  const created = await crmRepository.create(
    {
      profileId: 'GLS-101',
      personName: 'Uncle Tariq',
      contactPhone: '+92 300 5544332',
      type: 'proposal_decision',
      priority: 'high',
      notes: 'Call family regarding proposal feedback.',
    },
    staffSession
  );
  assert.equal(created.status, 'pending');

  // Customer CAN submit profile_correction request without staff credentials (CRM-01)
  const correction = await crmRepository.create(
    {
      profileId: 'GLS-101',
      personName: 'Zahid Khan',
      contactPhone: '+92 300 1122334',
      type: 'profile_correction',
      priority: 'high',
      notes: 'Please correct family residential city.',
    },
    customerSession
  );
  assert.equal(correction.status, 'pending');
  assert.equal(correction.type, 'profile_correction');

  // findById enforces staff authorization and retrieves the item
  await assert.rejects(
    async () => {
      await crmRepository.findById(created.id, customerSession);
    },
    /UNAUTHORIZED/
  );
  const found = await crmRepository.findById(created.id, staffSession);
  assert.ok(found);
  assert.equal(found.id, created.id);

  // update enforces staff authorization and supports rescheduling, cancelling, and reopening
  await assert.rejects(
    async () => {
      await crmRepository.update(created.id, { priority: 'low' }, customerSession);
    },
    /UNAUTHORIZED/
  );
  const rescheduled = await crmRepository.update(
    created.id,
    { dueDate: '2026-12-30', priority: 'urgent', notificationChannel: 'whatsapp' },
    staffSession
  );
  assert.equal(rescheduled.dueDate, '2026-12-30');
  assert.equal(rescheduled.priority, 'urgent');
  assert.equal(rescheduled.notificationChannel, 'whatsapp');

  const cancelled = await crmRepository.update(created.id, { status: 'cancelled' }, staffSession);
  assert.equal(cancelled.status, 'cancelled');
  const reopened = await crmRepository.update(created.id, { status: 'pending' }, staffSession);
  assert.equal(reopened.status, 'pending');

  // Staff can complete follow-up with resolution notes (CRM-03)
  const completed = await crmRepository.complete(
    created.id,
    staffSession,
    'Family confirmed tea meeting for Sunday.'
  );
  assert.equal(completed.status, 'completed');
  assert.ok(completed.notes.includes('Family confirmed tea meeting'));

  // Idempotent retry: completing again returns the item without failing
  const retried = await crmRepository.complete(created.id, staffSession);
  assert.equal(retried.status, 'completed');
});

test('MatchmakerRepository: enforces role security, manages partner lifecycle, versioned agreements, and referral attribution (CRM-02)', async () => {
  resetRepositoriesForTesting();

  // 1. Customer denied
  await assert.rejects(
    async () => {
      await matchmakerRepository.findAll(customerSession);
    },
    /UNAUTHORIZED/
  );

  // 2. Staff can query partners
  const partners = await matchmakerRepository.findAll(staffSession);
  assert.ok(partners.length >= 3);
  const quran = partners.find((p) => p.id === 'mm-101');
  assert.ok(quran);
  assert.equal(quran.code, 'MM-MUL-01');
  assert.ok(quran.activeAgreement);
  assert.equal(quran.activeAgreement.feeType, 'percentage');
  assert.equal(quran.activeAgreement.percentageRate, 20);

  // findByCode
  const byCode = await matchmakerRepository.findByCode('MM-MUL-01', staffSession);
  assert.ok(byCode);
  assert.equal(byCode.id, 'mm-101');

  // 3. Register a new tiered agreement (P1-33)
  const tieredAgreement = await matchmakerRepository.createAgreement(
    'mm-101',
    {
      feeType: 'tiered',
      tieredRulesJson: {
        tiers: [
          { minMatches: 1, maxMatches: 5, ratePercent: 15 },
          { minMatches: 6, maxMatches: null, ratePercent: 20 },
        ],
      },
      termsText: 'Progressive tiers: 15% for first 5 matches, 20% thereafter.',
      isActive: true,
    },
    staffSession
  );
  assert.equal(tieredAgreement.feeType, 'tiered');
  assert.deepEqual(tieredAgreement.tieredRulesJson, {
    tiers: [
      { minMatches: 1, maxMatches: 5, ratePercent: 15 },
      { minMatches: 6, maxMatches: null, ratePercent: 20 },
    ],
  });
  assert.equal(tieredAgreement.isActive, true);

  // Register a new flat-fee agreement (supersedes active tiered agreement)
  const newAgreement = await matchmakerRepository.createAgreement(
    'mm-101',
    {
      feeType: 'flat_fee',
      flatFeePKR: 60000,
      termsText: 'PKR 60,000 flat honorarium per finalized nikah.',
      isActive: true,
    },
    staffSession
  );
  assert.equal(newAgreement.feeType, 'flat_fee');
  assert.equal(newAgreement.flatFeePKR, 60000);
  assert.equal(newAgreement.isActive, true);

  // Verify superseded agreements are deactivated and tiered rules preserved in history
  const agreements = await matchmakerRepository.getAgreements('mm-101', staffSession);
  assert.ok(agreements.length >= 3);
  const activeCount = agreements.filter((a) => a.isActive).length;
  assert.equal(activeCount, 1, 'Exactly one active agreement per partner');
  assert.equal(agreements[0].feeType, 'flat_fee');
  const pastTiered = agreements.find((a) => a.feeType === 'tiered');
  assert.ok(pastTiered?.tieredRulesJson, 'Tiered rules must be preserved in agreement history');

  // 4. Attribution: attribute profile referral with candidate link, notes & persistence (P1-34)
  const initialReferrals = quran.profilesReferredCount;
  const attrRes = await matchmakerRepository.attributeReferral(
    'mm-101',
    'GLS-205',
    staffSession,
    'Client referred by Multan bureau.'
  );
  assert.equal(attrRes.success, true);
  assert.equal(attrRes.matchmaker.profilesReferredCount, initialReferrals + 1);
  assert.ok(attrRes.attribution, 'Must return durable referral attribution');
  assert.equal(attrRes.attribution?.matchmakerId, 'mm-101');
  assert.equal(attrRes.attribution?.profileId, 'GLS-205');
  assert.equal(attrRes.attribution?.notes, 'Client referred by Multan bureau.');

  // Idempotent duplicate attribution test
  const duplicateAttr = await matchmakerRepository.attributeReferral(
    'mm-101',
    'GLS-205',
    staffSession,
    'Updated attribution notes'
  );
  assert.equal(duplicateAttr.success, true);
  assert.equal(duplicateAttr.matchmaker.profilesReferredCount, initialReferrals + 1, 'Duplicate attribution must not inflate count');

  // getReferralAttributions verification
  const attributions = await matchmakerRepository.getReferralAttributions('mm-101', staffSession);
  assert.equal(attributions.length, 1);
  assert.equal(attributions[0].profileId, 'GLS-205');

  // 5. Status update: suspend partner
  const suspended = await matchmakerRepository.updateStatus('mm-101', 'suspended', staffSession);
  assert.equal(suspended.status, 'suspended');

  // Attribution must now fail because partner is suspended
  await assert.rejects(
    async () => {
      await matchmakerRepository.attributeReferral('mm-101', 'GLS-206', staffSession);
    },
    /MATCHMAKER_INACTIVE/
  );
});

test('Lossless DTO/Row mapping: does not manufacture parent facts, property, or unsplash photos (DB-04, DB-05, DB-06)', () => {
  const bareRow: ProfileRow = {
    id: '00000000-0000-0000-0000-000000000001',
    reference_code: 'GLS-TEST',
    full_name: 'Zahid Khan',
    display_name: 'Zahid K.',
    gender: 'male',
    age: 30,
    dob: null,
    height_inches: 69,
    height_display: "5'9\"",
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Ahle Hadith',
    caste: 'Pathan',
    sub_caste: null,
    education_level: 'Masters',
    education_field: 'Computer Science',
    occupation: 'Software Architect',
    job_title: 'Principal Engineer',
    company_or_sector: 'Tech Co',
    monthly_income_pkr: 350000,
    hometown: 'Peshawar',
    current_city: 'Islamabad',
    residence_area: 'G-11',
    status: 'pending_review',
    source: 'walk_in',
    assigned_matchmaker_id: null,
    contact_person: 'Zahid Khan',
    contact_phone: '+92 300 1239876',
    contact_email: null,
    preferred_contact_method: 'whatsapp',
    photo_permission_granted: false,
    representative_consent_certified: false,
    internal_notes: null,
    created_by: null,
    created_at: '2026-11-13T00:00:00Z',
    updated_at: '2026-11-13T00:00:00Z',
  };

  const dto = profileRowToDTO(bareRow);

  // Must NOT manufacture facts
  assert.equal(dto.fatherStatus, undefined, 'Must not manufacture alive father');
  assert.equal(dto.motherStatus, undefined, 'Must not manufacture alive mother');
  assert.equal(dto.familyBackgroundNotes, undefined, 'Must not manufacture family notes');
  assert.equal(dto.photoUrl, '', 'Must not manufacture unsplash photo URL');
  assert.equal(dto.photoPermissionGranted, false, 'Must preserve false consent');
  assert.equal(dto.representativeConsentCertified, false, 'Must preserve false consent');

  // Test profileDTOToRow does not default religion/aqeedah/caste to Islam/Sunni/General
  const blankDTO: Partial<ProfileRecord> = {
    fullName: 'Unknown Candidate',
    gender: 'female',
    age: 22,
    maritalStatus: 'never_married',
    religion: '',
    aqeedah: '',
    caste: '',
  };

  const row = profileDTOToRow(blankDTO);
  assert.equal(row.religion, '', 'Must not default to Islam');
  assert.equal(row.aqeedah, '', 'Must not default to Sunni / Hanafi');
  assert.equal(row.caste, '', 'Must not default to General');
  assert.equal(row.representative_consent_certified, false, 'Must not default consent to true');
});

test('Lossless DTO/Row mapping: preserves nested siblings, property, and preferences without data loss (DB-07)', () => {
  const siblings: SiblingRecord[] = [
    {
      id: 'sib-01',
      relation: 'brother',
      name: 'Usman Khan',
      gender: 'male',
      age: 32,
      maritalStatus: 'married',
      occupation: 'Doctor',
      marriageDetails: 'Married into Niazi family',
      childrenCount: 2,
    } as any,
  ];

  const property: PropertyDetails = {
    ownership: 'owned',
    propertyType: 'house',
    areaMarlas: 20,
    areaKanalDisplay: '1 Kanal',
    areaKanalDisplayUrdu: '۱ کنال',
    approxValuePKR: 45000000,
    city: 'Islamabad',
    locality: 'F-8/2',
    householdArrangement: 'independent',
  };

  const preferences: PartnerPreference = {
    ageMin: 22,
    ageMax: 27,
    heightMin: "5'2\"",
    maritalStatus: ['never_married'],
    religion: 'Islam',
    aqeedah: 'Ahle Hadith',
    caste: 'Pathan',
    educationMin: 'Masters',
    preferredOccupations: ['Doctor', 'Engineer'],
    cityPreferences: ['Islamabad', 'Rawalpindi'],
    propertyExpectation: 'Owned Home',
    familyArrangement: 'independent',
    criteriaClassifications: { religion: 'mandatory', caste: 'preferred' },
  };

  const bareRow: ProfileRow = {
    id: '00000000-0000-0000-0000-000000000002',
    reference_code: 'GLS-102',
    full_name: 'Imran Khan',
    display_name: 'Imran K.',
    gender: 'male',
    age: 29,
    dob: null,
    height_inches: 71,
    height_display: "5'11\"",
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Ahle Hadith',
    caste: 'Pathan',
    sub_caste: null,
    education_level: 'Masters',
    education_field: 'Economics',
    occupation: 'Financial Analyst',
    job_title: 'Senior Analyst',
    company_or_sector: 'Bank',
    monthly_income_pkr: 250000,
    hometown: 'Mardan',
    current_city: 'Islamabad',
    residence_area: 'F-8/2',
    status: 'approved',
    source: 'direct_web',
    assigned_matchmaker_id: null,
    contact_person: 'Father',
    contact_phone: '+92 300 7766554',
    contact_email: 'khan.family@example.com',
    preferred_contact_method: 'phone',
    photo_permission_granted: true,
    representative_consent_certified: true,
    internal_notes: null,
    created_by: null,
    created_at: '2026-11-13T00:00:00Z',
    updated_at: '2026-11-13T00:00:00Z',
  };

  const dto = profileRowToDTO(bareRow, {
    siblings,
    property,
    preferences,
    photoUrl: 'https://storage.gulistan.pk/candidate-photos/imran.jpg',
    fatherStatus: 'alive',
    motherStatus: 'alive',
    familyBackgroundNotes: 'Respected military background.',
  });

  assert.equal(dto.siblings.length, 1);
  assert.equal(dto.siblings[0].name, 'Usman Khan');
  assert.ok(dto.property);
  assert.equal(dto.property.areaMarlas, 20);
  assert.equal(dto.property.approxValuePKR, 45000000);
  assert.equal(dto.preferences.caste, 'Pathan');
  assert.equal(dto.preferences.criteriaClassifications.religion, 'mandatory');
  assert.equal(dto.fatherStatus, 'alive');
  assert.equal(dto.familyBackgroundNotes, 'Respected military background.');
  assert.equal(dto.photoUrl, 'https://storage.gulistan.pk/candidate-photos/imran.jpg');
});

test('Lossless DTO/Row mapping: maps raw Supabase snake_case child table rows to camelCase domain DTOs (P1-10)', () => {
  const rawDbRow: ProfileRow = {
    id: 'a0000000-0000-0000-0000-000000000001',
    reference_code: 'GLS-205',
    account_id: 'cust-uuid-456',
    created_by: 'staff-uuid-123',
    full_name: 'Maryam Bibi',
    display_name: 'Maryam B.',
    gender: 'female',
    age: 27,
    dob: '1999-04-12',
    height_inches: 65,
    height_display: "5'5\"",
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Sunni',
    caste: 'Malik',
    sub_caste: 'Awan',
    education_level: 'MPhil',
    education_field: 'Biotechnology',
    occupation: 'Lecturer',
    job_title: 'University Lecturer',
    company_or_sector: 'Govt College',
    monthly_income_pkr: 180000,
    hometown: 'Rawalpindi',
    current_city: 'Islamabad',
    residence_area: 'G-11/3',
    status: 'approved',
    source: 'direct_web',
    assigned_matchmaker_id: null,
    contact_person: 'Mother',
    contact_phone: '+92 312 9988776',
    contact_email: 'maryam.family@example.com',
    preferred_contact_method: 'whatsapp',
    photo_permission_granted: true,
    representative_consent_certified: true,
    internal_notes: null,
    created_at: '2026-11-18T10:00:00Z',
    updated_at: '2026-11-18T10:00:00Z',
  };

  // Raw database rows as returned by Supabase PostgREST (snake_case column names)
  const rawPreferencesRow = {
    id: 'pref-raw-1',
    profile_id: 'a0000000-0000-0000-0000-000000000001',
    age_min: 27,
    age_max: 33,
    height_min_inches: 68,
    height_max_inches: null,
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Sunni',
    caste: 'Malik',
    education: 'Masters',
    occupations: ['Civil Officer', 'Professor'],
    cities: ['Islamabad', 'Rawalpindi'],
    property_expectation: 'Independent House',
    family_arrangement: 'independent',
    lifestyle_notes: 'Modest and family oriented',
    criteria_classifications: { religion: 'mandatory', education: 'preferred' },
    created_at: '2026-11-18T10:00:00Z',
    updated_at: '2026-11-18T10:00:00Z',
  };

  const rawPropertyRow = {
    id: 'prop-raw-1',
    profile_id: 'a0000000-0000-0000-0000-000000000001',
    ownership: 'owned',
    property_type: 'house',
    area_marlas: 10,
    area_kanal_display: '10 Marla',
    approx_value_pkr: 38000000,
    city: 'Islamabad',
    locality: 'G-11/3',
    household_arrangement: 'independent',
    created_at: '2026-11-18T10:00:00Z',
    updated_at: '2026-11-18T10:00:00Z',
  };

  const rawSiblingRows = [
    {
      id: 'sib-raw-1',
      profile_id: 'a0000000-0000-0000-0000-000000000001',
      relation: 'brother',
      name: 'Ahmed Malik',
      gender: 'male',
      age: 24,
      marital_status: 'never_married',
      occupation: 'Chartered Accountant',
      education: 'ACCA',
      marriage_details: null,
      spouse_family_details: null,
      children_count: 0,
      created_at: '2026-11-18T10:00:00Z',
    },
  ];

  const dto = profileRowToDTO(rawDbRow, {
    preferences: rawPreferencesRow as any,
    property: rawPropertyRow as any,
    siblings: rawSiblingRows as any,
  });

  // Verify that raw database snake_case columns are faithfully translated to camelCase DTOs
  assert.equal(dto.databaseId, 'a0000000-0000-0000-0000-000000000001');
  assert.equal(dto.referenceCode, 'GLS-205');
  assert.equal(dto.accountId, 'cust-uuid-456');
  assert.equal(dto.createdBy, 'staff-uuid-123');

  // Preferences camelCase mapping
  assert.equal(dto.preferences.ageMin, 27, 'age_min must map to ageMin');
  assert.equal(dto.preferences.ageMax, 33, 'age_max must map to ageMax');
  assert.equal(dto.preferences.heightMin, '5\'8"', 'height_min_inches must format to heightMin');
  assert.deepEqual(dto.preferences.preferredOccupations, ['Civil Officer', 'Professor']);
  assert.deepEqual(dto.preferences.cityPreferences, ['Islamabad', 'Rawalpindi']);
  assert.equal(dto.preferences.familyArrangement, 'independent');

  // Property camelCase mapping
  assert.ok(dto.property);
  assert.equal(dto.property.propertyType, 'house', 'property_type must map to propertyType');
  assert.equal(dto.property.areaMarlas, 10, 'area_marlas must map to areaMarlas');
  assert.equal(dto.property.approxValuePKR, 38000000, 'approx_value_pkr must map to approxValuePKR');
  assert.equal(dto.property.householdArrangement, 'independent', 'household_arrangement must map to householdArrangement');

  // Sibling camelCase mapping
  assert.equal(dto.siblings.length, 1);
  assert.equal(dto.siblings[0].name, 'Ahmed Malik');
  assert.equal(dto.siblings[0].maritalStatus, 'never_married', 'marital_status must map to maritalStatus');
  assert.equal(dto.siblings[0].childrenCount, 0, 'children_count must map to childrenCount');
  assert.equal(dto.siblings[0].education, 'ACCA');
});

test('SettingsRepository: enforces admin role security and manages regional land conventions', async () => {
  resetRepositoriesForTesting();

  // 1. Unauthorized callers cannot update settings
  await assert.rejects(
    async () => {
      await settingsRepository.updateRegionalConventions({ marlaPerKanal: 18, sqFtPerMarla: 272 }, customerSession);
    },
    /Unauthorized/
  );

  await assert.rejects(
    async () => {
      await settingsRepository.updateRegionalConventions({ marlaPerKanal: 18, sqFtPerMarla: 272 }, staffSession);
    },
    /Unauthorized/
  );

  // 2. Fetch default settings
  const defaults = await settingsRepository.getSettings(staffSession);
  assert.equal(defaults.regionalConventions.marlaPerKanal, 20);
  assert.equal(defaults.regionalConventions.sqFtPerMarla, 225);

  // 3. Validation rejection on invalid numbers
  await assert.rejects(
    async () => {
      await settingsRepository.updateRegionalConventions({ marlaPerKanal: -5, sqFtPerMarla: 225 }, adminSession);
    },
    /Validation failed/
  );

  // 4. Admin updates regional conventions successfully
  const updated = await settingsRepository.updateRegionalConventions(
    { marlaPerKanal: 18, sqFtPerMarla: 272 },
    adminSession
  );
  assert.equal(updated.regionalConventions.marlaPerKanal, 18);
  assert.equal(updated.regionalConventions.sqFtPerMarla, 272);

  // 5. Subsequent getSettings reflects updated conventions
  const reloaded = await settingsRepository.getSettings(staffSession);
  assert.equal(reloaded.regionalConventions.marlaPerKanal, 18);
  assert.equal(reloaded.regionalConventions.sqFtPerMarla, 272);
});

test('AuditRepository: enforces staff role security, rejects role/action forgery, and records events', async () => {
  resetRepositoriesForTesting();

  // 1. Unauthorized customer cannot view audit trail
  await assert.rejects(
    async () => {
      await auditRepository.findAll(customerSession);
    },
    /Unauthorized/
  );

  // 2. Unauthenticated caller cannot record audit events
  await assert.rejects(
    async () => {
      await auditRepository.record(
        {
          actor: 'admin@gulistan.pk',
          role: 'admin',
          action: 'FINANCIAL_TRANSACTION_RECORDED',
          targetId: 'FIN-1',
          details: 'Forged unauthenticated write',
        },
        null
      );
    },
    /UNAUTHORIZED/
  );

  // 3. Customer cannot forge privileged operational actions or spoof admin role
  await assert.rejects(
    async () => {
      await auditRepository.record(
        {
          actor: 'admin@gulistan.pk',
          role: 'admin',
          action: 'FINANCIAL_TRANSACTION_RECORDED',
          targetId: 'FIN-1',
          details: 'Forged customer privileged action',
        },
        customerSession
      );
    },
    /UNAUTHORIZED/
  );

  // Even for self-registration action, actor and role are derived strictly from session (forged role ignored)
  const customerLog = await auditRepository.record(
    {
      actor: 'fake-admin@evil.invalid',
      role: 'admin',
      action: 'NEW_PROFILE_SAVED',
      targetId: 'GLS-999999',
      details: 'Customer self registration summary',
    },
    customerSession
  );
  assert.equal(customerLog.role, 'customer', 'Caller-supplied actor_role must be ignored');
  assert.equal(customerLog.actor, customerSession.user!.email, 'Caller-supplied actor must be ignored');

  // Matchmaker cannot record admin-only governance actions
  await assert.rejects(
    async () => {
      await auditRepository.record(
        {
          actor: 'admin@gulistan.pk',
          role: 'admin',
          action: 'MIGRATION_BATCH_ROLLED_BACK',
          targetId: 'MIG-01',
          details: 'Staff attempting admin rollback log',
        },
        staffSession
      );
    },
    /UNAUTHORIZED/
  );

  // 4. Staff can query audit trail and record authorized operational events
  const logs = await auditRepository.findAll(staffSession);
  assert.ok(Array.isArray(logs));
  assert.ok(logs.length > 0);

  const initialCount = logs.length;
  const newLog = await auditRepository.record(
    {
      actor: 'spoofed-admin@gulistan.pk',
      role: 'admin',
      action: 'TEST_AUDIT_ACTION',
      targetId: 'GLS-401',
      details: 'Audit verification test event.',
    },
    staffSession
  );
  assert.ok(newLog.id.startsWith('AUD-'));
  assert.equal(newLog.action, 'TEST_AUDIT_ACTION');
  assert.equal(newLog.role, 'matchmaker', 'Staff role must be derived strictly from session role');
  assert.equal(newLog.actor, staffSession.user!.email);

  // 5. Trail contains the recorded event
  const updatedLogs = await auditRepository.findAll(staffSession);
  assert.equal(updatedLogs.length, initialCount + 1);
  assert.equal(updatedLogs[0].action, 'TEST_AUDIT_ACTION');
});

test('PhotoRepository: enforces authorization, uploads candidate photo, and executes privacy erasure (P0-07, P1-25, P1-28)', async () => {
  resetRepositoriesForTesting();

  // 1. Unauthenticated upload fails
  const unauthUpload = await photoRepository.upload(
    'GLS-401',
    { name: 'pic.jpg', size: 1024 * 1024, type: 'image/jpeg' },
    true,
    null
  );
  assert.equal(unauthUpload.success, false);
  assert.ok(unauthUpload.error);

  // 2. Staff upload with consent succeeds
  const uploadSuccess = await photoRepository.upload(
    'GLS-401',
    { name: 'pic.jpg', size: 1024 * 1024, type: 'image/jpeg' },
    true,
    staffSession
  );
  assert.equal(uploadSuccess.success, true);
  assert.ok(uploadSuccess.photo);

  // 3. Resolve signed URL
  const signedUrl = await photoRepository.getSignedUrl(uploadSuccess.photo!.storagePath);
  assert.ok(signedUrl, 'Must return signed URL for storage path');

  // 4. Privacy erasure purges photo and revokes active grants
  const erasure = await photoRepository.purgeAndErase('GLS-401', staffSession, false);
  assert.equal(erasure.success, true);
});

test('ShareGrantRepository: persists share grant, redeems via token, and revokes cleanly (P0-08, P1-27)', async () => {
  resetRepositoriesForTesting();

  const mockSnapshot = {
    candidateId: 'GLS-401',
    matchCaseId: 'mc-101',
    profileStatus: 'active' as const,
    grantId: 'grnt-test-1',
    token: 'test-token-abcdef1234567890',
    tokenHash: 'a'.repeat(64),
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    expiresAtMs: Date.now() + 48 * 3600 * 1000,
    isRevoked: false,
    authorizedFields: ['ref_number' as const, 'age' as const],
    withheldReasons: [],
    disclosedData: {
      age: 25,
      isLegalNameDisclosed: false,
      isDirectContactDisclosed: false,
    },
  };

  // 1. Create share grant
  const createRes = await shareGrantRepository.createGrant(mockSnapshot, staffSession);
  assert.equal(createRes.success, true);

  // 2. Redeem share grant
  const redeemRes = await shareGrantRepository.redeemGrant(mockSnapshot.token);
  assert.equal(redeemRes.valid, true);

  // 3. Revoke share grant
  const revokeRes = await shareGrantRepository.revokeGrant(mockSnapshot.token, staffSession);
  assert.equal(revokeRes.success, true);

  // 4. Post-revoke redemption fails closed
  const postRevoke = await shareGrantRepository.redeemGrant(mockSnapshot.token);
  assert.equal(postRevoke.valid, false);

  // 5. Negative check (GMB-SEC-03): customer or unauthenticated caller cannot issue share grant
  const custCreate = await shareGrantRepository.createGrant(mockSnapshot, customerSession);
  assert.equal(custCreate.success, false);
  assert.match(custCreate.error || '', /UNAUTHORIZED/);

  const unauthCreate = await shareGrantRepository.createGrant(mockSnapshot, null);
  assert.equal(unauthCreate.success, false);
  assert.match(unauthCreate.error || '', /UNAUTHORIZED/);
});

test('MatchRepository: enforces canonical pairs, evaluation prerequisites, Nadeem decisions, and restored DTO (P0-06, P1-20..P1-24)', async () => {
  resetRepositoriesForTesting();

  // 1. Canonical pair ordering (P1-23): (B, A) and (A, B) return same case
  const caseA = await matchRepository.getOrCreateMatchCase('GLS-X01', 'GLS-X02', staffSession);
  const caseB = await matchRepository.getOrCreateMatchCase('GLS-X02', 'GLS-X01', staffSession);
  assert.equal(caseA.id, caseB.id);
  assert.equal(caseA.caseCode, caseB.caseCode);

  // 2. Finding P1-20: Cannot approve without evaluation
  await assert.rejects(
    () => matchRepository.recordDecision(caseA.id, 'approved', 'EARLY', staffSession),
    /CANNOT_APPROVE_WITHOUT_EVALUATION/
  );

  // 3. Save evaluation
  const mockEval: any = {
    primaryProfileId: 'GLS-X01',
    candidateProfileId: 'GLS-X02',
    evaluatedAt: new Date().toISOString(),
    algorithmVersion: 'v1.0.0-deterministic',
    overallScore: 88,
    isEligible: true,
    isMandatorySatisfied: true,
    criteria: [],
    summaryEn: 'High compatibility match.',
    summaryUrdu: '',
    humanDecisionStatus: 'pending_review',
  };
  await matchRepository.saveEvaluation(caseA.id, mockEval, staffSession);

  // 4. Finding P1-22: Admin without override is rejected
  await assert.rejects(
    () => matchRepository.recordDecision(caseA.id, 'approved', 'ADMIN_ACTION', adminSession),
    /ADMIN_OVERRIDE_REQUIRED/
  );

  // 5. Finding P1-22: Nadeem approves match
  const decision = await matchRepository.recordDecision(
    caseA.id,
    'approved',
    'MUTUAL_ALIGNMENT',
    staffSession,
    'Family background confirmed.'
  );
  assert.equal(decision.decision, 'approved');

  // 6. Finding P1-24: Case history restores decision state onto evaluation DTO
  const history = await matchRepository.getCaseHistory(caseA.id, staffSession);
  assert.ok(history);
  assert.equal(history.matchCase.status, 'approved_by_nadeem');
  assert.ok(history.restoredEvaluation);
  assert.equal(history.restoredEvaluation.humanDecisionStatus, 'approved_by_nadeem');
  assert.equal(history.restoredEvaluation.reviewNotes, 'Family background confirmed.');
});

test('Customer Portal & CRM: preferences save, customer recommendations, and durable CRM links (T-036)', async () => {
  resetRepositoriesForTesting();

  // 1. Finding P1-17: ProfileRepository.updatePreferences
  const customerProfileId = 'GLS-401'; // Dr. Fatima Tariq
  const fatimaOwnerSession: AuthSession = {
    user: {
      id: 'GLS-401',
      email: 'fatima@gulistan.pk',
      displayName: 'Dr. Fatima Tariq',
      role: 'customer',
      preferredLanguage: 'en',
    },
    role: 'customer',
    token: 'owner-token',
    expiresAt: Date.now() + 3600000,
    isAuthenticated: true,
  };

  const otherCustomerSession: AuthSession = {
    user: {
      id: 'other-cust',
      email: 'stranger@example.com',
      displayName: 'Stranger',
      role: 'customer',
      preferredLanguage: 'en',
    },
    role: 'customer',
    token: 'stranger-token',
    expiresAt: Date.now() + 3600000,
    isAuthenticated: true,
  };

  // Unauthorized stranger cannot update Fatima's preferences
  await assert.rejects(
    () => profileRepository.updatePreferences(customerProfileId, { ageMin: 26 }, otherCustomerSession),
    /UNAUTHORIZED/
  );

  // Owner successfully updates preferences (P1-17)
  const updatedPrefs = await profileRepository.updatePreferences(
    customerProfileId,
    {
      ageMin: 27,
      ageMax: 33,
      caste: 'Syed or Qureshi',
      criteriaClassifications: { caste: 'important', age: 'mandatory' } as any,
    },
    fatimaOwnerSession
  );
  assert.equal(updatedPrefs.ageMin, 27);
  assert.equal(updatedPrefs.ageMax, 33);
  assert.equal(updatedPrefs.caste, 'Syed or Qureshi');

  // Cross-recipient access to another customer's recommendations must fail closed (T-041 / GMB-SEC-01)
  await assert.rejects(
    () => matchRepository.getApprovedRecommendationsForCustomer(customerProfileId, otherCustomerSession),
    /UNAUTHORIZED/
  );

  // 2. Finding P1-16 & GMB-SEC-01: matchRepository.getApprovedRecommendationsForCustomer
  const recs = await matchRepository.getApprovedRecommendationsForCustomer(customerProfileId, fatimaOwnerSession);
  assert.ok(Array.isArray(recs));
  assert.ok(recs.length > 0, 'Must return approved recommendations for Fatima');
  const firstRec = recs[0];
  assert.equal(firstRec.status, 'approved_by_nadeem');
  assert.ok(firstRec.candidateProfile, 'Must include sanitized candidate profile');
  // Candidate contact details, photo paths, and private fields must remain protected (P1-16 / GMB-SEC-01)
  assert.equal((firstRec.candidateProfile as any).contactPhone, '[Protected Phone - Introduction Required]');
  assert.equal((firstRec.candidateProfile as any).contactEmail, undefined);
  assert.equal((firstRec.candidateProfile as any).photoUrl, '');
  assert.equal((firstRec.candidateProfile as any).photoPermissionGranted, false);
  assert.equal((firstRec.candidateProfile as any).photoStoragePath, undefined);
  assert.equal((firstRec.candidateProfile as any).familyBackgroundNotes, undefined);
  assert.deepEqual((firstRec.candidateProfile as any).siblings, []);

  // 3. Finding P1-30 & P1-31: crmRepository.create requires valid contact details and rejects fabricated defaults
  await assert.rejects(
    () => crmRepository.create({ type: 'profile_correction' }, fatimaOwnerSession),
    /VALIDATION_ERROR/
  );

  const followUp = await crmRepository.create(
    {
      profileId: customerProfileId,
      personName: 'Dr. Fatima Tariq',
      contactPhone: '+92 300 9876543',
      type: 'profile_correction',
      priority: 'high',
      notes: 'Please update my office address.',
      notificationChannel: 'whatsapp',
    },
    fatimaOwnerSession
  );

  assert.ok(followUp);
  assert.equal(followUp.profileId, customerProfileId);
  assert.equal(followUp.personName, 'Dr. Fatima Tariq');
  assert.equal(followUp.contactPhone, '+92 300 9876543');
  assert.notEqual(followUp.contactPhone, '+92 300 0000000', 'Must not fabricate dummy phone');
  assert.equal(followUp.notificationChannel, 'whatsapp');
});

test('ProfileRepository (T-045 / GMB-PROF-02): enforces verified staff UUID assignment, customer null assignment, and missing-session denial in backend mode', async () => {
  const staffUuid = '11111111-1111-4111-8111-111111111111';
  const adminUuid = '22222222-2222-4222-8222-222222222222';
  const otherStaffUuid = '33333333-3333-4333-8333-333333333333';
  const customerUuid = '44444444-4444-4444-8444-444444444444';
  const generatedProfileUuid = '55555555-5555-4555-8555-555555555555';

  const here = dirname(fileURLToPath(import.meta.url));
  const wizardSrc = readFileSync(join(here, '../features/matchmaker/ProfileWizard.tsx'), 'utf8');
  assert.doesNotMatch(wizardSrc, /assignedMatchmakerId:\s*['"]nadeem['"]/);
  assert.doesNotMatch(wizardSrc, /usr-nadeem/);

  const baseInput: Partial<ProfileRecord> = {
    fullName: 'Amina Khalid Synthetic',
    displayName: 'Amina K.',
    gender: 'female',
    age: 25,
    height: "5'4\"",
    maritalStatus: 'never_married',
    religion: 'Islam',
    aqeedah: 'Sunni',
    caste: 'Sheikh',
    education: 'BSCS',
    educationField: 'Computer Science',
    occupation: 'Software Engineer',
    jobTitle: 'Engineer',
    monthlyIncomePKR: 175000,
    monthlyIncomeDisclosed: false,
    fatherStatus: 'alive',
    fatherOccupation: 'Banker',
    motherStatus: 'alive',
    motherOccupation: 'Educator',
    hometown: 'Lahore',
    currentCity: 'Lahore',
    residenceArea: 'Model Town',
    contactPerson: 'Khalid Father',
    contactPhone: '+92 300 4545454',
    representativeConsentCertified: true,
  };

  // Demo mode isolation: customer creation leaves assignedMatchmakerId undefined
  resetRepositoriesForTesting();
  const demoCustomerCreated = await profileRepository.create(baseInput, customerSession);
  assert.equal(demoCustomerCreated.assignedMatchmakerId, undefined);
  assert.equal(demoCustomerCreated.assignedMatchmakerName, undefined);

  const rpcCalls: Array<{ fn: string; params: Record<string, any> }> = [];
  const mockBackendClient = {
    rpc: async (fn: string, params: Record<string, any>) => {
      rpcCalls.push({ fn, params });
      const p = params.p_profile || {};
      if (p.assigned_matchmaker_id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.assigned_matchmaker_id)) {
        return { data: null, error: { code: '22023', message: 'INVALID_MATCHMAKER_ID' } };
      }
      return {
        data: {
          profile: {
            ...p,
            id: generatedProfileUuid,
            reference_code: p.reference_code || 'GLS-T45B',
            created_at: '2026-11-30T00:00:00Z',
            updated_at: '2026-11-30T00:00:00Z',
          },
          preferences: null,
          property: null,
          siblings: [],
        },
        error: null,
      };
    },
  } as unknown as SupabaseClient;

  try {
    const cfg = setClientConfigForTesting({
      VITE_SUPABASE_URL: 'https://staging.example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'synthetic-unit-test-public-key',
      VITE_APP_ENV: 'staging',
      VITE_USE_MOCK_DATA: 'false',
    });
    assert.equal(cfg.mode, 'backend');
    setSupabaseClientForTesting(mockBackendClient);

    const backendStaffSession: AuthSession = {
      user: { id: staffUuid, email: 'nadeem@example.invalid', displayName: 'Rao Nadeem Iqbal', role: 'nadeem', preferredLanguage: 'ur' },
      role: 'nadeem',
      token: 'jwt-staff',
      expiresAt: Date.now() + 3600000,
      isAuthenticated: true,
    };
    const backendAdminSession: AuthSession = {
      user: { id: adminUuid, email: 'admin@example.invalid', displayName: 'System Admin', role: 'admin', preferredLanguage: 'en' },
      role: 'admin',
      token: 'jwt-admin',
      expiresAt: Date.now() + 3600000,
      isAuthenticated: true,
    };
    const backendCustomerSession: AuthSession = {
      user: { id: customerUuid, email: 'cust@example.invalid', displayName: 'Family User', role: 'customer', preferredLanguage: 'en' },
      role: 'customer',
      token: 'jwt-customer',
      expiresAt: Date.now() + 3600000,
      isAuthenticated: true,
    };

    // 1. Missing session fails closed with zero DB calls
    await assert.rejects(() => profileRepository.create(baseInput, null), /UNAUTHORIZED/);
    assert.equal(rpcCalls.length, 0);

    // 2. Non-UUID demo label in staff session fails safely in backend mode
    await assert.rejects(() => profileRepository.create(baseInput, staffSession), /INVALID_STAFF_IDENTITY/);
    assert.equal(rpcCalls.length, 0);

    // 3. Hardcoded human labels ('nadeem', 'usr-nadeem', reference code) fail before touching DB
    await assert.rejects(
      () => profileRepository.create({ ...baseInput, assignedMatchmakerId: 'nadeem' }, backendStaffSession),
      /INVALID_MATCHMAKER_ID/
    );
    await assert.rejects(
      () => profileRepository.create({ ...baseInput, assignedMatchmakerId: 'usr-nadeem' }, backendStaffSession),
      /INVALID_MATCHMAKER_ID/
    );
    await assert.rejects(
      () => profileRepository.create({ ...baseInput, assignedMatchmakerId: 'GLS-101' }, backendStaffSession),
      /INVALID_MATCHMAKER_ID/
    );
    assert.equal(rpcCalls.length, 0);

    // 4. Non-admin staff cannot forge assignment to another staff UUID
    await assert.rejects(
      () => profileRepository.create({ ...baseInput, assignedMatchmakerId: otherStaffUuid }, backendStaffSession),
      /UNAUTHORIZED_MATCHMAKER_ASSIGNMENT/
    );

    // 5. Active staff omits assignedMatchmakerId -> derived from verified session UUID; referenceCode stays distinct from UUID PK
    const createdStaff = await profileRepository.create({ ...baseInput, referenceCode: 'GLS-STAFF-1' }, backendStaffSession);
    assert.equal(createdStaff.databaseId, generatedProfileUuid);
    assert.equal(createdStaff.id, 'GLS-STAFF-1');
    assert.equal(createdStaff.referenceCode, 'GLS-STAFF-1');
    assert.equal(createdStaff.assignedMatchmakerId, staffUuid);
    assert.equal(rpcCalls[0].params.p_profile.assigned_matchmaker_id, staffUuid);

    // 6. Admin can assign another active staff UUID
    const createdByAdmin = await profileRepository.create({ ...baseInput, assignedMatchmakerId: otherStaffUuid }, backendAdminSession);
    assert.equal(createdByAdmin.assignedMatchmakerId, otherStaffUuid);

    // 7. Customer self-service creates pending_review/direct_web with NULL assigned_matchmaker_id & rejects forged assignment
    await assert.rejects(
      () => profileRepository.create({ ...baseInput, assignedMatchmakerId: staffUuid }, backendCustomerSession),
      /UNAUTHORIZED_MATCHMAKER_ASSIGNMENT/
    );
    const createdCust = await profileRepository.create(baseInput, backendCustomerSession);
    assert.equal(createdCust.status, 'pending_review');
    assert.equal(createdCust.source, 'direct_web');
    assert.equal(createdCust.accountId, customerUuid);
    assert.equal(createdCust.assignedMatchmakerId, undefined);
    assert.equal(rpcCalls[2].params.p_profile.assigned_matchmaker_id, null);

    // 8. Real RPC authorization rejection is surfaced and not silently swallowed
    setSupabaseClientForTesting({
      rpc: async () => ({ data: null, error: { code: '42501', message: 'UNAUTHORIZED_MATCHMAKER_ASSIGNMENT' } }),
      from: () => {
        throw new Error('Must not fall back to direct insert after real authorization error');
      },
    } as unknown as SupabaseClient);
    await assert.rejects(() => profileRepository.create(baseInput, backendStaffSession), /DATABASE_ERROR.*UNAUTHORIZED_MATCHMAKER_ASSIGNMENT/);
  } finally {
    resetSupabaseClientForTesting();
    resetClientConfigForTesting();
    resetRepositoriesForTesting();
  }
});

test('ProfileRepository: updateProfileDetails maps internalNotes to internal_notes, preserves unrelated fields, and blocks customer access (T-046 / GMB-PROF-01)', async () => {
  const staffUuid = '11111111-1111-4111-8111-111111111111';
  const customerUuid = '44444444-4444-4444-8444-444444444444';
  const profileUuid = '66666666-6666-4666-8666-666666666666';

  const here = dirname(fileURLToPath(import.meta.url));
  const repoSrc = readFileSync(join(here, './repositories.ts'), 'utf8');
  assert.doesNotMatch(repoSrc, /\bpatch\.notes\b/, 'repositories.ts must not reference nonexistent column patch.notes');
  assert.match(repoSrc, /patch\.internal_notes\s*=/, 'repositories.ts must map internalNotes to patch.internal_notes');

  const backendStaffSession: AuthSession = {
    user: { id: staffUuid, email: 'nadeem@example.invalid', displayName: 'Rao Nadeem Iqbal', role: 'nadeem', preferredLanguage: 'ur' },
    role: 'nadeem',
    token: 'jwt-staff',
    expiresAt: Date.now() + 3600000,
    isAuthenticated: true,
  };
  const backendCustomerSession: AuthSession = {
    user: { id: customerUuid, email: 'cust@example.invalid', displayName: 'Family User', role: 'customer', preferredLanguage: 'en' },
    role: 'customer',
    token: 'jwt-customer',
    expiresAt: Date.now() + 3600000,
    isAuthenticated: true,
  };

  // 1. Demo mode preserves unrelated fields cleanly when only internalNotes changes (or undefined props passed)
  resetRepositoriesForTesting();
  const initialDemo = await profileRepository.findById('GLS-401', staffSession);
  assert.ok(initialDemo);
  const originalCaste = initialDemo.caste;
  const originalEducation = initialDemo.education;
  const demoUpdated = await profileRepository.updateProfileDetails(
    'GLS-401',
    { internalNotes: '  Updated demo note T-046  ', caste: undefined },
    staffSession
  );
  assert.equal(demoUpdated.internalNotes, 'Updated demo note T-046');
  assert.equal(demoUpdated.caste, originalCaste, 'Undefined fields must not clobber existing values');
  assert.equal(demoUpdated.education, originalEducation);

  // Customer cannot call updateProfileDetails even in demo mode
  await assert.rejects(
    () => profileRepository.updateProfileDetails('GLS-401', { internalNotes: 'Tamper' }, customerSession),
    /UNAUTHORIZED/
  );

  // 2. Backend mode RPC & explicit safe column projection checks
  const rpcCalls: Array<{ fn: string; params: Record<string, any> }> = [];
  const selectQueries: string[] = [];
  const fallbackUpdates: Array<Record<string, any>> = [];
  let dbState: ProfileRow = {
    id: profileUuid,
    reference_code: 'GLS-T46',
    full_name: 'Sadia Synthetic T046',
    display_name: 'Sadia S.',
    gender: 'female',
    age: 26,
    dob: null,
    height_inches: 64,
    height_display: "5'4\"",
    marital_status: 'never_married',
    religion: 'Islam',
    aqeedah: 'Sunni',
    caste: 'Arain',
    sub_caste: null,
    education_level: 'MS',
    education_field: 'Economics',
    occupation: 'Lecturer',
    job_title: 'Lecturer',
    company_or_sector: 'University',
    monthly_income_pkr: 195000,
    hometown: 'Lahore',
    current_city: 'Lahore',
    residence_area: 'Model Town',
    status: 'active',
    source: 'walk_in',
    assigned_matchmaker_id: staffUuid,
    contact_person: 'Father',
    contact_phone: '+92 300 4600001',
    contact_email: 'sadia.t046@example.invalid',
    preferred_contact_method: 'whatsapp',
    photo_permission_granted: false,
    representative_consent_certified: true,
    internal_notes: 'Initial note',
    created_by: staffUuid,
    account_id: customerUuid,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
  };

  let simulateMissingUpdateRpc = false;
  let simulateAuthErrorOnRpc = false;

  function withoutInternalNotes(row: ProfileRow): Record<string, any> {
    const copy: Record<string, any> = { ...row };
    delete copy.internal_notes;
    return copy;
  }

  const mockBackendClient = {
    rpc: async (fn: string, params: Record<string, any>) => {
      rpcCalls.push({ fn, params });
      if (fn === 'update_profile_details') {
        if (simulateAuthErrorOnRpc) {
          return { data: null, error: { code: '42501', message: 'UNAUTHORIZED' } };
        }
        if (simulateMissingUpdateRpc) {
          return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.update_profile_details' } };
        }
        const updates = params.p_updates || {};
        assert.equal('notes' in updates, false, 'RPC patch must never contain wrong notes key');
        dbState = {
          ...dbState,
          ...(updates.caste !== undefined ? { caste: updates.caste } : {}),
          ...(updates.education_level !== undefined ? { education_level: updates.education_level } : {}),
          ...(updates.occupation !== undefined ? { occupation: updates.occupation } : {}),
          ...(updates.contact_phone !== undefined ? { contact_phone: updates.contact_phone } : {}),
          ...(Object.prototype.hasOwnProperty.call(updates, 'internal_notes') ? { internal_notes: updates.internal_notes } : {}),
          updated_at: updates.updated_at || dbState.updated_at,
        };
        return { data: { ...dbState }, error: null };
      }
      if (fn === 'get_staff_profile_internal_notes') {
        return {
          data: [{ profile_id: dbState.id, internal_notes: dbState.internal_notes }],
          error: null,
        };
      }
      return { data: null, error: { code: 'PGRST202', message: `Unknown RPC ${fn}` } };
    },
    from: (table: string) => {
      assert.equal(table, 'profiles');
      return {
        select: (cols: string) => {
          selectQueries.push(cols);
          assert.equal(/\*/.test(cols.replace(/\(\*\)/g, '')), false, 'Must not issue bare wildcard * SELECT on profiles');
          assert.equal(/\binternal_notes\b/.test(cols), false, 'Direct SELECT on profiles must exclude internal_notes column');
          const rowPayload = {
            ...withoutInternalNotes(dbState),
            profile_preferences: [],
            profile_siblings: [],
            profile_property_details: [],
            profile_photos: [],
          };
          const chain: any = {
            eq: () => chain,
            or: () => chain,
            order: () => chain,
            limit: () => chain,
            single: async () => ({ data: rowPayload, error: null }),
            maybeSingle: async () => ({ data: rowPayload, error: null }),
          };
          return chain;
        },
        update: (patch: Record<string, any>) => {
          fallbackUpdates.push(patch);
          assert.equal('notes' in patch, false, 'Fallback update must never write patch.notes');
          if (Object.prototype.hasOwnProperty.call(patch, 'internal_notes')) {
            dbState = { ...dbState, internal_notes: patch.internal_notes };
          }
          return {
            eq: () => ({
              select: (cols: string) => {
                selectQueries.push(cols);
                return {
                  single: async () => ({ data: withoutInternalNotes(dbState), error: null }),
                };
              },
            }),
          };
        },
      };
    },
  } as unknown as SupabaseClient;

  try {
    setClientConfigForTesting({
      VITE_SUPABASE_URL: 'https://staging.example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'synthetic-unit-test-public-key',
      VITE_APP_ENV: 'staging',
      VITE_USE_MOCK_DATA: 'false',
    });
    setSupabaseClientForTesting(mockBackendClient);

    // A. Staff updates internalNotes via RPC: maps to internal_notes & leaves unrelated fields unchanged
    const updatedViaRpc = await profileRepository.updateProfileDetails(
      profileUuid,
      { internalNotes: '  Verified family references via phone.  ' },
      backendStaffSession
    );
    assert.equal(updatedViaRpc.internalNotes, 'Verified family references via phone.');
    assert.equal(updatedViaRpc.fullName, 'Sadia Synthetic T046');
    assert.equal(updatedViaRpc.caste, 'Arain');
    assert.equal(updatedViaRpc.education, 'MS');
    assert.equal(updatedViaRpc.monthlyIncomePKR, 195000);
    assert.equal(rpcCalls[0].params.p_updates.internal_notes, 'Verified family references via phone.');

    // B. Staff reads profile via findById: hydrates internalNotes via staff RPC without direct column leak
    const readBackStaff = await profileRepository.findById(profileUuid, backendStaffSession);
    assert.ok(readBackStaff);
    assert.equal(readBackStaff.internalNotes, 'Verified family references via phone.');

    // C. Customer reading own profile via findOwnProfile / findById NEVER queries get_staff_profile_internal_notes & receives undefined
    const rpcCountBeforeCustomer = rpcCalls.length;
    const customerOwn = await profileRepository.findOwnProfile(backendCustomerSession);
    assert.ok(customerOwn);
    assert.equal(customerOwn.internalNotes, undefined);
    assert.equal(rpcCalls.length, rpcCountBeforeCustomer, 'Customer path must never invoke staff notes RPC');

    const customerById = await profileRepository.findById(profileUuid, backendCustomerSession);
    assert.ok(customerById);
    assert.equal(customerById.internalNotes, undefined);

    // D. Customer cannot submit internalNotes via create() or call updateProfileDetails()
    await assert.rejects(
      () => profileRepository.create({
        fullName: 'Cust Note Forger',
        gender: 'female',
        age: 23,
        maritalStatus: 'never_married',
        religion: 'Islam',
        aqeedah: 'Sunni',
        caste: 'Sheikh',
        education: 'BS',
        educationField: 'CS',
        occupation: 'Analyst',
        jobTitle: 'Analyst',
        hometown: 'Lahore',
        currentCity: 'Lahore',
        residenceArea: 'DHA',
        contactPerson: 'Self',
        contactPhone: '+92 300 4600099',
        representativeConsentCertified: true,
        internalNotes: 'Attempted customer injection',
      }, backendCustomerSession),
      /UNAUTHORIZED_INTERNAL_NOTES/
    );
    await assert.rejects(
      () => profileRepository.updateProfileDetails(profileUuid, { internalNotes: 'Customer tamper' }, backendCustomerSession),
      /UNAUTHORIZED/
    );

    // E. Fallback direct table update (when RPC missing in mock) maps patch.internal_notes accurately & clears empty notes to null
    simulateMissingUpdateRpc = true;
    const clearedFallback = await profileRepository.updateProfileDetails(
      'GLS-T46',
      { internalNotes: '   ' },
      backendStaffSession
    );
    assert.equal(clearedFallback.internalNotes, undefined);
    assert.equal(fallbackUpdates[0].internal_notes, null);
    assert.equal('notes' in fallbackUpdates[0], false);

    // F. Real authorization rejection from RPC must throw and never fall back
    simulateMissingUpdateRpc = false;
    simulateAuthErrorOnRpc = true;
    await assert.rejects(
      () => profileRepository.updateProfileDetails(profileUuid, { internalNotes: 'Should fail' }, backendStaffSession),
      /DATABASE_ERROR.*UNAUTHORIZED/
    );
  } finally {
    resetSupabaseClientForTesting();
    resetClientConfigForTesting();
    resetRepositoriesForTesting();
  }
});
