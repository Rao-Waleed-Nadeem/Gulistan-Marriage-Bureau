# Current Source Audit — 2026-11-29

**Status:** NOT RELEASE-READY — confirmed source-level P0 security defects remain.  
**Repository:** `Rao-Waleed-Nadeem/Gulistan-Marriage-Bureau`  
**Inspected ref:** `main` at `010479be7a284bb829072f9274d1bf4b9eb623b2`  
**Audit type:** Read-only GitHub source and documentation review.  
**Important limitation:** This audit did not connect to Supabase, execute SQL, run the repository test suite, inspect the live Storage dashboard, perform penetration testing, or verify a production deployment. It establishes what is present in the inspected Git commit, not what is deployed in a cloud environment.

## 1. Executive conclusion

The repository contains a substantial application, 12 sequential SQL migrations, backend/frontend tests, operational scripts and a previous refactoring programme. The earlier claim that the repository is merely a database foundation is incomplete.

However, the presence of migrations and tests does not establish safe end-to-end behavior. The current source contains two confirmed authorization weaknesses, a further controlled-disclosure authorization gap, an unverified Storage policy boundary and profile persistence defects. The application must not be treated as production-ready.

The current source-level verdict is:

- **Confirmed P0:** authenticated customer search can return a broad set of profile attributes without recipient-specific approved disclosure.
- **Confirmed P0:** authenticated users can insert audit rows with a fabricated `actor_role`, despite the actor ID being constrained.
- **Confirmed P0:** share-grant creation trusts a caller-supplied approved-field list and snapshot without checking the persisted Nadeem match decision.
- **P0 release blocker / not independently verified:** Storage object policies are deliberately left to external Supabase configuration; the repository alone does not prove deployed policies exist or are correct.
- **Confirmed P1:** profile internal-note updates map to a non-existent/wrong column name.
- **Confirmed P1 risk:** profile intake contains hardcoded/non-UUID matchmaker identity fallbacks in a path mapped to a UUID database column.
- **Documentation defect:** the root agent prompt and documentation indexes contain stale or conflicting implementation-state claims.

## 2. Evidence standard

| Label | Meaning |
|---|---|
| Confirmed in source | The relevant implementation or defect is directly visible in the inspected commit. |
| Not verified live | The repository does not establish the state of the deployed provider/service. |
| Documented claim | A README, task completion entry or agent report says something happened; it is not independent proof. |
| Historical | Accurate only for the cited older commit/date unless re-verified. |
| Owner action | Requires Nadeem's provider access, business decision or explicit authorization. |

No finding in this document should be closed solely because an agent changes code or reports that tests passed. The task must include relevant negative tests and reproducible evidence.

## 3. Confirmed findings

### GMB-SEC-01 — Customer search RPC returns data beyond a recipient-approved disclosure

**Severity:** P0  
**Evidence:**
- `backend/migrations/00012_search_indexes_and_server_pagination.sql`
- `backend/tests/migration_00012.test.js`
- `backend/docs/refactor/03-ACCEPTANCE-AND-RELEASE-GATES.md`

The `public.search_profiles_paginated` function is `SECURITY DEFINER` and grants EXECUTE to `authenticated`. For non-staff callers it limits results to profiles in `active` or `introduction_authorized` status, pseudonymizes names and hides monthly income. Those are useful controls.

However, the non-staff projection still returns religion, aqeedah, caste, city, education, occupation and the primary photo's `storage_path`. The function does not bind the result to a specific recipient, a persisted match decision, a recipient-specific disclosure grant or a field-level approved snapshot. The current SQL therefore permits an authenticated customer to enumerate a broad set of active profiles and receive attributes that have not been demonstrated as approved for that recipient.

The function's tests primarily inspect SQL text and page bounds; they do not establish real role-based data disclosure against PostgreSQL.

