# Graph Report - gulistan-marriage-bureau  (2026-12-23)

## Corpus Check
- 204 files · ~287,321 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 5, .example 1, .css 1)

## Summary
- 2110 nodes · 4547 edges · 121 communities (112 shown, 9 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 327 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f3f9b8d7`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- t054_monitoring_and_alerts.test.js
- ProfileRecord
- 00003_complete_normalized_schema.sql
- auth.ts
- t051_workflows_and_finance.test.js
- 5. P1 test, scale and operational evidence gaps
- disclosure.ts
- ref_node_assert
- lib/finance.ts
- repositories.test.ts
- followUps.ts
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
- 00018_protect_internal_notes_staff_only.sql
- Architecture & Specifications
- types/index.ts
- Architecture & Specifications
- Tasks
- FinanceRepositoryImpl
- t044_storage_policies.test.js
- restore-drill.js
- ProfileRepositoryImpl
- 1.2 Findings register
- Architecture & Specifications
- steps
- ProfileWizard.tsx
- 3. Acceptance, Test and Release Gates
- Architecture & Specifications
- capacity-benchmark.js
- 2026-11-14
- t041_search_disclosure.test.js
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
- 9. Open Decisions and Decision Log
- photos.ts
- t043_share_grants_binding.test.js
- 5. Matching Engine and Controlled Sharing
- App.original.tsx
- Backend Tests & QA Verification
- 7. Testing, Release and Operations
- logic.test.ts
- Gulistan Marriage Bureau — Static Project Rules
- e2e_scenarios.test.ts
- 2. Ordered execution programme
- 4. Confirmed P1 functional and data-integrity issues
- Architecture & Specifications
- Frontend Components & UI Layout
- t046_internal_notes.test.js
- Tasks
- repositories.ts
- 13. Backup, Disaster Recovery and Media Restore Drill
- migration.ts
- AuthSession
- canAccessRole
- steps
- 4. Backend Workflows and Contracts
- production-preflight.js
- public.profiles
- Navbar.tsx
- smoke-test.js
- public.share_grants
- security_role_matrix.test.js
- 10. Frontend Domain Inventory for Backend Mapping
- Module 01 — Supabase Auth Integration Specification
- Module 01 — Authentication and Session Integrity
- public.update_profile_preferences
- public.migration_staged_records
- 2. Usage Instructions
- 6. Additional architecture and product gaps
- MockStorage
- resolveCandidatePhotoUrl
- 2. Required evidence checklist
- 3. Authorization, Privacy and Threat Model
- vercel.json
- matching.ts
- 14. Production Infrastructure, Environment Separation & Preflight (`T-050`)
- AI Agent Task Queue — Gulistan Marriage Bureau
- MATCHING AND DISCLOSURE
- DEPLOYMENT AND DATABASE
- public.candidate_consents
- AUTHENTICATION AND CONFIGURATION
- 4. Owner Actions and Environment Setup
- convertMarlaToKanal
- AGENT_TASK_QUEUE.md
- FollowUpItem
- Manual Owner Actions — Items Antigravity Cannot Reliably Complete Alone
- canTransitionStatus
- Gulistan Marriage Bureau — Reusable Antigravity Execution Prompt
- PROFILE DATA AND REPOSITORY MAPPING
- profileDTOToRow
- MockStorage
- Gulistan Marriage Bureau — Refactoring Programme
- 17. Legacy WhatsApp & Phone-Gallery Migration Pilot & Operator Guide (`T-052`)

## God Nodes (most connected - your core abstractions)
1. `AuthSession` - 139 edges
2. `getClientConfig()` - 74 edges
3. `getSupabaseClient()` - 65 edges
4. `canAccessRole()` - 61 edges
5. `ProfileRecord` - 57 edges
6. `public.profiles` - 49 edges
7. `Tasks` - 41 edges
8. `2026-11-14` - 37 edges
9. `Language` - 35 edges
10. `App()` - 31 edges

## Surprising Connections (you probably didn't know these)
- `2026-11-30 — T-045 (GMB-PROF-02): Enforce canonical matchmaker UUID derivation and remove hardcoded labels` --references--> `isCanonicalUuid()`  [INFERRED]
  BIBLE/CHANGELOG.md → frontend/src/lib/profiles.ts
- `P1-14 — Generated profile reference codes can collide` --references--> `profileDTOToRow()`  [INFERRED]
  backend/docs/refactor/05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md → frontend/src/lib/profiles.ts
- `2026-11-29 — T-041 (GMB-SEC-01): Restrict profile search to authorized disclosure` --references--> `fetchProfiles()`  [INFERRED]
  BIBLE/CHANGELOG.md → frontend/src/lib/profiles.ts
- `2.3 Profile field mapping from the current UI` --references--> `ProfileRecord`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/types/index.ts
- `Migration Batches and Staged Records (T-038 / Migration 00011)` --references--> `IMigrationRepository`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/lib/repositories.ts

## Import Cycles
- None detected.

## Communities (121 total, 9 thin omitted)

### Community 0 - "t054_monitoring_and_alerts.test.js"
Cohesion: 0.06
Nodes (38): 16. Production Monitoring, Alerting & Incident Response Runbook, 1.1 Five-Component Health Boundary (`CFG-04`), 1. System Health & Telemetry Architecture, 2. Automated Alert Triggers & Paging Thresholds, 3. Incident Response Runbooks, 4.1 Live Production Telemetry & Log Scrubbing (`backend/scripts/monitoring-check.js`), 4.2 Tabletop Exercise Outcomes (2026-12-18), 4. `T-054` Live Telemetry, Alert Scrubbing & Tabletop Exercise Addendum (2026-12-18) (+30 more)

### Community 1 - "ProfileRecord"
Cohesion: 0.18
Nodes (20): AuthModal(), AuthModalProps, FooterProps, NavbarProps, ControlledSharingModalProps, ProfileCardProps, ProfileDetailModalProps, CustomerPortalProps (+12 more)

### Community 2 - "00003_complete_normalized_schema.sql"
Cohesion: 0.12
Nodes (28): idx_crm_follow_ups_assigned, idx_crm_follow_ups_profile, idx_crm_follow_ups_sched, idx_external_matchmakers_code, idx_external_matchmakers_status, idx_match_cases_profiles, idx_match_cases_status, idx_match_decisions_case (+20 more)

### Community 3 - "auth.ts"
Cohesion: 0.13
Nodes (28): T-019 — Module 01 / Workstream W0: Supabase Auth integration, trusted role mapping & C-01 completion, T-032 — Auth account status, customer/profile ownership, consent schema, audit integrity, database-enforced lifecycle/RLS, 3.9 Client session and access control integration (T-006), P0-16 — Suspended/pending user account status is not enforced during authentication, AuthResult, AuthUser, buildSessionFromProvider(), currentSession (+20 more)

### Community 4 - "t051_workflows_and_finance.test.js"
Cohesion: 0.05
Nodes (22): APP_PATH, BACKEND_ROOT, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, REPO_ROOT (+14 more)

### Community 5 - "5. P1 test, scale and operational evidence gaps"
Cohesion: 0.10
Nodes (19): 1. Executive verdict, 2. Scope and evidence limits, 3. Confirmed P0 release blockers, 5. P1 test, scale and operational evidence gaps, 7. Owner actions that code agents cannot safely do alone, 8. Required remediation sequence, 9. Final acceptance rule, Independent Repository Audit — 2026-11-15 (+11 more)

### Community 6 - "disclosure.ts"
Cohesion: 0.10
Nodes (29): T-010 — Controlled disclosure and WhatsApp draft generation, 5.11 Implemented Controlled Disclosure & WhatsApp Proposal Engine (T-010), computeSha256(), activeShareGrantsByHash, activeShareGrantsByToken, AuthorizedDisclosedData, authorizeDisclosure(), BUREAU_OFFICE_PHONE (+21 more)

### Community 7 - "ref_node_assert"
Cohesion: 0.05
Nodes (47): __dirname, __filename, WORKFLOW_PATH, __dirname, DISCLOSURE_CODE_PATH, __filename, MIGRATION_PATH, OPEN_DECISIONS_PATH (+39 more)

### Community 8 - "lib/finance.ts"
Cohesion: 0.05
Nodes (48): T-012 — Auditable financial ledger, T-026 — Financial ledger correctness and persistence, 4.7 Financial workflows (T-012 — Auditable Financial Ledger), 6.1 Goal, 6.2 Do not rewrite the app, 6.3 Introduce a typed data-access boundary, 6.4 Suggested migration sequence, 6.5 UI and state rules (+40 more)

### Community 9 - "repositories.test.ts"
Cohesion: 0.14
Nodes (20): T-020 — Refactor Workstream W1: Configuration schema, production demo-mode rejection & distinct service health, P1-02 — Staging can silently fall back to demo mode, BackendHealthStatus, ClientConfig, ConfigValidationResult, getBackendHealthStatus(), resetClientConfigForTesting(), ServiceComponentHealth (+12 more)

### Community 10 - "followUps.ts"
Cohesion: 0.11
Nodes (32): T-011 — Follow-ups and external matchmaker attribution, T-025 — External matchmaker agreements, CRM and follow-ups, 4.8 Follow-ups and External Matchmaker Attribution (T-011), attributeProfileToMatchmaker(), auditEventsStore, calculateFollowUpReminders(), canAccessCRM(), completeFollowUp() (+24 more)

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
Cohesion: 0.08
Nodes (23): dependencies, pg@^8.23.1, description, engines, node, keywords, name, private (+15 more)

### Community 19 - "Authentication & Access Control"
Cohesion: 0.12
Nodes (16): 2026-11-07 — Initial remediation session, 2026-11-13 — Module 01 Supabase Auth integration, trusted role mapping & C-01 verification, 2026-11-13 — Product Owner workflow decision and direct-main transfer, Actual Validation Results, Changes committed, Commit checkpoints, Direct-main transfer, Module 01 — Work Log (+8 more)

### Community 20 - "deploy-migrations.js"
Cohesion: 0.13
Nodes (34): T-031 — Real migration runner, migration history/checksum, local PostgreSQL integration and staging migration verification, applySingleMigration(), calculateMigrationChecksum(), DEFAULT_MIGRATIONS_TABLE, __dirname, ensureMigrationTable(), __filename, getAppliedMigrations() (+26 more)

### Community 21 - "App.tsx"
Cohesion: 0.12
Nodes (17): T-018 — Permanent language persistence across browser, cold load, and all stakeholder profiles, App(), loadCustomerRecommendations(), Footer(), signOut(), subscribeToAuthChanges(), updateUserPreferredLanguage(), applyDocumentLanguage() (+9 more)

### Community 22 - "getClientConfig"
Cohesion: 0.16
Nodes (10): 5.12 Match Cases, Canonical Uniqueness and Atomic Decision Prerequisites (T-035), getClientConfig(), generateCryptoUUID(), persistShareGrantAsync(), mapBatchRowToRecord(), mapStagedRowToRecord(), MatchRepositoryImpl, MigrationRepositoryImpl (+2 more)

### Community 23 - "Frontend Components & UI Layout"
Cohesion: 0.13
Nodes (15): dependencies, dotenv@^17.2.3, express@^4.21.2, @google/genai@^2.4.0, lucide-react@^0.546.0, motion@^12.23.24, react@^19.0.1, react-dom@^19.0.1 (+7 more)

### Community 24 - "Subsystem Community 24"
Cohesion: 0.13
Nodes (14): 1. Lead Matchmaker Operational Desk (Nadeem Desk), 2. 7-Step Guided Profile Wizard, 3. Customer & Candidate Portal, 4. Administrator Governance & Security, 5. Full Bilingual Localization (English & اردو), 🏛️ Architectural Heritage & Design Philosophy, 🚀 Getting Started, Gulistan Marriage Bureau • گلستان میرج بیورو (+6 more)

### Community 25 - "Current Source Audit — 2026-11-29"
Cohesion: 0.17
Nodes (12): 1. Executive conclusion, 2. Evidence standard, 3. Confirmed findings, 4. Documentation and agent workflow defects, 5. Documentation disposition, 6. Required remediation order, 7. Release decision, Current Source Audit — 2026-11-29 (+4 more)

### Community 26 - "00018_protect_internal_notes_staff_only.sql"
Cohesion: 0.50
Nodes (4): public.create_profile_bundle(), public.guard_profiles_internal_notes_mutation(), public.update_profile_details(), trg_guard_profiles_internal_notes

### Community 27 - "Architecture & Specifications"
Cohesion: 0.13
Nodes (14): 2.1 Design rules, 2.2 Proposed entities, 2.3 Profile field mapping from the current UI, 2.4 Enums and controlled values, 2.5.1 Search Indexes & Keyset Pagination (Migration 00012 / T-039), 2.5 Data integrity and indexing, 2.6 Seed data and migrations, 2. Backend Data Model (+6 more)

### Community 28 - "types/index.ts"
Cohesion: 0.25
Nodes (17): ControlledSharingModal(), ProfileCard(), ProfileDetailModal(), CustomerPortal(), BestMatchView(), FollowUpsView(), MatchReview(), NadeemDashboard() (+9 more)

### Community 29 - "Architecture & Specifications"
Cohesion: 0.15
Nodes (13): 15. Staging & Production Deployment Runbook, 1. Overview & Pre-requisites, 2. Step-by-Step Provisioning Guide, 3. Applying Migrations to Live Database, 4. Smoke-Testing the Live Environment, 5. Frontend Production Release, 6. Post-Deployment Verification Checklist, Build and Deploy Command (+5 more)

### Community 30 - "Tasks"
Cohesion: 0.18
Nodes (11): T-024 — Deterministic matching, persisted evaluations and Nadeem approvals, T-035 — Match UUID mapping, canonical pair uniqueness, persisted current evaluation, Nadeem-only decision and atomic approval/share preconditions, P0-10 — Share operation does not enforce the persisted match approval, evaluateCandidateMatch(), rankCandidatesForProfile(), adminSession, candidateSession, sampleCompatibleBride (+3 more)

### Community 31 - "FinanceRepositoryImpl"
Cohesion: 0.47
Nodes (3): T-037 — Matchmaker UUID/code correction, referral attribution, tiered agreement schema, finance settlement/reversal integrity and accounting tests, FinanceRepositoryImpl, resetFinanceRepositoryForTesting()

### Community 32 - "t044_storage_policies.test.js"
Cohesion: 0.12
Nodes (9): BACKEND_ROOT, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, PHOTOS_TS_PATH, REPO_ROOT (+1 more)

### Community 33 - "restore-drill.js"
Cohesion: 0.21
Nodes (20): T-049 — Perform an actual isolated database and private-media restore, 0. Live Isolated Database & Private-Media Restore Results (`T-049`, 2026-12-06), computeBinaryChecksum(), computeChecksum(), createSyntheticDatabaseState(), deriveRecoveryDatabaseUrl(), executePointInTimeRestore(), executeRestoreDrill() (+12 more)

### Community 34 - "ProfileRepositoryImpl"
Cohesion: 0.19
Nodes (16): Current source-audit remediation tasks (2026-11-29), T-039 — Server pagination, indexed search, bounded payloads, actual PostgreSQL 100k benchmark and concurrency testing, T-041 — Restrict profile search to authorized disclosure (GMB-SEC-01), T-042 — Prevent audit-event actor-role forgery (GMB-SEC-02), T-043 — Bind share grants to persisted Nadeem approval (GMB-SEC-03), T-046 — Fix internal-notes persistence mapping (GMB-PROF-01), Caller Authorization Boundaries (`T-041` / `GMB-SEC-01`), useProfiles() (+8 more)

### Community 35 - "1.2 Findings register"
Cohesion: 0.13
Nodes (15): 1.1 Executive status and authentication discrepancy, 1.2 Findings register, 1.3 Contradictions to reconcile, 1.4 Key files, 1.5 Limits, 1. Comprehensive Repository Audit, A. Authentication, identity and authorization, B. Configuration and demo isolation (+7 more)

### Community 36 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (9): 1.1 Product context, 1.2 Current frontend — preserve it, 1.3 Backend baseline, 1.4 Trust boundaries, 1.5 Proposed logical architecture, 1.6 Architecture principles, 1.7 Environments and configuration, 1.8 Docker decision (+1 more)

### Community 37 - "steps"
Cohesion: 0.08
Nodes (25): ALERT_CHANNEL, PRODUCTION_APP_URL, PRODUCTION_DATABASE_URL, PRODUCTION_SUPABASE_SERVICE_ROLE_KEY, PRODUCTION_SUPABASE_URL, jobs, production-health, name (+17 more)

### Community 38 - "ProfileWizard.tsx"
Cohesion: 0.33
Nodes (13): ProfileWizard(), formatFixedHeight(), isValidCareerEduText(), isValidPersonName(), isValidTaxonomyText(), parseFixedHeightParts(), ProfileSummaryDTO, toTitleCaseInput() (+5 more)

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
Cohesion: 0.15
Nodes (10): T-027 — Frontend application and feature-boundary refactor, 2026-11-29 — T-042 (GMB-SEC-02): Prevent audit-event actor-role forgery, useFinance(), useSettings(), AuditRepositoryImpl, IAuditRepository, ISettingsRepository, resetAuditRepositoryForTesting() (+2 more)

### Community 43 - "t041_search_disclosure.test.js"
Cohesion: 0.10
Nodes (13): ALL_MIGRATIONS, COMBINED_SQL, CORE_TABLES, __dirname, __filename, MIGRATIONS_DIR, BACKEND_ROOT, __dirname (+5 more)

### Community 44 - "Frontend Components & UI Layout"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@^4.3.3, vite@^8.3.0, @vitejs/plugin-react@^6.1.1, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 45 - "Subsystem Community 45"
Cohesion: 0.25
Nodes (5): fs, http, MIME_TYPES, path, server

### Community 46 - "profiles.ts"
Cohesion: 0.13
Nodes (25): T-021 — Database schema completion and typed persistence repositories, P1-09 — DTO fallback still fabricates a property object, P1-10 — Nested database DTOs are not mapped from snake_case to camelCase, createProfile(), demoProfiles, formatInchesToHeight(), parseHeightToInches(), PERMITTED_STATUS_TRANSITIONS (+17 more)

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
Cohesion: 0.08
Nodes (20): idx_user_roles_user_id, public.auth_has_role(), public.auth_is_staff(), public.user_roles, idx_user_profiles_email, public.user_profiles, idx_profiles_account_id, public.auth_is_account_active() (+12 more)

### Community 54 - "Owner Approval and Antigravity Execution Mandate"
Cohesion: 0.25
Nodes (8): 1. Owner authorization, 2. Binding product decisions to implement, 3. Existing decisions are approved; unresolved technical specifics are not invented, 4. Execution authority, 5. Evidence and truth standard, 6. Execution protocol, 7. Release target, Owner Approval and Antigravity Execution Mandate

### Community 55 - "public.financial_transactions"
Cohesion: 0.24
Nodes (12): idx_financial_tx_created_at, idx_financial_tx_matchmaker, idx_financial_tx_status, idx_financial_tx_type, public.financial_transactions, idx_referral_attributions_created, idx_referral_attributions_mm, idx_referral_attributions_profile (+4 more)

### Community 56 - "9. Open Decisions and Decision Log"
Cohesion: 0.29
Nodes (7): 9.1 Initial decision log, 9.2 Safe defaults while decisions are open, 9.3 How to close an open decision, 9.4 Decisions Closed on 2026-10-24, 9.5 Active Operational Blockers (Updated 2026-11-30), 9.6 Owner implementation authorization — 2026-12-06, 9. Open Decisions and Decision Log

### Community 57 - "photos.ts"
Cohesion: 0.11
Nodes (28): T-008 — Private photos and consent-gated access, T-044 — Reproducible private Storage policies and live verification (GMB-STOR-01), 3.10 Private photo storage and consent-gated access (T-008), P0-07 — Photo upload, signed grants and deletion are in-memory only, P1-28 — Privacy erasure only touches the demo photo map, generateSecureToken(), activeGrantsByHash, activeGrantsByToken (+20 more)

### Community 58 - "t043_share_grants_binding.test.js"
Cohesion: 0.12
Nodes (9): BACKEND_ROOT, __dirname, DISCLOSURE_TS_PATH, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, MODAL_TSX_PATH (+1 more)

### Community 59 - "5. Matching Engine and Controlled Sharing"
Cohesion: 0.14
Nodes (14): T-009 — Preferences and deterministic matching, 5.10 Implemented Deterministic Matching Specification (T-009), 5.13 Persisted Nadeem Approval & Server-Derived Share Grant Binding (T-043), 5.1 Purpose and non-goals, 5.2 Matching pipeline, 5.3 Existing frontend logic is not authoritative, 5.4 Required evaluation record, 5.5 Fairness and sensitive criteria (+6 more)

### Community 60 - "App.original.tsx"
Cohesion: 0.19
Nodes (18): App(), ArchFrame(), ArchFrameProps, INITIAL_AUDIT_LOGS, INITIAL_FOLLOW_UPS, INITIAL_MATCHMAKERS, INITIAL_PROFILES, INITIAL_RECOMMENDATIONS (+10 more)

### Community 61 - "Backend Tests & QA Verification"
Cohesion: 0.40
Nodes (4): 2026-11-13 — Execution Run Evidence, Acceptance, Evidence log, Module 01 — Test Results

### Community 62 - "7. Testing, Release and Operations"
Cohesion: 0.14
Nodes (14): 7.1 Required quality gates, 7.2 Test layers, 7.3 Migrations, 7.4 Environments and secrets, 7.5 Backup and recovery, 7.6 Release process, 7.7 Monitoring and incidents, 7.8 GitHub Actions CI Gate (`T-047`) (+6 more)

### Community 63 - "logic.test.ts"
Cohesion: 0.09
Nodes (24): 3.1 Candidate Profile Entity (`ProfileRecord`), 3.2 Sibling Repeating Structure (`SiblingRecord`), 3.4 Partner Preferences & Multi-Tier Criteria Classification (`PartnerPreference`), 3.5 Match Recommendation & Review Lifecycle (`MatchRecommendation`), 3.6 Controlled Sharing & Granular Disclosure (`DisclosureOptions`), 3.7 Follow-Up & CRM Task Engine (`FollowUpItem`), 3.8 Collaborative Financial Ledger (`FinancialTransaction`, `ExternalMatchmaker`), 3.9 Audit Trail (`AuditLogItem`) (+16 more)

### Community 64 - "Gulistan Marriage Bureau — Static Project Rules"
Cohesion: 0.17
Nodes (10): Deprecated — Antigravity Master Implementation Prompt, 1. Authority and ownership, 2. Truthfulness and customer data, 3. Privacy and security, 4. Business authority and AI, 5. Engineering boundaries, 6. Mandatory task workflow, 7. Status vocabulary (+2 more)

### Community 65 - "e2e_scenarios.test.ts"
Cohesion: 0.15
Nodes (22): T-030 — Backup, restore, monitoring, Android/RTL and final release, 17. Design Theme Review & Visual Invariants, 1. Executive Summary & Review Invariant, 2. Design Theme Specifications, 3. Implementation Token Strategy (Zero-Disruption Migration), 4. Android-First & Accessibility Guarantees, 5. Automated Device Matrix & RTL Verification Evidence (OPS-12), Theme 1: Gulistan Heritage (Active Baseline) (+14 more)

### Community 66 - "2. Ordered execution programme"
Cohesion: 0.13
Nodes (15): 1. Starting point and evidence boundary, 2. Ordered execution programme, 3. Dependency and blocker policy, 4. Definition of project completion, Remaining Refactoring and Public Launch Workplan, T-047 — Repair and prove CI, T-048 — Real PostgreSQL capacity benchmark, T-049 — Real backup and recovery drill (+7 more)

### Community 67 - "4. Confirmed P1 functional and data-integrity issues"
Cohesion: 0.18
Nodes (11): 4. Confirmed P1 functional and data-integrity issues, FINANCE, P1-25 — No Storage object policies are defined in the migrations, P1-26 — Photo display maps a storage path to an image URL, P1-27 — Share grant schema does not store the claimed fixed snapshot/match binding, P1-29 — Bureau office contact is an explicit placeholder, P1-35 — Reversal references mix database UUID and human transaction reference, P1-36 — Duplicate reversal is not prevented atomically (+3 more)

### Community 70 - "t046_internal_notes.test.js"
Cohesion: 0.10
Nodes (12): BACKEND_ROOT, DETAIL_MODAL_PATH, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_019_PATH, MIGRATION_020_PATH (+4 more)

### Community 71 - "Tasks"
Cohesion: 0.14
Nodes (14): T-001 — Inventory frontend domain contracts for backend mapping, T-002 — Prepare minimum owner decision sheet, T-003 — Establish backend tooling without production connections, T-004 — First approved database migration and access-control baseline, T-005 — Typed backend client/configuration boundary, T-006 — Authentication and session integration, T-013 — Security, scale, backup and release review, T-014 — Staging deployment automation, live Supabase migration script, and production smoke-test harness (+6 more)

### Community 72 - "repositories.ts"
Cohesion: 0.04
Nodes (37): useAuditLogs(), UseAuditLogsResult, UseProfilesResult, UseSettingsResult, AuthorizedDisclosureSnapshot, AppSettings, demoAgreementsStore, demoAuditLogsStore (+29 more)

### Community 73 - "13. Backup, Disaster Recovery and Media Restore Drill"
Cohesion: 0.18
Nodes (11): 13. Backup, Disaster Recovery and Media Restore Drill, 1. Scope & Objective, 2. In-Memory Data Structure Recovery Simulation Results, 3.1 Live Database Backup Procedure, 3.2 Live Database Restore Procedure, 3.3 Private Media (Photo) Storage Recovery Procedure, 3. Live PostgreSQL & Cloud Disaster Recovery Runbook, 4.1 Recovery Point Objective (RPO) (+3 more)

### Community 74 - "migration.ts"
Cohesion: 0.08
Nodes (51): T-028 — Staged WhatsApp and phone-gallery migration, 4.11 Staged Migration Engine, Consent Review, and Durable Rollback (T-038), P1-39 — Staging engine does not use the new migration tables, P1-40 — Importer fabricates candidate facts, P1-41 — Import “merge_update” does not merge, P1-42 — Batch import is not atomic, P1-43 — Consent parser treats text mentions as consent proof, P1-44 — Gallery migration metadata is not a photo import (+43 more)

### Community 75 - "AuthSession"
Cohesion: 0.13
Nodes (8): T-038 — Durable migration batches, explicit consent review, no fabricated fields, real file hashing, atomic/resumable import, true merge and rollback, AuthSession, MatchEvaluation, IMatchRepository, IMigrationRepository, IProfileRepository, MigrationBatchRecord, MigrationStagedRecord

### Community 76 - "canAccessRole"
Cohesion: 0.14
Nodes (9): useMatchmakers(), UseMatchmakersResult, IMatchmakerRepository, matchmakerRepository, MatchmakerRepositoryImpl, resetMatchmakerRepositoryForTesting(), DetailedExternalMatchmaker, PartnerAgreement (+1 more)

### Community 77 - "steps"
Cohesion: 0.06
Nodes (39): concurrency, cancel-in-progress, group, CANDIDATE_PHOTO_BUCKET, DATABASE_URL, HAS_STAGING_API, HAS_STAGING_DB, SUPABASE_ANON_KEY (+31 more)

### Community 78 - "4. Backend Workflows and Contracts"
Cohesion: 0.20
Nodes (10): 4.10 Error contract, 4.12 Server-Side Pagination, Keyset Cursors, and Bounded Payload Workflows (T-039), 4.13 Trusted Audit Event Logging & Append-Only Protection (T-042), 4.1 API approach, 4.3 Profile update and duplicate review, 4.4 Search, 4.5 Match review, 4.6 Controlled sharing (+2 more)

### Community 79 - "production-preflight.js"
Cohesion: 0.24
Nodes (12): __dirname, extractSupabaseProjectRef(), __filename, FORBIDDEN_BUNDLE_PATTERNS, isPlaceholderValue(), PLACEHOLDER_TOKENS, REPO_ROOT, REQUIRED_SECURITY_HEADERS (+4 more)

### Community 80 - "public.profiles"
Cohesion: 0.15
Nodes (20): idx_profiles_caste, idx_profiles_created_at, idx_profiles_created_by, idx_profiles_current_city, idx_profiles_gender, idx_profiles_marital_status, idx_profiles_status, public.profiles (+12 more)

### Community 82 - "Navbar.tsx"
Cohesion: 0.31
Nodes (9): Navbar(), ScrollAnimationBackground(), CLARITY_CHANGE_EVENT, CLARITY_STORAGE_KEY, ClarityMode, persistClarityPreference(), resolveInitialClarity(), eventListeners (+1 more)

### Community 83 - "smoke-test.js"
Cohesion: 0.38
Nodes (8): OPS-03 — Live smoke test can report false security success, __dirname, __filename, MIGRATIONS_DIR, runSmokeTests(), validateEnvironmentSanity(), validateSecurityBaseline(), validateStorageSecurity()

### Community 84 - "public.share_grants"
Cohesion: 0.17
Nodes (11): idx_share_grants_expiry, idx_share_grants_profile, idx_share_grants_token_hash, public.share_grants, idx_share_grants_match_case, public.create_share_grant(), public.redeem_share_grant(), public.revoke_share_grant() (+3 more)

### Community 85 - "security_role_matrix.test.js"
Cohesion: 0.33
Nodes (4): adminSession, customerSession, nadeemSession, suspendedCustomerSession

### Community 86 - "10. Frontend Domain Inventory for Backend Mapping"
Cohesion: 0.22
Nodes (9): 10. Frontend Domain Inventory for Backend Mapping, 1. Executive Summary & Purpose, 2. Frontend Tooling & Runtime Environment Baseline, 4.1 Prototype Persona Switching vs. Trusted Authentication, 4.2 Photo Privacy & Storage Boundary, 4. Security, Authorization & Privacy Boundaries, 5. Cross-Reference to Open Decisions, 6. Verification & Traceability Summary (+1 more)

### Community 87 - "Module 01 — Supabase Auth Integration Specification"
Cohesion: 0.20
Nodes (9): 1. Approved decision, 2. Pre-existing C-01 work, 3. Technical integration requirements, 4. Account creation policy is unresolved unless the SRS explicitly answers it, 5. Authorization and RLS, 6. Redirects and email delivery, 7. Tests, 9. Current known environment limitation (+1 more)

### Community 89 - "Module 01 — Authentication and Session Integrity"
Cohesion: 0.14
Nodes (13): 10. Status, 1. Objective, 2. Evidence from the audited repository, 3. Scope of this module, 4. Required behavior, 5. Permitted implementation files, 6. Acceptance criteria, 7. Test plan (+5 more)

### Community 90 - "public.update_profile_preferences"
Cohesion: 0.25
Nodes (5): idx_profile_preferences_profile, public.profile_preferences, public.update_profile_preferences(), public.validate_profile_preferences_row(), trg_validate_profile_preferences

### Community 91 - "public.migration_staged_records"
Cohesion: 0.12
Nodes (17): idx_audit_events_created_at, idx_audit_events_target, public.audit_events, idx_migration_batches_created_at, idx_migration_batches_status, idx_migration_records_batch_id, idx_migration_records_conflict, idx_migration_records_status (+9 more)

### Community 92 - "2. Usage Instructions"
Cohesion: 0.22
Nodes (7): 1. When to Use Docker, 2. Usage Instructions, Check Database Health, Connect Locally, Optional Local Docker Setup, Start Local PostgreSQL, Stop and Clean Up

### Community 93 - "6. Additional architecture and product gaps"
Cohesion: 0.22
Nodes (9): 6. Additional architecture and product gaps, P2-01 — No first-party Edge Function/API implementation was found, P2-02 — Regional land conventions are not passed into all calculations, P2-03 — Contact form and operational contact details need final wiring, P2-04 — Unused/legacy application artifacts create ambiguity, P2-05 — No automated retention/purge scheduler is present, P2-06 — No reminder delivery integration is present, P2-07 — Staff MFA and recovery policy remains unresolved (+1 more)

### Community 95 - "resolveCandidatePhotoUrl"
Cohesion: 0.16
Nodes (13): T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure, 3.6 Photos and files, GMB-STOR-01 — Private Storage policies are not reproducibly established by repository migrations, 2026-11-30 — T-044 (GMB-STOR-01) — DONE: Complete live authenticated Storage HTTP verification & purge-order fix, SecurePhotoViewer(), verifyAndLoad(), redeemShareGrantAsync(), executeCandidatePrivacyErasureAsync() (+5 more)

### Community 96 - "2. Required evidence checklist"
Cohesion: 0.20
Nodes (9): 1. Public does not mean public candidate data, 2. Required evidence checklist, 3. Final go-live record, Operations and usability, Product and workflows, Production deployment, Public Production Launch — Final Acceptance Checklist, Scale and recovery (+1 more)

### Community 97 - "3. Authorization, Privacy and Threat Model"
Cohesion: 0.25
Nodes (8): 3.1 Security posture, 3.2 Role model, 3.3 Authorization matrix (minimum baseline), 3.4 Supabase implementation rules, 3.5 Consent and privacy, 3.7 Audit and logging, 3.8 Threats to test, 3. Authorization, Privacy and Threat Model

### Community 98 - "vercel.json"
Cohesion: 0.29
Nodes (6): buildCommand, framework, headers, outputDirectory, rewrites, $schema

### Community 99 - "matching.ts"
Cohesion: 0.29
Nodes (7): CriterionResult, EvaluatedCriterion, IMPORTANCE_WEIGHTS, MATCHING_ALGORITHM_VERSION, PreShareEligibilityResult, MatchEvaluationRecord, CriteriaImportance

### Community 100 - "14. Production Infrastructure, Environment Separation & Preflight (`T-050`)"
Cohesion: 0.29
Nodes (7): 0. Verified Live Production Evidence (`T-050`, 2026-12-18), 14. Production Infrastructure, Environment Separation & Preflight (`T-050`), 1. Environment Separation Matrix, 2. Hosting, Security Headers & TLS (`frontend/vercel.json`), 3. Secret Inventory & Safe Storage Destinations, 4. Auth Redirects, SMTP, Rate Limits, Backup & Rollback Checklist, 5. Itemized Owner Blockers for Live Production Verification

### Community 101 - "AI Agent Task Queue — Gulistan Marriage Bureau"
Cohesion: 0.50
Nodes (4): AI Agent Task Queue — Gulistan Marriage Bureau, Execution protocol, Status meanings, Task history

### Community 102 - "MATCHING AND DISCLOSURE"
Cohesion: 0.33
Nodes (6): MATCHING AND DISCLOSURE, P1-20 — Approval can be recorded when no evaluation exists, P1-21 — Match approval and match-case status update are not atomic, P1-22 — Approval identity is not constrained to Nadeem at the database boundary, P1-23 — Match-case uniqueness does not prevent reversed duplicate pairs, P1-24 — Match decision state is not restored into evaluation DTO

### Community 104 - "DEPLOYMENT AND DATABASE"
Cohesion: 0.17
Nodes (12): DEPLOYMENT AND DATABASE, P0-01 — Live migration runner is a false-success implementation, P0-02 — No PostgreSQL driver or executable migration service is present, P0-03 — Self-service profile creation is rejected by the database, P0-06 — Match-case creation sends human reference codes to UUID columns, P0-08 — Controlled disclosure grants are not persisted or redeemable, P0-09 — Sharing modal can fabricate a Nadeem session and has an authorization fallback, P0-11 — Customer correction request path cannot pass real authorization (+4 more)

### Community 105 - "public.candidate_consents"
Cohesion: 0.15
Nodes (8): idx_candidate_consents_profile_id, public.candidate_consents, idx_crm_follow_ups_reminders, public.get_customer_recommendations(), public.update_profile_preferences(), public.get_customer_recommendations(), public.search_profiles_paginated(), public.can_access_candidate_photo_object()

### Community 108 - "AUTHENTICATION AND CONFIGURATION"
Cohesion: 0.29
Nodes (7): AUTHENTICATION AND CONFIGURATION, P1-01 — Auth state callback performs awaited Supabase calls, P1-03 — Unknown environment labels silently become development, P1-04 — Non-local HTTP Supabase URLs are accepted, P1-05 — Health status overstates actual service availability, P1-06 — CI secret scan is too narrow, P1-07 — Default Supabase auth persistence uses browser local storage

### Community 109 - "4. Owner Actions and Environment Setup"
Cohesion: 0.29
Nodes (7): 4.1 Owner-only actions, 4.2 Environment variables, 4.3 Owner local setup checklist, 4.4 Secret handling, 4.5 Owner decisions still needed, 4.6 First owner action, 4. Owner Actions and Environment Setup

### Community 110 - "convertMarlaToKanal"
Cohesion: 0.22
Nodes (10): T-015 — Sibling profiles and structured property holdings integration, Sibling and Property Validation (Approved & Implemented in T-015 / OPEN-011), 3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`), Field Inventory, Land Unit Conversion Invariants & Regional Variations, enrichPropertyDetails(), validatePropertyDetails(), PropertyDetails (+2 more)

