import { AlibabaError } from "./errors.js";

/**
 * Calendar conversion for the two calendars Alibaba.ir accepts.
 *
 * The conversion is the well-known jalaali-js arithmetic algorithm, inlined so
 * this package needs no dependency. It is valid for Jalali years 1..3177.
 */

const PERSIAN_DIGITS: Record<string, string> = {
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

const DATE_PATTERN = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;

export interface CalendarDate {
  gy: number;
  gm: number;
  gd: number;
  jy: number;
  jm: number;
  jd: number;
  /** Gregorian date formatted as YYYY-MM-DD. */
  gregorian: string;
  /** Jalali date formatted as YYYY-MM-DD. */
  jalali: string;
  /** Julian day number, useful for ordering dates. */
  jdn: number;
}

function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

function mod(a: number, b: number): number {
  return a - div(a, b) * b;
}

function jalCal(jy: number, withoutLeap: boolean): { leap: number; gy: number; march: number } {
  const breaks = [
    -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394,
    2456, 3178,
  ];
  const bl = breaks.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = breaks[0] ?? 0;
  let jm = 0;
  let jump = 0;
  let leap = 0;

  if (jy < jp || jy >= (breaks[bl - 1] ?? 3178)) {
    throw new AlibabaError(`Jalali year ${jy} is outside the supported range.`);
  }

  for (let i = 1; i < bl; i += 1) {
    jm = breaks[i] ?? 0;
    jump = jm - jp;
    if (jy < jm) {
      break;
    }
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) {
    leapJ += 1;
  }
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (!withoutLeap) {
    if (jump - n < 6) {
      n = n - jump + div(jump + 4, 33) * 33;
    }
    leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) {
      leap = 4;
    }
  }

  return { leap, gy, march };
}

function g2d(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy, true);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn: number): { jy: number; jm: number; jd: number } {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy, false);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm: number;
  let jd: number;

  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) {
      k += 1;
    }
  }

  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}

export function isJalaliLeapYear(jy: number): boolean {
  return jalCal(jy, false).leap === 0;
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) {
    return 31;
  }
  if (jm <= 11) {
    return 30;
  }
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function toJalali(
  gy: number,
  gm: number,
  gd: number,
): { jy: number; jm: number; jd: number } {
  return d2j(g2d(gy, gm, gd));
}

export function toGregorian(
  jy: number,
  jm: number,
  jd: number,
): { gy: number; gm: number; gd: number } {
  return d2g(j2d(jy, jm, jd));
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

export function formatGregorian(gy: number, gm: number, gd: number): string {
  return `${pad(gy, 4)}-${pad(gm)}-${pad(gd)}`;
}

export function formatJalali(jy: number, jm: number, jd: number): string {
  return `${pad(jy, 4)}-${pad(jm)}-${pad(jd)}`;
}

export function convertDigits(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (digit) => PERSIAN_DIGITS[digit] ?? digit);
}

function validGregorian(gy: number, gm: number, gd: number): boolean {
  const date = new Date(Date.UTC(gy, gm - 1, gd));
  return date.getUTCFullYear() === gy && date.getUTCMonth() === gm - 1 && date.getUTCDate() === gd;
}

function validJalali(jy: number, jm: number, jd: number): boolean {
  if (jy < 1 || jy > 3177 || jm < 1 || jm > 12 || jd < 1) {
    return false;
  }
  return jd <= jalaliMonthLength(jy, jm);
}

/**
 * Parse a date in Gregorian or Jalali form.
 *
 * Accepted forms: YYYY-MM-DD and YYYY/MM/DD, with Latin, Persian, or
 * Arabic-Indic digits. Years >= 1700 are treated as Gregorian; years in
 * 1200..1599 are treated as Jalali. Anything else is rejected as ambiguous.
 */
export function parseTravelDate(input: string): CalendarDate {
  const normalized = convertDigits(input.trim());
  const match = DATE_PATTERN.exec(normalized);
  if (match === null) {
    throw new AlibabaError(
      `Invalid date "${input}". Use YYYY-MM-DD, for example 2026-12-20 (Gregorian) or 1405-09-29 (Jalali).`,
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  let gy: number;
  let gm: number;
  let gd: number;
  let jy: number;
  let jm: number;
  let jd: number;

  if (year >= 1700) {
    if (!validGregorian(year, month, day)) {
      throw new AlibabaError(
        `Invalid Gregorian date "${input}". Check the month and day, then try again.`,
      );
    }
    gy = year;
    gm = month;
    gd = day;
    ({ jy, jm, jd } = toJalali(gy, gm, gd));
  } else if (year >= 1200 && year <= 1599) {
    if (!validJalali(year, month, day)) {
      throw new AlibabaError(
        `Invalid Jalali date "${input}". Check the month and day, then try again.`,
      );
    }
    jy = year;
    jm = month;
    jd = day;
    ({ gy, gm, gd } = toGregorian(jy, jm, jd));
  } else {
    throw new AlibabaError(
      `Date "${input}" is ambiguous. Years 1200-1599 are treated as Jalali and years 1700+ as Gregorian; use one of those ranges.`,
    );
  }

  const jdn = g2d(gy, gm, gd);
  return {
    gy,
    gm,
    gd,
    jy,
    jm,
    jd,
    gregorian: formatGregorian(gy, gm, gd),
    jalali: formatJalali(jy, jm, jd),
    jdn,
  };
}

export function epochSeconds(date: CalendarDate): number {
  return Math.floor(Date.UTC(date.gy, date.gm - 1, date.gd) / 1000);
}

export interface DateTimeInfo {
  gregorian: string;
  jalali: string;
  time: string;
}

/**
 * Convert an API timestamp such as 2026-12-20T06:50:00 into both calendars.
 * Returns undefined for missing or unexpected input.
 */
export function dateTimeInfo(value: string | undefined): DateTimeInfo | undefined {
  if (value === undefined) {
    return undefined;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (match === null) {
    return undefined;
  }
  const gy = Number(match[1]);
  const gm = Number(match[2]);
  const gd = Number(match[3]);
  if (!validGregorian(gy, gm, gd)) {
    return undefined;
  }
  const jalali = toJalali(gy, gm, gd);
  return {
    gregorian: formatGregorian(gy, gm, gd),
    jalali: formatJalali(jalali.jy, jalali.jm, jalali.jd),
    time: `${match[4]}:${match[5]}`,
  };
}
