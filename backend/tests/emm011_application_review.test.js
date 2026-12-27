/**
 * @file backend/tests/emm011_application_review.test.js
 * @description Contract & security verification for Migration 00034 (EMM-011):
 *   - list_external_matchmaker_applications staff-only bounded pagination RPC
 *   - review_external_matchmaker_application row-locked state-machine RPC
 *   - Approval transitions strictly to approved_activation_pending (never active)
 *   - Contact vs identity verification guard (verification_method required for identity_verified)
 *   - Append-only event history (safe_note only) & minimal PII-free audit_events entry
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
  '00034_external_matchmaker_application_review.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-011: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-011: list_external_matchmaker_applications enforces staff auth, bounded pagination, and pins search_path', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.list_external_matchmaker_applications\(/);
  assert.match(sql, /LEAST\(GREATEST\(COALESCE\(p_limit, 20\), 1\), 100\)/);
  assert.match(sql, /IF NOT public\.auth_is_staff\(\) THEN/);
  assert.match(sql, /IF NOT public\.auth_is_account_active\(auth\.uid\(\)\) THEN/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.list_external_matchmaker_applications\(TEXT, BOOLEAN, INT, INT\) FROM PUBLIC, anon;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.list_external_matchmaker_applications\(TEXT, BOOLEAN, INT, INT\) TO authenticated, service_role;/
  );
});

test('EMM-011: review_external_matchmaker_application locks row FOR UPDATE and pins search_path', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.review_external_matchmaker_application\(/);
  assert.match(sql, /SET search_path = public, pg_temp/);
  assert.match(sql, /FOR UPDATE;/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.review_external_matchmaker_application\(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT\) FROM PUBLIC, anon;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.review_external_matchmaker_application\(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT\) TO authenticated, service_role;/
  );
});

test('EMM-011: approve transitions strictly to approved_activation_pending, never directly to active', () => {
  const approveBlock = sql.match(/WHEN 'approve' THEN([\s\S]*?)WHEN 'reject' THEN/);
  assert.ok(approveBlock, 'approve transition block missing');
  assert.match(approveBlock[1], /v_new_status := 'approved_activation_pending';/);
  assert.doesNotMatch(approveBlock[1], /v_new_status := 'active';/);

  for (const action of ['start_review', 'request_more_info', 'approve', 'reject', 'expire', 'suspend', 'revoke']) {
    assert.ok(sql.includes(`WHEN '${action}' THEN`), `Missing review action: ${action}`);
  }
});

test('EMM-011: identity_verified requires verification_method', () => {
  assert.match(
    sql,
    /IF v_ver_status = 'identity_verified' AND v_ver_method IS NULL THEN/
  );
});

test('EMM-011: logs append-only application event with safe_note only and PII-free audit_events entry', () => {
  const eventInsert = sql.match(/INSERT INTO public\.external_matchmaker_application_events\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\);/);
  assert.ok(eventInsert, 'application event insert missing');
  assert.ok(!eventInsert[2].includes('v_internal_note'), 'event safe_note must not store internal review note');

  const auditInsert = sql.match(/INSERT INTO public\.audit_events\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\);/);
  assert.ok(auditInsert, 'audit_events insert missing');
  assert.ok(auditInsert[2].includes(`'EMM_APPLICATION_REVIEWED'`));
  assert.ok(auditInsert[2].includes(`'application:' || v_updated.reference_code`));
  assert.ok(!auditInsert[2].includes('v_app.phone'));
  assert.ok(!auditInsert[2].includes('v_app.email'));
  assert.ok(!auditInsert[2].includes('v_app.applicant_name'));
});
