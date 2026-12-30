import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ProfileRecord, Language } from '../../types';
import { translations } from '../../i18n/translations';
import { DisclosureOptions } from '../../utils/whatsapp';
import { authorizeDisclosure, generateAuthorizedWhatsAppDraft } from '../../lib/disclosure';
import { getCurrentSession } from '../../lib/auth';
import { getClientConfig } from '../../lib/config';
import { matchRepository, shareGrantRepository } from '../../lib/repositories';
import { X, Share2, Copy, Check, ShieldCheck, AlertCircle } from 'lucide-react';

interface ControlledSharingModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: ProfileRecord;
  recipientProfile?: ProfileRecord;
  matchCaseId?: string;
  language: Language;
  onConfirmShare?: (options: DisclosureOptions) => void;
}

export const ControlledSharingModal: React.FC<ControlledSharingModalProps> = ({
  isOpen,
  onClose,
  candidate,
  recipientProfile,
  matchCaseId,
  language,
  onConfirmShare,
}) => {
  const t = translations[language];

  const [options, setOptions] = useState<DisclosureOptions>({
    includeRefNumber: true,
    includeName: false, // Discretionary: default off to protect identity
    includeAge: true,
    includeHeight: true,
    includeEducation: true,
    includeOccupation: true,
    includeSalary: false, // Discretionary: default off
    includeCity: true,
    includeCaste: true,
    includeSect: true,
    includeFamilySummary: true,
    includePropertySummary: true,
    includeContactNumber: false, // Discretionary: default off
    customNote: 'Recommended by Rao Nadeem Iqbal (Gulistan Marriage Bureau). Please review with elders.',
  });

  const [messageLang, setMessageLang] = useState<'ur' | 'en'>(language === 'ur' ? 'ur' : 'en');
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [isPersisting, setIsPersisting] = useState(false);

  if (!isOpen) return null;

  const session = getCurrentSession();
  const config = getClientConfig();
  const isLiveBackend = config.mode === 'backend';

  // In live production/staging mode, strictly require an authenticated staff session (P0-09).
  // In demo mode, provide the mock matchmaker session for local walkthrough.
  const staffSession = (session && session.isAuthenticated && (session.role === 'nadeem' || session.role === 'admin'))
    ? session
    : (isLiveBackend ? null : {
        user: { id: 'usr-nadeem', email: 'nadeem@gulistan.pk', displayName: 'Rao Nadeem Iqbal', role: 'nadeem' as const, preferredLanguage: language },
        role: 'nadeem' as const,
        token: 'demo-staff-token',
        expiresAt: Date.now() + 3600000,
        isAuthenticated: true,
      });

  const disclosureCandidate: ProfileRecord = {
    ...candidate,
    id: isLiveBackend ? (candidate.databaseId || candidate.id) : candidate.id,
  };

  const disclosureResult = staffSession
    ? authorizeDisclosure(
        disclosureCandidate,
        {
          ...options,
          matchCaseId,
          recipientProfileId: recipientProfile ? (recipientProfile.databaseId || recipientProfile.id) : undefined,
          recipientType: recipientProfile ? 'customer' : undefined,
          recipientPhone: recipientProfile?.contactPhone,
        },
        staffSession
      )
    : { success: false, error: { code: 'UNAUTHORIZED', messageEn: 'Authentication as matchmaker is required.', messageUrdu: 'میچ میکر کی تصدیق شدہ لاگ ان درکار ہے۔' } };
  const draft = disclosureResult.snapshot
    ? generateAuthorizedWhatsAppDraft(disclosureResult.snapshot, messageLang)
    : null;

  // Remediating P0-09: Never fall back to unverified candidate fields. The message must come exclusively from the authorized snapshot.
  const previewMessage = draft ? draft.messageText : '';

  const handleCopy = () => {
    if (!previewMessage) return;
    navigator.clipboard.writeText(previewMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirmAndPersistShare = async () => {
    if (!previewMessage || !disclosureResult.snapshot) return;
    setShareError(null);
    setIsPersisting(true);

    try {
      let resolvedMatchCaseId = matchCaseId || disclosureResult.snapshot.matchCaseId;
      const recipientProfileUuid = recipientProfile?.databaseId || recipientProfile?.id;
      const candidateProfileUuid = candidate.databaseId || candidate.id;

      if (isLiveBackend && !resolvedMatchCaseId && recipientProfileUuid) {
        const mc = await matchRepository.findMatchCase(recipientProfileUuid, candidateProfileUuid, staffSession);
        if (mc?.id) {
          resolvedMatchCaseId = mc.id;
        }
      }

      const snapshotToPersist = {
        ...disclosureResult.snapshot,
        candidateId: isLiveBackend ? candidateProfileUuid : disclosureResult.snapshot.candidateId,
        matchCaseId: resolvedMatchCaseId,
        recipientProfileId: recipientProfileUuid,
      };

      const grantResult = await shareGrantRepository.createGrant(
        snapshotToPersist,
        staffSession,
        recipientProfile
          ? {
              recipientType: 'customer',
              recipientPhone: recipientProfile.contactPhone,
              recipientProfileId: recipientProfileUuid,
            }
          : undefined
      );

      if (!grantResult.success) {
        const errMsg =
          grantResult.error ||
          (language === 'ur'
            ? 'شیئر گرانٹ محفوظ نہ ہو سکی: منظور شدہ میچ کیس اور رضامندی ضروری ہے۔'
            : 'Failed to issue share grant: persisted Nadeem approval and consent are required.');
        setShareError(errMsg);
        return;
      }

      const finalDraft = grantResult.snapshot
        ? generateAuthorizedWhatsAppDraft(grantResult.snapshot, messageLang)
        : draft;

      if (finalDraft?.messageText) {
        navigator.clipboard.writeText(finalDraft.messageText);
        setCopied(true);
      }

      if (onConfirmShare) onConfirmShare(options);
      alert(
        language === 'ur'
          ? 'محفوظ پیش منظر: پیغام کلپ بورڈ پر کاپی ہو گیا۔ بااختیار شیئر گرانٹ ریکارڈ کر لی گئی ہے۔'
          : 'Share Grant Issued: Server-authorized message copied to clipboard.'
      );
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create share grant.';
      setShareError(msg);
    } finally {
      setIsPersisting(false);
    }
  };

  const handleToggle = (key: keyof DisclosureOptions) => {
    if (typeof options[key] === 'boolean') {
      setOptions({ ...options, [key]: !options[key] });
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-md p-2 sm:p-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={language === 'ur' ? 'واٹس ایپ پر بااختیار شیئرنگ' : 'Controlled WhatsApp Proposal Sharing'}
      dir={language === 'ur' ? 'rtl' : 'ltr'}
    >
      <div className="relative w-full max-w-3xl max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] flex flex-col rounded-2xl sm:rounded-3xl border border-white/20 glass-panel-dense backdrop-blur-2xl shadow-2xl overflow-hidden animate-fadeIn">
        {/* Pinned Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-[#E7E2D8] bg-[#182848] px-4 sm:px-6 py-3 sm:py-4 text-[#F7F3EA]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#283848] text-[#B69A62] border border-[#B69A62]/30">
              <Share2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-base sm:text-xl font-bold tracking-wide break-words">
                {language === 'ur' ? 'واٹس ایپ پر بااختیار شیئرنگ' : 'Controlled WhatsApp Proposal Sharing'}
              </h3>
              <p className="text-xs text-[#88A8A8] break-words">
                Candidate: {candidate.displayName} ({candidate.id})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full p-2 text-[#88A8A8] hover:bg-[#283848] hover:text-[#F7F3EA] transition-colors cursor-pointer shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notice Banner */}
        <div className="shrink-0 bg-amber-500/10 backdrop-blur-md border-b border-amber-200/40 px-4 sm:px-6 py-2.5 text-xs text-amber-950 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#B69A62] shrink-0" />
          <span className="break-words">
            {language === 'ur'
              ? 'صوابدیدی کنٹرول: صرف وہی فیلڈز منتخب کریں جو اس مرحلے پر ظاہر کرنا مناسب ہوں۔ نام اور فون نمبر پوشیدہ رکھے جا سکتے ہیں۔'
              : 'Privacy Guard: Toggle only the fields you wish to disclose. Full name and direct phone numbers can remain withheld.'}
          </span>
        </div>

        {/* Independent Scrollable Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain grid grid-cols-1 md:grid-cols-2 gap-6 p-4 sm:p-6">
          {/* Left: Checkboxes */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#182848] border-b border-[#E7E2D8] pb-1.5">
              {language === 'ur' ? 'ظاہر کی جانے والی تفصیلات منتخب کریں:' : 'Select Disclosed Fields:'}
            </h4>

            <div className="space-y-2 text-xs">
              {[
                { key: 'includeRefNumber', labelEn: 'Profile Reference (GLS ID)', labelUr: 'ریفرنس نمبر (لازمی)' },
                { key: 'includeName', labelEn: 'Full Legal Name (Discretionary)', labelUr: 'امید وار کا مکمل نام (اختیاری)' },
                { key: 'includeAge', labelEn: 'Candidate Age', labelUr: 'عمر' },
                { key: 'includeHeight', labelEn: 'Candidate Height', labelUr: 'قد' },
                { key: 'includeEducation', labelEn: 'Education Degree & Field', labelUr: 'تعلیم و ڈگری' },
                { key: 'includeOccupation', labelEn: 'Occupation & Profession', labelUr: 'پیشہ و ملازمت' },
                { key: 'includeSalary', labelEn: 'Monthly Income / Salary (Withhold recommended)', labelUr: 'ماہانہ آمدنی (پوشیدہ رکھنا بہتر ہے)' },
                { key: 'includeCity', labelEn: 'City & Residential Area', labelUr: 'شہر و علاقہ' },
                { key: 'includeCaste', labelEn: 'Caste & Biradari Lineage', labelUr: 'قوم و برادری' },
                { key: 'includeSect', labelEn: 'Religion & Sect / Aqeedah', labelUr: 'مذہب و مسلک' },
                { key: 'includeFamilySummary', labelEn: 'Family Background & Siblings', labelUr: 'خاندانی کوائف و بہن بھائی' },
                { key: 'includePropertySummary', labelEn: 'Property & Household Specs', labelUr: 'جائیداد و مکان کی تفصیل' },
                { key: 'includeContactNumber', labelEn: 'Family Contact Number (Withhold initially)', labelUr: 'خاندان کا رابطہ نمبر (پوشیدہ رکھنا بہتر)' },
              ].map(({ key, labelEn, labelUr }) => {
                const isChecked = options[key as keyof DisclosureOptions] as boolean;
                return (
                  <label
                    key={key}
                    className={`flex items-center justify-between p-2 rounded-xl border transition-colors cursor-pointer ${
                      isChecked ? 'bg-[#182848]/15 border-[#182848]/35 text-[#182848]' : 'bg-white/10 border-white/20 text-[#68716D]'
                    }`}
                  >
                    <span>{language === 'ur' ? labelUr : labelEn}</span>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggle(key as keyof DisclosureOptions)}
                      className="rounded border-[#B69A62] text-[#182848] focus:ring-[#182848] h-4 w-4"
                    />
                  </label>
                );
              })}
            </div>

            {/* Custom Bureau Note */}
            <div>
              <label className="block text-xs font-semibold text-[#182848] mb-1">
                {language === 'ur' ? 'ندیم صاحب کا خصوصی نوٹ:' : 'Matchmaker Custom Note:'}
              </label>
              <textarea
                value={options.customNote}
                onChange={(e) => setOptions({ ...options, customNote: e.target.value })}
                rows={2}
                className="w-full rounded-xl border border-white/20 bg-white/10 backdrop-blur-md p-2.5 text-xs text-[#252E2C] focus:border-[#182848] focus:outline-none"
              />
            </div>
          </div>

          {/* Right: Interactive WhatsApp Message Preview */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between border-b border-[#E7E2D8] pb-2 mb-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#182848]">
                {language === 'ur' ? 'واٹس ایپ میسج کا لائیو پیش منظر:' : 'Live WhatsApp Message Preview:'}
              </h4>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setMessageLang('ur')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    messageLang === 'ur' ? 'bg-[#182848] text-[#F7F3EA]' : 'bg-[#F7F3EA] text-[#68716D]'
                  }`}
                >
                  اردو
                </button>
                <button
                  onClick={() => setMessageLang('en')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    messageLang === 'en' ? 'bg-[#182848] text-[#F7F3EA]' : 'bg-[#F7F3EA] text-[#68716D]'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            {disclosureResult.snapshot && disclosureResult.snapshot.withheldReasons.length > 0 && (
              <div className="mb-2 p-2 rounded-xl bg-amber-500/10 border border-amber-300/30 text-[11px] text-amber-900 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>
                  {language === 'ur'
                    ? 'پرائیویسی گارڈ: رازداری کے اصولوں (OPEN-005) کے تحت مکمل نام اور فون نمبر باہمی تعارف کی باقاعدہ منظوری تک مقفل ہیں۔'
                    : 'Privacy Guard: Under OPEN-005, legal name and direct phone numbers remain guarded until mutual introduction authorization.'}
                </span>
              </div>
            )}

            {/* Simulated WhatsApp Chat Bubble */}
            <div
              dir={messageLang === 'ur' ? 'rtl' : 'ltr'}
              style={{ fontFamily: messageLang === 'ur' ? "'Noto Nastaliq Urdu', 'Noto Sans Arabic', Tahoma, serif" : 'inherit' }}
              className="flex-1 rounded-2xl bg-[#EFEAE2] p-4 text-xs text-[#252E2C] border border-[#E7E2D8] shadow-inner overflow-y-auto max-h-[380px] space-y-2 whitespace-pre-wrap leading-relaxed"
            >
              <div className="rounded-xl bg-[#FFFFFF] p-3.5 shadow-sm border border-[#E0D8CB] relative">
                {previewMessage ? (
                  <>
                    {previewMessage}
                    <div className="mt-2 text-end text-[10px] text-gray-400" dir="ltr">10:45 AM ✓✓</div>
                  </>
                ) : (
                  <div className="text-center py-6 text-gray-500">
                    <ShieldCheck className="w-8 h-8 mx-auto mb-2 text-amber-600/70" />
                    <p className="font-medium text-[#182848]">
                      {language === 'ur'
                        ? 'شیئرنگ کی اجازت درکار ہے'
                        : 'Matchmaker Authorization Required'}
                    </p>
                    <p className="text-[11px] mt-1 text-[#68716D]">
                      {language === 'ur'
                        ? 'رابطے اور کوائف شیئر کرنے کے لیے ندیم صاحب کی تصدیق شدہ لاگ ان درکار ہے۔'
                        : 'A verified matchmaker session is required to generate and share proposal snapshots.'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {shareError && (
              <div className="mb-2 p-2.5 rounded-xl bg-rose-500/15 border border-rose-300/60 text-[11px] text-rose-900 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                <span>{shareError}</span>
              </div>
            )}

            {/* Simulated WhatsApp Action */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E7E2D8]">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!previewMessage || isPersisting}
                className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 backdrop-blur-md px-4 py-2 text-xs font-medium text-[#252E2C] hover:border-[#182848] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-[#486878]" />}
                <span>{copied ? (language === 'ur' ? 'کاپی ہو گیا!' : 'Copied!') : (language === 'ur' ? 'ٹیکسٹ کاپی کریں' : 'Copy Message')}</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmAndPersistShare}
                disabled={!previewMessage || isPersisting}
                className="inline-flex items-center gap-2 min-h-[44px] rounded-xl bg-[#182848] px-5 py-2 text-xs font-semibold text-[#F7F3EA] shadow hover:bg-[#283848] transition-all transform active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Share2 className="w-4 h-4 text-[#B69A62]" />
                <span>{language === 'ur' ? 'واٹس ایپ پر شیئر کریں' : 'Prepare for WhatsApp'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
