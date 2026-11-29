# 2. Backend Data Model

## 2.1 Design rules

This is a logical schema specification, not a migration file. Implement it through reviewed SQL migrations only after open decisions that affect access and retention are settled. Use UUID primary keys for database records; a human-readable reference such as `GLS-000123` may be a separate unique public/business reference. Never use a sequential ID as a secret.

Store timestamps as `timestamptz` in UTC. Store money as integer minor units or PostgreSQL `numeric`, never floating point. The project is Pakistan-focused; default financial currency is PKR, but currency and reporting period must be explicit where relevant. Use foreign keys, check constraints, unique constraints and indexes based on query patterns.

Do not force fake values for unknown or withheld information. For sensitive optional fields, distinguish known value, unknown, not applicable and not disclosed where the workflow requires it.

## 2.2 Proposed entities

### Identity and access
- `user_profiles`: one row per authenticated user, keyed to `auth.users.id`; safe display name, preferred language, account status and timestamps.
- `user_roles` or equivalent trusted role assignment: role values managed only by authorized server/admin workflows. A user cannot promote themselves.
- Role names at product level: `admin`, `matchmaker` (Nadeem/authorized staff), `customer`. Public visitor is unauthenticated and is not an authenticated role.
- Avoid putting authoritative role assignments in user-editable metadata.

### Profiles
- `profiles`: stable profile reference, status, source type, created/updated timestamps, created/updated by, verification state, preferred language, and non-secret operational metadata.
- `profile_private_details`: contact person, phone, email, full legal/display name if access differs, and other fields requiring tighter access. Split further if policy requires.
- `profile_preferences`: spouse criteria, with structured values and per-criterion importance.
- `profile_siblings`: one row per sibling; relationship, optional name/age/occupation/marital status/marriage details/children count only when necessary and authorized.
- `profile_property_details`: ownership, type, area/unit, approximate value, city/locality and living arrangement. Avoid unnecessary precise addresses.
- `profile_photos`: profile ID, private bucket/path, upload metadata, review status, consent linkage, uploader, timestamps, active/replaced state. Do not store publicly accessible URLs as the source of truth.
- `profile_consents`: subject/profile, consent purpose, granted/withdrawn status, timestamp, actor, version of notice, method/source and relevant scope. Photo storage and photo disclosure consent must be distinguishable.
- `profile_sources` or source fields: direct web, walk-in, phone referral, external matchmaker; link external sources to the correct matchmaker.
- `profile_status_history`: old/new status, actor, timestamp, reason code; avoid dumping sensitive details.

### Matching and introductions
- `match_cases`: a candidate pair / request context, both profile UUIDs, status, created-by, timestamps, and canonical duplicate-pair prevention (`uq_match_cases_canonical_pair` on `LEAST(profile_a_id, profile_b_id), GREATEST(profile_a_id, profile_b_id)`). Created/resolved via `get_or_create_match_case` RPC.
- `match_evaluations`: versioned scoring result, eligibility, score, criterion-by-criterion explanation, missing/unverified indicators and algorithm version. Required prerequisite (`mandatory_satisfied = TRUE`) for any human approval.
- `match_decisions`: human review decision, actor, time, reason code and notes; append-only decision audit trail. Recorded atomically alongside `match_cases.status` update via `record_match_decision` RPC, constrained to Lead Matchmaker Nadeem with audited Administrator override.
- `introductions` (or `share_grants`): intended recipients/party scope, selected disclosure fields, approved snapshot, status, expiry/revocation, creator and approval references.
- `share_grants` should store a hash of a high-entropy bearer token, not the raw token. Never put personal data in the token or URL.

