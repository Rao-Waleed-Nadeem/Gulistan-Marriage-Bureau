# Graph Report - gulistan-marriage-bureau  (2026-11-30)

## Corpus Check
- 172 files · ~236,326 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 5, .example 1, .css 1)

## Summary
- 1747 nodes · 3859 edges · 114 communities (98 shown, 16 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 292 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `21a93a18`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- AuthSession
- types/index.ts
- 00003_complete_normalized_schema.sql
- auth.ts
- STAGED DATA MIGRATION
- 5. P1 test, scale and operational evidence gaps
- disclosure.ts
- ref_node_assert
- lib/finance.ts
- e2e_scenarios.test.ts
- Backend Tests & QA Verification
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
- canAccessRole
- useProfiles.ts
- 4. Backend Workflows and Contracts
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
- duplicateReview.ts
- photos.ts
- t043_share_grants_binding.test.js
- controlled_disclosure.test.js
- Architecture & Specifications
- Backend Tests & QA Verification
- 1.2 Findings register
- T-007 — Profile create/read/update and review lifecycle
- reconcileLedger
- .create
- 2026-11-14
- 6. Additional architecture and product gaps
- Architecture & Specifications
- Frontend Components & UI Layout
- useSettings.ts
- repositories.ts
- public.user_roles
- migration.ts
- getClientConfig
- canAccessRole
- steps
- t044_storage_policies.test.js
- T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure
- 3. Incident Response Runbooks
- accessibility.ts
- Module 01 — Authentication and Session Integrity
- 3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`)
- DEPLOYMENT AND DATABASE
- rls_integration.test.js
- 14. Release Readiness and Security Review
- 00004_staged_migration_batches.sql
- ref_node_url
- AUTHENTICATION AND CONFIGURATION
- pagination.test.ts
- canAccessRole
- 05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md
- MatchRepositoryImpl
- 2. Usage Instructions
- 4. Confirmed P1 functional and data-integrity issues
- executeCandidatePrivacyErasureAsync
- public.referral_attributions
- public.match_cases
- CRM AND EXTERNAL MATCHMAKERS
- MATCHING AND DISCLOSURE
- financial_ledger.test.js
- MockStorage
- FinancialTransaction
- MockStorage

## God Nodes (most connected - your core abstractions)
1. `AuthSession` - 137 edges
2. `getClientConfig()` - 72 edges
3. `getSupabaseClient()` - 65 edges
4. `canAccessRole()` - 60 edges
5. `ProfileRecord` - 57 edges
6. `Tasks` - 41 edges
7. `2026-11-14` - 37 edges
8. `Language` - 35 edges
9. `App()` - 31 edges
10. `react` - 28 edges

## Surprising Connections (you probably didn't know these)
- `T-006 — Authentication and session integration` --references--> `canAccessRole()`  [INFERRED]
  backend/AGENT_TASK_QUEUE.md → frontend/src/lib/auth.ts
- `Migration Batches and Staged Records (T-038 / Migration 00011)` --references--> `IMigrationRepository`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/lib/repositories.ts
- `2.3 Profile field mapping from the current UI` --references--> `ProfileRecord`  [INFERRED]
  backend/docs/02-data-model.md → frontend/src/types/index.ts
- `3.2 Sibling Repeating Structure (`SiblingRecord`)` --references--> `SiblingRecord`  [INFERRED]
  backend/docs/10-frontend-domain-inventory.md → frontend/src/types/index.ts
- `P1-01 — Auth state callback performs awaited Supabase calls` --references--> `initAuth()`  [INFERRED]
  backend/docs/refactor/05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md → frontend/src/lib/auth.ts

## Import Cycles
- None detected.

## Communities (114 total, 16 thin omitted)

### Community 0 - "AuthSession"
Cohesion: 0.20
Nodes (6): T-038 — Durable migration batches, explicit consent review, no fabricated fields, real file hashing, atomic/resumable import, true merge and rollback, AuthSession, IMigrationRepository, IProfileRepository, MigrationBatchRecord, MigrationStagedRecord

### Community 1 - "types/index.ts"
Cohesion: 0.05
Nodes (94): T-018 — Permanent language persistence across browser, cold load, and all stakeholder profiles, T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership, Invariants & Classification Enum, App(), App(), AuthModal(), AuthModalProps, Footer() (+86 more)

### Community 2 - "00003_complete_normalized_schema.sql"
Cohesion: 0.14
Nodes (22): idx_crm_follow_ups_assigned, idx_crm_follow_ups_profile, idx_crm_follow_ups_sched, idx_match_decisions_case, idx_matchmaker_agreements_mm, idx_profile_photos_primary, idx_profile_photos_profile, idx_profile_property_profile (+14 more)

### Community 3 - "auth.ts"
Cohesion: 0.07
Nodes (50): T-019 — Module 01 / Workstream W0: Supabase Auth integration, trusted role mapping & C-01 completion, T-020 — Refactor Workstream W1: Configuration schema, production demo-mode rejection & distinct service health, T-032 — Auth account status, customer/profile ownership, consent schema, audit integrity, database-enforced lifecycle/RLS, 3.9 Client session and access control integration (T-006), P0-16 — Suspended/pending user account status is not enforced during authentication, AuthResult, AuthUser, buildSessionFromProvider() (+42 more)

### Community 4 - "STAGED DATA MIGRATION"
Cohesion: 0.28
Nodes (9): P1-39 — Staging engine does not use the new migration tables, P1-40 — Importer fabricates candidate facts, P1-41 — Import “merge_update” does not merge, P1-42 — Batch import is not atomic, P1-46 — Migration rollback is not a true rollback, P1-47 — Raw WhatsApp source content is stored as plaintext in migration schema, STAGED DATA MIGRATION, executeBatchImport() (+1 more)

### Community 5 - "5. P1 test, scale and operational evidence gaps"
Cohesion: 0.17
Nodes (12): 5. P1 test, scale and operational evidence gaps, OPS-01 — CI does not test against a real PostgreSQL/Supabase database, OPS-02 — Security role-matrix tests use local fake functions, OPS-04 — Current CI smoke test is explicitly simulation-only, OPS-05 — 100k capacity benchmark is in-memory JavaScript, not PostgreSQL, OPS-06 — Backup/restore drill is an in-memory simulation, OPS-07 — Release-readiness document overstates approval, OPS-08 — Incident runbook SQL does not match the schema (+4 more)

### Community 6 - "disclosure.ts"
Cohesion: 0.11
Nodes (25): computeSha256(), generateSecureToken(), activeShareGrantsByHash, activeShareGrantsByToken, AuthorizedDisclosedData, authorizeDisclosure(), BUREAU_OFFICE_PHONE, BUREAU_OFFICE_TITLE_EN (+17 more)

### Community 7 - "ref_node_assert"
Cohesion: 0.08
Nodes (26): REPO_ROOT, __dirname, __filename, MIGRATION_PATH, __dirname, __filename, MIGRATION_PATH, MIGRATION_PATH (+18 more)

### Community 8 - "lib/finance.ts"
Cohesion: 0.20
Nodes (15): auditEventsStore, canAccessFinance(), FinanceAuditRecord, getFinanceAuditEventsForTesting(), getTransactions(), ledgerStore, LedgerTransaction, recordTransaction() (+7 more)

### Community 9 - "e2e_scenarios.test.ts"
Cohesion: 0.22
Nodes (10): T-010 — Controlled disclosure and WhatsApp draft generation, 5.11 Implemented Controlled Disclosure & WhatsApp Proposal Engine (T-010), createDisclosureAuditRecord(), generateAuthorizedWhatsAppDraft(), validateShareGrant(), adminSession, customerSession, nadeemSession (+2 more)

### Community 10 - "Backend Tests & QA Verification"
Cohesion: 0.10
Nodes (34): T-011 — Follow-ups and external matchmaker attribution, T-025 — External matchmaker agreements, CRM and follow-ups, 4.8 Follow-ups and External Matchmaker Attribution (T-011), attributeProfileToMatchmaker(), auditEventsStore, calculateFollowUpReminders(), canAccessCRM(), completeFollowUp() (+26 more)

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

### Community 33 - "canAccessRole"
Cohesion: 0.38
Nodes (6): T-039 — Server pagination, indexed search, bounded payloads, actual PostgreSQL 100k benchmark and concurrency testing, Caller Authorization Boundaries (`T-041` / `GMB-SEC-01`), resolveCandidatePhotoUrl(), sanitizeProfileForRole(), ProfileRepositoryImpl, PaginatedResult

### Community 34 - "useProfiles.ts"
Cohesion: 0.05
Nodes (37): 6.1 Goal, 6.2 Do not rewrite the app, 6.3 Introduce a typed data-access boundary, 6.4 Suggested migration sequence, 6.5 UI and state rules, 6.6 Existing domain mismatches to address deliberately, 6.7 Demo data, 6. Frontend Integration Guide (+29 more)

### Community 35 - "4. Backend Workflows and Contracts"
Cohesion: 0.22
Nodes (9): 4.10 Error contract, 4.12 Server-Side Pagination, Keyset Cursors, and Bounded Payload Workflows (T-039), 4.1 API approach, 4.3 Profile update and duplicate review, 4.4 Search, 4.5 Match review, 4.6 Controlled sharing, 4.9 Customer Portal Recommendations, Preferences, and Follow-Up Reminder Delivery Model (T-036) (+1 more)

### Community 36 - "Architecture & Specifications"
Cohesion: 0.22
Nodes (9): 1.1 Product context, 1.2 Current frontend — preserve it, 1.3 Backend baseline, 1.4 Trust boundaries, 1.5 Proposed logical architecture, 1.6 Architecture principles, 1.7 Environments and configuration, 1.8 Docker decision (+1 more)

### Community 37 - "Architecture & Specifications"
Cohesion: 0.08
Nodes (21): 10. Required final report, 1. Mandatory startup and source authority, 2. Product invariants — never violate, 3. Security and privacy invariants, 4. One-task-per-run execution protocol, 5. Required investigation and plan before coding, 6. Database and migration safety, 7. Implementation and verification (+13 more)

### Community 38 - "repositories.test.ts"
Cohesion: 0.12
Nodes (12): 3.4 Partner Preferences & Multi-Tier Criteria Classification (`PartnerPreference`), UseAuditLogsResult, UseCRMResult, auditRepository, crmRepository, financeRepository, photoRepository, shareGrantRepository (+4 more)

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
Cohesion: 0.16
Nodes (24): T-015 — Sibling profiles and structured property holdings integration, Sibling and Property Validation (Approved & Implemented in T-015 / OPEN-011), canTransitionStatus(), createProfile(), demoProfiles, enrichPropertyDetails(), formatInchesToHeight(), parseHeightToInches() (+16 more)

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
Cohesion: 0.10
Nodes (19): `00001_initial_schema_baseline.sql`, `00005_auth_lifecycle_ownership_and_audit.sql`, `00006_profile_intake_and_ownership_enhancements.sql`, `00007_storage_and_share_grants_enhancements.sql`, `00008_match_cases_and_decisions_enhancements.sql`, `00009_customer_portal_and_crm_enhancements.sql`, `00010_matchmaker_and_finance_enhancements.sql`, `00011_durable_migration_batches_and_reconciliation.sql` (+11 more)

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
Cohesion: 0.14
Nodes (10): AI Agent Task Queue — Gulistan Marriage Bureau, Execution protocol, Status meanings, Task history, Canonical Antigravity entry point, Evidence and completion, Governing sources, Gulistan Marriage Bureau — Refactoring Programme (+2 more)

### Community 55 - "public.financial_transactions"
Cohesion: 0.39
Nodes (7): idx_financial_tx_created_at, idx_financial_tx_matchmaker, idx_financial_tx_status, idx_financial_tx_type, public.financial_transactions, public.record_financial_reversal(), uq_financial_transactions_reversal

### Community 56 - "duplicateReview.ts"
Cohesion: 0.46
Nodes (6): checkDuplicateProfile(), DuplicateDetectionResult, DuplicateMatchReason, DuplicateReviewCandidate, normalizePersonName(), normalizePhoneNumber()

### Community 57 - "photos.ts"
Cohesion: 0.08
Nodes (37): T-008 — Private photos and consent-gated access, T-023 — Private photos, consent events, protected grants and disclosure, 3.10 Private photo storage and consent-gated access (T-008), 3.1 Security posture, 3.2 Role model, 3.3 Authorization matrix (minimum baseline), 3.4 Supabase implementation rules, 3.5 Consent and privacy (+29 more)

### Community 58 - "t043_share_grants_binding.test.js"
Cohesion: 0.12
Nodes (9): BACKEND_ROOT, __dirname, DISCLOSURE_TS_PATH, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, MODAL_TSX_PATH (+1 more)

### Community 59 - "controlled_disclosure.test.js"
Cohesion: 0.33
Nodes (5): __dirname, DISCLOSURE_CODE_PATH, __filename, MIGRATION_PATH, OPEN_DECISIONS_PATH

### Community 60 - "Architecture & Specifications"
Cohesion: 0.33
Nodes (6): 9.1 Initial decision log, 9.2 Safe defaults while decisions are open, 9.3 How to close an open decision, 9.4 Decisions Closed on 2026-10-24, 9.5 Active Operational Blockers (2026-11-29), 9. Open Decisions and Decision Log

### Community 61 - "Backend Tests & QA Verification"
Cohesion: 0.40
Nodes (4): 2026-11-13 — Execution Run Evidence, Acceptance, Evidence log, Module 01 — Test Results

### Community 62 - "1.2 Findings register"
Cohesion: 0.13
Nodes (15): 1.1 Executive status and authentication discrepancy, 1.2 Findings register, 1.3 Contradictions to reconcile, 1.4 Key files, 1.5 Limits, 1. Comprehensive Repository Audit, A. Authentication, identity and authorization, B. Configuration and demo isolation (+7 more)

### Community 63 - "T-007 — Profile create/read/update and review lifecycle"
Cohesion: 0.29
Nodes (7): T-007 — Profile create/read/update and review lifecycle, 4.2 Profile registration and review, Customer registration, DTO and Database Row Separation (T-007), Review transitions (Approved & Implemented in T-007), Staff-created profile, ProfileRow

### Community 64 - "reconcileLedger"
Cohesion: 0.40
Nodes (6): T-012 — Auditable financial ledger, T-026 — Financial ledger correctness and persistence, 4.7 Financial workflows (T-012 — Auditable Financial Ledger), calculatePartnerLedger(), reconcileLedger(), reverseTransaction()

### Community 65 - ".create"
Cohesion: 0.12
Nodes (23): T-021 — Database schema completion and typed persistence repositories, P0-04 — Consent schema contradicts the profile write path and defaults, P1-08 — Profile wizard still manufactures candidate facts, P1-09 — DTO fallback still fabricates a property object, P1-10 — Nested database DTOs are not mapped from snake_case to camelCase, P1-11 — Preferences persistence is incomplete and has a type mismatch, P1-12 — Sibling and property persistence is lossy, P1-13 — Profile create is not transactional (+15 more)

### Community 66 - "2026-11-14"
Cohesion: 0.14
Nodes (15): T-027 — Frontend application and feature-boundary refactor, 4.13 Trusted Audit Event Logging & Append-Only Protection (T-042), 2026-11-14, useAuditLogs(), useCRM(), useFinance(), useMatchmakers(), useProfiles() (+7 more)

### Community 67 - "6. Additional architecture and product gaps"
Cohesion: 0.22
Nodes (9): 6. Additional architecture and product gaps, P2-01 — No first-party Edge Function/API implementation was found, P2-02 — Regional land conventions are not passed into all calculations, P2-03 — Contact form and operational contact details need final wiring, P2-04 — Unused/legacy application artifacts create ambiguity, P2-05 — No automated retention/purge scheduler is present, P2-06 — No reminder delivery integration is present, P2-07 — Staff MFA and recovery policy remains unresolved (+1 more)

### Community 70 - "useSettings.ts"
Cohesion: 0.60
Nodes (4): UseSettingsResult, AppSettings, RegionalLandConventions, settingsRepository

### Community 72 - "repositories.ts"
Cohesion: 0.05
Nodes (25): demoAgreementsStore, demoAuditLogsStore, demoFollowUpsStore, demoMatchCasesStore, demoMatchDecisionsStore, demoMatchEvaluationsStore, demoMatchmakersStore, demoMigrationBatchesStore (+17 more)

### Community 73 - "public.user_roles"
Cohesion: 0.25
Nodes (8): idx_user_profiles_email, public.user_profiles, idx_profiles_account_id, public.auth_is_account_active(), public.auth_is_staff(), public.record_audit_event(), public.validate_profile_status_transition(), trg_profile_status_lifecycle

### Community 74 - "migration.ts"
Cohesion: 0.12
Nodes (27): T-028 — Staged WhatsApp and phone-gallery migration, P1-43 — Consent parser treats text mentions as consent proof, P1-44 — Gallery migration metadata is not a photo import, P1-45 — Reconciliation checksum check only checks string length, approveMigrationBatchByOwner(), computeSourceChecksum(), createMigrationBatch(), evaluateDeduplicationAndQuarantine() (+19 more)

### Community 75 - "getClientConfig"
Cohesion: 0.23
Nodes (7): 4.11 Staged Migration Engine, Consent Review, and Durable Rollback (T-038), getClientConfig(), rollbackMigrationBatch(), mapBatchRowToRecord(), mapStagedRowToRecord(), MigrationRepositoryImpl, getSupabaseClient()

### Community 76 - "canAccessRole"
Cohesion: 0.16
Nodes (7): UseMatchmakersResult, IMatchmakerRepository, matchmakerRepository, MatchmakerRepositoryImpl, DetailedExternalMatchmaker, PartnerAgreement, ReferralAttribution

### Community 77 - "steps"
Cohesion: 0.06
Nodes (35): concurrency, cancel-in-progress, group, CANDIDATE_PHOTO_BUCKET, DATABASE_URL, SUPABASE_ANON_KEY, SUPABASE_URL, jobs (+27 more)

### Community 79 - "t044_storage_policies.test.js"
Cohesion: 0.11
Nodes (9): BACKEND_ROOT, __dirname, ENV_CFG, ENV_PATH, __filename, MIGRATION_PATH, PHOTOS_TS_PATH, REPO_ROOT (+1 more)

### Community 80 - "T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure"
Cohesion: 0.23
Nodes (8): T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure, verifyAndLoad(), AuthorizedDisclosureSnapshot, persistShareGrantAsync(), redeemShareGrantAsync(), IShareGrantRepository, resetShareGrantRepositoryForTesting(), ShareGrantRepositoryImpl

### Community 82 - "3. Incident Response Runbooks"
Cohesion: 0.22
Nodes (9): 16. Production Monitoring, Alerting & Incident Response Runbook, 1.1 Five-Component Health Boundary (`CFG-04`), 1. System Health & Telemetry Architecture, 2. Automated Alert Triggers & Paging Thresholds, 3. Incident Response Runbooks, Runbook 1: Leaked Client Secret or Service Role Key Rotation, Runbook 2: Suspected Photo Leak or Uncertified Access Containment, Runbook 3: Disaster Recovery & Database Point-in-Time Restore (PITR) (+1 more)

### Community 83 - "accessibility.ts"
Cohesion: 0.15
Nodes (22): T-030 — Backup, restore, monitoring, Android/RTL and final release, 17. Design Theme Review & Visual Invariants, 1. Executive Summary & Review Invariant, 2. Design Theme Specifications, 3. Implementation Token Strategy (Zero-Disruption Migration), 4. Android-First & Accessibility Guarantees, 5. Automated Device Matrix & RTL Verification Evidence (OPS-12), Theme 1: Gulistan Heritage (Active Baseline) (+14 more)

### Community 85 - "Module 01 — Authentication and Session Integrity"
Cohesion: 0.14
Nodes (13): 10. Status, 1. Objective, 2. Evidence from the audited repository, 3. Scope of this module, 4. Required behavior, 5. Permitted implementation files, 6. Acceptance criteria, 7. Test plan (+5 more)

### Community 86 - "3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`)"
Cohesion: 0.50
Nodes (4): 3.3 Property Details & Pakistani Land Measurement (`PropertyDetails`), Field Inventory, Land Unit Conversion Invariants & Regional Variations, PropertyDetails

