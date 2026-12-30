# Owner Approval and Antigravity Execution Mandate

**Document ID:** GMB-REF-007  
**Approved by:** Rao Nadeem Iqbal, Product Owner  
**Approval date:** 2026-12-06  
**Status:** APPROVED — IMPLEMENTATION AUTHORIZED

## 1. Owner authorization

The Product Owner confirms that the business and product decisions already written as Approved or DECIDED in the current Project Bible, SRS, decision register, backend decision log, approved specifications and this refactoring programme are approved for implementation. Antigravity must stop asking the owner to repeat or reconfirm those recorded decisions.

This authorization covers completing the engineering work, preparing the service for public launch, and deploying to the approved production architecture when the required provider accounts, credentials, billing, domain and external approvals are available.

It does not authorize an agent to fabricate evidence, expose secrets, bypass provider security, violate consent, import unconsented personal data, send unsolicited messages, incur unapproved new charges, or claim a live operation that it did not perform and verify.

## 2. Binding product decisions to implement

- Preserve the existing React/Vite/TypeScript/Tailwind application, established design, routes and scroll animation. Refactor incrementally.
- Supabase PostgreSQL, Supabase Auth and private Supabase Storage remain the approved architecture baseline.
- Support assisted staff intake and controlled self-service intake. Self-service submissions remain pending review and cannot bypass Nadeem's review.
- Android is the primary device. Urdu RTL and English LTR are first-class requirements.
- 100,000+ means 100,000+ currently active profiles in the database.
- Existing bureau material is mainly WhatsApp and phone-gallery content. Migration is staged, consent-led, traceable and reconciled.
- Nadeem reviews and approves every match suggestion before any introduction or disclosure.
- Disclose only exact fields explicitly approved for the intended recipient and purpose. Consent is explicit, persisted, purpose-specific and revocable.
- External matchmaker arrangements vary by partner. Finance must preserve each approved agreement and the append-only PKR ledger convention.
- Deterministic search and matching must work without paid AI. AI cannot approve, authorize, disclose, assign trusted roles or post financial entries.
- Sensitive candidate information must not be cached offline in browser storage.

## 3. Existing decisions are approved; unresolved technical specifics are not invented

The owner approves implementing all existing decisions recorded as DECIDED or Approved. Antigravity must reconcile duplicated decision tables and old contradictory statements to this mandate while preserving historical records.

Where a topic is still genuinely unspecified at the technical level, the agent must produce a concrete, secure recommendation and document its consequences. In particular:
- AI processing of candidate PII remains disabled until a named provider, exact data categories, purpose, notice/consent, retention, region and deletion terms are documented and explicitly recorded. This mandate is not permission to send PII to an unspecified external AI provider.
- Do not assume a public customer sign-up policy, email delivery configuration, MFA enforcement setting, legal wording or retention period beyond what is explicitly approved in current records. Implement approved behavior and record only the exact missing technical/provider input.
- Use the approved Supabase architecture and region/budget decision, but do not create a cloud project, incur charges or change billing without the owner completing provider account/billing steps.

## 4. Execution authority

Antigravity is authorized to inspect and change application, backend, SQL migrations, tests, CI, infrastructure-as-code, documentation and deployment configuration needed by the approved task queue; run local checks and use configured isolated development/staging environments; run read-only production preflight checks when valid production access is supplied; deploy to staging and run synthetic integration/security tests when staging credentials are configured; and prepare production deployment.

Production migrations and deployment may proceed only after the exact target is confirmed as production, backups and rollback are ready, and valid owner-provisioned production credentials are available.

The agent must not use real customer PII in tests, prompts, screenshots, public issues or external AI; bulk-import, merge, erase or publish real customer records without valid consent/provenance and a documented batch plan; delete or overwrite production data, reset a project, change DNS, enable public signup, send bulk messages, or spend money unless specifically covered by a recorded approval and required access; bypass branch protection, force-push, disable security checks, or commit secrets; or mark a task DONE because code exists or another agent says it passed.

## 5. Evidence and truth standard

Every task must distinguish implemented, automated-test verified, local database verified, live staging verified, production verified, owner/manual action required and not tested. Record exact commands, environment class (never secret values), results, migration versions/checksums, commit SHA and limitations.

A task is DONE only when its acceptance criteria are met. If a live test cannot run because credentials/provider access are absent, mark that live acceptance item BLOCKED or NOT VERIFIED; never convert a simulation into live evidence.

## 6. Execution protocol

Use the root agent-prompt.md every time. It selects exactly one next eligible task from backend/AGENT_TASK_QUEUE.md, resumes an IN PROGRESS task first, skips blocked tasks when an independent READY task exists, completes one task, updates evidence and queue, commits to main, verifies the remote SHA and stops.

Antigravity must not ask the owner about any decision already approved above or in a current DECIDED record. It must state exact manual action required only when a human/provider/legal/physical action cannot be completed by the agent.

## 7. Release target

The target is a secure, production-deployed public application—not merely a successful local build. Public means approved marketing pages and controlled self-service intake may be reachable while candidate records, contact details, photos, family details, CRM, matching internals, audit and finance remain private. Public availability must never mean public access to the candidate registry.

This mandate is not the final release sign-off. Final release requires the evidence and explicit checklist completion in 10-PUBLIC-LAUNCH-ACCEPTANCE.md.
