# NEXT PHASE — GULISTAN MARRIAGE BUREAU

The production Supabase database has 12 migration files, but the latest read-only verification confirms that only migrations 00001–00006 have been applied. Migrations 00007–00012 remain pending.

### Instructions

1. Inspect all six pending migrations against the actual production database schema.
2. Check dependencies, existing tables, RLS policies, triggers, functions and Supabase Storage compatibility.
3. Confirm that applying migrations 00007–00012 will not damage existing production data.
4. Run the existing migration deployment runner after validation.
5. Verify all 12 migration checksums and confirm the production migration history.
6. Do not modify previously applied migration files.
7. Preserve the existing production project. Do not create another Supabase project.

### After database deployment

Begin a comprehensive application integration audit against the original SRS and Project Bible.

Prioritize:

- Real Supabase authentication.
- Persistent profile CRUD.
- Private photo storage.
- Server-side authorization and RLS.
- Consent and privacy workflows.
- Real database security tests.
- Matching and Nadeem's approval workflow.
- Customer portal.
- External matchmaker management.
- Finance and CRM.

For every feature, report:

- Implemented and verified.
- Partially implemented.
- Missing.
- Defective.
- Not independently verified.

Do not replace real functionality with mock implementations.

Do not declare production readiness merely because automated tests pass.

Work in small, verifiable stages. Preserve all existing customer data and approved business requirements.