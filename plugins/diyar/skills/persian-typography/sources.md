# Sources — persian-typography

Retrieved 2026-12-13 unless noted.

| Claim                                                                                                   | Source                                                          | URL                                                                                | Confidence                                               |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Arabic script is RTL; numbers run LTR; bidi reorders neutral characters                                 | W3C, _Arabic & Persian Layout Requirements_ §3                  | https://www.w3.org/TR/alreq/                                                       | High                                                     |
| ZWNJ controls joining and must survive shaping                                                          | W3C alreq §4.3.4                                                | https://www.w3.org/TR/alreq/                                                       | High                                                     |
| Persian uses Eastern Arabic-Indic digits U+06F0–U+06F9                                                  | W3C alreq §6.1.2                                                | https://www.w3.org/TR/alreq/                                                       | High                                                     |
| Latin runs in RTL text are resolved by the Unicode Bidirectional Algorithm; isolation is the robust fix | Unicode Standard Annex #9                                       | https://www.unicode.org/reports/tr9/                                               | High                                                     |
| Logical CSS properties map to the writing direction                                                     | MDN, _CSS logical properties and values_                        | https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values | High                                                     |
| Vazirmatn is licensed under SIL OFL 1.1                                                                 | Vazirmatn `OFL.txt` in the repository                           | https://github.com/rastikerdar/vazirmatn                                           | High (license file fetched)                              |
| Sahel is licensed under SIL OFL 1.1                                                                     | Sahel `LICENSE` in the repository                               | https://github.com/rastikerdar/sahel-font                                          | High (license file fetched)                              |
| Shabnam is licensed under SIL OFL 1.1                                                                   | Shabnam `LICENSE` in the repository                             | https://github.com/rastikerdar/shabnam-font                                        | High (license file fetched)                              |
| IRANSans and Yekan Bakh are proprietary                                                                 | Foundry terms, not fetched in this environment                  | https://fontiran.com/                                                              | Medium — verify the current license tier before shipping |
| Line-height 1.7–1.9 and 16px minimum for Persian body text                                              | Editorial recommendation based on the script's vertical metrics | —                                                                                  | Medium — test with the chosen font                       |
| Mirror directional icons, not logos                                                                     | Standard RTL design practice                                    | —                                                                                  | High as guidance                                         |
| Avoid `letter-spacing` on Persian                                                                       | Derived from cursive joining; W3C alreq §4.3                    | https://www.w3.org/TR/alreq/                                                       | High                                                     |

## Not fetched

- The W3C gap-analysis and browser-support pages were not fetched; support for
  logical properties is broad but test the target browsers.
- Proprietary font licenses were not fetched. Do not ship IRANSans or Yekan
  Bakh without the foundry's written terms.

## Maintenance

Font versions and licenses change. Re-check the license file for the exact
version you bundle, and re-test the font stack after a major release.
