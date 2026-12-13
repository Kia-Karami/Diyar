---
name: jalali-dates
description: Convert and reason about Jalali (Solar Hijri) dates correctly. Use when converting between Jalali and Gregorian, handling Iranian months and leap years, Iranian fiscal years, holidays and weekends, relative dates like پسفردا, or parsing Persian date strings.
---

# Jalali dates

The Iranian calendar is solar, astronomical, and not a simple arithmetic cycle.
Models guess conversions, assume Esfand always has 29 days, and mistake
`پسفردا` for three days ahead. This skill makes every conversion deterministic
and every assumption explicit.

## When to use

- Converting a Jalali date to Gregorian or back.
- Parsing `۱۴۰۳/۰۱/۰۱`, `1403-1-1`, or a Persian date in prose.
- Reasoning about Iranian months, leap years, weekdays, or weekends.
- Iranian fiscal years, tax years, or deadlines.
- Iranian holidays and their variability.
- Relative dates: `فردا`, `پسفردا`, `پریروز`.

Not for: time-of-day arithmetic, scheduling across time zones in code, or
religious calendar conversion beyond what an official holiday table provides.

## Hard rules

1. **Never convert in your head.** Run `scripts/jalali.mjs to-jalali` or
   `to-gregorian`. A one-day error changes contracts, deadlines, and bookings.
2. **Month lengths are fixed by half-year.** Months 1–6 have 31 days, months
   7–11 have 30, and month 12 (Esfand) has 29 days in common years and 30 in
   leap years. Never assume Esfand is always 29.
3. **Leap years are not every four years.** Use the algorithm in the script.
   Recent leap years include 1399 and 1403; 1402 is not leap.
4. **Nowruz moves between 20 and 21 March.** The year starts on the day whose
   midnight contains the vernal equinox in Tehran. Do not hard-code 21 March.
   Verified recent starts: 1399 → 2020-03-20, 1400 → 2021-03-21,
   1403 → 2024-03-20, 1404 → 2025-03-21.
5. **The Iranian fiscal/tax year starts 1 Farvardin**, not 1 January. Deadlines
   written in the Iranian year refer to this boundary.
6. **Friday is the weekly holiday.** Thursday is commonly a half-day or closed
   in schools and some public offices, but it is not a nationwide weekly
   holiday. Confirm the organization's schedule instead of assuming.
7. **Lunar holidays shift every year.** Muharram, Ramadan, and the other
   Islamic occasions move about 10–11 days earlier each solar year. Do not
   calculate them; use the official holiday table published for that year.
8. **Relative dates:** `فردا` = +1 day, `پسفردا` = +2, `دیروز` = −1,
   `پریروز` = −2. `پسفردا` is the day after tomorrow, not three days ahead.
9. **Timezone:** Iran uses `Asia/Tehran`, UTC+03:30. Iran has not observed
   daylight saving since 2022; verify current rules before cross-border
   scheduling.

## Workflow

1. Identify which calendar the input is in: years 1200–1599 are normally
   Jalali; 1900–2100 are normally Gregorian. When ambiguous, ask.
2. Normalize Persian/Arabic digits and separators with the script.
3. Convert with `scripts/jalali.mjs` and keep both representations in the
   answer when the user needs to act across calendars.
4. Check the month length and leap status before doing date arithmetic.
5. For holidays, load `references/calendar.md` and use the official table for
   the specific year; state the year and source.
6. For relative dates, anchor to a stated "today" rather than assuming the
   runtime date.

## Examples

| Wrong                                   | Right                                   | Why                      |
| --------------------------------------- | --------------------------------------- | ------------------------ |
| `۱۴۰۳/۰۱/۰۱` is 2024-03-21              | 2024-03-20                              | 1403 started on 20 March |
| Esfand always has 29 days               | 1403 Esfand has 30 days                 | 1403 is a leap year      |
| Nowruz is always 21 March               | Nowruz is 20 or 21 March                | Astronomical rule        |
| `پسفردا` = three days later             | `پسفردا` = two days later               | Day after tomorrow       |
| Iranian tax year starts in January      | It starts 1 Farvardin                   | Solar fiscal year        |
| Muharram is fixed in the solar calendar | It shifts ~10–11 days earlier each year | Lunar calendar           |

## Reference files

| File                     | Load when                                                              |
| ------------------------ | ---------------------------------------------------------------------- |
| `references/calendar.md` | Month table, weekday names, leap rule, holidays, fiscal year, timezone |

## Deterministic helpers

- `node scripts/jalali.mjs to-jalali 2024-03-20` → JSON with both calendars.
- `node scripts/jalali.mjs to-gregorian 1403-01-01` → JSON with both calendars.
- `node scripts/jalali.mjs leap 1403` → `{ year, leap }`.
- `node scripts/jalali.mjs month-length 1403 12` → `{ year, month, length }`.
- `node scripts/jalali.mjs --self-test` → known vectors plus a 1900–2100
  round-trip for every day.
- Inputs accept Persian, Arabic-Indic, and Latin digits with `-`, `/`, or `.`
  separators.

## Sources

- Jalaali conversion algorithm (Borkowski arithmetic calendar), as implemented
  by jalaali-js — https://github.com/jalaali/jalaali-js (not fetched: network
  blocked in the build environment; algorithm implemented and verified with
  independent known dates and a 200-year round-trip).
- Official Iranian calendar and holiday announcements — https://calendar.ut.ac.ir
  and the Government Communication Office (not fetched; holiday list in
  `references/calendar.md` is marked volatile and must be confirmed per year).
- Full ledger with access status and confidence: `sources.md`.
