# Graph Report - gulistan-marriage-bureau  (2026-11-29)

## Corpus Check
- 164 files · ~206,401 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 5, .example 1, .css 1)

## Summary
- 1676 nodes · 3767 edges · 107 communities (100 shown, 7 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 276 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7f1d4bcb`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- AuthSession
- DEPLOYMENT AND DATABASE
- 00003_complete_normalized_schema.sql
- auth.ts
- ProfileRecord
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
- Architecture & Specifications
- public.share_grants
- Architecture & Specifications
- Backend Tests & QA Verification
- Architecture & Specifications
- Tasks
- Backend Tests & QA Verification
- Database Schema & Migrations
- ProfileRepositoryImpl
- Architecture & Specifications
- logic.test.ts
- Architecture & Specifications
- Architecture & Specifications
- repositories.test.ts
- 5. Matching Engine and Controlled Sharing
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
- Architecture & Specifications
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
- 17. Design Theme Review & Visual Invariants
- T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure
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
- 4.2 Profile registration and review
- 05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md
- FinanceRepositoryImpl
- .create
- Module 01 — Authentication and Session Integrity
- accessibility.ts
- public.get_customer_recommendations
- MATCHING AND DISCLOSURE
- types/index.ts
- followups_crm.test.js
- rls_integration.test.js
- 1. Comprehensive Repository Audit
- 00004_staged_migration_batches.sql
- 2. Implementation and Refactoring Blueprint
- App.original.tsx
- language.test.ts
- security_role_matrix.test.js
- 10. Frontend Domain Inventory for Backend Mapping
- useSettings.ts
- .create
- matching.test.ts
- duplicateReview.ts
- matching.ts
- .create
- AI Agent Task Queue — Gulistan Marriage Bureau
- verifyPreShareEligibility
- recordMatchDecision

## God Nodes (most connected - your core abstractions)
1. `AuthSession` - 132 edges
2. `getClientConfig()` - 71 edges
3. `getSupabaseClient()` - 64 edges
4. `ProfileRecord` - 55 edges
5. `canAccessRole()` - 50 edges
6. `Tasks` - 41 edges
7. `2026-11-14` - 37 edges
8. `App()` - 36 edges
9. `public.profiles` - 35 edges
10. `Language` - 35 edges

## Surprising Connections (you probably didn't know these)
- `T-006 — Authentication and session integration` --references--> `canAccessRole()`  [INFERRED]
  backend/AGENT_TASK_QUEUE.md → frontend/src/lib/auth.ts
- `4. Security Posture & Threat Model Verification` --references--> `validateShareGrant()`  [INFERRED]
  backend/docs/14-release-readiness-review.md → frontend/src/lib/disclosure.ts
- `P1-24 — Match decision state is not restored into evaluation DTO` --references--> `verifyPreShareEligibility()`  [INFERRED]
  backend/docs/refactor/05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md → frontend/src/lib/matching.ts
- `Runbook 4: Migration Batch Rollback & Raw Content Purge` --references--> `reconcileMigrationBatch()`  [INFERRED]
  backend/docs/16-monitoring-and-incident-runbook.md → frontend/src/lib/migration.ts
- `Review transitions (Approved & Implemented in T-007)` --references--> `canTransitionStatus()`  [INFERRED]
  backend/docs/04-backend-workflows.md → frontend/src/lib/profiles.ts

## Import Cycles
- None detected.

## Communities (107 total, 7 thin omitted)

### Community 0 - "AuthSession"
Cohesion: 0.15
Nodes (6): AuthSession, ICRMRepository, IMatchRepository, IMigrationRepository, MigrationBatchRecord, MigrationStagedRecord

### Community 1 - "DEPLOYMENT AND DATABASE"
Cohesion: 0.15
Nodes (13): DEPLOYMENT AND DATABASE, P0-01 — Live migration runner is a false-success implementation, P0-02 — No PostgreSQL driver or executable migration service is present, P0-03 — Self-service profile creation is rejected by the database, P0-05 — Profile lifecycle state machine is not enforced by the database, P0-06 — Match-case creation sends human reference codes to UUID columns, P0-08 — Controlled disclosure grants are not persisted or redeemable, P0-09 — Sharing modal can fabricate a Nadeem session and has an authorization fallback (+5 more)

### Community 2 - "00003_complete_normalized_schema.sql"
Cohesion: 0.11
Nodes (28): idx_crm_follow_ups_assigned, idx_crm_follow_ups_profile, idx_crm_follow_ups_sched, idx_external_matchmakers_code, idx_external_matchmakers_status, idx_match_cases_profiles, idx_match_cases_status, idx_match_decisions_case (+20 more)

### Community 3 - "auth.ts"
Cohesion: 0.05
Nodes (60): T-019 — Module 01 / Workstream W0: Supabase Auth integration, trusted role mapping & C-01 completion, T-020 — Refactor Workstream W1: Configuration schema, production demo-mode rejection & distinct service health, T-032 — Auth account status, customer/profile ownership, consent schema, audit integrity, database-enforced lifecycle/RLS, 3.9 Client session and access control integration (T-006), AUTHENTICATION AND CONFIGURATION, P0-16 — Suspended/pending user account status is not enforced during authentication, P1-01 — Auth state callback performs awaited Supabase calls, P1-02 — Staging can silently fall back to demo mode (+52 more)

### Community 4 - "ProfileRecord"
Cohesion: 0.18
Nodes (29): AuthModalProps, FooterProps, NavbarProps, ControlledSharingModal(), ControlledSharingModalProps, ProfileCard(), ProfileCardProps, ProfileDetailModalProps (+21 more)

### Community 5 - "5. P1 test, scale and operational evidence gaps"
Cohesion: 0.17
Nodes (12): 5. P1 test, scale and operational evidence gaps, OPS-01 — CI does not test against a real PostgreSQL/Supabase database, OPS-02 — Security role-matrix tests use local fake functions, OPS-04 — Current CI smoke test is explicitly simulation-only, OPS-05 — 100k capacity benchmark is in-memory JavaScript, not PostgreSQL, OPS-06 — Backup/restore drill is an in-memory simulation, OPS-07 — Release-readiness document overstates approval, OPS-08 — Incident runbook SQL does not match the schema (+4 more)

### Community 6 - "disclosure.ts"
Cohesion: 0.12
Nodes (25): T-010 — Controlled disclosure and WhatsApp draft generation, 5.11 Implemented Controlled Disclosure & WhatsApp Proposal Engine (T-010), activeShareGrantsByHash, activeShareGrantsByToken, AuthorizedDisclosedData, authorizeDisclosure(), BUREAU_OFFICE_PHONE, BUREAU_OFFICE_TITLE_EN (+17 more)

### Community 7 - "ref_node_assert"
Cohesion: 0.08
Nodes (24): REPO_ROOT, __dirname, __filename, MIGRATION_PATH, __dirname, __filename, MIGRATION_PATH, MIGRATION_PATH (+16 more)

### Community 8 - "lib/finance.ts"
Cohesion: 0.05
Nodes (52): T-012 — Auditable financial ledger, T-026 — Financial ledger correctness and persistence, 4.10 Error contract, 4.12 Server-Side Pagination, Keyset Cursors, and Bounded Payload Workflows (T-039), 4.1 API approach, 4.3 Profile update and duplicate review, 4.4 Search, 4.5 Match review (+44 more)

### Community 9 - "migration.ts"
Cohesion: 0.11
Nodes (26): 4.11 Staged Migration Engine, Consent Review, and Durable Rollback (T-038), P1-46 — Migration rollback is not a true rollback, adminSession, customerSession, nadeemSession, computeSourceChecksum(), createMigrationBatch(), purgeStagedRawContent() (+18 more)

### Community 10 - "Backend Tests & QA Verification"
Cohesion: 0.12
Nodes (32): T-011 — Follow-ups and external matchmaker attribution, T-025 — External matchmaker agreements, CRM and follow-ups, 4.8 Follow-ups and External Matchmaker Attribution (T-011), attributeProfileToMatchmaker(), auditEventsStore, calculateFollowUpReminders(), canAccessCRM(), completeFollowUp() (+24 more)

### Community 11 - "Navbar.tsx"
Cohesion: 0.19
Nodes (10): Navbar(), ScrollAnimationBackground(), CLARITY_CHANGE_EVENT, CLARITY_STORAGE_KEY, ClarityMode, persistClarityPreference(), resolveInitialClarity(), eventListeners (+2 more)

### Community 12 - "Frontend Components & UI Layout"
Cohesion: 0.13
Nodes (21): devDependencies, autoprefixer@^10.4.21, tailwindcss@^4.3.3, tsx@^4.21.0, @types/express@^4.17.21, @types/node@^22.14.0, @types/react@^19.3.0, @types/react-dom@^19.3.0 (+13 more)

### Community 13 - "Infrastructure & Operations"
Cohesion: 0.10
Nodes (20): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+12 more)

### Community 14 - "Infrastructure & Operations"
Cohesion: 0.10
Nodes (19): 1. When to Use Docker, 2. Usage Instructions, Check Database Health, Connect Locally, Optional Local Docker Setup, Start Local PostgreSQL, Stop and Clean Up, 1. Quick Start & Setup Commands (+11 more)

### Community 15 - "Architecture & Specifications"
Cohesion: 0.11
Nodes (18): 11. Minimum Owner Decision Sheet, Context, Context, Context, Decision 1: Authentication Method for Candidates & Staff, Decision 2: Staff Operational Scope & Access Hierarchy, Decision 3: Public Candidate Registration & Intake Model, Decision 4: Candidate Consent & Guardian Authority (+10 more)

### Community 16 - "Frontend Components & UI Layout"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+9 more)

### Community 17 - "2.3 Workstreams and order"
Cohesion: 0.18
Nodes (11): 2.3 Workstreams and order, W0 — Repository baseline and authentication reconciliation (P0), W1 — Configuration and runtime boundaries (P0), W2 — Schema, migrations and repositories (P0), W3 — Profile intake and data integrity (P0/P1), W4 — Consent, photos, privacy and sharing (P0), W5 — Matching and Nadeem review (P0/P1), W6 — Matchmakers, CRM and finance (P1) (+3 more)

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

### Community 25 - "Architecture & Specifications"
Cohesion: 0.14
Nodes (13): A. Mandatory reading — before editing anything, Antigravity Master Implementation Prompt — Gulistan Marriage Bureau, B. Approved architecture decision, C. Direct-main Git workflow, Copy/paste instruction, D. Work package 1 — C-01 demo-authentication removal, E. Work package 2 — Supabase Auth integration, F. Environment and secrets (+5 more)

### Community 26 - "public.share_grants"
Cohesion: 0.19
Nodes (9): idx_share_grants_expiry, idx_share_grants_profile, idx_share_grants_token_hash, public.share_grants, idx_share_grants_match_case, public.create_share_grant(), public.execute_candidate_privacy_erasure(), public.redeem_share_grant() (+1 more)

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
Cohesion: 0.15
Nodes (13): T-001 — Inventory frontend domain contracts for backend mapping, T-002 — Prepare minimum owner decision sheet, T-003 — Establish backend tooling without production connections, T-004 — First approved database migration and access-control baseline, T-005 — Typed backend client/configuration boundary, T-006 — Authentication and session integration, T-013 — Security, scale, backup and release review, T-014 — Staging deployment automation, live Supabase migration script, and production smoke-test harness (+5 more)

### Community 32 - "Database Schema & Migrations"
Cohesion: 0.38
Nodes (8): OPS-03 — Live smoke test can report false security success, __dirname, __filename, MIGRATIONS_DIR, runSmokeTests(), validateEnvironmentSanity(), validateSecurityBaseline(), validateStorageSecurity()

### Community 33 - "ProfileRepositoryImpl"
Cohesion: 0.18
Nodes (5): T-038 — Durable migration batches, explicit consent review, no fabricated fields, real file hashing, atomic/resumable import, true merge and rollback, T-039 — Server pagination, indexed search, bounded payloads, actual PostgreSQL 100k benchmark and concurrency testing, IProfileRepository, ProfileRepositoryImpl, PaginatedResult

### Community 34 - "Architecture & Specifications"
Cohesion: 0.18
Nodes (10): 1. Mandatory startup reading, 2. Product invariants, 3. Security and privacy, 4. Repository workflow, 5. Select exactly one task, 6. Before coding, 7. Implement and verify, 8. Update documentation and queue (+2 more)

### Community 35 - "logic.test.ts"
Cohesion: 0.15
Nodes (16): 3.6 Controlled Sharing & Granular Disclosure (`DisclosureOptions`), Disclosed Field Toggles, Invariants & Classification Enum, ProfileDetailModal(), calculateMatchmakerLedger(), formatPKR(), MatchmakerLedgerSummary, CriteriaImportance (+8 more)

### Community 36 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (9): 1.1 Product context, 1.2 Current frontend — preserve it, 1.3 Backend baseline, 1.4 Trust boundaries, 1.5 Proposed logical architecture, 1.6 Architecture principles, 1.7 Environments and configuration, 1.8 Docker decision (+1 more)

### Community 37 - "Architecture & Specifications"
Cohesion: 0.20
Nodes (9): 1. Authority and ownership, 2. Truthfulness and customer data, 3. Privacy and security, 4. Business authority and AI, 5. Engineering boundaries, 6. Mandatory task workflow, 7. Status vocabulary, 8. Module completion rule (+1 more)

### Community 38 - "repositories.test.ts"
Cohesion: 0.13
Nodes (13): 3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`), 3.4 Partner Preferences & Multi-Tier Criteria Classification (`PartnerPreference`), Field Inventory, Land Unit Conversion Invariants & Regional Variations, financeRepository, matchmakerRepository, photoRepository, shareGrantRepository (+5 more)

