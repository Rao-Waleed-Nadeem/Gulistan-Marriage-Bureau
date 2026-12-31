import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileText, RefreshCw, XCircle } from 'lucide-react';
import { Language } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';

interface StaffMatchRequestRow {
  id: string;
  reference_code: string;
  requesting_partner_id: string;
  requesting_partner_name?: string;
  requesting_partner_agency?: string;
  requesting_partner_code?: string;
  requesting_partner_city?: string;
  own_profile_ref: string;
  own_profile_name?: string;
  own_profile_summary?: string;
  network_profile_ref: string;
  network_profile_name?: string;
  network_profile_summary?: string;
  status: string;
  requester_note?: string | null;
  safe_feedback?: string | null;
  created_at: string;
}

interface NadeemMatchRequestsPanelProps {
  language: Language;
}

export const NadeemMatchRequestsPanel: React.FC<NadeemMatchRequestsPanelProps> = ({
  language,
}) => {
  const isUrdu = language === 'ur';
  const [items, setItems] = useState<StaffMatchRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  const loadRequests = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setError(isUrdu ? 'سرور دستیاب نہیں ہے۔' : 'Backend unavailable.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await client.rpc('list_external_match_requests', {
        p_status: null,
        p_limit: 100,
        p_offset: 0,
      });
      if (rpcErr) throw new Error(rpcErr.message);
      setItems(((data as { items?: StaffMatchRequestRow[] })?.items) || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load match requests.');
    } finally {
      setLoading(false);
    }
  }, [isUrdu]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const handleAction = async (
    req: StaffMatchRequestRow,
    action: 'proceed' | 'more_info' | 'reject'
  ) => {
    const client = getSupabaseClient();
    if (!client) return;
    setBusyId(req.id);
    setFeedback(null);
    try {
      const { error: rpcErr } = await client.rpc('review_external_match_request', {
        p_request_id: req.id,
        p_action: action,
        p_safe_feedback: notesById[req.id]?.trim() || null,
        p_internal_review_note: null,
      });
      if (rpcErr) throw new Error(rpcErr.message);
      setFeedback({
        kind: 'ok',
        text: isUrdu
          ? `${req.reference_code} پر کارروائی محفوظ ہو گئی اور پارٹنر کو اطلاع بھیج دی گئی۔`
          : `Updated ${req.reference_code} and notified the partner.`,
      });
      await loadRequests();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="space-y-5 rounded-3xl border border-[#E7E2D8] bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-900 border border-teal-200">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-serif text-xl font-bold text-[#182848] sm:text-2xl">
              {isUrdu ? 'پارٹنر میچ درخواستیں' : 'Partner Cross-Match Requests'}
            </h2>
            <p className="text-xs text-[#68716D]">
              {isUrdu
                ? 'بیرونی میچ میکرز کی جانب سے بھیجی گئی تمام رشتہ درخواستوں کا جائزہ لیں۔'
                : 'Review cross-match requests submitted by external matchmakers.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2D8] bg-white px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{isUrdu ? 'تازہ کریں' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#68716D]">
          {isUrdu ? 'لوڈ ہو رہا ہے...' : 'Loading match requests...'}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E7E2D8] py-12 text-center text-sm text-[#68716D]">
          {isUrdu
            ? 'ابھی کوئی کراس میچ درخواست موجود نہیں ہے۔'
            : 'No partner cross-match requests yet.'}
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((r) => {
            const isFinal = ['rejected', 'closed_duplicate', 'withdrawn', 'completed'].includes(
              r.status
            );
            return (
              <div
                key={r.id}
                className="space-y-3 rounded-2xl border border-[#E7E2D8] bg-[#F7F3EA]/40 p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-[#182848]">
                      {r.reference_code}
                    </span>
                    <p className="text-xs text-[#68716D]">
                      {isUrdu ? 'بھیجنے والا:' : 'Partner:'}{' '}
                      <strong className="text-[#182848]">
                        {r.requesting_partner_name || 'External Matchmaker'}
                      </strong>
                      {r.requesting_partner_agency ? ` · ${r.requesting_partner_agency}` : ''}
                      {r.requesting_partner_city ? ` (${r.requesting_partner_city})` : ''}
                    </p>
                  </div>
                  <span className="rounded-full bg-white border border-[#E7E2D8] px-3 py-1 text-xs font-bold capitalize text-[#182848]">
                    {r.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#E7E2D8] bg-white p-3">
                    <span className="block text-[10px] font-bold uppercase text-[#68716D]">
                      {isUrdu ? 'پارٹنر کی پروفائل' : 'Partner Profile'}
                    </span>
                    <p className="font-mono text-xs font-bold text-[#182848]">
                      {r.own_profile_ref}
                    </p>
                    <p className="text-xs font-semibold text-[#182848]">{r.own_profile_name}</p>
                    <p className="text-[11px] text-[#68716D]">{r.own_profile_summary}</p>
                  </div>
                  <div className="rounded-xl border border-[#E7E2D8] bg-white p-3">
                    <span className="block text-[10px] font-bold uppercase text-[#68716D]">
                      {isUrdu ? 'نیٹ ورک پروفائل' : 'Network Profile'}
                    </span>
                    <p className="font-mono text-xs font-bold text-[#182848]">
                      {r.network_profile_ref}
                    </p>
                    <p className="text-xs font-semibold text-[#182848]">
                      {r.network_profile_name}
                    </p>
                    <p className="text-[11px] text-[#68716D]">{r.network_profile_summary}</p>
                  </div>
                </div>

                {r.requester_note && (
                  <p className="rounded-xl bg-white p-2.5 text-xs italic text-[#252E2C] border border-[#E7E2D8]">
                    "{r.requester_note}"
                  </p>
                )}

                {!isFinal && (
                  <div className="space-y-2 pt-2 border-t border-[#E7E2D8]">
                    <input
                      type="text"
                      value={notesById[r.id] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                      placeholder={
                        isUrdu
                          ? 'پارٹنر کے لیے مختصر نوٹ (اختیاری)'
                          : 'Optional feedback note for partner...'
                      }
                      className="w-full rounded-xl border border-[#E7E2D8] bg-white px-3 py-2 text-xs text-[#182848]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleAction(r, 'proceed')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{isUrdu ? 'منظور / آگے بڑھائیں' : 'Proceed / Approve'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleAction(r, 'more_info')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                      >
                        <span>{isUrdu ? 'مزید معلومات' : 'Request Info'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleAction(r, 'reject')}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="h-4 w-4" />
                        <span>{isUrdu ? 'مسترد کریں' : 'Reject'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
