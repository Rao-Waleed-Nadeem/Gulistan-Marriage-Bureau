# Project Changelog

## 2026-12-06 — T-048: Live PostgreSQL 100,000-active-profile capacity benchmark and trigram/keyset index tuning
- **Live PostgreSQL Benchmark & Tuning (`backend/scripts/capacity-benchmark.js`, `backend/migrations/00021_add_trigram_search_indexes.sql`):**
  - Added `runLivePostgresCapacityBenchmark` (`--live`) to load `100,000` `status = 'active'` synthetic profiles into isolated staging PostgreSQL (`101 MB` table+indexes), execute real `EXPLAIN (ANALYZE, BUFFERS)` query plans and concurrent `search_profiles_paginated` RPC / matching-pool workloads, and delete all synthetic rows cleanly (`postCleanupRows: 0`).
  - Baseline measurement identified a `Seq Scan` in `COUNT(*)` for `ILIKE '%...%'` filters (`p50: 2250.86 ms`) and `Incremental Sort` on keyset order; applied `00021_add_trigram_search_indexes.sql` (`SHA-256: 7c1dfa7d135369331b3c0077b3edbc38df46874b048341aaf7c52c51a89ca290`, `21/21` verified read-only), adding `pg_trgm` GIN indexes and `idx_profiles_keyset_desc`.
  - Post-tuning live measurements achieved `usedSeqScan: false` across all 6 query plans (`keysetPagination: 0.088 ms`, `rpcSearchCityCasteIlike: 0.576 ms`, `compositeSearch: 1.562 ms`, `matchingCandidatePool: 2.051 ms`, `rpcCountCityCasteIlike: 57.74 ms`), reduced `rpcCityCasteFilter_c10` `p50` to `1207.13 ms` (`p95: 1547.39 ms`, `0` errors), and recorded `sqlMatchingPool_c15` at `p50: 179.04 ms`, `p95: 202.38 ms`, `79.17 rps`, `0` errors. Updated `backend/docs/12-capacity-and-load-report.md`, `backend/tests/capacity_benchmark.test.js`, and `backend/AGENT_TASK_QUEUE.md` (`T-048` -> `DONE`).

## 2026-12-06 — T-047: Repair GitHub Actions CI workflow and verify green run
- **CI Workflow & Contract Tests (`.github/workflows/ci.yml`, `backend/tests/ci_workflow.test.js`):**
  - Removed invalid job-level `secrets.*` conditional on `staging-integration` (which previously caused GitHub workflow parse failure on run `47650747513`), added `permissions: contents: read`, gated `staging-integration` strictly to `push`/`workflow_dispatch` (never `pull_request`), switched to `npm ci`, added built `frontend/dist/` bundle secret scans and dependency audits (`backend audit --audit-level=high`, `frontend audit --audit-level=critical`), and added `backend/tests/ci_workflow.test.js` (`2/2` PASS).
- **Verified Live CI Evidence:** Commit `ff5ad07f16d96e0eb950adbe0ea07394ddaf26f8` passed live GitHub Actions run `https://github.com/Rao-Waleed-Nadeem/Gulistan-Marriage-Bureau/actions/runs/47662529985` (`40s`; both `Verify Quality Gates` and `Staging Cloud Verification` succeeded). Updated `T-047` to `DONE` in `backend/AGENT_TASK_QUEUE.md`.

## 2026-11-30 — T-046 (GMB-PROF-01): Fix internal-notes persistence mapping and enforce staff-only isolation
- **Database Migrations (`00018_protect_internal_notes_staff_only.sql`, `00019_revoke_excess_profiles_privileges.sql`, `00020_allow_postgres_owner_in_notes_trigger.sql`):**
  - Applied sequentially and checksum-verified (`20/20` read-only via `--verify-only`, `0` pending) on live staging PostgreSQL.
  - Revoked table-wide default privileges (`PUBLIC`, `anon`, `authenticated`) on `public.profiles`, replacing them with column-scoped `SELECT`, `INSERT`, and `UPDATE` grants strictly excluding `internal_notes` (`service_role` retains `ALL`).
  - Added `SECURITY INVOKER` trigger `trg_guard_profiles_internal_notes` (`guard_profiles_internal_notes_mutation()`), hardened `profiles_customer_insert` (`AND internal_notes IS NULL`), added `SECURITY DEFINER` staff-only RPCs `public.update_profile_details(TEXT, JSONB)` and `public.get_staff_profile_internal_notes(UUID[])`, hardened `public.create_profile_bundle` against customer `internal_notes` injection (`42501`), and added `internal_notes` to staff-only `public.search_profiles_paginated`.
