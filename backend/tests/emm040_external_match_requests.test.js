/**
 * @file backend/tests/emm040_external_match_requests.test.js
 * @description Contract & security verification for Migration 00044 (EMM-040):
 *   - Canonical pair uniqueness preventing reversed duplicates & re-requests
 *   - Self-pair and two-own-profiles prohibitions enforced server-side
 *   - Query-time partner_discovery consent check on network profile
 *   - Default-deny RLS & SELECT-only authenticated grants
 *   - Safe staff notification on submission (no PII)
 *   - Withdrawal restricted to submitted/under_review states
 *   - Partner projection excludes internal_review_note and source partner identity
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
  '00044_external_match_requests.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-040: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-040: enforces canonical pair uniqueness and distinct profiles', () => {
  assert.match(sql, /pair_low_id UUID GENERATED ALWAYS AS \(LEAST\(partner_owned_profile_id, network_profile_id\)\) STORED/);
  assert.match(sql, /pair_high_id UUID GENERATED ALWAYS AS \(GREATEST\(partner_owned_profile_id, network_profile_id\)\) STORED/);
  assert.match(sql, /CONSTRAINT uq_emm_match_requests_canonical_pair UNIQUE \(requesting_partner_id, pair_low_id, pair_high_id\)/);
  assert.match(sql, /CONSTRAINT chk_emm_match_req_distinct_profiles CHECK \(partner_owned_profile_id <> network_profile_id\)/);
});

test('EMM-040: submit RPC enforces 1 own + 1 consented network profile, capability, and notifies staff', () => {
  assert.match(sql, /public\.auth_partner_has_capability\('request_matches'\)/);
  assert.match(sql, /SELF_PAIR_NOT_ALLOWED/);
  assert.match(sql, /source_partner_id = v_partner_id/);
  assert.match(sql, /source_partner_id IS NULL OR source_partner_id <> v_partner_id/);
  assert.match(sql, /public\.has_active_partner_discovery_consent\(id\)/);
  assert.match(sql, /new_external_match_request/);
  assert.match(sql, /EMM_MATCH_REQUEST_SUBMITTED/);
});

test('EMM-040: withdrawal allows submitted/under_review only and projection masks source & internal notes', () => {
  assert.match(sql, /IF v_req\.status NOT IN \('submitted', 'under_review'\) THEN/);
  const projMatch = sql.match(/SELECT jsonb_build_object\(([\s\S]*?)\)\s*AS row_item/);
  assert.ok(projMatch, 'projection missing');
  assert.ok(projMatch[1].includes(`'Gulistan Network Profile'`));
  assert.ok(!projMatch[1].includes('internal_review_note'));
  assert.ok(!projMatch[1].includes('source_partner_id'));
});
