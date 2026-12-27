-- ==============================================================================
-- Migration: 00040_partner_profile_management.sql
-- Task: EMM-021 (GMB-EMM Phase 2 — Partner Profile Management)
-- Requirements: BR-03, BR-10, GMB-EMM-04 §3/§7, Owner Decision 9.7 #5
-- Description:
--   Adds list_my_partner_profiles() (strictly scoped to source_partner_id,
--   excluding bureau-only internal_notes) and update_my_partner_profile()
--   (allowlisted edits only; material edits on approved/active profiles
--   automatically return the profile to pending_review for Nadeem re-review).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Partner-Scoped Own Profiles Listing RPC (Excludes internal_notes)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_my_partner_profiles(
    p_status TEXT DEFAULT NULL,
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
    v_total_count BIGINT;
    v_items JSONB;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_uid) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    v_partner_id := public.auth_external_matchmaker_id();
    IF v_partner_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active external partner link required.'
            USING ERRCODE = '42501';
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);

    SELECT COUNT(*)
    INTO v_total_count
    FROM public.profiles p
    WHERE p.source_partner_id = v_partner_id
      AND (p_status IS NULL OR p.status = p_status);

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', p.id,
            'reference_code', p.reference_code,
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
            'created_at', p.created_at,
            'updated_at', p.updated_at
        ) AS row_item
        FROM public.profiles p
        WHERE p.source_partner_id = v_partner_id
          AND (p_status IS NULL OR p.status = p_status)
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

