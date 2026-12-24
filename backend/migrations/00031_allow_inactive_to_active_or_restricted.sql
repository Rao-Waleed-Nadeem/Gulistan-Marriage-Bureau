-- ==============================================================================
-- Migration: 00031_allow_inactive_to_active_or_restricted.sql
-- Description: Updates validate_profile_status_transition() so inactive
--              profiles can transition directly to 'active' or 'restricted'
--              (matching the matchmaker operational review workflow).
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.validate_profile_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    -- No change in status: allow update
    IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
        RETURN NEW;
    END IF;

    -- Valid state transitions (OPEN-007 + inactive reactivation/restriction):
    -- pending_review -> approved, restricted
    -- approved -> active, restricted
    -- active -> introduction_authorized, inactive, restricted
    -- introduction_authorized -> active, inactive
    -- inactive -> active, restricted, pending_review
    -- restricted -> pending_review
    IF (OLD.status = 'pending_review' AND NEW.status IN ('approved', 'restricted')) OR
       (OLD.status = 'approved' AND NEW.status IN ('active', 'restricted')) OR
       (OLD.status = 'active' AND NEW.status IN ('introduction_authorized', 'inactive', 'restricted')) OR
       (OLD.status = 'introduction_authorized' AND NEW.status IN ('active', 'inactive')) OR
       (OLD.status = 'inactive' AND NEW.status IN ('active', 'restricted', 'pending_review')) OR
       (OLD.status = 'restricted' AND NEW.status = 'pending_review') THEN

        INSERT INTO public.profile_status_history (
            profile_id,
            old_status,
            new_status,
            changed_by,
            reason_code,
            notes
        ) VALUES (
            NEW.id,
            OLD.status,
            NEW.status,
            auth.uid(),
            'LIFECYCLE_TRANSITION',
            'Database-enforced state machine transition'
        );

        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Invalid profile status transition from % to %', OLD.status, NEW.status
        USING ERRCODE = 'check_violation';
END;
$$;

COMMIT;
