-- ==============================================================================
-- Migration: 00056_fix_delete_profile_crm_follow_ups.sql
-- Purpose: Fixes table name inside delete_profile_secure() from `public.follow_ups`
--          to the real schema table `public.crm_follow_ups` (Migration 00003).
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.delete_profile_secure(
    p_profile_id UUID
)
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
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501';
        END IF;
        IF NOT public.auth_is_account_active(v_uid) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.' USING ERRCODE = '42501';
        END IF;
        v_is_staff := public.auth_is_staff();
        IF NOT v_is_staff THEN
            v_partner_id := public.auth_external_matchmaker_id();
            IF v_partner_id IS NULL THEN
                RAISE EXCEPTION 'UNAUTHORIZED: Not permitted to delete profiles.' USING ERRCODE = '42501';
            END IF;
        END IF;
    ELSE
        v_is_staff := TRUE;
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Profile not found.' USING ERRCODE = 'P0002';
    END IF;

    IF NOT v_is_staff AND v_profile.source_partner_id IS DISTINCT FROM v_partner_id THEN
        RAISE EXCEPTION 'UNAUTHORIZED: You can only delete profiles submitted by you.' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.external_match_requests
    WHERE partner_owned_profile_id = p_profile_id OR network_profile_id = p_profile_id;

    DELETE FROM public.match_cases
    WHERE profile_a_id = p_profile_id OR profile_b_id = p_profile_id;

    UPDATE public.crm_follow_ups
    SET profile_id = NULL
    WHERE profile_id = p_profile_id;

    DELETE FROM public.profiles WHERE id = p_profile_id;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_uid,
        CASE WHEN v_is_staff THEN 'matchmaker' ELSE 'external_partner' END,
        'PROFILE_DELETED',
        'profile',
        v_profile.reference_code,
        jsonb_build_object('previous_status', v_profile.status)
    );

    RETURN jsonb_build_object('deleted', TRUE, 'id', p_profile_id, 'reference_code', v_profile.reference_code);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_profile_secure(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_profile_secure(UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
