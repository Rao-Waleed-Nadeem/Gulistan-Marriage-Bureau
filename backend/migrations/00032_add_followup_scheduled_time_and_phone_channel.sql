-- ==============================================================================
-- Migration: 00032_add_followup_scheduled_time_and_phone_channel.sql
-- Description: Adds optional 12-hour scheduled_time column and allows
--              'phone_call' in crm_follow_ups.notification_channel.
-- ==============================================================================

BEGIN;

ALTER TABLE public.crm_follow_ups
    ADD COLUMN IF NOT EXISTS scheduled_time VARCHAR(20) NULL;

ALTER TABLE public.crm_follow_ups
    DROP CONSTRAINT IF EXISTS chk_followup_channel;

ALTER TABLE public.crm_follow_ups
    ADD CONSTRAINT chk_followup_channel
    CHECK (notification_channel IN ('in_app', 'email', 'whatsapp', 'sms', 'phone_call'));

-- Refresh PostgREST schema cache so REST API recognizes scheduled_time immediately
NOTIFY pgrst, 'reload schema';

COMMIT;
