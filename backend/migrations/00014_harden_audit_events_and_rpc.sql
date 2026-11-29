-- ==============================================================================
-- Migration: 00014_harden_audit_events_and_rpc.sql
-- Description: Closes direct audit_events INSERT / TRUNCATE / mutation exposure
-- for authenticated clients, enforces append-only SELECT-only table privileges
-- for authenticated callers, and hardens public.record_audit_event() to derive
-- actor_id and actor_role strictly from verified auth context and user_roles
-- while validating action/target inputs and caller privilege boundaries.
-- Task: T-042 (Remediation of Finding GMB-SEC-02)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Remove Direct Authenticated Table Write Privileges on audit_events
-- ------------------------------------------------------------------------------
-- Direct authenticated INSERT allowed an active customer to pass actor_id =
-- auth.uid() alongside a forged actor_role (e.g., 'admin') and privileged
-- action claims. Remove direct INSERT and superfluous mutation privileges from
-- PUBLIC, anon, and authenticated; keep append-only audit SELECT for staff via
-- RLS policy audit_events_staff_select and full access for service_role.

DROP POLICY IF EXISTS audit_events_insert ON public.audit_events;

REVOKE ALL ON TABLE public.audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.audit_events TO authenticated;
GRANT ALL ON TABLE public.audit_events TO service_role;

-- ------------------------------------------------------------------------------
-- 2. Harden Trusted Server RPC: public.record_audit_event
-- ------------------------------------------------------------------------------
-- Derives actor_id and actor_role strictly from verified auth.uid(),
-- auth.role(), and public.user_roles (deterministic highest-privilege order),
-- enforces active account status, validates action/target format, restricts
-- non-staff customer callers to customer-owned self-service registration events,
-- restricts administrative audit actions to admin/service_role, and sanitizes
-- control characters / excessive length in details.

CREATE OR REPLACE FUNCTION public.record_audit_event(
    p_action VARCHAR(100),
    p_target_type VARCHAR(50),
    p_target_id VARCHAR(100),
    p_details TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service_role BOOLEAN;
    v_actor_id UUID;
    v_actor_role VARCHAR(50);
    v_clean_action VARCHAR(100);
    v_clean_target_type VARCHAR(50);
    v_clean_target_id VARCHAR(100);
    v_clean_details TEXT;
    v_event_id UUID;
BEGIN
    v_is_service_role := (auth.role() = 'service_role');

    IF v_is_service_role THEN
        v_actor_id := auth.uid();
        v_actor_role := 'service_role';
    ELSE
        v_actor_id := auth.uid();
        IF v_actor_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to record audit events.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_actor_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Suspended or unverified user cannot record audit events.'
                USING ERRCODE = '42501';
        END IF;

        SELECT ur.role::text
        INTO v_actor_role
        FROM public.user_roles ur
        WHERE ur.user_id = v_actor_id
        ORDER BY CASE ur.role
            WHEN 'admin'::public.app_role THEN 1
            WHEN 'matchmaker'::public.app_role THEN 2
            WHEN 'customer'::public.app_role THEN 3
            ELSE 4
        END
        LIMIT 1;

        IF v_actor_role IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Account has no assigned system role in user_roles.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Validate and normalize action, target_type, target_id, and details
    v_clean_action := UPPER(BTRIM(COALESCE(p_action, '')));
    v_clean_target_type := LOWER(BTRIM(COALESCE(p_target_type, '')));
    v_clean_target_id := BTRIM(COALESCE(p_target_id, ''));
    v_clean_details := NULLIF(
        LEFT(
            regexp_replace(COALESCE(p_details, ''), E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]', '', 'g'),
            1000
        ),
        ''
    );
    IF v_clean_details IS NOT NULL THEN
        v_clean_details := NULLIF(BTRIM(v_clean_details), '');
    END IF;

    IF v_clean_action !~ '^[A-Z0-9_.:-]{2,100}$' THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Invalid audit action format.'
            USING ERRCODE = '22023';
    END IF;

    IF v_clean_target_type !~ '^[a-z0-9_.:-]{2,50}$' THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Invalid audit target_type format.'
            USING ERRCODE = '22023';
    END IF;

    IF char_length(v_clean_target_id) < 1
       OR char_length(v_clean_target_id) > 100
       OR v_clean_target_id ~ E'[\\x00-\\x1F\\x7F]' THEN
        RAISE EXCEPTION 'VALIDATION_ERROR: Invalid audit target_id.'
            USING ERRCODE = '22023';
    END IF;

    -- Enforce role-scoped action allowlists so callers cannot forge privileged actions
    IF v_actor_role = 'customer' THEN
        IF v_clean_action NOT IN ('NEW_PROFILE_SAVED', 'CUSTOMER_PROFILE_SUBMITTED') THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Customer role cannot record privileged or operational audit action %.', v_clean_action
                USING ERRCODE = '42501';
        END IF;

        IF v_clean_target_type NOT IN ('profile', 'gls', 'registration') THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Invalid audit target_type % for customer action.', v_clean_target_type
                USING ERRCODE = '42501';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE (p.reference_code = v_clean_target_id OR p.id::text = v_clean_target_id)
              AND (p.account_id = v_actor_id OR p.created_by = v_actor_id)
        ) THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Customer audit target must reference an owned profile.'
                USING ERRCODE = '42501';
        END IF;
    ELSIF v_actor_role = 'matchmaker' THEN
        IF v_clean_action IN (
            'REGIONAL_CONVENTIONS_UPDATED',
            'MIGRATION_BATCH_ROLLED_BACK',
            'MATCH_APPROVAL_ADMIN_OVERRIDE'
        )
        OR v_clean_action LIKE 'ROLE_%'
        OR v_clean_action LIKE 'ADMIN_%' THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Administrative audit action % requires admin role.', v_clean_action
                USING ERRCODE = '42501';
        END IF;
    END IF;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    ) VALUES (
        v_actor_id,
        v_actor_role,
        v_clean_action,
        v_clean_target_type,
        v_clean_target_id,
        v_clean_details
    ) RETURNING id INTO v_event_id;

    RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_audit_event(VARCHAR, VARCHAR, VARCHAR, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_audit_event(VARCHAR, VARCHAR, VARCHAR, TEXT) TO authenticated, service_role;

COMMIT;
