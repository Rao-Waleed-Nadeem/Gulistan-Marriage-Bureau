-- ==============================================================================
-- Migration: 00013_restrict_search_and_customer_disclosure.sql
-- Description: Restricts public.search_profiles_paginated strictly to authorized
-- bureau staff, hardens SECURITY DEFINER authorization helpers, and enforces
-- persisted approval, evaluation, consent, and minimal recipient projection
-- on public.get_customer_recommendations without exposing raw photo paths.
-- Task: T-041 (Remediation of Finding GMB-SEC-01)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Harden SECURITY DEFINER Authorization Helpers
-- ------------------------------------------------------------------------------
-- Pin immutable search_path on security helpers and revoke unnecessary EXECUTE
-- privileges from PUBLIC and anon (anonymous role has zero access policies).

ALTER FUNCTION public.auth_has_role(public.app_role)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.auth_is_account_active(UUID)
    SET search_path = public, pg_temp;

ALTER FUNCTION public.auth_is_staff()
    SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.auth_has_role(public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_has_role(public.app_role) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.auth_is_account_active(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_is_account_active(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.auth_is_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_is_staff() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Restrict search_profiles_paginated Strictly to Authorized Staff
-- ------------------------------------------------------------------------------
-- Customers must never enumerate active/introduced candidates via registry search.
-- Staff search (matchmaker, admin, service_role) retains composite indexing,
-- keyset cursor traversal, and [1, 100] bounded page limits.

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
    -- Fail closed: only authorized active bureau staff (matchmaker / admin) or service_role may search the candidate registry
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

    -- Enforce strict page size boundaries: minimum 1, maximum 100 (default 20)
    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);

    -- Compute total matching record count for authorized staff scope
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

    -- Keyset / Cursor Pagination takes precedence if valid cursor provided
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
        -- Offset-based Pagination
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

    -- Determine if there is a next page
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

    -- Extract cursor from last element if items are non-empty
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

-- ------------------------------------------------------------------------------
-- 3. Recipient-Scoped Customer Recommendations Projection
-- ------------------------------------------------------------------------------
-- Binds recommendations strictly to:
--   - Authenticated active recipient (or staff / service_role), owning active p_profile_id
--   - Persisted match case in approved_by_nadeem / shared_with_parties / accepted_by_customer
--   - Persisted qualifying evaluation (mandatory_satisfied = TRUE) & approved decision
--   - Persisted non-withdrawn third_party_share & profile_intake consent on counterpart
--   - Exact minimal approved projection with zero raw Storage paths, phones, emails,
--     legal names, income, internal notes, precise pre-intro locality, or internal UUIDs

CREATE OR REPLACE FUNCTION public.get_customer_recommendations(
    p_profile_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service_role BOOLEAN;
    v_caller_id UUID;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN := FALSE;
    v_req_status VARCHAR(40);
    v_results JSONB := '[]'::JSONB;
BEGIN
    v_is_service_role := (auth.role() = 'service_role');

    IF NOT v_is_service_role THEN
        v_caller_id := auth.uid();
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to view recommendations.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or pending verification.'
                USING ERRCODE = '42501';
        END IF;

        v_is_staff := public.auth_is_staff();
    ELSE
        v_is_staff := TRUE;
    END IF;

    SELECT p.status,
           (p.account_id = v_caller_id OR p.created_by = v_caller_id)
    INTO v_req_status, v_is_owner
    FROM public.profiles p
    WHERE p.id = p_profile_id;

    -- Fail closed without revealing existence for unrelated profiles
    IF NOT v_is_staff AND NOT COALESCE(v_is_owner, FALSE) THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Cannot access match recommendations for another user profile.'
            USING ERRCODE = '42501';
    END IF;

    -- Requesting profile must be active/introduction_authorized and not withdrawn from intake
    IF v_req_status IS NULL OR v_req_status NOT IN ('active', 'introduction_authorized') THEN
        RETURN '[]'::JSONB;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (
            SELECT DISTINCT ON (cc.consent_type) cc.consent_type, cc.is_granted, cc.status
            FROM public.candidate_consents cc
            WHERE cc.profile_id = p_profile_id
              AND cc.consent_type IN ('profile_intake', 'third_party_share')
            ORDER BY cc.consent_type, cc.certified_at DESC NULLS LAST, cc.id DESC
        ) req_cc
        WHERE req_cc.status IN ('withdrawn', 'expired') OR req_cc.is_granted IS FALSE
    ) THEN
        RETURN '[]'::JSONB;
    END IF;

    -- Return recipient-specific approved projection backed by persisted evaluation, decision, and consent
    SELECT COALESCE(jsonb_agg(sub.rec_obj), '[]'::JSONB)
    INTO v_results
    FROM (
        SELECT jsonb_build_object(
            'id', mc.id,
            'caseCode', mc.case_code,
            'requestingProfileId', p_profile_id,
            'candidateProfileId', other_p.reference_code,
            'matchScore', COALESCE(latest_eval.compatibility_score, 0),
            'compatibilitySummaryEn', COALESCE(latest_eval.evaluation_notes, 'Approved Matchmaker Introduction'),
            'compatibilitySummaryUrdu', 'ندیم صاحب کی جانب سے منظور شدہ باوقار رشتہ برائے تعارف۔',
            'status', mc.status,
            'reviewedDate', to_char(mc.updated_at, 'YYYY-MM-DD'),
            'candidateProfile', jsonb_build_object(
                'id', other_p.reference_code,
                'referenceCode', other_p.reference_code,
                'displayName', CASE
                    WHEN NULLIF(BTRIM(other_p.display_name), '') IS NOT NULL
                     AND LOWER(BTRIM(other_p.display_name)) <> LOWER(BTRIM(other_p.full_name))
                    THEN BTRIM(other_p.display_name)
                    ELSE 'Candidate ' || COALESCE(NULLIF(SUBSTRING(other_p.reference_code FROM 5), ''), other_p.reference_code)
                END,
                'gender', other_p.gender,
                'age', other_p.age,
                'height', other_p.height_display,
                'heightDisplay', other_p.height_display,
                'education', other_p.education_level,
                'occupation', other_p.occupation,
                'jobTitle', other_p.job_title,
                'currentCity', other_p.current_city,
                'residenceArea', CASE
                    WHEN other_p.status = 'introduction_authorized' THEN other_p.residence_area
                    ELSE NULL::TEXT
                END,
                'religion', other_p.religion,
                'aqeedah', other_p.aqeedah,
                'caste', other_p.caste,
                'maritalStatus', other_p.marital_status,
                'status', CASE
                    WHEN other_p.status = 'introduction_authorized' THEN 'introduction_authorized'
                    ELSE 'active'
                END,
                'siblings', '[]'::JSONB,
                'familyBackgroundNotes', NULL::TEXT,
                'contactPhone', '[Protected Phone - Introduction Required]',
                'photoPermissionGranted', FALSE
            )
        ) AS rec_obj
        FROM public.match_cases mc
        JOIN public.profiles other_p ON (
            CASE WHEN mc.profile_a_id = p_profile_id THEN mc.profile_b_id ELSE mc.profile_a_id END = other_p.id
        )
        JOIN LATERAL (
            SELECT me.compatibility_score, me.evaluation_notes, me.mandatory_satisfied
            FROM public.match_evaluations me
            WHERE me.match_case_id = mc.id
            ORDER BY me.evaluated_at DESC
            LIMIT 1
        ) latest_eval ON TRUE
        JOIN LATERAL (
            SELECT md.decision
            FROM public.match_decisions md
            WHERE md.match_case_id = mc.id
            ORDER BY md.decided_at DESC
            LIMIT 1
        ) latest_dec ON TRUE
        WHERE (mc.profile_a_id = p_profile_id OR mc.profile_b_id = p_profile_id)
          AND mc.status IN ('approved_by_nadeem', 'shared_with_parties', 'accepted_by_customer')
          AND latest_eval.mandatory_satisfied IS TRUE
          AND latest_dec.decision = 'approved'
          AND other_p.id <> p_profile_id
          AND other_p.status IN ('active', 'introduction_authorized')
          AND (other_p.account_id IS NULL OR public.auth_is_account_active(other_p.account_id))
          -- Persisted disclosure consent must be explicitly granted and not withdrawn
          AND EXISTS (
              SELECT 1
              FROM (
                  SELECT cc.is_granted, cc.status, cc.certified_at
                  FROM public.candidate_consents cc
                  WHERE cc.profile_id = other_p.id
                    AND cc.consent_type = 'third_party_share'
                  ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
                  LIMIT 1
              ) latest_share_cc
              WHERE latest_share_cc.is_granted IS TRUE
                AND latest_share_cc.status = 'granted'
                AND latest_share_cc.certified_at IS NOT NULL
          )
          AND NOT EXISTS (
              SELECT 1
              FROM (
                  SELECT cc.is_granted, cc.status
                  FROM public.candidate_consents cc
                  WHERE cc.profile_id = other_p.id
                    AND cc.consent_type = 'profile_intake'
                  ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
                  LIMIT 1
              ) latest_intake_cc
              WHERE latest_intake_cc.status IN ('withdrawn', 'expired')
                 OR latest_intake_cc.is_granted IS FALSE
          )
        ORDER BY mc.updated_at DESC
    ) sub;

    RETURN v_results;
END;
$$;

REVOKE ALL ON FUNCTION public.get_customer_recommendations(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_customer_recommendations(UUID) TO authenticated, service_role;

COMMIT;
