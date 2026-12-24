import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { FollowUpItem, Language, ProfileRecord } from '../../types';
import { translations } from '../../i18n/translations';
import { useDialogHistory } from '../../hooks/useDialogHistory';
import {
  Clock,
  Phone,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Calendar,
  Search,
  ArrowLeft,
  ExternalLink,
  Plus,
  Edit3,
  X,
  RotateCcw,
  Ban,
} from 'lucide-react';

interface FollowUpsViewProps {
  followUps: FollowUpItem[];
  profiles: ProfileRecord[];
  language: Language;
  onUpdateFollowUpStatus: (
    id: string,
    status: 'pending' | 'completed',
    completionNotes?: string
  ) => Promise<void> | void;
  onCreateFollowUp?: (itemData: Partial<FollowUpItem>) => Promise<void> | void;
  onUpdateFollowUp?: (id: string, patch: Partial<FollowUpItem>) => Promise<void> | void;
  onViewProfile?: (profile: ProfileRecord) => void;
  onBackToDashboard?: () => void;
}

// Simple everyday follow-up types shown in the dropdown for Nadeem
const FOLLOW_UP_TYPES: Array<{ value: FollowUpItem['type']; labelEn: string; labelUr: string }> = [
  { value: 'initial_consult', labelEn: 'First Call', labelUr: 'پہلی کال / بات چیت' },
  { value: 'proposal_decision', labelEn: 'Rishta Reply', labelUr: 'رشتے کا جواب' },
  { value: 'meeting_arrangement', labelEn: 'Family Meeting', labelUr: 'فیملی ملاقات' },
  { value: 'photo_request', labelEn: 'Photo / Details', labelUr: 'تصویر / تفصیل' },
  { value: 'payment_reminder', labelEn: 'Payment Call', labelUr: 'فیس / ادائیگی' },
];

// Friendly labels for legacy/customer-submitted types if already saved in DB
const LEGACY_TYPE_LABELS: Record<string, { labelEn: string; labelUr: string }> = {
  profile_correction: { labelEn: 'Update Details', labelUr: 'تفصیل درستگی' },
  deactivation_request: { labelEn: 'Close Profile', labelUr: 'پروفائل بند کرنا' },
  photo_consent_change: { labelEn: 'Photo Permission', labelUr: 'تصویر کی اجازت' },
  customer_inquiry: { labelEn: 'Family Question', labelUr: 'فیملی کا سوال' },
};

const getFollowUpTypeLabel = (type: FollowUpItem['type'], isRTL: boolean): string => {
  const found = FOLLOW_UP_TYPES.find((ft) => ft.value === type);
  if (found) return isRTL ? found.labelUr : found.labelEn;
  const legacy = LEGACY_TYPE_LABELS[type];
  if (legacy) return isRTL ? legacy.labelUr : legacy.labelEn;
  return type.replace(/_/g, ' ');
};

const PRIORITY_OPTIONS: Array<{ value: FollowUpItem['priority']; labelEn: string; labelUr: string; badge: string }> = [
  { value: 'urgent', labelEn: 'Urgent', labelUr: 'انتہائی ضروری', badge: 'bg-rose-100 text-rose-900 border-rose-300' },
  { value: 'high', labelEn: 'High', labelUr: 'اہم', badge: 'bg-amber-100 text-amber-900 border-amber-300' },
  { value: 'medium', labelEn: 'Medium', labelUr: 'درمیانی', badge: 'bg-blue-100 text-blue-900 border-blue-300' },
  { value: 'low', labelEn: 'Low', labelUr: 'کم', badge: 'bg-gray-100 text-gray-700 border-gray-300' },
];

// Only WhatsApp, SMS, and Phone Call as requested
const CHANNEL_OPTIONS: Array<{ value: NonNullable<FollowUpItem['notificationChannel']>; labelEn: string; labelUr: string }> = [
  { value: 'phone_call', labelEn: 'Phone Call', labelUr: 'فون کال' },
  { value: 'whatsapp', labelEn: 'WhatsApp', labelUr: 'واٹس ایپ' },
  { value: 'sms', labelEn: 'SMS Message', labelUr: 'ایس ایم ایس' },
];

const formatDateWithDay = (isoDate: string, isRTL: boolean): string => {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return isoDate;
  const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
  if (isNaN(dateObj.getTime())) return isoDate;
  const weekday = new Intl.DateTimeFormat(isRTL ? 'ur-PK' : 'en-US', { weekday: 'long' }).format(dateObj);
  const dateLabel = new Intl.DateTimeFormat(isRTL ? 'ur-PK' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dateObj);
  return `${weekday}, ${dateLabel}`;
};

