# 15. Staging & Production Deployment Runbook

**Status:** READY FOR OPERATIONAL EXECUTION  
**Date:** 2026-10-24  
**Task:** `T-014` (Staging deployment automation, live Supabase migration script, and production smoke-test harness)  
**Governing Specifications:** [`07-testing-release-operations.md`](07-testing-release-operations.md), [`14-release-readiness-review.md`](14-release-readiness-review.md)

---

## 1. Overview & Pre-requisites

This runbook guides engineering staff and the project owner through provisioning, configuring, migrating, and smoke-testing Gulistan Marriage Bureau on live Supabase cloud infrastructure.

### Cloud Architecture Baseline (Approved under ADR-002, OPEN-013, OPEN-014)
- **Database / Auth / Storage Provider:** Supabase
- **Hosting Tier:** Managed Pro ($25/mo at launch; Free tier during initial staging sandbox)
- **Target Cloud Region:** Middle East (`me-central-1`) or Singapore (`ap-southeast-1`) for optimal network latency (<70 ms) to Pakistan
- **Frontend Hosting:** Vercel or Cloudflare Pages (Node.js 18+ / Vite build)

---

## 2. Step-by-Step Provisioning Guide

### Step 2.1: Supabase Project Setup
1. Log into [Supabase Dashboard](https://supabase.com/dashboard).
2. Click **"New Project"**.
3. Choose Organization: `Gulistan Marriage Bureau`.
4. Enter Name: `gulistan-matrimonial-staging` (or `gulistan-matrimonial-prod`).
5. Set strong, high-entropy Database Password and store it in your secure password manager.
6. Region: Select **Middle East (me-central-1)** or **Singapore (ap-southeast-1)**.
7. Pricing Plan: Free for initial staging verification $\to$ Upgrade to Pro ($25/mo) before storing real customer profiles.

### Step 2.2: Retrieve Connection Strings & API Keys
From **Project Settings $\to$ API**:
- **Project URL:** `https://[your-project-ref].supabase.co`
- **anon (public) key:** `eyJhbGciOiJIUzI1NiIsInR5cCI...` (Safe for frontend `VITE_SUPABASE_ANON_KEY`)
- **service_role (secret) key:** `eyJhbGciOiJIUzI1NiIsInR5cCI...` (**Confidential: Backend / CI only! Never expose to frontend**)

From **Project Settings $\to$ Database**:
- **Connection string (URI):** `postgresql://postgres:[YOUR-PASSWORD]@db.[your-project-ref].supabase.co:5432/postgres`

### Step 2.3: Storage Bucket Configuration
1. Go to **Storage $\to$ Buckets**.
2. Click **"New bucket"**.
3. Name: `candidate-photos`.
4. **Public bucket:** Ensure this toggle is **OFF** (strictly private).
5. File size limit: `5242880` (5 MB).
6. Allowed MIME types: `image/jpeg, image/png, image/webp`.

---

## 3. Applying Migrations to Live Database

The repository provides an automated, idempotent PostgreSQL migration runner (`backend/scripts/deploy-migrations.js`) that tracks applied schema versions and verifies SHA-256 checksums in `public.schema_migrations`:

```bash
# 1. Export database connection in terminal or local .env (ignored by Git)
export DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres"

# 2. Validate migration filenames, duplicates, transaction boundaries, and SQL safety
npm --prefix backend run migrate:validate

# 3. Dry-run validation (validates plan without connecting or making changes)
npm --prefix backend run deploy:migrations:dry-run
# (Or: npm --prefix backend run deploy:migrations -- --dry-run)

# 4. Read-only verification of applied migrations against database
# (Strictly read-only: never creates schema_migrations/indexes; fails if schema_migrations is absent)
npm --prefix backend run deploy:migrations:verify

# 5. Execute pending migrations atomically against live database (requires explicit --live)
npm --prefix backend run deploy:migrations:live
```

The runner enforces the following production safety guarantees:
1. Validates explicit non-placeholder connection configuration (`DATABASE_URL` or `SUPABASE_DB_URL`), ensures SSL for remote hosts, masks credentials in logs, and never silently falls back to dry-run when `--live` or `--verify-only` is requested.
2. Enforces **strictly read-only** behavior in `--verify-only` and `migrate:status` (never creates or modifies `public.schema_migrations` or indexes; fails clearly if `public.schema_migrations` does not exist). In `--live` mode only, ensures `public.schema_migrations` exists before recording history.
3. Queries applied migration history and verifies every previously applied migration has a valid 64-character SHA-256 checksum matching the disk file (aborting on missing checksum, mismatch, missing disk file, or out-of-order history).
4. Validates all SQL migrations (5-digit naming, sequential ordering, duplicate versions, transaction boundaries, unsafe destructive operations) and applies each pending migration + its `ON CONFLICT (version) DO NOTHING` history insertion inside **one single PostgreSQL transaction** (`BEGIN; ... COMMIT;` with outer file `BEGIN;`/`COMMIT;` safely handled without nesting):
   - `00001_initial_schema_baseline.sql` (Profiles, Consents, Audit Events, RLS policies).
   - `00002_financial_ledger.sql` (Financial transactions, positive amount checks, append-only policies).
   - `00003_complete_normalized_schema.sql` (Full normalized domain tables, match cases, agreements, CRM).
   - `00004_staged_migration_batches.sql` (Staged migration batches, records, RLS).
   - `00005_auth_lifecycle_ownership_and_audit.sql` (Account status, profile ownership, consent audit & lifecycle state machine).
   - `00006_profile_intake_rpc_and_ownership.sql` (Transactional profile intake RPC create_profile_bundle, assisted/self-service ownership).
   - `00007_photo_storage_rls_and_share_grants.sql` (Private photo storage RLS, signed grants & privacy purge).
   - `00008_canonical_matches_and_nadeem_approval.sql` (Canonical match pairs, Nadeem approval & decision RPCs).
   - `00009_customer_portal_and_crm_enhancements.sql` (Reminder delivery schema, customer preference updates & recommendations).
   - `00010_matchmaker_and_finance_enhancements.sql` (Matchmaker UUID/code separation, tiered agreement & financial reversals).
   - `00011_durable_migration_batches_and_reconciliation.sql` (Durable migration batches, explicit consent, rollback & raw content purge).
   - `00012_search_indexes_and_server_pagination.sql` (Composite search indexes, keyset pagination index & bounded search RPC).
   - `00013_restrict_search_and_customer_disclosure.sql` (Staff-only restriction on `search_profiles_paginated`, security helper `search_path`/grant hardening, and persisted consent/approval projection on `get_customer_recommendations`).
   - `00014_harden_audit_events_and_rpc.sql` (Revocation of direct `authenticated` write/TRUNCATE access on `audit_events` and hardened trusted `record_audit_event` RPC).
   - `00015_harden_share_grants_and_approval_binding.sql` (Revocation of direct `authenticated` write/TRUNCATE access on `share_grants`/`match_decisions`, persisted Nadeem approval & consent binding, recipient binding, and server-derived disclosure snapshots).
   - `00016_reproducible_storage_and_photo_policies.sql` (Reproducible `storage.objects` RLS policies for private bucket `candidate-photos`, `can_access_candidate_photo_object` authorization helper, and hardened `profile_photos` ownership/consent policies).
   - `00017_harden_profile_matchmaker_uuid_assignment.sql` (Hardened `create_profile_bundle`, active staff `validate_assigned_matchmaker_uuid` helper, and `profiles` insert/update RLS enforcing canonical UUID matchmaker assignment).
   - `00018_protect_internal_notes_staff_only.sql` (Column-level `profiles` privileges excluding `internal_notes`, customer RLS/trigger guards, hardened `create_profile_bundle`, and staff-only `update_profile_details` / `get_staff_profile_internal_notes` / `search_profiles_paginated` RPCs).
   - `00019_revoke_excess_profiles_privileges.sql` (Revocation of residual table-wide default privileges from `PUBLIC`, `anon`, and `authenticated` on `public.profiles` while preserving column-scoped grants excluding `internal_notes`).
   - `00020_allow_postgres_owner_in_notes_trigger.sql` (`SECURITY INVOKER` trigger update on `guard_profiles_internal_notes_mutation()` preserving privileged DB maintenance/`postgres`-owned RPC execution while rejecting non-staff direct writes).
   - `00021_add_trigram_search_indexes.sql` (`pg_trgm` GIN indexes `idx_profiles_current_city_trgm` / `idx_profiles_caste_trgm` and descending keyset index `idx_profiles_keyset_desc` tuned from live 100k PostgreSQL benchmark).
5. Records migration versions, filenames, SHA-256 checksums, and execution times (ms).
6. Rolls back transactions and fails closed on any SQL or connection error.

---

## 4. Smoke-Testing the Live Environment

Before pointing client traffic or enabling non-mock mode, run the non-destructive smoke-test harness:

```bash
# Export target staging variables
export SUPABASE_URL="https://[PROJECT-REF].supabase.co"
export SUPABASE_ANON_KEY="[YOUR-ANON-KEY]"
export CANDIDATE_PHOTO_BUCKET="candidate-photos"

# Run smoke test suite
npm --prefix backend run smoke:test
```

*GitHub Actions CI note (`T-047`):* `.github/workflows/ci.yml` gates `staging-integration` strictly to `push`/`workflow_dispatch` (excluding `pull_request`) and checks optional repository secrets (`STAGING_DATABASE_URL`, `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_ANON_KEY`) at step level without job-level `secrets.*` expressions. When unconfigured in GitHub settings, `staging-integration` logs a notice and exits cleanly after `quality-gate` passes.

**Verification criteria checked by smoke-test:**
- Public config sanity (valid HTTPS URL, non-empty anon key).
- Zero service-role leakage into client `VITE_` variables.
- All 4 core tables (`profiles`, `candidate_consents`, `audit_events`, `financial_transactions`) have active RLS.
- Anonymous unauthenticated access is completely revoked.
- `candidate-photos` bucket is private and requires signed URLs.

---

## 5. Frontend Production Release

### Environment Variables on Hosting Platform (e.g. Vercel / Cloudflare Pages)

| Variable | Target Value | Exposure |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://[PROJECT-REF].supabase.co` | Public |
| `VITE_SUPABASE_ANON_KEY` | `[YOUR-ANON-KEY]` | Public |
| `VITE_APP_ENV` | `production` (or `staging`) | Public |
| `VITE_USE_MOCK_DATA` | `false` (enables live database connection) | Public |

*Security check:* Verify that **NO** `SUPABASE_SERVICE_ROLE_KEY` is defined in frontend project settings.

### Build and Deploy Command
```bash
npm run build
```
Verify build finishes with 0 TypeScript errors and output directory is set to `dist/`.

---

## 6. Post-Deployment Verification Checklist

- [ ] Matchmaker login with staff credentials (Rao Nadeem Iqbal) functions properly.
- [ ] Role switcher correctly enforces fail-closed behavior when unauthenticated.
- [ ] Candidate intake wizard saves `pending_review` profile.
- [ ] Photo upload generates high-entropy private storage key and displays via 48-hour signed URL.
- [ ] Financial transaction adds ledger entry and updates balance without allowing edit/delete.
- [ ] Audit logs record event without storing phone numbers, full names, or tokens.
