/**
 * @file backend/tests/emm062_partner_finance_attribution.test.js
 * @description Contract & security verification for Migration 00049 (EMM-062):
 *   - Nullable agreement_id, external_match_request_id, and commission_milestone columns
 *   - Zero automatic commission inserts or triggers
 *   - get_my_partner_finance_summary requires view_own_finance capability & own partner scope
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
  '00049_partner_agreement_finance_attribution.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-062: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-062: adds agreement/request/milestone attribution without auto-commission triggers', () => {
  assert.match(sql, /ADD COLUMN IF NOT EXISTS agreement_id UUID NULL/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS external_match_request_id UUID NULL/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS commission_milestone VARCHAR\(80\) NULL/);
  assert.doesNotMatch(sql, /INSERT INTO public\.financial_transactions/i);
  assert.doesNotMatch(sql, /CREATE TRIGGER/i);
});

test('EMM-062: partner finance RPC is gated by view_own_finance capability and scoped to own partner', () => {
  assert.match(sql, /public\.auth_partner_has_capability\('view_own_finance'\)/);
  assert.match(sql, /WHERE a\.matchmaker_id = v_partner_id/);
  assert.match(sql, /WHERE t\.matchmaker_id IN \(v_partner_id::text, v_partner_code\)/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.get_my_partner_finance_summary\(\) FROM PUBLIC, anon;/
  );
});
