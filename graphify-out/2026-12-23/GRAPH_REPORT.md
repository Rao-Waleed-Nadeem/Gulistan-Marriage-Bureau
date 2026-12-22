# Graph Report - gulistan-marriage-bureau  (2026-12-23)

## Corpus Check
- 202 files · ~281,646 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 5, .example 1, .css 1)

## Summary
- 2099 nodes · 4520 edges · 126 communities (117 shown, 9 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 327 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `4184d12c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- t054_monitoring_and_alerts.test.js
- Language
- 00003_complete_normalized_schema.sql
- auth.ts
- t044_storage_policies.test.js
- 5. P1 test, scale and operational evidence gaps
- disclosure.ts
- ref_node_assert
- lib/finance.ts
- 3. Authorization, Privacy and Threat Model
- followUps.test.ts
- t042_audit_forgery.test.js
- Frontend Components & UI Layout
- Infrastructure & Operations
- Infrastructure & Operations
- Architecture & Specifications
- Frontend Components & UI Layout
- 2.3 Workstreams and order
- scripts
- Authentication & Access Control
- deploy-migrations.js
- App.tsx
- getClientConfig
- Frontend Components & UI Layout
- Subsystem Community 24
- Current Source Audit — 2026-11-29
- public.get_customer_recommendations
- Architecture & Specifications
- NadeemDashboard.tsx
- Architecture & Specifications
- Tasks
- useFinance.ts
- restore-drill.js
- t045_matchmaker_uuid.test.js
- ProfileRepositoryImpl
- 1.2 Findings register
- Architecture & Specifications
- steps
- App.tsx
- 3. Acceptance, Test and Release Gates
- Architecture & Specifications
- capacity-benchmark.js
- 2026-11-14
- 5. Matching Engine and Controlled Sharing
- Frontend Components & UI Layout
- Subsystem Community 45
- profiles.ts
- Architecture & Specifications
- verify-android-a11y.mjs
- Architecture & Specifications
- Database Schema & Migrations
- Frontend Components & UI Layout
- package.json
- 00001_initial_schema_baseline.sql
- Owner Approval and Antigravity Execution Mandate
- public.financial_transactions
- e2e_scenarios.test.ts
- photos.ts
- t043_share_grants_binding.test.js
- 6. Frontend Integration Guide
- types/index.ts
- Backend Tests & QA Verification
- 7. Testing, Release and Operations
- logic.test.ts
- profiles.test.ts
- e2e_scenarios.test.ts
- 2. Ordered execution programme
- 4. Confirmed P1 functional and data-integrity issues
- Architecture & Specifications
- Frontend Components & UI Layout
- t046_internal_notes.test.js
- Tasks
- repositories.ts
- 00005_auth_lifecycle_ownership_and_audit.sql
- migration.ts
- AuthSession
- canAccessRole
- steps
- 13. Backup, Disaster Recovery and Media Restore Drill
- production-preflight.js
- public.profiles
- refactor/README.md
- Navbar.tsx
- computeSha256
- public.share_grants
- smoke-test.js
- 9. Open Decisions and Decision Log
- rls_integration.test.js
- Module 01 — Authentication and Session Integrity
- followUps.ts
- public.migration_staged_records
- 2. Usage Instructions
- 6. Additional architecture and product gaps
- MockStorage
- resolveCandidatePhotoUrl
- 2. Required evidence checklist
- STAGED DATA MIGRATION
- vercel.json
- 05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md
- 14. Production Infrastructure, Environment Separation & Preflight (`T-050`)
- CRM AND EXTERNAL MATCHMAKERS
- MATCHING AND DISCLOSURE
- duplicateReview.ts
- DEPLOYMENT AND DATABASE
- public.match_cases
- validateProfileInput
- AUTHENTICATION AND CONFIGURATION
- 4. Owner Actions and Environment Setup
- 3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`)
- 16. Android, Bilingual & Accessibility Acceptance (`T-053`)
- FollowUpItem
- Manual Owner Actions — Items Antigravity Cannot Reliably Complete Alone
- canTransitionStatus
- Gulistan Marriage Bureau — Static Project Rules
- PROFILE DATA AND REPOSITORY MAPPING
- profileDTOToRow
- 17. Design Theme Review & Visual Invariants
- MockStorage
- Gulistan Marriage Bureau — Refactoring Programme
- 17. Legacy WhatsApp & Phone-Gallery Migration Pilot & Operator Guide (`T-052`)
- 18. Independent Security & Release Audit (`T-055`)
- 15. End-to-End Business Workflows, Partner Finance & Owner Acceptance (`T-051`)

## God Nodes (most connected - your core abstractions)
1. `AuthSession` - 139 edges
2. `getClientConfig()` - 74 edges
3. `getSupabaseClient()` - 65 edges
4. `canAccessRole()` - 61 edges
5. `ProfileRecord` - 57 edges
6. `public.profiles` - 47 edges
7. `Tasks` - 41 edges
8. `2026-11-14` - 37 edges
9. `Language` - 35 edges
10. `App()` - 31 edges

## Surprising Connections (you probably didn't know these)
- `2026-11-30 — T-045 (GMB-PROF-02): Enforce canonical matchmaker UUID derivation and remove hardcoded labels` --references--> `isCanonicalUuid()`  [INFERRED]
  BIBLE/CHANGELOG.md → frontend/src/lib/profiles.ts
- `2026-11-29 — T-041 (GMB-SEC-01): Restrict profile search to authorized disclosure` --references--> `fetchProfiles()`  [INFERRED]
  BIBLE/CHANGELOG.md → frontend/src/lib/profiles.ts
- `2.3 Profile field mapping from the current UI` --references--> `ProfileRecord`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/types/index.ts
- `Migration Batches and Staged Records (T-038 / Migration 00011)` --references--> `IMigrationRepository`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/lib/repositories.ts
- `Land Unit Conversion Invariants & Regional Variations` --references--> `convertMarlaToKanal()`  [INFERRED]
  backend/docs/10-frontend-domain-inventory.md → frontend/src/utils/units.ts

## Import Cycles
- None detected.

## Communities (126 total, 9 thin omitted)

### Community 0 - "t054_monitoring_and_alerts.test.js"
Cohesion: 0.08
Nodes (29): 4.1 Live Production Telemetry & Log Scrubbing (`backend/scripts/monitoring-check.js`), 4.2 Tabletop Exercise Outcomes (2026-12-18), 4. `T-054` Live Telemetry, Alert Scrubbing & Tabletop Exercise Addendum (2026-12-18), dispatchAlert(), runHealthTelemetry(), sanitizeTelemetryPayload(), __dirname, __filename (+21 more)

