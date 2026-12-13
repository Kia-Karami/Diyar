# Sources — persian-writing

Retrieved 2026-12-13 unless noted. Confidence is about how directly the source
supports the claim, not about the source's general reputation.

| Claim                                                                                                                                 | Source                                                        | URL                                                                     | Confidence                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------- |
| ZWNJ is U+200C and controls cursive joining                                                                                           | W3C, _Arabic & Persian Layout Requirements_ §4.3.4            | https://www.w3.org/TR/alreq/                                            | High                                                              |
| Persian uses Eastern Arabic-Indic digits U+06F0–U+06F9; Arabic-Indic U+0660–U+0669 are different characters with different bidi class | W3C, _Arabic & Persian Layout Requirements_ §6.1.2            | https://www.w3.org/TR/alreq/                                            | High                                                              |
| Persian group separator is `٬` and decimal separator is `٫`; percent pattern is `#,##0%`                                              | Unicode CLDR, `fa` numbers                                    | https://github.com/unicode-org/cldr-json                                | High                                                              |
| Persian punctuation includes `، ؛ ؟ «»`                                                                                               | W3C alreq, punctuation appendix; CLDR `fa` list separator `؛` | https://www.w3.org/TR/alreq/ · https://github.com/unicode-org/cldr-json | High                                                              |
| ZWNJ is used after `می/نمی`, before `ها`, with attached pronouns, and in some compounds; a normal space is wrong in those positions   | ویکی‌پدیا فارسی، _نیم‌فاصله_                                  | https://fa.wikipedia.org/wiki/نیم‌فاصله                                 | Medium (encyclopedic; cites ISIRI standards)                      |
| ISIRI 3342 and ISIRI 6219 define virtual space / ZWNJ                                                                                 | ویکی‌پدیا فارسی، _نیم‌فاصله_ (references)                     | https://fa.wikipedia.org/wiki/نیم‌فاصله                                 | Medium (standards not fetched directly)                           |
| Persian letters `ی` U+06CC and `ک` U+06A9 differ from Arabic `ي` U+064A and `ك` U+0643                                                | W3C alreq character appendix; Unicode charts                  | https://www.w3.org/TR/alreq/ · https://www.unicode.org/charts/          | High                                                              |
| One-syllable comparatives may be written solid or with ZWNJ; practice varies                                                          | Editorial observation; no single fetched authority            | —                                                                       | Low — verify against the current Academy edition before enforcing |
| Register, translationese, and UI-copy guidance                                                                                        | Editorial judgment informed by common Persian practice        | —                                                                       | Low — guidance, not a quoted standard                             |

## Not fetched

- فرهنگستان زبان و ادب فارسی, _دستور خط فارسی_: the site returned a TLS
  certificate error and could not be fetched in this environment. The ZWNJ and
  orthography rules above are therefore grounded in the W3C note and the
  Persian Wikipedia summary, not in the Academy text itself. Verify before
  publishing a normative style guide.
- ISIRI standard texts are not freely available online; the standard numbers are
  cited second-hand.

## Maintenance

Re-check the W3C note and the CLDR `fa` data when either changes. The editorial
files (`register.md`, `ui-copy.md`) are stable guidance and do not need a
retrieval date.
