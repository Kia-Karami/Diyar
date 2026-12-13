# Normalization rules

## Character classes

| Class                  | Code points                                                            | Action for matching          | Action for display                      |
| ---------------------- | ---------------------------------------------------------------------- | ---------------------------- | --------------------------------------- |
| Arabic letter variants | ي U+064A, ك U+0643, ى U+0649                                           | Map to Persian ی/ک           | Leave; fix the source instead           |
| Hamza forms            | أ U+0623, إ U+0625, آ U+0622                                           | Map to ا                     | Leave                                   |
| Other variants         | ة U+0629, ؤ U+0624, ئ U+0626, ۀ U+06C0                                 | Map to ه/و/ی                 | Leave                                   |
| Tatweel                | U+0640                                                                 | Remove                       | Leave                                   |
| Diacritics             | U+064B–U+065F, U+0670, U+06D6–U+06ED                                   | Remove                       | Leave                                   |
| ZWNJ                   | U+200C                                                                 | Remove or space, per profile | Leave                                   |
| Invisible controls     | U+200B, U+200D, U+200E, U+200F, U+202A–U+202E, U+2066–U+2069, U+FEFF   | Remove                       | Leave                                   |
| Persian digits         | U+06F0–U+06F9                                                          | Map to Latin                 | Keep                                    |
| Arabic-Indic digits    | U+0660–U+0669                                                          | Map to Latin                 | Map to Persian if the target is Persian |
| Persian punctuation    | U+060C, U+061B, U+061F, U+066A, U+066B, U+066C, U+00AB, U+00BB, U+2026 | Map to Latin or strip        | Leave                                   |
| Latin letters          | A–Z, a–z                                                               | Lowercase                    | Leave case                              |

## Profiles

### search (default)

Use for an index or a lookup key.

1. NFC.
2. Remove invisible controls.
3. Remove ZWNJ (`--zwnj remove`) or replace it with a space.
4. Remove tatweel and diacritics.
5. Unify letter variants.
6. Map digits to Latin.
7. Map Persian punctuation to Latin.
8. Lowercase Latin.
9. Collapse whitespace and trim.

### compare

Use when you only care whether two strings mean the same thing and punctuation
is noise (names, titles, addresses).

1. Everything in `search`.
2. Strip all Unicode punctuation (`\p{P}`) and symbols (`\p{S}`).
3. Collapse whitespace and trim.

### display

Use only to clean an input you are about to store as display text.

1. NFC.
2. Trim outer whitespace.

Change nothing else. Do not lowercase, do not remove ZWNJ, do not touch digits.

## Why not NFKC?

NFKC applies compatibility mappings. It can turn presentation forms, ligatures,
and some symbols into other characters. For Persian display text, that changes
the bytes a user typed. Use NFC for display and explicit maps for matching.

## Why explicit letter maps

`علي` and `علی` look the same but use different code points for the final letter
(U+064A vs U+06CC). Unicode does not consider them canonically equivalent, so
NFC leaves them different. Only an explicit map or a collation tailor merges
them. The same applies to `ك` and `ک`.

## ZWNJ policy

| Policy   | Effect                                   | Use                                                              |
| -------- | ---------------------------------------- | ---------------------------------------------------------------- |
| `remove` | `می‌روم` → `میروم`; `کتاب‌ها` → `کتابها` | Search index, where joined and half-joined spellings should meet |
| `space`  | `می‌روم` → `می روم`                      | Token-based search that wants two tokens                         |
| `keep`   | No change                                | Display; or an index that stores ZWNJ separately                 |

A normal space is not ZWNJ. `خانه ها` and `خانه‌ها` remain different tokens after
normalization. If users type the spaced form, add a spell-repair step; do not
pretend normalization fixed it.

## Storage design

Store at least:

```
display_text      original, displayed to users
search_text       normalized with profile=search, version=1
normalizer_version integer
```

- Index `search_text`; show `display_text`.
- When the rules change, bump `normalizer_version` and rebuild `search_text`.
- Never overwrite `display_text` with `search_text`.
- For names, keep a third field if you need a human-reviewed spelling.

## Matching a query

1. Normalize the query with the same profile and version as the index.
2. If the query contains Latin digits, normalization maps them to Latin anyway;
   if the index stores Persian digits, use the same target on both sides.
3. For fuzzy matching, compare `search_text` values with a Persian-aware
   collation or a trigram index; do not rely on byte equality alone.

## Test vectors

| Input        | Profile | Output    |
| ------------ | ------- | --------- |
| علي كتاب     | search  | علی کتاب  |
| می‌روم       | search  | میروم     |
| كتاب‌ها      | search  | کتابها    |
| ۱۲۳٬۴۵۶      | search  | 123,456   |
| مُحَمَّد         | search  | محمد      |
| سلام، دنیا!  | compare | سلام دنیا |
| `  می‌روم  ` | display | `می‌روم`  |

Run `node scripts/normalize.mjs --self-test` to confirm these.

## Boundaries

- Do not use normalization to fix spelling. `خواهش` and `خاهش` are different
  words; only a spell checker or a dictionary handles that.
- Do not normalize legal names or identifiers that must match an official
  record byte for byte.
- Do not normalize a password, token, URL, email, hash, or filename.
- Do not remove ZWNJ from text you will display; it is part of Persian
  orthography.

## Sources

- Unicode Standard Annex #15 — https://www.unicode.org/reports/tr15/
  (retrieved 2026-12-13)
- W3C, _Arabic & Persian Layout Requirements_ —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
- Unicode CLDR, Persian (`fa`) — https://github.com/unicode-org/cldr-json
  (retrieved 2026-12-13)