### Community 1 - "Language"
Cohesion: 0.21
Nodes (13): AuthModalProps, Footer(), FooterProps, NavbarProps, ProfileCardProps, ProfileDetailModalProps, FollowUpsViewProps, ProfileWizardProps (+5 more)

### Community 2 - "00003_complete_normalized_schema.sql"
Cohesion: 0.17
Nodes (20): idx_crm_follow_ups_assigned, idx_crm_follow_ups_profile, idx_crm_follow_ups_sched, idx_external_matchmakers_code, idx_external_matchmakers_status, idx_matchmaker_agreements_mm, idx_profile_photos_primary, idx_profile_photos_profile (+12 more)

### Community 3 - "auth.ts"
Cohesion: 0.06
Nodes (56): T-019 — Module 01 / Workstream W0: Supabase Auth integration, trusted role mapping & C-01 completion, T-020 — Refactor Workstream W1: Configuration schema, production demo-mode rejection & distinct service health, T-032 — Auth account status, customer/profile ownership, consent schema, audit integrity, database-enforced lifecycle/RLS, 3.9 Client session and access control integration (T-006), P0-16 — Suspended/pending user account status is not enforced during authentication, P1-02 — Staging can silently fall back to demo mode, AuthResult, AuthUser (+48 more)

### Community 4 - "t044_storage_policies.test.js"
Cohesion: 0.04
Nodes (29): pg@^8.23.1, BACKEND_ROOT, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, BACKEND_ROOT (+21 more)

### Community 5 - "5. P1 test, scale and operational evidence gaps"
Cohesion: 0.17
Nodes (12): 5. P1 test, scale and operational evidence gaps, OPS-01 — CI does not test against a real PostgreSQL/Supabase database, OPS-02 — Security role-matrix tests use local fake functions, OPS-04 — Current CI smoke test is explicitly simulation-only, OPS-05 — 100k capacity benchmark is in-memory JavaScript, not PostgreSQL, OPS-06 — Backup/restore drill is an in-memory simulation, OPS-07 — Release-readiness document overstates approval, OPS-08 — Incident runbook SQL does not match the schema (+4 more)

### Community 6 - "disclosure.ts"
Cohesion: 0.12
Nodes (24): T-010 — Controlled disclosure and WhatsApp draft generation, 5.11 Implemented Controlled Disclosure & WhatsApp Proposal Engine (T-010), activeShareGrantsByHash, activeShareGrantsByToken, AuthorizedDisclosedData, authorizeDisclosure(), BUREAU_OFFICE_PHONE, BUREAU_OFFICE_TITLE_EN (+16 more)

### Community 7 - "ref_node_assert"
Cohesion: 0.05
Nodes (51): __dirname, __filename, WORKFLOW_PATH, __dirname, DISCLOSURE_CODE_PATH, __filename, MIGRATION_PATH, OPEN_DECISIONS_PATH (+43 more)

### Community 8 - "lib/finance.ts"
Cohesion: 0.05
Nodes (51): T-012 — Auditable financial ledger, 4.10 Error contract, 4.12 Server-Side Pagination, Keyset Cursors, and Bounded Payload Workflows (T-039), 4.1 API approach, 4.3 Profile update and duplicate review, 4.4 Search, 4.5 Match review, 4.6 Controlled sharing (+43 more)

### Community 9 - "3. Authorization, Privacy and Threat Model"
Cohesion: 0.17
Nodes (12): T-008 — Private photos and consent-gated access, 3.10 Private photo storage and consent-gated access (T-008), 3.1 Security posture, 3.2 Role model, 3.3 Authorization matrix (minimum baseline), 3.4 Supabase implementation rules, 3.5 Consent and privacy, 3.6 Photos and files (+4 more)

### Community 10 - "followUps.test.ts"
Cohesion: 0.27
Nodes (15): T-011 — Follow-ups and external matchmaker attribution, T-025 — External matchmaker agreements, CRM and follow-ups, 4.8 Follow-ups and External Matchmaker Attribution (T-011), attributeProfileToMatchmaker(), canAccessCRM(), completeFollowUp(), computeFollowUpStatus(), createFollowUp() (+7 more)

### Community 11 - "t042_audit_forgery.test.js"
Cohesion: 0.15
Nodes (7): BACKEND_ROOT, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, REPO_ROOT

### Community 12 - "Frontend Components & UI Layout"
Cohesion: 0.13
Nodes (21): devDependencies, autoprefixer@^10.4.21, tailwindcss@^4.3.3, tsx@^4.21.0, @types/express@^4.17.21, @types/node@^22.14.0, @types/react@^19.3.0, @types/react-dom@^19.3.0 (+13 more)

### Community 13 - "Infrastructure & Operations"
Cohesion: 0.10
Nodes (20): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+12 more)

### Community 14 - "Infrastructure & Operations"
Cohesion: 0.17
Nodes (12): 1. Quick Start & Setup Commands, 2. Directory Structure, 3. Approved Architecture Baselines (DECIDED), 4. Optional Docker Workflow, 5. Security & Secret Protection Rules, Environment Configuration, Gulistan Marriage Bureau — Backend Workspace, Inspect Migration Status (Read-Only) (+4 more)

### Community 15 - "Architecture & Specifications"
Cohesion: 0.11
Nodes (18): 11. Minimum Owner Decision Sheet, Context, Context, Context, Decision 1: Authentication Method for Candidates & Staff, Decision 2: Staff Operational Scope & Access Hierarchy, Decision 3: Public Candidate Registration & Intake Model, Decision 4: Candidate Consent & Guardian Authority (+10 more)

### Community 16 - "Frontend Components & UI Layout"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+9 more)

### Community 17 - "2.3 Workstreams and order"
Cohesion: 0.12
Nodes (16): 2.1 Objective and target architecture, 2.2 Preserve source meaning, 2.3 Workstreams and order, 2.4 File-level refactor map, 2.5 Dependency and stop rules, 2. Implementation and Refactoring Blueprint, W0 — Repository baseline and authentication reconciliation (P0), W1 — Configuration and runtime boundaries (P0) (+8 more)

### Community 18 - "scripts"
Cohesion: 0.09
Nodes (22): dependencies, description, engines, node, keywords, name, private, scripts (+14 more)

