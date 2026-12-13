# Names, search variants, and slugs

## Common name spellings

These are conventional practical spellings, not a formal scheme. A person's own
spelling always wins.

| Persian | Common Latin       | Notes                      |
| ------- | ------------------ | -------------------------- |
| علی     | Ali                | `ع` omitted                |
| محمد    | Mohammad, Muhammad | Several accepted spellings |
| حسین    | Hossein, Hussein   | `ح` is h in practical      |
| رضا     | Reza               |                            |
| فاطمه   | Fatemeh, Fatima    |                            |
| زهرا    | Zahra              |                            |
| مریم    | Maryam             |                            |
| امیر    | Amir               |                            |
| حسن     | Hassan, Hasan      |                            |
| مهدی    | Mehdi              |                            |
| سعید    | Saeed, Saeid       |                            |
| نرگس    | Narges             |                            |
| لیلا    | Leila, Leyla       |                            |
| سارا    | Sara               |                            |
| نیما    | Nima               |                            |
| کاوه    | Kaveh              |                            |
| آرش     | Arash              |                            |
| بهار    | Bahar              |                            |
| شیرین   | Shirin             |                            |
| پریسا   | Parisa             |                            |
| ندا     | Neda               |                            |
| امید    | Omid               |                            |
| پویا    | Pouya              |                            |
| غلام    | Gholam             | `غ` is gh                  |
| قاسم    | Ghasem, Qasem      | `ق` is gh or q             |

Do not infer gender or title from a name. Use the honorific the person uses.

## Search variants

For matching, index the variants rather than forcing one spelling.

| Persian | Variants to consider                  |
| ------- | ------------------------------------- |
| محمد    | Mohammad, Mohammed, Muhammad, Mohamad |
| حسین    | Hossein, Hosein, Husain, Hussein      |
| سعید    | Saeed, Said, Saeid                    |
| لیلا    | Leila, Leyla, Laila                   |
| قاسم    | Ghasem, Ghasim, Qasem, Kasem          |
| غلام    | Gholam, Ghulam                        |
| فاطمه   | Fatemeh, Fateme, Fatima               |
| مهدی    | Mehdi, Mahdi                          |
| رضا     | Reza, Riza                            |
| علی     | Ali, Aly                              |

Store the canonical spelling chosen by the person, and a normalized variant set
for search. Do not display the variant set.

## Reverse transliteration

Latin → Persian is one-to-many. Use this order:

1. **Dictionary or known entity.** If the name is in a curated list, use the
   canonical Persian spelling with high confidence.
2. **Owner's own spelling.** If the person or company states it, use it.
3. **Segment the Latin string.** Split digraphs (`kh`, `sh`, `ch`, `zh`, `gh`)
   before single letters.
4. **Resolve ambiguous letters.** `s` → س/ص/ث; `z` → ز/ذ/ض/ظ; `t` → ت/ط;
   `h` → ه/ح; `q`/`gh` → ق/غ; vowels → ا/آ/ع/و/ی.
5. **Return candidates with confidence.** A common name may have one strong
   candidate; a rare name should return two or three and ask.

| Latin    | Candidates  | Confidence                     |
| -------- | ----------- | ------------------------------ |
| Ali      | علی         | High (common)                  |
| Mohammad | محمد / محمّد | High (common, spelling varies) |
| Ghasem   | قاسم / غاسم | Medium (`gh` maps to ق or غ)   |
| Sara     | سارا / ساره | Medium                         |
| Nima     | نیما        | High (common)                  |
| Kian     | کیان        | High (common)                  |

Never silently choose between two real names. Ask.

## Slug rules

A slug is a URL-safe identifier, not a transliteration.

1. Choose the Latin spelling first. Romanization is a judgment step; slugs are
   mechanical after that.
2. Use lowercase ASCII letters, digits, and one separator (default `-`).
3. Strip diacritics: `Café` → `cafe`.
4. No ZWNJ, no Persian letters, no spaces.
5. Collapse repeated separators and trim leading/trailing ones.
6. Keep it short: 60–80 characters is a practical ceiling.
7. Use the official brand spelling: `digikala`, `divar`, `torob`.
8. For a person, use the spelling they use; do not invent one from the script.
9. Do not put unstable values (dates, prices, session IDs) in a slug.
10. If two items collide, add a short stable suffix (`ali-reza-2`), not a random
    number.

Run the helper on the chosen Latin spelling:

```bash
node scripts/slug.mjs "Daneshgah-e Tehran"
# -> {"slug":"daneshgah-e-tehran", ...}
```

The script rejects Persian letters by design. Unvocalized Persian has no
deterministic short vowels; a letter map would produce `thran` for `تهران`.
Romanize first, then slug.

## Slug examples

| Source        | Chosen Latin         | Slug                 |
| ------------- | -------------------- | -------------------- |
| علی رضا       | Ali Reza             | ali-reza             |
| تهران         | Tehran               | tehran               |
| دانشگاه تهران | Daneshgah-e Tehran   | daneshgah-e-tehran   |
| کتابخانه ملی  | Ketabkhaneh-ye Melli | ketabkhaneh-ye-melli |
| دیجی‌کالا     | Digikala             | digikala             |
| فروشگاه       | Forushgah            | forushgah            |

## Pitfalls

| Pitfall                                          | Fix                                              |
| ------------------------------------------------ | ------------------------------------------------ |
| Slugging raw Persian                             | Romanize first                                   |
| Mixing `gh` and `q` for ق in one site            | Pick one convention and document it              |
| Using a person's guessed spelling                | Ask the person                                   |
| Dropping `ع` and calling it wrong                | Practical spelling often omits it; be consistent |
| Putting Persian characters in a URL unencoded    | Use an ASCII slug                                |
| Translating a name instead of transliterating it | `Darya` is a name, not `Sea`                     |

## Source

- Wikipedia, _Romanization of Persian_ —
  https://en.wikipedia.org/wiki/Romanization_of_Persian (retrieved 2026-12-13)
- Name spellings are conventional examples, not a dictionary. Verify against the
  person's own record.