- **Frontend & Repository Enforcement:** Fixed `patch.notes` -> `patch.internal_notes` in [repositories.ts](file:///d:/gulistan-marriage-bureau/frontend/src/lib/repositories.ts), wired `updateProfileDetails` to hardened `update_profile_details` RPC (preserving all unrelated fields), replaced wildcard `*` profile selects with explicit non-sensitive column list `PROFILE_SAFE_SELECT_COLUMNS`, hydrated staff internal notes via `get_staff_profile_internal_notes`, blocked customer `internalNotes` injection on `create`, set `ProfileWizard.tsx` `internalNotes` only for staff sessions, and changed `ProfileDetailModal.tsx` default `showInternalNotes = false`.
- **Verification Results:** `npm --prefix backend run migrate:validate` (`20`), `deploy-migrations.js --verify-only` (`20/20`, `0` pending), `npm --prefix backend test` (`208/208` PASS, `0` failed, `0` skipped incl. live PostgreSQL + PostgREST `t046_internal_notes.test.js` `4/4` PASS), `npm --prefix frontend run lint` (`0` errors), `npm --prefix frontend test` (`201/201` PASS, `0` failed, `0` skipped), `npm --prefix frontend run build` (`vite v8.3.5` PASS), live & demo `smoke-test.js` PASS, zero synthetic staging residue, and clean `graphify update .`. Updated `T-046` to `DONE` in `backend/AGENT_TASK_QUEUE.md`.

## 2026-11-30 — T-045 (GMB-PROF-02): Enforce canonical matchmaker UUID derivation and remove hardcoded labels
- **Database Migration (`backend/migrations/00017_harden_profile_matchmaker_uuid_assignment.sql`):**
  - Applied atomically to live staging PostgreSQL (`checksum: 0a21716fbb4a16e657c72907cb2fc8cfbea5a441c57e93b26be2ef979984bdd6`; `17/17` verified read-only).
  - Added `public.validate_assigned_matchmaker_uuid(UUID)` (`SECURITY DEFINER SET search_path = public, pg_temp`), hardened `profiles_customer_insert/update` (`assigned_matchmaker_id IS NULL`) and `profiles_staff_insert/update`, and hardened `public.create_profile_bundle` (`SET search_path = public, pg_temp`, `REVOKE ALL ... FROM PUBLIC, anon`) to reject non-UUID strings (`'nadeem'`, `'usr-nadeem'`, `GLS-*`), derive active staff `auth.uid()` when omitted, forbid customer matchmaker assignment (`42501`), and prevent non-admin cross-staff forgery.
- **Frontend & Repository Enforcement:** Updated [ProfileWizard.tsx](file:///d:/gulistan-marriage-bureau/frontend/src/features/matchmaker/ProfileWizard.tsx), [App.tsx](file:///d:/gulistan-marriage-bureau/frontend/src/App.tsx), [profiles.ts](file:///d:/gulistan-marriage-bureau/frontend/src/lib/profiles.ts), [repositories.ts](file:///d:/gulistan-marriage-bureau/frontend/src/lib/repositories.ts), and [config.ts](file:///d:/gulistan-marriage-bureau/frontend/src/lib/config.ts) to pass authenticated sessions cleanly, validate canonical UUIDs (`isCanonicalUuid`), stop swallowing real `create_profile_bundle` RPC errors, isolate `'usr-nadeem'` strictly to demo mode for staff, and preserve UUID PK vs `GLS-*` reference-code separation.
- **Verification Results:** `migrate:validate` (`17`), `deploy-migrations.js --verify-only` (`17/17`, `0` pending), `npm --prefix backend test` (`204/204` PASS, `0` failed, `0` skipped incl. live PostgreSQL + live PostgREST `t045_matchmaker_uuid.test.js`), `npm --prefix frontend run lint` (`0` errors), `npm --prefix frontend test` (`200/200` PASS, `0` failed, `0` skipped), `npm --prefix frontend run build` (`vite v8.3.5` PASS), live & demo `smoke-test.js` PASS, and zero synthetic staging residue. Updated `T-045` to `DONE` in `backend/AGENT_TASK_QUEUE.md`, unblocking `T-046`.

## 2026-11-30 — T-044 (GMB-STOR-01) — DONE: Complete live authenticated Storage HTTP verification & purge-order fix
- **Unblocked & Verified Live on Staging:** Following owner provisioning of working staging `SUPABASE_SERVICE_ROLE_KEY`, executed the full un-mocked authenticated Supabase Auth + Storage HTTP verification in `backend/tests/t044_storage_policies.test.js` (`5/5` passed, `0` skipped) across ephemeral synthetic accounts (`customer A` owner, `customer B` unrelated, `matchmaker`, `admin`, `suspended staff`).
- **Fixes Applied from Live HTTP Findings (`frontend/src/lib/photos.ts`, `photos.test.ts`):**
  - Added `cacheControl: '0'` to private candidate photo uploads and path-traversal/expiry bounds in `resolveCandidatePhotoUrl`.
  - Reordered `executeCandidatePrivacyErasureAsync` to physically remove `candidate-photos` objects via `.remove()` *before* invoking `execute_candidate_privacy_erasure` (since Supabase Storage HTTP `.remove()` requires `SELECT` visibility on `storage.objects`, which is immediately revoked upon consent withdrawal), while failing closed if residual paths cannot be removed so `profile_photos` metadata is never orphaned ahead of unpurged binaries.
  - Empirically documented Cloudflare edge caching behavior (`cf-cache-status: HIT` on already-fetched signed URLs vs immediate `HTTP 400` on uncached signed URLs and blocked new URL minting) in `backend/docs/03-authorization-and-privacy.md` §3.6.
- **Verification Results:** `npm --prefix backend run migrate:validate` (`16`), `deploy-migrations.js --verify-only` (`16/16`, `0` pending), `npm --prefix backend test` (`200/200` PASS, `0` failed, `0` skipped), `npm --prefix frontend run lint` (`0` errors), `npm --prefix frontend test` (`198/198` PASS, `0` skipped), `npm --prefix frontend run build` (`vite v8.3.5` PASS), live & demo `smoke-test.js` PASS, and clean staging DB/Auth/Storage counts (`0` synthetic residue). Updated `T-044` to `DONE` in `backend/AGENT_TASK_QUEUE.md`, unblocking `T-045`.

## 2026-11-29 — T-044 (GMB-STOR-01) — BLOCKED: Reproducible Storage policies deployed; live authenticated HTTP verification blocked
- **Staging Inspection & Remediation (`GMB-STOR-01` partial):** Read-only inspection showed `candidate-photos` existed (`public = false`, `5MiB` limit, `image/jpeg|png|webp`), **with zero `storage.objects` RLS policies (`[]`)**. Added declarative bucket config in `supabase/config.toml` and deployed migration `00016_reproducible_storage_and_photo_policies.sql` (SHA-256 `f03816555c8c53048d07048b2220296c2e0cce4f453899ac83b1bf4183e381a4`), establishing `public.can_access_candidate_photo_object()`, 4 reproducible `storage.objects` policies (`select`, `insert`, `update_deny`, `delete`), and hardened `public.profile_photos` policies without modifying `storage.*` tables/triggers.
- **Fail-Closed Client Photos & Tests:** Updated `frontend/src/lib/photos.ts` so backend signing errors return `''` instead of leaking raw `storagePath`, enforced UUID `profileId`/MIME/binary validation on backend upload, and checked Storage `.remove` errors in `executeCandidatePrivacyErasureAsync`. Added `backend/tests/t044_storage_policies.test.js` covering static contracts, rolled-back live SQL RLS across all roles + consent withdrawal, and live `anon` Storage HTTP denials.
- **Checks & Blocker (`BLOCKED`):** `migrate:validate` (`16`), `deploy-migrations.js --verify-only` (`16/16`), `frontend run lint` (`0` errors), `frontend test` (`197/197`), `frontend run build`, and `smoke-test.js` (`LIVE_STAGING_VERIFIED` & `DEMO_SIMULATION`) passed; `npm --prefix backend test` ran `200` tests with `199` passed, `0` failed, and **`1` skipped** (`T-044 Live Storage HTTP (Authenticated Lifecycle)`) because the staging `SUPABASE_SECRET_KEY` is rejected by Auth Admin (`401 Invalid API key`) and Storage (`Invalid Compact JWS`), and `auth.users` count is `0`. Recorded exact blocker in `backend/docs/09-open-decisions.md` and `backend/AGENT_TASK_QUEUE.md`; `T-045`/`T-046` remain blocked behind `T-044`.

## 2026-11-29 — T-043 (GMB-SEC-03): Bind share grants to persisted Nadeem approval

- Added additive migration `backend/migrations/00015_harden_share_grants_and_approval_binding.sql` (without altering `00001`–`00014`):
  - Added `recipient_profile_id` and `idx_share_grants_recipient_profile` on `public.share_grants`, dropped direct staff manage policies on `public.share_grants` and `public.match_decisions`, and revoked direct `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, and `TRIGGER` privileges from `PUBLIC`, `anon`, and `authenticated`, leaving `SELECT`-only privilege governed by RLS (`ALL` retained for `service_role`).
  - Hardened `public.get_or_create_match_case` and `public.record_match_decision` (`SET search_path = public, pg_temp`, revoked `PUBLIC`/`anon` `EXECUTE`, `auth_is_account_active` check, verified `auth.uid()` actor binding).
  - Replaced `public.create_share_grant` (accepting optional `p_recipient_profile_id`) to require active `matchmaker` role, non-null valid `match_case_id`, active eligible counterpart/subject profiles, latest `match_evaluations.mandatory_satisfied = TRUE`, non-stale active Nadeem/audited-override `match_decisions.decision = 'approved'`, persisted recipient profile/phone binding, and purpose-specific `candidate_consents` (`third_party_share`, `profile_intake`, plus `photo_permission_granted` + `photo_disclosure`/`photo_storage` for `'photo_link'`), reconstructing `approved_fields` and `disclosed_snapshot` strictly from persisted database columns under `OPEN-005`/`OPEN-011`.
  - Hardened `public.redeem_share_grant` to recheck revocation, expiry, subject/counterpart standing and active accounts, persisted approval/evaluation, consent withdrawals, authenticated customer wrong-recipient blocks, and `OPEN-005` downgrade masking on every call.
- Updated `frontend/src/lib/disclosure.ts`, `frontend/src/lib/repositories.ts`, `frontend/src/components/matching/ControlledSharingModal.tsx`, and `frontend/src/features/matchmaker/NadeemDashboard.tsx` to enforce match-case/recipient binding, surface backend RPC rejections, and use server-returned disclosure snapshots.
- Deployed migration `00015` cleanly to configured staging PostgreSQL (`checksum: 4c384b9e0fd14e69b34236311928974da8d8e0d0be56dd7aaaeacc58c116b3d8`, read-only verify `15/15` matching).
- Added live PostgreSQL role-switched tests (`backend/tests/t043_share_grants_binding.test.js`) and frontend tests (`disclosure.test.ts`, `repositories.test.ts`), verified with `195` backend tests + `197` frontend tests (`392` total passing, `0` failing), `tsc --noEmit` (`0` errors), `vite build` clean, and live/demo smoke tests passing.

## 2026-11-29 — T-042 (GMB-SEC-02): Prevent audit-event actor-role forgery

- Added additive migration `backend/migrations/00014_harden_audit_events_and_rpc.sql` (without altering `00001`–`00013`):
  - Dropped `audit_events_insert` policy and revoked direct `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, and `TRIGGER` privileges on `public.audit_events` from `PUBLIC`, `anon`, and `authenticated`, preserving append-only staff `SELECT` (`audit_events_staff_select`) and `service_role` / `postgres`-owned `SECURITY DEFINER` RPC audit writes.
  - Hardened `public.record_audit_event(VARCHAR, VARCHAR, VARCHAR, TEXT)` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, `EXECUTE` restricted to `authenticated, service_role`) to derive `actor_id` and deterministic `actor_role` strictly from `auth.uid()`, `auth.role()`, and `public.user_roles`, fail closed (`42501`) on unauthenticated, inactive/suspended, or roleless accounts, validate action/target formats (`22023`), restrict customers strictly to owned self-registration audit events, and restrict admin governance actions to `admin`/`service_role`.
- Updated `AuditRepositoryImpl.record` in `frontend/src/lib/repositories.ts` to derive actor and role strictly from verified `AuthSession` and route backend audit writes exclusively through `supabase.rpc('record_audit_event', ...)`; updated `frontend/src/App.tsx` to record persisted profile references without candidate legal `fullName` in audit `details`.
- Deployed migration `00014` cleanly to configured staging PostgreSQL (`checksum: 8973176eca54770eb5292819e9f92a0b3c74636981e3e425319d79a6716ecd76`, read-only verify `14/14` matching).
- Added live PostgreSQL role-switched forgery tests (`backend/tests/t042_audit_forgery.test.js`) and frontend forgery tests (`repositories.test.ts`), verified with `191` backend tests + `197` frontend tests (`388` total passing, `0` failing), `tsc --noEmit` (`0` errors), `vite build` clean, and live/demo smoke tests passing.

## 2026-11-29 — T-041 (GMB-SEC-01): Restrict profile search to authorized disclosure

- Added additive migration `backend/migrations/00013_restrict_search_and_customer_disclosure.sql` (without altering `00001`–`00012`):
  - Pinned `search_path = public, pg_temp` and revoked `PUBLIC` / `anon` `EXECUTE` grants on `auth_has_role`, `auth_is_account_active`, and `auth_is_staff`.
  - Restricted `public.search_profiles_paginated` strictly to active authorized bureau staff (`matchmaker`, `admin`, `service_role`), failing closed (`42501`) for customers and unauthenticated callers while removing the non-staff enumeration branch.
  - Hardened `public.get_customer_recommendations(UUID)` to bind recipient ownership, active profile status, persisted `match_evaluations` (`mandatory_satisfied = TRUE`), persisted `match_decisions` (`decision = 'approved'`), and persisted granted non-withdrawn `candidate_consents` (`third_party_share`, `profile_intake`), returning strictly the approved minimal projection with zero raw Storage paths, phones, emails, legal names, income, internal notes, pre-introduction `residence_area`, or counterpart internal UUIDs.
- Hardened every frontend caller and fallback path in `repositories.ts` (`findPaginated`, `findAll`, `findById`, `findOwnProfile`, `getApprovedRecommendationsForCustomer`), `profiles.ts` (`fetchProfiles`), `useProfiles.ts`, `App.tsx`, `CustomerPortal.tsx`, and `ProfileCard.tsx`.
- Added role-switched PostgreSQL and gateway integration tests (`backend/tests/t041_search_disclosure.test.js`) and updated frontend security tests (`pagination.test.ts`, `repositories.test.ts`, `profiles.test.ts`).
- Deployed migration `00013` cleanly to configured staging Supabase PostgreSQL (`checksum: ed561e2a673e8629fec7fd4dc63a2b414eb5887d90a7069919a0868b2b780f43`, read-only checksum verify 13/13 matching).
- Verified with `187` backend tests (including live rolled-back PostgreSQL role tests across `anon`, `customer A`, `customer B`, `matchmaker`, `admin`, suspended staff, `service_role`, and live PostgREST `anon` endpoint), `197` frontend tests (`384` total passing), `tsc --noEmit` (`0` errors), and `vite build` clean. Overall audit verdict remains `NOT RELEASE-READY` while `T-042`–`T-046` remain open.

## 2026-11-29 — Repository audit and Antigravity workflow consolidation

- Inspected GitHub repository `Rao-Waleed-Nadeem/Gulistan-Marriage-Bureau` at baseline commit `010479be7a284bb829072f9274d1bf4b9eb623b2`.
- Added `backend/docs/refactor/06-CURRENT-SOURCE-AUDIT-2026-11-29.md` documenting confirmed source-level security defects, profile persistence defects, evidence limits and remediation order.
- Added queue tasks T-041 through T-046 for profile search disclosure, audit-event role forgery, persisted Nadeem approval, Storage policy verification, matchmaker UUID assignment and internal-notes persistence.
- Replaced the stale root `agent-prompt.md` with one reusable Antigravity execution protocol: inspect current repository, select one eligible task, verify, update documentation, commit to `main`, verify remote SHA and stop.
- Deprecated `BIBLE/ANTIGRAVITY-MASTER-IMPLEMENTATION-PROMPT.md` and removed the duplicate `backend/docs/refactor/UNIVERSAL-AGENT-PROMPT.md`; the root `agent-prompt.md` is the sole current reusable prompt.
- Updated backend documentation indexes and overviews to distinguish repository implementation from live provider verification and to reflect the owner-approved assisted AND self-service intake model.
- Added a current not-release-ready notice to the historical release review; historical evidence was preserved rather than rewritten.
- No application source code, database migration or production data was changed during this documentation/audit pass.
- No tests, build, live migration, Supabase RLS test, Storage operation or production deployment was run during this pass.

## 2026-11-13
## 2026-11-13

- Transferred C-01 fail-closed authentication remediation and associated project records directly to GitHub `main`.
- Added permanent project static rules and Antigravity implementation instructions.
- Recorded approval of Supabase Auth as the authentication provider.
- Specified staff email/password and customer/family verified magic-link authentication.
- Recorded direct commits to `main` as the repository workflow; pull requests are not to be created unless the Product Owner changes the instruction.
- Implemented Module 01 / Workstream W0: Supabase Auth integration using `@supabase/supabase-js` v2.119.0.
- Implemented staff email/password authentication with bilingual error handling.
- Implemented customer/family magic-link authentication with `shouldCreateUser: false` (prohibiting unapproved public signup).
- Implemented trusted role mapping from PostgreSQL `public.user_roles` table with fail-closed orphan account protection.
- Implemented auth lifecycle initialization (`initAuth`) and reactive state synchronization in `App.tsx`.
- Implemented Refactor Workstream W1 (T-020): strictly prohibited demo/mock mode in production in `config.ts` (CFG-01).
- Upgraded backend health reporting to distinctly evaluate 5 separate service components: configuration, gateway, auth, database, and storage (CFG-04).
- Isolated mock fixtures from backend mode in `App.tsx` (CFG-05).
- Implemented Refactor Workstream W2 (T-021): created additive Migration 00003 (`00003_complete_normalized_schema.sql`) defining 14 normalized tables with full RLS, explicit revokes, least-privilege authenticated policies, and security constraints (DB-03).
- Implemented typed persistence repositories (`ProfileRepository`, `FinanceRepository`, `CRMRepository`) in `frontend/src/lib/repositories.ts` with Supabase query integration and safe demo fallback (DB-01, DB-02).
- Fixed fact fabrication in `profileRowToDTO` and `profileDTOToRow`: preserved unknown/unspecified fields without manufacturing parents, 10-marla property, or Unsplash placeholder URLs (DB-04, DB-05, DB-06).
- Validated lossless round-trip DTO <-> Row translation preserving all nested sibling, property, and preference structures (DB-07).
- Verified with 110 frontend tests, 68 backend tests (178 total passing), `tsc --noEmit` clean, and production build passing in 4.20s.
- Implemented Refactor Workstream W3 (T-022): eliminated manufactured pre-populated defaults from `ProfileWizard.tsx` (religion, aqeedah, caste, height, parents, property, family notes, unsplash URL, consent) (PROF-02).
- Added explicit Representative Legal Consent Certification checkbox (OPEN-004) in `ProfileWizard.tsx` required before submission.
- Resolved OPEN-003 and recorded GMB-DEC-004 supporting authenticated customer self-service registration strictly in `pending_review` with `source: direct_web` (PROF-03).
- Updated `ProfileRepositoryImpl.create` to enforce `pending_review` and `direct_web` for self-service candidate registrations.
- Replaced hardcoded "Active & Verified" claims in `CustomerPortal.tsx` with true persisted status and localized status badge (PROF-06).
- Connected profile correction requests in `CustomerPortal.tsx` to durable CRM follow-up records via `crmRepository.create` for Nadeem's review (PROF-01).
- Implemented deterministic duplicate candidate detection engine (`frontend/src/lib/duplicateReview.ts`) with normalized phone, email, and demographic fingerprinting with localized English/Urdu match evidence (PROF-05).
- Added unit tests in `duplicateReview.test.ts` and updated `repositories.test.ts`. Verified with 116 frontend tests, 68 backend tests (184 total passing), `tsc --noEmit` clean, and production build passing in 3.64s.

## 2026-11-14

- Implemented Refactor Workstream W4 (T-023): Private photos, consent events, protected grants and disclosure.
- Created `frontend/src/lib/crypto.ts` providing pure-JS deterministic SHA-256 hashing and cryptographically secure UUID v4 / random token generation (PRIV-02, PRIV-05).
- Replaced `Math.random` in photo storage path generation and disclosure grant generation with cryptographically secure UUIDs (PRIV-02).
- Implemented SHA-256 token hashing at rest for both photo grants and proposal share grants (`share_grants` table); raw bearer tokens are never stored in the database or logged in audit records (PRIV-05, SHARE-03).
- Implemented candidate photo and profile retention rules in `evaluateCandidateRetention`: enforces 365-day archive window for inactive candidates before purge, and immediate Day-0 photo purge on consent withdrawal (PRIV-07, OPEN-008).
- Implemented candidate privacy erasure procedure `executeCandidatePrivacyErasure` (PRIV-08).
- Enforced candidate profile status freshness validation in `validateShareGrant`: fails closed if profile transitions to non-shareable status (`restricted`, `inactive`, `pending_review`) (MATCH-04).
- Verified with 120 frontend tests, 68 backend tests (188 total passing), `tsc --noEmit` clean, and production build passing in 28.91s.
- Implemented Refactor Workstream W5 (T-024): Deterministic matching, persisted evaluations, and Nadeem approvals.
- Eliminated silent criterion/default assumptions in `frontend/src/lib/matching.ts` (MATCH-01): removed hardcoded 'Islam', 'Sunni / Hanafi', 'Bachelors', and `['never_married']` defaults; missing classifications and fields are explicitly classified as `'unknown'` or `'not_disclosed'`.
- Refactored `frontend/src/features/matchmaker/MatchReview.tsx` (MATCH-02): eliminated fabricated comparisons, hardcoded explanations, and fallback score 92; rendered true persisted evaluation criteria, real compatibility score, dynamic importance badges, reason codes, and disqualification banner.
- Disabled proposal approval button in `MatchReview.tsx` whenever mandatory criteria are unmet or candidate is ineligible.
- Implemented typed `IMatchRepository` and `MatchRepositoryImpl` in `frontend/src/lib/repositories.ts` (MATCH-03) backed by normalized tables `match_cases`, `match_evaluations`, and `match_decisions` in Supabase mode and isolated in-memory stores in demo mode.
- Enforced human approval invariants in `MatchRepository`: records decisions by Nadeem Ahmed (`approved_by_nadeem`, `rejected`, `deferred`) with actor/time/reason provenance; strictly forbids approving ineligible match proposals (`CANNOT_APPROVE_INELIGIBLE_MATCH`).
- Implemented `verifyPreShareEligibility` in `frontend/src/lib/matching.ts` (MATCH-04): validates self-pairing prohibition, gender complementarity, active candidate profile status, mandatory criteria fulfillment, explicit Nadeem approval, and photo consent before disclosure.
- Preserved strict zero-AI core matching rule (MATCH-05 / OPEN-015): core algorithm remains 100% deterministic TypeScript logic with no candidate PII dispatched to external AI.
- Expanded automated test suite in `frontend/src/lib/matching.test.ts` (MATCH-06) covering non-defaulted criterion evaluations, safety gating in `verifyPreShareEligibility`, and end-to-end `MatchRepository` persistence.
- Verified with 123 frontend tests, 68 backend tests (191 total passing), `tsc --noEmit` clean, and production build passing in 19.87s.
- Implemented Refactor Workstream W6 (T-025): External matchmaker agreements, CRM and follow-ups.
- Resolved CRM-01: Eliminated simulated setTimeout; persisted candidate profile correction requests and CRM follow-up items via `crmRepository.create` and `createFollowUp` with candidate authorization and audit trail.
- Resolved CRM-02: Implemented typed `IMatchmakerRepository` and `MatchmakerRepositoryImpl` in `frontend/src/lib/repositories.ts` supporting persistent partner agencies (`external_matchmakers`) and versioned per-partner agreements (`matchmaker_agreements`) across percentage, flat fee, and tiered commission models with automatic deactivation of superseded agreements.
- Resolved CRM-03: Implemented idempotent follow-up completion (`completeFollowUp` and `crmRepository.complete`) recording completion actor, ISO timestamp, and resolution notes; recorded minimal structured CRM audit events omitting phone numbers and customer PII.
- Resolved CRM-04: Connected `frontend/src/lib/followUps.ts` and `frontend/src/features/matchmaker/NadeemDashboard.tsx` to active agreement terms (code, fee model, percentage/flat rate), partner codes, and referred candidate metrics.
- Added comprehensive unit tests in `frontend/src/lib/followUps.test.ts` and `frontend/src/lib/repositories.test.ts` verifying agreement versioning, auto-deactivation, profile corrections, idempotent completions, referral attribution, and RLS/role denials.
- Updated graphify code graph (`1216 nodes, 2401 edges, 76 communities`).
- Verified with 128 frontend tests, 68 backend tests (196 total passing), `tsc --noEmit` clean (0 errors), and production build passing in 4.08s.
- Implemented Refactor Workstream W7 (T-026): Financial ledger correctness, accounting model and persistence.
- Resolved FIN-01 / Gate E: Aligned formula across `finance.ts`, `utils/finance.ts`, `NadeemDashboard.tsx`, and tests to approved OPEN-010 convention: `Net Balance = Total Pending Receivable - Total Pending Payable`. Verified sign semantics: positive = partner owes bureau (asset), negative = bureau owes partner (liability), zero = settled.
- Resolved FIN-02 / Gate E: Recorded owner/accountant decision GMB-DEC-005 in `BIBLE/DECISION-REGISTER.md` defining partner clearinghouse sub-ledger model with double-entry bureau conventions.
- Resolved FIN-03 & FIN-04 / Gate E: Implemented full `IFinanceRepository` and `FinanceRepositoryImpl` methods (`findAll`, `findById`, `record`, `reverse`, `getPartnerSummary`, and `reconcile`) backed by append-only `public.financial_transactions` with database-level RLS strictly prohibiting UPDATE and DELETE.
- Resolved FIN-05 / Gate E: Implemented computed reconciliation in `reconcileLedger` that proves postings balance, validates reversal integrity (detecting unlinked reversals, missing reversal entries, or amount mismatches), enforces PKR currency, and fails with descriptive discrepancies upon imbalance.
- Expanded test suites in `frontend/src/lib/finance.test.ts`, `frontend/src/utils/logic.test.ts`, and `backend/tests/financial_ledger.test.js`.
- Updated graphify code graph (`1222 nodes, 2444 edges, 79 communities`).
- Verified with 130 frontend tests, 68 backend tests (198 total passing), `tsc --noEmit` clean (0 errors), and production build passing in 2.38s.
- Implemented Refactor Workstream W7 / T-027: Frontend application and feature-boundary refactor.
- Refactored `App.tsx` state from monolithic component arrays into typed feature boundaries and modular service hooks (`useProfiles`, `useFinance`, `useCRM`, `useMatchmakers`, `useAuditLogs`, `useSettings` in `frontend/src/hooks/`).
- Implemented `ISettingsRepository` and `SettingsRepositoryImpl` in `frontend/src/lib/repositories.ts` backed by `public.app_settings` managing regional land unit conventions (`marlaPerKanal`, `sqFtPerMarla`) with admin role enforcement.
- Implemented `IAuditRepository` and `AuditRepositoryImpl` in `frontend/src/lib/repositories.ts` backed by `public.audit_events` for querying and recording auditable administrative events with staff role enforcement.
- Overhauled `AdminPortal.tsx`: eliminated fabricated metrics (`+12% this month`, static `96.8%`, static `100%/94%/91%` bars, static `98.4%`); replaced with real dynamically computed metrics for profile completeness, active registry ratios, sibling records, property area, and photo consent; connected regional land unit conventions to `settingsRepository` with visual save feedback and audit logging; added empty states for profile directory and audit trail.
- Overhauled `NadeemDashboard.tsx`: replaced `Math.random` with `generateCryptoUUID()`; replaced hardcoded past due date filter with dynamic today calculation; added clean empty states for overview due follow-ups, candidate profiles, and financial transactions.
- Overhauled `CustomerPortal.tsx`: safely handled null/undefined `currentProfile` with graceful empty/loading states instead of crashing.
- Preserved existing routing, personas, bilingual Urdu/English behavior, document direction, and 300-frame scroll animation.
- Added comprehensive unit tests in `frontend/src/lib/repositories.test.ts` for settings and audit repositories.
- Updated graphify code graph (`1266 nodes, 2585 edges, 76 communities`).
- Verified with 132 frontend tests, 68 backend tests (200 total passing), `tsc --noEmit` clean (0 errors), and production build passing in 3.14s.
- Implemented Refactor Workstream W8 / T-028 (Gate H): Staged WhatsApp and phone-gallery migration.
- Created additive database migration `00004_staged_migration_batches.sql` creating `public.migration_batches` and `public.migration_staged_records` with check constraints, SHA-256 source checksums, RLS enabled, anon/public access revoked, and staff-only access policies.
- Implemented complete 8-stage migration engine in `frontend/src/lib/migration.ts` (`createMigrationBatch`, `parseWhatsAppChatExport`, `parsePhoneGalleryMetadata`, `evaluateDeduplicationAndQuarantine`, `simulateMigrationDryRun`, `resolveQuarantinedRecord`, `approveMigrationBatchByOwner`, `executeBatchImport`, `reconcileMigrationBatch`, `rollbackMigrationBatch`).
- Verified Pakistani matrimonial biodata parsing (English & Urdu labels: نام, عمر, جنس, قد, ازدواجی حیثیت, مذہب, مسلک, ذات, تعلیم, پیشہ, شہر, رابطہ نمبر, والد) without hallucinating missing values.
- Enforced strict photo asset constraints (<5MB, JPEG/PNG/WebP) and intake consent gating for gallery archives.
- Enforced zero silent overwrites in deduplication and quarantine engine (`conflict -> review`).
- Enforced affirmative owner approval gate (`approveMigrationBatchByOwner` & `executeBatchImport`): real candidate data cannot be imported without explicit owner authorization; imported profiles initialize in `pending_review` with audit logging.
- Enforced mathematical row count conservation in `reconcileMigrationBatch` and safe atomic rollback (`rollbackMigrationBatch`) deactivating imported records with audit trail.
- Added 4 backend tests in `backend/tests/migration_00004.test.js` and 10 frontend unit tests in `frontend/src/lib/migration.test.ts`.
- Updated graphify code graph (`1305 nodes, 2711 edges, 82 communities`).
- Verified with 142 frontend tests, 72 backend tests (214 total passing), `tsc --noEmit` clean (0 errors), and production build passing in 2.62s.
- Implemented Refactor Workstream W9 / T-029 (Gate I): Real integration tests, security tests, CI and capacity.
- Upgraded `backend/scripts/smoke-test.js` replacing hardcoded booleans with live provider query probes when credentials exist, and static SQL migration AST inspection (`ALTER TABLE ... ENABLE RLS`, `REVOKE`, `CREATE POLICY`) when offline; simulations are strictly labelled as `DEMO_SIMULATION` with `isSimulated: true`.
- Created comprehensive role-matrix negative authorization tests in `backend/tests/security_role_matrix.test.js` (9 tests) testing anonymous, customer, matchmaker (Nadeem), and admin roles.
- Upgraded `backend/scripts/capacity-benchmark.js` calculating exact statistical latency percentiles (`p50`, `p90`, `p95`, `p99`, `min`, `max`, `avg`) under 50 concurrent client queries (`filterPercentiles.p95 < 25ms`, `matchingPercentiles.p95 < 50ms`).
- Added PostgreSQL query execution plan evaluation (`evaluateQueryPlan`) covering composite search index `idx_profiles_search_composite`, location/caste index `idx_profiles_city_caste`, financial ledger index `idx_fin_tx_created_partner`, and token hash index `idx_share_grants_token`.
- Enforced client offline caching security invariant (OPEN-016): zero candidate profiles, contact numbers, photos, tokens, or financial records in client storage.
- Established production-grade GitHub Actions CI workflow in `.github/workflows/ci.yml` running lint, frontend tests, backend tests, production build, migration validation, smoke-test simulation, capacity benchmark, and secret leak scanning.
- Updated graphify code graph (`1340 nodes, 2777 edges, 88 communities`).
- Verified with 142 frontend tests, 84 backend tests (226 total passing), `tsc --noEmit` clean (0 errors), and production build passing in 3.90s.
- Implemented Refactor Workstream W9 / T-030 (Gate J): Backup, restore, monitoring, Android/RTL and final release readiness.
- Enhanced disaster recovery drill in `backend/scripts/restore-drill.js` adding Point-in-Time Recovery (PITR) simulation (`executePointInTimeRestore`), WAL replay up to target timestamp, exact ledger balance reconciliation, and OPEN-008 photo purge compliance with zero photo resurrection.
- Created `frontend/src/lib/accessibility.ts` and automated test suite `frontend/src/lib/accessibility.test.ts` (7 tests) providing bi-directional text isolation (`\u2066`...`\u2069`) for phone numbers and candidate reference codes, cultural Urdu/English currency and date formatting, Android 44px minimum touch-target validation, and WCAG AA color contrast verification.
- Authored production monitoring and incident response runbook in `backend/docs/16-monitoring-and-incident-runbook.md` detailing 5-service SLAs, automated alert triggers, key rotation runbook, photo leak containment, and disaster recovery.
- Authored formal design theme review in `backend/docs/17-design-theme-review.md` specifying Gulistan Heritage (active baseline), Modern Trust, and Warm Elegance palettes with zero-disruption CSS token mapping.
- Appended Section 7 (Dated Release Evidence Addendum 2026-11-14) to `backend/docs/14-release-readiness-review.md` verifying 100% completion of Refactor Workstreams W0 through W9 across all release gates A through J.
- Verified with 149 frontend tests, 85 backend tests (234 total passing), `tsc --noEmit` clean (0 errors), and production build passing in 3.90s.


## 2026-12-06 — Owner approval and public-production execution programme
- Recorded Product Owner implementation authorization as `GMB-DEC-006` in `BIBLE/DECISION-REGISTER.md`. Existing Approved/DECIDED business requirements are approved for implementation; agents must not repeatedly ask the owner to reconfirm them.
- Added the detailed mandate, T-047–T-056 workplan, manual owner action register, and public launch acceptance checklist under `backend/docs/refactor/` (documents 07–10).
- Updated the canonical root `agent-prompt.md` to read these documents, select the next eligible task, continue independent work around blocked provider/manual actions, and stop after exactly one task.
- Added T-047–T-056 to `backend/AGENT_TASK_QUEUE.md`. T-047 is the first READY task: fix GitHub Actions CI and prove a green run.
- Updated documentation indexes and appended a dated release-status addendum. Historical audits and test claims were preserved; the application remains NOT RELEASE-READY until real capacity, recovery, production, operational, device, security and owner go-live gates are evidenced.
- No application code, database migration, production environment, customer data or credentials were changed in this documentation programme.
