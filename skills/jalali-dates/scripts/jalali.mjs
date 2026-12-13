#!/usr/bin/env node
// Jalali <-> Gregorian conversion. Zero dependencies.
//
// Usage:
//   node scripts/jalali.mjs to-jalali 2024-03-20
//   node scripts/jalali.mjs to-gregorian 1403-01-01
//   node scripts/jalali.mjs leap 1403
//   node scripts/jalali.mjs month-length 1403 12
//   node scripts/jalali.mjs --self-test
//
// Algorithm: the well-known Borkowski/Jalaali arithmetic calendar used by
// jalaali-js (MIT, Behrang Noruzi Niya). Month 1-6: 31 days, 7-11: 30 days,
// month 12: 30 in leap years and 29 otherwise.

const BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394,
  2456, 3178,
];

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

function div(a, b) {
  return Math.trunc(a / b);
}

function mod(a, b) {
  return a - div(a, b) * b;
}

export function toLatinDigits(input) {
  let out = "";
  for (const ch of String(input)) {
    const p = PERSIAN_DIGITS.indexOf(ch);
    const a = ARABIC_DIGITS.indexOf(ch);
    out += p >= 0 ? String(p) : a >= 0 ? String(a) : ch;
  }
  return out;
}

function jalCal(jy) {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  let jm = 0;
  let n;

  if (jy < jp || jy >= BREAKS[bl - 1]) {
    throw new Error(`Jalali year out of supported range: ${jy}`);
  }

  for (let i = 1; i < bl; i += 1) {
    jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;

  return { leap, gy, march };
}

function g2d(gy, gm, gd) {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

function j2d(jy, jm, jd) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm;
  let jd;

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
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}

export function toJalali(gy, gm, gd) {
  return d2j(g2d(gy, gm, gd));
}

export function toGregorian(jy, jm, jd) {
  return d2g(j2d(jy, jm, jd));
}

export function isLeapJalaliYear(jy) {
  return jalCal(jy).leap === 0;
}

export function jalaliMonthLength(jy, jm) {
  if (jm < 1 || jm > 12) throw new Error(`Invalid Jalali month: ${jm}`);
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isLeapJalaliYear(jy) ? 30 : 29;
}

export function isValidJalaliDate(jy, jm, jd) {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) return false;
  if (jm < 1 || jm > 12) return false;
  if (jd < 1 || jd > jalaliMonthLength(jy, jm)) return false;
  return true;
}

export function isValidGregorianDate(gy, gm, gd) {
  if (!Number.isInteger(gy) || !Number.isInteger(gm) || !Number.isInteger(gd)) return false;
  if (gm < 1 || gm > 12 || gd < 1) return false;
  return gd <= new Date(Date.UTC(gy, gm, 0)).getUTCDate();
}