### Community 19 - "Authentication & Access Control"
Cohesion: 0.12
Nodes (16): 2026-11-07 — Initial remediation session, 2026-11-13 — Module 01 Supabase Auth integration, trusted role mapping & C-01 verification, 2026-11-13 — Product Owner workflow decision and direct-main transfer, Actual Validation Results, Changes committed, Commit checkpoints, Direct-main transfer, Module 01 — Work Log (+8 more)

### Community 20 - "deploy-migrations.js"
Cohesion: 0.13
Nodes (34): T-031 — Real migration runner, migration history/checksum, local PostgreSQL integration and staging migration verification, applySingleMigration(), calculateMigrationChecksum(), DEFAULT_MIGRATIONS_TABLE, __dirname, ensureMigrationTable(), __filename, getAppliedMigrations() (+26 more)

### Community 21 - "App.tsx"
Cohesion: 0.11
Nodes (18): T-018 — Permanent language persistence across browser, cold load, and all stakeholder profiles, App(), loadCustomerRecommendations(), AuthModal(), SecurePhotoViewer(), signOut(), subscribeToAuthChanges(), updateUserPreferredLanguage() (+10 more)

### Community 22 - "getClientConfig"
Cohesion: 0.15
Nodes (11): 4.11 Staged Migration Engine, Consent Review, and Durable Rollback (T-038), getClientConfig(), generateCryptoUUID(), revokeShareGrantAsync(), rollbackMigrationBatch(), mapBatchRowToRecord(), mapStagedRowToRecord(), MatchRepositoryImpl (+3 more)

### Community 23 - "Frontend Components & UI Layout"
Cohesion: 0.13
Nodes (15): dependencies, dotenv@^17.2.3, express@^4.21.2, @google/genai@^2.4.0, lucide-react@^0.546.0, motion@^12.23.24, react@^19.0.1, react-dom@^19.0.1 (+7 more)

### Community 24 - "Subsystem Community 24"
Cohesion: 0.13
Nodes (14): 1. Lead Matchmaker Operational Desk (Nadeem Desk), 2. 7-Step Guided Profile Wizard, 3. Customer & Candidate Portal, 4. Administrator Governance & Security, 5. Full Bilingual Localization (English & اردو), 🏛️ Architectural Heritage & Design Philosophy, 🚀 Getting Started, Gulistan Marriage Bureau • گلستان میرج بیورو (+6 more)

### Community 25 - "Current Source Audit — 2026-11-29"
Cohesion: 0.17
Nodes (12): 1. Executive conclusion, 2. Evidence standard, 3. Confirmed findings, 4. Documentation and agent workflow defects, 5. Documentation disposition, 6. Required remediation order, 7. Release decision, Current Source Audit — 2026-11-29 (+4 more)

### Community 26 - "public.get_customer_recommendations"
Cohesion: 0.13
Nodes (11): idx_profile_preferences_profile, public.profile_preferences, idx_crm_follow_ups_reminders, public.get_customer_recommendations(), public.update_profile_preferences(), public.create_profile_bundle(), public.get_staff_profile_internal_notes(), public.guard_profiles_internal_notes_mutation() (+3 more)

### Community 27 - "Architecture & Specifications"
Cohesion: 0.13
Nodes (14): 2.1 Design rules, 2.2 Proposed entities, 2.3 Profile field mapping from the current UI, 2.4 Enums and controlled values, 2.5.1 Search Indexes & Keyset Pagination (Migration 00012 / T-039), 2.5 Data integrity and indexing, 2.6 Seed data and migrations, 2. Backend Data Model (+6 more)

### Community 28 - "NadeemDashboard.tsx"
Cohesion: 0.27
Nodes (15): ControlledSharingModal(), ProfileCard(), ProfileDetailModal(), BestMatchView(), FollowUpsView(), MatchReview(), NadeemDashboard(), translations (+7 more)

### Community 29 - "Architecture & Specifications"
Cohesion: 0.15
Nodes (13): 15. Staging & Production Deployment Runbook, 1. Overview & Pre-requisites, 2. Step-by-Step Provisioning Guide, 3. Applying Migrations to Live Database, 4. Smoke-Testing the Live Environment, 5. Frontend Production Release, 6. Post-Deployment Verification Checklist, Build and Deploy Command (+5 more)

### Community 30 - "Tasks"
Cohesion: 0.11
Nodes (21): T-009 — Preferences and deterministic matching, T-024 — Deterministic matching, persisted evaluations and Nadeem approvals, T-035 — Match UUID mapping, canonical pair uniqueness, persisted current evaluation, Nadeem-only decision and atomic approval/share preconditions, 5.10 Implemented Deterministic Matching Specification (T-009), P0-10 — Share operation does not enforce the persisted match approval, CriterionResult, evaluateCandidateMatch(), EvaluatedCriterion (+13 more)

### Community 31 - "useFinance.ts"
Cohesion: 0.20
Nodes (8): T-026 — Financial ledger correctness and persistence, T-037 — Matchmaker UUID/code correction, referral attribution, tiered agreement schema, finance settlement/reversal integrity and accounting tests, UseFinanceResult, BureauReconciliationSummary, PartnerLedgerSummary, financeRepository, FinanceRepositoryImpl, resetFinanceRepositoryForTesting()

### Community 32 - "restore-drill.js"
Cohesion: 0.23
Nodes (19): T-049 — Perform an actual isolated database and private-media restore, computeBinaryChecksum(), computeChecksum(), createSyntheticDatabaseState(), deriveRecoveryDatabaseUrl(), executePointInTimeRestore(), executeRestoreDrill(), exportBackup() (+11 more)

### Community 33 - "t045_matchmaker_uuid.test.js"
Cohesion: 0.11
Nodes (10): APP_PATH, BACKEND_ROOT, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, REPO_ROOT (+2 more)

### Community 34 - "ProfileRepositoryImpl"
Cohesion: 0.14
Nodes (19): Current source-audit remediation tasks (2026-11-29), T-036 — Customer portal recommendations, preference save, correction/deactivation requests, durable CRM links and reminder model, T-038 — Durable migration batches, explicit consent review, no fabricated fields, real file hashing, atomic/resumable import, true merge and rollback, T-039 — Server pagination, indexed search, bounded payloads, actual PostgreSQL 100k benchmark and concurrency testing, T-041 — Restrict profile search to authorized disclosure (GMB-SEC-01), T-042 — Prevent audit-event actor-role forgery (GMB-SEC-02), T-043 — Bind share grants to persisted Nadeem approval (GMB-SEC-03), T-044 — Reproducible private Storage policies and live verification (GMB-STOR-01) (+11 more)

