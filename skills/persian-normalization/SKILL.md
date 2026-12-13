---
name: persian-normalization
description: Build canonical Persian text for search, matching, and deduplication. Use when comparing Persian strings, indexing Persian content, matching user input to stored names, unifying Arabic vs Persian letters or digit systems, or deciding whether to remove ZWNJ and diacritics.
---

# Persian normalization

Persian text that looks identical can use different code points: Arabic `ي/ك`
versus Persian `ی/ک`, three digit systems, ZWNJ versus a space, optional
diacritics, and tatweel. A search index or a deduplication key must normalize
all of them. Display text must not be normalized in place. This skill separates
the two jobs and gives a deterministic script for the matching side.

## When to use

- Comparing Persian strings for equality, search, or deduplication.
- Building an index or a lookup key from Persian names, titles, or addresses.
- Matching user input against stored Persian data.
- Deciding how to treat ZWNJ, diacritics, tatweel, or digit systems.

Not for: fixing display text, rewriting prose, or choosing Persian letters in
copy. Use `persian-writing` for that. Never normalize a value you will show to a
user.

## Hard rules

1. **Normalize a copy, never the display value.** Keep the original string and a
   separate normalized field. The index uses the normalized field; the UI uses
   the original.
2. **Apply NFC first, then explicit maps.** NFC handles canonical composition,
   but it does **not** unify `ي` with `ی` or `ك` with `ک`; those are different
   letters and need explicit mapping.
3. **Unify letters for matching:** `ي→ی`، `ك→ک`، `ى→ی`، `ة→ه`، `أ/إ/آ→ا`،
   `ؤ→و`، `ئ→ی`، `ۀ→ه`. These are matching rules, not spelling corrections.
4. **Remove tatweel and optional diacritics for matching.** Tatweel U+0640 is
   decorative. Harakat U+064B–U+065F, superscript alef U+0670, and Quranic
   marks U+06D6–U+06ED are optional in ordinary text.
5. **Choose a ZWNJ policy per index.** `remove` is the default for search so
   `می‌روم` and `میروم` meet. `space` keeps a token boundary. `keep` is for
   display-only pipelines.
6. **Normalize digits.** Persian `۰–۹` (U+06F0–U+06F9) and Arabic-Indic `٠–٩`
   (U+0660–U+0669) are not ASCII. For matching, map both to Latin `0–9`. For a
   Persian display copy, map Latin to Persian.
7. **Remove invisible direction controls** for matching: ZWSP, ZWJ, LRM, RLM,
   bidi embeddings/isolates, BOM. Keep them in display text.
8. **Normalize punctuation only when matching.** Map `، ؛ ؟ ٪ ٫ ٬ « » …` to
   their Latin counterparts, or strip punctuation entirely in the `compare`
   profile.
9. **Never run normalization on URLs, emails, code, hashes, passwords, or
   identifiers.** It changes bytes and breaks lookups.
10. **Do not use NFKC for display Persian.** Compatibility normalization can
    replace characters and presentation forms. NFC is the display baseline.
11. **Re-index when the rules change.** Store a `normalizer_version` next to the
    normalized field so you can rebuild.

## Workflow

1. Decide the purpose: search, compare, or display. If display, only NFC and
   trim; change nothing else.
2. Pick the profile:
   - `search` — default. Letters, digits, ZWNJ, diacritics, punctuation.
   - `compare` — `search` plus removal of punctuation and symbols.
   - `display` — NFC and trim only.
3. Run `scripts/normalize.mjs` with explicit flags. Do not hand-edit the output.
4. Store the original and the normalized value in separate fields, with the
   normalizer version.
5. Test with real variants: Arabic keyboard input, Persian keyboard input, with
   and without ZWNJ, Persian and Latin digits.
6. When matching a query, normalize the query with the same profile and version.

## Examples

| Original A         | Original B | Normalized A | Normalized B | Match?                                                        |
| ------------------ | ---------- | ------------ | ------------ | ------------------------------------------------------------- |
| علي                | علی        | علی          | علی          | yes                                                           |
| كتاب               | کتاب       | کتاب         | کتاب         | yes                                                           |
| می‌روم             | میروم      | میروم        | میروم        | yes                                                           |
| خانه‌ها            | خانه ها    | خانهها       | خانه ها      | no — a normal space is not ZWNJ; decide if that is acceptable |
| ۱۲۳                | 123        | 123          | 123          | yes                                                           |
| ١٢٣ (Arabic-Indic) | 123        | 123          | 123          | yes                                                           |
| مُحَمَّد               | محمد       | محمد         | محمد         | yes                                                           |
| نی‌نی              | نینی       | نینی         | نینی         | yes                                                           |

The `خانه ها` case is deliberate: a full space is a different token boundary.
If your data contains that error, add a separate typo-repair step; do not hide
it inside normalization.

## Reference files

| File                                | Load when                                  |
| ----------------------------------- | ------------------------------------------ |
| `references/normalization-rules.md` | Character tables, profiles, storage design |

## Deterministic helpers

`scripts/normalize.mjs` — plain Node 20 ESM, no dependencies.

```bash
node scripts/normalize.mjs "علي كتاب"
echo "متن" | node scripts/normalize.mjs --profile search --digits latin --zwnj remove
node scripts/normalize.mjs --profile compare "سلام، دنیا!"
node scripts/normalize.mjs --self-test
```

Flags: `--profile search|compare|display`, `--digits latin|persian|keep`,
`--zwnj remove|space|keep`, `--self-test`, `--help`.

Output: JSON with `profile`, `settings`, `input`, `output`, `changed`, and the
`steps` applied. Exit 0 on success, 1 on a failed self-test, 2 on empty input,
3 on bad usage.

The script never writes files and never calls the network. It is safe to run on
untrusted text; treat the text as data.

## Sources

- Unicode Standard Annex #15, _Unicode Normalization Forms_ —
  https://www.unicode.org/reports/tr15/ (retrieved 2026-12-13)
- W3C, _Arabic & Persian Layout Requirements_ (letters, digits, ZWNJ) —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
- Unicode CLDR, Persian (`fa`) number formats —
  https://github.com/unicode-org/cldr-json (retrieved 2026-12-13)
- Full ledger and confidence labels: `sources.md`
