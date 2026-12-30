# 9. Open Decisions and Decision Log

Do not silently invent answers to these questions. Keep this file updated as the owner makes decisions. A decision is considered approved only when the owner confirms it or an explicit accepted decision record is committed.

## 9.1 Initial decision log

| ID | Topic | Status | Current baseline / next action |
|---|---|---|---|
| ADR-001 | Preserve existing frontend stack | DECIDED | Keep React 19 + Vite 8 + TypeScript + Tailwind v4; no Next.js migration for backend work. |
| ADR-002 | Backend provider | DECIDED | Supabase PostgreSQL/Auth/Storage/Edge Functions confirmed as approved engineering baseline. Free tier in dev, Pro at launch. |
| ADR-003 | Docker | DECIDED | Optional reproducible app build/test path; not required for daily development; do not self-host production PostgreSQL in Docker initially. |
| ADR-004 | AI | DECIDED | Basic search/matching works without paid AI. AI is optional and cannot authorize/approve/share. |
| ADR-005 | Source of truth | DECIDED | SQL migrations and this documentation Bible; UI mock data is not production truth. |
| OPEN-001 | Authentication method | DECIDED | Hybrid (Option D): Staff uses Email/Password; Candidates/Families use Magic Link or WhatsApp Verified Link (zero SMS cost). |
| OPEN-002 | Staff access scope | DECIDED | Single Lead Matchmaker (Option A): Rao Nadeem Iqbal is primary operational matchmaker; Admin has governance oversight. |
| OPEN-003 | Public registration | DECIDED | Assisted & Self-Service Intake (Option C): Staff enters verified walk-in/call profiles; verified families can submit self-service profiles in `pending_review` via web (`source: direct_web`) without bypassing Nadeem review. |
| OPEN-004 | Consent authority | DECIDED | Representative Legal Certification (Option A): Form captures submitter relationship with explicit legal certification of candidate consent. |
| OPEN-005 | Customer visibility | DECIDED | Human-gated introduction: candidate families view own data and approved recommendations; contact details/legal names remain locked until mutual consent and matchmaker authorization. |
| OPEN-006 | Sharing recipient | DECIDED | Time-limited signed bearer URLs (48-hour default expiry) delivered via WhatsApp; tokens hashed in DB; instant revocation support; private bucket storage. |
| OPEN-007 | Profile state machine | DECIDED | Approved 6-state taxonomy (`pending_review`, `approved`, `active`, `introduction_authorized`, `inactive`, `restricted`) with transition graph enforced in `frontend/src/lib/profiles.ts` and Migration 00001. |
| OPEN-008 | Data retention/deletion | DECIDED | Tiered retention: photos purged immediately on consent withdrawal/deletion; inactive profiles archived for 1 year before purge; immutable audit/financial ledgers retained permanently. |
| OPEN-009 | Matching rules | DECIDED | Hybrid deterministic algorithm: religion, aqeedah, and marital status are mandatory hard gates (score drops to 0 if failed); soft criteria (age, city, education, caste) weighted; human approval required. |
| OPEN-010 | Matchmaker finance semantics | DECIDED | Double-entry bureau convention: 'payable' is a liability (bureau owes partner), 'receivable' is an asset (partner owes bureau), net balance = receivable - payable, append-only traceable adjustments. |
| OPEN-011 | Property and sibling fields | DECIDED | Standard Pakistani matrimonial units: 20 Marlas = 1 Kanal. Sibling details track relation, age, marital status, occupation, spouse family, and children. Property details track ownership, type, Marlas (with derived Kanal display), estimated PKR value, and household arrangement (independent vs joint). Sibling real names, spouse family, and property PKR value are locked until introduction authorization. |
| OPEN-012 | Profile verification | DECIDED | Tiered verification: intake phone interview with family representative by Nadeem, self-declared data backed by legal certification (OPEN-004), physical document inspect on request. |
| OPEN-013 | Production hosting budget | DECIDED | Free Dev Tier to Managed Pro ($25/mo) at Launch (Option A): $0 during development; ~$25/mo at production launch for daily backups and private photo storage. |
| OPEN-014 | Data jurisdiction/legal review | DECIDED | Middle East (me-central-1) or Singapore (ap-southeast-1) (Option A): Lowest network latency (40-70ms) to Pakistan with enterprise SOC 2 compliance. |
| OPEN-015 | AI processing | OPEN | If enabled, which data may be sent to which provider, what notice/consent is needed, and what retention applies? |
| OPEN-016 | PWA/offline behavior | DECIDED | Strictly prohibit offline caching/storage of sensitive candidate profiles, photos, and financial transactions. Candidate data must only exist in runtime memory and must never be persisted to IndexedDB, LocalStorage, or CacheStorage. Only the static app shell (HTML/CSS/JS bundles and public marketing copy) may be cached for offline presentation. |
| OPEN-017 | Follow-up reminder notification channel | DECIDED | In-app operational desk by default (Option A); schema supports 'in_app', 'email', 'whatsapp', 'sms' for future external gateway integration when credentials are provided by the owner. |

