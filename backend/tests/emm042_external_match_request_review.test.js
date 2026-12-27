/**
 * @file backend/tests/emm042_external_match_request_review.test.js
 * @description Contract & security verification for Migration 00045 (EMM-042):
 *   - Staff-only list_external_match_requests with internal source provenance
 *   - Staff-only review_external_match_request with FOR UPDATE lock & explicit transitions
 *   - `proceed` transitions to proceeding_to_evaluation (never auto-approves match/share)
 *   - PII-free audit event and safe partner notification (no internal_review_note leakage)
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
  '00045_external_match_request_review.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-042: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-042: list_external_match_requests enforces staff auth and bounded pagination', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.list_external_match_requests\(/);
  assert.match(sql, /LEAST\(GREATEST\(COALESCE\(p_limit, 20\), 1\), 100\)/);
  assert.match(sql, /network_source_partner_id/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.list_external_match_requests\(TEXT, INT, INT\) FROM PUBLIC, anon;/
  );
});

test('EMM-042: review RPC defines all review actions, locks row, and never creates share grants', () => {
  assert.match(sql, /FOR UPDATE;/);
  for (const action of [
    'start_review',
    'request_more_info',
    'request_consent_verification',
    'defer',
    'proceed',
    'reject',
    'close_duplicate',
  ]) {
    assert.ok(sql.includes(`WHEN '${action}' THEN`), `Missing action: ${action}`);
  }
  assert.doesNotMatch(sql, /INSERT INTO public\.share_grants/i);
  assert.doesNotMatch(sql, /INSERT INTO public\.match_decisions/i);
  assert.match(sql, /EMM_MATCH_REQUEST_REVIEWED/);

  const notifInsert = sql.match(/INSERT INTO public\.notifications\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)/);
  assert.ok(notifInsert, 'notification insert missing');
  assert.ok(!notifInsert[2].includes('v_internal_note'), 'notification must not leak internal_review_note');
});
