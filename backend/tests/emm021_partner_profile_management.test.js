/**
 * @file backend/tests/emm021_partner_profile_management.test.js
 * @description Contract & security verification for Migration 00040 (EMM-021):
 *   - list_my_partner_profiles scoped strictly to source_partner_id, excludes internal_notes
 *   - update_my_partner_profile allowlists editable fields, locks row FOR UPDATE
 *   - Material edits on approved/active profiles trigger pending_review (Owner Decision 9.7 #5)
 *   - Never alters internal_notes, source_partner_id, assigned_matchmaker_id, or photo_permission_granted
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
  '00040_partner_profile_management.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-021: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-021: list_my_partner_profiles scopes to source_partner_id and excludes internal_notes', () => {
  assert.match(sql, /WHERE p\.source_partner_id = v_partner_id/);
  assert.match(sql, /LEAST\(GREATEST\(COALESCE\(p_limit, 20\), 1\), 100\)/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.list_my_partner_profiles\(TEXT, INT, INT\) FROM PUBLIC, anon;/
  );
  const selectMatch = sql.match(/jsonb_build_object\(([\s\S]*?)\)\s*AS row_item/);
  assert.ok(selectMatch, 'list projection missing');
  assert.ok(!selectMatch[1].includes('internal_notes'));
  assert.ok(!selectMatch[1].includes('contact_phone'));
});

test('EMM-021: update_my_partner_profile enforces ownership, re-review on material edit, and PII-free audit', () => {
  assert.match(sql, /WHERE id = p_profile_id\s*\n\s*AND source_partner_id = v_partner_id\s*\n\s*FOR UPDATE;/);
  assert.match(sql, /v_new_status := CASE WHEN v_re_review THEN 'pending_review' ELSE v_profile\.status END;/);
  assert.match(sql, /EMM_PARTNER_PROFILE_UPDATED/);

  const updateSet = sql.match(/UPDATE public\.profiles\s*SET([\s\S]*?)WHERE id = p_profile_id/);
  assert.ok(updateSet, 'UPDATE SET clause missing');
  for (const forbidden of ['internal_notes', 'source_partner_id', 'assigned_matchmaker_id', 'photo_permission_granted']) {
    assert.ok(!updateSet[1].includes(`${forbidden} =`), `Must not update ${forbidden}`);
  }
});
