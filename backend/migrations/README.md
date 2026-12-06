# Database Migrations — Gulistan Marriage Bureau

This directory is the authoritative source of truth for database schema definitions, access control policies, foreign key relationships, and indexes.

---

## 1. File Naming Convention

Migrations must follow a strict 5-digit sequential prefix followed by a concise snake_case description:

```text
backend/migrations/
├── 00001_initial_schema_baseline.sql
├── 00002_add_candidate_siblings.sql
└── ...
```

* **Sequential Numbering:** Migration numbers must strictly increment without gaps (`00001`, `00002`, `00003`, etc.).
* **Zero Padding:** Numbers must be 5 digits with leading zeros.
* **Extension:** Must end in `.sql`.

---

## 2. Mandatory Migration Safety Invariants

Before any migration is committed to `main`:

1. **Transaction Safety:** Wrap all DDL statements in a transaction block unless specifically forbidden by PostgreSQL (e.g., `CREATE INDEX CONCURRENTLY`):
   ```sql
   BEGIN;
   -- Schema definitions and policy statements
   COMMIT;
   ```
2. **Row-Level Security (RLS) Baseline:** Every newly created public table must immediately enable RLS:
   ```sql
   ALTER TABLE public.table_name ENABLE ROW LEVEL SECURITY;
   ```
3. **Least Privilege Grants:** Explicitly grant only required permissions to `anon`, `authenticated`, or `service_role`. Never grant unrestricted write access to `anon` or `public`.
4. **No Destructive Operations Without Safeguards:**
   * Raw `DROP DATABASE` is strictly forbidden.
   * `DROP TABLE` or `DROP COLUMN` must include `IF EXISTS` and requires explicit documented data migration procedures.
5. **No Production Data Seeding in Schema Migrations:**
   * Schema migrations must contain structure, constraints, indexes, triggers, and RLS policies only.
   * Mock test data must not be seeded into authoritative migrations.

---

## 3. Migration Tooling & Deployment Runner

Run all commands directly from the **repository root** using the backend package scripts (`npm --prefix backend run ...`):

```bash
# Validate 5-digit filenames, sequence ordering, duplicates, transaction boundaries, and SQL safety:
npm --prefix backend run migrate:validate

# Inspect migration status (strictly read-only; never creates tables or indexes):
npm --prefix backend run migrate:status

# Validate migration plan and checksums in dry-run mode (offline, no DB connection):
npm --prefix backend run deploy:migrations:dry-run
# Equivalent explicit flag form:
npm --prefix backend run deploy:migrations -- --dry-run

# Verify checksums of applied migrations against live database in strict read-only mode
# (requires valid DATABASE_URL or SUPABASE_DB_URL; fails clearly if schema_migrations is absent):
npm --prefix backend run deploy:migrations:verify

# Execute pending migrations atomically against live PostgreSQL database
# (requires explicit --live via deploy:migrations:live and valid DATABASE_URL / SUPABASE_DB_URL):
npm --prefix backend run deploy:migrations:live
```

### Schema Migrations Tracking Table (`public.schema_migrations`)

Live deployments maintain an immutable, append-only migration history in PostgreSQL:
```sql
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version VARCHAR(20) PRIMARY KEY,
  name TEXT NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  execution_time_ms INTEGER NOT NULL DEFAULT 0,
  applied_by TEXT DEFAULT CURRENT_USER
);
```

Safety and atomicity guarantees enforced by `backend/scripts/deploy-migrations.js`:
* **Strictly Read-Only Inspection (`--verify-only` & `migrate:status`):** Never creates `public.schema_migrations`, indexes, or database objects. Fails clearly if the history table is missing.
* **Single-Transaction Atomicity (`--live`):** Strips each migration file's outer top-level `BEGIN;`/`COMMIT;` wrapper safely (preserving internal `DO $$ BEGIN` and PL/pgSQL function blocks) and executes both the migration SQL and its history insertion inside **one PostgreSQL transaction**. Any SQL, history-insert, or commit error rolls back the entire migration cleanly.
* **Immutable History Verification:** Every already-applied migration must have a valid recorded 64-character SHA-256 checksum matching its disk file. Missing or mismatched checksums, out-of-order applied versions, or missing migration files abort deployment immediately. History inserts use `ON CONFLICT (version) DO NOTHING` with explicit conflict detection and never silently overwrite existing records.
* **No Silent Dry-Run Fallback:** Requesting `--live` or `--verify-only` without an explicit, valid, non-placeholder `DATABASE_URL` or `SUPABASE_DB_URL` fails immediately with non-zero exit code.


---

## 4. Migration Catalog & Recovery Limits

### `00001_initial_schema_baseline.sql`
* **Status:** Implemented under Task `T-004`.
* **Scope:**
  * App roles enum (`admin`, `matchmaker`, `customer`) and `user_roles` table.
  * Security definer helper functions (`auth_has_role()`, `auth_is_staff()`).
  * Core candidate profiles table (`profiles`) with constraints (age 18–100, height 48–96 inches, status, non-negative income, unique reference code).
  * Candidate consents table (`candidate_consents`) capturing submitter relation and consent types per OPEN-004.
  * Append-only audit trail (`audit_events`) with strict omission of UPDATE and DELETE policies.
  * RLS enabled across all 4 tables with public/anon revocation and least-privilege authenticated grants.