### Community 111 - "AGENT_TASK_QUEUE.md"
Cohesion: 0.14
Nodes (7): 15. End-to-End Business Workflows, Partner Finance & Owner Acceptance (`T-051`), 1. Live Staging Automated E2E Verification (`backend/tests/t051_workflows_and_finance.test.js`), 2. Owner-Witnessed Acceptance Scenarios (For Nadeem Review), 16. Android, Bilingual & Accessibility Acceptance (`T-053`), 1. Real Headless Chrome Mobile Viewport & Accessibility Verification (`npm --prefix frontend run verify:a11y`), 2. Physical Android Device Acceptance Script (Owner Action — `09-MANUAL-OWNER-ACTIONS.md` §3.1), Superseded Owner Actions and Environment Notes

### Community 112 - "FollowUpItem"
Cohesion: 0.11
Nodes (16): T-036 — Customer portal recommendations, preference save, correction/deactivation requests, durable CRM links and reminder model, CRM AND EXTERNAL MATCHMAKERS, P1-30 — CRM profile linkage is not persisted, P1-31 — CRM fallback values fabricate contact identity, P1-32 — Matchmaker code is used where database UUID is required, P1-33 — Tiered partner commission model is not represented in the SQL agreement table, P1-34 — Referral attribution only increments a counter, useCRM() (+8 more)

