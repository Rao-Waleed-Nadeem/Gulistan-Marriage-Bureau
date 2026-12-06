# Gulistan Marriage Bureau — Refactoring Programme

**Status:** Active, evidence-driven remediation programme.  
**Programme baseline:** GitHub `main`, commit `7c3cea41bc62c0cc042041fae33dfdcdc4f84e9b` (latest source inspected before this programme update; 2026-11-30).  
**Current verdict:** NOT RELEASE-READY. T-041–T-046 are recorded complete; public-production gates remain. See the 2026-12-06 owner mandate and workplan.

## Start here

0. [07-OWNER-APPROVAL-AND-EXECUTION-MANDATE-2026-12-06.md](07-OWNER-APPROVAL-AND-EXECUTION-MANDATE-2026-12-06.md) — current owner approval for implementing recorded decisions; no repeated approval requests.
1. [08-REMAINING-REFACTORING-WORKPLAN.md](08-REMAINING-REFACTORING-WORKPLAN.md) — detailed T-047–T-056 implementation and public launch programme.
2. [09-MANUAL-OWNER-ACTIONS.md](09-MANUAL-OWNER-ACTIONS.md) — provider, legal, physical-device, business and final cutover steps requiring a human.
3. [10-PUBLIC-LAUNCH-ACCEPTANCE.md](10-PUBLIC-LAUNCH-ACCEPTANCE.md) — final public-production release evidence checklist.

4. [06-CURRENT-SOURCE-AUDIT-2026-11-29.md](06-CURRENT-SOURCE-AUDIT-2026-11-29.md) — dated 2026-11-29 source findings; historical baseline to reconcile against T-041–T-046, not a current-state assertion.
5. [02-IMPLEMENTATION-BLUEPRINT.md](02-IMPLEMENTATION-BLUEPRINT.md) — target boundaries, workstreams, sequencing, data integrity and compatibility rules.
6. [03-ACCEPTANCE-AND-RELEASE-GATES.md](03-ACCEPTANCE-AND-RELEASE-GATES.md) — measurable completion and release evidence.
7. [04-OWNER-ACTIONS-AND-ENVIRONMENT.md](04-OWNER-ACTIONS-AND-ENVIRONMENT.md) — work requiring owner/provider access or approval.
8. [01-COMPREHENSIVE-AUDIT.md](01-COMPREHENSIVE-AUDIT.md) and [05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md](05-INDEPENDENT-REPOSITORY-AUDIT-2026-11-15.md) — historical audits; preserve their original dates and evidence limits.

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


## Current owner approval and launch sequence (2026-12-06)

The owner has approved implementation of decisions already recorded as Approved/DECIDED. Follow the mandate, not older owner-action wording. The canonical human-only action register is `09-MANUAL-OWNER-ACTIONS.md`. Task execution order and dependencies are in `backend/AGENT_TASK_QUEUE.md`; T-047 is the first READY task. The old 2026-11-29 audit remains historical and must be reconciled by a dated evidence addendum, not rewritten.
