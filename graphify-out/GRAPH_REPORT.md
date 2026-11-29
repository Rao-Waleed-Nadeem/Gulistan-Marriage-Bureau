# Graph Report - gulistan-marriage-bureau  (2026-11-29)

## Corpus Check
- 166 files · ~214,862 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 5, .example 1, .css 1)

## Summary
- 1690 nodes · 3768 edges · 121 communities (105 shown, 16 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 283 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2eab6664`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- IMigrationRepository
- DEPLOYMENT AND DATABASE
- 00003_complete_normalized_schema.sql
- auth.ts
- NadeemDashboard.tsx
- 5. P1 test, scale and operational evidence gaps
- disclosure.ts
- ref_node_assert
- lib/finance.ts
- migration.ts
- Backend Tests & QA Verification
- Navbar.tsx
- Frontend Components & UI Layout
- Infrastructure & Operations
- Infrastructure & Operations
- Architecture & Specifications
- Frontend Components & UI Layout
- 2.3 Workstreams and order
- Subsystem Community 18
- Authentication & Access Control
- deploy-migrations.js
- Architecture & Specifications
- Database Schema & Migrations
- Frontend Components & UI Layout
- Subsystem Community 24
- Current Source Audit — 2026-11-29
- Architecture & Specifications
- Backend Tests & QA Verification
- Architecture & Specifications
- Tasks
- Database Schema & Migrations
- ProfileRepositoryImpl
- T-027 — Frontend application and feature-boundary refactor
- logic.test.ts
- Architecture & Specifications
- Architecture & Specifications
- repositories.test.ts
- t041_search_disclosure.test.js
- Architecture & Specifications
- capacity-benchmark.js
- Architecture & Specifications
- Architecture & Specifications
- Frontend Components & UI Layout
- Subsystem Community 45
- profiles.ts
- Architecture & Specifications
- 13. Backup, Disaster Recovery and Media Restore Drill
- Architecture & Specifications
- Database Schema & Migrations
- Frontend Components & UI Layout
- package.json
- public.profiles
- refactor/README.md
- public.financial_transactions
- 3. Authorization, Privacy and Threat Model
- photos.ts
- Database Schema & Migrations
- ref_node_url
- Architecture & Specifications
- Backend Tests & QA Verification
- 1.2 Findings register
- App.tsx
- 4. Confirmed P1 functional and data-integrity issues
- Language
- PhotoRepositoryImpl
- 6. Additional architecture and product gaps
- Architecture & Specifications
- Frontend Components & UI Layout
- MockStorage
- 6. Frontend Integration Guide
- repositories.ts
- public.user_roles
- 2026-11-14
- getClientConfig
- canAccessRole
- steps
- sanitizeProfileForRole
- 05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md
- FinanceRepositoryImpl
- PROFILE DATA AND REPOSITORY MAPPING
- Module 01 — Authentication and Session Integrity
- accessibility.ts
- MATCHING AND DISCLOSURE
- types/index.ts
- Gulistan Marriage Bureau — Reusable Antigravity Execution Prompt
- rls_integration.test.js
- .create
- 00004_staged_migration_batches.sql
- e2e_scenarios.test.ts
- useAuditLogs.ts
- language.test.ts
- security_role_matrix.test.js
- 10. Frontend Domain Inventory for Backend Mapping
- useSettings.ts
- .create
- MatchRepositoryImpl
- 2. Usage Instructions
- STAGED DATA MIGRATION
- FollowUpItem
- Current source-audit remediation tasks (2026-11-29)
- public.referral_attributions
- public.match_cases
- profileRowToDTO
- fetchProfiles
- useMatchmakers.ts
- controlled_disclosure.test.js
- PHOTOS, CONSENT AND SHARING
- useFinance.ts
- MockStorage

## God Nodes (most connected - your core abstractions)
1. `AuthSession` - 134 edges
2. `getClientConfig()` - 72 edges
3. `getSupabaseClient()` - 65 edges
4. `ProfileRecord` - 57 edges
5. `canAccessRole()` - 57 edges
6. `Tasks` - 41 edges
7. `2026-11-14` - 37 edges
8. `Language` - 35 edges
9. `App()` - 31 edges
10. `react` - 28 edges

## Surprising Connections (you probably didn't know these)
- `T-041 — Restrict profile search to authorized disclosure (GMB-SEC-01)` --references--> `fetchProfiles()`  [INFERRED]
  backend/AGENT_TASK_QUEUE.md → frontend/src/lib/profiles.ts
- `Migration Batches and Staged Records (T-038 / Migration 00011)` --references--> `IMigrationRepository`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/lib/repositories.ts
- `T-006 — Authentication and session integration` --references--> `canAccessRole()`  [INFERRED]
  backend/AGENT_TASK_QUEUE.md → frontend/src/lib/auth.ts
- `T-019 — Module 01 / Workstream W0: Supabase Auth integration, trusted role mapping & C-01 completion` --references--> `initAuth()`  [INFERRED]
  backend/AGENT_TASK_QUEUE.md → frontend/src/lib/auth.ts
- `2.3 Profile field mapping from the current UI` --references--> `ProfileRecord`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/types/index.ts

## Import Cycles
- None detected.

## Communities (121 total, 16 thin omitted)

### Community 0 - "IMigrationRepository"
Cohesion: 0.24
Nodes (3): IMigrationRepository, MigrationBatchRecord, MigrationStagedRecord

### Community 1 - "DEPLOYMENT AND DATABASE"
Cohesion: 0.18
Nodes (11): DEPLOYMENT AND DATABASE, P0-01 — Live migration runner is a false-success implementation, P0-02 — No PostgreSQL driver or executable migration service is present, P0-06 — Match-case creation sends human reference codes to UUID columns, P0-08 — Controlled disclosure grants are not persisted or redeemable, P0-09 — Sharing modal can fabricate a Nadeem session and has an authorization fallback, P0-11 — Customer correction request path cannot pass real authorization, P0-12 — Customer consent toggles are local UI state only (+3 more)

### Community 2 - "00003_complete_normalized_schema.sql"
Cohesion: 0.14
Nodes (22): idx_crm_follow_ups_assigned, idx_crm_follow_ups_profile, idx_crm_follow_ups_sched, idx_match_decisions_case, idx_matchmaker_agreements_mm, idx_profile_photos_primary, idx_profile_photos_profile, idx_profile_property_profile (+14 more)

### Community 3 - "auth.ts"
Cohesion: 0.06
Nodes (60): T-020 — Refactor Workstream W1: Configuration schema, production demo-mode rejection & distinct service health, T-032 — Auth account status, customer/profile ownership, consent schema, audit integrity, database-enforced lifecycle/RLS, 3.9 Client session and access control integration (T-006), AUTHENTICATION AND CONFIGURATION, P0-16 — Suspended/pending user account status is not enforced during authentication, P1-01 — Auth state callback performs awaited Supabase calls, P1-02 — Staging can silently fall back to demo mode, P1-03 — Unknown environment labels silently become development (+52 more)

### Community 4 - "NadeemDashboard.tsx"
Cohesion: 0.25
Nodes (15): ControlledSharingModal(), ProfileCard(), ProfileDetailModal(), BestMatchView(), FollowUpsView(), MatchReview(), NadeemDashboard(), translations (+7 more)

### Community 5 - "5. P1 test, scale and operational evidence gaps"
Cohesion: 0.17
Nodes (12): 5. P1 test, scale and operational evidence gaps, OPS-01 — CI does not test against a real PostgreSQL/Supabase database, OPS-02 — Security role-matrix tests use local fake functions, OPS-04 — Current CI smoke test is explicitly simulation-only, OPS-05 — 100k capacity benchmark is in-memory JavaScript, not PostgreSQL, OPS-06 — Backup/restore drill is an in-memory simulation, OPS-07 — Release-readiness document overstates approval, OPS-08 — Incident runbook SQL does not match the schema (+4 more)

### Community 6 - "disclosure.ts"
Cohesion: 0.08
Nodes (35): T-010 — Controlled disclosure and WhatsApp draft generation, T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure, 5.11 Implemented Controlled Disclosure & WhatsApp Proposal Engine (T-010), generateSecureToken(), activeShareGrantsByHash, activeShareGrantsByToken, AuthorizedDisclosedData, AuthorizedDisclosureSnapshot (+27 more)

### Community 7 - "ref_node_assert"
Cohesion: 0.08
Nodes (24): REPO_ROOT, __dirname, __filename, MIGRATION_PATH, __dirname, __filename, MIGRATION_PATH, MIGRATION_PATH (+16 more)

### Community 8 - "lib/finance.ts"
Cohesion: 0.05
Nodes (49): T-012 — Auditable financial ledger, 4.10 Error contract, 4.1 API approach, 4.3 Profile update and duplicate review, 4.4 Search, 4.5 Match review, 4.6 Controlled sharing, 4.7 Financial workflows (T-012 — Auditable Financial Ledger) (+41 more)

### Community 9 - "migration.ts"
Cohesion: 0.16
Nodes (16): checkDuplicateProfile(), DuplicateDetectionResult, DuplicateMatchReason, DuplicateReviewCandidate, normalizePersonName(), normalizePhoneNumber(), resetMigrationStateForTesting(), resetMigrationRepositoryForTesting() (+8 more)

### Community 10 - "Backend Tests & QA Verification"
Cohesion: 0.13
Nodes (30): T-011 — Follow-ups and external matchmaker attribution, T-025 — External matchmaker agreements, CRM and follow-ups, 4.8 Follow-ups and External Matchmaker Attribution (T-011), attributeProfileToMatchmaker(), auditEventsStore, calculateFollowUpReminders(), canAccessCRM(), completeFollowUp() (+22 more)

### Community 11 - "Navbar.tsx"
Cohesion: 0.31
Nodes (9): Navbar(), ScrollAnimationBackground(), CLARITY_CHANGE_EVENT, CLARITY_STORAGE_KEY, ClarityMode, persistClarityPreference(), resolveInitialClarity(), eventListeners (+1 more)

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

### Community 18 - "Subsystem Community 18"
Cohesion: 0.09
Nodes (21): dependencies, pg@^8.23.1, description, engines, node, keywords, name, private (+13 more)

### Community 19 - "Authentication & Access Control"
Cohesion: 0.12
Nodes (16): 2026-11-07 — Initial remediation session, 2026-11-13 — Module 01 Supabase Auth integration, trusted role mapping & C-01 verification, 2026-11-13 — Product Owner workflow decision and direct-main transfer, Actual Validation Results, Changes committed, Commit checkpoints, Direct-main transfer, Module 01 — Work Log (+8 more)

### Community 20 - "deploy-migrations.js"
Cohesion: 0.19
Nodes (20): T-031 — Real migration runner, migration history/checksum, local PostgreSQL integration and staging migration verification, applySingleMigration(), calculateMigrationChecksum(), DEFAULT_MIGRATIONS_TABLE, __dirname, ensureMigrationTable(), __filename, getAppliedMigrations() (+12 more)

### Community 21 - "Architecture & Specifications"
Cohesion: 0.12
Nodes (15): 3.1 Evidence levels, 3.2 P0 gates, 3.3 P1 functional gates, 3.4 P2 quality and operations, 3.5 Definition of DONE per task, 3.6 Final release decision, 3. Acceptance, Test and Release Gates, GATE A — Identity and authorization (+7 more)

### Community 22 - "Database Schema & Migrations"
Cohesion: 0.21
Nodes (14): getMigrationStatus(), analyzeMigrationSql(), classifyTxStatement(), detectDestructiveStatements(), __dirname, __filename, MIGRATIONS_DIR, prepareMigrationSqlForTransaction() (+6 more)

### Community 23 - "Frontend Components & UI Layout"
Cohesion: 0.13
Nodes (15): dependencies, dotenv@^17.2.3, express@^4.21.2, @google/genai@^2.4.0, lucide-react@^0.546.0, motion@^12.23.24, react@^19.0.1, react-dom@^19.0.1 (+7 more)

### Community 24 - "Subsystem Community 24"
Cohesion: 0.13
Nodes (14): 1. Lead Matchmaker Operational Desk (Nadeem Desk), 2. 7-Step Guided Profile Wizard, 3. Customer & Candidate Portal, 4. Administrator Governance & Security, 5. Full Bilingual Localization (English & اردو), 🏛️ Architectural Heritage & Design Philosophy, 🚀 Getting Started, Gulistan Marriage Bureau • گلستان میرج بیورو (+6 more)

### Community 25 - "Current Source Audit — 2026-11-29"
Cohesion: 0.14
Nodes (14): 1. Executive conclusion, 2. Evidence standard, 3. Confirmed findings, 4. Documentation and agent workflow defects, 5. Documentation disposition, 6. Required remediation order, 7. Release decision, Current Source Audit — 2026-11-29 (+6 more)

### Community 27 - "Architecture & Specifications"
Cohesion: 0.13
Nodes (14): 2.1 Design rules, 2.2 Proposed entities, 2.3 Profile field mapping from the current UI, 2.4 Enums and controlled values, 2.5.1 Search Indexes & Keyset Pagination (Migration 00012 / T-039), 2.5 Data integrity and indexing, 2.6 Seed data and migrations, 2. Backend Data Model (+6 more)

### Community 28 - "Backend Tests & QA Verification"
Cohesion: 0.15
Nodes (13): 7.1 Required quality gates, 7.2 Test layers, 7.3 Migrations, 7.4 Environments and secrets, 7.5 Backup and recovery, 7.6 Release process, 7.7 Monitoring and incidents, 7. Testing, Release and Operations (+5 more)

### Community 29 - "Architecture & Specifications"
Cohesion: 0.15
Nodes (13): 15. Staging & Production Deployment Runbook, 1. Overview & Pre-requisites, 2. Step-by-Step Provisioning Guide, 3. Applying Migrations to Live Database, 4. Smoke-Testing the Live Environment, 5. Frontend Production Release, 6. Post-Deployment Verification Checklist, Build and Deploy Command (+5 more)

### Community 30 - "Tasks"
Cohesion: 0.05
Nodes (45): T-001 — Inventory frontend domain contracts for backend mapping, T-002 — Prepare minimum owner decision sheet, T-003 — Establish backend tooling without production connections, T-004 — First approved database migration and access-control baseline, T-005 — Typed backend client/configuration boundary, T-006 — Authentication and session integration, T-009 — Preferences and deterministic matching, T-013 — Security, scale, backup and release review (+37 more)

### Community 32 - "Database Schema & Migrations"
Cohesion: 0.38
Nodes (8): OPS-03 — Live smoke test can report false security success, __dirname, __filename, MIGRATIONS_DIR, runSmokeTests(), validateEnvironmentSanity(), validateSecurityBaseline(), validateStorageSecurity()

### Community 33 - "ProfileRepositoryImpl"
Cohesion: 0.15
Nodes (11): T-038 — Durable migration batches, explicit consent review, no fabricated fields, real file hashing, atomic/resumable import, true merge and rollback, T-039 — Server pagination, indexed search, bounded payloads, actual PostgreSQL 100k benchmark and concurrency testing, 4.12 Server-Side Pagination, Keyset Cursors, and Bounded Payload Workflows (T-039), Caller Authorization Boundaries (`T-041` / `GMB-SEC-01`), verifyAndLoad(), useProfiles(), resolveCandidatePhotoUrl(), IProfileRepository (+3 more)

### Community 34 - "T-027 — Frontend application and feature-boundary refactor"
Cohesion: 0.18
Nodes (9): T-027 — Frontend application and feature-boundary refactor, useFinance(), useSettings(), AuditRepositoryImpl, IAuditRepository, ISettingsRepository, resetAuditRepositoryForTesting(), resetSettingsRepositoryForTesting() (+1 more)

### Community 35 - "logic.test.ts"
Cohesion: 0.18
Nodes (12): 3.6 Controlled Sharing & Granular Disclosure (`DisclosureOptions`), Disclosed Field Toggles, Invariants & Classification Enum, ControlledSharingModalProps, calculateMatchmakerLedger(), CriteriaImportance, CriterionCheck, evaluateMatchCriteria() (+4 more)

### Community 36 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (9): 1.1 Product context, 1.2 Current frontend — preserve it, 1.3 Backend baseline, 1.4 Trust boundaries, 1.5 Proposed logical architecture, 1.6 Architecture principles, 1.7 Environments and configuration, 1.8 Docker decision (+1 more)

### Community 37 - "Architecture & Specifications"
Cohesion: 0.15
Nodes (10): Deprecated — Antigravity Master Implementation Prompt, 1. Authority and ownership, 2. Truthfulness and customer data, 3. Privacy and security, 4. Business authority and AI, 5. Engineering boundaries, 6. Mandatory task workflow, 7. Status vocabulary (+2 more)

### Community 38 - "repositories.test.ts"
Cohesion: 0.22
Nodes (7): 3.4 Partner Preferences & Multi-Tier Criteria Classification (`PartnerPreference`), photoRepository, shareGrantRepository, adminSession, customerSession, staffSession, PartnerPreference

### Community 39 - "t041_search_disclosure.test.js"
Cohesion: 0.15
Nodes (6): BACKEND_ROOT, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH

### Community 40 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (8): 8.1 Mandatory first steps, 8.2 Preserve existing work, 8.3 Security rules, 8.4 Database and migration rules, 8.5 Coding standards, 8.6 Required completion report, 8.7 Definition of done, 8. AI Agent Operating Contract

### Community 41 - "capacity-benchmark.js"
Cohesion: 0.14
Nodes (24): T-029 — Real integration tests, security tests, CI and capacity, AQEEDAHS, benchmarkConcurrency(), benchmarkDeterministicMatching(), benchmarkFilterQuery(), benchmarkPayloadSizes(), calculatePercentiles(), CASTES (+16 more)

### Community 42 - "Architecture & Specifications"
Cohesion: 0.20
Nodes (10): 12. Capacity, Scale and Load Test Report, 1. Executive Summary, 2. Test Environment & Configuration, 3.1 Profile Generation & Memory Footprint, 3.2 Filter Query Performance (Simulated & Indexed PostgreSQL Scans), 3.3 Keyset Cursor Pagination & Network Payload Bounding (OPS-05, P1-19), 3.4 Deterministic Matching Engine Throughput, 3.5 Multi-Client Concurrency Workload (50 Concurrent Workers) (+2 more)

### Community 43 - "Architecture & Specifications"
Cohesion: 0.25
Nodes (7): 4.1 Owner-only actions, 4.2 Environment variables, 4.3 Owner local setup checklist, 4.4 Secret handling, 4.5 Owner decisions still needed, 4.6 First owner action, 4. Owner Actions and Environment Setup

### Community 44 - "Frontend Components & UI Layout"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@^4.3.3, vite@^8.3.0, @vitejs/plugin-react@^6.1.1, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 45 - "Subsystem Community 45"
Cohesion: 0.25
Nodes (5): fs, http, MIME_TYPES, path, server

### Community 46 - "profiles.ts"
Cohesion: 0.18
Nodes (20): T-015 — Sibling profiles and structured property holdings integration, Sibling and Property Validation (Approved & Implemented in T-015 / OPEN-011), createProfile(), demoProfiles, enrichPropertyDetails(), parseHeightToInches(), PERMITTED_STATUS_TRANSITIONS, profilePreferencesDTOToRow() (+12 more)

### Community 47 - "Architecture & Specifications"
Cohesion: 0.29
Nodes (6): Decisions and privacy, Documentation and reporting, Instructions for AI Coding Agents, Project architecture, Repository rules, Start every run

### Community 48 - "13. Backup, Disaster Recovery and Media Restore Drill"
Cohesion: 0.18
Nodes (11): 13. Backup, Disaster Recovery and Media Restore Drill, 1. Scope & Objective, 2. In-Memory Data Structure Recovery Simulation Results, 3.1 Live Database Backup Procedure, 3.2 Live Database Restore Procedure, 3.3 Private Media (Photo) Storage Recovery Procedure, 3. Live PostgreSQL & Cloud Disaster Recovery Runbook, 4.1 Recovery Point Objective (RPO) (+3 more)

### Community 49 - "Architecture & Specifications"
Cohesion: 0.29
Nodes (7): Agent entry point — read this first, Authority and conflict resolution, Core rule, Current source audit and refactoring programme (2026-11-29), Current verified repository state, Gulistan Marriage Bureau — Documentation Bible, Read the specifications in this order

### Community 50 - "Database Schema & Migrations"
Cohesion: 0.12
Nodes (16): `00001_initial_schema_baseline.sql`, `00005_auth_lifecycle_ownership_and_audit.sql`, `00006_profile_intake_and_ownership_enhancements.sql`, `00007_storage_and_share_grants_enhancements.sql`, `00008_match_cases_and_decisions_enhancements.sql`, `00009_customer_portal_and_crm_enhancements.sql`, `00010_matchmaker_and_finance_enhancements.sql`, `00011_durable_migration_batches_and_reconciliation.sql` (+8 more)

### Community 51 - "Frontend Components & UI Layout"
Cohesion: 0.29
Nodes (7): scripts, build, clean, dev, lint, preview, test

### Community 52 - "package.json"
Cohesion: 0.67
Nodes (3): devDependencies, supabase@^3.4.0, supabase

### Community 53 - "public.profiles"
Cohesion: 0.20
Nodes (17): idx_audit_events_created_at, idx_audit_events_target, idx_candidate_consents_profile_id, idx_profiles_caste, idx_profiles_created_at, idx_profiles_created_by, idx_profiles_current_city, idx_profiles_gender (+9 more)

### Community 54 - "refactor/README.md"
Cohesion: 0.22
Nodes (6): Canonical Antigravity entry point, Evidence and completion, Governing sources, Gulistan Marriage Bureau — Refactoring Programme, Non-negotiable invariants, Start here

### Community 55 - "public.financial_transactions"
Cohesion: 0.39
Nodes (7): idx_financial_tx_created_at, idx_financial_tx_matchmaker, idx_financial_tx_status, idx_financial_tx_type, public.financial_transactions, public.record_financial_reversal(), uq_financial_transactions_reversal

### Community 56 - "3. Authorization, Privacy and Threat Model"
Cohesion: 0.17
Nodes (12): T-008 — Private photos and consent-gated access, 3.10 Private photo storage and consent-gated access (T-008), 3.1 Security posture, 3.2 Role model, 3.3 Authorization matrix (minimum baseline), 3.4 Supabase implementation rules, 3.5 Consent and privacy, 3.6 Photos and files (+4 more)

### Community 57 - "photos.ts"
Cohesion: 0.11
Nodes (28): T-023 — Private photos, consent events, protected grants and disclosure, P0-07 — Photo upload, signed grants and deletion are in-memory only, P1-28 — Privacy erasure only touches the demo photo map, computeSha256(), activeGrantsByHash, activeGrantsByToken, ALLOWED_MIME_TYPES, DEFAULT_PHOTO_EXPIRY_MS (+20 more)

### Community 58 - "Database Schema & Migrations"
Cohesion: 0.33
Nodes (5): __dirname, __filename, FINANCE_CODE_PATH, MIGRATION_00002_PATH, OPEN_DECISIONS_PATH

### Community 59 - "ref_node_url"
Cohesion: 0.12
Nodes (12): __dirname, __filename, FOLLOWUPS_CODE_PATH, MIGRATION_PATH, OPEN_DECISIONS_PATH, __dirname, __filename, MATCHING_CODE_PATH (+4 more)

### Community 60 - "Architecture & Specifications"
Cohesion: 0.40
Nodes (5): 9.1 Initial decision log, 9.2 Safe defaults while decisions are open, 9.3 How to close an open decision, 9.4 Decisions Closed on 2026-10-24, 9. Open Decisions and Decision Log

### Community 61 - "Backend Tests & QA Verification"
Cohesion: 0.40
Nodes (4): 2026-11-13 — Execution Run Evidence, Acceptance, Evidence log, Module 01 — Test Results

### Community 62 - "1.2 Findings register"
Cohesion: 0.13
Nodes (15): 1.1 Executive status and authentication discrepancy, 1.2 Findings register, 1.3 Contradictions to reconcile, 1.4 Key files, 1.5 Limits, 1. Comprehensive Repository Audit, A. Authentication, identity and authorization, B. Configuration and demo isolation (+7 more)

### Community 63 - "App.tsx"
Cohesion: 0.14
Nodes (21): App(), App(), Footer(), ArchFrame(), ArchFrameProps, INITIAL_AUDIT_LOGS, INITIAL_FOLLOW_UPS, INITIAL_MATCHMAKERS (+13 more)

### Community 64 - "4. Confirmed P1 functional and data-integrity issues"
Cohesion: 0.33
Nodes (6): 4. Confirmed P1 functional and data-integrity issues, FINANCE, P1-35 — Reversal references mix database UUID and human transaction reference, P1-36 — Duplicate reversal is not prevented atomically, P1-37 — Paid/received transaction types default to pending in the repository, P1-38 — Reconciliation is not a true double-entry balance proof

### Community 65 - "Language"
Cohesion: 0.23
Nodes (12): AuthModalProps, FooterProps, NavbarProps, ProfileCardProps, ProfileDetailModalProps, FollowUpsViewProps, ProfileWizardProps, LandingPageProps (+4 more)

### Community 66 - "PhotoRepositoryImpl"
Cohesion: 0.33
Nodes (3): IPhotoRepository, PhotoRepositoryImpl, resetPhotoRepositoryForTesting()

### Community 67 - "6. Additional architecture and product gaps"
Cohesion: 0.22
Nodes (9): 6. Additional architecture and product gaps, P2-01 — No first-party Edge Function/API implementation was found, P2-02 — Regional land conventions are not passed into all calculations, P2-03 — Contact form and operational contact details need final wiring, P2-04 — Unused/legacy application artifacts create ambiguity, P2-05 — No automated retention/purge scheduler is present, P2-06 — No reminder delivery integration is present, P2-07 — Staff MFA and recovery policy remains unresolved (+1 more)

### Community 71 - "6. Frontend Integration Guide"
Cohesion: 0.25
Nodes (7): 6.1 Goal, 6.2 Do not rewrite the app, 6.3 Introduce a typed data-access boundary, 6.4 Suggested migration sequence, 6.5 UI and state rules, 6.7 Demo data, 6. Frontend Integration Guide

### Community 72 - "repositories.ts"
Cohesion: 0.06
Nodes (22): demoAgreementsStore, demoAuditLogsStore, demoFollowUpsStore, demoMatchCasesStore, demoMatchDecisionsStore, demoMatchEvaluationsStore, demoMatchmakersStore, demoMigrationBatchesStore (+14 more)

### Community 73 - "public.user_roles"
Cohesion: 0.25
Nodes (8): idx_user_profiles_email, public.user_profiles, idx_profiles_account_id, public.auth_is_account_active(), public.auth_is_staff(), public.record_audit_event(), public.validate_profile_status_transition(), trg_profile_status_lifecycle

### Community 74 - "2026-11-14"
Cohesion: 0.22
Nodes (17): T-028 — Staged WhatsApp and phone-gallery migration, P1-43 — Consent parser treats text mentions as consent proof, 2026-11-14, approveMigrationBatchByOwner(), computeSourceChecksum(), createMigrationBatch(), evaluateDeduplicationAndQuarantine(), parsePhoneGalleryMetadata() (+9 more)

### Community 75 - "getClientConfig"
Cohesion: 0.20
Nodes (7): getClientConfig(), generateCryptoUUID(), executeCandidatePrivacyErasureAsync(), mapBatchRowToRecord(), mapStagedRowToRecord(), MigrationRepositoryImpl, getSupabaseClient()

### Community 76 - "canAccessRole"
Cohesion: 0.20
Nodes (6): loadCustomerRecommendations(), canAccessRole(), IMatchmakerRepository, MatchmakerRepositoryImpl, DetailedExternalMatchmaker, ReferralAttribution

### Community 77 - "steps"
Cohesion: 0.06
Nodes (35): concurrency, cancel-in-progress, group, CANDIDATE_PHOTO_BUCKET, DATABASE_URL, SUPABASE_ANON_KEY, SUPABASE_URL, jobs (+27 more)

### Community 78 - "sanitizeProfileForRole"
Cohesion: 0.22
Nodes (11): T-007 — Profile create/read/update and review lifecycle, 4.2 Profile registration and review, Customer registration, DTO and Database Row Separation (T-007), Review transitions (Approved & Implemented in T-007), Staff-created profile, P0-05 — Profile lifecycle state machine is not enforced by the database, canTransitionStatus() (+3 more)

### Community 79 - "05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md"
Cohesion: 0.25
Nodes (7): 1. Executive verdict, 2. Scope and evidence limits, 3. Confirmed P0 release blockers, 7. Owner actions that code agents cannot safely do alone, 8. Required remediation sequence, 9. Final acceptance rule, Independent Repository Audit — 2026-11-15

### Community 80 - "FinanceRepositoryImpl"
Cohesion: 0.15
Nodes (6): T-026 — Financial ledger correctness and persistence, T-037 — Matchmaker UUID/code correction, referral attribution, tiered agreement schema, finance settlement/reversal integrity and accounting tests, AuthSession, FinanceRepositoryImpl, IFinanceRepository, IMatchRepository

### Community 81 - "PROFILE DATA AND REPOSITORY MAPPING"
Cohesion: 0.22
Nodes (9): P1-08 — Profile wizard still manufactures candidate facts, P1-11 — Preferences persistence is incomplete and has a type mismatch, P1-12 — Sibling and property persistence is lossy, P1-15 — Customer portal selects the first profile rather than resolving ownership, P1-16 — Backend customer recommendations are always empty, P1-17 — Preference editor reports success without saving, P1-18 — Repository errors are silently converted to empty data in several paths, P1-19 — Registry reads are unpaginated (+1 more)

### Community 82 - "Module 01 — Authentication and Session Integrity"
Cohesion: 0.14
Nodes (13): 10. Status, 1. Objective, 2. Evidence from the audited repository, 3. Scope of this module, 4. Required behavior, 5. Permitted implementation files, 6. Acceptance criteria, 7. Test plan (+5 more)

### Community 83 - "accessibility.ts"
Cohesion: 0.15
Nodes (22): T-030 — Backup, restore, monitoring, Android/RTL and final release, 17. Design Theme Review & Visual Invariants, 1. Executive Summary & Review Invariant, 2. Design Theme Specifications, 3. Implementation Token Strategy (Zero-Disruption Migration), 4. Android-First & Accessibility Guarantees, 5. Automated Device Matrix & RTL Verification Evidence (OPS-12), Theme 1: Gulistan Heritage (Active Baseline) (+14 more)

### Community 85 - "MATCHING AND DISCLOSURE"
Cohesion: 0.33
Nodes (6): MATCHING AND DISCLOSURE, P1-20 — Approval can be recorded when no evaluation exists, P1-21 — Match approval and match-case status update are not atomic, P1-22 — Approval identity is not constrained to Nadeem at the database boundary, P1-23 — Match-case uniqueness does not prevent reversed duplicate pairs, P1-24 — Match decision state is not restored into evaluation DTO

### Community 86 - "types/index.ts"
Cohesion: 0.09
Nodes (36): T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership, 6.6 Existing domain mismatches to address deliberately, 3.1 Candidate Profile Entity (`ProfileRecord`), 3.2 Sibling Repeating Structure (`SiblingRecord`), 3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`), 3.5 Match Recommendation & Review Lifecycle (`MatchRecommendation`), 3.7 Follow-Up & CRM Task Engine (`FollowUpItem`), 3.8 Collaborative Financial Ledger (`FinancialTransaction`, `ExternalMatchmaker`) (+28 more)

