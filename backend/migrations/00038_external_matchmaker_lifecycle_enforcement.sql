-- ==============================================================================
-- Migration: 00038_external_matchmaker_lifecycle_enforcement.sql
-- Task: EMM-013 (GMB-EMM Phase 1 — Lifecycle & Suspension Enforcement)
-- Requirements: BR-10, GMB-EMM-03 §5, GMB-EMM-07
-- Description:
--   Adds fail-closed capability check helper auth_partner_has_capability() and
--   staff-only manage_external_matchmaker_link_status() RPC enforcing explicit
--   suspend/revoke/reinstate transitions while preserving all historical data,
--   clearing pending tokens & capabilities on revocation, and writing PII-free
--   audit events + safe in-app notifications.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Fail-Closed Partner Capability Helper
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_partner_has_capability(
    p_capability TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.external_matchmaker_users u
        INNER JOIN public.external_matchmakers m
            ON m.id = u.external_matchmaker_id
        WHERE u.auth_user_id = auth.uid()
          AND u.status = 'active'
          AND m.status = 'active'
          AND public.auth_is_account_active(auth.uid())
          AND CASE lower(btrim(COALESCE(p_capability, '')))
              WHEN 'submit_profiles' THEN u.can_submit_profiles
              WHEN 'discover_profiles' THEN u.can_discover_profiles
              WHEN 'request_matches' THEN u.can_request_matches
              WHEN 'view_own_finance' THEN u.can_view_own_finance
              ELSE FALSE
          END
    );
$$;

REVOKE ALL ON FUNCTION public.auth_partner_has_capability(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_partner_has_capability(TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Staff-Only Lifecycle Transition RPC (suspend / revoke / reinstate)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.manage_external_matchmaker_link_status(
    p_link_id UUID,
    p_action TEXT,
    p_reason TEXT DEFAULT NULL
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
    v_reason TEXT;
    v_link public.external_matchmaker_users%ROWTYPE;
    v_new_status VARCHAR(30);
    v_new_partner_status VARCHAR(30);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_updated public.external_matchmaker_users%ROWTYPE;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can manage partner lifecycle.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_link_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: link_id is required.'
            USING ERRCODE = '22023';
    END IF;

    v_action := lower(btrim(COALESCE(p_action, '')));
    v_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

    IF v_reason IS NOT NULL AND char_length(v_reason) > 500 THEN
        RAISE EXCEPTION 'INVALID_INPUT: reason must be at most 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_link
    FROM public.external_matchmaker_users
    WHERE id = p_link_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Partner link not found.'
            USING ERRCODE = 'P0002';
    END IF;

    CASE v_action
        WHEN 'suspend' THEN
            IF v_link.status <> 'active' THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot suspend link from status %.', v_link.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'suspended';
            v_new_partner_status := 'suspended';
        WHEN 'revoke' THEN
            IF v_link.status NOT IN ('pending_activation', 'active', 'suspended') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot revoke link from status %.', v_link.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'revoked';
            v_new_partner_status := 'inactive';
        WHEN 'reinstate' THEN
            IF v_link.status <> 'suspended' THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Only suspended links can be reinstated (got %).', v_link.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'active';
            v_new_partner_status := 'active';
        ELSE
            RAISE EXCEPTION 'INVALID_INPUT: Unsupported lifecycle action %.', v_action
                USING ERRCODE = '22023';
    END CASE;

    -- Suspension is not deletion: preserve historical records and attribution.
    -- Revocation clears all capabilities and any pending invitation token.
    UPDATE public.external_matchmaker_users
    SET status = v_new_status,
        can_submit_profiles = CASE WHEN v_action = 'revoke' THEN FALSE ELSE can_submit_profiles END,
        can_discover_profiles = CASE WHEN v_action = 'revoke' THEN FALSE ELSE can_discover_profiles END,
        can_request_matches = CASE WHEN v_action = 'revoke' THEN FALSE ELSE can_request_matches END,
        can_view_own_finance = CASE WHEN v_action = 'revoke' THEN FALSE ELSE can_view_own_finance END,
        invitation_token_hash = CASE WHEN v_action = 'revoke' THEN NULL ELSE invitation_token_hash END,
        invitation_expires_at = CASE WHEN v_action = 'revoke' THEN NULL ELSE invitation_expires_at END,
        revoked_at = CASE WHEN v_action = 'revoke' THEN v_now ELSE revoked_at END,
        revoked_by = CASE WHEN v_action = 'revoke' THEN v_caller_id ELSE revoked_by END,
        updated_at = v_now
    WHERE id = p_link_id
    RETURNING * INTO v_updated;

    UPDATE public.external_matchmakers
    SET status = v_new_partner_status
    WHERE id = v_link.external_matchmaker_id;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    IF v_link.application_id IS NOT NULL THEN
        UPDATE public.external_matchmaker_applications
        SET status = v_new_status,
            updated_at = v_now
        WHERE id = v_link.application_id;

        INSERT INTO public.external_matchmaker_application_events (
            application_id,
            event_type,
            previous_status,
            new_status,
            actor_id,
            actor_role,
            safe_note
        ) VALUES (
            v_link.application_id,
            'partner_' || v_action,
            v_link.status,
            v_new_status,
            v_caller_id,
            v_caller_role,
            COALESCE(v_reason, 'Partner lifecycle updated by bureau staff.')
        );
    END IF;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_PARTNER_LIFECYCLE_CHANGED',
        'partner_link:' || v_updated.id::text,
        format('action=%s; from=%s; to=%s', v_action, v_link.status, v_new_status)
    );

    -- Create safe, PII-free in-app notification directly (internal trusted context)
    INSERT INTO public.notifications (
        recipient_user_id,
        event_type,
        safe_title,
        safe_body,
        resource_type,
        resource_id,
        idempotency_key
    ) VALUES (
        v_link.auth_user_id,
        'partner_lifecycle_' || v_action,
        'Partner account status updated',
        format('Your partner account status is now %s.', v_new_status),
        'emm_partner_link',
        v_link.id::text,
        format('emm-lifecycle-%s-%s-%s', v_link.id::text, v_action, extract(epoch from v_now)::bigint)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
        'id', v_updated.id,
        'external_matchmaker_id', v_updated.external_matchmaker_id,
        'previous_status', v_link.status,
        'status', v_updated.status,
        'updated_at', v_updated.updated_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.manage_external_matchmaker_link_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_external_matchmaker_link_status(UUID, TEXT, TEXT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
