-- ==============================================================================
-- Migration: 00059_strict_ownership_restore_and_notif_sync.sql
-- Purpose: Refactoring requirements (refactoring.md):
--   1. Adds pre_archive_status VARCHAR(40) NULL on public.profiles so restoring
--      an archived profile restores its EXACT previous status (approved/active/etc.).
--   2. Strict ownership enforcement for Archive, Restore, and Delete across all
--      3 roles (Nadeem/staff = walk_in/phone_referral only; External Matchmaker
--      = own submitted profiles only; Customer = own direct_web profile only).
--   3. delete_profile_secure() deletes all notifications referencing the deleted
--      profile.
--   4. review_partner_profile() always resolves partner recipient user ID via
--      external_matchmaker_users fallback when submitted_by_partner_user_id is
--      NULL so Nadeem's approvals & status changes ALWAYS notify the partner.
--   5. list_my_notifications() adds profile_available BOOLEAN so archived
--      profile notifications render disabled with "currently not available".
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Preserve previous status before archive
-- ------------------------------------------------------------------------------

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS pre_archive_status VARCHAR(40) NULL;

-- ------------------------------------------------------------------------------
-- 2. Strict-ownership Archive RPC (preserves pre_archive_status)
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

    -- Enforce strict ownership across all 3 roles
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

    IF v_profile.status = 'inactive' THEN
        RETURN jsonb_build_object(
            'id', p_profile_id,
            'reference_code', v_profile.reference_code,
            'status', 'inactive',
            'pre_archive_status', v_profile.pre_archive_status
        );
    END IF;

    UPDATE public.profiles
    SET pre_archive_status = v_profile.status,
        status = 'inactive',
        updated_at = v_now
    WHERE id = p_profile_id;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_uid, v_role_label, 'PROFILE_ARCHIVED', 'profile', v_profile.reference_code,
        jsonb_build_object('from_status', v_profile.status, 'to_status', 'inactive')
    );

    RETURN jsonb_build_object(
        'id', p_profile_id,
        'reference_code', v_profile.reference_code,
        'status', 'inactive',
        'pre_archive_status', v_profile.status
    );
END;
$$;

