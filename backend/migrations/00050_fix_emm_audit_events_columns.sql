-- ==============================================================================
-- Migration: 00050_fix_emm_audit_events_columns.sql
-- Description:
--   Fixes audit_events INSERT column names in all 13 EMM RPC functions from
--   (actor_id, actor_role, action, target, details) to the actual 00001 schema
--   (actor_id, actor_role, action, target_type, target_id, details).
--   Caught immediately by live staging PostgreSQL verification (EMM-073).
-- ==============================================================================

BEGIN;

-- Fixed from 00034_external_matchmaker_application_review.sql
CREATE OR REPLACE FUNCTION public.review_external_matchmaker_application(
    p_application_id UUID,
    p_action TEXT,
    p_review_note_safe TEXT DEFAULT NULL,
    p_internal_review_note TEXT DEFAULT NULL,
    p_verification_status TEXT DEFAULT NULL,
    p_verification_method TEXT DEFAULT NULL,
    p_verification_outcome TEXT DEFAULT NULL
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
    v_ver_status TEXT;
    v_ver_method TEXT;
    v_ver_outcome TEXT;
    v_app public.external_matchmaker_applications%ROWTYPE;
    v_new_status VARCHAR(40);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_updated public.external_matchmaker_applications%ROWTYPE;
BEGIN
    v_caller_id := auth.uid();

    IF auth.role() <> 'service_role' THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to review partner applications.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can review partner applications.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_application_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: application_id is required.'
            USING ERRCODE = '22023';
    END IF;

    v_action := lower(btrim(COALESCE(p_action, '')));
    v_safe_note := NULLIF(btrim(COALESCE(p_review_note_safe, '')), '');
    v_internal_note := NULLIF(btrim(COALESCE(p_internal_review_note, '')), '');
    v_ver_status := NULLIF(lower(btrim(COALESCE(p_verification_status, ''))), '');
    v_ver_method := NULLIF(btrim(COALESCE(p_verification_method, '')), '');
    v_ver_outcome := NULLIF(btrim(COALESCE(p_verification_outcome, '')), '');

    IF v_safe_note IS NOT NULL AND char_length(v_safe_note) > 500 THEN
        RAISE EXCEPTION 'INVALID_INPUT: review_note_safe must be at most 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_internal_note IS NOT NULL AND char_length(v_internal_note) > 2000 THEN
        RAISE EXCEPTION 'INVALID_INPUT: internal_review_note must be at most 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_ver_status IS NOT NULL AND v_ver_status NOT IN ('unverified', 'contact_verified', 'identity_verified') THEN
        RAISE EXCEPTION 'INVALID_INPUT: Invalid verification_status %.', v_ver_status
            USING ERRCODE = '22023';
    END IF;

    IF v_ver_status = 'identity_verified' AND v_ver_method IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: verification_method is required when marking identity_verified.'
            USING ERRCODE = '22023';
    END IF;

    -- Lock target row to prevent concurrent race conditions
    SELECT *
    INTO v_app
    FROM public.external_matchmaker_applications
    WHERE id = p_application_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Partner application not found.'
            USING ERRCODE = 'P0002';
    END IF;

    -- Explicit state-machine transition map (never approves directly to 'active')
    CASE v_action
        WHEN 'start_review' THEN
            IF v_app.status NOT IN ('submitted', 'more_information_required') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot start_review from status %.', v_app.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'under_review';
        WHEN 'request_more_info' THEN
            IF v_app.status NOT IN ('submitted', 'under_review') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot request_more_info from status %.', v_app.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'more_information_required';
        WHEN 'approve' THEN
            IF v_app.status NOT IN ('submitted', 'under_review', 'more_information_required') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot approve from status %.', v_app.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'approved_activation_pending';
        WHEN 'reject' THEN
            IF v_app.status NOT IN ('submitted', 'under_review', 'more_information_required') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot reject from status %.', v_app.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'rejected';
        WHEN 'expire' THEN
            IF v_app.status NOT IN ('submitted', 'under_review', 'more_information_required', 'approved_activation_pending') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot expire from status %.', v_app.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'expired';
        WHEN 'suspend' THEN
            IF v_app.status NOT IN ('active', 'approved_activation_pending') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot suspend from status %.', v_app.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'suspended';
        WHEN 'revoke' THEN
            IF v_app.status NOT IN ('active', 'suspended', 'approved_activation_pending') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot revoke from status %.', v_app.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'revoked';
        ELSE
            RAISE EXCEPTION 'INVALID_INPUT: Unsupported review action %.', v_action
                USING ERRCODE = '22023';
    END CASE;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    UPDATE public.external_matchmaker_applications
    SET status = v_new_status,
        reviewer_id = v_caller_id,
        reviewed_at = v_now,
        review_note_safe = COALESCE(v_safe_note, review_note_safe),
        internal_review_note = COALESCE(v_internal_note, internal_review_note),
        verification_status = COALESCE(v_ver_status, verification_status),
        verification_method = COALESCE(v_ver_method, verification_method),
        verification_outcome = COALESCE(v_ver_outcome, verification_outcome),
        verified_at = CASE WHEN v_ver_status IN ('contact_verified', 'identity_verified') THEN v_now ELSE verified_at END,
        verified_by = CASE WHEN v_ver_status IN ('contact_verified', 'identity_verified') THEN v_caller_id ELSE verified_by END,
        updated_at = v_now
    WHERE id = p_application_id
    RETURNING * INTO v_updated;

    -- Append-only application lifecycle event (stores safe_note only, never internal_review_note)
    INSERT INTO public.external_matchmaker_application_events (
        application_id,
        event_type,
        previous_status,
        new_status,
        actor_id,
        actor_role,
        safe_note
    ) VALUES (
        v_updated.id,
        'application_' || v_action,
        v_app.status,
        v_new_status,
        v_caller_id,
        v_caller_role,
        v_safe_note
    );

    -- Minimal PII-free audit event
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
        'EMM_APPLICATION_REVIEWED',
        'application',
        v_updated.reference_code,
        format('action=%s; from=%s; to=%s', v_action, v_app.status, v_new_status)
    );

    RETURN jsonb_build_object(
        'id', v_updated.id,
        'reference_code', v_updated.reference_code,
        'previous_status', v_app.status,
        'status', v_updated.status,
        'verification_status', v_updated.verification_status,
        'reviewed_at', v_updated.reviewed_at
    );
