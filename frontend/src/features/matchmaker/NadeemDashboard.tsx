import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  ProfileRecord, 
  ProfileStatus,
  MatchRecommendation, 
  FollowUpItem, 
  ExternalMatchmaker, 
  DetailedExternalMatchmaker,
  PartnerAgreement,
  FinancialTransaction, 
  Language, 
  Role 
} from '../../types';
import { translations } from '../../i18n/translations';
import { ProfileCard } from '../../components/ui/ProfileCard';
import { ProfileDetailModal } from '../../components/ui/ProfileDetailModal';
import { ControlledSharingModal } from '../../components/matching/ControlledSharingModal';
import { NotificationInbox } from '../../components/notifications/NotificationInbox';
import { PartnerDiscoveryView } from '../../components/partner/PartnerDiscoveryView';
import { PartnerMatchRequestForm } from '../../components/partner/PartnerMatchRequestForm';
import { PartnerApplicationsReviewPanel } from '../../components/partner/PartnerApplicationsReviewPanel';
import { NadeemPartnerApprovalsPanel } from '../../components/partner/NadeemPartnerApprovalsPanel';
import { NadeemExternalMatchmakersDirectoryPanel } from '../../components/partner/NadeemExternalMatchmakersDirectoryPanel';
import { NadeemMatchRequestsPanel } from '../../components/partner/NadeemMatchRequestsPanel';
import { ShareOwnProfilesPanel } from '../../components/partner/ShareOwnProfilesPanel';
import { PartnerDiscoveryProfile } from '../../lib/partnerDiscovery';
import { getCurrentSession } from '../../lib/auth';
import { matchRepository, profileRepository } from '../../lib/repositories';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { useDialogHistory } from '../../hooks/useDialogHistory';
import { MatchReview } from './MatchReview';
import { FollowUpsView } from './FollowUpsView';
import { BestMatchView } from './BestMatchView';
import { formatPKR } from '../../utils/finance';
import { generateCryptoUUID } from '../../lib/crypto';
import { 
  UserPlus, 
  Search, 
  Clock, 
  Users, 
  DollarSign, 
  Calendar, 
  CheckCircle2, 
  AlertCircle, 
  Filter, 
  Sparkles, 
  Share2, 
  Plus, 
  ChevronRight,
  TrendingUp,
  SlidersHorizontal,
  Home,
  Briefcase,
  ArrowLeft,
  Bell,
  ShieldCheck
} from 'lucide-react';

interface NadeemDashboardProps {
  profiles: ProfileRecord[];
  recommendations: MatchRecommendation[];
  followUps: FollowUpItem[];
  matchmakers: ExternalMatchmaker[];
  transactions: FinancialTransaction[];
  language: Language;
  activeTab?: 'overview' | 'profiles' | 'search' | 'followups' | 'finances';
  onTabChange?: (tab: 'overview' | 'profiles' | 'search' | 'followups' | 'finances') => void;
  onNavigateToWizard: () => void;
  onUpdateFollowUpStatus: (id: string, status: 'pending' | 'completed', completionNotes?: string) => Promise<void> | void;
  onCreateFollowUp?: (itemData: Partial<FollowUpItem>) => Promise<void> | void;
  onUpdateFollowUp?: (id: string, patch: Partial<FollowUpItem>) => Promise<void> | void;
  onAddTransaction: (tx: FinancialTransaction) => void;
  onUpdateProfileStatus?: (id: string, newStatus: ProfileStatus) => Promise<void> | void;
  onCreateMatchmaker?: (data: Partial<DetailedExternalMatchmaker>) => Promise<DetailedExternalMatchmaker>;
  onUpdateMatchmakerStatus?: (id: string, status: 'active' | 'suspended' | 'inactive') => Promise<void>;
  onCreateMatchmakerAgreement?: (matchmakerId: string, agreement: Partial<PartnerAgreement>) => Promise<void>;
}

