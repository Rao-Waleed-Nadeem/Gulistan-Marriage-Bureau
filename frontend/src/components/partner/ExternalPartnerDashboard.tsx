import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, ArrowLeft, Bell, CheckCircle2, Clock, FileText, LayoutGrid, RotateCcw, Search, Settings, ShieldCheck, Trash2, UserPlus, Users, XCircle } from 'lucide-react';
import { Language, ProfileRecord } from '../../types';
import { AuthSession } from '../../lib/auth';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { parseFixedHeightParts } from '../../lib/profiles';
import { NotificationInbox } from '../notifications/NotificationInbox';
import { PartnerDiscoveryView } from './PartnerDiscoveryView';
import { PartnerMatchRequestForm } from './PartnerMatchRequestForm';
import { AccountSettingsPanel } from './AccountSettingsPanel';
import { ProfileWizard } from '../../features/matchmaker/ProfileWizard';
import { PartnerDiscoveryProfile } from '../../lib/partnerDiscovery';
import {
  getMyPartnerMatchRequests,
  PartnerMatchRequestItem,
  withdrawMyPartnerMatchRequest,
} from '../../lib/partnerMatchRequests';

type PartnerTab = 'discovery' | 'requests' | 'profiles' | 'notifications' | 'settings';
type ProfileBucket = 'approved' | 'in_review' | 'archive';

interface ExternalPartnerDashboardProps {
  session: AuthSession | null;
  language: Language;
  openAddProfile?: boolean;
  onCloseAddProfile?: () => void;
}

interface OwnProfileRow {
  id: string;
  reference_code: string;
  display_name: string;
  gender: string;
  age: number;
  height_display?: string;
  marital_status?: string;
  religion?: string;
  aqeedah?: string;
  caste?: string;
  education_level?: string;
  occupation?: string;
  current_city: string;
  status: string;
  created_at?: string;
  updated_at?: string;
}

