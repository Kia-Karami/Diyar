# RTL CSS and bidi

## Direction and language

```html
<html dir="rtl" lang="fa"></html>
```

- `dir="rtl"` sets the base direction for layout, text alignment, and the
  Unicode bidi algorithm.
- `lang="fa"` selects Persian font fallback and screen-reader pronunciation.
- Use `dir="auto"` on inputs and user-generated blocks whose language is
  unknown. The browser picks the direction from the first strong character.
- Do not set direction only in CSS if the markup needs semantic direction;
  prefer the `dir` attribute and use CSS for exceptions.

## Logical properties

| Physical            | Logical                 | Use                                   |
| ------------------- | ----------------------- | ------------------------------------- |
| `margin-left`       | `margin-inline-start`   | Start side in the writing direction   |
| `margin-right`      | `margin-inline-end`     | End side                              |
| `padding-left`      | `padding-inline-start`  |                                       |
| `padding-right`     | `padding-inline-end`    |                                       |
| `border-left`       | `border-inline-start`   |                                       |
| `left`              | `inset-inline-start`    | Positioning                           |
| `right`             | `inset-inline-end`      |                                       |
| `width`             | `inline-size`           | Horizontal size in horizontal writing |
| `height`            | `block-size`            | Vertical size                         |
| `text-align: left`  | `text-align: start`     |                                       |
| `text-align: right` | `text-align: end`       |                                       |
| `float: left`       | Avoid; use flex or grid | Logical float support is uneven       |

Flexbox and grid already follow the container direction. Use
`flex-direction: row`, not `row-reverse`, for a normal RTL row; `row-reverse`
flips it back to LTR.

## Bidi: what goes wrong

The Unicode Bidirectional Algorithm (UAX #9) resolves the order of neutral
characters from their neighbours. Latin runs and numbers are affected.

| Content                          | Problem                                                     | Fix                                                           |
| -------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| `نسخه v1.2.3`                    | Version may reorder around the Persian word                 | `<bdi>v1.2.3</bdi>`                                           |
| `قیمت 250,000 تومان`             | Digits are left-to-right, but adjacent punctuation can move | Keep digits in one run; `<bdi>` if needed                     |
| `file.txt` in a Persian sentence | Dot can attach to the wrong side                            | `<bdi>file.txt</bdi>`                                         |
| `user@example.com`               | Email can split or reorder                                  | `<bdi dir="ltr">user@example.com</bdi>`                       |
| `(نسخهٔ ۲)`                       | Parentheses can appear mirrored                             | Use Persian text order; isolate the Latin/number run          |
| A URL at the end of a line       | Punctuation may wrap to the wrong side                      | `direction: ltr` + `unicode-bidi: isolate` on the URL element |

Use `<bdi>` for inline runs. Use `unicode-bidi: isolate` with `direction` when
you need a block-level rule:

```css
.latin {
  direction: ltr;
  unicode-bidi: isolate;
  text-align: left;
}
```

Avoid manual LRM/RLM marks (`&lrm;`, `&rlm;`) unless you have a specific case
that isolation cannot solve; they are invisible and hard to maintain.

## Numbers and digits

- Type Persian digits `۰–۹` as characters. There is no CSS switch that turns
  Latin digits into Persian digits.
- For an input that accepts a number, set `inputmode="numeric"` and keep the
  value in Latin digits internally; format for display with Persian digits.
- Keep phone numbers, national IDs, and card numbers in one isolated LTR run.
- Do not mix Persian and Latin digits in the same sentence.

## Forms

```html
<label for="phone">شمارهٔ موبایل</label>
<input id="phone" dir="auto" inputmode="tel" autocomplete="tel" />
```

- Labels align to the start (right in RTL).
- Placeholders use Persian examples, not English labels.
- Error text sits below the field and starts on the same side.
- Required markers and help text use the same alignment.
- For a search field with mixed input, `dir="auto"` is usually right.

## Icons and controls

Mirror:

- back/forward arrows, chevrons, breadcrumb separators
- progress and stepper direction
- text-alignment icons
- send/enter direction when it implies reading direction

Do not mirror:

- brand logos
- clocks and media play/pause
- checkmarks and warning triangles
- numbers and letters

## Layout

- Sidebars usually start on the right.
- Tables: first column on the right; numeric columns keep their internal LTR
  order.
- Carousels and sliders move right-to-left.
- Scrollbars may stay on the right depending on the OS; do not fight it.
- Toasts and notifications usually enter from the start side.

## Testing checklist

1. Set `dir="rtl"` and `lang="fa"` on the root.
2. Search for physical properties: `margin-left`, `margin-right`,
   `padding-left`, `padding-right`, `left:`, `right:`, `text-align: left`,
   `text-align: right`, `float:`.
3. Test a sentence with a Latin brand name, a price, and a URL.
4. Test at 320px width with a long Persian string.
5. Test form inputs with Persian and Latin text.
6. Test keyboard tab order; it must follow DOM order.
7. Test with a screen reader and `lang="fa"`.
8. Test zoom at 200%; check for clipping with the taller line height.

## Common bugs

| Bug                                                | Cause                                 | Fix                                                     |
| -------------------------------------------------- | ------------------------------------- | ------------------------------------------------------- |
| Content hugs the left edge                         | `margin-left` on a right-side element | Logical property                                        |
| Icons point the wrong way                          | Directional icon not mirrored         | Mirror with `transform: scaleX(-1)` or a separate asset |
| Joined letters break apart                         | `letter-spacing` or `word-spacing`    | Set to `0`                                              |
| Latin word appears mid-sentence in the wrong place | No isolation                          | `<bdi>` or `unicode-bidi: isolate`                      |
| Phone number renders reversed                      | Digits in an RTL run with punctuation | Isolate as LTR                                          |
| Text clipped at the bottom                         | Line height too tight                 | `1.7`–`1.9`                                             |
| Layout flips unexpectedly                          | `flex-direction: row-reverse` in RTL  | Use `row`                                               |
| English punctuation looks wrong                    | Latin comma/question mark             | Use `، ؛ ؟`                                             |

## Sources

- W3C, _Arabic & Persian Layout Requirements_ — https://www.w3.org/TR/alreq/
  (retrieved 2026-12-13)
- Unicode Standard Annex #9, _Unicode Bidirectional Algorithm_ —
  https://www.unicode.org/reports/tr9/ (retrieved 2026-12-13)
- MDN, _CSS logical properties and values_ —
  https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values
  (retrieved 2026-12-13)
