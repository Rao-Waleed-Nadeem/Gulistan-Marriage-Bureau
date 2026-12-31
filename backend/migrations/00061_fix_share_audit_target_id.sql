-- ==============================================================================
-- Migration: 00061_fix_share_audit_target_id.sql
-- Purpose: Fixes error when sharing own profiles to external matchmakers:
--   `null value in column "target_id" of relation "audit_events" violates not-null constraint`
--   in set_own_profile_discovery_visibility().
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.set_own_profile_discovery_visibility(
    p_profile_ids UUID[],
    p_grant BOOLEAN,
    p_fields TEXT[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_clean_fields TEXT[];
    v_pid UUID;
    v_ref_code VARCHAR(20);
    v_last_ref VARCHAR(20);
    v_updated_count INT := 0;
    v_status VARCHAR(20);
    v_staff_name TEXT;
    v_target_id TEXT;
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
            RAISE EXCEPTION 'UNAUTHORIZED: Only authorized bureau staff can configure partner discovery visibility.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: At least one profile_id is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_grant IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: p_grant flag is required.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_fields := CASE
        WHEN p_grant IS TRUE THEN public.sanitize_discovery_visible_fields(p_fields)
        ELSE NULL
    END;

    IF p_grant IS TRUE AND (v_clean_fields IS NULL OR array_length(v_clean_fields, 1) IS NULL) THEN
        v_clean_fields := ARRAY['gender', 'age', 'marital_status', 'current_city', 'education_level', 'occupation'];
    END IF;

    v_status := CASE WHEN p_grant IS TRUE THEN 'granted' ELSE 'withdrawn' END;

    SELECT COALESCE(up.display_name, 'Rao Nadeem Iqbal')
    INTO v_staff_name
    FROM public.user_profiles up
    WHERE up.id = v_caller_id
    LIMIT 1;
    v_staff_name := COALESCE(NULLIF(btrim(v_staff_name), ''), 'Rao Nadeem Iqbal');

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'matchmaker'
        )
    END;

    FOREACH v_pid IN ARRAY p_profile_ids LOOP
        -- Restrict strictly to Nadeem's own profiles (source_partner_id IS NULL)
        UPDATE public.profiles p
        SET discovery_visible_fields = v_clean_fields,
            updated_at = v_now
        WHERE p.id = v_pid
          AND p.source_partner_id IS NULL
          AND p.status NOT IN ('inactive', 'restricted')
        RETURNING p.reference_code INTO v_ref_code;

        IF FOUND THEN
            v_last_ref := v_ref_code;
            INSERT INTO public.candidate_consents (
                profile_id,
                consent_type,
                is_granted,
                status,
                submitter_relationship,
                submitter_name,
                certified_at
            ) VALUES (
                v_pid,
                'partner_discovery',
                p_grant,
                v_status,
                'other',
                v_staff_name,
                v_now
            );

            v_updated_count := v_updated_count + 1;
        END IF;
    END LOOP;

    v_target_id := CASE
        WHEN v_updated_count = 1 AND v_last_ref IS NOT NULL THEN v_last_ref
        ELSE format('batch-%s-%s', v_updated_count, extract(epoch from v_now)::bigint)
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
        'EMM_DISCOVERY_VISIBILITY_UPDATED',
        'profile_batch',
        v_target_id,
        jsonb_build_object(
            'updated_count', v_updated_count,
            'granted', p_grant,
            'field_count', COALESCE(array_length(v_clean_fields, 1), 0)
        )
    );

    RETURN jsonb_build_object(
        'updated_count', v_updated_count,
        'granted', p_grant,
        'visible_fields', COALESCE(to_jsonb(v_clean_fields), 'null'::jsonb)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.set_own_profile_discovery_visibility(UUID[], BOOLEAN, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_own_profile_discovery_visibility(UUID[], BOOLEAN, TEXT[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