### Community 87 - "Gulistan Marriage Bureau — Reusable Antigravity Execution Prompt"
Cohesion: 0.18
Nodes (11): 10. Required final report, 1. Mandatory startup and source authority, 2. Product invariants — never violate, 3. Security and privacy invariants, 4. One-task-per-run execution protocol, 5. Required investigation and plan before coding, 6. Database and migration safety, 7. Implementation and verification (+3 more)

### Community 89 - "rls_integration.test.js"
Cohesion: 0.22
Nodes (7): ALL_MIGRATIONS, COMBINED_SQL, CORE_TABLES, __dirname, __filename, MIGRATIONS_DIR, pg

### Community 90 - ".create"
Cohesion: 0.24
Nodes (9): T-021 — Database schema completion and typed persistence repositories, P0-03 — Self-service profile creation is rejected by the database, P0-04 — Consent schema contradicts the profile write path and defaults, P1-13 — Profile create is not transactional, P1-14 — Generated profile reference codes can collide, generateReferenceCode(), profileDTOToRow(), profilePropertyDTOToRow() (+1 more)

### Community 91 - "00004_staged_migration_batches.sql"
Cohesion: 0.29
Nodes (9): idx_profile_preferences_profile, public.profile_preferences, idx_migration_batches_created_at, idx_migration_batches_status, idx_migration_records_batch_id, idx_migration_records_conflict, idx_migration_records_status, public.migration_batches (+1 more)

