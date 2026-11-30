-- ==============================================================================
-- Migration: 00020_allow_postgres_owner_in_notes_trigger.sql
-- Description: Switches public.guard_profiles_internal_notes_mutation() to
-- SECURITY INVOKER so direct privileged database maintenance/migration sessions
-- (postgres, supabase_admin, service_role) and postgres-owned SECURITY DEFINER
-- RPCs are distinguished accurately from direct authenticated/anon callers,
-- while continuing to reject any non-staff authenticated or anon mutation of
-- public.profiles.internal_notes with SQLSTATE 42501.
-- Task: T-046 (Follow-up fix for privileged SQL/test seeding compatibility)
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_profiles_internal_notes_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
    -- Allow privileged DB owner/service sessions and SECURITY DEFINER server RPCs
    -- (which enforce their own caller authorization prior to writing profiles).
    IF current_user IN ('postgres', 'supabase_admin', 'service_role')
       OR auth.role() = 'service_role'
       OR public.auth_is_staff() THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.internal_notes IS NOT NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED_INTERNAL_NOTES: Only active bureau staff may set internal_notes.'
                USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.internal_notes IS DISTINCT FROM OLD.internal_notes THEN
        RAISE EXCEPTION 'UNAUTHORIZED_INTERNAL_NOTES: Only active bureau staff may modify internal_notes.'
            USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profiles_internal_notes_mutation() FROM PUBLIC, anon, authenticated;

COMMIT;
