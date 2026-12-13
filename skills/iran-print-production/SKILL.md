---
name: iran-print-production
description: Prepare print-ready artwork for Iranian print shops. Use when sizing business cards, flyers, brochures, or folders for Iran; setting bleed and safe margins; choosing paper such as گلاسه، تحریر، or کرافت; exporting PDF/X; or briefing a چاپخانه.
---

# Iranian print production

Iranian print shops work in millimetres, CMYK, and local paper names. A file that looks right on screen fails when it has no bleed, uses RGB black, or sets Persian text with Arabic glyphs. This skill covers the specification, the preflight, and the conversation with the printer.

## When to use

- Sizing a business card, flyer (تراکت), brochure (بروشور), folder, or sticker for an Iranian printer.
- Setting up bleed, safe margins, resolution, and color for offset or digital print.
- Choosing paper and finishing in the terms an Iranian print shop uses.
- Exporting and checking a print-ready PDF.

Not for: screen or brand design decisions (see `persian-graphic-design`), or large-format signage where the printer's own template overrides these rules.

## Hard rules

1. **Confirm the spec before designing.** Final size, bleed, safe margin, paper, finishing, sides, and quantity. Every later decision depends on these.
2. **Use Iranian standard sizes.** Business card: 85 × 48 mm. Rounded card: 85 × 55 mm. Square rounded card: 60 × 60 mm. A4: 210 × 297 mm. A5: 148 × 210 mm. A6: 105 × 148 mm.
3. **Add 3 mm bleed on every side.** The artboard is trim plus 6 mm in each dimension. Keep text and logos at least 3 mm inside the trim; 5 mm for business cards.
4. **Work in CMYK for offset.** Small black text is 100K, not a four-color rich black. Large solid black areas may use a rich black, but confirm the printer's ink limit, commonly around 300–320%.
5. **Use 300 dpi images at final size.** Logos and type stay vector. Never upscale a low-resolution image and call it print-ready.
6. **Embed fonts or outline them.** A PDF with missing fonts is not print-ready. Persian text must keep the right glyphs and ZWNJ through export.
7. **Export PDF/X when the printer asks.** PDF/X-1a requires embedded fonts and CMYK or spot colors. PDF/X-4 is acceptable when the printer supports it and the file needs transparency.
8. **Match paper names to the local trade.** گلاسه is coated gloss paper; تحریر is uncoated writing/offset paper; کرافت is kraft. Confirm the available weights with the printer before promising a look.
9. **Specify finishing explicitly.** سلفون مات or براق, یووی موضعی, طلاکوب, برجسته, and دایکات change cost, lead time, and file setup.
10. **Proof before the full run.** Ask for a نمونه چاپ for color-critical work. A digital proof is not a color-accurate offset proof.

## Workflow

1. Write the job spec: size, bleed, safe margin, paper, weight, finishing, sides, quantity, deadline.
2. Set the document to the **artboard** size (trim plus bleed), not the trim size. Place trim and safe guides.
3. Place content inside the safe area. Extend background elements into the bleed.
4. Set color to CMYK; set black text to 100K; convert images to CMYK with the printer's profile if provided.
5. Check fonts: Persian glyphs, ZWNJ, diacritics, and embedding.
6. Run the preflight in `references/preflight.md`.
7. Export PDF/X and inspect the exported file at 100% and with overprint preview.
8. Confirm the file with the print shop, then approve the proof before the run.

## Examples

| Wrong                              | Right                                             | Why                                                           |
| ---------------------------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| 90 × 50 mm card with no bleed      | 85 × 48 mm trim on a 91 × 54 mm artboard          | The printer needs 3 mm of image beyond the cut on every side. |
| RGB file sent to an offset printer | CMYK file, converted with the printer's profile   | Unexpected color shifts and rejected files.                   |
| Body text in rich black            | Body text 100K; rich black only for large areas   | Registration error makes small four-color text look blurry.   |
| Text 1 mm from the trim            | Text at least 5 mm inside the trim on a card      | Cutting tolerance clips text at the edge.                     |
| Arabic `ي/ك` in Persian copy       | Persian `ی/ک`                                     | The printer will reproduce the wrong glyphs.                  |
| 72 dpi logo enlarged               | Vector logo, or an image at 300 dpi at final size | Pixelation is not fixable after printing.                     |

## Reference files

| File                             | Load when                                    |
| -------------------------------- | -------------------------------------------- |
| `references/sizes-and-paper.md`  | Choosing a size, bleed, paper, or finishing. |
| `references/preflight.md`        | Checking a file before export or send.       |
| `references/print-shop-terms.md` | Writing a brief or talking to a چاپخانه.     |

## Deterministic helpers

Do not calculate bleed or pixel dimensions in your head. Run:

```bash
node scripts/print-spec.mjs --size A4 --bleed 3 --safe 5 --dpi 300
node scripts/print-spec.mjs --width 8.5 --height 4.8 --unit cm --bleed 3 --safe 5
node scripts/print-spec.mjs --list
node scripts/print-spec.mjs --self-test
```

The script prints JSON with trim, artboard, safe area, inches, centimetres, and pixels at the requested dpi. It exits 2 on invalid input.

## Sources

- Iran business card size — PaperSizes (retrieved 2026-12-13)
- Iranian business card sizes and 5 mm safe margin — Fam Printing (retrieved 2026-12-13)
- ISO 216 A-series dimensions — Wikipedia (retrieved 2026-12-13)
- Bleed conventions — Wikipedia (retrieved 2026-12-13)
- PDF/X requirements — Wikipedia (retrieved 2026-12-13)
- Paper grammage and coated paper — Wikipedia (retrieved 2026-12-13)
- Full ledger: `sources.md`