* **Replay Capability:** Replays cleanly on clean PostgreSQL 15/16 or Supabase environments.
* **Rollback Procedure:** For development rollback before data population:
  ```sql
  BEGIN;
  DROP TABLE IF EXISTS public.audit_events CASCADE;
  DROP TABLE IF EXISTS public.candidate_consents CASCADE;
  DROP TABLE IF EXISTS public.profiles CASCADE;
  DROP TABLE IF EXISTS public.user_roles CASCADE;
  DROP FUNCTION IF EXISTS public.auth_is_staff();
  DROP FUNCTION IF EXISTS public.auth_has_role(public.app_role);
  DROP TYPE IF EXISTS public.app_role CASCADE;
  COMMIT;
  ```
* **Recovery Limits & SLA:**
  * Free tier in development does not offer Point-In-Time Recovery (PITR).
  * Upgrading to Supabase Pro at production launch ($25/mo per DECIDED: OPEN-013) unlocks 7-day PITR and automated physical backups.
  * Audit events are append-only to preserve legal evidentiary value under Pakistan data protection baselines.

### `00005_auth_lifecycle_ownership_and_audit.sql`
* **Status:** Implemented under Task `T-032`.
* **Scope:**
  * Customer profile ownership binding via `profiles.account_id UUID` linking profiles to `auth.users(id)` with index.
  * Customer self-service intake policy (`profiles_customer_insert`) strictly requiring `account_id = auth.uid()`, `source = 'direct_web'`, and `status = 'pending_review'`.
  * Consent schema remediation: drops forced check constraint `chk_profiles_consent_certified`, drops unverified `TRUE` defaults on `candidate_consents`, and adds explicit `status` column check constraint (`granted`, `withdrawn`, `pending`, `expired`).
  * Database-enforced profile lifecycle state machine trigger `trg_profile_status_lifecycle` and function `validate_profile_status_transition()` enforcing the 6-state taxonomy transitions and automatically recording auditable transitions in `profile_status_history`.
  * Account status enforcement in RLS via `auth_is_account_active()` rejecting `suspended` and `pending_verification` accounts.
  * Audit trail security: recreates `audit_events_insert` requiring `actor_id = auth.uid()` and provides trusted server RPC `record_audit_event()`.
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP TRIGGER IF EXISTS trg_profile_status_lifecycle ON public.profiles;
  DROP FUNCTION IF EXISTS public.validate_profile_status_transition();
  DROP FUNCTION IF EXISTS public.record_audit_event(VARCHAR, VARCHAR, VARCHAR, TEXT);
  DROP FUNCTION IF EXISTS public.auth_is_account_active(UUID);
  DROP POLICY IF EXISTS profiles_customer_insert ON public.profiles;
  DROP POLICY IF EXISTS profiles_customer_update ON public.profiles;
  DROP INDEX IF EXISTS idx_profiles_account_id;
  ALTER TABLE public.profiles DROP COLUMN IF EXISTS account_id;
  COMMIT;
  ```

### `00006_profile_intake_and_ownership_enhancements.sql`
* **Status:** Implemented under Task `T-033`.
* **Scope:**
  * Remediates independent audit findings P0-03, P0-15, P1-10, P1-11, P1-12, P1-13, and P1-14.
  * Adds customer child table RLS policies on `profile_preferences`, `profile_siblings`, and `profile_property_details` permitting `SELECT`, `INSERT`, and `UPDATE` for authenticated owners (`account_id = auth.uid()` or `created_by = auth.uid()`) while in `pending_review` and active account status.
  * Defines atomic transactional intake PL/pgSQL function `create_profile_bundle` (`SECURITY DEFINER`) ensuring parent profile, preferences, property, and repeating siblings commit or roll back together atomically.
  * Enforces customer self-service constraints inside RPC: active account verification, forced `status = 'pending_review'`, `source = 'direct_web'`, `account_id = auth.uid()`, and validation of candidate demographics.
  * Fully preserves child entities (preferences with all bounds, sibling education/marital details, property details without default fabrication).
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP FUNCTION IF EXISTS public.create_profile_bundle(JSONB);
  DROP POLICY IF EXISTS property_customer_own_update ON public.profile_property_details;
  DROP POLICY IF EXISTS property_customer_own_insert ON public.profile_property_details;
  DROP POLICY IF EXISTS property_customer_own_select ON public.profile_property_details;
  DROP POLICY IF EXISTS siblings_customer_own_update ON public.profile_siblings;
  DROP POLICY IF EXISTS siblings_customer_own_insert ON public.profile_siblings;
  DROP POLICY IF EXISTS siblings_customer_own_select ON public.profile_siblings;
  DROP POLICY IF EXISTS prefs_customer_own_update ON public.profile_preferences;
  DROP POLICY IF EXISTS prefs_customer_own_insert ON public.profile_preferences;
  DROP POLICY IF EXISTS prefs_customer_own_select ON public.profile_preferences;
  COMMIT;
  ```

