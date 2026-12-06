#!/usr/bin/env node

/**
 * @file production-preflight.js
 * @description Reproducible production infrastructure & configuration preflight (T-050).
 * Validates dev/staging/production environment separation, fail-closed production
 * requirements, browser-bundle secret hygiene, hosting security headers, and
 * live owner-provisioned production readiness.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const REPO_ROOT = resolve(__dirname, '../..');

const PLACEHOLDER_TOKENS = [
  'your-project-ref',
  'your-anon-token',
  'your-service-role-token',
  'your-db-password-placeholder',
  'placeholder',
  'MY_GEMINI_API_KEY',
  'MY_APP_URL',
];

const FORBIDDEN_BUNDLE_PATTERNS = [
  /VITE_SUPABASE_SERVICE_ROLE_KEY/i,
  /VITE_SERVICE_ROLE_KEY/i,
  /SUPABASE_SERVICE_ROLE_KEY/i,
  /postgresql:\/\/postgres\./i,
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/,
];

const REQUIRED_SECURITY_HEADERS = [
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
  'Permissions-Policy',
  'Content-Security-Policy',
];

function isPlaceholderValue(val) {
  if (!val || typeof val !== 'string') return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_TOKENS.some((tok) => trimmed.toLowerCase().includes(tok.toLowerCase()));
}

function extractSupabaseProjectRef(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return null;
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    if (!host.endsWith('.supabase.co')) return host;
    return host.split('.')[0] || null;
  } catch {
    return null;
  }
}

/**
 * Validates production environment configuration and staging/production separation.
 * Fails closed when required production values are missing, placeholder, insecure, or
 * collide with staging identifiers.
 * @param {Record<string, string|undefined>} prodEnv
 * @param {Record<string, string|undefined>} [stagingEnv]
 */
export function validateProductionEnvironment(prodEnv = {}, stagingEnv = {}) {
  const errors = [];
  const warnings = [];

  // 1. Reject privileged secrets in VITE_* variables
  for (const key of Object.keys(prodEnv)) {
    const upper = key.toUpperCase();
    if (
      upper.startsWith('VITE_') &&
      (upper.includes('SERVICE_ROLE') ||
        upper.includes('DATABASE_URL') ||
        upper.includes('PRIVATE_KEY') ||
        upper.includes('SECRET_KEY') ||
        upper.includes('PASSWORD'))
    ) {
      errors.push(`PRIVILEGED_CLIENT_VAR: "${key}" must never be prefixed with VITE_.`);
    }
  }

  // 2. Enforce explicit production environment and prohibit mock mode
  if (prodEnv.VITE_APP_ENV !== 'production') {
    errors.push(`ENV_MODE_INVALID: VITE_APP_ENV must be "production" (got "${prodEnv.VITE_APP_ENV || ''}").`);
  }
  if (String(prodEnv.VITE_USE_MOCK_DATA || '').trim().toLowerCase() === 'true') {
    errors.push('MOCK_FORBIDDEN_IN_PROD: VITE_USE_MOCK_DATA=true is prohibited in production.');
  }

  // 3. Validate required production URLs & keys (fail closed)
  const supabaseUrl = (prodEnv.VITE_SUPABASE_URL || prodEnv.SUPABASE_URL || '').trim();
  const anonKey = (prodEnv.VITE_SUPABASE_ANON_KEY || prodEnv.SUPABASE_ANON_KEY || '').trim();
  const serviceKey = (prodEnv.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const databaseUrl = (prodEnv.DATABASE_URL || '').trim();
  const appUrl = (prodEnv.APP_URL || '').trim();

  if (isPlaceholderValue(supabaseUrl)) {
    errors.push('MISSING_PROD_SUPABASE_URL: Production Supabase URL is missing or placeholder.');
  } else {
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.protocol !== 'https:') {
        errors.push(`INSECURE_SUPABASE_URL: Production Supabase URL must use https:// (got ${parsed.protocol}).`);
      }
    } catch {
      errors.push('INVALID_PROD_SUPABASE_URL: Production Supabase URL is not a valid URL.');
    }
  }

  if (isPlaceholderValue(anonKey)) {
    errors.push('MISSING_PROD_ANON_KEY: Production Supabase anon key is missing or placeholder.');
  }
  if (isPlaceholderValue(serviceKey)) {
    errors.push('MISSING_PROD_SERVICE_ROLE_KEY: Production service-role key is missing or placeholder.');
  }
  if (isPlaceholderValue(databaseUrl)) {
    errors.push('MISSING_PROD_DATABASE_URL: Production DATABASE_URL is missing or placeholder.');
  }
  if (isPlaceholderValue(appUrl)) {
    errors.push('MISSING_PROD_APP_URL: Production APP_URL (canonical HTTPS domain) is missing or placeholder.');
  } else {
    try {
      const parsedApp = new URL(appUrl);
      if (parsedApp.protocol !== 'https:') {
        errors.push(`INSECURE_APP_URL: Production APP_URL must use https:// (got ${parsedApp.protocol}).`);
      }
    } catch {
      errors.push('INVALID_PROD_APP_URL: Production APP_URL is not a valid URL.');
    }
  }

  // 4. Enforce strict staging vs production isolation
  const prodRef = extractSupabaseProjectRef(supabaseUrl);
  const stagingUrl = (stagingEnv.VITE_SUPABASE_URL || stagingEnv.SUPABASE_URL || '').trim();
  const stagingRef = extractSupabaseProjectRef(stagingUrl);
  if (prodRef && stagingRef && prodRef === stagingRef) {
    errors.push(`ENV_ISOLATION_VIOLATION: Production and staging share the same Supabase project ref "${prodRef}".`);
  }
  if (
    databaseUrl &&
    stagingEnv.DATABASE_URL &&
    !isPlaceholderValue(databaseUrl) &&
    databaseUrl === stagingEnv.DATABASE_URL
  ) {
    errors.push('ENV_ISOLATION_VIOLATION: Production DATABASE_URL must differ from staging DATABASE_URL.');
  }

  if (!prodEnv.SUPABASE_REGION) {
    warnings.push('SUPABASE_REGION not explicitly set; expected me-central-1 or ap-southeast-1.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    prodProjectRef: prodRef,
  };
}

