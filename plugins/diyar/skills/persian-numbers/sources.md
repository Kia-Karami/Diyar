# Sources — persian-numbers

Network access was blocked in the build environment (WebSearch returned a 403
and WebFetch could not verify any domain). Every URL below is the canonical
source for the claim, but it was **not fetched on 2026-12-13**. Claims marked
"verified locally" were checked by running the skill script and the repo's
existing `convertDigits` implementation.

| Claim                                                             | Source                                                                  | URL                                          | Retrieved            | Confidence                                            |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------- | -------------------- | ----------------------------------------------------- |
| Persian digits are U+06F0–U+06F9                                  | Unicode, Arabic block chart                                             | https://www.unicode.org/charts/PDF/U0600.pdf | No — network blocked | High; verified locally by code-point inspection       |
| Arabic-Indic digits are U+0660–U+0669                             | Unicode, Arabic block chart                                             | https://www.unicode.org/charts/PDF/U0600.pdf | No — network blocked | High; verified locally                                |
| ٬ U+066C, ٫ U+066B, ٪ U+066A                                      | Unicode, Arabic block chart                                             | https://www.unicode.org/charts/PDF/U0600.pdf | No — network blocked | High; verified locally                                |
| Persian collation differs from code-point order; `numeric` option | ECMA-402 `Intl.Collator`                                                | https://tc39.es/ecma402/#collator-objects    | No — network blocked | High; verified locally with Node 24 full ICU          |
| Persian ordinal forms and ZWNJ placement                          | Academy of Persian Language and Literature (فرهنگستان زبان و ادب فارسی) | https://apll.ir                              | No — network blocked | Medium-high; forms cross-checked against common usage |
| `Intl` output varies by ICU build                                 | ECMA-402 / Node ICU documentation                                       | https://nodejs.org/api/intl.html             | No — network blocked | High; observed locally                                |

## Verification performed

- `node skills/persian-numbers/scripts/numbers.mjs --self-test` → `ok: true`.
- Digit conversion round-trips for Persian, Arabic-Indic, and Latin.
- Parsing vectors: `۱٬۲۵۰٬۰۰۰` → 1250000; `۲.۵ میلیون` → 2500000;
  `۱٫۵ میلیارد` → 1500000000; `۵۰٪` → percent true.
- Collation vectors: `پ,ا,ب` → `ا,ب,پ`; `۱۰,۲,۱` → `۱,۲,۱۰`.