### Community 35 - "1.2 Findings register"
Cohesion: 0.13
Nodes (15): 1.1 Executive status and authentication discrepancy, 1.2 Findings register, 1.3 Contradictions to reconcile, 1.4 Key files, 1.5 Limits, 1. Comprehensive Repository Audit, A. Authentication, identity and authorization, B. Configuration and demo isolation (+7 more)

### Community 36 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (9): 1.1 Product context, 1.2 Current frontend — preserve it, 1.3 Backend baseline, 1.4 Trust boundaries, 1.5 Proposed logical architecture, 1.6 Architecture principles, 1.7 Environments and configuration, 1.8 Docker decision (+1 more)

### Community 37 - "steps"
Cohesion: 0.08
Nodes (25): ALERT_CHANNEL, PRODUCTION_APP_URL, PRODUCTION_DATABASE_URL, PRODUCTION_SUPABASE_SERVICE_ROLE_KEY, PRODUCTION_SUPABASE_URL, jobs, production-health, name (+17 more)

### Community 38 - "App.tsx"
Cohesion: 0.20
Nodes (16): App(), ArchFrame(), ArchFrameProps, INITIAL_AUDIT_LOGS, INITIAL_FOLLOW_UPS, INITIAL_MATCHMAKERS, INITIAL_PROFILES, INITIAL_RECOMMENDATIONS (+8 more)

### Community 39 - "3. Acceptance, Test and Release Gates"
Cohesion: 0.13
Nodes (15): 3.1 Evidence levels, 3.2 P0 gates, 3.3 P1 functional gates, 3.4 P2 quality and operations, 3.5 Definition of DONE per task, 3.6 Final release decision, 3. Acceptance, Test and Release Gates, GATE A — Identity and authorization (+7 more)

### Community 40 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (8): 8.1 Mandatory first steps, 8.2 Preserve existing work, 8.3 Security rules, 8.4 Database and migration rules, 8.5 Coding standards, 8.6 Required completion report, 8.7 Definition of done, 8. AI Agent Operating Contract

### Community 41 - "capacity-benchmark.js"
Cohesion: 0.06
Nodes (45): Public-production completion programme (owner-approved 2026-12-06), T-029 — Real integration tests, security tests, CI and capacity, T-047 — Repair GitHub Actions CI and prove a green run, T-048 — Benchmark 100,000+ active synthetic profiles in PostgreSQL, T-050 — Prepare and verify production infrastructure/configuration, T-051 — Verify end-to-end business workflows and partner finance, T-052 — Execute a consented staged legacy-data migration pilot, T-053 — Complete real Android, bilingual and accessibility acceptance (+37 more)

### Community 42 - "2026-11-14"
Cohesion: 0.14
Nodes (15): T-027 — Frontend application and feature-boundary refactor, 4.13 Trusted Audit Event Logging & Append-Only Protection (T-042), 2026-11-14, 2026-11-29 — T-042 (GMB-SEC-02): Prevent audit-event actor-role forgery, useAuditLogs(), useCRM(), useFinance(), useMatchmakers() (+7 more)

### Community 43 - "5. Matching Engine and Controlled Sharing"
Cohesion: 0.18
Nodes (11): 5.13 Persisted Nadeem Approval & Server-Derived Share Grant Binding (T-043), 5.1 Purpose and non-goals, 5.2 Matching pipeline, 5.3 Existing frontend logic is not authoritative, 5.4 Required evaluation record, 5.5 Fairness and sensitive criteria, 5.6 Controlled WhatsApp message, 5.7 Protected links (+3 more)

### Community 44 - "Frontend Components & UI Layout"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@^4.3.3, vite@^8.3.0, @vitejs/plugin-react@^6.1.1, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 45 - "Subsystem Community 45"
Cohesion: 0.25
Nodes (5): fs, http, MIME_TYPES, path, server

### Community 46 - "profiles.ts"
Cohesion: 0.16
Nodes (22): T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership, 3.2 Sibling Repeating Structure (`SiblingRecord`), ProfileWizard(), demoProfiles, formatFixedHeight(), generateReferenceCode(), isValidCareerEduText(), isValidPersonName() (+14 more)

### Community 47 - "Architecture & Specifications"
Cohesion: 0.25
Nodes (7): Decisions and privacy, Documentation and reporting, Instructions for AI Coding Agents, Owner approval and current execution mandate, Project architecture, Repository rules, Start every run

### Community 48 - "verify-android-a11y.mjs"
Cohesion: 0.16
Nodes (8): CdpClient, CHROME_CANDIDATES, __dirname, __filename, findBrowserBinary(), FRONTEND_ROOT, main(), waitForHttp()

### Community 49 - "Architecture & Specifications"
Cohesion: 0.29
Nodes (7): Agent entry point — read this first, Authority and conflict resolution, Core rule, Current owner-approved public-launch programme (2026-12-06), Current verified repository state, Gulistan Marriage Bureau — Documentation Bible, Read the specifications in this order

### Community 50 - "Database Schema & Migrations"
Cohesion: 0.08
Nodes (24): `00001_initial_schema_baseline.sql`, `00005_auth_lifecycle_ownership_and_audit.sql`, `00006_profile_intake_and_ownership_enhancements.sql`, `00007_storage_and_share_grants_enhancements.sql`, `00008_match_cases_and_decisions_enhancements.sql`, `00009_customer_portal_and_crm_enhancements.sql`, `00010_matchmaker_and_finance_enhancements.sql`, `00011_durable_migration_batches_and_reconciliation.sql` (+16 more)

### Community 51 - "Frontend Components & UI Layout"
Cohesion: 0.25
Nodes (8): scripts, build, clean, dev, lint, preview, test, verify:a11y

### Community 52 - "package.json"
Cohesion: 0.67
Nodes (3): devDependencies, supabase@^3.4.0, supabase

### Community 53 - "00001_initial_schema_baseline.sql"
Cohesion: 0.09
Nodes (21): idx_candidate_consents_profile_id, idx_profiles_caste, idx_profiles_created_at, idx_profiles_created_by, idx_profiles_current_city, idx_profiles_gender, idx_profiles_marital_status, idx_profiles_status (+13 more)

### Community 54 - "Owner Approval and Antigravity Execution Mandate"
Cohesion: 0.25
Nodes (8): 1. Owner authorization, 2. Binding product decisions to implement, 3. Existing decisions are approved; unresolved technical specifics are not invented, 4. Execution authority, 5. Evidence and truth standard, 6. Execution protocol, 7. Release target, Owner Approval and Antigravity Execution Mandate