### Community 39 - "5. Matching Engine and Controlled Sharing"
Cohesion: 0.20
Nodes (10): 5.1 Purpose and non-goals, 5.2 Matching pipeline, 5.3 Existing frontend logic is not authoritative, 5.4 Required evaluation record, 5.5 Fairness and sensitive criteria, 5.6 Controlled WhatsApp message, 5.7 Protected links, 5.8 WhatsApp behavior (+2 more)

### Community 40 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (8): 8.1 Mandatory first steps, 8.2 Preserve existing work, 8.3 Security rules, 8.4 Database and migration rules, 8.5 Coding standards, 8.6 Required completion report, 8.7 Definition of done, 8. AI Agent Operating Contract

### Community 41 - "capacity-benchmark.js"
Cohesion: 0.14
Nodes (24): T-029 — Real integration tests, security tests, CI and capacity, AQEEDAHS, benchmarkConcurrency(), benchmarkDeterministicMatching(), benchmarkFilterQuery(), benchmarkPayloadSizes(), calculatePercentiles(), CASTES (+16 more)

### Community 42 - "Architecture & Specifications"
Cohesion: 0.18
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
Cohesion: 0.14
Nodes (28): T-007 — Profile create/read/update and review lifecycle, T-015 — Sibling profiles and structured property holdings integration, DTO and Database Row Separation (T-007), Sibling and Property Validation (Approved & Implemented in T-015 / OPEN-011), canTransitionStatus(), createProfile(), demoProfiles, enrichPropertyDetails() (+20 more)