const parse12HourTime = (timeStr?: string): { hour: string; minute: string; period: 'AM' | 'PM' } => {
  if (!timeStr) return { hour: '10', minute: '00', period: 'AM' };
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return { hour: '10', minute: '00', period: 'AM' };
  return {
    hour: String(Number(match[1])),
    minute: match[2],
    period: match[3].toUpperCase() === 'PM' ? 'PM' : 'AM',
  };
};

const format12HourTime = (hour: string, minute: string, period: 'AM' | 'PM'): string => {
  return `${Number(hour)}:${minute.padStart(2, '0')} ${period}`;
};

// Allow only digits, optional leading '+', and at most one space (no alphabets or other symbols)
const sanitizeContactPhone = (raw: string): string => {
  let cleaned = raw.replace(/[^0-9+ ]/g, '');
  const hasLeadingPlus = cleaned.startsWith('+');
  cleaned = cleaned.replace(/\+/g, '');
  if (hasLeadingPlus) cleaned = `+${cleaned}`;
  const firstSpace = cleaned.indexOf(' ');
  if (firstSpace !== -1) {
    cleaned =
      cleaned.slice(0, firstSpace + 1) +
      cleaned.slice(firstSpace + 1).replace(/ /g, '');
  }
  return cleaned;
};

const isValidContactPhone = (phone: string): boolean => {
  const trimmed = phone.trim();
  if (!/^\+?[0-9]+( [0-9]+)?$/.test(trimmed)) return false;
  const digitCount = trimmed.replace(/\D/g, '').length;
  return digitCount >= 7 && digitCount <= 15;
};

// Local YYYY-MM-DD (avoids UTC off-by-one date near midnight in Pakistan UTC+5)
const getLocalTodayIso = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const toLocalScheduledDateTime = (
  isoDate: string,
  hour: string,
  minute: string,
  period: 'AM' | 'PM'
): Date | null => {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  let hour24 = Number(hour) % 12;
  if (period === 'PM') hour24 += 12;
  const min = Number(minute);
  if (isNaN(hour24) || isNaN(min)) return null;
  const dt = new Date(parts[0], parts[1] - 1, parts[2], hour24, min, 0, 0);
  return isNaN(dt.getTime()) ? null : dt;
};

// Default to the next upcoming 15-minute slot so new follow-ups start in the future
const getNextValidSlot = (): { date: string; hour: string; minute: string; period: 'AM' | 'PM' } => {
  const next = new Date();
  next.setSeconds(0, 0);
  const remainder = next.getMinutes() % 15;
  next.setMinutes(next.getMinutes() + (15 - remainder));
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, '0');
  const d = String(next.getDate()).padStart(2, '0');
  const h24 = next.getHours();
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    date: `${y}-${m}-${d}`,
    hour: String(h12),
    minute: String(next.getMinutes()).padStart(2, '0'),
    period,
  };
};

