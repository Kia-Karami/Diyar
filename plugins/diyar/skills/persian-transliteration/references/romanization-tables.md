# Romanization tables

These are working tables, not a replacement for the official scheme documents.
The practical column is what Diyar uses by default. The scholarly column is a
summary of ALA-LC practice; verify exact diacritics against the current ALA-LC
table before publishing a catalog record.

## Consonants

| Persian | Unicode | Practical | ALA-LC (summary) | Notes                                        |
| ------- | ------- | --------- | ---------------- | -------------------------------------------- |
| ا       | U+0627  | a / —     | ʼ, —             | Initial glottal stop or vowel carrier        |
| آ       | U+0622  | a         | ā                | Long ā                                       |
| ب       | U+0628  | b         | b                |                                              |
| پ       | U+067E  | p         | p                | Persian-only letter                          |
| ت       | U+062A  | t         | t                |                                              |
| ث       | U+062B  | s         | s̄ / s̱            | Same sound as س in Persian                   |
| ج       | U+062C  | j         | j                |                                              |
| چ       | U+0686  | ch        | ch               | Persian-only letter                          |
| ح       | U+062D  | h         | ḥ / ḩ            | Pharyngeal in Arabic, h in Persian           |
| خ       | U+062E  | kh        | kh               |                                              |
| د       | U+062F  | d         | d                |                                              |
| ذ       | U+0630  | z         | ẕ / z̄            | Same sound as ز                              |
| ر       | U+0631  | r         | r                |                                              |
| ز       | U+0632  | z         | z                |                                              |
| ژ       | U+0698  | zh        | zh               | Persian-only letter                          |
| س       | U+0633  | s         | s                |                                              |
| ش       | U+0634  | sh        | sh               |                                              |
| ص       | U+0635  | s         | ṣ / ş            | Emphatic in Arabic, s in Persian             |
| ض       | U+0636  | z         | ż / z̤            | Same sound as ز                              |
| ط       | U+0637  | t         | ṭ / ţ            | Same sound as ت                              |
| ظ       | U+0638  | z         | ẓ / z̧            | Same sound as ز                              |
| ع       | U+0639  | — / a     | ʻ                | Often omitted in practical spelling          |
| غ       | U+063A  | gh        | gh               |                                              |
| ف       | U+0641  | f         | f                |                                              |
| ق       | U+0642  | gh / q    | q                | `q` is more precise; `gh` is common in names |
| ک       | U+06A9  | k         | k                | Persian form; Arabic ك is U+0643             |
| گ       | U+06AF  | g         | g                | Persian-only letter                          |
| ل       | U+0644  | l         | l                |                                              |
| م       | U+0645  | m         | m                |                                              |
| ن       | U+0646  | n         | n                |                                              |
| و       | U+0648  | v / o / u | v, w             | Consonant v; vowel o/u                       |
| ه       | U+0647  | h / -eh   | h                | Final ه often -eh                            |
| ی       | U+06CC  | y / e / i | y                | Consonant y; vowel e/i                       |
| ء       | U+0621  | — / ʼ     | ʼ                | Hamza; often omitted                         |
| ة       | U+0629  | -eh       | h / t            | Arabic feminine ending; rare in Persian      |
| ى       | U+0649  | a / y     | ā / y            | Arabic alef maqsura; normalize to ی first    |

## Vowels

| Persian | Sound  | Practical | ALA-LC | Note                                        |
| ------- | ------ | --------- | ------ | ------------------------------------------- |
| ا       | a / ā  | a         | a / ā  | Initial short a; long ā marked in scholarly |
| آ       | ā      | a         | ā      | Long                                        |
| َ        | a      | a         | a      | Usually omitted                             |
| ِ        | e      | e         | i      | Usually omitted                             |
| ُ        | o      | o         | u      | Usually omitted                             |
| و       | o / u  | o / u     | u / ū  | Also the consonant v                        |
| ی       | e / i  | e / i     | i / ī  | Also the consonant y                        |
| او      | u / ow | u / ow    | ū / aw | Context decides                             |
| ای      | i / ey | i / ey    | ī / ay | Context decides                             |

Short vowels are not written in ordinary Persian. `کتاب` could be ketāb,
kotāb, or ketab depending on the word; only a dictionary or context resolves it.
Do not invent a vowel and present it as certain.

## Digraphs

| Persian | Latin                        |
| ------- | ---------------------------- |
| خ       | kh                           |
| ش       | sh                           |
| چ       | ch                           |
| ژ       | zh                           |
| غ       | gh                           |
| ق       | q or gh                      |
| آ       | a (practical), ā (scholarly) |

## Scheme notes

- **ALA-LC**: library romanization. Uses macrons and underdots, `ʻ` for ع,
  `ʼ` for ء, `q` for ق, `gh` for غ. Word division and capitalization follow the
  ALA-LC rules, not English intuition.
- **BGN/PCGN**: English-friendly geographic romanization. Fewer diacritics than
  ALA-LC. Used for place names on maps.
- **UN 1967 / 2012**: the Iranian national geographic system, approved for
  international use. The 2012 revision is the current reference for Iranian
  place names.
- **DMG / DIN 31635**: academic German system; common in oriental studies.
- **Practical**: the spelling people and brands actually use. It is not a
  formal system; consistency within the product is what matters.

## Reverse mapping cautions

| Latin | Possible Persian | Why                               |
| ----- | ---------------- | --------------------------------- |
| a     | ا، آ، ع          | Several letters and vowel lengths |
| e     | ا، ه، ی          | Initial or final vowel; silent ه  |
| o     | ا، و             | Short or long                     |
| kh    | خ                | Usually unambiguous               |
| gh    | غ، ق             | Two different letters             |
| s     | س، ص، ث          | Three letters with the same sound |
| z     | ز، ذ، ض، ظ       | Four letters with the same sound  |
| t     | ت، ط             | Two letters                       |
| h     | ه، ح             | Two letters                       |

Return candidates, not a single answer, unless the name is known.

## Source

- Wikipedia, _Romanization of Persian_ (comparison table) —
  https://en.wikipedia.org/wiki/Romanization_of_Persian (retrieved 2026-12-13;
  medium confidence for individual cells)
- W3C, _Arabic & Persian Layout Requirements_ (letter inventory) —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13; high confidence for
  Unicode identities)