### Community 87 - "DEPLOYMENT AND DATABASE"
Cohesion: 0.17
Nodes (12): DEPLOYMENT AND DATABASE, P0-01 — Live migration runner is a false-success implementation, P0-02 — No PostgreSQL driver or executable migration service is present, P0-03 — Self-service profile creation is rejected by the database, P0-05 — Profile lifecycle state machine is not enforced by the database, P0-06 — Match-case creation sends human reference codes to UUID columns, P0-08 — Controlled disclosure grants are not persisted or redeemable, P0-09 — Sharing modal can fabricate a Nadeem session and has an authorization fallback (+4 more)

### Community 89 - "rls_integration.test.js"
Cohesion: 0.22
Nodes (7): ALL_MIGRATIONS, COMBINED_SQL, CORE_TABLES, __dirname, __filename, MIGRATIONS_DIR, pg

### Community 90 - "14. Release Readiness and Security Review"
Cohesion: 0.17
Nodes (12): 14. Release Readiness and Security Review, 1. Executive Summary, 2. Complete Task Ledger Status (T-001 through T-013), 3. Decision Log & Policy Resolutions (16 Architectural Decisions), 4. Security Posture & Threat Model Verification, 5. Capacity & Scale Verification Summary, 6. Pre-Launch Owner Authorization Checklist, 7.1.1 Independent Audit Remediation Workstreams Matrix (Tasks T-031 through T-040) (+4 more)

