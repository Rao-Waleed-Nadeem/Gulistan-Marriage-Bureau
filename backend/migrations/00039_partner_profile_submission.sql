-- ==============================================================================
-- Migration: 00039_partner_profile_submission.sql
-- Task: EMM-020 (GMB-EMM Phase 2 — Partner Profile Submission API)
-- Requirements: BR-03, BR-04, GMB-EMM-04 §1-2, GMB-EMM-07
-- Description:
--   Adds immutable internal partner provenance columns (source_partner_id,
--   submitted_by_partner_user_id) and immutability trigger on public.profiles,
--   plus the capability-gated submit_partner_profile RPC.
--   Enforces pending_review initial status, zero fabricated defaults, explicit
--   collection consent certification, and zero implicit discovery/share consent.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Immutable Partner Provenance Columns on public.profiles
-- ------------------------------------------------------------------------------

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS source_partner_id UUID NULL
        REFERENCES public.external_matchmakers(id) ON DELETE RESTRICT;

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS submitted_by_partner_user_id UUID NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_source_partner_status
    ON public.profiles (source_partner_id, status)
    WHERE source_partner_id IS NOT NULL;

-- Protect original provenance from being overwritten or cleared on UPDATE
CREATE OR REPLACE FUNCTION public.guard_profile_source_partner_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF OLD.source_partner_id IS NOT NULL
       AND NEW.source_partner_id IS DISTINCT FROM OLD.source_partner_id THEN
        RAISE EXCEPTION 'IMMUTABLE_PROVENANCE: Original source_partner_id cannot be modified or cleared.'
            USING ERRCODE = '42501';
    END IF;

    IF OLD.submitted_by_partner_user_id IS NOT NULL
       AND NEW.submitted_by_partner_user_id IS DISTINCT FROM OLD.submitted_by_partner_user_id THEN
        RAISE EXCEPTION 'IMMUTABLE_PROVENANCE: Original submitted_by_partner_user_id cannot be modified or cleared.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_source_partner_immutable ON public.profiles;
CREATE TRIGGER trg_guard_profile_source_partner_immutable
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_profile_source_partner_immutable();

-- ------------------------------------------------------------------------------
-- 2. Capability-Gated Partner Profile Submission RPC
-- ------------------------------------------------------------------------------
-- Caller NEVER supplies source_partner_id, status, source, assigned_matchmaker_id,
-- internal_notes, or photo_permission_granted. All are derived server-side.
-- Does NOT grant partner_discovery or third_party_share consent automatically.

