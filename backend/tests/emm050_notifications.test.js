/**
 * @file backend/tests/emm050_notifications.test.js
 * @description Contract & security verification for Migration 00035 (EMM-050):
 *   - Durable public.notifications table with unique idempotency_key
 *   - Default-deny RLS & SELECT-only grant for authenticated (recipient-scoped)
 *   - create_notification restricted strictly to service_role with ON CONFLICT DO NOTHING
 *   - list_my_notifications bounded pagination [1, 100] scoped to auth.uid()
 *   - mark_notification_read scoped to auth.uid() without leaking other users' IDs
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
  '00035_notifications_inbox_and_rls.sql'
);

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

test('EMM-050: migration wraps DDL in BEGIN/COMMIT and reloads PostgREST schema', () => {
  assert.match(sql, /^\s*BEGIN;/m);
  assert.match(sql, /NOTIFY\s+pgrst,\s*'reload schema';/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('EMM-050: defines durable notifications table with unique idempotency_key and indexes', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.notifications/i);
  assert.match(sql, /CONSTRAINT uq_notifications_idempotency_key UNIQUE \(idempotency_key\)/);
  assert.match(sql, /idx_notifications_recipient_created/);
  assert.match(sql, /idx_notifications_recipient_unread/);
});

test('EMM-050: enforces recipient-scoped RLS and denies direct writes for anon/authenticated', () => {
  assert.match(sql, /ALTER TABLE public\.notifications ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.notifications FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT SELECT ON TABLE public\.notifications TO authenticated;/);
  assert.doesNotMatch(sql, /GRANT\s+(?:ALL|INSERT|UPDATE|DELETE).*ON TABLE public\.notifications TO (?:PUBLIC|anon|authenticated)/i);
  assert.match(sql, /recipient_user_id = auth\.uid\(\)/);
  assert.match(sql, /public\.auth_is_account_active\(auth\.uid\(\)\)/);
});

test('EMM-050: create_notification is service_role-only and idempotent', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_notification\(/);
  assert.match(sql, /IF auth\.role\(\) <> 'service_role' THEN/);
  assert.match(sql, /ON CONFLICT \(idempotency_key\) DO NOTHING/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.create_notification\(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT\) FROM PUBLIC, anon, authenticated;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.create_notification\(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT\) TO service_role;/
  );
});

test('EMM-050: list_my_notifications is recipient-scoped with bounded pagination [1, 100]', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.list_my_notifications\(/);
  assert.match(sql, /LEAST\(GREATEST\(COALESCE\(p_limit, 20\), 1\), 100\)/);
  assert.match(sql, /WHERE n\.recipient_user_id = v_uid/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.list_my_notifications\(BOOLEAN, INT, INT\) FROM PUBLIC, anon;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.list_my_notifications\(BOOLEAN, INT, INT\) TO authenticated, service_role;/
  );
});

test('EMM-050: mark_notification_read scopes update to auth.uid() and avoids cross-user leakage', () => {
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.mark_notification_read\(/);
  assert.match(sql, /WHERE id = p_notification_id\s*\n\s*AND recipient_user_id = v_uid/);
  assert.match(sql, /RAISE EXCEPTION 'NOT_FOUND: Notification not found\.'/);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.mark_notification_read\(UUID\) FROM PUBLIC, anon;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.mark_notification_read\(UUID\) TO authenticated, service_role;/
  );
});
