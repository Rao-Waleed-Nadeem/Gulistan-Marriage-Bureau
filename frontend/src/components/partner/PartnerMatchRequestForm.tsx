import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Send } from 'lucide-react';
import { Language } from '../../types';
import { AuthSession } from '../../lib/auth';
import { PartnerDiscoveryProfile } from '../../lib/partnerDiscovery';
import {
  submitPartnerMatchRequest,
  SubmitMatchRequestResult,
} from '../../lib/partnerMatchRequests';

export interface OwnActiveProfileOption {
  id: string;
  referenceCode: string;
  label: string;
}

interface PartnerMatchRequestFormProps {
  session: AuthSession | null;
  language: Language;
  ownProfiles: OwnActiveProfileOption[];
  selectedNetworkProfile: PartnerDiscoveryProfile;
  onSubmitted?: (result: SubmitMatchRequestResult) => void;
  onCancel?: () => void;
}

export const PartnerMatchRequestForm: React.FC<PartnerMatchRequestFormProps> = ({
  session,
  language,
  ownProfiles,
  selectedNetworkProfile,
  onSubmitted,
  onCancel,
}) => {
  const isUrdu = language === 'ur';
  const [ownProfileId, setOwnProfileId] = useState(ownProfiles[0]?.id || '');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmitMatchRequestResult | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownProfileId) {
      setError(isUrdu ? 'براہ کرم اپنی ایک فعال پروفائل منتخب کریں۔' : 'Please select one of your active profiles.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const submitted = await submitPartnerMatchRequest(session, {
        partnerOwnedProfileId: ownProfileId,
        networkProfileId: selectedNetworkProfile.id,
        requesterNote: note,
      });
      setResult(submitted);
      onSubmitted?.(submitted);
    } catch {
      setError(
        isUrdu
          ? 'درخواست جمع نہیں ہو سکی۔ براہ کرم دوبارہ کوشش کریں۔'
          : 'Could not submit match request. Please verify eligibility and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div
        dir={isUrdu ? 'rtl' : 'ltr'}
        className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:p-6"
      >
        <div className="flex items-center gap-2 text-emerald-800">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          <h3 className="font-semibold">
            {isUrdu ? 'درخواست جائزے کے لیے جمع ہو گئی' : 'Request Submitted for Review'}
          </h3>
        </div>
        <p className="text-sm text-emerald-900">
          {isUrdu ? 'حوالہ نمبر:' : 'Reference:'}{' '}
          <span className="font-mono font-semibold">{result.referenceCode}</span>
        </p>
        <p className="text-xs text-emerald-800">
          {isUrdu
            ? 'یہ رشتہ کی منظوری نہیں ہے۔ ندیم صاحب جائزہ لے کر حتمی فیصلہ کریں گے۔'
            : 'This is a review request only — not a match approval. Nadeem will review and decide the next step.'}
        </p>
      </div>
    );
  }

  return (
    <form
      dir={isUrdu ? 'rtl' : 'ltr'}
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
    >
      <div>
        <h3 className="text-base font-semibold text-slate-900">
          {isUrdu ? 'کراس میچ کی درخواست جمع کروائیں' : 'Submit Cross-Match Request'}
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          {isUrdu
            ? 'نوٹ: درخواست جمع کروانا رشتہ کی منظوری نہیں ہے۔ حتمی فیصلہ ندیم صاحب کریں گے۔'
            : 'Note: Submitting a request is NOT match approval. Nadeem reviews every request before any evaluation or disclosure.'}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
        <span className="text-xs font-medium text-slate-500">
          {isUrdu ? 'منتخب نیٹ ورک پروفائل' : 'Selected Network Profile'}
        </span>
        <p className="font-mono font-semibold text-slate-900">{selectedNetworkProfile.referenceCode}</p>
        <p className="text-xs text-slate-600">
          {selectedNetworkProfile.sourceLabel} · {selectedNetworkProfile.currentCity} ·{' '}
          {selectedNetworkProfile.age} {isUrdu ? 'سال' : 'yrs'}
        </p>
      </div>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-slate-700">
          {isUrdu ? 'آپ کی فعال پروفائل' : 'Your Active Profile'}
        </span>
        <select
          value={ownProfileId}
          onChange={(e) => setOwnProfileId(e.target.value)}
          required
          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800"
        >
          <option value="">{isUrdu ? 'پروفائل منتخب کریں' : 'Select your profile'}</option>
          {ownProfiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.referenceCode} — {p.label}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="text-sm font-medium text-slate-700">
          {isUrdu ? 'مختصر وجہ / نوٹ (اختیاری)' : 'Short Reason / Note (Optional)'}
        </span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder={
            isUrdu
              ? 'مناسبت کی مختصر وضاحت (ذاتی فون یا پتہ نہ لکھیں)'
              : 'Brief compatibility reason (do not include phone numbers or private addresses)'
          }
          className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-800"
        />
      </label>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {isUrdu ? 'منسوخ کریں' : 'Cancel'}
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || ownProfiles.length === 0}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {isUrdu ? 'جائزے کے لیے بھیجیں' : 'Submit Request'}
        </button>
      </div>
    </form>
  );
};