### Community 47 - "Architecture & Specifications"
Cohesion: 0.29
Nodes (6): Decisions and privacy, Documentation and reporting, Instructions for AI Coding Agents, Project architecture, Repository rules, Start every run

### Community 48 - "13. Backup, Disaster Recovery and Media Restore Drill"
Cohesion: 0.17
Nodes (11): 13. Backup, Disaster Recovery and Media Restore Drill, 1. Scope & Objective, 2. In-Memory Data Structure Recovery Simulation Results, 3.1 Live Database Backup Procedure, 3.2 Live Database Restore Procedure, 3.3 Private Media (Photo) Storage Recovery Procedure, 3. Live PostgreSQL & Cloud Disaster Recovery Runbook, 4.1 Recovery Point Objective (RPO) (+3 more)

### Community 49 - "Architecture & Specifications"
Cohesion: 0.29
Nodes (7): Agent entry point — read this first, Authority and conflict resolution, Core rule, Current verified repository state, Gulistan Marriage Bureau — Documentation Bible, Read the specifications in this order, Refactoring programme (2026-11-13)

### Community 50 - "Database Schema & Migrations"
Cohesion: 0.12
Nodes (15): `00001_initial_schema_baseline.sql`, `00005_auth_lifecycle_ownership_and_audit.sql`, `00006_profile_intake_and_ownership_enhancements.sql`, `00007_storage_and_share_grants_enhancements.sql`, `00008_match_cases_and_decisions_enhancements.sql`, `00009_customer_portal_and_crm_enhancements.sql`, `00010_matchmaker_and_finance_enhancements.sql`, `00011_durable_migration_batches_and_reconciliation.sql` (+7 more)

