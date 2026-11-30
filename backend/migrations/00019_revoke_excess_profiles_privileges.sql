-- ==============================================================================
-- Migration: 00019_revoke_excess_profiles_privileges.sql
-- Description: Revokes all table-wide default privileges on public.profiles
-- from PUBLIC, anon, and authenticated and re-applies exact column-scoped
-- SELECT, INSERT, and UPDATE grants excluding staff-only internal_notes.
-- Task: T-046 (Defense-in-Depth Hardening for GMB-PROF-01)
-- ==============================================================================

BEGIN;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

GRANT SELECT (
    id,
    reference_code,
    full_name,
    display_name,
    gender,
    age,
    dob,
    height_inches,
    height_display,
    marital_status,
    religion,
    aqeedah,
    caste,
    sub_caste,
    education_level,
    education_field,
    occupation,
    job_title,
    company_or_sector,
    monthly_income_pkr,
    hometown,
    current_city,
    residence_area,
    status,
    source,
    assigned_matchmaker_id,
    contact_person,
    contact_phone,
    contact_email,
    preferred_contact_method,
    photo_permission_granted,
    representative_consent_certified,
    created_by,
    account_id,
    created_at,
    updated_at
) ON TABLE public.profiles TO authenticated;

GRANT INSERT (
    reference_code,
    full_name,
    display_name,
    gender,
    age,
    dob,
    height_inches,
    height_display,
    marital_status,
    religion,
    aqeedah,
    caste,
    sub_caste,
    education_level,
    education_field,
    occupation,
    job_title,
    company_or_sector,
    monthly_income_pkr,
    hometown,
    current_city,
    residence_area,
    status,
    source,
    assigned_matchmaker_id,
    contact_person,
    contact_phone,
    contact_email,
    preferred_contact_method,
    photo_permission_granted,
    representative_consent_certified,
    created_by,
    account_id
) ON TABLE public.profiles TO authenticated;

GRANT UPDATE (
    full_name,
    display_name,
    gender,
    age,
    dob,
    height_inches,
    height_display,
    marital_status,
    religion,
    aqeedah,
    caste,
    sub_caste,
    education_level,
    education_field,
    occupation,
    job_title,
    company_or_sector,
    monthly_income_pkr,
    hometown,
    current_city,
    residence_area,
    status,
    source,
    assigned_matchmaker_id,
    contact_person,
    contact_phone,
    contact_email,
    preferred_contact_method,
    photo_permission_granted,
    representative_consent_certified,
    account_id,
    updated_at
) ON TABLE public.profiles TO authenticated;

GRANT ALL ON TABLE public.profiles TO service_role;

COMMIT;
