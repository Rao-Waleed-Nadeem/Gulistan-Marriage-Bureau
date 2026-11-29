-- ==============================================================================
-- Migration: 00015_harden_share_grants_and_approval_binding.sql
-- Description: Binds share-grant issuance and redemption strictly to persisted
-- Nadeem approvals, eligible match evaluations, active counterpart/subject
-- standing, recipient identity, and purpose-specific candidate consents; derives
-- authorized_fields and disclosed_snapshot on the server; removes direct
-- authenticated write/TRUNCATE access on share_grants and match_decisions; and
-- hardens match decision/case RPC actor binding and execution grants.
-- Task: T-043 (Remediation of Finding GMB-SEC-03)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Schema Addition & Least-Privilege Table Hardening
-- ------------------------------------------------------------------------------
-- Record the persisted counterpart recipient profile derived from match_cases.

ALTER TABLE public.share_grants
    ADD COLUMN IF NOT EXISTS recipient_profile_id UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_share_grants_recipient_profile
    ON public.share_grants (recipient_profile_id);

-- Close direct authenticated write/TRUNCATE bypasses on share_grants and
-- match_decisions; all state creation/mutation flows strictly through hardened
-- SECURITY DEFINER RPCs while preserving authorized SELECT via RLS.
DROP POLICY IF EXISTS share_grants_staff_manage ON public.share_grants;
REVOKE ALL ON TABLE public.share_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.share_grants TO authenticated;
GRANT ALL ON TABLE public.share_grants TO service_role;

DROP POLICY IF EXISTS decisions_matchmaker_manage ON public.match_decisions;
REVOKE ALL ON TABLE public.match_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.match_decisions TO authenticated;
GRANT ALL ON TABLE public.match_decisions TO service_role;

-- ------------------------------------------------------------------------------
-- 2. Harden Match Case & Match Decision RPCs (Supporting Integrity Boundary)
-- ------------------------------------------------------------------------------
-- Ensure non-service callers cannot spoof created_by or decided_by UUIDs,
-- inactive accounts fail closed, and PUBLIC/anon EXECUTE access is revoked.

CREATE OR REPLACE FUNCTION public.get_or_create_match_case(
    p_profile_a_id UUID,
    p_profile_b_id UUID,
    p_created_by UUID DEFAULT NULL
)
RETURNS public.match_cases
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service_role BOOLEAN;
    v_low_id UUID;
    v_high_id UUID;
    v_case public.match_cases;
    v_caller_id UUID;
    v_case_code VARCHAR(30);