### Community 51 - "Frontend Components & UI Layout"
Cohesion: 0.29
Nodes (7): scripts, build, clean, dev, lint, preview, test

### Community 52 - "package.json"
Cohesion: 0.67
Nodes (3): devDependencies, supabase@^3.4.0, supabase

### Community 53 - "public.profiles"
Cohesion: 0.15
Nodes (22): idx_audit_events_created_at, idx_audit_events_target, idx_candidate_consents_profile_id, idx_profiles_caste, idx_profiles_created_at, idx_profiles_created_by, idx_profiles_current_city, idx_profiles_gender (+14 more)

### Community 54 - "Architecture & Specifications"
Cohesion: 0.33
Nodes (5): Completion meaning, Governing sources, Gulistan Marriage Bureau — Refactoring Programme, Non-negotiable invariants, Start here

### Community 55 - "public.financial_transactions"
Cohesion: 0.24
Nodes (12): idx_financial_tx_created_at, idx_financial_tx_matchmaker, idx_financial_tx_status, idx_financial_tx_type, public.financial_transactions, idx_referral_attributions_created, idx_referral_attributions_mm, idx_referral_attributions_profile (+4 more)

### Community 56 - "3. Authorization, Privacy and Threat Model"
Cohesion: 0.17
Nodes (12): T-008 — Private photos and consent-gated access, 3.10 Private photo storage and consent-gated access (T-008), 3.1 Security posture, 3.2 Role model, 3.3 Authorization matrix (minimum baseline), 3.4 Supabase implementation rules, 3.5 Consent and privacy, 3.6 Photos and files (+4 more)

