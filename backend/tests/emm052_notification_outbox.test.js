/**
 * @file backend/tests/emm052_notification_outbox.test.js
 * @description Contract & security verification for Migration 00036 (EMM-052):
 *   - Service-role-only notification_outbox and notification_delivery_attempts tables
 *   - Idempotency key uniqueness and bounded retry/backoff state machine
 *   - External channels blocked until owner approval (in_app only)
 *   - Enqueue & process RPCs revoked from PUBLIC, anon, and authenticated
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
  '00036_notification_outbox_and_delivery.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-052: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-052: outbox restricts channel to in_app and defines bounded attempts + idempotency', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.notification_outbox/i);
  assert.match(sql, /CONSTRAINT uq_notification_outbox_idempotency UNIQUE \(idempotency_key\)/);
  assert.match(sql, /CONSTRAINT chk_outbox_channel CHECK \(channel IN \('in_app'\)\)/);
  assert.match(sql, /CONSTRAINT chk_outbox_max_attempts CHECK \(max_attempts >= 1 AND max_attempts <= 10\)/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.notification_delivery_attempts/i);
});

test('EMM-052: both tables enforce default-deny RLS strictly for service_role', () => {
  assert.match(sql, /ALTER TABLE public\.notification_outbox ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /ALTER TABLE public\.notification_delivery_attempts ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.notification_outbox FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.notification_delivery_attempts FROM PUBLIC, anon, authenticated;/);
  assert.doesNotMatch(sql, /GRANT\s+.*ON TABLE public\.notification_outbox TO (?:PUBLIC|anon|authenticated)/i);
  assert.doesNotMatch(sql, /GRANT\s+.*ON TABLE public\.notification_delivery_attempts TO (?:PUBLIC|anon|authenticated)/i);
});

test('EMM-052: enqueue and process RPCs are service_role-only with bounded backoff and dead_letter', () => {
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.enqueue_notification_outbox\(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT\) FROM PUBLIC, anon, authenticated;/
  );
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.process_notification_outbox_item\(UUID\) FROM PUBLIC, anon, authenticated;/
  );
  assert.match(sql, /ON CONFLICT \(idempotency_key\) DO NOTHING/);
  assert.match(sql, /power\(2, v_next_attempts\)/);
  assert.match(sql, /'dead_letter'/);
  assert.match(sql, /FOR UPDATE;/);
});
