# Persian font selection and licensing

## Fonts that are safe to use

| Font               | License                      | Best for                   | Notes                                                              |
| ------------------ | ---------------------------- | -------------------------- | ------------------------------------------------------------------ |
| Vazirmatn          | SIL OFL 1.1                  | UI, body, product design   | Variable font, wide weight range, actively maintained              |
| Sahel              | SIL OFL 1.1                  | Body, editorial, UI        | Multiple weights, clean Naskh-style forms                          |
| Shabnam            | SIL OFL 1.1                  | Body, long-form reading    | Marked discontinued by its repository; still usable                |
| Noto Naskh Arabic  | SIL OFL 1.1 (verify release) | Body, multilingual systems | Broad language coverage; check Persian glyph quality               |
| Noto Nastaliq Urdu | SIL OFL 1.1 (verify release) | Nastaliq display           | Designed for Urdu; check Persian-specific coverage before shipping |

OFL 1.1 permits use, embedding, modification, and redistribution, including in commercial products. If you modify a font with a Reserved Font Name, rename the derivative. Keep the license file with any distributed copy.

## Fonts that need clearance

| Font                          | Status                                                            | Action                                                                          |
| ----------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| IRANSans                      | Widely used Iranian family; terms vary by release and distributor | Get written terms for embedding, web use, app use, and logo use before shipping |
| Other Iranian corporate faces | Often free for personal use only, or restricted to specific media | Ask the foundry; keep the reply on file                                         |

Do not rely on a GitHub mirror's license metadata for a commercial font. Mirrors are frequently unofficial. The foundry's own license text is the authority.

## Pairing

1. Pick one Persian family for the whole piece. A second Persian family is a deliberate contrast, not a default.
2. Pair with one Latin family whose x-height and stroke contrast match. Persian text often looks larger at the same point size; adjust optically, not by formula.
3. Map weights explicitly: Persian regular may sit next to Latin medium, for example.
4. Avoid pairing Nastaliq with a second calligraphic face. Use it against a quiet Naskh-style sans.
5. Test a bilingual line: Persian and Latin in one sentence, numbers, and a URL.

## Web and app use

- Self-host or use a licensed CDN; do not hotlink an unlicensed copy.
- Subset to the glyphs actually used, but keep the full Persian range, ZWNJ, and punctuation.
- Use `font-display: swap` and a metric-compatible fallback to limit layout shift.
- Test ZWNJ rendering, diacritics, and mixed-direction lines in the real browser, not only in the design tool.
- Variable fonts are supported in modern browsers; keep static fallbacks if the audience includes old Android WebViews.

## Logo and print use

- Outline the final wordmark for print, but keep a live-text version for future edits.
- Confirm the font license covers logo use and embedding in PDFs. OFL does; most commercial licenses need a separate grant.
- Do not convert text to outlines and then hand-fix joins unless you can draw Persian correctly.
- When a printer asks for a font, send the licensed font file only if the license allows it; otherwise send outlined PDF/X.

## Never

- Do not download font files from this repository; none are shipped here.
- Do not use an Arabic font as a substitute for a Persian one.
- Do not strip the license file from a distributed font.
- Do not assume "free download" means "free for commercial embedding."
