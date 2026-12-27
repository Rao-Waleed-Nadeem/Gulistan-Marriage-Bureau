-- ==============================================================================
-- Migration: 00045_external_match_request_review.sql
-- Task: EMM-042 (GMB-EMM Phase 4 — Nadeem Match-Request Review Queue)
-- Requirements: BR-08, BR-09, BR-10, GMB-EMM-05 §5, GMB-EMM-07
-- Description:
--   Adds staff-only list_external_match_requests() and
--   review_external_match_request() RPCs with row-level locking, explicit
--   action transitions (more info, consent verification, proceed, defer,
--   reject, close duplicate), PII-free audit_events, and safe partner
--   notifications. `proceed` strictly queues for internal evaluation — it
--   NEVER approves a match, creates disclosure rights, or issues share grants.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Staff-Only Paginated Match-Request Queue RPC (Retains Internal Provenance)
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
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(auth.uid()) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can view partner match requests.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);

    SELECT COUNT(*)
    INTO v_total_count
    FROM public.external_match_requests r
    WHERE (p_status IS NULL OR r.status = p_status);

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', r.id,
            'reference_code', r.reference_code,
            'requesting_partner_id', r.requesting_partner_id,
            'partner_owned_profile_id', r.partner_owned_profile_id,
            'own_profile_ref', own_p.reference_code,
            'network_profile_id', r.network_profile_id,
            'network_profile_ref', net_p.reference_code,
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

REVOKE ALL ON FUNCTION public.list_external_match_requests(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_external_match_requests(TEXT, INT, INT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Staff-Only Audited Match-Request Review RPC
-- ------------------------------------------------------------------------------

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
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_MATCH_REQUEST_REVIEWED',
        'match_request:' || v_updated.reference_code,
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

REVOKE ALL ON FUNCTION public.review_external_match_request(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_external_match_request(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