### Community 55 - "public.financial_transactions"
Cohesion: 0.24
Nodes (12): idx_financial_tx_created_at, idx_financial_tx_matchmaker, idx_financial_tx_status, idx_financial_tx_type, public.financial_transactions, idx_referral_attributions_created, idx_referral_attributions_mm, idx_referral_attributions_profile (+4 more)

### Community 56 - "e2e_scenarios.test.ts"
Cohesion: 0.18
Nodes (9): adminSession, customerSession, nadeemSession, customerSession, staffSession, migrationRepository, photoRepository, profileRepository (+1 more)

### Community 57 - "photos.ts"
Cohesion: 0.12
Nodes (24): T-023 — Private photos, consent events, protected grants and disclosure, P0-07 — Photo upload, signed grants and deletion are in-memory only, P1-28 — Privacy erasure only touches the demo photo map, activeGrantsByHash, activeGrantsByToken, ALLOWED_MIME_TYPES, DEFAULT_PHOTO_EXPIRY_MS, demoPhotos (+16 more)

### Community 58 - "t043_share_grants_binding.test.js"
Cohesion: 0.12
Nodes (9): BACKEND_ROOT, __dirname, DISCLOSURE_TS_PATH, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, MODAL_TSX_PATH (+1 more)

### Community 59 - "6. Frontend Integration Guide"
Cohesion: 0.25
Nodes (7): 6.1 Goal, 6.2 Do not rewrite the app, 6.3 Introduce a typed data-access boundary, 6.4 Suggested migration sequence, 6.5 UI and state rules, 6.7 Demo data, 6. Frontend Integration Guide

### Community 60 - "types/index.ts"
Cohesion: 0.19
Nodes (19): 6.6 Existing domain mismatches to address deliberately, 3.1 Candidate Profile Entity (`ProfileRecord`), 3.8 Collaborative Financial Ledger (`FinancialTransaction`, `ExternalMatchmaker`), Fields & Types, Transaction Types & Sign Semantics, AdminPortalProps, CustomerPortalProps, BestMatchViewProps (+11 more)

### Community 61 - "Backend Tests & QA Verification"
Cohesion: 0.40
Nodes (4): 2026-11-13 — Execution Run Evidence, Acceptance, Evidence log, Module 01 — Test Results

### Community 62 - "7. Testing, Release and Operations"
Cohesion: 0.14
Nodes (14): 7.1 Required quality gates, 7.2 Test layers, 7.3 Migrations, 7.4 Environments and secrets, 7.5 Backup and recovery, 7.6 Release process, 7.7 Monitoring and incidents, 7.8 GitHub Actions CI Gate (`T-047`) (+6 more)

### Community 63 - "logic.test.ts"
Cohesion: 0.11
Nodes (21): 3.4 Partner Preferences & Multi-Tier Criteria Classification (`PartnerPreference`), 3.5 Match Recommendation & Review Lifecycle (`MatchRecommendation`), 3.6 Controlled Sharing & Granular Disclosure (`DisclosureOptions`), 3.7 Follow-Up & CRM Task Engine (`FollowUpItem`), 3.9 Audit Trail (`AuditLogItem`), 3. Detailed Domain Model Inventory, Disclosed Field Toggles, Fields (+13 more)

### Community 64 - "profiles.test.ts"
Cohesion: 0.20
Nodes (13): P1-09 — DTO fallback still fabricates a property object, P1-10 — Nested database DTOs are not mapped from snake_case to camelCase, formatInchesToHeight(), ProfilePreferencesRow, profilePreferencesRowToDTO(), ProfilePropertyRow, profilePropertyRowToDTO(), profileRowToDTO() (+5 more)

### Community 65 - "e2e_scenarios.test.ts"
Cohesion: 0.30
Nodes (13): T-030 — Backup, restore, monitoring, Android/RTL and final release, calculateContrastRatio(), formatBilingualCurrency(), formatBilingualDate(), formatBilingualPhone(), formatBilingualReferenceCode(), getRelativeLuminance(), LRI (+5 more)

### Community 66 - "2. Ordered execution programme"
Cohesion: 0.12
Nodes (15): 1. Starting point and evidence boundary, 2. Ordered execution programme, 3. Dependency and blocker policy, 4. Definition of project completion, Remaining Refactoring and Public Launch Workplan, T-047 — Repair and prove CI, T-048 — Real PostgreSQL capacity benchmark, T-049 — Real backup and recovery drill (+7 more)

### Community 67 - "4. Confirmed P1 functional and data-integrity issues"
Cohesion: 0.18
Nodes (11): 4. Confirmed P1 functional and data-integrity issues, FINANCE, P1-25 — No Storage object policies are defined in the migrations, P1-26 — Photo display maps a storage path to an image URL, P1-27 — Share grant schema does not store the claimed fixed snapshot/match binding, P1-29 — Bureau office contact is an explicit placeholder, P1-35 — Reversal references mix database UUID and human transaction reference, P1-36 — Duplicate reversal is not prevented atomically (+3 more)

### Community 70 - "t046_internal_notes.test.js"
Cohesion: 0.10
Nodes (12): BACKEND_ROOT, DETAIL_MODAL_PATH, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_019_PATH, MIGRATION_020_PATH (+4 more)

### Community 71 - "Tasks"
Cohesion: 0.12
Nodes (17): AI Agent Task Queue — Gulistan Marriage Bureau, Execution protocol, Status meanings, T-001 — Inventory frontend domain contracts for backend mapping, T-002 — Prepare minimum owner decision sheet, T-003 — Establish backend tooling without production connections, T-004 — First approved database migration and access-control baseline, T-005 — Typed backend client/configuration boundary (+9 more)

### Community 72 - "repositories.ts"
Cohesion: 0.05
Nodes (30): UseAuditLogsResult, UseCRMResult, UseSettingsResult, AppSettings, auditRepository, crmRepository, demoAgreementsStore, demoAuditLogsStore (+22 more)

### Community 73 - "00005_auth_lifecycle_ownership_and_audit.sql"
Cohesion: 0.25
Nodes (8): idx_user_profiles_email, public.user_profiles, idx_profiles_account_id, public.auth_is_account_active(), public.auth_is_staff(), public.record_audit_event(), public.validate_profile_status_transition(), trg_profile_status_lifecycle

