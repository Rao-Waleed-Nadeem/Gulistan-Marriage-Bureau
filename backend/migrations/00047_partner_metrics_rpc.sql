-- ==============================================================================
-- Migration: 00047_partner_metrics_rpc.sql
-- Task: EMM-061 (GMB-EMM Phase 6 — Partner Metrics)
-- Requirements: BR-09, BR-10, GMB-EMM-09 (EMM-061)
-- Description:
--   Adds get_my_partner_metrics() RPC returning strictly own-partner counts
--   for submitted profiles and cross-match requests. Never exposes other
--   partners' metrics, rankings, PII, or financial amounts.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_my_partner_metrics()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_profiles JSONB;
    v_requests JSONB;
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

    SELECT jsonb_build_object(
        'total_submitted', COUNT(*),
        'pending_review', COUNT(*) FILTER (WHERE status = 'pending_review'),
        'approved', COUNT(*) FILTER (WHERE status = 'approved'),
        'active', COUNT(*) FILTER (WHERE status = 'active'),
        'inactive', COUNT(*) FILTER (WHERE status = 'inactive'),
        'restricted', COUNT(*) FILTER (WHERE status = 'restricted')
    )
    INTO v_profiles
    FROM public.profiles
    WHERE source_partner_id = v_partner_id;

    SELECT jsonb_build_object(
        'total', COUNT(*),
        'submitted', COUNT(*) FILTER (WHERE status = 'submitted'),
        'under_review', COUNT(*) FILTER (WHERE status = 'under_review'),
        'more_information_required', COUNT(*) FILTER (WHERE status = 'more_information_required'),
        'consent_verification_required', COUNT(*) FILTER (WHERE status = 'consent_verification_required'),
        'deferred', COUNT(*) FILTER (WHERE status = 'deferred'),
        'proceeding_to_evaluation', COUNT(*) FILTER (WHERE status = 'proceeding_to_evaluation'),
        'rejected', COUNT(*) FILTER (WHERE status = 'rejected'),
        'closed_duplicate', COUNT(*) FILTER (WHERE status = 'closed_duplicate'),
        'withdrawn', COUNT(*) FILTER (WHERE status = 'withdrawn'),
        'completed', COUNT(*) FILTER (WHERE status = 'completed')
    )
    INTO v_requests
    FROM public.external_match_requests
    WHERE requesting_partner_id = v_partner_id;

    RETURN jsonb_build_object(
        'profiles', v_profiles,
        'match_requests', v_requests,
        'generated_at', timezone('utc'::text, now())
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_partner_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_partner_metrics() TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
