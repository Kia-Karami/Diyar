# SMS encoding and length

## The two encodings

| Encoding | When it is used                                                                                         | Single segment | Concatenated segment    |
| -------- | ------------------------------------------------------------------------------------------------------- | -------------- | ----------------------- |
| GSM-7    | All characters are in the GSM 03.38 alphabet (Latin letters, digits, common punctuation, a few symbols) | 160 characters | 153 characters per part |
| UCS-2    | Any character outside GSM-7 — including all Persian letters, Persian digits, ZWNJ, most emoji           | 70 characters  | 67 characters per part  |

**Persian text is always UCS-2.** A Persian SMS of 160 units is not one
segment; it is three segments of 67 units each. Count before sending.

## Counting rules

- GSM-7 extension characters — `^ { } \ [ ~ ] | €` — count as **2** units.
- Unexpected characters in GSM-7 are not possible; any one of them forces UCS-2.
- UCS-2 counts UTF-16 code units: a Persian letter, Persian digit, ZWNJ, or
  space is 1; an emoji outside the BMP is 2.
- A line break counts as 1 unit; some providers bill CRLF as 2.
- Spaces count. ZWNJ (U+200C) counts and is required in words such as
  «می‌خواهم».
- Concatenated messages use the smaller limit per part because of the
  user-data header.

## Provider note

Kavenegar documents roughly **70 characters per Persian (Unicode) segment** and
**140 per Latin segment**, and bills each segment separately. That Latin figure
is lower than the GSM-7 standard's 160 because the provider reserves space for
its own headers. Treat the standard numbers above as an estimate and the
provider's own segmentation as the billing truth.

## Examples

| Text       | Encoding | Units | Segments |
| ---------- | -------- | ----- | -------- |
| `hello`    | GSM-7    | 5     | 1        |
| `سلام`     | UCS-2    | 4     | 1        |
| 160 × `a`  | GSM-7    | 160   | 1        |
| 161 × `a`  | GSM-7    | 161   | 2        |
| 70 × `س`   | UCS-2    | 70    | 1        |
| 71 × `س`   | UCS-2    | 71    | 2        |
| `€`        | GSM-7    | 2     | 1        |
| `😀`       | UCS-2    | 2     | 1        |
| `می‌خواهم` | UCS-2    | 8     | 1        |

Use `../scripts/sms-length.mjs` instead of counting by hand:

```bash
node scripts/sms-length.mjs "کد تأیید شما: ۱۲۳۴۵۶ است."
node scripts/sms-length.mjs --self-test
```

It returns `encoding`, `units`, `segments`, the limits, and
`remaining_in_last_segment`.

## Practical guidance

- Keep transactional SMS under 70 units when possible: it is one segment, one
  charge, and it fits on one phone screen.
- Put the essential fact first (the OTP, the appointment time) so a truncated
  preview still works.
- Avoid emoji in OTP and banking messages; they increase units and can render
  differently across phones.
- Do not mix Persian and Latin digits arbitrarily. Pick one style per message;
  Persian digits are normal in Persian prose, Latin digits are common in codes.
- Test with the actual provider. Encoding, headers, and billing can differ from
  the standard.
