-- ==============================================================================
-- Migration: 00046_link_match_request_to_match_case.sql
-- Task: EMM-043 (GMB-EMM Phase 4 — Existing Match-Case Integration)
-- Requirements: BR-08, BR-10, GMB-EMM-05 §6, GMB-EMM-07
-- Description:
--   Adds staff-only link_external_match_request_to_case() RPC that hands off
--   a `proceeding_to_evaluation` partner match request to the existing
--   public.get_or_create_match_case() workflow.
--   Does NOT create a parallel match-decision engine, approve matches, or
--   issue share grants.
-- ==============================================================================

BEGIN;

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
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_MATCH_REQUEST_LINKED_TO_CASE',
        'match_request:' || v_req.reference_code,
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

REVOKE ALL ON FUNCTION public.link_external_match_request_to_case(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_external_match_request_to_case(UUID) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
