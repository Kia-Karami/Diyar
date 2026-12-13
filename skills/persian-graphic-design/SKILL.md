---
name: persian-graphic-design
description: Design Persian visual identity that respects Perso-Arabic letterforms. Use when creating or critiquing Persian logos, wordmarks, posters, packaging, social graphics, or brand systems; choosing Persian fonts; or briefing a designer for an Iranian audience.
---

# Persian graphic design

Designing for Persian is not "Arabic with different words" and not "a Latin layout with Persian text dropped in." Persian has 32 letters, contextual joining, right-to-left flow, and a strong calligraphic tradition. Correct work reads naturally to a native eye at the intended size, uses the right script style for the job, and ships with fonts that are legally usable.

## When to use

- Logo, wordmark, brand identity, packaging, poster, or social template for a Persian audience.
- Choosing or pairing Persian fonts.
- Critiquing a Persian design, or a layout translated from another language.
- Briefing an illustrator or designer who does not read Persian.

Not for: full publication typesetting (see `persian-typography`), print file preparation (see `iran-print-production`), or content strategy (see `persian-content-marketing`).

## Hard rules

1. **Persian is not Arabic.** The alphabet has 32 letters: Arabic's 28 plus `پ چ ژ گ`. Use Persian `ی` (U+06CC) and `ک` (U+06A9), never Arabic `ي` (U+064A) or `ك` (U+0643). Mixed keyboards are the most common source of wrong glyphs.
2. **Respect joins.** Letters take isolated, initial, medial, and final forms. Never add spaces or letter-spacing to "fix" spacing; that breaks joins. Adjust word spacing, font choice, or draw a lockup.
3. **There is no case.** Persian has no uppercase or lowercase. Build hierarchy with size, weight, color, position, and spacing.
4. **Do not mirror.** Right-to-left changes reading order, not letter shapes or logo orientation. Mirroring Persian text corrupts the glyphs.
5. **Digits follow the audience.** Use Persian digits `۰۱۲۳۴۵۶۷۸۹` in Persian-facing copy. Latin digits are acceptable in technical or price contexts when used consistently. Never mix both inside one number.
6. **ZWNJ is spelling.** `می‌روم`، `کتاب‌ها`، `نیم‌فاصله`. Replacing the zero-width non-joiner (U+200C) with a space, or deleting it, changes the word.
7. **Match the script style to the job.** Naskh-style sans (Vazirmatn, Sahel) for UI and body; Nastaliq for poetry and cultural display; Thuluth and Diwani for ceremonial or decorative marks. Nastaliq is not a body or small-UI face.
8. **License before shipping.** OFL fonts (Vazirmatn, Sahel, Shabnam) are safe to embed and redistribute under their terms. Other fonts (for example IRANSans) need the foundry's terms checked in writing.
9. **Test at final size.** Thin weights and fine calligraphic detail fail on screens and small print. Check at 100% and on a phone.
10. **Composition follows the eye.** For Persian readers the entry point sits right or top-right; secondary information flows left. Keep one focal point and a clear reading path.

## Workflow

1. Write the brief: audience, register (formal or casual, traditional or modern), medium, sizes, and whether the piece is Persian-only or bilingual.
2. Choose the script style and one Persian family. Pair at most one Latin family.
3. Draft the wordmark in vector with correct joins. Sketch by hand first if the mark is calligraphic.
4. Build an RTL grid: baseline, type scale, generous line height for diacritics and descenders, and margins that account for the right-to-left entry.
5. Set color and contrast. Check print (CMYK) and screen separately.
6. Review with `references/critique-checklist.md` and test in context: card, sign, app, packaging.
7. Deliver an outlined logo, a live-text version, the font list with licenses, an RTL specimen, and usage rules.

## Examples

| Wrong                           | Right                                           | Why                                            |
| ------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| `می روم`                        | `می‌روم`                                        | ZWNJ, not a space; a space changes the word.   |
| `كتاب` with Arabic kaf          | `کتاب`                                          | Persian `ک`, not Arabic `ك`.                   |
| Letter-spaced `س ل ا م`         | `سلام` with normal joins                        | Spacing breaks the connected script.           |
| Mirrored Persian logo           | Unmirrored, RTL reading order                   | Mirroring corrupts letterforms.                |
| Nastaliq paragraph set at 11 px | Naskh-style sans for body; Nastaliq for display | Calligraphic detail is unreadable at UI sizes. |

## Reference files

| File                               | Load when                                                                    |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `references/letterforms.md`        | You need the alphabet, joining behavior, punctuation, or calligraphy styles. |
| `references/fonts.md`              | Choosing, pairing, or licensing Persian fonts.                               |
| `references/critique-checklist.md` | Reviewing a design before delivery.                                          |

## Deterministic helpers

No arithmetic is central here. For text normalization before typesetting, use `@diyar/core` (planned) or the `persian-normalization` skill. For print dimensions and bleed, use `iran-print-production`.

## Sources

- Persian calligraphy — Wikipedia (retrieved 2026-12-13)
- Nastaliq — Wikipedia (retrieved 2026-12-13)
- Thuluth — Wikipedia (retrieved 2026-12-13)
- Diwani — Wikipedia (retrieved 2026-12-13)
- Vazirmatn, Sahel, and Shabnam OFL 1.1 license files (retrieved 2026-12-13)
- Full ledger: `sources.md`
