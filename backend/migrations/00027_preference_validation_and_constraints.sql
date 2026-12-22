-- ==============================================================================
-- Migration: 00027_preference_validation_and_constraints.sql
-- Description:
--   1. Normalizes legacy zeroed preference ranges (0 -> NULL) and enforces
--      database-level CHECK constraints on public.profile_preferences for age
--      bounds (18-100, age_min <= age_max) and height bounds (48-96 inches).
--   2. Adds a BEFORE INSERT OR UPDATE validation trigger on
--      public.profile_preferences enforcing logical character rules (no digits
--      or disallowed symbols in religion/aqeedah/caste/cities, allowing ()-/.,'
--      and no disallowed symbols in education).
--   3. Updates update_profile_preferences to normalize 0 -> NULL and preserve
--      relocation_preference and work_after_marriage_preference.
-- ==============================================================================

BEGIN;

-- 1. Normalize legacy zero placeholders to NULL before adding constraints
UPDATE public.profile_preferences SET age_min = NULL WHERE age_min = 0;
UPDATE public.profile_preferences SET age_max = NULL WHERE age_max = 0;
UPDATE public.profile_preferences SET height_min_inches = NULL WHERE height_min_inches = 0;
UPDATE public.profile_preferences SET height_max_inches = NULL WHERE height_max_inches = 0;

-- 2. Add CHECK constraints for logical preference bounds
ALTER TABLE public.profile_preferences DROP CONSTRAINT IF EXISTS chk_pref_age_min;
ALTER TABLE public.profile_preferences ADD CONSTRAINT chk_pref_age_min
    CHECK (age_min IS NULL OR (age_min >= 18 AND age_min <= 100));

ALTER TABLE public.profile_preferences DROP CONSTRAINT IF EXISTS chk_pref_age_max;
ALTER TABLE public.profile_preferences ADD CONSTRAINT chk_pref_age_max
    CHECK (age_max IS NULL OR (age_max >= 18 AND age_max <= 100));

ALTER TABLE public.profile_preferences DROP CONSTRAINT IF EXISTS chk_pref_age_range;
ALTER TABLE public.profile_preferences ADD CONSTRAINT chk_pref_age_range
    CHECK (age_min IS NULL OR age_max IS NULL OR age_min <= age_max);

ALTER TABLE public.profile_preferences DROP CONSTRAINT IF EXISTS chk_pref_height_min;
ALTER TABLE public.profile_preferences ADD CONSTRAINT chk_pref_height_min
    CHECK (height_min_inches IS NULL OR (height_min_inches >= 48 AND height_min_inches <= 96));

-- 3. Trigger guard for preference character & range validation across all write paths
CREATE OR REPLACE FUNCTION public.validate_profile_preferences_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_city TEXT;
    c_disallowed_taxonomy CONSTANT TEXT := '[0-9!@#$%^&*+=~`<>?;:"\\|{}\[\]]';
    c_disallowed_edu CONSTANT TEXT := '[!@#$%^*+=~`<>?;:"\\|{}\[\]]';
BEGIN
    IF NEW.age_min = 0 THEN NEW.age_min := NULL; END IF;
    IF NEW.age_max = 0 THEN NEW.age_max := NULL; END IF;
    IF NEW.height_min_inches = 0 THEN NEW.height_min_inches := NULL; END IF;
    IF NEW.height_max_inches = 0 THEN NEW.height_max_inches := NULL; END IF;

    IF NEW.age_min IS NOT NULL AND (NEW.age_min < 18 OR NEW.age_min > 100) THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_AGE: Preferred minimum age must be between 18 and 100.'
            USING ERRCODE = '22023';
    END IF;

    IF NEW.age_max IS NOT NULL AND (NEW.age_max < 18 OR NEW.age_max > 100) THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_AGE: Preferred maximum age must be between 18 and 100.'
            USING ERRCODE = '22023';
    END IF;

    IF NEW.age_min IS NOT NULL AND NEW.age_max IS NOT NULL AND NEW.age_min > NEW.age_max THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_AGE_RANGE: Preferred minimum age cannot exceed maximum age.'
            USING ERRCODE = '22023';
    END IF;

    IF NEW.height_min_inches IS NOT NULL AND (NEW.height_min_inches < 48 OR NEW.height_min_inches > 96) THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_HEIGHT: Preferred minimum height must be between 48 and 96 inches.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.religion, '')), '') IS NOT NULL AND BTRIM(NEW.religion) ~ c_disallowed_taxonomy THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_CHARACTERS: Preferred religion contains disallowed numbers or symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.aqeedah, '')), '') IS NOT NULL AND BTRIM(NEW.aqeedah) ~ c_disallowed_taxonomy THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_CHARACTERS: Preferred aqeedah/sect may not contain numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.caste, '')), '') IS NOT NULL AND BTRIM(NEW.caste) ~ c_disallowed_taxonomy THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_CHARACTERS: Preferred caste may not contain numbers or disallowed symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NULLIF(BTRIM(COALESCE(NEW.education, '')), '') IS NOT NULL AND BTRIM(NEW.education) ~ c_disallowed_edu THEN
        RAISE EXCEPTION 'INVALID_PREFERENCE_CHARACTERS: Preferred education contains disallowed special symbols.'
            USING ERRCODE = '22023';
    END IF;

    IF NEW.cities IS NOT NULL THEN
        FOREACH v_city IN ARRAY NEW.cities
        LOOP
            IF NULLIF(BTRIM(COALESCE(v_city, '')), '') IS NOT NULL AND BTRIM(v_city) ~ c_disallowed_taxonomy THEN
                RAISE EXCEPTION 'INVALID_PREFERENCE_CHARACTERS: Preferred city "%" may not contain numbers or disallowed symbols.', v_city
                    USING ERRCODE = '22023';
            END IF;
        END LOOP;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_profile_preferences_row() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_profile_preferences ON public.profile_preferences;
