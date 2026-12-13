# Iranian calendar reference

## Months

| #   | Persian  | Transliteration | Days     | Gregorian start (approx.) |
| --- | -------- | --------------- | -------- | ------------------------- |
| 1   | فروردین  | Farvardin       | 31       | 20–21 March               |
| 2   | اردیبهشت | Ordibehesht     | 31       | 20–21 April               |
| 3   | خرداد    | Khordad         | 31       | 21–22 May                 |
| 4   | تیر      | Tir             | 31       | 21–22 June                |
| 5   | مرداد    | Mordad          | 31       | 22–23 July                |
| 6   | شهریور   | Shahrivar       | 31       | 22–23 August              |
| 7   | مهر      | Mehr            | 30       | 22–23 September           |
| 8   | آبان     | Aban            | 30       | 22–23 October             |
| 9   | آذر      | Azar            | 30       | 21–22 November            |
| 10  | دی       | Dey             | 30       | 21–22 December            |
| 11  | بهمن     | Bahman          | 30       | 20–21 January             |
| 12  | اسفند    | Esfand          | 29 or 30 | 19–20 February            |

Month 12 has 30 days in leap years and 29 otherwise. Leap years are determined
by the calendar algorithm, not by a simple rule.

## Weekdays

The Iranian week starts on Saturday.

| Persian  | Transliteration | Equivalent |
| -------- | --------------- | ---------- |
| شنبه     | Shanbeh         | Saturday   |
| یکشنبه   | Yekshanbeh      | Sunday     |
| دوشنبه   | Doshanbeh       | Monday     |
| سهشنبه   | Seshanbeh       | Tuesday    |
| چهارشنبه | Chaharshanbeh   | Wednesday  |
| پنجشنبه  | Panjshanbeh     | Thursday   |
| جمعه     | Jomeh           | Friday     |

Friday is the weekly holiday. Thursday is often a half-day or closed in
schools and some public offices, but this varies by organization.

## Leap years

The calendar follows the astronomical year. Common implementations use the
Borkowski arithmetic algorithm with break years. Use the script; do not
apply a 4-year rule. Recent leap years: 1395, 1399, 1403, 1408. Recent common
years: 1400, 1401, 1402, 1404.

## Fiscal and tax year

The Iranian fiscal year and tax year start on 1 Farvardin. A date written as
`۳۱ اسفند ۱۴۰۳` is the last day of that fiscal year. When a deadline says
"پایان سال مالی", confirm whether it means the solar year or a company's
custom fiscal year, which can differ.

## Holidays

Two groups:

1. **Solar (fixed in the Jalali calendar)** — same Jalali date every year:
   - 1–4 Farvardin: Nowruz holidays
   - 12 Farvardin: Islamic Republic Day
   - 13 Farvardin: Nature Day (Sizdah Bedar)
   - 14 Khordad: death of Ayatollah Khomeini
   - 15 Khordad: 1963 uprising
   - 22 Bahman: victory of the 1979 revolution
   - 29 Esfand: Oil Industry Nationalization Day
2. **Lunar (Islamic)** — shift about 10–11 days earlier each solar year:
   - Tasua and Ashura (Muharram 9–10)
   - Arbaeen (Safar 20)
   - Death of the Prophet and Imam Hassan (Safar 28)
   - Birth of the Prophet and Imam Sadeq (Rabi al-Awwal 17)
   - Death of Fatima (Jumada al-Thani 3)
   - Birth of Imam Ali (Rajab 13)
   - Mab'ath (Rajab 27)
   - Birth of Imam Mahdi (Sha'ban 15)
   - Martyrdom of Imam Ali (Ramadan 21)
   - Eid al-Fitr (Shawwal 1)
   - Death of Imam Sadeq (Shawwal 25)
   - Eid al-Adha (Dhu al-Hijjah 10)
   - Eid al-Ghadir (Dhu al-Hijjah 18)

The official holiday list is published annually by the government and can
include extra days (for example, around Nowruz or bridge days). **Do not
compute lunar holidays.** Load the current year's official table and cite it.

## Timezone

`Asia/Tehran`, UTC+03:30. Iran stopped observing daylight saving time in 2022.
Verify before scheduling events that span borders or use a fixed offset.

## Parsing dates

Accepted forms in the script:

- `۱۴۰۳/۰۱/۰۱`
- `1403-01-01`
- `1403.1.1`

Reject or ask about:

- Two-digit years.
- A bare `01/02/03` with no calendar marker.
- Dates outside the supported algorithm range (the script covers 1200–1600
  Jalali comfortably; it throws outside its break table).
- Dates such as `1403-12-30` in a non-leap year; the script rejects them.
