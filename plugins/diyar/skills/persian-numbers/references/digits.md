# Digits, separators, bidi, and collation

## Code points

| Character | Code point    | Name                                  | Use                                |
| --------- | ------------- | ------------------------------------- | ---------------------------------- |
| ۰-۹       | U+06F0–U+06F9 | EXTENDED ARABIC-INDIC DIGIT ZERO…NINE | Persian digits                     |
| ٠-٩       | U+0660–U+0669 | ARABIC-INDIC DIGIT ZERO…NINE          | Arabic, not Persian                |
| 0-9       | U+0030–U+0039 | DIGIT ZERO…NINE                       | Latin, code, URLs                  |
| ٬         | U+066C        | ARABIC THOUSANDS SEPARATOR            | Persian thousands                  |
| ٫         | U+066B        | ARABIC DECIMAL SEPARATOR              | Persian decimal                    |
| ٪         | U+066A        | ARABIC PERCENT SIGN                   | Persian percent                    |
| ،         | U+060C        | ARABIC COMMA                          | Sentence punctuation, not grouping |
| ZWNJ      | U+200C        | ZERO WIDTH NON-JOINER                 | Word joining, not numeric          |

The common mistakes:

- Copying Arabic-Indic `١٢٣` into Persian text. It renders, but Persian
  readers see the wrong digit shapes.
- Using the Arabic comma `،` as a thousands separator. Use `٬` (U+066C).
- Using Latin `,` and `.` inside Persian numbers. Acceptable in code and
  technical tables; a tell in polished prose.

## Number formatting

- **Grouping:** three digits, separated by `٬`: `۱۲٬۳۴۵٬۶۷۸`.
- **Decimals:** `٫`: `۱۲٬۳۴۵٫۶۷`.
- **Percent:** `٪`: `۱۸٪`.
- **Negative:** the minus sign precedes the number: `−۴۲` or `-۴۲`.
- **Ranges:** use `تا` or an en dash with spaces: `۱۰ تا ۲۰` or `۱۰–۲۰`.
- **Ordinals and dates:** see `ordinals.md`.
- **Intl:** `Intl.NumberFormat("fa-IR")` may emit Persian digits and `٬`, but
  output varies by ICU build. For deterministic output use the skill script,
  which implements grouping directly.

## Bidi behavior

Persian is right-to-left; digits are direction-neutral (European Number,
`EN`, or Arabic Number, `AN`). Two practical rules:

1. In mixed text, wrap Latin identifiers, file paths, and URLs in a bidi
   isolate so adjacent Persian punctuation does not jump to the wrong side:
   - HTML: `<bdi>https://example.com</bdi>`
   - Plain text: `⁨https://example.com⁩` (FIRST STRONG ISOLATE …
     POP DIRECTIONAL ISOLATE).
2. Do not manually reverse strings. Use `dir="rtl"` on the container and let
   the bidi algorithm place numbers.

CSS:

```css
.num {
  direction: rtl;
  unicode-bidi: isolate;
  font-variant-numeric: lining-nums tabular-nums;
}
```

Use a font with Persian digits (Vazirmatn, Sahel, Shabnam) so `۰-۹` render as
Persian shapes rather than fallback glyphs.

## Collation

Persian alphabetical order differs from code-point order. Sort with:

```js
new Intl.Collator("fa", { numeric: true }).compare(a, b);
```

Order highlights: `آ` before `ا`, then `ب پ ت ث ج چ ح خ د ذ ر ز ژ س ش ص ض ط
ظ ع غ ف ق ک گ ل م ن و ه ی`. The numeric option makes `۲` sort before `۱۰`.

Never sort with `Array.prototype.sort()` without a comparator: it compares
UTF-16 code units, which puts `ی` and `ک` far from their alphabet positions
and orders numeric strings lexically.

## Parsing

Before `Number()`, normalize:

1. Convert Persian and Arabic-Indic digits to Latin.
2. Replace `٬`, `,`, and spaces used as grouping with nothing.
3. Replace `٫` with `.`.
4. Strip `٪`, `%`, currency words, and labels.
5. Parse, then re-apply the multiplier (`هزار`, `میلیون`, `میلیارد`).

The script `scripts/numbers.mjs parse` does this and reports what it found.
