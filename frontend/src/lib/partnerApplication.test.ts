import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePartnerApplication } from './partnerApplication';

test('Option B: validatePartnerApplication accepts valid submission', () => {
  const res = validatePartnerApplication({
    applicantName: 'Ayesha Khan',
    agencyName: 'Khan Rishta Network',
    phone: '+92 300 5551234',
    city: 'Lahore',
    email: 'ayesha@example.invalid',
    experienceSummary: '5 years of local matchmaking experience.',
  });
  assert.equal(res.valid, true);
});

test('Option B: validatePartnerApplication rejects missing fields, bad phone, bad email, oversized summary', () => {
  assert.equal(
    validatePartnerApplication({ applicantName: '', agencyName: 'A', phone: '+92 300 5551234', city: 'Lahore' }).valid,
    false
  );
  assert.equal(
    validatePartnerApplication({ applicantName: 'A', agencyName: 'B', phone: '123', city: 'Lahore' }).valid,
    false
  );
  assert.equal(
    validatePartnerApplication({
      applicantName: 'A',
      agencyName: 'B',
      phone: '+92 300 5551234',
      city: 'Lahore',
    }).valid,
    false
  );
  assert.equal(
    validatePartnerApplication({
      applicantName: 'A',
      agencyName: 'B',
      phone: '+92 300 5551234',
      city: 'Lahore',
      email: 'not-an-email',
    }).valid,
    false
  );
  assert.equal(
    validatePartnerApplication({
      applicantName: 'A',
      agencyName: 'B',
      phone: '+92 300 5551234',
      city: 'Lahore',
      email: 'a@example.invalid',
      experienceSummary: 'x'.repeat(1001),
    }).valid,
    false
  );
});
