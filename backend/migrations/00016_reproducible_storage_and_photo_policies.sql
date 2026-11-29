-- ==============================================================================
-- Migration: 00016_reproducible_storage_and_photo_policies.sql
-- Description: Establishes source-controlled, reproducible Storage RLS
-- policies for the private `candidate-photos` bucket (`storage.objects`) and
-- hardens `public.profile_photos` policies around active ownership, staff role,
-- opaque UUID paths, and purpose-specific consent (`photo_storage`), without
-- mutating Supabase-managed Storage table schemas, ownership, or privileges.
-- Task: T-044 (Remediation of Finding GMB-STOR-01)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Trusted Storage Authorization & Consent Helper Function
-- ------------------------------------------------------------------------------
-- Evaluates every candidate photograph operation (`SELECT`, `INSERT`, `DELETE`)
-- against:
--   - Exact target bucket ('candidate-photos')
--   - Active non-suspended authenticated account (`auth_is_account_active`) or `service_role`
--   - Strict non-guessable UUID path contract:
--       `private-photos/<profile_uuid>/<object_uuid>.(jpg|jpeg|png|webp)`
--   - Ownership (`account_id` / `created_by`) or active bureau staff (`auth_is_staff`)
--   - Profile standing (not `restricted` / `inactive` for reads/uploads)
--   - Certified `photo_storage` and non-withdrawn `profile_intake` consent (`candidate_consents`)

CREATE OR REPLACE FUNCTION public.can_access_candidate_photo_object(
    p_bucket_id TEXT,
    p_object_name TEXT,
    p_operation TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_op TEXT;
    v_caller_id UUID;
    v_profile_id UUID;
    v_profile public.profiles%ROWTYPE;
    v_is_staff BOOLEAN := FALSE;
    v_is_owner BOOLEAN := FALSE;
    v_intake_blocked BOOLEAN := FALSE;
    v_photo_storage_granted BOOLEAN := FALSE;
BEGIN
    IF p_bucket_id IS DISTINCT FROM 'candidate-photos' THEN
        RETURN FALSE;
    END IF;

    v_op := UPPER(BTRIM(COALESCE(p_operation, '')));
    IF v_op NOT IN ('SELECT', 'INSERT', 'DELETE') THEN
        RETURN FALSE;
    END IF;

    IF auth.role() = 'service_role' THEN
        RETURN TRUE;
    END IF;

    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF NOT public.auth_is_account_active(v_caller_id) THEN
        RETURN FALSE;
    END IF;

    -- Reject path traversal, leading/empty segments, or identity-leaking filenames
    IF p_object_name IS NULL
       OR position('..' IN p_object_name) > 0
       OR p_object_name !~ '^private-photos/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F-]+\.(jpg|jpeg|png|webp)$' THEN
        RETURN FALSE;
    END IF;

    v_profile_id := substring(
        p_object_name FROM '^private-photos/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/'
    )::uuid;

    SELECT *
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = v_profile_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    v_is_staff := public.auth_is_staff();
    v_is_owner := (v_profile.account_id = v_caller_id OR v_profile.created_by = v_caller_id);

    IF NOT (v_is_staff OR v_is_owner) THEN
        RETURN FALSE;
    END IF;

    -- Physical deletion / purge permitted for owning candidate or active staff
    IF v_op = 'DELETE' THEN
        RETURN TRUE;
    END IF;

    -- Reads and uploads blocked when profile is restricted or inactive
    IF v_profile.status IN ('restricted', 'inactive') THEN
        RETURN FALSE;
    END IF;

    IF v_profile.account_id IS NOT NULL AND NOT public.auth_is_account_active(v_profile.account_id) THEN
        RETURN FALSE;
    END IF;

    IF v_op = 'INSERT' AND v_profile.representative_consent_certified IS NOT TRUE THEN
        RETURN FALSE;
    END IF;

    -- Enforce non-withdrawn intake and active granted photo_storage consent
    SELECT EXISTS (
        SELECT 1
        FROM (
            SELECT cc.is_granted, cc.status
            FROM public.candidate_consents cc
            WHERE cc.profile_id = v_profile.id
              AND cc.consent_type = 'profile_intake'
            ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
            LIMIT 1
        ) latest_intake
        WHERE latest_intake.status IN ('withdrawn', 'expired')
           OR latest_intake.is_granted IS FALSE
    ) INTO v_intake_blocked;

    IF v_intake_blocked THEN
        RETURN FALSE;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM (
            SELECT cc.is_granted, cc.status, cc.certified_at
            FROM public.candidate_consents cc
            WHERE cc.profile_id = v_profile.id
              AND cc.consent_type = 'photo_storage'
            ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
            LIMIT 1
        ) latest_storage_consent
        WHERE latest_storage_consent.is_granted IS TRUE
          AND latest_storage_consent.status = 'granted'
          AND latest_storage_consent.certified_at IS NOT NULL
    ) INTO v_photo_storage_granted;

    RETURN COALESCE(v_photo_storage_granted, FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_candidate_photo_object(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_candidate_photo_object(TEXT, TEXT, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Reproducible Storage Object Policies (`storage.objects`)
-- ------------------------------------------------------------------------------
-- Defines least-privilege RLS policies on `storage.objects` scoped strictly to
-- `bucket_id = 'candidate-photos'` without modifying Supabase-managed Storage
-- table schemas, ownership, or privileges.

DROP POLICY IF EXISTS candidate_photos_objects_select ON storage.objects;
CREATE POLICY candidate_photos_objects_select ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'candidate-photos'
        AND public.can_access_candidate_photo_object(bucket_id, name, 'SELECT')
    );

DROP POLICY IF EXISTS candidate_photos_objects_insert ON storage.objects;
CREATE POLICY candidate_photos_objects_insert ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'candidate-photos'
        AND public.can_access_candidate_photo_object(bucket_id, name, 'INSERT')
    );

DROP POLICY IF EXISTS candidate_photos_objects_update_deny ON storage.objects;
CREATE POLICY candidate_photos_objects_update_deny ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (bucket_id = 'candidate-photos' AND FALSE)
    WITH CHECK (bucket_id = 'candidate-photos' AND FALSE);

DROP POLICY IF EXISTS candidate_photos_objects_delete ON storage.objects;
CREATE POLICY candidate_photos_objects_delete ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'candidate-photos'
        AND public.can_access_candidate_photo_object(bucket_id, name, 'DELETE')
    );

