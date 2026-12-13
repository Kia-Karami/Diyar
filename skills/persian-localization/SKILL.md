---
name: persian-localization
description: Localize software for Persian (fa-IR) correctly: plural rules, collation and sorting, Persian digits and separators, Jalali dates, Rial/Toman currency, RTL and mixed-direction strings, and a localization test matrix. Use when adding Persian to an app, fixing Persian sorting/plurals/dates/numbers, or reviewing a fa-IR localization.
---

# Persian localization

Localization is not translation. Persian has its own plural categories,
collation order, calendar, digit shapes, separators, and direction rules. Code
that assumes English's `one`/`other`, byte-order sorting, Latin digits, or
left-to-right concatenation produces subtle, durable bugs.

## When to use

- Adding `fa` / `fa-IR` to an application, website, or design system.
- Fixing Persian sorting, pluralization, number formatting, currency, or dates.
- Reviewing translation files, ICU messages, or a localization PR.
- Building a locale-aware search, filter, or report for Persian data.

Not for: writing the Persian copy itself (use `persian-writing`) or layout/CSS
details (see `persian-web-development`).

## Hard rules

1. **Use the right locale tags.** `fa-IR` for Iran-specific formatting; `fa` as
   the language fallback. Keep the tag in one place and pass it to `Intl`.
   Do not hand-roll locale logic behind a boolean like `isPersian`.

2. **Use `Intl.PluralRules('fa')`, never `count === 1`.** Persian CLDR has two
   categories: `one` and `other`. `one` covers `0`, `1`, and decimals whose
   integer part is `0` (for example `0.5`); `other` covers the rest. This is not
   English. Put the full sentence in an ICU message so the translator controls
   the grammar.

3. **Sort with `Intl.Collator('fa')`.** Default JavaScript `.sort()` uses UTF-16
   code units, which is wrong for Persian. The Persian collator orders `آ`
   before `ا` and handles Persian letters in dictionary order. Use
   `{ sensitivity: 'base' }` when `ک/ك` and `ی/ي` must compare equal for
   matching; use the default when display order matters.

4. **Keep one digit policy and state it.** Persian UI commonly uses Persian
   digits (`۰-۹`) and separators U+066C (٬) and U+066B (٫). Use
   `Intl.NumberFormat('fa-IR')`; do not hard-code `,`/`.`. Keep Latin digits for
   machine values: IDs, order numbers, IBANs, URLs, code, and logs. Normalize
   all three digit sets (Persian, Arabic-Indic, Latin) before parsing.

5. **Store unlocalized dates; display Jalali.** Persist ISO-8601 UTC (or a
   timestamp) and format at the edge with
   `Intl.DateTimeFormat('fa-IR-u-ca-persian')`. `fa-IR` resolves to the Persian
   calendar and `arabext` digits in current ICU, but explicit is safer. Never
   send a Jalali string to an API or sort by one.

6. **Handle the timezone explicitly.** Iran uses `Asia/Tehran` (UTC+03:30).
   Iran stopped observing daylight saving time in 2022; verify before building
   scheduling logic. Store UTC; render in the user's timezone; do not assume
   `new Date('2026-03-21')` means midnight in Tehran.

7. **Never concatenate translated fragments.** `'سلام ' + name + '، ' + count +
' پیام'` breaks grammar, punctuation, and bidi. Use ICU MessageFormat or a
   full-sentence template with named placeholders, and let the translator place
   them.

8. **Currency needs an explicit unit.** `IRR` is Rial; Toman is 10 Rial and is
   not an ISO currency. `Intl.NumberFormat('fa-IR', { style: 'currency',
currency: 'IRR' })` renders a Rial amount (for example
   `‎ریال ۱٬۵۰۰٬۰۰۰`). ICU may format `IRT` as a pseudo-currency, but browser
   support varies; prefer an explicit `تومان` label and a single conversion
   point. Never let a bare number mean money.

9. **Isolate mixed-direction runs at render time.** Translation files should
   contain plain text and placeholders, not `&lrm;`/`&rlm;` hacks. Wrap
   emails, URLs, phone numbers, Latin brands, and code in `<bdi>` or apply
   `unicode-bidi: isolate` when rendering.

10. **Preserve ZWNJ and Persian letter forms in translation files.** ZWNJ
    (U+200C) is meaningful: `می‌رود` is not `میرود`. Do not trim, collapse, or
    normalize translation strings in the build. Allow translators to use
    Persian `ی/ک`, not Arabic `ي/ك`. Validate files with a check that flags
    Arabic variants.