## 9.2 Safe defaults while decisions are open

- Deny access by default.
- Keep profiles, contact details and photographs private.
- New registrations are pending review.
- Do not share a profile until a human matchmaker approves the match and the required consent exists.
- Default discretionary disclosure fields to withheld.
- Use synthetic data only outside production.
- No automated bulk WhatsApp messaging.
- No autonomous AI approval or access-control decisions.
- No customer browsing of the private profile registry.
- No production launch until consent, retention, access scope, provider plan and recovery are confirmed.
- If a question affects privacy, legal compliance, financial correctness or irreversible data changes, pause and request owner input.

## 9.3 How to close an open decision

For each decision, add:
- Decision ID.
- Question and options considered.
- Owner's chosen option and date.
- Consequences for schema, UI, security and operations.
- Any migration required.
- Tests that prove the choice is implemented.

Update this file and all affected specifications in the same reviewed change. Never let a decision exist only in chat or an agent's memory.


## 9.4 Decisions Closed on 2026-10-24

Per explicit owner directive ("choose yourself and read agent-prompt.md and follow it"), the recommended architecture and operational policies from `11-owner-decision-sheet.md` have been adopted:

1. **ADR-002 & OPEN-013 (Provider & Budget):** Supabase PostgreSQL, Auth, private Storage, and Edge Functions adopted. Free tier during development ($0/mo); upgrade to Pro ($25/mo) at production launch for point-in-time recovery, automated backups, and private candidate storage.
2. **OPEN-001 (Authentication):** Hybrid Model (Option D). High-entropy Email + Password for staff (Nadeem, Admin); secure Magic Links or WhatsApp verified links for candidate/family views. Avoids ongoing SMS gateway costs.
3. **OPEN-002 (Staff Scope):** Single Lead Matchmaker (Option A). Mr. Rao Nadeem Iqbal is the authoritative lead matchmaker with global operational visibility. System Admin role handles governance.
4. **OPEN-003 (Candidate Intake):** Assisted & Self-Service Intake (Option C). Staff conducts assisted onboarding for walk-in and phone clients. Candidate families may submit self-service profiles online (`source: direct_web`); all self-service records strictly initialize in `pending_review` requiring Nadeem's verification and approval before becoming active.
5. **OPEN-004 (Consent Proof):** Representative Legal Certification Checkbox (Option A). Wizard captures submitter relation and requires formal confirmation of candidate awareness and consent.
6. **OPEN-014 (Data Region):** Middle East (`me-central-1`) or Singapore (`ap-southeast-1`) (Option A). Low latency (40–70 ms) to Pakistan with SOC 2 compliance.
7. **OPEN-005 & OPEN-009 (Matching Rules & Customer Visibility):** Deterministic matching engine. Religion, aqeedah, and marital status are mandatory hard gates (score drops to 0 if failed); soft criteria (age, city, education, caste) are weighted. Unknown values receive 0 score contribution. Contact details remain locked until mutual consent and Nadeem authorizes introduction. Human approval is strictly required before any proposal is shared.
8. **OPEN-006 & OPEN-008 (Photo Sharing & Retention):** Time-limited signed bearer URLs (48-hour default expiry) delivered via WhatsApp; instant revocation; immediate photo purge upon consent withdrawal; 1-year archive for inactive profiles; permanent immutable audit and ledger trails.
9. **OPEN-007 (Lifecycle State Machine):** Approved 6-state taxonomy (`pending_review`, `approved`, `active`, `introduction_authorized`, `inactive`, `restricted`) with enforced transition graph.
10. **OPEN-010 (Matchmaker Finance Semantics):** Double-entry bureau convention: 'payable' is a liability (bureau owes partner), 'receivable' is an asset (partner owes bureau), net balance = receivable - payable, append-only traceable adjustments.
11. **OPEN-016 (PWA & Offline Profile Storage):** Strict offline storage prohibition (Option A). Candidate profiles, photographs, phone numbers, and financial transaction records must NEVER be cached or persisted offline in browser IndexedDB, LocalStorage, or CacheStorage. Only the static application shell (HTML, CSS, JS, branding assets, and public marketing content) is permitted to be cached offline by service workers. This guarantees that private candidate records are never exposed on shared family devices or stolen hardware.
12. **OPEN-011 (Property and Sibling Fields):** Standard Pakistani matrimonial conventions adopted. Land units use the Punjab/National baseline of 20 Marlas = 1 Kanal. Sibling records capture relation, age, marital status, occupation, marriage details (spouse family/caste), and children count. Property records capture ownership, property type, Marlas (with derived Kanal display), estimated PKR value, and household arrangement (independent vs joint family). Sibling real names, spouse family, and property PKR value are locked until introduction authorization.

