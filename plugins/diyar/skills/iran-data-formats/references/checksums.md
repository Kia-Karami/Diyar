# Checksums, normalization, and privacy

## National ID (کد ملی)

- 10 digits.
- Reject values where all ten digits are identical.
- Check digit is the 10th digit.

```
sum = Σ digit[i] * (10 - i)   for i = 0..8
remainder = sum mod 11
expected = remainder < 2 ? remainder : 11 - remainder
valid = digit[9] === expected
```

Test vectors:

| Value      | Valid | Note                         |
| ---------- | ----- | ---------------------------- |
| 0499370899 | yes   | Published test value         |
| 0013542419 | yes   | Published test value         |
| ۰۴۹۹۳۷۰۸۹۹ | yes   | Same value in Persian digits |
| 0499370898 | no    | Check digit off by one       |
| 1111111111 | no    | All digits identical         |
| 123456789  | no    | Nine digits                  |

The first digits encode region and serial information, but do not parse them
to infer a person's location; the mapping is not public in a reliable form.

## Legal-entity ID (شناسه ملی اشخاص حقوقی)

- 11 digits.
- Reject all-eleven-identical values.
- Check digit is the 11th digit.

```
sum = Σ digit[i] * (11 - i)   for i = 0..9
remainder = sum mod 11
expected = remainder < 2 ? remainder : 11 - remainder
valid = digit[10] === expected
```

Test vector: `10101010109` is valid; `10101010108` is not.

**Caveat:** entity-type rules and registration ranges are set by the official
registry. Treat this as a format check only and confirm against the registry
for legal work.

## Postal code (کد پستی)

- 10 digits.
- No public checksum.
- The first digits identify the routing area; the rest identify the delivery
  point.
- Old five-digit codes exist in historical data but are not complete modern
  postal codes.

## Sheba / IBAN

- Format: `IR` + 2 check digits + 22 digits = 26 characters.
- Validation: move the first four characters to the end, convert letters to
  numbers (`A`=10 … `Z`=35), and compute mod 97. It must equal 1.

```
rearranged = iban[4:] + iban[:4]
numeric = for each char: digit ? value : charCode - 55
valid = numeric mod 97 === 1
```

Compute mod 97 incrementally to avoid huge numbers:

```js
let r = 0;
for (const ch of rearranged) {
  const c = ch.charCodeAt(0);
  r = c <= 57 ? (r * 10 + (c - 48)) % 97 : (r * 100 + (c - 55)) % 97;
}
```

Test vector: `IR820540102680020817909002` is valid, and formats as
`IR82 0540 1026 8002 0817 9090 02`.

## Bank card (Luhn)

- Iranian bank cards are 16 digits.
- Reject all-identical values.
- Luhn: from the right, double every second digit; subtract 9 if the result
  exceeds 9; the total must be a multiple of 10.

Test vectors:

| Value            | Valid                     |
| ---------------- | ------------------------- |
| 6037991234567893 | yes                       |
| 4532015112830366 | yes (classic Luhn vector) |
| 6037991234567890 | no                        |
| 603799123456789  | no (15 digits)            |

Luhn does not prove the card was issued or is active. Never store or echo
CVV2, expiry, or OTP. Mask as `603799******7893` when display is necessary.

## Mobile number

Accepted inputs:

| Input          | Normalized  | Notes                |
| -------------- | ----------- | -------------------- |
| 09123456789    | 09123456789 | National format      |
| 9123456789     | 09123456789 | Missing leading zero |
| +989123456789  | 09123456789 | E.164                |
| 00989123456789 | 09123456789 | International prefix |
| ۰۹۱۲۳۴۵۶۷۸۹    | 09123456789 | Persian digits       |

Rules: 11 digits, starting `09`. E.164 output is `+98` + the 10-digit national
significant number (drop the leading zero).

Operator prefixes (091x, 093x, 099x, and others) change as licenses and number
ranges are reassigned. Do not infer the operator from a prefix unless you have
a dated official source.

## Vehicle plate

Public passenger-car format: two digits, a letter, three digits, a two-digit
province code.

```
۱۲ ب ۳۴۵ ۶۷
NN L NNN NN
```

Public-series letters: ب ج د س ص ط ق ل م ن و ه ی (13 letters).

Not covered: diplomatic, temporary, motorcycle, taxi, and special plates,
which have different formats. Do not infer the province from the two-digit
code without a current table.

## Privacy

- Collect only the identifier the task requires.
- Do not place full card numbers, national IDs, or Sheba values in logs,
  examples, or model context when avoidable.
- Mask when displaying: card `603799******7893`; national ID usually
  `***4567890` or last four digits only.
- Never ask for an OTP, CVV2, password, or full card details in a chat.
