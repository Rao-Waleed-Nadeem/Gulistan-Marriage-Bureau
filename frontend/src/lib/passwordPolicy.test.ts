import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePasswordStrength } from './passwordPolicy';

test('PasswordPolicy: accepts strong password meeting all rules', () => {
  const res = evaluatePasswordStrength('Gulistan#2026');
  assert.equal(res.valid, true);
  assert.equal(res.minLength, true);
  assert.equal(res.hasLower, true);
  assert.equal(res.hasUpper, true);
  assert.equal(res.hasNumber, true);
  assert.equal(res.hasSpecial, true);
});

test('PasswordPolicy: rejects weak passwords missing any requirement', () => {
  assert.equal(evaluatePasswordStrength('Short#1a').valid, false); // < 10 chars
  assert.equal(evaluatePasswordStrength('alllower#1234').valid, false); // no uppercase
  assert.equal(evaluatePasswordStrength('ALLUPPER#1234').valid, false); // no lowercase
  assert.equal(evaluatePasswordStrength('NoNumbers#Here').valid, false); // no digit
  assert.equal(evaluatePasswordStrength('NoSpecial12345').valid, false); // no special char
});