### Community 113 - "Manual Owner Actions — Items Antigravity Cannot Reliably Complete Alone"
Cohesion: 0.29
Nodes (7): 1. Provider accounts, billing and production credentials, 2. Legal and customer-facing trust, 3. Physical and business acceptance, 4. Legacy WhatsApp and phone-gallery migration, 5. Final release authority, 6. Antigravity instructions for manual blockers, Manual Owner Actions — Items Antigravity Cannot Reliably Complete Alone

### Community 116 - "canTransitionStatus"
Cohesion: 0.22
Nodes (10): T-007 — Profile create/read/update and review lifecycle, 4.2 Profile registration and review, Customer registration, DTO and Database Row Separation (T-007), Review transitions (Approved & Implemented in T-007), Staff-created profile, P0-05 — Profile lifecycle state machine is not enforced by the database, canTransitionStatus() (+2 more)

### Community 118 - "Gulistan Marriage Bureau — Reusable Antigravity Execution Prompt"
Cohesion: 0.17
Nodes (11): 10. Required final report, 1. Mandatory startup and source authority, 2. Product invariants — never violate, 3. Security and privacy invariants, 4. One-task-per-run execution protocol, 5. Required investigation and plan before coding, 6. Database and migration safety, 7. Implementation and verification (+3 more)

