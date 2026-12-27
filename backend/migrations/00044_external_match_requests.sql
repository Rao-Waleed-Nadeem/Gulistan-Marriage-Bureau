-- ==============================================================================
-- Migration: 00044_external_match_requests.sql
-- Task: EMM-040 (GMB-EMM Phase 4 — Pair Eligibility Constraints & Service)
-- Requirements: BR-07, BR-08, BR-09, GMB-EMM-05, Owner Decision 9.7 #5
-- Description:
--   Adds public.external_match_requests enforcing:
--   - Exactly one partner-owned active profile + one eligible network profile
--   - Prohibits self-pair and two profiles owned by the requesting partner
--   - Canonical pair uniqueness (prevents reversed duplicates & re-requesting
--     rejected/closed pairs by default per Owner Decision 9.7 #5)
--   - Query-time partner_discovery consent verification on the network profile
--   - Safe staff notification on submission (request is NOT match approval)
--   - Partner withdrawal strictly in submitted/under_review states
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. External Match Requests Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.external_match_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_code VARCHAR(32) NOT NULL,
    requesting_partner_id UUID NOT NULL REFERENCES public.external_matchmakers(id) ON DELETE RESTRICT,
    submitted_by_auth_user_id UUID NOT NULL,
    partner_owned_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    network_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    pair_low_id UUID GENERATED ALWAYS AS (LEAST(partner_owned_profile_id, network_profile_id)) STORED,
    pair_high_id UUID GENERATED ALWAYS AS (GREATEST(partner_owned_profile_id, network_profile_id)) STORED,
    status VARCHAR(40) NOT NULL DEFAULT 'submitted',
    requester_note VARCHAR(1000) NULL,
    safe_feedback VARCHAR(500) NULL,
    internal_review_note TEXT NULL,
    linked_match_case_id UUID NULL REFERENCES public.match_cases(id) ON DELETE SET NULL,
    idempotency_key VARCHAR(160) NULL,
    reviewed_by UUID NULL,
    reviewed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT uq_emm_match_requests_ref UNIQUE (reference_code),
    CONSTRAINT uq_emm_match_requests_idempotency UNIQUE (idempotency_key),
    -- Canonical pair uniqueness across orientation (also blocks rejected/closed re-requests per 9.7 #5)
    CONSTRAINT uq_emm_match_requests_canonical_pair UNIQUE (requesting_partner_id, pair_low_id, pair_high_id),
    CONSTRAINT chk_emm_match_req_distinct_profiles CHECK (partner_owned_profile_id <> network_profile_id),
    CONSTRAINT chk_emm_match_req_status CHECK (status IN (
        'submitted',
        'under_review',
        'more_information_required',
        'consent_verification_required',
        'deferred',
        'proceeding_to_evaluation',
        'rejected',
        'closed_duplicate',
        'withdrawn',
        'completed'
    ))
);

CREATE INDEX IF NOT EXISTS idx_emm_match_req_partner_created
    ON public.external_match_requests (requesting_partner_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_emm_match_req_status_created
    ON public.external_match_requests (status, created_at DESC);

-- ------------------------------------------------------------------------------
-- 2. Default-Deny RLS & Least-Privilege Grants
-- ------------------------------------------------------------------------------

ALTER TABLE public.external_match_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.external_match_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.external_match_requests TO authenticated;
GRANT ALL ON TABLE public.external_match_requests TO service_role;

DROP POLICY IF EXISTS emm_match_req_staff_select ON public.external_match_requests;
CREATE POLICY emm_match_req_staff_select
    ON public.external_match_requests
    FOR SELECT
    TO authenticated
    USING (public.auth_is_staff() AND public.auth_is_account_active(auth.uid()));

DROP POLICY IF EXISTS emm_match_req_partner_select ON public.external_match_requests;
CREATE POLICY emm_match_req_partner_select
    ON public.external_match_requests
    FOR SELECT
    TO authenticated
    USING (requesting_partner_id = public.auth_external_matchmaker_id());

-- ------------------------------------------------------------------------------
-- 3. Submit Cross-Match Request RPC (Strict Server-Side Pair Validation)
-- ------------------------------------------------------------------------------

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
        target,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_MATCH_REQUEST_SUBMITTED',
        'match_request:' || v_inserted.reference_code,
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

REVOKE ALL ON FUNCTION public.submit_external_match_request(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_external_match_request(UUID, UUID, TEXT, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Partner Withdrawal RPC (Owner Decision 9.7 #5: submitted/under_review only)
-- ------------------------------------------------------------------------------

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
        target,
        details
    ) VALUES (
        v_uid,
        'external_partner',
        'EMM_MATCH_REQUEST_WITHDRAWN',
        'match_request:' || v_req.reference_code,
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

REVOKE ALL ON FUNCTION public.withdraw_my_external_match_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_my_external_match_request(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Partner-Scoped Safe Status Projection RPC (Excludes internal_review_note)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_external_match_requests(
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
    v_partner_id UUID;
    v_effective_limit INT;
    v_effective_offset INT;
    v_total_count BIGINT;
    v_items JSONB;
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

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);

    SELECT COUNT(*)
    INTO v_total_count
    FROM public.external_match_requests r
    WHERE r.requesting_partner_id = v_partner_id;

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', r.id,
            'reference_code', r.reference_code,
            'own_profile_ref', own_p.reference_code,
            'network_profile_ref', net_p.reference_code,
            'network_source_label', 'Gulistan Network Profile',
            'status', r.status,
            'safe_feedback', r.safe_feedback,
            'submitted_at', r.created_at,
            'updated_at', r.updated_at
        ) AS row_item
        FROM public.external_match_requests r
        INNER JOIN public.profiles own_p ON own_p.id = r.partner_owned_profile_id
        INNER JOIN public.profiles net_p ON net_p.id = r.network_profile_id
        WHERE r.requesting_partner_id = v_partner_id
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

REVOKE ALL ON FUNCTION public.get_my_external_match_requests(INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_external_match_requests(INT, INT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
