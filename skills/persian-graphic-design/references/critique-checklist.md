# Persian design critique checklist

Use this before delivering any Persian visual work. Answer every item yes or no; a "no" is a fix, not a note.

## Script correctness

- [ ] Every `ی` is U+06CC and every `ک` is U+06A9; no Arabic `ي` or `ك`.
- [ ] Every ZWNJ (U+200C) is present in `می‌روم`, `کتاب‌ها`, `نیم‌فاصله`-type words.
- [ ] Joins are natural; no spaces or letter-spacing inside connected words.
- [ ] The text is not mirrored, rotated, or reversed.
- [ ] Diacritics, if used, are positioned and legible.
- [ ] Persian digits are consistent; no Arabic-Indic digits.
- [ ] Persian punctuation (`، ؛ ؟ « »`) is used in Persian sentences.

## Typography

- [ ] The script style matches the job: Naskh-style for body/UI, Nastaliq/Thuluth/Diwani for display only.
- [ ] Hierarchy uses size, weight, color, and position, not capitalization.
- [ ] Line height leaves room for diacritics and descenders.
- [ ] The piece is legible at its final size on the target screen or substrate.
- [ ] Bilingual lines, numbers, and URLs resolve correctly with bidi.
- [ ] No more than two families; the pairing is intentional.

## Composition

- [ ] The entry point is right or top-right for Persian readers.
- [ ] The reading path is clear and does not zigzag.
- [ ] Margins and safe areas account for the medium.
- [ ] The focal point survives at thumbnail size.
- [ ] The layout does not look like a mirrored Latin template.

## Color and production

- [ ] Contrast meets the medium's requirement; check WCAG for screens.
- [ ] Colors are specified in the right space (CMYK for offset, RGB/hex for screen).
- [ ] Small text is not set in a thin weight or low-contrast color.
- [ ] Images have enough resolution for the final size.
- [ ] The file is exported in the format the printer or platform requires.

## Rights

- [ ] Every font's license covers this use: web, app, print, logo, embedding.
- [ ] License files are retained with distributed copies.
- [ ] Stock imagery and illustration rights are documented.
- [ ] No unlicensed font file is bundled in the deliverable.

## Cultural fit

- [ ] The tone matches the audience and occasion.
- [ ] Imagery, color, and symbolism are appropriate for the Iranian context.
- [ ] Nothing reads as a literal translation from another language.
- [ ] A native reader has reviewed the final piece.
