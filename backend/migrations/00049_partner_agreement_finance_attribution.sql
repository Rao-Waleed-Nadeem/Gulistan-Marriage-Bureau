-- ==============================================================================
-- Migration: 00049_partner_agreement_finance_attribution.sql
-- Task: EMM-062 (GMB-EMM Phase 6 — Agreement-Linked Financial Attribution)
-- Requirements: BR-12, GMB-EMM-05 §9, Owner Decision 9.7 #6
-- Description:
--   Adds nullable agreement_id, external_match_request_id, and
--   commission_milestone attribution columns to public.financial_transactions.
--   NEVER auto-calculates or creates commissions on profile/match-request submission.
--   Adds capability-gated read-only get_my_partner_finance_summary() RPC
--   requiring `view_own_finance` capability (defaults FALSE).
-- ==============================================================================

BEGIN;

ALTER TABLE public.financial_transactions
    ADD COLUMN IF NOT EXISTS agreement_id UUID NULL
        REFERENCES public.matchmaker_agreements(id) ON DELETE RESTRICT;

ALTER TABLE public.financial_transactions
    ADD COLUMN IF NOT EXISTS external_match_request_id UUID NULL
        REFERENCES public.external_match_requests(id) ON DELETE SET NULL;

ALTER TABLE public.financial_transactions
    ADD COLUMN IF NOT EXISTS commission_milestone VARCHAR(80) NULL;

CREATE INDEX IF NOT EXISTS idx_financial_tx_agreement
    ON public.financial_transactions (agreement_id)
    WHERE agreement_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_financial_tx_emm_request
    ON public.financial_transactions (external_match_request_id)
    WHERE external_match_request_id IS NOT NULL;

-- ------------------------------------------------------------------------------
-- Read-Only Partner Own-Finance Summary RPC (Gated by view_own_finance)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_my_partner_finance_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_partner_id UUID;
    v_partner_code VARCHAR(50);
    v_agreement JSONB;
    v_transactions JSONB;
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

    IF NOT public.auth_partner_has_capability('view_own_finance') THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active partner with view_own_finance capability is required.'
            USING ERRCODE = '42501';
    END IF;

    v_partner_id := public.auth_external_matchmaker_id();
    IF v_partner_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Active external partner link required.'
            USING ERRCODE = '42501';
    END IF;

    SELECT code
    INTO v_partner_code
    FROM public.external_matchmakers
    WHERE id = v_partner_id;

    SELECT jsonb_build_object(
        'agreement_code', a.agreement_code,
        'fee_type', a.fee_type,
        'percentage_rate', a.percentage_rate,
        'flat_fee_pkr', a.flat_fee_pkr,
        'effective_from', a.effective_from,
        'effective_to', a.effective_to
    )
    INTO v_agreement
    FROM public.matchmaker_agreements a
    WHERE a.matchmaker_id = v_partner_id
      AND a.is_active = TRUE
    ORDER BY a.effective_from DESC
    LIMIT 1;

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_transactions
    FROM (
        SELECT jsonb_build_object(
            'reference_code', t.reference_code,
            'transaction_type', t.transaction_type,
            'amount_pkr', t.amount_pkr,
            'currency', t.currency,
            'status', t.status,
            'commission_milestone', t.commission_milestone,
            'effective_date', t.effective_date
        ) AS row_item
        FROM public.financial_transactions t
        WHERE t.matchmaker_id IN (v_partner_id::text, v_partner_code)
        ORDER BY t.effective_date DESC, t.created_at DESC
        LIMIT 50
    ) sub;

    RETURN jsonb_build_object(
        'partner_code', v_partner_code,
        'active_agreement', v_agreement,
        'recent_transactions', v_transactions,
        'generated_at', timezone('utc'::text, now())
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_partner_finance_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_partner_finance_summary() TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
