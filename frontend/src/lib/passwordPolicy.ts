/**
 * Strict password policy for account password updates (External Matchmaker & Staff).
 * Requirements:
 *   - Minimum 10 characters (max 128)
 *   - At least one lowercase letter (a-z)
 *   - At least one uppercase letter (A-Z)
 *   - At least one number (0-9)
 *   - At least one special character
 */

export interface PasswordRuleResult {
  minLength: boolean;
  hasLower: boolean;
  hasUpper: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  valid: boolean;
}

export const MIN_PASSWORD_LENGTH = 10;

export function evaluatePasswordStrength(password: string): PasswordRuleResult {
  const value = password || '';
  const minLength = value.length >= MIN_PASSWORD_LENGTH && value.length <= 128;
  const hasLower = /[a-z]/.test(value);
  const hasUpper = /[A-Z]/.test(value);
  const hasNumber = /[0-9]/.test(value);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(value);

  return {
    minLength,
    hasLower,
    hasUpper,
    hasNumber,
    hasSpecial,
    valid: minLength && hasLower && hasUpper && hasNumber && hasSpecial,
  };
}