### Community 91 - "00004_staged_migration_batches.sql"
Cohesion: 0.29
Nodes (9): idx_profile_preferences_profile, public.profile_preferences, idx_migration_batches_created_at, idx_migration_batches_status, idx_migration_records_batch_id, idx_migration_records_conflict, idx_migration_records_status, public.migration_batches (+1 more)

### Community 92 - "ref_node_url"
Cohesion: 0.12
Nodes (12): __dirname, __filename, FOLLOWUPS_CODE_PATH, MIGRATION_PATH, OPEN_DECISIONS_PATH, __dirname, __filename, MATCHING_CODE_PATH (+4 more)

### Community 93 - "AUTHENTICATION AND CONFIGURATION"
Cohesion: 0.25
Nodes (8): AUTHENTICATION AND CONFIGURATION, P1-01 — Auth state callback performs awaited Supabase calls, P1-02 — Staging can silently fall back to demo mode, P1-03 — Unknown environment labels silently become development, P1-04 — Non-local HTTP Supabase URLs are accepted, P1-05 — Health status overstates actual service availability, P1-06 — CI secret scan is too narrow, P1-07 — Default Supabase auth persistence uses browser local storage

### Community 96 - "pagination.test.ts"
Cohesion: 0.50
Nodes (3): customerSession, staffSession, profileRepository