### Community 57 - "photos.ts"
Cohesion: 0.11
Nodes (26): T-023 — Private photos, consent events, protected grants and disclosure, P0-07 — Photo upload, signed grants and deletion are in-memory only, P1-28 — Privacy erasure only touches the demo photo map, computeSha256(), generateSecureToken(), revokeShareGrant(), activeGrantsByHash, activeGrantsByToken (+18 more)

### Community 58 - "Database Schema & Migrations"
Cohesion: 0.33
Nodes (5): __dirname, __filename, FINANCE_CODE_PATH, MIGRATION_00002_PATH, OPEN_DECISIONS_PATH

### Community 59 - "ref_node_url"
Cohesion: 0.12
Nodes (12): __dirname, DISCLOSURE_CODE_PATH, __filename, MIGRATION_PATH, OPEN_DECISIONS_PATH, __dirname, __filename, MATCHING_CODE_PATH (+4 more)

### Community 60 - "Architecture & Specifications"
Cohesion: 0.40
Nodes (5): 9.1 Initial decision log, 9.2 Safe defaults while decisions are open, 9.3 How to close an open decision, 9.4 Decisions Closed on 2026-10-24, 9. Open Decisions and Decision Log

### Community 61 - "Backend Tests & QA Verification"
Cohesion: 0.40
Nodes (4): 2026-11-13 — Execution Run Evidence, Acceptance, Evidence log, Module 01 — Test Results

### Community 62 - "1.2 Findings register"
Cohesion: 0.20
Nodes (10): 1.2 Findings register, A. Authentication, identity and authorization, B. Configuration and demo isolation, C. Persistence and data model, D. Profile intake and migration, E. Consent, photos, privacy and sharing, F. Matching and AI, G. Sharing and WhatsApp (+2 more)

### Community 63 - "App.tsx"
Cohesion: 0.16
Nodes (23): T-027 — Frontend application and feature-boundary refactor, App(), App(), AuthModal(), Footer(), ArchFrame(), ArchFrameProps, AdminPortal() (+15 more)

### Community 64 - "4. Confirmed P1 functional and data-integrity issues"
Cohesion: 0.20
Nodes (10): 4. Confirmed P1 functional and data-integrity issues, FINANCE, P1-25 — No Storage object policies are defined in the migrations, P1-26 — Photo display maps a storage path to an image URL, P1-27 — Share grant schema does not store the claimed fixed snapshot/match binding, P1-29 — Bureau office contact is an explicit placeholder, P1-36 — Duplicate reversal is not prevented atomically, P1-37 — Paid/received transaction types default to pending in the repository (+2 more)

### Community 65 - "17. Design Theme Review & Visual Invariants"
Cohesion: 0.22
Nodes (9): 17. Design Theme Review & Visual Invariants, 1. Executive Summary & Review Invariant, 2. Design Theme Specifications, 3. Implementation Token Strategy (Zero-Disruption Migration), 4. Android-First & Accessibility Guarantees, 5. Automated Device Matrix & RTL Verification Evidence (OPS-12), Theme 1: Gulistan Heritage (Active Baseline), Theme 2: Modern Trust (Alternative Corporate Palette) (+1 more)

### Community 66 - "T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure"
Cohesion: 0.12
Nodes (15): T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure, SecurePhotoViewer(), verifyAndLoad(), AuthorizedDisclosureSnapshot, redeemShareGrantAsync(), executeCandidatePrivacyErasureAsync(), generateIsolatedStoragePath(), resolveCandidatePhotoUrl() (+7 more)