### Community 92 - "e2e_scenarios.test.ts"
Cohesion: 0.22
Nodes (9): 4.11 Staged Migration Engine, Consent Review, and Durable Rollback (T-038), P1-46 — Migration rollback is not a true rollback, adminSession, customerSession, nadeemSession, purgeStagedRawContent(), rollbackMigrationBatch(), migrationRepository (+1 more)

### Community 93 - "useAuditLogs.ts"
Cohesion: 0.25
Nodes (5): useAuditLogs(), UseAuditLogsResult, useCRM(), UseCRMResult, crmRepository

### Community 94 - "language.test.ts"
Cohesion: 0.20
Nodes (12): T-018 — Permanent language persistence across browser, cold load, and all stakeholder profiles, updateUserPreferredLanguage(), applyDocumentLanguage(), LANGUAGE_CHANGE_EVENT, LANGUAGE_STORAGE_KEY, persistLanguagePreference(), resolveInitialLanguage(), ROLE_LANGUAGE_KEYS (+4 more)

### Community 95 - "security_role_matrix.test.js"
Cohesion: 0.33
Nodes (4): adminSession, customerSession, nadeemSession, suspendedCustomerSession

### Community 96 - "10. Frontend Domain Inventory for Backend Mapping"
Cohesion: 0.22
Nodes (9): 10. Frontend Domain Inventory for Backend Mapping, 1. Executive Summary & Purpose, 2. Frontend Tooling & Runtime Environment Baseline, 4.1 Prototype Persona Switching vs. Trusted Authentication, 4.2 Photo Privacy & Storage Boundary, 4. Security, Authorization & Privacy Boundaries, 5. Cross-Reference to Open Decisions, 6. Verification & Traceability Summary (+1 more)