### Community 97 - "canAccessRole"
Cohesion: 0.17
Nodes (8): T-036 — Customer portal recommendations, preference save, correction/deactivation requests, durable CRM links and reminder model, T-037 — Matchmaker UUID/code correction, referral attribution, tiered agreement schema, finance settlement/reversal integrity and accounting tests, P0-11 — Customer correction request path cannot pass real authorization, loadCustomerRecommendations(), canAccessRole(), CRMRepositoryImpl, FinanceRepositoryImpl, resetCRMRepositoryForTesting()

### Community 98 - "05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md"
Cohesion: 0.25
Nodes (7): 1. Executive verdict, 2. Scope and evidence limits, 3. Confirmed P0 release blockers, 7. Owner actions that code agents cannot safely do alone, 8. Required remediation sequence, 9. Final acceptance rule, Independent Repository Audit — 2026-11-15

### Community 99 - "MatchRepositoryImpl"
Cohesion: 0.17
Nodes (5): 5.12 Match Cases, Canonical Uniqueness and Atomic Decision Prerequisites (T-035), generateCryptoUUID(), MatchEvaluation, IMatchRepository, MatchRepositoryImpl

### Community 100 - "2. Usage Instructions"
Cohesion: 0.22
Nodes (7): 1. When to Use Docker, 2. Usage Instructions, Check Database Health, Connect Locally, Optional Local Docker Setup, Start Local PostgreSQL, Stop and Clean Up

