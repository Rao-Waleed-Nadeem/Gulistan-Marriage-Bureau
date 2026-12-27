-- ==============================================================================
-- Migration: 00048_match_request_followup_link.sql
-- Task: EMM-060 (GMB-EMM Phase 6 — Follow-Up Integration)
-- Requirements: BR-08, BR-11, GMB-EMM-06, GMB-EMM-09 (EMM-060)
-- Description:
--   Links crm_follow_ups to external_match_requests via an additive nullable FK
--   and adds staff-only create_match_request_follow_up() RPC.
--   Marking a notification read NEVER completes the underlying CRM follow-up.
-- ==============================================================================

BEGIN;

ALTER TABLE public.crm_follow_ups
    ADD COLUMN IF NOT EXISTS external_match_request_id UUID NULL
        REFERENCES public.external_match_requests(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_crm_follow_ups_emm_request
    ON public.crm_follow_ups (external_match_request_id)
    WHERE external_match_request_id IS NOT NULL;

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
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_MATCH_REQUEST_FOLLOWUP_CREATED',
        'follow_up:' || v_ref_code,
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

REVOKE ALL ON FUNCTION public.create_match_request_follow_up(UUID, DATE, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_match_request_follow_up(UUID, DATE, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
