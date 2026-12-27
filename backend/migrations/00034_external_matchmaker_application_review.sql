-- ==============================================================================
-- Migration: 00034_external_matchmaker_application_review.sql
-- Task: EMM-011 (GMB-EMM Phase 1 — Nadeem Application Review Workflow)
-- Requirements: BR-01, BR-10, GMB-EMM-03, GMB-EMM-07
-- Description:
--   Adds staff-only RPCs for listing and reviewing external partner
--   applications with row-level locking, explicit state-machine transitions,
--   contact-vs-identity verification guards, append-only application event
--   history, and minimal PII-free bureau audit_events entries.
--   Approval transitions strictly to `approved_activation_pending`, never
--   directly to `active` (account activation remains a separate step).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Staff-Only Paginated Application Review Queue RPC
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_external_matchmaker_applications(
    p_status TEXT DEFAULT NULL,
    p_duplicate_only BOOLEAN DEFAULT FALSE,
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
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to view partner applications.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(auth.uid()) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can view partner applications.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);

    SELECT COUNT(*)
    INTO v_total_count
    FROM public.external_matchmaker_applications a
    WHERE (p_status IS NULL OR a.status = p_status)
      AND (NOT COALESCE(p_duplicate_only, FALSE) OR a.duplicate_flag = TRUE);

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', a.id,
            'reference_code', a.reference_code,
            'applicant_name', a.applicant_name,
            'agency_name', a.agency_name,
            'phone', a.phone,
            'email', a.email,
            'city', a.city,
            'experience_summary', a.experience_summary,
            'status', a.status,
            'verification_status', a.verification_status,
            'verification_method', a.verification_method,
            'verification_outcome', a.verification_outcome,
            'verified_at', a.verified_at,
            'reviewer_id', a.reviewer_id,
            'reviewed_at', a.reviewed_at,
            'review_note_safe', a.review_note_safe,
            'internal_review_note', a.internal_review_note,
            'linked_matchmaker_id', a.linked_matchmaker_id,
            'duplicate_flag', a.duplicate_flag,
            'duplicate_note', a.duplicate_note,
            'created_at', a.created_at,
            'updated_at', a.updated_at
        ) AS row_item
        FROM public.external_matchmaker_applications a
        WHERE (p_status IS NULL OR a.status = p_status)
          AND (NOT COALESCE(p_duplicate_only, FALSE) OR a.duplicate_flag = TRUE)
        ORDER BY a.created_at DESC, a.id DESC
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

REVOKE ALL ON FUNCTION public.list_external_matchmaker_applications(TEXT, BOOLEAN, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_external_matchmaker_applications(TEXT, BOOLEAN, INT, INT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Staff-Only Audited Application Review Transition RPC
-- ------------------------------------------------------------------------------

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
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_APPLICATION_REVIEWED',
        'application:' || v_updated.reference_code,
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

REVOKE ALL ON FUNCTION public.review_external_matchmaker_application(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_external_matchmaker_application(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
