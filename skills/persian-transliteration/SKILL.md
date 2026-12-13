---
name: persian-transliteration
description: Romanize Persian names and terms into Latin script and match Latin spellings back to Persian. Use when writing a Persian name in English, choosing between ALA-LC, BGN/PCGN, and practical spelling, creating URL slugs, building search variants, or reversing a Latin name to Persian.
---

# Persian transliteration

Persian written without short vowels cannot be romanized deterministically. The
same letters can be read as different words, and a letter map alone turns
`تهران` into `thran`, not `Tehran`. This skill chooses a scheme, uses the
speaker's or owner's own Latin spelling when one exists, and keeps the
ambiguity visible instead of inventing a confident answer.

## When to use

- Writing a Persian person, place, or brand name in Latin script.
- Building a URL slug, username, or filename from Persian.
- Matching a Latin spelling to a Persian name (search, CRM, forms).
- Choosing between scholarly and practical romanization.

Not for: translation (meaning), pronunciation coaching (use IPA and audio),
legal or identity documents without the holder's confirmation, or normalizing
Persian text for search (use `persian-normalization`).

## Hard rules

1. **Name the purpose and the scheme before writing.** Transliteration maps
   letters; transcription maps sounds; translation maps meaning. They are not
   interchangeable.
2. **Do not mix schemes in one output.** Pick one and keep it.
   - ALA-LC — scholarly, diacritics, library catalogs.
   - BGN/PCGN — English-friendly geographic names.
   - UN 1967/2012 — Iranian national geographic system.
   - Practical — the common English spelling used by people and brands.
3. **Prefer the owner's own Latin spelling.** If a person, company, or place has
   a published Latin name, use it. Ask for it when the name is official.
4. **Unvocalized Persian is ambiguous.** `کرم` can be kerm, karam, or kerem.
   Do not claim one pronunciation without context or a dictionary.
5. **Keep Persian-specific letters distinct.** `پ چ ژ گ` are p, ch, zh, g.
   `خ ش چ ژ غ ق` use the digraphs kh, sh, ch, zh, gh, q.
6. **Handle the silent and glottal letters carefully.** `ع` and `ء` are often
   omitted in practical spelling (Ali, not ʻAli) and marked in scholarly
   spelling (ʻAlī). `ح` is h, `خ` is kh, `ق` is q or gh, `غ` is gh. Never merge
   them in a scholarly scheme.
7. **Vowels are the hard part.** `ا` is a or ā; `و` is v, o, or u; `ی` is y, e,
   or i. Short vowels are usually unwritten. Choose a reading and state it.
8. **Reverse transliteration is one-to-many.** Latin `Mohammad` can map to
   محمد, محمّد, or a variant spelling. Return candidates with confidence; never
   silently pick one.
9. **Slugs are ASCII only.** Lowercase, hyphen-separated, no diacritics, no
   ZWNJ, no spaces. Choose the Latin spelling first, then run
   `scripts/slug.mjs`. Do not slug raw Persian letters.
10. **Search needs variants, not one truth.** Generate the common spellings
    instead of enforcing a single correct one (see
    `references/names-and-slugs.md`).
11. **Do not change an official name, brand, or identifier** without the
    owner's confirmation. `Digikala` stays `Digikala`, not `Digi Kala`.
12. **Show the Persian alongside the Latin when precision matters.** A reader
    who knows the script can resolve the ambiguity that Latin cannot.

## Workflow

1. Identify the direction (Persian→Latin or Latin→Persian), the purpose
   (citation, URL, form, search), and whether an official Latin spelling
   exists.
2. Pick one scheme. Use practical spelling for products and people, ALA-LC for
   catalogs and academic text, BGN/PCGN or UN for maps.
3. Check a dictionary or the owner's own spelling. Do not guess a name.
4. Apply the letter and vowel tables in `references/romanization-tables.md`.
5. If the result is ambiguous, list the alternatives and ask which one is
   correct.
6. For a slug, run `scripts/slug.mjs` on the chosen Latin spelling.
7. For search, add the variants to the query or index, not to the display name.

## Examples

| Persian | Practical | Scholarly note         | Why                                              |
| ------- | --------- | ---------------------- | ------------------------------------------------ |
| علی     | Ali       | ʻAlī (ALA-LC)          | `ع` is marked in scholarly, omitted in practical |
| محمد    | Mohammad  | Muḥammad               | `ح` is ḥ in ALA-LC                               |
| حسین    | Hossein   | Ḥusayn                 | Practical spelling is conventional               |
| قاسم    | Ghasem    | Qāsim                  | `ق` is q in scholarly, gh in practical           |
| تهران   | Tehran    | Tihrān in some systems | Use the conventional English exonym              |
| چای     | chay      | chāy                   | `چ` is ch; long ā is marked in scholarly         |
| دانشگاه | daneshgah | dānishgāh              | Short vowels are reconstructed, not written      |
| کتاب    | ketab     | kitāb in some systems  | The vowel differs by reading and scheme          |
| ژاله    | Zhaleh    | —                      | `ژ` is zh                                        |
| غلام    | Gholam    | Ghulām                 | `غ` is gh                                        |

Slugs:

| Chosen Latin       | Slug               |
| ------------------ | ------------------ |
| Ali Reza           | ali-reza           |
| Tehran             | tehran             |
| Daneshgah-e Tehran | daneshgah-e-tehran |
| Café Tehran        | cafe-tehran        |

## Reference files

| File                                | Load when                                                  |
| ----------------------------------- | ---------------------------------------------------------- |
| `references/romanization-tables.md` | Letter-by-letter mapping and vowels                        |
| `references/names-and-slugs.md`     | Common names, search variants, reverse mapping, slug rules |

## Deterministic helpers

- `scripts/slug.mjs` — Latin-only slugifier. Converts Persian/Arabic digits to
  Latin, strips diacritics, lowercases, collapses separators, truncates.
  Rejects Persian letters on purpose; romanize first.

```bash
node scripts/slug.mjs "Ali Reza"
node scripts/slug.mjs --max-length 60 "Daneshgah-e Tehran"
node scripts/slug.mjs --self-test
```

- Planned: `@diyar/core` name dictionary and transliteration tables (planned).
  Until then, the tables in `references/` are the source of truth.

## Sources

- Wikipedia, _Romanization of Persian_ (comparison of ALA-LC, BGN/PCGN, UN,
  DMG) — https://en.wikipedia.org/wiki/Romanization_of_Persian
  (retrieved 2026-12-13)
- W3C, _Arabic & Persian Layout Requirements_ (letter inventory) —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
- Full ledger, including sources that could not be fetched: `sources.md`
