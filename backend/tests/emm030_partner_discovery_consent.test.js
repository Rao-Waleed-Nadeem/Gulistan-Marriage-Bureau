/**
 * @file backend/tests/emm030_partner_discovery_consent.test.js
 * @description Contract & security verification for Migration 00042 (EMM-030):
 *   - Extends chk_consent_type with `partner_discovery` while keeping all 4 existing types
 *   - has_active_partner_discovery_consent() checks latest certified_at row & defaults FALSE
 *   - record_partner_discovery_consent() is staff-only and uses real candidate_consents columns
 *   - Fixes submit_partner_profile() candidate_consents column names to match 00001/00005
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
  '00042_partner_discovery_consent_and_matrix.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-030: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-030: extends chk_consent_type with partner_discovery and preserves existing types', () => {
  for (const t of ['profile_intake', 'photo_storage', 'photo_disclosure', 'third_party_share', 'partner_discovery']) {
    assert.ok(sql.includes(`'${t}'`), `Missing consent type: ${t}`);
  }
});

test('EMM-030: has_active_partner_discovery_consent checks latest row and defaults FALSE', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.has_active_partner_discovery_consent\(/);
  assert.match(sql, /ORDER BY cc\.certified_at DESC, cc\.id DESC\s*\n\s*LIMIT 1/);
  assert.match(sql, /\), FALSE\);/);
  assert.match(sql, /cc\.is_granted = TRUE AND cc\.status = 'granted'/);
});

test('EMM-030: record_partner_discovery_consent is staff-only and uses real candidate_consents columns', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.record_partner_discovery_consent\(/);
  assert.match(sql, /IF NOT public\.auth_is_staff\(\) THEN/);
  assert.match(sql, /is_granted,/);
  assert.match(sql, /submitter_relationship,/);
  assert.match(sql, /submitter_name,/);
  assert.match(sql, /certified_at/);
  assert.match(sql, /EMM_DISCOVERY_CONSENT_UPDATED/);
});
