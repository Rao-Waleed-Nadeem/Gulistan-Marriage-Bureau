import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, ShieldCheck } from 'lucide-react';
import { Language } from '../../types';
import { AuthSession } from '../../lib/auth';
import {
  PartnerDiscoveryProfile,
  searchPartnerDiscoveryProfiles,
} from '../../lib/partnerDiscovery';

interface PartnerDiscoveryViewProps {
  session: AuthSession | null;
  language: Language;
  pageSize?: number;
  onRequestMatch?: (networkProfile: PartnerDiscoveryProfile) => void;
}

export const PartnerDiscoveryView: React.FC<PartnerDiscoveryViewProps> = ({
  session,
  language,
  pageSize = 20,
  onRequestMatch,
}) => {
  const isUrdu = language === 'ur';
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [city, setCity] = useState('');
  const [maritalStatus, setMaritalStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<PartnerDiscoveryProfile[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    if (!session?.isAuthenticated) {
      setItems([]);
      setTotalCount(0);
      setHasMore(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const page = await searchPartnerDiscoveryProfiles(session, {
        gender,
        city,
        maritalStatus,
        limit: pageSize,
        offset,
      });
      setItems(page.items);
      setTotalCount(page.totalCount);
      setHasMore(page.hasMore);
    } catch {
      setError(
        isUrdu
          ? 'پروفائلز لوڈ نہیں ہو سکیں۔ دوبارہ کوشش کریں۔'
          : 'Could not load network profiles. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [session, gender, city, maritalStatus, pageSize, offset, isUrdu]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setOffset(0);
    void loadProfiles();
  };

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      aria-label={isUrdu ? 'گلستان نیٹ ورک تلاش' : 'Gulistan Network Discovery'}
      className="space-y-4 rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-sm backdrop-blur-md sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
          <h2 className="text-lg font-semibold text-slate-900">
            {isUrdu ? 'گلستان نیٹ ورک پروفائلز' : 'Gulistan Network Discovery'}
          </h2>
        </div>
        <span className="text-xs text-slate-500">
          {isUrdu
            ? 'صرف منظور شدہ اور محفوظ معلومات'
            : 'Approved safe fields only — no photos or contact details'}
        </span>
      </div>

      <form onSubmit={handleApplyFilters} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <select
          value={gender}
          onChange={(e) => {
            setOffset(0);
            setGender(e.target.value as 'male' | 'female' | '');
          }}
          aria-label={isUrdu ? 'صنف' : 'Gender'}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800"
        >
          <option value="">{isUrdu ? 'تمام اصناف' : 'All genders'}</option>
          <option value="male">{isUrdu ? 'مرد' : 'Male'}</option>
          <option value="female">{isUrdu ? 'خاتون' : 'Female'}</option>
        </select>

        <input
          type="text"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder={isUrdu ? 'شہر' : 'City'}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800"
        />

        <select
          value={maritalStatus}
          onChange={(e) => {
            setOffset(0);
            setMaritalStatus(e.target.value);
          }}
          aria-label={isUrdu ? 'ازدواجی حیثیت' : 'Marital status'}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800"
        >
          <option value="">{isUrdu ? 'ازدواجی حیثیت' : 'All statuses'}</option>
          <option value="never_married">{isUrdu ? 'غیر شادی شدہ' : 'Never married'}</option>
          <option value="divorced">{isUrdu ? 'طلاق یافتہ' : 'Divorced'}</option>
          <option value="widowed">{isUrdu ? 'بیوہ / رنڈوا' : 'Widowed'}</option>
          <option value="khula">{isUrdu ? 'خلع' : 'Khula'}</option>
        </select>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          {isUrdu ? 'تلاش کریں' : 'Search'}
        </button>
      </form>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {isUrdu ? 'پروفائلز لوڈ ہو رہی ہیں...' : 'Loading profiles...'}
        </p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">
          {isUrdu ? 'کوئی موزوں نیٹ ورک پروفائل نہیں ملی۔' : 'No eligible network profiles found.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((profile) => (
            <article
              key={profile.id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold text-slate-900">
                    {profile.referenceCode}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {profile.sourceLabel}
                  </span>
                </div>
                <p className="text-sm text-slate-700">
                  {[
                    profile.gender ? (profile.gender === 'female' ? (isUrdu ? 'خاتون' : 'Female') : isUrdu ? 'مرد' : 'Male') : null,
                    profile.age !== undefined ? `${profile.age} ${isUrdu ? 'سال' : 'yrs'}` : null,
                    profile.heightDisplay || null,
                    profile.currentCity || null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {(profile.educationLevel || profile.occupation || profile.jobTitle) && (
                  <p className="text-xs text-slate-600">
                    {[profile.educationLevel, profile.educationField, profile.occupation, profile.jobTitle]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {(profile.maritalStatus ||
                  profile.religion ||
                  profile.aqeedah ||
                  profile.caste ||
                  profile.subCaste ||
                  profile.companyOrSector ||
                  profile.hometown ||
                  profile.residenceArea ||
                  profile.monthlyIncomePKR !== undefined) && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                    {profile.maritalStatus && (
                      <span className="rounded-md bg-[#F7F3EA] px-2 py-0.5 capitalize">
                        {profile.maritalStatus.replace(/_/g, ' ')}
                      </span>
                    )}
                    {profile.religion && (
                      <span className="rounded-md bg-[#F7F3EA] px-2 py-0.5">{profile.religion}</span>
                    )}
                    {profile.aqeedah && (
                      <span className="rounded-md bg-[#F7F3EA] px-2 py-0.5">{profile.aqeedah}</span>
                    )}
                    {profile.caste && (
                      <span className="rounded-md bg-[#F7F3EA] px-2 py-0.5">
                        {profile.caste}
                        {profile.subCaste ? ` (${profile.subCaste})` : ''}
                      </span>
                    )}
                    {profile.companyOrSector && (
                      <span className="rounded-md bg-[#F7F3EA] px-2 py-0.5">{profile.companyOrSector}</span>
                    )}
                    {profile.hometown && (
                      <span className="rounded-md bg-[#F7F3EA] px-2 py-0.5">
                        {isUrdu ? 'آبائی:' : 'From:'} {profile.hometown}
                      </span>
                    )}
                    {profile.residenceArea && (
                      <span className="rounded-md bg-[#F7F3EA] px-2 py-0.5">{profile.residenceArea}</span>
                    )}
                    {profile.monthlyIncomePKR !== undefined && (
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-800">
                        PKR {profile.monthlyIncomePKR.toLocaleString()}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {onRequestMatch && (
                <button
                  type="button"
                  onClick={() => onRequestMatch(profile)}
                  className="min-h-[44px] w-full rounded-xl bg-blue-700 px-3 text-sm font-medium text-white hover:bg-blue-800"
                >
                  {isUrdu ? 'رشتہ درخواست جمع کروائیں' : 'Request Match Review'}
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      {(offset > 0 || hasMore) && (
        <div className="flex items-center justify-between border-t border-slate-200 pt-3">
          <span className="text-xs text-slate-500">
            {totalCount > 0 ? `${offset + 1}-${Math.min(offset + items.length, totalCount)} / ${totalCount}` : '0'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((prev) => Math.max(prev - pageSize, 0))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 disabled:opacity-40"
              aria-label={isUrdu ? 'پچھلا صفحہ' : 'Previous page'}
            >
              {isUrdu ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
            <button
              type="button"
              disabled={!hasMore || loading}
              onClick={() => setOffset((prev) => prev + pageSize)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 disabled:opacity-40"
              aria-label={isUrdu ? 'اگلا صفحہ' : 'Next page'}
            >
              {isUrdu ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
