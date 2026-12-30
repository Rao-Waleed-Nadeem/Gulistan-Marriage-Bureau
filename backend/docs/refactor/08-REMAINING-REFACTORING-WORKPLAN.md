# Remaining Refactoring and Public Launch Workplan

**Document ID:** GMB-REF-008  
**Plan date:** 2026-12-06  
**Owner:** Rao Nadeem Iqbal  
**Status:** Approved execution plan; completion is evidence-dependent  
**Canonical task ledger:** backend/AGENT_TASK_QUEUE.md

## 1. Starting point and evidence boundary

The repository history visible during preparation ends at commit 7c3cea41bc62c0cc042041fae33dfdcdc4f84e9b (2026-11-30). Tasks T-041 through T-046 are recorded DONE, including 20 SQL migrations and reported totals of 208 backend and 201 frontend tests. These are repository records, not a fresh rerun in this documentation task.

The 2026-11-29 source audit predates T-041–T-046. Preserve it as historical evidence. Antigravity must create a new dated source/release evidence addendum after inspecting current source and reconciling what those tasks actually fixed.

Known remaining gaps from the latest reviewed records:
1. GitHub Actions CI has a job-level secrets context reference in an if expression. GitHub does not permit direct secrets context use in job-level conditionals. Fix and prove a green run.
2. The 100k benchmark report describes generated in-memory data and simulated scans/concurrency. Actual PostgreSQL benchmarking against 100,000+ active synthetic database rows is not evidenced.
3. Backup restore documentation reports an in-memory simulation. Actual isolated PostgreSQL and private-media restore is not evidenced.
4. Production project provisioning, Auth/email, domain/hosting, production secrets, migrations, rollback and deployment are not evidenced.
5. Real WhatsApp/phone-gallery migration is staged by design but no completed real-data pilot is evidenced.
6. Physical Android testing, bilingual RTL/LTR acceptance, production alert delivery, legal consent review and business/finance operational acceptance need evidence.
7. Old release readiness notices and current-source audit need a dated update reconciling T-041–T-046; do not rewrite historical findings.

Antigravity must re-check every gap before implementation. If newer source or live evidence has already resolved it, record that evidence and close the task without duplicating work.

## 2. Ordered execution programme

The task queue is authoritative. Execute one task per Antigravity run.

### T-047 — Repair and prove CI
Inspect workflow YAML, GitHub Actions context rules, branch protections and current failed/latest runs. Remove invalid job-level secrets references. Ensure CI runs lint, typecheck, backend/frontend tests, production build, migration validation, secret/dependency scans and appropriate non-production integration tests. Never print secrets or use production credentials in CI. Trigger a real GitHub Actions run and record run URL, commit, jobs and outcome. Acceptance: valid workflow, green required jobs, no secret leakage, reproducible checks.

### T-048 — Real PostgreSQL capacity benchmark
Inspect schema, indexes, search RPC, pagination, matching paths and benchmark harness. Load at least 100,000 currently active synthetic profiles into isolated staging PostgreSQL. Exercise actual SQL/RPC search, filters, pagination and relevant matching query paths, not Node-only array filtering. Run defined concurrency levels; collect p50/p95/p99 latency, throughput, errors, CPU/memory/connection pressure and EXPLAIN ANALYZE BUFFERS plans. Tune only with measured evidence and additive migrations. Verify fixture cleanup or explicit isolation. Acceptance: repeatable script, sanitized results, query plans, workload parameters and capacity conclusion.

### T-049 — Real backup and recovery drill
Inspect actual Supabase backup/PITR plan, retention, storage export and restore process. Take actual database and private-media backups from isolated staging. Restore into a separate isolated target; never overwrite source. Verify schema/migration checksums, profile relationships, consent, grants/revocations, append-only finance reconciliation, audit integrity and photo-object mapping. Verify withdrawn/restricted consent does not resurrect photos or signed access. Measure actual RPO/RTO. Acceptance: reproducible evidence, checksums, parity, privacy post-restore validation, timings and cleanup.

### T-050 — Production infrastructure and configuration readiness
Inspect hosting/deployment architecture and approved Supabase region/budget. Prepare repeatable deployment configuration, environment-variable inventory, secret validation, Auth URL/redirect allowlists, email setup, CORS, headers, rate limits, health checks, domain/HTTPS and rollback procedure. Separate dev/staging/production. Production must fail closed if config is missing or demo mode is enabled. Verify service-role secrets never reach browser bundles, source control, logs or artifacts. Use owner-provisioned production credentials only. Acceptance: production preflight passes and exact human/provider blockers are recorded; do not call production ready until live checks pass.

