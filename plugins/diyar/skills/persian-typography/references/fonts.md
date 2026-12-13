# Persian fonts and licenses

## What a Persian font must do

- Cover Persian letters, including `پ چ ژ گ` and `ی/ک` (U+06CC/U+06A9).
- Shape cursive joining correctly across ZWNJ.
- Include Persian digits `۰–۹` and the Persian punctuation marks.
- Render diacritics and the common ligatures without clipping.
- Have enough weights for the interface (at least regular and bold).
- Ship a license that allows your distribution model.

Test a candidate with this string, which exercises joining, ZWNJ, digits, and
punctuation:

```text
می‌روم به کتاب‌فروشی؛ قیمت: ۲۵۰٬۰۰۰ تومان. «سلام»
```

Check that `می‌روم` keeps the ZWNJ break, `کتاب‌فروشی` joins correctly, and the
digits and separators are Persian.

## Common choices

| Font              | License                | Strengths                                         | Cautions                                       |
| ----------------- | ---------------------- | ------------------------------------------------- | ---------------------------------------------- |
| Vazirmatn         | SIL OFL 1.1            | Modern, legible, variable weights, Latin included | Large; subset for web                          |
| Sahel             | SIL OFL 1.1            | Clean UI face, multiple weights                   | Check the variable/static build you ship       |
| Shabnam           | SIL OFL 1.1            | Readable text face                                | Older; verify current release                  |
| Noto Sans Arabic  | SIL OFL 1.1            | Broad script coverage, good fallback              | Less "Persian product" look; test digit shapes |
| Noto Naskh Arabic | SIL OFL 1.1            | Naskh style, good for long text                   | Not a UI sans                                  |
| IRANSans          | Proprietary (FontIran) | Very common in Iranian products                   | Requires a license; do not redistribute        |
| Yekan Bakh        | Proprietary (FontIran) | Popular display/UI face                           | Requires a license; do not redistribute        |
| Tahoma            | System font            | Widely available fallback                         | Not designed for Persian; use only as fallback |

License facts here are high confidence for the OFL fonts because their
repositories include the OFL text. Proprietary licenses change; verify with the
foundry before shipping.

## Web font stack

Start with the chosen Persian font, then a system fallback that also covers
Persian:

```css
:root {
  font-family: "Vazirmatn", "Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif;
  line-height: 1.8;
}
```

- Quote family names with spaces.
- Keep a Persian-capable fallback before the generic `sans-serif`; otherwise a
  Latin-only fallback may render the page.
- If the Persian font has no Latin glyphs, add a Latin font after it. The
  browser falls back per character, so the two families can coexist.

## Loading

```css
@font-face {
  font-family: "Vazirmatn";
  src: url("/fonts/Vazirmatn[wght].woff2") format("woff2");
  font-weight: 100 900;
  font-display: swap;
}
```

- Use WOFF2 for web.
- Prefer the variable font if you use more than two weights.
- Subset to Persian, Latin, digits, and punctuation if the build supports it.
- `font-display: swap` avoids invisible text, but accept a brief fallback
  flash; test the fallback metrics.
- Preload only the primary weight if the page is text-heavy.
- Do not load weights you do not use.

## Type scale and spacing

- Body text: 16px minimum; 17–18px is comfortable for Persian.
- Line height: 1.7–1.9 for body, 1.4–1.5 for headings.
- Paragraph width: 50–70 Persian characters.
- Letter spacing: `0`. Never use positive tracking on Persian.
- Word spacing: leave default; do not justify.
- Use weight, not color alone, for emphasis; verify contrast.

## Numerals

- Persian digits are characters; the font must have them.
- Test `۰۱۲۳۴۵۶۷۸۹` and the separators `٬` and `٫`.
- Some fonts render Persian digits with a different height; check alignment
  with Latin digits if the UI mixes them.
- Do not use `font-feature-settings` to fake Persian digits.

## Licensing checklist

1. Identify the exact font file and version.
2. Read the license file in the repository or the foundry's terms.
3. Confirm web/app embedding, redistribution, and modification rights.
4. Keep the license text with the product.
5. For OFL fonts, do not sell the font by itself and do not use reserved names
   without permission.
6. For proprietary fonts, buy the correct tier (web, app, server, print) and do
   not bundle the file in a public repo.

## Accessibility

- Contrast ratio at least 4.5:1 for body text.
- Do not rely on thin weights for small text; Persian strokes can disappear.
- Test at 200% zoom; tall line height and long strings must not clip.
- Set `lang="fa"` so the screen reader uses Persian pronunciation.
- Avoid all-caps and letter-spacing, which harm readability and joining.

## Sources

- Vazirmatn repository and OFL —
  https://github.com/rastikerdar/vazirmatn (retrieved 2026-12-13)
- Sahel license — https://github.com/rastikerdar/sahel-font (retrieved
  2026-12-13)
- Shabnam license — https://github.com/rastikerdar/shabnam-font (retrieved
  2026-12-13)
- Noto fonts, SIL OFL — https://github.com/notofonts (retrieved 2026-12-13)
- W3C, _Arabic & Persian Layout Requirements_ (fonts and line layout) —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
