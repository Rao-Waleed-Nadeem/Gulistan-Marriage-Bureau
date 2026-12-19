/**
 * @file t054_monitoring_and_alerts.test.js
 * @description Tests for T-054 privacy-safe telemetry scrubbing, alert delivery,
 * fail-closed missing webhook guard, and live production health telemetry.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  sanitizeTelemetryPayload,
  dispatchAlert,
  runHealthTelemetry,
} from '../scripts/monitoring-check.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROD_ENV_PATH = join(__dirname, '..', '.env.production.local');

function loadProdEnv() {
  if (!existsSync(PROD_ENV_PATH)) return {};
  const out = {};
  for (const line of readFileSync(PROD_ENV_PATH, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const eqIdx = trimmed.indexOf('=');
    out[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

test('T-054: sanitizeTelemetryPayload strips PII, phone numbers, emails, signed URLs, secrets, and message bodies', () => {
  const dirty = {
    fullName: 'Sensitive Name',
    contact_phone: '+92 300 1234567',
    email: 'candidate@example.invalid',
    signed_url: 'https://abc.supabase.co/storage/v1/object/sign/candidate-photos/x.png?token=abc123',
    messageBody: 'Private family details',
    notes: 'Call +923001234567 or email test@example.invalid with https://abc.supabase.co/storage/v1/object/sign/candidate-photos/y.png?token=zzz',
    dbError: 'Failed postgresql://postgres.ref:supersecret@aws-0-eu.pooler.supabase.com:5432/postgres',
    safeMetric: { latencyMs: 24, status: 200 },
  };

  const clean = sanitizeTelemetryPayload(dirty);
  const serialized = JSON.stringify(clean);

  assert.equal(clean.fullName, '[REDACTED]');
  assert.equal(clean.contact_phone, '[REDACTED]');
  assert.equal(clean.signed_url, '[REDACTED]');
  assert.equal(clean.messageBody, '[REDACTED]');
  assert.equal(clean.safeMetric.latencyMs, 24);
  assert.ok(!serialized.includes('1234567'), 'Phone number must be scrubbed');
  assert.ok(!serialized.includes('candidate@example.invalid'), 'Email must be scrubbed');
  assert.ok(!serialized.includes('/object/sign/'), 'Signed URL must be scrubbed');
  assert.ok(!serialized.includes('supersecret'), 'Connection string secret must be scrubbed');
});

test('T-054: dispatchAlert supports github_email channel, fails closed when channel is none, and delivers sanitized payload to webhook server', async () => {
  const emailAlert = await dispatchAlert({
    severity: 'P1',
    title: 'Email Alert Test',
    summary: 'Triggered via GitHub/Vercel email notification channel',
    webhookUrl: '',
    alertChannel: 'github_email',
  });
  assert.equal(emailAlert.delivered, true);
  assert.equal(emailAlert.channel, 'github_email');

  const missing = await dispatchAlert({
    severity: 'P1',
    title: 'Test Alert',
    summary: 'No webhook',
    webhookUrl: '',
    alertChannel: 'none',
  });
  assert.equal(missing.delivered, false);
  assert.match(missing.reason, /MISSING_ALERT_WEBHOOK_URL/);

  const received = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      received.push(JSON.parse(body));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  try {
    const addr = server.address();
    const result = await dispatchAlert({
      severity: 'P0',
      title: 'RLS Policy Violation Alert',
      summary: 'Attempted scan from phone +923009998887',
      metadata: { signed_url: 'https://x.supabase.co/storage/v1/object/sign/candidate-photos/a.png?token=secret' },
      webhookUrl: `http://127.0.0.1:${addr.port}/alert`,
    });
    assert.equal(result.delivered, true);
    assert.equal(result.status, 200);
    assert.equal(received.length, 1);
    assert.ok(!JSON.stringify(received[0]).includes('9998887'));
    assert.equal(received[0].metadata.signed_url, '[REDACTED]');
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});

const prodEnv = loadProdEnv();
const hasProdCreds = Boolean(
  prodEnv.PRODUCTION_APP_URL &&
  prodEnv.PRODUCTION_DATABASE_URL &&
  prodEnv.PRODUCTION_SUPABASE_URL &&
  prodEnv.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY
);

test(
  'T-054 Live Production Telemetry: app HTTPS, 21/21 migrations, and private candidate-photos bucket healthy',
  { skip: !hasProdCreds ? 'Production env not configured locally' : false },
  async () => {
    const health = await runHealthTelemetry({
      appUrl: prodEnv.PRODUCTION_APP_URL,
      databaseUrl: prodEnv.PRODUCTION_DATABASE_URL,
      supabaseUrl: prodEnv.PRODUCTION_SUPABASE_URL,
      serviceRoleKey: prodEnv.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY,
    });

    assert.equal(health.healthy, true, `Unhealthy production telemetry: ${JSON.stringify(health)}`);
    assert.equal(health.checks.appHttps.status, 200);
    assert.equal(health.checks.database.migrationsApplied, 21);
    assert.equal(health.checks.storage.bucketPrivate, true);
  }
);
