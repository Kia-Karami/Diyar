/** Gregorian to Jalali (Solar Hijri) conversion, dependency-free. */

export interface JalaliDate {
  year: number;
  month: number;
  day: number;
}

const DAYS_IN_PREVIOUS_GREGORIAN_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

/**
 * Convert a Gregorian calendar date to the Jalali (Solar Hijri) calendar.
 * Uses the standard eight-cycle algorithm, valid for the years this server serves.
 */
export function gregorianToJalali(year: number, month: number, day: number): JalaliDate {
  let gy = year;
  let jy = gy <= 1600 ? 0 : 979;
  gy -= gy <= 1600 ? 621 : 1600;

  const gy2 = month > 2 ? gy + 1 : gy;
  let days =
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) -
    80 +
    day +
    (DAYS_IN_PREVIOUS_GREGORIAN_MONTH[month - 1] ?? 0);

  jy += 33 * Math.floor(days / 12053);
  days %= 12053;

  jy += 4 * Math.floor(days / 1461);
  days %= 1461;

  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }

  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);

  return { year: jy, month: jm, day: jd };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Format a Jalali date as YYYY-MM-DD. */
export function formatJalali(date: JalaliDate): string {
  return `${date.year}-${pad2(date.month)}-${pad2(date.day)}`;
}

/**
 * Convert an ISO 8601 date or local date-time (e.g. "2026-12-13" or
 * "2026-12-13T18:15") to a Jalali YYYY-MM-DD string. Returns null when the
 * value does not start with a valid Gregorian calendar date.
 */
export function isoDateToJalali(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match === null) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  return formatJalali(gregorianToJalali(year, month, day));
}

const WEEKDAYS_EN = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const WEEKDAYS_FA = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"] as const;

/** Weekday for a Gregorian date in both English and Persian. */
export function weekdayForIsoDate(value: string): { en: string | null; fa: string | null } {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match === null) return { en: null, fa: null };

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return { en: null, fa: null };

  const index = date.getUTCDay();
  return { en: WEEKDAYS_EN[index] ?? null, fa: WEEKDAYS_FA[index] ?? null };
}
