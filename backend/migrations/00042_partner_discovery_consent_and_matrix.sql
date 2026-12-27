-- ==============================================================================
-- Migration: 00042_partner_discovery_consent_and_matrix.sql
-- Task: EMM-030 (GMB-EMM Phase 3 — Consent Purpose & Privacy Matrix)
-- Requirements: BR-05, BR-10, GMB-EMM-04 §4, Owner Decision 9.7 #3/#4
-- Description:
--   1. Extends candidate_consents.chk_consent_type with `partner_discovery`
--      (strictly distinct from `profile_intake` and `third_party_share`).
--   2. Adds query-time helper has_active_partner_discovery_consent(profile_id)
--      checking the latest consent event (withdrawal takes immediate effect).
--   3. Adds staff-only record_partner_discovery_consent() RPC using the real
--      candidate_consents schema columns.
--   4. Aligns submit_partner_profile() consent insert with real column names
--      from 00001/00005 (`is_granted`, `status`, `submitter_relationship`,
--      `submitter_name`, `certified_at`).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Extend candidate_consents Consent Type Constraint
-- ------------------------------------------------------------------------------

ALTER TABLE public.candidate_consents
    DROP CONSTRAINT IF EXISTS chk_consent_type;

ALTER TABLE public.candidate_consents
    ADD CONSTRAINT chk_consent_type CHECK (consent_type IN (
        'profile_intake',
        'photo_storage',
        'photo_disclosure',
        'third_party_share',
        'partner_discovery'
    ));

-- Fast lookup for latest consent state per (profile_id, consent_type)
CREATE INDEX IF NOT EXISTS idx_candidate_consents_profile_type_latest
    ON public.candidate_consents (profile_id, consent_type, certified_at DESC, id DESC);

-- ------------------------------------------------------------------------------
-- 2. Query-Time Consent Helper (Withdrawal Takes Immediate Effect)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.has_active_partner_discovery_consent(
    p_profile_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT COALESCE((
        SELECT (cc.is_granted = TRUE AND cc.status = 'granted')
        FROM public.candidate_consents cc
        WHERE cc.profile_id = p_profile_id
          AND cc.consent_type = 'partner_discovery'
        ORDER BY cc.certified_at DESC, cc.id DESC
        LIMIT 1
    ), FALSE);
$$;

REVOKE ALL ON FUNCTION public.has_active_partner_discovery_consent(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_active_partner_discovery_consent(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Staff-Only Record / Withdraw Partner Discovery Consent RPC
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_partner_discovery_consent(
    p_profile_id UUID,
    p_granted BOOLEAN,
    p_submitter_relationship TEXT,
    p_submitter_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_rel TEXT;
    v_name TEXT;
    v_status VARCHAR(20);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_ref_code VARCHAR(20);
    v_consent_id UUID;
BEGIN
    v_caller_id := auth.uid();

    IF auth.role() <> 'service_role' THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can record partner discovery consent.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_rel := lower(btrim(COALESCE(p_submitter_relationship, '')));
    v_name := btrim(COALESCE(p_submitter_name, ''));

    IF p_profile_id IS NULL OR p_granted IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: profile_id and granted flag are required.'
            USING ERRCODE = '22023';
    END IF;

    IF v_rel NOT IN ('self', 'father', 'mother', 'brother', 'sister', 'guardian', 'other') THEN
        RAISE EXCEPTION 'INVALID_INPUT: Invalid submitter_relationship %.', v_rel
            USING ERRCODE = '22023';
    END IF;

    IF v_name = '' OR char_length(v_name) > 255 THEN
        RAISE EXCEPTION 'INVALID_INPUT: submitter_name is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT reference_code
    INTO v_ref_code
    FROM public.profiles
    WHERE id = p_profile_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Profile not found.'
            USING ERRCODE = 'P0002';
    END IF;

    v_status := CASE WHEN p_granted THEN 'granted' ELSE 'withdrawn' END;

    INSERT INTO public.candidate_consents (
        profile_id,
        consent_type,
        is_granted,
        status,
        submitter_relationship,
        submitter_name,
        certified_at
    ) VALUES (
        p_profile_id,
        'partner_discovery',
        p_granted,
        v_status,
        v_rel,
        v_name,
        v_now
    )
    RETURNING id INTO v_consent_id;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_DISCOVERY_CONSENT_UPDATED',
        'profile:' || v_ref_code,
        format('consent_type=partner_discovery; status=%s', v_status)
    );

    RETURN jsonb_build_object(
        'id', v_consent_id,
        'profile_id', p_profile_id,
        'consent_type', 'partner_discovery',
        'is_granted', p_granted,
        'status', v_status,
        'certified_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.record_partner_discovery_consent(UUID, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_partner_discovery_consent(UUID, BOOLEAN, TEXT, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Fix submit_partner_profile candidate_consents Column Alignment (from 00039)
-- ------------------------------------------------------------------------------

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
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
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

    INSERT INTO public.profiles (
        reference_code, full_name, display_name, gender, age, height_inches, height_display,
        marital_status, religion, aqeedah, caste, sub_caste, education_level, education_field,
        occupation, job_title, company_or_sector, monthly_income_pkr, hometown, current_city,
        residence_area, status, source, source_partner_id, submitted_by_partner_user_id,
        assigned_matchmaker_id, contact_person, contact_phone, contact_email,
        photo_permission_granted, representative_consent_certified, internal_notes, created_by
    ) VALUES (
        v_ref_code, v_full_name, COALESCE(v_display_name, v_full_name), v_gender, v_age,
        v_height_inches, v_height_display, v_marital_status, v_religion, v_aqeedah, v_caste,
        v_sub_caste, v_education_level, v_education_field, v_occupation, v_job_title, v_company,
        v_income, v_hometown, v_current_city, v_residence_area, 'pending_review',
        'external_matchmaker', v_partner_id, v_uid, NULL, v_contact_person, v_contact_phone,
        v_contact_email, FALSE, TRUE, NULL, v_uid
    )
    RETURNING id, created_at INTO v_inserted_id, v_created_at;

    INSERT INTO public.candidate_consents (
        profile_id,
        consent_type,
        is_granted,
        status,
        submitter_relationship,
        submitter_name,
        certified_at
    ) VALUES (
        v_inserted_id,
        'profile_intake',
        TRUE,
        'granted',
        'other',
        v_contact_person,
        v_now
    );

    INSERT INTO public.referral_attributions (
        matchmaker_id, profile_id, referral_source, attributed_by
    ) VALUES (
        v_partner_id, v_inserted_id, 'external_partner', v_uid
    )
    ON CONFLICT (matchmaker_id, profile_id) DO NOTHING;

    INSERT INTO public.audit_events (
        actor_id, actor_role, action, target, details
    ) VALUES (
        v_uid, 'external_partner', 'EMM_PARTNER_PROFILE_SUBMITTED',
        'profile:' || v_ref_code, 'status=pending_review; source=external_matchmaker'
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