CREATE OR REPLACE FUNCTION public.submit_partner_profile(
    p_profile JSONB,
    p_collection_consent_certified BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_full_name TEXT;
    v_display_name TEXT;
    v_gender TEXT;
    v_age INT;
    v_height_inches INT;
    v_height_display TEXT;
    v_marital_status TEXT;
    v_religion TEXT;
    v_aqeedah TEXT;
    v_caste TEXT;
    v_sub_caste TEXT;
    v_education_level TEXT;
    v_education_field TEXT;
    v_occupation TEXT;
    v_job_title TEXT;
    v_company TEXT;
    v_income NUMERIC(12, 2);
    v_hometown TEXT;
    v_current_city TEXT;
    v_residence_area TEXT;
    v_contact_person TEXT;
    v_contact_phone TEXT;
    v_contact_email TEXT;
    v_ref_code VARCHAR(20);
    v_inserted_id UUID;
    v_created_at TIMESTAMPTZ;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to submit a partner profile.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_uid) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_partner_has_capability('submit_profiles') THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active partner with submit_profiles capability is required.'
            USING ERRCODE = '42501';
    END IF;

    v_partner_id := public.auth_external_matchmaker_id();
    IF v_partner_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: No active external partner link found.'
            USING ERRCODE = '42501';
    END IF;

    IF COALESCE(p_collection_consent_certified, FALSE) IS NOT TRUE THEN
        RAISE EXCEPTION 'CONSENT_REQUIRED: Explicit candidate collection/storage consent certification is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_profile IS NULL OR jsonb_typeof(p_profile) <> 'object' THEN
        RAISE EXCEPTION 'INVALID_INPUT: Profile payload must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    v_full_name := btrim(COALESCE(p_profile->>'full_name', ''));
    v_display_name := NULLIF(btrim(COALESCE(p_profile->>'display_name', '')), '');
    v_gender := lower(btrim(COALESCE(p_profile->>'gender', '')));
    v_marital_status := lower(btrim(COALESCE(p_profile->>'marital_status', '')));
    v_religion := btrim(COALESCE(p_profile->>'religion', ''));
    v_aqeedah := btrim(COALESCE(p_profile->>'aqeedah', ''));
    v_caste := btrim(COALESCE(p_profile->>'caste', ''));
    v_sub_caste := NULLIF(btrim(COALESCE(p_profile->>'sub_caste', '')), '');
    v_education_level := btrim(COALESCE(p_profile->>'education_level', ''));
    v_education_field := btrim(COALESCE(p_profile->>'education_field', ''));
    v_occupation := btrim(COALESCE(p_profile->>'occupation', ''));
    v_job_title := btrim(COALESCE(p_profile->>'job_title', ''));
    v_company := NULLIF(btrim(COALESCE(p_profile->>'company_or_sector', '')), '');
    v_hometown := btrim(COALESCE(p_profile->>'hometown', ''));
    v_current_city := btrim(COALESCE(p_profile->>'current_city', ''));
    v_residence_area := btrim(COALESCE(p_profile->>'residence_area', ''));
    v_contact_person := btrim(COALESCE(p_profile->>'contact_person', ''));
    v_contact_phone := btrim(COALESCE(p_profile->>'contact_phone', ''));
    v_contact_email := NULLIF(btrim(COALESCE(p_profile->>'contact_email', '')), '');

    BEGIN
        v_age := (p_profile->>'age')::INT;
        v_height_inches := (p_profile->>'height_inches')::INT;
        v_income := NULLIF(btrim(COALESCE(p_profile->>'monthly_income_pkr', '')), '')::NUMERIC(12, 2);
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'INVALID_INPUT: age, height_inches, and monthly_income_pkr must be valid numbers.'
            USING ERRCODE = '22023';
    END;

    -- Required-field checks (zero fabricated defaults)
    IF v_full_name = '' OR v_gender NOT IN ('male', 'female')
       OR v_age IS NULL OR v_age < 18 OR v_age > 100
       OR v_height_inches IS NULL OR v_height_inches < 48 OR v_height_inches > 96
       OR v_marital_status NOT IN ('never_married', 'divorced', 'widowed', 'khula')
       OR v_religion = '' OR v_aqeedah = '' OR v_caste = ''
       OR v_education_level = '' OR v_education_field = ''
       OR v_occupation = '' OR v_job_title = ''
       OR v_hometown = '' OR v_current_city = '' OR v_residence_area = ''
       OR v_contact_person = '' OR v_contact_phone = '' THEN
        RAISE EXCEPTION 'INVALID_INPUT: Required candidate profile fields are missing or out of bounds.'
            USING ERRCODE = '22023';
    END IF;

    IF v_income IS NOT NULL AND v_income < 0 THEN
        RAISE EXCEPTION 'INVALID_INPUT: monthly_income_pkr cannot be negative.'
            USING ERRCODE = '22023';
    END IF;

    v_height_display := COALESCE(
        NULLIF(btrim(COALESCE(p_profile->>'height_display', '')), ''),
        format('%s''%s"', (v_height_inches / 12), (v_height_inches % 12))
    );

    v_ref_code := 'GLS-P-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    -- Force safe initial state & immutable partner provenance server-side
    INSERT INTO public.profiles (
        reference_code,
        full_name,
        display_name,
        gender,
        age,
        height_inches,
        height_display,
        marital_status,
        religion,
        aqeedah,
        caste,
        sub_caste,
        education_level,
        education_field,
        occupation,
        job_title,
        company_or_sector,
        monthly_income_pkr,
        hometown,
        current_city,
        residence_area,
        status,
        source,
        source_partner_id,
        submitted_by_partner_user_id,
        assigned_matchmaker_id,
        contact_person,
        contact_phone,
        contact_email,
        photo_permission_granted,
        representative_consent_certified,
        internal_notes,
        created_by
    ) VALUES (
        v_ref_code,
        v_full_name,
        COALESCE(v_display_name, v_full_name),
        v_gender,
        v_age,
        v_height_inches,
        v_height_display,
        v_marital_status,
        v_religion,
        v_aqeedah,
        v_caste,
        v_sub_caste,
        v_education_level,
        v_education_field,
        v_occupation,
        v_job_title,
        v_company,
        v_income,
        v_hometown,
        v_current_city,
        v_residence_area,
        'pending_review',
        'external_matchmaker',
        v_partner_id,
        v_uid,
        NULL,
        v_contact_person,
        v_contact_phone,
        v_contact_email,
        FALSE,
        TRUE,
        NULL,
        v_uid
    )
    RETURNING id, created_at INTO v_inserted_id, v_created_at;

    -- Record collection/intake consent ONLY (never implies discovery/disclosure consent)
    INSERT INTO public.candidate_consents (
        profile_id,
        consent_type,
        granted,
        granted_by,
        method
    ) VALUES (
        v_inserted_id,
        'profile_intake',
        TRUE,
        v_uid,
        'external_partner_certified'
    );

    -- Record referral attribution idempotently
    INSERT INTO public.referral_attributions (
        matchmaker_id,
        profile_id,
        referral_source,
        attributed_by
    ) VALUES (
        v_partner_id,
        v_inserted_id,
        'external_partner',
        v_uid
    )
    ON CONFLICT (matchmaker_id, profile_id) DO NOTHING;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_PARTNER_PROFILE_SUBMITTED',
        'profile:' || v_ref_code,
        'status=pending_review; source=external_matchmaker'
    );

    RETURN jsonb_build_object(
        'id', v_inserted_id,
        'reference_code', v_ref_code,
        'status', 'pending_review',
        'source_partner_id', v_partner_id,
        'created_at', v_created_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_partner_profile(JSONB, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_partner_profile(JSONB, BOOLEAN) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
