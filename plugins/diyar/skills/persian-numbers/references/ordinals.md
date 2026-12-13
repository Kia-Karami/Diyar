# Ordinals, dates, and fractions in Persian

## Ordinal words

Persian ordinals are words. The first three are irregular; from 4 onward the
cardinal stem takes the suffix `ـم`.

| Number | Ordinal    | Note                         |
| ------ | ---------- | ---------------------------- |
| 1      | اول        | ranking, "first"             |
| 2      | دوم        |                              |
| 3      | سوم        |                              |
| 4      | چهارم      |                              |
| 5      | پنجم       |                              |
| 6      | ششم        |                              |
| 7      | هفتم       |                              |
| 8      | هشتم       |                              |
| 9      | نهم        |                              |
| 10     | دهم        |                              |
| 11     | یازدهم     |                              |
| 12     | دوازدهم    |                              |
| 13     | سیزدهم     |                              |
| 14     | چهاردهم    |                              |
| 15     | پانزدهم    |                              |
| 16     | شانزدهم    |                              |
| 17     | هفدهم      |                              |
| 18     | هجدهم      |                              |
| 19     | نوزدهم     |                              |
| 20     | بیستم      |                              |
| 21     | بیستویکم   | ZWNJ after بیست and after یک |
| 22     | بیستودوم   |                              |
| 23     | بیستوسوم   |                              |
| 24     | بیستوچهارم |                              |
| 25     | بیستوپنجم  |                              |
| 26     | بیستوششم   |                              |
| 27     | بیستوهفتم  |                              |
| 28     | بیستوهشتم  |                              |
| 29     | بیستونهم   |                              |
| 30     | سیام       | ZWNJ between سی and ام       |
| 31     | سیویکم     |                              |
| 40     | چهلم       |                              |
| 50     | پنجاهم     |                              |
| 60     | شصتم       |                              |
| 70     | هفتادم     |                              |
| 80     | هشتادم     |                              |
| 90     | نودم       |                              |
| 100    | صدم        |                              |
| 1000   | هزارم      |                              |

### Rules

- **1–3 are irregular.** Never write `یکم` for a ranking; `یکم` belongs to
  dates (see below).
- **Join with ZWNJ, not a space or a Latin hyphen.** `بیستویکم`, not
  `بیست و یکم`, `بیست-یکم`, or `بیست یکم`.
- **`سیام`** keeps a ZWNJ between `سی` and `ام`; without it, `سیام` reads as
  the name "Siam".
- **Compound tens** keep `و` as a separate word joined by ZWNJ:
  `سیودوم`, `چهلویکم`, `نودوپنجم`.
- **Never** write `۱م`, `۲م`, `۳م`; that is not Persian orthography.

## Dates use یکم, rankings use اول

- Date: `یکم فروردین` (1 Farvardin), `دوم اردیبهشت`, `سیویکم شهریور`.
- Ranking: `اول`, `دوم`, `سوم`, `بیستم`.
- `اولین`, `دومین`, `سومین` are ordinal adjectives, often "first-ever" or
  "the first of several": `اولین بار` (the first time), `دومین جلسه` (the
  second session). `اول`/`دوم` work as plain ordinals: `کتاب اول` (book one),
  `تیم دوم` (team two).
- In formal writing both `اولین` and `اول` appear; choose by whether you mean
  "the first occurrence" (اولین) or "number one in a sequence" (اول).

## Fractions

| Value | Persian | Note |
| ----- | ------- | ---- |
| 1/2   | نیم     | half |
| 1/3   | یکسوم   | ZWNJ |
| 1/4   | یکچهارم | ZWNJ |
| 2/3   | دوسوم   | ZWNJ |
| 3/4   | سهچهارم | ZWNJ |
| 1/10  | یکدهم   | ZWNJ |

Decimals use `٫` (U+066B): `۲٫۵` (two point five). Percent uses `٪` (U+066A):
`۵۰٪`. In running text, a space before `٪` is optional; keep it consistent.

## Mixed numbers

- `۲٫۵ میلیون` = 2,500,000.
- `۱٫۲ میلیارد` = 1,200,000,000.
- `سه و نیم` = 3.5 (colloquial); formal is `سهونیم` with ZWNJ.
- Do not mix a Persian decimal separator with Latin grouping: `۱,۲۵۰٫۵` is
  inconsistent. Pick one script for the whole number.