function parseDateParts(input) {
  const text = toLatinDigits(input).trim();
  const match = text.match(/^(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (!match) throw new Error(`Unrecognized date: ${input}. Expected YYYY-MM-DD.`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function pad(n, width = 2) {
  return String(n).padStart(width, "0");
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function selfTest() {
  const vectors = [
    { g: [2024, 3, 20], j: [1403, 1, 1] },
    { g: [2021, 3, 21], j: [1400, 1, 1] },
    { g: [2020, 3, 20], j: [1399, 1, 1] },
    { g: [2016, 3, 20], j: [1395, 1, 1] },
    { g: [1979, 2, 11], j: [1357, 11, 22] },
    { g: [2000, 1, 1], j: [1378, 10, 11] },
  ];
  const failures = [];

  for (const v of vectors) {
    const got = toJalali(...v.g);
    if (got.jy !== v.j[0] || got.jm !== v.j[1] || got.jd !== v.j[2]) {
      failures.push(
        `toJalali(${v.g.join("-")}) = ${got.jy}-${got.jm}-${got.jd}, expected ${v.j.join("-")}`,
      );
    }
    const back = toGregorian(...v.j);
    if (back.gy !== v.g[0] || back.gm !== v.g[1] || back.gd !== v.g[2]) {
      failures.push(
        `toGregorian(${v.j.join("-")}) = ${back.gy}-${back.gm}-${back.gd}, expected ${v.g.join("-")}`,
      );
    }
  }

  // Round-trip every day from 1900 through 2100.
  const start = g2d(1900, 1, 1);
  const end = g2d(2100, 12, 31);
  for (let day = start; day <= end; day += 1) {
    const j = d2j(day);
    const g = d2g(day);
    const back = toGregorian(j.jy, j.jm, j.jd);
    if (back.gy !== g.gy || back.gm !== g.gm || back.gd !== g.gd) {
      failures.push(`round-trip failed at ${g.gy}-${g.gm}-${g.gd}`);
      break;
    }
  }

  if (isLeapJalaliYear(1402) !== false) failures.push("1402 should not be leap");
  if (isLeapJalaliYear(1403) !== true) failures.push("1403 should be leap");
  if (isLeapJalaliYear(1399) !== true) failures.push("1399 should be leap");
  if (jalaliMonthLength(1403, 12) !== 30) failures.push("1403-12 should have 30 days");
  if (jalaliMonthLength(1402, 12) !== 29) failures.push("1402-12 should have 29 days");
  if (jalaliMonthLength(1403, 1) !== 31) failures.push("1403-01 should have 31 days");

  return { ok: failures.length === 0, failures };
}

function main(argv) {
  const [command, ...args] = argv;

  if (command === "--self-test" || command === "self-test") {
    const result = selfTest();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (command === "to-jalali") {
    if (!args[0]) return fail("Usage: jalali.mjs to-jalali YYYY-MM-DD");
    const { y, m, d } = parseDateParts(args[0]);
    if (!isValidGregorianDate(y, m, d)) return fail(`Invalid Gregorian date: ${args[0]}`);
    const j = toJalali(y, m, d);
    process.stdout.write(
      `${JSON.stringify({ gregorian: `${pad(y, 4)}-${pad(m)}-${pad(d)}`, jalali: `${j.jy}-${pad(j.jm)}-${pad(j.jd)}`, jalali_year: j.jy, jalali_month: j.jm, jalali_day: j.jd }, null, 2)}\n`,
    );
    return;
  }

  if (command === "to-gregorian") {
    if (!args[0]) return fail("Usage: jalali.mjs to-gregorian YYYY-MM-DD");
    const { y, m, d } = parseDateParts(args[0]);
    if (!isValidJalaliDate(y, m, d)) return fail(`Invalid Jalali date: ${args[0]}`);
    const g = toGregorian(y, m, d);
    process.stdout.write(
      `${JSON.stringify({ jalali: `${y}-${pad(m)}-${pad(d)}`, gregorian: `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`, gregorian_year: g.gy, gregorian_month: g.gm, gregorian_day: g.gd }, null, 2)}\n`,
    );
    return;
  }

  if (command === "leap") {
    if (!args[0]) return fail("Usage: jalali.mjs leap <jalali-year>");
    const jy = Number(toLatinDigits(args[0]));
    if (!Number.isInteger(jy)) return fail(`Invalid Jalali year: ${args[0]}`);
    process.stdout.write(`${JSON.stringify({ year: jy, leap: isLeapJalaliYear(jy) }, null, 2)}\n`);
    return;
  }

  if (command === "month-length") {
    if (!args[0] || !args[1]) return fail("Usage: jalali.mjs month-length <year> <month>");
    const jy = Number(toLatinDigits(args[0]));
    const jm = Number(toLatinDigits(args[1]));
    if (!isValidJalaliDate(jy, jm, 1))
      return fail(`Invalid Jalali year/month: ${args[0]}/${args[1]}`);
    process.stdout.write(
      `${JSON.stringify({ year: jy, month: jm, length: jalaliMonthLength(jy, jm) }, null, 2)}\n`,
    );
    return;
  }

  fail("Unknown command. Run with --self-test or see the usage header.");
}

import { pathToFileURL } from "node:url";

const isEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) main(process.argv.slice(2));
