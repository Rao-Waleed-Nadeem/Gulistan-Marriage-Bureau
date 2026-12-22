import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifyCameraError,
  stopMediaStreamTracks,
  isVideoFrameReady,
} from './camera';
import {
  INITIAL_DISCLOSURE_DRAFT,
  stageDisclosureChange,
  cancelDisclosureChange,
  commitDisclosureChange,
} from './disclosureDraft';
import type { ProfileRecord } from '../types';

const here = dirname(fileURLToPath(import.meta.url));

test('GMB-UI-057 Issue B: vercel.json sets Permissions-Policy camera=(self) without broadening other permissions', () => {
  const vercelPath = join(here, '../../vercel.json');
  const vercelConfig = JSON.parse(readFileSync(vercelPath, 'utf8')) as {
    headers?: Array<{ headers?: Array<{ key: string; value: string }> }>;
  };

  const allHeaders = (vercelConfig.headers || []).flatMap((rule) => rule.headers || []);
  const permissionsPolicy = allHeaders.find((h) => h.key === 'Permissions-Policy');

  assert.ok(permissionsPolicy, 'Permissions-Policy header must exist in vercel.json');
  assert.match(permissionsPolicy!.value, /camera=\(self\)/);
  assert.doesNotMatch(permissionsPolicy!.value, /camera=\(\)/);
  assert.doesNotMatch(permissionsPolicy!.value, /camera=\*/);
  assert.match(permissionsPolicy!.value, /microphone=\(\)/);
  assert.match(permissionsPolicy!.value, /geolocation=\(\)/);
  assert.match(permissionsPolicy!.value, /payment=\(\)/);
});

test('GMB-UI-057 Issue B: classifyCameraError distinguishes denied, policy-blocked, missing device, busy, and overconstrained errors', () => {
  const denied = classifyCameraError({ name: 'NotAllowedError' });
  assert.equal(denied.code, 'PERMISSION_DENIED');
  assert.match(denied.messageEn, /site settings/i);

  const policy = classifyCameraError({ name: 'SecurityError', message: 'Permissions policy violation' });
  assert.equal(policy.code, 'POLICY_BLOCKED');

  const noDevice = classifyCameraError({ name: 'NotFoundError' });
  assert.equal(noDevice.code, 'NO_CAMERA_FOUND');

  const busy = classifyCameraError({ name: 'NotReadableError' });
  assert.equal(busy.code, 'CAMERA_BUSY');

  const overconstrained = classifyCameraError({ name: 'OverconstrainedError' });
  assert.equal(overconstrained.code, 'OVERCONSTRAINED');
});

test('GMB-UI-057 Issue B: stopMediaStreamTracks stops every track and isVideoFrameReady checks dimensions', () => {
  let stoppedCount = 0;
  const mockStream = {
    getTracks: () => [
      { stop: () => { stoppedCount++; } },
      { stop: () => { stoppedCount++; } },
    ],
  } as unknown as MediaStream;

  stopMediaStreamTracks(mockStream);
  assert.equal(stoppedCount, 2);

  assert.equal(isVideoFrameReady(null), false);
  assert.equal(isVideoFrameReady({ videoWidth: 0, videoHeight: 0, readyState: 0 }), false);
  assert.equal(isVideoFrameReady({ videoWidth: 640, videoHeight: 480, readyState: 4 }), true);
});

test('GMB-UI-057 Issue C: disclosure draft is transactional (stage, cancel, save once, guard double-submit, preserve on failure)', async () => {
  const sampleProfile = {
    id: 'GLS-507',
    monthlyIncomePKR: 250000,
    monthlyIncomeDisclosed: false,
  } as ProfileRecord;

  // 1. Staging does not call persistence
  let persistCalls = 0;
  const staged = stageDisclosureChange(sampleProfile.monthlyIncomeDisclosed, true);
  assert.equal(staged.pendingValue, true);
  assert.equal(persistCalls, 0);

  // 2. Cancel resets to initial state with zero writes
  const cancelled = cancelDisclosureChange();
  assert.deepEqual(cancelled, INITIAL_DISCLOSURE_DRAFT);
  assert.equal(persistCalls, 0);

  // 3. No-op staging (same as persisted value) stays idle
  const noop = stageDisclosureChange(false, false);
  assert.deepEqual(noop, INITIAL_DISCLOSURE_DRAFT);

  // 4. Duplicate submit while saving is blocked
  const inFlight = { pendingValue: true, isSaving: true, error: null };
  const blockedRes = await commitDisclosureChange(sampleProfile, inFlight, async () => {
    persistCalls++;
  });
  assert.equal(blockedRes.committed, false);
  assert.equal(persistCalls, 0);

  // 5. Failure keeps pending value open and exposes error for retry
  const failRes = await commitDisclosureChange(sampleProfile, staged, async () => {
    persistCalls++;
    throw new Error('Network error');
  });
  assert.equal(failRes.committed, false);
  assert.equal(failRes.nextState.pendingValue, true);
  assert.equal(failRes.nextState.isSaving, false);
  assert.equal(failRes.nextState.error, 'Network error');
  assert.equal(persistCalls, 1);

  // 6. Successful retry persists once and closes dialog
  const okRes = await commitDisclosureChange(sampleProfile, failRes.nextState, async () => {
    persistCalls++;
  });
  assert.equal(okRes.committed, true);
  assert.deepEqual(okRes.nextState, INITIAL_DISCLOSURE_DRAFT);
  assert.equal(persistCalls, 2);
});

test('GMB-UI-057 Issue D: ProfileDetailModal and ControlledSharingModal use portal, z-[100] above Navbar, and 100dvh flex scroll layout', () => {
  const detailSrc = readFileSync(join(here, '../components/ui/ProfileDetailModal.tsx'), 'utf8');
  const shareSrc = readFileSync(join(here, '../components/matching/ControlledSharingModal.tsx'), 'utf8');

  for (const src of [detailSrc, shareSrc]) {
    assert.match(src, /createPortal/);
    assert.match(src, /z-\[100\]/);
    assert.match(src, /100dvh/);
    assert.match(src, /overscroll-contain/);
    assert.match(src, /Escape/);
  }
});
