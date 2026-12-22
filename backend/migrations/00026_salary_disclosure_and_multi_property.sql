-- ==============================================================================
-- Migration: 00026_salary_disclosure_and_multi_property.sql
-- Description:
--   1. Adds monthly_income_disclosed flag to public.profiles so salary can be
--      mandatory at intake while respecting candidate privacy (disclose vs
--      withheld), with staff toggle support via update_profile_details.
--   2. Drops uq_profile_property_profile on public.profile_property_details to
--      allow multiple property entries per candidate profile.
--   3. Updates create_profile_bundle to persist monthly_income_disclosed and
--      accept either a JSON array or single JSON object in p_property.
-- ==============================================================================

BEGIN;

-- 1. Add salary disclosure flag on public.profiles
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS monthly_income_disclosed BOOLEAN NOT NULL DEFAULT FALSE;

GRANT SELECT (monthly_income_disclosed) ON TABLE public.profiles TO authenticated;
GRANT INSERT (monthly_income_disclosed) ON TABLE public.profiles TO authenticated;
GRANT UPDATE (monthly_income_disclosed) ON TABLE public.profiles TO authenticated;

-- 2. Allow multiple properties per profile
ALTER TABLE public.profile_property_details
    DROP CONSTRAINT IF EXISTS uq_profile_property_profile;

