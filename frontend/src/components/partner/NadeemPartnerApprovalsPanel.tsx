import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, RefreshCw, ShieldCheck, User, XCircle } from 'lucide-react';
import { Language } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';

export interface DirectoryProfileRecord {
  id: string;
  reference_code: string;
  full_name: string;
  display_name: string;
  gender: string;
  age: number;
  height_inches?: number | null;
  height_display?: string | null;
  marital_status: string;
  religion?: string | null;
  aqeedah?: string | null;
  caste?: string | null;
  sub_caste?: string | null;
  education_level?: string | null;
  education_field?: string | null;
  occupation?: string | null;
  job_title?: string | null;
  company_or_sector?: string | null;
  monthly_income_pkr?: number | string | null;
  hometown?: string | null;
  current_city?: string | null;
  residence_area?: string | null;
  contact_person?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  preferred_contact_method?: string | null;
  photo_permission_granted?: boolean;
  representative_consent_certified?: boolean;
  status: string;
  source?: string | null;
  source_partner_id?: string | null;
  source_partner_name?: string | null;
  source_partner_agency?: string | null;
  source_partner_city?: string | null;
  source_partner_code?: string | null;
  internal_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DirectoryMatchmakerRecord {
  id: string;
  code: string;
  agency_name: string;
  contact_person: string;
  phone: string;
  email?: string | null;
  city: string;
  status: string;
  commission_model?: string | null;
  referral_count: number;
  terms_json?: Record<string, unknown> | null;
  joined_at: string;
  updated_at: string;
  pending_count: number;
  approved_count: number;
  rejected_count: number;
  profiles: DirectoryProfileRecord[];
}

export function formatDirectoryTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export const FullProfileFieldsGrid: React.FC<{
  profile: DirectoryProfileRecord;
  matchmaker?: DirectoryMatchmakerRecord | null;
  isUrdu: boolean;
}> = ({ profile, matchmaker, isUrdu }) => {
  const rows: Array<[string, string]> = [
    [isUrdu ? 'ریفرنس کوڈ' : 'Reference Code', profile.reference_code],
    [isUrdu ? 'حیثیت' : 'Status', profile.status.replace(/_/g, ' ')],
    [isUrdu ? 'مکمل نام' : 'Full Name', profile.full_name || '—'],
    [isUrdu ? 'ڈسپلے نام' : 'Display Name', profile.display_name || '—'],
    [isUrdu ? 'صنف' : 'Gender', profile.gender || '—'],
    [isUrdu ? 'عمر' : 'Age', `${profile.age} ${isUrdu ? 'سال' : 'yrs'}`],
    [isUrdu ? 'قد' : 'Height', profile.height_display || '—'],
    [isUrdu ? 'ازدواجی حیثیت' : 'Marital Status', (profile.marital_status || '—').replace(/_/g, ' ')],
    [isUrdu ? 'مذہب' : 'Religion', profile.religion || '—'],
    [isUrdu ? 'عقیدہ / مسلک' : 'Aqeedah / Sect', profile.aqeedah || '—'],
    [isUrdu ? 'ذات' : 'Caste', profile.caste || '—'],
    [isUrdu ? 'ذیلی ذات' : 'Sub-caste', profile.sub_caste || '—'],
    [isUrdu ? 'تعلیمی سطح' : 'Education Level', profile.education_level || '—'],
    [isUrdu ? 'تعلیمی شعبہ' : 'Education Field', profile.education_field || '—'],
    [isUrdu ? 'پیشہ' : 'Occupation', profile.occupation || '—'],
    [isUrdu ? 'ادارہ / کمپنی' : 'Company / Sector', profile.company_or_sector || '—'],
    [
      isUrdu ? 'ماہانہ آمدنی' : 'Monthly Income (PKR)',
      profile.monthly_income_pkr !== null && profile.monthly_income_pkr !== undefined
        ? `PKR ${Number(profile.monthly_income_pkr).toLocaleString()}`
        : '—',
    ],
    [isUrdu ? 'آبائی شہر' : 'Hometown', profile.hometown || '—'],
    [isUrdu ? 'موجودہ شہر' : 'Current City', profile.current_city || '—'],
    [isUrdu ? 'رہائشی علاقہ' : 'Residence Area', profile.residence_area || '—'],
    [
      isUrdu ? 'رابطہ' : 'Contact',
      profile.source_partner_id
        ? isUrdu
          ? 'صرف بیرونی میچ میکر کے ذریعے'
          : 'Via External Matchmaker Only'
        : profile.contact_person || '—',
    ],
    [isUrdu ? 'پسندیدہ رابطہ طریقہ' : 'Preferred Contact', profile.preferred_contact_method || '—'],
    [
      isUrdu ? 'تصویر کی اجازت' : 'Photo Consent',
      profile.photo_permission_granted ? (isUrdu ? 'ہاں' : 'Yes') : isUrdu ? 'نہیں' : 'No',
    ],
    [
      isUrdu ? 'نمائندہ رضامندی تصدیق' : 'Collection Consent Certified',
      profile.representative_consent_certified ? (isUrdu ? 'ہاں' : 'Yes') : isUrdu ? 'نہیں' : 'No',
    ],
    [isUrdu ? 'درج شدہ تاریخ' : 'Created At', formatDirectoryTimestamp(profile.created_at)],
    [isUrdu ? 'آخری اپ ڈیٹ' : 'Last Updated At', formatDirectoryTimestamp(profile.updated_at)],
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#B69A62]/50 bg-[#F7F3EA] p-4">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#68716D]">
          {isUrdu ? 'بھیجنے والا بیرونی میچ میکر' : 'Submitted By External Matchmaker'}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#182848]">
          <span className="font-bold">
            {matchmaker?.contact_person || profile.source_partner_name || '—'}
          </span>
          {(matchmaker?.agency_name || profile.source_partner_agency) && (
            <span className="text-xs text-[#68716D]">
              {matchmaker?.agency_name || profile.source_partner_agency}
            </span>
          )}
          {(matchmaker?.code || profile.source_partner_code) && (
            <span className="rounded-md bg-[#182848]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#182848]">
              {matchmaker?.code || profile.source_partner_code}
            </span>
          )}
          {(matchmaker?.city || profile.source_partner_city) && (
            <span className="text-xs text-[#68716D]">
              {matchmaker?.city || profile.source_partner_city}
            </span>
          )}
        </div>
        {matchmaker && (
          <p className="mt-1 text-xs text-[#68716D]" dir="ltr">
            {matchmaker.phone}
            {matchmaker.email ? ` · ${matchmaker.email}` : ''}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[#E7E2D8] bg-white p-3">
            <span className="block text-[11px] font-medium text-[#68716D]">{label}</span>
            <span className="mt-0.5 block break-words text-sm font-semibold text-[#182848]">
              {value}
            </span>
          </div>
        ))}
      </div>

      {profile.internal_notes && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
          <span className="font-bold">{isUrdu ? 'اندرونی نوٹس:' : 'Internal Notes:'}</span>{' '}
          {profile.internal_notes}
        </div>
      )}
    </div>
  );
};

