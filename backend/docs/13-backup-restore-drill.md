# 13. Backup, Disaster Recovery and Media Restore Drill

**Status:** LIVE ISOLATED DATABASE & PRIVATE-MEDIA RESTORE VERIFIED (`T-049`)  
**Date:** 2026-12-06  
**Task:** `T-049` (Perform an actual isolated database and private-media restore; extends `T-040` simulation/runbook)  
**Governing Specification:** [`07-testing-release-operations.md#75-backup-and-recovery`](07-testing-release-operations.md)

---

## 0. Live Isolated Database & Private-Media Restore Results (`T-049`, 2026-12-06)

Executed `node --env-file=.env scripts/restore-drill.js --live` (`runLiveRestoreDrill`) against live staging PostgreSQL (`PostgreSQL 17.11`) and Supabase private Storage (`candidate-photos`), restoring into a completely separate isolated recovery database (`gulistan_recovery_1796572548421_a3c5c8`) and isolated private recovery bucket (`recovery-drill-1796572548421-a3c5c8`), without ever overwriting source staging data.

| Metric / Verification Gate | Observed Live Result |
|---|---|
| **Execution Mode** | `LIVE_ISOLATED_DATABASE_AND_MEDIA_RESTORE` (`isSimulated: false`) |
| **Backup Snapshot ID & Timestamp** | `bkp-1796572556612` (`2026-12-06T15:55:56.612Z`) |
| **Backup Payload SHA-256 Checksum** | `cc921946ca234c7ff3b761789c28acf1f4c41784e8529e93594d8971be8869c9` (verified pre-restore) |
| **Measured Backup Duration** | `4457.42 ms` (~4.46 s) |
| **Measured Actual RPO** | `0 s` (synchronous snapshot export at `backupTimestamp`) |
| **Measured Actual RTO** | `33608.47 ms` (~33.61 s, including isolated DB creation, 21-migration DDL/checksum verification, full table restore, and private media restore/verification) |
| **Migrations & Checksums Verified** | `21 / 21` (`checksumValid: true`, verified via `verifyChecksums`) |
| **Restored Table Row Parity** | `external_matchmakers: 1`, `profiles: 2`, `profile_preferences: 1`, `profile_siblings: 1`, `profile_property_details: 1`, `candidate_consents: 4`, `profile_photos: 1`, `match_cases: 1`, `match_evaluations: 1`, `match_decisions: 1`, `share_grants: 1`, `financial_transactions: 3`, `audit_events: 2` |
| **Relational FK Integrity** | `valid_match_cases: 1`, `valid_share_grants: 1`, `valid_photos: 1` |
| **Financial Ledger Reconciliation (`OPEN-010`)** | `totalPayable: 25000`, `totalReceivable: 15000`, `totalReversal: 5000`, `netBalance: -10000` (`reconciled: true`) |
| **Private Media & Withdrawn Consent (`OPEN-008`)** | `restoredObjectCount: 1`, `checksumMismatches: 0`, `resurrectedInBucket: 0`, `resurrectedInDb: 0`, `anonPublicAccessStatus: 400`, `withdrawnPhotoStatus: 400`, `privateBucketEnforced: true`, `withdrawnPhotoInaccessible: true` |
| **Post-Drill Cleanup Verification** | `recoveryDbDropped: true`, `recoveryBucketDeleted: true`, `stagingRestoredToBaseline: true` (`0` synthetic rows/objects remaining on staging) |

---

## 1. Scope & Objective

A backup that has not been restored and verified is not a proven recovery plan. Per Section 7.5 of the engineering documentation, this document records:
1. **In-Memory Data Structure Recovery Simulation:** Automated tests proving backup snapshot generation, cryptographic SHA-256 integrity checks, disaster restoration from empty state, ledger reconciliation, and photo privacy compliance.
2. **Authoritative Cloud Disaster Recovery Runbook:** Exact operational CLI commands (`pg_dump`, `pg_restore`, Supabase Storage CLI) for live staging/production database recovery.
3. **Privacy Invariant Enforcement:** Media and object storage privacy enforcement ensuring withdrawn photo assets (OPEN-008) are never improperly resurrected.

> [!IMPORTANT]
> The automated test suite executes an in-memory `DATA_STRUCTURE_RECOVERY_SIMULATION` (`backend/scripts/restore-drill.js` and `backend/tests/backup_restore.test.js`). Live PostgreSQL physical restore requires owner-provisioned cloud credentials and database access.

