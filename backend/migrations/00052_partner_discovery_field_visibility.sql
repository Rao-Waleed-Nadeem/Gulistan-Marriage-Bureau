-- ==============================================================================
-- Migration: 00052_partner_discovery_field_visibility.sql
-- Purpose: Refactoring requirements (refactoring.md):
--   1. Adds discovery_visible_fields TEXT[] on public.profiles so Nadeem can
--      select which safe fields of his own profiles are visible to external
--      matchmakers (either bulk for all selected or custom per profile).
--   2. Adds staff-only set_own_profile_discovery_visibility() RPC.
--   3. Adds staff-only list_staff_own_discovery_profiles() RPC.
--   4. Updates search_partner_discovery_profiles() to respect
--      discovery_visible_fields while preserving strict privacy guardrails.
--   5. Adds staff-only list_external_matchmakers_directory() RPC returning
--      all external matchmakers, join dates, and their submitted profiles
--      (with full fields, created_at, updated_at) for Nadeem's Approvals &
--      External Matchmakers Directory tabs.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Discovery Field Visibility Column on public.profiles
-- ------------------------------------------------------------------------------

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS discovery_visible_fields TEXT[] NULL;

-- ------------------------------------------------------------------------------
-- 2. Helper: Validate & sanitize allowlisted discovery fields
-- ------------------------------------------------------------------------------
-- Hard-blocked fields (never exposed via discovery): full_name, display_name,
-- contact_person, contact_phone, contact_email, photo_url, internal_notes,
-- source_partner_id, submitted_by_partner_user_id.

CREATE OR REPLACE FUNCTION public.sanitize_discovery_visible_fields(p_fields TEXT[])
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT COALESCE(
        array_agg(DISTINCT lower(btrim(f)) ORDER BY lower(btrim(f))),
        ARRAY[]::TEXT[]
    )
    FROM unnest(COALESCE(p_fields, ARRAY[]::TEXT[])) AS f
    WHERE lower(btrim(f)) IN (
        'gender',
        'age',
        'height_display',
        'marital_status',
        'religion',
        'aqeedah',
        'caste',
        'sub_caste',
        'education_level',
        'education_field',
        'occupation',
        'job_title',
        'company_or_sector',
        'hometown',
        'current_city',
        'residence_area',
        'monthly_income_pkr'
    );
$$;

