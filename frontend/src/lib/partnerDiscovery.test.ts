import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthSession } from './auth';
import {
  clampDiscoveryLimit,
  sanitizeDiscoveryItem,
  searchPartnerDiscoveryProfiles,
} from './partnerDiscovery';

const activeSession: AuthSession = {
  user: {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'partner@example.invalid',
    displayName: 'Partner User',
    role: 'customer',
    preferredLanguage: 'en',
  },
  role: 'customer',
  token: 'synthetic-token',
  expiresAt: Date.now() + 60_000,
  isAuthenticated: true,
};

test('EMM-032: clampDiscoveryLimit enforces [1, 50] with default 20', () => {
  assert.equal(clampDiscoveryLimit(undefined), 20);
  assert.equal(clampDiscoveryLimit(0), 1);
  assert.equal(clampDiscoveryLimit(200), 50);
  assert.equal(clampDiscoveryLimit(12), 12);
});

test('EMM-032: sanitizeDiscoveryItem strips any unexpected PII or source identity keys', () => {
  const sanitized = sanitizeDiscoveryItem({
    id: 'p-1',
    reference_code: 'GLS-1001',
    gender: 'female',
    age: 26,
    marital_status: 'never_married',
    current_city: 'Lahore',
    education_level: 'Masters',
    occupation: 'Engineer',
    // Attempted leaks that must be stripped
    ...({
      full_name: 'Secret Name',
      contact_phone: '+92 300 1234567',
      monthly_income_pkr: 250000,
      source_partner_id: 'partner-b-uuid',
      photo_storage_path: 'private/path.jpg',
    } as Record<string, unknown>),
  });

  assert.equal(sanitized.sourceLabel, 'Gulistan Network Profile');
  assert.equal('full_name' in sanitized, false);
  assert.equal('contact_phone' in sanitized, false);
  assert.equal('monthly_income_pkr' in sanitized, false);
  assert.equal('source_partner_id' in sanitized, false);
  assert.equal('photo_storage_path' in sanitized, false);
});

test('EMM-032: searchPartnerDiscoveryProfiles fails closed when unauthenticated', async () => {
  await assert.rejects(() => searchPartnerDiscoveryProfiles(null), /UNAUTHENTICATED/);
});

test('EMM-032: returns empty safe page in demo mode', async () => {
  const page = await searchPartnerDiscoveryProfiles(activeSession, { limit: 10 });
  assert.deepEqual(page, {
    items: [],
    totalCount: 0,
    limit: 10,
    offset: 0,
    hasMore: false,
  });
});
