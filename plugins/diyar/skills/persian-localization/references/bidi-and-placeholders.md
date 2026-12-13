# Bidi-safe strings and placeholders

## The core rule

A translated string is a complete sentence, not a bag of words. Build it in the
message file with named placeholders and let rendering handle direction.

```json
{
  "greeting": "{name}، {count, plural, one {# پیام} other {# پیام}} دارید.",
  "orderStatus": "سفارش {orderId} در وضعیت {status} است."
}
```

```js
format("greeting", { name: user.name, count: unread });
```

Do not write `'سلام ' + name + '! ' + count + ' پیام'`. Persian word order,
punctuation, and the placement of numbers are not guaranteed by concatenation.

## ICU messages

Use a formatter that implements ICU MessageFormat (or the platform equivalent)
so translators control grammar:

```
{count, plural,
  one {# پیام}
  other {# پیام}}
```

```
{role, select,
  admin {مدیر}
  member {عضو}
  other {کاربر}}
```

Rules:

- Placeholders are named, not positional.
- Do not put HTML in message strings when avoidable; use rich-text placeholders
  or render components around the formatted string.
- Keep the placeholder set identical across locales; a missing placeholder is a
  runtime bug.
- Escape literal braces per the message-format specification.
- Do not rely on `#` inside a nested plural unless the formatter supports it.

## Mixed-direction placeholders

A placeholder can resolve to an LTR run (email, URL, phone, Latin name) inside
an RTL sentence. Isolate it at render time:

```jsx
<p>
  برای ورود به <bdi dir="ltr">{loginUrl}</bdi> بروید.
</p>
```

Or, in a plain template, mark the value:

```html
<p>کد سفارش: <bdi dir="ltr">IR-2026-0042</bdi></p>
```

Do not put `&lrm;` / `&rlm;` in the translation file. Control characters are
invisible, leak into copy-paste, and survive into search indexes.

## User-generated content

Always render UGC with direction in mind:

```html
<span dir="auto">{comment.body}</span>
```

`dir="auto"` uses the first strong character. It is the right default for names,
addresses, comments, and search queries. It is wrong for values that are
always LTR (email, URL, IBAN) — use `dir="ltr"` there.

## Punctuation and numbers

- The bidi algorithm assigns trailing punctuation to the paragraph direction.
  A Persian sentence ending with a Latin token can put the full stop on the
  wrong side if the token is not isolated.
- Keep the currency label adjacent to the number and in the same direction:
  `۱٬۵۰۰٬۰۰۰ تومان`, not `تومان ۱٬۵۰۰٬۰۰۰`.
- Ranges and ratios: use the locale's punctuation and isolate limits if they are
  Latin codes. Test `۱۰٪` and `۱۰ تا ۲۰`.
- Dates with slashes can reorder visually in mixed text. Isolate the whole date
  token or use a spelled-out month.

## Translation-file hygiene

- Preserve ZWNJ (U+200C). Do not run whitespace collapsing or `trim()` over
  message bodies in build steps.
- Flag Arabic `ي` (U+064A) and `ك` (U+0643) in Persian strings; they should be
  Persian `ی` (U+06CC) and `ک` (U+06A9) unless the content is intentionally
  Arabic.
- Keep Persian punctuation: `،` (U+060C), `؛` (U+061B), `؟` (U+061F), and
  `«»` for quotes.
- Do not store HTML direction attributes in the message. Store text and render
  semantics separately.
- Keep one source of truth for the message files; do not edit generated files.

## Emails, PDFs, and server-rendered templates

- Set `lang` and `dir` on the email/PDF document, not just on the body div.
- Many email clients have weak bidi support: prefer full sentences, isolate
  tokens, and test in at least one webmail and one mobile client.
- For PDFs, embed a font with Persian glyph coverage and verify ZWNJ rendering.
  A missing glyph may show as a blank box without failing the build.
- In PDF tables, set column order and alignment deliberately; do not assume the
  renderer follows the document direction.

## Pseudolocalization for RTL

To catch layout problems before translation:

- Replace Latin strings with Persian-shaped pseudo-strings of similar length.
- Switch `dir` between `rtl` and `ltr` at runtime and compare screenshots.
- Add long ZWNJ words and long Persian names to fixtures.
- Check that icons mirror only when directional and that focus order matches
  visual order.

## Common bugs

| Symptom                                  | Likely cause                       | Fix                                  |
| ---------------------------------------- | ---------------------------------- | ------------------------------------ |
| Full stop appears at the start of a line | Latin token at the paragraph edge  | Isolate the token with `<bdi>`       |
| Phone number splits into two visual runs | Bidi resolution around punctuation | `dir="ltr"` + isolation              |
| Persian date looks reversed in a table   | Latin digits or mixed separators   | Format with `Intl`, isolate the cell |
| Parentheses flip around a Latin name     | Unisolated run                     | `<bdi dir="ltr">`                    |
| ZWNJ disappears after build              | Whitespace normalization           | Stop normalizing message bodies      |
| English name breaks the sentence order   | Concatenated string                | Full-sentence ICU message            |
