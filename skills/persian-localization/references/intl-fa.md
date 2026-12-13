# Intl behavior for Persian (fa / fa-IR)

All outputs below were produced on Node 24.4.1 on 2026-12-13. ICU data can differ
between runtimes and browser versions; run the same snippets in your target
runtime before locking snapshots.

## Locale resolution

```js
new Intl.DateTimeFormat("fa-IR").resolvedOptions();
// { locale: 'fa-IR', calendar: 'persian', numberingSystem: 'arabext', ... }

new Intl.NumberFormat("fa").resolvedOptions();
// { locale: 'fa', numberingSystem: 'arabext', ... }
```

`fa-IR` resolves to the Persian calendar by default in this ICU build. Still
write `fa-IR-u-ca-persian` for display dates so the intent is explicit.

## Plural rules

CLDR cardinal rules for `fa`:

```
one:   i = 0 or n = 1
other: everything else
```

Verified:

```js
const pr = new Intl.PluralRules("fa");
[0, 1, 2, 3, 0.5, 1.5].map((n) => pr.select(n));
// ['one', 'one', 'other', 'other', 'one', 'other']
```

Note that `0` and `0.5` are `one`. Do not translate English plural logic
mechanically.

## Collation and sorting

```js
const coll = new Intl.Collator("fa");
coll.compare("آ", "ا"); // -1  → آ sorts before ا
coll.compare("ک", "ك"); // -1  → Persian ک before Arabic ك
coll.compare("ی", "ي"); // -1  → Persian ی before Arabic ي
["ب", "ا", "آ", "پ"].sort(coll.compare); // ['آ', 'ا', 'ب', 'پ']
```

At `sensitivity: 'base'`, Persian and Arabic letter variants compare equal, and
ZWNJ is ignored:

```js
const base = new Intl.Collator("fa", { sensitivity: "base" });
base.compare("ک", "ك"); // 0
base.compare("می‌رود", "میرود"); // 0 — first string has ZWNJ, second does not
```

Use the default collator for display order and a base/sensitive strategy plus
explicit normalization for search matching. Do not rely on collation alone for
search dedupe.

## Numbers

```js
new Intl.NumberFormat("fa-IR").format(1234567.89);
// '۱٬۲۳۴٬۵۶۷٫۸۹'
// separators: U+066C (٬) thousands, U+066B (٫) decimal
```

Other outputs:

```js
new Intl.NumberFormat("fa-IR", { style: "percent" }).format(0.1); // '۱۰٪'
new Intl.NumberFormat("fa-IR", { notation: "compact" }).format(62064400);
// '۶۲ میلیون'
```

Options worth setting explicitly:

- `useGrouping: true`
- `minimumFractionDigits` / `maximumFractionDigits` for money
- `notation: 'compact'` for large counts, but test the separator and spacing
- `signDisplay: 'exceptZero'` for deltas

Persian digits are the locale default. If the product wants Latin digits in a
specific surface (developer tables, IDs), set `numberingSystem: 'latn'` there
rather than post-processing the string.

## Dates and times

```js
const d = new Date("2026-12-13T12:00:00Z");
new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long" }).format(d);
// '۲۲ آذر ۱۴۰۵'

new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(d);
// '۱۴۰۵/۰۹/۲۲'

new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(d);
// '۱۴۰۵/۹/۲۲'
```

- Use `timeZone: 'Asia/Tehran'` for Iranian wall-clock times.
- Store UTC or epoch milliseconds. Do not persist the localized string.
- Iran has not observed daylight saving time since 2022; verify current rules
  before scheduling recurring local-time events.
- For relative time, `Intl.RelativeTimeFormat('fa')` exists, but Persian
  phrasing often needs custom copy; review the output.

## Currency

```js
new Intl.NumberFormat("fa-IR", { style: "currency", currency: "IRR" }).format(1500000);
// '‎ریال ۱٬۵۰۰٬۰۰۰'  (note the RLM prefix)
```

- `IRR` is Rial. Toman is 10 Rial and is not an ISO 4217 currency.
- ICU accepted `IRT` in this runtime and formatted it as a pseudo-currency, but
  support varies. Prefer an explicit label: `۱٬۵۰۰٬۰۰۰ تومان`.
- Set `currencyDisplay` deliberately (`'symbol'`, `'name'`, `'code'`).
- Keep the unit in the field name (`amount_toman`, `amount_rial`) across the
  stack.

## Sorting Persian strings with digits

Mixed Persian text and Latin identifiers need a deliberate collator:

```js
const coll = new Intl.Collator("fa", { numeric: true });
["آیتم ۱۰", "آیتم ۲", "آیتم ۱"].sort(coll.compare);
// ['آیتم ۱', 'آیتم ۲', 'آیتم ۱۰']
```

Numeric collation only works when the digits are in a form the collator
recognizes; normalize Persian/Arabic-Indic digits first if the data is mixed.

## RTL-neutral string operations

These are code-unit operations, not direction-aware:

- `slice`, `substring`, `padStart`, `padEnd`, `split`, `replace`
- `.length` counts UTF-16 code units, not grapheme clusters
- regex `\s` does not match ZWNJ; handle U+200C explicitly

For truncation, use `Intl.Segmenter('fa', { granularity: 'grapheme' })` and
truncate by grapheme, or use CSS `line-clamp` for display. Never cut a string
in the middle of a ZWNJ sequence or an emoji.
