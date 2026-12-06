/**
 * @file ci_workflow.test.js
 * @description Structural and security contract tests for .github/workflows/ci.yml (T-047).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WORKFLOW_PATH = join(__dirname, '..', '..', '.github', 'workflows', 'ci.yml');

test('CI Workflow: exists, sets least-privilege permissions, and forbids job-level secrets conditionals', () => {
  assert.ok(existsSync(WORKFLOW_PATH), '.github/workflows/ci.yml must exist');
  const yml = readFileSync(WORKFLOW_PATH, 'utf8');

  assert.match(yml, /^permissions:\s*\r?\n\s+contents:\s*read/m, 'Must declare least-privilege contents: read permissions');

  // Verify no job-level `if:` references `secrets.` (GitHub rejects secrets context in jobs.<id>.if)
  const jobIfMatches = yml.match(/^  [a-z0-9_-]+:\r?\n(?:    [^\r\n]+\r?\n)*?    if:[^\r\n]+/gm) || [];
  for (const block of jobIfMatches) {
    assert.doesNotMatch(
      block,
      /\bsecrets\./,
      `Job-level if: must never reference secrets context:\n${block}`
    );
  }

  // Staging integration must never run on untrusted pull_request events
  const stagingSection = yml.slice(yml.indexOf('  staging-integration:'));
  assert.match(
    stagingSection,
    /if:\s*\$\{\{\s*github\.event_name\s*==\s*'push'\s*\|\|\s*github\.event_name\s*==\s*'workflow_dispatch'\s*\}\}/,
    'staging-integration must be gated strictly to push / workflow_dispatch, never pull_request'
  );
});

test('CI Workflow: runs required quality, security, migration, build, and bundle-audit gates without echoing secrets', () => {
  const yml = readFileSync(WORKFLOW_PATH, 'utf8');

  assert.match(yml, /node backend\/scripts\/validate-migrations\.js/);
  assert.match(yml, /npm --prefix frontend run lint/);
  assert.match(yml, /npm --prefix frontend test/);
  assert.match(yml, /npm --prefix backend test/);
  assert.match(yml, /npm --prefix frontend run build/);
  assert.match(yml, /npm --prefix backend audit/);
  assert.match(yml, /npm --prefix frontend audit/);
  assert.match(yml, /frontend\/dist\//, 'Must scan built frontend bundle for leaked secrets');
  assert.match(yml, /node backend\/scripts\/smoke-test\.js --demo/);
  assert.match(yml, /node backend\/scripts\/capacity-benchmark\.js/);

  // Ensure secrets are never echoed/printed in run scripts
  assert.doesNotMatch(yml, /echo\s+[^\r\n]*\$\{\{\s*secrets\./i);
  assert.doesNotMatch(yml, /echo\s+[^\r\n]*\$(?:SUPABASE_ANON_KEY|DATABASE_URL|STAGING_)/i);
});
