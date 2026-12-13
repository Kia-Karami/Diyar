# Sources and confidence

Retrieved on 2026-12-13. `WebSearch` and `WebFetch` were unavailable in this
session (HTTP 403), so reference pages were fetched with `curl` and parsed
locally. The official regulator (CRA, <https://www.cra.ir/>) did not complete a
TLS connection from this network, so regulator pages could not be checked
directly. Wikipedia is used as a secondary source; where it cites a primary
document, that is noted.

| Claim                                                                            | Source                                                                                        | URL                                                                            | Retrieved  | Confidence                     |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------- | ------------------------------ |
| Iran has 31 provinces; names and capitals                                        | Wikipedia, Provinces of Iran                                                                  | <https://en.wikipedia.org/wiki/Provinces_of_Iran>                              | 2026-12-13 | Medium (secondary; stable)     |
| Provincial abbreviations (TE, IS, …)                                             | Wikipedia, Provinces of Iran                                                                  | <https://en.wikipedia.org/wiki/Provinces_of_Iran>                              | 2026-12-13 | Medium                         |
| Province-level landline area codes (021, 031, …)                                 | Persian Wikipedia, شماره‌های تلفن در ایران (cites TCI)                                        | <https://fa.wikipedia.org/wiki/شماره‌های_تلفن_در_ایران>                        | 2026-12-13 | Medium-high                    |
| Province-level area code table (same codes)                                      | Wikipedia, Telephone numbers in Iran                                                          | <https://en.wikipedia.org/wiki/Telephone_numbers_in_Iran>                      | 2026-12-13 | Medium                         |
| هم‌کدسازی: one area code per province; county identified by first 3 local digits | Persian Wikipedia, شماره‌های تلفن در ایران                                                    | <https://fa.wikipedia.org/wiki/شماره‌های_تلفن_در_ایران>                        | 2026-12-13 | Medium                         |
| Postal code is 10 digits: first 5 departure code, last 5 distribution code       | Wikipedia, Identity documents in Iran (redirected from Postal codes in Iran; cites Iran Post) | <https://en.wikipedia.org/wiki/Identity_documents_in_Iran#Postal_code_in_Iran> | 2026-12-13 | Medium                         |
| Postal codes are issued under Iran Post                                          | Same                                                                                          | Same                                                                           | 2026-12-13 | Medium                         |
| Tehran has 22 municipal districts and a large informal neighbourhood list        | Persian Wikipedia, محله‌های تهران                                                             | <https://fa.wikipedia.org/wiki/محله‌های_تهران>                                 | 2026-12-13 | Medium                         |
| Tehran neighbourhood grouping (north/east/west/south/centre) and names           | Persian Wikipedia, محله‌های تهران; grouping is conventional                                   | <https://fa.wikipedia.org/wiki/محله‌های_تهران>                                 | 2026-12-13 | Medium (names), Low (grouping) |
| Latin spellings of neighbourhoods                                                | Common English usage; editorial choice                                                        | —                                                                              | 2026-12-13 | Low (convention, not official) |
| Neshan tool names, inputs, coordinate rules, Iran-only coverage                  | Repository, `packages/mcp-neshan/README.md`                                                   | Local file                                                                     | 2026-12-13 | High                           |
| Neshan endpoints returned `480` without a key                                    | Repository, `packages/mcp-neshan/README.md`                                                   | Local file                                                                     | 2026-12-13 | High                           |
| Neshan success payload shapes are doc-based, not live-verified                   | Repository, `packages/mcp-neshan/README.md`                                                   | Local file                                                                     | 2026-12-13 | High (about the uncertainty)   |
| CRA site was unreachable from this network                                       | Direct `curl` attempt                                                                         | <https://www.cra.ir/>                                                          | 2026-12-13 | High (operational)             |
| Iran Post site was reachable and current                                         | Direct `curl` check                                                                           | <https://post.ir/>                                                             | 2026-12-13 | High (operational)             |

## Volatile facts

- Province boundaries and city statuses change. The count of 31 has been stable
  since 2010, but new cities and county changes are routine.
- Landline area codes are stable at province level, but county prefixes inside
  the 8-digit local number can change.
- Neighbourhood boundaries and official district numbers change with municipal
  decisions; the names are more stable than the boundaries.
- Postal code assignments change; never infer a code.
- The Neshan payload shapes may drift. If a field disappears, check the Neshan
  changelog and the MCP package tests.

## Not verified here

- Regulator (CRA) numbering-plan documents.
- Current postal-code lookup data or a postcode-to-city mapping.
- Official transliteration standards for place names; the Latin spellings in
  this skill are practical, not normative.
