/**
 * @file backend/tests/emm022_partner_profile_review.test.js
 * @description Contract & security verification for Migration 00041 (EMM-022):
 *   - Staff-only review_partner_profile RPC with FOR UPDATE lock
 *   - Explicit state-machine transitions across approve/activate/reject/deactivate/return_to_review
 *   - Never grants partner_discovery or third_party_share consent automatically
 *   - Writes PII-free audit event and safe partner notification (no internal_note leakage)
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
  '00041_partner_profile_review.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-022: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-022: review_partner_profile enforces staff auth, row lock, and pins search_path', () => {
  assert.match(sql, /IF NOT public\.auth_is_staff\(\) THEN/);
  assert.match(sql, /SET search_path = public, pg_temp/);
  assert.match(sql, /AND source_partner_id IS NOT NULL\s*\n\s*FOR UPDATE;/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.review_partner_profile\(UUID, TEXT, TEXT, TEXT\) FROM PUBLIC, anon;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.review_partner_profile\(UUID, TEXT, TEXT, TEXT\) TO authenticated, service_role;/
  );
});

test('EMM-022: defines all review transitions without granting implicit discovery consent or leaking internal_note', () => {
  for (const action of ['approve', 'activate', 'reject', 'deactivate', 'return_to_review']) {
    assert.ok(sql.includes(`WHEN '${action}' THEN`), `Missing action: ${action}`);
  }
  assert.doesNotMatch(sql, /INSERT INTO public\.candidate_consents/i);
  assert.match(sql, /EMM_PARTNER_PROFILE_REVIEWED/);

  const notifInsert = sql.match(/INSERT INTO public\.notifications\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)/);
  assert.ok(notifInsert, 'notification insert missing');
  assert.ok(!notifInsert[2].includes('v_internal_note'), 'notification must not leak internal_note');
});