CREATE TRIGGER trg_validate_profile_preferences
    BEFORE INSERT OR UPDATE ON public.profile_preferences
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_profile_preferences_row();

-- 4. Update update_profile_preferences RPC to normalize 0 -> NULL and support all preference columns
CREATE OR REPLACE FUNCTION public.update_profile_preferences(
    p_profile_id UUID,
    p_preferences JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_caller_id UUID;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_pref_row public.profile_preferences%ROWTYPE;
BEGIN
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication required to update preferences.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_caller_id) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or pending verification.'
            USING ERRCODE = '42501';
    END IF;

    v_is_staff := public.auth_is_staff();

    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = p_profile_id
          AND (account_id = v_caller_id OR created_by = v_caller_id)
    ) INTO v_is_owner;

    IF NOT v_is_staff AND NOT v_is_owner THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Only the verified profile owner or bureau staff can update partner preferences.'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.profile_preferences (
        profile_id,
        age_min,
        age_max,
        height_min_inches,
        height_max_inches,
        marital_status,
        religion,
        aqeedah,
        caste,
        education,
        occupations,
        cities,
        property_expectation,
        family_arrangement,
        relocation_preference,
        work_after_marriage_preference,
        lifestyle_notes,
        criteria_classifications,
        updated_at
    )
    VALUES (
        p_profile_id,
        NULLIF((p_preferences->>'age_min')::INT, 0),
        NULLIF((p_preferences->>'age_max')::INT, 0),
        NULLIF((p_preferences->>'height_min_inches')::INT, 0),
        NULLIF((p_preferences->>'height_max_inches')::INT, 0),
        p_preferences->>'marital_status',
        p_preferences->>'religion',
        p_preferences->>'aqeedah',
        p_preferences->>'caste',
        p_preferences->>'education',
        CASE WHEN p_preferences ? 'occupations' AND jsonb_typeof(p_preferences->'occupations') = 'array'
             THEN (SELECT array_agg(x) FROM jsonb_array_elements_text(p_preferences->'occupations') t(x))
             ELSE NULL END,
        CASE WHEN p_preferences ? 'cities' AND jsonb_typeof(p_preferences->'cities') = 'array'
             THEN (SELECT array_agg(x) FROM jsonb_array_elements_text(p_preferences->'cities') t(x))
             ELSE NULL END,
        p_preferences->>'property_expectation',
        p_preferences->>'family_arrangement',
        p_preferences->>'relocation_preference',
        p_preferences->>'work_after_marriage_preference',
        p_preferences->>'lifestyle_notes',
        COALESCE(p_preferences->'criteria_classifications', '{}'::jsonb),
        timezone('utc'::text, now())
    )
    ON CONFLICT (profile_id) DO UPDATE SET
        age_min = EXCLUDED.age_min,
        age_max = EXCLUDED.age_max,
        height_min_inches = EXCLUDED.height_min_inches,
        height_max_inches = EXCLUDED.height_max_inches,
        marital_status = EXCLUDED.marital_status,
        religion = EXCLUDED.religion,
        aqeedah = EXCLUDED.aqeedah,
        caste = EXCLUDED.caste,
        education = EXCLUDED.education,
        occupations = EXCLUDED.occupations,
        cities = EXCLUDED.cities,
        property_expectation = EXCLUDED.property_expectation,
        family_arrangement = EXCLUDED.family_arrangement,
        relocation_preference = EXCLUDED.relocation_preference,
        work_after_marriage_preference = EXCLUDED.work_after_marriage_preference,
        lifestyle_notes = EXCLUDED.lifestyle_notes,
        criteria_classifications = EXCLUDED.criteria_classifications,
        updated_at = timezone('utc'::text, now())
    RETURNING * INTO v_pref_row;

    RETURN row_to_json(v_pref_row)::jsonb;
END;
$$;

REVOKE ALL ON FUNCTION public.update_profile_preferences(UUID, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_profile_preferences(UUID, JSONB) TO authenticated, service_role;

COMMIT;
