# Gulistan Marriage Bureau — Backend Workspace

This workspace houses the backend implementation, database migrations, security policies, verification scripts, automated tests, and configuration templates for the Gulistan Marriage Bureau platform.

The existing frontend application resides in `frontend/` and remains preserved. Start with the [Documentation Bible](docs/README.md), then the [current source audit and remediation programme](docs/refactor/README.md). The only reusable Antigravity prompt is the repository-root `agent-prompt.md`.

---

## 1. Quick Start & Setup Commands

All commands are reproducible from a clean checkout without requiring external cloud accounts or Docker.

### Prerequisites
* **Node.js:** v18.0.0 or higher (v20+ recommended; v24 supported)
* **npm:** v9.0.0 or higher

### Environment Configuration
1. Copy the example configuration template:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Inspect `backend/.env`. In development, defaults and placeholder variables allow offline validation.
3. **Security Policy:** Never commit `.env` or paste secrets into code. `.env` is ignored by Git.

### Run Automated Backend Tests
Run the native Node.js test suite:
```bash
npm --prefix backend test
```
Or from within the `backend/` directory:
```bash
cd backend
npm test
```

### Validate Database Migrations
Validate SQL migration file naming, sequence ordering, duplicate versions, transaction boundaries, and SQL safety:
```bash
npm --prefix backend run migrate:validate
```

### Inspect Migration Status (Read-Only)
View all registered migrations and their sequence (read-only against `DATABASE_URL` if set; never creates DB objects):
```bash
npm --prefix backend run migrate:status
```

### Migration Deployment Runner
Run directly from the repository root (requires `DATABASE_URL` or `SUPABASE_DB_URL` for `--verify-only` and `--live`):
```bash
# Dry-run plan and static validation (no database connection):
npm --prefix backend run deploy:migrations:dry-run

# Read-only verification against live database (fails if schema_migrations is absent or checksums mismatch/missing):
npm --prefix backend run deploy:migrations:verify

# Live transactional deployment (explicit --live required; atomic DDL + immutable ON CONFLICT DO NOTHING history):
npm --prefix backend run deploy:migrations:live
```

---

## 2. Directory Structure

```text
backend/
├── .env.example               # Safe environment template with non-sensitive placeholders
├── AGENT_TASK_QUEUE.md        # Persistent AI agent task execution queue
├── README.md                  # This document
├── package.json               # Backend npm package manifest and script runners
├── docker/
│   ├── README.md              # Optional Docker instructions
│   └── docker-compose.yml     # Optional local PostgreSQL 16 container for testing
├── docs/                      # Engineering Documentation Bible (01 to 11)
│   ├── README.md              # Documentation index and reading order
│   ├── 01-system-architecture.md
│   ├── ...
│   ├── 09-open-decisions.md   # Architectural Decision Records (ADRs) & closed decisions
│   ├── 10-frontend-domain-inventory.md
│   └── 11-owner-decision-sheet.md
├── migrations/                # Authoritative SQL schema migrations
│   └── README.md              # Migration guidelines, naming conventions & safety rules
├── scripts/                   # Verification, benchmark, and deployment utilities
│   ├── capacity-benchmark.js  # Synthetic capacity and query-plan benchmark
│   ├── deploy-migrations.js   # Atomic transactional migration runner and read-only verifier
│   ├── migration-status.js    # Strictly read-only migration status inspector
│   ├── restore-drill.js       # Data structure recovery simulation & CLI backup script generator
│   ├── smoke-test.js          # Staging smoke-test & negative privacy harness
│   └── validate-migrations.js # Validates filenames, ordering, duplicates, tx boundaries, and SQL safety
└── tests/                     # Automated backend verification tests
    ├── deploy_migrations.test.js # Transactional runner, read-only verify, immutable history & safety tests
    └── tooling.test.js           # Validates environment security, manifest & migration scripts
```

---

## 3. Approved Architecture Baselines (DECIDED)

The following architectural choices were approved via owner directive on 2026-10-24:
* **ADR-002 & OPEN-013 (Provider & Budget):** Supabase PostgreSQL, Auth, private Storage, and Edge Functions. Free tier during development ($0/mo); upgrade to Pro ($25/mo) at launch for point-in-time recovery and candidate photo storage.
* **OPEN-001 (Authentication):** Hybrid Model (Option D). High-entropy Email + Password for staff (Nadeem, Admin); secure Magic Links or WhatsApp verified links for candidate/family views.
* **OPEN-002 (Staff Scope):** Single Lead Matchmaker (Option A). Mr. Rao Nadeem Iqbal has full operational oversight; Administrator role provides system governance.
* **Customer Access (current owner clarification):** Both assisted and self-service paths are required. Self-service must remain controlled, verified and subject to Nadeem's review; the older concierge-only statement is superseded.
* **OPEN-004 (Consent Proof):** Representative Legal Certification Checkbox (Option A). Registration form captures submitter relation with explicit confirmation of candidate consent.
* **OPEN-014 (Data Region):** Middle East (`me-central-1`) or Singapore (`ap-southeast-1`) (Option A). Low latency (40–70 ms) to Pakistan with SOC 2 compliance.

---

## 4. Optional Docker Workflow

Docker is **strictly optional** (per ADR-003). It is not required for everyday development or automated tests.

If you wish to test migrations against an isolated local PostgreSQL 16 instance:
```bash
# Start local PostgreSQL:
docker compose -f backend/docker/docker-compose.yml up -d

# Stop local PostgreSQL:
docker compose -f backend/docker/docker-compose.yml down
```
See [`backend/docker/README.md`](docker/README.md) for full connection parameters.

---

## 5. Security & Secret Protection Rules

1. **Zero Real Secrets in Git:** All committed `.env.example` files contain descriptive names and non-secret placeholders only.
2. **Server-Only Variables:** `SUPABASE_SERVICE_ROLE_KEY` and direct database connection strings must NEVER be prefixed with `VITE_` or exposed to browser clients.
3. **Private Buckets:** Candidate photographs must reside in private buckets accessed solely through short-lived, signed URLs issued by trusted backend logic.
