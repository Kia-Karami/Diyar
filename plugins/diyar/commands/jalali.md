---
description: Convert a date between Jalali and Gregorian.
argument-hint: <date>
---

Convert the date in `$ARGUMENTS`.

Use the bundled script, not mental arithmetic:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/jalali-dates/scripts/jalali.mjs" to-jalali <gregorian-date>
node "${CLAUDE_PLUGIN_ROOT}/skills/jalali-dates/scripts/jalali.mjs" to-gregorian <jalali-date>
```

Choose the direction from the input:

- A year from 1700 onward is Gregorian; convert to Jalali.
- A year from 1200 to 1599 is Jalali; convert to Gregorian.

Return both the Jalali and Gregorian forms, plus the Persian weekday if the script provides it.