### Community 67 - "6. Additional architecture and product gaps"
Cohesion: 0.22
Nodes (9): 6. Additional architecture and product gaps, P2-01 — No first-party Edge Function/API implementation was found, P2-02 — Regional land conventions are not passed into all calculations, P2-03 — Contact form and operational contact details need final wiring, P2-04 — Unused/legacy application artifacts create ambiguity, P2-05 — No automated retention/purge scheduler is present, P2-06 — No reminder delivery integration is present, P2-07 — Staff MFA and recovery policy remains unresolved (+1 more)

### Community 71 - "6. Frontend Integration Guide"
Cohesion: 0.25
Nodes (7): 6.1 Goal, 6.2 Do not rewrite the app, 6.3 Introduce a typed data-access boundary, 6.4 Suggested migration sequence, 6.5 UI and state rules, 6.7 Demo data, 6. Frontend Integration Guide

### Community 72 - "repositories.ts"
Cohesion: 0.05
Nodes (32): AuditRepositoryImpl, demoAgreementsStore, demoAuditLogsStore, demoFollowUpsStore, demoMatchCasesStore, demoMatchDecisionsStore, demoMatchEvaluationsStore, demoMatchmakersStore (+24 more)

### Community 73 - "public.user_roles"
Cohesion: 0.18
Nodes (12): idx_user_roles_user_id, public.auth_has_role(), public.auth_is_staff(), public.user_roles, idx_user_profiles_email, public.user_profiles, idx_profiles_account_id, public.auth_is_account_active() (+4 more)

### Community 74 - "2026-11-14"
Cohesion: 0.16
Nodes (20): T-028 — Staged WhatsApp and phone-gallery migration, P1-39 — Staging engine does not use the new migration tables, P1-40 — Importer fabricates candidate facts, P1-41 — Import “merge_update” does not merge, P1-42 — Batch import is not atomic, P1-43 — Consent parser treats text mentions as consent proof, P1-44 — Gallery migration metadata is not a photo import, P1-45 — Reconciliation checksum check only checks string length (+12 more)

### Community 75 - "getClientConfig"
Cohesion: 0.16
Nodes (11): 5.12 Match Cases, Canonical Uniqueness and Atomic Decision Prerequisites (T-035), getClientConfig(), generateCryptoUUID(), persistShareGrantAsync(), revokeShareGrantAsync(), MatchEvaluation, mapBatchRowToRecord(), mapStagedRowToRecord() (+3 more)

### Community 76 - "canAccessRole"
Cohesion: 0.18
Nodes (7): UseMatchmakersResult, canAccessRole(), IMatchmakerRepository, MatchmakerRepositoryImpl, DetailedExternalMatchmaker, PartnerAgreement, ReferralAttribution

### Community 77 - "steps"
Cohesion: 0.06
Nodes (35): concurrency, cancel-in-progress, group, CANDIDATE_PHOTO_BUCKET, DATABASE_URL, SUPABASE_ANON_KEY, SUPABASE_URL, jobs (+27 more)

### Community 78 - "4.2 Profile registration and review"
Cohesion: 0.50
Nodes (4): 4.2 Profile registration and review, Customer registration, Review transitions (Approved & Implemented in T-007), Staff-created profile

### Community 79 - "05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md"
Cohesion: 0.25
Nodes (7): 1. Executive verdict, 2. Scope and evidence limits, 3. Confirmed P0 release blockers, 7. Owner actions that code agents cannot safely do alone, 8. Required remediation sequence, 9. Final acceptance rule, Independent Repository Audit — 2026-11-15

### Community 80 - "FinanceRepositoryImpl"
Cohesion: 0.16
Nodes (5): T-037 — Matchmaker UUID/code correction, referral attribution, tiered agreement schema, finance settlement/reversal integrity and accounting tests, BureauReconciliationSummary, PartnerLedgerSummary, FinanceRepositoryImpl, IFinanceRepository

### Community 81 - ".create"
Cohesion: 0.12
Nodes (24): T-021 — Database schema completion and typed persistence repositories, P0-04 — Consent schema contradicts the profile write path and defaults, P1-08 — Profile wizard still manufactures candidate facts, P1-09 — DTO fallback still fabricates a property object, P1-10 — Nested database DTOs are not mapped from snake_case to camelCase, P1-11 — Preferences persistence is incomplete and has a type mismatch, P1-12 — Sibling and property persistence is lossy, P1-13 — Profile create is not transactional (+16 more)

