import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { Language } from '../../types';
import { AuthSession } from '../../lib/auth';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { evaluatePasswordStrength, MIN_PASSWORD_LENGTH } from '../../lib/passwordPolicy';

interface AccountSettingsPanelProps {
  session: AuthSession | null;
  language: Language;
}

export const AccountSettingsPanel: React.FC<AccountSettingsPanelProps> = ({
  session,
  language,
}) => {
  const isUrdu = language === 'ur';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(newPassword);
  const matchesConfirm = confirmPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const email = session?.user?.email?.trim().toLowerCase();
    if (!email) {
      setError(isUrdu ? 'صارف کا ای میل دستیاب نہیں۔' : 'Authenticated email not found.');
      return;
    }

    if (!currentPassword) {
      setError(isUrdu ? 'موجودہ پاس ورڈ درج کریں۔' : 'Please enter your current password.');
      return;
    }

    if (!strength.valid) {
      setError(
        isUrdu
          ? 'نیا پاس ورڈ تمام شرائط پر پورا اترنا ضروری ہے۔'
          : 'New password must meet all strength requirements.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(isUrdu ? 'نیا اور تصدیقی پاس ورڈ مماثل نہیں۔' : 'New password and confirmation do not match.');
      return;
    }

    if (newPassword === currentPassword) {
      setError(
        isUrdu
          ? 'نیا پاس ورڈ پرانے پاس ورڈ سے مختلف ہونا چاہیے۔'
          : 'New password must be different from your current password.'
      );
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setError(isUrdu ? 'سروس دستیاب نہیں۔' : 'Authentication backend is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Re-authenticate using existing (generated or current) password
      const { error: signInErr } = await client.auth.signInWithPassword({
        email,
        password: currentPassword,
      });

      if (signInErr) {
        setError(
          isUrdu
            ? 'موجودہ پاس ورڈ درست نہیں ہے۔'
            : 'Current password is incorrect.'
        );
        return;
      }

      // 2. Update to new strong password
      const { error: updateErr } = await client.auth.updateUser({
        password: newPassword,
      });

      if (updateErr) {
        setError(updateErr.message);
        return;
      }

      setSuccess(
        isUrdu
          ? 'آپ کا پاس ورڈ کامیابی سے تبدیل کر دیا گیا ہے۔'
          : 'Your password has been updated successfully.'
      );
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setError(isUrdu ? 'پاس ورڈ تبدیل نہیں ہو سکا۔' : 'Could not update password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const ruleRow = (ok: boolean, labelEn: string, labelUr: string) => (
    <li className={`flex items-center gap-2 text-xs ${ok ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
      <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${ok ? 'text-emerald-600' : 'text-slate-300'}`} />
      <span>{isUrdu ? labelUr : labelEn}</span>
    </li>
  );

  return (
    <section
      dir={isUrdu ? 'rtl' : 'ltr'}
      aria-label={isUrdu ? 'اکاؤنٹ سیٹنگز اور پاس ورڈ تبدیل کریں' : 'Account Settings & Change Password'}
      className="max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-[#182848]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isUrdu ? 'اکاؤنٹ سیٹنگز — پاس ورڈ تبدیل کریں' : 'Account Settings — Change Password'}
            </h2>
            <p className="text-xs text-slate-500" dir="ltr">
              {session?.user?.email}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowPasswords((v) => !v)}
          aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          {showPasswords ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-700">
            {isUrdu ? 'موجودہ پاس ورڈ (ای میل والا)' : 'Current Password (generated or existing)'}
          </span>
          <input
            type={showPasswords ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onPaste={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-700">
            {isUrdu ? 'نیا مضبوط پاس ورڈ' : 'New Strong Password'}
          </span>
          <input
            type={showPasswords ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onPaste={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-700">
            {isUrdu ? 'نیا پاس ورڈ دوبارہ درج کریں' : 'Confirm New Password'}
          </span>
          <input
            type={showPasswords ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            onCopy={(e) => e.preventDefault()}
            onCut={(e) => e.preventDefault()}
            onPaste={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900"
          />
        </label>

        <ul className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3">
          {ruleRow(
            strength.minLength,
            `At least ${MIN_PASSWORD_LENGTH} characters`,
            `کم از کم ${MIN_PASSWORD_LENGTH} حروف`
          )}
          {ruleRow(strength.hasLower, 'At least one lowercase letter (a-z)', 'کم از کم ایک چھوٹا حرف (a-z)')}
          {ruleRow(strength.hasUpper, 'At least one uppercase letter (A-Z)', 'کم از کم ایک بڑا حرف (A-Z)')}
          {ruleRow(strength.hasNumber, 'At least one number (0-9)', 'کم از کم ایک ہندسہ (0-9)')}
          {ruleRow(
            strength.hasSpecial,
            'At least one special character (!@#$%...)',
            'کم از کم ایک خاص علامت (!@#$%...)'
          )}
          {ruleRow(matchesConfirm, 'Passwords match', 'دونوں پاس ورڈ مماثل ہیں')}
        </ul>

        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !strength.valid || !matchesConfirm}
          className="min-h-[44px] w-full rounded-xl bg-[#182848] px-4 text-sm font-semibold text-white hover:bg-[#101c34] disabled:opacity-50"
        >
          {submitting
            ? isUrdu
              ? 'اپ ڈیٹ ہو رہا ہے...'
              : 'Updating password...'
            : isUrdu
            ? 'پاس ورڈ تبدیل کریں'
            : 'Update Password'}
        </button>
      </form>
    </section>
  );
};
