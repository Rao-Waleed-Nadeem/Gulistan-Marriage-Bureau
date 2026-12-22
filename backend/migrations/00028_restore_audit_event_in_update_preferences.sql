-- ==============================================================================
-- Migration: 00028_restore_audit_event_in_update_preferences.sql
-- Description:
--   Restores the minimal audit_events insert inside update_profile_preferences
--   (from 00009) while preserving 00027 preference normalization and
--   relocation/work-after-marriage support.
-- ==============================================================================

BEGIN;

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

    -- Minimal audit log (preserved from 00009)
    INSERT INTO public.audit_events (
        actor_id,
        actor_role,
        action,
        target_type,
        target_id,
        details
    ) VALUES (
        v_caller_id,
        CASE WHEN v_is_staff THEN 'staff' ELSE 'customer' END,
        'profile_preferences_updated',
        'profile_preferences',
        v_pref_row.id::TEXT,
        jsonb_build_object(
            'profile_id', p_profile_id,
            'age_min', v_pref_row.age_min,
            'age_max', v_pref_row.age_max
        )::text
    );

    RETURN row_to_json(v_pref_row)::JSONB;
END;
$$;

REVOKE ALL ON FUNCTION public.update_profile_preferences(UUID, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_profile_preferences(UUID, JSONB) TO authenticated, service_role;

COMMIT;