**Required remediation:**
1. Trace every caller and document the staff search and customer recommendation use cases separately.
2. Restrict full candidate search to authorized staff, or provide a separately designed customer endpoint that returns only the exact owner-approved, recipient-specific projection.
3. Derive approved disclosure from trusted persisted records; never trust a client-supplied list of approved fields.
4. Never return raw private Storage paths from a customer-facing search function.
5. Add PostgreSQL integration tests for anon, two distinct customers, matchmaker and admin, including cross-recipient and unapproved-field negative cases.
6. Revoke unnecessary EXECUTE grants and verify effective privileges after migration.

**Do not** solve this by merely hiding fields in React or by weakening/removing the negative tests.

**Remediation Update (`T-041` / 2026-11-29):**
- **Status:** Remediated at database, repository, and caller layers (`backend/migrations/00013_restrict_search_and_customer_disclosure.sql`, `frontend/src/lib/repositories.ts`, `frontend/src/lib/profiles.ts`, `frontend/src/hooks/useProfiles.ts`, `frontend/src/App.tsx`, `frontend/src/features/customer/CustomerPortal.tsx`, `frontend/src/components/ui/ProfileCard.tsx`).
- **Evidence:**
  - `Verified against live staging`: Migration `00013` applied atomically (`checksum: ed561e2a673e8629fec7fd4dc63a2b414eb5887d90a7069919a0868b2b780f43`) and verified read-only across `00001`–`00013`; live PostgreSQL `pg_proc` catalog confirmed `search_path=public, pg_temp` and zero `PUBLIC`/`anon` `EXECUTE` grants on `search_profiles_paginated`, `get_customer_recommendations`, `auth_has_role`, `auth_is_account_active`, and `auth_is_staff`; rolled-back role-switched tests (`backend/tests/t041_search_disclosure.test.js`) verified denial for `anon`, `customer A`, `customer B`, and `suspended staff`, persisted decision/evaluation/consent enforcement on `get_customer_recommendations` with zero raw photo Storage paths or PII leakage, preserved staff search for `matchmaker`, `admin`, and `service_role`, and live PostgREST `anon` gateway denial. Overall repository release verdict remains `NOT RELEASE-READY` while `T-042`–`T-046` remain open.

### GMB-SEC-02 — Audit-event INSERT policy permits forged actor roles

**Severity:** P0  
**Evidence:**
- `backend/migrations/00001_initial_schema_baseline.sql` grants authenticated users SELECT and INSERT on `public.audit_events`.
- `backend/migrations/00005_auth_lifecycle_ownership_and_audit.sql` recreates `audit_events_insert`.
- `backend/tests/migration_00005.test.js` checks actor ID binding but not actor-role binding.

Migration 00005 correctly requires `actor_id = auth.uid()` and an active account. It removes the earlier ability to insert a NULL actor ID. However, the policy does not constrain `actor_role`. Because authenticated users retain direct INSERT privilege, a customer can attempt to insert an event using their own UUID while setting `actor_role = 'admin'` (or another privileged label) and fabricating the action/details.

The trusted `record_audit_event()` RPC derives the role from `user_roles`, but that does not make the separate direct INSERT path safe.

**Required remediation:**
1. Remove direct authenticated INSERT access to `audit_events`, or constrain all actor-controlled columns through a policy that cannot be spoofed.
2. Route writes through a trusted server-side function that derives actor ID and role from the verified session and protected role table.
3. Restrict function execution and validate target/action inputs.
4. Add real PostgreSQL negative tests proving a customer cannot forge admin/staff actor roles, actor IDs or trusted actions.
5. Verify staff audit events still work and the audit trail remains append-only.

