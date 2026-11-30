-- ==============================================================================
-- Migration: 00017_harden_profile_matchmaker_uuid_assignment.sql
-- Description: Hardens profile creation (create_profile_bundle RPC and direct
-- public.profiles RLS) so assigned_matchmaker_id strictly rejects human labels
-- (e.g. 'nadeem', 'usr-nadeem') and reference codes, derives verified active
-- staff UUID assignment from the authenticated identity at the trusted server
-- boundary, pins search_path on SECURITY DEFINER functions, and revokes
-- customer self-assignment of matchmakers.
-- Task: T-045 (Remediation of Finding GMB-PROF-02)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Active Staff UUID Validation Helper
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_assigned_matchmaker_uuid(
    p_assigned_matchmaker_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT p_assigned_matchmaker_id IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.user_roles ur
           JOIN public.user_profiles up ON up.id = ur.user_id
           WHERE ur.user_id = p_assigned_matchmaker_id
             AND ur.role IN ('matchmaker'::public.app_role, 'admin'::public.app_role)
             AND up.account_status = 'active'
       );
$$;

REVOKE ALL ON FUNCTION public.validate_assigned_matchmaker_uuid(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_assigned_matchmaker_uuid(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Harden Direct Profiles RLS Against Non-Staff & Forged Matchmaker IDs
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
        AND public.auth_is_account_active(auth.uid())
    );

DROP POLICY IF EXISTS profiles_customer_update ON public.profiles;
CREATE POLICY profiles_customer_update ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (
        (account_id = auth.uid() OR created_by = auth.uid())
        AND status = 'pending_review'
        AND public.auth_is_account_active(auth.uid())
    )
    WITH CHECK (
        (account_id = auth.uid() OR created_by = auth.uid())
        AND status = 'pending_review'
        AND assigned_matchmaker_id IS NULL
        AND public.auth_is_account_active(auth.uid())
    );

DROP POLICY IF EXISTS profiles_staff_insert ON public.profiles;
CREATE POLICY profiles_staff_insert ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.auth_is_staff()
        AND (
            assigned_matchmaker_id IS NULL
            OR (
                public.validate_assigned_matchmaker_uuid(assigned_matchmaker_id)
                AND (
                    assigned_matchmaker_id = auth.uid()
                    OR (
                        public.auth_has_role('admin'::public.app_role)
                        AND public.auth_is_account_active(auth.uid())
                    )
                )
            )
        )
    );

DROP POLICY IF EXISTS profiles_staff_update ON public.profiles;
CREATE POLICY profiles_staff_update ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (public.auth_is_staff())
    WITH CHECK (
        public.auth_is_staff()
        AND (
            assigned_matchmaker_id IS NULL
            OR public.validate_assigned_matchmaker_uuid(assigned_matchmaker_id)
        )
    );

-- ------------------------------------------------------------------------------
-- 3. Harden Transactional Intake RPC `create_profile_bundle`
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
        -- Customer self-service must never self-assign or forge staff identity
        IF v_supplied_matchmaker IS NOT NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED_MATCHMAKER_ASSIGNMENT: Customer self-service profiles cannot assign matchmaker identities.'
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
        CASE WHEN v_is_staff THEN p_profile->>'internal_notes' ELSE NULL END,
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

    v_result := jsonb_build_object(
        'profile', row_to_json(v_profile_row),
        'preferences', CASE WHEN v_pref_row.id IS NOT NULL THEN row_to_json(v_pref_row) ELSE NULL END,
        'property', CASE WHEN v_prop_row.id IS NOT NULL THEN row_to_json(v_prop_row) ELSE NULL END,
        'siblings', v_siblings_res
    );

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_profile_bundle(jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_profile_bundle(jsonb, jsonb, jsonb, jsonb) TO authenticated, service_role;

COMMIT;
