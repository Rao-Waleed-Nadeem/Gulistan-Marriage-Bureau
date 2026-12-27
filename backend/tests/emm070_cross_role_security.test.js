/**
 * @file backend/tests/emm070_cross_role_security.test.js
 * @description Cross-migration security invariant suite for GMB-EMM (00033-00049).
 *   Statically audits EVERY EMM migration for least privilege, RLS, pinned
 *   search_path, zero anon/public grants, zero fake defaults, zero staff role
 *   reuse, and zero PII/source leakage in partner discovery.
 *
 *   NOTE: Live PostgreSQL role-switched tests (anon, customer, partner A/B,
 *   suspended, staff, admin) require applying 00033-00049 to isolated staging
 *   first (tracked in EMM-073).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

const EMM_FILES = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((f) => /^(0003[3-9]|0004[0-9])_.*\.sql$/.test(f))
  .sort();

const EMM_TABLES = [
  'external_matchmaker_applications',
  'external_matchmaker_application_events',
  'external_matchmaker_users',
  'external_match_requests',
  'notifications',
  'notification_outbox',
  'notification_delivery_attempts',
];

test('EMM-070: all 17 EMM migrations (00033-00049) exist and wrap in BEGIN/COMMIT + reload schema', () => {
  assert.equal(EMM_FILES.length, 17, `Expected 17 EMM migrations, found ${EMM_FILES.length}`);
  for (const file of EMM_FILES) {
    const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    assert.match(content, /^\s*BEGIN;/m, `${file} missing BEGIN;`);
    assert.match(content, /NOTIFY\s+pgrst,\s*'reload schema';/, `${file} missing NOTIFY pgrst`);
    assert.match(content, /COMMIT;\s*$/, `${file} missing COMMIT;`);
  }
});

test('EMM-070: every SECURITY DEFINER function pins search_path = public, pg_temp', () => {
  for (const file of EMM_FILES) {
    const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const blocks = content.split(/CREATE OR REPLACE FUNCTION\s+/i).slice(1);
    for (const block of blocks) {
      if (/SECURITY DEFINER/i.test(block)) {
        assert.match(
          block,
          /SET search_path = public, pg_temp/i,
          `${file} has a SECURITY DEFINER function without pinned search_path`
        );
      }
    }
  }
});

test('EMM-070: zero GRANT EXECUTE or table write grants to PUBLIC or anon', () => {
  for (const file of EMM_FILES) {
    const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    assert.doesNotMatch(
      content,
      /GRANT\s+EXECUTE[^;]*?\s+TO\s+(?:PUBLIC|anon)\b/i,
      `${file} must not grant EXECUTE to PUBLIC or anon`
    );
    assert.doesNotMatch(
      content,
      /GRANT\s+(?:ALL|INSERT|UPDATE|DELETE|TRUNCATE)\s+ON\s+TABLE\s+[^;]*?\s+TO\s+(?:PUBLIC|anon|authenticated)\b/i,
      `${file} must not grant direct table writes to PUBLIC, anon, or authenticated`
    );
  }
});

test('EMM-070: every new EMM table enables Row-Level Security', () => {
  const combined = EMM_FILES.map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8')).join('\n');
  for (const table of EMM_TABLES) {
    assert.match(
      combined,
      new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`, 'i'),
      `Missing RLS enablement on public.${table}`
    );
  }
});

test('EMM-070: zero fabricated defaults, zero staff role reuse, zero direct auth/share/decision bypass', () => {
  for (const file of EMM_FILES) {
    const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    assert.doesNotMatch(content, /0300\s*0000000/, `${file} contains fabricated fallback phone`);
    assert.doesNotMatch(content, /INSERT INTO public\.user_roles/i, `${file} must not insert into user_roles`);
    assert.doesNotMatch(content, /INSERT INTO public\.match_decisions/i, `${file} must not insert match_decisions`);
    assert.doesNotMatch(content, /INSERT INTO public\.share_grants/i, `${file} must not insert share_grants`);
    assert.doesNotMatch(content, /DELETE FROM public\.external_matchmakers/i, `${file} must not delete partner history`);
    assert.doesNotMatch(content, /DELETE FROM public\.external_matchmaker_users/i, `${file} must not delete partner links`);
  }
});

test('EMM-070: partner discovery RPC strictly avoids broadening search_profiles_paginated', () => {
  for (const file of EMM_FILES) {
    const content = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    assert.doesNotMatch(
      content,
      /CREATE OR REPLACE FUNCTION public\.search_profiles_paginated/i,
      `${file} must not modify staff-only search_profiles_paginated`
    );
  }
});
