-- ==============================================================================
-- Migration: 00055_archive_delete_and_partner_controls.sql
-- Purpose: Refactoring requirements (refactoring.md):
--   1. archive_profile_secure(p_profile_id UUID)
--      Staff can archive any profile; external partners can archive their own.
--      Sets status = 'inactive' (reversible archive).
--   2. delete_profile_secure(p_profile_id UUID)
--      Staff can permanently delete any profile; external partners can delete
--      their own submitted profiles. Safely clears non-cascading references.
--   3. set_external_matchmaker_status(p_matchmaker_id UUID, p_status TEXT)
--      Staff-only RPC to restrict/suspend/deactivate/reactivate any external
--      matchmaker (even if previously approved) and sync their login link.
--   4. remove_external_matchmaker(p_matchmaker_id UUID)
--      Staff-only RPC to revoke login and remove partner if no profiles remain,
--      or permanently suspend/deactivate with revoked access if profiles exist.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Archive Profile (Staff or Owning External Matchmaker)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.archive_profile_secure(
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
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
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
                RAISE EXCEPTION 'UNAUTHORIZED: Not permitted to archive profiles.' USING ERRCODE = '42501';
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
        RAISE EXCEPTION 'UNAUTHORIZED: You can only archive profiles submitted by you.' USING ERRCODE = '42501';
    END IF;

    UPDATE public.profiles
    SET status = 'inactive',
        updated_at = v_now
    WHERE id = p_profile_id;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_uid,
        CASE WHEN v_is_staff THEN 'matchmaker' ELSE 'external_partner' END,
        'PROFILE_ARCHIVED',
        'profile',
        v_profile.reference_code,
        jsonb_build_object('from_status', v_profile.status, 'to_status', 'inactive')
    );

    RETURN jsonb_build_object('id', p_profile_id, 'reference_code', v_profile.reference_code, 'status', 'inactive');
END;
$$;

REVOKE ALL ON FUNCTION public.archive_profile_secure(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_profile_secure(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Delete Profile (Staff or Owning External Matchmaker)
-- ------------------------------------------------------------------------------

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

    -- Clean up non-cascading FK references before deleting the profile
    DELETE FROM public.external_match_requests
    WHERE partner_owned_profile_id = p_profile_id OR network_profile_id = p_profile_id;

    DELETE FROM public.match_cases
    WHERE profile_a_id = p_profile_id OR profile_b_id = p_profile_id;

    UPDATE public.follow_ups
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

-- ------------------------------------------------------------------------------
-- 3. Staff-Only: Restrict / Suspend / Deactivate / Reactivate External Matchmaker
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_external_matchmaker_status(
    p_matchmaker_id UUID,
    p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_status TEXT := lower(btrim(COALESCE(p_status, '')));
    v_mm public.external_matchmakers%ROWTYPE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501';
        END IF;
        IF NOT public.auth_is_account_active(v_uid) OR NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Staff access required.' USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_status NOT IN ('active', 'suspended', 'inactive') THEN
        RAISE EXCEPTION 'INVALID_INPUT: status must be active, suspended, or inactive.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_mm FROM public.external_matchmakers WHERE id = p_matchmaker_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: External matchmaker not found.' USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.external_matchmakers
    SET status = v_status,
        updated_at = v_now
    WHERE id = p_matchmaker_id;

    UPDATE public.external_matchmaker_users
    SET status = CASE WHEN v_status = 'active' THEN 'active' ELSE 'suspended' END,
        updated_at = v_now
    WHERE external_matchmaker_id = p_matchmaker_id
      AND status <> 'revoked';

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_uid,
        'matchmaker',
        'EMM_PARTNER_STATUS_UPDATED',
        'external_matchmaker',
        v_mm.code,
        jsonb_build_object('from_status', v_mm.status, 'to_status', v_status)
    );

    RETURN jsonb_build_object('id', p_matchmaker_id, 'code', v_mm.code, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.set_external_matchmaker_status(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_external_matchmaker_status(UUID, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Staff-Only: Remove External Matchmaker (Revokes access; deletes if unlinked)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.remove_external_matchmaker(
    p_matchmaker_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_mm public.external_matchmakers%ROWTYPE;
    v_profile_count INT := 0;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF auth.role() <> 'service_role' THEN
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501';
        END IF;
        IF NOT public.auth_is_account_active(v_uid) OR NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Staff access required.' USING ERRCODE = '42501';
        END IF;
    END IF;

    SELECT * INTO v_mm FROM public.external_matchmakers WHERE id = p_matchmaker_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: External matchmaker not found.' USING ERRCODE = 'P0002';
    END IF;

    -- Always revoke partner portal login access immediately
    UPDATE public.external_matchmaker_users
    SET status = 'revoked',
        can_submit_profiles = FALSE,
        can_discover_profiles = FALSE,
        can_request_matches = FALSE,
        can_view_own_finance = FALSE,
        revoked_at = v_now,
        revoked_by = v_uid,
        updated_at = v_now
    WHERE external_matchmaker_id = p_matchmaker_id;

    SELECT COUNT(*)::int INTO v_profile_count
    FROM public.profiles
    WHERE source_partner_id = p_matchmaker_id;

    IF v_profile_count = 0 THEN
        DELETE FROM public.external_matchmaker_users WHERE external_matchmaker_id = p_matchmaker_id;
        DELETE FROM public.external_matchmakers WHERE id = p_matchmaker_id;

        INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
        VALUES (v_uid, 'matchmaker', 'EMM_PARTNER_REMOVED', 'external_matchmaker', v_mm.code, jsonb_build_object('mode', 'deleted'));

        RETURN jsonb_build_object('id', p_matchmaker_id, 'mode', 'deleted', 'status', 'removed');
    ELSE
        UPDATE public.external_matchmakers
        SET status = 'suspended',
            updated_at = v_now
        WHERE id = p_matchmaker_id;

        INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
        VALUES (v_uid, 'matchmaker', 'EMM_PARTNER_REMOVED', 'external_matchmaker', v_mm.code, jsonb_build_object('mode', 'suspended_revoked', 'profiles_retained', v_profile_count));

        RETURN jsonb_build_object('id', p_matchmaker_id, 'mode', 'suspended_revoked', 'status', 'suspended', 'profiles_retained', v_profile_count);
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_external_matchmaker(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_external_matchmaker(UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
