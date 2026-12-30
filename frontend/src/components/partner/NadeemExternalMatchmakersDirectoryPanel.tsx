import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Info, RefreshCw, Users } from 'lucide-react';
import { Language } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  DirectoryMatchmakerRecord,
  formatDirectoryTimestamp,
  FullProfileFieldsGrid,
} from './NadeemPartnerApprovalsPanel';

interface NadeemExternalMatchmakersDirectoryPanelProps {
  language: Language;
}

export const NadeemExternalMatchmakersDirectoryPanel: React.FC<
  NadeemExternalMatchmakersDirectoryPanelProps
> = ({ language }) => {
  const isUrdu = language === 'ur';
  const [matchmakers, setMatchmakers] = useState<DirectoryMatchmakerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'none' | 'details' | 'profiles'>('none');
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setError(isUrdu ? 'سرور دستیاب نہیں ہے۔' : 'Backend unavailable.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await client.rpc('list_external_matchmakers_directory');
      if (rpcErr) throw new Error(rpcErr.message);
      setMatchmakers(((data as { items?: DirectoryMatchmakerRecord[] })?.items) || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load external matchmakers.');
    } finally {
      setLoading(false);
    }
  }, [isUrdu]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const selectedMatchmaker = useMemo(
    () => matchmakers.find((m) => m.id === selectedId) || null,
    [matchmakers, selectedId]
  );

  const selectedProfile = useMemo(
    () => selectedMatchmaker?.profiles?.find((p) => p.id === selectedProfileId) || null,
    [selectedMatchmaker, selectedProfileId]
  );

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="space-y-5 rounded-3xl border border-[#E7E2D8] bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#182848] text-[#B69A62]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-serif text-xl font-bold text-[#182848] sm:text-2xl">
              {isUrdu ? 'بیرونی میچ میکرز ڈائریکٹری' : 'External Matchmakers Directory'}
            </h2>
            <p className="text-xs text-[#68716D]">
              {isUrdu
                ? 'کسی بھی میچ میکر پر کلک کریں اور اس کی مکمل تفصیلات یا تمام پروفائلز دیکھیں۔'
                : 'Select any external matchmaker to view full details (including join date) or all their submitted profiles.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadDirectory()}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2D8] bg-white px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{isUrdu ? 'تازہ کریں' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading && matchmakers.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#68716D]">
          {isUrdu ? 'لوڈ ہو رہا ہے...' : 'Loading external matchmakers...'}
        </p>
      ) : selectedMatchmaker && viewMode === 'profiles' && selectedProfile ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedProfileId(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2D8] px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>
              {isUrdu
                ? `${selectedMatchmaker.contact_person} کی تمام پروفائلز`
                : `Back to ${selectedMatchmaker.contact_person}'s Profiles`}
            </span>
          </button>
          <FullProfileFieldsGrid
            profile={selectedProfile}
            matchmaker={selectedMatchmaker}
            isUrdu={isUrdu}
          />
        </div>
      ) : selectedMatchmaker && viewMode !== 'none' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setViewMode('none');
                setSelectedProfileId(null);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E7E2D8] px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{isUrdu ? 'تمام میچ میکرز' : 'Back to Directory'}</span>
            </button>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedProfileId(null);
                  setViewMode('details');
                }}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer ${
                  viewMode === 'details'
                    ? 'bg-[#182848] text-white'
                    : 'border border-[#E7E2D8] bg-white text-[#182848]'
                }`}
              >
                <Info className="h-4 w-4" />
                {isUrdu ? 'مکمل تفصیلات' : 'Details'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedProfileId(null);
                  setViewMode('profiles');
                }}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold cursor-pointer ${
                  viewMode === 'profiles'
                    ? 'bg-[#182848] text-white'
                    : 'border border-[#E7E2D8] bg-white text-[#182848]'
                }`}
              >
                <Users className="h-4 w-4" />
                {isUrdu ? 'تمام پروفائلز' : `All Profiles (${selectedMatchmaker.profiles.length})`}
              </button>
            </div>
          </div>

          {viewMode === 'details' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                [isUrdu ? 'نام' : 'Contact Person', selectedMatchmaker.contact_person],
                [isUrdu ? 'کوڈ' : 'Partner Code', selectedMatchmaker.code],
                [isUrdu ? 'ایجنسی / بیورو' : 'Agency / Bureau', selectedMatchmaker.agency_name],
                [isUrdu ? 'شہر' : 'City', selectedMatchmaker.city],
                [isUrdu ? 'حیثیت' : 'Status', selectedMatchmaker.status],
                [isUrdu ? 'فون' : 'Phone', selectedMatchmaker.phone],
                [isUrdu ? 'ای میل' : 'Email', selectedMatchmaker.email || '—'],
                [
                  isUrdu ? 'کمیشن ماڈل' : 'Commission Model',
                  selectedMatchmaker.commission_model || '—',
                ],
                [isUrdu ? 'شمولیت کی تاریخ' : 'Joined At', formatDirectoryTimestamp(selectedMatchmaker.joined_at)],
                [isUrdu ? 'آخری اپ ڈیٹ' : 'Last Updated', formatDirectoryTimestamp(selectedMatchmaker.updated_at)],
                [isUrdu ? 'کل پروفائلز' : 'Total Profiles', String(selectedMatchmaker.profiles.length)],
                [isUrdu ? 'منظور شدہ' : 'Approved', String(selectedMatchmaker.approved_count)],
                [isUrdu ? 'زیرِ جائزہ' : 'Pending Review', String(selectedMatchmaker.pending_count)],
                [isUrdu ? 'مسترد / غیر فعال' : 'Rejected / Inactive', String(selectedMatchmaker.rejected_count)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-[#E7E2D8] bg-[#F7F3EA]/40 p-3">
                  <span className="block text-[11px] font-medium text-[#68716D]">{label}</span>
                  <span className="mt-0.5 block break-words text-sm font-semibold text-[#182848]">
                    {value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {viewMode === 'profiles' && (
            selectedMatchmaker.profiles.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E7E2D8] py-10 text-center text-sm text-[#68716D]">
                {isUrdu
                  ? 'اس میچ میکر نے ابھی تک کوئی پروفائل جمع نہیں کروائی۔'
                  : 'This matchmaker has not submitted any profiles yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {selectedMatchmaker.profiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProfileId(p.id)}
                    className="flex flex-col items-start gap-1 rounded-2xl border border-[#E7E2D8] bg-white p-4 text-start transition hover:border-[#182848] hover:shadow-sm cursor-pointer"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#182848]">
                        {p.reference_code}
                      </span>
                      <span className="rounded-full bg-[#F7F3EA] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#182848]">
                        {p.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-[#182848]">
                      {p.full_name || p.display_name}
                    </p>
                    <p className="text-xs text-[#68716D]">
                      {p.gender} · {p.age} {isUrdu ? 'سال' : 'yrs'} · {p.current_city}
                    </p>
                    <p className="text-[11px] text-[#68716D]">
                      {isUrdu ? 'درج:' : 'Created:'} {formatDirectoryTimestamp(p.created_at)}
                    </p>
                  </button>
                ))}
              </div>
            )
          )}
        </div>
      ) : matchmakers.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#68716D]">
          {isUrdu ? 'کوئی بیرونی میچ میکر موجود نہیں ہے۔' : 'No external matchmakers found.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {matchmakers.map((mm) => (
            <div
              key={mm.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E7E2D8] bg-[#F7F3EA]/40 p-5 shadow-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-base font-bold text-[#182848]">
                    {mm.contact_person}
                  </span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#182848]">
                    {mm.status}
                  </span>
                </div>
                <p className="text-xs text-[#68716D]">
                  {mm.agency_name} · {mm.city}
                </p>
                <p className="font-mono text-[11px] text-[#68716D]">{mm.code}</p>
                <p className="text-[11px] text-[#68716D]">
                  {isUrdu ? 'شمولیت:' : 'Joined:'} {formatDirectoryTimestamp(mm.joined_at)}
                </p>
                <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                    {mm.approved_count} {isUrdu ? 'منظور' : 'approved'}
                  </span>
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                    {mm.pending_count} {isUrdu ? 'زیرِ جائزہ' : 'pending'}
                  </span>
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-[#E7E2D8]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(mm.id);
                    setSelectedProfileId(null);
                    setViewMode('details');
                  }}
                  className="flex-1 min-h-[40px] rounded-xl border border-[#182848] bg-white px-3 text-xs font-bold text-[#182848] hover:bg-[#182848] hover:text-white transition cursor-pointer"
                >
                  {isUrdu ? 'تفصیلات' : 'Details'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(mm.id);
                    setSelectedProfileId(null);
                    setViewMode('profiles');
                  }}
                  className="flex-1 min-h-[40px] rounded-xl bg-[#182848] px-3 text-xs font-bold text-white hover:bg-[#283848] transition cursor-pointer"
                >
                  {isUrdu
                    ? `پروفائلز (${mm.profiles.length})`
                    : `All Profiles (${mm.profiles.length})`}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
