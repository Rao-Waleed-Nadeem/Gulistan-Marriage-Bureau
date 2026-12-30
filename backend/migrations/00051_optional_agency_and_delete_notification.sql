-- ==============================================================================
-- Migration: 00051_optional_agency_and_delete_notification.sql
-- Description:
--   1. Makes external_matchmaker_applications.agency_name optional (nullable)
--      and updates submit_external_matchmaker_application() accordingly.
--   2. Adds recipient-scoped delete_my_notification(p_notification_id UUID):
--      for `emm_application` notifications, deletion is ONLY allowed after
--      the linked application has been approved or rejected (never pending).
-- ==============================================================================

BEGIN;

-- 1. Make agency_name optional (NULL allowed; if provided, must be non-empty <= 180 chars)
ALTER TABLE public.external_matchmaker_applications
    ALTER COLUMN agency_name DROP NOT NULL;

ALTER TABLE public.external_matchmaker_applications
    DROP CONSTRAINT IF EXISTS chk_emm_app_agency_name;

ALTER TABLE public.external_matchmaker_applications
    ADD CONSTRAINT chk_emm_app_agency_name
    CHECK (agency_name IS NULL OR (btrim(agency_name) <> '' AND char_length(agency_name) <= 180));

-- 2. Update submit_external_matchmaker_application to allow optional agency_name
CREATE OR REPLACE FUNCTION public.submit_external_matchmaker_application(
    p_applicant_name TEXT,
    p_agency_name TEXT,
    p_phone TEXT,
    p_city TEXT,
    p_email TEXT DEFAULT NULL,
    p_experience_summary TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_caller_role TEXT;
    v_applicant_name TEXT;
    v_agency_name TEXT;
    v_phone TEXT;
    v_phone_norm TEXT;
    v_email TEXT;
    v_city TEXT;
    v_experience TEXT;
    v_ref_code VARCHAR(32);
    v_dup_app_count INT := 0;
    v_dup_partner_count INT := 0;
    v_is_duplicate BOOLEAN := FALSE;
    v_dup_note TEXT := NULL;
    v_inserted public.external_matchmaker_applications%ROWTYPE;
BEGIN
    v_caller_id := auth.uid();

    IF auth.role() <> 'service_role' THEN
        IF v_caller_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to submit a partner application.'
                USING ERRCODE = '42501';
        END IF;

        IF NOT public.auth_is_account_active(v_caller_id) THEN
            RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
                USING ERRCODE = '42501';
        END IF;
    END IF;

    v_applicant_name := btrim(COALESCE(p_applicant_name, ''));
    v_agency_name := NULLIF(btrim(COALESCE(p_agency_name, '')), '');
    v_phone := btrim(COALESCE(p_phone, ''));
    v_phone_norm := regexp_replace(v_phone, '[^0-9]', '', 'g');
    v_city := btrim(COALESCE(p_city, ''));
    v_email := NULLIF(btrim(COALESCE(p_email, '')), '');
    v_experience := NULLIF(btrim(COALESCE(p_experience_summary, '')), '');

    IF v_applicant_name = '' OR char_length(v_applicant_name) > 150 THEN
        RAISE EXCEPTION 'INVALID_INPUT: applicant_name is required and must be at most 150 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_agency_name IS NOT NULL AND char_length(v_agency_name) > 180 THEN
        RAISE EXCEPTION 'INVALID_INPUT: agency_name must be at most 180 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_phone = '' OR char_length(v_phone) > 40 OR v_phone_norm !~ '^[0-9]{7,15}$' THEN
        RAISE EXCEPTION 'INVALID_INPUT: A valid contact phone number (7-15 digits) is required.'
            USING ERRCODE = '22023';
    END IF;

    IF v_city = '' OR char_length(v_city) > 100 THEN
        RAISE EXCEPTION 'INVALID_INPUT: city is required and must be at most 100 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF v_email IS NOT NULL AND v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'INVALID_INPUT: email format is invalid.'
            USING ERRCODE = '22023';
    END IF;

    IF v_experience IS NOT NULL AND char_length(v_experience) > 1000 THEN
        RAISE EXCEPTION 'INVALID_INPUT: experience_summary must be at most 1000 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT COUNT(*)
    INTO v_dup_app_count
    FROM public.external_matchmaker_applications a
    WHERE a.status NOT IN ('rejected', 'expired')
      AND (
          a.phone_normalized = v_phone_norm
          OR (v_email IS NOT NULL AND a.email IS NOT NULL AND lower(a.email) = lower(v_email))
      );

    SELECT COUNT(*)
    INTO v_dup_partner_count
    FROM public.external_matchmakers m
    WHERE (
        regexp_replace(COALESCE(m.phone, ''), '[^0-9]', '', 'g') = v_phone_norm
        OR (v_email IS NOT NULL AND m.email IS NOT NULL AND lower(m.email) = lower(v_email))
    );

    IF v_dup_app_count > 0 OR v_dup_partner_count > 0 THEN
        v_is_duplicate := TRUE;
        v_dup_note := format(
            'Flagged for staff review: %s matching open application(s), %s matching partner directory record(s).',
            v_dup_app_count,
            v_dup_partner_count
        );
    END IF;

    v_ref_code := 'APP-' || to_char(timezone('utc'::text, now()), 'YYYYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.external_matchmaker_applications (
        reference_code,
        applicant_name,
        agency_name,
        phone,
        phone_normalized,
        email,
        city,
        experience_summary,
        status,
        verification_status,
        duplicate_flag,
        duplicate_note,
        submitted_by_user_id
    ) VALUES (
        v_ref_code,
        v_applicant_name,
        v_agency_name,
        v_phone,
        v_phone_norm,
        v_email,
        v_city,
        v_experience,
        'submitted',
        'unverified',
        v_is_duplicate,
        v_dup_note,
        v_caller_id
    )
    RETURNING * INTO v_inserted;

    v_caller_role := CASE
        WHEN auth.role() = 'service_role' THEN 'service_role'
        ELSE COALESCE(
            (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = v_caller_id ORDER BY ur.assigned_at ASC LIMIT 1),
            'authenticated'
        )
    END;

    INSERT INTO public.external_matchmaker_application_events (
        application_id,
        event_type,
        previous_status,
        new_status,
        actor_id,
        actor_role,
        safe_note
    ) VALUES (
        v_inserted.id,
        'application_submitted',
        NULL,
        'submitted',
        v_caller_id,
        v_caller_role,
        'Application submitted for bureau review.'
    );

    RETURN jsonb_build_object(
        'id', v_inserted.id,
        'reference_code', v_inserted.reference_code,
        'status', v_inserted.status,
        'verification_status', v_inserted.verification_status,
        'submitted_at', v_inserted.created_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_external_matchmaker_application(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_external_matchmaker_application(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- 3. Recipient-scoped safe delete_my_notification RPC
--    For `emm_application` notifications, deletion is ONLY allowed after approve/reject/revoked/expired.
CREATE OR REPLACE FUNCTION public.delete_my_notification(
    p_notification_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_notif public.notifications%ROWTYPE;
    v_app_status VARCHAR(40);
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

    SELECT *
    INTO v_notif
    FROM public.notifications
    WHERE id = p_notification_id
      AND recipient_user_id = v_uid
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Notification not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_notif.resource_type = 'emm_application' AND v_notif.resource_id IS NOT NULL THEN
        SELECT a.status
        INTO v_app_status
        FROM public.external_matchmaker_applications a
        WHERE a.reference_code = v_notif.resource_id
        LIMIT 1;

        IF v_app_status IS NOT NULL
           AND v_app_status NOT IN ('approved_activation_pending', 'active', 'rejected', 'revoked', 'expired') THEN
            RAISE EXCEPTION 'DELETE_NOT_ALLOWED_PENDING_REVIEW: Notification can only be deleted after the application is approved or rejected.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    DELETE FROM public.notifications
    WHERE id = v_notif.id
      AND recipient_user_id = v_uid;

    RETURN jsonb_build_object(
        'id', v_notif.id,
        'deleted', TRUE
    );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_notification(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_notification(UUID) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