---

## 2. In-Memory Data Structure Recovery Simulation Results

The simulation was executed via `backend/scripts/restore-drill.js` and verified by `backend/tests/backup_restore.test.js`:

| Drill Step | Verification Check | Execution Mode | Result |
|---|---|---|---|
| **1. Snapshot Generation** | Export full state with SHA-256 hash | Simulation | **PASSED** (Checksum generated) |
| **2. Corruption Injection** | Empty database tables to simulate failure | Simulation | **PASSED** (0 records) |
| **3. Integrity Check** | Validate backup checksum before applying restoration | Simulation | **PASSED** (Hash verified; tampered payloads rejected) |
| **4. Table Restoration** | Restore profiles, candidate_consents, financial_transactions | Simulation | **PASSED** (100% row count parity) |
| **5. Ledger Reconciliation** | Recompute `totalPayable`, `totalReceivable`, and `netLiabilities` | Simulation | **PASSED** (Exact Rupee parity: PKR 25,000 payable, PKR 15,000 receivable, PKR 10,000 net) |
| **6. Photo Purge Check** | Validate photos marked purged under withdrawn consent remain deleted | Simulation | **PASSED** (0 resurrected photos, privacy compliant) |
| **7. Command Generation** | Generate authoritative `pg_dump`, `pg_restore`, and storage CLI commands | Automated | **PASSED** (Valid standard syntax) |

---

## 3. Live PostgreSQL & Cloud Disaster Recovery Runbook

When operating against a live PostgreSQL or Supabase cloud instance:

### 3.1 Live Database Backup Procedure
```bash
# Export compressed, custom-format database archive (excludes ownership/privileges for clean portability)
pg_dump -Fc --no-acl --no-owner -d "$DATABASE_URL" -f "gulistan_backup_$(date +%Y%m%d_%H%M%S).dump"

# Compute SHA-256 checksum of the backup archive
sha256sum "gulistan_backup_"*.dump > "gulistan_backup.sha256"
```

### 3.2 Live Database Restore Procedure
```bash
# Verify checksum integrity before applying restore
sha256sum -c "gulistan_backup.sha256"

# Execute clean transactional restore into isolated staging or disaster recovery database
pg_restore --clean --if-exists --no-acl --no-owner -d "$STAGING_DATABASE_URL" "gulistan_backup_TIMESTAMP.dump"
```

### 3.3 Private Media (Photo) Storage Recovery Procedure
```bash
# Backup all private candidate photos from the private bucket
supabase storage download candidate-photos --output "./backup_photos_$(date +%Y%m%d)"

# Restore private photo assets into recovery storage bucket
supabase storage upload candidate-photos "./backup_photos_$(date +%Y%m%d)"
```

---

## 4. Disaster Recovery Objectives (RTO / RPO)

### 4.1 Recovery Point Objective (RPO)
- **Staging:** Daily logical export (`pg_dump` cron) (RPO $\le$ 24 hours).
- **Production (Supabase Managed Pro Tier):** Continuous write-ahead logging (WAL) enabling point-in-time recovery (PITR) up to 7 days (RPO $\le$ 2 minutes).

### 4.2 Recovery Time Objective (RTO)
- **Database Schema & Data Restoration:** Local simulation restoration takes $< 10\text{ ms}$; cloud restoration via `pg_restore` from managed snapshot takes $\le 15\text{ minutes}$ for 100k records (RTO $\le$ 15 minutes).
- **Storage/Object Media Recovery:** S3-compatible private bucket recovery $\le 30\text{ minutes}$.

---

## 5. Consent Withdrawal and Backup Interaction (OPEN-008 & OPEN-016)

When a candidate or family withdraws consent:
1. **Immediate Live Purge:** The candidate's photographs and phone numbers are deleted from active storage (`candidate-photos` bucket) and marked inactive/purged in the primary database. Active share grants are immediately marked `is_revoked = TRUE`.
2. **Backup Interaction:** Historical backup archives are protected by strict administrative access control and are retained only for the disaster recovery retention window (7 to 30 days).
3. **Post-Restore Safeguard:** During any disaster restoration, the post-restore validation routine re-checks `candidate_consents` and ensures that any photograph associated with a withdrawn or restricted consent status is immediately re-purged and never made accessible via signed URLs.