REVOKE ALL ON FUNCTION public.sanitize_discovery_visible_fields(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sanitize_discovery_visible_fields(TEXT[]) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Staff-Only: Set Discovery Visibility & Consent for Own Profiles
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_own_profile_discovery_visibility(
    p_profile_ids UUID[],
    p_grant BOOLEAN,
    p_fields TEXT[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_clean_fields TEXT[];
    v_pid UUID;
    v_ref_code VARCHAR(20);
    v_updated_count INT := 0;
    v_status VARCHAR(20);
    v_staff_name TEXT;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can configure partner discovery visibility.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: At least one profile_id is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_grant IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: p_grant flag is required.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_fields := CASE
        WHEN p_grant IS TRUE THEN public.sanitize_discovery_visible_fields(p_fields)
        ELSE NULL
    END;

    IF p_grant IS TRUE AND (v_clean_fields IS NULL OR array_length(v_clean_fields, 1) IS NULL) THEN
        v_clean_fields := ARRAY['gender', 'age', 'marital_status', 'current_city', 'education_level', 'occupation'];
    END IF;

    v_status := CASE WHEN p_grant IS TRUE THEN 'granted' ELSE 'withdrawn' END;

    SELECT COALESCE(up.display_name, 'Rao Nadeem Iqbal')
    INTO v_staff_name
    FROM public.user_profiles up
    WHERE up.user_id = v_caller_id
    LIMIT 1;
    v_staff_name := COALESCE(NULLIF(btrim(v_staff_name), ''), 'Rao Nadeem Iqbal');

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    FOREACH v_pid IN ARRAY p_profile_ids LOOP
        -- Restrict strictly to Nadeem's own profiles (source_partner_id IS NULL)
        UPDATE public.profiles p
        SET discovery_visible_fields = v_clean_fields,
            updated_at = v_now
        WHERE p.id = v_pid
          AND p.source_partner_id IS NULL
        RETURNING p.reference_code INTO v_ref_code;

        IF FOUND THEN
            INSERT INTO public.candidate_consents (
                profile_id,
                consent_type,
                is_granted,
                status,
                submitter_relationship,
                submitter_name,
                certified_at
            ) VALUES (
                v_pid,
                'partner_discovery',
                p_grant,
                v_status,
                'other',
                v_staff_name,
                v_now
            );

            v_updated_count := v_updated_count + 1;
        END IF;
    END LOOP;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_DISCOVERY_VISIBILITY_UPDATED',
        'profile_batch',
        NULL,
        jsonb_build_object(
            'updated_count', v_updated_count,
            'granted', p_grant,
            'field_count', COALESCE(array_length(v_clean_fields, 1), 0)
        )
    );

    RETURN jsonb_build_object(
        'updated_count', v_updated_count,
        'granted', p_grant,
        'visible_fields', COALESCE(to_jsonb(v_clean_fields), 'null'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.set_own_profile_discovery_visibility(UUID[], BOOLEAN, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_own_profile_discovery_visibility(UUID[], BOOLEAN, TEXT[]) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Staff-Only: List Own Profiles with Current Discovery Visibility State
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_staff_own_discovery_profiles()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_items JSONB;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Staff access required.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    SELECT COALESCE(jsonb_agg(row_item ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT
            p.created_at,
            jsonb_build_object(
                'id', p.id,
                'reference_code', p.reference_code,
                'full_name', p.full_name,
                'display_name', p.display_name,
                'gender', p.gender,
                'age', p.age,
                'height_display', p.height_display,
                'marital_status', p.marital_status,
                'religion', p.religion,
                'aqeedah', p.aqeedah,
                'caste', p.caste,
                'education_level', p.education_level,
                'occupation', p.occupation,
                'current_city', p.current_city,
                'status', p.status,
                'partner_discovery_granted', public.has_active_partner_discovery_consent(p.id),
                'discovery_visible_fields', COALESCE(to_jsonb(p.discovery_visible_fields), 'null'::jsonb)
            ) AS row_item
        FROM public.profiles p
        WHERE p.source_partner_id IS NULL
          AND p.status <> 'restricted'
    ) sub;

    RETURN jsonb_build_object('items', v_items);
END;
$$;

REVOKE ALL ON FUNCTION public.list_staff_own_discovery_profiles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_staff_own_discovery_profiles() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Update Partner Discovery Search RPC to Respect Per-Profile Visible Fields
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.search_partner_discovery_profiles(
    p_gender TEXT DEFAULT NULL,
    p_city TEXT DEFAULT NULL,
    p_min_age INT DEFAULT NULL,
    p_max_age INT DEFAULT NULL,
    p_marital_status TEXT DEFAULT NULL,
    p_education_level TEXT DEFAULT NULL,
    p_limit INT DEFAULT 20,
    p_offset INT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_effective_limit INT;
    v_effective_offset INT;
    v_gender TEXT;
    v_city TEXT;
    v_marital TEXT;
    v_edu TEXT;
    v_total_count BIGINT;
    v_items JSONB;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required for partner discovery.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_uid) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_partner_has_capability('discover_profiles') THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active partner with discover_profiles capability is required.'
            USING ERRCODE = '42501';
    END IF;

    v_partner_id := public.auth_external_matchmaker_id();
    IF v_partner_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active external partner link required.'
            USING ERRCODE = '42501';
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);
    v_gender := NULLIF(lower(btrim(COALESCE(p_gender, ''))), '');
    v_city := NULLIF(btrim(COALESCE(p_city, '')), '');
    v_marital := NULLIF(lower(btrim(COALESCE(p_marital_status, ''))), '');
    v_edu := NULLIF(btrim(COALESCE(p_education_level, '')), '');

    SELECT COUNT(*)
    INTO v_total_count
    FROM public.profiles p
    WHERE p.status IN ('active', 'approved', 'introduction_authorized')
      AND (p.source_partner_id IS NULL OR p.source_partner_id <> v_partner_id)
      AND public.has_active_partner_discovery_consent(p.id)
      AND (v_gender IS NULL OR p.gender = v_gender)
      AND (v_city IS NULL OR p.current_city ILIKE '%' || v_city || '%')
      AND (p_min_age IS NULL OR p.age >= p_min_age)
      AND (p_max_age IS NULL OR p.age <= p_max_age)
      AND (v_marital IS NULL OR p.marital_status = v_marital)
      AND (v_edu IS NULL OR p.education_level ILIKE '%' || v_edu || '%');

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT (
            jsonb_build_object(
                'id', p.id,
                'reference_code', p.reference_code,
                'source_label', 'Gulistan Network Profile',
                'visible_fields', COALESCE(
                    to_jsonb(p.discovery_visible_fields),
                    to_jsonb(ARRAY['gender', 'age', 'marital_status', 'current_city', 'education_level', 'occupation'])
                )
            )
            || CASE WHEN p.discovery_visible_fields IS NULL OR 'gender' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('gender', p.gender) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NULL OR 'age' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('age', p.age) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'height_display' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('height_display', p.height_display) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NULL OR 'marital_status' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('marital_status', p.marital_status) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'religion' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('religion', p.religion) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'aqeedah' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('aqeedah', p.aqeedah) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'caste' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('caste', p.caste) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'sub_caste' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('sub_caste', p.sub_caste) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NULL OR 'education_level' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('education_level', p.education_level) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'education_field' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('education_field', p.education_field) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NULL OR 'occupation' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('occupation', p.occupation) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'job_title' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('job_title', p.job_title) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'company_or_sector' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('company_or_sector', p.company_or_sector) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'hometown' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('hometown', p.hometown) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NULL OR 'current_city' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('current_city', p.current_city) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'residence_area' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('residence_area', p.residence_area) ELSE '{}'::jsonb END
            || CASE WHEN p.discovery_visible_fields IS NOT NULL AND 'monthly_income_pkr' = ANY(p.discovery_visible_fields)
                    THEN jsonb_build_object('monthly_income_pkr', p.monthly_income_pkr) ELSE '{}'::jsonb END
        ) AS row_item
        FROM public.profiles p
        WHERE p.status IN ('active', 'approved', 'introduction_authorized')
          AND (p.source_partner_id IS NULL OR p.source_partner_id <> v_partner_id)
          AND public.has_active_partner_discovery_consent(p.id)
          AND (v_gender IS NULL OR p.gender = v_gender)
          AND (v_city IS NULL OR p.current_city ILIKE '%' || v_city || '%')
          AND (p_min_age IS NULL OR p.age >= p_min_age)
          AND (p_max_age IS NULL OR p.age <= p_max_age)
          AND (v_marital IS NULL OR p.marital_status = v_marital)
          AND (v_edu IS NULL OR p.education_level ILIKE '%' || v_edu || '%')
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT v_effective_limit
        OFFSET v_effective_offset
    ) sub;

    RETURN jsonb_build_object(
        'items', v_items,
        'total_count', v_total_count,
        'limit', v_effective_limit,
        'offset', v_effective_offset,
        'has_more', (v_effective_offset + jsonb_array_length(v_items)) < v_total_count
    );
END;
$$;

REVOKE ALL ON FUNCTION public.search_partner_discovery_profiles(TEXT, TEXT, INT, INT, TEXT, TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_partner_discovery_profiles(TEXT, TEXT, INT, INT, TEXT, TEXT, INT, INT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. Staff-Only: External Matchmakers Directory + Full Submitted Profiles
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_external_matchmakers_directory()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_items JSONB;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can view the external matchmakers directory.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    SELECT COALESCE(jsonb_agg(mm_row ORDER BY mm_created_at DESC), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT
            em.created_at AS mm_created_at,
            jsonb_build_object(
                'id', em.id,
                'code', em.code,
                'agency_name', em.agency_name,
                'contact_person', em.contact_person,
                'phone', em.phone,
                'email', em.email,
                'city', em.city,
                'status', em.status,
                'commission_model', em.commission_model,
                'referral_count', em.referral_count,
                'terms_json', em.terms_json,
                'joined_at', em.created_at,
                'updated_at', em.updated_at,
                'pending_count', (
                    SELECT COUNT(*) FROM public.profiles p
                    WHERE p.source_partner_id = em.id AND p.status = 'pending_review'
                ),
                'approved_count', (
                    SELECT COUNT(*) FROM public.profiles p
                    WHERE p.source_partner_id = em.id AND p.status IN ('approved', 'active', 'introduction_authorized')
                ),
                'rejected_count', (
                    SELECT COUNT(*) FROM public.profiles p
                    WHERE p.source_partner_id = em.id AND p.status IN ('restricted', 'inactive')
                ),
                'profiles', COALESCE((
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'id', p.id,
                            'reference_code', p.reference_code,
                            'full_name', p.full_name,
                            'display_name', p.display_name,
                            'gender', p.gender,
                            'age', p.age,
                            'height_inches', p.height_inches,
                            'height_display', p.height_display,
                            'marital_status', p.marital_status,
                            'religion', p.religion,
                            'aqeedah', p.aqeedah,
                            'caste', p.caste,
                            'sub_caste', p.sub_caste,
                            'education_level', p.education_level,
                            'education_field', p.education_field,
                            'occupation', p.occupation,
                            'job_title', p.job_title,
                            'company_or_sector', p.company_or_sector,
                            'monthly_income_pkr', p.monthly_income_pkr,
                            'hometown', p.hometown,
                            'current_city', p.current_city,
                            'residence_area', p.residence_area,
                            'contact_person', p.contact_person,
                            'contact_phone', p.contact_phone,
                            'contact_email', p.contact_email,
                            'preferred_contact_method', p.preferred_contact_method,
                            'photo_permission_granted', p.photo_permission_granted,
                            'representative_consent_certified', p.representative_consent_certified,
                            'status', p.status,
                            'source', p.source,
                            'source_partner_id', p.source_partner_id,
                            'source_partner_name', em.contact_person,
                            'source_partner_agency', em.agency_name,
                            'source_partner_city', em.city,
                            'source_partner_code', em.code,
                            'internal_notes', p.internal_notes,
                            'created_at', p.created_at,
                            'updated_at', p.updated_at
                        )
                        ORDER BY p.created_at DESC, p.id DESC
                    )
                    FROM public.profiles p
                    WHERE p.source_partner_id = em.id
                ), '[]'::jsonb)
            ) AS mm_row
        FROM public.external_matchmakers em
    ) sub;

    RETURN jsonb_build_object('items', v_items);
END;
$$;

REVOKE ALL ON FUNCTION public.list_external_matchmakers_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_external_matchmakers_directory() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