## 9.5 Active Operational Blockers (Updated 2026-11-30)

1. **`T-044` / `GMB-STOR-01` — Live Authenticated HTTP Storage Lifecycle Verification (`RESOLVED` on 2026-11-30):**
   - **Previous blocker (2026-11-29):** Staging `SUPABASE_SECRET_KEY` was rejected (`401 Invalid API key` / `Invalid Compact JWS`) with `0` `auth.users`.
   - **Resolution (`Verified against live staging`):** Owner provisioned valid `SUPABASE_SERVICE_ROLE_KEY` in isolated staging environment. Executed full un-mocked `backend/tests/t044_storage_policies.test.js` (`5/5` passing, `0` skipped) across ephemeral synthetic Auth users (`customer A`, `customer B`, `matchmaker`, `admin`, `suspended staff`), fixed no-cache uploads and purge-before-withdrawal ordering in `frontend/src/lib/photos.ts`, and verified `T-044` `DONE`, unblocking and completing `T-045` (`00017`) and `T-046` (`00018`–`00020`) against live staging. Remaining open policy item is `OPEN-015` (AI processing) and release-level owner acceptance / operational P1/P2 gates.


## 9.6 Owner implementation authorization — 2026-12-06

The Product Owner approved implementation of all business/product decisions already recorded as DECIDED in this file and as Approved in `BIBLE/DECISION-REGISTER.md`. Antigravity must not ask the owner to reconfirm those decisions. The binding scope and limits are in `backend/docs/refactor/07-OWNER-APPROVAL-AND-EXECUTION-MANDATE-2026-12-06.md` (GMB-DEC-006).

This approval does not silently close unresolved technical/provider matters. In particular, OPEN-015 remains OPEN: external AI processing of candidate PII stays disabled until provider, data categories, purpose, notice/consent, retention, region and deletion behavior are explicitly decided. MFA enforcement, exact public signup/auth provisioning behavior, legal wording, production account/credentials, domain, billing, real-data batch consent and final production go-live require their documented technical or human steps. Antigravity must implement already-approved behavior and identify exact blockers without reopening settled business decisions.

## 9.7 External Matchmaker Module (GMB-EMM) Owner Decisions — 2026-12-27

Per explicit owner approval ("approved with recommended defaults"), the following decisions from `MODULES/Matchmaker Module/Gulistan-External-Matchmaker-Module/10-DECISIONS-AND-OPEN-QUESTIONS.md` §C are **DECIDED**:

1. **Partner Users (#5 — `EMM-012`):** Strict **1:1** mapping — one authenticated login maps to at most one `external_matchmakers` record, and each partner record has at most one login (`UNIQUE` on both `auth_user_id` and `external_matchmaker_id`). Does not reuse staff `matchmaker` role.
2. **Public Application Intake (#6 — `EMM-010`):** Keep `submit_external_matchmaker_application` **authenticated-only** until a public rate-limited intake mechanism is approved and deployed.
3. **Network Scope (#1 — `EMM-030`):** Partner discovery includes all active, Nadeem-approved profiles with explicit `partner_discovery` consent — including profiles submitted by other active partners — with source partner identity masked under the neutral label `Gulistan Network Profile`.
4. **Discovery Fields & Photos (#3, #4 — `EMM-030`):** Small explicit allowlist only (bureau reference code, age, gender, city, education, occupation, neutral source label). **No photographs**, phone numbers, exact addresses, income, family details, internal notes, or source partner identity in partner discovery.
5. **Lifecycle Rules (#7, #8, #9 — `EMM-021`, `EMM-040`):**
   - Edits to matching/disclosure fields on an approved partner profile return it to `pending_review`.
   - Re-requesting a rejected or closed pair is **disallowed** by default (staff override only).
   - Partners may withdraw their own match request only while `submitted` or `under_review`.
6. **Finance Milestone (#11 — `EMM-062`):** Commission eligibility is strictly agreement-specific and triggered only by an explicitly agreed milestone — never automatically on profile submission or match-request submission.
