# Public Production Launch — Final Acceptance Checklist

**Document ID:** GMB-REF-010  
**Created:** 2026-12-06  
**Status:** NOT YET APPROVED FOR PRODUCTION  
**Final authority:** Rao Nadeem Iqbal, Product Owner

## 1. Public does not mean public candidate data

The public website may expose approved marketing pages and controlled self-service intake. Candidate records, contact details, photos, family details, CRM, matching internals, audit and finance remain private. Anonymous users must never enumerate or search the active registry.

## 2. Required evidence checklist

### Product and workflows
- [ ] Assisted intake works against production backend.
- [ ] Self-service intake creates only pending-review records and cannot self-approve.
- [ ] Staff review, correction, verification and lifecycle transitions persist and audit.
- [ ] Matching is deterministic without AI and records algorithm/config version.
- [ ] Nadeem approval is persisted and required for every introduction.
- [ ] Disclosure is recipient-, purpose-, consent- and field-specific.
- [ ] Consent withdrawal/revocation is effective and photos are inaccessible.
- [ ] Follow-ups, external matchmaker attribution and partner-specific finance persist.
- [ ] No demo/mock records or simulated auth are exposed in production.

### Security and privacy
- [ ] Live anon/customer A/customer B/matchmaker/admin/suspended-account negative tests pass.
- [ ] RLS, grants, RPC execute permissions, Storage policies and signed-link expiry/revocation are verified.
- [ ] No secrets in source, browser bundles, logs, CI artifacts or public repository.
- [ ] Rate limiting, abuse protection, headers, CORS and Auth redirects are configured.
- [ ] Privacy/consent/legal documents have qualified review and owner approval.
- [ ] Retention, deletion and post-restore privacy safeguards are verified.

### Scale and recovery
- [ ] 100,000+ active synthetic profiles loaded into isolated PostgreSQL and actual queries benchmarked.
- [ ] Query plans/indexes and p50/p95/p99/concurrency evidence recorded.
- [ ] Actual isolated database backup/restore completed and verified.
- [ ] Private-media backup/restore completed and withdrawn-consent media remains inaccessible.
- [ ] RPO/RTO are measured, not assumed.

### Operations and usability
- [ ] CI is green for exact release commit.
- [ ] Monitoring and alert delivery tested.
- [ ] Incident and rollback runbooks are usable and assigned.
- [ ] Real Android acceptance completed.
- [ ] Urdu RTL and English LTR acceptance completed.
- [ ] Accessibility and critical browser flows pass.
- [ ] Legacy migration pilot is reconciled and consented, or launch explicitly excludes legacy customer data until migration is approved.

### Production deployment
- [ ] Production Supabase project and approved region/plan verified.
- [ ] Production Auth email delivery, redirect URLs and recovery configured.
- [ ] Production hosting/domain/HTTPS verified.
- [ ] Secrets installed via approved secret manager and never printed.
- [ ] Pre-deployment backup verified.
- [ ] Migration checksums and migration history verified.
- [ ] Deployment commit SHA recorded.
- [ ] Production smoke/security tests pass using synthetic test identities.
- [ ] Rollback path tested/documented.
- [ ] Public URL confirmed; private surfaces remain protected.

## 3. Final go-live record

Complete only after reviewing evidence:
- Release commit SHA:
- Production URL:
- Production project/region (non-secret identifiers only):
- Migration head/checksum evidence:
- CI run URL:
- Security audit report:
- Capacity report:
- Restore drill report:
- Android/RTL acceptance report:
- Legal/privacy approval reference:
- Owner go-live decision/date:

No agent may check the final owner go-live decision on the owner's behalf.