### Community 74 - "migration.ts"
Cohesion: 0.12
Nodes (27): T-028 — Staged WhatsApp and phone-gallery migration, P1-43 — Consent parser treats text mentions as consent proof, P1-44 — Gallery migration metadata is not a photo import, P1-45 — Reconciliation checksum check only checks string length, approveMigrationBatchByOwner(), computeSourceChecksum(), createMigrationBatch(), evaluateDeduplicationAndQuarantine() (+19 more)

### Community 75 - "AuthSession"
Cohesion: 0.11
Nodes (9): 5.12 Match Cases, Canonical Uniqueness and Atomic Decision Prerequisites (T-035), AuthSession, MatchEvaluation, IFinanceRepository, IMatchRepository, IMigrationRepository, IProfileRepository, MigrationBatchRecord (+1 more)

### Community 76 - "canAccessRole"
Cohesion: 0.16
Nodes (8): UseMatchmakersResult, canAccessRole(), IMatchmakerRepository, MatchmakerRepositoryImpl, resetMatchmakerRepositoryForTesting(), DetailedExternalMatchmaker, PartnerAgreement, ReferralAttribution

### Community 77 - "steps"
Cohesion: 0.06
Nodes (39): concurrency, cancel-in-progress, group, CANDIDATE_PHOTO_BUCKET, DATABASE_URL, HAS_STAGING_API, HAS_STAGING_DB, SUPABASE_ANON_KEY (+31 more)

### Community 78 - "13. Backup, Disaster Recovery and Media Restore Drill"
Cohesion: 0.17
Nodes (12): 0. Live Isolated Database & Private-Media Restore Results (`T-049`, 2026-12-06), 13. Backup, Disaster Recovery and Media Restore Drill, 1. Scope & Objective, 2. In-Memory Data Structure Recovery Simulation Results, 3.1 Live Database Backup Procedure, 3.2 Live Database Restore Procedure, 3.3 Private Media (Photo) Storage Recovery Procedure, 3. Live PostgreSQL & Cloud Disaster Recovery Runbook (+4 more)

### Community 79 - "production-preflight.js"
Cohesion: 0.24
Nodes (12): __dirname, extractSupabaseProjectRef(), __filename, FORBIDDEN_BUNDLE_PATTERNS, isPlaceholderValue(), PLACEHOLDER_TOKENS, REPO_ROOT, REQUIRED_SECURITY_HEADERS (+4 more)

### Community 80 - "public.profiles"
Cohesion: 0.22
Nodes (11): public.profiles, idx_profiles_city_caste, idx_profiles_keyset_pagination, idx_profiles_location_gender_age, idx_profiles_search_composite, idx_profiles_status_created, public.search_profiles_paginated(), public.record_audit_event() (+3 more)

### Community 82 - "Navbar.tsx"
Cohesion: 0.31
Nodes (9): Navbar(), ScrollAnimationBackground(), CLARITY_CHANGE_EVENT, CLARITY_STORAGE_KEY, ClarityMode, persistClarityPreference(), resolveInitialClarity(), eventListeners (+1 more)

### Community 83 - "computeSha256"
Cohesion: 0.29
Nodes (6): computeSha256(), generateSecureToken(), revokeShareGrant(), generateSignedPhotoGrant(), revokeSignedPhotoGrant(), validateSignedPhotoAccess()

### Community 84 - "public.share_grants"
Cohesion: 0.21
Nodes (9): idx_share_grants_expiry, idx_share_grants_profile, idx_share_grants_token_hash, public.share_grants, idx_share_grants_match_case, public.create_share_grant(), public.execute_candidate_privacy_erasure(), public.redeem_share_grant() (+1 more)

### Community 85 - "smoke-test.js"
Cohesion: 0.33
Nodes (8): OPS-03 — Live smoke test can report false security success, __dirname, __filename, MIGRATIONS_DIR, runSmokeTests(), validateEnvironmentSanity(), validateSecurityBaseline(), validateStorageSecurity()

### Community 86 - "9. Open Decisions and Decision Log"
Cohesion: 0.11
Nodes (16): 9.1 Initial decision log, 9.2 Safe defaults while decisions are open, 9.3 How to close an open decision, 9.4 Decisions Closed on 2026-10-24, 9.5 Active Operational Blockers (Updated 2026-11-30), 9.6 Owner implementation authorization — 2026-12-06, 9. Open Decisions and Decision Log, 10. Frontend Domain Inventory for Backend Mapping (+8 more)

### Community 87 - "rls_integration.test.js"
Cohesion: 0.25
Nodes (6): ALL_MIGRATIONS, COMBINED_SQL, CORE_TABLES, __dirname, __filename, MIGRATIONS_DIR

### Community 89 - "Module 01 — Authentication and Session Integrity"
Cohesion: 0.14
Nodes (13): 10. Status, 1. Objective, 2. Evidence from the audited repository, 3. Scope of this module, 4. Required behavior, 5. Permitted implementation files, 6. Acceptance criteria, 7. Test plan (+5 more)

### Community 90 - "followUps.ts"
Cohesion: 0.13
Nodes (15): auditEventsStore, calculateFollowUpReminders(), CRMAuditRecord, FollowUpInput, FollowUpPriority, FollowUpStatus, followUpStore, FollowUpType (+7 more)

### Community 91 - "public.migration_staged_records"
Cohesion: 0.23
Nodes (13): idx_audit_events_created_at, idx_audit_events_target, public.audit_events, idx_migration_batches_created_at, idx_migration_batches_status, idx_migration_records_batch_id, idx_migration_records_conflict, idx_migration_records_status (+5 more)

### Community 92 - "2. Usage Instructions"
Cohesion: 0.22
Nodes (7): 1. When to Use Docker, 2. Usage Instructions, Check Database Health, Connect Locally, Optional Local Docker Setup, Start Local PostgreSQL, Stop and Clean Up

### Community 93 - "6. Additional architecture and product gaps"
Cohesion: 0.22
Nodes (9): 6. Additional architecture and product gaps, P2-01 — No first-party Edge Function/API implementation was found, P2-02 — Regional land conventions are not passed into all calculations, P2-03 — Contact form and operational contact details need final wiring, P2-04 — Unused/legacy application artifacts create ambiguity, P2-05 — No automated retention/purge scheduler is present, P2-06 — No reminder delivery integration is present, P2-07 — Staff MFA and recovery policy remains unresolved (+1 more)