### `00007_storage_and_share_grants_enhancements.sql`
* **Status:** Implemented under Task `T-034`.
* **Scope:**
  * Remediates independent audit findings P0-07, P0-08, P1-25, P1-26, P1-27, P1-28, and P1-29.
  * Ensures `storage` schema, `storage.buckets`, and `storage.objects` baseline exists for standard PostgreSQL and managed Supabase environments.
  * Provisions private bucket `candidate-photos` (`public = FALSE`, 5MB limit, JPEG/PNG/WebP).
  * Establishes Row-Level Security on `storage.objects`: explicitly revokes public/anon access, grants staff full management, and grants authenticated customers self-service upload, read, and delete on their own pending profile folders.
  * Enhances `public.share_grants` schema with foreign key `match_case_id UUID REFERENCES public.match_cases(id) ON DELETE SET NULL`, `disclosed_snapshot JSONB`, and index `idx_share_grants_match_case`.
  * Adds customer select policy `share_grants_customer_own_select` on `share_grants`.
  * Implements atomic transactional server RPCs (`SECURITY DEFINER`):
    - `public.create_share_grant`: issues token-hashed share grant with candidate status validation and audit trail.
    - `public.redeem_share_grant`: validates expiration, revocation, and candidate consent before returning disclosed snapshot.
    - `public.revoke_share_grant`: revokes grant immediately and records audit event.
    - `public.execute_candidate_privacy_erasure`: atomic server-side erasure deleting photo records/objects, revoking active share grants, marking consents withdrawn, and deactivating profile.
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP FUNCTION IF EXISTS public.execute_candidate_privacy_erasure(UUID, BOOLEAN);
  DROP FUNCTION IF EXISTS public.revoke_share_grant(UUID, VARCHAR);
  DROP FUNCTION IF EXISTS public.redeem_share_grant(VARCHAR);
  DROP FUNCTION IF EXISTS public.create_share_grant(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, JSONB, JSONB, TIMESTAMPTZ);
  DROP POLICY IF EXISTS share_grants_customer_own_select ON public.share_grants;
  DROP INDEX IF EXISTS idx_share_grants_match_case;
  ALTER TABLE public.share_grants DROP COLUMN IF EXISTS version;
  ALTER TABLE public.share_grants DROP COLUMN IF EXISTS disclosed_snapshot;
  ALTER TABLE public.share_grants DROP COLUMN IF EXISTS match_case_id;
  DROP POLICY IF EXISTS storage_objects_customer_own_delete ON storage.objects;
  DROP POLICY IF EXISTS storage_objects_customer_own_select ON storage.objects;
  DROP POLICY IF EXISTS storage_objects_customer_own_insert ON storage.objects;
  DROP POLICY IF EXISTS storage_objects_staff_manage ON storage.objects;
  DELETE FROM storage.buckets WHERE id = 'candidate-photos';
  COMMIT;
  ```

### `00008_match_cases_and_decisions_enhancements.sql`
* **Status:** Implemented under Task `T-035`.
* **Scope:**
  * Remediates independent audit findings P0-06, P1-20, P1-21, P1-22, P1-23, and P1-24.
  * Creates canonical profile pair unique index on `public.match_cases`:
    `CREATE UNIQUE INDEX IF NOT EXISTS uq_match_cases_canonical_pair ON public.match_cases (LEAST(profile_a_id, profile_b_id), GREATEST(profile_a_id, profile_b_id));`
  * Implements atomic transactional server RPCs (`SECURITY DEFINER`):
    - `public.get_or_create_match_case`: ensures canonical pair ordering `(LEAST, GREATEST)` server-side, verifies self-pairing prevention, and validates staff caller.
    - `public.record_match_decision`:
      * Constrains human decision authority strictly to Lead Matchmaker Nadeem (`matchmaker` role) per project rules.
      * Permits Administrator override only with explicit `admin_override = true` flag and generates an immutable `match_approval_admin_override` audit trail.
      * Enforces evaluation prerequisite: requires a latest evaluation record to exist on the match case with `mandatory_satisfied = TRUE` before `'approved'` status is accepted.
      * Executes atomic update: inserts decision into `public.match_decisions` and transitions `public.match_cases.status` to `approved_by_nadeem`, `rejected`, or `deferred` in a single ACID transaction.
  * Tightens Row-Level Security on `public.match_decisions` (`decisions_matchmaker_manage`) to restrict decision creation to matchmaker and admin roles.
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP POLICY IF EXISTS decisions_matchmaker_manage ON public.match_decisions;
  CREATE POLICY decisions_staff_manage ON public.match_decisions
      FOR ALL TO authenticated USING (public.auth_is_staff()) WITH CHECK (public.auth_is_staff());
  DROP FUNCTION IF EXISTS public.record_match_decision(UUID, VARCHAR, VARCHAR, TEXT, UUID, BOOLEAN);
  DROP FUNCTION IF EXISTS public.get_or_create_match_case(UUID, UUID, UUID);
  DROP INDEX IF EXISTS public.uq_match_cases_canonical_pair;
  COMMIT;
  ```

