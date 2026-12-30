import React, { useState, useEffect, useMemo } from 'react';
import { 
  Role, 
  Language, 
  ProfileRecord, 
  MatchRecommendation, 
  FollowUpItem, 
  ExternalMatchmaker, 
  FinancialTransaction, 
  AuditLogItem 
} from './types';
import { INITIAL_RECOMMENDATIONS } from './data/mockData';
import { 
  useProfiles, 
  useFinance, 
  useCRM, 
  useMatchmakers, 
  useAuditLogs 
} from './hooks';
import { useDialogHistory } from './hooks/useDialogHistory';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { LandingPage } from './features/public/LandingPage';
import { OurApproach, HowItWorksPage, PrivacyPolicyPage, ContactPage } from './features/public/PublicPages';
import { NadeemDashboard } from './features/matchmaker/NadeemDashboard';
import { ProfileWizard } from './features/matchmaker/ProfileWizard';
import { CustomerPortal } from './features/customer/CustomerPortal';
import { ExternalPartnerDashboard } from './components/partner/ExternalPartnerDashboard';
import { getSupabaseClient } from './lib/supabaseClient';
import { AdminPortal } from './features/admin/AdminPortal';
import { SecurePhotoViewer } from './features/redemption/SecurePhotoViewer';
import { ScrollAnimationBackground } from './components/ui/ScrollAnimationBackground';
import { getClientConfig } from './lib/config';
import { matchRepository, photoRepository } from './lib/repositories';
import { 
  AuthSession, 
  getCurrentSession, 
  subscribeToAuthChanges, 
  canAccessRole, 
  signOut,
  updateUserPreferredLanguage,
  initAuth
} from './lib/auth';
import { validateProfileInput, canTransitionStatus, enrichPropertyDetails } from './lib/profiles';
import { AuthModal } from './components/auth/AuthModal';
import { translations } from './i18n/translations';
import { 
  LANGUAGE_CHANGE_EVENT,
  resolveInitialLanguage, 
  persistLanguagePreference, 
  applyDocumentLanguage 
} from './lib/language';

