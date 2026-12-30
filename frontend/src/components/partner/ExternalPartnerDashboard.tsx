import React, { useCallback, useEffect, useState } from 'react';
import { Bell, FileText, LayoutGrid, Search, Settings, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { Language } from '../../types';
import { AuthSession } from '../../lib/auth';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { NotificationInbox } from '../notifications/NotificationInbox';
import { PartnerDiscoveryView } from './PartnerDiscoveryView';
import { PartnerMatchRequestForm } from './PartnerMatchRequestForm';
import { PartnerProfileSubmissionForm } from './PartnerProfileSubmissionForm';
import { AccountSettingsPanel } from './AccountSettingsPanel';
import { PartnerDiscoveryProfile } from '../../lib/partnerDiscovery';
import {
  getMyPartnerMatchRequests,
  PartnerMatchRequestItem,
  withdrawMyPartnerMatchRequest,
} from '../../lib/partnerMatchRequests';

type PartnerTab = 'discovery' | 'requests' | 'profiles' | 'notifications' | 'settings';

interface ExternalPartnerDashboardProps {
  session: AuthSession | null;
  language: Language;
}

interface OwnProfileRow {
  id: string;
  reference_code: string;
  display_name: string;
  gender: string;
  age: number;
  current_city: string;
  status: string;
}

export const ExternalPartnerDashboard: React.FC<ExternalPartnerDashboardProps> = ({
  session,
  language,
}) => {
  const isUrdu = language === 'ur';
  const [tab, setTab] = useState<PartnerTab>('discovery');
  const [selectedNetworkProfile, setSelectedNetworkProfile] = useState<PartnerDiscoveryProfile | null>(null);
  const [showAddProfileForm, setShowAddProfileForm] = useState(false);
  const [ownProfiles, setOwnProfiles] = useState<OwnProfileRow[]>([]);
  const [requests, setRequests] = useState<PartnerMatchRequestItem[]>([]);
  const [metrics, setMetrics] = useState<{ totalProfiles: number; totalRequests: number }>({
    totalProfiles: 0,
    totalRequests: 0,
  });
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadPartnerData = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session?.isAuthenticated) return;

    const [profRes, reqList, metRes] = await Promise.allSettled([
      client.rpc('list_my_partner_profiles', { p_status: null, p_limit: 50, p_offset: 0 }),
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

  const handleWithdraw = async (id: string) => {
    try {
      await withdrawMyPartnerMatchRequest(session, id);
      setFeedback(isUrdu ? 'درخواست واپس لے لی گئی۔' : 'Request withdrawn.');
      await loadPartnerData();
    } catch {
      setFeedback(isUrdu ? 'درخواست واپس نہیں لی جا سکی۔' : 'Could not withdraw request.');
    }
  };

  const navBtn = (key: PartnerTab, labelEn: string, labelUr: string, Icon: React.FC<{ className?: string }>) => (
    <button
      key={key}
      type="button"
      onClick={() => {
        setSelectedNetworkProfile(null);
        setShowAddProfileForm(false);
        setFeedback(null);
        setTab(key);
      }}
      className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition cursor-pointer ${
        tab === key
          ? 'border-[#182848] bg-[#182848] text-white shadow-sm'
          : 'border-slate-200 bg-white/90 text-slate-700 hover:bg-white'
      }`}
    >
      <Icon className="h-4 w-4" />
      <span>{isUrdu ? labelUr : labelEn}</span>
    </button>
  );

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
        <div className="flex items-center gap-3 text-center">
          <div className="rounded-xl bg-white/10 px-4 py-2">
            <span className="block text-lg font-bold text-[#B69A62]">{metrics.totalProfiles}</span>
            <span className="text-[11px]">{isUrdu ? 'میری پروفائلز' : 'My Profiles'}</span>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-2">
            <span className="block text-lg font-bold text-[#B69A62]">{metrics.totalRequests}</span>
            <span className="text-[11px]">{isUrdu ? 'درخواستیں' : 'Requests'}</span>
          </div>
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
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Active Module */}
      {tab === 'discovery' && (
        selectedNetworkProfile ? (
          <PartnerMatchRequestForm
            session={session}
            language={language}
            ownProfiles={ownProfiles
              .filter((p) => p.status === 'active')
              .map((p) => ({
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
        showAddProfileForm ? (
          <PartnerProfileSubmissionForm
            session={session}
            language={language}
            onCancel={() => setShowAddProfileForm(false)}
            onSubmitted={() => {
              setShowAddProfileForm(false);
              void loadPartnerData();
            }}
          />
        ) : (
          <section className="space-y-4 rounded-2xl border border-[#E7E2D8] bg-white/95 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#182848]">
                {isUrdu ? 'میری جمع شدہ پروفائلز' : 'My Submitted Profiles'}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddProfileForm(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#182848] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#101c34] cursor-pointer"
              >
                <UserPlus className="h-4 w-4 text-[#B69A62]" aria-hidden="true" />
                {isUrdu ? 'نئی پروفائل شامل کریں' : 'Add New Profile'}
              </button>
            </div>
            {ownProfiles.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#B69A62]/60 bg-[#F7F3EA]/70 py-10 px-4 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#182848] text-[#B69A62] shadow-sm">
                  <UserPlus className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-[#182848]">
                  {isUrdu
                    ? 'ابھی تک کوئی پروفائل جمع نہیں کروائی گئی۔'
                    : 'No submitted profiles yet.'}
                </p>
                <p className="max-w-sm text-xs text-slate-600">
                  {isUrdu
                    ? 'نئی امیدوار پروفائل شامل کریں تاکہ آپ کراس میچ کی درخواستیں بھیج سکیں۔'
                    : 'Add your first candidate profile so you can submit cross-match requests.'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddProfileForm(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#182848] px-5 text-sm font-semibold text-white shadow-sm hover:bg-[#101c34] cursor-pointer"
                >
                  <UserPlus className="h-4 w-4 text-[#B69A62]" aria-hidden="true" />
                  {isUrdu ? 'نئی پروفائل شامل کریں' : 'Add New Profile'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {ownProfiles.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 p-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">{p.reference_code}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {p.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-slate-800">{p.display_name}</p>
                    <p className="text-xs text-slate-500">
                      {p.gender} · {p.age} {isUrdu ? 'سال' : 'yrs'} · {p.current_city}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )
      )}

      {tab === 'notifications' && (
        <NotificationInbox
          session={session}
          language={language}
          onNavigate={(target) => {
            if (target.section === 'emm_match_requests') setTab('requests');
          }}
        />
      )}

      {tab === 'settings' && <AccountSettingsPanel session={session} language={language} />}
    </div>
  );
};