### Community 102 - "4. Confirmed P1 functional and data-integrity issues"
Cohesion: 0.18
Nodes (11): 4. Confirmed P1 functional and data-integrity issues, FINANCE, P1-25 — No Storage object policies are defined in the migrations, P1-26 — Photo display maps a storage path to an image URL, P1-27 — Share grant schema does not store the claimed fixed snapshot/match binding, P1-29 — Bureau office contact is an explicit placeholder, P1-35 — Reversal references mix database UUID and human transaction reference, P1-36 — Duplicate reversal is not prevented atomically (+3 more)

### Community 103 - "executeCandidatePrivacyErasureAsync"
Cohesion: 0.12
Nodes (16): Current source-audit remediation tasks (2026-11-29), T-041 — Restrict profile search to authorized disclosure (GMB-SEC-01), T-042 — Prevent audit-event actor-role forgery (GMB-SEC-02), T-043 — Bind share grants to persisted Nadeem approval (GMB-SEC-03), T-044 — Reproducible private Storage policies and live verification (GMB-STOR-01), T-045 — Remove hardcoded matchmaker identity and enforce UUID assignment (GMB-PROF-02), T-046 — Fix internal-notes persistence mapping (GMB-PROF-01), 2026-11-13 (+8 more)

### Community 104 - "public.referral_attributions"
Cohesion: 0.36
Nodes (8): idx_external_matchmakers_code, idx_external_matchmakers_status, public.external_matchmakers, idx_referral_attributions_created, idx_referral_attributions_mm, idx_referral_attributions_profile, public.attribute_profile_referral(), public.referral_attributions

