# Persian localization test matrix

## Fixtures

Keep these in the test suite, not only in manual QA:

| Kind            | Values                                                                     |
| --------------- | -------------------------------------------------------------------------- |
| Digits          | `۰۱۲۳۴۵۶۷۸۹`, `٠١٢٣٤٥٦٧٨٩`, `0123456789`                                   |
| Letter variants | `ک` / `ك`, `ی` / `ي`, `ه` / `ۀ`                                            |
| ZWNJ words      | `می‌رود`, `کتاب‌ها`, `نمی‌خواهم`, `بی‌نظیر`                                |
| Long words      | `غیرقابل‌پیش‌بینی`, `بین‌المللی‌سازی`                                      |
| Names           | `محمدعلی`, `زهرا`, `علی‌رضا`, `Sara Ahmadi`                                |
| Numbers         | `0`, `1`, `2`, `10`, `1000`, `1234567.89`, `-5`, `0.5`                     |
| Money           | `۱٬۵۰۰٬۰۰۰ تومان`, `‎ریال ۱٬۵۰۰٬۰۰۰`                                       |
| Dates           | `2026-03-20` (last day of 1404), `2026-03-21` (Nowruz, 1405), `2026-12-13` |
| Times           | `23:59` Tehran, `00:00` Tehran, UTC offset +03:30                          |
| Mixed           | `ایمیل: user@example.com`, `لینک: https://example.ir/a?b=1`                |
| Punctuation     | `،`, `؛`, `؟`, `«نقل قول»`, `(...)` around Latin text                      |
| RTL/LTR         | Same page switched at runtime                                              |

## Matrix

| Dimension      | Cases                                                              |
| -------------- | ------------------------------------------------------------------ |
| Locale         | `fa-IR`, `fa`, and an LTR locale for contrast                      |
| Direction      | `rtl`, `ltr`, runtime switch                                       |
| Viewport       | 320 px, 768 px, desktop; mobile first                              |
| Content length | short, long, long ZWNJ, mixed Latin                                |
| Numbers        | Persian, Arabic-Indic, Latin input in one field                    |
| Plural         | 0, 1, 2, 0.5, 1.5                                                  |
| Dates          | ordinary day, month boundary, year boundary, Nowruz, leap year     |
| Currency       | Rial, Toman, zero, large value, negative adjustment                |
| Components     | buttons, tabs, tables, forms, modals, toasts, empty states, errors |
| Output         | web, email, PDF, share image/metadata                              |

## Automated checks

- [ ] ICU messages parse; no missing or extra placeholders across locales.
- [ ] No Arabic `ي`/`ك` in `fa` files (allowlist intentional Arabic content).
- [ ] No lost ZWNJ: compare message files byte-for-byte against source.
- [ ] No mojibake: reject U+FFFD and invalid UTF-8.
- [ ] `lang` and `dir` present on the document and on embedded documents.
- [ ] `Intl` formatters are constructed with `fa-IR`/`fa`, not the default locale.
- [ ] Snapshot tests cover plural `0`, `1`, `2`, and `0.5`.
- [ ] Sorting fixtures use `Intl.Collator('fa')`.
- [ ] Date snapshots use a fixed timezone (`Asia/Tehran`) and a fixed instant.
- [ ] Lint blocks physical `left`/`right` spacing in direction-sensitive CSS
      (allowlist intentional cases).

## Manual review

- [ ] Screenshot every key screen in RTL and LTR.
- [ ] Read mixed sentences aloud; the order should sound natural.
- [ ] Check that punctuation stays with the sentence.
- [ ] Confirm digits are consistent within a surface.
- [ ] Confirm the money unit is visible and correct.
- [ ] Check that long Persian words do not clip or overlap.
- [ ] Check focus order and visible focus.
- [ ] Run a screen reader in Persian; `lang="fa"` should trigger Persian voice.
- [ ] Verify emails/PDFs on a mobile client, not only a desktop preview.

## Regression triggers

Re-run the matrix when:

- a new locale or language is added;
- the font or design system changes;
- a date/number formatting library is upgraded;
- the message format or translator tool changes;
- payment or invoice templates change;
- a new component uses truncation, tables, or direction-sensitive icons.
