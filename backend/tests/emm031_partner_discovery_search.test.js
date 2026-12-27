/**
 * @file backend/tests/emm031_partner_discovery_search.test.js
 * @description Contract & security verification for Migration 00043 (EMM-031):
 *   - Dedicated search_partner_discovery_profiles RPC (does not widen search_profiles_paginated)
 *   - Requires discover_profiles capability & active account
 *   - Query-time status='active', excludes own profiles, requires has_active_partner_discovery_consent
 *   - Neutral source label 'Gulistan Network Profile'; zero PII/photos/income/notes/source_partner_id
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
  '00043_partner_discovery_search_rpc.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-031: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-031: search_partner_discovery_profiles enforces capability, consent, exclusion of own profiles, and bounds', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.search_partner_discovery_profiles\(/);
  assert.match(sql, /public\.auth_partner_has_capability\('discover_profiles'\)/);
  assert.match(sql, /p\.status = 'active'/);
  assert.match(sql, /p\.source_partner_id IS NULL OR p\.source_partner_id <> v_partner_id/);
  assert.match(sql, /public\.has_active_partner_discovery_consent\(p\.id\)/);
  assert.match(sql, /LEAST\(GREATEST\(COALESCE\(p_limit, 20\), 1\), 50\)/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.search_partner_discovery_profiles\(TEXT, TEXT, INT, INT, TEXT, TEXT, INT, INT\) FROM PUBLIC, anon;/
  );
});

test('EMM-031: projection contains allowlisted fields only and masks source identity', () => {
  const projMatch = sql.match(/jsonb_build_object\(([\s\S]*?)\)\s*AS row_item/);
  assert.ok(projMatch, 'row projection missing');
  const proj = projMatch[1];

  assert.ok(proj.includes(`'Gulistan Network Profile'`));
  for (const forbidden of [
    'full_name',
    'display_name',
    'contact_person',
    'contact_phone',
    'contact_email',
    'residence_area',
    'monthly_income_pkr',
    'photo_storage_path',
    'internal_notes',
    'source_partner_id',
    'submitted_by_partner_user_id',
  ]) {
    assert.ok(!proj.includes(forbidden), `Discovery projection must not expose ${forbidden}`);
  }
});
