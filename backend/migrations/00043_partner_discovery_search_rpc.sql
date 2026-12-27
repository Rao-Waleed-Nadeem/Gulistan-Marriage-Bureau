-- ==============================================================================
-- Migration: 00043_partner_discovery_search_rpc.sql
-- Task: EMM-031 (GMB-EMM Phase 3 — Safe Discovery Backend Projection)
-- Requirements: BR-05, BR-06, GMB-EMM-04 §3/§5, Owner Decision 9.7 #3/#4
-- Description:
--   Adds dedicated allowlisted search_partner_discovery_profiles() RPC for
--   active external partners with `discover_profiles` capability.
--   Does NOT modify or widen staff-only search_profiles_paginated().
--   Enforces query-time status='active', explicit partner_discovery consent,
--   excludes caller's own profiles, masks source identity with neutral label
--   'Gulistan Network Profile', and returns zero PII/photos/income/notes.
-- ==============================================================================

BEGIN;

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
    WHERE p.status = 'active'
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
        -- Strict allowlist per Owner Decision 9.7 #4: no names, phones, emails,
        -- exact addresses, photos, income, internal notes, or source partner ID.
        SELECT jsonb_build_object(
            'id', p.id,
            'reference_code', p.reference_code,
            'gender', p.gender,
            'age', p.age,
            'marital_status', p.marital_status,
            'current_city', p.current_city,
            'education_level', p.education_level,
            'occupation', p.occupation,
            'source_label', 'Gulistan Network Profile'
        ) AS row_item
        FROM public.profiles p
        WHERE p.status = 'active'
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

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
