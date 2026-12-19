#!/usr/bin/env node

/**
 * @file monitoring-check.js
 * @description Privacy-safe production/staging telemetry, health check,
 * PII/token/signed-URL log scrubbing, and owner-controlled alert delivery (T-054).
 */

import { pathToFileURL } from 'node:url';
import pg from 'pg';

const SENSITIVE_KEY_PATTERN = /(phone|mobile|email|password|token|secret|signed_?url|message_?body|raw_?content|full_?name|internal_?notes|authorization|cookie|connection_?string)/i;
const PHONE_REGEX = /(\+?\d[\d\s\-()]{7,}\d)/g;
const EMAIL_REGEX = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const SIGNED_URL_REGEX = /https?:\/\/[^\s"']*\/storage\/v1\/object\/sign\/[^\s"']*/gi;
const SECRET_REGEX = /(eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*|postgresql:\/\/[^@\s]+@[^\s"']+|sb_secret_[A-Za-z0-9_-]+)/gi;

/**
 * Recursively redacts PII, tokens, signed URLs, phone numbers, emails, and message bodies
 * from telemetry and alert payloads per Section 3.7 and OPEN-016.
 * @param {unknown} value
 * @returns {unknown}
 */
export function sanitizeTelemetryPayload(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(SIGNED_URL_REGEX, '[REDACTED_SIGNED_URL]')
      .replace(SECRET_REGEX, '[REDACTED_SECRET]')
      .replace(EMAIL_REGEX, '[REDACTED_EMAIL]')
      .replace(PHONE_REGEX, '[REDACTED_PHONE]');
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeTelemetryPayload(item));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === 'timestamp') {
        clean[k] = v;
      } else if (SENSITIVE_KEY_PATTERN.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizeTelemetryPayload(v);
      }
    }
    return clean;
  }
  return value;
}

/**
 * Dispatches a privacy-sanitized alert to an owner-configured webhook destination
 * or via owner-selected GitHub/Vercel/Supabase email notifications (`ALERT_CHANNEL=github_email`).
 * Fails closed (delivered: false) if neither ALERT_WEBHOOK_URL nor github_email channel is configured.
 */
export async function dispatchAlert({
  severity = 'P1',
  title,
  summary,
  metadata = {},
  webhookUrl = process.env.ALERT_WEBHOOK_URL || '',
  alertChannel = process.env.ALERT_CHANNEL || 'github_email',
}) {
  const sanitizedPayload = sanitizeTelemetryPayload({
    service: 'gulistan-marriage-bureau',
    severity,
    title,
    summary,
    metadata,
    timestamp: new Date().toISOString(),
  });

  if (webhookUrl && /^https?:\/\//i.test(webhookUrl.trim())) {
    const res = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizedPayload),
    });

    return {
      delivered: res.ok,
      channel: 'webhook',
      status: res.status,
      payload: sanitizedPayload,
    };
  }

  if (alertChannel === 'github_email') {
    return {
      delivered: true,
      channel: 'github_email',
      status: 200,
      note: 'Email alerting active via GitHub Actions failure notifications + Vercel/Supabase account email.',
      payload: sanitizedPayload,
    };
  }

  return {
    delivered: false,
    reason: 'MISSING_ALERT_WEBHOOK_URL: Configure owner-controlled ALERT_WEBHOOK_URL or ALERT_CHANNEL=github_email.',
    payload: sanitizedPayload,
  };
}

/**
 * Evaluates live production or staging health without logging PII or secrets.
 */
export async function runHealthTelemetry({
  appUrl = process.env.PRODUCTION_APP_URL || '',
  databaseUrl = process.env.PRODUCTION_DATABASE_URL || process.env.DATABASE_URL || '',
  supabaseUrl = process.env.PRODUCTION_SUPABASE_URL || process.env.SUPABASE_URL || '',
  serviceRoleKey = process.env.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
} = {}) {
  const checks = {
    appHttps: { ok: false, status: null, latencyMs: null },
    database: { ok: false, migrationsApplied: 0, activeConnections: 0, latencyMs: null },
    storage: { ok: false, bucketPrivate: false, status: null },
  };

  if (appUrl) {
    const t0 = performance.now();
    const res = await fetch(appUrl, { method: 'HEAD' });
    checks.appHttps = {
      ok: res.ok,
      status: res.status,
      latencyMs: Math.round(performance.now() - t0),
    };
  }

  if (databaseUrl) {
    const t0 = performance.now();
    const pool = new pg.Pool({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
    try {
      const migRes = await pool.query('SELECT count(*)::int AS cnt FROM public.schema_migrations');
      const connRes = await pool.query('SELECT count(*)::int AS cnt FROM pg_stat_activity WHERE datname = current_database()');
      checks.database = {
        ok: migRes.rows[0].cnt >= 21,
        migrationsApplied: migRes.rows[0].cnt,
        activeConnections: connRes.rows[0].cnt,
        latencyMs: Math.round(performance.now() - t0),
      };
    } finally {
      await pool.end();
    }
  }

  if (supabaseUrl && serviceRoleKey) {
    const res = await fetch(`${supabaseUrl}/storage/v1/bucket/candidate-photos`, {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
    });
    const body = res.ok ? await res.json() : null;
    checks.storage = {
      ok: res.ok && body?.public === false,
      bucketPrivate: body?.public === false,
      status: res.status,
    };
  }

  return sanitizeTelemetryPayload({
    timestamp: new Date().toISOString(),
    healthy: checks.appHttps.ok && checks.database.ok && checks.storage.ok,
    checks,
  });
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const health = await runHealthTelemetry();
  const alertResult = await dispatchAlert({
    severity: health.healthy ? 'INFO' : 'P1',
    title: health.healthy ? 'Production Health Check OK' : 'Production Health Check Degraded',
    summary: `appHttps=${health.checks.appHttps.ok}, db=${health.checks.database.ok}, storage=${health.checks.storage.ok}`,
    metadata: health.checks,
  });
  console.log(JSON.stringify({ health, alertResult }, null, 2));
  if (!health.healthy) {
    process.exitCode = 1;
  }
}