### Community 97 - "useSettings.ts"
Cohesion: 0.60
Nodes (4): UseSettingsResult, AppSettings, RegionalLandConventions, settingsRepository

### Community 98 - ".create"
Cohesion: 0.33
Nodes (6): CRM AND EXTERNAL MATCHMAKERS, P1-30 — CRM profile linkage is not persisted, P1-31 — CRM fallback values fabricate contact identity, P1-32 — Matchmaker code is used where database UUID is required, P1-33 — Tiered partner commission model is not represented in the SQL agreement table, P1-34 — Referral attribution only increments a counter

### Community 99 - "MatchRepositoryImpl"
Cohesion: 0.31
Nodes (3): 5.12 Match Cases, Canonical Uniqueness and Atomic Decision Prerequisites (T-035), MatchEvaluation, MatchRepositoryImpl

### Community 100 - "2. Usage Instructions"
Cohesion: 0.22
Nodes (7): 1. When to Use Docker, 2. Usage Instructions, Check Database Health, Connect Locally, Optional Local Docker Setup, Start Local PostgreSQL, Stop and Clean Up

### Community 101 - "STAGED DATA MIGRATION"
Cohesion: 0.28
Nodes (9): P1-39 — Staging engine does not use the new migration tables, P1-40 — Importer fabricates candidate facts, P1-41 — Import “merge_update” does not merge, P1-42 — Batch import is not atomic, P1-44 — Gallery migration metadata is not a photo import, P1-45 — Reconciliation checksum check only checks string length, P1-47 — Raw WhatsApp source content is stored as plaintext in migration schema, STAGED DATA MIGRATION (+1 more)

