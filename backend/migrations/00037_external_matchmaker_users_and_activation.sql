-- ==============================================================================
-- Migration: 00037_external_matchmaker_users_and_activation.sql
-- Task: EMM-012 (GMB-EMM Phase 1 — Secure Invitation & Account Linking)
-- Requirements: BR-02, BR-10, GMB-EMM-03, GMB-EMM-07
-- Owner Decision: 9.7 #1 (1:1 partner-to-login mapping, no reuse of staff `matchmaker`)
-- Description:
--   Adds public.external_matchmaker_users linking an authenticated account to
--   an approved external_matchmakers record (strict 1:1 UNIQUE constraints),
--   explicit least-privilege capability flags (all default FALSE), SHA-256
--   hashed single-use invitation tokens, fail-closed helper functions, and
--   audited provision/activate RPCs.
--   NEVER assigns public.app_role = 'matchmaker' (which remains Nadeem/staff).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. External Matchmaker User Link Table (Strict 1:1)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.external_matchmaker_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_matchmaker_id UUID NOT NULL REFERENCES public.external_matchmakers(id) ON DELETE RESTRICT,
    auth_user_id UUID NOT NULL,
    application_id UUID NULL REFERENCES public.external_matchmaker_applications(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending_activation',
    can_submit_profiles BOOLEAN NOT NULL DEFAULT FALSE,
    can_discover_profiles BOOLEAN NOT NULL DEFAULT FALSE,
    can_request_matches BOOLEAN NOT NULL DEFAULT FALSE,
    can_view_own_finance BOOLEAN NOT NULL DEFAULT FALSE,
    invitation_token_hash VARCHAR(64) NULL,
    invitation_expires_at TIMESTAMPTZ NULL,
    activated_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_by UUID NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    revoked_at TIMESTAMPTZ NULL,
    revoked_by UUID NULL,

    -- Owner Decision 9.7 #1: Strict 1:1 mapping
    CONSTRAINT uq_emm_users_matchmaker_id UNIQUE (external_matchmaker_id),
    CONSTRAINT uq_emm_users_auth_user_id UNIQUE (auth_user_id),
    CONSTRAINT chk_emm_users_status CHECK (status IN ('pending_activation', 'active', 'suspended', 'revoked')),
    CONSTRAINT chk_emm_users_token_hash_hex CHECK (invitation_token_hash IS NULL OR invitation_token_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS idx_emm_users_status
    ON public.external_matchmaker_users (status);

CREATE INDEX IF NOT EXISTS idx_emm_users_invitation_hash
    ON public.external_matchmaker_users (invitation_token_hash)
    WHERE invitation_token_hash IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. Default-Deny RLS & Least-Privilege Grants
-- ------------------------------------------------------------------------------

ALTER TABLE public.external_matchmaker_users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.external_matchmaker_users FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.external_matchmaker_users TO authenticated;
GRANT ALL ON TABLE public.external_matchmaker_users TO service_role;

DROP POLICY IF EXISTS emm_users_staff_select ON public.external_matchmaker_users;
CREATE POLICY emm_users_staff_select
    ON public.external_matchmaker_users
    FOR SELECT
    TO authenticated
    USING (public.auth_is_staff() AND public.auth_is_account_active(auth.uid()));

DROP POLICY IF EXISTS emm_users_self_select ON public.external_matchmaker_users;
CREATE POLICY emm_users_self_select
    ON public.external_matchmaker_users
    FOR SELECT
    TO authenticated
    USING (auth_user_id = auth.uid());

-- ------------------------------------------------------------------------------
-- 3. Fail-Closed Partner Identity Helpers
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.auth_external_matchmaker_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT u.external_matchmaker_id
    FROM public.external_matchmaker_users u
    INNER JOIN public.external_matchmakers m
        ON m.id = u.external_matchmaker_id
    WHERE u.auth_user_id = auth.uid()
      AND u.status = 'active'
      AND m.status = 'active'
      AND public.auth_is_account_active(auth.uid())
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.auth_external_matchmaker_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_external_matchmaker_id() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.auth_is_active_external_partner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT public.auth_external_matchmaker_id() IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.auth_is_active_external_partner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auth_is_active_external_partner() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Staff-Only Provisioning RPC (Requires approved_activation_pending)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.provision_external_matchmaker_link(
    p_application_id UUID,
    p_external_matchmaker_id UUID,
    p_auth_user_id UUID,
    p_invitation_token_hash TEXT,
    p_expires_in_hours INT DEFAULT 168,
    p_can_submit_profiles BOOLEAN DEFAULT TRUE,
    p_can_discover_profiles BOOLEAN DEFAULT TRUE,
    p_can_request_matches BOOLEAN DEFAULT TRUE,
    p_can_view_own_finance BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_app public.external_matchmaker_applications%ROWTYPE;
    v_mm_exists BOOLEAN;
    v_token_hash TEXT;
    v_hours INT;
    v_expires_at TIMESTAMPTZ;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_link public.external_matchmaker_users%ROWTYPE;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can provision partner links.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_application_id IS NULL OR p_external_matchmaker_id IS NULL OR p_auth_user_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: application_id, external_matchmaker_id, and auth_user_id are required.'
            USING ERRCODE = '22023';
    END IF;

    v_token_hash := lower(btrim(COALESCE(p_invitation_token_hash, '')));
    IF v_token_hash !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'INVALID_INPUT: invitation_token_hash must be a lowercase 64-char SHA-256 hex string.'
            USING ERRCODE = '22023';
    END IF;

    v_hours := LEAST(GREATEST(COALESCE(p_expires_in_hours, 168), 1), 720);
    v_expires_at := v_now + make_interval(hours => v_hours);

    -- Verify approved application exists and is awaiting activation
    SELECT *
    INTO v_app
    FROM public.external_matchmaker_applications
    WHERE id = p_application_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Partner application not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_app.status <> 'approved_activation_pending' THEN
        RAISE EXCEPTION 'INVALID_STATE: Application must be approved_activation_pending (got %).', v_app.status
            USING ERRCODE = '22023';
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.external_matchmakers WHERE id = p_external_matchmaker_id
    ) INTO v_mm_exists;

    IF NOT v_mm_exists THEN
        RAISE EXCEPTION 'NOT_FOUND: Partner record not found.'
            USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.external_matchmaker_users (
        external_matchmaker_id,
        auth_user_id,
        application_id,
        status,
        can_submit_profiles,
        can_discover_profiles,
        can_request_matches,
        can_view_own_finance,
        invitation_token_hash,
        invitation_expires_at,
        created_by
    ) VALUES (
        p_external_matchmaker_id,
        p_auth_user_id,
        p_application_id,
        'pending_activation',
        COALESCE(p_can_submit_profiles, FALSE),
        COALESCE(p_can_discover_profiles, FALSE),
        COALESCE(p_can_request_matches, FALSE),
        COALESCE(p_can_view_own_finance, FALSE),
        v_token_hash,
        v_expires_at,
        v_caller_id
    )
    RETURNING * INTO v_link;

    UPDATE public.external_matchmaker_applications
    SET linked_matchmaker_id = p_external_matchmaker_id,
        updated_at = v_now
    WHERE id = p_application_id;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_PARTNER_LINK_PROVISIONED',
        'application:' || v_app.reference_code,
        'status=pending_activation'
    );

    RETURN jsonb_build_object(
        'id', v_link.id,
        'external_matchmaker_id', v_link.external_matchmaker_id,
        'status', v_link.status,
        'invitation_expires_at', v_link.invitation_expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.provision_external_matchmaker_link(UUID, UUID, UUID, TEXT, INT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.provision_external_matchmaker_link(UUID, UUID, UUID, TEXT, INT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Single-Use Invitation Activation RPC (Caller Must Match auth_user_id)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.activate_external_matchmaker_account(
    p_invitation_token_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_token_hash TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_link public.external_matchmaker_users%ROWTYPE;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to activate a partner account.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_uid) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    v_token_hash := lower(btrim(COALESCE(p_invitation_token_hash, '')));
    IF v_token_hash !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'INVALID_TOKEN: Invalid activation token format.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_link
    FROM public.external_matchmaker_users
    WHERE auth_user_id = v_uid
      AND invitation_token_hash = v_token_hash
      AND status = 'pending_activation'
      AND invitation_expires_at IS NOT NULL
      AND invitation_expires_at > v_now
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACTIVATION_DENIED: Activation token is invalid, expired, or does not belong to this account.'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.external_matchmaker_users
    SET status = 'active',
        activated_at = v_now,
        invitation_token_hash = NULL,
        invitation_expires_at = NULL,
        updated_at = v_now
    WHERE id = v_link.id
    RETURNING * INTO v_link;

    UPDATE public.external_matchmakers
    SET status = 'active'
    WHERE id = v_link.external_matchmaker_id;

    IF v_link.application_id IS NOT NULL THEN
        UPDATE public.external_matchmaker_applications
        SET status = 'active',
            updated_at = v_now
        WHERE id = v_link.application_id
          AND status = 'approved_activation_pending';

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
            'application_activated',
            'approved_activation_pending',
            'active',
            v_uid,
            'external_partner',
            'Partner account activated via verified invitation.'
        );
    END IF;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_PARTNER_ACCOUNT_ACTIVATED',
        'partner_link:' || v_link.id::text,
        'status=active'
    );

    RETURN jsonb_build_object(
        'id', v_link.id,
        'external_matchmaker_id', v_link.external_matchmaker_id,
        'status', v_link.status,
        'activated_at', v_link.activated_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.activate_external_matchmaker_account(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_external_matchmaker_account(TEXT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
