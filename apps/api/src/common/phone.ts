/**
 * Country dial codes for visitor mobiles and Dial4SMS.
 * India stays stored as 10 digits for existing rows; other countries use +{dial}{national}.
 */

export type DialCountry = {
  code: string;
  dial: string;
  label: string;
  /** Inclusive national-number length range (digits only). */
  minLen: number;
  maxLen: number;
  /** Optional tighter check for the national part. */
  nationalOk?: (national: string) => boolean;
};

export const DIAL_COUNTRIES: DialCountry[] = [
  { code: 'IN', dial: '91', label: 'India (+91)', minLen: 10, maxLen: 10, nationalOk: (n) => /^[6-9]\d{9}$/.test(n) },
  { code: 'AE', dial: '971', label: 'UAE (+971)', minLen: 8, maxLen: 9 },
  { code: 'SA', dial: '966', label: 'Saudi Arabia (+966)', minLen: 8, maxLen: 9 },
  { code: 'QA', dial: '974', label: 'Qatar (+974)', minLen: 8, maxLen: 8 },
  { code: 'OM', dial: '968', label: 'Oman (+968)', minLen: 8, maxLen: 8 },
  { code: 'KW', dial: '965', label: 'Kuwait (+965)', minLen: 8, maxLen: 8 },
  { code: 'BH', dial: '973', label: 'Bahrain (+973)', minLen: 8, maxLen: 8 },
  { code: 'SG', dial: '65', label: 'Singapore (+65)', minLen: 8, maxLen: 8 },
  { code: 'MY', dial: '60', label: 'Malaysia (+60)', minLen: 9, maxLen: 10 },
  { code: 'LK', dial: '94', label: 'Sri Lanka (+94)', minLen: 9, maxLen: 9 },
  { code: 'BD', dial: '880', label: 'Bangladesh (+880)', minLen: 10, maxLen: 10 },
  { code: 'NP', dial: '977', label: 'Nepal (+977)', minLen: 10, maxLen: 10 },
  { code: 'US', dial: '1', label: 'USA / Canada (+1)', minLen: 10, maxLen: 10 },
  { code: 'GB', dial: '44', label: 'United Kingdom (+44)', minLen: 10, maxLen: 10 },
  { code: 'AU', dial: '61', label: 'Australia (+61)', minLen: 9, maxLen: 9 },
  { code: 'DE', dial: '49', label: 'Germany (+49)', minLen: 10, maxLen: 11 },
  { code: 'FR', dial: '33', label: 'France (+33)', minLen: 9, maxLen: 9 },
  { code: 'PH', dial: '63', label: 'Philippines (+63)', minLen: 10, maxLen: 10 },
  { code: 'ID', dial: '62', label: 'Indonesia (+62)', minLen: 9, maxLen: 12 },
  { code: 'TH', dial: '66', label: 'Thailand (+66)', minLen: 9, maxLen: 9 },
  { code: 'CN', dial: '86', label: 'China (+86)', minLen: 11, maxLen: 11 },
  { code: 'JP', dial: '81', label: 'Japan (+81)', minLen: 10, maxLen: 10 },
  { code: 'KR', dial: '82', label: 'South Korea (+82)', minLen: 9, maxLen: 10 },
  { code: 'ZA', dial: '27', label: 'South Africa (+27)', minLen: 9, maxLen: 9 },
  { code: 'NG', dial: '234', label: 'Nigeria (+234)', minLen: 10, maxLen: 10 },
  { code: 'KE', dial: '254', label: 'Kenya (+254)', minLen: 9, maxLen: 9 },
  { code: 'EG', dial: '20', label: 'Egypt (+20)', minLen: 10, maxLen: 10 },
];

const BY_DIAL = [...DIAL_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

export const DEFAULT_DIAL = '91';

export type PhoneParts = { dial: string; national: string; country: DialCountry };

function countryForDial(dial: string) {
  return DIAL_COUNTRIES.find((row) => row.dial === dial) ?? null;
}

function nationalValid(country: DialCountry, national: string) {
  if (!/^\d+$/.test(national)) return false;
  if (national.length < country.minLen || national.length > country.maxLen) return false;
  if (country.nationalOk && !country.nationalOk(national)) return false;
  return true;
}

/** Split a typed or stored mobile into dial + national when possible. */
export function parsePhone(raw: string): PhoneParts | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;

  // Legacy India: bare 10-digit mobile.
  if (/^[6-9]\d{9}$/.test(digits) && digits.length === 10) {
    const country = countryForDial('91')!;
    return { dial: '91', national: digits, country };
  }

  for (const country of BY_DIAL) {
    if (!digits.startsWith(country.dial)) continue;
    const national = digits.slice(country.dial.length);
    if (!nationalValid(country, national)) continue;
    return { dial: country.dial, national, country };
  }
  return null;
}

/**
 * Canonical value stored on Visitor.mobile.
 * India → 10 digits. Other countries → +{dial}{national}.
 */
export function normalizeMobile(raw: string) {
  const parts = parsePhone(raw);
  if (!parts) return '';
  if (parts.dial === '91') return parts.national;
  return `+${parts.dial}${parts.national}`;
}

/** Digits Dial4SMS expects. India is the 10-digit number. Other countries keep the dial code. */
export function smsMobile(raw: string) {
  const parts = parsePhone(raw);
  if (!parts) return '';
  if (parts.dial === '91') return parts.national;
  return `${parts.dial}${parts.national}`;
}

export function formatMobileDisplay(raw: string) {
  const parts = parsePhone(raw);
  if (!parts) return raw;
  if (parts.dial === '91' && parts.national.length === 10) {
    return `+91 ${parts.national.slice(0, 5)} ${parts.national.slice(5)}`;
  }
  return `+${parts.dial} ${parts.national}`;
}

export function maskMobile(raw: string) {
  const parts = parsePhone(raw);
  const national = parts?.national ?? raw.replace(/\D/g, '');
  if (national.length < 6) return '••••';
  const masked = `${national.slice(0, 2)}${'•'.repeat(national.length - 6)}${national.slice(-4)}`;
  return parts ? `+${parts.dial} ${masked}` : masked;
}

export function composeMobile(dial: string, nationalRaw: string) {
  const national = nationalRaw.replace(/\D/g, '');
  const country = countryForDial(dial);
  if (!country || !nationalValid(country, national)) return '';
  if (dial === '91') return national;
  return `+${dial}${national}`;
}

export function isValidMobile(raw: string) {
  return normalizeMobile(raw) !== '';
}