### Community 119 - "PROFILE DATA AND REPOSITORY MAPPING"
Cohesion: 0.18
Nodes (11): P1-08 — Profile wizard still manufactures candidate facts, P1-11 — Preferences persistence is incomplete and has a type mismatch, P1-12 — Sibling and property persistence is lossy, P1-13 — Profile create is not transactional, P1-14 — Generated profile reference codes can collide, P1-15 — Customer portal selects the first profile rather than resolving ownership, P1-16 — Backend customer recommendations are always empty, P1-17 — Preference editor reports success without saving (+3 more)

### Community 123 - "profileDTOToRow"
Cohesion: 0.38
Nodes (9): T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership, T-045 — Remove hardcoded matchmaker identity and enforce UUID assignment (GMB-PROF-02), P0-04 — Consent schema contradicts the profile write path and defaults, GMB-PROF-02 — Matchmaker identity has hardcoded and non-UUID fallback values, 2026-11-13, generateReferenceCode(), isCanonicalUuid(), profileDTOToRow() (+1 more)

### Community 129 - "Gulistan Marriage Bureau — Refactoring Programme"
Cohesion: 0.29
Nodes (7): Canonical Antigravity entry point, Current owner approval and launch sequence (2026-12-06), Evidence and completion, Governing sources, Gulistan Marriage Bureau — Refactoring Programme, Non-negotiable invariants, Start here

