# Sources and confidence

Retrieved on 2026-12-13. `WebSearch` and `WebFetch` were unavailable in this
session (HTTP 403), so reference pages were fetched with `curl` and parsed
locally. The regulator (CRA, <https://www.cra.ir/>) did not complete a TLS
connection from this network. The ITU numbering-plan document linked from the
Persian Wikipedia article returned HTTP 404 when fetched directly.

| Claim                                                                                                                  | Source                                                                            | URL                                                                    | Retrieved  | Confidence                                 |
| ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------- | ------------------------------------------ |
| Iranian numbers are 11 digits nationally; trunk `0`; country code `+98`; mobiles are `09XX XXX XXXX`                   | Wikipedia, Telephone numbers in Iran                                              | <https://en.wikipedia.org/wiki/Telephone_numbers_in_Iran>              | 2026-12-13 | High (stable format)                       |
| One landline area code per province after هم‌کدسازی; county prefix inside the local number                             | Persian Wikipedia, شماره‌های تلفن در ایران (cites TCI)                            | <https://fa.wikipedia.org/wiki/شماره‌های_تلفن_در_ایران>                | 2026-12-13 | Medium                                     |
| 31 province area codes (011, 013, … 087)                                                                               | Persian Wikipedia, شماره‌های تلفن در ایران; Wikipedia, Telephone numbers in Iran  | See above                                                              | 2026-12-13 | Medium-high                                |
| County-prefix examples (Fariman 346, Kashan 552, Khomeyni Shahr 336)                                                   | Persian Wikipedia, شماره‌های تلفن در ایران (cites archived TCI pages from 2015)   | <https://fa.wikipedia.org/wiki/شماره‌های_تلفن_در_ایران>                | 2026-12-13 | Low-medium (old source)                    |
| MCI prefixes 0910–0919, 0990–0996                                                                                      | Persian and English Wikipedia                                                     | See above                                                              | 2026-12-13 | Medium (volatile)                          |
| Irancell prefixes 0900–0905, 0930, 0933, 0935–0939, 0941                                                               | Persian and English Wikipedia                                                     | See above                                                              | 2026-12-13 | Medium (volatile)                          |
| RighTel prefixes 0920–0923                                                                                             | Persian and English Wikipedia                                                     | See above                                                              | 2026-12-13 | Medium (volatile)                          |
| Taliya 0932, Espadan 0931, TeleKish 0934, MobinNet 0955, HiWeb 0995                                                    | Persian and English Wikipedia                                                     | See above                                                              | 2026-12-13 | Medium (volatile)                          |
| MVNOs use 0998/0999; sub-range mapping                                                                                 | Persian Wikipedia, شماره‌های تلفن در ایران (cites an ITU numbering-plan document) | <https://fa.wikipedia.org/wiki/شماره‌های_تلفن_در_ایران>                | 2026-12-13 | Medium-low (changes often)                 |
| GSM-7: 160 chars single, 153 concatenated; UCS-2: 70 single, 67 concatenated; extension chars count 2                  | 3GPP TS 23.038 and TS 23.040 (stable standards)                                   | <https://www.3gpp.org/ftp/Specs/html-info/23038.htm>                   | 2026-12-13 | High (standard; not independently fetched) |
| Persian text forces UCS-2                                                                                              | Consequence of the GSM 03.38 alphabet                                             | Same as above                                                          | 2026-12-13 | High                                       |
| Kavenegar documents ~70 Persian and ~140 Latin characters per segment                                                  | Repository, `packages/mcp-kavenegar/README.md`                                    | Local file                                                             | 2026-12-13 | High (as provider guidance)                |
| Kavenegar tool names, inputs, confirmation rule, recipient limits, status values, 48-hour window, caching, retry rules | Repository, `packages/mcp-kavenegar/README.md`                                    | Local file                                                             | 2026-12-13 | High                                       |
| Kavenegar REST documentation was checked and the auth path live-tested with an invalid key                             | Repository, `packages/mcp-kavenegar/README.md`                                    | Local file                                                             | 2026-12-13 | High (about the claim)                     |
| CRA site unreachable from this network                                                                                 | Direct `curl` attempt                                                             | <https://www.cra.ir/>                                                  | 2026-12-13 | High (operational)                         |
| ITU numbering-plan `.docx` URL returned 404                                                                            | Direct `curl` attempt                                                             | <https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000660031MSWE.docx> | 2026-12-13 | High (operational)                         |

## Volatile facts

- Mobile prefixes are reassigned and ported. Treat every operator ↔ prefix
  mapping as a snapshot, not a rule.
- MVNO sub-ranges change faster than national-operator ranges.
- County prefixes inside a province can change when TCI renumbers an area.
- SMS billing segmentation and per-segment limits are provider policy.
- SMS status meanings and the 48-hour window come from the provider and can
  change.

## Not verified here

- Current CRA numbering-plan data.
- Live mobile-network prefix assignments for 2026.
- Current TCI county-prefix tables.
- Kavenegar prices; check the Kavenegar panel for current rates.
- Whether the provider counts CRLF as one or two units.