### Community 102 - "FollowUpItem"
Cohesion: 0.22
Nodes (6): T-036 — Customer portal recommendations, preference save, correction/deactivation requests, durable CRM links and reminder model, DetailedFollowUpItem, FollowUpRemindersSummary, CRMRepositoryImpl, ICRMRepository, FollowUpItem

### Community 103 - "Current source-audit remediation tasks (2026-11-29)"
Cohesion: 0.17
Nodes (11): AI Agent Task Queue — Gulistan Marriage Bureau, Current source-audit remediation tasks (2026-11-29), Execution protocol, Status meanings, T-041 — Restrict profile search to authorized disclosure (GMB-SEC-01), T-042 — Prevent audit-event actor-role forgery (GMB-SEC-02), T-043 — Bind share grants to persisted Nadeem approval (GMB-SEC-03), T-044 — Reproducible private Storage policies and live verification (GMB-STOR-01) (+3 more)

### Community 104 - "public.referral_attributions"
Cohesion: 0.36
Nodes (8): idx_external_matchmakers_code, idx_external_matchmakers_status, public.external_matchmakers, idx_referral_attributions_created, idx_referral_attributions_mm, idx_referral_attributions_profile, public.attribute_profile_referral(), public.referral_attributions

### Community 105 - "public.match_cases"
Cohesion: 0.28
Nodes (8): idx_match_cases_profiles, idx_match_cases_status, idx_match_evaluations_case, public.match_cases, public.match_evaluations, public.get_or_create_match_case(), public.record_match_decision(), uq_match_cases_canonical_pair

