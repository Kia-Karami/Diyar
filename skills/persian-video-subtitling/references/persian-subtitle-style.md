# Persian subtitle style

## Orthography

- Persian `ی` and `ک`, never Arabic `ي` or `ك`.
- ZWNJ (U+200C) in `می‌روم`، `نمی‌خواهم`، `کتاب‌ها`، `نیم‌فاصله`. A space changes the word; a missing ZWNJ can merge letters.
- Persian digits `۰۱۲۳۴۵۶۷۸۹` in dialogue.
- Persian punctuation: `،` `؛` `؟` `!` `« »` `…` `:`.
- No Latin `,` `;` `?` inside Persian sentences.
- No Arabic-Indic digits `٠١٢٣٤٥٦٧٨٩`.

## Punctuation

| Mark  | Use                     | Example                          |
| ----- | ----------------------- | -------------------------------- |
| `،`   | Comma                   | `بله، می‌فهمم.`                  |
| `؛`   | Semicolon               | `اول فکر کردم؛ بعد تصمیم گرفتم.` |
| `؟`   | Question                | `چرا؟`                           |
| `!`   | Exclamation             | `عجب!`                           |
| `« »` | Quotation               | `گفت: «بریم.»`                   |
| `…`   | Ellipsis / trailing off | `یعنی می‌خواهی بگویی…`           |
| `–`   | Dialogue dash           | `– کجا بودی؟`                    |
| `:`   | Colon                   | `یک نکته مهم:`                   |

Keep punctuation inside the subtitle event that contains the sentence. Do not put a comma at the start of the next event.

## Numbers and dates

| Item      | Format                | Example                            |
| --------- | --------------------- | ---------------------------------- |
| Thousands | `٬`                   | `۱۲٬۵۰۰`                           |
| Decimal   | `٫`                   | `۳٫۵`                              |
| Percent   | `٪`                   | `۲۵٪`                              |
| Time      | Persian digits, colon | `۱۴:۳۰`                            |
| Date      | Persian calendar      | `۱۴۰۵/۰۱/۰۱` or `اول فروردین ۱۴۰۵` |
| Range     | `تا` or en dash       | `۱۲ تا ۱۵`                         |

Use Latin digits for URLs, code, model numbers, and brand names that are written in Latin. Do not mix scripts inside one number.

## Line breaking

Break at phrase boundaries, not at a fixed character count.

**Good breaks**

- after punctuation: `اول فکر کردم،` / `بعد تصمیم گرفتم.`
- before conjunctions: `... ادامه دادیم` / `ولی خسته بودیم.`
- between clauses: `وقتی رسیدیم` / `باران شروع شد.`

**Bad breaks**

- between a noun and its adjective: `روش‌های` / `مختلف` — prefer `روش‌های مختلف` / `یادگیری`
- between a noun and its ezafe complement: `کتاب` / `من` — keep `کتاب من` together
- between a number and its unit: `۱۲` / `کیلومتر`
- after a single short word that leaves the first line nearly empty
- before a single word that leaves the second line nearly empty

Balance the two lines. A 38/4 split reads worse than 24/18.

## Names and foreign terms

1. Choose one transliteration per name and use it throughout the file.
2. Keep well-known Latin brand names in Latin if that is how the audience knows them.
3. Do not translate proper nouns, product names, or titles.
4. For foreign names, transliterate consistently and check the Persian spelling with a native reader.
5. Keep Latin runs isolated from Persian text; test that the player renders them in the right order.

## Register

Subtitles usually follow the spoken register. Colloquial speech can be lightly normalized for readability, but do not turn `می‌گم` into `می‌گویم` if the character's voice matters. Keep the choice consistent across the file.

## Condensing

Cut in this order:

1. Fillers: `خب`, `یعنی`, `ببین`, `دیگه`.
2. Repetitions and false starts.
3. Redundant subjects and objects that the picture makes clear.
4. Long phrases with a shorter equivalent.

Never cut a negation, a number, a name, or the main verb. Never change the meaning to fit the CPS limit.

## Before → after

**Original speech (too long for the shot):**

`ما امروز در این ویدیو می‌خواهیم دربارهٔ روش‌های مختلفی صحبت کنیم که می‌توانند سرعت یادگیری شما را افزایش دهند.`

**Subtitle:**

```
امروز دربارهٔ روش‌های مختلف
یادگیری حرف می‌زنیم.
```

The condensed version keeps the topic and the verb, drops the throat-clearing, and breaks before the noun phrase, not inside it.

## Common Persian subtitle errors

| Error                                                  | Fix                                                |
| ------------------------------------------------------ | -------------------------------------------------- |
| Machine-translated idiom                               | Rewrite in Persian; do not translate word for word |
| `می شود`                                               | `می‌شود`                                           |
| Arabic `ي/ك`                                           | Persian `ی/ک`                                      |
| Latin `,` `;` `?`                                      | Persian `،` `؛` `؟`                                |
| Transliteration drift across the file                  | One spelling per name                              |
| Lines broken mid-phrase                                | Break at punctuation or before conjunctions        |
| Subtitle that explains the picture                     | Cut it; let the image speak                        |
| Manual reversal to "fix" RTL                           | Remove it; use UTF-8 and a bidi-aware player       |
| Number written in Latin digits inside Persian dialogue | Persian digits, unless it is a code or URL         |
| Overlapping events                                     | Retime; one event on screen at a time              |
