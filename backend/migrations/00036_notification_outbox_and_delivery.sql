-- ==============================================================================
-- Migration: 00036_notification_outbox_and_delivery.sql
-- Task: EMM-052 (GMB-EMM Phase 5 — Event/Outbox Reliability)
-- Requirements: BR-11, GMB-EMM-06, GMB-EMM-07
-- Description:
--   Adds service_role-only transactional outbox and delivery-attempt tables
--   for reliable, idempotent notification delivery with bounded exponential
--   backoff retries. External channels (email/WhatsApp/SMS) are intentionally
--   excluded pending explicit owner provider and privacy approval.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Notification Outbox Table (Internal / Trusted Worker Only)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notification_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(80) NOT NULL,
    recipient_user_id UUID NOT NULL,
    channel VARCHAR(30) NOT NULL DEFAULT 'in_app',
    safe_title VARCHAR(160) NOT NULL,
    safe_body VARCHAR(500) NOT NULL,
    resource_type VARCHAR(60) NULL,
    resource_id VARCHAR(120) NULL,
    idempotency_key VARCHAR(160) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    attempts INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 5,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    last_error_safe VARCHAR(240) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    processed_at TIMESTAMPTZ NULL,

    CONSTRAINT uq_notification_outbox_idempotency UNIQUE (idempotency_key),
    CONSTRAINT chk_outbox_channel CHECK (channel IN ('in_app')),
    CONSTRAINT chk_outbox_status CHECK (status IN ('pending', 'processing', 'delivered', 'failed', 'dead_letter')),
    CONSTRAINT chk_outbox_attempts CHECK (attempts >= 0 AND attempts <= 10),
    CONSTRAINT chk_outbox_max_attempts CHECK (max_attempts >= 1 AND max_attempts <= 10),
    CONSTRAINT chk_outbox_event_type CHECK (btrim(event_type) <> '' AND char_length(event_type) <= 80),
    CONSTRAINT chk_outbox_safe_title CHECK (btrim(safe_title) <> '' AND char_length(safe_title) <= 160),
    CONSTRAINT chk_outbox_safe_body CHECK (btrim(safe_body) <> '' AND char_length(safe_body) <= 500)
);

CREATE INDEX IF NOT EXISTS idx_notification_outbox_due
    ON public.notification_outbox (next_attempt_at ASC, created_at ASC)
    WHERE status IN ('pending', 'failed');

-- ------------------------------------------------------------------------------
-- 2. Append-Only Delivery Attempts Log
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notification_delivery_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    outbox_id UUID NOT NULL REFERENCES public.notification_outbox(id) ON DELETE CASCADE,
    channel VARCHAR(30) NOT NULL,
    outcome VARCHAR(30) NOT NULL,
    safe_error_code VARCHAR(80) NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT chk_delivery_outcome CHECK (outcome IN ('succeeded', 'retry_scheduled', 'failed_permanent'))
);

CREATE INDEX IF NOT EXISTS idx_delivery_attempts_outbox
    ON public.notification_delivery_attempts (outbox_id, attempted_at DESC);

-- ------------------------------------------------------------------------------
-- 3. Default-Deny RLS (Service Role Only)
-- ------------------------------------------------------------------------------

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_delivery_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notification_outbox FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.notification_delivery_attempts FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.notification_outbox TO service_role;
GRANT ALL ON TABLE public.notification_delivery_attempts TO service_role;