export const NadeemDashboard: React.FC<NadeemDashboardProps> = ({
  profiles,
  recommendations,
  followUps,
  matchmakers,
  transactions,
  language,
  activeTab: activeTabProp,
  onTabChange,
  onNavigateToWizard,
  onUpdateFollowUpStatus,
  onCreateFollowUp,
  onUpdateFollowUp,
  onAddTransaction,
  onUpdateProfileStatus,
  onCreateMatchmaker,
  onUpdateMatchmakerStatus,
  onCreateMatchmakerAgreement,
}) => {
  const t = translations[language];
  const isRTL = language === 'ur';

  // Active view tab inside Nadeem workspace
  const [internalTab, setInternalTab] = useState<'overview' | 'profiles' | 'search' | 'followups' | 'finances'>(
    activeTabProp || 'overview'
  );

  useEffect(() => {
    if (activeTabProp) {
      setInternalTab(activeTabProp);
    }
  }, [activeTabProp]);

  const activeTab = activeTabProp || internalTab;

  // Embedded GMB-EMM panels (Notifications Inbox + Partner Applications + Approvals + Directory + Match Requests + Share Own Profiles)
  const [emmPanel, setEmmPanel] = useState<
    'none' | 'notifications' | 'partners' | 'applications' | 'approvals' | 'directory' | 'match_requests' | 'share_own'
  >('none');
  const [highlightedAppRef, setHighlightedAppRef] = useState<string | null>(null);
  const [selectedNetworkProfile, setSelectedNetworkProfile] = useState<PartnerDiscoveryProfile | null>(null);
  const [partnerNamesByProfileId, setPartnerNamesByProfileId] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const client = getSupabaseClient();
    if (!client) return;
    void client.rpc('list_external_matchmakers_directory').then(({ data, error }) => {
      if (!active || error || !data) return;
      const items = ((data as { items?: Array<{ contact_person: string; profiles?: Array<{ id: string; reference_code: string }> }> })?.items) || [];
      const map: Record<string, string> = {};
      for (const mm of items) {
        for (const p of mm.profiles || []) {
          if (p.id) map[p.id] = mm.contact_person;
          if (p.reference_code) map[p.reference_code] = mm.contact_person;
        }
      }
      setPartnerNamesByProfileId(map);
    });
    return () => {
      active = false;
    };
  }, [profiles.length]);

  const setActiveTab = (tab: 'overview' | 'profiles' | 'search' | 'followups' | 'finances') => {
    setEmmPanel('none');
    setHighlightedAppRef(null);
    setSelectedNetworkProfile(null);
    setInternalTab(tab);
    if (onTabChange) {
      onTabChange(tab);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  
  // Search and Filter state for Profiles tab
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'female' | 'male'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProfileStatus>('all');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [casteFilter, setCasteFilter] = useState<string>('all');

  // Match review state
  const [activeMatchReview, setActiveMatchReview] = useState<{
    primary: ProfileRecord;
    candidate: ProfileRecord;
    rec?: MatchRecommendation;
  } | null>(null);

  // Controlled Sharing Modal state
  const [selectedProfileForSharing, setSelectedProfileForSharing] = useState<{
    candidate: ProfileRecord;
    recipientProfile?: ProfileRecord;
    matchCaseId?: string;
  } | null>(null);

  // Full Profile Detail Modal state
  const [selectedProfileForDetails, setSelectedProfileForDetails] = useState<ProfileRecord | null>(null);

  const handleOpenProfileDetails = async (prof: ProfileRecord) => {
    setSelectedProfileForDetails(prof);
    try {
      const fullProfile = await profileRepository.findById(prof.databaseId || prof.id, getCurrentSession());
      if (fullProfile) {
        setSelectedProfileForDetails(fullProfile);
      }
    } catch {
      // Keep the already-opened summary profile if background hydration fails
    }
  };

  // New Transaction Modal State
  const [isAddTxModalOpen, setIsAddTxModalOpen] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  // Add Matchmaker Modal State
  const [isAddMatchmakerOpen, setIsAddMatchmakerOpen] = useState(false);
  const [mmName, setMmName] = useState('');
  const [mmAgency, setMmAgency] = useState('');
  const [mmCity, setMmCity] = useState('');
  const [mmPhone, setMmPhone] = useState('');
  const [mmEmail, setMmEmail] = useState('');
  const [mmCommissionModel, setMmCommissionModel] = useState<'percentage' | 'flat_fee'>('percentage');
  const [mmCommissionValue, setMmCommissionValue] = useState<number>(20);
  const [mmError, setMmError] = useState<string | null>(null);
  const [isSavingMm, setIsSavingMm] = useState(false);

  // Browser Back button closes the active modal or Match Review before navigating away
  useDialogHistory(Boolean(activeMatchReview), 'match-review', () => setActiveMatchReview(null));
  useDialogHistory(Boolean(selectedProfileForDetails), 'profile-detail', () => setSelectedProfileForDetails(null));
  useDialogHistory(Boolean(selectedProfileForSharing), 'controlled-share', () => setSelectedProfileForSharing(null));
  useDialogHistory(isAddTxModalOpen, 'add-tx', () => setIsAddTxModalOpen(false));
  useDialogHistory(isAddMatchmakerOpen, 'add-mm', () => setIsAddMatchmakerOpen(false));
  const [newTxMatchmakerId, setNewTxMatchmakerId] = useState(matchmakers[0]?.id || '');
  const [newTxAmount, setNewTxAmount] = useState(15000);
  const [newTxType, setNewTxType] = useState<'payable' | 'receivable'>('payable');
  const [newTxDesc, setNewTxDesc] = useState('Referral milestone bonus');

  // Keep selected matchmaker ID synced when matchmakers finish loading or a new one is added
  useEffect(() => {
    if (!newTxMatchmakerId && matchmakers.length > 0) {
      setNewTxMatchmakerId(matchmakers[0].id);
    }
  }, [matchmakers, newTxMatchmakerId]);

  // Filter profiles for profiles directory
  const filteredProfiles = profiles.filter((p) => {
    // Restricted and archived (inactive) profiles never appear outside their dedicated filter tabs
    if (statusFilter === 'all') {
      if (p.status === 'restricted' || p.status === 'inactive') {
        return false;
      }
      // External matchmaker profiles appear in Nadeem's main portal ONLY after activation
      if (
        p.source === 'external_matchmaker' &&
        p.status !== 'active' &&
        p.status !== 'introduction_authorized'
      ) {
        return false;
      }
    }

    const matchesSearch =
      p.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.education.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.caste.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.id.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesGender = genderFilter === 'all' || p.gender === genderFilter;
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
    const matchesCity = cityFilter === 'all' || p.currentCity === cityFilter;
    const matchesCaste = casteFilter === 'all' || p.caste.includes(casteFilter);

    return matchesSearch && matchesGender && matchesStatus && matchesCity && matchesCaste;
  });

  const nonRestrictedProfiles = profiles.filter((p) => {
    if (p.status === 'restricted' || p.status === 'inactive') return false;
    if (
      p.source === 'external_matchmaker' &&
      p.status !== 'active' &&
      p.status !== 'introduction_authorized'
    ) {
      return false;
    }
    return true;
  });
  const restrictedProfilesCount = profiles.filter((p) => p.status === 'restricted').length;
  const archivedProfilesCount = profiles.filter((p) => p.status === 'inactive').length;
  const pendingReviewProfiles = profiles.filter(
    (p) => p.status === 'pending_review' && p.source !== 'external_matchmaker'
  );

  // Keep open detail modal's status/updatedAt synced with authoritative profiles state
  useEffect(() => {
    if (!selectedProfileForDetails) return;
    const latest = profiles.find((p) => p.id === selectedProfileForDetails.id);
    if (latest && latest.status !== selectedProfileForDetails.status) {
      setSelectedProfileForDetails((prev) =>
        prev ? { ...prev, status: latest.status, updatedAt: latest.updatedAt } : prev
      );
    }
  }, [profiles, selectedProfileForDetails]);

  const todayStr = new Date().toISOString().split('T')[0];
  const dueFollowUps = followUps.filter(
    (f) => f.status === 'pending' && (f.priority === 'high' || f.dueDate <= todayStr)
  );

  const handleLaunchMatchReview = (profile: ProfileRecord) => {
    // Only active and introduction_authorized profiles are eligible for matching
    const eligiblePool = profiles.filter(
      (p) =>
        p.id !== profile.id &&
        (p.status === 'active' || p.status === 'introduction_authorized')
    );
    const candidate =
      eligiblePool.find((p) => p.gender !== profile.gender) || eligiblePool[0];
    if (!candidate) {
      alert(
        isRTL
          ? 'میچنگ کے لیے کوئی فعال یا تعارف کی اجازت یافتہ پروفائل دستیاب نہیں ہے۔'
          : 'No active or introduction-authorized candidate profiles are available for matching.'
      );
      return;
    }
    const rec = recommendations.find(
      (r) =>
        (r.requestingProfileId === profile.id && r.candidateProfileId === candidate.id) ||
        (r.requestingProfileId === candidate.id && r.candidateProfileId === profile.id)
    );
    setActiveMatchReview({
      primary: profile,
      candidate,
      rec,
    });
  };

  const handleCreateTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    setTxError(null);
    const mm = matchmakers.find((m) => m.id === newTxMatchmakerId) || matchmakers[0];
    if (!mm) {
      setTxError(
        isRTL
          ? 'پہلے ایک پارٹنر میچ میکر شامل کریں۔'
          : 'Please add a partner matchmaker first before recording a transaction.'
      );
      return;
    }
    if (!Number.isFinite(newTxAmount) || newTxAmount <= 0) {
      setTxError(
        isRTL ? 'درست رقم (PKR 0 سے زیادہ) درج کریں۔' : 'Please enter a valid amount greater than 0 PKR.'
      );
      return;
    }
    if (!newTxDesc.trim()) {
      setTxError(isRTL ? 'تفصیل درج کریں۔' : 'Please enter a transaction description.');
      return;
    }
    const newTx: FinancialTransaction = {
      id: `TX-${generateCryptoUUID().slice(0, 8)}`,
      matchmakerId: mm.id,
      matchmakerName: mm.name,
      date: new Date().toISOString().split('T')[0],
      type: newTxType,
      amount: newTxAmount,
      description: newTxDesc.trim(),
      status: 'pending',
    };
    onAddTransaction(newTx);
    setIsAddTxModalOpen(false);
  };

  const handleCreateMatchmaker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateMatchmaker) return;
    setMmError(null);

    const trimmedName = mmName.trim();
    const trimmedAgency = mmAgency.trim();
    const trimmedCity = mmCity.trim();
    const trimmedPhone = mmPhone.trim();

    if (!trimmedName || !trimmedAgency || !trimmedCity) {
      setMmError(
        isRTL
          ? 'نام، بیورو کا نام، اور شہر درج کرنا ضروری ہے۔'
          : 'Contact person name, bureau/agency name, and city are required.'
      );
      return;
    }
    if (!/^\+?[0-9]+( [0-9]+)?$/.test(trimmedPhone) || trimmedPhone.replace(/\D/g, '').length < 7) {
      setMmError(
        isRTL
          ? 'فون نمبر میں صرف ہندسے، شروع میں + اور زیادہ سے زیادہ ایک اسپیس کی اجازت ہے۔'
          : 'Phone may only contain digits, an optional leading +, and at most one space (7–15 digits).'
      );
      return;
    }
    if (!Number.isFinite(mmCommissionValue) || mmCommissionValue < 0) {
      setMmError(isRTL ? 'درست کمیشن شرح درج کریں۔' : 'Please enter a valid commission value.');
      return;
    }

    setIsSavingMm(true);
    try {
      const created = await onCreateMatchmaker({
        name: trimmedName,
        agencyName: trimmedAgency,
        city: trimmedCity,
        phone: trimmedPhone,
        email: mmEmail.trim() || undefined,
        status: 'active',
        commissionModel: mmCommissionModel,
        commissionRatePercent: mmCommissionModel === 'percentage' ? mmCommissionValue : 0,
      });

      if (onCreateMatchmakerAgreement && created?.id) {
        try {
          await onCreateMatchmakerAgreement(created.id, {
            feeType: mmCommissionModel,
            percentageRate: mmCommissionModel === 'percentage' ? mmCommissionValue : undefined,
            flatFeePKR: mmCommissionModel === 'flat_fee' ? mmCommissionValue : undefined,
            termsText:
              mmCommissionModel === 'percentage'
                ? `${mmCommissionValue}% commission on completed introductions`
                : `Flat fee ${formatPKR(mmCommissionValue)} per completed introduction`,
            isActive: true,
          });
        } catch (agrErr) {
          console.warn('[Gulistan] Initial agreement creation skipped:', agrErr);
        }
      }

      setNewTxMatchmakerId(created.id);
      setMmName('');
      setMmAgency('');
      setMmCity('');
      setMmPhone('');
      setMmEmail('');
      setMmCommissionModel('percentage');
      setMmCommissionValue(20);
      setIsAddMatchmakerOpen(false);
    } catch (err: any) {
      setMmError(err?.message || (isRTL ? 'میچ میکر محفوظ نہ ہو سکا۔' : 'Failed to save matchmaker.'));
    } finally {
      setIsSavingMm(false);
    }
  };

  if (activeMatchReview) {
    return (
      <>
        <MatchReview
          primaryProfile={activeMatchReview.primary}
          candidateProfile={activeMatchReview.candidate}
          recommendation={activeMatchReview.rec}
          language={language}
          onApprove={async (evalParam) => {
            try {
              const currentSession = getCurrentSession();
              const mc = await matchRepository.getOrCreateMatchCase(
                activeMatchReview.primary.id,
                activeMatchReview.candidate.id,
                currentSession
              );
              if (evalParam) {
                await matchRepository.saveEvaluation(mc.id, evalParam, currentSession);
              }
              await matchRepository.recordDecision(mc.id, 'approved', 'MUTUAL_ALIGNMENT', currentSession);
              alert(isRTL ? 'تجویز منظور کر لی گئی!' : 'Proposal Approved by Nadeem!');
              setActiveMatchReview(null);
            } catch (err: any) {
              console.error('[Gulistan] Match approval error:', err);
              alert(err?.message || (isRTL ? 'منظوری ریکارڈ نہ ہو سکی' : 'Failed to record approval'));
            }
          }}
          onReject={async (evalParam) => {
            try {
              const currentSession = getCurrentSession();
              const mc = await matchRepository.getOrCreateMatchCase(
                activeMatchReview.primary.id,
                activeMatchReview.candidate.id,
                currentSession
              );
              if (evalParam) {
                await matchRepository.saveEvaluation(mc.id, evalParam, currentSession);
              }
              await matchRepository.recordDecision(mc.id, 'rejected', 'MUTUAL_MISALIGNMENT', currentSession);
              alert(isRTL ? 'تجویز مسترد کر دی گئی۔' : 'Proposal declined.');
              setActiveMatchReview(null);
            } catch (err: any) {
              console.error('[Gulistan] Match rejection error:', err);
              alert(err?.message || (isRTL ? 'مستردگی ریکارڈ نہ ہو سکی' : 'Failed to record decline'));
            }
          }}
          onOpenControlledShare={() => {
            setSelectedProfileForSharing({
              candidate: activeMatchReview.candidate,
              recipientProfile: activeMatchReview.primary,
              matchCaseId: activeMatchReview.rec?.id,
            });
          }}
          onBack={() => setActiveMatchReview(null)}
        />
        {selectedProfileForSharing && (
          <ControlledSharingModal
            isOpen={true}
            candidate={selectedProfileForSharing.candidate}
            recipientProfile={selectedProfileForSharing.recipientProfile}
            matchCaseId={selectedProfileForSharing.matchCaseId}
            language={language}
            onClose={() => setSelectedProfileForSharing(null)}
          />
        )}
      </>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-12">
      {/* ========================================================
          1. DASHBOARD HERO & ACTION CARDS (OVERVIEW TAB ONLY)
         ======================================================== */}
      {activeTab === 'overview' && (
        <>
          {/* Glass Capsule Hero Container — Dashboard exclusive */}
          <div className="relative mb-8 overflow-hidden rounded-3xl bg-white/40 backdrop-blur-md border border-white/60 p-6 sm:p-8 shadow-lg transition-all">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-2.5">
                {/* 1. Operational Eyebrow Badge */}
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-600/30 text-emerald-950 font-bold text-xs uppercase tracking-wider">
                  <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse" />
                  <span>{isRTL ? 'مرکزی آپریشنل ڈیسک' : 'Lead Matchmaker Operational Desk'}</span>
                </div>
                
                {/* 2. Main Desk Title */}
                <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold text-[#182848] tracking-tight">
                  {t.workspaceTitle}
                </h1>

                {/* 3. Subtitle / Workflow Description */}
                <p className="text-sm sm:text-base text-[#3A4B48] max-w-2xl font-medium leading-relaxed">
                  {t.workspaceSubtitle}
                </p>
              </div>

              {/* Action Button */}
              <button
                type="button"
                onClick={onNavigateToWizard}
                className="self-start md:self-auto inline-flex items-center gap-2.5 rounded-2xl bg-[#182848] hover:bg-[#283848] px-6 py-3.5 text-sm font-bold text-white shadow-md transition-all transform active:scale-95 border border-[#B69A62]/40 cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-5 h-5 text-[#B69A62]" />
                <span>{t.actionAddProfile}</span>
              </button>
            </div>
          </div>

          {/* Touch-Friendly Primary Quick Action Cards (Android Ergonomics) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
            <button
              type="button"
              onClick={onNavigateToWizard}
              className="flex flex-col items-start p-4 sm:p-5 rounded-2xl border border-[#B69A62]/40 bg-[#182848] text-[#F7F3EA] shadow-sm hover:shadow-md transition-all text-start group cursor-pointer"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#283848] text-[#B69A62] border border-[#B69A62]/30 mb-3 group-hover:scale-105 transition-transform">
                <UserPlus className="w-5 h-5" />
              </div>
              <span className="font-bold text-sm sm:text-base leading-snug">{t.actionAddProfile}</span>
              <span className="text-[11px] text-[#88A8A8]/80 mt-1">
                {isRTL ? '۷ مراحل میں نیا رشتہ' : '7-step guided workflow'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('search')}
              className="flex flex-col items-start p-4 sm:p-5 rounded-2xl bg-white/70 hover:bg-white border border-[#E7E2D8] hover:border-[#182848] text-[#252E2C] shadow-xs hover:shadow-md transition-all text-start group cursor-pointer"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-900 border border-blue-200 mb-3 group-hover:scale-105 transition-transform">
                <Search className="w-5 h-5" />
              </div>
              <span className="font-bold text-sm sm:text-base leading-snug text-[#182848]">{t.actionFindMatch}</span>
              <span className="text-[11px] text-[#68716D] mt-1">
                {isRTL ? 'معیارات کے مطابق تلاش' : 'Criteria search & review'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('followups')}
              className="flex flex-col items-start p-4 sm:p-5 rounded-2xl bg-white/70 hover:bg-white border border-[#E7E2D8] hover:border-[#182848] text-[#252E2C] shadow-xs hover:shadow-md transition-all text-start group cursor-pointer"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-900 border border-amber-200 mb-3 group-hover:scale-105 transition-transform">
                <Clock className="w-5 h-5" />
              </div>
              <span className="font-bold text-sm sm:text-base leading-snug text-[#182848]">{t.actionFollowUps}</span>
              <span className="text-[11px] text-[#68716D] mt-1">
                {dueFollowUps.length} {isRTL ? 'آج مطلوب' : 'due today'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('finances')}
              className="flex flex-col items-start p-4 sm:p-5 rounded-2xl bg-white/70 hover:bg-white border border-[#E7E2D8] hover:border-[#182848] text-[#252E2C] shadow-xs hover:shadow-md transition-all text-start group cursor-pointer"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-200 mb-3 group-hover:scale-105 transition-transform">
                <DollarSign className="w-5 h-5" />
              </div>
              <span className="font-bold text-sm sm:text-base leading-snug text-[#182848]">{t.actionFinances}</span>
              <span className="text-[11px] text-[#68716D] mt-1">
                {isRTL ? 'کمیشن و بیلنس کھاتہ' : 'Matchmaker ledger'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedNetworkProfile(null);
                setEmmPanel((prev) => (prev === 'notifications' ? 'none' : 'notifications'));
              }}
              className={`flex flex-col items-start p-4 sm:p-5 rounded-2xl border shadow-xs hover:shadow-md transition-all text-start group cursor-pointer ${
                emmPanel === 'notifications'
                  ? 'bg-[#182848] border-[#182848] text-white'
                  : 'bg-white/70 hover:bg-white border-[#E7E2D8] hover:border-[#182848] text-[#252E2C]'
              }`}
            >
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border mb-3 group-hover:scale-105 transition-transform ${
                  emmPanel === 'notifications'
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-indigo-50 text-indigo-900 border-indigo-200'
                }`}
              >
                <Bell className="w-5 h-5" />
              </div>
              <span
                className={`font-bold text-sm sm:text-base leading-snug ${
                  emmPanel === 'notifications' ? 'text-white' : 'text-[#182848]'
                }`}
              >
                {isRTL ? 'اطلاعات مرکز' : 'Notifications'}
              </span>
              <span
                className={`text-[11px] mt-1 ${
                  emmPanel === 'notifications' ? 'text-white/80' : 'text-[#68716D]'
                }`}
              >
                {isRTL ? 'انباکس اور اپ ڈیٹس' : 'Inbox & live alerts'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedNetworkProfile(null);
                setEmmPanel((prev) => (prev === 'approvals' ? 'none' : 'approvals'));
              }}
              className={`flex flex-col items-start p-4 sm:p-5 rounded-2xl border shadow-xs hover:shadow-md transition-all text-start group cursor-pointer ${
                emmPanel === 'approvals'
                  ? 'bg-[#182848] border-[#182848] text-white'
                  : 'bg-white/70 hover:bg-white border-[#E7E2D8] hover:border-[#182848] text-[#252E2C]'
              }`}
            >
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border mb-3 group-hover:scale-105 transition-transform ${
                  emmPanel === 'approvals'
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-amber-50 text-amber-900 border-amber-200'
                }`}
              >
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <span
                className={`font-bold text-sm sm:text-base leading-snug ${
                  emmPanel === 'approvals' ? 'text-white' : 'text-[#182848]'
                }`}
              >
                {isRTL ? 'پارٹنر منظوری' : 'Partner Approvals'}
              </span>
              <span
                className={`text-[11px] mt-1 ${
                  emmPanel === 'approvals' ? 'text-white/80' : 'text-[#68716D]'
                }`}
              >
                {isRTL ? 'زیرِ جائزہ پارٹنر پروفائلز' : 'Pending profiles by partner'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedNetworkProfile(null);
                setEmmPanel((prev) => (prev === 'directory' ? 'none' : 'directory'));
              }}
              className={`flex flex-col items-start p-4 sm:p-5 rounded-2xl border shadow-xs hover:shadow-md transition-all text-start group cursor-pointer ${
                emmPanel === 'directory'
                  ? 'bg-[#182848] border-[#182848] text-white'
                  : 'bg-white/70 hover:bg-white border-[#E7E2D8] hover:border-[#182848] text-[#252E2C]'
              }`}
            >
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border mb-3 group-hover:scale-105 transition-transform ${
                  emmPanel === 'directory'
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-teal-50 text-teal-900 border-teal-200'
                }`}
              >
                <Users className="w-5 h-5" />
              </div>
              <span
                className={`font-bold text-sm sm:text-base leading-snug ${
                  emmPanel === 'directory' ? 'text-white' : 'text-[#182848]'
                }`}
              >
                {isRTL ? 'بیرونی میچ میکرز' : 'External Matchmakers'}
              </span>
              <span
                className={`text-[11px] mt-1 ${
                  emmPanel === 'directory' ? 'text-white/80' : 'text-[#68716D]'
                }`}
              >
                {isRTL ? 'تفصیلات اور تمام پروفائلز' : 'Details & all profiles'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedNetworkProfile(null);
                setEmmPanel((prev) => (prev === 'match_requests' ? 'none' : 'match_requests'));
              }}
              className={`flex flex-col items-start p-4 sm:p-5 rounded-2xl border shadow-xs hover:shadow-md transition-all text-start group cursor-pointer ${
                emmPanel === 'match_requests'
                  ? 'bg-[#182848] border-[#182848] text-white'
                  : 'bg-white/70 hover:bg-white border-[#E7E2D8] hover:border-[#182848] text-[#252E2C]'
              }`}
            >
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border mb-3 group-hover:scale-105 transition-transform ${
                  emmPanel === 'match_requests'
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-purple-50 text-purple-900 border-purple-200'
                }`}
              >
                <Sparkles className="w-5 h-5" />
              </div>
              <span
                className={`font-bold text-sm sm:text-base leading-snug ${
                  emmPanel === 'match_requests' ? 'text-white' : 'text-[#182848]'
                }`}
              >
                {isRTL ? 'میچ درخواستیں' : 'Match Requests'}
              </span>
              <span
                className={`text-[11px] mt-1 ${
                  emmPanel === 'match_requests' ? 'text-white/80' : 'text-[#68716D]'
                }`}
              >
                {isRTL ? 'پارٹنر کراس میچ جائزہ' : 'Cross-match queue'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedNetworkProfile(null);
                setEmmPanel((prev) => (prev === 'share_own' ? 'none' : 'share_own'));
              }}
              className={`flex flex-col items-start p-4 sm:p-5 rounded-2xl border shadow-xs hover:shadow-md transition-all text-start group cursor-pointer ${
                emmPanel === 'share_own'
                  ? 'bg-[#182848] border-[#182848] text-white'
                  : 'bg-white/70 hover:bg-white border-[#E7E2D8] hover:border-[#182848] text-[#252E2C]'
              }`}
            >
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-xl border mb-3 group-hover:scale-105 transition-transform ${
                  emmPanel === 'share_own'
                    ? 'bg-white/15 text-white border-white/25'
                    : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                }`}
              >
                <Share2 className="w-5 h-5" />
              </div>
              <span
                className={`font-bold text-sm sm:text-base leading-snug ${
                  emmPanel === 'share_own' ? 'text-white' : 'text-[#182848]'
                }`}
              >
                {isRTL ? 'اپنی پروفائلز شیئر کریں' : 'Share to Partners'}
              </span>
              <span
                className={`text-[11px] mt-1 ${
                  emmPanel === 'share_own' ? 'text-white/80' : 'text-[#68716D]'
                }`}
              >
                {isRTL ? 'فیلڈز منتخب کریں' : 'Control visible fields'}
              </span>
            </button>
          </div>

          {emmPanel === 'notifications' && (
            <div className="space-y-3 animate-fadeIn">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEmmPanel('none')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2D8] bg-white px-4 text-sm font-medium text-[#182848] hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {isRTL ? 'واپس ڈیش بورڈ' : 'Back to Dashboard'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedAppRef(null);
                    setEmmPanel('applications');
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 text-sm font-medium text-blue-900 hover:bg-blue-100 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {isRTL ? 'تمام پارٹنر درخواستیں' : 'View Partner Applications'}
                </button>
              </div>
              <NotificationInbox
                session={getCurrentSession()}
                language={language}
                onNavigate={(target) => {
                  if (target.section === 'emm_applications') {
                    setHighlightedAppRef(target.resourceId);
                    setEmmPanel('applications');
                  } else if (target.section === 'emm_approvals') {
                    setEmmPanel('approvals');
                  } else if (target.section === 'follow_ups') {
                    setEmmPanel('none');
                    setActiveTab('followups');
                  } else if (target.section === 'profiles') {
                    setEmmPanel('none');
                    setActiveTab('profiles');
                  } else if (target.section === 'emm_match_requests') {
                    setEmmPanel('match_requests');
                  }
                }}
              />
            </div>
          )}

          {emmPanel === 'applications' && (
            <div className="space-y-3 animate-fadeIn">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedAppRef(null);
                    setEmmPanel('notifications');
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2D8] bg-white px-4 text-sm font-medium text-[#182848] hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {isRTL ? 'واپس اطلاعات' : 'Back to Notifications'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedAppRef(null);
                    setEmmPanel('none');
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isRTL ? 'ڈیش بورڈ' : 'Dashboard'}
                </button>
              </div>
              <PartnerApplicationsReviewPanel
                session={getCurrentSession()}
                language={language}
                highlightedRef={highlightedAppRef}
              />
            </div>
          )}

          {emmPanel === 'approvals' && (
            <div className="space-y-3 animate-fadeIn">
              <button
                type="button"
                onClick={() => setEmmPanel('none')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2D8] bg-white px-4 text-sm font-medium text-[#182848] hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                {isRTL ? 'واپس ڈیش بورڈ' : 'Back to Dashboard'}
              </button>
              <NadeemPartnerApprovalsPanel language={language} />
            </div>
          )}

          {emmPanel === 'directory' && (
            <div className="space-y-3 animate-fadeIn">
              <button
                type="button"
                onClick={() => setEmmPanel('none')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2D8] bg-white px-4 text-sm font-medium text-[#182848] hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                {isRTL ? 'واپس ڈیش بورڈ' : 'Back to Dashboard'}
              </button>
              <NadeemExternalMatchmakersDirectoryPanel language={language} />
            </div>
          )}

          {emmPanel === 'match_requests' && (
            <div className="space-y-3 animate-fadeIn">
              <button
                type="button"
                onClick={() => setEmmPanel('none')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2D8] bg-white px-4 text-sm font-medium text-[#182848] hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                {isRTL ? 'واپس ڈیش بورڈ' : 'Back to Dashboard'}
              </button>
              <NadeemMatchRequestsPanel language={language} />
            </div>
          )}

          {emmPanel === 'share_own' && (
            <div className="space-y-3 animate-fadeIn">
              <button
                type="button"
                onClick={() => setEmmPanel('none')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2D8] bg-white px-4 text-sm font-medium text-[#182848] hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                {isRTL ? 'واپس ڈیش بورڈ' : 'Back to Dashboard'}
              </button>
              <ShareOwnProfilesPanel language={language} />
            </div>
          )}

          {emmPanel === 'partners' && (
            <div className="space-y-4 animate-fadeIn">
              <button
                type="button"
                onClick={() => {
                  setSelectedNetworkProfile(null);
                  setEmmPanel('none');
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E7E2D8] bg-white px-4 text-sm font-medium text-[#182848] hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                {isRTL ? 'واپس ڈیش بورڈ' : 'Back to Dashboard'}
              </button>
              {selectedNetworkProfile ? (
                <PartnerMatchRequestForm
                  session={getCurrentSession()}
                  language={language}
                  ownProfiles={profiles
                    .filter((p) => p.status === 'active')
                    .map((p) => ({
                      id: p.databaseId || p.id,
                      referenceCode: p.referenceCode || p.id,
                      label: `${p.currentCity || ''} · ${p.age} ${isRTL ? 'سال' : 'yrs'}`,
                    }))}
                  selectedNetworkProfile={selectedNetworkProfile}
                  onCancel={() => setSelectedNetworkProfile(null)}
                  onSubmitted={() => setSelectedNetworkProfile(null)}
                />
              ) : (
                <PartnerDiscoveryView
                  session={getCurrentSession()}
                  language={language}
                  onRequestMatch={(netProfile) => setSelectedNetworkProfile(netProfile)}
                />
              )}
            </div>
          )}

          {/* OVERVIEW CONTENT: Pending Review Queue, Follow-ups Alert & Active Profiles Spotlight */}
          <div className="space-y-8 animate-fadeIn">
            {pendingReviewProfiles.length > 0 && (
              <div className="rounded-3xl border border-amber-300/80 bg-white/80 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm sm:text-base text-[#182848]">
                      {isRTL
                        ? `${pendingReviewProfiles.length} پروفائلز منظوری یا جائزے کی منتظر ہیں`
                        : `${pendingReviewProfiles.length} profile${pendingReviewProfiles.length === 1 ? '' : 's'} awaiting review`}
                    </h3>
                    <p className="text-xs text-[#68716D] mt-0.5">
                      {isRTL
                        ? 'تفصیلات کا جائزہ لے کر منظور یا مسترد/محدود کرنے کے لیے کلک کریں۔'
                        : 'Open each profile to inspect details and approve, decline, or activate.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('pending_review');
                    setActiveTab('profiles');
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#182848] hover:bg-[#283848] px-4 py-2.5 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>{isRTL ? 'زیرِ جائزہ پروفائلز دیکھیں' : 'Review Pending Profiles'}</span>
                  <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              </div>
            )}

            {/* Follow-ups Due Alert Box */}
            <div className="rounded-3xl border border-amber-200/80 bg-amber-50/70 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-sm sm:text-base">
                  <Clock className="w-5 h-5 text-amber-700" />
                  <span>
                    {isRTL ? 'آج کے اہم ترین فالو اپس اور رابطے:' : 'High Priority Follow-ups Due Today:'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('followups')}
                  className="text-xs font-semibold text-amber-900 hover:underline cursor-pointer"
                >
                  View all ({followUps.length})
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {dueFollowUps.length === 0 ? (
                  <div className="col-span-full p-6 text-center text-xs text-amber-900/80 bg-white/40 rounded-2xl border border-amber-200/40">
                    {isRTL
                      ? 'کوئی فوری فالو اپ زیر التواء نہیں ہے۔ تمام امور نمٹ چکے ہیں!'
                      : 'No urgent follow-ups pending today. All tasks are up to date!'}
                  </div>
                ) : (
                  dueFollowUps.map((fu) => (
                    <div key={fu.id} className="rounded-2xl border border-amber-200/40 bg-white/60 backdrop-blur-md p-4 text-xs space-y-2 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-[#182848]">{fu.personName}</span>
                        <a href={`tel:${fu.contactPhone}`} dir="ltr" className="font-mono text-xs font-semibold text-[#182848] hover:underline">
                          {fu.contactPhone}
                        </a>
                      </div>
                      <p className="text-[#252E2C] italic">"{fu.notes}"</p>
                      <div className="flex items-center justify-between pt-2 border-t border-[#E7E2D8]">
                        <span className="text-[10px] text-amber-800 font-semibold uppercase">{fu.type.replace('_', ' ')}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateFollowUpStatus(fu.id, 'completed')}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>{isRTL ? 'مکمل ہو گیا' : 'Mark Done'}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Active Profiles Spotlight */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-serif text-2xl font-bold text-[#182848]">
                  {isRTL ? 'حالیہ فعال پروفائلز' : 'Recent Active Profiles'}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('profiles')}
                  className="text-xs font-semibold text-[#182848] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>{isRTL ? 'تمام دیکھیں' : 'View all'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {nonRestrictedProfiles.length === 0 ? (
                  <div className="col-span-full p-8 text-center text-xs text-[#68716D] porcelain-card rounded-2xl">
                    {isRTL
                      ? 'کوئی فعال پروفائل نہیں ملی۔ نیا رشتہ درج کریں۔'
                      : 'No candidate profiles registered yet. Use the 7-step wizard to register candidates.'}
                  </div>
                ) : (
                  nonRestrictedProfiles.slice(0, 4).map((prof) => (
                    <ProfileCard
                      key={prof.id}
                      profile={prof}
                      language={language}
                      showInternalNotes={true}
                      partnerName={partnerNamesByProfileId[prof.databaseId || prof.id] || partnerNamesByProfileId[prof.id]}
                      onFindMatch={() => handleLaunchMatchReview(prof)}
                      onShareWhatsApp={() => setSelectedProfileForSharing({ candidate: prof })}
                      onViewDetails={() => handleOpenProfileDetails(prof)}
                    />
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* ========================================================
          2. BEST MATCH VIEW (SEARCH TAB)
         ======================================================== */}
      {activeTab === 'search' && (
        <BestMatchView
          profiles={profiles}
          recommendations={recommendations}
          language={language}
          partnerNamesByProfileId={partnerNamesByProfileId}
          onLaunchMatchReview={handleLaunchMatchReview}
          onShareWhatsApp={(prof) => setSelectedProfileForSharing({ candidate: prof })}
          onViewDetails={(prof) => handleOpenProfileDetails(prof)}
          onBackToDashboard={() => setActiveTab('overview')}
        />
      )}

      {/* ========================================================
          3. FOLLOW-UPS VIEW (FOLLOWUPS TAB)
         ======================================================== */}
      {activeTab === 'followups' && (
        <FollowUpsView
          followUps={followUps}
          profiles={profiles}
          language={language}
          onUpdateFollowUpStatus={onUpdateFollowUpStatus}
          onCreateFollowUp={onCreateFollowUp}
          onUpdateFollowUp={onUpdateFollowUp}
          onViewProfile={(prof) => handleOpenProfileDetails(prof)}
          onBackToDashboard={() => setActiveTab('overview')}
        />
      )}

      {/* ========================================================
          4. PROFILES DIRECTORY (PROFILES TAB)
         ======================================================== */}
      {activeTab === 'profiles' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E7E2D8] pb-4">
            <div>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#68716D] hover:text-[#182848] transition-colors mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{isRTL ? 'ڈیش بورڈ پر واپس جائیں' : 'Back to Dashboard'}</span>
              </button>
              <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#182848]">
                {isRTL ? 'تمام پروفائل ڈائریکٹری' : 'Bureau Profiles Directory'}
              </h1>
              <p className="text-xs sm:text-sm text-[#68716D] mt-1">
                {isRTL ? 'بیورو میں محفوظ تمام تصدیق شدہ اور زیرِ جائزہ امیدواروں کی مکمل فہرست۔' : 'Directory of all active and pending candidate profiles in the bureau database.'}
              </p>
            </div>

            <button
              type="button"
              onClick={onNavigateToWizard}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#182848] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-md hover:bg-[#283848] transition-all cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 text-[#B69A62]" />
              <span>{t.actionAddProfile}</span>
            </button>
          </div>

          {/* Search & Filter Bar (Consistent Gulistan Filter UI) */}
          <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#E7E2D8] shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-3.5 h-5 w-5 text-[#486878]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isRTL
                      ? 'نام، تعلیم، ذات، یا آئی ڈی کے ذریعے تلاش کریں...'
                      : 'Search by name, education, profession, caste, or GLS ID...'
                  }
                  className="w-full py-3 pl-11 pr-4 rounded-2xl border border-[#E7E2D8] text-sm text-[#252E2C] placeholder-[#88A8A8] focus:outline-none focus:ring-2 focus:ring-[#182848] bg-[#F7F3EA]/40"
                />
              </div>

              {/* Quick Gender Filter with Live Counts */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 shrink-0">
                {([
                  {
                    value: 'all',
                    label: isRTL ? 'تمام' : 'All',
                    count: nonRestrictedProfiles.length,
                  },
                  {
                    value: 'female',
                    label: isRTL ? 'خواتین' : 'Brides',
                    count: (statusFilter === 'restricted' ? profiles : nonRestrictedProfiles).filter((p) => p.gender === 'female').length,
                  },
                  {
                    value: 'male',
                    label: isRTL ? 'مرد' : 'Grooms',
                    count: (statusFilter === 'restricted' ? profiles : nonRestrictedProfiles).filter((p) => p.gender === 'male').length,
                  },
                ] as Array<{ value: 'all' | 'female' | 'male'; label: string; count: number }>).map((g) => {
                  const isActive = genderFilter === g.value;
                  return (
                    <button
                      key={g.value}
                      type="button"
                      onClick={() => setGenderFilter(g.value)}
                      className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-[#182848] text-white shadow-sm ring-1 ring-white/20'
                          : 'bg-[#F7F3EA] text-[#68716D] hover:text-[#182848] hover:bg-[#E7E2D8]'
                      }`}
                    >
                      <span>{g.label}</span>
                      <span
                        className={`ms-1.5 px-1.5 py-0.5 rounded-full text-[11px] ${
                          isActive ? 'bg-white/20 text-white' : 'bg-black/5 text-[#68716D]'
                        }`}
                      >
                        {g.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Status Filter Chips with Live Counts */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {([
                { value: 'all', labelEn: 'All Statuses', labelUr: 'تمام کیفیات', count: nonRestrictedProfiles.length },
                { value: 'pending_review', labelEn: 'Pending Review', labelUr: 'زیرِ جائزہ', count: pendingReviewProfiles.length },
                { value: 'approved', labelEn: 'Approved', labelUr: 'منظور شدہ', count: profiles.filter((p) => p.status === 'approved').length },
                { value: 'active', labelEn: 'Active', labelUr: 'فعال', count: profiles.filter((p) => p.status === 'active').length },
                { value: 'introduction_authorized', labelEn: 'Intro Authorized', labelUr: 'تعارف کی اجازت', count: profiles.filter((p) => p.status === 'introduction_authorized').length },
                { value: 'inactive', labelEn: 'Archive', labelUr: 'آرکائیو', count: archivedProfilesCount },
                { value: 'restricted', labelEn: 'Restricted', labelUr: 'محدود', count: restrictedProfilesCount },
              ] as Array<{ value: 'all' | ProfileStatus; labelEn: string; labelUr: string; count: number }>).map((opt) => {
                const isActive = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatusFilter(opt.value)}
                    className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#182848] text-white shadow-sm ring-1 ring-white/20'
                        : opt.value === 'pending_review' && opt.count > 0
                          ? 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'
                          : 'bg-[#F7F3EA] text-[#68716D] hover:text-[#182848] hover:bg-[#E7E2D8]'
                    }`}
                  >
                    <span>{isRTL ? opt.labelUr : opt.labelEn}</span>
                    <span
                      className={`ms-1.5 px-1.5 py-0.5 rounded-full text-[11px] ${
                        isActive ? 'bg-white/20 text-white' : 'bg-black/5 text-[#68716D]'
                      }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-t border-[#E7E2D8] pt-3">
              <span className="text-[#68716D]">
                Showing <strong className="text-[#182848]">{filteredProfiles.length}</strong> profiles
              </span>

              {(searchQuery || genderFilter !== 'all' || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setGenderFilter('all');
                    setStatusFilter('all');
                  }}
                  className="text-xs text-[#68716D] hover:text-[#182848] underline cursor-pointer"
                >
                  {t.btnResetFilters}
                </button>
              )}
            </div>
          </div>

          {/* Profile Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredProfiles.length > 0 ? (
              filteredProfiles.map((prof) => (
                <ProfileCard
                  key={prof.id}
                  profile={prof}
                  language={language}
                  showInternalNotes={true}
                  partnerName={partnerNamesByProfileId[prof.databaseId || prof.id] || partnerNamesByProfileId[prof.id]}
                  onFindMatch={() => handleLaunchMatchReview(prof)}
                  onShareWhatsApp={() => setSelectedProfileForSharing({ candidate: prof })}
                  onViewDetails={() => handleOpenProfileDetails(prof)}
                />
              ))
            ) : (
              <div className="col-span-2 py-16 text-center rounded-3xl bg-white border border-[#E7E2D8] p-8">
                <Search className="mx-auto h-12 w-12 text-[#486878] mb-3" />
                <h4 className="font-serif text-xl font-bold text-[#182848] mb-1">No Matching Profiles Found</h4>
                <p className="text-xs text-[#68716D] max-w-sm mx-auto mb-4">
                  Try broadening your search query or reset active filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setGenderFilter('all');
                  }}
                  className="rounded-full bg-[#182848] px-5 py-2 text-xs font-semibold text-white shadow-md cursor-pointer"
                >
                  Clear Filters
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          5. EXTERNAL MATCHMAKERS & FINANCIAL LEDGER (FINANCES TAB)
         ======================================================== */}
      {activeTab === 'finances' && (
        <div className="space-y-8 animate-fadeIn">
          {/* Matchmaker Directory */}
          <div className="p-6 rounded-3xl bg-white border border-[#E7E2D8] shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 border-b border-[#E7E2D8] pb-4">
              <div>
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#68716D] hover:text-[#182848] transition-colors mb-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>{isRTL ? 'ڈیش بورڈ پر واپس جائیں' : 'Back to Dashboard'}</span>
                </button>
                <h3 className="font-serif text-2xl font-bold text-[#182848]">
                  {isRTL ? 'بیرونی میچ میکرز و ایجنٹس ڈائریکٹری' : 'External Matchmaker Directory'}
                </h3>
                <p className="text-xs text-[#68716D]">
                  Network of collaborative marriage bureaus in Multan, Rawalpindi, Faisalabad, and Karachi.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onCreateMatchmaker && (
                  <button
                    type="button"
                    onClick={() => {
                      setMmError(null);
                      setIsAddMatchmakerOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full border border-[#182848] bg-white px-5 py-2.5 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] transition-all cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-[#B69A62]" />
                    <span>{isRTL ? 'نیا میچ میکر شامل کریں' : 'Add Matchmaker'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setTxError(null);
                    setIsAddTxModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-[#182848] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#283848] shadow-md border border-[#B69A62]/30 transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#B69A62]" />
                  <span>{isRTL ? 'نیا لین دین درج کریں' : 'Record New Transaction'}</span>
                </button>
              </div>
            </div>

            {matchmakers.length === 0 ? (
              <div className="mb-8 p-8 rounded-2xl border border-dashed border-[#B69A62]/50 bg-[#F7F3EA]/40 text-center space-y-3">
                <Users className="w-8 h-8 text-[#B69A62] mx-auto" />
                <p className="font-serif text-lg font-bold text-[#182848]">
                  {isRTL ? 'ابھی کوئی پارٹنر میچ میکر شامل نہیں ہے' : 'No Partner Matchmakers Registered Yet'}
                </p>
                <p className="text-xs text-[#68716D] max-w-md mx-auto">
                  {isRTL
                    ? 'مالی کھاتہ اور کمیشن ریکارڈ کرنے کے لیے پہلے اپنا پہلا پارٹنر میچ میکر شامل کریں۔'
                    : 'Add a partner marriage bureau or matchmaker first so you can record payable/receivable commissions against them.'}
                </p>
                {onCreateMatchmaker && (
                  <button
                    type="button"
                    onClick={() => {
                      setMmError(null);
                      setIsAddMatchmakerOpen(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-full bg-[#182848] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#283848] shadow-sm cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-[#B69A62]" />
                    <span>{isRTL ? 'پہلا میچ میکر شامل کریں' : 'Add First Matchmaker'}</span>
                  </button>
                )}
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
              {matchmakers.map((mm) => {
                const detailed = mm as Partial<DetailedExternalMatchmaker>;
                const activeAgr = detailed.activeAgreement;
                const feeLabel = activeAgr
                  ? activeAgr.feeType === 'percentage'
                    ? `${activeAgr.percentageRate ?? mm.commissionRatePercent}% Commission`
                    : activeAgr.feeType === 'flat_fee'
                    ? `${formatPKR(activeAgr.flatFeePKR || 0)} Flat Fee`
                    : 'Tiered Commission'
                  : `${mm.commissionRatePercent}% Commission`;

                return (
                  <div key={mm.id} className="rounded-2xl border border-[#E7E2D8] bg-[#F7F3EA]/40 p-4 text-xs space-y-2 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-sm text-[#182848] truncate">{mm.name}</span>
                        {detailed.code && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#182848]/10 text-[#182848] font-medium shrink-0">
                            {detailed.code}
                          </span>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize shrink-0 ${
                          mm.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : mm.status === 'suspended'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-gray-100 text-gray-700'
                        }`}
                      >
                        {mm.status}
                      </span>
                    </div>
                    <p className="text-[#68716D]">{mm.agencyName} • {mm.city}</p>
                    <p className="font-mono text-[11px] text-[#182848]" dir="ltr">{mm.phone}</p>

                    {/* Active Agreement Terms */}
                    <div className="rounded-lg bg-white/70 p-2 border border-[#E7E2D8]/60 space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[#182848]">{feeLabel}</span>
                        {activeAgr?.agreementCode && (
                          <span className="text-[10px] font-mono text-[#68716D]">
                            {activeAgr.agreementCode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[#68716D]">
                        <span>{mm.profilesReferredCount} referred</span>
                        <span>{mm.successfulMatchesCount} matches</span>
                      </div>
                    </div>

                    {onUpdateMatchmakerStatus && (
                      <div className="flex items-center gap-1 pt-1">
                        {(['active', 'inactive', 'suspended'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onUpdateMatchmakerStatus(mm.id, st)}
                            className={`flex-1 py-1 rounded-lg text-[10px] font-semibold capitalize cursor-pointer transition-colors ${
                              mm.status === st
                                ? 'bg-[#182848] text-white'
                                : 'bg-white border border-[#E7E2D8] text-[#68716D] hover:text-[#182848]'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="pt-2 border-t border-[#E7E2D8] flex items-center justify-between">
                      <span className="text-[#68716D]">Balance:</span>
                      <span className={`font-bold ${mm.outstandingBalancePKR > 0 ? 'text-emerald-800' : mm.outstandingBalancePKR < 0 ? 'text-amber-800' : 'text-[#68716D]'}`}>
                        {mm.outstandingBalancePKR > 0
                          ? `Receivable: ${formatPKR(mm.outstandingBalancePKR)}`
                          : mm.outstandingBalancePKR < 0
                          ? `Payable: ${formatPKR(Math.abs(mm.outstandingBalancePKR))}`
                          : 'Settled'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            {/* Transaction Ledger Table */}
            <h4 className="font-serif text-lg font-bold text-[#182848] mb-3">
              {isRTL ? 'حالیہ مالیاتی کھاتہ جات (لیجر):' : 'Financial Ledger Activity History:'}
            </h4>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-[#E7E2D8] bg-[#F7F3EA] text-[#182848]">
                    <th className="p-3 text-start">Date</th>
                    <th className="p-3 text-start">Matchmaker</th>
                    <th className="p-3 text-start">Type</th>
                    <th className="p-3 text-start">Amount (PKR)</th>
                    <th className="p-3 text-start">Description</th>
                    <th className="p-3 text-start">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2D8]">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-[#68716D]">
                        {isRTL ? 'کوئی مالیاتی لین دین درج نہیں ہے۔' : 'No financial transactions recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#F7F3EA]/40">
                        <td className="p-3 font-mono text-[#68716D]">{tx.date}</td>
                        <td className="p-3 font-semibold text-[#182848]">{tx.matchmakerName}</td>
                        <td className="p-3 uppercase font-medium">{tx.type}</td>
                        <td className="p-3 font-bold text-[#182848]">{formatPKR(tx.amount)}</td>
                        <td className="p-3 text-[#68716D] max-w-xs">{tx.description}</td>
                        <td className="p-3">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                              tx.status === 'settled' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {tx.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Controlled WhatsApp Sharing Modal */}
      {selectedProfileForSharing && (
        <ControlledSharingModal
          isOpen={true}
          candidate={selectedProfileForSharing.candidate}
          recipientProfile={selectedProfileForSharing.recipientProfile}
          matchCaseId={selectedProfileForSharing.matchCaseId}
          language={language}
          onClose={() => setSelectedProfileForSharing(null)}
        />
      )}

      {/* Full Profile Detail Modal */}
      {selectedProfileForDetails && (
        <ProfileDetailModal
          isOpen={true}
          profile={selectedProfileForDetails}
          language={language}
          onClose={() => setSelectedProfileForDetails(null)}
          onFindMatch={(prof) => handleLaunchMatchReview(prof)}
          onShareWhatsApp={(prof) => setSelectedProfileForSharing({ candidate: prof })}
          showInternalNotes={true}
          onToggleIncomeDisclosure={async (prof, nextDisclosed) => {
            const session = getCurrentSession();
            const updated = await profileRepository.updateProfileDetails(
              prof.databaseId || prof.id,
              { monthlyIncomeDisclosed: nextDisclosed },
              session
            );
            setSelectedProfileForDetails((prev) =>
              prev ? { ...prev, monthlyIncomeDisclosed: updated.monthlyIncomeDisclosed } : prev
            );
          }}
          onUpdateStatus={
            onUpdateProfileStatus
              ? async (prof, nextStatus) => {
                  await onUpdateProfileStatus(prof.id, nextStatus);
                }
              : undefined
          }
          onArchiveProfile={
            selectedProfileForDetails.source === 'walk_in' ||
            selectedProfileForDetails.source === 'phone_referral'
              ? async (prof) => {
                  const client = getSupabaseClient();
                  if (!client) return;
                  const { error } = await client.rpc('archive_profile_secure', {
                    p_profile_id: prof.databaseId || prof.id,
                  });
                  if (error) {
                    alert(error.message);
                    return;
                  }
                  window.location.reload();
                }
              : undefined
          }
          onDeleteProfile={
            selectedProfileForDetails.source === 'walk_in' ||
            selectedProfileForDetails.source === 'phone_referral'
              ? async (prof) => {
                  const client = getSupabaseClient();
                  if (!client) return;
                  const { error } = await client.rpc('delete_profile_secure', {
                    p_profile_id: prof.databaseId || prof.id,
                  });
                  if (error) {
                    alert(error.message);
                    return;
                  }
                  window.location.reload();
                }
              : undefined
          }
        />
      )}

      {/* Add Matchmaker Modal (Portaled above header stacking context) */}
      {isAddMatchmakerOpen && typeof document !== 'undefined' && document.body &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            role="dialog"
            aria-modal="true"
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <div className="w-full max-w-md max-h-[calc(100dvh-2rem)] flex flex-col rounded-3xl bg-[#FFFEFA] shadow-2xl border border-[#B69A62]/40 text-xs overflow-hidden">
              <div className="shrink-0 px-6 py-4 border-b border-[#E7E2D8]">
                <h3 className="font-serif text-xl font-bold text-[#182848]">
                  {isRTL ? 'نیا پارٹنر میچ میکر شامل کریں' : 'Add Partner Matchmaker'}
                </h3>
              </div>
              <form onSubmit={handleCreateMatchmaker} className="p-6 space-y-3 overflow-y-auto">
                {mmError && (
                  <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                    {mmError}
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'رابطہ شخص کا نام *' : 'Contact Person Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={mmName}
                    onChange={(e) => setMmName(e.target.value)}
                    placeholder="e.g. Tariq Mahmood"
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'بیورو / ایجنسی کا نام *' : 'Bureau / Agency Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={mmAgency}
                    onChange={(e) => setMmAgency(e.target.value)}
                    placeholder="e.g. Multan Nikah Desk"
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#182848] mb-1">
                      {isRTL ? 'شہر *' : 'City *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={mmCity}
                      onChange={(e) => setMmCity(e.target.value)}
                      placeholder="e.g. Multan"
                      className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#182848] mb-1">
                      {isRTL ? 'فون نمبر *' : 'Phone *'}
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      required
                      value={mmPhone}
                      onChange={(e) => {
                        let cleaned = e.target.value.replace(/[^0-9+ ]/g, '');
                        const hasPlus = cleaned.startsWith('+');
                        cleaned = cleaned.replace(/\+/g, '');
                        if (hasPlus) cleaned = `+${cleaned}`;
                        const sp = cleaned.indexOf(' ');
                        if (sp !== -1) cleaned = cleaned.slice(0, sp + 1) + cleaned.slice(sp + 1).replace(/ /g, '');
                        setMmPhone(cleaned);
                      }}
                      placeholder="+92 3001234567"
                      className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'ای میل (اختیاری)' : 'Email (Optional)'}
                  </label>
                  <input
                    type="email"
                    value={mmEmail}
                    onChange={(e) => setMmEmail(e.target.value)}
                    placeholder="partner@example.com"
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#182848] mb-1">
                      {isRTL ? 'کمیشن ماڈل' : 'Commission Model'}
                    </label>
                    <select
                      value={mmCommissionModel}
                      onChange={(e) => setMmCommissionModel(e.target.value as 'percentage' | 'flat_fee')}
                      className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                    >
                      <option value="percentage">{isRTL ? 'فیصد (%)' : 'Percentage (%)'}</option>
                      <option value="flat_fee">{isRTL ? 'مقررہ فیس (PKR)' : 'Flat Fee (PKR)'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#182848] mb-1">
                      {mmCommissionModel === 'percentage'
                        ? isRTL ? 'کمیشن (%)' : 'Commission (%)'
                        : isRTL ? 'فیس (PKR)' : 'Flat Fee (PKR)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={mmCommissionModel === 'percentage' ? 100 : undefined}
                      value={mmCommissionValue}
                      onChange={(e) => setMmCommissionValue(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-3">
                  <button
                    type="button"
                    disabled={isSavingMm}
                    onClick={() => setIsAddMatchmakerOpen(false)}
                    className="min-h-[40px] rounded-xl border border-[#E7E2D8] px-4 py-2 font-medium cursor-pointer"
                  >
                    {t.btnCancel}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingMm}
                    className="min-h-[40px] rounded-xl bg-[#182848] hover:bg-[#283848] px-5 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
                  >
                    {isSavingMm
                      ? isRTL ? 'محفوظ ہو رہا ہے...' : 'Saving...'
                      : isRTL ? 'محفوظ کریں' : 'Save Matchmaker'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Add Transaction Modal (Portaled above header stacking context) */}
      {isAddTxModalOpen && typeof document !== 'undefined' && document.body &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            role="dialog"
            aria-modal="true"
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <div className="w-full max-w-md rounded-3xl bg-[#FFFEFA] p-6 shadow-2xl border border-[#B69A62]/40 text-xs">
              <h3 className="font-serif text-xl font-bold text-[#182848] mb-4">
                {isRTL ? 'مالی اندراج درج کریں' : 'Record Financial Entry'}
              </h3>
              <form onSubmit={handleCreateTransaction} className="space-y-4">
                {txError && (
                  <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                    {txError}
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'میچ میکر' : 'Matchmaker'}
                  </label>
                  {matchmakers.length === 0 ? (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-2">
                      <p>
                        {isRTL
                          ? 'پہلے ایک پارٹنر میچ میکر شامل کریں۔'
                          : 'No partner matchmakers found yet. Add one first.'}
                      </p>
                      {onCreateMatchmaker && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddTxModalOpen(false);
                            setMmError(null);
                            setIsAddMatchmakerOpen(true);
                          }}
                          className="rounded-lg bg-[#182848] text-white px-3 py-1.5 text-[11px] font-semibold cursor-pointer"
                        >
                          {isRTL ? 'نیا میچ میکر شامل کریں' : 'Add Matchmaker'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <select
                      value={newTxMatchmakerId}
                      onChange={(e) => setNewTxMatchmakerId(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#E7E2D8] bg-white"
                    >
                      {matchmakers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.city})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'لین دین کی قسم' : 'Transaction Type'}
                  </label>
                  <select
                    value={newTxType}
                    onChange={(e) => setNewTxType(e.target.value as 'payable' | 'receivable')}
                    className="w-full p-2.5 rounded-xl border border-[#E7E2D8] bg-white"
                  >
                    <option value="payable">{isRTL ? 'واجب الادا (ہم نے دینا ہے)' : 'Payable (We owe matchmaker)'}</option>
                    <option value="receivable">{isRTL ? 'وصول طلب (انہوں نے دینا ہے)' : 'Receivable (Matchmaker owes us)'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'رقم (PKR)' : 'Amount (PKR)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={newTxAmount}
                    onChange={(e) => setNewTxAmount(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'تفصیل' : 'Description'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newTxDesc}
                    onChange={(e) => setNewTxDesc(e.target.value)}
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setIsAddTxModalOpen(false)}
                    className="min-h-[40px] rounded-xl border border-[#E7E2D8] px-4 py-2 font-medium cursor-pointer"
                  >
                    {t.btnCancel}
                  </button>
                  <button
                    type="submit"
                    disabled={matchmakers.length === 0}
                    className="min-h-[40px] rounded-xl bg-[#182848] px-5 py-2 font-semibold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isRTL ? 'محفوظ کریں' : 'Save Transaction'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Mobile Bottom Navigation Bar (Android phone ergonomics for Nadeem per Section 5.2) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFEFA]/95 backdrop-blur-md border-t border-[#E7E2D8] py-2 px-3 flex items-center justify-around shadow-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
            activeTab === 'overview' ? 'bg-[#182848] text-white font-semibold' : 'text-[#68716D]'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[10px]">{isRTL ? 'ہوم' : 'Home'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('profiles')}
          className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
            activeTab === 'profiles' ? 'bg-[#182848] text-white font-semibold' : 'text-[#68716D]'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px]">{isRTL ? 'پروفائلز' : 'Profiles'}</span>
        </button>

        <button
          type="button"
          onClick={onNavigateToWizard}
          aria-label={t.actionAddProfile}
          className="flex flex-col items-center -mt-5 bg-[#182848] text-white rounded-full p-3 shadow-lg border-2 border-[#F7F3EA] cursor-pointer"
        >
          <UserPlus className="w-5 h-5 text-[#B69A62]" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('search')}
          className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
            activeTab === 'search' ? 'bg-[#182848] text-white font-semibold' : 'text-[#68716D]'
          }`}
        >
          <Search className="w-5 h-5" />
          <span className="text-[10px]">{isRTL ? 'تلاش' : 'Search'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('followups')}
          className={`flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
            activeTab === 'followups' ? 'bg-[#182848] text-white font-semibold' : 'text-[#68716D]'
          }`}
        >
          <Clock className="w-5 h-5" />
          <span className="text-[10px]">{isRTL ? 'فالو اپ' : 'Follow'}</span>
        </button>
      </div>
    </div>
  );
};