### Community 95 - "resolveCandidatePhotoUrl"
Cohesion: 0.12
Nodes (15): T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure, GMB-STOR-01 — Private Storage policies are not reproducibly established by repository migrations, 2026-11-30 — T-044 (GMB-STOR-01) — DONE: Complete live authenticated Storage HTTP verification & purge-order fix, verifyAndLoad(), AuthorizedDisclosureSnapshot, persistShareGrantAsync(), redeemShareGrantAsync(), executeCandidatePrivacyErasureAsync() (+7 more)

### Community 96 - "2. Required evidence checklist"
Cohesion: 0.20
Nodes (9): 1. Public does not mean public candidate data, 2. Required evidence checklist, 3. Final go-live record, Operations and usability, Product and workflows, Production deployment, Public Production Launch — Final Acceptance Checklist, Scale and recovery (+1 more)

### Community 97 - "STAGED DATA MIGRATION"
Cohesion: 0.28
Nodes (9): P1-39 — Staging engine does not use the new migration tables, P1-40 — Importer fabricates candidate facts, P1-41 — Import “merge_update” does not merge, P1-42 — Batch import is not atomic, P1-46 — Migration rollback is not a true rollback, P1-47 — Raw WhatsApp source content is stored as plaintext in migration schema, STAGED DATA MIGRATION, executeBatchImport() (+1 more)

### Community 98 - "vercel.json"
Cohesion: 0.29
Nodes (6): buildCommand, framework, headers, outputDirectory, rewrites, $schema

### Community 99 - "05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md"
Cohesion: 0.25
Nodes (7): 1. Executive verdict, 2. Scope and evidence limits, 3. Confirmed P0 release blockers, 7. Owner actions that code agents cannot safely do alone, 8. Required remediation sequence, 9. Final acceptance rule, Independent Repository Audit — 2026-11-15

### Community 100 - "14. Production Infrastructure, Environment Separation & Preflight (`T-050`)"
Cohesion: 0.29
Nodes (7): 0. Verified Live Production Evidence (`T-050`, 2026-12-18), 14. Production Infrastructure, Environment Separation & Preflight (`T-050`), 1. Environment Separation Matrix, 2. Hosting, Security Headers & TLS (`frontend/vercel.json`), 3. Secret Inventory & Safe Storage Destinations, 4. Auth Redirects, SMTP, Rate Limits, Backup & Rollback Checklist, 5. Itemized Owner Blockers for Live Production Verification

### Community 101 - "CRM AND EXTERNAL MATCHMAKERS"
Cohesion: 0.33
Nodes (6): CRM AND EXTERNAL MATCHMAKERS, P1-30 — CRM profile linkage is not persisted, P1-31 — CRM fallback values fabricate contact identity, P1-32 — Matchmaker code is used where database UUID is required, P1-33 — Tiered partner commission model is not represented in the SQL agreement table, P1-34 — Referral attribution only increments a counter

### Community 102 - "MATCHING AND DISCLOSURE"
Cohesion: 0.33
Nodes (6): MATCHING AND DISCLOSURE, P1-20 — Approval can be recorded when no evaluation exists, P1-21 — Match approval and match-case status update are not atomic, P1-22 — Approval identity is not constrained to Nadeem at the database boundary, P1-23 — Match-case uniqueness does not prevent reversed duplicate pairs, P1-24 — Match decision state is not restored into evaluation DTO

### Community 103 - "duplicateReview.ts"
Cohesion: 0.46
Nodes (6): checkDuplicateProfile(), DuplicateDetectionResult, DuplicateMatchReason, DuplicateReviewCandidate, normalizePersonName(), normalizePhoneNumber()

### Community 104 - "DEPLOYMENT AND DATABASE"
Cohesion: 0.17
Nodes (12): DEPLOYMENT AND DATABASE, P0-01 — Live migration runner is a false-success implementation, P0-02 — No PostgreSQL driver or executable migration service is present, P0-03 — Self-service profile creation is rejected by the database, P0-06 — Match-case creation sends human reference codes to UUID columns, P0-08 — Controlled disclosure grants are not persisted or redeemable, P0-09 — Sharing modal can fabricate a Nadeem session and has an authorization fallback, P0-11 — Customer correction request path cannot pass real authorization (+4 more)

### Community 105 - "public.match_cases"
Cohesion: 0.13
Nodes (16): idx_match_cases_profiles, idx_match_cases_status, idx_match_decisions_case, idx_match_evaluations_case, public.match_cases, public.match_decisions, public.match_evaluations, public.get_or_create_match_case() (+8 more)

### Community 107 - "validateProfileInput"
Cohesion: 0.43
Nodes (7): T-015 — Sibling profiles and structured property holdings integration, Sibling and Property Validation (Approved & Implemented in T-015 / OPEN-011), createProfile(), enrichPropertyDetails(), validateProfileInput(), validatePropertyDetails(), validateSiblingRecord()

### Community 108 - "AUTHENTICATION AND CONFIGURATION"
Cohesion: 0.29
Nodes (7): AUTHENTICATION AND CONFIGURATION, P1-01 — Auth state callback performs awaited Supabase calls, P1-03 — Unknown environment labels silently become development, P1-04 — Non-local HTTP Supabase URLs are accepted, P1-05 — Health status overstates actual service availability, P1-06 — CI secret scan is too narrow, P1-07 — Default Supabase auth persistence uses browser local storage

### Community 109 - "4. Owner Actions and Environment Setup"
Cohesion: 0.29
Nodes (7): 4.1 Owner-only actions, 4.2 Environment variables, 4.3 Owner local setup checklist, 4.4 Secret handling, 4.5 Owner decisions still needed, 4.6 First owner action, 4. Owner Actions and Environment Setup

