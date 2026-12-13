# ZWNJ (نیم‌فاصله) rules

ZWNJ is U+200C ZERO WIDTH NON-JOINER. It breaks the cursive join between two
letters without adding visible space. It is the correct mark for many Persian
affixes and compounds; a normal space in the same position is a spelling error,
and a hyphen is a different mark with a different meaning.

Standards context: the concept is defined in Iranian national standards
ISIRI 3342 and ISIRI 6219 (per the Persian Wikipedia article). The W3C Arabic &
Persian Layout Requirements describe the joining behaviour. See `sources.md`.

## Use ZWNJ

| Pattern                                     | Correct                       | Wrong            | Note                             |
| ------------------------------------------- | ----------------------------- | ---------------- | -------------------------------- |
| `می` / `نمی` + verb                         | می‌روم، نمی‌دانم، می‌شود      | می روم، نمی دانم | Always ZWNJ                      |
| noun + `ها`                                 | کتاب‌ها، خانه‌ها، کارها       | کتاب ها          | Always ZWNJ                      |
| noun + `های`                                | کتاب‌های، خانه‌های            | کتاب های         | Always ZWNJ                      |
| adjective + `تر`                            | زیباتر، دقیق‌تر               | زیبا تر          | Two or more syllables            |
| adjective + `ترین`                          | مهم‌ترین، زیباترین            | مهم ترین         | Two or more syllables            |
| indefinite `ی` after `ه/ا/و`                | خانه‌ای، ایده‌ای، میوه‌ای     | خانه ای          | After a consonant, attach: کتابی |
| possessive after `ه/ا/و`                    | خانه‌ام، خانه‌اش، خانواده‌مان | خانه ام          | After a consonant, attach: کتابم |
| compounds that misread if solid             | بهره‌وری، هم‌زمان، پیش‌بینی   | بهره وری         | Meaning or reading changes       |
| `بی` + word beginning with a joining letter | بی‌ادب، بی‌نظم                | بی ادب           | Solid forms exist: بیچاره        |

## Do not use ZWNJ

| Case                               | Correct                    | Wrong              | Note                                |
| ---------------------------------- | -------------------------- | ------------------ | ----------------------------------- |
| Between separate words             | به عنوان، برای این         | به‌عنوان           | A normal space belongs here         |
| Solid compounds                    | دانشگاه، کتابخانه، روزنامه | دانش‌گاه           | ZWNJ is not a syllable marker       |
| Possessive on consonant-final stem | کتابم، کتابت، کتابش        | کتاب‌م             | Attach directly                     |
| `ی` after a consonant              | کتابی، مردی                | کتاب‌ی             | Attach directly                     |
| هاء ملفوظ + suffix                 | مشابهش، توجیهی، فرماندهی   | مشابه‌اش، توجیه‌ای | The final `ه` is pronounced; attach |
| One-syllable comparative           | بزرگتر، بهتر، بیشتر        | بزرگ‌تر            | Convention varies; be consistent    |

## Contested cases

- `تر` / `ترین` on one-syllable adjectives: both `بزرگتر` and `بزرگ‌تر` are
  seen. The Academy tradition favours the solid form for one-syllable stems.
  Choose one style per document.
- `نا` and `بی` prefixes: some words are solid (`ناشناس`), some take ZWNJ
  (`بی‌ادب`). Check a dictionary; do not apply a mechanical rule.
- `اینکه` vs `این که`: both are current. Pick one per document.

## How to check

1. Inspect the word in an editor that shows invisible characters, or copy it
   into a Node one-liner and print code points:
   `node -e "console.log([...process.argv[1]].map(c=>c.codePointAt(0).toString(16)).join(' '))" "می‌روم"`
   and confirm `200c` appears where expected.
2. Search the document for a space inside an affix pattern: `می `, `نمی`,
   ` ها`, ` های`, ` تر`, ` ترین`.
3. Read the word aloud. If the two parts are one grammatical word, it likely
   needs ZWNJ or direct attachment, not a full space.

## Sources

- W3C, _Arabic & Persian Layout Requirements_ (joining control) —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
- ویکی‌پدیا فارسی، _نیم‌فاصله_ — https://fa.wikipedia.org/wiki/نیم‌فاصله
  (retrieved 2026-12-13; cites ISIRI 3342 and 6219)
- Unicode U+200C ZERO WIDTH NON-JOINER —
  https://www.unicode.org/charts/PDF/U2000.pdf (retrieved 2026-12-13)