export const PartnerProfileLifecycleControls: React.FC<{
  profile: DirectoryProfileRecord;
  isUrdu: boolean;
  onChanged: () => Promise<void> | void;
  onDeleted?: () => Promise<void> | void;
}> = ({ profile, isUrdu, onChanged }) => {
  const [stagedStatus, setStagedStatus] = useState<'active' | 'inactive' | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setStagedStatus(null);
    setMsg(null);
  }, [profile.id, profile.status]);

  const displayedStatus = stagedStatus ?? profile.status;
  const isDirty = stagedStatus !== null && stagedStatus !== profile.status;

  const handleSave = async () => {
    if (!isDirty || !stagedStatus) return;
    const client = getSupabaseClient();
    if (!client) return;
    setBusy(true);
    setMsg(null);
    try {
      const action = stagedStatus === 'active' ? 'activate' : 'deactivate';
      const { error } = await client.rpc('review_partner_profile', {
        p_profile_id: profile.id,
        p_action: action,
        p_safe_note: null,
        p_internal_note: null,
      });
      if (error) throw new Error(error.message);
      setStagedStatus(null);
      setMsg({
        kind: 'ok',
        text: isUrdu
          ? `پروفائل اب ${stagedStatus === 'active' ? 'فعال' : 'غیر فعال'} ہے۔ پارٹنر کو اطلاع بھیج دی گئی۔`
          : `Profile is now ${stagedStatus}. Partner notified.`,
      });
      await onChanged();
    } catch (err: unknown) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReviewAction = async (action: 'approve' | 'reject') => {
    const client = getSupabaseClient();
    if (!client) return;
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await client.rpc('review_partner_profile', {
        p_profile_id: profile.id,
        p_action: action,
        p_safe_note: null,
        p_internal_note: null,
      });
      if (error) throw new Error(error.message);
      setMsg({
        kind: 'ok',
        text:
          action === 'approve'
            ? isUrdu
              ? 'پروفائل منظور کر لی گئی۔ پارٹنر کو اطلاع بھیج دی گئی۔'
              : 'Profile approved. Partner notified.'
            : isUrdu
              ? 'پروفائل مسترد کر دی گئی (اب صرف پڑھنے کے قابل ہے)۔'
              : 'Profile rejected and marked Restricted (read-only).',
      });
      await onChanged();
    } catch (err: unknown) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  // Restricted profiles are strictly READ-ONLY (no status-change controls allowed)
  if (profile.status === 'restricted') {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
        {isUrdu
          ? 'یہ پروفائل مسترد / محدود (Restricted) ہے۔ یہ صرف پڑھنے کے لیے ہے اور اس کی حیثیت تبدیل نہیں کی جا سکتی۔'
          : 'This profile is Restricted — Read-only. Status cannot be changed.'}
      </div>
    );
  }

  // Pending-review profiles MUST be Approved or Rejected first before Active/Inactive toggling
  if (profile.status === 'pending_review') {
    return (
      <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
        <p className="text-xs font-bold text-amber-950">
          {isUrdu
            ? 'یہ پروفائل زیرِ جائزہ ہے — پہلے منظور یا مسترد کریں:'
            : 'Pending Review — Approve or Reject this profile first:'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleReviewAction('approve')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{isUrdu ? 'منظور کریں' : 'Approve'}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleReviewAction('reject')}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-rose-700 px-5 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
          >
            <XCircle className="h-4 w-4" />
            <span>{isUrdu ? 'مسترد کریں' : 'Reject'}</span>
          </button>
        </div>
        {msg && (
          <div className={`rounded-xl border px-3 py-2 text-xs ${msg.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
            {msg.text}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-[#E7E2D8] bg-[#F7F3EA]/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#182848]">
          <span>{isUrdu ? 'پروفائل کی حیثیت:' : 'Portal Status:'}</span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
              displayedStatus === 'active'
                ? 'bg-emerald-100 text-emerald-900'
                : displayedStatus === 'inactive'
                  ? 'bg-slate-200 text-slate-800'
                  : 'bg-amber-100 text-amber-900'
            }`}
          >
            {displayedStatus.replace(/_/g, ' ')}
            {isDirty ? (isUrdu ? ' (غیر محفوظ)' : ' (Unsaved)') : ''}
          </span>
        </div>

        <span className="text-[11px] text-[#68716D]">
          {isUrdu
            ? 'آرکائیو/حذف صرف متعلقہ پارٹنر کر سکتا ہے۔'
            : 'Archive/Delete restricted to owning partner'}
        </span>
      </div>

      <p className="text-[11px] text-[#68716D]">
        {isUrdu
          ? 'فعال کرنے پر یہ پروفائل آپ کے مین پورٹل اور میچنگ میں نظر آئے گی۔ تبدیلی محفوظ کریں یا منسوخ کریں۔'
          : 'Only Active partner profiles appear in your main portal and matching pool. Click Active/Inactive to preview, then Save or Cancel.'}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || displayedStatus === 'active'}
          onClick={() => setStagedStatus('active')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
            displayedStatus === 'active'
              ? 'border border-emerald-200 bg-emerald-100 text-emerald-800 cursor-not-allowed opacity-70'
              : 'bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>{isUrdu ? 'فعال (Active)' : 'Active'}</span>
        </button>

        <button
          type="button"
          disabled={busy || displayedStatus === 'inactive'}
          onClick={() => setStagedStatus('inactive')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition ${
            displayedStatus === 'inactive'
              ? 'border border-slate-300 bg-slate-200 text-slate-600 cursor-not-allowed opacity-70'
              : 'border border-slate-400 bg-white text-slate-900 hover:bg-slate-100 cursor-pointer'
          }`}
        >
          <XCircle className="h-4 w-4" />
          <span>{isUrdu ? 'غیر فعال (Inactive)' : 'Inactive'}</span>
        </button>

        <button
          type="button"
          disabled={busy || !isDirty}
          onClick={() => void handleSave()}
          className="ms-auto min-h-[42px] rounded-xl bg-[#182848] px-5 text-xs font-bold text-white hover:bg-[#283848] disabled:opacity-40 cursor-pointer"
        >
          {busy ? (isUrdu ? 'محفوظ ہو رہا ہے...' : 'Saving...') : isUrdu ? 'محفوظ کریں' : 'Save'}
        </button>

        <button
          type="button"
          disabled={busy || !isDirty}
          onClick={() => setStagedStatus(null)}
          className="min-h-[42px] rounded-xl border border-[#E7E2D8] bg-white px-4 text-xs font-semibold text-[#182848] hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          {isUrdu ? 'منسوخ کریں' : 'Cancel'}
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs ${
            msg.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {msg.text}
        </div>
      )}
    </div>
  );
};

interface NadeemPartnerApprovalsPanelProps {
  language: Language;
  onProfileReviewed?: () => void;
}

export const NadeemPartnerApprovalsPanel: React.FC<NadeemPartnerApprovalsPanelProps> = ({
  language,
  onProfileReviewed,
}) => {
  const isUrdu = language === 'ur';
  const [matchmakers, setMatchmakers] = useState<DirectoryMatchmakerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMatchmakerId, setSelectedMatchmakerId] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [safeNote, setSafeNote] = useState('');
  const [processingAction, setProcessingAction] = useState<'approve' | 'reject' | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadDirectory = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setError(isUrdu ? 'سرور دستیاب نہیں ہے۔' : 'Backend unavailable.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await client.rpc('list_external_matchmakers_directory');
      if (rpcErr) throw new Error(rpcErr.message);
      const items = ((data as { items?: DirectoryMatchmakerRecord[] })?.items) || [];
      setMatchmakers(items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load pending partner profiles.');
    } finally {
      setLoading(false);
    }
  }, [isUrdu]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const matchmakersWithPending = useMemo(
    () =>
      matchmakers
        .map((mm) => ({
          ...mm,
          pendingProfiles: (mm.profiles || []).filter((p) => p.status === 'pending_review'),
        }))
        .filter((mm) => mm.pendingProfiles.length > 0),
    [matchmakers]
  );

  const selectedMatchmaker = useMemo(
    () => matchmakersWithPending.find((m) => m.id === selectedMatchmakerId) || null,
    [matchmakersWithPending, selectedMatchmakerId]
  );

  const selectedProfile = useMemo(
    () => selectedMatchmaker?.pendingProfiles.find((p) => p.id === selectedProfileId) || null,
    [selectedMatchmaker, selectedProfileId]
  );

  const handleReview = async (profileId: string, action: 'approve' | 'reject') => {
    const client = getSupabaseClient();
    if (!client) return;

    setProcessingAction(action);
    setFeedback(null);
    try {
      const { error: rpcErr } = await client.rpc('review_partner_profile', {
        p_profile_id: profileId,
        p_action: action,
        p_safe_note: safeNote.trim() || null,
        p_internal_note: null,
      });
      if (rpcErr) throw new Error(rpcErr.message);

      setSafeNote('');
      setSelectedProfileId(null);
      setFeedback({
        kind: 'ok',
        text:
          action === 'approve'
            ? isUrdu
              ? 'پروفائل منظور کر لی گئی۔ اب "بیرونی میچ میکرز" ڈائریکٹری سے جب چاہیں اسے Active کر سکتے ہیں۔'
              : 'Profile approved! You can now mark it Active inside External Matchmakers → All Profiles whenever ready for matching.'
            : isUrdu
              ? 'پروفائل مسترد کر کے آرکائیو/محدود فولڈر میں منتقل کر دی گئی۔'
              : 'Profile rejected and moved to Archive / Restricted.',
      });
      await loadDirectory();
      if (onProfileReviewed) onProfileReviewed();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Review failed.',
      });
    } finally {
      setProcessingAction(null);
    }
  };

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="space-y-5 rounded-3xl border border-[#E7E2D8] bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-serif text-xl font-bold text-[#182848] sm:text-2xl">
              {isUrdu ? 'پارٹنر پروفائلز منظوری' : 'Partner Profile Approvals'}
            </h2>
            <p className="text-xs text-[#68716D]">
              {isUrdu
                ? 'صرف زیرِ جائزہ پروفائلز بھیجنے والے بیرونی میچ میکرز دکھائے جا رہے ہیں۔'
                : 'Showing only external matchmakers with profiles pending your approval.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadDirectory()}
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

      {loading && matchmakers.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#68716D]">
          {isUrdu ? 'لوڈ ہو رہا ہے...' : 'Loading pending approvals...'}
        </p>
      ) : selectedMatchmaker && selectedProfile ? (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => setSelectedProfileId(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2D8] px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>
              {isUrdu
                ? `${selectedMatchmaker.contact_person} کی زیرِ جائزہ پروفائلز`
                : `Back to ${selectedMatchmaker.contact_person}'s Pending Profiles`}
            </span>
          </button>

          <FullProfileFieldsGrid
            profile={selectedProfile}
            matchmaker={selectedMatchmaker}
            isUrdu={isUrdu}
          />

          <div className="space-y-3 rounded-2xl border border-[#E7E2D8] bg-[#F7F3EA]/60 p-4">
            <label className="block text-xs font-bold text-[#182848]">
              {isUrdu ? 'پارٹنر کے لیے پیغام (اختیاری)' : 'Safe Feedback Note for Partner (Optional)'}
            </label>
            <textarea
              rows={2}
              value={safeNote}
              onChange={(e) => setSafeNote(e.target.value)}
              maxLength={500}
              placeholder={
                isUrdu
                  ? 'مثلاً: پروفائل مکمل اور درست ہے، یا مسترد کرنے کی وجہ...'
                  : 'Optional note sent to the partner regarding your decision...'
              }
              className="w-full rounded-xl border border-[#E7E2D8] bg-white px-3 py-2 text-sm text-[#182848]"
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={processingAction !== null}
                onClick={() => void handleReview(selectedProfile.id, 'approve')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-6 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{isUrdu ? 'منظور کریں' : 'Approve Profile'}</span>
              </button>
              <button
                type="button"
                disabled={processingAction !== null}
                onClick={() => void handleReview(selectedProfile.id, 'reject')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-700 px-6 text-sm font-bold text-white shadow-sm hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
              >
                <XCircle className="h-4 w-4" />
                <span>{isUrdu ? 'مسترد کریں' : 'Reject Profile'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : selectedMatchmaker ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setSelectedMatchmakerId(null);
              setSelectedProfileId(null);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2D8] px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isUrdu ? 'تمام میچ میکرز' : 'Back to Matchmakers'}</span>
          </button>

          <div className="rounded-2xl border border-[#B69A62]/40 bg-[#F7F3EA] p-4">
            <h3 className="text-base font-bold text-[#182848]">
              {selectedMatchmaker.contact_person}{' '}
              <span className="font-mono text-xs font-normal text-[#68716D]">
                ({selectedMatchmaker.code})
              </span>
            </h3>
            <p className="text-xs text-[#68716D]">
              {selectedMatchmaker.agency_name} · {selectedMatchmaker.city} ·{' '}
              {selectedMatchmaker.pendingProfiles.length}{' '}
              {isUrdu ? 'پروفائلز منظوری کی منتظر' : 'pending approval only'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {selectedMatchmaker.pendingProfiles.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProfileId(p.id)}
                className="flex flex-col items-start gap-1 rounded-2xl border border-amber-200 bg-amber-50/40 p-4 text-start transition hover:border-[#182848] hover:bg-white cursor-pointer"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#182848]">
                    {p.reference_code}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                    <Clock className="h-3 w-3" />
                    {isUrdu ? 'زیرِ جائزہ' : 'Pending Review'}
                  </span>
                </div>
                <p className="text-sm font-bold text-[#182848]">{p.full_name || p.display_name}</p>
                <p className="text-xs text-[#68716D]">
                  {p.gender} · {p.age} {isUrdu ? 'سال' : 'yrs'} · {p.current_city}
                </p>
                <p className="text-[11px] text-[#68716D]">
                  {isUrdu ? 'بھیجنے والا:' : 'Matchmaker:'} {selectedMatchmaker.contact_person}
                </p>
              </button>
            ))}
          </div>
        </div>
      ) : matchmakersWithPending.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E7E2D8] bg-[#F7F3EA]/40 py-12 text-center">
          <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
          <p className="text-sm font-semibold text-[#182848]">
            {isUrdu
              ? 'اس وقت کوئی پارٹنر پروفائل منظوری کی منتظر نہیں ہے۔'
              : 'No partner profiles are currently awaiting approval.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {matchmakersWithPending.map((mm) => (
            <button
              key={mm.id}
              type="button"
              onClick={() => setSelectedMatchmakerId(mm.id)}
              className="flex flex-col items-start gap-2 rounded-2xl border border-amber-200 bg-white p-5 text-start shadow-xs transition hover:border-[#182848] hover:shadow-md cursor-pointer"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#182848] text-[#B69A62]">
                  <User className="h-5 w-5" />
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                  {mm.pendingProfiles.length} {isUrdu ? 'زیرِ جائزہ' : 'pending'}
                </span>
              </div>
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-[#182848]">{mm.contact_person}</p>
                <p className="truncate text-xs text-[#68716D]">
                  {mm.agency_name} · {mm.city}
                </p>
              </div>
              <span className="font-mono text-[11px] text-[#68716D]">{mm.code}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
