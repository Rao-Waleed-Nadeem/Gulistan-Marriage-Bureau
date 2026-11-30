-- ==============================================================================
-- Migration: 00018_protect_internal_notes_staff_only.sql
-- Description: Restricts public.profiles.internal_notes strictly to authorized
-- active bureau staff (matchmaker / admin) and service_role across direct SQL,
-- PostgREST queries, and transactional RPCs, while preserving lossless staff
-- create/update/read round-trips without mutating unrelated profile fields.
-- Task: T-046 (Remediation of Finding GMB-PROF-01)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Enforce Column-Level Privileges on public.profiles
-- ------------------------------------------------------------------------------
-- Keep internal_notes inaccessible to direct SQL/PostgREST SELECT, INSERT, and
-- UPDATE from authenticated non-staff clients (and anon/public), while retaining
-- access to the 36 customer/profile columns governed by existing RLS policies.

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE SELECT, INSERT, UPDATE ON TABLE public.profiles FROM authenticated;

GRANT SELECT (
    id,
    reference_code,
    full_name,
    display_name,
    gender,
    age,
    dob,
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
    assigned_matchmaker_id,
    contact_person,
    contact_phone,
    contact_email,
    preferred_contact_method,
    photo_permission_granted,
    representative_consent_certified,
    created_by,
    account_id,
    created_at,
    updated_at
) ON TABLE public.profiles TO authenticated;

GRANT INSERT (
    reference_code,
    full_name,
    display_name,
    gender,
    age,
    dob,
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
    assigned_matchmaker_id,
    contact_person,
    contact_phone,
    contact_email,
    preferred_contact_method,
    photo_permission_granted,
    representative_consent_certified,
    created_by,
    account_id
) ON TABLE public.profiles TO authenticated;

GRANT UPDATE (
    full_name,
    display_name,
    gender,
    age,
    dob,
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
    assigned_matchmaker_id,
    contact_person,
    contact_phone,
    contact_email,
    preferred_contact_method,
    photo_permission_granted,
    representative_consent_certified,
    account_id,
    updated_at
) ON TABLE public.profiles TO authenticated;

GRANT ALL ON TABLE public.profiles TO service_role;

-- ------------------------------------------------------------------------------
-- 2. Defense-in-Depth Customer RLS & Trigger Guard on internal_notes
-- ------------------------------------------------------------------------------

DROP POLICY IF EXISTS profiles_customer_insert ON public.profiles;
CREATE POLICY profiles_customer_insert ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (
        account_id = auth.uid()
        AND source = 'direct_web'
        AND status = 'pending_review'
        AND assigned_matchmaker_id IS NULL
        AND internal_notes IS NULL
        AND public.auth_is_account_active(auth.uid())
    );

CREATE OR REPLACE FUNCTION public.guard_profiles_internal_notes_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF auth.role() = 'service_role' OR public.auth_is_staff() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.internal_notes IS NOT NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED_INTERNAL_NOTES: Only active bureau staff may set internal_notes.'
                USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.internal_notes IS DISTINCT FROM OLD.internal_notes THEN
        RAISE EXCEPTION 'UNAUTHORIZED_INTERNAL_NOTES: Only active bureau staff may modify internal_notes.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profiles_internal_notes_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_profiles_internal_notes ON public.profiles;
CREATE TRIGGER trg_guard_profiles_internal_notes
    BEFORE INSERT OR UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.guard_profiles_internal_notes_mutation();

