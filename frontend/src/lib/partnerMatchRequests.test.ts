import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthSession } from './auth';
import {
  getMyPartnerMatchRequests,
  submitPartnerMatchRequest,
  validateMatchRequestInput,
  withdrawMyPartnerMatchRequest,
} from './partnerMatchRequests';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

const activeSession: AuthSession = {
  user: {
    id: UUID_A,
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

test('EMM-041: validateMatchRequestInput rejects invalid UUIDs, self-pairs, and oversized notes', () => {
  assert.equal(validateMatchRequestInput('bad', UUID_B).valid, false);
  assert.equal(validateMatchRequestInput(UUID_A, UUID_A).valid, false);
  assert.match(validateMatchRequestInput(UUID_A, UUID_A).error || '', /SELF_PAIR_NOT_ALLOWED/);
  assert.equal(validateMatchRequestInput(UUID_A, UUID_B, 'x'.repeat(1001)).valid, false);
  assert.equal(validateMatchRequestInput(UUID_A, UUID_B, 'Compatible education and city').valid, true);
});

test('EMM-041: RPC wrappers fail closed when unauthenticated', async () => {
  await assert.rejects(() => getMyPartnerMatchRequests(null), /UNAUTHENTICATED/);
  await assert.rejects(
    () => submitPartnerMatchRequest(null, { partnerOwnedProfileId: UUID_A, networkProfileId: UUID_B }),
    /UNAUTHENTICATED/
  );
  await assert.rejects(() => withdrawMyPartnerMatchRequest(null, UUID_A), /UNAUTHENTICATED/);
});

test('EMM-041: getMyPartnerMatchRequests returns empty safe list in demo mode', async () => {
  const rows = await getMyPartnerMatchRequests(activeSession);
  assert.deepEqual(rows, []);
});
