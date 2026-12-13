# Sources — persian-normalization

Retrieved 2026-12-13 unless noted.

| Claim                                                                                                                            | Source                                                       | URL                                      | Confidence                            |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------- | ------------------------------------- |
| NFC is the canonical composition form; NFKC applies compatibility mappings                                                       | Unicode Standard Annex #15, _Unicode Normalization Forms_    | https://www.unicode.org/reports/tr15/    | High                                  |
| `ي` U+064A and `ی` U+06CC are distinct characters, as are `ك` U+0643 and `ک` U+06A9; canonical normalization does not merge them | Unicode code charts; derived from UAX #15 equivalence rules  | https://www.unicode.org/charts/          | High                                  |
| ZWNJ is U+200C; Persian digits are U+06F0–U+06F9; Arabic-Indic digits are U+0660–U+0669 with a different bidi class              | W3C, _Arabic & Persian Layout Requirements_                  | https://www.w3.org/TR/alreq/             | High                                  |
| Persian group separator `٬` and decimal `٫`                                                                                      | Unicode CLDR, `fa` numbers                                   | https://github.com/unicode-org/cldr-json | High                                  |
| Bidi control characters include LRM/RLM, embeddings, isolates, and BOM                                                           | Unicode Standard Annex #9, _Unicode Bidirectional Algorithm_ | https://www.unicode.org/reports/tr9/     | High                                  |
| Compatibility normalization can change presentation forms and is inappropriate for display Persian                               | Derived from UAX #15; editorial judgment for Persian         | —                                        | Medium — test against your own corpus |
| Keeping display and search fields separate                                                                                       | Standard information-retrieval practice; editorial           | —                                        | High as design guidance               |

## Notes

- The letter-variant map is a matching policy, not a spelling rule. Some maps
  (for example `آ→ا`) lose a meaningful distinction; keep the original.
- The script's default profile is intentionally aggressive. Audit it against a
  sample of real data before indexing.
- No source was reachable for a canonical Persian-specific normalization
  standard; the policy is assembled from Unicode and W3C rules plus the
  requirements of search matching.

## Maintenance

Re-run the script's `--self-test` after any change. Bump the
`normalizer_version` and rebuild indexes when a rule changes.