### External matchmakers and finance
- `external_matchmakers`: identity, canonical UUID `id`, human code `code` (e.g. `MM-MUL-01`), business contact, city, status, commission model, referral count, and timestamps; restricted to authorized staff.
- `matchmaker_agreements`: versioned partner agreements (`matchmaker_id UUID`, `agreement_code`, `fee_type` ['percentage', 'flat_fee', 'tiered'], `percentage_rate`, `flat_fee_pkr`, `tiered_rules` JSONB for progressive tier brackets, `effective_from`, `effective_to`, `terms_text`, `is_active`, `created_at`). Active agreements supersede prior agreements automatically.
- `referral_attributions`: durable partner-to-candidate attribution records (`matchmaker_id UUID`, `profile_id UUID`, `referral_source`, `attributed_by UUID`, `notes`, `created_at`). Deduplicated and protected against race conditions via unique constraint `uq_referral_partner_profile` and atomic server RPC `attribute_profile_referral`.
- `financial_transactions`: append-only partner clearinghouse sub-ledger entries (`transaction_type` ['payable', 'receivable', 'paid', 'received', 'reversal'], non-negative integer `amount_pkr`, `currency = 'PKR'`, status ['pending', 'settled', 'reversed'], `reversal_of UUID`, `reversal_reason`, `effective_date`, `matchmaker_id`, `created_by`, `created_at`).
  - Single-reversal integrity enforced by partial unique index `uq_financial_transactions_reversal` on `(reversal_of) WHERE reversal_of IS NOT NULL`.
  - Reversals must be settled with non-null reversal_of via check constraint `chk_financial_tx_reversal_status`.
  - Executed atomically with row locking `FOR UPDATE` via server RPC `record_financial_reversal`.
  - Net partner balance formula: `Net Balance = Total Pending Receivable - Total Pending Payable` (positive = partner owes bureau; negative = bureau owes partner).

### Operations
- `follow_ups`: profile/match context, due date, type, priority, status, assigned user, minimal notes and completion timestamps.
- `audit_events`: actor, action code, target type/ID, timestamp, request/correlation ID, outcome and safe metadata. Do not log full profiles, photos, credentials, tokens, phone numbers or disclosure contents.
- Optional `duplicate_review_candidates`: possible duplicate pair, reason and resolution status; matching candidates is a human-review aid, not automatic merging.

### Migration Batches and Staged Records (T-038 / Migration 00011)
- `migration_batches`: durable batch intake tracking (`id UUID`, `source_type` ['whatsapp_chat', 'csv', 'manual_batch', 'other'], `batch_reference`, `status` ['staged', 'validating', 'approved_by_owner', 'importing', 'completed', 'rolled_back', 'failed'], `total_records`, `imported_records`, `quarantined_records`, `created_by UUID`, `owner_approved_by UUID`, `owner_approved_at TIMESTAMPTZ`, `reconciled_at TIMESTAMPTZ`, `rolled_back_at TIMESTAMPTZ`, `rollback_reason TEXT`, `created_at`, `updated_at`).
  - Stored persistently in PostgreSQL via `IMigrationRepository` (PostgREST in backend mode, memory store in demo mode; remediates P1-39).
- `migration_staged_records`: individual candidate records staged for review (`id UUID`, `batch_id UUID`, `record_index`, `external_id`, `raw_content TEXT NULL`, `raw_content_hash VARCHAR(64)`, `is_raw_purged BOOLEAN`, `extracted_fields JSONB`, `validation_errors JSONB`, `resolution_action` ['create_new', 'merge_update', 'quarantine', 'skip'], `status` ['staged', 'validated', 'quarantined', 'imported', 'skipped', 'rolled_back'], `imported_profile_id UUID`, `created_at`, `updated_at`).
  - Nullable `raw_content` with cryptographic `raw_content_hash` enables sensitive chat minimization without losing provenance (P1-47).
  - Status includes `rolled_back` for durable reversal tracking (P1-46).
- **Server RPCs (`SECURITY DEFINER`):**
  - `import_migration_batch(p_batch_id, p_actor_id)`: Atomic server-side batch import with row locking `FOR UPDATE`, affirmative owner approval gate (`approved_by_owner`), profile deduplication / conflict merge updates, mandatory Pakistani invariant checks, and minimal audit trail (P1-40, P1-41, P1-42).
  - `rollback_migration_batch(p_batch_id, p_reason, p_actor_id)`: Durable batch rollback restricting imported profiles, marking staged records `rolled_back`, and recording audit event (P1-46).
  - `purge_staged_raw_content(p_batch_id, p_actor_id)`: Data minimization RPC setting `raw_content = NULL` and `is_raw_purged = TRUE` while retaining cryptographic SHA-256 hash (P1-47).


## 2.3 Profile field mapping from the current UI