**Remediation Update (`T-042` / 2026-11-29):**
- **Status:** Remediated at PostgreSQL and repository layers (`backend/migrations/00014_harden_audit_events_and_rpc.sql`, `frontend/src/lib/repositories.ts`, `frontend/src/App.tsx`).
- **Evidence:**
  - `Verified against live staging`: Migration `00014` applied atomically (`checksum: 8973176eca54770eb5292819e9f92a0b3c74636981e3e425319d79a6716ecd76`) and verified read-only across `00001`–`00014`; live `information_schema.role_table_grants` confirmed only `SELECT` remains for `authenticated` on `public.audit_events` (`audit_events_insert` dropped); live `pg_proc` confirmed `record_audit_event` pins `search_path=public, pg_temp` without `PUBLIC`/`anon` `EXECUTE`; rolled-back PostgreSQL tests (`backend/tests/t042_audit_forgery.test.js`) verified direct `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` denials, role/action forgery blocks across `anon`, `customer A`, `customer B`, orphan user, `suspended staff`, and `matchmaker`, trusted server-bound `record_audit_event` writes for `customer`, `matchmaker`, `admin`, and `service_role`, continued internal `SECURITY DEFINER` RPC audit writes (`update_profile_preferences`), and live PostgREST `anon` gateway denial. Overall repository release verdict remains `NOT RELEASE-READY` while `T-043`–`T-046` remain open.

### GMB-SEC-03 — Share-grant RPC does not prove persisted Nadeem approval

**Severity:** P0  
**Evidence:** `backend/migrations/00007_storage_and_share_grants_enhancements.sql`

The `create_share_grant` RPC accepts both `p_approved_fields` and `p_disclosed_snapshot) from its caller. It checks that the snapshot's keys appear in the caller-provided approved-fields array, checks that the caller has the matchmaker role, and checks the profile's status. It does not establish that those fields were approved in a persisted Nadeem decision for the relevant match case and recipient. The RPC also reads `photo_permission_granted` into a variable without using that value as a gate in this function.

The key check is circular: the same caller supplies both the purported approval list and the snapshot being validated.

**Required remediation:**
1. Derive the actor, match case, latest evaluation and approval decision from trusted database records.
2. Verify the decision was made by the authorized Nadeem identity under the approved role model and applies to this exact pair.
3. Derive the allowed fields and recipient from persisted consent/disclosure state; do not accept client authority claims.
4. Recheck current profile status and relevant consent at issuance and redemption.
5. Add negative tests for unapproved pairs, stale decisions, wrong recipients, withdrawn consent and injected fields.

**Remediation Update (`T-043` / 2026-11-29):**
- **Status:** Remediated at PostgreSQL, repository, and UI modal boundaries (`backend/migrations/00015_harden_share_grants_and_approval_binding.sql`, `frontend/src/lib/disclosure.ts`, `frontend/src/lib/repositories.ts`, `frontend/src/components/matching/ControlledSharingModal.tsx`, `frontend/src/features/matchmaker/NadeemDashboard.tsx`).
- **Evidence:**
  - `Verified against live staging`: Migration `00015` applied atomically (`checksum: 4c384b9e0fd14e69b34236311928974da8d8e0d0be56dd7aaaeacc58c116b3d8`); live `information_schema.role_table_grants` confirmed `authenticated` holds `SELECT`-only privilege on `public.share_grants` and `public.match_decisions` (direct `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` and staff manage policies dropped); `pg_proc` confirmed hardened `search_path=public, pg_temp` and revoked `PUBLIC`/`anon` `EXECUTE` ACLs on `create_share_grant`, `revoke_share_grant`, `record_match_decision`, and `get_or_create_match_case`; rolled-back live PostgreSQL tests (`backend/tests/t043_share_grants_binding.test.js`) verified unapproved/ineligible/stale/forged-decider blocks, recipient & phone binding, withdrawn `third_party_share`/`profile_intake`/`photo_disclosure` consent denials, field-injection rejection, server-derived `disclosed_snapshot` under `OPEN-005`/`OPEN-011`, and live redemption rechecks across `anon`, `customer A`, unrelated `customer C`, `matchmaker`, suspended matchmaker, `admin`, and PostgREST `anon` gateway. Overall repository release verdict remains `NOT RELEASE-READY` while `T-044`–`T-046` remain open.

### GMB-STOR-01 — Private Storage policies are not reproducibly established by repository migrations

**Severity:** P0 release gate; live state **not verified**  
**Evidence:** `backend/migrations/00007_storage_and_share_grants_enhancements.sql`

Migration 00007 explicitly states that bucket provisioning and Storage object policies must be configured through the Supabase Storage interface and that the migration deliberately does not create or alter Storage policies. The task queue's historical completion entry says Storage RLS was implemented, but the migration itself does not contain those policies.

This is not proof that the live Supabase project has no policies. It means the repository does not provide sufficient source-controlled evidence to reproduce and independently review the deployed policy set.

**Required remediation:**
1. Inspect the actual configured bucket and `storage.objects` policies in an authorized development/staging project.
2. Record the exact policy definitions and ownership conditions in source-controlled documentation or supported migrations.
3. Test anonymous, unrelated customer, profile owner, matchmaker and admin upload/read/delete behavior against the real Storage service.
4. Verify private bucket settings, allowed MIME types, size limits, signed URL expiry and revocation.
5. Do not claim this gate passed without live negative tests.

**Status Update (`T-044` / 2026-11-30 — Remediated and `Verified against live staging`):**
- Prior read-only staging inspection before `00016` confirmed bucket `candidate-photos` existed (`public = false`, `file_size_limit = 5242880`, `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp']`, `storage.buckets` and `storage.objects` `rowsecurity = true`), **but `pg_policies WHERE schemaname = 'storage'` was empty (`[]`)**.
- Remediated across source control, staging DB, and client photo lifecycle:
  - Declarative `[storage.buckets.candidate-photos]` in `supabase/config.toml` and applied migration `backend/migrations/00016_reproducible_storage_and_photo_policies.sql` (SHA-256 `f03816555c8c53048d07048b2220296c2e0cce4f453899ac83b1bf4183e381a4`: `public.can_access_candidate_photo_object()`, 4 `storage.objects` policies, and hardened `public.profile_photos` policies without altering `storage.*` tables or triggers).
  - Hardened `frontend/src/lib/photos.ts`: `cacheControl: '0'` on upload, raw `storagePath` suppression in `resolveCandidatePhotoUrl`, and `executeCandidatePrivacyErasureAsync` purging Storage objects via `.remove()` before calling `execute_candidate_privacy_erasure` RPC (failing closed on residual unpurged paths so `profile_photos` metadata is never deleted while binary files remain).