REVOKE ALL ON FUNCTION public.list_my_partner_profiles(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_partner_profiles(TEXT, INT, INT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Partner-Scoped Audited Profile Edit RPC (Triggers Re-Review on Material Edit)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_my_partner_profile(
    p_profile_id UUID,
    p_patch JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_profile public.profiles%ROWTYPE;
    v_re_review BOOLEAN := FALSE;
    v_new_status VARCHAR(40);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_updated public.profiles%ROWTYPE;
    v_has_material_field BOOLEAN := FALSE;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.'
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
        RAISE EXCEPTION 'UNAUTHORIZED: Active external partner link required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_profile_id IS NULL OR p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
        RAISE EXCEPTION 'INVALID_INPUT: profile_id and JSON object patch are required.'
            USING ERRCODE = '22023';
    END IF;

    -- Scoped lock: fails closed without leaking existence of other partners' profiles
    SELECT *
    INTO v_profile
    FROM public.profiles
    WHERE id = p_profile_id
      AND source_partner_id = v_partner_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Profile not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_profile.status IN ('restricted', 'inactive') THEN
        RAISE EXCEPTION 'INVALID_STATE: Profiles in status % cannot be edited by partner.', v_profile.status
            USING ERRCODE = '22023';
    END IF;

    -- Owner Decision 9.7 #5: Material matching/disclosure edits return approved profiles to pending_review
    v_has_material_field := (
        p_patch ? 'age'
        OR p_patch ? 'height_inches'
        OR p_patch ? 'marital_status'
        OR p_patch ? 'religion'
        OR p_patch ? 'aqeedah'
        OR p_patch ? 'caste'
        OR p_patch ? 'sub_caste'
        OR p_patch ? 'education_level'
        OR p_patch ? 'education_field'
        OR p_patch ? 'occupation'
        OR p_patch ? 'job_title'
        OR p_patch ? 'monthly_income_pkr'
        OR p_patch ? 'hometown'
        OR p_patch ? 'current_city'
        OR p_patch ? 'residence_area'
    );

    v_re_review := v_has_material_field AND v_profile.status IN ('approved', 'active', 'introduction_authorized');
    v_new_status := CASE WHEN v_re_review THEN 'pending_review' ELSE v_profile.status END;

    -- Strictly allowlisted field updates; NEVER touches source_partner_id, internal_notes,
    -- assigned_matchmaker_id, source, or photo_permission_granted.
    UPDATE public.profiles
    SET display_name = COALESCE(NULLIF(btrim(p_patch->>'display_name'), ''), display_name),
        age = CASE WHEN p_patch ? 'age' THEN (p_patch->>'age')::INT ELSE age END,
        height_inches = CASE WHEN p_patch ? 'height_inches' THEN (p_patch->>'height_inches')::INT ELSE height_inches END,
        height_display = CASE WHEN p_patch ? 'height_display' THEN COALESCE(NULLIF(btrim(p_patch->>'height_display'), ''), height_display) ELSE height_display END,
        marital_status = CASE WHEN p_patch ? 'marital_status' THEN lower(btrim(p_patch->>'marital_status')) ELSE marital_status END,
        religion = CASE WHEN p_patch ? 'religion' THEN COALESCE(NULLIF(btrim(p_patch->>'religion'), ''), religion) ELSE religion END,
        aqeedah = CASE WHEN p_patch ? 'aqeedah' THEN COALESCE(NULLIF(btrim(p_patch->>'aqeedah'), ''), aqeedah) ELSE aqeedah END,
        caste = CASE WHEN p_patch ? 'caste' THEN COALESCE(NULLIF(btrim(p_patch->>'caste'), ''), caste) ELSE caste END,
        sub_caste = CASE WHEN p_patch ? 'sub_caste' THEN NULLIF(btrim(p_patch->>'sub_caste'), '') ELSE sub_caste END,
        education_level = CASE WHEN p_patch ? 'education_level' THEN COALESCE(NULLIF(btrim(p_patch->>'education_level'), ''), education_level) ELSE education_level END,
        education_field = CASE WHEN p_patch ? 'education_field' THEN COALESCE(NULLIF(btrim(p_patch->>'education_field'), ''), education_field) ELSE education_field END,
        occupation = CASE WHEN p_patch ? 'occupation' THEN COALESCE(NULLIF(btrim(p_patch->>'occupation'), ''), occupation) ELSE occupation END,
        job_title = CASE WHEN p_patch ? 'job_title' THEN COALESCE(NULLIF(btrim(p_patch->>'job_title'), ''), job_title) ELSE job_title END,
        company_or_sector = CASE WHEN p_patch ? 'company_or_sector' THEN NULLIF(btrim(p_patch->>'company_or_sector'), '') ELSE company_or_sector END,
        monthly_income_pkr = CASE WHEN p_patch ? 'monthly_income_pkr' THEN NULLIF(btrim(p_patch->>'monthly_income_pkr'), '')::NUMERIC(12, 2) ELSE monthly_income_pkr END,
        hometown = CASE WHEN p_patch ? 'hometown' THEN COALESCE(NULLIF(btrim(p_patch->>'hometown'), ''), hometown) ELSE hometown END,
        current_city = CASE WHEN p_patch ? 'current_city' THEN COALESCE(NULLIF(btrim(p_patch->>'current_city'), ''), current_city) ELSE current_city END,
        residence_area = CASE WHEN p_patch ? 'residence_area' THEN COALESCE(NULLIF(btrim(p_patch->>'residence_area'), ''), residence_area) ELSE residence_area END,
        contact_person = CASE WHEN p_patch ? 'contact_person' THEN COALESCE(NULLIF(btrim(p_patch->>'contact_person'), ''), contact_person) ELSE contact_person END,
        contact_phone = CASE WHEN p_patch ? 'contact_phone' THEN COALESCE(NULLIF(btrim(p_patch->>'contact_phone'), ''), contact_phone) ELSE contact_phone END,
        contact_email = CASE WHEN p_patch ? 'contact_email' THEN NULLIF(btrim(p_patch->>'contact_email'), '') ELSE contact_email END,
        status = v_new_status,
        updated_at = v_now
    WHERE id = p_profile_id
      AND source_partner_id = v_partner_id
    RETURNING * INTO v_updated;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_PARTNER_PROFILE_UPDATED',
        'profile:' || v_updated.reference_code,
        format('re_review_triggered=%s; status=%s', v_re_review, v_updated.status)
    );

    RETURN jsonb_build_object(
        'id', v_updated.id,
        'reference_code', v_updated.reference_code,
        'status', v_updated.status,
        're_review_triggered', v_re_review,
        'updated_at', v_updated.updated_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_partner_profile(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_partner_profile(UUID, JSONB) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
