# Mobile prefixes

Iranian mobile numbers are 11 digits nationally:

```
09 + 9 digits
```

E.164 drops the trunk `0`: `+98 9XX XXX XXXX`.

Prefixes are **operator ranges, not location markers**. They are reassigned
and ported over time, and operators sell numbers nationally. Never state where
the owner lives from the prefix.

## National operators

| Operator            | Persian   | Prefixes (first 4 digits)                                                                      | Notes                                                                                                                                                                            |
| ------------------- | --------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MCI (Hamrah-e Aval) | همراه اول | 0910, 0911, 0912, 0913, 0914, 0915, 0916, 0917, 0918, 0919, 0990, 0991, 0992, 0993, 0994, 0996 | 0910, 0919, 0990–0994, and 0996 are national. 0911–0918 were originally regional. 0994 is also reported for the Anarestan child SIM, so operator attribution there is ambiguous. |
| Irancell (MTN)      | ایرانسل   | 0900, 0901, 0902, 0903, 0904, 0905, 0930, 0933, 0935, 0936, 0937, 0938, 0939, 0941             | 0900 is postpaid. 0941 is TD-LTE.                                                                                                                                                |
| RighTel             | رایتل     | 0920, 0921, 0922, 0923                                                                         | 0920 is postpaid.                                                                                                                                                                |

## Regional and special operators

| Operator | Persian | Prefixes | Notes                                        |
| -------- | ------- | -------- | -------------------------------------------- |
| Taliya   | تالیا   | 0932     | Now an MVNO on the MCI network.              |
| Espadan  | اسپادان | 0931     | Isfahan regional operator; now roams on MCI. |
| TeleKish | تله‌کیش | 0934     | Kish Island.                                 |
| MobinNet | مبین‌نت | 0955     | TD-LTE data.                                 |
| HiWeb    | های‌وب  | 0995     | Data and rural service.                      |

## MVNOs

All MVNO numbers start with `0998` or `0999`. The following sub-ranges were
reported as of 2026-12-13; they change more often than national-operator
ranges.

| Prefix         | Operator         | Persian     |
| -------------- | ---------------- | ----------- |
| 0998 1, 0998 2 | Shatel Mobile    | شاتل موبایل |
| 0998 8         | Smartcomm        | اسمارت کام  |
| 0999 0         | LotusTel         | لوتوس‌تل    |
| 0999 1, 0999 3 | Aptel (NeginTel) | آپتل        |
| 0999 2         | Fanap Mobile     | فناپ موبایل |
| 0999 5, 0999 9 | SamanTel         | سامانتل     |
| 0999 8         | ArianTel         | آرین‌تل     |

Do not over-claim: if the first four digits are `0998` or `0999` but the
sub-range is not in this table, report "MVNO" and say the specific operator is
unknown.

## Historical regional associations for MCI

These explain why people call `0912` a "Tehran number". They are historical and
do **not** prove residence.

| Prefix | Originally associated with                                                |
| ------ | ------------------------------------------------------------------------- |
| 0910   | National                                                                  |
| 0911   | Mazandaran; also Golestan and Gilan                                       |
| 0912   | Tehran; also Semnan, Zanjan, Qom, Saveh, Alborz, Qazvin                   |
| 0913   | Isfahan; also Yazd, Kerman, Chaharmahal and Bakhtiari                     |
| 0914   | East Azerbaijan; also West Azerbaijan and Ardabil                         |
| 0915   | Razavi Khorasan; also North and South Khorasan and Sistan and Baluchestan |
| 0916   | Khuzestan; also Lorestan and Fars                                         |
| 0917   | Fars; also Bushehr, Kohgiluyeh and Boyer-Ahmad, Hormozgan                 |
| 0918   | Hamadan; also Kurdistan, Ilam, Kermanshah, Markazi                        |
| 0919   | National prepaid                                                          |

## Validation

- Structural check: `^09\d{9}$` for a national mobile number.
- Normalization accepts `09121234567`, `9121234567`, `+989121234567`, and
  `00989121234567`; Kavenegar normalizes to `09xxxxxxxxx` before sending.
- An unknown four-digit prefix does not make the number invalid; it means the
  operator is unknown and may be new.
- `parse-phone.mjs` in `../scripts/` returns `operator`, `operator_fa`, and a
  `prefix_note`.