### T-051 — Business workflow and finance acceptance
Trace assisted intake, self-service pending review, corrections, verification, Nadeem review, match approval, recipient-specific sharing, consent withdrawal, follow-up, external matchmaker attribution and partner-specific financial agreements end to end. Verify Net = Receivable − Payable, immutable entries, reversals, per-partner terms and reconciliation. Add persistence, idempotency, role and failure tests. Prepare synthetic owner-witnessed acceptance scripts. Acceptance: workflows pass against staging and owner acceptance is recorded only after actual review.

### T-052 — Staged real-data migration pilot
Inspect migration engine, provenance, deduplication, consent certification, photo hashing, quarantine, rollback and reconciliation. Prepare an operator guide for WhatsApp exports and phone-gallery assets that minimizes local copies and protects originals. Dry-run first. Do not upload personal data to GitHub, issues, prompts, logs or unapproved AI. Import a small owner-selected, consent-verified batch only after the owner separately supplies/approves that batch and consent evidence. Reconcile every source item to imported/quarantined/rejected/duplicate status; validate photos, relationships, provenance and disclosure defaults. Acceptance: pilot audit, owner reconciliation, tested rollback and explicit next-batch go/no-go.

### T-053 — Android, Urdu/English and accessibility acceptance
Inspect current design and test matrix; preserve approved design language and 300-frame animation. Test a real Android phone/browser, touch targets, navigation, image upload, auth links, slow network and session expiry. Test Urdu RTL and English LTR including mixed scripts, phone numbers, IDs, dates, tables, forms, validation and long content. Run keyboard/focus, contrast, semantic-label and screen-reader checks. Automated viewport tests do not substitute for physical-device acceptance. Acceptance: critical flows pass; defects fixed and retested; physical actions are listed for owner.

### T-054 — Monitoring, alerts and incident response
Inspect telemetry, privacy-safe logging, error reporting, database/storage health, backups, rate limits and incident runbooks. Configure alert destinations using owner-provisioned integrations/secrets; test alert delivery and escalation. Ensure logs exclude PII, tokens, signed URLs, profile content and WhatsApp bodies. Run a safe tabletop exercise for compromised staff account, consent withdrawal, Storage outage and failed migration. Acceptance: alert delivery verified and escalation recorded.

### T-055 — Independent security and release audit
Review migrations, RLS, grants, RPCs, SECURITY DEFINER search_path/ownership/execute grants, Storage policies, Auth, API boundaries, dependencies, CI, headers, abuse/rate limits and secret handling. Run real negative tests for anon, customer A/B, matchmaker, admin and suspended accounts against staging. Review privacy, consent, retention, deletion, restore behavior, public endpoints and data leakage. Re-run complete test suite and inspect failures. Acceptance: no unresolved critical/high findings; other findings dispositioned; independent report with exact evidence.

### T-056 — Production deployment and public launch
Confirm preceding tasks and manual owner actions are complete. Confirm production project, region, Auth/email, domain/HTTPS, secrets, billing and backup/PITR. Take pre-deployment backup; verify migration checksums and sequence; deploy migrations and app using documented release procedure. Run production smoke/security checks with synthetic identities and non-sensitive test data. Verify public marketing/intake entry points work while private candidate data and staff surfaces remain inaccessible to anonymous users. Verify rollback and incident contact. Publish only after 10-PUBLIC-LAUNCH-ACCEPTANCE.md passes and Product Owner records final go-live approval. Acceptance: deployment SHA, migration history, smoke/security results, monitoring/backup evidence, public URL, rollback proof and owner sign-off.

## 3. Dependency and blocker policy

T-047 should be first. T-048 and T-049 can proceed independently after reliable CI and isolated staging access. T-050 can prepare infrastructure before credentials, but live production verification awaits owner provisioning. T-051 and T-053 can proceed with staging and synthetic data; physical device acceptance may require owner. T-052 must not use real customer material until batch consent and authorization are confirmed. T-054 needs configured alert destinations for delivery proof. T-055 follows remediation and staging verification. T-056 is last.

If a task is blocked by a human/provider action, mark it BLOCKED with exact steps and proceed to the next independent READY task. Never mark blocked live acceptance DONE.

## 4. Definition of project completion

Public production completion requires all P0/P1 product, privacy and security gates; real 100k-active-profile PostgreSQL capacity evidence; actual isolated database/media recovery; production configuration, migrations, deployment and rollback; assisted and self-service workflows; Nadeem approval and recipient-specific disclosure; Android, Urdu RTL and English LTR acceptance; monitoring/alert delivery; a reconciled consented migration pilot (or explicit launch exclusion of legacy records); independent security audit with no unresolved critical/high finding; and final owner release approval.

A task ledger marked DONE is not a launch certificate.