- **Evidence (`Verified against live staging`):** After staging `SUPABASE_SERVICE_ROLE_KEY` was provisioned on 2026-11-30, full un-mocked `backend/tests/t044_storage_policies.test.js` (`5/5` passed, `0` skipped) and `npm --prefix backend test` (`200/200` passed, `0` skipped) verified anonymous, unrelated customer (`customer B`), suspended staff, profile owner (`customer A`), matchmaker, and admin flows across live PostgreSQL and live Storage HTTP (including MIME/5MiB rejection, non-UUID & path-traversal rejection, upsert overwrite denial, `createSignedUrl` expiry wait `200 -> 400`, consent withdrawal denials, physical HTTP purge, and pre-issued uncached signed URL `400` post-purge). Overall repository verdict remains `NOT RELEASE-READY` while `T-045`–`T-046` and remaining P1/P2 release gates remain open.

### GMB-PROF-01 — Internal notes update uses the wrong database column

**Severity:** P1  
**Evidence:** `frontend/src/lib/repositories.ts`; `frontend/src/lib/profiles.ts`; `backend/migrations/00001_initial_schema_baseline.sql`

The repository update mapper assigns `patch.notes = updates.internalNotes`, while the database column and row mapper use `internal_notes`. This can make internal-note updates fail or be ignored by PostgREST.

**Required remediation:** Map to the real column, add repository integration coverage for update/read round-trip, and verify staff-only authorization for internal notes.

