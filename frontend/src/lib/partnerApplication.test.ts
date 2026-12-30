import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePartnerPhoneInput, validatePartnerApplication } from './partnerApplication';

test('Partner application: accepts valid submission with optional agency omitted', () => {
  const res = validatePartnerApplication({
    applicantName: 'Ayesha Khan',
    agencyName: '',
    phone: '+92 3005551234',
    city: 'Lahore',
    email: 'ayesha@example.invalid',
    experienceSummary: '5 years of local matchmaking experience.',
  });
  assert.equal(res.valid, true);
});

test('Partner application: enforces profile-matching field checks (name, phone, city, email, notes)', () => {
  // Digits in name rejected
  assert.equal(
    validatePartnerApplication({
      applicantName: 'Ayesha 123',
      phone: '+92 3005551234',
      city: 'Lahore',
      email: 'a@example.invalid',
    }).valid,
    false
  );
  // Two spaces in phone rejected
  assert.equal(
    validatePartnerApplication({
      applicantName: 'Ayesha Khan',
      phone: '+92 300 5551234',
      city: 'Lahore',
      email: 'a@example.invalid',
    }).valid,
    false
  );
  // Punctuation-only city rejected
  assert.equal(
    validatePartnerApplication({
      applicantName: 'Ayesha Khan',
      phone: '+92 3005551234',
      city: '---',
      email: 'a@example.invalid',
    }).valid,
    false
  );
  // Missing email rejected
  assert.equal(
    validatePartnerApplication({
      applicantName: 'Ayesha Khan',
      phone: '+92 3005551234',
      city: 'Lahore',
      email: '',
    }).valid,
    false
  );
  // Punctuation-only experience rejected
  assert.equal(
    validatePartnerApplication({
      applicantName: 'Ayesha Khan',
      phone: '+92 3005551234',
      city: 'Lahore',
      email: 'a@example.invalid',
      experienceSummary: '...',
    }).valid,
    false
  );
  // Phone sanitizer keeps optional leading + and single space only
  assert.equal(sanitizePartnerPhoneInput('+92 300 555-1234'), '+92 3005551234');
});