END;
$$;

-- Fixed from 00037_external_matchmaker_users_and_activation.sql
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
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_PARTNER_LINK_PROVISIONED',
        'application',
        v_app.reference_code,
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

-- Fixed from 00037_external_matchmaker_users_and_activation.sql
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
        target_type,
        target_id,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_PARTNER_ACCOUNT_ACTIVATED',
        'partner_link',
        v_link.id::text,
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

-- Fixed from 00038_external_matchmaker_lifecycle_enforcement.sql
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
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_PARTNER_LIFECYCLE_CHANGED',
        'partner_link',
        v_updated.id::text,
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

-- Fixed from 00040_partner_profile_management.sql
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
        target_type,
        target_id,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_PARTNER_PROFILE_UPDATED',
        'profile',
        v_updated.reference_code,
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

-- Fixed from 00041_partner_profile_review.sql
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can review partner profiles.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_profile_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: profile_id is required.'
            USING ERRCODE = '22023';
    END IF;

    v_action := lower(btrim(COALESCE(p_action, '')));
    v_safe_note := NULLIF(btrim(COALESCE(p_safe_note, '')), '');
    v_internal_note := NULLIF(btrim(COALESCE(p_internal_note, '')), '');

    IF v_safe_note IS NOT NULL AND char_length(v_safe_note) > 500 THEN
        RAISE EXCEPTION 'INVALID_INPUT: safe_note must be at most 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_internal_note IS NOT NULL AND char_length(v_internal_note) > 2000 THEN
        RAISE EXCEPTION 'INVALID_INPUT: internal_note must be at most 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_profile
    FROM public.profiles
    WHERE id = p_profile_id
      AND source_partner_id IS NOT NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Partner-submitted profile not found.'
            USING ERRCODE = 'P0002';
    END IF;

    CASE v_action
        WHEN 'approve' THEN
            IF v_profile.status <> 'pending_review' THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot approve profile from status %.', v_profile.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'approved';
        WHEN 'activate' THEN
            IF v_profile.status NOT IN ('pending_review', 'approved', 'inactive') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot activate profile from status %.', v_profile.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'active';
        WHEN 'reject' THEN
            IF v_profile.status NOT IN ('pending_review', 'approved') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot reject profile from status %.', v_profile.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'restricted';
        WHEN 'deactivate' THEN
            IF v_profile.status NOT IN ('approved', 'active') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot deactivate profile from status %.', v_profile.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'inactive';
        WHEN 'return_to_review' THEN
            IF v_profile.status NOT IN ('approved', 'active') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot return_to_review from status %.', v_profile.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'pending_review';
        ELSE
            RAISE EXCEPTION 'INVALID_INPUT: Unsupported review action %.', v_action
                USING ERRCODE = '22023';
    END CASE;

    UPDATE public.profiles
    SET status = v_new_status,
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
        'EMM_PARTNER_PROFILE_REVIEWED',
        'profile',
        v_updated.reference_code,
        format('action=%s; from=%s; to=%s', v_action, v_profile.status, v_new_status)
    );

    -- Notify submitting partner with safe reference code & status only (never internal_note or PII)
    IF v_profile.submitted_by_partner_user_id IS NOT NULL THEN
        INSERT INTO public.notifications (
            recipient_user_id,
            event_type,
            safe_title,
            safe_body,
            resource_type,
            resource_id,
            idempotency_key
        ) VALUES (
            v_profile.submitted_by_partner_user_id,
            'partner_profile_' || v_action,
            'Submitted profile status updated',
            COALESCE(
                v_safe_note,
                format('Profile %s status is now %s.', v_updated.reference_code, v_new_status)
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

-- Fixed from 00042_partner_discovery_consent_and_matrix.sql
CREATE OR REPLACE FUNCTION public.record_partner_discovery_consent(
    p_profile_id UUID,
    p_granted BOOLEAN,
    p_submitter_relationship TEXT,
    p_submitter_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_rel TEXT;
    v_name TEXT;
    v_status VARCHAR(20);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_ref_code VARCHAR(20);
    v_consent_id UUID;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can record partner discovery consent.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_rel := lower(btrim(COALESCE(p_submitter_relationship, '')));
    v_name := btrim(COALESCE(p_submitter_name, ''));

    IF p_profile_id IS NULL OR p_granted IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: profile_id and granted flag are required.'
            USING ERRCODE = '22023';
    END IF;

    IF v_rel NOT IN ('self', 'father', 'mother', 'brother', 'sister', 'guardian', 'other') THEN
        RAISE EXCEPTION 'INVALID_INPUT: Invalid submitter_relationship %.', v_rel
            USING ERRCODE = '22023';
    END IF;

    IF v_name = '' OR char_length(v_name) > 255 THEN
        RAISE EXCEPTION 'INVALID_INPUT: submitter_name is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT reference_code
    INTO v_ref_code
    FROM public.profiles
    WHERE id = p_profile_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Profile not found.'
            USING ERRCODE = 'P0002';
    END IF;

    v_status := CASE WHEN p_granted THEN 'granted' ELSE 'withdrawn' END;

    INSERT INTO public.candidate_consents (
        profile_id,
        consent_type,
        is_granted,
        status,
        submitter_relationship,
        submitter_name,
        certified_at
    ) VALUES (
        p_profile_id,
        'partner_discovery',
        p_granted,
        v_status,
        v_rel,
        v_name,
        v_now
    )
    RETURNING id INTO v_consent_id;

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
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_DISCOVERY_CONSENT_UPDATED',
        'profile',
        v_ref_code,
        format('consent_type=partner_discovery; status=%s', v_status)
    );

    RETURN jsonb_build_object(
        'id', v_consent_id,
        'profile_id', p_profile_id,
        'consent_type', 'partner_discovery',
        'is_granted', p_granted,
        'status', v_status,
        'certified_at', v_now
    );
END;
$$;

-- Fixed from 00042_partner_discovery_consent_and_matrix.sql
CREATE OR REPLACE FUNCTION public.submit_partner_profile(
    p_profile JSONB,
    p_collection_consent_certified BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_full_name TEXT;
    v_display_name TEXT;
    v_gender TEXT;
    v_age INT;
    v_height_inches INT;
    v_height_display TEXT;
    v_marital_status TEXT;
    v_religion TEXT;
    v_aqeedah TEXT;
    v_caste TEXT;
    v_sub_caste TEXT;
    v_education_level TEXT;
    v_education_field TEXT;
    v_occupation TEXT;
    v_job_title TEXT;
    v_company TEXT;
    v_income NUMERIC(12, 2);
    v_hometown TEXT;
    v_current_city TEXT;
    v_residence_area TEXT;
    v_contact_person TEXT;
    v_contact_phone TEXT;
    v_contact_email TEXT;
    v_ref_code VARCHAR(20);
    v_inserted_id UUID;
    v_created_at TIMESTAMPTZ;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to submit a partner profile.'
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
        RAISE EXCEPTION 'UNAUTHORIZED: No active external partner link found.'
            USING ERRCODE = '42501';
    END IF;

    IF COALESCE(p_collection_consent_certified, FALSE) IS NOT TRUE THEN
        RAISE EXCEPTION 'CONSENT_REQUIRED: Explicit candidate collection/storage consent certification is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_profile IS NULL OR jsonb_typeof(p_profile) <> 'object' THEN
        RAISE EXCEPTION 'INVALID_INPUT: Profile payload must be a JSON object.'
            USING ERRCODE = '22023';
    END IF;

    v_full_name := btrim(COALESCE(p_profile->>'full_name', ''));
    v_display_name := NULLIF(btrim(COALESCE(p_profile->>'display_name', '')), '');
    v_gender := lower(btrim(COALESCE(p_profile->>'gender', '')));
    v_marital_status := lower(btrim(COALESCE(p_profile->>'marital_status', '')));
    v_religion := btrim(COALESCE(p_profile->>'religion', ''));
    v_aqeedah := btrim(COALESCE(p_profile->>'aqeedah', ''));
    v_caste := btrim(COALESCE(p_profile->>'caste', ''));
    v_sub_caste := NULLIF(btrim(COALESCE(p_profile->>'sub_caste', '')), '');
    v_education_level := btrim(COALESCE(p_profile->>'education_level', ''));
    v_education_field := btrim(COALESCE(p_profile->>'education_field', ''));
    v_occupation := btrim(COALESCE(p_profile->>'occupation', ''));
    v_job_title := btrim(COALESCE(p_profile->>'job_title', ''));
    v_company := NULLIF(btrim(COALESCE(p_profile->>'company_or_sector', '')), '');
    v_hometown := btrim(COALESCE(p_profile->>'hometown', ''));
    v_current_city := btrim(COALESCE(p_profile->>'current_city', ''));
    v_residence_area := btrim(COALESCE(p_profile->>'residence_area', ''));
    v_contact_person := btrim(COALESCE(p_profile->>'contact_person', ''));
    v_contact_phone := btrim(COALESCE(p_profile->>'contact_phone', ''));
    v_contact_email := NULLIF(btrim(COALESCE(p_profile->>'contact_email', '')), '');

    BEGIN
        v_age := (p_profile->>'age')::INT;
        v_height_inches := (p_profile->>'height_inches')::INT;
        v_income := NULLIF(btrim(COALESCE(p_profile->>'monthly_income_pkr', '')), '')::NUMERIC(12, 2);
    EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'INVALID_INPUT: age, height_inches, and monthly_income_pkr must be valid numbers.'
            USING ERRCODE = '22023';
    END;

    IF v_full_name = '' OR v_gender NOT IN ('male', 'female')
       OR v_age IS NULL OR v_age < 18 OR v_age > 100
       OR v_height_inches IS NULL OR v_height_inches < 48 OR v_height_inches > 96
       OR v_marital_status NOT IN ('never_married', 'divorced', 'widowed', 'khula')
       OR v_religion = '' OR v_aqeedah = '' OR v_caste = ''
       OR v_education_level = '' OR v_education_field = ''
       OR v_occupation = '' OR v_job_title = ''
       OR v_hometown = '' OR v_current_city = '' OR v_residence_area = ''
       OR v_contact_person = '' OR v_contact_phone = '' THEN
        RAISE EXCEPTION 'INVALID_INPUT: Required candidate profile fields are missing or out of bounds.'
            USING ERRCODE = '22023';
    END IF;

    IF v_income IS NOT NULL AND v_income < 0 THEN
        RAISE EXCEPTION 'INVALID_INPUT: monthly_income_pkr cannot be negative.'
            USING ERRCODE = '22023';
    END IF;

    v_height_display := COALESCE(
        NULLIF(btrim(COALESCE(p_profile->>'height_display', '')), ''),
        format('%s''%s"', (v_height_inches / 12), (v_height_inches % 12))
    );

    v_ref_code := 'GLS-P-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.profiles (
        reference_code, full_name, display_name, gender, age, height_inches, height_display,
        marital_status, religion, aqeedah, caste, sub_caste, education_level, education_field,
        occupation, job_title, company_or_sector, monthly_income_pkr, hometown, current_city,
        residence_area, status, source, source_partner_id, submitted_by_partner_user_id,
        assigned_matchmaker_id, contact_person, contact_phone, contact_email,
        photo_permission_granted, representative_consent_certified, internal_notes, created_by
    ) VALUES (
        v_ref_code, v_full_name, COALESCE(v_display_name, v_full_name), v_gender, v_age,
        v_height_inches, v_height_display, v_marital_status, v_religion, v_aqeedah, v_caste,
        v_sub_caste, v_education_level, v_education_field, v_occupation, v_job_title, v_company,
        v_income, v_hometown, v_current_city, v_residence_area, 'pending_review',
        'external_matchmaker', v_partner_id, v_uid, NULL, v_contact_person, v_contact_phone,
        v_contact_email, FALSE, TRUE, NULL, v_uid
    )
    RETURNING id, created_at INTO v_inserted_id, v_created_at;

    INSERT INTO public.candidate_consents (
        profile_id,
        consent_type,
        is_granted,
        status,
        submitter_relationship,
        submitter_name,
        certified_at
    ) VALUES (
        v_inserted_id,
        'profile_intake',
        TRUE,
        'granted',
        'other',
        v_contact_person,
        v_now
    );

    INSERT INTO public.referral_attributions (
        matchmaker_id, profile_id, referral_source, attributed_by
    ) VALUES (
        v_partner_id, v_inserted_id, 'external_partner', v_uid
    )
    ON CONFLICT (matchmaker_id, profile_id) DO NOTHING;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_PARTNER_PROFILE_SUBMITTED',
        'profile',
        v_ref_code,
        'status=pending_review; source=external_matchmaker'
    );

    RETURN jsonb_build_object(
        'id', v_inserted_id,
        'reference_code', v_ref_code,
        'status', 'pending_review',
        'source_partner_id', v_partner_id,
        'created_at', v_created_at
    );
END;
$$;

-- Fixed from 00044_external_match_requests.sql
CREATE OR REPLACE FUNCTION public.submit_external_match_request(
    p_partner_owned_profile_id UUID,
    p_network_profile_id UUID,
    p_requester_note TEXT DEFAULT NULL,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_note TEXT;
    v_idem TEXT;
    v_own public.profiles%ROWTYPE;
    v_net public.profiles%ROWTYPE;
    v_existing public.external_match_requests%ROWTYPE;
    v_ref_code VARCHAR(32);
    v_inserted public.external_match_requests%ROWTYPE;
    v_staff_id UUID;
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

    IF NOT public.auth_partner_has_capability('request_matches') THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active partner with request_matches capability is required.'
            USING ERRCODE = '42501';
    END IF;

    v_partner_id := public.auth_external_matchmaker_id();
    IF v_partner_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active external partner link required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_partner_owned_profile_id IS NULL OR p_network_profile_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: Both profile IDs are required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_partner_owned_profile_id = p_network_profile_id THEN
        RAISE EXCEPTION 'SELF_PAIR_NOT_ALLOWED: Cannot submit a match request pairing a profile with itself.'
            USING ERRCODE = '22023';
    END IF;

    v_note := NULLIF(btrim(COALESCE(p_requester_note, '')), '');
    IF v_note IS NOT NULL AND char_length(v_note) > 1000 THEN
        RAISE EXCEPTION 'INVALID_INPUT: requester_note must be at most 1000 characters.'
            USING ERRCODE = '22023';
    END IF;

    v_idem := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
    IF v_idem IS NOT NULL THEN
        SELECT *
        INTO v_existing
        FROM public.external_match_requests
        WHERE idempotency_key = v_idem
          AND requesting_partner_id = v_partner_id;

        IF FOUND THEN
            RETURN jsonb_build_object(
                'id', v_existing.id,
                'reference_code', v_existing.reference_code,
                'status', v_existing.status,
                'submitted_at', v_existing.created_at,
                'duplicate', TRUE
            );
        END IF;
    END IF;

    -- 1. Validate own profile: must exist, be owned by requesting partner, and be active
    SELECT *
    INTO v_own
    FROM public.profiles
    WHERE id = p_partner_owned_profile_id
      AND source_partner_id = v_partner_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'OWN_PROFILE_INVALID: First profile must belong to your partner account.'
            USING ERRCODE = '42501';
    END IF;

    IF v_own.status <> 'active' THEN
        RAISE EXCEPTION 'OWN_PROFILE_INACTIVE: Your profile must be active before requesting a match.'
            USING ERRCODE = '22023';
    END IF;

    -- 2. Validate network profile: must exist, NOT owned by requesting partner, active, and consented
    SELECT *
    INTO v_net
    FROM public.profiles
    WHERE id = p_network_profile_id
      AND status = 'active'
      AND (source_partner_id IS NULL OR source_partner_id <> v_partner_id)
      AND public.has_active_partner_discovery_consent(id);

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NETWORK_PROFILE_INELIGIBLE: Selected network profile is not eligible for partner match requests.'
            USING ERRCODE = '22023';
    END IF;

    v_ref_code := 'MR-' || to_char(timezone('utc'::text, now()), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.external_match_requests (
        reference_code,
        requesting_partner_id,
        submitted_by_auth_user_id,
        partner_owned_profile_id,
        network_profile_id,
        status,
        requester_note,
        internal_review_note,
        linked_match_case_id,
        idempotency_key
    ) VALUES (
        v_ref_code,
        v_partner_id,
        v_uid,
        p_partner_owned_profile_id,
        p_network_profile_id,
        'submitted',
        v_note,
        NULL,
        NULL,
        v_idem
    )
    RETURNING * INTO v_inserted;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_MATCH_REQUEST_SUBMITTED',
        'match_request',
        v_inserted.reference_code,
        'status=submitted'
    );

    -- Notify bureau staff with safe reference code only (never PII)
    FOR v_staff_id IN
        SELECT ur.user_id
        FROM public.user_roles ur
        WHERE ur.role = 'matchmaker'
    LOOP
        INSERT INTO public.notifications (
            recipient_user_id,
            event_type,
            safe_title,
            safe_body,
            resource_type,
            resource_id,
            idempotency_key
        ) VALUES (
            v_staff_id,
            'new_external_match_request',
            'New partner match request',
            format('Match request %s requires review.', v_inserted.reference_code),
            'emm_match_request',
            v_inserted.reference_code,
            format('emm-mr-%s-%s', v_inserted.id::text, v_staff_id::text)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END LOOP;

    RETURN jsonb_build_object(
        'id', v_inserted.id,
        'reference_code', v_inserted.reference_code,
        'status', v_inserted.status,
        'submitted_at', v_inserted.created_at,
        'duplicate', FALSE
    );
END;
$$;

-- Fixed from 00044_external_match_requests.sql
CREATE OR REPLACE FUNCTION public.withdraw_my_external_match_request(
    p_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_req public.external_match_requests%ROWTYPE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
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

    SELECT *
    INTO v_req
    FROM public.external_match_requests
    WHERE id = p_request_id
      AND requesting_partner_id = v_partner_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Match request not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_req.status NOT IN ('submitted', 'under_review') THEN
        RAISE EXCEPTION 'INVALID_TRANSITION: Request in status % cannot be withdrawn.', v_req.status
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.external_match_requests
    SET status = 'withdrawn',
        updated_at = v_now
    WHERE id = v_req.id;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_MATCH_REQUEST_WITHDRAWN',
        'match_request',
        v_req.reference_code,
        format('from=%s; to=withdrawn', v_req.status)
    );

    RETURN jsonb_build_object(
        'id', v_req.id,
        'reference_code', v_req.reference_code,
        'status', 'withdrawn',
        'updated_at', v_now
    );
END;
$$;

-- Fixed from 00045_external_match_request_review.sql
CREATE OR REPLACE FUNCTION public.review_external_match_request(
    p_request_id UUID,
    p_action TEXT,
    p_safe_feedback TEXT DEFAULT NULL,
    p_internal_review_note TEXT DEFAULT NULL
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
    v_safe_feedback TEXT;
    v_internal_note TEXT;
    v_req public.external_match_requests%ROWTYPE;
    v_new_status VARCHAR(40);
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_updated public.external_match_requests%ROWTYPE;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can review partner match requests.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_request_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: request_id is required.'
            USING ERRCODE = '22023';
    END IF;

    v_action := lower(btrim(COALESCE(p_action, '')));
    v_safe_feedback := NULLIF(btrim(COALESCE(p_safe_feedback, '')), '');
    v_internal_note := NULLIF(btrim(COALESCE(p_internal_review_note, '')), '');

    IF v_safe_feedback IS NOT NULL AND char_length(v_safe_feedback) > 500 THEN
        RAISE EXCEPTION 'INVALID_INPUT: safe_feedback must be at most 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_internal_note IS NOT NULL AND char_length(v_internal_note) > 2000 THEN
        RAISE EXCEPTION 'INVALID_INPUT: internal_review_note must be at most 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_req
    FROM public.external_match_requests
    WHERE id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Match request not found.'
            USING ERRCODE = 'P0002';
    END IF;

    CASE v_action
        WHEN 'start_review' THEN
            IF v_req.status NOT IN ('submitted', 'more_information_required', 'consent_verification_required', 'deferred') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot start_review from status %.', v_req.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'under_review';
        WHEN 'request_more_info' THEN
            IF v_req.status NOT IN ('submitted', 'under_review', 'consent_verification_required') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot request_more_info from status %.', v_req.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'more_information_required';
        WHEN 'request_consent_verification' THEN
            IF v_req.status NOT IN ('submitted', 'under_review', 'more_information_required') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot request_consent_verification from status %.', v_req.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'consent_verification_required';
        WHEN 'defer' THEN
            IF v_req.status NOT IN ('submitted', 'under_review', 'more_information_required', 'consent_verification_required') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot defer from status %.', v_req.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'deferred';
        WHEN 'proceed' THEN
            IF v_req.status NOT IN ('submitted', 'under_review', 'consent_verification_required') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot proceed from status %.', v_req.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'proceeding_to_evaluation';
        WHEN 'reject' THEN
            IF v_req.status NOT IN ('submitted', 'under_review', 'more_information_required', 'consent_verification_required', 'deferred') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot reject from status %.', v_req.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'rejected';
        WHEN 'close_duplicate' THEN
            IF v_req.status NOT IN ('submitted', 'under_review', 'more_information_required', 'consent_verification_required', 'deferred') THEN
                RAISE EXCEPTION 'INVALID_TRANSITION: Cannot close_duplicate from status %.', v_req.status
                    USING ERRCODE = '22023';
            END IF;
            v_new_status := 'closed_duplicate';
        ELSE
            RAISE EXCEPTION 'INVALID_INPUT: Unsupported review action %.', v_action
                USING ERRCODE = '22023';
    END CASE;

    UPDATE public.external_match_requests
    SET status = v_new_status,
        safe_feedback = COALESCE(v_safe_feedback, safe_feedback),
        internal_review_note = COALESCE(v_internal_note, internal_review_note),
        reviewed_by = v_caller_id,
        reviewed_at = v_now,
        updated_at = v_now
    WHERE id = p_request_id
    RETURNING * INTO v_updated;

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
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_MATCH_REQUEST_REVIEWED',
        'match_request',
        v_updated.reference_code,
        format('action=%s; from=%s; to=%s', v_action, v_req.status, v_new_status)
    );

    -- Safe partner notification (never leaks internal_review_note or counterpart PII)
    INSERT INTO public.notifications (
        recipient_user_id,
        event_type,
        safe_title,
        safe_body,
        resource_type,
        resource_id,
        idempotency_key
    ) VALUES (
        v_req.submitted_by_auth_user_id,
        'match_request_' || v_action,
        'Match request status updated',
        COALESCE(
            v_safe_feedback,
            format('Match request %s status is now %s.', v_updated.reference_code, v_new_status)
        ),
        'emm_match_request',
        v_updated.reference_code,
        format('emm-mr-rev-%s-%s-%s', v_updated.id::text, v_action, extract(epoch from v_now)::bigint)
    )
    ON CONFLICT (idempotency_key) DO NOTHING;

    RETURN jsonb_build_object(
        'id', v_updated.id,
        'reference_code', v_updated.reference_code,
        'previous_status', v_req.status,
        'status', v_updated.status,
        'reviewed_at', v_updated.reviewed_at
    );
END;
$$;

-- Fixed from 00046_link_match_request_to_match_case.sql
CREATE OR REPLACE FUNCTION public.link_external_match_request_to_case(
    p_request_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_req public.external_match_requests%ROWTYPE;
    v_case public.match_cases%ROWTYPE;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can link match requests to match cases.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_request_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: request_id is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_req
    FROM public.external_match_requests
    WHERE id = p_request_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Match request not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_req.status <> 'proceeding_to_evaluation' THEN
        RAISE EXCEPTION 'INVALID_STATE: Match request must be in proceeding_to_evaluation status (got %).', v_req.status
            USING ERRCODE = '22023';
    END IF;

    -- Idempotent handoff if already linked
    IF v_req.linked_match_case_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'request_id', v_req.id,
            'reference_code', v_req.reference_code,
            'linked_match_case_id', v_req.linked_match_case_id,
            'already_linked', TRUE
        );
    END IF;

    -- Reuse existing canonical match_cases workflow (never creates parallel decision logic)
    SELECT *
    INTO v_case
    FROM public.get_or_create_match_case(
        v_req.partner_owned_profile_id,
        v_req.network_profile_id,
        v_caller_id
    );

    UPDATE public.external_match_requests
    SET linked_match_case_id = v_case.id,
        updated_at = v_now
    WHERE id = v_req.id;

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
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_MATCH_REQUEST_LINKED_TO_CASE',
        'match_request',
        v_req.reference_code,
        'match_case_id=' || v_case.id::text
    );

    RETURN jsonb_build_object(
        'request_id', v_req.id,
        'reference_code', v_req.reference_code,
        'linked_match_case_id', v_case.id,
        'already_linked', FALSE
    );
END;
$$;

-- Fixed from 00048_match_request_followup_link.sql
CREATE OR REPLACE FUNCTION public.create_match_request_follow_up(
    p_request_id UUID,
    p_scheduled_date DATE,
    p_priority TEXT DEFAULT 'medium',
    p_notes TEXT DEFAULT NULL,
    p_scheduled_time TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_priority TEXT;
    v_notes TEXT;
    v_req public.external_match_requests%ROWTYPE;
    v_partner public.external_matchmakers%ROWTYPE;
    v_ref_code VARCHAR(30);
    v_fu_id UUID;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can create match-request follow-ups.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_request_id IS NULL OR p_scheduled_date IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: request_id and scheduled_date are required.'
            USING ERRCODE = '22023';
    END IF;

    v_priority := lower(btrim(COALESCE(p_priority, 'medium')));
    IF v_priority NOT IN ('low', 'medium', 'high', 'urgent') THEN
        v_priority := 'medium';
    END IF;

    v_notes := NULLIF(btrim(COALESCE(p_notes, '')), '');

    SELECT *
    INTO v_req
    FROM public.external_match_requests
    WHERE id = p_request_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Match request not found.'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT *
    INTO v_partner
    FROM public.external_matchmakers
    WHERE id = v_req.requesting_partner_id;

    IF NOT FOUND OR btrim(COALESCE(v_partner.phone, '')) = '' THEN
        RAISE EXCEPTION 'PARTNER_CONTACT_MISSING: Partner record or phone number is missing.'
            USING ERRCODE = '22023';
    END IF;

    v_ref_code := 'FU-MR-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.crm_follow_ups (
        reference_code,
        profile_id,
        match_case_id,
        external_match_request_id,
        target_type,
        contact_person,
        contact_phone,
        follow_up_type,
        priority,
        scheduled_date,
        scheduled_time,
        status,
        assigned_to,
        notes
    ) VALUES (
        v_ref_code,
        v_req.partner_owned_profile_id,
        v_req.linked_match_case_id,
        v_req.id,
        'external_match_request',
        v_partner.contact_person,
        v_partner.phone,
        'match_request_review',
        v_priority,
        p_scheduled_date,
        NULLIF(btrim(COALESCE(p_scheduled_time, '')), ''),
        'pending',
        v_caller_id,
        v_notes
    )
    RETURNING id INTO v_fu_id;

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
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_MATCH_REQUEST_FOLLOWUP_CREATED',
        'follow_up',
        v_ref_code,
        format('request_ref=%s; due=%s', v_req.reference_code, p_scheduled_date)
    );

    -- Reminder notification (marking read does NOT complete the CRM follow-up task)
    IF v_caller_id IS NOT NULL THEN
        INSERT INTO public.notifications (
            recipient_user_id,
            event_type,
            safe_title,
            safe_body,
            resource_type,
            resource_id,
            idempotency_key
        ) VALUES (
            v_caller_id,
            'match_request_followup_scheduled',
            'Follow-up scheduled',
            format('Follow-up %s scheduled for %s.', v_ref_code, p_scheduled_date),
            'crm_follow_up',
            v_ref_code,
            format('emm-fu-%s', v_fu_id::text)
        )
        ON CONFLICT (idempotency_key) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
        'id', v_fu_id,
        'reference_code', v_ref_code,
        'external_match_request_id', v_req.id,
        'status', 'pending',
        'scheduled_date', p_scheduled_date,
        'created_at', v_now
    );
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
