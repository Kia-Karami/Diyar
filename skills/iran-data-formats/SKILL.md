---
name: iran-data-formats
description: Validate and format Iranian identifiers correctly. Use when checking کد ملی, شناسه ملی, کد پستی, شبا/IBAN, bank card numbers, mobile numbers, or vehicle plates, especially before submitting or storing user data.
---

# Iranian data formats

Iranian identifiers have specific lengths and checksums, and a checksum is not
proof that an identifier exists. This skill makes validation deterministic,
normalizes Persian and Arabic digits first, and keeps fabricated "valid" IDs
out of answers.

## When to use

- A user supplies a national ID, legal-entity ID, postal code, Sheba, card,
  mobile, or plate and you need to check its shape.
- Filling a form or preparing data for an Iranian service.
- Normalizing identifiers before storage or comparison.
- Explaining why a value was rejected.

Not for: identity verification, credit checks, or confirming that an ID is
registered. Those require official systems and authorization.

## Hard rules

1. **Normalize before validating.** Convert Persian ۰-۹ and Arabic-Indic ٠-٩
   to Latin, strip spaces and dashes, and uppercase letters in an IBAN.
2. **A checksum is not an existence check.** Say "the format and checksum are
   valid", never "this person/company exists".
3. **Never fabricate an identifier.** Examples use published test vectors and
   are labeled as test data. Do not generate a random valid-looking national
   ID or card for a user.
4. **National ID (کد ملی):** exactly 10 digits, a weighted mod-11 check digit,
   and all-ten-identical values are invalid.
5. **Legal-entity ID (شناسه ملی):** exactly 11 digits with a weighted mod-11
   check digit. The official registry is authoritative; the checksum
   convention is not a substitute.
6. **Postal code (کد پستی):** exactly 10 digits. There is no public checksum;
   do not claim a code "does not exist" because it fails arithmetic.
7. **Sheba/IBAN:** `IR` plus 24 digits (26 characters total), mod-97 must equal
   1. Format it in groups of four. It is not the same as a bank account number.
8. **Bank card:** 16 digits with a Luhn check. Never ask for or echo CVV2,
   expiry, or OTP. Mask cards when displaying them: first 6 and last 4.
9. **Mobile:** 11 digits starting `09`, or E.164 `+989xxxxxxxxx`. Operator
   prefixes change; do not infer the operator from a prefix without a dated
   source.
10. **Vehicle plate:** `NN L NNN NN` with one of the public-series letters
    (ب ج د س ص ط ق ل م ن و ه ی). Do not infer the province from the two-digit
    code without a dated table.

## Workflow

1. Identify the kind of identifier.
2. Normalize digits and separators.
3. Run the matching subcommand of `scripts/validate.mjs`.
4. Read `valid`, `reason`, and the normalized form.
5. If valid, display the normalized form; if invalid, explain the specific
   failure and what the correct shape is.
6. For legal, financial, or identity decisions, add that the official registry
   or bank is authoritative.

## Examples

| Wrong                                 | Right                                       | Why                                |
| ------------------------------------- | ------------------------------------------- | ---------------------------------- |
| `0499370898` is a national ID         | `0499370899` passes the checksum            | The check digit is wrong           |
| `1111111111` is valid                 | Rejected                                    | All digits identical               |
| `IR820540102680020817909003` is valid | The last digit makes mod-97 fail            | IBAN check digits                  |
| `6037991234567890` is a valid card    | `6037991234567893` passes Luhn              | Luhn check                         |
| `+98 912 345 6789` needs reformatting | `09123456789` (national) or `+989123456789` | Both are valid representations     |
| `۱۲ ژ ۳۴۵ ۶۷` is a plate              | `۱۲ ب ۳۴۵ ۶۷` uses a public-series letter   | ژ is not issued                    |
| A 9-digit postal code is complete     | 10 digits are required                      | Iranian postal codes are 10 digits |

## Reference files

| File                      | Load when                                                      |
| ------------------------- | -------------------------------------------------------------- |
| `references/checksums.md` | Algorithms, test vectors, normalization details, privacy notes |

## Deterministic helpers

- `node scripts/validate.mjs national-id <value>`
- `node scripts/validate.mjs legal-id <value>`
- `node scripts/validate.mjs postal-code <value>`
- `node scripts/validate.mjs iban <value>` (alias: `sheba`)
- `node scripts/validate.mjs card <value>`
- `node scripts/validate.mjs mobile <value>`
- `node scripts/validate.mjs plate "<value>"`
- `node scripts/validate.mjs --self-test`

Every command prints JSON with `kind`, `valid`, `normalized`, and `reason`.
Completed validations exit 0; usage errors exit non-zero.

## Sources

- Iranian national ID checksum: widely implemented mod-11 rule; verified
  locally against published test values (not fetched: network blocked).
- IBAN registry: SWIFT IBAN Registry, Iran entry —
  https://www.swift.com/standards/data-standards/iban-international-bank-account-number
  (not fetched; the `IR` + 24-digit format and mod-97 rule are verified by the
  script's known vector).
- Luhn algorithm: ISO/IEC 7812-1 — https://www.iso.org/standard/70484.html
  (not fetched; standard algorithm, verified with known vectors).
- Iranian vehicle plate series: public-series letter list; verify against the
  current police/registration guidance before relying on it for official work.
- Full ledger with access status and confidence: `sources.md`.