**Remediation Update (`T-046` / 2026-11-30):**
- **Status:** Remediated across repository, UI guards, and PostgreSQL column privileges/triggers/RPCs (`frontend/src/lib/repositories.ts`, `frontend/src/features/matchmaker/ProfileWizard.tsx`, `frontend/src/components/ui/ProfileDetailModal.tsx`, `backend/migrations/00018_protect_internal_notes_staff_only.sql`, `00019_revoke_excess_profiles_privileges.sql`, `00020_allow_postgres_owner_in_notes_trigger.sql`).
- **Evidence:**
  - `Observed in source` & `Reproduced by automated test`: `ProfileRepositoryImpl.updateProfileDetails()` replaces `patch.notes` with `patch.internal_notes` (zero `any`, whitespace normalized/cleared to `null`), calls hardened `update_profile_details` RPC (preserving all unrelated fields), replaces wildcard `*` profile selects with `PROFILE_SAFE_SELECT_COLUMNS` excluding `internal_notes`, hydrates staff internal notes via `get_staff_profile_internal_notes` / `search_profiles_paginated`, blocks customer `create` internal-note injection, and `ProfileWizard.tsx`/`ProfileDetailModal.tsx` fail closed (`201/201` frontend tests passing, `tsc --noEmit` 0 errors, `vite build` clean).
  - `Verified against live staging`: Migrations `00018`–`00020` applied transactionally and verified `20/20` read-only via `--verify-only` (`pendingCount: 0`); `backend/tests/t046_internal_notes.test.js` (`4/4` passing, `0` skipped) and `npm --prefix backend test` (`208/208` passing, `0` skipped) verified column-level `internal_notes` read/write revocation, trigger enforcement (`42501`), staff create/update/read round-trips preserving unrelated fields, customer/roleless/suspended-staff/`anon` denials across live PostgreSQL and live PostgREST HTTP. Overall repository release verdict remains `NOT RELEASE-READY` until remaining operational P1/P2 release gates (live 100k DB benchmark, PITR restore drill, verified contact config, `OPEN-015` policy decision, owner acceptance) are completed.

### GMB-PROF-02 — Matchmaker identity has hardcoded and non-UUID fallback values

**Severity:** P1 data-integrity risk  
**Evidence:**
- `frontend/src/features/matchmaker/ProfileWizard.tsx` assigns `assignedMatchmakerId: 'nadeem'`.
- `frontend/src/lib/repositories.ts` contains a fallback `'usr-nadeem'`.
- `frontend/src/lib/profiles.ts` maps `assignedMatchmakerId` to `assigned_matchmaker_id`.
- The SQL column `profiles.assigned_matchmaker_id` is UUID-typed.

The wizard contains a hardcoded human-readable identity and the repository fallback is also not a UUID. The authenticated session UUID must be the only source of a persisted staff foreign key. The exact create path and behavior when the session is absent must be covered by integration tests before the task is closed.

**Required remediation:** Remove fabricated identity fallbacks from backend mode, derive the assigned staff UUID from the verified session/trusted backend, and reject staff-only creation without a valid staff identity. Keep demo fixtures isolated from production writes.

**Remediation Update (`T-045` / 2026-11-30):**
- **Status:** Remediated across UI, DTO mapper, repository, and PostgreSQL RPC/RLS (`frontend/src/features/matchmaker/ProfileWizard.tsx`, `frontend/src/App.tsx`, `frontend/src/lib/profiles.ts`, `frontend/src/lib/repositories.ts`, `backend/migrations/00017_harden_profile_matchmaker_uuid_assignment.sql`).
- **Evidence:**
  - `Observed in source` & `Reproduced by automated test`: `ProfileWizard.tsx` no longer hardcodes `'nadeem'` or `'usr-nadeem'`, accepting `session` from `App.tsx`; `isCanonicalUuid` + `profileDTOToRow` reject non-UUID matchmaker strings; `ProfileRepositoryImpl.create` enforces canonical UUID session IDs for backend calls, derives `assignedMatchmakerId` from verified staff session UUID (never `'usr-nadeem'`), forces `null` for customer self-service, surfaces real `create_profile_bundle` RPC errors, and keeps demo fixtures strictly isolated (`repositories.test.ts`, `profiles.test.ts` — `200/200` frontend tests passing).
  - `Verified against live staging`: Migration `00017` applied atomically (`checksum: 0a21716fbb4a16e657c72907cb2fc8cfbea5a441c57e93b26be2ef979984bdd6`) and verified read-only (`17/17`); `backend/tests/t045_matchmaker_uuid.test.js` (`4/4` passing, `0` skipped) and `npm --prefix backend test` (`204/204` passing, `0` skipped) verified live PostgreSQL role-switched RLS/RPC and live PostgREST HTTP `create_profile_bundle` across `anon`, roleless user, `suspended staff`, `customer`, `matchmaker`, and `admin` (rejecting `'nadeem'`, `'usr-nadeem'`, `GLS-*`, cross-staff forgery, customer assignment, and invalid staff UUIDs). Overall repository release verdict remains `NOT RELEASE-READY` while `T-046` and remaining P1/P2 gates remain open.

