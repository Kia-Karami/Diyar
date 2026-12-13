# Sources — persian-transliteration

Retrieved 2026-12-13 unless noted.

| Claim                                                                                                                  | Source                                                           | URL                                                                                                              | Confidence                                       |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| ALA-LC, BGN/PCGN, UN 1967, UN 2012, DMG, and EI are the main Persian romanization schemes                              | Wikipedia, _Romanization of Persian_                             | https://en.wikipedia.org/wiki/Romanization_of_Persian                                                            | Medium (encyclopedic summary)                    |
| ALA-LC uses diacritics and distinguishes letters that share a sound in Persian                                         | Wikipedia comparison table; ALA-LC table (not fetched)           | https://en.wikipedia.org/wiki/Romanization_of_Persian · https://www.loc.gov/catdir/cpso/romanization/persian.pdf | Medium for the summary; low for exact diacritics |
| Persian letters and their Unicode code points (`ی` U+06CC, `ک` U+06A9, `پ` U+067E, `چ` U+0686, `ژ` U+0698, `گ` U+06AF) | W3C, _Arabic & Persian Layout Requirements_; Unicode code charts | https://www.w3.org/TR/alreq/                                                                                     | High                                             |
| Unvocalized Persian does not record short vowels, so romanization is ambiguous                                         | Derived from the script's orthography; W3C alreq on diacritics   | https://www.w3.org/TR/alreq/                                                                                     | High                                             |
| Conventional name spellings (Ali, Mohammad, Hossein, Reza, ...)                                                        | Editorial compilation of common usage                            | —                                                                                                                | Medium — the person's own spelling overrides     |
| Slug rules (lowercase ASCII, separator, no diacritics)                                                                 | Standard URL-slug practice; editorial                            | —                                                                                                                | High as design guidance                          |

## Sources not fetched

- ALA-LC Persian romanization table: `loc.gov` returned HTTP 403 in this
  environment. The exact diacritics in `references/romanization-tables.md` are a
  working summary from the Wikipedia comparison table and general knowledge.
  Verify against the current ALA-LC PDF before catalog use.
- BGN/PCGN and UN romanization documents were not fetched. The scheme
  descriptions are high-level and should be checked for official place-name
  work.
- No Iranian national standard for personal-name transliteration was fetched.
  There is no single mandatory scheme for personal names in practice; the
  owner's spelling is authoritative.

## Maintenance

Romanization schemes change rarely. If a user needs an official catalog record,
fetch the current ALA-LC table and use it directly rather than this summary.
