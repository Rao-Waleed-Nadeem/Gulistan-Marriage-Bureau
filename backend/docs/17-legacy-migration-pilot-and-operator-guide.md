# 17. Legacy WhatsApp & Phone-Gallery Migration Pilot & Operator Guide (`T-052`)

**Status:** SYNTHETIC PIPELINE VERIFIED — REAL CUSTOMER BATCH GATED ON OWNER PROVISIONING & CONSENT  
**Date:** 2026-12-06  
**Task:** `T-052` (Execute a consented staged legacy-data migration pilot)  

---

## 1. Live Staging Synthetic Pilot Verification (`backend/tests/t052_migration_pilot.test.js`)

Executed against live staging PostgreSQL + Auth + PostgREST (`SYN-MIG-*` synthetic fixtures, zero real PII, guaranteed `finally` cleanup):
- **Role & Approval Gates:** Verified `customer` is denied `migration_batches` inserts, `import_migration_batch`, and `rollback_migration_batch`. Verified `import_migration_batch` fails with `MIGRATION_BLOCKED` before `owner_approved_by` / `status = 'approved_by_owner'`.
- **Quarantine & Non-Guessing:** Staged `3` synthetic rows (`1` approved with provenance + consent, `1` `quarantined` missing mandatory fields, `1` `rejected` unconsented). Atomic import wrote **only** the `1` approved profile; quarantined and rejected rows were never guessed or imported.
- **Reconciliation Conservation:** Verified `total (3) = imported (1) + quarantined (1) + rejected (1)`.
- **Atomic Rollback:** `rollback_migration_batch` restricted/deactivated the imported profile (`status = 'restricted'`) and transitioned the batch to `rolled_back`.

---

## 2. Safe Operator Guide for Real WhatsApp & Phone-Gallery Batches

1. **Private Transfer Only (`09-MANUAL-OWNER-ACTIONS.md` §4):** Export WhatsApp chats and phone-gallery photos only on the secured bureau workstation. **Never** paste raw exports, phone numbers, names, or photos into GitHub, prompts, AI chats, or public tickets.
2. **Batch-Specific Consent & Provenance:** Record explicit `source_provenance` and human-verified `consent_verification` for every candidate before staging. Unconsented items must be marked `rejected`.
3. **Dry-Run & Quarantine Review:** Run dry-run parsing and deduplication first. Any uncertain duplicate, ambiguous family relationship, unmapped photo, or missing demographic fact must be `quarantined` for Nadeem's manual review — never guessed.
4. **Owner Approval & Reconciliation:** Nadeem reviews `total = imported + quarantined + rejected` and signs off `approved_by_owner` before `import_migration_batch` executes.
5. **Rollback & Original Retention Policy:** Keep source exports intact until reconciliation and rollback verification pass; handle originals strictly per the owner-approved legal retention policy.

---

## 3. Owner Blocker for Live Real-Data Batch

Real legacy customer data import remains **owner-gated** until Nadeem selects a consented batch, transfers it privately, reviews quarantined items, and signs off batch go/no-go (`09-MANUAL-OWNER-ACTIONS.md` §4).
