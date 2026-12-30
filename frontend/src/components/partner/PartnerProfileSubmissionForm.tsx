import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, UserPlus } from 'lucide-react';
import { Language } from '../../types';
import { AuthSession } from '../../lib/auth';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { sanitizePartnerPhoneInput } from '../../lib/partnerApplication';
import { toTitleCaseInput } from '../../lib/profiles';

interface PartnerProfileSubmissionFormProps {
  session: AuthSession | null;
  language: Language;
  onSubmitted: () => void;
  onCancel: () => void;
}

export const PartnerProfileSubmissionForm: React.FC<PartnerProfileSubmissionFormProps> = ({
  session,
  language,
  onSubmitted,
  onCancel,
}) => {
  const isUrdu = language === 'ur';
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [age, setAge] = useState('');
  const [heightFeet, setHeightFeet] = useState('');
  const [heightInches, setHeightInches] = useState('0');
  const [maritalStatus, setMaritalStatus] = useState('');
  const [religion, setReligion] = useState('');
  const [aqeedah, setAqeedah] = useState('');
  const [caste, setCaste] = useState('');
  const [educationLevel, setEducationLevel] = useState('');
  const [educationField, setEducationField] = useState('');
  const [occupation, setOccupation] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [hometown, setHometown] = useState('');
  const [currentCity, setCurrentCity] = useState('');
  const [residenceArea, setResidenceArea] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [consentCertified, setConsentCertified] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRef, setCreatedRef] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!session?.isAuthenticated) {
      setError(isUrdu ? 'براہ کرم لاگ اِن کریں۔' : 'Please sign in first.');
      return;
    }

    if (!consentCertified) {
      setError(
        isUrdu
          ? 'امیدوار کی رضامندی کی تصدیق لازمی ہے۔'
          : 'Explicit candidate collection consent certification is required.'
      );
      return;
    }

    const totalInches = Number(heightFeet) * 12 + Number(heightInches);
    const numericAge = Number(age);

    if (!Number.isFinite(numericAge) || numericAge < 18 || numericAge > 100) {
      setError(isUrdu ? 'عمر 18 سے 100 سال کے درمیان ہونی چاہیے۔' : 'Age must be between 18 and 100.');
      return;
    }

    if (!heightFeet || !Number.isFinite(totalInches) || totalInches < 48 || totalInches > 96) {
      setError(isUrdu ? 'درست قد منتخب کریں۔' : 'Please select a valid height (4\'0" to 8\'0").');
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError(isUrdu ? 'ڈیٹا بیس سروس دستیاب نہیں۔' : 'Backend is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: rpcError } = await client.rpc('submit_partner_profile', {
        p_profile: {
          full_name: fullName.trim(),
          display_name: fullName.trim(),
          gender,
          age: numericAge,
          height_inches: totalInches,
          height_display: `${heightFeet}'${heightInches}"`,
          marital_status: maritalStatus,
          religion: religion.trim(),
          aqeedah: aqeedah.trim(),
          caste: caste.trim(),
          education_level: educationLevel.trim(),
          education_field: educationField.trim(),
          occupation: occupation.trim(),
          job_title: jobTitle.trim(),
          monthly_income_pkr: monthlyIncome.trim() || null,
          hometown: hometown.trim(),
          current_city: currentCity.trim(),
          residence_area: residenceArea.trim(),
          contact_person: contactPerson.trim(),
          contact_phone: contactPhone.trim(),
          contact_email: contactEmail.trim() || null,
        },
        p_collection_consent_certified: true,
      });

      if (rpcError || !data) {
        setError(rpcError?.message || (isUrdu ? 'پروفائل محفوظ نہیں ہو سکی۔' : 'Could not submit profile.'));
        return;
      }

      const ref = String((data as { reference_code?: string }).reference_code || '');
      setCreatedRef(ref);
    } catch {
      setError(isUrdu ? 'پروفائل جمع نہیں ہو سکی۔' : 'Could not submit profile. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdRef) {
    return (
      <div
        dir={isUrdu ? 'rtl' : 'ltr'}
        className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <h3 className="text-lg font-bold text-emerald-900">
          {isUrdu ? 'پروفائل جمع ہو گئی!' : 'Profile Submitted!'}
        </h3>
        <p className="font-mono text-base font-bold text-[#182848]">{createdRef}</p>
        <p className="text-xs text-emerald-800">
          {isUrdu
            ? 'آپ کی پروفائل ندیم صاحب کے جائزے (pending review) کے لیے بھیج دی گئی ہے۔'
            : 'Your profile is now in pending review for Nadeem\'s approval.'}
        </p>
        <button
          type="button"
          onClick={onSubmitted}
          className="min-h-[44px] rounded-xl bg-[#182848] px-6 text-sm font-semibold text-white hover:bg-[#101c34]"
        >
          {isUrdu ? 'میری پروفائلز پر واپس جائیں' : 'Back to My Profiles'}
        </button>
      </div>
    );
  }

  const inputCls = 'min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900';
  const labelCls = 'text-xs font-semibold text-slate-700';

  return (
    <form
      dir={isUrdu ? 'rtl' : 'ltr'}
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 rounded-2xl border border-[#E7E2D8] bg-white/95 p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-[#182848]" />
          <h2 className="text-base font-bold text-[#182848]">
            {isUrdu ? 'نئی امیدوار پروفائل شامل کریں' : 'Add New Candidate Profile'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          {isUrdu ? 'واپس' : 'Cancel'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'پورا نام *' : 'Full Name *'}</span>
          <input required value={fullName} onChange={(e) => setFullName(toTitleCaseInput(e.target.value))} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'صنف *' : 'Gender *'}</span>
          <select required value={gender} onChange={(e) => setGender(e.target.value as 'male' | 'female')} className={inputCls}>
            <option value="">{isUrdu ? 'منتخب کریں' : 'Select'}</option>
            <option value="male">{isUrdu ? 'مرد' : 'Male'}</option>
            <option value="female">{isUrdu ? 'خاتون' : 'Female'}</option>
          </select>
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'عمر *' : 'Age *'}</span>
          <input required type="number" min={18} max={100} value={age} onChange={(e) => setAge(e.target.value)} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'قد (فٹ) *' : 'Height (ft) *'}</span>
          <select required value={heightFeet} onChange={(e) => setHeightFeet(e.target.value)} className={inputCls}>
            <option value="">{isUrdu ? 'منتخب کریں' : 'Select'}</option>
            {[4, 5, 6, 7].map((ft) => (
              <option key={ft} value={ft}>{ft} ft</option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'قد (انچ) *' : 'Height (in) *'}</span>
          <select value={heightInches} onChange={(e) => setHeightInches(e.target.value)} className={inputCls}>
            {Array.from({ length: 12 }, (_, i) => i).map((inch) => (
              <option key={inch} value={inch}>{inch} in</option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'ازدواجی حیثیت *' : 'Marital Status *'}</span>
          <select required value={maritalStatus} onChange={(e) => setMaritalStatus(e.target.value)} className={inputCls}>
            <option value="">{isUrdu ? 'منتخب کریں' : 'Select'}</option>
            <option value="never_married">{isUrdu ? 'غیر شادی شدہ' : 'Never married'}</option>
            <option value="divorced">{isUrdu ? 'طلاق یافتہ' : 'Divorced'}</option>
            <option value="widowed">{isUrdu ? 'بیوہ / رنڈوا' : 'Widowed'}</option>
            <option value="khula">{isUrdu ? 'خلع' : 'Khula'}</option>
          </select>
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'مذہب *' : 'Religion *'}</span>
          <input required value={religion} onChange={(e) => setReligion(toTitleCaseInput(e.target.value))} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'عقیدہ / مسلک *' : 'Aqeedah / Sect *'}</span>
          <input required value={aqeedah} onChange={(e) => setAqeedah(toTitleCaseInput(e.target.value))} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'ذات / برادری *' : 'Caste *'}</span>
          <input required value={caste} onChange={(e) => setCaste(toTitleCaseInput(e.target.value))} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'تعلیم *' : 'Education Level *'}</span>
          <input required value={educationLevel} onChange={(e) => setEducationLevel(e.target.value)} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'تعلیمی شعبہ *' : 'Education Field *'}</span>
          <input required value={educationField} onChange={(e) => setEducationField(e.target.value)} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'پیشہ *' : 'Occupation *'}</span>
          <input required value={occupation} onChange={(e) => setOccupation(e.target.value)} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'عہدہ *' : 'Job Title *'}</span>
          <input required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'ماہانہ آمدنی (PKR، اختیاری)' : 'Monthly Income PKR (Optional)'}</span>
          <input type="number" min={0} value={monthlyIncome} onChange={(e) => setMonthlyIncome(e.target.value)} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'آبائی شہر *' : 'Hometown *'}</span>
          <input required value={hometown} onChange={(e) => setHometown(toTitleCaseInput(e.target.value))} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'موجودہ شہر *' : 'Current City *'}</span>
          <input required value={currentCity} onChange={(e) => setCurrentCity(toTitleCaseInput(e.target.value))} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'علاقہ / محلہ *' : 'Residence Area *'}</span>
          <input required value={residenceArea} onChange={(e) => setResidenceArea(e.target.value)} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'رابطہ کرنے والا *' : 'Contact Person *'}</span>
          <input required value={contactPerson} onChange={(e) => setContactPerson(toTitleCaseInput(e.target.value))} className={inputCls} />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'فون نمبر *' : 'Contact Phone *'}</span>
          <input
            required
            type="tel"
            maxLength={20}
            value={contactPhone}
            onChange={(e) => setContactPhone(sanitizePartnerPhoneInput(e.target.value))}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1">
          <span className={labelCls}>{isUrdu ? 'ای میل (اختیاری)' : 'Contact Email (Optional)'}</span>
          <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className={inputCls} />
        </label>
      </div>

      <label className="flex items-start gap-2.5 rounded-xl border border-[#E7E2D8] bg-[#F7F3EA] p-3 text-xs text-slate-800">
        <input
          type="checkbox"
          required
          checked={consentCertified}
          onChange={(e) => setConsentCertified(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#182848]"
        />
        <span>
          {isUrdu
            ? 'میں تصدیق کرتا/کرتی ہوں کہ مجھے امیدوار/خاندان کی طرف سے یہ معلومات گلستان بیورو میں جمع اور محفوظ کرنے کی اجازت حاصل ہے۔ (یہ اجازت خودکار طور پر ڈسکوری یا شیئرنگ کی اجازت نہیں دیتی۔)'
            : 'I certify that I have explicit consent from the candidate/family to collect and store this profile in Gulistan Bureau. (This does not automatically authorize network discovery or sharing.)'}
        </span>
      </label>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          {isUrdu ? 'منسوخ کریں' : 'Cancel'}
        </button>
        <button
          type="submit"
          disabled={submitting || !consentCertified}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#182848] px-5 text-sm font-semibold text-white hover:bg-[#101c34] disabled:opacity-50"
        >
          <UserPlus className="h-4 w-4 text-[#B69A62]" />
          {submitting
            ? isUrdu
              ? 'محفوظ ہو رہا ہے...'
              : 'Submitting...'
            : isUrdu
            ? 'جائزے کے لیے پروفائل جمع کریں'
            : 'Submit Profile for Review'}
        </button>
      </div>
    </form>
  );
};