REVOKE ALL ON FUNCTION public.archive_profile_secure(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_profile_secure(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Strict-ownership Restore Archived Profile RPC (restores exact prior status)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.restore_archived_profile_secure(p_profile_id UUID)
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
    v_restore_status VARCHAR(40);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_role_label TEXT;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Staff can only restore their own bureau profiles.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'matchmaker';
    ELSIF v_partner_id IS NOT NULL THEN
        IF v_profile.source_partner_id IS DISTINCT FROM v_partner_id THEN
            RAISE EXCEPTION 'UNAUTHORIZED: External matchmakers can only restore their own profiles.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'external_partner';
    ELSIF auth.role() = 'service_role' THEN
        v_role_label := 'service_role';
    ELSE
        IF v_profile.source_partner_id IS NOT NULL OR v_profile.source <> 'direct_web' OR v_profile.created_by IS DISTINCT FROM v_uid THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Customers can only restore their own profile.' USING ERRCODE = '42501';
        END IF;
        v_role_label := 'customer';
    END IF;

    IF v_profile.status <> 'inactive' THEN
        RAISE EXCEPTION 'INVALID_STATE: Only archived (inactive) profiles can be restored.' USING ERRCODE = '22023';
    END IF;

    v_restore_status := COALESCE(NULLIF(btrim(COALESCE(v_profile.pre_archive_status, '')), ''), 'pending_review');
    IF v_restore_status = 'inactive' THEN
        v_restore_status := 'pending_review';
    END IF;

    UPDATE public.profiles
    SET status = v_restore_status,
        pre_archive_status = NULL,
        updated_at = v_now
    WHERE id = p_profile_id;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_uid, v_role_label, 'PROFILE_RESTORED', 'profile', v_profile.reference_code,
        jsonb_build_object('from_status', 'inactive', 'to_status', v_restore_status)
    );

    RETURN jsonb_build_object(
        'id', p_profile_id,
        'reference_code', v_profile.reference_code,
        'status', v_restore_status
    );
END;
$$;

REVOKE ALL ON FUNCTION public.restore_archived_profile_secure(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_archived_profile_secure(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Strict-ownership Delete RPC (also deletes all linked notifications)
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

    -- Remove ALL notifications referencing this deleted profile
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
    VALUES (
        v_uid, v_role_label, 'PROFILE_DELETED', 'profile', v_profile.reference_code,
        jsonb_build_object('previous_status', v_profile.status)
    );

    RETURN jsonb_build_object('deleted', TRUE, 'id', p_profile_id, 'reference_code', v_profile.reference_code);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_profile_secure(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_profile_secure(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Fix review_partner_profile() partner notification recipient lookup
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.review_partner_profile(
    p_profile_id UUID,
    p_action TEXT,
    p_safe_note TEXT DEFAULT NULL,
    p_internal_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_action TEXT;
    v_safe_note TEXT;
    v_internal_note TEXT;
    v_profile public.profiles%ROWTYPE;
    v_new_status VARCHAR(40);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_updated public.profiles%ROWTYPE;
    v_partner_uid UUID;
BEGIN
    v_caller_id := auth.uid();

    IF auth.role() <> 'service_role' THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.' USING ERRCODE = '42501';
        END IF;
        IF NOT public.auth_is_account_active(v_caller_id) OR NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can review partner profiles.' USING ERRCODE = '42501';
        END IF;
    END IF;

    v_action := lower(btrim(COALESCE(p_action, '')));
    v_safe_note := NULLIF(btrim(COALESCE(p_safe_note, '')), '');
    v_internal_note := NULLIF(btrim(COALESCE(p_internal_note, '')), '');

    SELECT * INTO v_profile
    FROM public.profiles
    WHERE id = p_profile_id AND source_partner_id IS NOT NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Partner-submitted profile not found.' USING ERRCODE = 'P0002';
    END IF;

    CASE v_action
        WHEN 'approve' THEN
            IF v_profile.status <> 'pending_review' THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot approve profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'approved';
        WHEN 'activate' THEN
            IF v_profile.status NOT IN ('pending_review', 'approved', 'inactive', 'restricted') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot activate profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'active';
        WHEN 'reject' THEN
            IF v_profile.status NOT IN ('pending_review', 'approved', 'active') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot reject profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'restricted';
        WHEN 'deactivate' THEN
            IF v_profile.status NOT IN ('approved', 'active', 'pending_review', 'restricted') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot deactivate profile from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'inactive';
        WHEN 'return_to_review' THEN
            IF v_profile.status NOT IN ('approved', 'active', 'inactive', 'restricted') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot return_to_review from status %.', v_profile.status USING ERRCODE = '22023';
            END IF;
            v_new_status := 'pending_review';
        ELSE
            RAISE EXCEPTION 'INVALID_INPUT: Unsupported review action %.', v_action USING ERRCODE = '22023';
    END CASE;

    UPDATE public.profiles
    SET status = v_new_status,
        pre_archive_status = CASE WHEN v_new_status = 'inactive' THEN v_profile.status ELSE NULL END,
        internal_notes = COALESCE(v_internal_note, internal_notes),
        updated_at = v_now
    WHERE id = p_profile_id
    RETURNING * INTO v_updated;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    INSERT INTO public.audit_events (actor_id, actor_role, action, target_type, target_id, details)
    VALUES (
        v_caller_id, v_caller_role, 'EMM_PARTNER_PROFILE_REVIEWED', 'profile', v_updated.reference_code,
        format('action=%s; from=%s; to=%s', v_action, v_profile.status, v_new_status)
    );

    -- ALWAYS resolve the external matchmaker's user account (direct submitter OR active partner link)
    v_partner_uid := COALESCE(
        v_profile.submitted_by_partner_user_id,
        (
            SELECT emu.auth_user_id
            FROM public.external_matchmaker_users emu
            WHERE emu.external_matchmaker_id = v_profile.source_partner_id
              AND emu.status = 'active'
            LIMIT 1
        )
    );

    IF v_partner_uid IS NOT NULL THEN
        INSERT INTO public.notifications (
            recipient_user_id, event_type, safe_title, safe_body,
            resource_type, resource_id, idempotency_key
        ) VALUES (
            v_partner_uid,
            'partner_profile_' || v_action,
            'Profile status updated by Rao Nadeem Iqbal',
            COALESCE(
                v_safe_note,
                format('Profile %s status changed from %s to %s.', v_updated.reference_code, replace(v_profile.status, '_', ' '), replace(v_new_status, '_', ' '))
            ),
            'emm_partner_profile',
            v_updated.reference_code,
            format('emm-prof-rev-%s-%s-%s', v_updated.id::text, v_action, extract(epoch from v_now)::bigint)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
        'id', v_updated.id,
        'reference_code', v_updated.reference_code,
        'previous_status', v_profile.status,
        'status', v_updated.status,
        'updated_at', v_updated.updated_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.review_partner_profile(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_partner_profile(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. Enrich list_my_notifications() with profile_available BOOLEAN
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_my_notifications(
    p_unread_only BOOLEAN DEFAULT FALSE,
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
    v_effective_limit INT;
    v_effective_offset INT;
    v_total_count BIGINT;
    v_unread_count BIGINT;
    v_items JSONB;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to view notifications.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_uid) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);

    SELECT COUNT(*) INTO v_unread_count
    FROM public.notifications n
    WHERE n.recipient_user_id = v_uid
      AND n.read_at IS NULL;

    SELECT COUNT(*) INTO v_total_count
    FROM public.notifications n
    WHERE n.recipient_user_id = v_uid
      AND (NOT COALESCE(p_unread_only, FALSE) OR n.read_at IS NULL);

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', n.id,
            'event_type', n.event_type,
            'safe_title', n.safe_title,
            'safe_body', n.safe_body,
            'resource_type', n.resource_type,
            'resource_id', n.resource_id,
            'created_at', n.created_at,
            'read_at', n.read_at,
            'profile_available', CASE
                WHEN n.resource_type IN ('emm_partner_profile', 'profile') AND n.resource_id IS NOT NULL THEN
                    EXISTS (
                        SELECT 1 FROM public.profiles p
                        WHERE (p.reference_code = n.resource_id OR p.id::text = n.resource_id)
                          AND p.status <> 'inactive'
                    )
                ELSE TRUE
            END
        ) AS row_item
        FROM public.notifications n
        WHERE n.recipient_user_id = v_uid
          AND (NOT COALESCE(p_unread_only, FALSE) OR n.read_at IS NULL)
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT v_effective_limit
        OFFSET v_effective_offset
    ) sub;

    RETURN jsonb_build_object(
        'items', v_items,
        'total_count', v_total_count,
        'unread_count', v_unread_count,
        'limit', v_effective_limit,
        'offset', v_effective_offset,
        'has_more', (v_effective_offset + jsonb_array_length(v_items)) < v_total_count
    );
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_notifications(BOOLEAN, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_notifications(BOOLEAN, INT, INT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