-- 3. Update create_profile_bundle (preserving all 00025 security & consent rules)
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
    v_profile_json jsonb;
    v_pref_row public.profile_preferences%ROWTYPE;
    v_prop_elem jsonb;
    v_prop_row public.profile_property_details%ROWTYPE;
    v_first_prop_row public.profile_property_details%ROWTYPE;
    v_properties_res jsonb := '[]'::jsonb;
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
        IF v_supplied_matchmaker IS NOT NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED_MATCHMAKER_ASSIGNMENT: Customer self-service profiles cannot assign matchmaker identities.'
                USING ERRCODE = '42501';
        END IF;

        IF v_raw_internal_notes IS NOT NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED_INTERNAL_NOTES: Customer self-service profiles cannot set internal_notes.'
                USING ERRCODE = '42501';
        END IF;

        v_account_id := v_caller_id;
        v_created_by := v_caller_id;
        v_assigned_matchmaker_id := NULL;
        v_status := 'pending_review';
        v_source := 'direct_web';
    END IF;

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
        monthly_income_disclosed,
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
        COALESCE(NULLIF(BTRIM(COALESCE(p_profile->>'religion', '')), ''), 'Islam'),
        p_profile->>'aqeedah',
        p_profile->>'caste',
        p_profile->>'sub_caste',
        p_profile->>'education_level',
        p_profile->>'education_field',
        p_profile->>'occupation',
        p_profile->>'job_title',
        p_profile->>'company_or_sector',
        (p_profile->>'monthly_income_pkr')::NUMERIC,
        COALESCE((p_profile->>'monthly_income_disclosed')::BOOLEAN, FALSE),
        COALESCE(NULLIF(BTRIM(COALESCE(p_profile->>'hometown', '')), ''), p_profile->>'current_city'),
        p_profile->>'current_city',
        COALESCE(NULLIF(BTRIM(COALESCE(p_profile->>'residence_area', '')), ''), p_profile->>'current_city'),
        v_status,
        v_source,
        v_assigned_matchmaker_id,
        COALESCE(NULLIF(BTRIM(COALESCE(p_profile->>'contact_person', '')), ''), p_profile->>'full_name'),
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

    IF v_profile_row.representative_consent_certified IS TRUE THEN
        INSERT INTO public.candidate_consents (
            profile_id,
            consent_type,
            is_granted,
            submitter_relationship,
            submitter_name,
            certified_at,
            status
        ) VALUES (
            v_profile_id,
            'profile_intake',
            TRUE,
            CASE WHEN v_profile_row.contact_person = v_profile_row.full_name THEN 'self' ELSE 'guardian' END,
            COALESCE(v_profile_row.contact_person, v_profile_row.full_name),
            timezone('utc'::text, now()),
            'granted'
        );

        IF v_profile_row.photo_permission_granted IS TRUE THEN
            INSERT INTO public.candidate_consents (
                profile_id,
                consent_type,
                is_granted,
                submitter_relationship,
                submitter_name,
                certified_at,
                status
            ) VALUES (
                v_profile_id,
                'photo_storage',
                TRUE,
                CASE WHEN v_profile_row.contact_person = v_profile_row.full_name THEN 'self' ELSE 'guardian' END,
                COALESCE(v_profile_row.contact_person, v_profile_row.full_name),
                timezone('utc'::text, now()),
                'granted'
            );
        END IF;
    END IF;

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
            relocation_preference,
            work_after_marriage_preference,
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
            p_preferences->>'relocation_preference',
            p_preferences->>'work_after_marriage_preference',
            p_preferences->>'lifestyle_notes',
            COALESCE(p_preferences->'criteria_classifications', '{}'::jsonb)
        )
        RETURNING * INTO v_pref_row;
    END IF;

    -- Support both array (multiple properties) and object (single property)
    IF p_property IS NOT NULL AND jsonb_typeof(p_property) = 'array' THEN
        FOR v_prop_elem IN SELECT * FROM jsonb_array_elements(p_property)
        LOOP
            IF v_prop_elem IS NOT NULL AND jsonb_typeof(v_prop_elem) = 'object' AND (v_prop_elem->>'area_marlas')::NUMERIC >= 0 THEN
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
                    COALESCE(v_prop_elem->>'ownership', 'owned'),
                    COALESCE(v_prop_elem->>'property_type', 'house'),
                    (v_prop_elem->>'area_marlas')::NUMERIC,
                    v_prop_elem->>'area_kanal_display',
                    (v_prop_elem->>'approx_value_pkr')::NUMERIC,
                    COALESCE(v_prop_elem->>'city', p_profile->>'current_city'),
                    COALESCE(v_prop_elem->>'locality', p_profile->>'residence_area', p_profile->>'current_city'),
                    COALESCE(v_prop_elem->>'household_arrangement', 'independent')
                )
                RETURNING * INTO v_prop_row;

                IF v_first_prop_row.id IS NULL THEN
                    v_first_prop_row := v_prop_row;
                END IF;
            END IF;
        END LOOP;

        SELECT COALESCE(jsonb_agg(row_to_json(pr)), '[]'::jsonb) INTO v_properties_res
        FROM public.profile_property_details pr
        WHERE pr.profile_id = v_profile_id;
    ELSIF p_property IS NOT NULL AND jsonb_typeof(p_property) = 'object' AND p_property != '{}'::jsonb AND (p_property->>'area_marlas')::NUMERIC >= 0 THEN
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
            (p_property->>'area_marlas')::NUMERIC,
            p_property->>'area_kanal_display',
            (p_property->>'approx_value_pkr')::NUMERIC,
            COALESCE(p_property->>'city', p_profile->>'current_city'),
            COALESCE(p_property->>'locality', p_profile->>'residence_area', p_profile->>'current_city'),
            COALESCE(p_property->>'household_arrangement', 'independent')
        )
        RETURNING * INTO v_first_prop_row;

        v_properties_res := jsonb_build_array(row_to_json(v_first_prop_row));
    END IF;

    IF p_siblings IS NOT NULL AND jsonb_typeof(p_siblings) = 'array' THEN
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

        SELECT COALESCE(jsonb_agg(row_to_json(s)), '[]'::jsonb) INTO v_siblings_res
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
        'property', CASE WHEN v_first_prop_row.id IS NOT NULL THEN row_to_json(v_first_prop_row) ELSE NULL END,
        'properties', v_properties_res,
        'siblings', v_siblings_res
    );

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_profile_bundle(jsonb, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_profile_bundle(jsonb, jsonb, jsonb, jsonb) TO authenticated, service_role;

-- 4. Update staff-only update_profile_details RPC to allow toggling salary disclosure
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
    WHERE k NOT IN (
        'caste',
        'education_level',
        'occupation',
        'contact_phone',
        'internal_notes',
        'monthly_income_disclosed',
        'monthly_income_pkr',
        'updated_at'
    )
    LIMIT 1;

    IF v_bad_key IS NOT NULL THEN
        RAISE EXCEPTION 'INVALID_UPDATE_FIELD: Field "%" is not permitted in update_profile_details.', v_bad_key
            USING ERRCODE = '22023';
    END IF;

    IF p_updates ? 'monthly_income_pkr'
       AND p_updates->'monthly_income_pkr' IS NOT NULL
       AND jsonb_typeof(p_updates->'monthly_income_pkr') != 'null'
       AND (p_updates->>'monthly_income_pkr')::NUMERIC < 0 THEN
        RAISE EXCEPTION 'INVALID_INCOME: Monthly income cannot be negative.'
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
        monthly_income_disclosed = CASE
            WHEN p_updates ? 'monthly_income_disclosed' AND jsonb_typeof(p_updates->'monthly_income_disclosed') = 'boolean'
                THEN (p_updates->>'monthly_income_disclosed')::BOOLEAN
            ELSE monthly_income_disclosed
        END,
        monthly_income_pkr = CASE
            WHEN p_updates ? 'monthly_income_pkr' AND jsonb_typeof(p_updates->'monthly_income_pkr') = 'number'
                THEN (p_updates->>'monthly_income_pkr')::NUMERIC
            ELSE monthly_income_pkr
        END,
        updated_at = timezone('utc'::text, now())
    WHERE id = v_target_id
    RETURNING * INTO v_updated_row;

    RETURN row_to_json(v_updated_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.update_profile_details(TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_profile_details(TEXT, JSONB) TO authenticated, service_role;

COMMIT;
