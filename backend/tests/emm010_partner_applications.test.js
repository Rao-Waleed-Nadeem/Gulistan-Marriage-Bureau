/**
 * @file backend/tests/emm010_partner_applications.test.js
 * @description Contract & security verification for Migration 00033 (EMM-010):
 *   - external_matchmaker_applications table, constraints, indexes
 *   - external_matchmaker_application_events append-only audit table
 *   - Default-deny RLS & least-privilege grants (no direct writes for anon/authenticated)
 *   - submit_external_matchmaker_application RPC security, validation & duplicate flagging
 *   - Explicit separation of contact_verified vs identity_verified
 *   - No public signup, no auto-role assignment, no reuse of staff `matchmaker` role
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
  '00033_external_matchmaker_applications.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-010: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-010: defines external_matchmaker_applications with all 9 lifecycle states and default submitted', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.external_matchmaker_applications/i);
  assert.match(sql, /status VARCHAR\(40\) NOT NULL DEFAULT 'submitted'/);

  const expectedStates = [
    'submitted',
    'under_review',
    'more_information_required',
    'approved_activation_pending',
    'active',
    'suspended',
    'rejected',
    'revoked',
    'expired',
  ];

  for (const state of expectedStates) {
    assert.ok(sql.includes(`'${state}'`), `Missing lifecycle state: ${state}`);
  }

  // Must never default status to active or fabricate a phone number
  assert.doesNotMatch(sql, /status\s+VARCHAR.*DEFAULT\s+'active'/i);
  assert.doesNotMatch(sql, /0300\s*0000000/);
});

test('EMM-010: separates contact_verified from identity_verified and defaults to unverified', () => {
  assert.match(sql, /verification_status VARCHAR\(30\) NOT NULL DEFAULT 'unverified'/);
  assert.ok(sql.includes(`'unverified'`));
  assert.ok(sql.includes(`'contact_verified'`));
  assert.ok(sql.includes(`'identity_verified'`));
  assert.match(sql, /verification_method VARCHAR\(60\) NULL/);
  assert.match(sql, /verification_outcome VARCHAR\(120\) NULL/);
});

test('EMM-010: defines append-only external_matchmaker_application_events with FK cascade', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.external_matchmaker_application_events/i);
  assert.match(
    sql,
    /application_id UUID NOT NULL REFERENCES public\.external_matchmaker_applications\(id\) ON DELETE CASCADE/
  );
  assert.match(sql, /previous_status VARCHAR\(40\) NULL/);
  assert.match(sql, /new_status VARCHAR\(40\) NULL/);
  assert.match(sql, /actor_role VARCHAR\(40\) NOT NULL/);
});

test('EMM-010: enforces default-deny RLS and least-privilege grants on both tables', () => {
  assert.match(sql, /ALTER TABLE public\.external_matchmaker_applications ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /ALTER TABLE public\.external_matchmaker_application_events ENABLE ROW LEVEL SECURITY;/);

  assert.match(sql, /REVOKE ALL ON TABLE public\.external_matchmaker_applications FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.external_matchmaker_application_events FROM PUBLIC, anon, authenticated;/);

  // Authenticated role receives SELECT only (gated by staff policy), never INSERT/UPDATE/DELETE
  assert.match(sql, /GRANT SELECT ON TABLE public\.external_matchmaker_applications TO authenticated;/);
  assert.match(sql, /GRANT SELECT ON TABLE public\.external_matchmaker_application_events TO authenticated;/);
  assert.doesNotMatch(sql, /GRANT\s+(?:ALL|INSERT|UPDATE|DELETE).*ON TABLE public\.external_matchmaker_applications TO (?:PUBLIC|anon|authenticated)/i);
  assert.doesNotMatch(sql, /GRANT\s+(?:ALL|INSERT|UPDATE|DELETE).*ON TABLE public\.external_matchmaker_application_events TO (?:PUBLIC|anon|authenticated)/i);

  assert.match(sql, /USING \(public\.auth_is_staff\(\) AND public\.auth_is_account_active\(auth\.uid\(\)\)\)/);
});

test('EMM-010: submit_external_matchmaker_application RPC pins search_path, revokes anon, and prevents privileged parameter injection', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.submit_external_matchmaker_application\(/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = public, pg_temp/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.submit_external_matchmaker_application\(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT\) FROM PUBLIC, anon;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.submit_external_matchmaker_application\(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT\) TO authenticated, service_role;/
  );

  // Extract RPC parameter list and verify no privileged parameters exist
  const sigMatch = sql.match(
    /CREATE OR REPLACE FUNCTION public\.submit_external_matchmaker_application\(([\s\S]*?)\)\s*RETURNS JSONB/
  );
  assert.ok(sigMatch, 'RPC signature not found');
  const params = sigMatch[1];
  for (const forbidden of ['status', 'role', 'verification', 'reviewer', 'linked_matchmaker', 'duplicate']) {
    assert.ok(
      !params.toLowerCase().includes(forbidden),
      `RPC must not accept caller-supplied privileged parameter matching "${forbidden}"`
    );
  }
});

test('EMM-010: RPC flags duplicates internally without leaking duplicate_flag or internal notes', () => {
  assert.match(sql, /duplicate_flag/);
  assert.match(sql, /Flagged for staff review:/);
  assert.match(sql, /'submitted',\s*\n\s*'unverified'/);

  // Ensure return payload only emits safe fields
  const returnMatch = sql.match(/RETURN jsonb_build_object\(([\s\S]*?)\);/);
  assert.ok(returnMatch, 'RPC return object not found');
  const ret = returnMatch[1];
  assert.ok(ret.includes(`'id'`));
  assert.ok(ret.includes(`'reference_code'`));
  assert.ok(ret.includes(`'status'`));
  assert.ok(ret.includes(`'verification_status'`));
  assert.ok(ret.includes(`'submitted_at'`));
  assert.ok(!ret.includes('duplicate_flag'));
  assert.ok(!ret.includes('duplicate_note'));
  assert.ok(!ret.includes('internal_review_note'));
});