export const FollowUpsView: React.FC<FollowUpsViewProps> = ({
  followUps,
  profiles,
  language,
  onUpdateFollowUpStatus,
  onCreateFollowUp,
  onUpdateFollowUp,
  onViewProfile,
  onBackToDashboard,
}) => {
  const t = translations[language];
  const isRTL = language === 'ur';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending' | 'due_today' | 'overdue' | 'completed' | 'cancelled'
  >('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | FollowUpItem['priority']>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create / Edit modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FollowUpItem | null>(null);
  const [formProfileId, setFormProfileId] = useState('');
  const [formPersonName, setFormPersonName] = useState('');
  const [formContactPhone, setFormContactPhone] = useState('');
  const [formType, setFormType] = useState<FollowUpItem['type']>('initial_consult');
  const [formPriority, setFormPriority] = useState<FollowUpItem['priority']>('medium');
  const [formDueDate, setFormDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [formHour, setFormHour] = useState('10');
  const [formMinute, setFormMinute] = useState('00');
  const [formPeriod, setFormPeriod] = useState<'AM' | 'PM'>('AM');
  const [formChannel, setFormChannel] = useState<NonNullable<FollowUpItem['notificationChannel']>>('phone_call');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSavingForm, setIsSavingForm] = useState(false);

  // Completion modal state
  const [completingItem, setCompletingItem] = useState<FollowUpItem | null>(null);
  const [completionNotes, setCompletionNotes] = useState('');
  const [isCompleting, setIsCompleting] = useState(false);

  // Browser Back button closes open follow-up dialogs before navigating away
  useDialogHistory(isFormOpen, 'followup-form', () => setIsFormOpen(false));
  useDialogHistory(Boolean(completingItem), 'followup-complete', () => setCompletingItem(null));

  // Always use the real local current date for overdue / due-today classification
  const todayStr = getLocalTodayIso();

  const handleCopyPhone = (id: string, phone: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(phone);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const openCreateModal = () => {
    const slot = getNextValidSlot();
    setEditingItem(null);
    setFormProfileId('');
    setFormPersonName('');
    setFormContactPhone('');
    setFormType('initial_consult');
    setFormPriority('medium');
    setFormDueDate(slot.date);
    setFormHour(slot.hour);
    setFormMinute(slot.minute);
    setFormPeriod(slot.period);
    setFormChannel('phone_call');
    setFormNotes('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (item: FollowUpItem) => {
    const parsedTime = parse12HourTime(item.dueTime);
    setEditingItem(item);
    setFormProfileId(item.profileId || '');
    setFormPersonName(item.personName || '');
    setFormContactPhone(item.contactPhone || '');
    setFormType(item.type);
    setFormPriority(item.priority);
    setFormDueDate(item.dueDate || todayStr);
    setFormHour(parsedTime.hour);
    setFormMinute(parsedTime.minute);
    setFormPeriod(parsedTime.period);
    setFormChannel(
      item.notificationChannel === 'whatsapp' || item.notificationChannel === 'sms' || item.notificationChannel === 'phone_call'
        ? item.notificationChannel
        : 'phone_call'
    );
    setFormNotes(item.notes || '');
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSelectProfile = (selectedId: string) => {
    setFormProfileId(selectedId);
    if (!selectedId) {
      // Switching to New Person / Matchmaker clears fields so Nadeem can enter fresh details
      setFormPersonName('');
      setFormContactPhone('');
      return;
    }
    const match = profiles.find((p) => p.id === selectedId || p.databaseId === selectedId);
    if (match) {
      setFormPersonName(match.contactPerson || match.fullName || match.displayName || '');
      setFormContactPhone(match.contactPhone || '');
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formPersonName.trim()) {
      setFormError(isRTL ? 'رابطہ کرنے والے کا نام درج کریں۔' : 'Contact person name is required.');
      return;
    }
    if (!formContactPhone.trim()) {
      setFormError(isRTL ? 'فون نمبر درج کریں۔' : 'Contact phone number is required.');
      return;
    }
    if (!isValidContactPhone(formContactPhone)) {
      setFormError(
        isRTL
          ? 'فون نمبر میں صرف ہندسے، شروع میں + اور زیادہ سے زیادہ ایک اسپیس کی اجازت ہے۔'
          : 'Contact phone may only contain numbers, an optional leading +, and at most one space (7–15 digits).'
      );
      return;
    }
    if (!formDueDate) {
      setFormError(isRTL ? 'مقررہ تاریخ منتخب کریں۔' : 'Due date is required.');
      return;
    }

    // Disallow scheduling before the current local date and time
    const scheduledDt = toLocalScheduledDateTime(formDueDate, formHour, formMinute, formPeriod);
    if (!scheduledDt || scheduledDt.getTime() < Date.now()) {
      setFormError(
        isRTL
          ? 'فالو اپ کی تاریخ اور وقت گزرے ہوئے نہیں ہو سکتے۔ براہ کرم موجودہ یا آئندہ تاریخ اور وقت منتخب کریں۔'
          : 'Follow-up date and time cannot be in the past. Please choose a future date and time.'
      );
      return;
    }

    setIsSavingForm(true);
    const dueTimeFormatted = format12HourTime(formHour, formMinute, formPeriod);
    try {
      if (editingItem && onUpdateFollowUp) {
        await onUpdateFollowUp(editingItem.id, {
          personName: formPersonName.trim(),
          contactPhone: formContactPhone.trim(),
          type: formType,
          priority: formPriority,
          dueDate: formDueDate,
          dueTime: dueTimeFormatted,
          notificationChannel: formChannel,
          notes: formNotes.trim(),
        });
      } else if (onCreateFollowUp) {
        await onCreateFollowUp({
          profileId: formProfileId || undefined,
          personName: formPersonName.trim(),
          contactPhone: formContactPhone.trim(),
          type: formType,
          priority: formPriority,
          dueDate: formDueDate,
          dueTime: dueTimeFormatted,
          notificationChannel: formChannel,
          notes: formNotes.trim(),
        });
      }
      setIsFormOpen(false);
    } catch (err: any) {
      setFormError(err?.message || (isRTL ? 'فالو اپ محفوظ نہ ہو سکا۔' : 'Failed to save follow-up.'));
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleConfirmComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingItem) return;
    setIsCompleting(true);
    try {
      await onUpdateFollowUpStatus(
        completingItem.id,
        'completed',
        completionNotes.trim() || undefined
      );
      setCompletingItem(null);
      setCompletionNotes('');
    } finally {
      setIsCompleting(false);
    }
  };

  // Classify follow up date relative to today
  const getFollowUpTiming = (item: FollowUpItem) => {
    if (item.status === 'completed') {
      return {
        type: 'completed',
        label: isRTL ? 'مکمل شدہ' : 'Completed',
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      };
    }
    if (item.status === 'cancelled') {
      return {
        type: 'cancelled',
        label: isRTL ? 'منسوخ شدہ' : 'Cancelled',
        badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
      };
    }
    if (item.dueDate < todayStr) {
      return {
        type: 'overdue',
        label: isRTL ? 'تاریخ گزر چکی (فوری توجہ)' : 'Overdue — Needs Action',
        badgeClass: 'bg-rose-100 text-rose-900 border-rose-300 ring-1 ring-rose-400',
      };
    }
    if (item.dueDate === todayStr) {
      return {
        type: 'today',
        label: isRTL ? 'آج مطلوب' : 'Due Today',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 font-bold ring-1 ring-amber-400',
      };
    }
    return {
      type: 'upcoming',
      label: isRTL ? 'آئندہ' : 'Upcoming',
      badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
    };
  };

  // Filter follow-up items
  const filteredItems = followUps.filter((item) => {
    const timing = getFollowUpTiming(item);

    if (statusFilter === 'pending' && item.status !== 'pending' && item.status !== 'overdue') return false;
    if (statusFilter === 'completed' && item.status !== 'completed') return false;
    if (statusFilter === 'cancelled' && item.status !== 'cancelled') return false;
    if (statusFilter === 'overdue' && timing.type !== 'overdue') return false;
    if (statusFilter === 'due_today' && timing.type !== 'today') return false;

    if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = item.personName.toLowerCase().includes(q);
      const matchPhone = item.contactPhone.toLowerCase().includes(q);
      const matchNotes = item.notes.toLowerCase().includes(q);
      const matchId = item.id.toLowerCase().includes(q);
      if (!matchName && !matchPhone && !matchNotes && !matchId) return false;
    }

    return true;
  });

  const overdueCount = followUps.filter(
    (f) => f.status !== 'completed' && f.status !== 'cancelled' && f.dueDate < todayStr
  ).length;
  const dueTodayCount = followUps.filter(
    (f) => f.status !== 'completed' && f.status !== 'cancelled' && f.dueDate === todayStr
  ).length;
  const pendingTotal = followUps.filter((f) => f.status === 'pending' || f.status === 'overdue').length;
  const completedCount = followUps.filter((f) => f.status === 'completed').length;
  const cancelledCount = followUps.filter((f) => f.status === 'cancelled').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E7E2D8] pb-6">
        <div>
          {onBackToDashboard && (
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#68716D] hover:text-[#182848] transition-colors mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              <span>{isRTL ? 'ڈیش بورڈ پر واپس جائیں' : 'Back to Dashboard'}</span>
            </button>
          )}
          <h1 className="font-serif text-2xl sm:text-3xl lg:text-4xl font-bold text-[#182848]">
            {isRTL ? 'فالو اپس اور کسٹمر رابطہ ڈیسک' : 'Customer Follow-ups & Direct Calling Desk'}
          </h1>
          <p className="text-sm sm:text-base text-[#68716D] mt-1 max-w-3xl leading-relaxed">
            {isRTL
              ? 'صارفین اور امیدواروں سے روزمرہ رابطے، ملاقات کے نظام الاوقات اور بر وقت یاد دہانیوں کا منظم انتظام۔'
              : 'Daily operational contact logs, scheduled family meetings, verification status, and pending introductions.'}
          </p>
        </div>

        {/* Status Highlights & Add Follow-Up Button */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {overdueCount > 0 && (
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold shadow-xs">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>{overdueCount} {isRTL ? 'تاریخ گزر چکی' : 'Overdue'}</span>
            </div>
          )}
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm font-bold shadow-xs">
            <Clock className="w-4 h-4 text-amber-600" />
            <span>{dueTodayCount} {isRTL ? 'آج مطلوب' : 'Due Today'}</span>
          </div>
          {onCreateFollowUp && (
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#182848] hover:bg-[#283848] text-white text-xs sm:text-sm font-bold shadow-md transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#B69A62]" />
              <span>{isRTL ? 'نیا فالو اپ شامل کریں' : 'Add Follow-Up'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 sm:p-5 rounded-3xl bg-white border border-[#E7E2D8] shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3.5 h-5 w-5 text-[#486878]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isRTL
                  ? 'گاہک کے نام، فون نمبر، آئی ڈی یا تفصیلات سے تلاش کریں...'
                  : 'Search by customer name, phone number, ID, or notes...'
              }
              className="w-full py-3 pl-11 pr-4 rounded-2xl border border-[#E7E2D8] text-sm text-[#252E2C] placeholder-[#88A8A8] focus:outline-none focus:ring-2 focus:ring-[#182848] bg-[#F7F3EA]/40"
            />
          </div>

          {/* Priority Filter */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | FollowUpItem['priority'])}
            className="min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-[#E7E2D8] text-xs sm:text-sm font-semibold text-[#182848] bg-[#F7F3EA]/40 focus:outline-none focus:ring-2 focus:ring-[#182848]"
          >
            <option value="all">
              {isRTL ? `تمام ترجیحات (${followUps.length})` : `All Priorities (${followUps.length})`}
            </option>
            {PRIORITY_OPTIONS.map((p) => {
              const count = followUps.filter((f) => f.priority === p.value).length;
              return (
                <option key={p.value} value={p.value}>
                  {isRTL ? `${p.labelUr} (${count})` : `${p.labelEn} (${count})`}
                </option>
              );
            })}
          </select>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { id: 'all', label: isRTL ? 'تمام' : 'All', count: followUps.length },
            { id: 'due_today', label: isRTL ? 'آج مطلوب' : 'Due Today', count: dueTodayCount },
            { id: 'overdue', label: isRTL ? 'تاریخ گزر چکی' : 'Overdue', count: overdueCount },
            { id: 'pending', label: isRTL ? 'زیرِ التواء' : 'Pending', count: pendingTotal },
            { id: 'completed', label: isRTL ? 'مکمل شدہ' : 'Completed', count: completedCount },
            { id: 'cancelled', label: isRTL ? 'منسوخ شدہ' : 'Cancelled', count: cancelledCount },
          ].map((tab) => {
            const isActive = statusFilter === tab.id;
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#182848] text-white shadow-sm ring-1 ring-white/20'
                    : 'bg-[#F7F3EA] text-[#68716D] hover:text-[#182848] hover:bg-[#E7E2D8]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`ms-1.5 px-1.5 py-0.5 rounded-full text-[11px] ${
                    isActive ? 'bg-white/20 text-white' : 'bg-black/5 text-[#68716D]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cards List */}
      <div className="space-y-4">
        {filteredItems.length > 0 ? (
          filteredItems.map((item) => {
            const timing = getFollowUpTiming(item);
            const associatedProfile = profiles.find(
              (p) => p.id === item.profileId || (p.databaseId && p.databaseId === item.profileId)
            );
            const priorityMeta =
              PRIORITY_OPTIONS.find((p) => p.value === item.priority) || PRIORITY_OPTIONS[2];
            const typeMeta = FOLLOW_UP_TYPES.find((ft) => ft.value === item.type);

            return (
              <div
                key={item.id}
                className={`p-5 sm:p-6 rounded-3xl border transition-all shadow-sm hover:shadow-md ${
                  timing.type === 'overdue'
                    ? 'bg-rose-50/40 border-rose-200'
                    : timing.type === 'today'
                    ? 'bg-amber-50/40 border-amber-200'
                    : 'bg-white border-[#E7E2D8]'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  {/* Left Column */}
                  <div className="space-y-2.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#182848]/10 text-[#182848]">
                        {item.id}
                      </span>
                      <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#182848] tracking-tight">
                        {item.personName}
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${timing.badgeClass}`}
                      >
                        {timing.type === 'overdue' && <AlertTriangle className="w-3.5 h-3.5 text-rose-700" />}
                        {timing.type === 'today' && <Clock className="w-3.5 h-3.5 text-amber-700" />}
                        {timing.type === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />}
                        {timing.type === 'cancelled' && <Ban className="w-3.5 h-3.5 text-gray-600" />}
                        <span>{timing.label}</span>
                      </span>

                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${priorityMeta.badge}`}>
                        {isRTL ? priorityMeta.labelUr : priorityMeta.labelEn}
                      </span>

                      <span className="px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-[#F7F3EA] text-[#587888] border border-[#E7E2D8]">
                        {getFollowUpTypeLabel(item.type, isRTL)}
                      </span>
                    </div>

                    {/* Phone, Copy, Due Date */}
                    <div className="flex items-center gap-3 flex-wrap">
                      <a
                        href={`tel:${item.contactPhone}`}
                        dir="ltr"
                        className="inline-flex items-center gap-2 text-base sm:text-lg font-mono font-bold text-[#182848] hover:text-blue-700 hover:underline bg-[#F7F3EA] px-3.5 py-1 rounded-xl border border-[#E7E2D8]"
                        title={isRTL ? 'کال کرنے کے لیے کلک کریں' : 'Click to call via mobile dialer'}
                      >
                        <Phone className="w-4 h-4 text-[#B69A62]" />
                        <span>{item.contactPhone}</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => handleCopyPhone(item.id, item.contactPhone)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#68716D] hover:text-[#182848] px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 transition-colors cursor-pointer"
                        title={isRTL ? 'نمبر کاپی کریں' : 'Copy phone number'}
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700 font-bold">{t.copied || 'Copied!'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#587888]" />
                            <span>{t.copyPhone || 'Copy'}</span>
                          </>
                        )}
                      </button>

                      <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#68716D]">
                        <Calendar className="w-4 h-4 text-[#B69A62]" />
                        <span>
                          {isRTL ? 'تاریخ اور دن:' : 'Date & Day:'}{' '}
                          <strong className="text-[#182848]">
                            {formatDateWithDay(item.dueDate, isRTL)}
                          </strong>
                          {item.dueTime && (
                            <span dir="ltr" className="ms-1.5 px-2 py-0.5 rounded-lg bg-[#182848]/10 text-[#182848] font-mono text-xs font-bold">
                              {item.dueTime}
                            </span>
                          )}
                        </span>
                      </span>
                    </div>

                    {item.notes && (
                      <p className="text-sm sm:text-base text-[#252E2C] bg-white/70 p-3.5 rounded-2xl border border-[#E7E2D8] leading-relaxed italic whitespace-pre-line">
                        "{item.notes}"
                      </p>
                    )}
                  </div>

                  {/* Right Column: Actions */}
                  <div className="flex flex-row flex-wrap lg:flex-col items-center lg:items-end gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#E7E2D8]">
                    <a
                      href={`tel:${item.contactPhone}`}
                      className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 cursor-pointer whitespace-nowrap min-w-[140px]"
                    >
                      <Phone className="w-4 h-4" />
                      <span>{t.callCustomer || (isRTL ? 'کال کریں' : 'Call Customer')}</span>
                    </a>

                    {item.status !== 'completed' && item.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompletingItem(item);
                          setCompletionNotes('');
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-[#182848] hover:bg-[#283848] text-white text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap min-w-[140px]"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#B69A62]" />
                        <span>{isRTL ? 'مکمل قرار دیں' : 'Mark Completed'}</span>
                      </button>
                    )}

                    <div className="flex items-center gap-2">
                      {onUpdateFollowUp && item.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F7F3EA] hover:bg-[#E7E2D8] text-[#182848] text-xs font-semibold cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{isRTL ? 'ترمیم' : 'Edit'}</span>
                        </button>
                      )}

                      {item.status === 'pending' && onUpdateFollowUp && (
                        <button
                          type="button"
                          onClick={() => onUpdateFollowUp(item.id, { status: 'cancelled' })}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-semibold cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>{isRTL ? 'منسوخ' : 'Cancel'}</span>
                        </button>
                      )}

                      {item.status === 'cancelled' && onUpdateFollowUp && (
                        <button
                          type="button"
                          onClick={() => onUpdateFollowUp(item.id, { status: 'pending' })}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{isRTL ? 'دوبارہ کھولیں' : 'Reopen'}</span>
                        </button>
                      )}
                    </div>

                    {associatedProfile && onViewProfile && (
                      <button
                        type="button"
                        onClick={() => onViewProfile(associatedProfile)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#182848] hover:text-blue-700 hover:underline cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#B69A62]" />
                        <span>{isRTL ? 'امیدوار کا پروفائل دیکھیں' : 'View Candidate Profile'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="py-16 text-center rounded-3xl bg-white border border-[#E7E2D8] p-8 shadow-sm">
            <Clock className="mx-auto h-12 w-12 text-[#88A8A8] mb-3" />
            <h3 className="font-serif text-xl font-bold text-[#182848] mb-1">
              {isRTL ? 'کوئی فالو اپ ریکارڈ نہیں ملا' : 'No Matching Follow-ups Found'}
            </h3>
            <p className="text-xs sm:text-sm text-[#68716D] max-w-sm mx-auto mb-4">
              {isRTL
                ? 'مطلوبہ فلٹرز کو تبدیل کریں یا نیا فالو اپ شامل کریں۔'
                : 'Adjust your search filters or schedule a new follow-up task.'}
            </p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setPriorityFilter('all');
                }}
                className="px-5 py-2.5 rounded-full bg-[#182848] text-white text-xs font-semibold hover:bg-[#283848] transition-colors cursor-pointer"
              >
                {t.btnResetFilters || 'Reset Filters'}
              </button>
              {onCreateFollowUp && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-5 py-2.5 rounded-full border border-[#182848] text-[#182848] text-xs font-semibold hover:bg-[#F7F3EA] transition-colors cursor-pointer"
                >
                  {isRTL ? 'نیا فالو اپ شامل کریں' : 'Add Follow-Up'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Follow-Up Modal (Portaled above header stacking context) */}
      {isFormOpen && typeof document !== 'undefined' && document.body &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            role="dialog"
            aria-modal="true"
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <div className="w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col rounded-3xl bg-[#FFFEFA] border border-[#B69A62]/40 shadow-2xl overflow-hidden">
              <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-[#E7E2D8] bg-[#FFFEFA]">
              <h3 className="font-serif text-xl font-bold text-[#182848]">
                {editingItem
                  ? isRTL
                    ? 'فالو اپ میں ترمیم کریں'
                    : 'Edit Follow-Up'
                  : isRTL
                  ? 'نیا فالو اپ شامل کریں'
                  : 'Add New Follow-Up'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-2 rounded-full text-[#68716D] hover:bg-gray-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-6 space-y-4 text-xs sm:text-sm max-h-[80dvh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                  {formError}
                </div>
              )}

              {!editingItem && (
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'کس کے لیے کال / فالو اپ ہے؟' : 'Who is this follow-up for?'}
                  </label>
                  <select
                    value={formProfileId}
                    onChange={(e) => handleSelectProfile(e.target.value)}
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  >
                    <option value="">
                      {isRTL
                        ? 'نیا شخص / رشتہ کرانے والا (خود لکھیں)'
                        : 'New Person / Matchmaker (Enter Manually)'}
                    </option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.id} — {p.contactPerson || p.displayName || p.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-between -mt-2">
                <span className="text-[11px] text-[#68716D]">
                  {isRTL
                    ? 'رجسٹرڈ پروفائل منتخب کرنے پر نام اور نمبر خود آ جائے گا'
                    : 'Selecting a profile auto-fills name & phone; you can clear and edit anytime'}
                </span>
                {(formPersonName || formContactPhone || formProfileId) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormProfileId('');
                      setFormPersonName('');
                      setFormContactPhone('');
                    }}
                    className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer shrink-0 ms-2"
                  >
                    {isRTL ? 'صاف کریں' : 'Clear'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'رابطہ شخص کا نام *' : 'Contact Person *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formPersonName}
                    onChange={(e) => setFormPersonName(e.target.value)}
                    placeholder={isRTL ? 'مثلاً والد / نمائندہ' : 'e.g. Father / Representative'}
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'فون نمبر *' : 'Contact Phone *'}
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    required
                    value={formContactPhone}
                    onChange={(e) => setFormContactPhone(sanitizeContactPhone(e.target.value))}
                    placeholder="+92 3001234567"
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'فالو اپ کی قسم' : 'Follow-Up Type'}
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as FollowUpItem['type'])}
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  >
                    {FOLLOW_UP_TYPES.map((ft) => (
                      <option key={ft.value} value={ft.value}>
                        {isRTL ? ft.labelUr : ft.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'ترجیح' : 'Priority'}
                  </label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as FollowUpItem['priority'])}
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {isRTL ? p.labelUr : p.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'مقررہ تاریخ اور دن *' : 'Date & Day *'}
                  </label>
                  <input
                    type="date"
                    required
                    min={todayStr}
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  />
                  {formDueDate && (
                    <p className="mt-1 text-xs font-bold text-[#182848]">
                      {isRTL ? 'دن:' : 'Day:'} {formatDateWithDay(formDueDate, isRTL)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'وقت (12 گھنٹے AM / PM)' : 'Time (12-Hour AM / PM)'}
                  </label>
                  <div className="grid grid-cols-3 gap-2" dir="ltr">
                    <select
                      value={formHour}
                      onChange={(e) => setFormHour(e.target.value)}
                      className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white font-semibold"
                      aria-label="Hour"
                    >
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                    <select
                      value={formMinute}
                      onChange={(e) => setFormMinute(e.target.value)}
                      className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white font-semibold"
                      aria-label="Minute"
                    >
                      {['00', '15', '30', '45'].map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                    <select
                      value={formPeriod}
                      onChange={(e) => setFormPeriod(e.target.value as 'AM' | 'PM')}
                      className="rounded-xl border border-[#E7E2D8] p-2.5 bg-white font-semibold"
                      aria-label="AM or PM"
                    >
                      <option value="AM">AM</option>
                      <option value="PM">PM</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#182848] mb-1">
                    {isRTL ? 'رابطے / یاد دہانی کا طریقہ' : 'Reminder Channel'}
                  </label>
                  <select
                    value={formChannel}
                    onChange={(e) =>
                      setFormChannel(e.target.value as NonNullable<FollowUpItem['notificationChannel']>)
                    }
                    className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                  >
                    {CHANNEL_OPTIONS.map((ch) => (
                      <option key={ch.value} value={ch.value}>
                        {isRTL ? ch.labelUr : ch.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#182848] mb-1">
                  {isRTL ? 'تفصیل / نوٹس' : 'Notes'}
                </label>
                <textarea
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder={isRTL ? 'کال کا مقصد یا اہم نکات لکھیں...' : 'Add purpose of call or important details...'}
                  className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E7E2D8] text-xs font-semibold cursor-pointer"
                >
                  {t.btnCancel}
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#182848] hover:bg-[#283848] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {isSavingForm
                    ? isRTL
                      ? 'محفوظ ہو رہا ہے...'
                      : 'Saving...'
                    : editingItem
                    ? isRTL
                      ? 'تبدیلیاں محفوظ کریں'
                      : 'Save Changes'
                    : isRTL
                    ? 'فالو اپ شامل کریں'
                    : 'Create Follow-Up'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Complete Follow-Up Modal with Optional Resolution Notes (Portaled above header stacking context) */}
      {completingItem && typeof document !== 'undefined' && document.body &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            role="dialog"
            aria-modal="true"
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <div className="w-full max-w-md max-h-[calc(100dvh-2rem)] flex flex-col rounded-3xl bg-[#FFFEFA] border border-[#B69A62]/40 shadow-2xl overflow-hidden">
              <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-[#E7E2D8] bg-[#FFFEFA]">
              <h3 className="font-serif text-lg font-bold text-[#182848]">
                {isRTL ? 'فالو اپ مکمل قرار دیں' : 'Mark Follow-Up Completed'}
              </h3>
              <button
                type="button"
                onClick={() => setCompletingItem(null)}
                className="p-2 rounded-full text-[#68716D] hover:bg-gray-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmComplete} className="p-6 space-y-4 text-xs sm:text-sm">
              <p className="text-[#68716D]">
                {isRTL
                  ? `${completingItem.personName} کے ساتھ رابطے کا خلاصہ درج کریں (اختیاری)۔`
                  : `Add optional outcome/resolution notes for ${completingItem.personName}.`}
              </p>
              <textarea
                rows={3}
                value={completionNotes}
                onChange={(e) => setCompletionNotes(e.target.value)}
                placeholder={isRTL ? 'مثلاً فیملی نے ملاقات کی تصدیق کر دی...' : 'e.g. Family confirmed meeting for Saturday...'}
                className="w-full rounded-xl border border-[#E7E2D8] p-2.5 bg-white"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompletingItem(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E7E2D8] text-xs font-semibold cursor-pointer"
                >
                  {t.btnCancel}
                </button>
                <button
                  type="submit"
                  disabled={isCompleting}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {isCompleting
                    ? isRTL
                      ? 'محفوظ ہو رہا ہے...'
                      : 'Completing...'
                    : isRTL
                    ? 'مکمل محفوظ کریں'
                    : 'Confirm Completed'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
