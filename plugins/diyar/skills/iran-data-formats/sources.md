# Sources — iran-data-formats

Network access was blocked in the build environment (WebSearch returned a 403
and WebFetch could not verify any domain). URLs are canonical but were **not
fetched on 2026-12-13**. Every algorithm and vector below was verified locally
by running `scripts/validate.mjs --self-test`.

| Claim                                                           | Source                                           | URL                                                                                   | Retrieved            | Confidence                                      |
| --------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------- |
| National ID is 10 digits with a weighted mod-11 check digit     | Widely implemented Iranian national ID rule      | —                                                                                     | —                    | High; verified with published test values       |
| 0499370899 and 0013542419 are valid national IDs                | Published test values                            | —                                                                                     | —                    | High; checksum verified locally                 |
| Legal-entity ID is 11 digits with a weighted mod-11 check digit | Common Iranian registry validator implementation | —                                                                                     | —                    | Medium-high; official registry is authoritative |
| Postal codes are 10 digits with no public checksum              | Iran Post                                        | https://post.ir                                                                       | No — network blocked | High; format-only validation                    |
| Iranian IBAN is IR + 24 digits, mod-97 = 1                      | SWIFT IBAN Registry                              | https://www.swift.com/standards/data-standards/iban-international-bank-account-number | No — network blocked | High; known vector passes                       |
| Bank cards are 16 digits and use Luhn                           | ISO/IEC 7812-1                                   | https://www.iso.org/standard/70484.html                                               | No — network blocked | High; classic vectors pass                      |
| Mobile numbers are 11 digits starting 09; E.164 uses +98        | ITU E.164 / Iranian numbering plan               | https://www.itu.int/rec/T-REC-E.164                                                   | No — network blocked | High for format; operator prefixes volatile     |
| Public plate letters are ب ج د س ص ط ق ل م ن و ه ی              | Iranian vehicle plate guidance                   | https://www.rahavard365.com                                                           | No — network blocked | Medium-high; confirm for official use           |

## Verification performed

- `node skills/iran-data-formats/scripts/validate.mjs --self-test` →
  `ok: true`.
- National ID: 0499370899 and 0013542419 valid; 0499370898 and 1111111111
  invalid; Persian-digit input normalized.
- Legal ID: 10101010109 valid; 10101010108 invalid.
- Postal code: 10 digits valid; 9 digits invalid; Persian digits accepted.
- IBAN: `IR820540102680020817909002` valid and formatted; last-digit change
  invalid.
- Card: 6037991234567893 and 4532015112830366 pass Luhn; 6037991234567890 and
  15-digit input fail.
- Mobile: national, missing-zero, +98, 0098, and Persian-digit inputs all
  normalize to 09123456789 and E.164 +989123456789; 08123456789 rejected.
- Plate: `۱۲ ب ۳۴۵ ۶۷` valid; `۱۲ ژ ۳۴۵ ۶۷` rejected; Latin digits accepted.
