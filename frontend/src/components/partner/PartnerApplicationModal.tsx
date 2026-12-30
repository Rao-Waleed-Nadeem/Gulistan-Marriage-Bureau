import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Send, ShieldCheck, X } from 'lucide-react';
import { Language } from '../../types';
import {
  PartnerApplicationResult,
  sanitizePartnerPhoneInput,
  submitPublicPartnerApplication,
  validatePartnerApplication,
} from '../../lib/partnerApplication';
import { toTitleCaseInput } from '../../lib/profiles';

interface PartnerApplicationModalProps {
  isOpen: boolean;
  language: Language;
  onClose: () => void;
}

export const PartnerApplicationModal: React.FC<PartnerApplicationModalProps> = ({
  isOpen,
  language,
  onClose,
}) => {
  const isUrdu = language === 'ur';
  const [applicantName, setApplicantName] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [email, setEmail] = useState('');
  const [experienceSummary, setExperienceSummary] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PartnerApplicationResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleClose = () => {
    setError(null);
    setResult(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePartnerApplication({
      applicantName,
      agencyName,
      phone,
      city,
      email,
      experienceSummary,
      website,
    });
    if (!check.valid) {
      setError(isUrdu ? check.errorUr || 'درست معلومات درج کریں۔' : check.errorEn || 'Please check your input.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const submitted = await submitPublicPartnerApplication({
        applicantName,
        agencyName,
        phone,
        city,
        email,
        experienceSummary,
        website,
      });
      setResult(submitted);
      setApplicantName('');
      setAgencyName('');
      setPhone('');
      setCity('');
      setEmail('');
      setExperienceSummary('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isUrdu
          ? 'درخواست جمع نہیں ہو سکی۔ بعد میں دوبارہ کوشش کریں۔'
          : 'Could not submit application. Please try again later.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      dir={isUrdu ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isUrdu ? 'بیرونی میچ میکر درخواست' : 'External Matchmaker Application'}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              {isUrdu ? 'پارٹنر میچ میکر درخواست' : 'Apply as External Matchmaker'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={isUrdu ? 'بند کریں' : 'Close'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {result ? (
          <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-center gap-2 text-emerald-800">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <h3 className="font-semibold">
                {isUrdu ? 'آپ کی درخواست موصول ہو گئی' : 'Application Received'}
              </h3>
            </div>
            <p className="text-sm text-emerald-900">
              {isUrdu ? 'حوالہ نمبر:' : 'Reference:'}{' '}
              <span className="font-mono font-semibold">{result.referenceCode}</span>
            </p>
            <p className="text-xs text-emerald-800">
              {isUrdu
                ? 'ندیم صاحب آپ کی درخواست کا جائزہ لیں گے۔ اکاؤنٹ منظوری کے بعد علیحدہ دعوت نامہ کے ذریعے فعال کیا جائے گا۔'
                : 'Nadeem will review your application. Accounts are activated separately via invitation after approval.'}
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] w-full rounded-xl bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800"
            >
              {isUrdu ? 'ٹھیک ہے' : 'Done'}
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <p className="text-xs text-slate-600">
              {isUrdu
                ? 'نوٹ: درخواست جمع کروانا خودکار منظوری نہیں ہے۔ منظوری کے بعد ندیم صاحب آپ کو لاگ اِن دعوت نامہ بھیجیں گے۔'
                : 'Note: Submitting this application does not automatically create an account. Nadeem reviews and approves every partner before sending an invite.'}
            </p>

            {/* Hidden honeypot field against bots */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-700">
                {isUrdu ? 'پورا نام *' : 'Full Name *'}
              </span>
              <input
                type="text"
                required
                maxLength={150}
                value={applicantName}
                onChange={(e) => setApplicantName(toTitleCaseInput(e.target.value))}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-700">
                {isUrdu ? 'ایجنسی / بیورو کا نام (اختیاری)' : 'Agency / Bureau Name (Optional)'}
              </span>
              <input
                type="text"
                maxLength={180}
                value={agencyName}
                onChange={(e) => setAgencyName(toTitleCaseInput(e.target.value))}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-sm font-medium text-slate-700">
                  {isUrdu ? 'فون نمبر *' : 'Phone Number *'}
                </span>
                <input
                  type="tel"
                  required
                  maxLength={20}
                  placeholder="+92 3001234567"
                  value={phone}
                  onChange={(e) => setPhone(sanitizePartnerPhoneInput(e.target.value))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium text-slate-700">
                  {isUrdu ? 'شہر *' : 'City *'}
                </span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={city}
                  onChange={(e) => setCity(toTitleCaseInput(e.target.value))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-700">
                {isUrdu ? 'ای میل *' : 'Email *'}
              </span>
              <input
                type="email"
                required
                maxLength={255}
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
              />
              <span className="block text-[11px] text-slate-500">
                {isUrdu
                  ? 'منظوری کا پیغام اور لاگ اِن دعوت نامہ اسی ای میل پر بھیجا جائے گا۔'
                  : 'Required for approval notifications and your login invite.'}
              </span>
            </label>

            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-700">
                {isUrdu ? 'تجربے کی مختصر تفصیل (اختیاری)' : 'Brief Experience Summary (Optional)'}
              </span>
              <textarea
                rows={3}
                maxLength={1000}
                value={experienceSummary}
                onChange={(e) => setExperienceSummary(e.target.value)}
                className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900"
              />
            </label>

            {error && (
              <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {isUrdu ? 'منسوخ کریں' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {submitting
                  ? isUrdu
                    ? 'بھیجا جا رہا ہے...'
                    : 'Submitting...'
                  : isUrdu
                  ? 'درخواست جمع کروائیں'
                  : 'Submit Application'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};
