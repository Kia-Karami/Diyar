# RTL and bidi for Persian web UI

## Direction belongs to the document

```html
<!doctype html>
<html lang="fa" dir="rtl"></html>
```

- Persian-first product: `dir="rtl"` on `<html>`.
- Bilingual product: set `lang`/`dir` per locale, and `dir="auto"` for user text.
- Do not put `direction: rtl` on a component and call it done. Direction changes
  inline bidi ordering, scrollbar side, form control rendering, flex/grid
  placement, and the meaning of `start`/`end`.

## Logical properties

| Physical (avoid for direction)   | Logical (prefer)                                          |
| -------------------------------- | --------------------------------------------------------- |
| `margin-left` / `margin-right`   | `margin-inline-start` / `margin-inline-end`               |
| `padding-left` / `padding-right` | `padding-inline-start` / `padding-inline-end`             |
| `border-left` / `border-right`   | `border-inline-start` / `border-inline-end`               |
| `left` / `right`                 | `inset-inline-start` / `inset-inline-end`                 |
| `text-align: left/right`         | `text-align: start/end`                                   |
| `float: left/right`              | `float: inline-start/inline-end`                          |
| `border-radius` corners          | `border-start-start-radius`, `border-start-end-radius`, … |

`flex-direction: row` and CSS grid auto-placement already follow the writing
direction. Do not manually reverse arrays or set `flex-direction: row-reverse`
for RTL. If you do, the layout breaks when the user switches to English.

## Bidi isolation

The Unicode bidi algorithm resolves direction from surrounding text. Mixed runs
without isolation can reorder punctuation or split a number. Isolate every
foreign-direction run:

```html
<p>برای پیگیری با شماره <bdi dir="ltr">+98 912 123 4567</bdi> تماس بگیرید.</p>
<p>لینک پنل: <bdi dir="ltr">https://panel.example.ir/login</bdi></p>
```

CSS alternative:

```css
.ltr-token {
  unicode-bidi: isolate;
  direction: ltr;
}
```

Guidelines:

- Emails, URLs, phone numbers, IBANs, card numbers, tracking codes, and version
  strings are LTR tokens even inside Persian text.
- `dir="auto"` for user-generated content (names, comments, addresses, search
  queries).
- Do not insert `&lrm;` / `&rlm;` marks to fix layout. Fix the isolation instead;
  marks leak into copied text and search.
- A trailing colon or full stop belongs to the paragraph direction, not the
  embedded token. Full sentences are safer than concatenated fragments.

## Forms

- Use `inputmode="numeric"` for digits-only fields and `inputmode="tel"` for
  phone, but keep `type="text"` for values with leading zeros and separators.
- Set `dir="ltr"` on email, URL, password, card number, IBAN, and OTP fields.
  Set `dir="auto"` on name/address fields.
- Normalize digits before parsing. Accept `۰۱۲`, `٠١٢`, and `012`; store Latin
  digits; display according to the locale.
- Do not use `type="number"` for national IDs, phone numbers, postal codes, or
  card numbers. It permits `e`, strips leading zeros in some browsers, and
  exposes spinner controls that make sense for quantities only.
- Validation messages should repeat the offending value in an isolated token so
  the user can see exactly what was rejected.

## Icons and controls

Mirror only directional icons:

| Mirror                                     | Do not mirror                      |
| ------------------------------------------ | ---------------------------------- |
| Back/forward arrows, breadcrumb chevrons   | Play/pause, media controls         |
| Text-indent, list bullets, blockquote bar  | Checkmarks, plus, close, search    |
| Progress direction in a multi-step flow    | Logos and brand marks              |
| Slider direction (if semantically forward) | Clockwise refresh, download arrows |

Media players, charts with a time axis, and code blocks usually stay LTR. Wrap
them in `dir="ltr"` explicitly rather than relying on the inherited direction.

## Typography

- Body line-height: 1.6–1.9. Persian needs more vertical room than Latin at the
  same font size.
- Avoid negative `letter-spacing`. It breaks Persian joins and ZWNJ spacing.
- Do not use `text-transform: uppercase`; Persian has no case.
- Test fixed-height buttons and table rows with `گ`, `چ`, `ژ`, `پ`, `ی`, and
  ZWNJ words such as `می‌رود`, `کتاب‌ها`, `نمی‌خواهم`.
- Use `font-feature-settings` only when the font documents it. Do not enable
  Arabic-specific features blindly; Persian and Arabic share glyphs but not all
  conventions.
- Avoid `text-overflow: ellipsis` on Persian headings unless you test it; the
  ellipsis can land on the wrong side in mixed text.

## Testing checklist

- [ ] `<html lang="fa" dir="rtl">` (or the correct locale container).
- [ ] No direction-sensitive physical properties in new CSS.
- [ ] Layout works when `dir` is switched to `ltr` at runtime.
- [ ] Mixed text: phone, email, URL, English brand, number with percent.
- [ ] Punctuation stays with the correct sentence.
- [ ] Forms accept Persian, Arabic-Indic, and Latin digits.
- [ ] LTR fields have `dir="ltr"`; user text has `dir="auto"`.
- [ ] Long Persian words and ZWNJ words do not clip.
- [ ] Icons mirror only when directional.
- [ ] Keyboard focus order follows visual order.
- [ ] Screen reader announces Persian with the right language.