### Community 82 - "Module 01 — Authentication and Session Integrity"
Cohesion: 0.15
Nodes (12): 10. Status, 1. Objective, 2. Evidence from the audited repository, 3. Scope of this module, 4. Required behavior, 5. Permitted implementation files, 6. Acceptance criteria, 7. Test plan (+4 more)

### Community 83 - "accessibility.ts"
Cohesion: 0.30
Nodes (13): T-030 — Backup, restore, monitoring, Android/RTL and final release, calculateContrastRatio(), formatBilingualCurrency(), formatBilingualDate(), formatBilingualPhone(), formatBilingualReferenceCode(), getRelativeLuminance(), LRI (+5 more)

### Community 84 - "public.get_customer_recommendations"
Cohesion: 0.33
Nodes (3): idx_crm_follow_ups_reminders, public.get_customer_recommendations(), public.update_profile_preferences()

### Community 85 - "MATCHING AND DISCLOSURE"
Cohesion: 0.33
Nodes (6): MATCHING AND DISCLOSURE, P1-20 — Approval can be recorded when no evaluation exists, P1-21 — Match approval and match-case status update are not atomic, P1-22 — Approval identity is not constrained to Nadeem at the database boundary, P1-23 — Match-case uniqueness does not prevent reversed duplicate pairs, P1-24 — Match decision state is not restored into evaluation DTO

### Community 86 - "types/index.ts"
Cohesion: 0.11
Nodes (22): T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership, 6.6 Existing domain mismatches to address deliberately, 3.1 Candidate Profile Entity (`ProfileRecord`), 3.2 Sibling Repeating Structure (`SiblingRecord`), 3.5 Match Recommendation & Review Lifecycle (`MatchRecommendation`), 3.7 Follow-Up & CRM Task Engine (`FollowUpItem`), 3.9 Audit Trail (`AuditLogItem`), 3. Detailed Domain Model Inventory (+14 more)

### Community 87 - "followups_crm.test.js"
Cohesion: 0.33
Nodes (5): __dirname, __filename, FOLLOWUPS_CODE_PATH, MIGRATION_PATH, OPEN_DECISIONS_PATH

### Community 89 - "rls_integration.test.js"
Cohesion: 0.22
Nodes (7): ALL_MIGRATIONS, COMBINED_SQL, CORE_TABLES, __dirname, __filename, MIGRATIONS_DIR, pg

### Community 90 - "1. Comprehensive Repository Audit"
Cohesion: 0.25
Nodes (5): 1.1 Executive status and authentication discrepancy, 1.3 Contradictions to reconcile, 1.4 Key files, 1.5 Limits, 1. Comprehensive Repository Audit

### Community 91 - "00004_staged_migration_batches.sql"
Cohesion: 0.26
Nodes (10): idx_migration_batches_created_at, idx_migration_batches_status, idx_migration_records_batch_id, idx_migration_records_conflict, idx_migration_records_status, public.migration_batches, public.migration_staged_records, public.import_migration_batch() (+2 more)

### Community 92 - "2. Implementation and Refactoring Blueprint"
Cohesion: 0.40
Nodes (5): 2.1 Objective and target architecture, 2.2 Preserve source meaning, 2.4 File-level refactor map, 2.5 Dependency and stop rules, 2. Implementation and Refactoring Blueprint

### Community 93 - "App.original.tsx"
Cohesion: 0.21
Nodes (14): 3.8 Collaborative Financial Ledger (`FinancialTransaction`, `ExternalMatchmaker`), Transaction Types & Sign Semantics, INITIAL_AUDIT_LOGS, INITIAL_FOLLOW_UPS, INITIAL_MATCHMAKERS, INITIAL_PROFILES, INITIAL_RECOMMENDATIONS, INITIAL_TRANSACTIONS (+6 more)

### Community 94 - "language.test.ts"
Cohesion: 0.22
Nodes (11): T-018 — Permanent language persistence across browser, cold load, and all stakeholder profiles, applyDocumentLanguage(), LANGUAGE_CHANGE_EVENT, LANGUAGE_STORAGE_KEY, persistLanguagePreference(), resolveInitialLanguage(), ROLE_LANGUAGE_KEYS, eventListeners (+3 more)

### Community 95 - "security_role_matrix.test.js"
Cohesion: 0.33
Nodes (4): adminSession, customerSession, nadeemSession, suspendedCustomerSession