-- ------------------------------------------------------------------------------
-- 3. Staff-Only Profile Detail Update RPC (`update_profile_details`)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_profile_details(
    p_profile_id TEXT,
    p_updates JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service BOOLEAN;
    v_caller_id UUID;
    v_target_id UUID;
    v_clean_id TEXT;
    v_bad_key TEXT;
    v_updated_row public.profiles%ROWTYPE;
    c_uuid_regex CONSTANT TEXT := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
BEGIN
    v_is_service := (auth.role() = 'service_role');
    v_caller_id := auth.uid();

    IF NOT v_is_service THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to update profile details.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: User account is suspended or pending verification.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only active bureau staff can update profile details.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_clean_id := NULLIF(BTRIM(COALESCE(p_profile_id, '')), '');
    IF v_clean_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_PROFILE_ID: Target profile ID or reference code is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_updates IS NULL OR jsonb_typeof(p_updates) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'INVALID_UPDATE_PAYLOAD: Profile detail updates must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    SELECT k INTO v_bad_key
    FROM jsonb_object_keys(p_updates) AS k
    WHERE k NOT IN ('caste', 'education_level', 'occupation', 'contact_phone', 'internal_notes', 'updated_at')
    LIMIT 1;

    IF v_bad_key IS NOT NULL THEN
        RAISE EXCEPTION 'INVALID_UPDATE_FIELD: Field "%" is not permitted in update_profile_details.', v_bad_key
            USING ERRCODE = '22023';
    END IF;

    IF v_clean_id ~ c_uuid_regex THEN
        SELECT p.id INTO v_target_id
        FROM public.profiles p
        WHERE p.id = v_clean_id::UUID;
    ELSE
        SELECT p.id INTO v_target_id
        FROM public.profiles p
        WHERE p.reference_code = v_clean_id;
    END IF;

    IF v_target_id IS NULL THEN
        RAISE EXCEPTION 'NOT_FOUND: Profile "%" not found.', v_clean_id
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.profiles
    SET
        caste = CASE
            WHEN p_updates ? 'caste' AND jsonb_typeof(p_updates->'caste') = 'string'
                THEN BTRIM(p_updates->>'caste')
            WHEN p_updates ? 'caste' THEN NULL
            ELSE caste
        END,
        education_level = CASE
            WHEN p_updates ? 'education_level' AND jsonb_typeof(p_updates->'education_level') = 'string'
                THEN BTRIM(p_updates->>'education_level')
            WHEN p_updates ? 'education_level' THEN NULL
            ELSE education_level
        END,
        occupation = CASE
            WHEN p_updates ? 'occupation' AND jsonb_typeof(p_updates->'occupation') = 'string'
                THEN BTRIM(p_updates->>'occupation')
            WHEN p_updates ? 'occupation' THEN NULL
            ELSE occupation
        END,
        contact_phone = CASE
            WHEN p_updates ? 'contact_phone' AND jsonb_typeof(p_updates->'contact_phone') = 'string'
                THEN BTRIM(p_updates->>'contact_phone')
            WHEN p_updates ? 'contact_phone' THEN NULL
            ELSE contact_phone
        END,
        internal_notes = CASE
            WHEN p_updates ? 'internal_notes' THEN NULLIF(BTRIM(COALESCE(p_updates->>'internal_notes', '')), '')
            ELSE internal_notes
        END,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_target_id
    RETURNING * INTO v_updated_row;

    RETURN row_to_json(v_updated_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.update_profile_details(TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_profile_details(TEXT, JSONB) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Staff-Only Internal Notes Reader RPC (`get_staff_profile_internal_notes`)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_staff_profile_internal_notes(
    p_profile_ids UUID[]
)
RETURNS TABLE (
    profile_id UUID,
    internal_notes TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service BOOLEAN;
    v_caller_id UUID;
BEGIN
    v_is_service := (auth.role() = 'service_role');
    v_caller_id := auth.uid();

    IF NOT v_is_service THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to read internal staff notes.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: User account is suspended or pending verification.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only active bureau staff may read internal notes.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_profile_ids IS NULL OR COALESCE(array_length(p_profile_ids, 1), 0) = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT p.id AS profile_id, p.internal_notes
    FROM public.profiles p
    WHERE p.id = ANY(p_profile_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.get_staff_profile_internal_notes(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_profile_internal_notes(UUID[]) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Harden `create_profile_bundle` Against Customer internal_notes Injection
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_profile_bundle(
    p_profile jsonb,
    p_preferences jsonb DEFAULT NULL,
    p_property jsonb DEFAULT NULL,
    p_siblings jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_is_service BOOLEAN;
    v_is_staff BOOLEAN;
    v_is_admin BOOLEAN;
    v_has_known_role BOOLEAN := FALSE;
    v_raw_matchmaker TEXT;
    v_raw_account TEXT;
    v_raw_created_by TEXT;
    v_raw_internal_notes TEXT;
    v_supplied_matchmaker UUID := NULL;
    v_assigned_matchmaker_id UUID := NULL;
    v_account_id UUID := NULL;
    v_created_by UUID := NULL;
    v_status VARCHAR(40);
    v_source VARCHAR(40);
    v_ref_code VARCHAR(20);
    v_profile_id UUID;
    v_profile_row public.profiles%ROWTYPE;
    v_pref_row public.profile_preferences%ROWTYPE;
    v_prop_row public.profile_property_details%ROWTYPE;
    v_sib_elem jsonb;
    v_siblings_res jsonb := '[]'::jsonb;
    v_profile_json jsonb;
    v_result jsonb;
    c_uuid_regex CONSTANT TEXT := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
BEGIN
    IF p_profile IS NULL OR jsonb_typeof(p_profile) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'INVALID_PROFILE_PAYLOAD: Profile payload must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    v_caller_id := auth.uid();
    v_is_service := (auth.role() = 'service_role');

    IF NOT v_is_service THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to create candidate profiles.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: User account is suspended or pending verification.'
                USING ERRCODE = '42501';
        END IF;

        SELECT EXISTS (
            SELECT 1
            FROM public.user_roles ur
            WHERE ur.user_id = v_caller_id
              AND ur.role IN (
                  'customer'::public.app_role,
                  'matchmaker'::public.app_role,
                  'admin'::public.app_role
              )
        ) INTO v_has_known_role;

        IF NOT v_has_known_role THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Authenticated user has no assigned bureau role.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_is_staff := v_is_service OR public.auth_is_staff();
    v_is_admin := v_is_service OR (
        public.auth_has_role('admin'::public.app_role)
        AND public.auth_is_account_active(v_caller_id)
    );

    -- Reject non-UUID strings (e.g. 'nadeem', 'usr-nadeem', 'GLS-101') before casting
    v_raw_matchmaker := NULLIF(BTRIM(COALESCE(p_profile->>'assigned_matchmaker_id', '')), '');
    IF v_raw_matchmaker IS NOT NULL THEN
        IF v_raw_matchmaker !~ c_uuid_regex THEN
            RAISE EXCEPTION 'INVALID_MATCHMAKER_ID: assigned_matchmaker_id must be a canonical UUID, not a label or reference code.'
                USING ERRCODE = '22023';
        END IF;
        v_supplied_matchmaker := v_raw_matchmaker::UUID;
    END IF;

    v_raw_internal_notes := NULLIF(BTRIM(COALESCE(p_profile->>'internal_notes', '')), '');

    IF v_is_staff THEN
        v_raw_account := NULLIF(BTRIM(COALESCE(p_profile->>'account_id', '')), '');
        IF v_raw_account IS NOT NULL THEN
            IF v_raw_account !~ c_uuid_regex THEN
                RAISE EXCEPTION 'INVALID_ACCOUNT_ID: account_id must be a canonical UUID.'
                    USING ERRCODE = '22023';
            END IF;
            v_account_id := v_raw_account::UUID;
        END IF;

        IF v_caller_id IS NOT NULL THEN
            v_created_by := v_caller_id;
        ELSE
            v_raw_created_by := NULLIF(BTRIM(COALESCE(p_profile->>'created_by', '')), '');
            IF v_raw_created_by IS NOT NULL THEN
                IF v_raw_created_by !~ c_uuid_regex THEN
                    RAISE EXCEPTION 'INVALID_CREATED_BY: created_by must be a canonical UUID.'
                        USING ERRCODE = '22023';
                END IF;
                v_created_by := v_raw_created_by::UUID;
            END IF;
        END IF;

        IF v_supplied_matchmaker IS NULL THEN
            v_assigned_matchmaker_id := v_caller_id;
        ELSE
            IF NOT v_is_admin AND v_caller_id IS NOT NULL AND v_supplied_matchmaker IS DISTINCT FROM v_caller_id THEN
                RAISE EXCEPTION 'UNAUTHORIZED_MATCHMAKER_ASSIGNMENT: Non-admin matchmakers cannot assign profiles to a different staff ID.'
                    USING ERRCODE = '42501';
            END IF;

            IF NOT public.validate_assigned_matchmaker_uuid(v_supplied_matchmaker) THEN
                RAISE EXCEPTION 'INVALID_MATCHMAKER_IDENTITY: assigned_matchmaker_id must belong to an active staff member.'
                    USING ERRCODE = '22023';
            END IF;

            v_assigned_matchmaker_id := v_supplied_matchmaker;
        END IF;

        v_status := COALESCE(NULLIF(BTRIM(COALESCE(p_profile->>'status', '')), ''), 'pending_review');
        v_source := COALESCE(NULLIF(BTRIM(COALESCE(p_profile->>'source', '')), ''), 'walk_in');
    ELSE
        -- Customer self-service must never self-assign matchmaker identity or set internal notes
        IF v_supplied_matchmaker IS NOT NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED_MATCHMAKER_ASSIGNMENT: Customer self-service profiles cannot assign matchmaker identities.'
                USING ERRCODE = '42501';
        END IF;

        IF v_raw_internal_notes IS NOT NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED_INTERNAL_NOTES: Customers cannot set staff-only internal notes.'
                USING ERRCODE = '42501';
        END IF;

        v_account_id := v_caller_id;
        v_created_by := v_caller_id;
        v_assigned_matchmaker_id := NULL;
        v_status := 'pending_review';
        v_source := 'direct_web';
    END IF;

    -- Reference code resolution (preserve UUID PK vs human reference_code separation)
    v_ref_code := NULLIF(BTRIM(COALESCE(p_profile->>'reference_code', '')), '');
    IF v_ref_code IS NULL THEN
        v_ref_code := 'GLS-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
    END IF;

    INSERT INTO public.profiles (
        reference_code,
        full_name,
        display_name,
        gender,
        age,
        dob,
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
        assigned_matchmaker_id,
        contact_person,
        contact_phone,
        contact_email,
        preferred_contact_method,
        photo_permission_granted,
        representative_consent_certified,
        internal_notes,
        created_by,
        account_id
    ) VALUES (
        v_ref_code,
        p_profile->>'full_name',
        COALESCE(p_profile->>'display_name', p_profile->>'full_name'),
        p_profile->>'gender',
        (p_profile->>'age')::INT,
        (p_profile->>'dob')::DATE,
        (p_profile->>'height_inches')::INT,
        p_profile->>'height_display',
        p_profile->>'marital_status',
        COALESCE(p_profile->>'religion', 'Islam'),
        p_profile->>'aqeedah',
        p_profile->>'caste',
        p_profile->>'sub_caste',
        p_profile->>'education_level',
        p_profile->>'education_field',
        p_profile->>'occupation',
        p_profile->>'job_title',
        p_profile->>'company_or_sector',
        (p_profile->>'monthly_income_pkr')::NUMERIC,
        p_profile->>'hometown',
        p_profile->>'current_city',
        p_profile->>'residence_area',
        v_status,
        v_source,
        v_assigned_matchmaker_id,
        COALESCE(p_profile->>'contact_person', p_profile->>'full_name'),
        p_profile->>'contact_phone',
        p_profile->>'contact_email',
        COALESCE(p_profile->>'preferred_contact_method', 'whatsapp'),
        COALESCE((p_profile->>'photo_permission_granted')::BOOLEAN, FALSE),
        COALESCE((p_profile->>'representative_consent_certified')::BOOLEAN, FALSE),
        CASE WHEN v_is_staff THEN v_raw_internal_notes ELSE NULL END,
        v_created_by,
        v_account_id
    )
    RETURNING * INTO v_profile_row;

    v_profile_id := v_profile_row.id;

    IF p_preferences IS NOT NULL AND p_preferences != '{}'::jsonb THEN
        INSERT INTO public.profile_preferences (
            profile_id,
            age_min,
            age_max,
            height_min_inches,
            height_max_inches,
            marital_status,
            religion,
            aqeedah,
            caste,
            education,
            occupations,
            cities,
            property_expectation,
            family_arrangement,
            lifestyle_notes,
            criteria_classifications
        ) VALUES (
            v_profile_id,
            (p_preferences->>'age_min')::INT,
            (p_preferences->>'age_max')::INT,
            (p_preferences->>'height_min_inches')::INT,
            (p_preferences->>'height_max_inches')::INT,
            p_preferences->>'marital_status',
            p_preferences->>'religion',
            p_preferences->>'aqeedah',
            p_preferences->>'caste',
            p_preferences->>'education',
            CASE WHEN p_preferences ? 'occupations' AND jsonb_typeof(p_preferences->'occupations') = 'array'
                 THEN (SELECT array_agg(x) FROM jsonb_array_elements_text(p_preferences->'occupations') t(x))
                 ELSE NULL END,
            CASE WHEN p_preferences ? 'cities' AND jsonb_typeof(p_preferences->'cities') = 'array'
                 THEN (SELECT array_agg(x) FROM jsonb_array_elements_text(p_preferences->'cities') t(x))
                 ELSE NULL END,
            p_preferences->>'property_expectation',
            p_preferences->>'family_arrangement',
            p_preferences->>'lifestyle_notes',
            COALESCE(p_preferences->'criteria_classifications', '{}'::jsonb)
        )
        RETURNING * INTO v_pref_row;
    END IF;

    IF p_property IS NOT NULL AND p_property != '{}'::jsonb AND (p_property->>'area_marlas')::NUMERIC >= 0 THEN
        INSERT INTO public.profile_property_details (
            profile_id,
            ownership,
            property_type,
            area_marlas,
            area_kanal_display,
            approx_value_pkr,
            city,
            locality,
            household_arrangement
        ) VALUES (
            v_profile_id,
            COALESCE(p_property->>'ownership', 'owned'),
            COALESCE(p_property->>'property_type', 'house'),
            COALESCE((p_property->>'area_marlas')::NUMERIC, 0),
            p_property->>'area_kanal_display',
            (p_property->>'approx_value_pkr')::NUMERIC,
            COALESCE(p_property->>'city', v_profile_row.current_city),
            COALESCE(p_property->>'locality', v_profile_row.residence_area),
            COALESCE(p_property->>'household_arrangement', 'independent')
        )
        RETURNING * INTO v_prop_row;
    END IF;

    IF p_siblings IS NOT NULL AND jsonb_typeof(p_siblings) = 'array' AND jsonb_array_length(p_siblings) > 0 THEN
        FOR v_sib_elem IN SELECT * FROM jsonb_array_elements(p_siblings)
        LOOP
            INSERT INTO public.profile_siblings (
                profile_id,
                relation,
                name,
                gender,
                age,
                marital_status,
                occupation,
                education,
                marriage_details,
                spouse_family_details,
                children_count
            ) VALUES (
                v_profile_id,
                v_sib_elem->>'relation',
                v_sib_elem->>'name',
                CASE WHEN (v_sib_elem->>'relation') = 'brother' THEN 'male' ELSE 'female' END,
                (v_sib_elem->>'age')::INT,
                v_sib_elem->>'marital_status',
                v_sib_elem->>'occupation',
                v_sib_elem->>'education',
                v_sib_elem->>'marriage_details',
                v_sib_elem->>'spouse_family_details',
                COALESCE((v_sib_elem->>'children_count')::INT, 0)
            );
        END LOOP;

        SELECT jsonb_agg(row_to_json(s)) INTO v_siblings_res
        FROM public.profile_siblings s
        WHERE s.profile_id = v_profile_id;
    END IF;

    v_profile_json := row_to_json(v_profile_row)::jsonb;
    IF NOT v_is_staff THEN
        v_profile_json := v_profile_json - 'internal_notes';
    END IF;

    v_result := jsonb_build_object(
        'profile', v_profile_json,
        'preferences', CASE WHEN v_pref_row.id IS NOT NULL THEN row_to_json(v_pref_row) ELSE NULL END,
        'property', CASE WHEN v_prop_row.id IS NOT NULL THEN row_to_json(v_prop_row) ELSE NULL END,
        'siblings', v_siblings_res
    );

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_profile_bundle(jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_profile_bundle(jsonb, jsonb, jsonb, jsonb) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. Include Staff-Only `internal_notes` in Staff-Only `search_profiles_paginated`
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.search_profiles_paginated(
    p_status VARCHAR DEFAULT NULL,
    p_gender VARCHAR DEFAULT NULL,
    p_city TEXT DEFAULT NULL,
    p_caste TEXT DEFAULT NULL,
    p_min_age INT DEFAULT NULL,
    p_max_age INT DEFAULT NULL,
    p_marital_status VARCHAR DEFAULT NULL,
    p_limit INT DEFAULT 20,
    p_offset INT DEFAULT 0,
    p_cursor_created_at TIMESTAMPTZ DEFAULT NULL,
    p_cursor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_effective_limit INT;
    v_total_count BIGINT;
    v_items JSONB;
    v_has_more BOOLEAN := FALSE;
    v_next_cursor JSONB := NULL;
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to search the candidate registry.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(auth.uid()) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or pending verification.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Candidate registry search is restricted to authorized bureau staff.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);

    SELECT COUNT(*)
    INTO v_total_count
    FROM public.profiles p
    WHERE (p_status IS NULL OR p.status = p_status)
      AND (p_gender IS NULL OR p.gender = p_gender)
      AND (p_city IS NULL OR p.current_city ILIKE '%' || p_city || '%')
      AND (p_caste IS NULL OR p.caste ILIKE '%' || p_caste || '%')
      AND (p_min_age IS NULL OR p.age >= p_min_age)
      AND (p_max_age IS NULL OR p.age <= p_max_age)
      AND (p_marital_status IS NULL OR p.marital_status = p_marital_status);

    IF p_cursor_created_at IS NOT NULL AND p_cursor_id IS NOT NULL THEN
        SELECT COALESCE(jsonb_agg(sub.profile_item), '[]'::jsonb)
        INTO v_items
        FROM (
            SELECT jsonb_build_object(
                'id', p.id,
                'reference_code', p.reference_code,
                'full_name', p.full_name,
                'gender', p.gender,
                'age', p.age,
                'marital_status', p.marital_status,
                'religion', p.religion,
                'aqeedah', p.aqeedah,
                'caste', p.caste,
                'current_city', p.current_city,
                'education', p.education_level,
                'occupation', p.occupation,
                'monthly_income_pkr', p.monthly_income_pkr,
                'status', p.status,
                'internal_notes', p.internal_notes,
                'created_at', p.created_at,
                'photo_storage_path', (
                    SELECT ph.storage_path
                    FROM public.profile_photos ph
                    WHERE ph.profile_id = p.id AND ph.is_primary = TRUE
                    LIMIT 1
                )
            ) AS profile_item,
            p.created_at,
            p.id
            FROM public.profiles p
            WHERE (p_status IS NULL OR p.status = p_status)
              AND (p_gender IS NULL OR p.gender = p_gender)
              AND (p_city IS NULL OR p.current_city ILIKE '%' || p_city || '%')
              AND (p_caste IS NULL OR p.caste ILIKE '%' || p_caste || '%')
              AND (p_min_age IS NULL OR p.age >= p_min_age)
              AND (p_max_age IS NULL OR p.age <= p_max_age)
              AND (p_marital_status IS NULL OR p.marital_status = p_marital_status)
              AND (p.created_at < p_cursor_created_at OR (p.created_at = p_cursor_created_at AND p.id < p_cursor_id))
            ORDER BY p.created_at DESC, p.id DESC
            LIMIT v_effective_limit + 1
        ) sub;
    ELSE
        SELECT COALESCE(jsonb_agg(sub.profile_item), '[]'::jsonb)
        INTO v_items
        FROM (
            SELECT jsonb_build_object(
                'id', p.id,
                'reference_code', p.reference_code,
                'full_name', p.full_name,
                'gender', p.gender,
                'age', p.age,
                'marital_status', p.marital_status,
                'religion', p.religion,
                'aqeedah', p.aqeedah,
                'caste', p.caste,
                'current_city', p.current_city,
                'education', p.education_level,
                'occupation', p.occupation,
                'monthly_income_pkr', p.monthly_income_pkr,
                'status', p.status,
                'internal_notes', p.internal_notes,
                'created_at', p.created_at,
                'photo_storage_path', (
                    SELECT ph.storage_path
                    FROM public.profile_photos ph
                    WHERE ph.profile_id = p.id AND ph.is_primary = TRUE
                    LIMIT 1
                )
            ) AS profile_item,
            p.created_at,
            p.id
            FROM public.profiles p
            WHERE (p_status IS NULL OR p.status = p_status)
              AND (p_gender IS NULL OR p.gender = p_gender)
              AND (p_city IS NULL OR p.current_city ILIKE '%' || p_city || '%')
              AND (p_caste IS NULL OR p.caste ILIKE '%' || p_caste || '%')
              AND (p_min_age IS NULL OR p.age >= p_min_age)
              AND (p_max_age IS NULL OR p.age <= p_max_age)
              AND (p_marital_status IS NULL OR p.marital_status = p_marital_status)
            ORDER BY p.created_at DESC, p.id DESC
            LIMIT v_effective_limit + 1
            OFFSET GREATEST(COALESCE(p_offset, 0), 0)
        ) sub;
    END IF;

    IF jsonb_array_length(v_items) > v_effective_limit THEN
        v_has_more := TRUE;
        v_items := COALESCE((
            SELECT jsonb_agg(elem)
            FROM (
                SELECT elem
                FROM jsonb_array_elements(v_items) WITH ORDINALITY AS arr(elem, idx)
                WHERE idx <= v_effective_limit
            ) s
        ), '[]'::jsonb);
    END IF;

    IF jsonb_array_length(v_items) > 0 THEN
        v_next_cursor := jsonb_build_object(
            'created_at', (v_items->(jsonb_array_length(v_items) - 1)->>'created_at'),
            'id', (v_items->(jsonb_array_length(v_items) - 1)->>'id')
        );
    END IF;

    RETURN jsonb_build_object(
        'items', v_items,
        'total_count', v_total_count,
        'limit', v_effective_limit,
        'offset', GREATEST(COALESCE(p_offset, 0), 0),
        'has_more', v_has_more,
        'next_cursor', v_next_cursor
    );
END;
$$;

REVOKE ALL ON FUNCTION public.search_profiles_paginated(
    VARCHAR, VARCHAR, TEXT, TEXT, INT, INT, VARCHAR, INT, INT, TIMESTAMPTZ, UUID
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.search_profiles_paginated(
    VARCHAR, VARCHAR, TEXT, TEXT, INT, INT, VARCHAR, INT, INT, TIMESTAMPTZ, UUID
) TO authenticated, service_role;

COMMIT;
