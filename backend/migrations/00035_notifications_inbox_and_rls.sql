-- ==============================================================================
-- Migration: 00035_notifications_inbox_and_rls.sql
-- Task: EMM-050 (GMB-EMM Phase 5 — Persistent Notification Centre & RLS)
-- Requirements: BR-11, GMB-EMM-06, GMB-EMM-07
-- Description:
--   Adds the durable, recipient-scoped public.notifications inbox table with
--   unique idempotency keys, default-deny RLS, strict recipient-only read/mark-
--   read RPCs, and a service_role-only create_notification helper.
--   Marking a notification read never completes or approves an underlying task.
--   No PII, tokens, or signed URLs belong in safe_title/safe_body.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Durable Notifications Inbox Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_user_id UUID NOT NULL,
    event_type VARCHAR(80) NOT NULL,
    safe_title VARCHAR(160) NOT NULL,
    safe_body VARCHAR(500) NOT NULL,
    resource_type VARCHAR(60) NULL,
    resource_id VARCHAR(120) NULL,
    idempotency_key VARCHAR(160) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    read_at TIMESTAMPTZ NULL,

    CONSTRAINT uq_notifications_idempotency_key UNIQUE (idempotency_key),
    CONSTRAINT chk_notifications_event_type CHECK (btrim(event_type) <> '' AND char_length(event_type) <= 80),
    CONSTRAINT chk_notifications_safe_title CHECK (btrim(safe_title) <> '' AND char_length(safe_title) <= 160),
    CONSTRAINT chk_notifications_safe_body CHECK (btrim(safe_body) <> '' AND char_length(safe_body) <= 500),
    CONSTRAINT chk_notifications_resource_type CHECK (resource_type IS NULL OR (btrim(resource_type) <> '' AND char_length(resource_type) <= 60)),
    CONSTRAINT chk_notifications_resource_id CHECK (resource_id IS NULL OR (btrim(resource_id) <> '' AND char_length(resource_id) <= 120)),
    CONSTRAINT chk_notifications_idempotency_key CHECK (btrim(idempotency_key) <> '' AND char_length(idempotency_key) <= 160)
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
    ON public.notifications (recipient_user_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
    ON public.notifications (recipient_user_id, created_at DESC)
    WHERE read_at IS NULL;

-- ------------------------------------------------------------------------------
-- 2. Default-Deny RLS & Least-Privilege Grants
-- ------------------------------------------------------------------------------

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role;

DROP POLICY IF EXISTS notifications_recipient_select ON public.notifications;
CREATE POLICY notifications_recipient_select
    ON public.notifications
    FOR SELECT
    TO authenticated
    USING (
        recipient_user_id = auth.uid()
        AND public.auth_is_account_active(auth.uid())
    );

-- ------------------------------------------------------------------------------
-- 3. Service-Role-Only Idempotent Notification Creation Helper
-- ------------------------------------------------------------------------------
-- Callers in authenticated/anon roles cannot forge or spam notifications.

CREATE OR REPLACE FUNCTION public.create_notification(
    p_recipient_user_id UUID,
    p_event_type TEXT,
    p_safe_title TEXT,
    p_safe_body TEXT,
    p_idempotency_key TEXT,
    p_resource_type TEXT DEFAULT NULL,
    p_resource_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_event_type TEXT;
    v_safe_title TEXT;
    v_safe_body TEXT;
    v_idempotency_key TEXT;
    v_resource_type TEXT;
    v_resource_id TEXT;
    v_row public.notifications%ROWTYPE;
    v_created BOOLEAN := FALSE;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'UNAUTHORIZED: Only trusted backend services can create notifications.'
            USING ERRCODE = '42501';
    END IF;

    IF p_recipient_user_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: recipient_user_id is required.'
            USING ERRCODE = '22023';
    END IF;

    v_event_type := btrim(COALESCE(p_event_type, ''));
    v_safe_title := btrim(COALESCE(p_safe_title, ''));
    v_safe_body := btrim(COALESCE(p_safe_body, ''));
    v_idempotency_key := btrim(COALESCE(p_idempotency_key, ''));
    v_resource_type := NULLIF(btrim(COALESCE(p_resource_type, '')), '');
    v_resource_id := NULLIF(btrim(COALESCE(p_resource_id, '')), '');

    IF v_event_type = '' OR char_length(v_event_type) > 80 THEN
        RAISE EXCEPTION 'INVALID_INPUT: event_type is required (1-80 chars).'
            USING ERRCODE = '22023';
    END IF;
    IF v_safe_title = '' OR char_length(v_safe_title) > 160 THEN
        RAISE EXCEPTION 'INVALID_INPUT: safe_title is required (1-160 chars).'
            USING ERRCODE = '22023';
    END IF;
    IF v_safe_body = '' OR char_length(v_safe_body) > 500 THEN
        RAISE EXCEPTION 'INVALID_INPUT: safe_body is required (1-500 chars).'
            USING ERRCODE = '22023';
    END IF;
    IF v_idempotency_key = '' OR char_length(v_idempotency_key) > 160 THEN
        RAISE EXCEPTION 'INVALID_INPUT: idempotency_key is required (1-160 chars).'
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.notifications (
        recipient_user_id,
        event_type,
        safe_title,
        safe_body,
        resource_type,
        resource_id,
        idempotency_key
    ) VALUES (
        p_recipient_user_id,
        v_event_type,
        v_safe_title,
        v_safe_body,
        v_resource_type,
        v_resource_id,
        v_idempotency_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING * INTO v_row;

    IF FOUND THEN
        v_created := TRUE;
    ELSE
        SELECT *
        INTO v_row
        FROM public.notifications
        WHERE idempotency_key = v_idempotency_key;
    END IF;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'created', v_created,
        'idempotency_key', v_row.idempotency_key,
        'created_at', v_row.created_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.create_notification(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_notification(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- ------------------------------------------------------------------------------
-- 4. Recipient-Scoped Paginated Inbox Listing RPC
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_my_notifications(
    p_unread_only BOOLEAN DEFAULT FALSE,
    p_limit INT DEFAULT 20,
    p_offset INT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_effective_limit INT;
    v_effective_offset INT;
    v_total_count BIGINT;
    v_unread_count BIGINT;
    v_items JSONB;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to view notifications.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_uid) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
    v_effective_offset := GREATEST(COALESCE(p_offset, 0), 0);

    SELECT COUNT(*)
    INTO v_unread_count
    FROM public.notifications n
    WHERE n.recipient_user_id = v_uid
      AND n.read_at IS NULL;

    SELECT COUNT(*)
    INTO v_total_count
    FROM public.notifications n
    WHERE n.recipient_user_id = v_uid
      AND (NOT COALESCE(p_unread_only, FALSE) OR n.read_at IS NULL);

    SELECT COALESCE(jsonb_agg(row_item), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT jsonb_build_object(
            'id', n.id,
            'event_type', n.event_type,
            'safe_title', n.safe_title,
            'safe_body', n.safe_body,
            'resource_type', n.resource_type,
            'resource_id', n.resource_id,
            'created_at', n.created_at,
            'read_at', n.read_at
        ) AS row_item
        FROM public.notifications n
        WHERE n.recipient_user_id = v_uid
          AND (NOT COALESCE(p_unread_only, FALSE) OR n.read_at IS NULL)
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT v_effective_limit
        OFFSET v_effective_offset
    ) sub;

    RETURN jsonb_build_object(
        'items', v_items,
        'total_count', v_total_count,
        'unread_count', v_unread_count,
        'limit', v_effective_limit,
        'offset', v_effective_offset,
        'has_more', (v_effective_offset + jsonb_array_length(v_items)) < v_total_count
    );
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_notifications(BOOLEAN, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_notifications(BOOLEAN, INT, INT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Recipient-Scoped Mark-Read RPC
-- ------------------------------------------------------------------------------
-- Does not leak whether another user's notification ID exists.

CREATE OR REPLACE FUNCTION public.mark_notification_read(
    p_notification_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID;
    v_row public.notifications%ROWTYPE;
BEGIN
    v_uid := auth.uid();

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED: Authentication is required to update notifications.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT public.auth_is_account_active(v_uid) THEN
        RAISE EXCEPTION 'ACCOUNT_INACTIVE: Account is suspended or inactive.'
            USING ERRCODE = '42501';
    END IF;

    IF p_notification_id IS NULL THEN
        RAISE EXCEPTION 'INVALID_INPUT: notification_id is required.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.notifications
    SET read_at = COALESCE(read_at, timezone('utc'::text, now()))
    WHERE id = p_notification_id
      AND recipient_user_id = v_uid
    RETURNING * INTO v_row;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'NOT_FOUND: Notification not found.'
            USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'read_at', v_row.read_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notification_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(UUID) TO authenticated, service_role;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
