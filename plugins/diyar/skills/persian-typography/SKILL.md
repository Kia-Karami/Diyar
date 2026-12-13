---
name: persian-typography
description: Build and review right-to-left Persian interfaces and typography. Use when laying out a Persian UI, mixing Persian with Latin text or numbers, choosing a Persian font and license, setting line height or alignment, or fixing bidi and RTL layout bugs.
---

# Persian typography

Persian is right-to-left, cursive, and taller on the line than Latin. Layouts
built with `left`/`right` and Latin defaults break in ways that are easy to miss
in code review: margins on the wrong side, Latin numbers jumping, joined letters
falling apart under letter-spacing, and tight line height clipping
descenders. This skill covers the CSS, bidi, font, and spacing decisions that
make a Persian interface look native.

## When to use

- Building or reviewing a Persian (RTL) web or app interface.
- Mixing Persian with Latin words, URLs, code, or numbers.
- Choosing a Persian font and checking its license.
- Fixing bidi order, alignment, spacing, or line-height problems.
- Setting design tokens for a Persian product.

Not for: writing or editing Persian copy (use `persian-writing`), or Arabic
typography for other languages (the principles overlap, but the fonts and
punctuation differ).

## Hard rules

1. **Set direction and language on the root.** `<html dir="rtl" lang="fa">` or
   the app's equivalent. Without `lang`, screen readers and font fallback guess.
2. **Use logical properties, not physical sides.** `margin-inline-start`,
   `padding-inline`, `border-inline-start`, `inset-inline-start`,
   `text-align: start`. Physical `left`/`right` values are the main source of
   RTL bugs.
3. **Never apply `letter-spacing` to Persian.** It breaks cursive joining and
   looks broken. Keep it at `0`; the same applies to `word-spacing` tricks.
4. **Never uppercase Persian.** `text-transform: uppercase` has no meaning for
   the script and can affect embedded Latin inconsistently.
5. **Use a generous line height.** Persian ascenders and descenders need more
   room than Latin: start at `1.7`–`1.9` for body text, not `1.4`.
6. **Put a Persian font first in the stack.** Example:
   `font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif;` with
   `font-display: swap` for web fonts.
7. **Check the font license.** Vazirmatn, Sahel, and Shabnam are SIL Open Font
   License. IRANSans and Yekan Bakh are proprietary and require a license from
   the foundry; do not ship them without one.
8. **Isolate embedded Latin and numbers.** Wrap a Latin run, URL, code, or
   phone number in `<bdi>` or use `unicode-bidi: isolate` with an explicit
   `dir`. This keeps the Latin run internally left-to-right inside RTL text.
9. **Persian digits are characters, not a font feature.** Type `۰–۹`. Do not
   expect `font-variant-numeric` to convert Latin digits.
10. **Do not justify UI text.** Browsers do not implement Persian kashida
    justification reliably; `text-align: justify` stretches spaces and creates
    rivers. Use `text-align: start` for paragraphs and labels.
11. **Mirror directional icons, not logos.** Chevrons, arrows, back buttons, and
    progress indicators flip; brand marks, clocks, and media controls usually
    do not.
12. **DOM order is reading order.** Put the first-read element first in the
    markup. Do not reverse with CSS alone; keyboard and screen-reader order
    follow the DOM.
13. **Test with real mixed content.** A Persian sentence with an English product
    name, a price, and a URL exposes bidi bugs that plain Persian does not.

## Workflow

1. Set `dir="rtl"` and `lang="fa"` on the root, and `dir="auto"` on
   user-generated fields whose language is unknown.
2. Replace physical spacing with logical properties. Search the codebase for
   `margin-left`, `margin-right`, `padding-left`, `padding-right`,
   `text-align: left`, and `float: left`.
3. Set the Persian font stack, line height, and font sizes. Load only the
   weights you use.
4. Add bidi isolation for Latin runs, URLs, code, and phone numbers.
5. Check digits, punctuation, and form inputs.
6. Test at 320px width, with long Persian strings, and with mixed content.
7. Run an accessibility pass: language, focus order, contrast, zoom.

## Examples

| Wrong                                                         | Right                       | Why                               |
| ------------------------------------------------------------- | --------------------------- | --------------------------------- |
| `margin-left: 16px`                                           | `margin-inline-start: 16px` | Flips with direction              |
| `text-align: left`                                            | `text-align: start`         | Follows the writing direction     |
| `padding-right: 8px`                                          | `padding-inline-end: 8px`   | Logical side                      |
| `letter-spacing: 0.02em`                                      | `letter-spacing: 0`         | Preserves cursive joining         |
| `text-transform: uppercase`                                   | (remove)                    | No uppercase in Persian           |
| `line-height: 1.4`                                            | `line-height: 1.8`          | Avoids clipping                   |
| `<span dir="ltr">v1.2.3</span>` in RTL text without isolation | `<bdi>v1.2.3</bdi>`         | Keeps the version LTR and ordered |
| `<input>` with no direction                                   | `<input dir="auto">`        | Adapts to the typed language      |
| `text-align: justify`                                         | `text-align: start`         | No reliable kashida justification |

A minimal RTL page:

```html
<!doctype html>
<html dir="rtl" lang="fa">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      :root {
        font-family: Vazirmatn, "Segoe UI", Tahoma, sans-serif;
        line-height: 1.8;
      }
      .card {
        margin-inline-start: 1rem;
        padding-inline: 1rem;
        text-align: start;
      }
      .latin {
        unicode-bidi: isolate;
        direction: ltr;
      }
    </style>
  </head>
  <body>
    <div class="card">نسخهٔ <bdi>v1.2.3</bdi> منتشر شد. قیمت: ۲۵۰٬۰۰۰ تومان.</div>
  </body>
</html>
```

## Reference files

| File                    | Load when                                        |
| ----------------------- | ------------------------------------------------ |
| `references/rtl-css.md` | Logical properties, bidi, forms, icons, testing  |
| `references/fonts.md`   | Font choices, licenses, weights, fallback stacks |

## Deterministic helpers

Typography is visual; there is no script for it. Planned design tokens for Diyar
products (planned): spacing, type scale, and RTL-safe defaults.

## Sources

- W3C, _Arabic & Persian Layout Requirements_ (direction, bidi, joining,
  numerals, line layout) — https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
- MDN, _CSS logical properties and values_ —
  https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values
  (retrieved 2026-12-13)
- Vazirmatn, Sahel, Shabnam font repositories and licenses —
  https://github.com/rastikerdar (retrieved 2026-12-13)
- Full ledger and confidence labels: `sources.md`
