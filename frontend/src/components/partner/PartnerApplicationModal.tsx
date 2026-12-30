import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, Mail, Send, ShieldCheck, X } from 'lucide-react';
import { Language } from '../../types';
import {
  PartnerApplicationResult,
  requestPartnerApplicationOtp,
  sanitizePartnerPhoneInput,
  validatePartnerApplication,
  verifyAndSubmitPartnerApplication,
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
  const [step, setStep] = useState<'form' | 'otp' | 'done'>('form');
  const [applicantName, setApplicantName] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [email, setEmail] = useState('');
  const [experienceSummary, setExperienceSummary] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot

  const [otpCode, setOtpCode] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState<number>(0);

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

  const currentInput = {
    applicantName,
    agencyName,
    phone,
    city,
    email,
    experienceSummary,
    website,
  };

  const handleClose = () => {
    setError(null);
    setResult(null);
    setStep('form');
    setOtpCode('');
    setOtpToken('');
    setOtpExpiresAt(0);
    onClose();
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const check = validatePartnerApplication(currentInput);
    if (!check.valid) {
      setError(isUrdu ? check.errorUr || 'درست معلومات درج کریں۔' : check.errorEn || 'Please check your input.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const otp = await requestPartnerApplicationOtp(currentInput);
      setOtpToken(otp.otpToken);
      setOtpExpiresAt(otp.expiresAt);
      setOtpCode('');
      setStep('otp');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isUrdu
          ? 'تصدیقی کوڈ نہیں بھیجا جا سکا۔'
          : 'Could not send verification code. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const submitted = await verifyAndSubmitPartnerApplication(
        currentInput,
        otpCode,
        otpToken,
        otpExpiresAt
      );
      setResult(submitted);
      setStep('done');
      setApplicantName('');
      setAgencyName('');
      setPhone('');
      setCity('');
      setEmail('');
      setExperienceSummary('');
      setOtpCode('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isUrdu
          ? 'کوڈ درست نہیں یا میعاد ختم ہو گئی۔'
          : 'Verification code is invalid or expired.'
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
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E7E2D8] bg-white shadow-2xl">
        {/* Clean Branded Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#B69A62] bg-[#182848] px-5 py-4 text-[#F7F3EA]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#B69A62]/50 bg-white/10">
              <ShieldCheck className="h-5 w-5 text-[#B69A62]" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold sm:text-lg">
                {isUrdu ? 'پارٹنر میچ میکر درخواست' : 'Apply as External Matchmaker'}
              </h2>
              <p className="text-[11px] text-[#F7F3EA]/75">
                {step === 'form'
                  ? isUrdu
                    ? 'مرحلہ 1 / 2 — تفصیلات درج کریں'
                    : 'Step 1 of 2 — Enter your details'
                  : step === 'otp'
                  ? isUrdu
                    ? 'مرحلہ 2 / 2 — ای میل تصدیق'
                    : 'Step 2 of 2 — Verify your email'
                  : isUrdu
                  ? 'درخواست مکمل ہو گئی'
                  : 'Application submitted'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={isUrdu ? 'بند کریں' : 'Close'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#F7F3EA]/80 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {step === 'done' && result && (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="text-lg font-bold text-emerald-900">
                {isUrdu ? 'آپ کی درخواست موصول ہو گئی!' : 'Application Received!'}
              </h3>
              <div className="rounded-xl border border-emerald-200 bg-white px-4 py-2.5">
                <span className="block text-[11px] text-slate-500">
                  {isUrdu ? 'حوالہ نمبر' : 'Reference Code'}
                </span>
                <span className="font-mono text-base font-bold text-[#182848]">
                  {result.referenceCode}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-emerald-800">
                {isUrdu
                  ? 'آپ کی ای میل تصدیق ہو گئی اور درخواست ندیم صاحب کو بھیج دی گئی ہے۔ فیصلہ آپ کی ای میل پر ارسال کیا جائے گا۔'
                  : 'Your email has been verified and your application has been sent to Nadeem for review. You will receive an update by email.'}
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] w-full rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                {isUrdu ? 'ٹھیک ہے' : 'Done'}
              </button>
            </div>
          )}

          {step === 'otp' && (
            <form onSubmit={(e) => void handleVerifyAndSubmit(e)} className="space-y-4">
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-center">
                <Mail className="mx-auto mb-2 h-6 w-6 text-[#182848]" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-800">
                  {isUrdu ? '6 ہندسوں کا تصدیقی کوڈ اس ای میل پر بھیجا گیا ہے:' : 'We sent a 6-digit verification code to:'}
                </p>
                <p dir="ltr" className="mt-1 font-mono text-sm font-bold text-[#182848]">
                  {email}
                </p>
              </div>

              <label className="block space-y-1.5">
                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                  <KeyRound className="h-4 w-4 text-[#B69A62]" aria-hidden="true" />
                  {isUrdu ? 'تصدیقی کوڈ (OTP)' : 'Verification Code (OTP)'}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  dir="ltr"
                  placeholder="000000"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-center font-mono text-2xl font-bold tracking-[0.5em] text-[#182848] focus:border-[#182848] focus:bg-white focus:outline-none"
                />
              </label>

              {error && (
                <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setStep('form');
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  {isUrdu ? 'واپس' : 'Edit details'}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSendOtp()}
                    className="min-h-[44px] rounded-xl px-3 text-xs font-semibold text-[#182848] underline hover:text-blue-700 disabled:opacity-50"
                  >
                    {isUrdu ? 'دوبارہ بھیجیں' : 'Resend'}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || otpCode.length !== 6}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#182848] px-4 text-sm font-semibold text-white hover:bg-[#101c34] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {submitting
                      ? isUrdu
                        ? 'تصدیق ہو رہی ہے...'
                        : 'Verifying...'
                      : isUrdu
                      ? 'تصدیق اور ارسال'
                      : 'Verify & Submit'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {step === 'form' && (
            <form onSubmit={(e) => void handleSendOtp(e)} className="space-y-3">
              <p className="rounded-xl bg-[#F7F3EA] px-3 py-2 text-xs text-slate-700">
                {isUrdu
                  ? 'درخواست جمع کروانے سے پہلے آپ کی ای میل پر 6 ہندسوں کا تصدیقی کوڈ بھیجا جائے گا۔'
                  : 'We will send a 6-digit verification code to your email before submitting your application to Nadeem.'}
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
                    ? 'تصدیقی کوڈ، منظوری اور مسترد ہونے کی اطلاع اسی ای میل پر بھیجی جائے گی۔'
                    : 'Required for OTP verification and approval/rejection updates.'}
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
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#182848] px-4 text-sm font-semibold text-white hover:bg-[#101c34] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {submitting
                    ? isUrdu
                      ? 'کوڈ بھیجا جا رہا ہے...'
                      : 'Sending code...'
                    : isUrdu
                    ? 'تصدیقی کوڈ بھیجیں'
                    : 'Send Verification Code'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
