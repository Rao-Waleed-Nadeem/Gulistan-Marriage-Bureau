import React, { useCallback, useEffect, useState } from 'react';
import { CheckSquare, Eye, EyeOff, RefreshCw, SlidersHorizontal, Square } from 'lucide-react';
import { Language } from '../../types';
import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  DEFAULT_DISCOVERY_FIELDS,
  DISCOVERY_FIELD_META,
  DiscoveryFieldKey,
} from '../../lib/partnerDiscovery';

interface OwnDiscoveryProfileRow {
  id: string;
  reference_code: string;
  full_name: string;
  display_name: string;
  gender: string;
  age: number;
  marital_status: string;
  current_city: string;
  education_level: string;
  occupation: string;
  status: string;
  partner_discovery_granted: boolean;
  discovery_visible_fields: DiscoveryFieldKey[] | null;
}

type FieldMode = 'all' | 'custom';

interface ShareOwnProfilesPanelProps {
  language: Language;
}

export const ShareOwnProfilesPanel: React.FC<ShareOwnProfilesPanelProps> = ({ language }) => {
  const isUrdu = language === 'ur';
  const [profiles, setProfiles] = useState<OwnDiscoveryProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [fieldMode, setFieldMode] = useState<FieldMode>('all');
  const [bulkFields, setBulkFields] = useState<DiscoveryFieldKey[]>([...DEFAULT_DISCOVERY_FIELDS]);
  const [customFieldsById, setCustomFieldsById] = useState<Record<string, DiscoveryFieldKey[]>>({});
  const [openCustomEditorId, setOpenCustomEditorId] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setError(isUrdu ? 'سرور دستیاب نہیں ہے۔' : 'Backend unavailable.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: rpcErr } = await client.rpc('list_staff_own_discovery_profiles');
      if (rpcErr) throw new Error(rpcErr.message);
      const items = ((data as { items?: OwnDiscoveryProfileRow[] })?.items) || [];
      setProfiles(items);
      const nextCustom: Record<string, DiscoveryFieldKey[]> = {};
      for (const p of items) {
        nextCustom[p.id] =
          Array.isArray(p.discovery_visible_fields) && p.discovery_visible_fields.length > 0
            ? [...p.discovery_visible_fields]
            : [...DEFAULT_DISCOVERY_FIELDS];
      }
      setCustomFieldsById(nextCustom);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load own profiles.');
    } finally {
      setLoading(false);
    }
  }, [isUrdu]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(profiles.map((p) => p.id)));
  const clearSelection = () => {
    setSelectedIds(new Set());
    setOpenCustomEditorId(null);
  };

  const toggleBulkField = (key: DiscoveryFieldKey) => {
    setBulkFields((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleCustomField = (profileId: string, key: DiscoveryFieldKey) => {
    setCustomFieldsById((prev) => {
      const current = prev[profileId] || [...DEFAULT_DISCOVERY_FIELDS];
      const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
      return { ...prev, [profileId]: next };
    });
  };

  const handleSaveVisibility = async (grant: boolean) => {
    const client = getSupabaseClient();
    const ids = Array.from(selectedIds);
    if (!client || ids.length === 0) return;

    setSaving(true);
    setFeedback(null);
    try {
      if (!grant) {
        const { error: rpcErr } = await client.rpc('set_own_profile_discovery_visibility', {
          p_profile_ids: ids,
          p_grant: false,
          p_fields: null,
        });
        if (rpcErr) throw new Error(rpcErr.message);
      } else if (fieldMode === 'all') {
        const fieldsToUse = bulkFields.length > 0 ? bulkFields : DEFAULT_DISCOVERY_FIELDS;
        const { error: rpcErr } = await client.rpc('set_own_profile_discovery_visibility', {
          p_profile_ids: ids,
          p_grant: true,
          p_fields: fieldsToUse,
        });
        if (rpcErr) throw new Error(rpcErr.message);
      } else {
        for (const id of ids) {
          const fieldsForProfile =
            customFieldsById[id]?.length > 0 ? customFieldsById[id] : DEFAULT_DISCOVERY_FIELDS;
          const { error: rpcErr } = await client.rpc('set_own_profile_discovery_visibility', {
            p_profile_ids: [id],
            p_grant: true,
            p_fields: fieldsForProfile,
          });
          if (rpcErr) throw new Error(rpcErr.message);
        }
      }

      setFeedback({
        kind: 'ok',
        text: grant
          ? isUrdu
            ? `${ids.length} پروفائلز بیرونی میچ میکرز کے لیے شیئر کر دی گئیں۔`
            : `Updated and shared ${ids.length} profile${ids.length === 1 ? '' : 's'} with external matchmakers.`
          : isUrdu
            ? `${ids.length} پروفائلز کو بیرونی میچ میکرز سے چھپا دیا گیا۔`
            : `Hid ${ids.length} profile${ids.length === 1 ? '' : 's'} from external matchmakers.`,
      });
      await loadProfiles();
    } catch (err: unknown) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to update visibility.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      className="space-y-5 rounded-3xl border border-[#E7E2D8] bg-white p-5 shadow-sm sm:p-6"
    >
      {/* Header with Top-Right Field Selection Mode Buttons */}
      <div className="flex flex-col gap-4 border-b border-[#E7E2D8] pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="font-serif text-xl font-bold text-[#182848] sm:text-2xl">
            {isUrdu
              ? 'اپنی پروفائلز بیرونی میچ میکرز کو دکھائیں'
              : 'Share Own Profiles to External Matchmakers'}
          </h2>
          <p className="text-xs text-[#68716D]">
            {isUrdu
              ? 'صرف آپ کی اپنی پروفائلز یہاں دکھائی جا رہی ہیں۔ منتخب کریں اور بتائیں کون سی معلومات ظاہر ہوں۔'
              : 'Only your own bureau profiles appear here. Select one, several, or all profiles and choose which safe fields to show.'}
          </p>
        </div>

        {/* Two Top-Right Mode Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFieldMode('all');
              setOpenCustomEditorId(null);
            }}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-bold transition cursor-pointer ${
              fieldMode === 'all'
                ? 'border-[#182848] bg-[#182848] text-white shadow-sm'
                : 'border-[#E7E2D8] bg-[#F7F3EA] text-[#182848] hover:border-[#182848]'
            }`}
          >
            <CheckSquare className="h-4 w-4 text-[#B69A62]" />
            <span>{isUrdu ? 'سب کے لیے فیلڈز' : 'Fields for All'}</span>
          </button>

          <button
            type="button"
            onClick={() => setFieldMode('custom')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-bold transition cursor-pointer ${
              fieldMode === 'custom'
                ? 'border-[#182848] bg-[#182848] text-white shadow-sm'
                : 'border-[#E7E2D8] bg-[#F7F3EA] text-[#182848] hover:border-[#182848]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 text-[#B69A62]" />
            <span>{isUrdu ? 'حسبِ ضرورت فیلڈز' : 'Custom Fields'}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadProfiles()}
            disabled={loading}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E7E2D8] bg-white px-3 text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
            aria-label={isUrdu ? 'تازہ کریں' : 'Refresh'}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Bulk Field Selector (visible when 'Fields for All' mode is selected) */}
      {fieldMode === 'all' && (
        <div className="space-y-2 rounded-2xl border border-[#B69A62]/40 bg-[#F7F3EA]/70 p-4">
          <p className="text-xs font-bold text-[#182848]">
            {isUrdu
              ? 'تمام منتخب پروفائلز کے لیے کون سی فیلڈز دکھانی ہیں:'
              : 'Choose fields to show for ALL selected profiles:'}
          </p>
          <div className="flex flex-wrap gap-2">
            {DISCOVERY_FIELD_META.map((f) => {
              const checked = bulkFields.includes(f.key);
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => toggleBulkField(f.key)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    checked
                      ? 'border-[#182848] bg-[#182848] text-white'
                      : 'border-[#E7E2D8] bg-white text-[#68716D] hover:text-[#182848]'
                  }`}
                >
                  {isUrdu ? f.labelUr : f.labelEn}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[#68716D]">
            {isUrdu
              ? 'ذاتی نام، فون نمبر، ای میل اور تصاویر رازداری کے لیے ہمیشہ پوشیدہ رہتی ہیں۔'
              : 'Names, phone numbers, emails, photos, and internal notes always remain private.'}
          </p>
        </div>
      )}

      {/* Selection Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={selectAll}
            className="min-h-[38px] rounded-xl border border-[#E7E2D8] bg-white px-3 text-xs font-semibold text-[#182848] hover:bg-[#F7F3EA] cursor-pointer"
          >
            {isUrdu ? `سب منتخب کریں (${profiles.length})` : `Select All (${profiles.length})`}
          </button>
          <button
            type="button"
            onClick={clearSelection}
            disabled={selectedIds.size === 0}
            className="min-h-[38px] rounded-xl border border-[#E7E2D8] bg-white px-3 text-xs font-semibold text-[#68716D] hover:bg-[#F7F3EA] disabled:opacity-40 cursor-pointer"
          >
            {isUrdu ? 'انتخاب ختم کریں' : 'Clear Selection'}
          </button>
          <span className="text-xs font-semibold text-[#182848]">
            {selectedIds.size} {isUrdu ? 'منتخب' : 'selected'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving || selectedIds.size === 0}
            onClick={() => void handleSaveVisibility(true)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            <span>{isUrdu ? 'منتخب پروفائلز دکھائیں' : 'Share Selected'}</span>
          </button>
          <button
            type="button"
            disabled={saving || selectedIds.size === 0}
            onClick={() => void handleSaveVisibility(false)}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-40 cursor-pointer"
          >
            <EyeOff className="h-4 w-4" />
            <span>{isUrdu ? 'منتخب چھپائیں' : 'Hide Selected'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading && profiles.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#68716D]">
          {isUrdu ? 'لوڈ ہو رہا ہے...' : 'Loading your profiles...'}
        </p>
      ) : profiles.length === 0 ? (
        <p className="py-10 text-center text-sm text-[#68716D]">
          {isUrdu ? 'آپ کی کوئی ذاتی پروفائل نہیں ملی۔' : 'No own bureau profiles found yet.'}
        </p>
      ) : (
        <div className="space-y-3">
          {profiles.map((p) => {
            const isSelected = selectedIds.has(p.id);
            const customAllowed = fieldMode === 'custom' && isSelected;
            const currentCustomFields = customFieldsById[p.id] || [...DEFAULT_DISCOVERY_FIELDS];

            return (
              <div
                key={p.id}
                className={`rounded-2xl border p-4 transition ${
                  isSelected
                    ? 'border-[#182848] bg-[#F7F3EA]/50'
                    : 'border-[#E7E2D8] bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleSelect(p.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start cursor-pointer"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-5 w-5 shrink-0 text-[#182848]" />
                    ) : (
                      <Square className="h-5 w-5 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#182848]">
                          {p.reference_code}
                        </span>
                        <span className="font-bold text-sm text-[#182848]">
                          {p.full_name || p.display_name}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            p.partner_discovery_granted
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {p.partner_discovery_granted
                            ? isUrdu
                              ? 'پارٹنرز کو ظاہر'
                              : 'Visible to Partners'
                            : isUrdu
                              ? 'پوشیدہ'
                              : 'Hidden'}
                        </span>
                      </div>
                      <p className="text-xs text-[#68716D]">
                        {p.gender} · {p.age} {isUrdu ? 'سال' : 'yrs'} · {p.current_city} ·{' '}
                        {p.education_level} · {p.occupation}
                      </p>
                    </div>
                  </button>

                  {/* Per-profile Custom Fields button — DISABLED unless Custom Fields mode is active AND profile is selected */}
                  <button
                    type="button"
                    disabled={!customAllowed}
                    title={
                      fieldMode !== 'custom'
                        ? isUrdu
                          ? 'پہلے "حسبِ ضرورت فیلڈز" منتخب کریں'
                          : 'Switch to "Custom Fields" mode to customize this profile'
                        : !isSelected
                          ? isUrdu
                            ? 'پہلے اس پروفائل کو منتخب کریں'
                            : 'Select this profile first'
                          : ''
                    }
                    onClick={() =>
                      setOpenCustomEditorId((prev) => (prev === p.id ? null : p.id))
                    }
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                      customAllowed
                        ? 'border-[#182848] bg-white text-[#182848] hover:bg-[#182848] hover:text-white cursor-pointer'
                        : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>
                      {isUrdu
                        ? `فیلڈز منتخب (${currentCustomFields.length})`
                        : `Choose Fields (${currentCustomFields.length})`}
                    </span>
                  </button>
                </div>

                {customAllowed && openCustomEditorId === p.id && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-[#E7E2D8] pt-3">
                    {DISCOVERY_FIELD_META.map((f) => {
                      const checked = currentCustomFields.includes(f.key);
                      return (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => toggleCustomField(p.id, f.key)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            checked
                              ? 'border-[#182848] bg-[#182848] text-white'
                              : 'border-[#E7E2D8] bg-white text-[#68716D] hover:text-[#182848]'
                          }`}
                        >
                          {isUrdu ? f.labelUr : f.labelEn}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