The existing `ProfileRecord` shape includes:
- Identity: fullName, displayName, gender, age, optional dob, height, maritalStatus.
- Personal attributes: religion, aqeedah, caste/subCaste.
- Education/work: education, educationField, occupation, jobTitle, companyOrSector, monthlyIncomePKR.
- Location: hometown, currentCity, residenceArea.
- Family: father/mother status and occupation, siblings, familyBackgroundNotes.
- Property: ownership/type/area/value/city/locality/householdArrangement.
- Preferences: age bounds, height, marital status, religion/aqeedah/caste, education, occupations, cities, property/family arrangement, lifestyle, relocation, work-after-marriage, criteria classifications.
- Operational: status, source, assignedMatchmakerId, contact person/phone/email, preferred contact method, createdAt/updatedAt, internalNotes.
- Current UI has a single `photoUrl` and boolean `photoPermissionGranted`; production storage and consent must be normalized into separate records.

Do not blindly copy every field into one table. In particular, contact information, internal notes, photographs, sensitive family details, and fields intended for sharing need different access boundaries. Some current UI fields may be changed through a reviewed schema mapping; document the mapping and preserve data semantics.

## 2.4 Enums and controlled values

Use PostgreSQL enums or checked lookup tables where the vocabulary is stable. Candidate vocabularies from the frontend include:
- Profile status: `pending_review`, `approved`, `active`, `introduction_authorized`, `inactive`, `restricted`.
- Source: `direct_web`, `walk_in`, `external_matchmaker`, `phone_referral`.
- Marital status: `never_married`, `divorced`, `widowed`, `khula`.
- Preference importance: `mandatory`, `preferred`, `acceptable_range`, `unknown`, `not_disclosed`.
- Match status from UI: `suggested`, `approved_by_nadeem`, `shared_with_parties`, `accepted_by_customer`, `rejected`, `deferred`.

These are existing UI values, not final approved taxonomies. Confirm state transitions and terminology before freezing migrations. Do not invent new states ad hoc in code.

## 2.5 Data integrity and indexing

Required integrity:
- Unique internal profile reference.
- Foreign keys for all profile, user, matchmaker, photo, match and financial relationships.
- Check age/range/amount constraints where appropriate.
- Prevent a match pair from being duplicated in the same direction; decide whether pair order should be normalized.
- Prevent invalid transitions through trusted functions and/or constraints.
- Use idempotency keys for operations that may be retried.
- Keep immutable decision/financial/audit history.

Likely indexes to validate with query plans:
- Profile status and created_at.
- Searchable structured fields used together in common filters.
- Current city/location, age, marital status and source.
- Foreign keys for siblings, preferences, photos, matches, follow-ups and ledger.
- Match pair + status + created_at.
- Financial party + effective date.
- Share token hash and expiry/status.
- Audit target + timestamp.

### 2.5.1 Search Indexes & Keyset Pagination (Migration 00012 / T-039)
To support 100,000+ candidates without full table scans or unbounded memory loading (OPS-05, P1-19):
- `idx_profiles_search_composite`: `(gender, status, religion, aqeedah, marital_status, age)` — composite index for demographic matching and filtered search.
- `idx_profiles_city_caste`: `(current_city, caste)` — bitmap index scan for localized searches.
- `idx_profiles_status_created`: `(status, created_at DESC, id)` — directory pagination and status grouping.
- `idx_profiles_keyset_pagination`: `(created_at DESC, id)` — keyset/cursor pagination with zero offset drift.
- `idx_profiles_location_gender_age`: `(current_city, gender, age)` — location-based age demographic bounds.
- Atomic server RPC `search_profiles_paginated`:
  - Parameterized search filtering with hard page ceiling (`LEAST(p_limit, 100)`).
  - Emits `{ items, total_count, limit, offset, has_more, next_cursor }`.
  - Restricted strictly to active authorized staff (`matchmaker`, `admin`, `service_role`) under Migration 00013 (`GMB-SEC-01`); customers and anonymous callers fail closed (`42501`) and use recipient-scoped `get_customer_recommendations` instead.


Do not add every possible index without measuring write/storage cost. Test representative queries against at least 100,000 synthetic profiles.

## 2.6 Seed data and migrations

- Migrations are the source of truth. Never require manual dashboard edits for reproducible schema setup.
- Use synthetic, clearly labelled seed data only in development/test.
- Never copy production profile data into development.
- A migration must include safe constraints, relevant RLS/grants, indexes and a test or verification note.
- Destructive migrations require an explicit migration/recovery plan and owner approval.
