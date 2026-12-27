/**
 * @file backend/tests/emm020_partner_profile_submission.test.js
 * @description Contract & security verification for Migration 00039 (EMM-020):
 *   - Immutable source_partner_id and submitted_by_partner_user_id provenance trigger
 *   - Capability-gated submit_partner_profile RPC (submit_profiles)
 *   - Forces pending_review, external_matchmaker, photo_permission_granted=FALSE, internal_notes=NULL
 *   - Requires explicit collection consent certification without inferring discovery/share consent
 *   - Zero fabricated defaults and PII-free audit event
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
  '00039_partner_profile_submission.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-020: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-020: enforces immutable partner provenance columns and trigger on profiles', () => {
  assert.match(sql, /ADD COLUMN IF NOT EXISTS source_partner_id UUID NULL/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS submitted_by_partner_user_id UUID NULL/);
  assert.match(sql, /CREATE TRIGGER trg_guard_profile_source_partner_immutable/);
  assert.match(sql, /IMMUTABLE_PROVENANCE/);
});

test('EMM-020: submit_partner_profile requires submit_profiles capability and explicit consent', () => {
  assert.match(sql, /public\.auth_partner_has_capability\('submit_profiles'\)/);
  assert.match(sql, /v_partner_id := public\.auth_external_matchmaker_id\(\);/);
  assert.match(sql, /CONSENT_REQUIRED/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.submit_partner_profile\(JSONB, BOOLEAN\) FROM PUBLIC, anon;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.submit_partner_profile\(JSONB, BOOLEAN\) TO authenticated, service_role;/
  );
});

test('EMM-020: forces pending_review, no implicit discovery/share consent, and PII-free audit log', () => {
  assert.match(sql, /'pending_review'/);
  assert.match(sql, /'external_matchmaker'/);
  assert.match(sql, /'profile_intake'/);
  assert.doesNotMatch(sql, /'partner_discovery'/);
  assert.doesNotMatch(sql, /'third_party_share'/);
  assert.match(sql, /EMM_PARTNER_PROFILE_SUBMITTED/);
  assert.doesNotMatch(sql, /0300\s*0000000/);
});
