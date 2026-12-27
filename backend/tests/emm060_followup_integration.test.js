/**
 * @file backend/tests/emm060_followup_integration.test.js
 * @description Contract & security verification for Migration 00048 (EMM-060):
 *   - Nullable FK external_match_request_id on crm_follow_ups
 *   - Staff-only create_match_request_follow_up RPC requiring real partner phone (no fallback)
 *   - Writes PII-free audit event and safe reminder notification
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
  '00048_match_request_followup_link.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-060: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-060: links crm_follow_ups to external_match_requests and enforces staff auth with no fake phone', () => {
  assert.match(sql, /ADD COLUMN IF NOT EXISTS external_match_request_id UUID NULL/);
  assert.match(sql, /IF NOT public\.auth_is_staff\(\) THEN/);
  assert.match(sql, /PARTNER_CONTACT_MISSING/);
  assert.doesNotMatch(sql, /0300\s*0000000/);
  assert.match(sql, /EMM_MATCH_REQUEST_FOLLOWUP_CREATED/);
  assert.match(sql, /match_request_followup_scheduled/);
});
