import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, ChevronLeft, ChevronRight, RefreshCw, Trash2 } from 'lucide-react';
import { Language } from '../../types';
import { AuthSession } from '../../lib/auth';
import {
  deleteMyNotification,
  listMyNotifications,
  markNotificationRead,
  NotificationItem,
  NotificationRouteTarget,
  resolveNotificationRoute,
} from '../../lib/notifications';
import { getClientConfig } from '../../lib/config';
import { getSupabaseClient } from '../../lib/supabaseClient';

const FINAL_APPLICATION_STATUSES = new Set([
  'approved_activation_pending',
  'active',
  'rejected',
  'revoked',
  'expired',
]);

interface NotificationInboxProps {
  session: AuthSession | null;
  language: Language;
  pageSize?: number;
  onNavigate?: (target: NotificationRouteTarget) => void;
}

export const NotificationInbox: React.FC<NotificationInboxProps> = ({
  session,
  language,
  pageSize = 20,
  onNavigate,
}) => {
  const isUrdu = language === 'ur';
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [appStatusByRef, setAppStatusByRef] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!session?.isAuthenticated) {
      setItems([]);
      setTotalCount(0);
      setUnreadCount(0);
      setHasMore(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const page = await listMyNotifications(session, {
        unreadOnly,
        limit: pageSize,
        offset,
      });
      setItems(page.items);
      setTotalCount(page.totalCount);
      setUnreadCount(page.unreadCount);
      setHasMore(page.hasMore);

      // For staff users, load linked application statuses so pending delete buttons stay disabled with tip
      const isStaff = session.user?.role === 'nadeem' || session.user?.role === 'admin';
      const hasAppNotif = page.items.some((n) => n.resourceType === 'emm_application' && n.resourceId);
      if (isStaff && hasAppNotif && getClientConfig().mode === 'backend') {
        const client = getSupabaseClient();
        if (client) {
          const { data } = await client.rpc('list_external_matchmaker_applications', {
            p_status: null,
            p_duplicate_only: false,
            p_limit: 100,
            p_offset: 0,
          });
          const rows = ((data as { items?: Array<{ reference_code: string; status: string }> })?.items) || [];
          const map: Record<string, string> = {};
          for (const r of rows) {
            map[r.reference_code] = r.status;
          }
          setAppStatusByRef(map);
        }
      }
    } catch {
      setError(
        isUrdu
          ? 'اطلاعات لوڈ نہیں ہو سکیں۔ دوبارہ کوشش کریں۔'
          : 'Could not load notifications. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [session, unreadOnly, pageSize, offset, isUrdu]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (item: NotificationItem) => {
    if (!session || item.readAt || markingId) return;
    setMarkingId(item.id);
    setError(null);
    try {
      const updated = await markNotificationRead(session, item.id);
      setItems((prev) =>
        prev
          .map((n) => (n.id === updated.id ? { ...n, readAt: updated.readAt } : n))
          .filter((n) => (!unreadOnly ? true : !n.readAt))
      );
      setUnreadCount((prev) => Math.max(prev - 1, 0));
    } catch {
      setError(
        isUrdu
          ? 'اطلاع کو پڑھا ہوا نشان زد نہیں کیا جا سکا۔'
          : 'Could not mark notification as read.'
      );
    } finally {
      setMarkingId(null);
    }
  };

  const handleDelete = async (item: NotificationItem) => {
    if (!session || deletingId) return;
    setDeletingId(item.id);
    setError(null);
    try {
      await deleteMyNotification(session, item.id);
      setItems((prev) => prev.filter((n) => n.id !== item.id));
      setTotalCount((prev) => Math.max(prev - 1, 0));
      if (!item.readAt) {
        setUnreadCount((prev) => Math.max(prev - 1, 0));
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'DELETE_NOT_ALLOWED_PENDING_REVIEW') {
        setError(
          isUrdu
            ? 'اطلاع صرف درخواست منظور یا مسترد ہونے کے بعد ہی حذف کی جا سکتی ہے۔'
            : 'This notification can only be deleted after the application is approved or rejected.'
        );
      } else {
        setError(
          isUrdu ? 'اطلاع حذف نہیں کی جا سکی۔' : 'Could not delete notification.'
        );
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpen = (item: NotificationItem) => {
    if (!session?.user || !onNavigate) return;
    const target = resolveNotificationRoute(item, session.user.role);
    if (target) {
      onNavigate(target);
    }
  };

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      aria-label={isUrdu ? 'اطلاعات کا مرکز' : 'Notification Centre'}
      className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-sm backdrop-blur-md sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-blue-700" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-slate-900">
            {isUrdu ? 'اطلاعات' : 'Notifications'}
          </h2>
          {unreadCount > 0 && (
            <span className="rounded-full bg-blue-700 px-2.5 py-0.5 text-xs font-semibold text-white">
              {unreadCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOffset(0);
              setUnreadOnly((prev) => !prev);
            }}
            className={`min-h-[44px] rounded-xl border px-3 text-sm font-medium transition ${
              unreadOnly
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isUrdu ? (unreadOnly ? 'صرف غیر پڑھی' : 'تمام') : unreadOnly ? 'Unread only' : 'All'}
          </button>

          <button
            type="button"
            onClick={() => void loadNotifications()}
            disabled={loading}
            aria-label={isUrdu ? 'تازہ کریں' : 'Refresh'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {isUrdu ? 'اطلاعات لوڈ ہو رہی ہیں...' : 'Loading notifications...'}
        </p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {isUrdu ? 'فی الحال کوئی اطلاع موجود نہیں۔' : 'No notifications right now.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {items.map((item) => {
            const isProfileUnavailable = item.profileAvailable === false;
            const routeTarget =
              !isProfileUnavailable && session?.user
                ? resolveNotificationRoute(item, session.user.role)
                : null;
            const isUnread = !item.readAt && !isProfileUnavailable;

            return (
              <li
                key={item.id}
                aria-disabled={isProfileUnavailable || undefined}
                className={`flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between ${
                  isProfileUnavailable
                    ? 'cursor-not-allowed select-none opacity-60 bg-slate-50 -mx-2 rounded-xl px-2'
                    : isUnread
                      ? 'bg-blue-50/50 -mx-2 rounded-xl px-2'
                      : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {isUnread && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-blue-700"
                        aria-label={isUrdu ? 'غیر پڑھی' : 'Unread'}
                      />
                    )}
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {item.safeTitle}
                    </p>
                  </div>
                  {isProfileUnavailable ? (
                    <p className="mt-1 text-sm font-medium italic text-slate-500">
                      {isUrdu
                        ? 'یہ پروفائل فی الحال دستیاب نہیں ہے۔'
                        : 'This profile is currently not available.'}
                    </p>
                  ) : (
                    <p className="mt-1 text-sm text-slate-600">{item.safeBody}</p>
                  )}
                  <p className="mt-1 text-xs text-slate-400">
                    {new Date(item.createdAt).toLocaleString(isUrdu ? 'ur-PK' : 'en-PK')}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {routeTarget && onNavigate && !isProfileUnavailable && (
                    <button
                      type="button"
                      onClick={() => handleOpen(item)}
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {isUrdu ? 'دیکھیں' : 'Open'}
                    </button>
                  )}
                  {isUnread && !isProfileUnavailable && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(item)}
                      disabled={markingId === item.id}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {isUrdu ? 'پڑھ لیا' : 'Mark read'}
                    </button>
                  )}
                  {(() => {
                    const isAppNotif = item.resourceType === 'emm_application' && Boolean(item.resourceId);
                    const appStatus = isAppNotif && item.resourceId ? appStatusByRef[item.resourceId] : undefined;
                    const deleteBlocked = isAppNotif && (!appStatus || !FINAL_APPLICATION_STATUSES.has(appStatus));
                    const tip = deleteBlocked
                      ? isUrdu
                        ? 'حذف صرف درخواست منظور یا مسترد کرنے کے بعد ممکن ہے'
                        : 'Available only after Approve or Reject'
                      : isUrdu
                      ? 'اطلاع حذف کریں'
                      : 'Delete notification';

                    return (
                      <div className="flex flex-col items-end">
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          disabled={deleteBlocked || deletingId === item.id}
                          aria-label={tip}
                          title={tip}
                          className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border ${
                            deleteBlocked
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-60'
                              : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                          } disabled:cursor-not-allowed`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        {deleteBlocked && (
                          <span className="mt-1 text-[10px] text-amber-700">
                            {isUrdu ? 'پہلے منظور/مسترد کریں' : 'Approve/reject first'}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {(offset > 0 || hasMore) && (
        <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3">
          <span className="text-xs text-slate-500">
            {totalCount > 0
              ? `${offset + 1}-${Math.min(offset + items.length, totalCount)} / ${totalCount}`
              : '0'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((prev) => Math.max(prev - pageSize, 0))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 disabled:opacity-40"
              aria-label={isUrdu ? 'پچھلا صفحہ' : 'Previous page'}
            >
              {isUrdu ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
            <button
              type="button"
              disabled={!hasMore || loading}
              onClick={() => setOffset((prev) => prev + pageSize)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 disabled:opacity-40"
              aria-label={isUrdu ? 'اگلا صفحہ' : 'Next page'}
            >
              {isUrdu ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