### Community 105 - "public.match_cases"
Cohesion: 0.28
Nodes (8): idx_match_cases_profiles, idx_match_cases_status, idx_match_evaluations_case, public.match_cases, public.match_evaluations, public.get_or_create_match_case(), public.record_match_decision(), uq_match_cases_canonical_pair

### Community 107 - "CRM AND EXTERNAL MATCHMAKERS"
Cohesion: 0.33
Nodes (6): CRM AND EXTERNAL MATCHMAKERS, P1-30 — CRM profile linkage is not persisted, P1-31 — CRM fallback values fabricate contact identity, P1-32 — Matchmaker code is used where database UUID is required, P1-33 — Tiered partner commission model is not represented in the SQL agreement table, P1-34 — Referral attribution only increments a counter

### Community 108 - "MATCHING AND DISCLOSURE"
Cohesion: 0.33
Nodes (6): MATCHING AND DISCLOSURE, P1-20 — Approval can be recorded when no evaluation exists, P1-21 — Match approval and match-case status update are not atomic, P1-22 — Approval identity is not constrained to Nadeem at the database boundary, P1-23 — Match-case uniqueness does not prevent reversed duplicate pairs, P1-24 — Match decision state is not restored into evaluation DTO

### Community 109 - "financial_ledger.test.js"
Cohesion: 0.33
Nodes (5): __dirname, __filename, FINANCE_CODE_PATH, MIGRATION_00002_PATH, OPEN_DECISIONS_PATH