### Community 110 - "3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`)"
Cohesion: 0.50
Nodes (4): 3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`), Field Inventory, Land Unit Conversion Invariants & Regional Variations, PropertyDetails

### Community 111 - "16. Android, Bilingual & Accessibility Acceptance (`T-053`)"
Cohesion: 0.50
Nodes (3): 16. Android, Bilingual & Accessibility Acceptance (`T-053`), 1. Real Headless Chrome Mobile Viewport & Accessibility Verification (`npm --prefix frontend run verify:a11y`), 2. Physical Android Device Acceptance Script (Owner Action — `09-MANUAL-OWNER-ACTIONS.md` §3.1)

### Community 112 - "FollowUpItem"
Cohesion: 0.23
Nodes (6): DetailedFollowUpItem, FollowUpRemindersSummary, CRMRepositoryImpl, ICRMRepository, resetCRMRepositoryForTesting(), FollowUpItem

### Community 113 - "Manual Owner Actions — Items Antigravity Cannot Reliably Complete Alone"
Cohesion: 0.29
Nodes (7): 1. Provider accounts, billing and production credentials, 2. Legal and customer-facing trust, 3. Physical and business acceptance, 4. Legacy WhatsApp and phone-gallery migration, 5. Final release authority, 6. Antigravity instructions for manual blockers, Manual Owner Actions — Items Antigravity Cannot Reliably Complete Alone

### Community 116 - "canTransitionStatus"
Cohesion: 0.22
Nodes (10): T-007 — Profile create/read/update and review lifecycle, 4.2 Profile registration and review, Customer registration, DTO and Database Row Separation (T-007), Review transitions (Approved & Implemented in T-007), Staff-created profile, P0-05 — Profile lifecycle state machine is not enforced by the database, canTransitionStatus() (+2 more)

### Community 118 - "Gulistan Marriage Bureau — Static Project Rules"
Cohesion: 0.08
Nodes (21): 10. Required final report, 1. Mandatory startup and source authority, 2. Product invariants — never violate, 3. Security and privacy invariants, 4. One-task-per-run execution protocol, 5. Required investigation and plan before coding, 6. Database and migration safety, 7. Implementation and verification (+13 more)

### Community 119 - "PROFILE DATA AND REPOSITORY MAPPING"
Cohesion: 0.20
Nodes (10): P1-08 — Profile wizard still manufactures candidate facts, P1-11 — Preferences persistence is incomplete and has a type mismatch, P1-12 — Sibling and property persistence is lossy, P1-13 — Profile create is not transactional, P1-15 — Customer portal selects the first profile rather than resolving ownership, P1-16 — Backend customer recommendations are always empty, P1-17 — Preference editor reports success without saving, P1-18 — Repository errors are silently converted to empty data in several paths (+2 more)

### Community 123 - "profileDTOToRow"
Cohesion: 0.26
Nodes (12): T-021 — Database schema completion and typed persistence repositories, T-045 — Remove hardcoded matchmaker identity and enforce UUID assignment (GMB-PROF-02), P0-04 — Consent schema contradicts the profile write path and defaults, P1-14 — Generated profile reference codes can collide, GMB-PROF-02 — Matchmaker identity has hardcoded and non-UUID fallback values, 2026-11-13, isCanonicalUuid(), parseHeightToInches() (+4 more)

### Community 124 - "17. Design Theme Review & Visual Invariants"
Cohesion: 0.22
Nodes (9): 17. Design Theme Review & Visual Invariants, 1. Executive Summary & Review Invariant, 2. Design Theme Specifications, 3. Implementation Token Strategy (Zero-Disruption Migration), 4. Android-First & Accessibility Guarantees, 5. Automated Device Matrix & RTL Verification Evidence (OPS-12), Theme 1: Gulistan Heritage (Active Baseline), Theme 2: Modern Trust (Alternative Corporate Palette) (+1 more)

### Community 129 - "Gulistan Marriage Bureau — Refactoring Programme"
Cohesion: 0.29
Nodes (7): Canonical Antigravity entry point, Current owner approval and launch sequence (2026-12-06), Evidence and completion, Governing sources, Gulistan Marriage Bureau — Refactoring Programme, Non-negotiable invariants, Start here

### Community 132 - "17. Legacy WhatsApp & Phone-Gallery Migration Pilot & Operator Guide (`T-052`)"
Cohesion: 0.40
Nodes (4): 17. Legacy WhatsApp & Phone-Gallery Migration Pilot & Operator Guide (`T-052`), 1. Live Staging Synthetic Pilot Verification (`backend/tests/t052_migration_pilot.test.js`), 2. Safe Operator Guide for Real WhatsApp & Phone-Gallery Batches, 3. Owner Blocker for Live Real-Data Batch

### Community 133 - "18. Independent Security & Release Audit (`T-055`)"
Cohesion: 0.40
Nodes (4): 18. Independent Security & Release Audit (`T-055`), 1. Live Verification Evidence Executed in This Session, 2. Findings Classification & Disposition, 3. Audit Independence Statement

### Community 135 - "15. End-to-End Business Workflows, Partner Finance & Owner Acceptance (`T-051`)"
Cohesion: 0.50
Nodes (3): 15. End-to-End Business Workflows, Partner Finance & Owner Acceptance (`T-051`), 1. Live Staging Automated E2E Verification (`backend/tests/t051_workflows_and_finance.test.js`), 2. Owner-Witnessed Acceptance Scenarios (For Nadeem Review)

## Knowledge Gaps
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AuthSession` connect `AuthSession` to `Language`, `auth.ts`, `disclosure.ts`, `lib/finance.ts`, `followUps.test.ts`, `App.tsx`, `getClientConfig`, `NadeemDashboard.tsx`, `Tasks`, `useFinance.ts`, `ProfileRepositoryImpl`, `2026-11-14`, `profiles.ts`, `e2e_scenarios.test.ts`, `photos.ts`, `types/index.ts`, `profiles.test.ts`, `repositories.ts`, `migration.ts`, `canAccessRole`, `followUps.ts`, `resolveCandidatePhotoUrl`, `FollowUpItem`, `profileDTOToRow`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `AuthSession` (e.g. with `T-042 — Prevent audit-event actor-role forgery (GMB-SEC-02)` and `4.13 Trusted Audit Event Logging & Append-Only Protection (T-042)`) actually correct?**
  _`AuthSession` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `t054_monitoring_and_alerts.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.0766488413547237 - nodes in this community are weakly interconnected._
- **Why does `Tasks` connect `Tasks` to `auth.ts`, `disclosure.ts`, `lib/finance.ts`, `3. Authorization, Privacy and Threat Model`, `followUps.test.ts`, `deploy-migrations.js`, `App.tsx`, `Tasks`, `useFinance.ts`, `ProfileRepositoryImpl`, `capacity-benchmark.js`, `2026-11-14`, `profiles.ts`, `photos.ts`, `e2e_scenarios.test.ts`, `migration.ts`, `resolveCandidatePhotoUrl`, `validateProfileInput`, `canTransitionStatus`, `profileDTOToRow`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `ProfileRecord` (e.g. with `T-007 — Profile create/read/update and review lifecycle` and `T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership`) actually correct?**
  _`ProfileRecord` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05698778833107191 - nodes in this community are weakly interconnected._
- **Why does `2. Implementation and Refactoring Blueprint` connect `2.3 Workstreams and order` to `refactor/README.md`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._