import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Language } from '../../types';
import { AuthSession } from '../../lib/auth';
import { getClientConfig } from '../../lib/config';
import { getSupabaseClient } from '../../lib/supabaseClient';

export interface PartnerApplicationRecord {
  id: string;
  reference_code: string;
  applicant_name: string;
  agency_name: string | null;
  phone: string;
  email: string | null;
  city: string;
  experience_summary: string | null;
  status: string;
  verification_status: string;
  duplicate_flag: boolean;
  duplicate_note: string | null;
  review_note_safe: string | null;
  created_at: string;
}

interface PartnerApplicationsReviewPanelProps {
  session: AuthSession | null;
  language: Language;
  highlightedRef?: string | null;
}

const STATUS_BADGES: Record<string, string> = {
  submitted: 'bg-blue-100 text-blue-800 border-blue-200',
  under_review: 'bg-amber-100 text-amber-800 border-amber-200',
  more_information_required: 'bg-orange-100 text-orange-800 border-orange-200',
  approved_activation_pending: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  active: 'bg-green-100 text-green-800 border-green-200',
  rejected: 'bg-red-100 text-red-800 border-red-200',
  suspended: 'bg-slate-200 text-slate-800 border-slate-300',
  revoked: 'bg-red-100 text-red-900 border-red-300',
  expired: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const PartnerApplicationsReviewPanel: React.FC<PartnerApplicationsReviewPanelProps> = ({
  session,
  language,
  highlightedRef,
}) => {
  const isUrdu = language === 'ur';
  const [items, setItems] = useState<PartnerApplicationRecord[]>([]);
  const [showAll, setShowAll] = useState(!highlightedRef);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setShowAll(!highlightedRef);
  }, [highlightedRef]);
  const [actingId, setActingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    if (!session?.isAuthenticated) {
      setItems([]);
      return;
    }

    const config = getClientConfig();
    if (config.mode !== 'backend') {
      setItems([]);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError(isUrdu ? 'ڈیٹا بیس دستیاب نہیں ہے۔' : 'Backend is not configured.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcError } = await client.rpc('list_external_matchmaker_applications', {
        p_status: null,
        p_duplicate_only: false,
        p_limit: 50,
        p_offset: 0,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      const payload = data as { items?: PartnerApplicationRecord[] } | null;
      setItems(Array.isArray(payload?.items) ? payload.items : []);
    } catch {
      setError(isUrdu ? 'درخواستیں لوڈ نہیں ہو سکیں۔' : 'Could not load partner applications.');
    } finally {
      setLoading(false);
    }
  }, [session, isUrdu]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const handleAction = async (
    app: PartnerApplicationRecord,
    action: 'start_review' | 'request_more_info' | 'approve' | 'reject'
  ) => {
    const client = getSupabaseClient();
    if (!client || actingId) return;

    setActingId(app.id);
    setError(null);
    setFeedback(null);
    try {
      const safeNoteMap: Record<typeof action, string> = {
        start_review: 'Application is now under review by bureau staff.',
        request_more_info: 'Additional verification details are requested.',
        approve: 'Application approved. Pending secure account activation invite.',
        reject: 'Application was not approved at this time.',
      };

      const { error: rpcError } = await client.rpc('review_external_matchmaker_application', {
        p_application_id: app.id,
        p_action: action,
        p_review_note_safe: safeNoteMap[action],
        p_internal_review_note: null,
        p_verification_status: null,
        p_verification_method: null,
        p_verification_outcome: null,
      });

      if (rpcError) {
        setError(rpcError.message);
        return;
      }

      // Trigger branded approval/rejection email to the applicant (non-blocking)
      let emailNotice = '';
      if ((action === 'approve' || action === 'reject') && app.email && session?.token) {
        try {
          const emailResp = await fetch('/api/partner-application-decision', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.token}`,
            },
            body: JSON.stringify({
              applicationId: app.id,
              decision: action,
            }),
          });
          const emailData = (await emailResp.json().catch(() => ({}))) as {
            sent?: boolean;
            provisioned?: boolean;
            reason?: string;
          };
          if (emailResp.ok && emailData.sent && emailData.provisioned) {
            emailNotice = isUrdu
              ? ' اکاؤنٹ بنا دیا گیا اور لاگ اِن پاس ورڈ ای میل کر دیا گیا۔'
              : ' Account created and login credentials emailed to partner.';
          } else if (emailResp.ok && emailData.sent) {
            emailNotice = isUrdu ? ' اور ای میل بھیج دی گئی۔' : ' Notification email sent.';
          } else if (emailData.reason === 'EMAIL_PROVIDER_NOT_CONFIGURED') {
            emailNotice = isUrdu
              ? ' (ای میل سروس ابھی سیٹ نہیں ہے)'
              : ' (Email provider not configured in Vercel yet.)';
          } else if (!emailResp.ok && emailData.reason) {
            emailNotice = ` (${emailData.reason})`;
          }
        } catch {
          // Non-blocking: DB transition already succeeded
        }
      }

      setFeedback(
        isUrdu
          ? `${app.reference_code} کی حیثیت کامیابی سے اپ ڈیٹ ہو گئی۔${emailNotice}`
          : `Updated ${app.reference_code} (${action.replace(/_/g, ' ')}).${emailNotice}`
      );
      await loadApplications();
    } catch {
      setError(isUrdu ? 'کارروائی مکمل نہیں ہو سکی۔' : 'Could not complete review action.');
    } finally {
      setActingId(null);
    }
  };

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      aria-label={isUrdu ? 'پارٹنر درخواستوں کا جائزہ' : 'Partner Applications Review'}
      className="space-y-4 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-sm backdrop-blur-md sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-slate-900">
            {isUrdu ? 'بیرونی میچ میکر درخواستیں' : 'Partner Applications Review'}
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {items.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void loadApplications()}
          disabled={loading}
          aria-label={isUrdu ? 'تازہ کریں' : 'Refresh'}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {isUrdu ? 'درخواستیں لوڈ ہو رہی ہیں...' : 'Loading partner applications...'}
        </p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {isUrdu ? 'فی الحال کوئی پارٹنر درخواست موجود نہیں۔' : 'No partner applications found.'}
        </p>
      ) : (
        <div className="space-y-3">
          {highlightedRef && !showAll && (
            <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
              <span>
                {isUrdu
                  ? `صرف منتخب درخواست دکھائی جا رہی ہے: ${highlightedRef}`
                  : `Showing selected application only: ${highlightedRef}`}
              </span>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="font-semibold underline hover:text-blue-700"
              >
                {isUrdu ? 'تمام درخواستیں دکھائیں' : 'Show all'}
              </button>
            </div>
          )}
          {(highlightedRef && !showAll
            ? items.filter(
                (a) => a.reference_code.toLowerCase() === highlightedRef.trim().toLowerCase()
              )
            : items
          ).map((app) => {
            const isHighlighted =
              Boolean(highlightedRef) &&
              app.reference_code.toLowerCase() === highlightedRef?.trim().toLowerCase();
            const badgeClass =
              STATUS_BADGES[app.status] || 'bg-slate-100 text-slate-700 border-slate-200';
            const canDecide =
              app.status === 'submitted' ||
              app.status === 'under_review' ||
              app.status === 'more_information_required';

            return (
              <article
                key={app.id}
                className={`space-y-3 rounded-2xl border p-4 transition ${
                  isHighlighted
                    ? 'border-blue-600 bg-blue-50/40 ring-2 ring-blue-200'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{app.applicant_name}</h3>
                    {app.agency_name && app.agency_name.trim() !== '' && (
                      <p className="text-sm font-medium text-slate-600">{app.agency_name}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}>
                      {app.status.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono text-xs text-slate-500">{app.reference_code}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 text-sm text-slate-700 sm:grid-cols-3">
                  <div className="flex items-center gap-2">
                    <Phone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <a
                      href={`tel:${app.phone}`}
                      dir="ltr"
                      className="font-medium text-blue-700 hover:underline"
                    >
                      {app.phone}
                    </a>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    {app.email ? (
                      <a
                        href={`mailto:${app.email}`}
                        dir="ltr"
                        className="truncate text-blue-700 hover:underline"
                      >
                        {app.email}
                      </a>
                    ) : (
                      <span className="text-xs italic text-amber-700">
                        {isUrdu ? 'ای میل درج نہیں' : 'No email provided'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>{app.city}</span>
                  </div>
                </div>

                {app.experience_summary && (
                  <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <strong className="font-semibold text-slate-900">
                      {isUrdu ? 'تجربہ:' : 'Experience:'}{' '}
                    </strong>
                    {app.experience_summary}
                  </p>
                )}

                {app.duplicate_flag && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {app.duplicate_note ||
                        (isUrdu
                          ? 'ممکنہ ڈپلیکیٹ اندراج — براہ کرم احتیاط سے جائزہ لیں۔'
                          : 'Possible duplicate record — please review carefully.')}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <span className="text-[11px] text-slate-400">
                    {new Date(app.created_at).toLocaleString(isUrdu ? 'ur-PK' : 'en-PK')} ·{' '}
                    {isUrdu ? 'تصدیق:' : 'Verification:'} {app.verification_status.replace(/_/g, ' ')}
                  </span>

                  {canDecide && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={actingId === app.id}
                        onClick={() => void handleAction(app, 'approve')}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isUrdu ? 'منظور کریں' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        disabled={actingId === app.id}
                        onClick={() => void handleAction(app, 'reject')}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {isUrdu ? 'مسترد کریں' : 'Reject'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
