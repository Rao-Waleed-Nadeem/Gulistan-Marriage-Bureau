-- ==============================================================================
-- Migration: 00060_hide_archived_and_block_active_requests.sql
-- Purpose: Refactoring requirements (refactoring.md):
--   1. list_external_matchmakers_directory() hides archived (`inactive`)
--      partner profiles completely from Nadeem.
--   2. archive_profile_secure() and delete_profile_secure() block archiving
--      or deleting a profile while an active match request exists for it
--      (requires withdrawing the request first).
--   3. list_external_match_requests() includes partner contact_person,
--      agency_name, and city for a clear staff review panel.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Hide archived (`inactive`) profiles from Nadeem's External Matchmakers Directory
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
                    WHERE p.source_partner_id = em.id AND p.status = 'restricted'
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
                      AND p.status <> 'inactive'
                ), '[]'::jsonb)
            ) AS mm_row
        FROM public.external_matchmakers em
    ) sub;

    RETURN jsonb_build_object('items', v_items);
END;
$$;

REVOKE ALL ON FUNCTION public.list_external_matchmakers_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_external_matchmakers_directory() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Block Archive while an active match request exists for the profile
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
    v_role_label TEXT;
    v_active_req_count INT := 0;
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501'; END IF;
        IF NOT public.auth_is_account_active(v_uid) THEN RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.' USING ERRCODE = '42501'; END IF;
        v_is_staff := public.auth_is_staff();
        IF NOT v_is_staff THEN
            v_partner_id := public.auth_external_matchmaker_id();
        END IF;
    ELSE
        v_is_staff := TRUE;
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Profile not found.' USING ERRCODE = 'P0002'; END IF;

    IF v_is_staff AND auth.role() <> 'service_role' THEN
        IF v_profile.source_partner_id IS NOT NULL OR v_profile.source NOT IN ('walk_in', 'phone_referral') THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Staff can only archive their own bureau profiles.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'matchmaker';
    ELSIF v_partner_id IS NOT NULL THEN
        IF v_profile.source_partner_id IS DISTINCT FROM v_partner_id THEN
            RAISE EXCEPTION 'UNAUTHORIZED: External matchmakers can only archive their own profiles.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'external_partner';
    ELSIF auth.role() = 'service_role' THEN
        v_role_label := 'service_role';
    ELSE
        IF v_profile.source_partner_id IS NOT NULL OR v_profile.source <> 'direct_web' OR v_profile.created_by IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Customers can only archive their own profile.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'customer';
    END IF;

    SELECT COUNT(*)::int INTO v_active_req_count
    FROM public.external_match_requests r
    WHERE (r.partner_owned_profile_id = p_profile_id OR r.network_profile_id = p_profile_id)
      AND r.status NOT IN ('withdrawn', 'rejected', 'closed_duplicate', 'completed');

    IF v_active_req_count > 0 THEN
        RAISE EXCEPTION 'ACTIVE_MATCH_REQUEST_EXISTS: Please withdraw the active match request before archiving this profile.'
            USING ERRCODE = '22023';
    END IF;

    IF v_profile.status = 'inactive' THEN
        RETURN jsonb_build_object('id', p_profile_id, 'reference_code', v_profile.reference_code, 'status', 'inactive', 'pre_archive_status', v_profile.pre_archive_status);
    END IF;

    UPDATE public.profiles
    SET pre_archive_status = v_profile.status,
        status = 'inactive',
        updated_at = v_now
    WHERE id = p_profile_id;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (v_uid, v_role_label, 'PROFILE_ARCHIVED', 'profile', v_profile.reference_code,
            jsonb_build_object('from_status', v_profile.status, 'to_status', 'inactive'));

    RETURN jsonb_build_object('id', p_profile_id, 'reference_code', v_profile.reference_code, 'status', 'inactive', 'pre_archive_status', v_profile.status);
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Block Delete while an active match request exists for the profile
-- ------------------------------------------------------------------------------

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
    v_role_label TEXT;
    v_active_req_count INT := 0;
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF v_uid IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501'; END IF;
        IF NOT public.auth_is_account_active(v_uid) THEN RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.' USING ERRCODE = '42501'; END IF;
        v_is_staff := public.auth_is_staff();
        IF NOT v_is_staff THEN
            v_partner_id := public.auth_external_matchmaker_id();
        END IF;
    ELSE
        v_is_staff := TRUE;
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: Profile not found.' USING ERRCODE = 'P0002'; END IF;

    IF v_is_staff AND auth.role() <> 'service_role' THEN
        IF v_profile.source_partner_id IS NOT NULL OR v_profile.source NOT IN ('walk_in', 'phone_referral') THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Staff can only delete their own bureau profiles.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'matchmaker';
    ELSIF v_partner_id IS NOT NULL THEN
        IF v_profile.source_partner_id IS DISTINCT FROM v_partner_id THEN
            RAISE EXCEPTION 'UNAUTHORIZED: External matchmakers can only delete their own profiles.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'external_partner';
    ELSIF auth.role() = 'service_role' THEN
        v_role_label := 'service_role';
    ELSE
        IF v_profile.source_partner_id IS NOT NULL OR v_profile.source <> 'direct_web' OR v_profile.created_by IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Customers can only delete their own profile.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'customer';
    END IF;

    SELECT COUNT(*)::int INTO v_active_req_count
    FROM public.external_match_requests r
    WHERE (r.partner_owned_profile_id = p_profile_id OR r.network_profile_id = p_profile_id)
      AND r.status NOT IN ('withdrawn', 'rejected', 'closed_duplicate', 'completed');

    IF v_active_req_count > 0 THEN
        RAISE EXCEPTION 'ACTIVE_MATCH_REQUEST_EXISTS: Please withdraw the active match request before deleting this profile.'
            USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.notifications
    WHERE resource_type IN ('emm_partner_profile', 'profile')
      AND (resource_id = v_profile.reference_code OR resource_id = v_profile.id::text);

    DELETE FROM public.external_match_requests
    WHERE partner_owned_profile_id = p_profile_id OR network_profile_id = p_profile_id;

    DELETE FROM public.match_cases
    WHERE profile_a_id = p_profile_id OR profile_b_id = p_profile_id;

    UPDATE public.crm_follow_ups SET profile_id = NULL WHERE profile_id = p_profile_id;

    DELETE FROM public.profiles WHERE id = p_profile_id;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (v_uid, v_role_label, 'PROFILE_DELETED', 'profile', v_profile.reference_code,
            jsonb_build_object('previous_status', v_profile.status));

    RETURN jsonb_build_object('deleted', TRUE, 'id', p_profile_id, 'reference_code', v_profile.reference_code);
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Enrich staff list_external_match_requests() with partner name/agency/city
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_external_match_requests(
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
    v_effective_limit INT;
    v_effective_offset INT;
    v_total_count BIGINT;
    v_items JSONB;
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501'; END IF;
        IF NOT public.auth_is_account_active(auth.uid()) THEN RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.' USING ERRCODE = '42501'; END IF;
        IF NOT public.auth_is_staff() THEN RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can view partner match requests.' USING ERRCODE = '42501'; END IF;
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);

    SELECT COUNT(*) INTO v_total_count
    FROM public.external_match_requests r
    WHERE (p_status IS NULL OR r.status = p_status);

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', r.id,
            'reference_code', r.reference_code,
            'requesting_partner_id', r.requesting_partner_id,
            'requesting_partner_name', em.contact_person,
            'requesting_partner_agency', em.agency_name,
            'requesting_partner_code', em.code,
            'requesting_partner_city', em.city,
            'partner_owned_profile_id', r.partner_owned_profile_id,
            'own_profile_ref', own_p.reference_code,
            'own_profile_name', own_p.full_name,
            'own_profile_summary', format('%s · %s yrs · %s', own_p.gender, own_p.age, own_p.current_city),
            'network_profile_id', r.network_profile_id,
            'network_profile_ref', net_p.reference_code,
            'network_profile_name', net_p.full_name,
            'network_profile_summary', format('%s · %s yrs · %s', net_p.gender, net_p.age, net_p.current_city),
            'network_source_partner_id', net_p.source_partner_id,
            'status', r.status,
            'requester_note', r.requester_note,
            'safe_feedback', r.safe_feedback,
            'internal_review_note', r.internal_review_note,
            'linked_match_case_id', r.linked_match_case_id,
            'reviewed_by', r.reviewed_by,
            'reviewed_at', r.reviewed_at,
            'created_at', r.created_at,
            'updated_at', r.updated_at
        ) AS row_item
        FROM public.external_match_requests r
        INNER JOIN public.external_matchmakers em ON em.id = r.requesting_partner_id
        INNER JOIN public.profiles own_p ON own_p.id = r.partner_owned_profile_id
        INNER JOIN public.profiles net_p ON net_p.id = r.network_profile_id
        WHERE (p_status IS NULL OR r.status = p_status)
        ORDER BY r.created_at DESC, r.id DESC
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

NOTIFY pgrst, 'reload schema';

COMMIT;