-- ------------------------------------------------------------------------------
-- 4. Service-Role-Only Outbox Enqueue RPC
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enqueue_notification_outbox(
    p_recipient_user_id UUID,
    p_event_type TEXT,
    p_safe_title TEXT,
    p_safe_body TEXT,
    p_idempotency_key TEXT,
    p_resource_type TEXT DEFAULT NULL,
    p_resource_id TEXT DEFAULT NULL,
    p_channel TEXT DEFAULT 'in_app'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_channel TEXT;
    v_row public.notification_outbox%ROWTYPE;
    v_enqueued BOOLEAN := FALSE;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Only trusted backend services can enqueue notifications.'
            USING ERRCODE = '42501';
    END IF;

    v_channel := lower(btrim(COALESCE(p_channel, 'in_app')));
    IF v_channel <> 'in_app' THEN
        RAISE EXCEPTION 'INVALID_INPUT: Only in_app channel is currently authorized.'
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.notification_outbox (
        recipient_user_id,
        event_type,
        channel,
        safe_title,
        safe_body,
        resource_type,
        resource_id,
        idempotency_key
    ) VALUES (
        p_recipient_user_id,
        btrim(COALESCE(p_event_type, '')),
        v_channel,
        btrim(COALESCE(p_safe_title, '')),
        btrim(COALESCE(p_safe_body, '')),
        NULLIF(btrim(COALESCE(p_resource_type, '')), ''),
        NULLIF(btrim(COALESCE(p_resource_id, '')), ''),
        btrim(COALESCE(p_idempotency_key, ''))
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING * INTO v_row;

    IF FOUND THEN
        v_enqueued := TRUE;
    ELSE
        SELECT *
        INTO v_row
        FROM public.notification_outbox
        WHERE idempotency_key = btrim(COALESCE(p_idempotency_key, ''));
    END IF;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'enqueued', v_enqueued,
        'status', v_row.status,
        'idempotency_key', v_row.idempotency_key
    );
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_notification_outbox(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_notification_outbox(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ------------------------------------------------------------------------------
-- 5. Service-Role-Only Outbox Processing Helper (Bounded Backoff)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.process_notification_outbox_item(
    p_outbox_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_item public.notification_outbox%ROWTYPE;
    v_next_attempts INT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Only trusted backend services can process notification outbox.'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_item
    FROM public.notification_outbox
    WHERE id = p_outbox_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Outbox item not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_item.status IN ('delivered', 'dead_letter') THEN
        RETURN jsonb_build_object(
            'id', v_item.id,
            'status', v_item.status,
            'attempts', v_item.attempts
        );
    END IF;

    v_next_attempts := v_item.attempts + 1;

    BEGIN
        PERFORM public.create_notification(
            v_item.recipient_user_id,
            v_item.event_type,
            v_item.safe_title,
            v_item.safe_body,
            v_item.idempotency_key,
            v_item.resource_type,
            v_item.resource_id
        );

        UPDATE public.notification_outbox
        SET status = 'delivered',
            attempts = v_next_attempts,
            last_error_safe = NULL,
            processed_at = v_now,
            updated_at = v_now
        WHERE id = v_item.id;

        INSERT INTO public.notification_delivery_attempts (outbox_id, channel, outcome)
        VALUES (v_item.id, v_item.channel, 'succeeded');

        RETURN jsonb_build_object(
            'id', v_item.id,
            'status', 'delivered',
            'attempts', v_next_attempts
        );
    EXCEPTION WHEN OTHERS THEN
        IF v_next_attempts >= v_item.max_attempts THEN
            UPDATE public.notification_outbox
            SET status = 'dead_letter',
                attempts = v_next_attempts,
                last_error_safe = 'DELIVERY_FAILED_PERMANENT',
                updated_at = v_now
            WHERE id = v_item.id;

            INSERT INTO public.notification_delivery_attempts (outbox_id, channel, outcome, safe_error_code)
            VALUES (v_item.id, v_item.channel, 'failed_permanent', SQLSTATE);

            RETURN jsonb_build_object(
                'id', v_item.id,
                'status', 'dead_letter',
                'attempts', v_next_attempts
            );
        ELSE
            UPDATE public.notification_outbox
            SET status = 'failed',
                attempts = v_next_attempts,
                next_attempt_at = v_now + (interval '30 seconds' * power(2, v_next_attempts)),
                last_error_safe = 'DELIVERY_RETRY_SCHEDULED',
                updated_at = v_now
            WHERE id = v_item.id;

            INSERT INTO public.notification_delivery_attempts (outbox_id, channel, outcome, safe_error_code)
            VALUES (v_item.id, v_item.channel, 'retry_scheduled', SQLSTATE);

            RETURN jsonb_build_object(
                'id', v_item.id,
                'status', 'failed',
                'attempts', v_next_attempts
            );
        END IF;
    END;
END;
$$;

REVOKE ALL ON FUNCTION public.process_notification_outbox_item(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_notification_outbox_item(UUID) TO service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
