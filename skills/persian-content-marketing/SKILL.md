---
name: persian-content-marketing
description: Write and plan Persian social content for Instagram, Telegram, and Aparat. Use when drafting Persian captions, hooks, hashtags, or content calendars around Iranian holidays, adapting a campaign for Iranian audiences, or checking caption length and hashtag counts.
---

# Persian content marketing

Persian social copy fails in predictable ways: it reads like a translation, it buries the point, it uses Arabic letters instead of Persian ones, it ignores the occasion, or it discloses nothing while selling. This skill covers the writing, the platform limits, the Iranian calendar, and the disclosure rules that keep a campaign honest.

## When to use

- Instagram, Telegram, or Aparat captions, hooks, hashtags, and content calendars.
- Adapting a campaign or product launch for an Iranian audience.
- Reviewing Persian social copy before it is scheduled.
- Planning around Nowruz, Yalda, Ramadan, Muharram, or other occasions.

Not for: visual design of the post (see `persian-graphic-design`), paid-media buying, or legal review of advertising claims.

## Hard rules

1. **Audience and register first.** Conversational Instagram copy and a formal Telegram business channel are different voices. Pick one and keep it consistent across the post.
2. **One post, one goal, one call to action.** If everything is the CTA, nothing is.
3. **Front-load the hook.** Put the concrete benefit, tension, or surprise in the first line. Instagram truncates the caption behind "more" after roughly 125 characters; verify on the current app.
4. **Respect platform limits.** Instagram: up to 2,200 characters per caption and 30 hashtags. Telegram: 4,096 characters per message and 1,024 per media caption. Premium accounts may have higher limits. Aparat has no verified published character limit; keep the title specific and the description front-loaded.
5. **Persian orthography is not optional.** ZWNJ, Persian `ی/ک`, Persian digits, and Persian punctuation (`، ؛ ؟ « »`). Machine translation is a draft, never a final.
6. **Hashtags earn their place.** Use 3–8 relevant tags: broad category, niche topic, local audience. Thirty stuffed tags look spammy and dilute relevance.
7. **Plan around the Iranian calendar.** Nowruz, Sizdah Bedar, Yalda, Chaharshanbe Suri, Ramadan, Muharram, and Ashura change both the opportunity and the appropriate tone.
8. **Disclose paid content.** Label advertising (`#تبلیغ` or "همکاری تبلیغاتی") and use the platform's branded-content tools where available. Never disguise an ad as organic.
9. **Make only claims you can support.** Health, financial, and "best in Iran" claims need evidence and may fall under Iranian advertising rules.
10. **Caption and visual are one unit.** Persian text inside the image must follow `persian-graphic-design`; a perfect caption under a mirrored image is still wrong.

## Workflow

1. Define the audience, the occasion, the platform, and the single goal (reach, saves, clicks, orders).
2. Choose the format: single image, carousel, Reel, Telegram text post, Aparat video.
3. Write three hooks before choosing one.
4. Draft the body: context, concrete value, proof or example, then one CTA.
5. Add hashtags and mentions; keep links and usernames correct.
6. Run `scripts/caption-check.mjs` for the platform; fix any over-limit caption or hashtag count.
7. Brief the visual with the Persian text supplied as editable text, not only baked into an image.
8. Add the disclosure if the post is paid or sponsored.
9. Schedule, publish, and review the chosen metric after 7 days.

## Examples

| Wrong                                       | Right                                          | Why                                                       |
| ------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------- |
| `سلام دوستان، ما یک محصول جدید داریم که...` | `سه ماه وقتت را نجات می‌دهد: ...`              | The hook states a benefit instead of clearing its throat. |
| `می خواهم`                                  | `می‌خواهم`                                     | ZWNJ, not a space.                                        |
| 30 hashtags on every post                   | 5 relevant tags, mixed broad/niche/local       | Stuffed tags look spammy and reduce relevance.            |
| Sponsored post with no label                | `#تبلیغ` at the top or bottom                  | Audiences and regulators should know it is paid.          |
| Discount campaign published on Ashura       | Pause the campaign or acknowledge the occasion | Promotional tone is wrong during mourning.                |
| `بهترین قیمت ایران` with no evidence        | `قیمت X تومان، ارسال رایگان تا جمعه`           | A concrete, checkable offer beats an empty superlative.   |

## Reference files

| File                                  | Load when                                                     |
| ------------------------------------- | ------------------------------------------------------------- |
| `references/platform-limits.md`       | Choosing a caption length, hashtag count, or platform format. |
| `references/iran-content-calendar.md` | Planning around Iranian holidays and occasions.               |
| `references/caption-templates.md`     | Drafting hooks, body copy, CTAs, and Telegram formatting.     |

## Deterministic helpers

Count characters and hashtags with the checker instead of guessing:

```bash
node scripts/caption-check.mjs --platform instagram --text "..."
node scripts/caption-check.mjs --platform telegram_message --text "..."
echo "..." | node scripts/caption-check.mjs --platform telegram_caption
node scripts/caption-check.mjs --self-test
```

It counts Unicode code points (not UTF-16 units), hashtags, mentions, links, words, and lines, and exits 1 when a limit is exceeded.

## Sources

- Telegram message and caption limits — TG Limits (retrieved 2026-12-13; secondary source)
- Public holidays in Iran — Wikipedia (retrieved 2026-12-13)
- Nowruz — Wikipedia (retrieved 2026-12-13)
- Yalda Night — Wikipedia (retrieved 2026-12-13)
- Instagram Help Center — unreachable at build time; limits marked medium confidence
- Full ledger: `sources.md`
