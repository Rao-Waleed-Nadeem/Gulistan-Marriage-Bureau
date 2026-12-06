/**
 * @file production_preflight.test.js
 * @description Contract & negative tests for T-050 production infrastructure,
 * environment isolation, fail-closed missing-config guards, hosting headers,
 * and built-bundle secret scanning.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  validateProductionEnvironment,
  validateHostingConfig,
  scanFrontendBundleForSecrets,
  runProductionPreflight,
} from '../scripts/production-preflight.js';

test('T-050: frontend/vercel.json enforces required security headers and SPA rewrite', () => {
  const result = validateHostingConfig();
  assert.equal(result.valid, true, `Hosting config errors: ${result.errors.join('; ')}`);
  assert.ok(result.presentHeaders.includes('Strict-Transport-Security'));
  assert.ok(result.presentHeaders.includes('Content-Security-Policy'));
  assert.ok(result.presentHeaders.includes('X-Frame-Options'));
  assert.ok(result.presentHeaders.includes('X-Content-Type-Options'));
});

test('T-050: built frontend bundle scan passes cleanly and detects injected secret leaks', () => {
  const distResult = scanFrontendBundleForSecrets();
  assert.equal(distResult.clean, true, `Found secret leaks in dist: ${JSON.stringify(distResult.findings)}`);

  const tempDir = mkdtempSync(join(tmpdir(), 'gulistan-bundle-scan-'));
  try {
    writeFileSync(
      join(tempDir, 'leaky.js'),
      'const db = "postgresql://postgres.abcd:secret@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres";'
    );
    const leakResult = scanFrontendBundleForSecrets(tempDir);
    assert.equal(leakResult.clean, false);
    assert.equal(leakResult.findings.length, 1);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('T-050: validateProductionEnvironment fails closed on missing config, mock mode, VITE_ secrets, and staging collision', () => {
  const missing = validateProductionEnvironment({});
  assert.equal(missing.valid, false);
  assert.ok(missing.errors.some((e) => e.includes('ENV_MODE_INVALID')));
  assert.ok(missing.errors.some((e) => e.includes('MISSING_PROD_SUPABASE_URL')));

  const mockEnabled = validateProductionEnvironment({
    VITE_APP_ENV: 'production',
    VITE_USE_MOCK_DATA: 'true',
    VITE_SUPABASE_URL: 'https://prodref123.supabase.co',
    VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validprodanon',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validprodsrk',
    DATABASE_URL: 'postgresql://postgres.prodref123:pw@aws-0-me-central-1.pooler.supabase.com:5432/postgres',
    APP_URL: 'https://gulistan.example.com',
  });
  assert.equal(mockEnabled.valid, false);
  assert.ok(mockEnabled.errors.some((e) => e.includes('MOCK_FORBIDDEN_IN_PROD')));

  const viteLeak = validateProductionEnvironment({
    VITE_APP_ENV: 'production',
    VITE_SUPABASE_SERVICE_ROLE_KEY: 'leaked',
  });
  assert.equal(viteLeak.valid, false);
  assert.ok(viteLeak.errors.some((e) => e.includes('PRIVILEGED_CLIENT_VAR')));

  const stagingCollision = validateProductionEnvironment(
    {
      VITE_APP_ENV: 'production',
      VITE_USE_MOCK_DATA: 'false',
      VITE_SUPABASE_URL: 'https://sharedref.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validanon',
      SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validsrk',
      DATABASE_URL: 'postgresql://postgres.sharedref:pw@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres',
      APP_URL: 'https://gulistan.example.com',
    },
    {
      SUPABASE_URL: 'https://sharedref.supabase.co',
      DATABASE_URL: 'postgresql://postgres.sharedref:pw@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres',
    }
  );
  assert.equal(stagingCollision.valid, false);
  assert.ok(stagingCollision.errors.some((e) => e.includes('ENV_ISOLATION_VIOLATION')));
});

test('T-050: validateProductionEnvironment accepts isolated HTTPS production config and preflight fails closed without owner prod secrets', () => {
  const validProd = validateProductionEnvironment(
    {
      VITE_APP_ENV: 'production',
      VITE_USE_MOCK_DATA: 'false',
      VITE_SUPABASE_URL: 'https://produnique999.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validprodanon',
      SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validprodsrk',
      DATABASE_URL: 'postgresql://postgres.produnique999:pw@aws-0-me-central-1.pooler.supabase.com:5432/postgres',
      APP_URL: 'https://gulistan.example.com',
      SUPABASE_REGION: 'me-central-1',
    },
    {
      SUPABASE_URL: 'https://stagingref111.supabase.co',
      DATABASE_URL: 'postgresql://postgres.stagingref111:pw@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres',
    }
  );
  assert.equal(validProd.valid, true, `Unexpected errors: ${validProd.errors.join('; ')}`);

  const preflight = runProductionPreflight({ strictProd: true });
  assert.equal(preflight.hosting.valid, true);
  assert.equal(preflight.bundle.clean, true);
  assert.equal(preflight.readyForProduction, false);
  assert.ok(preflight.blockers.length > 0);
});
