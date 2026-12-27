import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthSession } from './auth';
import {
  clampNotificationLimit,
  isCanonicalNotificationId,
  listMyNotifications,
  markNotificationRead,
  resolveNotificationRoute,
} from './notifications';

const staffSession: AuthSession = {
  user: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'staff@example.invalid',
    displayName: 'Staff User',
    role: 'nadeem',
    preferredLanguage: 'en',
  },
  role: 'nadeem',
  token: 'synthetic-token',
  expiresAt: Date.now() + 60_000,
  isAuthenticated: true,
};

const expiredSession: AuthSession = {
  ...staffSession,
  expiresAt: Date.now() - 1_000,
};

test('EMM-051: clampNotificationLimit enforces [1, 100] with default 20', () => {
  assert.equal(clampNotificationLimit(undefined), 20);
  assert.equal(clampNotificationLimit(0), 1);
  assert.equal(clampNotificationLimit(-10), 1);
  assert.equal(clampNotificationLimit(500), 100);
  assert.equal(clampNotificationLimit(15), 15);
});

test('EMM-051: isCanonicalNotificationId validates UUID format strictly', () => {
  assert.equal(isCanonicalNotificationId('11111111-1111-4111-8111-111111111111'), true);
  assert.equal(isCanonicalNotificationId('not-a-uuid'), false);
  assert.equal(isCanonicalNotificationId(''), false);
});

test('EMM-051: resolveNotificationRoute enforces role-checked allowlist and blocks unknown targets', () => {
  assert.deepEqual(
    resolveNotificationRoute(
      { resourceType: 'emm_application', resourceId: 'APP-20261227-ABCD1234' },
      'nadeem'
    ),
    { section: 'emm_applications', resourceId: 'APP-20261227-ABCD1234' }
  );

  assert.equal(
    resolveNotificationRoute(
      { resourceType: 'emm_application', resourceId: 'APP-20261227-ABCD1234' },
      'customer'
    ),
    null
  );

  assert.deepEqual(
    resolveNotificationRoute(
      { resourceType: 'customer_profile', resourceId: 'GLS-1001' },
      'customer'
    ),
    { section: 'customer_portal', resourceId: 'GLS-1001' }
  );

  assert.equal(
    resolveNotificationRoute(
      { resourceType: 'https://evil.example/phish', resourceId: 'x' },
      'admin'
    ),
    null
  );
});

test('EMM-051: listMyNotifications and markNotificationRead fail closed without active session', async () => {
  await assert.rejects(() => listMyNotifications(null), /UNAUTHENTICATED/);
  await assert.rejects(() => listMyNotifications(expiredSession), /UNAUTHENTICATED/);
  await assert.rejects(
    () => markNotificationRead(null, '11111111-1111-4111-8111-111111111111'),
    /UNAUTHENTICATED/
  );
  await assert.rejects(
    () => markNotificationRead(expiredSession, '11111111-1111-4111-8111-111111111111'),
    /UNAUTHENTICATED/
  );
});

test('EMM-051: markNotificationRead rejects non-UUID notification IDs', async () => {
  await assert.rejects(() => markNotificationRead(staffSession, 'bad-id'), /INVALID_INPUT/);
});

test('EMM-051: listMyNotifications returns empty safe page in demo mode', async () => {
  const page = await listMyNotifications(staffSession, { limit: 10, offset: 0 });
  assert.deepEqual(page, {
    items: [],
    totalCount: 0,
    unreadCount: 0,
    limit: 10,
    offset: 0,
    hasMore: false,
  });
});