### `00009_customer_portal_and_crm_enhancements.sql`
* **Status:** Implemented under Task `T-036`.
* **Scope:**
  * Remediates independent audit findings P1-16, P1-17, P1-30, P1-31, and P2-06.
  * Reminder delivery model schema enhancements on `public.crm_follow_ups`:
    - Adds `reminder_sent_at TIMESTAMPTZ NULL` and `notification_channel VARCHAR(30) NOT NULL DEFAULT 'in_app'`.
    - Check constraint `chk_followup_channel` enforcing `('in_app', 'email', 'whatsapp', 'sms')`.
    - Composite index `idx_crm_follow_ups_reminders` on `(scheduled_date, status, reminder_sent_at)`.
  * Customer self-service RLS policies on `public.crm_follow_ups`:
    - `follow_ups_customer_insert`: allows customers with active accounts to submit requests (`profile_correction`, `deactivation_request`, `photo_consent_change`, `customer_inquiry`) on their owned profiles.
    - `follow_ups_customer_select`: allows customers to view their own submitted requests.
  * Customer preference update RLS policy `prefs_customer_own_update` on `public.profile_preferences` permitting preference updates for profiles in `pending_review`, `active`, or `introduction_authorized` status.
  * Server RPC `public.update_profile_preferences(p_profile_id UUID, p_preferences JSONB)`:
    - Atomically upserts preferences with owner/staff authorization check.
    - Generates minimal audit record `profile_preferences_updated`.
  * Server RPC `public.get_customer_recommendations(p_profile_id UUID)`:
    - Provides authorized customer portal recommendation queries bound to caller ownership.
    - Only returns match cases with status `approved_by_nadeem`, `shared_with_parties`, or `accepted_by_customer`.
    - Projects privacy-filtered candidate info (display pseudonym, age, education, city, etc.) and strictly excludes sensitive direct contact details.
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP FUNCTION IF EXISTS public.get_customer_recommendations(UUID);
  DROP FUNCTION IF EXISTS public.update_profile_preferences(UUID, JSONB);
  DROP POLICY IF EXISTS prefs_customer_own_update ON public.profile_preferences;
  DROP POLICY IF EXISTS follow_ups_customer_select ON public.crm_follow_ups;
  DROP POLICY IF EXISTS follow_ups_customer_insert ON public.crm_follow_ups;
  DROP INDEX IF EXISTS public.idx_crm_follow_ups_reminders;
  ALTER TABLE public.crm_follow_ups DROP CONSTRAINT IF EXISTS chk_followup_channel;
  ALTER TABLE public.crm_follow_ups DROP COLUMN IF EXISTS notification_channel;
  ALTER TABLE public.crm_follow_ups DROP COLUMN IF EXISTS reminder_sent_at;
  COMMIT;
  ```

### `00010_matchmaker_and_finance_enhancements.sql`
* **Status:** Implemented under Task `T-037`.
* **Scope:**
  * Remediates independent audit findings P1-32, P1-33, P1-34, P1-35, P1-36, P1-37, and P1-38.
  * Partner Agreements Tiered Model Schema:
    - Adds `tiered_rules JSONB NULL` to `public.matchmaker_agreements` for progressive commission agreements.
  * Referral Attributions Durable Schema:
    - Creates table `public.referral_attributions` with foreign keys to `external_matchmakers(id)` and `profiles(id)`.
    - Unique constraint `uq_referral_partner_profile` on `(matchmaker_id, profile_id)` enforcing attribution idempotency and preventing duplicate referral attribution.
    - Enables RLS with staff policies: `referral_attributions_staff_select` and `referral_attributions_staff_insert`.
  * Atomic Referral Attribution Server RPC `public.attribute_profile_referral(p_matchmaker_id UUID, p_profile_id UUID, p_notes TEXT, p_attributed_by UUID)`:
    - Validates caller staff status, active partner status, and candidate profile existence.
    - Atomically records attribution in `referral_attributions` and deterministically recalculates `external_matchmakers.referral_count` without concurrency race conditions.
    - Appends minimal audit event `profile_referral_attributed`.
  * Financial Reversal Partial Unique Index:
    - `uq_financial_transactions_reversal` on `public.financial_transactions (reversal_of) WHERE reversal_of IS NOT NULL` enforcing single reversal at the database level.
  * Transaction Type & Status Integrity:
    - Check constraint `chk_financial_tx_reversal_status` ensuring reversals must have `status = 'settled'` and non-null `reversal_of`.
  * Atomic Financial Reversal Server RPC `public.record_financial_reversal(p_original_id UUID, p_reason TEXT, p_recorded_by UUID)`:
    - Acquires row lock `FOR UPDATE` on target transaction.
    - Validates original existence, verifies transaction is not a reversal, and ensures it has not already been reversed.
    - Updates original transaction `status = 'reversed'` and inserts new reversal transaction row with `status = 'settled'`.
    - Appends minimal audit event `financial_transaction_reversed`.
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP FUNCTION IF EXISTS public.record_financial_reversal(UUID, TEXT, UUID);
  ALTER TABLE public.financial_transactions DROP CONSTRAINT IF EXISTS chk_financial_tx_reversal_status;
  DROP INDEX IF EXISTS public.uq_financial_transactions_reversal;
  DROP FUNCTION IF EXISTS public.attribute_profile_referral(UUID, UUID, TEXT, UUID);
  DROP TABLE IF EXISTS public.referral_attributions CASCADE;
  ALTER TABLE public.matchmaker_agreements DROP COLUMN IF EXISTS tiered_rules;
  COMMIT;
  ```