function mapProfileRecordToPartnerPayload(record: ProfileRecord) {
  const parsed = parseFixedHeightParts(record.height || '');
  const feet = typeof parsed.feet === 'number' ? parsed.feet : 5;
  const inches = typeof parsed.inches === 'number' ? parsed.inches : 6;
  const heightInches = Math.min(Math.max(feet * 12 + inches, 48), 96);
  const heightDisplay = `${feet}'${inches}"`;

  const allowedMarital = new Set(['never_married', 'divorced', 'widowed', 'khula']);
  const maritalRaw = String(record.maritalStatus || 'never_married').toLowerCase();
  const maritalStatus = allowedMarital.has(maritalRaw) ? maritalRaw : 'never_married';

  return {
    full_name: record.fullName?.trim() || '',
    display_name: record.displayName?.trim() || record.fullName?.trim() || '',
    gender: record.gender === 'female' ? 'female' : 'male',
    age: Number(record.age),
    height_inches: heightInches,
    height_display: heightDisplay,
    marital_status: maritalStatus,
    religion: record.religion?.trim() || 'Islam',
    aqeedah: record.aqeedah?.trim() || 'Not specified',
    caste: record.caste?.trim() || 'Not specified',
    sub_caste: record.subCaste?.trim() || null,
    education_level: record.educationLevel?.trim() || record.education?.trim() || 'Not specified',
    education_field: record.educationField?.trim() || record.education?.trim() || 'General',
    occupation: record.occupation?.trim() || 'Not specified',
    job_title: record.occupation?.trim() || 'Not specified',
    company_or_sector: null,
    monthly_income_pkr:
      typeof record.monthlyIncomePKR === 'number' && Number.isFinite(record.monthlyIncomePKR) && record.monthlyIncomePKR >= 0
        ? record.monthlyIncomePKR
        : null,
    hometown: record.hometown?.trim() || record.currentCity?.trim() || '',
    current_city: record.currentCity?.trim() || '',
    residence_area: record.residenceArea?.trim() || record.currentCity?.trim() || 'City area',
    // Direct guardian contact intentionally omitted; server attributes contact to the partner
    contact_email: null,
  };
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export const ExternalPartnerDashboard: React.FC<ExternalPartnerDashboardProps> = ({
  session,
  language,
  openAddProfile = false,
  onCloseAddProfile,
}) => {
  const isUrdu = language === 'ur';
  const [tab, setTab] = useState<PartnerTab>('discovery');
  const [profileBucket, setProfileBucket] = useState<ProfileBucket>('approved');
  const [selectedNetworkProfile, setSelectedNetworkProfile] = useState<PartnerDiscoveryProfile | null>(null);
  const [selectedOwnProfile, setSelectedOwnProfile] = useState<OwnProfileRow | null>(null);
  const [showAddProfileForm, setShowAddProfileForm] = useState(false);
  const [submittingProfile, setSubmittingProfile] = useState(false);
  const [ownProfiles, setOwnProfiles] = useState<OwnProfileRow[]>([]);
  const [requests, setRequests] = useState<PartnerMatchRequestItem[]>([]);
  const [metrics, setMetrics] = useState<{ totalProfiles: number; totalRequests: number }>({
    totalProfiles: 0,
    totalRequests: 0,
  });
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const isWizardOpen = showAddProfileForm || openAddProfile;

  const closeWizard = useCallback(() => {
    setShowAddProfileForm(false);
    if (onCloseAddProfile) onCloseAddProfile();
  }, [onCloseAddProfile]);

  const loadPartnerData = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.isAuthenticated) return;

    const [profRes, reqList, metRes] = await Promise.allSettled([
      client.rpc('list_my_partner_profiles', { p_status: null, p_limit: 100, p_offset: 0 }),
      getMyPartnerMatchRequests(session, { limit: 50, offset: 0 }),
      client.rpc('get_my_partner_metrics'),
    ]);

    if (profRes.status === 'fulfilled' && !profRes.value.error) {
      const items = ((profRes.value.data as { items?: OwnProfileRow[] })?.items) || [];
      setOwnProfiles(items);
    }
    if (reqList.status === 'fulfilled') {
      setRequests(reqList.value);
    }
    if (metRes.status === 'fulfilled' && !metRes.value.error) {
      const data = metRes.value.data as {
        profiles?: { total_submitted?: number };
        match_requests?: { total?: number };
      } | null;
      setMetrics({
        totalProfiles: Number(data?.profiles?.total_submitted ?? 0),
        totalRequests: Number(data?.match_requests?.total ?? 0),
      });
    }
  }, [session]);

  useEffect(() => {
    void loadPartnerData();
  }, [loadPartnerData]);

  const approvedProfiles = useMemo(
    () =>
      ownProfiles.filter(
        (p) => p.status === 'approved' || p.status === 'active' || p.status === 'introduction_authorized'
      ),
    [ownProfiles]
  );

  const inReviewProfiles = useMemo(
    () => ownProfiles.filter((p) => p.status === 'pending_review'),
    [ownProfiles]
  );

  const archivedOrRestrictedProfiles = useMemo(
    () => ownProfiles.filter((p) => p.status === 'inactive' || p.status === 'restricted'),
    [ownProfiles]
  );

  const handleWithdraw = async (id: string) => {
    try {
      await withdrawMyPartnerMatchRequest(session, id);
      setFeedback({
        kind: 'ok',
        text: isUrdu ? 'درخواست واپس لے لی گئی۔' : 'Request withdrawn.',
      });
      await loadPartnerData();
    } catch {
      setFeedback({
        kind: 'err',
        text: isUrdu ? 'درخواست واپس نہیں لی جا سکی۔' : 'Could not withdraw request.',
      });
    }
  };

  const handleArchiveOwnProfile = async (profileId: string) => {
    const ok = window.confirm(
      isUrdu
        ? 'کیا آپ واقعی اس پروفائل کو آرکائیو کرنا چاہتے ہیں؟'
        : 'Archive this profile? It will be moved to Rejected / In Review as inactive.'
    );
    if (!ok) return;
    const client = getSupabaseClient();
    if (!client) return;
    const { error } = await client.rpc('archive_profile_secure', { p_profile_id: profileId });
    if (error) {
      const friendly = error.message.includes('ACTIVE_MATCH_REQUEST_EXISTS')
        ? isUrdu
          ? 'اس پروفائل کے لیے فعال میچ درخواست موجود ہے۔ آرکائیو کرنے سے پہلے میچ درخواست واپس لیں۔'
          : 'An active match request exists for this profile. Please withdraw the match request first before archiving.'
        : error.message;
      setFeedback({ kind: 'err', text: friendly });
      return;
    }
    setSelectedOwnProfile(null);
    setFeedback({
      kind: 'ok',
      text: isUrdu ? 'پروفائل آرکائیو کر دی گئی۔' : 'Profile archived.',
    });
    await loadPartnerData();
  };

  const handleRestoreOwnProfile = async (profileId: string) => {
    const ok = window.confirm(
      isUrdu
        ? 'کیا آپ اس آرکائیو پروفائل کو دوبارہ اس کی پچھلی حالت میں فعال کرنا چاہتے ہیں؟'
        : 'Restore this archived profile back to its exact previous status?'
    );
    if (!ok) return;
    const client = getSupabaseClient();
    if (!client) return;
    const { data, error } = await client.rpc('restore_archived_profile_secure', { p_profile_id: profileId });
    if (error) {
      const friendly = error.message.includes('ACTIVE_MATCH_REQUEST_EXISTS')
        ? isUrdu
          ? 'اس پروفائل کے لیے فعال میچ درخواست موجود ہے۔ آرکائیو کرنے سے پہلے میچ درخواست واپس لیں۔'
          : 'An active match request exists for this profile. Please withdraw the match request first before archiving.'
        : error.message;
      setFeedback({ kind: 'err', text: friendly });
      return;
    }
    const restoredStatus = String((data as { status?: string })?.status || 'active');
    setSelectedOwnProfile(null);
    setFeedback({
      kind: 'ok',
      text: isUrdu
        ? `پروفائل کامیابی سے بحال کر دی گئی (حیثیت: ${restoredStatus})۔`
        : `Profile restored to its previous status (${restoredStatus.replace(/_/g, ' ')}).`,
    });
    await loadPartnerData();
    if (restoredStatus === 'pending_review') {
      setProfileBucket('in_review');
    } else if (restoredStatus === 'approved' || restoredStatus === 'active' || restoredStatus === 'introduction_authorized') {
      setProfileBucket('approved');
    }
  };

  const handleDeleteOwnProfile = async (profileId: string) => {
    const ok = window.confirm(
      isUrdu
        ? 'کیا آپ واقعی اس پروفائل کو مستقل حذف کرنا چاہتے ہیں؟ یہ عمل واپس نہیں ہو سکتا۔'
        : 'Permanently delete this profile? This action cannot be undone.'
    );
    if (!ok) return;
    const client = getSupabaseClient();
    if (!client) return;
    const { error } = await client.rpc('delete_profile_secure', { p_profile_id: profileId });
    if (error) {
      const friendly = error.message.includes('ACTIVE_MATCH_REQUEST_EXISTS')
        ? isUrdu
          ? 'اس پروفائل کے لیے فعال میچ درخواست موجود ہے۔ آرکائیو کرنے سے پہلے میچ درخواست واپس لیں۔'
          : 'An active match request exists for this profile. Please withdraw the match request first before archiving.'
        : error.message;
      setFeedback({ kind: 'err', text: friendly });
      return;
    }
    setSelectedOwnProfile(null);
    setFeedback({
      kind: 'ok',
      text: isUrdu ? 'پروفائل حذف کر دی گئی۔' : 'Profile deleted permanently.',
    });
    await loadPartnerData();
  };

  const handleSaveWizardProfile = async (record: ProfileRecord) => {
    const client = getSupabaseClient();
    if (!client) {
      setFeedback({
        kind: 'err',
        text: isUrdu ? 'سرور دستیاب نہیں ہے۔' : 'Backend service is unavailable.',
      });
      return;
    }

    setSubmittingProfile(true);
    setFeedback(null);
    try {
      const payload = mapProfileRecordToPartnerPayload(record);
      const { error } = await client.rpc('submit_partner_profile', {
        p_profile: payload,
        p_collection_consent_certified: true,
      });
      if (error) {
        throw new Error(error.message);
      }

      closeWizard();
      setTab('profiles');
      setProfileBucket('in_review');
      setFeedback({
        kind: 'ok',
        text: isUrdu
          ? 'پروفائل راؤ ندیم اقبال کو منظوری کے لیے بھیج دی گئی ہے اور اب "زیرِ جائزہ" فولڈر میں موجود ہے۔'
          : 'Profile submitted to Rao Nadeem Iqbal for approval. It is now listed under In Review.',
      });
      await loadPartnerData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Submission failed';
      setFeedback({
        kind: 'err',
        text: isUrdu
          ? `پروفائل جمع نہیں ہو سکی: ${msg}`
          : `Could not submit profile: ${msg}`,
      });
    } finally {
      setSubmittingProfile(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'pending_review') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
          <Clock className="h-3 w-3" />
          {isUrdu ? 'زیرِ جائزہ' : 'Pending Review'}
        </span>
      );
    }
    if (status === 'restricted' || status === 'inactive') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
          <XCircle className="h-3 w-3" />
          {isUrdu ? 'مسترد / غیر فعال' : status === 'restricted' ? 'Rejected' : 'Inactive'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
        <CheckCircle2 className="h-3 w-3" />
        {isUrdu
          ? status === 'active'
            ? 'فعال'
            : 'منظور شدہ'
          : status.replace(/_/g, ' ')}
      </span>
    );
  };

  const navBtn = (key: PartnerTab, labelEn: string, labelUr: string, Icon: React.FC<{ className?: string }>) => (
    <button
      key={key}
      type="button"
      onClick={() => {
        setSelectedNetworkProfile(null);
        setSelectedOwnProfile(null);
        closeWizard();
        setFeedback(null);
        setTab(key);
      }}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition cursor-pointer ${
        tab === key && !isWizardOpen
          ? 'border-[#182848] bg-[#182848] text-white shadow-sm'
          : 'border-slate-200 bg-white/90 text-slate-700 hover:bg-white'
      }`}
    >
      <Icon className="h-4 w-4" />
      <span>{isUrdu ? labelUr : labelEn}</span>
    </button>
  );

  // Full ProfileWizard view (triggered from header "Add New Profile" OR My Profiles → "Add New Profile")
  if (isWizardOpen) {
    return (
      <div dir={isUrdu ? 'rtl' : 'ltr'} className="mx-auto max-w-5xl px-4 pb-16 pt-24 sm:px-6 sm:pt-32">
        {feedback?.kind === 'err' && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {feedback.text}
          </div>
        )}
        <div className="mb-4 rounded-2xl border border-[#B69A62]/40 bg-[#F7F3EA] px-4 py-3 text-xs font-medium text-[#182848]">
          {isUrdu
            ? 'جمع کروانے کے بعد یہ پروفائل منظوری کے لیے راؤ ندیم اقبال کو بھیجی جائے گی۔'
            : 'After submitting, this profile will be sent to Rao Nadeem Iqbal for approval before appearing in approved listings.'}
        </div>
        {submittingProfile && (
          <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            {isUrdu ? 'پروفائل محفوظ کی جا رہی ہے...' : 'Submitting profile for review...'}
          </div>
        )}
        <ProfileWizard
          language={language}
          session={session}
          isExternalPartner={true}
          onSaveProfile={(record) => void handleSaveWizardProfile(record)}
          onCancel={closeWizard}
        />
      </div>
    );
  }

  const displayedProfiles =
    profileBucket === 'approved'
      ? approvedProfiles
      : profileBucket === 'in_review'
        ? inReviewProfiles
        : archivedOrRestrictedProfiles;

  return (
    <div dir={isUrdu ? 'rtl' : 'ltr'} className="mx-auto max-w-6xl space-y-5 px-4 pb-16 pt-28 sm:px-6 sm:pt-36">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#B69A62]/40 bg-[#182848] p-5 text-[#F7F3EA] shadow-lg sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#B69A62]/50 bg-white/10">
            <ShieldCheck className="h-6 w-6 text-[#B69A62]" />
          </div>
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">
              {isUrdu ? 'پارٹنر میچ میکر ڈیش بورڈ' : 'External Partner Dashboard'}
            </h1>
            <p className="text-xs text-[#F7F3EA]/80" dir="ltr">
              {session?.user?.email}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-center">
          <div className="rounded-xl bg-white/10 px-4 py-2">
            <span className="block text-lg font-bold text-[#B69A62]">{metrics.totalProfiles}</span>
            <span className="text-[11px]">{isUrdu ? 'میری پروفائلز' : 'My Profiles'}</span>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-2">
            <span className="block text-lg font-bold text-[#B69A62]">{metrics.totalRequests}</span>
            <span className="text-[11px]">{isUrdu ? 'درخواستیں' : 'Requests'}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setShowAddProfileForm(true);
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#B69A62]/60 bg-[#B69A62] px-4 text-sm font-bold text-[#182848] shadow-sm transition hover:bg-[#c6aa70] cursor-pointer"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>{isUrdu ? 'نئی پروفائل شامل کریں' : 'Add New Profile'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {navBtn('discovery', 'Network Discovery', 'نیٹ ورک تلاش', Search)}
        {navBtn('requests', 'My Match Requests', 'میری درخواستیں', FileText)}
        {navBtn('profiles', 'My Profiles', 'میری پروفائلز', Users)}
        {navBtn('notifications', 'Notifications', 'اطلاعات', Bell)}
        {navBtn('settings', 'Account → Settings', 'اکاؤنٹ ← سیٹنگز', Settings)}
      </div>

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

      {/* Active Module */}
      {tab === 'discovery' && (
        selectedNetworkProfile ? (
          <PartnerMatchRequestForm
            session={session}
            language={language}
            ownProfiles={approvedProfiles.map((p) => ({
              id: p.id,
              referenceCode: p.reference_code,
              label: `${p.current_city} · ${p.age} ${isUrdu ? 'سال' : 'yrs'}`,
            }))}
            selectedNetworkProfile={selectedNetworkProfile}
            onCancel={() => setSelectedNetworkProfile(null)}
            onSubmitted={() => {
              setSelectedNetworkProfile(null);
              void loadPartnerData();
              setTab('requests');
            }}
          />
        ) : (
          <PartnerDiscoveryView
            session={session}
            language={language}
            onRequestMatch={(p) => setSelectedNetworkProfile(p)}
          />
        )
      )}

      {tab === 'requests' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white/95 p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <LayoutGrid className="h-4 w-4 text-[#182848]" />
            {isUrdu ? 'میری کراس میچ درخواستیں' : 'My Cross-Match Requests'}
          </h2>
          {requests.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {isUrdu ? 'ابھی تک کوئی درخواست جمع نہیں کروائی گئی۔' : 'No match requests submitted yet.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {requests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm"
                >
                  <div>
                    <p className="font-mono font-semibold text-slate-900">{r.referenceCode}</p>
                    <p className="text-xs text-slate-500">
                      {r.ownProfileRef} ↔ {r.networkProfileRef} ({r.networkSourceLabel})
                    </p>
                    {r.safeFeedback && (
                      <p className="mt-1 text-xs text-blue-800">{r.safeFeedback}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {r.status.replace(/_/g, ' ')}
                    </span>
                    {(r.status === 'submitted' || r.status === 'under_review') && (
                      <button
                        type="button"
                        onClick={() => void handleWithdraw(r.id)}
                        className="min-h-[36px] rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-medium text-red-700 hover:bg-red-100"
                      >
                        {isUrdu ? 'واپس لیں' : 'Withdraw'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'profiles' && (
        <section className="space-y-4 rounded-2xl border border-[#E7E2D8] bg-white/95 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#182848]">
              {isUrdu ? 'میری جمع شدہ پروفائلز' : 'My Submitted Profiles'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setShowAddProfileForm(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#182848] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#101c34] cursor-pointer"
            >
              <UserPlus className="h-4 w-4 text-[#B69A62]" aria-hidden="true" />
              {isUrdu ? 'نئی پروفائل شامل کریں' : 'Add New Profile'}
            </button>
          </div>

          {/* Separated Folders: Approved | In Review | Archive / Restricted */}
          <div className="flex flex-wrap gap-2 border-b border-[#E7E2D8] pb-3">
            <button
              type="button"
              onClick={() => {
                setSelectedOwnProfile(null);
                setProfileBucket('approved');
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition cursor-pointer ${
                profileBucket === 'approved'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{isUrdu ? 'منظور شدہ' : 'Approved'}</span>
              <span className="rounded-full bg-black/15 px-2 py-0.5 text-xs">{approvedProfiles.length}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedOwnProfile(null);
                setProfileBucket('in_review');
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition cursor-pointer ${
                profileBucket === 'in_review'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{isUrdu ? 'زیرِ جائزہ' : 'In Review'}</span>
              <span className="rounded-full bg-black/15 px-2 py-0.5 text-xs">
                {inReviewProfiles.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedOwnProfile(null);
                setProfileBucket('archive');
              }}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition cursor-pointer ${
                profileBucket === 'archive'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
              }`}
            >
              <Archive className="h-4 w-4" />
              <span>{isUrdu ? 'آرکائیو / محدود' : 'Archive / Restricted'}</span>
              <span className="rounded-full bg-black/15 px-2 py-0.5 text-xs">
                {archivedOrRestrictedProfiles.length}
              </span>
            </button>
          </div>

          {selectedOwnProfile ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setSelectedOwnProfile(null)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2D8] bg-white px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>{isUrdu ? 'واپس میری پروفائلز' : 'Back to My Profiles'}</span>
              </button>

              <div className="rounded-2xl border border-[#B69A62]/50 bg-[#F7F3EA] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-bold text-[#68716D]">{selectedOwnProfile.reference_code}</span>
                  <h3 className="text-lg font-bold text-[#182848]">{selectedOwnProfile.display_name}</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {renderStatusBadge(selectedOwnProfile.status)}
                  {selectedOwnProfile.status === 'inactive' && (
                    <button
                      type="button"
                      onClick={() => void handleRestoreOwnProfile(selectedOwnProfile.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{isUrdu ? 'دوبارہ بحال کریں' : 'Restore Profile'}</span>
                    </button>
                  )}
                  {selectedOwnProfile.status !== 'inactive' && (
                    <button
                      type="button"
                      onClick={() => void handleArchiveOwnProfile(selectedOwnProfile.id)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{isUrdu ? 'آرکائیو' : 'Archive'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteOwnProfile(selectedOwnProfile.id)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isUrdu ? 'حذف کریں' : 'Delete'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  [isUrdu ? 'ریفرنس کوڈ' : 'Reference Code', selectedOwnProfile.reference_code],
                  [isUrdu ? 'نام' : 'Display Name', selectedOwnProfile.display_name || '—'],
                  [isUrdu ? 'حیثیت' : 'Status', selectedOwnProfile.status.replace(/_/g, ' ')],
                  [isUrdu ? 'صنف' : 'Gender', selectedOwnProfile.gender || '—'],
                  [isUrdu ? 'عمر' : 'Age', `${selectedOwnProfile.age} ${isUrdu ? 'سال' : 'yrs'}`],
                  [isUrdu ? 'قد' : 'Height', selectedOwnProfile.height_display || '—'],
                  [isUrdu ? 'ازدواجی حیثیت' : 'Marital Status', (selectedOwnProfile.marital_status || '—').replace(/_/g, ' ')],
                  [isUrdu ? 'مذہب' : 'Religion', selectedOwnProfile.religion || '—'],
                  [isUrdu ? 'عقیدہ / مسلک' : 'Aqeedah / Sect', selectedOwnProfile.aqeedah || '—'],
                  [isUrdu ? 'ذات' : 'Caste', selectedOwnProfile.caste || '—'],
                  [isUrdu ? 'تعلیم' : 'Education Level', selectedOwnProfile.education_level || '—'],
                  [isUrdu ? 'پیشہ' : 'Occupation', selectedOwnProfile.occupation || '—'],
                  [isUrdu ? 'موجودہ شہر' : 'Current City', selectedOwnProfile.current_city || '—'],
                  [isUrdu ? 'جمع شدہ تاریخ' : 'Submitted At', formatDateTime(selectedOwnProfile.created_at)],
                  [isUrdu ? 'آخری اپ ڈیٹ' : 'Last Updated', formatDateTime(selectedOwnProfile.updated_at)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-[#E7E2D8] bg-white p-3">
                    <span className="block text-[11px] font-medium text-[#68716D]">{label}</span>
                    <span className="mt-0.5 block break-words text-sm font-semibold text-[#182848]">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : displayedProfiles.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#B69A62]/60 bg-[#F7F3EA]/70 py-10 px-4 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#182848] text-[#B69A62] shadow-sm">
                <UserPlus className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-[#182848]">
                {profileBucket === 'approved'
                  ? isUrdu
                    ? 'ابھی کوئی منظور شدہ پروفائل نہیں ہے۔'
                    : 'No approved profiles yet.'
                  : isUrdu
                    ? 'کوئی مسترد یا زیرِ جائزہ پروفائل نہیں ہے۔'
                    : 'No rejected or pending-review profiles.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setShowAddProfileForm(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#182848] px-5 text-sm font-semibold text-white shadow-sm hover:bg-[#101c34] cursor-pointer"
              >
                <UserPlus className="h-4 w-4 text-[#B69A62]" aria-hidden="true" />
                {isUrdu ? 'نئی پروفائل شامل کریں' : 'Add New Profile'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {displayedProfiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedOwnProfile(p)}
                  className="w-full rounded-xl border border-[#E7E2D8] bg-white p-4 text-start text-sm shadow-xs transition hover:border-[#182848] hover:shadow-md cursor-pointer"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#182848]">{p.reference_code}</span>
                    {renderStatusBadge(p.status)}
                  </div>
                  <p className="mt-1.5 font-semibold text-[#182848]">{p.display_name}</p>
                  <p className="text-xs text-slate-600">
                    {p.gender} · {p.age} {isUrdu ? 'سال' : 'yrs'} · {p.current_city}
                  </p>
                  {(p.education_level || p.occupation) && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {[p.education_level, p.occupation].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-3 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                    <span>
                      {isUrdu ? 'جمع شدہ:' : 'Submitted:'} {formatDateTime(p.created_at)}
                    </span>
                    <span>
                      {isUrdu ? 'آخری اپ ڈیٹ:' : 'Updated:'} {formatDateTime(p.updated_at)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'notifications' && (
        <NotificationInbox
          session={session}
          language={language}
          onNavigate={(target) => {
            if (target.section === 'emm_match_requests') setTab('requests');
            if (target.section === 'profiles') setTab('profiles');
          }}
        />
      )}

      {tab === 'settings' && <AccountSettingsPanel session={session} language={language} />}
    </div>
  );
};
