-- ==============================================================================
-- Migration: 00033_external_matchmaker_applications.sql
-- Task: EMM-010 (GMB-EMM Phase 1 — Application Data Model & Validation)
-- Requirements: BR-01, BR-10, GMB-EMM-03, GMB-EMM-07
-- Description:
--   Adds the external partner application table and append-only lifecycle
--   event history table with strict default-deny RLS, explicit separation of
--   contact vs identity verification, duplicate flagging without merging, and
--   the validated submit_external_matchmaker_application RPC.
--   Does NOT open public signup, create auth accounts, assign roles, or grant
--   access to the existing staff `matchmaker` role.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. External Matchmaker Applications Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.external_matchmaker_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_code VARCHAR(32) NOT NULL,
    applicant_name VARCHAR(150) NOT NULL,
    agency_name VARCHAR(180) NOT NULL,
    phone VARCHAR(40) NOT NULL,
    phone_normalized VARCHAR(20) NOT NULL,
    email VARCHAR(255) NULL,
    city VARCHAR(100) NOT NULL,
    experience_summary TEXT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'submitted',
    verification_status VARCHAR(30) NOT NULL DEFAULT 'unverified',
    verification_method VARCHAR(60) NULL,
    verification_outcome VARCHAR(120) NULL,
    verified_at TIMESTAMPTZ NULL,
    verified_by UUID NULL,
    reviewer_id UUID NULL,
    reviewed_at TIMESTAMPTZ NULL,
    review_note_safe TEXT NULL,
    internal_review_note TEXT NULL,
    linked_matchmaker_id UUID NULL REFERENCES public.external_matchmakers(id) ON DELETE SET NULL,
    duplicate_flag BOOLEAN NOT NULL DEFAULT FALSE,
    duplicate_note TEXT NULL,
    submitted_by_user_id UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT uq_emm_applications_reference_code UNIQUE (reference_code),
    CONSTRAINT chk_emm_app_applicant_name CHECK (btrim(applicant_name) <> '' AND char_length(applicant_name) <= 150),
    CONSTRAINT chk_emm_app_agency_name CHECK (btrim(agency_name) <> '' AND char_length(agency_name) <= 180),
    CONSTRAINT chk_emm_app_phone CHECK (btrim(phone) <> '' AND char_length(phone) <= 40),
    CONSTRAINT chk_emm_app_phone_normalized CHECK (phone_normalized ~ '^[0-9]{7,15}$'),
    CONSTRAINT chk_emm_app_email CHECK (email IS NULL OR (btrim(email) <> '' AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
    CONSTRAINT chk_emm_app_city CHECK (btrim(city) <> '' AND char_length(city) <= 100),
    CONSTRAINT chk_emm_app_experience_len CHECK (experience_summary IS NULL OR char_length(experience_summary) <= 1000),
    CONSTRAINT chk_emm_app_review_note_safe_len CHECK (review_note_safe IS NULL OR char_length(review_note_safe) <= 500),
    CONSTRAINT chk_emm_app_status CHECK (status IN (
        'submitted',
        'under_review',
        'more_information_required',
        'approved_activation_pending',
        'active',
        'suspended',
        'rejected',
        'revoked',
        'expired'
    )),
    CONSTRAINT chk_emm_app_verification_status CHECK (verification_status IN (
        'unverified',
        'contact_verified',
        'identity_verified'
    ))
);

CREATE INDEX IF NOT EXISTS idx_emm_applications_status_created
    ON public.external_matchmaker_applications (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_emm_applications_phone_norm
    ON public.external_matchmaker_applications (phone_normalized);

CREATE INDEX IF NOT EXISTS idx_emm_applications_email_lower
    ON public.external_matchmaker_applications (lower(email))
    WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_emm_applications_duplicate_flag
    ON public.external_matchmaker_applications (created_at DESC)
    WHERE duplicate_flag = TRUE;

CREATE INDEX IF NOT EXISTS idx_emm_applications_submitted_by
    ON public.external_matchmaker_applications (submitted_by_user_id)
    WHERE submitted_by_user_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. Append-Only Application Lifecycle Event History
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.external_matchmaker_application_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES public.external_matchmaker_applications(id) ON DELETE CASCADE,
    event_type VARCHAR(60) NOT NULL,
    previous_status VARCHAR(40) NULL,
    new_status VARCHAR(40) NULL,
    actor_id UUID NULL,
    actor_role VARCHAR(40) NOT NULL,
    safe_note TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT chk_emm_app_event_type CHECK (btrim(event_type) <> '' AND char_length(event_type) <= 60),
    CONSTRAINT chk_emm_app_event_actor_role CHECK (btrim(actor_role) <> '' AND char_length(actor_role) <= 40),
    CONSTRAINT chk_emm_app_event_safe_note_len CHECK (safe_note IS NULL OR char_length(safe_note) <= 500)
);

CREATE INDEX IF NOT EXISTS idx_emm_app_events_app_created
    ON public.external_matchmaker_application_events (application_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 3. Default-Deny RLS & Least-Privilege Grants
-- ------------------------------------------------------------------------------

ALTER TABLE public.external_matchmaker_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_matchmaker_application_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.external_matchmaker_applications FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.external_matchmaker_application_events FROM PUBLIC, anon, authenticated;

-- Staff-only read access; writes occur strictly through trusted SECURITY DEFINER RPCs
GRANT SELECT ON TABLE public.external_matchmaker_applications TO authenticated;
GRANT SELECT ON TABLE public.external_matchmaker_application_events TO authenticated;

GRANT ALL ON TABLE public.external_matchmaker_applications TO service_role;
GRANT ALL ON TABLE public.external_matchmaker_application_events TO service_role;

DROP POLICY IF EXISTS emm_applications_staff_select ON public.external_matchmaker_applications;
CREATE POLICY emm_applications_staff_select
    ON public.external_matchmaker_applications
    FOR SELECT
    TO authenticated
    USING (public.auth_is_staff() AND public.auth_is_account_active(auth.uid()));

DROP POLICY IF EXISTS emm_app_events_staff_select ON public.external_matchmaker_application_events;
CREATE POLICY emm_app_events_staff_select
    ON public.external_matchmaker_application_events
    FOR SELECT
    TO authenticated
    USING (public.auth_is_staff() AND public.auth_is_account_active(auth.uid()));

-- ------------------------------------------------------------------------------
-- 4. Trusted Application Submission RPC
-- ------------------------------------------------------------------------------
-- Note: Execution is intentionally NOT granted to `anon` until the owner
-- approves a public rate-limited application intake policy (OPEN-EMM-06).
-- Callers cannot supply status, verification_status, role, reviewer_id, or
-- linked_matchmaker_id. Duplicate detection flags for Nadeem review without
-- merging records or leaking existence to the applicant.

CREATE OR REPLACE FUNCTION public.submit_external_matchmaker_application(
    p_applicant_name TEXT,
    p_agency_name TEXT,
    p_phone TEXT,
    p_city TEXT,
    p_email TEXT DEFAULT NULL,
    p_experience_summary TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_applicant_name TEXT;
    v_agency_name TEXT;
    v_phone TEXT;
    v_phone_norm TEXT;
    v_email TEXT;
    v_city TEXT;
    v_experience TEXT;
    v_ref_code VARCHAR(32);
    v_dup_app_count INT := 0;
    v_dup_partner_count INT := 0;
    v_is_duplicate BOOLEAN := FALSE;
    v_dup_note TEXT := NULL;
    v_inserted public.external_matchmaker_applications%ROWTYPE;
BEGIN
    v_caller_id := auth.uid();

    IF auth.role() <> 'service_role' THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to submit a partner application.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_applicant_name := btrim(COALESCE(p_applicant_name, ''));
    v_agency_name := btrim(COALESCE(p_agency_name, ''));
    v_phone := btrim(COALESCE(p_phone, ''));
    v_phone_norm := regexp_replace(v_phone, '[^0-9]', '', 'g');
    v_city := btrim(COALESCE(p_city, ''));
    v_email := NULLIF(btrim(COALESCE(p_email, '')), '');
    v_experience := NULLIF(btrim(COALESCE(p_experience_summary, '')), '');

    IF v_applicant_name = '' OR char_length(v_applicant_name) > 150 THEN
        RAISE EXCEPTION 'INVALID_INPUT: applicant_name is required and must be at most 150 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_agency_name = '' OR char_length(v_agency_name) > 180 THEN
        RAISE EXCEPTION 'INVALID_INPUT: agency_name is required and must be at most 180 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_phone = '' OR char_length(v_phone) > 40 OR v_phone_norm !~ '^[0-9]{7,15}$' THEN
        RAISE EXCEPTION 'INVALID_INPUT: A valid contact phone number (7-15 digits) is required.'
            USING ERRCODE = '22023';
    END IF;

    IF v_city = '' OR char_length(v_city) > 100 THEN
        RAISE EXCEPTION 'INVALID_INPUT: city is required and must be at most 100 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_email IS NOT NULL AND v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'INVALID_INPUT: email format is invalid.'
            USING ERRCODE = '22023';
    END IF;

    IF v_experience IS NOT NULL AND char_length(v_experience) > 1000 THEN
        RAISE EXCEPTION 'INVALID_INPUT: experience_summary must be at most 1000 characters.'
            USING ERRCODE = '22023';
    END IF;

    -- Flag potential duplicates internally without merging or leaking existing records
    SELECT COUNT(*)
    INTO v_dup_app_count
    FROM public.external_matchmaker_applications a
    WHERE a.status NOT IN ('rejected', 'expired')
      AND (
          a.phone_normalized = v_phone_norm
          OR (v_email IS NOT NULL AND a.email IS NOT NULL AND lower(a.email) = lower(v_email))
      );

    SELECT COUNT(*)
    INTO v_dup_partner_count
    FROM public.external_matchmakers m
    WHERE (
        regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g') = v_phone_norm
        OR (v_email IS NOT NULL AND m.email IS NOT NULL AND lower(m.email) = lower(v_email))
    );

    IF v_dup_app_count > 0 OR v_dup_partner_count > 0 THEN
        v_is_duplicate := TRUE;
        v_dup_note := format(
            'Flagged for staff review: %s matching open application(s), %s matching partner directory record(s).',
            v_dup_app_count,
            v_dup_partner_count
        );
    END IF;

    v_ref_code := 'APP-' || to_char(timezone('utc'::text, now()), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.external_matchmaker_applications (
        reference_code,
        applicant_name,
        agency_name,
        phone,
        phone_normalized,
        email,
        city,
        experience_summary,
        status,
        verification_status,
        duplicate_flag,
        duplicate_note,
        submitted_by_user_id
    ) VALUES (
        v_ref_code,
        v_applicant_name,
        v_agency_name,
        v_phone,
        v_phone_norm,
        v_email,
        v_city,
        v_experience,
        'submitted',
        'unverified',
        v_is_duplicate,
        v_dup_note,
        v_caller_id
    )
    RETURNING * INTO v_inserted;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'authenticated'
        )
    END;

    INSERT INTO public.external_matchmaker_application_events (
        application_id,
        event_type,
        previous_status,
        new_status,
        actor_id,
        actor_role,
        safe_note
    ) VALUES (
        v_inserted.id,
        'application_submitted',
        NULL,
        'submitted',
        v_caller_id,
        v_caller_role,
        'Application submitted for bureau review.'
    );

    -- Return only safe fields; never expose duplicate_flag or internal notes to applicant
    RETURN jsonb_build_object(
        'id', v_inserted.id,
        'reference_code', v_inserted.reference_code,
        'status', v_inserted.status,
        'verification_status', v_inserted.verification_status,
        'submitted_at', v_inserted.created_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_external_matchmaker_application(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_external_matchmaker_application(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