### `00011_durable_migration_batches_and_reconciliation.sql`
* **Status:** Implemented under Task `T-038`.
* **Scope:**
  * Remediates independent audit findings P1-39, P1-40, P1-41, P1-42, P1-43, P1-44, P1-45, P1-46, and P1-47.
  * Durable Batch Schema Enhancements on `public.migration_batches`:
    - Adds `reconciled_at TIMESTAMPTZ NULL`, `rolled_back_at TIMESTAMPTZ NULL`, and `rollback_reason TEXT NULL`.
  * Staged Record Privacy and Rollback Enhancements on `public.migration_staged_records`:
    - Relaxes `raw_content` to `NULL` to enable sensitive raw content purging while retaining SHA-256 provenance hashes.
    - Adds `is_raw_purged BOOLEAN NOT NULL DEFAULT FALSE` and `raw_content_hash VARCHAR(64) NULL`.
    - Updates check constraint `chk_migration_record_status` to support `'rolled_back'`.
  * Atomic Batch Import Server RPC `public.import_migration_batch(p_batch_id UUID, p_actor_id UUID)`:
    - Acquires `FOR UPDATE` row lock on batch, enforces affirmative owner approval check (`approved_by_owner`), and validates staff authorization.
    - Supports conflict merge updates (`merge_update`) on existing profiles without duplicate profile generation.
    - Strictly checks mandatory profile invariants (`fullName`, `contactPhone`, `gender`, `age`, `maritalStatus`, `religion`, `aqeedah`, `caste`, `education`, `occupation`, `currentCity`) and quarantines invalid records with `DATA_VALIDATION_ERROR` rather than manufacturing demographic facts.
    - Inserts new candidate profiles with reference codes, sets staged status to `imported`, updates batch imported and quarantined counts, and transitions batch status to `completed` in a single transaction.
  * Durable Rollback Server RPC `public.rollback_migration_batch(p_batch_id UUID, p_reason TEXT, p_actor_id UUID)`:
    - Transitions imported candidate profiles from the batch to `restricted` status and deactivates associated photo records.
    - Transitions staged records from `'imported'` to `'rolled_back'`.
    - Records batch `rolled_back_at` timestamp, rollback reason, transitions batch status to `'rolled_back'`, and writes an audit event `migration_batch_rolled_back`.
  * Raw Content Minimization & Purge Server RPC `public.purge_staged_raw_content(p_batch_id UUID, p_actor_id UUID)`:
    - Minimizes raw conversation text containing third-party PII by computing/verifying SHA-256 hash, setting `raw_content = NULL`, and marking `is_raw_purged = TRUE`.
    - Appends audit event `migration_raw_content_purged`.
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP FUNCTION IF EXISTS public.purge_staged_raw_content(UUID, UUID);
  DROP FUNCTION IF EXISTS public.rollback_migration_batch(UUID, TEXT, UUID);
  DROP FUNCTION IF EXISTS public.import_migration_batch(UUID, UUID);
  ALTER TABLE public.migration_staged_records DROP CONSTRAINT IF EXISTS chk_migration_record_status;
  ALTER TABLE public.migration_staged_records ADD CONSTRAINT chk_migration_record_status
      CHECK (status IN ('staged', 'validated', 'quarantined', 'imported', 'skipped'));
  ALTER TABLE public.migration_staged_records DROP COLUMN IF EXISTS raw_content_hash;
  ALTER TABLE public.migration_staged_records DROP COLUMN IF EXISTS is_raw_purged;
  ALTER TABLE public.migration_staged_records ALTER COLUMN raw_content SET NOT NULL;
  ALTER TABLE public.migration_batches DROP COLUMN IF EXISTS rollback_reason;
  ALTER TABLE public.migration_batches DROP COLUMN IF EXISTS rolled_back_at;
  ALTER TABLE public.migration_batches DROP COLUMN IF EXISTS reconciled_at;
  COMMIT;
  ```

### `00012_search_indexes_and_server_pagination.sql`
* **Status:** Implemented under Task `T-039`.
* **Scope:**
  * Remediates independent audit findings OPS-05 and P1-19.
  * Composite Search and Keyset Pagination Indexes:
    - `idx_profiles_search_composite`: `(gender, status, religion, aqeedah, marital_status, age)` supporting multi-attribute demographic search and deterministic matching pre-filtering over 100k rows with sub-5ms index scans.
    - `idx_profiles_city_caste`: `(current_city, caste)` for localized matrimonial searches.
    - `idx_profiles_status_created`: `(status, created_at DESC, id)` for reverse chronological directory listings.
    - `idx_profiles_keyset_pagination`: `(created_at DESC, id)` for cursor-based pagination with zero offset drift.
    - `idx_profiles_location_gender_age`: `(current_city, gender, age)` for location-bounded candidate queries.
  * Atomic Server RPC `public.search_profiles_paginated`:
    - Parameters: `p_status`, `p_gender`, `p_city`, `p_caste`, `p_min_age`, `p_max_age`, `p_marital_status`, `p_limit`, `p_offset`, `p_cursor_created_at`, `p_cursor_id`.
    - Strict boundary clamp: clamps page size to `[1, 100]` (default 20), eliminating unbounded multi-megabyte registry payload downloads in browser clients.
    - Keyset cursor pagination: supports high-scale traversal via `(created_at, id)` tuples.
    - Role-based privacy projection: automatically maps candidate names to pseudonyms and conceals income for non-staff callers.
    - Permissions: revoked from `public, anon`; granted to `authenticated, service_role`.
* **Rollback Procedure:**
  ```sql
  BEGIN;
  DROP FUNCTION IF EXISTS public.search_profiles_paginated(
      VARCHAR, VARCHAR, TEXT, TEXT, INT, INT, VARCHAR, INT, INT, TIMESTAMPTZ, UUID
  );
  DROP INDEX IF EXISTS public.idx_profiles_location_gender_age;
  DROP INDEX IF EXISTS public.idx_profiles_keyset_pagination;
  DROP INDEX IF EXISTS public.idx_profiles_status_created;
  DROP INDEX IF EXISTS public.idx_profiles_city_caste;
  DROP INDEX IF EXISTS public.idx_profiles_search_composite;
  COMMIT;
  ```

### `00013_restrict_search_and_customer_disclosure.sql`
* **Status:** Implemented under Task `T-041` (`GMB-SEC-01`). Applied and checksum-verified on configured staging PostgreSQL (`ed561e2a673e8629fec7fd4dc63a2b414eb5887d90a7069919a0868b2b780f43`).
* **Scope:**
  * Hardens `SECURITY DEFINER` authorization helpers (`auth_has_role`, `auth_is_account_active`, `auth_is_staff`) by pinning `search_path = public, pg_temp` and revoking unnecessary `EXECUTE` privileges from `PUBLIC` and `anon`.
  * Replaces `public.search_profiles_paginated` to fail closed (`42501 UNAUTHORIZED` / `UNAUTHENTICATED` / `ACCOUNT_INACTIVE`) for all non-staff callers (`anon`, `customer`, unprivileged `authenticated`, and suspended/pending staff) while preserving bounded `[1, 100]` paginated and keyset cursor search for authorized staff (`matchmaker`, `admin`, `service_role`).
  * Replaces `public.get_customer_recommendations(p_profile_id UUID)` to bind recipient ownership (`account_id`/`created_by`), active requesting and counterpart profiles, persisted `match_evaluations.mandatory_satisfied = TRUE`, persisted `match_decisions.decision = 'approved'`, and latest persisted `candidate_consents` (`third_party_share = granted` and non-withdrawn `profile_intake`), returning strictly the minimal approved attribute projection without raw `photo_storage_path`, `photoUrl`, phones, emails, legal names, income, internal notes, pre-introduction `residence_area`, or counterpart internal UUIDs.
* **Rollback Procedure:**
  Restore prior `00012` / `00009` function definitions and helper grants inside a reviewed transaction only with explicit owner authorization; reverting reopens `GMB-SEC-01`.

### `00014_harden_audit_events_and_rpc.sql`
* **Status:** Implemented under Task `T-042` (`GMB-SEC-02`). Applied and checksum-verified on configured staging PostgreSQL (`8973176eca54770eb5292819e9f92a0b3c74636981e3e425319d79a6716ecd76`).
* **Scope:**
  * Drops `audit_events_insert` RLS policy and revokes `INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER` privileges from `authenticated` (as well as `PUBLIC, anon`) on `public.audit_events`, leaving only `SELECT` for `authenticated` governed by `audit_events_staff_select` and `ALL` for `service_role`.
  * Hardens `public.record_audit_event(VARCHAR, VARCHAR, VARCHAR, TEXT)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated, service_role;`):
    - Derives `actor_id` and `actor_role` strictly from `auth.uid()`, `auth.role()`, and ordered `public.user_roles` precedence (`admin` > `matchmaker` > `customer`), failing closed on unauthenticated, inactive/suspended, or roleless accounts (`42501`).
    - Validates `action`, `target_type`, `target_id` formats (`22023`) and sanitizes control characters / excessive length in `details`.
    - Restricts `customer` callers strictly to self-registration events (`NEW_PROFILE_SAVED`, `CUSTOMER_PROFILE_SUBMITTED`) on their own owned profiles (`42501`), and prevents `matchmaker` callers from recording admin-only governance actions.
* **Rollback Procedure:**
  Do not restore direct `authenticated` `INSERT` on `public.audit_events` without an anti-forgery `WITH CHECK`; restoring prior `00005` policy reopens `GMB-SEC-02`.

### `00015_harden_share_grants_and_approval_binding.sql`
* **Status:** Implemented under Task `T-043` (`GMB-SEC-03`). Applied and checksum-verified on configured staging PostgreSQL (`4c384b9e0fd14e69b34236311928974da8d8e0d0be56dd7aaaeacc58c116b3d8`).
* **Scope:**
  * Adds `recipient_profile_id UUID NULL REFERENCES public.profiles(id)` and index `idx_share_grants_recipient_profile` on `public.share_grants`.
  * Drops `share_grants_staff_manage` and `decisions_matchmaker_manage`, revokes direct write/TRUNCATE privileges from `PUBLIC`, `anon`, and `authenticated` on `public.share_grants` and `public.match_decisions`, leaving `SELECT`-only privilege for `authenticated` under RLS and full access for `service_role`.
  * Hardens `public.get_or_create_match_case` and `public.record_match_decision` (`search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC, anon`, `auth_is_account_active` check, verified `auth.uid()` actor binding).
  * Replaces `public.create_share_grant` (with optional `p_recipient_profile_id UUID DEFAULT NULL`) to require an active `matchmaker` role, non-null valid `match_case_id`, active eligible counterpart and subject profiles, latest `match_evaluations.mandatory_satisfied = TRUE`, non-stale `match_decisions.decision = 'approved'` by active Nadeem or audited admin override, recipient profile/phone binding, and persisted `candidate_consents` (`third_party_share`, `profile_intake`, and `photo_disclosure`/`photo_storage` when `'photo_link'` is requested), while reconstructing `approved_fields` and `disclosed_snapshot` strictly from persisted database columns under `OPEN-005`/`OPEN-011`.
  * Hardens `public.redeem_share_grant` to recheck revocation, expiry, subject/counterpart status and active accounts, persisted evaluation and Nadeem approval, purpose-specific consent state, authenticated wrong-recipient denial, and `OPEN-005` status downgrade masking on every redemption.
* **Rollback Procedure:**
  Do not restore `00007` self-referential `p_approved_fields`/`p_disclosed_snapshot` validation or direct authenticated table writes; reverting reopens `GMB-SEC-03`.

### `00016_reproducible_storage_and_photo_policies.sql`
* **Status:** Completed under Task `T-044` (`GMB-STOR-01`). Applied and checksum-verified on configured staging PostgreSQL (`f03816555c8c53048d07048b2220296c2e0cce4f453899ac83b1bf4183e381a4`); live authenticated HTTP Storage verification completed on 2026-11-30.
* **Scope:**
  * Adds `public.can_access_candidate_photo_object(p_bucket_id TEXT, p_object_name TEXT, p_operation TEXT)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated, service_role;`) validating bucket `candidate-photos`, immutable UUID object key shape (`private-photos/<profile_uuid>/<asset_uuid>.<jpg|jpeg|png|webp>`), `auth_is_account_active(auth.uid())`, role/profile ownership (`matchmaker`, `admin`, or profile `account_id`/`created_by`), and non-withdrawn `photo_storage` consent (`DELETE` remains allowed post-withdrawal/erasure for purge).
  * Creates 4 reproducible RLS policies on `storage.objects`: `candidate_photos_objects_select`, `candidate_photos_objects_insert`, `candidate_photos_objects_update_deny` (`USING (FALSE)`), and `candidate_photos_objects_delete`, paired with declarative `[storage.buckets.candidate-photos]` settings in `supabase/config.toml` without altering, creating, or granting Supabase-managed `storage.*` tables or triggers.
  * Replaces `00005` `public.profile_photos` customer policies (`photos_customer_own_select`, `photos_customer_own_insert`, `photos_customer_own_delete`) to bind `account_id` ownership, active account status, and active `photo_storage` consent.
* **Rollback Procedure:**
  Do not drop `storage.objects` policies without replacing them; prior live staging inspection found zero `storage.objects` policies (`[]`), so dropping them reopens `GMB-STOR-01`.

### `00017_harden_profile_matchmaker_uuid_assignment.sql`
* **Status:** Implemented under Task `T-045` (`GMB-PROF-02`). Applied and checksum-verified on configured staging PostgreSQL (`0a21716fbb4a16e657c72907cb2fc8cfbea5a441c57e93b26be2ef979984bdd6`).
* **Scope:**
  * Adds `public.validate_assigned_matchmaker_uuid(UUID)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated, service_role;`) verifying non-null UUID membership in `public.user_roles` (`matchmaker`, `admin`) joined to active `public.user_profiles`.
  * Hardens `profiles_customer_insert`, `profiles_customer_update`, `profiles_staff_insert`, and `profiles_staff_update` on `public.profiles` so customers must leave `assigned_matchmaker_id IS NULL` and staff direct writes cannot assign customer, suspended, or forged staff UUIDs.
  * Replaces `public.create_profile_bundle(jsonb, jsonb, jsonb, jsonb)` (`SET search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated, service_role;`) to reject unauthenticated/inactive/roleless callers (`42501`), reject non-UUID strings (`nadeem`, `usr-nadeem`, `GLS-*`) cleanly (`22023`), derive `assigned_matchmaker_id` from `auth.uid()` when omitted by active staff, forbid customer self-assignment of matchmakers (`42501`), and prevent non-admin matchmakers from forging another staff UUID.
* **Rollback Procedure:**
  Do not restore `00006` unvalidated `(p_profile->>'assigned_matchmaker_id')::UUID` casting or unpinned `SECURITY DEFINER` search_path; reverting reopens `GMB-PROF-02`.

### `00018_protect_internal_notes_staff_only.sql`
* **Status:** Implemented under Task `T-046` (`GMB-PROF-01`). Applied and checksum-verified on configured staging PostgreSQL (`d70d04dfb2cd796dc8ef39dc1750da686d2848a7723003e03ba285103b91f276`).
* **Scope:**
  * Revokes direct `SELECT`, `INSERT`, and `UPDATE` table privileges on `public.profiles` from `authenticated` and grants column-scoped `SELECT`, `INSERT`, and `UPDATE` strictly on the 36 non-`internal_notes` columns (`service_role` retains `ALL`).
  * Hardens `profiles_customer_insert` with `AND internal_notes IS NULL` and adds `trg_guard_profiles_internal_notes` (`public.guard_profiles_internal_notes_mutation()`).
  * Adds `SECURITY DEFINER SET search_path = public, pg_temp` RPCs `public.update_profile_details(TEXT, JSONB)` and `public.get_staff_profile_internal_notes(UUID[])` (revoked from `PUBLIC`, `anon`; granted to active `matchmaker`/`admin`/`service_role`), updates `public.create_profile_bundle` to reject customer `internal_notes` payloads (`42501 UNAUTHORIZED_INTERNAL_NOTES`) and omit `internal_notes` from customer responses, and includes `internal_notes` in staff-only `public.search_profiles_paginated`.
* **Rollback Procedure:**
  Do not re-grant `SELECT`/`INSERT`/`UPDATE` on `profiles.internal_notes` to `authenticated` clients without preserving per-role database isolation; doing so reopens customer `internal_notes` disclosure/tampering (`GMB-PROF-01`).

### `00019_revoke_excess_profiles_privileges.sql`
* **Status:** Implemented under Task `T-046` (`GMB-PROF-01`). Applied and checksum-verified on configured staging PostgreSQL (`d7b948fc4305236cfdac4b4485adf546c325f74c293e210caacd631baaae5e3b`).
* **Scope:**
  * Revokes residual default table-wide privileges (`DELETE`, `REFERENCES`, `TRIGGER`, `TRUNCATE`) on `public.profiles` from `PUBLIC`, `anon`, and `authenticated` (`REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;`) and re-applies the 36-column `SELECT`/`INSERT`/`UPDATE` grants from `00018` (`GRANT ALL` retained for `service_role`).
* **Rollback Procedure:**
  Do not restore broad table-wide grants on `public.profiles` for `authenticated` or `anon`.

### `00020_allow_postgres_owner_in_notes_trigger.sql`
* **Status:** Implemented under Task `T-046` (`GMB-PROF-01`). Applied and checksum-verified on configured staging PostgreSQL (`e55f49929f7b58b52ff9704c273bc5c869f046723164139b8c75956961d7abaa`).
* **Scope:**
  * Updates `public.guard_profiles_internal_notes_mutation()` to `SECURITY INVOKER SET search_path = public, pg_temp` while keeping `EXECUTE` revoked from `PUBLIC`, `anon`, and `authenticated`, permitting privileged DB owner/service connections and `postgres`-owned `SECURITY DEFINER` RPCs while rejecting non-staff `authenticated`/`anon` `internal_notes` mutations with `42501`.
* **Rollback Procedure:**
  Do not revert trigger security mode in a way that blocks table-owner migrations or re-allows non-staff `internal_notes` writes.

### `00021_add_trigram_search_indexes.sql`
* **Status:** Implemented under Task `T-048`. Applied and checksum-verified on configured staging PostgreSQL (`7c1dfa7d135369331b3c0077b3edbc38df46874b048341aaf7c52c51a89ca290`).
* **Scope:**
  * Enables `pg_trgm` (`CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public`) and adds GIN trigram indexes `idx_profiles_current_city_trgm` and `idx_profiles_caste_trgm` alongside descending keyset index `idx_profiles_keyset_desc (created_at DESC, id DESC)` to eliminate sequential scans in `search_profiles_paginated` `ILIKE` / `COUNT(*)` queries and eliminate `Incremental Sort` on keyset pagination.
* **Rollback Procedure:**
  Drop the three additive indexes (`DROP INDEX IF EXISTS ...`) only if replacing them with equivalent search indexing; zero table data or RLS policies are altered.











