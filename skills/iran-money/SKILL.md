---
name: iran-money
description: Parse, convert, and present Iranian amounts correctly in Toman and Rial. Use when prices appear in Persian, when converting between Toman and Rial, expanding میلیون/میلیارد shorthand, calculating VAT, or describing installments, deposits, rent, and cheques.
---

# Iranian money

Iran's official currency is the rial, but daily life runs on the toman:
1 toman = 10 rial. Mixing the two is a factor-of-ten error, the most expensive
mistake in this domain. This skill makes the unit explicit and keeps parsing
and conversion out of the model's head.

## When to use

- Reading or writing a price in Persian or English.
- Converting between toman and rial.
- Parsing `۲٬۵۰۰٬۰۰۰ تومان`, `۲.۵ میلیون`, or `۱۲ هزار`.
- Describing deposits, rent, installments, cheques, or VAT.
- Comparing prices from listings or shops.

Not for: investment or exchange-rate advice, tax filing, or legal advice about
cheques and contracts.

## Hard rules

1. **1 toman = 10 rial.** The rial is the official unit; the toman is the
   everyday unit. State which one you mean every time.
2. **Never convert silently.** If the source says rial, show the toman value
   and label both. If the source omits the unit, say you assumed toman and
   why (Persian price quotes usually use toman).
3. **Expand shorthand when precision matters.** `۲.۵ میلیون` = 2,500,000;
   `۱.۲ میلیارد` = 1,200,000,000. Contracts and invoices get full amounts,
   not shorthand.
4. **Parse with the helper.** Run `scripts/money.mjs parse`; it handles
   Persian/Arabic/Latin digits, `٬`, `٫`, labels such as `قیمت` and `ودیعه`,
   and `هزار/میلیون/میلیارد`.
5. **Treat the VAT rate as volatile.** The rate is set by law and budget and
   has changed. Never hard-code it in an answer; verify the rate for the
   transaction date at tax.gov.ir and pass it to the script explicitly.
6. **Keep deposit and rent separate.** In rental listings, `ودیعه` (deposit)
   and `اجاره` (monthly rent) are different numbers. Do not add, compare, or
   convert them into one figure.
7. **Round explicitly.** If you round, say so and show the exact value. Do not
   drop decimals silently; rial-to-toman conversion can produce them.
8. **No legal or tax advice.** Cheque and installment content is informational;
   point to a qualified professional for decisions.

## Workflow

1. Read the source string and identify the label (`قیمت`, `ودیعه`, `اجاره`,
   `مبلغ`, `هزینه`) and the unit (`تومان`, `ریال`, `IRT`, `IRR`).
2. Parse with `scripts/money.mjs parse`.
3. Inspect `currency_stated`, `warning`, `amount_toman`, and `amount_rial`.
4. Decide the presentation unit. For Persian audiences default to toman and
   write the unit in words; when the source was rial, show both.
5. Re-format with `scripts/money.mjs format`.
6. For VAT, get the rate from a dated official source and run
   `scripts/money.mjs vat <base> --rate <percent>`.
7. Verify: the toman/rial pair differs by exactly 10×, the shorthand expanded
   correctly, and the unit is visible in the final text.

## Examples

| Wrong                                               | Right                             | Why                                 |
| --------------------------------------------------- | --------------------------------- | ----------------------------------- |
| `۲٬۵۰۰٬۰۰۰ تومان` and `۲٬۵۰۰٬۰۰۰ ریال` are the same | 2,500,000 toman = 25,000,000 rial | 1 toman = 10 rial                   |
| `۲ میلیون ریال` = 2,000,000 toman                   | 200,000 toman                     | Rial value divided by 10            |
| `۱۲ هزار تومان` = 120,000                           | 12,000 toman                      | هزار = 1,000                        |
| `۱.۵ میلیارد` = 150,000,000                         | 1,500,000,000                     | میلیارد = 1,000,000,000             |
| Adding `ودیعه` and `اجاره` into one price           | Report them separately            | Different obligations               |
| `price + 10% VAT` without checking                  | Verify the current rate first     | Rate is volatile                    |
| `۲.۵ میلیون` in a contract                          | `۲٬۵۰۰٬۰۰۰ تومان`                 | Full amount where precision matters |

## Reference files

| File                     | Load when                                                                                |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `references/currency.md` | Toman/rial details, presentation patterns, VAT, installments, cheques, listing semantics |

## Deterministic helpers

- `node scripts/money.mjs parse "<price string>"`
  — returns `label`, `amount`, `currency`, `currency_stated`,
  `amount_toman`, `amount_rial`, `multiplier_word`, `warning`. Non-zero exit
  on unparseable input.
- `node scripts/money.mjs format <amount> --unit toman|rial --digits persian|latin [--lang fa|en]`
  — formats with `٬` or `,` and the correct unit word.
- `node scripts/money.mjs rial-to-toman <amount>` and
  `toman-to-rial <amount>` — exact conversion, no rounding.
- `node scripts/money.mjs vat <base> --rate <percent>`
  — requires `--rate`; returns `base`, `vat`, `total`.
- `node scripts/money.mjs --self-test` — known-answer vectors.

## Sources

- Central Bank of Iran (بانک مرکزی جمهوری اسلامی ایران), currency and rial
  definition — https://www.cbi.ir (not fetched: network blocked in the build
  environment; the 1:10 relationship is stable and encoded in the script).
- Iranian Tax Administration (سازمان امور مالیاتی), VAT rate and rules —
  https://tax.gov.ir (not fetched; rate is explicitly marked volatile and
  required as an input).
- Full ledger with access status and confidence: `sources.md`.