### Community 96 - "10. Frontend Domain Inventory for Backend Mapping"
Cohesion: 0.22
Nodes (9): 10. Frontend Domain Inventory for Backend Mapping, 1. Executive Summary & Purpose, 2. Frontend Tooling & Runtime Environment Baseline, 4.1 Prototype Persona Switching vs. Trusted Authentication, 4.2 Photo Privacy & Storage Boundary, 4. Security, Authorization & Privacy Boundaries, 5. Cross-Reference to Open Decisions, 6. Verification & Traceability Summary (+1 more)

### Community 97 - "useSettings.ts"
Cohesion: 0.47
Nodes (5): useSettings(), UseSettingsResult, AppSettings, RegionalLandConventions, settingsRepository

### Community 98 - ".create"
Cohesion: 0.33
Nodes (6): CRM AND EXTERNAL MATCHMAKERS, P1-30 — CRM profile linkage is not persisted, P1-31 — CRM fallback values fabricate contact identity, P1-32 — Matchmaker code is used where database UUID is required, P1-33 — Tiered partner commission model is not represented in the SQL agreement table, P1-34 — Referral attribution only increments a counter

### Community 99 - "matching.test.ts"
Cohesion: 0.25
Nodes (7): evaluateCandidateMatch(), rankCandidatesForProfile(), adminSession, candidateSession, sampleCompatibleBride, samplePrimaryGroom, staffSession

### Community 100 - "duplicateReview.ts"
Cohesion: 0.46
Nodes (6): checkDuplicateProfile(), DuplicateDetectionResult, DuplicateMatchReason, DuplicateReviewCandidate, normalizePersonName(), normalizePhoneNumber()

### Community 101 - "matching.ts"
Cohesion: 0.29
Nodes (7): CriterionResult, EvaluatedCriterion, IMPORTANCE_WEIGHTS, MATCHING_ALGORITHM_VERSION, PreShareEligibilityResult, MatchEvaluationRecord, CriteriaImportance

### Community 103 - "AI Agent Task Queue — Gulistan Marriage Bureau"
Cohesion: 0.40
Nodes (4): AI Agent Task Queue — Gulistan Marriage Bureau, Execution protocol, Status meanings, Task history

### Community 104 - "verifyPreShareEligibility"
Cohesion: 0.50
Nodes (4): T-024 — Deterministic matching, persisted evaluations and Nadeem approvals, T-035 — Match UUID mapping, canonical pair uniqueness, persisted current evaluation, Nadeem-only decision and atomic approval/share preconditions, P0-10 — Share operation does not enforce the persisted match approval, verifyPreShareEligibility()

### Community 105 - "recordMatchDecision"
Cohesion: 0.67
Nodes (3): T-009 — Preferences and deterministic matching, 5.10 Implemented Deterministic Matching Specification (T-009), recordMatchDecision()

## Knowledge Gaps
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Tasks` connect `Tasks` to `auth.ts`, `disclosure.ts`, `lib/finance.ts`, `Backend Tests & QA Verification`, `deploy-migrations.js`, `ProfileRepositoryImpl`, `capacity-benchmark.js`, `profiles.ts`, `3. Authorization, Privacy and Threat Model`, `photos.ts`, `App.tsx`, `T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure`, `2026-11-14`, `FinanceRepositoryImpl`, `.create`, `accessibility.ts`, `types/index.ts`, `language.test.ts`, `.create`, `AI Agent Task Queue — Gulistan Marriage Bureau`, `verifyPreShareEligibility`, `recordMatchDecision`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `ProfileRecord` (e.g. with `T-007 — Profile create/read/update and review lifecycle` and `T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership`) actually correct?**
  _`ProfileRecord` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `00003_complete_normalized_schema.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.11264367816091954 - nodes in this community are weakly interconnected._
- **Why does `AuthSession` connect `AuthSession` to `auth.ts`, `ProfileRecord`, `disclosure.ts`, `ref_node_assert`, `lib/finance.ts`, `migration.ts`, `Backend Tests & QA Verification`, `ProfileRepositoryImpl`, `repositories.test.ts`, `profiles.ts`, `photos.ts`, `App.tsx`, `T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure`, `repositories.ts`, `getClientConfig`, `canAccessRole`, `FinanceRepositoryImpl`, `.create`, `types/index.ts`, `App.original.tsx`, `useSettings.ts`, `matching.test.ts`, `matching.ts`, `.create`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `auth.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05328218243819267 - nodes in this community are weakly interconnected._
- **Why does `validateTouchTarget()` connect `accessibility.ts` to `17. Design Theme Review & Visual Invariants`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `disclosure.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1164021164021164 - nodes in this community are weakly interconnected._