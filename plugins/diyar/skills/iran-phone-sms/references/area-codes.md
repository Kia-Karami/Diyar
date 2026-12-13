# Landline area codes

Since the هم‌کدسازی (unified numbering) plan, **each province has one 2-digit
landline area code**. A full national landline is 11 digits:

```
0 + area code (2 digits) + local number (8 digits)
```

A number dialled inside its own province can omit the area code. From abroad,
use `+98` and drop the trunk `0`: `+98 21 8888 7777`.

| Code | Province                   | Persian             |
| ---- | -------------------------- | ------------------- |
| 011  | Mazandaran                 | مازندران            |
| 013  | Gilan                      | گیلان               |
| 017  | Golestan                   | گلستان              |
| 021  | Tehran                     | تهران               |
| 023  | Semnan                     | سمنان               |
| 024  | Zanjan                     | زنجان               |
| 025  | Qom                        | قم                  |
| 026  | Alborz                     | البرز               |
| 028  | Qazvin                     | قزوین               |
| 031  | Isfahan                    | اصفهان              |
| 034  | Kerman                     | کرمان               |
| 035  | Yazd                       | یزد                 |
| 038  | Chaharmahal and Bakhtiari  | چهارمحال و بختیاری  |
| 041  | East Azerbaijan            | آذربایجان شرقی      |
| 044  | West Azerbaijan            | آذربایجان غربی      |
| 045  | Ardabil                    | اردبیل              |
| 051  | Razavi Khorasan            | خراسان رضوی         |
| 054  | Sistan and Baluchestan     | سیستان و بلوچستان   |
| 056  | South Khorasan             | خراسان جنوبی        |
| 058  | North Khorasan             | خراسان شمالی        |
| 061  | Khuzestan                  | خوزستان             |
| 066  | Lorestan                   | لرستان              |
| 071  | Fars                       | فارس                |
| 074  | Kohgiluyeh and Boyer-Ahmad | کهگیلویه و بویراحمد |
| 076  | Hormozgan                  | هرمزگان             |
| 077  | Bushehr                    | بوشهر               |
| 081  | Hamadan                    | همدان               |
| 083  | Kermanshah                 | کرمانشاه            |
| 084  | Ilam                       | ایلام               |
| 086  | Markazi                    | مرکزی               |
| 087  | Kurdistan                  | کردستان             |

## County prefixes inside the local number

The county is identified by the **first three digits of the 8-digit local
number**, not by a separate area code. Examples:

| Province              | Number                           | County         |
| --------------------- | -------------------------------- | -------------- |
| Razavi Khorasan (051) | 051-346-xxxxx → local `346xxxxx` | Fariman        |
| Razavi Khorasan (051) | 051-342-xxxxx → local `342xxxxx` | Binalud        |
| Isfahan (031)         | 031-552-xxxxx → local `552xxxxx` | Kashan         |
| Isfahan (031)         | 031-336-xxxxx → local `336xxxxx` | Khomeyni Shahr |

Mashhad itself uses local prefixes `32`, `33`, `35`, `36`, `37`, and `38`.
Do not present these as city area codes; they are routing prefixes inside the
province's 8-digit local number.

County-prefix tables are maintained by TCI and change occasionally. Treat a
county attribution as medium confidence unless you have a current TCI table.

## Formats

| Form                 | Example       | Use                                   |
| -------------------- | ------------- | ------------------------------------- |
| National             | 02188887777   | Inside Iran.                          |
| Spaced               | 021 8888 7777 | Human-readable.                       |
| E.164                | +982188887777 | International.                        |
| Local, same province | 88887777      | Only when the province is known.      |
| No trunk             | 2188887777    | Domestic systems; ambiguous in prose. |

## Rules

- Keep the trunk `0` in the national form; drop it only for E.164.
- The first three digits of a national number are the trunk `0` plus the
  2-digit area code.
- Do not infer a specific city from the area code alone; it identifies a
  province.
- An 8-digit number is a local number without its province context. Treat it as
  incomplete.
- `110`, `115`, `125`, `118`, and similar short numbers are service codes, not
  landlines.
- `parse-phone.mjs` in `../scripts/` normalizes and classifies these forms and
  returns `area_code` and `province`.
