# Preflight checklist for Iranian print jobs

Run every item on the exported file, not only on the design document.

## Document setup

- [ ] Document size equals the **artboard** (trim plus 3 mm bleed per side).
- [ ] Trim, safe, and bleed guides are visible and correct.
- [ ] Scale is 1:1; no page scaling on export.
- [ ] One page per printed side; no stray artboards.
- [ ] Background elements extend into the bleed on every edge that will be cut.
- [ ] Text and logos sit at least 3–5 mm inside the trim.

## Color

- [ ] Document color mode is CMYK.
- [ ] Small black text is 100K; rich black is used only for large areas.
- [ ] Total ink coverage is within the printer's limit.
- [ ] Spot colors are named exactly and used on the right elements.
- [ ] No RGB images or RGB swatches remain.
- [ ] White areas that should print as paper are not filled with white ink unless requested.

## Images

- [ ] Effective resolution is 300 dpi at final size.
- [ ] Images are embedded or the printer has the linked files.
- [ ] No image is clipped, stretched, or mirrored unintentionally.
- [ ] Transparent images have the intended background.
- [ ] Line art is vector where possible.

## Type

- [ ] All fonts are embedded, or display type is outlined.
- [ ] Persian `ی` and `ک` are correct; no Arabic `ي` or `ك`.
- [ ] ZWNJ (U+200C) survives export and renders correctly.
- [ ] Persian punctuation and digits are consistent.
- [ ] No text is converted to outlines and then broken at the joins.
- [ ] Spelling and grammar reviewed by a native reader.

## Vector and effects

- [ ] Hairlines are above the printer's minimum stroke width.
- [ ] Overprint settings are deliberate; preview with overprint on.
- [ ] Transparency is flattened for PDF/X-1a, or the printer accepts PDF/X-4.
- [ ] Drop shadows and blurs are rasterized at sufficient resolution or removed.
- [ ] Die lines, foil areas, and spot UV masks are on separately named layers and set to not print.

## Export

- [ ] Preset is PDF/X-1a (or PDF/X-4 by agreement).
- [ ] Trim, bleed, and media boxes are correct.
- [ ] Crop marks and registration marks are present if the printer asks for them.
- [ ] Output intent or ICC profile is embedded if the printer supplied one.
- [ ] File opens without missing fonts or links on a second machine.

## Final visual check

- [ ] Export opened at 100% and read page by page.
- [ ] Separations preview checked for unexpected plates.
- [ ] Overprint preview checked.
- [ ] File size and page count match the quote.
- [ ] File named clearly: client, job, size, version, date.

## Handoff

- [ ] Job spec written in the same message as the file: size, quantity, paper, weight, finishing, sides, deadline.
- [ ] Printer confirmed the file and the proof before the full run.
- [ ] A proof or sample is approved for color-critical work.