### Community 107 - "profileRowToDTO"
Cohesion: 0.33
Nodes (7): P1-09 — DTO fallback still fabricates a property object, P1-10 — Nested database DTOs are not mapped from snake_case to camelCase, formatInchesToHeight(), profilePreferencesRowToDTO(), profilePropertyRowToDTO(), profileRowToDTO(), profileSiblingRowToDTO()

### Community 108 - "fetchProfiles"
Cohesion: 0.29
Nodes (6): 2026-11-13, 2026-11-13, 2026-11-29 — Repository audit and Antigravity workflow consolidation, 2026-11-29 — T-041 (GMB-SEC-01): Restrict profile search to authorized disclosure, Project Changelog, fetchProfiles()

### Community 109 - "useMatchmakers.ts"
Cohesion: 0.33
Nodes (4): useMatchmakers(), UseMatchmakersResult, matchmakerRepository, PartnerAgreement

### Community 110 - "controlled_disclosure.test.js"
Cohesion: 0.33
Nodes (5): __dirname, DISCLOSURE_CODE_PATH, __filename, MIGRATION_PATH, OPEN_DECISIONS_PATH

### Community 111 - "PHOTOS, CONSENT AND SHARING"
Cohesion: 0.40
Nodes (5): P1-25 — No Storage object policies are defined in the migrations, P1-26 — Photo display maps a storage path to an image URL, P1-27 — Share grant schema does not store the claimed fixed snapshot/match binding, P1-29 — Bureau office contact is an explicit placeholder, PHOTOS, CONSENT AND SHARING