### Community 112 - "FinancialTransaction"
Cohesion: 0.27
Nodes (5): UseFinanceResult, BureauReconciliationSummary, PartnerLedgerSummary, IFinanceRepository, FinancialTransaction

## Knowledge Gaps
- **16 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `AuthSession` connect `AuthSession` to `types/index.ts`, `auth.ts`, `disclosure.ts`, `lib/finance.ts`, `e2e_scenarios.test.ts`, `Backend Tests & QA Verification`, `Tasks`, `canAccessRole`, `useProfiles.ts`, `repositories.test.ts`, `profiles.ts`, `photos.ts`, `.create`, `2026-11-14`, `useSettings.ts`, `repositories.ts`, `migration.ts`, `getClientConfig`, `canAccessRole`, `T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure`, `pagination.test.ts`, `canAccessRole`, `MatchRepositoryImpl`, `executeCandidatePrivacyErasureAsync`, `FinancialTransaction`?**
  _High betweenness centrality (0.109) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `AuthSession` (e.g. with `T-042 — Prevent audit-event actor-role forgery (GMB-SEC-02)` and `4.13 Trusted Audit Event Logging & Append-Only Protection (T-042)`) actually correct?**
  _`AuthSession` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `types/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05206971677559913 - nodes in this community are weakly interconnected._
- **Why does `Tasks` connect `Tasks` to `AuthSession`, `types/index.ts`, `auth.ts`, `e2e_scenarios.test.ts`, `Backend Tests & QA Verification`, `deploy-migrations.js`, `canAccessRole`, `capacity-benchmark.js`, `profiles.ts`, `refactor/README.md`, `photos.ts`, `T-007 — Profile create/read/update and review lifecycle`, `reconcileLedger`, `.create`, `2026-11-14`, `migration.ts`, `T-034 — Real private Storage, Storage RLS, consent withdrawal, server-side share issue/redeem/revoke and privacy erasure`, `accessibility.ts`, `canAccessRole`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `ProfileRecord` (e.g. with `T-007 — Profile create/read/update and review lifecycle` and `T-033 — Profile repository UUID mapping, complete nested DTO mapping, transactional create/update, customer self-service and assisted ownership`) actually correct?**
  _`ProfileRecord` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `00003_complete_normalized_schema.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.1383399209486166 - nodes in this community are weakly interconnected._
- **Why does `Current source-audit remediation tasks (2026-11-29)` connect `executeCandidatePrivacyErasureAsync` to `refactor/README.md`?**
  _High betweenness centrality (0.051) - this node is a cross-community bridge._