# Persian punctuation and numbers

Persian uses its own punctuation marks. Substituting Latin marks is one of the
most visible errors in machine-written Persian. Spacing is consistent: no space
before a mark, one space after it (opening quotes and brackets follow the same
logic on their inner side).

## Marks

| Mark                | Character | Unicode         | Use                                        |
| ------------------- | --------- | --------------- | ------------------------------------------ |
| Comma               | ،         | U+060C          | Between clauses and list items             |
| Semicolon           | ؛         | U+061B          | Stronger break than the comma              |
| Question mark       | ؟         | U+061F          | End of a question                          |
| Quotation marks     | « »       | U+00AB / U+00BB | Quotes; no space inside                    |
| Percent             | ٪         | U+066A          | After the number, no space                 |
| Decimal separator   | ٫         | U+066B          | Between integer and fraction               |
| Thousands separator | ٬         | U+066C          | Every three digits                         |
| Ellipsis            | …         | U+2026          | Omission; or three dots                    |
| Colon               | :         | U+003A          | Common in Persian too                      |
| Parentheses         | ( )       | U+0028 / U+0029 | Explanation; space before the opening mark |
| En dash             | –         | U+2013          | Compact ranges                             |

Full stop: `.` U+002E is normal at the end of a Persian sentence.
Exclamation mark: `!` U+0021 is normal.

## Spacing

- `سلام، حال شما چطور است؟` — no space before `،` or `؟`.
- `او گفت: «فردا می‌آیم.»` — the colon is followed by one space; no space after
  `«` or before `»`.
- Lists: `کتاب، دفتر، و خودکار` — the comma attaches to the previous word.
- Parentheses: `این نسخه (نسخهٔ آزمایشی) است.` — a space before `(` and after
  `)`, none inside.
- Do not put a space before a full stop.

## Quotes

- Primary: «متن نقل‌شده»
- Nested quote inside a quote: «او گفت: "فردا می‌آیم"» — Persian normally uses
  the same guillemets or Latin double quotes for the inner level. Be consistent.
- Do not use `"` as the only quote style in formal Persian; keep it for code or
  when the product style guide requires it.

## Numbers

- Persian digits: `۰ ۱ ۲ ۳ ۴ ۵ ۶ ۷ ۸ ۹` (U+06F0–U+06F9).
- Thousands: `۲۵۰٬۰۰۰`
- Decimal: `۳٫۵`
- Percent: `۲۵٪` (no space)
- Currency: `۲۵۰٬۰۰۰ تومان` (space before the unit)
- Units: `۵ کیلوگرم`, `۱۰ متر`
- Date: `۱۴۰۴/۰۹/۲۲` — Persian digits, slashes, no spaces.
- Time: `۱۴:۳۰`
- Negative numbers: `−۱۰` or `منفی ۱۰` in prose; keep the minus sign consistent.

CLDR's Persian locale uses the Eastern Arabic-Indic digits (U+06F0–U+06F9) as
the default numbering system, with `٬` as the group separator and `٫` as the
decimal separator. Use that as the default for Persian copy.

## Ranges

- Prefer the word: `۱۰ تا ۲۰ کیلوگرم`.
- In compact UI, an en dash is acceptable: `۱۰–۲۰`.
- Do not use a hyphen (`-`) as a range mark; it reads as a compound or a code.

## Digits in mixed text

| Context                      | Digits                          | Example                  |
| ---------------------------- | ------------------------------- | ------------------------ |
| Persian prose                | Persian                         | ۲۵۰٬۰۰۰ تومان            |
| UI labels and prices         | Persian                         | قیمت: ۲۵۰٬۰۰۰ تومان      |
| Phone numbers                | One convention, kept everywhere | ۰۹۱۲۱۲۳۴۵۶۷              |
| Code, URLs, emails, versions | Latin                           | v1.2.3, user@example.com |
| IDs and tracking numbers     | Latin                           | 1234567890               |

Never mix Persian and Latin digits in the same phrase or table column. If a
table must contain Latin IDs, keep a separate column with Persian labels.

## Common mistakes

| Wrong                   | Right                   |
| ----------------------- | ----------------------- |
| سلام, حال شما چطور است? | سلام، حال شما چطور است؟ |
| او گفت: "فردا می‌آیم"   | او گفت: «فردا می‌آیم.»  |
| ۲۵۰,۰۰۰ تومان           | ۲۵۰٬۰۰۰ تومان           |
| ۳.۵ کیلوگرم             | ۳٫۵ کیلوگرم             |
| ۲۵ ٪ تخفیف              | ۲۵٪ تخفیف               |
| بازه ۱۰-۲۰              | بازه ۱۰ تا ۲۰           |

## Sources

- CLDR, Persian (`fa`) number formats —
  https://github.com/unicode-org/cldr-json (retrieved 2026-12-13)
- W3C, _Arabic & Persian Layout Requirements_, numerals and punctuation —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
- Details and confidence: `../sources.md`