/**
 * Validates hosting security headers & SPA rewrite configuration in frontend/vercel.json.
 * @param {string} [vercelJsonPath]
 */
export function validateHostingConfig(vercelJsonPath = join(REPO_ROOT, 'frontend/vercel.json')) {
  if (!existsSync(vercelJsonPath)) {
    return { valid: false, errors: [`HOSTING_CONFIG_MISSING: ${vercelJsonPath} not found`], presentHeaders: [] };
  }
  const parsed = JSON.parse(readFileSync(vercelJsonPath, 'utf8'));
  const errors = [];
  const presentHeaders = new Set();

  for (const rule of parsed.headers || []) {
    for (const h of rule.headers || []) {
      if (h && h.key) presentHeaders.add(h.key);
    }
  }

  for (const reqHeader of REQUIRED_SECURITY_HEADERS) {
    if (!presentHeaders.has(reqHeader)) {
      errors.push(`MISSING_SECURITY_HEADER: ${reqHeader} is missing from hosting config`);
    }
  }

  const hasSpaRewrite = Array.isArray(parsed.rewrites) &&
    parsed.rewrites.some((r) => r.destination === '/index.html');
  if (!hasSpaRewrite) {
    errors.push('MISSING_SPA_REWRITE: SPA fallback rewrite to /index.html is missing');
  }

  return {
    valid: errors.length === 0,
    errors,
    presentHeaders: Array.from(presentHeaders),
  };
}

/**
 * Audits built frontend/dist assets for leaked server-side secrets or database URLs.
 * @param {string} [distDir]
 */
export function scanFrontendBundleForSecrets(distDir = join(REPO_ROOT, 'frontend/dist')) {
  if (!existsSync(distDir)) {
    return { scannedFiles: 0, clean: true, findings: [], skippedReason: 'dist_not_built' };
  }

  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (/\.(js|mjs|css|html|json)$/i.test(entry)) files.push(full);
    }
  };
  walk(distDir);

  const findings = [];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const pattern of FORBIDDEN_BUNDLE_PATTERNS) {
      if (pattern.test(content)) {
        findings.push({ file, pattern: pattern.source });
      }
    }
  }

  return {
    scannedFiles: files.length,
    clean: findings.length === 0,
    findings,
  };
}

/**
 * Runs complete production preflight check.
 * @param {object} [options]
 * @param {boolean} [options.strictProd] Fail closed if production credentials are absent
 */
export function runProductionPreflight({ strictProd = false } = {}) {
  const hosting = validateHostingConfig();
  const bundle = scanFrontendBundleForSecrets();

  const prodEnv = {
    VITE_APP_ENV: process.env.PRODUCTION_APP_ENV || (strictProd ? process.env.VITE_APP_ENV : undefined),
    VITE_USE_MOCK_DATA: process.env.PRODUCTION_USE_MOCK_DATA || process.env.VITE_USE_MOCK_DATA,
    VITE_SUPABASE_URL: process.env.PRODUCTION_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.PRODUCTION_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY,
    DATABASE_URL: process.env.PRODUCTION_DATABASE_URL,
    APP_URL: process.env.PRODUCTION_APP_URL,
    SUPABASE_REGION: process.env.PRODUCTION_SUPABASE_REGION || process.env.SUPABASE_REGION,
  };

  const stagingEnv = {
    SUPABASE_URL: process.env.STAGING_SUPABASE_URL || process.env.SUPABASE_URL,
    DATABASE_URL: process.env.STAGING_DATABASE_URL || process.env.DATABASE_URL,
  };

  const envCheck = validateProductionEnvironment(prodEnv, stagingEnv);
  const readyForProduction = hosting.valid && bundle.clean && envCheck.valid;

  return {
    timestamp: new Date().toISOString(),
    readyForProduction,
    hosting,
    bundle,
    environment: envCheck,
    blockers: readyForProduction
      ? []
      : [
          ...hosting.errors,
          ...bundle.findings.map((f) => `BUNDLE_SECRET_LEAK: ${f.file}`),
          ...envCheck.errors,
        ],
  };
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isCli) {
  const strictProd = process.argv.includes('--strict-prod') || process.argv.includes('--live');
  const report = runProductionPreflight({ strictProd });
  console.log(JSON.stringify(report, null, 2));
  if (!report.hosting.valid || !report.bundle.clean) {
    process.exitCode = 1;
  }
  if (strictProd && !report.readyForProduction) {
    process.exitCode = 1;
  }
}
