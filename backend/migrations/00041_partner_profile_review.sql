-- ==============================================================================
-- Migration: 00041_partner_profile_review.sql
-- Task: EMM-022 (GMB-EMM Phase 2 — Nadeem Review of Partner Profiles)
-- Requirements: BR-03, BR-10, GMB-EMM-04 §2, GMB-EMM-07
-- Description:
--   Adds staff-only review_partner_profile() RPC with row-level locking,
--   explicit status transitions controlling discovery eligibility, PII-free
--   audit_events logging, and safe in-app notification to the submitting partner.
--   Does NOT grant partner_discovery consent automatically on approval.
-- ==============================================================================

BEGIN;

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
        target,
        details
    ) VALUES (
        v_caller_id,
        v_caller_role,
        'EMM_PARTNER_PROFILE_REVIEWED',
        'profile:' || v_updated.reference_code,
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

REVOKE ALL ON FUNCTION public.review_partner_profile(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_partner_profile(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
