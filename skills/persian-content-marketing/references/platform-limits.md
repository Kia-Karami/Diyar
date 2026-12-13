# Platform limits for Persian content

Limits change. Re-check before building a workflow that depends on an exact number.

| Platform  | Field                     | Limit                         | Confidence | Notes                                                          |
| --------- | ------------------------- | ----------------------------- | ---------- | -------------------------------------------------------------- |
| Instagram | Caption                   | 2,200 characters              | Medium     | Platform help was unreachable at build time; verify in the app |
| Instagram | Hashtags per post         | 30                            | Medium     | The cap still exists; 3–8 relevant tags perform better         |
| Instagram | Caption preview           | ~125 characters before "more" | Medium     | Use the first line as the hook; verify on the current app      |
| Telegram  | Message text              | 4,096 characters              | Medium     | Premium accounts may have a higher limit                       |
| Telegram  | Media caption             | 1,024 characters              | Medium     | Premium may allow more; confirm in the client                  |
| Telegram  | Channel post              | Same as message text          | Medium     | Formatting supports bold, italic, links, and mentions          |
| Aparat    | Video title / description | No verified published limit   | Unverified | Keep the title specific; front-load the description            |
| Aparat    | Video length / file size  | Upload-form dependent         | Unverified | Check the upload page for the current limits                   |

## Practical guidance

- **Instagram.** Write for the first 125 characters. Use line breaks every 1–3 sentences. Put hashtags at the end or in the first comment; both work. Use Persian digits and ZWNJ.
- **Telegram.** Short paragraphs beat a wall of text. One link per message. Use bold for the hook, not for whole paragraphs. In channels, the first line is the preview.
- **Aparat.** The title should say what the viewer gets, not a vague brand line. Put the key link and the description in the first two lines. Persian text in thumbnails needs a correct Persian font.
- **Cross-posting.** Do not paste an Instagram caption into Telegram unchanged; the formatting and tone differ. Rewrite the hook and trim the hashtags.

## Checking limits

Run the checker before scheduling:

```bash
node scripts/caption-check.mjs --platform instagram --text "..."
node scripts/caption-check.mjs --platform telegram_message --text "..."
node scripts/caption-check.mjs --platform telegram_caption --text "..."
```

The checker counts code points, hashtags, mentions, links, words, and lines. It exits 1 when a platform limit is exceeded.

## What is not a limit

- Emoji count: platform-dependent but generally counted as characters.
- Persian text direction: handled by the platform's bidi rendering; do not insert manual direction marks unless you have tested them.
- Link shortening: useful for Telegram but verify the preview, since Iranian audiences may not trust unknown shorteners.
