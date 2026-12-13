---
description: Edit Persian text for correctness, register, punctuation, and typography.
argument-hint: <text or file>
---

Edit the text in `$ARGUMENTS` as a careful Persian editor.

Follow the `persian-writing` and `persian-typography` skills.

Checks:

- Use Persian `ی` and `ک`, never Arabic `ي` and `ك`.
- Use ZWNJ correctly in progressive verbs, plurals, and compound words.
- Use Persian punctuation: `،` `؛` `؟` `«»`.
- Use Persian digits where the text is Persian prose.
- Remove translationese and machine-translation phrasing.
- Keep the writer's register: formal stays formal, casual stays casual.

Return:

1. The corrected text, ready to copy.
2. A short list of the changes, grouped by rule.

Do not add facts or paragraphs the writer did not provide.