## 4. Documentation and agent workflow defects

1. Root `agent-prompt.md` says migrations 00007–00012 are pending. This is stale relative to the current repository task history and the owner's latest deployment statement. GitHub source inspection cannot verify live migration history; the agent must use read-only migration verification against the configured environment.
2. `backend/docs/README.md` says no production backend implementation or authoritative migrations were found, which is false as a description of the current repository. It also describes the old concierge-only intake decision, conflicting with the current owner-confirmed assisted and self-service model.
3. `backend/README.md` repeats the outdated concierge-only intake policy.
4. `backend/docs/refactor/README.md` still points to a second universal prompt, creating two competing repeat-use entry points.
5. Historical audit and release reports contain dated claims. Preserve them as history, but never treat their completion statements as current live verification.

## 5. Documentation disposition

| Path | Action | Reason |
|---|---|---|
| `AGENTS.md` | Preserve | Repository-wide operating constraints. |
| Root `agent-prompt.md` | Replace with canonical repeat-use prompt | Current content is stale and task-specific. |
| `backend/AGENT_TASK_QUEUE.md` | Extend with T-041 onward | T-001–T-040 are historical completed tasks; new source findings need explicit work items. |
| `backend/docs/README.md` | Update | Correct repository state and owner decisions. |
| `backend/docs/refactor/01` and `05` | Preserve as historical audits | Preserve dated source evidence and evolution. |
| `backend/docs/refactor/02`–`04` | Preserve and maintain | Blueprint, gates and owner actions remain useful. |
| `backend/docs/refactor/UNIVERSAL-AGENT-PROMPT.md` | Remove after consolidating its useful rules into root `agent-prompt.md` | Avoid duplicate repeat-use instructions. |
| `backend/docs/14-release-readiness-review.md` | Add current status notice | Historical completion claims are not current release approval. |

Do not delete migrations, tests, source code, historical reports, SRS, owner decisions or evidence merely to reduce the file count.

## 6. Required remediation order

The task queue is authoritative for task status and dependencies. The initial sequence is:

1. **T-041 — Restrict customer-facing profile search and disclosure projection (P0).**
2. **T-042 — Close direct audit-event role forgery (P0).**
3. **T-043 — Bind share grants to persisted Nadeem approval and recipient-specific consent (P0).**
4. **T-044 — Reproducibly define and live-verify private Storage policies (P0).**
5. **T-045 — Correct profile matchmaker UUID assignment (P1).**
6. **T-046 — Correct internal-notes persistence mapping (P1).**

Each task is one Antigravity run and one focused commit. Do not combine unrelated fixes.

## 7. Release decision

**Current verdict: NOT RELEASE-READY.**

The GitHub source review confirms unresolved P0 security issues. Live Supabase authorization, Storage policy state, migration history, actual integration behavior, real 100,000-active-profile PostgreSQL capacity and recovery remain unverified by this audit. Unit tests, build output, historical task completion entries and an agent's own report do not replace those checks.

No production deployment, real-customer onboarding or real-data migration should be authorized on the basis of this source audit.
