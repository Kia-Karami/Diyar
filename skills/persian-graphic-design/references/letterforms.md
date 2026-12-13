# Persian letterforms

## The alphabet

Persian uses 32 letters:

`ا ب پ ت ث ج چ ح خ د ذ ر ز ژ س ش ص ض ط ظ ع غ ف ق ک گ ل م ن و ه ی`

Four letters are Persian additions to the Arabic alphabet: `پ چ ژ گ`. Persian also uses different forms of `ی` and `ک`; Arabic `ي` and `ك` are wrong in Persian text.

## Joining behavior

Every letter has up to four contextual forms: isolated, initial, medial, and final. Most letters join on both sides. Seven letters join only to the preceding letter and never to the following one:

`ا د ذ ر ز ژ و`

This matters for spacing, letter-spacing, and line breaking. Word spacing adjusts gaps between words; letter-spacing breaks the joins themselves and is almost always wrong for connected Persian.

## Diacritics

Short vowels and other marks (`َ ِ ُ ّ ْ`) are optional in modern text but appear in poetry, children's material, and religious text. They sit above and below the baseline, so line height must be generous. Test any font with a fully vocalized sample.

## Digits and punctuation

- Persian digits: `۰۱۲۳۴۵۶۷۸۹`.
- Arabic-Indic digits `٠١٢٣٤٥٦٧٨٩` must not appear in Persian copy.
- Persian punctuation: `،` (comma), `؛` (semicolon), `؟` (question mark), `«...»` (quotation), `٪` (percent), `٫` (decimal separator), `٬` (thousands separator).
- Persian text may contain Latin words, URLs, and numbers. Those runs flow left-to-right inside the right-to-left line; rely on the Unicode bidi algorithm instead of manually reversing text.

## ZWNJ

The zero-width non-joiner (U+200C) is part of Persian orthography. It appears in:

- verb prefixes: `می‌روم`، `نمی‌خواهم`
- plural and possessive suffixes: `کتاب‌ها`، `خانه‌ی`
- compounds: `نیم‌فاصله`، `برنامه‌ریزی`
- suffixes such as `تر` and `ترین`: `بزرگ‌تر`

A space in place of ZWNJ changes the visual and often the meaning. A missing ZWNJ can merge letters into a wrong shape. Always preserve U+200C through design tools, PDF export, and web rendering.

## Calligraphy styles

| Style                               | Character                                                                                                | Typical use                                                    |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Nastaʿlīq (نستعلیق)                 | The predominant calligraphic hand of the Perso-Arabic script; cursive, hanging baseline, strong contrast | Poetry, cultural and ceremonial display, classical Persian art |
| Shekasteh Nastaʿlīq (شکسته نستعلیق) | "Broken" Nastaʿlīq; faster, more compact, with nested forms                                              | Historical correspondence, expressive display                  |
| Thuluth (ثلث)                       | Large, stately Arabic script with deep curves                                                            | Inscriptions, mosque decoration, ceremonial titles             |
| Diwani (دیوانی)                     | Dense, ornamental Ottoman court script                                                                   | Ceremonial documents, decorative marks                         |
| Naskh (نسخ)                         | Clear, upright book hand                                                                                 | Body text, modern typefaces, UI                                |

Modern Persian type is mostly based on Naskh. Nastaliq needs a shaping engine and a font designed for it; do not fake it by rotating or stretching a Naskh face.

## Mistakes Latin-trained designers make

1. Using an Arabic font or Arabic keyboard: wrong `ي/ك`, wrong letter frequencies, wrong cultural feel.
2. Adding letter-spacing to connected script to fill a width.
3. Inserting spaces where ZWNJ belongs.
4. Mirroring the layout and the logo instead of only reversing reading order.
5. Applying uppercase logic: there is no case, so hierarchy needs weight, size, and color.
6. Setting Nastaliq as body copy or at small UI sizes.
7. Ignoring diacritics when setting line height.
8. Using Persian digits and Latin digits in the same number.
9. Choosing a font without checking its license for embedding or logo use.
10. Testing only at poster size and never at the size the piece will actually be seen.

## Quick check

- Are all `ی` and `ک` Persian forms?
- Does every ZWNJ survive copy, export, and render?
- Do the joins look natural at 100%?
- Are digits consistent and Persian where expected?
- Is the reading path right-to-left without mirrored glyphs?
- Is the calligraphic style appropriate to the medium?
- Is the font license cleared for this use?
