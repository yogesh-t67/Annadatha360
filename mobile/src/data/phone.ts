/**
 * The 10-digit Indian mobile number in what the farmer typed (+91, a leading 0 and spaces are fine), or null.
 * Same rule as the backend (backend/app/schemas/common.py normalize_indian_mobile).
 */
export function indianMobile(typed: string): string | null {
  let digits = typed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
