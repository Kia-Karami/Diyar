---
name: persian-numbers
description: Write, convert, parse, and sort Persian numbers correctly. Use when producing Persian text with digits, choosing between Persian/Arabic-Indic/Latin numerals, handling ٬ and ٫ separators, expanding هزار/میلیون/میلیارد shorthand, writing ordinals, or sorting Persian strings.
---

# Persian numbers

Persian text uses its own digit set, its own separators, and word-based
ordinals. Models routinely mix in Arabic-Indic digits, put Latin commas in
Persian prose, and write `۳م` for "third". This skill makes numbers correct and
keeps the model from doing digit or collation work in its head.

## When to use

- Producing or reviewing Persian text that contains numbers, prices, scores,
  dates, statistics, or lists.
- Converting digits between Persian, Arabic-Indic, and Latin.
- Parsing a Persian number that uses `٬`, `٫`, `٪`, or `میلیون`-style shorthand.
- Sorting Persian names or labels.
- Writing ordinals (`اول`, `سوم`, `بیستویکم`) or date labels (`یکم فروردین`).

Not for: currency semantics (`iran-money`), date conversion (`jalali-dates`),
or identifier checksums (`iran-data-formats`).

## Hard rules

1. **Use the right digit set.** Persian prose uses ۰-۹ (U+06F0–U+06F9).
   Arabic-Indic ٠-٩ (U+0660–U+0669) is a different set and reads as foreign
   in Persian. Latin 0-9 belongs in code, URLs, and English text. Never mix
   sets inside one number.
2. **Separators match the script.** Persian prose and UI use ٬ (U+066C) for
   thousands, ٫ (U+066B) for decimals, and ٪ (U+066A) for percent. Latin text
   uses `,` `.` `%`. A Latin comma inside a Persian number is a
   machine-translation tell even though many people type it.
3. **Convert with the helper, never by retyping.** Run
   `scripts/numbers.mjs convert` or the MCP tool `fa_convert_digits`. Retyping
   is how one digit in a long number silently changes.
4. **Expand shorthand when precision matters.** `۲.۵ میلیون` means 2,500,000;
   `۱.۲ میلیارد` means 1,200,000,000. In contracts, invoices, and formal
   documents write the full number and, where required, the amount in words.
5. **Ordinals are words.** Write `اول`, `دوم`, `سوم`, `بیستویکم` — never
   `۱م`, `۲م`, `۳م`. Date labels use `یکم` for day one (`یکم فروردین`);
   rankings use `اول` (`تیم اول شد`). See `references/ordinals.md`.
6. **Never sort Persian strings by code point.** Use
   `Intl.Collator("fa", { numeric: true })`. Code-point order misplaces
   `چ`, `ژ`, `ک`, `گ`, `ی` and sorts `۱۰` before `۲`.
7. **Isolate numbers in mixed-direction text.** Numbers are direction-neutral;
   wrap Latin identifiers, paths, and URLs next to Persian in a bidi isolate
   (`<bdi>` or U+2068…U+2069) so trailing punctuation stays attached.

## Workflow

1. Decide the digit set from context: Persian prose → Persian digits;
   code, URLs, IDs → Latin; quoting a source → keep the source's digits.
2. Normalize separators and Arabic letter variants (`ي→ی`, `ك→ک`).
3. Convert digits with `scripts/numbers.mjs convert`.
4. For a number embedded in text, parse it with `scripts/numbers.mjs parse`
   and inspect `multiplier_word`, `percent`, and `value` before using it.
5. Sort Persian lists with `scripts/numbers.mjs sort`.
6. Verify: one digit set per number, correct separators, and the converted
   string round-trips to the same value.

## Examples

| Wrong                   | Right                   | Why                                                    |
| ----------------------- | ----------------------- | ------------------------------------------------------ |
| `قیمت: 1,250,000 تومان` | `قیمت: ۱٬۲۵۰٬۰۰۰ تومان` | Persian digits and Persian separators in Persian prose |
| `۲.۵ میلیون تومان`      | `۲٫۵ میلیون تومان`      | Persian decimal separator; value is 2,500,000          |
| `رتبه ۳م`               | `رتبه سوم`              | Ordinals are words, not digit + م                      |
| `١٢٣` in Persian text   | `۱۲۳`                   | Arabic-Indic digits are not Persian digits             |
| sort: `۱۰, ۲, ۱`        | `۱, ۲, ۱۰`              | Numeric collation, not string order                    |
| `بیست و یکم`            | `بیستویکم`              | ZWNJ joins the ordinal parts                           |

## Reference files

| File                     | Load when                                                                |
| ------------------------ | ------------------------------------------------------------------------ |
| `references/ordinals.md` | Writing ordinals, date labels, fractions, or `اولین/دومین` forms         |
| `references/digits.md`   | Unicode code points, separators, bidi, collation, and formatting details |

## Deterministic helpers

- `node scripts/numbers.mjs convert "<text>" --to persian|arabic|latin`
  — converts every digit; JSON out.
- `node scripts/numbers.mjs parse "<text>"`
  — returns `value`, `percent`, `multiplier_word`, `had_fraction`, `exact`.
  Rejects non-numeric input with a non-zero exit.
- `node scripts/numbers.mjs format <number> --digits persian|latin`
  — groups with `٬` or `,`; `--no-group` disables grouping.
- `node scripts/numbers.mjs sort "<comma-separated>"`
  — Persian collation with numeric ordering.
- `node scripts/numbers.mjs --self-test` — known-answer vectors.
- `@diyar/core` `convertDigits(input, target)` is implemented, and the
  `diyar-core` MCP server exposes `fa_convert_digits`.

## Sources

- Unicode Standard, Arabic block (U+0600–U+06FF) and extended Arabic-Indic
  digits — https://www.unicode.org/charts/PDF/U0600.pdf (not fetched: network
  blocked in the build environment; code points verified against Node and the
  repo's existing `convertDigits`).
- ECMA-402 `Intl.Collator` and `numeric` option —
  https://tc39.es/ecma402/#collator-objects (not fetched; behavior verified
  locally with Node's full-ICU build).
- Full ledger with access status and confidence: `sources.md`.