BEGIN
    v_is_service_role := (auth.role() = 'service_role');

    IF NOT v_is_service_role THEN
        IF auth.uid() IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to create or access match cases.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(auth.uid()) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or pending verification.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_staff() THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only bureau staff may create or access match cases.'
                USING ERRCODE = '42501';
        END IF;

        v_caller_id := auth.uid();
    ELSE
        v_caller_id := COALESCE(p_created_by, auth.uid());
    END IF;

    IF p_profile_a_id IS NULL OR p_profile_b_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_PROFILES: Profile IDs must not be null.'
            USING ERRCODE = '22023';
    END IF;

    IF p_profile_a_id = p_profile_b_id THEN
        RAISE EXCEPTION 'SELF_PAIR_PROHIBITED: A profile cannot be matched with itself.'
            USING ERRCODE = '22023';
    END IF;

    v_low_id := LEAST(p_profile_a_id, p_profile_b_id);
    v_high_id := GREATEST(p_profile_a_id, p_profile_b_id);

    SELECT * INTO v_case
    FROM public.match_cases
    WHERE (profile_a_id = v_low_id AND profile_b_id = v_high_id)
       OR (profile_a_id = v_high_id AND profile_b_id = v_low_id)
    LIMIT 1;

    IF v_case.id IS NOT NULL THEN
        RETURN v_case;
    END IF;

    v_case_code := 'MC-' || UPPER(SUBSTRING(REPLACE(v_low_id::text, '-', '') FROM 1 FOR 4)) || '-' ||
                            UPPER(SUBSTRING(REPLACE(v_high_id::text, '-', '') FROM 1 FOR 4)) || '-' ||
                            FLOOR(100 + RANDOM() * 900)::text;

    INSERT INTO public.match_cases (
        case_code,
        profile_a_id,
        profile_b_id,
        status,
        created_by,
        created_at,
        updated_at
    ) VALUES (
        v_case_code,
        v_low_id,
        v_high_id,
        'suggested',
        v_caller_id,
        timezone('utc'::text, now()),
        timezone('utc'::text, now())
    )
    RETURNING * INTO v_case;

    RETURN v_case;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_match_decision(
    p_match_case_id UUID,
    p_decision VARCHAR(30),
    p_reason_code VARCHAR(100),
    p_notes TEXT DEFAULT NULL,
    p_decided_by UUID DEFAULT NULL,
    p_admin_override BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service_role BOOLEAN;
    v_case public.match_cases;
    v_latest_eval public.match_evaluations;
    v_caller_id UUID;
    v_decision_id UUID;
    v_new_status VARCHAR(40);
    v_is_matchmaker BOOLEAN := FALSE;
    v_is_admin BOOLEAN := FALSE;
    v_decided_at TIMESTAMPTZ;
BEGIN
    v_is_service_role := (auth.role() = 'service_role');

    IF NOT v_is_service_role THEN
        v_caller_id := auth.uid();
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to record match decisions.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Suspended or unverified account cannot record match decisions.'
                USING ERRCODE = '42501';
        END IF;

        v_is_matchmaker := public.auth_has_role('matchmaker'::public.app_role);
        v_is_admin := public.auth_has_role('admin'::public.app_role);

        IF NOT (v_is_matchmaker OR v_is_admin) THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only matchmaker Nadeem or an authorized bureau administrator may record match decisions.'
                USING ERRCODE = '42501';
        END IF;
    ELSE
        v_caller_id := COALESCE(p_decided_by, auth.uid());
        v_is_admin := TRUE;
    END IF;

    IF p_decision NOT IN ('approved', 'rejected', 'deferred') THEN
        RAISE EXCEPTION 'INVALID_DECISION: Decision must be approved, rejected, or deferred.'
            USING ERRCODE = '22023';
    END IF;

    IF v_is_admin AND NOT v_is_matchmaker AND NOT v_is_service_role THEN
        IF p_admin_override IS NOT TRUE THEN
            RAISE EXCEPTION 'ADMIN_OVERRIDE_REQUIRED: Administrative match decision requires explicit admin_override flag.'
                USING ERRCODE = '42501';
        END IF;

        INSERT INTO public.audit_events (
            actor_id,
            actor_role,
            action,
            target_type,
            target_id,
            details
        ) VALUES (
            v_caller_id,
            'admin',
            'match_approval_admin_override',
            'match_case',
            p_match_case_id::text,
            jsonb_build_object(
                'decision', p_decision,
                'reason_code', p_reason_code,
                'admin_override', TRUE
            )::text
        );
    END IF;

    SELECT * INTO v_case
    FROM public.match_cases
    WHERE id = p_match_case_id
    FOR UPDATE;

    IF v_case.id IS NULL THEN
        RAISE EXCEPTION 'NOT_FOUND: Match case % not found.', p_match_case_id
            USING ERRCODE = 'P0002';
    END IF;

    IF p_decision = 'approved' THEN
        SELECT * INTO v_latest_eval
        FROM public.match_evaluations
        WHERE match_case_id = p_match_case_id
        ORDER BY evaluated_at DESC, id DESC
        LIMIT 1;

        IF v_latest_eval.id IS NULL THEN
            RAISE EXCEPTION 'NO_EVALUATION_FOUND: A match proposal cannot be approved without a persisted match evaluation.'
                USING ERRCODE = '42501';
        END IF;

        IF v_latest_eval.mandatory_satisfied IS NOT TRUE THEN
            RAISE EXCEPTION 'CANNOT_APPROVE_INELIGIBLE_MATCH: Mandatory matching criteria are not satisfied.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_decided_at := timezone('utc'::text, now());

    INSERT INTO public.match_decisions (
        match_case_id,
        decision,
        decided_by,
        reason_code,
        notes,
        decided_at
    ) VALUES (
        p_match_case_id,
        p_decision,
        v_caller_id,
        p_reason_code,
        NULLIF(LEFT(BTRIM(COALESCE(p_notes, '')), 500), ''),
        v_decided_at
    )
    RETURNING id INTO v_decision_id;

    v_new_status := CASE
        WHEN p_decision = 'approved' THEN 'approved_by_nadeem'
        WHEN p_decision = 'rejected' THEN 'rejected'
        WHEN p_decision = 'deferred' THEN 'deferred'
        ELSE v_case.status
    END;

    UPDATE public.match_cases
    SET status = v_new_status,
        updated_at = v_decided_at
    WHERE id = p_match_case_id;

    RETURN jsonb_build_object(
        'decision_id', v_decision_id,
        'match_case_id', p_match_case_id,
        'decision', p_decision,
        'status', v_new_status,
        'decided_by', v_caller_id,
        'reason_code', p_reason_code,
        'notes', NULLIF(LEFT(BTRIM(COALESCE(p_notes, '')), 500), ''),
        'decided_at', v_decided_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_match_case(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_match_case(UUID, UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_match_decision(UUID, VARCHAR, VARCHAR, TEXT, UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_match_decision(UUID, VARCHAR, VARCHAR, TEXT, UUID, BOOLEAN) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Harden create_share_grant (GMB-SEC-03)
-- ------------------------------------------------------------------------------
-- Removes self-referential client trust in p_approved_fields /
-- p_disclosed_snapshot:
--   * Strictly requires active matchmaker role (or service_role)
--   * Strictly requires non-null valid match_case_id binding subject and counterpart
--   * Verifies both subject and counterpart profiles are active/introduced,
--     opposite gender, and have active auth accounts (when linked)
--   * Verifies latest match_evaluation exists with mandatory_satisfied = TRUE
--   * Verifies latest match_decision is 'approved', not stale relative to latest
--     evaluation, and recorded by an active matchmaker or audited admin override
--   * Verifies purpose-specific persisted candidate_consents:
--       - subject: granted certified 'third_party_share' and non-withdrawn 'profile_intake'
--       - counterpart: non-withdrawn 'profile_intake' and 'third_party_share'
--       - 'photo_link': requires subject.photo_permission_granted = TRUE,
--         granted 'photo_disclosure', and non-withdrawn 'photo_storage'
--   * Validates recipient profile and recipient phone binding
--   * Reconstructs approved_fields and disclosed_snapshot strictly from DB state
--     under OPEN-005 (pseudonym / withholding contact & residence_area pre-intro)

DROP FUNCTION IF EXISTS public.create_share_grant(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, JSONB, JSONB, TIMESTAMPTZ);

CREATE OR REPLACE FUNCTION public.create_share_grant(
    p_profile_id UUID,
    p_match_case_id UUID,
    p_token_hash VARCHAR(64),
    p_recipient_type VARCHAR(30),
    p_recipient_phone VARCHAR(50),
    p_approved_fields JSONB,
    p_disclosed_snapshot JSONB,
    p_expires_at TIMESTAMPTZ,
    p_recipient_profile_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service_role BOOLEAN;
    v_actor_id UUID;
    v_actor_role VARCHAR(50);
    v_grant_id UUID;
    v_subject public.profiles%ROWTYPE;
    v_recipient public.profiles%ROWTYPE;
    v_mc public.match_cases%ROWTYPE;
    v_recipient_profile_id UUID;
    v_latest_eval RECORD;
    v_latest_dec RECORD;
    v_decider_is_matchmaker BOOLEAN := FALSE;
    v_decider_is_admin_override BOOLEAN := FALSE;
    v_photo_disclosure_ok BOOLEAN := FALSE;
    v_photo_storage_withdrawn BOOLEAN := FALSE;
    v_clean_recipient_type VARCHAR(30);
    v_effective_recipient_phone VARCHAR(50);
    v_norm_supplied_phone TEXT;
    v_norm_db_phone TEXT;
    v_field TEXT;
    v_snapshot_key TEXT;
    v_requested_fields TEXT[] := '{}';
    v_authorized_fields JSONB := '[]'::jsonb;
    v_server_snapshot JSONB := '{}'::jsonb;
    v_safe_display_name TEXT;
    v_office_phone TEXT;
    v_brother_count INT := 0;
    v_sister_count INT := 0;
    v_family_summary TEXT;
    v_prop RECORD;
    v_property_summary TEXT;
    v_custom_note TEXT;
    v_is_intro BOOLEAN := FALSE;
    v_expected_field TEXT;
BEGIN
    v_is_service_role := (auth.role() = 'service_role');

    -- 1. Actor verification
    IF NOT v_is_service_role THEN
        v_actor_id := auth.uid();
        IF v_actor_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to issue share grants.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_actor_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Suspended or unverified account cannot issue share grants.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_has_role('matchmaker'::public.app_role) THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Only the authorized matchmaker can issue share grants.'
                USING ERRCODE = '42501';
        END IF;

        v_actor_role := 'matchmaker';
    ELSE
        v_actor_id := auth.uid();
        v_actor_role := 'service_role';
    END IF;

    -- 2. Basic structural validation
    IF p_profile_id IS NULL THEN
        RAISE EXCEPTION 'PROFILE_REQUIRED: Candidate profile ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_match_case_id IS NULL THEN
        RAISE EXCEPTION 'MATCH_CASE_REQUIRED: Persisted match case is required before creating a share grant.'
            USING ERRCODE = '42501';
    END IF;

    IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-fA-F]{64}$' THEN
        RAISE EXCEPTION 'INVALID_TOKEN_HASH: Token hash must be a 64-character hexadecimal SHA-256 string.'
            USING ERRCODE = '22023';
    END IF;

    IF p_expires_at IS NULL OR p_expires_at <= timezone('utc'::text, now()) THEN
        RAISE EXCEPTION 'INVALID_EXPIRY: Share grant expiration must be in the future.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_recipient_type := LOWER(BTRIM(COALESCE(p_recipient_type, 'customer')));
    IF v_clean_recipient_type NOT IN ('customer', 'family', 'matchmaker') THEN
        RAISE EXCEPTION 'INVALID_RECIPIENT_TYPE: Recipient type must be customer, family, or matchmaker.'
            USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(p_approved_fields) IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_disclosed_snapshot) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'INVALID_DISCLOSURE: Requested fields must be an array and disclosure metadata an object.'
            USING ERRCODE = '22023';
    END IF;

    -- 3. Load and verify subject profile
    SELECT * INTO v_subject
    FROM public.profiles
    WHERE id = p_profile_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PROFILE_NOT_FOUND: Subject profile does not exist.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_subject.status NOT IN ('active', 'introduction_authorized') THEN
        RAISE EXCEPTION 'PROFILE_NOT_SHAREABLE: Profile status is %, cannot share proposal.', v_subject.status
            USING ERRCODE = '42501';
    END IF;

    IF v_subject.account_id IS NOT NULL AND NOT public.auth_is_account_active(v_subject.account_id) THEN
        RAISE EXCEPTION 'PROFILE_NOT_SHAREABLE: Candidate account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    IF v_subject.representative_consent_certified IS NOT TRUE THEN
        RAISE EXCEPTION 'CONSENT_REQUIRED: Representative consent certification is missing.'
            USING ERRCODE = '42501';
    END IF;

    -- 4. Load match case and derive recipient profile
    SELECT * INTO v_mc
    FROM public.match_cases
    WHERE id = p_match_case_id
    FOR UPDATE;

    IF NOT FOUND OR (v_mc.profile_a_id <> p_profile_id AND v_mc.profile_b_id <> p_profile_id) THEN
        RAISE EXCEPTION 'INVALID_MATCH_CASE: Match case does not belong to the supplied candidate profile.'
            USING ERRCODE = '42501';
    END IF;

    v_recipient_profile_id := CASE
        WHEN v_mc.profile_a_id = p_profile_id THEN v_mc.profile_b_id
        ELSE v_mc.profile_a_id
    END;

    IF p_recipient_profile_id IS NOT NULL AND p_recipient_profile_id IS DISTINCT FROM v_recipient_profile_id THEN
        RAISE EXCEPTION 'INVALID_RECIPIENT: Supplied recipient profile does not belong to the approved match case.'
            USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_recipient
    FROM public.profiles
    WHERE id = v_recipient_profile_id;

    IF NOT FOUND
       OR v_recipient.id = v_subject.id
       OR v_recipient.gender = v_subject.gender
       OR v_recipient.status NOT IN ('active', 'introduction_authorized')
       OR (v_recipient.account_id IS NOT NULL AND NOT public.auth_is_account_active(v_recipient.account_id)) THEN
        RAISE EXCEPTION 'RECIPIENT_INELIGIBLE: Counterpart recipient profile is not eligible or active.'
            USING ERRCODE = '42501';
    END IF;

    -- Bind recipient phone for customer/family deliveries
    IF v_clean_recipient_type IN ('customer', 'family') THEN
        v_norm_db_phone := regexp_replace(COALESCE(v_recipient.contact_phone, ''), '[^0-9]', '', 'g');
        v_norm_supplied_phone := regexp_replace(COALESCE(p_recipient_phone, ''), '[^0-9]', '', 'g');

        IF NULLIF(v_norm_supplied_phone, '') IS NOT NULL THEN
            IF v_norm_db_phone = '' OR v_norm_supplied_phone <> v_norm_db_phone THEN
                RAISE EXCEPTION 'RECIPIENT_MISMATCH: Supplied recipient phone does not match persisted approved recipient contact.'
                    USING ERRCODE = '42501';
            END IF;
            v_effective_recipient_phone := BTRIM(p_recipient_phone);
        ELSE
            v_effective_recipient_phone := NULLIF(BTRIM(v_recipient.contact_phone), '');
        END IF;
    ELSE
        -- External matchmaker partner recipient must have persisted referral/assignment linkage if phone provided
        v_effective_recipient_phone := NULLIF(BTRIM(p_recipient_phone), '');
        IF v_effective_recipient_phone IS NOT NULL THEN
            IF NOT EXISTS (
                SELECT 1
                FROM public.referral_attributions ra
                JOIN public.external_matchmakers em ON em.id = ra.matchmaker_id
                WHERE ra.profile_id IN (v_recipient.id, v_subject.id)
                  AND em.status = 'active'
                  AND regexp_replace(COALESCE(em.phone, ''), '[^0-9]', '', 'g') =
                      regexp_replace(v_effective_recipient_phone, '[^0-9]', '', 'g')
            ) THEN
                RAISE EXCEPTION 'RECIPIENT_MISMATCH: Partner phone is not bound to an active referral partner for this pair.'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    -- 5. Verify persisted evaluation and non-stale Nadeem approval
    IF v_mc.status NOT IN ('approved_by_nadeem', 'shared_with_parties', 'accepted_by_customer') THEN
        RAISE EXCEPTION 'NADEEM_APPROVAL_REQUIRED: Match case status % is not approved for sharing.', v_mc.status
            USING ERRCODE = '42501';
    END IF;

    SELECT me.id, me.mandatory_satisfied, me.evaluated_at
    INTO v_latest_eval
    FROM public.match_evaluations me
    WHERE me.match_case_id = v_mc.id
    ORDER BY me.evaluated_at DESC, me.id DESC
    LIMIT 1;

    IF NOT FOUND OR v_latest_eval.mandatory_satisfied IS NOT TRUE THEN
        RAISE EXCEPTION 'CANNOT_SHARE_INELIGIBLE_MATCH: Latest persisted evaluation is missing or fails mandatory criteria.'
            USING ERRCODE = '42501';
    END IF;

    SELECT md.id, md.decision, md.decided_by, md.decided_at
    INTO v_latest_dec
    FROM public.match_decisions md
    WHERE md.match_case_id = v_mc.id
    ORDER BY md.decided_at DESC, md.id DESC
    LIMIT 1;

    IF NOT FOUND OR v_latest_dec.decision IS DISTINCT FROM 'approved' THEN
        RAISE EXCEPTION 'NADEEM_APPROVAL_REQUIRED: No active approved match decision exists for this match case.'
            USING ERRCODE = '42501';
    END IF;

    IF v_latest_dec.decided_at < v_latest_eval.evaluated_at THEN
        RAISE EXCEPTION 'STALE_MATCH_APPROVAL: Match evaluation occurred after the last approval decision; fresh review required.'
            USING ERRCODE = '42501';
    END IF;

    IF v_latest_dec.decided_by IS NULL OR NOT public.auth_is_account_active(v_latest_dec.decided_by) THEN
        RAISE EXCEPTION 'UNAUTHORIZED_DECIDER: Persisted approval lacks an active authorized decider identity.'
            USING ERRCODE = '42501';
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = v_latest_dec.decided_by
          AND ur.role = 'matchmaker'::public.app_role
    ) INTO v_decider_is_matchmaker;

    SELECT (
        EXISTS (
            SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = v_latest_dec.decided_by
              AND ur.role = 'admin'::public.app_role
        )
        AND EXISTS (
            SELECT 1 FROM public.audit_events ae
            WHERE ae.actor_id = v_latest_dec.decided_by
              AND ae.action IN ('match_approval_admin_override', 'MATCH_APPROVAL_ADMIN_OVERRIDE')
              AND ae.target_type = 'match_case'
              AND ae.target_id = v_mc.id::text
        )
    ) INTO v_decider_is_admin_override;

    IF NOT (v_decider_is_matchmaker OR v_decider_is_admin_override) THEN
        RAISE EXCEPTION 'UNAUTHORIZED_DECIDER: Persisted approval was not issued by active matchmaker Nadeem or an audited admin override.'
            USING ERRCODE = '42501';
    END IF;

    -- 6. Verify persisted purpose-specific consent records on subject and recipient
    IF NOT EXISTS (
        SELECT 1
        FROM (
            SELECT cc.is_granted, cc.status, cc.certified_at
            FROM public.candidate_consents cc
            WHERE cc.profile_id = v_subject.id
              AND cc.consent_type = 'third_party_share'
            ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
            LIMIT 1
        ) latest_share_cc
        WHERE latest_share_cc.is_granted IS TRUE
          AND latest_share_cc.status = 'granted'
          AND latest_share_cc.certified_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'CONSENT_REQUIRED: Candidate third_party_share consent is missing or withdrawn.'
            USING ERRCODE = '42501';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (
            SELECT cc.is_granted, cc.status
            FROM public.candidate_consents cc
            WHERE cc.profile_id = v_subject.id
              AND cc.consent_type = 'profile_intake'
            ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
            LIMIT 1
        ) latest_intake_cc
        WHERE latest_intake_cc.status IN ('withdrawn', 'expired')
           OR latest_intake_cc.is_granted IS FALSE
    ) THEN
        RAISE EXCEPTION 'CONSENT_REQUIRED: Candidate profile_intake consent has been withdrawn or expired.'
            USING ERRCODE = '42501';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (
            SELECT DISTINCT ON (cc.consent_type) cc.consent_type, cc.is_granted, cc.status
            FROM public.candidate_consents cc
            WHERE cc.profile_id = v_recipient.id
              AND cc.consent_type IN ('profile_intake', 'third_party_share')
            ORDER BY cc.consent_type, cc.certified_at DESC NULLS LAST, cc.id DESC
        ) rec_cc
        WHERE rec_cc.status IN ('withdrawn', 'expired')
           OR rec_cc.is_granted IS FALSE
    ) THEN
        RAISE EXCEPTION 'CONSENT_REQUIRED: Recipient participation consent has been withdrawn or expired.'
            USING ERRCODE = '42501';
    END IF;

    -- 7. Validate requested field names and reject snapshot field injection
    FOR v_field IN SELECT jsonb_array_elements_text(p_approved_fields)
    LOOP
        IF v_field NOT IN (
            'ref_number', 'name', 'age', 'height', 'education', 'occupation',
            'salary', 'city', 'caste', 'sect', 'family_summary',
            'property_summary', 'contact_number', 'photo_link'
        ) THEN
            IF lower(v_field) LIKE '%storage_path%'
               OR lower(v_field) LIKE '%signed_url%'
               OR lower(v_field) LIKE '%image%'
               OR lower(v_field) LIKE '%photo%' THEN
                RAISE EXCEPTION 'PHOTO_DISCLOSURE_REQUIRES_SIGNED_URL: Raw photo paths or image keys cannot be granted directly.'
                    USING ERRCODE = '42501';
            END IF;
            RAISE EXCEPTION 'UNAPPROVED_DISCLOSURE: Field % is not in the permitted disclosure catalog.', v_field
                USING ERRCODE = '42501';
        END IF;

        IF NOT (v_field = ANY(v_requested_fields)) THEN
            v_requested_fields := array_append(v_requested_fields, v_field);
        END IF;
    END LOOP;

    FOR v_snapshot_key IN SELECT jsonb_object_keys(p_disclosed_snapshot)
    LOOP
        IF lower(v_snapshot_key) LIKE '%storage_path%'
           OR lower(v_snapshot_key) LIKE '%signed_url%'
           OR lower(v_snapshot_key) LIKE '%image%'
           OR lower(v_snapshot_key) LIKE '%photourl%'
           OR lower(v_snapshot_key) LIKE '%photogranturl%'
           OR lower(v_snapshot_key) LIKE '%photo_link%' THEN
            RAISE EXCEPTION 'PHOTO_DISCLOSURE_REQUIRES_SIGNED_URL: Raw photo paths or URLs cannot be stored in disclosure snapshots.'
                USING ERRCODE = '42501';
        END IF;

        v_expected_field := CASE v_snapshot_key
            WHEN 'refNumber' THEN 'ref_number'
            WHEN 'ref_number' THEN 'ref_number'
            WHEN 'name' THEN 'name'
            WHEN 'age' THEN 'age'
            WHEN 'height' THEN 'height'
            WHEN 'education' THEN 'education'
            WHEN 'occupation' THEN 'occupation'
            WHEN 'salary' THEN 'salary'
            WHEN 'city' THEN 'city'
            WHEN 'caste' THEN 'caste'
            WHEN 'sect' THEN 'sect'
            WHEN 'familySummary' THEN 'family_summary'
            WHEN 'family_summary' THEN 'family_summary'
            WHEN 'propertySummary' THEN 'property_summary'
            WHEN 'property_summary' THEN 'property_summary'
            WHEN 'contactNumber' THEN 'contact_number'
            WHEN 'contact_number' THEN 'contact_number'
            WHEN 'isLegalNameDisclosed' THEN NULL
            WHEN 'isDirectContactDisclosed' THEN NULL
            WHEN 'customNote' THEN NULL
            ELSE '__INVALID__'
        END;

        IF v_expected_field = '__INVALID__' THEN
            RAISE EXCEPTION 'UNAPPROVED_DISCLOSURE: Snapshot key % is unauthorized.', v_snapshot_key
                USING ERRCODE = '42501';
        END IF;

        IF v_expected_field IS NOT NULL
           AND (p_disclosed_snapshot -> v_snapshot_key) IS DISTINCT FROM 'null'::jsonb
           AND NOT (v_expected_field = ANY(v_requested_fields)) THEN
            RAISE EXCEPTION 'UNAPPROVED_DISCLOSURE: Snapshot key % does not match requested disclosure scope.', v_snapshot_key
                USING ERRCODE = '42501';
        END IF;
    END LOOP;

    v_is_intro := (v_subject.status = 'introduction_authorized');

    IF NOT v_is_intro THEN
        IF LOWER(COALESCE(p_disclosed_snapshot->>'isLegalNameDisclosed', 'false')) IN ('true', '1', 'yes', 't')
           OR LOWER(COALESCE(p_disclosed_snapshot->>'isDirectContactDisclosed', 'false')) IN ('true', '1', 'yes', 't') THEN
            RAISE EXCEPTION 'OPEN_005_VIOLATION: Full legal name and direct contact details cannot be unlocked before introduction_authorized.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- Enforce persisted photo consent when 'photo_link' is requested
    IF 'photo_link' = ANY(v_requested_fields) THEN
        SELECT EXISTS (
            SELECT 1
            FROM (
                SELECT cc.is_granted, cc.status, cc.certified_at
                FROM public.candidate_consents cc
                WHERE cc.profile_id = v_subject.id
                  AND cc.consent_type = 'photo_disclosure'
                ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
                LIMIT 1
            ) latest_photo_cc
            WHERE latest_photo_cc.is_granted IS TRUE
              AND latest_photo_cc.status = 'granted'
              AND latest_photo_cc.certified_at IS NOT NULL
        ) INTO v_photo_disclosure_ok;

        SELECT EXISTS (
            SELECT 1
            FROM (
                SELECT cc.is_granted, cc.status
                FROM public.candidate_consents cc
                WHERE cc.profile_id = v_subject.id
                  AND cc.consent_type = 'photo_storage'
                ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
                LIMIT 1
            ) latest_ps_cc
            WHERE latest_ps_cc.status IN ('withdrawn', 'expired')
               OR latest_ps_cc.is_granted IS FALSE
        ) INTO v_photo_storage_withdrawn;

        IF v_subject.photo_permission_granted IS NOT TRUE
           OR NOT v_photo_disclosure_ok
           OR v_photo_storage_withdrawn THEN
            RAISE EXCEPTION 'PHOTO_CONSENT_REQUIRED: Photo disclosure requires persisted photo_permission_granted and certified photo_disclosure consent.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    -- 8. Server-side reconstruction of authorized_fields and disclosed_snapshot
    -- Ignores caller-supplied attribute strings completely.
    v_server_snapshot := jsonb_build_object(
        'isLegalNameDisclosed', FALSE,
        'isDirectContactDisclosed', FALSE
    );

    IF 'ref_number' = ANY(v_requested_fields) THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('ref_number'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object('refNumber', v_subject.reference_code);
    END IF;

    IF 'name' = ANY(v_requested_fields) THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('name'::TEXT);
        IF v_is_intro THEN
            v_server_snapshot := v_server_snapshot || jsonb_build_object(
                'name', v_subject.full_name,
                'isLegalNameDisclosed', TRUE
            );
        ELSE
            v_safe_display_name := CASE
                WHEN NULLIF(BTRIM(v_subject.display_name), '') IS NOT NULL
                 AND LOWER(BTRIM(v_subject.display_name)) <> LOWER(BTRIM(v_subject.full_name))
                THEN BTRIM(v_subject.display_name)
                ELSE 'Candidate ' || COALESCE(NULLIF(SUBSTRING(v_subject.reference_code FROM 5), ''), v_subject.reference_code)
            END;
            v_server_snapshot := v_server_snapshot || jsonb_build_object(
                'name', v_safe_display_name,
                'isLegalNameDisclosed', FALSE
            );
        END IF;
    END IF;

    IF 'age' = ANY(v_requested_fields) AND v_subject.age IS NOT NULL THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('age'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object('age', v_subject.age);
    END IF;

    IF 'height' = ANY(v_requested_fields) AND NULLIF(BTRIM(v_subject.height_display), '') IS NOT NULL THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('height'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object('height', BTRIM(v_subject.height_display));
    END IF;

    IF 'education' = ANY(v_requested_fields) AND NULLIF(BTRIM(v_subject.education_level), '') IS NOT NULL THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('education'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object('education', BTRIM(v_subject.education_level));
    END IF;

    IF 'occupation' = ANY(v_requested_fields) AND NULLIF(BTRIM(v_subject.occupation), '') IS NOT NULL THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('occupation'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object('occupation', BTRIM(v_subject.occupation));
    END IF;

    IF 'salary' = ANY(v_requested_fields) AND v_subject.monthly_income_pkr IS NOT NULL AND v_subject.monthly_income_pkr > 0 THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('salary'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object(
            'salary', 'PKR ' || BTRIM(to_char(v_subject.monthly_income_pkr, 'FM999,999,999,990')) || ' / month'
        );
    END IF;

    IF 'city' = ANY(v_requested_fields) AND NULLIF(BTRIM(v_subject.current_city), '') IS NOT NULL THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('city'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object(
            'city',
            CASE
                WHEN v_is_intro AND NULLIF(BTRIM(v_subject.residence_area), '') IS NOT NULL
                THEN BTRIM(v_subject.current_city) || ' (' || BTRIM(v_subject.residence_area) || ')'
                ELSE BTRIM(v_subject.current_city)
            END
        );
    END IF;

    IF 'caste' = ANY(v_requested_fields) AND NULLIF(BTRIM(v_subject.caste), '') IS NOT NULL THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('caste'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object('caste', BTRIM(v_subject.caste));
    END IF;

    IF 'sect' = ANY(v_requested_fields) AND NULLIF(BTRIM(v_subject.aqeedah), '') IS NOT NULL THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('sect'::TEXT);
        v_server_snapshot := v_server_snapshot || jsonb_build_object('sect', BTRIM(v_subject.aqeedah));
    END IF;

    IF 'family_summary' = ANY(v_requested_fields) THEN
        SELECT
            COUNT(*) FILTER (WHERE relation = 'brother'),
            COUNT(*) FILTER (WHERE relation = 'sister')
        INTO v_brother_count, v_sister_count
        FROM public.profile_siblings
        WHERE profile_id = v_subject.id;

        IF (v_brother_count + v_sister_count) > 0 THEN
            v_family_summary := v_brother_count || ' brother(s), ' || v_sister_count || ' sister(s)';
            v_authorized_fields := v_authorized_fields || to_jsonb('family_summary'::TEXT);
            v_server_snapshot := v_server_snapshot || jsonb_build_object('familySummary', v_family_summary);
        END IF;
    END IF;

    IF 'property_summary' = ANY(v_requested_fields) THEN
        SELECT area_marlas, property_type, city, locality
        INTO v_prop
        FROM public.profile_property_details
        WHERE profile_id = v_subject.id
        LIMIT 1;

        IF FOUND THEN
            v_property_summary :=
                BTRIM(to_char(v_prop.area_marlas, 'FM999990.##')) || ' Marla (' || v_prop.property_type || ') in ' ||
                CASE
                    WHEN v_is_intro AND NULLIF(BTRIM(v_prop.locality), '') IS NOT NULL
                    THEN BTRIM(v_prop.locality) || ', ' || BTRIM(v_prop.city)
                    ELSE BTRIM(v_prop.city)
                END;
            v_authorized_fields := v_authorized_fields || to_jsonb('property_summary'::TEXT);
            v_server_snapshot := v_server_snapshot || jsonb_build_object('propertySummary', v_property_summary);
        END IF;
    END IF;

    IF 'contact_number' = ANY(v_requested_fields) THEN
        IF v_is_intro AND NULLIF(BTRIM(v_subject.contact_phone), '') IS NOT NULL THEN
            v_authorized_fields := v_authorized_fields || to_jsonb('contact_number'::TEXT);
            v_server_snapshot := v_server_snapshot || jsonb_build_object(
                'contactNumber', BTRIM(v_subject.contact_phone),
                'isDirectContactDisclosed', TRUE
            );
        ELSE
            SELECT NULLIF(BTRIM(value_json->>'phone'), '')
            INTO v_office_phone
            FROM public.app_settings
            WHERE key IN ('bureau_office_contact', 'office_contact')
              AND LOWER(COALESCE(value_json->>'verified', 'false')) IN ('true', '1', 'yes', 't')
            LIMIT 1;

            IF v_office_phone IS NOT NULL THEN
                v_authorized_fields := v_authorized_fields || to_jsonb('contact_number'::TEXT);
                v_server_snapshot := v_server_snapshot || jsonb_build_object(
                    'contactNumber', v_office_phone || ' (Gulistan Bureau Concierge)',
                    'isDirectContactDisclosed', FALSE
                );
            END IF;
        END IF;
    END IF;

    IF 'photo_link' = ANY(v_requested_fields) THEN
        v_authorized_fields := v_authorized_fields || to_jsonb('photo_link'::TEXT);
    END IF;

    v_custom_note := NULLIF(
        BTRIM(
            LEFT(
                regexp_replace(
                    regexp_replace(COALESCE(p_disclosed_snapshot->>'customNote', ''), '[<>]', '', 'g'),
                    'javascript:',
                    '',
                    'gi'
                ),
                300
            )
        ),
        ''
    );
    IF v_custom_note IS NOT NULL THEN
        v_server_snapshot := v_server_snapshot || jsonb_build_object('customNote', v_custom_note);
    END IF;

    IF jsonb_array_length(v_authorized_fields) = 0 THEN
        RAISE EXCEPTION 'NO_AUTHORIZED_FIELDS: No permissible disclosure fields remain after server policy evaluation.'
            USING ERRCODE = '42501';
    END IF;

    -- 9. Insert Share Grant with persisted bindings & server snapshot
    INSERT INTO public.share_grants (
        profile_id,
        recipient_profile_id,
        match_case_id,
        token_hash,
        recipient_type,
        recipient_phone,
        approved_fields,
        disclosed_snapshot,
        expires_at,
        is_revoked,
        created_by
    )
    VALUES (
        v_subject.id,
        v_recipient_profile_id,
        v_mc.id,
        p_token_hash,
        v_clean_recipient_type,
        v_effective_recipient_phone,
        v_authorized_fields,
        v_server_snapshot,
        p_expires_at,
        FALSE,
        v_actor_id
    )
    RETURNING id INTO v_grant_id;

    -- Advance approved match case cleanly once shared
    IF v_mc.status = 'approved_by_nadeem' THEN
        UPDATE public.match_cases
        SET status = 'shared_with_parties',
            updated_at = timezone('utc'::text, now())
        WHERE id = v_mc.id;
    END IF;

    -- 10. Privacy-minimized audit event (omits phone, legal name, raw token)
    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    )
    VALUES (
        v_actor_id,
        v_actor_role,
        'share_grant_issued',
        'profile',
        v_subject.id::text,
        jsonb_build_object(
            'grant_id', v_grant_id,
            'match_case_id', v_mc.id,
            'recipient_profile_id', v_recipient_profile_id,
            'approved_fields', v_authorized_fields,
            'expires_at', p_expires_at
        )::text
    );

    RETURN jsonb_build_object(
        'success', TRUE,
        'grant_id', v_grant_id,
        'profile_id', v_subject.id,
        'recipient_profile_id', v_recipient_profile_id,
        'match_case_id', v_mc.id,
        'approved_fields', v_authorized_fields,
        'disclosed_snapshot', v_server_snapshot,
        'expires_at', p_expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_share_grant(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, JSONB, JSONB, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_share_grant(UUID, UUID, VARCHAR, VARCHAR, VARCHAR, JSONB, JSONB, TIMESTAMPTZ, UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Harden redeem_share_grant (GMB-SEC-03)
-- ------------------------------------------------------------------------------
-- Rechecks revocation, expiry, both profile standings & active accounts,
-- latest match_case status, mandatory evaluation, active non-stale Nadeem
-- approval decision, purpose-specific consents, and authenticated customer
-- wrong-recipient scoping on every redemption.

CREATE OR REPLACE FUNCTION public.redeem_share_grant(
    p_token_hash VARCHAR(64)
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_grant public.share_grants%ROWTYPE;
    v_subject public.profiles%ROWTYPE;
    v_recipient public.profiles%ROWTYPE;
    v_mc public.match_cases%ROWTYPE;
    v_recipient_profile_id UUID;
    v_latest_eval RECORD;
    v_latest_dec RECORD;
    v_decider_is_matchmaker BOOLEAN := FALSE;
    v_decider_is_admin_override BOOLEAN := FALSE;
    v_is_service_role BOOLEAN;
    v_caller_id UUID;
    v_is_staff BOOLEAN := FALSE;
    v_safe_snapshot JSONB;
    v_safe_display_name TEXT;
    v_photo_authorized BOOLEAN := FALSE;
BEGIN
    IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-fA-F]{64}$' THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'missing');
    END IF;

    SELECT *
    INTO v_grant
    FROM public.share_grants
    WHERE token_hash = p_token_hash;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'missing');
    END IF;

    -- Logged-in non-staff caller verification: wrong authenticated recipient blocked
    v_is_service_role := (auth.role() = 'service_role');
    IF NOT v_is_service_role THEN
        v_caller_id := auth.uid();
        IF v_caller_id IS NOT NULL THEN
            IF NOT public.auth_is_account_active(v_caller_id) THEN
                RETURN jsonb_build_object('valid', FALSE, 'reason', 'wrong_recipient');
            END IF;

            v_is_staff := public.auth_is_staff();
            IF NOT v_is_staff THEN
                IF NOT EXISTS (
                    SELECT 1
                    FROM public.profiles p
                    WHERE p.id IN (v_grant.recipient_profile_id, v_grant.profile_id)
                      AND (p.account_id = v_caller_id OR p.created_by = v_caller_id)
                ) THEN
                    RETURN jsonb_build_object('valid', FALSE, 'reason', 'wrong_recipient');
                END IF;
            END IF;
        END IF;
    END IF;

    IF v_grant.is_revoked THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'revoked');
    END IF;

    IF timezone('utc'::text, now()) > v_grant.expires_at THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'expired');
    END IF;

    -- Recheck candidate subject profile
    SELECT *
    INTO v_subject
    FROM public.profiles
    WHERE id = v_grant.profile_id;

    IF NOT FOUND
       OR v_subject.status NOT IN ('active', 'introduction_authorized')
       OR (v_subject.account_id IS NOT NULL AND NOT public.auth_is_account_active(v_subject.account_id)) THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'profile_not_shareable');
    END IF;

    -- Recheck subject third_party_share & profile_intake consents
    IF NOT EXISTS (
        SELECT 1
        FROM (
            SELECT cc.is_granted, cc.status, cc.certified_at
            FROM public.candidate_consents cc
            WHERE cc.profile_id = v_subject.id
              AND cc.consent_type = 'third_party_share'
            ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
            LIMIT 1
        ) latest_share_cc
        WHERE latest_share_cc.is_granted IS TRUE
          AND latest_share_cc.status = 'granted'
          AND latest_share_cc.certified_at IS NOT NULL
    )
    OR EXISTS (
        SELECT 1
        FROM (
            SELECT cc.is_granted, cc.status
            FROM public.candidate_consents cc
            WHERE cc.profile_id = v_subject.id
              AND cc.consent_type = 'profile_intake'
            ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
            LIMIT 1
        ) latest_intake_cc
        WHERE latest_intake_cc.status IN ('withdrawn', 'expired')
           OR latest_intake_cc.is_granted IS FALSE
    ) THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'consent_withdrawn');
    END IF;

    -- Recheck photo consent when photo_link is part of the grant
    IF COALESCE(v_grant.approved_fields ? 'photo_link', FALSE) THEN
        IF v_subject.photo_permission_granted IS NOT TRUE
           OR NOT EXISTS (
               SELECT 1
               FROM (
                   SELECT cc.is_granted, cc.status, cc.certified_at
                   FROM public.candidate_consents cc
                   WHERE cc.profile_id = v_subject.id
                     AND cc.consent_type = 'photo_disclosure'
                   ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
                   LIMIT 1
               ) latest_photo_cc
               WHERE latest_photo_cc.is_granted IS TRUE
                 AND latest_photo_cc.status = 'granted'
                 AND latest_photo_cc.certified_at IS NOT NULL
           )
           OR EXISTS (
               SELECT 1
               FROM (
                   SELECT cc.is_granted, cc.status
                   FROM public.candidate_consents cc
                   WHERE cc.profile_id = v_subject.id
                     AND cc.consent_type = 'photo_storage'
                   ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
                   LIMIT 1
               ) latest_ps_cc
               WHERE latest_ps_cc.status IN ('withdrawn', 'expired')
                  OR latest_ps_cc.is_granted IS FALSE
           ) THEN
            RETURN jsonb_build_object('valid', FALSE, 'reason', 'consent_withdrawn');
        END IF;
        v_photo_authorized := TRUE;
    END IF;

    -- Recheck match case, latest evaluation, and latest active Nadeem decision
    IF v_grant.match_case_id IS NULL THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'match_not_approved');
    END IF;

    SELECT * INTO v_mc
    FROM public.match_cases
    WHERE id = v_grant.match_case_id;

    IF NOT FOUND
       OR (v_mc.profile_a_id <> v_subject.id AND v_mc.profile_b_id <> v_subject.id)
       OR v_mc.status NOT IN ('approved_by_nadeem', 'shared_with_parties', 'accepted_by_customer') THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'match_not_approved');
    END IF;

    v_recipient_profile_id := COALESCE(
        v_grant.recipient_profile_id,
        CASE WHEN v_mc.profile_a_id = v_subject.id THEN v_mc.profile_b_id ELSE v_mc.profile_a_id END
    );

    SELECT * INTO v_recipient
    FROM public.profiles
    WHERE id = v_recipient_profile_id;

    IF NOT FOUND
       OR v_recipient.status NOT IN ('active', 'introduction_authorized')
       OR (v_recipient.account_id IS NOT NULL AND NOT public.auth_is_account_active(v_recipient.account_id))
       OR EXISTS (
           SELECT 1
           FROM (
               SELECT DISTINCT ON (cc.consent_type) cc.consent_type, cc.is_granted, cc.status
               FROM public.candidate_consents cc
               WHERE cc.profile_id = v_recipient.id
                 AND cc.consent_type IN ('profile_intake', 'third_party_share')
               ORDER BY cc.consent_type, cc.certified_at DESC NULLS LAST, cc.id DESC
           ) rec_cc
           WHERE rec_cc.status IN ('withdrawn', 'expired')
              OR rec_cc.is_granted IS FALSE
       ) THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'recipient_ineligible');
    END IF;

    SELECT me.id, me.mandatory_satisfied, me.evaluated_at
    INTO v_latest_eval
    FROM public.match_evaluations me
    WHERE me.match_case_id = v_mc.id
    ORDER BY me.evaluated_at DESC, me.id DESC
    LIMIT 1;

    IF NOT FOUND OR v_latest_eval.mandatory_satisfied IS NOT TRUE THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'match_not_approved');
    END IF;

    SELECT md.id, md.decision, md.decided_by, md.decided_at
    INTO v_latest_dec
    FROM public.match_decisions md
    WHERE md.match_case_id = v_mc.id
    ORDER BY md.decided_at DESC, md.id DESC
    LIMIT 1;

    IF NOT FOUND
       OR v_latest_dec.decision IS DISTINCT FROM 'approved'
       OR v_latest_dec.decided_at < v_latest_eval.evaluated_at
       OR v_latest_dec.decided_by IS NULL
       OR NOT public.auth_is_account_active(v_latest_dec.decided_by) THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'match_not_approved');
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = v_latest_dec.decided_by
          AND ur.role = 'matchmaker'::public.app_role
    ) INTO v_decider_is_matchmaker;

    SELECT (
        EXISTS (
            SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = v_latest_dec.decided_by
              AND ur.role = 'admin'::public.app_role
        )
        AND EXISTS (
            SELECT 1 FROM public.audit_events ae
            WHERE ae.actor_id = v_latest_dec.decided_by
              AND ae.action IN ('match_approval_admin_override', 'MATCH_APPROVAL_ADMIN_OVERRIDE')
              AND ae.target_type = 'match_case'
              AND ae.target_id = v_mc.id::text
        )
    ) INTO v_decider_is_admin_override;

    IF NOT (v_decider_is_matchmaker OR v_decider_is_admin_override) THEN
        RETURN jsonb_build_object('valid', FALSE, 'reason', 'match_not_approved');
    END IF;

    -- Re-apply OPEN-005 masking if profile transitioned back from introduction_authorized -> active
    v_safe_snapshot := COALESCE(v_grant.disclosed_snapshot, '{}'::jsonb);
    IF v_subject.status <> 'introduction_authorized' THEN
        IF v_safe_snapshot ? 'name' THEN
            v_safe_display_name := CASE
                WHEN NULLIF(BTRIM(v_subject.display_name), '') IS NOT NULL
                 AND LOWER(BTRIM(v_subject.display_name)) <> LOWER(BTRIM(v_subject.full_name))
                THEN BTRIM(v_subject.display_name)
                ELSE 'Candidate ' || COALESCE(NULLIF(SUBSTRING(v_subject.reference_code FROM 5), ''), v_subject.reference_code)
            END;
            v_safe_snapshot := v_safe_snapshot || jsonb_build_object(
                'name', v_safe_display_name,
                'isLegalNameDisclosed', FALSE
            );
        END IF;

        IF LOWER(COALESCE(v_safe_snapshot->>'isDirectContactDisclosed', 'false')) IN ('true', '1', 'yes', 't') THEN
            v_safe_snapshot := (v_safe_snapshot - 'contactNumber') || jsonb_build_object('isDirectContactDisclosed', FALSE);
        END IF;

        IF v_safe_snapshot ? 'city' AND NULLIF(BTRIM(v_subject.current_city), '') IS NOT NULL THEN
            v_safe_snapshot := v_safe_snapshot || jsonb_build_object('city', BTRIM(v_subject.current_city));
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'valid', TRUE,
        'grant_id', v_grant.id,
        'profile_id', v_grant.profile_id,
        'recipient_profile_id', v_recipient_profile_id,
        'reference_code', v_subject.reference_code,
        'match_case_id', v_grant.match_case_id,
        'snapshot', v_safe_snapshot,
        'approved_fields', v_grant.approved_fields,
        'photo_authorized', v_photo_authorized,
        'expires_at', v_grant.expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_share_grant(VARCHAR) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_share_grant(VARCHAR) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Harden revoke_share_grant Active Account Check & Audit Role Binding
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.revoke_share_grant(
    p_grant_id UUID DEFAULT NULL,
    p_token_hash VARCHAR(64) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_is_service_role BOOLEAN;
    v_actor_id UUID;
    v_actor_role VARCHAR(50);
    v_grant public.share_grants%ROWTYPE;
    v_revoked_count INT := 0;
BEGIN
    IF (p_grant_id IS NULL) = (p_token_hash IS NULL) THEN
        RAISE EXCEPTION 'INVALID_SELECTOR: Supply exactly one grant ID or token hash.'
            USING ERRCODE = '22023';
    END IF;

    v_is_service_role := (auth.role() = 'service_role');
    IF NOT v_is_service_role THEN
        v_actor_id := auth.uid();
        IF v_actor_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to revoke share grants.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_actor_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Suspended or unverified account cannot revoke share grants.'
                USING ERRCODE = '42501';
        END IF;
    ELSE
        v_actor_id := auth.uid();
    END IF;

    IF p_grant_id IS NOT NULL THEN
        SELECT * INTO v_grant
        FROM public.share_grants
        WHERE id = p_grant_id;
    ELSE
        SELECT * INTO v_grant
        FROM public.share_grants
        WHERE token_hash = p_token_hash;
    END IF;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'GRANT_NOT_FOUND');
    END IF;

    IF NOT v_is_service_role AND NOT public.auth_is_staff() THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = v_grant.profile_id
              AND (p.account_id = v_actor_id OR p.created_by = v_actor_id)
        ) THEN
            RAISE EXCEPTION 'UNAUTHORIZED: Cannot revoke this share grant.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    IF v_is_service_role THEN
        v_actor_role := 'service_role';
    ELSE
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
        v_actor_role := COALESCE(v_actor_role, 'customer');
    END IF;

    UPDATE public.share_grants
    SET is_revoked = TRUE,
        revoked_at = timezone('utc'::text, now()),
        revoked_by = v_actor_id
    WHERE id = v_grant.id
      AND is_revoked = FALSE;

    GET DIAGNOSTICS v_revoked_count = ROW_COUNT;

    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    )
    VALUES (
        v_actor_id,
        v_actor_role,
        'share_grant_revoked',
        'profile',
        v_grant.profile_id::text,
        jsonb_build_object(
            'grant_id', v_grant.id,
            'match_case_id', v_grant.match_case_id
        )::text
    );

    RETURN jsonb_build_object(
        'success', TRUE,
        'grant_id', v_grant.id,
        'revoked', v_revoked_count > 0
    );
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_share_grant(UUID, VARCHAR) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_share_grant(UUID, VARCHAR) TO authenticated, service_role;

COMMIT;
