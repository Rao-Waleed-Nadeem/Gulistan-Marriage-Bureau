/**
 * @file backend/tests/emm043_match_case_integration.test.js
 * @description Contract & security verification for Migration 00046 (EMM-043):
 *   - Staff-only link_external_match_request_to_case RPC
 *   - Requires status='proceeding_to_evaluation' and locks row FOR UPDATE
 *   - Reuses existing public.get_or_create_match_case() (no parallel decision engine)
 *   - Never inserts match_decisions or share_grants
 *   - Idempotent if already linked & writes PII-free audit event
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
  '00046_link_match_request_to_match_case.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-043: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-043: link RPC enforces staff auth, proceeding_to_evaluation state, and row lock', () => {
  assert.match(sql, /IF NOT public\.auth_is_staff\(\) THEN/);
  assert.match(sql, /IF v_req\.status <> 'proceeding_to_evaluation' THEN/);
  assert.match(sql, /FOR UPDATE;/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.link_external_match_request_to_case\(UUID\) FROM PUBLIC, anon;/
  );
});

test('EMM-043: reuses get_or_create_match_case idempotently without auto-approving or sharing', () => {
  assert.match(sql, /public\.get_or_create_match_case\(/);
  assert.match(sql, /IF v_req\.linked_match_case_id IS NOT NULL THEN/);
  assert.doesNotMatch(sql, /INSERT INTO public\.match_decisions/i);
  assert.doesNotMatch(sql, /INSERT INTO public\.share_grants/i);
  assert.match(sql, /EMM_MATCH_REQUEST_LINKED_TO_CASE/);
});
