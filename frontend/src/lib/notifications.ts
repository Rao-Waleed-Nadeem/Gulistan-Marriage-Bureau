/**
 * Persistent Notification Centre Client Boundary — GMB-EMM (EMM-051)
 *
 * Security & privacy invariants:
 * 1. Backed strictly by recipient-scoped RPCs (`list_my_notifications`,
 *    `mark_notification_read`) added in Migration 00035.
 * 2. Requires a valid authenticated session; fails closed when missing/expired.
 * 3. Never trusts raw URLs from notification payloads; resolves deep links via
 *    an explicit role-checked allowlist only.
 * 4. Marking a notification read never mutates the underlying business task.
 * 5. Avoids logging PII, tokens, or notification content to console/telemetry.
 */

import { Role } from '../types';
import { AuthSession, canAccessRole, validateSession } from './auth';
import { getClientConfig } from './config';
import { getSupabaseClient } from './supabaseClient';

export interface NotificationItem {
  id: string;
  eventType: string;
  safeTitle: string;
  safeBody: string;
  resourceType: string | null;
  resourceId: string | null;
  createdAt: string;
  readAt: string | null;
  profileAvailable?: boolean;
}

export interface NotificationPage {
  items: NotificationItem[];
  totalCount: number;
  unreadCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface ListNotificationsOptions {
  unreadOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface NotificationRouteTarget {
  section: string;
  resourceId: string | null;
}

const CANONICAL_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCanonicalNotificationId(id: string): boolean {
  return CANONICAL_UUID_REGEX.test((id || '').trim());
}

export function clampNotificationLimit(limit?: number): number {
  const numeric = typeof limit === 'number' && Number.isFinite(limit) ? Math.floor(limit) : 20;
  return Math.min(Math.max(numeric, 1), 100);
}

/**
 * Resolves a safe, role-authorized in-app navigation target from a notification's
 * resourceType/resourceId. Unknown resource types or unauthorized roles return null.
 */
export function resolveNotificationRoute(
  item: Pick<NotificationItem, 'resourceType' | 'resourceId'>,
  role: Role
): NotificationRouteTarget | null {
  const resourceType = (item.resourceType || '').trim().toLowerCase();
  if (!resourceType) return null;

  const isStaff = role === 'nadeem' || role === 'admin';
  const safeId = item.resourceId ? item.resourceId.trim().slice(0, 120) : null;

  switch (resourceType) {
    case 'emm_application':
      return isStaff ? { section: 'emm_applications', resourceId: safeId } : null;
    case 'emm_match_request':
      return isStaff ? { section: 'emm_match_requests', resourceId: safeId } : null;
    case 'emm_partner_profile':
      return isStaff
        ? { section: 'emm_approvals', resourceId: safeId }
        : { section: 'profiles', resourceId: safeId };
    case 'profile':
      return isStaff ? { section: 'profiles', resourceId: safeId } : null;
    case 'crm_follow_up':
      return isStaff ? { section: 'follow_ups', resourceId: safeId } : null;
    case 'customer_profile':
      return role === 'customer' || isStaff ? { section: 'customer_portal', resourceId: safeId } : null;
    default:
      return null;
  }
}

interface RawNotificationRow {
  id: string;
  event_type: string;
  safe_title: string;
  safe_body: string;
  resource_type: string | null;
  resource_id: string | null;
  created_at: string;
  read_at: string | null;
  profile_available?: boolean | null;
}

interface RawNotificationPage {
  items: RawNotificationRow[];
  total_count: number;
  unread_count: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

function mapRawNotification(row: RawNotificationRow): NotificationItem {
  return {
    id: row.id,
    eventType: row.event_type,
    safeTitle: row.safe_title,
    safeBody: row.safe_body,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    createdAt: row.created_at,
    readAt: row.read_at,
    profileAvailable: row.profile_available === undefined || row.profile_available === null ? true : Boolean(row.profile_available),
  };
}

export async function listMyNotifications(
  session: AuthSession | null,
  options: ListNotificationsOptions = {}
): Promise<NotificationPage> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required to view notifications.');
  }

  const limit = clampNotificationLimit(options.limit);
  const offset = Math.max(Math.floor(options.offset ?? 0), 0);
  const unreadOnly = Boolean(options.unreadOnly);

  const config = getClientConfig();
  if (config.mode !== 'backend') {
    return {
      items: [],
      totalCount: 0,
      unreadCount: 0,
      limit,
      offset,
      hasMore: false,
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const { data, error } = await client.rpc('list_my_notifications', {
    p_unread_only: unreadOnly,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    throw new Error(`NOTIFICATIONS_FETCH_FAILED: ${error.message}`);
  }

  const payload = data as RawNotificationPage | null;
  const rows = Array.isArray(payload?.items) ? payload.items : [];

  return {
    items: rows.map(mapRawNotification),
    totalCount: Number(payload?.total_count ?? 0),
    unreadCount: Number(payload?.unread_count ?? 0),
    limit: Number(payload?.limit ?? limit),
    offset: Number(payload?.offset ?? offset),
    hasMore: Boolean(payload?.has_more),
  };
}

export async function markNotificationRead(
  session: AuthSession | null,
  notificationId: string
): Promise<{ id: string; readAt: string }> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required to update notifications.');
  }

  if (!canAccessRole(session, session.user.role)) {
    throw new Error('UNAUTHORIZED: Invalid session role.');
  }

  if (!isCanonicalNotificationId(notificationId)) {
    throw new Error('INVALID_INPUT: notificationId must be a valid UUID.');
  }

  const config = getClientConfig();
  if (config.mode !== 'backend') {
    return { id: notificationId, readAt: new Date().toISOString() };
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const { data, error } = await client.rpc('mark_notification_read', {
    p_notification_id: notificationId,
  });

  if (error || !data) {
    throw new Error(`NOTIFICATION_UPDATE_FAILED: ${error?.message || 'Unknown error'}`);
  }

  const result = data as { id: string; read_at: string };
  return {
    id: result.id,
    readAt: result.read_at,
  };
}

export async function deleteMyNotification(
  session: AuthSession | null,
  notificationId: string
): Promise<{ id: string; deleted: boolean }> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required to delete notifications.');
  }

  if (!isCanonicalNotificationId(notificationId)) {
    throw new Error('INVALID_INPUT: notificationId must be a valid UUID.');
  }

  const config = getClientConfig();
  if (config.mode !== 'backend') {
    return { id: notificationId, deleted: true };
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const { data, error } = await client.rpc('delete_my_notification', {
    p_notification_id: notificationId,
  });

  if (error || !data) {
    if (error?.message?.includes('DELETE_NOT_ALLOWED_PENDING_REVIEW')) {
      throw new Error('DELETE_NOT_ALLOWED_PENDING_REVIEW');
    }
    throw new Error(`NOTIFICATION_DELETE_FAILED: ${error?.message || 'Unknown error'}`);
  }

  const result = data as { id: string; deleted: boolean };
  return {
    id: result.id,
    deleted: Boolean(result.deleted),
  };
}