11. **Normalize for matching, not for display.** For search and dedupe, map
    `ي→ی`, `ك→ک`, remove diacritics and tatweel, unify ZWNJ variants, and
    convert digits. Keep the original string for display and for the user's
    data.

12. **Plan for text expansion and metrics.** Persian strings can be longer or
    shorter than English and use different ascenders/descenders. Do not fix
    widths to English samples. Test buttons, tabs, tables, and form labels.

13. **Localize the whole surface, not just labels.** Dates, numbers, currency,
    addresses, names, phone formats, sort order, search, validation messages,
    empty states, errors, emails, PDFs, and metadata (`lang`, `dir`,
    `og:locale`) all need the same policy.

## Workflow

1. Inventory user-visible strings and data formatting points. Mark which values
   are identifiers (keep Latin) and which are human-facing (localize).
2. Choose one message format (ICU MessageFormat or an equivalent with plural and
   select support). Move every concatenated sentence into it.
3. Centralize a locale module with `Intl.Collator`, `Intl.PluralRules`,
   `Intl.NumberFormat`, and `Intl.DateTimeFormat`, all constructed once.
4. Normalize input at the boundary; keep the display form.
5. Set `lang` and `dir` per locale, and isolate mixed-direction values.
6. Run the test matrix in `references/testing-checklist.md` with Persian
   fixtures, including `0`, `1`, `2`, decimals, and Nowruz boundary dates.
7. Review screenshots in RTL and LTR, with long strings and mixed values.
8. Add a CI check for Arabic `ي/ك`, mojibake, and missing plural keys.

## Examples

| Wrong                                              | Right                                                         | Why                                                  |
| -------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------- |
| `count === 1 ? 'پیام' : 'پیام‌ها'`                 | `Intl.PluralRules('fa').select(count)` with an ICU message    | Persian `0` is `one`, not `other`.                   |
| `items.sort()`                                     | `items.sort(new Intl.Collator('fa').compare)`                 | Code-unit order is not Persian dictionary order.     |
| `price.toLocaleString() + ' تومان'`                | `` `${new Intl.NumberFormat('fa-IR').format(price)} تومان` `` | Locale-independent default may output Latin digits.  |
| `'سلام ' + name + '، ' + count + ' پیام'`          | ICU: `{name}، {count, plural, one {# پیام} other {# پیام}}`   | Word order and punctuation belong to the translator. |
| `date.toISOString().slice(0, 10)` for display      | `Intl.DateTimeFormat('fa-IR-u-ca-persian').format(date)`      | Storage format is not a Persian UI date.             |
| `text.trim().replace(/\s+/g, ' ')` on translations | Leave translation strings intact                              | Removes ZWNJ and changes meaning.                    |
| `میرود` in a fixture                               | `می‌رود` with U+200C                                          | Missing ZWNJ is an orthography bug.                  |

## Reference files

| File                                  | Load when                                                       |
| ------------------------------------- | --------------------------------------------------------------- |
| `references/intl-fa.md`               | Exact `Intl` behavior, verified outputs, options, and snippets. |
| `references/bidi-and-placeholders.md` | Mixed-direction strings, ICU placeholders, RTL rendering.       |
| `references/testing-checklist.md`     | Test matrix, fixtures, and CI checks.                           |

## Deterministic helpers

Formatting and sorting must come from the runtime, not mental arithmetic:

```bash
node -e "console.log(new Intl.PluralRules('fa').select(0))"
node -e "console.log(new Intl.NumberFormat('fa-IR').format(1234567.89))"
node -e "console.log(['ب','ا','آ'].sort(new Intl.Collator('fa').compare))"
node -e "console.log(new Intl.DateTimeFormat('fa-IR-u-ca-persian',{dateStyle:'long'}).format(new Date('2026-12-13')))"
```

Planned, not shipped as of 2026-12-13:

- `@diyar/core` Persian normalization (`ي/ك`, ZWNJ, digits) beyond
  `convertDigits` (planned).
- `diyar` CLI formatting commands (planned).

## Sources

- CLDR Persian plural rules — https://raw.githubusercontent.com/unicode-org/cldr-json/main/cldr-json/cldr-core/supplemental/plurals.json (retrieved 2026-12-13)
- Node 24.4.1 runtime outputs — local execution (2026-12-13)
- Unicode bidi algorithm (UAX #9) — model knowledge, not fetched
- Full ledger: `sources.md`