export default function App() {
  const [session, setSession] = useState<AuthSession>(getCurrentSession());
  const [language, setLanguage] = useState<Language>(() => 
    resolveInitialLanguage(getCurrentSession().user?.preferredLanguage)
  );

  // Initialize activeNav and currentRole from URL hash or localStorage for refresh persistence
  const getInitialRoute = () => {
    if (typeof window !== 'undefined') {
      const hashNav = window.location.hash.replace(/^#\/?/, '').trim();
      const storedNav = window.localStorage?.getItem('gulistan_active_nav');
      const candidateNav = hashNav || storedNav || 'home';
      const storedRole = (window.localStorage?.getItem('gulistan_active_role') as Role) || 'public';
      return { candidateNav, storedRole };
    }
    return { candidateNav: 'home', storedRole: 'public' as Role };
  };

  const initialRoute = getInitialRoute();
  const [currentRole, setCurrentRole] = useState<Role>(() => {
    if (initialRoute.storedRole !== 'public' && canAccessRole(session, initialRoute.storedRole)) {
      return initialRoute.storedRole;
    }
    return 'public';
  });
  const [activeNav, setActiveNav] = useState<string>(() => initialRoute.candidateNav);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isExternalPartner, setIsExternalPartner] = useState(false);

  // Detect active external partner link when signed in under non-staff role
  useEffect(() => {
    let active = true;
    const isDemoMode = getClientConfig().mode === 'demo';
    const checkPartner = async () => {
      if (!session?.isAuthenticated || session.role !== 'customer' || isDemoMode) {
        if (active) setIsExternalPartner(false);
        return;
      }
      const client = getSupabaseClient();
      if (!client) {
        if (active) setIsExternalPartner(false);
        return;
      }
      try {
        const { data } = await client.rpc('auth_is_active_external_partner');
        if (active) setIsExternalPartner(Boolean(data));
      } catch {
        if (active) setIsExternalPartner(false);
      }
    };
    void checkPartner();
    return () => {
      active = false;
    };
  }, [session?.isAuthenticated, session?.user?.id, session?.role]);
  const [securePhotoParams, setSecurePhotoParams] = useState<{ token: string; scope?: string } | null>(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const isPath = window.location.pathname.includes('/secure-photo');
      const token = searchParams.get('token');
      const scope = searchParams.get('scope') || undefined;
      if (token && (isPath || searchParams.has('scope'))) {
        return { token, scope };
      }
    }
    return null;
  });

  // Application Data States: Typed service hooks consume repositories (CFG-05)
  const isDemo = getClientConfig().mode === 'demo';
  const {
    profiles,
    loading: profilesLoading,
    error: profilesError,
    createProfile,
    updateStatus: updateProfileStatusRepo,
  } = useProfiles(session);

  const {
    followUps,
    createFollowUp: createFollowUpRepo,
    updateFollowUp: updateFollowUpRepo,
    completeFollowUp: completeFollowUpRepo,
  } = useCRM(session);

  const {
    transactions,
    recordTransaction: recordTransactionRepo,
  } = useFinance(session);

  const {
    matchmakers,
    createMatchmaker: createMatchmakerRepo,
    updateStatus: updateMatchmakerStatusRepo,
    createAgreement: createMatchmakerAgreementRepo,
  } = useMatchmakers(session);

  const {
    auditLogs,
    recordAuditLog,
  } = useAuditLogs(session);

  // Resolve explicit customer profile ownership per P0-15, P1-15, and GMB-SEC-01 (zero profiles[0] fallback)
  const customerProfile = useMemo(() => {
    if (!session?.isAuthenticated || !session.user?.id || !profiles || profiles.length === 0) {
      return null;
    }
    const owned = profiles.find(
      (p) =>
        (p.accountId && p.accountId === session.user?.id) ||
        (p.createdBy && p.createdBy === session.user?.id) ||
        (p.databaseId && p.databaseId === session.user?.id) ||
        (p.id && p.id === session.user?.id) ||
        (p.contactEmail && session.user?.email && p.contactEmail.toLowerCase() === session.user.email.toLowerCase())
    );
    return owned || null;
  }, [profiles, session]);

  const [recommendations, setRecommendations] = useState<MatchRecommendation[]>([]);

  // Load authorized recommendations strictly per role & recipient ownership (GMB-SEC-01)
  useEffect(() => {
    let isCancelled = false;
    async function loadCustomerRecommendations() {
      if (!session?.isAuthenticated || !session.user) {
        setRecommendations([]);
        return;
      }

      if (canAccessRole(session, 'nadeem')) {
        if (!isCancelled) {
          setRecommendations(isDemo ? INITIAL_RECOMMENDATIONS : []);
        }
        return;
      }

      if (!customerProfile) {
        if (!isCancelled) setRecommendations([]);
        return;
      }

      try {
        const targetId = customerProfile.databaseId || customerProfile.id;
        const recs = await matchRepository.getApprovedRecommendationsForCustomer(targetId, session);
        if (!isCancelled) {
          setRecommendations(recs);
        }
      } catch (err) {
        console.error('[Gulistan] Failed to load customer recommendations:', err);
        if (!isCancelled) {
          setRecommendations([]);
        }
      }
    }
    loadCustomerRecommendations();
    return () => {
      isCancelled = true;
    };
  }, [customerProfile?.id, customerProfile?.databaseId, session, isDemo]);

  // Validate public backend configuration boundary and initialize auth lifecycle at startup
  useEffect(() => {
    getClientConfig();
    initAuth().catch((err) => {
      console.error('[Gulistan] Failed to initialize authentication lifecycle:', err);
    });
  }, []);

  // Listen to authentication session changes and fail closed if session becomes invalid
  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges((newSession) => {
      setSession(newSession);
      if (newSession.isAuthenticated && newSession.role !== 'public') {
        if (currentRole === 'public' || !canAccessRole(newSession, currentRole)) {
          setCurrentRole(newSession.role);
          setActiveNav('dashboard');
        }
      } else if (currentRole !== 'public' && !canAccessRole(newSession, currentRole)) {
        setCurrentRole('public');
        setActiveNav('home');
      }
    });
    return unsubscribe;
  }, [currentRole]);

  // Synchronize document direction and font attributes with persistent language
  useEffect(() => {
    applyDocumentLanguage(language);
  }, [language]);

  // Synchronize language state reactively when updated by any component or window event
  useEffect(() => {
    const handleLanguageChanged = (e: Event) => {
      const customEvent = e as CustomEvent<Language>;
      if (customEvent.detail && (customEvent.detail === 'en' || customEvent.detail === 'ur')) {
        setLanguage(customEvent.detail);
      }
    };
    window.addEventListener(LANGUAGE_CHANGE_EVENT, handleLanguageChanged);
    return () => window.removeEventListener(LANGUAGE_CHANGE_EVENT, handleLanguageChanged);
  }, []);

  // Sync activeNav with browser Back / Forward navigation (hashchange + popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncFromUrlHash = () => {
      const hashNav = window.location.hash.replace(/^#\/?/, '').trim();
      const fallbackNav = session.isAuthenticated && currentRole !== 'public' ? 'dashboard' : 'home';
      const targetNav = hashNav || fallbackNav;

      setActiveNav((prev) => {
        if (prev === targetNav) return prev;
        window.localStorage?.setItem('gulistan_active_nav', targetNav);
        return targetNav;
      });
    };

    window.addEventListener('hashchange', syncFromUrlHash);
    window.addEventListener('popstate', syncFromUrlHash);
    return () => {
      window.removeEventListener('hashchange', syncFromUrlHash);
      window.removeEventListener('popstate', syncFromUrlHash);
    };
  }, [session.isAuthenticated, currentRole]);

  // Browser Back closes the Auth modal before navigating away
  useDialogHistory(isAuthModalOpen, 'auth-modal', () => setIsAuthModalOpen(false));

  const handleNavigate = (sec: string) => {
    if (sec === 'login') {
      setIsAuthModalOpen(true);
      return;
    }
    setActiveNav(sec);
    if (typeof window !== 'undefined') {
      const targetHash = `#${sec}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = sec;
      }
      window.localStorage?.setItem('gulistan_active_nav', sec);
      window.localStorage?.setItem('gulistan_active_role', currentRole);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Gated role selection with fail-closed access control and permanent language preference retention
  const handleSelectRole = (role: Role) => {
    if (role !== 'public') {
      if (!canAccessRole(session, role)) {
        const t = translations[language];
        alert(t.unauthorizedAccess);
        setIsAuthModalOpen(true);
        return;
      }
    }
    setCurrentRole(role);
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem('gulistan_active_role', role);
    }
    // Retain and reinforce permanent language preference across all profile changes
    persistLanguagePreference(language);
    if (session && session.isAuthenticated && session.user) {
      updateUserPreferredLanguage(language);
    }
    const targetNav = role === 'public' ? 'home' : 'dashboard';
    handleNavigate(targetNav);
  };

  const handleSignOut = async () => {
    await signOut();
    setCurrentRole('public');
    handleNavigate('home');
  };

  const handleAuthSuccess = (role: Role) => {
    setCurrentRole(role);
    if (typeof window !== 'undefined') {
      window.localStorage?.setItem('gulistan_active_role', role);
    }
    // Retain and reinforce permanent language preference for authenticated session
    persistLanguagePreference(language);
    updateUserPreferredLanguage(language);
    handleNavigate('dashboard');
  };

  const handleToggleLanguage = (newLang: Language) => {
    setLanguage(newLang);
    persistLanguagePreference(newLang);
    updateUserPreferredLanguage(newLang);
  };

  const handleSaveProfile = async (newProfile: ProfileRecord, photoFiles?: File[]) => {
    // Validate domain invariants before persisting
    const validation = validateProfileInput(newProfile);
    if (!validation.valid) {
      alert(language === 'ur' ? validation.errors[0].messageUrdu : validation.errors[0].messageEn);
      return;
    }

    const enrichedProfile = newProfile.property ? {
      ...newProfile,
      property: enrichPropertyDetails(newProfile.property),
    } : newProfile;

    try {
      const created = await createProfile(enrichedProfile);
      const persistedRef = created.referenceCode || created.id;

      if (photoFiles && photoFiles.length > 0 && enrichedProfile.photoPermissionGranted) {
        for (const photoFile of photoFiles) {
          const uploadRes = await photoRepository.upload(
            created.id,
            { name: photoFile.name, size: photoFile.size, type: photoFile.type, data: photoFile },
            true,
            session
          );
          if (!uploadRes.success) {
            console.warn('[Gulistan] Photo upload skipped/failed after profile save:', uploadRes.error);
          }
        }
      }
      await recordAuditLog({
        actor: session.user?.email || session.user?.id || '',
        role: session.role,
        action: 'NEW_PROFILE_SAVED',
        targetId: persistedRef,
        details: `Registered profile ${persistedRef} (${newProfile.siblings.length} sibling records).`,
      });

      if (currentRole === 'nadeem') {
        handleNavigate('profiles');
      } else {
        handleNavigate('dashboard');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      alert(
        language === 'ur'
          ? `پروفائل ${persistedRef} کامیابی کے ساتھ محفوظ ہو گیا ہے!`
          : `Profile ${persistedRef} successfully registered!`
      );
    } catch (err: any) {
      console.error('[Gulistan] Failed to save profile:', err);
      alert(language === 'ur' ? 'پروفائل محفوظ کرنے میں خرابی پیش آئی۔' : `Failed to save profile: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleUpdateFollowUpStatus = async (
    id: string,
    status: 'pending' | 'completed',
    completionNotes?: string
  ) => {
    if (!canAccessRole(session, 'nadeem')) return;
    try {
      if (status === 'completed') {
        await completeFollowUpRepo(
          id,
          completionNotes || 'Marked completed from Lead Matchmaker desk.'
        );
      } else {
        await updateFollowUpRepo(id, { status });
      }
    } catch (err: any) {
      console.error('[Gulistan] Failed to update follow-up status:', err);
      alert(
        language === 'ur'
          ? 'فالو اپ کی کیفیت تبدیل کرنے میں خرابی پیش آئی۔'
          : `Failed to update follow-up status: ${err?.message || 'Unknown error'}`
      );
    }
  };

  const handleCreateFollowUp = async (itemData: Partial<FollowUpItem>) => {
    if (!canAccessRole(session, 'nadeem')) return;
    await createFollowUpRepo(itemData);
  };

  const handleUpdateFollowUp = async (id: string, patch: Partial<FollowUpItem>) => {
    if (!canAccessRole(session, 'nadeem')) return;
    await updateFollowUpRepo(id, patch);
  };

  const handleAddTransaction = async (newTx: FinancialTransaction) => {
    // Never manufacture staff identity in the client. Protected finance
    // operations must wait for a real authenticated staff session.
    if (!canAccessRole(session, 'nadeem')) return;
    try {
      const recorded = await recordTransactionRepo(newTx);
      await recordAuditLog({
        actor: session.user?.email || session.user?.id || '',
        role: session.role,
        action: 'FINANCIAL_TRANSACTION_RECORDED',
        targetId: recorded.id,
        details: `Recorded ${recorded.type} of ₨ ${recorded.amount.toLocaleString()} for ${recorded.matchmakerName}.`,
      });
    } catch (err: any) {
      console.error('[Gulistan] Failed to record transaction:', err);
    }
  };

  const handleUpdateProfileStatus = async (id: string, newStatus: any) => {
    const target = profiles.find((p) => p.id === id);
    if (!target) return;

    // Enforce state machine transition rules and actor permissions
    const transitionCheck = canTransitionStatus(target.status, newStatus, currentRole);
    if (!transitionCheck.allowed) {
      alert(language === 'ur' ? transitionCheck.reasonUrdu : transitionCheck.reasonEn);
      return;
    }

    try {
      await updateProfileStatusRepo(id, newStatus);
      await recordAuditLog({
        actor: session.user?.email || session.user?.id || '',
        role: session.role,
        action: 'STATUS_UPDATED',
        targetId: id,
        details: `Profile status transitioned from ${target.status} to ${newStatus}.`,
      });
    } catch (err: any) {
      console.error('[Gulistan] Failed to update profile status:', err);
      alert(language === 'ur' ? 'اسٹیٹس تبدیل کرنے میں خرابی پیش آئی۔' : `Failed to update status: ${err?.message || 'Unknown error'}`);
    }
  };

  if (securePhotoParams) {
    return (
      <SecurePhotoViewer
        token={securePhotoParams.token}
        scope={securePhotoParams.scope}
        language={language}
        onClose={() => {
          setSecurePhotoParams(null);
          if (typeof window !== 'undefined' && window.history) {
            window.history.replaceState({}, '', window.location.pathname.replace(/\/secure-photo.*/, '/') || '/');
          }
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col text-[#252E2C] relative selection:bg-[#182848] selection:text-[#F7F3EA]">
      {/* High-Quality Scroll-based Background Video Animation */}
      <ScrollAnimationBackground />

      {/* Universal Top Navigation with Persona Switcher & Language Controls */}
      <Navbar
        currentRole={currentRole}
        onSelectRole={handleSelectRole}
        language={language}
        onToggleLanguage={handleToggleLanguage}
        activeNav={activeNav}
        onNavigate={handleNavigate}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        isAuthenticated={session.isAuthenticated}
        userEmail={session.user?.email}
        onSignOut={handleSignOut}
      />

      {/* Main Routed Content Area with top clearance for floating capsule navigation */}
      <main className="flex-1 relative z-10 pt-32 sm:pt-36">
        {/* PUBLIC EXPERIENCE */}
        {currentRole === 'public' && (
          <>
            {activeNav === 'home' && (
              <LandingPage
                language={language}
                onNavigate={handleNavigate}
                onSelectRole={handleSelectRole}
              />
            )}
            {activeNav === 'approach' && (
              <OurApproach
                language={language}
                onNavigate={handleNavigate}
                onSelectRole={handleSelectRole}
              />
            )}
            {activeNav === 'how-it-works' && (
              <HowItWorksPage
                language={language}
                onNavigate={handleNavigate}
                onSelectRole={handleSelectRole}
              />
            )}
            {activeNav === 'privacy' && (
              <PrivacyPolicyPage
                language={language}
                onNavigate={handleNavigate}
                onSelectRole={handleSelectRole}
              />
            )}
            {activeNav === 'contact' && (
              <ContactPage
                language={language}
                onNavigate={handleNavigate}
                onSelectRole={handleSelectRole}
              />
            )}
            {activeNav === 'register' && (
              <ProfileWizard
                language={language}
                session={session}
                onSaveProfile={handleSaveProfile}
                onCancel={() => handleNavigate('home')}
              />
            )}
            {activeNav === 'login' && (
              <div className="max-w-md mx-auto my-16 p-8 porcelain-card rounded-3xl text-center space-y-4">
                <h3 className="font-serif text-2xl font-bold text-[#182848]">
                  {language === 'ur' ? 'محفوظ اکاؤنٹ لاگ ان' : 'Secure Account Sign In'}
                </h3>
                <p className="text-xs text-[#68716D]">
                  {language === 'ur'
                    ? 'بیورو کے محفوظ پورٹل تک رسائی کے لیے اپنے تصدیق شدہ اکاؤنٹ سے لاگ ان کریں۔'
                    : 'Sign in with your verified credentials to access your designated bureau workspace.'}
                </p>
                <div className="pt-2">
                  <button
                    onClick={() => setIsAuthModalOpen(true)}
                    className="w-full py-3 px-4 rounded-xl bg-[#182848] text-white text-sm font-semibold hover:bg-[#283848] transition-colors shadow-md cursor-pointer"
                  >
                    {language === 'ur' ? 'لاگ ان ونڈو کھولیں' : 'Open Sign In Dialog'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Data Loading / Error Banners */}
        {profilesError && currentRole !== 'public' && (
          <div className="max-w-5xl mx-auto mb-6 px-4">
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between">
              <span>{profilesError}</span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="underline font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* NADEEM'S MATCHMAKER WORKSPACE */}
        {currentRole === 'nadeem' && (
          <>
            {isExternalPartner ? (
              <ExternalPartnerDashboard
                session={session}
                language={language}
                openAddProfile={activeNav === 'create-profile'}
                onCloseAddProfile={() => handleNavigate('dashboard')}
              />
            ) : activeNav === 'create-profile' ? (
              <ProfileWizard
                language={language}
                session={session}
                onSaveProfile={handleSaveProfile}
                onCancel={() => handleNavigate('dashboard')}
              />
            ) : (
              <NadeemDashboard
                profiles={profiles}
                recommendations={recommendations}
                followUps={followUps}
                matchmakers={matchmakers}
                transactions={transactions}
                language={language}
                activeTab={
                  activeNav === 'profiles'
                    ? 'profiles'
                    : activeNav === 'search'
                    ? 'search'
                    : activeNav === 'followups'
                    ? 'followups'
                    : activeNav === 'finances'
                    ? 'finances'
                    : 'overview'
                }
                onTabChange={(tab) => {
                  handleNavigate(tab === 'overview' ? 'dashboard' : tab);
                }}
                onNavigateToWizard={() => {
                  handleNavigate('create-profile');
                }}
                onUpdateFollowUpStatus={handleUpdateFollowUpStatus}
                onCreateFollowUp={handleCreateFollowUp}
                onUpdateFollowUp={handleUpdateFollowUp}
                onAddTransaction={handleAddTransaction}
                onUpdateProfileStatus={handleUpdateProfileStatus}
                onCreateMatchmaker={async (data) => {
                  if (!canAccessRole(session, 'nadeem')) throw new Error('UNAUTHORIZED');
                  return createMatchmakerRepo(data);
                }}
                onUpdateMatchmakerStatus={async (id, status) => {
                  if (!canAccessRole(session, 'nadeem')) throw new Error('UNAUTHORIZED');
                  await updateMatchmakerStatusRepo(id, status);
                }}
                onCreateMatchmakerAgreement={async (matchmakerId, agreement) => {
                  if (!canAccessRole(session, 'nadeem')) throw new Error('UNAUTHORIZED');
                  await createMatchmakerAgreementRepo(matchmakerId, agreement);
                }}
              />
            )}
          </>
        )}

        {/* CUSTOMER / PROFILER PORTAL */}
        {currentRole === 'customer' && (
          <>
            {isExternalPartner ? (
              <ExternalPartnerDashboard
                session={session}
                language={language}
                openAddProfile={activeNav === 'create-profile'}
                onCloseAddProfile={() => handleNavigate('dashboard')}
              />
            ) : activeNav === 'create-profile' ? (
              <ProfileWizard
                language={language}
                session={session}
                onSaveProfile={handleSaveProfile}
                onCancel={() => handleNavigate('dashboard')}
              />
            ) : (
              <CustomerPortal
                currentProfile={customerProfile}
                recommendations={recommendations}
                candidateProfiles={[]}
                language={language}
                session={session}
                activeTab={
                  activeNav === 'preferences'
                    ? 'preferences'
                    : activeNav === 'privacy-center' || activeNav === 'privacy'
                    ? 'privacy'
                    : activeNav === 'my-profile'
                    ? 'my-profile'
                    : 'recommendations'
                }
                onTabChange={(tab) => {
                  if (tab === 'privacy') handleNavigate('privacy-center');
                  else if (tab === 'recommendations') handleNavigate('dashboard');
                  else handleNavigate(tab);
                }}
              />
            )}
          </>
        )}

        {/* SYSTEM ADMINISTRATOR PORTAL */}
        {currentRole === 'admin' && (
          <AdminPortal
            profiles={profiles}
            auditLogs={auditLogs}
            matchmakers={matchmakers}
            transactions={transactions}
            session={session}
            activeTab={
              activeNav === 'profiles-audit'
                ? 'profiles'
                : activeNav === 'audit-logs'
                ? 'audit'
                : activeNav === 'system-settings'
                ? 'settings'
                : activeNav === 'users'
                ? 'users'
                : 'dashboard'
            }
            onTabChange={(tab) => {
              if (tab === 'profiles') handleNavigate('profiles-audit');
              else if (tab === 'audit') handleNavigate('audit-logs');
              else if (tab === 'settings') handleNavigate('system-settings');
              else handleNavigate('dashboard');
            }}
            onUpdateProfileStatus={handleUpdateProfileStatus}
          />
        )}
      </main>

      {/* Brand Footer */}
      <Footer
        language={language}
        onNavigate={handleNavigate}
        onSelectRole={handleSelectRole}
      />

      {/* Universal Floating Authentication Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        language={language}
        onSuccessRole={handleAuthSuccess}
      />
    </div>
  );
}