### Community 132 - "17. Legacy WhatsApp & Phone-Gallery Migration Pilot & Operator Guide (`T-052`)"
Cohesion: 0.18
Nodes (8): 17. Legacy WhatsApp & Phone-Gallery Migration Pilot & Operator Guide (`T-052`), 1. Live Staging Synthetic Pilot Verification (`backend/tests/t052_migration_pilot.test.js`), 2. Safe Operator Guide for Real WhatsApp & Phone-Gallery Batches, 3. Owner Blocker for Live Real-Data Batch, 18. Independent Security & Release Audit (`T-055`), 1. Live Verification Evidence Executed in This Session, 2. Findings Classification & Disposition, 3. Audit Independence Statement

## Knowledge Gaps
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AuthSession` connect `AuthSession` to `ProfileRecord`, `auth.ts`, `disclosure.ts`, `lib/finance.ts`, `repositories.test.ts`, `followUps.ts`, `App.tsx`, `getClientConfig`, `types/index.ts`, `Tasks`, `FinanceRepositoryImpl`, `ProfileRepositoryImpl`, `ProfileWizard.tsx`, `2026-11-14`, `profiles.ts`, `photos.ts`, `App.original.tsx`, `repositories.ts`, `migration.ts`, `canAccessRole`, `4. Backend Workflows and Contracts`, `resolveCandidatePhotoUrl`, `matching.ts`, `FollowUpItem`, `profileDTOToRow`?**
  _High betweenness centrality (0.055) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `AuthSession` (e.g. with `T-042 — Prevent audit-event actor-role forgery (GMB-SEC-02)` and `4.13 Trusted Audit Event Logging & Append-Only Protection (T-042)`) actually correct?**
  _`AuthSession` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `t054_monitoring_and_alerts.test.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05758582502768549 - nodes in this community are weakly interconnected._
- **Why does `pg` connect `t041_search_disclosure.test.js` to `t054_monitoring_and_alerts.test.js`, `restore-drill.js`, `t044_storage_policies.test.js`, `t051_workflows_and_finance.test.js`, `t046_internal_notes.test.js`, `capacity-benchmark.js`, `t042_audit_forgery.test.js`, `scripts`, `deploy-migrations.js`, `t043_share_grants_binding.test.js`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `ProfileRecord` (e.g. with `T-007 — Profile create/read/update and review lifecycle` and `T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership`) actually correct?**
  _`ProfileRecord` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `00003_complete_normalized_schema.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.11954022988505747 - nodes in this community are weakly interconnected._
- **Why does `react` connect `types/index.ts` to `ProfileRecord`, `ProfileWizard.tsx`, `repositories.ts`, `lib/finance.ts`, `Frontend Components & UI Layout`, `canAccessRole`, `FollowUpItem`, `Navbar.tsx`, `App.tsx`, `Frontend Components & UI Layout`, `App.original.tsx`?**
  _High betweenness centrality (0.030) - this node is a cross-community bridge._