-- ==============================================================================
-- Migration: 00029_profile_and_sibling_text_validation.sql
-- Description:
--   Enforces trusted database-boundary validation on public.profiles and
--   public.profile_siblings via BEFORE INSERT OR UPDATE triggers:
--   1. Rejects punctuation-only or numeric-only strings (requires at least one
--      letter [[:alpha:]]) in full_name, display_name, contact_person,
--      religion, aqeedah, caste, current_city, education_level, occupation,
--      and sibling name/occupation.
--   2. Rejects digits and disallowed symbols in person-name and taxonomy fields.
--   3. Rejects control characters and angle-bracket markup across text fields.
-- Rollback / Recovery:
--   DROP TRIGGER IF EXISTS trg_validate_profiles_text ON public.profiles;
--   DROP FUNCTION IF EXISTS public.validate_profiles_text_row();
--   DROP TRIGGER IF EXISTS trg_validate_profile_siblings_text ON public.profile_siblings;
--   DROP FUNCTION IF EXISTS public.validate_profile_siblings_text_row();
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.validate_profiles_text_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    c_disallowed_name CONSTANT TEXT := '[0-9!@#$%^&*+=~`<>?;:"\\|{}\[\]/,]';
    c_disallowed_taxonomy CONSTANT TEXT := '[0-9!@#$%^&*+=~`<>?;:"\\|{}\[\]]';
    c_disallowed_career CONSTANT TEXT := '[!@#$%^*+=~`<>?;:"\\|{}\[\]]';
BEGIN
    IF NULLIF(BTRIM(COALESCE(NEW.full_name, '')), '') IS NULL
       OR NEW.full_name !~ '[[:alpha:]]'
       OR NEW.full_name ~ c_disallowed_name THEN
        RAISE EXCEPTION 'INVALID_FULL_NAME: Full name must contain letters and may not include numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.display_name, '')), '') IS NULL
       OR NEW.display_name !~ '[[:alpha:]]'
       OR NEW.display_name ~ c_disallowed_name THEN
        RAISE EXCEPTION 'INVALID_DISPLAY_NAME: Display name must contain letters and may not include numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.contact_person, '')), '') IS NOT NULL
       AND (NEW.contact_person !~ '[[:alpha:]]' OR NEW.contact_person ~ c_disallowed_name) THEN
        RAISE EXCEPTION 'INVALID_CONTACT_PERSON: Contact person name must contain letters and may not include numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.religion, '')), '') IS NOT NULL
       AND (NEW.religion !~ '[[:alpha:]]' OR NEW.religion ~ c_disallowed_taxonomy) THEN
        RAISE EXCEPTION 'INVALID_RELIGION: Religion must contain letters without numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.aqeedah, '')), '') IS NOT NULL
       AND (NEW.aqeedah !~ '[[:alpha:]]' OR NEW.aqeedah ~ c_disallowed_taxonomy) THEN
        RAISE EXCEPTION 'INVALID_AQEEDAH: Aqeedah/sect must contain letters without numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.caste, '')), '') IS NOT NULL
       AND (NEW.caste !~ '[[:alpha:]]' OR NEW.caste ~ c_disallowed_taxonomy) THEN
        RAISE EXCEPTION 'INVALID_CASTE: Caste must contain letters without numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.current_city, '')), '') IS NOT NULL
       AND (NEW.current_city !~ '[[:alpha:]]' OR NEW.current_city ~ c_disallowed_taxonomy) THEN
        RAISE EXCEPTION 'INVALID_CITY: Current city must contain letters without numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.education_level, '')), '') IS NOT NULL
       AND (NEW.education_level !~ '[[:alpha:]]' OR NEW.education_level ~ c_disallowed_career) THEN
        RAISE EXCEPTION 'INVALID_EDUCATION: Education must contain letters without disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.occupation, '')), '') IS NOT NULL
       AND (NEW.occupation !~ '[[:alpha:]]' OR NEW.occupation ~ c_disallowed_career) THEN
        RAISE EXCEPTION 'INVALID_OCCUPATION: Occupation must contain letters without disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_profiles_text_row() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_profiles_text ON public.profiles;
CREATE TRIGGER trg_validate_profiles_text
    BEFORE INSERT OR UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_profiles_text_row();

CREATE OR REPLACE FUNCTION public.validate_profile_siblings_text_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    c_disallowed_name CONSTANT TEXT := '[0-9!@#$%^&*+=~`<>?;:"\\|{}\[\]/,]';
    c_disallowed_career CONSTANT TEXT := '[!@#$%^*+=~`<>?;:"\\|{}\[\]]';
BEGIN
    IF NULLIF(BTRIM(COALESCE(NEW.name, '')), '') IS NOT NULL
       AND (NEW.name !~ '[[:alpha:]]' OR NEW.name ~ c_disallowed_name) THEN
        RAISE EXCEPTION 'INVALID_SIBLING_NAME: Sibling name must contain letters without numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.occupation, '')), '') IS NOT NULL
       AND (NEW.occupation !~ '[[:alpha:]]' OR NEW.occupation ~ c_disallowed_career) THEN
        RAISE EXCEPTION 'INVALID_SIBLING_OCCUPATION: Sibling occupation must contain letters without disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_profile_siblings_text_row() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_profile_siblings_text ON public.profile_siblings;
CREATE TRIGGER trg_validate_profile_siblings_text
    BEFORE INSERT OR UPDATE ON public.profile_siblings
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_profile_siblings_text_row();

COMMIT;
