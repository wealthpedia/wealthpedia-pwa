const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function clamp(x: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, x));
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

const REGION_TO_CURRENCY: Record<string, string> = {
  IN: 'INR', US: 'USD', GB: 'GBP', UK: 'GBP',
  AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', OM: 'OMR', BH: 'BHD',
  SG: 'SGD', AU: 'AUD', CA: 'CAD', NZ: 'NZD', HK: 'HKD',
  JP: 'JPY', KR: 'KRW', CN: 'CNY', TW: 'TWD', TH: 'THB', MY: 'MYR', ID: 'IDR', PH: 'PHP', VN: 'VND',
  PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON',
  DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', PT: 'EUR', IE: 'EUR', FI: 'EUR', GR: 'EUR', LU: 'EUR',
  ZA: 'ZAR', NG: 'NGN', KE: 'KES', EG: 'EGP', IL: 'ILS', TR: 'TRY', RU: 'RUB',
  BR: 'BRL', MX: 'MXN', AR: 'ARS', CL: 'CLP', COP: 'COP',
};

let activeLocale = 'en-IN';
let activeCurrencyCode = 'INR';
let activeCurrencySymbol = '₹';

function extractCurrencySymbol(locale: string, code: string): string {
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).formatToParts(0);
    const sym = parts.find((p) => p.type === 'currency')?.value;
    if (sym) return sym;
  } catch {
    // Fallback to standard symbol display below
  }
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value || code;
  } catch {
    return code === 'INR' ? '₹' : code;
  }
}

export function configureCurrencyForLocale(localeTag?: string, currencyCodeOverride?: string): void {
  const raw = (localeTag || 'en-IN').trim().replace(/_/g, '-');
  const parts = raw.split('-').filter(Boolean);
  const lang = parts[0]?.toLowerCase() || 'en';
  const region = parts.length >= 2 ? parts[parts.length - 1].toUpperCase() : '';
  const normalizedLocale = region ? `${lang}-${region}` : raw;
  const resolvedCode = (currencyCodeOverride?.toUpperCase()) || REGION_TO_CURRENCY[region] || 'INR';

  try {
    // Validate locale + currency combination
    new Intl.NumberFormat(normalizedLocale, { style: 'currency', currency: resolvedCode }).format(0);
    activeLocale = normalizedLocale;
    activeCurrencyCode = resolvedCode;
    activeCurrencySymbol = extractCurrencySymbol(normalizedLocale, resolvedCode);
  } catch {
    activeLocale = 'en-IN';
    activeCurrencyCode = 'INR';
    activeCurrencySymbol = '₹';
  }
}

if (typeof window !== 'undefined' && typeof navigator !== 'undefined') {
  const deviceLocale = navigator.languages?.[0] || navigator.language;
  if (deviceLocale) {
    configureCurrencyForLocale(deviceLocale);
  }
}

export function getCurrencyLocale(): string {
  return activeLocale;
}

export function getCurrencyCode(): string {
  return activeCurrencyCode;
}

export function getCurrencySymbol(): string {
  return activeCurrencySymbol;
}

export function formatINR(
  value: number,
  options?: { decimals?: number; signed?: boolean; privacy?: boolean }
): string {
  if (options?.privacy) return `${activeCurrencySymbol}••••`;
  const decimals = options?.decimals ?? 0;
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString(activeLocale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (value < 0) return `−${activeCurrencySymbol}${formatted}`;
  if (options?.signed && value > 0) return `+${activeCurrencySymbol}${formatted}`;
  return `${activeCurrencySymbol}${formatted}`;
}

export function formatINRShort(value: number, privacy = false): string {
  if (privacy) return `${activeCurrencySymbol}••••`;
  const sign = value < 0 ? '−' : '';
  const abs = Math.abs(value);
  if (activeCurrencyCode === 'INR') {
    if (abs >= 1e7) {
      return `${sign}${activeCurrencySymbol}${(abs / 1e7).toFixed(1)} Cr`;
    }
    if (abs >= 1e5) {
      return `${sign}${activeCurrencySymbol}${(abs / 1e5).toFixed(1)} L`;
    }
  } else {
    if (abs >= 1e9) {
      return `${sign}${activeCurrencySymbol}${(abs / 1e9).toFixed(1)} B`;
    }
    if (abs >= 1e6) {
      return `${sign}${activeCurrencySymbol}${(abs / 1e6).toFixed(1)} M`;
    }
  }
  if (abs >= 1e3) {
    const k = abs / 1e3;
    const str = k >= 100 ? Math.round(k).toString() : k.toFixed(1).replace(/\.0$/, '');
    return `${sign}${activeCurrencySymbol}${str}K`;
  }
  return `${sign}${activeCurrencySymbol}${Math.round(abs).toLocaleString(activeLocale)}`;
}

export function formatPercent(value: number, decimals = 0): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

export function todayISO(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonthISO(now = new Date()): string {
  return todayISO(now).slice(0, 7);
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function addDays(iso: string, delta: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + delta);
  return toISODate(d);
}

export function diffDays(fromISO: string, toISO: string): number {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

export function addMonthsToMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonthsToDate(iso: string, months: number, anchorDay?: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const desiredDay = anchorDay ?? d;
  const target = new Date(y, m - 1 + months, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(desiredDay, maxDay));
  return toISODate(target);
}

export function listMonthsBetween(startMonth: string, endMonth: string): string[] {
  const result: string[] = [];
  let cur = startMonth;
  let guard = 0;
  while (cur <= endMonth && guard < 600) {
    result.push(cur);
    cur = addMonthsToMonth(cur, 1);
    guard++;
  }
  return result;
}

export function formatDate(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}

export function formatDateShort(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

export function formatMonth(month: string): string {
  if (!month || month.length < 7) return month;
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function formatMonthShort(month: string): string {
  if (!month || month.length < 7) return month;
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_SHORT[m - 1]} ${String(y).slice(2)}`;
}

export function mondayOfWeek(iso: string): string {
  const d = parseISODate(iso);
  const day = d.getDay(); // 0 = Sun, 1 = Mon
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  return toISODate(d);
}

export function normaliseText(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function lettersOnly(s: string): string {
  return s.toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim();
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return 'Ready';
  const totalMin = Math.ceil(remainingMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

export function computeAgeFromDOB(dob: string, asOfISO = todayISO()): number {
  const days = diffDays(dob, asOfISO);
  return Math.max(0, days / 365.2425);
}
