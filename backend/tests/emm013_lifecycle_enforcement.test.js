/**
 * @file backend/tests/emm013_lifecycle_enforcement.test.js
 * @description Contract & security verification for Migration 00038 (EMM-013):
 *   - auth_partner_has_capability() fail-closed helper checks link, partner, account & capability
 *   - manage_external_matchmaker_link_status() enforces suspend / revoke / reinstate transitions
 *   - Revocation clears capabilities & pending invitation tokens without deleting historical data
 *   - Reinstate allowed strictly from suspended (never from revoked)
 *   - Writes PII-free audit event and safe in-app notification
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIGRATION_PATH = path.join(
  __dirname,
  '..',
  'migrations',
  '00038_external_matchmaker_lifecycle_enforcement.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-013: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-013: auth_partner_has_capability fails closed on unknown capability and inactive state', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.auth_partner_has_capability\(/);
  assert.match(sql, /u\.status = 'active'/);
  assert.match(sql, /m\.status = 'active'/);
  assert.match(sql, /public\.auth_is_account_active\(auth\.uid\(\)\)/);
  assert.match(sql, /ELSE FALSE/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.auth_partner_has_capability\(TEXT\) FROM PUBLIC, anon;/);
});

test('EMM-013: manage_external_matchmaker_link_status enforces suspend/revoke/reinstate without deleting history', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.manage_external_matchmaker_link_status\(/);
  assert.match(sql, /FOR UPDATE;/);
  assert.doesNotMatch(sql, /DELETE FROM public\.external_matchmaker_users/i);
  assert.doesNotMatch(sql, /DELETE FROM public\.external_matchmakers/i);

  const reinstateBlock = sql.match(/WHEN 'reinstate' THEN([\s\S]*?)ELSE/);
  assert.ok(reinstateBlock, 'reinstate block missing');
  assert.match(reinstateBlock[1], /IF v_link\.status <> 'suspended' THEN/);

  assert.match(sql, /can_submit_profiles = CASE WHEN v_action = 'revoke' THEN FALSE/);
  assert.match(sql, /invitation_token_hash = CASE WHEN v_action = 'revoke' THEN NULL/);
  assert.match(sql, /EMM_PARTNER_LIFECYCLE_CHANGED/);
  assert.match(sql, /INSERT INTO public\.notifications/);
});
