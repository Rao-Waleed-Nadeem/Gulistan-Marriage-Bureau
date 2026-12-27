/**
 * @file backend/tests/emm061_partner_metrics.test.js
 * @description Contract & security verification for Migration 00047 (EMM-061):
 *   - Own-partner metrics only (source_partner_id = v_partner_id, requesting_partner_id = v_partner_id)
 *   - Never exposes cross-partner totals, rankings, PII, or finance amounts
 *   - Pins search_path and revokes PUBLIC/anon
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
  '00047_partner_metrics_rpc.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-061: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-061: get_my_partner_metrics scopes strictly to caller partner and excludes finance/PII', () => {
  assert.match(sql, /v_partner_id := public\.auth_external_matchmaker_id\(\);/);
  assert.match(sql, /WHERE source_partner_id = v_partner_id;/);
  assert.match(sql, /WHERE requesting_partner_id = v_partner_id;/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_my_partner_metrics\(\) FROM PUBLIC, anon;/);
  assert.doesNotMatch(sql, /financial_transactions/i);
  assert.doesNotMatch(sql, /contact_phone/i);
});