-- ------------------------------------------------------------------------------
-- 3. Harden `public.profile_photos` Ownership, Consent & Deletion Policies
-- ------------------------------------------------------------------------------
-- Aligns `public.profile_photos` with `account_id`, `auth_is_account_active`,
-- consent checks, and customer self-service photo upload/erasure parity.

DROP POLICY IF EXISTS photos_customer_own_select ON public.profile_photos;
CREATE POLICY photos_customer_own_select ON public.profile_photos
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = profile_photos.profile_id
              AND (p.account_id = auth.uid() OR p.created_by = auth.uid())
              AND p.status NOT IN ('restricted', 'inactive')
              AND public.auth_is_account_active(auth.uid())
        )
        AND NOT EXISTS (
            SELECT 1
            FROM (
                SELECT cc.is_granted, cc.status
                FROM public.candidate_consents cc
                WHERE cc.profile_id = profile_photos.profile_id
                  AND cc.consent_type = 'photo_storage'
                ORDER BY cc.certified_at DESC NULLS LAST, cc.id DESC
                LIMIT 1
            ) latest_storage_cc
            WHERE latest_storage_cc.status IN ('withdrawn', 'expired')
               OR latest_storage_cc.is_granted IS FALSE
        )
    );

DROP POLICY IF EXISTS photos_customer_own_insert ON public.profile_photos;
CREATE POLICY photos_customer_own_insert ON public.profile_photos
    FOR INSERT
    TO authenticated
    WITH CHECK (
        storage_bucket = 'candidate-photos'
        AND public.can_access_candidate_photo_object(
            storage_bucket,
            regexp_replace(storage_path, '^candidate-photos/', ''),
            'INSERT'
        )
        AND EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = profile_photos.profile_id
              AND (p.account_id = auth.uid() OR p.created_by = auth.uid())
        )
    );

DROP POLICY IF EXISTS photos_customer_own_delete ON public.profile_photos;
CREATE POLICY photos_customer_own_delete ON public.profile_photos
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = profile_photos.profile_id
              AND (p.account_id = auth.uid() OR p.created_by = auth.uid())
              AND public.auth_is_account_active(auth.uid())
        )
    );

COMMIT;