### Community 112 - "useFinance.ts"
Cohesion: 0.60
Nodes (4): UseFinanceResult, BureauReconciliationSummary, PartnerLedgerSummary, financeRepository

## Knowledge Gaps
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AuthSession` connect `FinanceRepositoryImpl` to `IMigrationRepository`, `auth.ts`, `NadeemDashboard.tsx`, `disclosure.ts`, `ref_node_assert`, `lib/finance.ts`, `migration.ts`, `Backend Tests & QA Verification`, `Tasks`, `ProfileRepositoryImpl`, `T-027 — Frontend application and feature-boundary refactor`, `repositories.test.ts`, `profiles.ts`, `photos.ts`, `App.tsx`, `Language`, `PhotoRepositoryImpl`, `repositories.ts`, `2026-11-14`, `getClientConfig`, `canAccessRole`, `types/index.ts`, `.create`, `e2e_scenarios.test.ts`, `useAuditLogs.ts`, `useSettings.ts`, `MatchRepositoryImpl`, `FollowUpItem`, `useMatchmakers.ts`, `useFinance.ts`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `ProfileRecord` (e.g. with `T-007 — Profile create/read/update and review lifecycle` and `T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership`) actually correct?**
  _`ProfileRecord` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `00003_complete_normalized_schema.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.1383399209486166 - nodes in this community are weakly interconnected._
- **Why does `Tasks` connect `Tasks` to `auth.ts`, `disclosure.ts`, `lib/finance.ts`, `Backend Tests & QA Verification`, `deploy-migrations.js`, `ProfileRepositoryImpl`, `T-027 — Frontend application and feature-boundary refactor`, `capacity-benchmark.js`, `profiles.ts`, `3. Authorization, Privacy and Threat Model`, `photos.ts`, `2026-11-14`, `sanitizeProfileForRole`, `FinanceRepositoryImpl`, `accessibility.ts`, `types/index.ts`, `.create`, `language.test.ts`, `FollowUpItem`, `Current source-audit remediation tasks (2026-11-29)`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05548654244306418 - nodes in this community are weakly interconnected._
- **Why does `AI Agent Task Queue — Gulistan Marriage Bureau` connect `Current source-audit remediation tasks (2026-11-29)` to `Tasks`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Should `disclosure.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08080808080808081 - nodes in this community are weakly interconnected._