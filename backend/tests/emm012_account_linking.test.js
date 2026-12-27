/**
 * @file backend/tests/emm012_account_linking.test.js
 * @description Contract & security verification for Migration 00037 (EMM-012):
 *   - Strict 1:1 external_matchmaker_users table (no reuse of staff `matchmaker` role)
 *   - Explicit capability flags defaulting to FALSE
 *   - SHA-256 hashed single-use invitation tokens (cleared on activation)
 *   - Fail-closed auth_external_matchmaker_id & auth_is_active_external_partner helpers
 *   - provision_external_matchmaker_link requires approved_activation_pending
 *   - activate_external_matchmaker_account binds auth.uid() and locks row FOR UPDATE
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
  '00037_external_matchmaker_users_and_activation.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-012: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-012: enforces strict 1:1 link constraints and never inserts staff matchmaker role', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.external_matchmaker_users/i);
  assert.match(sql, /CONSTRAINT uq_emm_users_matchmaker_id UNIQUE \(external_matchmaker_id\)/);
  assert.match(sql, /CONSTRAINT uq_emm_users_auth_user_id UNIQUE \(auth_user_id\)/);
  assert.doesNotMatch(sql, /INSERT INTO public\.user_roles/i);
});

test('EMM-012: capability flags default FALSE and invitation tokens are SHA-256 hex only', () => {
  assert.match(sql, /can_submit_profiles BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(sql, /can_discover_profiles BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(sql, /can_request_matches BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(sql, /can_view_own_finance BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(sql, /chk_emm_users_token_hash_hex CHECK \(invitation_token_hash IS NULL OR invitation_token_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
});

test('EMM-012: default-deny RLS and SELECT-only authenticated grants', () => {
  assert.match(sql, /ALTER TABLE public\.external_matchmaker_users ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.external_matchmaker_users FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT SELECT ON TABLE public\.external_matchmaker_users TO authenticated;/);
  assert.doesNotMatch(sql, /GRANT\s+(?:ALL|INSERT|UPDATE|DELETE).*ON TABLE public\.external_matchmaker_users TO (?:PUBLIC|anon|authenticated)/i);
});

test('EMM-012: partner identity helpers check active link, active partner, and active account', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.auth_external_matchmaker_id\(\)/);
  assert.match(sql, /u\.status = 'active'/);
  assert.match(sql, /m\.status = 'active'/);
  assert.match(sql, /public\.auth_is_account_active\(auth\.uid\(\)\)/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.auth_external_matchmaker_id\(\) FROM PUBLIC, anon;/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.auth_is_active_external_partner\(\) FROM PUBLIC, anon;/);
});

test('EMM-012: provision requires approved_activation_pending and activate consumes single-use token bound to auth.uid()', () => {
  assert.match(sql, /IF v_app\.status <> 'approved_activation_pending' THEN/);
  assert.match(sql, /WHERE auth_user_id = v_uid\s*\n\s*AND invitation_token_hash = v_token_hash\s*\n\s*AND status = 'pending_activation'/);
  assert.match(sql, /invitation_token_hash = NULL/);
  assert.match(sql, /FOR UPDATE;/);
  assert.match(sql, /EMM_PARTNER_LINK_PROVISIONED/);
  assert.match(sql, /EMM_PARTNER_ACCOUNT_ACTIVATED/);
});
