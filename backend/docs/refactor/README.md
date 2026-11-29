# Gulistan Marriage Bureau — Refactoring Programme

**Status:** Active, evidence-driven remediation programme.  
**Current source baseline:** GitHub `main`, commit `010479be7a284bb829072f9274d1bf4b9eb623b2`, inspected 2026-11-29.  
**Current verdict:** NOT RELEASE-READY. See the dated current-source audit.

## Start here

1. [06-CURRENT-SOURCE-AUDIT-2026-11-29.md](06-CURRENT-SOURCE-AUDIT-2026-11-29.md) — current source findings, evidence limits and ordered remediation tasks.
2. [02-IMPLEMENTATION-BLUEPRINT.md](02-IMPLEMENTATION-BLUEPRINT.md) — target boundaries, workstreams, sequencing, data integrity and compatibility rules.
3. [03-ACCEPTANCE-AND-RELEASE-GATES.md](03-ACCEPTANCE-AND-RELEASE-GATES.md) — measurable completion and release evidence.
4. [04-OWNER-ACTIONS-AND-ENVIRONMENT.md](04-OWNER-ACTIONS-AND-ENVIRONMENT.md) — work requiring owner/provider access or approval.
5. [01-COMPREHENSIVE-AUDIT.md](01-COMPREHENSIVE-AUDIT.md) and [05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md](05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md) — historical audits; preserve their original dates and evidence limits.

## Canonical Antigravity entry point

The only reusable run prompt is the root [`agent-prompt.md`](../../../agent-prompt.md). Paste that same file into Antigravity for every run. It reads the current task queue, selects exactly one eligible task, verifies it, updates documentation, commits to GitHub `main`, verifies the remote commit and stops.

Do not maintain a second universal prompt in this directory. The task queue at [`backend/AGENT_TASK_QUEUE.md`](../../AGENT_TASK_QUEUE.md) is the single source for task IDs, dependencies, status and history.

## Governing sources

This programme supplements, and does not replace or silently rewrite, root `AGENTS.md`, root `agent-prompt.md`, `backend/AGENT_TASK_QUEUE.md`, the numbered backend specifications, `backend/docs/09-open-decisions.md`, the frontend domain inventory, the SRS and the Project Bible.

Use the authority order in [`backend/docs/README.md`](../README.md). Current explicit owner-approved decisions supersede older conflicting statements; record decisions in the decision register and reconcile affected documents before marking work DONE.

## Non-negotiable invariants

- Preserve the existing React/Vite/TypeScript/Tailwind application, routes, product behavior, design language and source field meanings. Refactor incrementally; do not rebuild without a documented necessity.
- 100,000+ means 100,000+ currently active profiles.
- Customer access supports both assisted and self-service paths; self-service must be controlled and reviewed.
- External matchmaker financial arrangements vary by matchmaker.
- Existing source material is mainly WhatsApp and phone-gallery content; migration is staged, consent-led and auditable.
- Android is the primary device; Urdu RTL and English LTR are first-class.
- Nadeem reviews and approves every match suggestion before disclosure.
- Only explicitly approved details may be disclosed to the intended recipient.
- Never fabricate profile facts, verification, consent, finance entries, benchmark results or security evidence.
- No secrets in source control, prompts, browser bundles or logs.
- Work directly on `main` under the owner-approved repository workflow; never force-push or rewrite history.
- Production provisioning, credentials, real-data migration, irreversible deletion, billing and deployment require owner authorization.

## Evidence and completion

Evidence labels: **Observed in source**, **Reproduced by automated test**, **Verified against local PostgreSQL**, **Verified against live staging**, **Documented claim**, **Not tested**, **Owner action required**.

A build or unit-test pass does not make the application ready. Completion requires applicable P0/P1 workstreams, live staging integration and security tests, real 100k-active-profile database evidence, owner acceptance, operational backup/restore evidence, Android and bilingual validation, and an explicit release decision.
