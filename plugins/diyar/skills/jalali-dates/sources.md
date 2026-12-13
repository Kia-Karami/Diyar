# Sources — jalali-dates

Network access was blocked in the build environment (WebSearch returned a 403
and WebFetch could not verify any domain). URLs are canonical but were **not
fetched on 2026-12-13**. Conversion claims were verified locally by running the
script, comparing against independently known dates, and round-tripping every
day from 1900 to 2100.

| Claim                                           | Source                                   | URL                                               | Retrieved            | Confidence                                     |
| ----------------------------------------------- | ---------------------------------------- | ------------------------------------------------- | -------------------- | ---------------------------------------------- |
| Jalali ↔ Gregorian arithmetic algorithm         | jalaali-js (MIT), Borkowski algorithm    | https://github.com/jalaali/jalaali-js             | No — network blocked | High; 200-year round-trip passes               |
| 1403-01-01 = 2024-03-20                         | Nowruz 2024 (equinox 06:36 Tehran)       | https://calendar.ut.ac.ir                         | No — network blocked | High; algorithm + known date                   |
| 1404-01-01 = 2025-03-21                         | Nowruz 2025 (equinox 12:31 Tehran)       | https://calendar.ut.ac.ir                         | No — network blocked | High; algorithm + equinox rule                 |
| 1399 and 1403 are leap years                    | Calendar algorithm                       | https://github.com/jalaali/jalaali-js             | No — network blocked | High; script self-test                         |
| Months 1–6 = 31 days, 7–11 = 30, 12 = 29/30     | Iranian calendar                         | https://calendar.ut.ac.ir                         | No — network blocked | High; encoded in algorithm and tested          |
| Fiscal year starts 1 Farvardin                  | Iranian tax law (قانون مالیاتهای مستقیم) | https://tax.gov.ir                                | No — network blocked | High; widely documented                        |
| Friday is the weekly holiday; Thursday varies   | Iranian labor practice                   | https://www.mcls.gov.ir                           | No — network blocked | High for Friday; medium for Thursday variation |
| Lunar holidays shift ~10–11 days per solar year | Lunar year ≈ 354 days                    | —                                                 | —                    | High; arithmetic                               |
| Official holidays are published annually        | Government calendar                      | https://calendar.ut.ac.ir                         | No — network blocked | High; list must be confirmed per year          |
| Iran stopped DST in 2022                        | Iran DST abolition                       | https://www.timeanddate.com/time/zone/iran/tehran | No — network blocked | Medium-high; verify before scheduling          |

## Verification performed

- `node skills/jalali-dates/scripts/jalali.mjs --self-test` → `ok: true`.
- Known vectors: 2024-03-20 ↔ 1403-01-01; 2021-03-21 ↔ 1400-01-01;
  2020-03-20 ↔ 1399-01-01; 1979-02-11 ↔ 1357-11-22; 2000-01-01 ↔ 1378-10-11.
- Round-trip of every day from 1900-01-01 through 2100-12-31.
- Leap checks: 1402 false, 1399 true, 1403 true; 1403-12 length 30,
  1402-12 length 29.
