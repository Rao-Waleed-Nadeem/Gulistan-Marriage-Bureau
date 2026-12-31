-- ==============================================================================
-- Migration: 00058_partner_notifications_and_lifecycle.sql
-- Purpose: Refactoring requirements (refactoring.md):
--   1. Bidirectional notifications:
--      - submit_partner_profile() notifies all active staff users with a safe
--        in-app notification linking straight to Partner Approvals.
--      - archive_profile_secure() and delete_profile_secure() notify the
--        submitting external matchmaker when staff takes action.
--      - review_partner_profile() supports clean Active <-> Inactive toggles
--        from any relevant partner profile status and notifies the partner.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. submit_partner_profile(): notify active staff on every submission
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
    v_partner_name TEXT;
    v_partner_phone TEXT;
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
    v_staff_uid UUID;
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

    SELECT em.contact_person, em.phone
    INTO v_partner_name, v_partner_phone
    FROM public.external_matchmakers em
    WHERE em.id = v_partner_id
    LIMIT 1;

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
    v_job_title := COALESCE(NULLIF(btrim(COALESCE(p_profile->>'job_title', '')), ''), v_occupation);
    v_company := NULLIF(btrim(COALESCE(p_profile->>'company_or_sector', '')), '');
    v_hometown := btrim(COALESCE(p_profile->>'hometown', ''));
    v_current_city := btrim(COALESCE(p_profile->>'current_city', ''));
    v_residence_area := btrim(COALESCE(p_profile->>'residence_area', ''));
    v_contact_person := 'Via Partner ' || COALESCE(NULLIF(regexp_replace(btrim(COALESCE(v_partner_name, '')), '[^A-Za-z ]', '', 'g'), ''), 'External Matchmaker');
    v_contact_phone := COALESCE(NULLIF(btrim(v_partner_phone), ''), '+92 300 0000000');
    v_contact_email := NULL;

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
       OR v_occupation = ''
       OR v_hometown = '' OR v_current_city = '' OR v_residence_area = '' THEN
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
        profile_id, consent_type, is_granted, status, submitter_relationship, submitter_name, certified_at
    ) VALUES (
        v_inserted_id, 'profile_intake', TRUE, 'granted', 'other',
        COALESCE(NULLIF(btrim(v_partner_name), ''), 'External Matchmaker'), v_now
    );

    INSERT INTO public.referral_attributions (
        matchmaker_id, profile_id, referral_source, attributed_by
    ) VALUES (
        v_partner_id, v_inserted_id, 'external_partner', v_uid
    )
    ON CONFLICT (matchmaker_id, profile_id) DO NOTHING;

    INSERT INTO public.audit_events (
        actor_id, actor_role, action, target_type, target_id, details
    ) VALUES (
        v_uid, 'external_partner', 'EMM_PARTNER_PROFILE_SUBMITTED', 'profile', v_ref_code,
        'status=pending_review; source=external_matchmaker; contact=via_partner'
    );

    -- Notify all active staff users so Rao Nadeem Iqbal sees it immediately with a deep-link button
    FOR v_staff_uid IN
        SELECT DISTINCT ur.user_id
        FROM public.user_roles ur
        INNER JOIN public.user_profiles up ON up.id = ur.user_id
        WHERE ur.role IN ('matchmaker'::public.app_role, 'admin'::public.app_role)
          AND up.account_status = 'active'
    LOOP
        INSERT INTO public.notifications (
            recipient_user_id, event_type, safe_title, safe_body,
            resource_type, resource_id, idempotency_key
        ) VALUES (
            v_staff_uid,
            'partner_profile_submitted',
            'New partner profile for approval',
            format('%s submitted profile %s for your approval.', COALESCE(NULLIF(btrim(v_partner_name), ''), 'External Matchmaker'), v_ref_code),
            'emm_partner_profile',
            v_ref_code,
            format('emm-prof-sub-%s-%s', v_inserted_id::text, v_staff_uid::text)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END LOOP;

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

-- ------------------------------------------------------------------------------
-- 2. review_partner_profile(): allow Active <-> Inactive toggling cleanly
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.review_partner_profile(
    p_profile_id UUID,
    p_action TEXT,
    p_safe_note TEXT DEFAULT NULL,
    p_internal_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_action TEXT;
    v_safe_note TEXT;
    v_internal_note TEXT;
    v_profile public.profiles%ROWTYPE;
    v_new_status VARCHAR(40);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_updated public.profiles%ROWTYPE;
BEGIN
    v_caller_id := auth.uid();

    IF auth.role() <> 'service_role' THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501';
        END IF;
        IF NOT public.auth_is_account_active(v_caller_id) OR NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can review partner profiles.' USING ERRCODE = '42501';
        END IF;
    END IF;

    v_action := lower(btrim(COALESCE(p_action, '')));
    v_safe_note := NULLIF(btrim(COALESCE(p_safe_note, '')), '');
    v_internal_note := NULLIF(btrim(COALESCE(p_internal_note, '')), '');

    SELECT * INTO v_profile
    FROM public.profiles
    WHERE id = p_profile_id AND source_partner_id IS NOT NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Partner-submitted profile not found.' USING ERRCODE = 'P0002';
    END IF;

    CASE v_action
        WHEN 'approve' THEN
            IF v_profile.status <> 'pending_review' THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot approve profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'approved';
        WHEN 'activate' THEN
            IF v_profile.status NOT IN ('pending_review', 'approved', 'inactive', 'restricted') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot activate profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'active';
        WHEN 'reject' THEN
            IF v_profile.status NOT IN ('pending_review', 'approved', 'active') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot reject profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'restricted';
        WHEN 'deactivate' THEN
            IF v_profile.status NOT IN ('approved', 'active', 'pending_review', 'restricted') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot deactivate profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'inactive';
        WHEN 'return_to_review' THEN
            IF v_profile.status NOT IN ('approved', 'active', 'inactive', 'restricted') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot return_to_review from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'pending_review';
        ELSE
            RAISE EXCEPTION 'INVALID_INPUT: Unsupported review action %.', v_action USING ERRCODE = '22023';
    END CASE;

    UPDATE public.profiles
    SET status = v_new_status,
        internal_notes = COALESCE(v_internal_note, internal_notes),
        updated_at = v_now
    WHERE id = p_profile_id
    RETURNING * INTO v_updated;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_caller_id, v_caller_role, 'EMM_PARTNER_PROFILE_REVIEWED', 'profile', v_updated.reference_code,
        format('action=%s; from=%s; to=%s', v_action, v_profile.status, v_new_status)
    );

    IF v_profile.submitted_by_partner_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
            recipient_user_id, event_type, safe_title, safe_body,
            resource_type, resource_id, idempotency_key
        ) VALUES (
            v_profile.submitted_by_partner_user_id,
            'partner_profile_' || v_action,
            'Profile status updated by Rao Nadeem Iqbal',
            COALESCE(v_safe_note, format('Profile %s is now %s.', v_updated.reference_code, replace(v_new_status, '_', ' '))),
            'emm_partner_profile',
            v_updated.reference_code,
            format('emm-prof-rev-%s-%s-%s', v_updated.id::text, v_action, extract(epoch from v_now)::bigint)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
        'id', v_updated.id,
        'reference_code', v_updated.reference_code,
        'previous_status', v_profile.status,
        'status', v_updated.status,
        'updated_at', v_updated.updated_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.review_partner_profile(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_partner_profile(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. archive_profile_secure() & delete_profile_secure(): notify partner on staff action
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.archive_profile_secure(p_profile_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_is_staff BOOLEAN := FALSE;
    v_partner_id UUID := NULL;
    v_profile public.profiles%ROWTYPE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501'; END IF;
        IF NOT public.auth_is_account_active(v_uid) THEN RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.' USING ERRCODE = '42501'; END IF;
        v_is_staff := public.auth_is_staff();
        IF NOT v_is_staff THEN
            v_partner_id := public.auth_external_matchmaker_id();
            IF v_partner_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED: Not permitted to archive profiles.' USING ERRCODE = '42501'; END IF;
        END IF;
    ELSE
        v_is_staff := TRUE;
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Profile not found.' USING ERRCODE = 'P0002'; END IF;
    IF NOT v_is_staff AND v_profile.source_partner_id IS DISTINCT FROM v_partner_id THEN
        RAISE EXCEPTION 'UNAUTHORIZED: You can only archive profiles submitted by you.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.profiles SET status = 'inactive', updated_at = v_now WHERE id = p_profile_id;

    IF v_is_staff AND v_profile.submitted_by_partner_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
            recipient_user_id, event_type, safe_title, safe_body,
            resource_type, resource_id, idempotency_key
        ) VALUES (
            v_profile.submitted_by_partner_user_id,
            'partner_profile_archived',
            'Profile moved to archive',
            format('Profile %s was archived by Rao Nadeem Iqbal.', v_profile.reference_code),
            'emm_partner_profile',
            v_profile.reference_code,
            format('emm-prof-arch-%s-%s', v_profile.id::text, extract(epoch from v_now)::bigint)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_uid, CASE WHEN v_is_staff THEN 'matchmaker' ELSE 'external_partner' END,
        'PROFILE_ARCHIVED', 'profile', v_profile.reference_code,
        jsonb_build_object('from_status', v_profile.status, 'to_status', 'inactive')
    );

    RETURN jsonb_build_object('id', p_profile_id, 'reference_code', v_profile.reference_code, 'status', 'inactive');
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_profile_secure(p_profile_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_is_staff BOOLEAN := FALSE;
    v_partner_id UUID := NULL;
    v_profile public.profiles%ROWTYPE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501'; END IF;
        IF NOT public.auth_is_account_active(v_uid) THEN RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.' USING ERRCODE = '42501'; END IF;
        v_is_staff := public.auth_is_staff();
        IF NOT v_is_staff THEN
            v_partner_id := public.auth_external_matchmaker_id();
            IF v_partner_id IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED: Not permitted to delete profiles.' USING ERRCODE = '42501'; END IF;
        END IF;
    ELSE
        v_is_staff := TRUE;
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Profile not found.' USING ERRCODE = 'P0002'; END IF;
    IF NOT v_is_staff AND v_profile.source_partner_id IS DISTINCT FROM v_partner_id THEN
        RAISE EXCEPTION 'UNAUTHORIZED: You can only delete profiles submitted by you.' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.external_match_requests WHERE partner_owned_profile_id = p_profile_id OR network_profile_id = p_profile_id;
    DELETE FROM public.match_cases WHERE profile_a_id = p_profile_id OR profile_b_id = p_profile_id;
    UPDATE public.crm_follow_ups SET profile_id = NULL WHERE profile_id = p_profile_id;
    DELETE FROM public.profiles WHERE id = p_profile_id;

    IF v_is_staff AND v_profile.submitted_by_partner_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
            recipient_user_id, event_type, safe_title, safe_body,
            resource_type, resource_id, idempotency_key
        ) VALUES (
            v_profile.submitted_by_partner_user_id,
            'partner_profile_deleted',
            'Profile deleted',
            format('Profile %s was removed by Rao Nadeem Iqbal.', v_profile.reference_code),
            'emm_partner_profile',
            v_profile.reference_code,
            format('emm-prof-del-%s-%s', v_profile.id::text, extract(epoch from v_now)::bigint)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_uid, CASE WHEN v_is_staff THEN 'matchmaker' ELSE 'external_partner' END,
        'PROFILE_DELETED', 'profile', v_profile.reference_code,
        jsonb_build_object('previous_status', v_profile.status)
    );

    RETURN jsonb_build_object('deleted', TRUE, 'id', p_profile_id, 'reference_code', v_profile.reference_code);
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
