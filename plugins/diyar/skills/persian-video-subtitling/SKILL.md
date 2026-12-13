---
name: persian-video-subtitling
description: Write, time, and QA Persian subtitles for video. Use when subtitling Persian speech for Aparat, YouTube, or broadcast, checking reading speed and line length, fixing RTL rendering, or converting between SRT and styled subtitle formats.
---

# Persian video subtitling

A Persian subtitle has to be readable in the time the speaker gives it, correct in Persian orthography, and stable in a right-to-left player. Most failures are not translation failures: they are lines that are too long, too fast, or encoded in a way that reverses the text. This skill covers timing, line breaking, Persian style, and the final QA pass.

## When to use

- Subtitling Persian speech for Aparat, YouTube, a website, or broadcast.
- Reviewing an existing Persian subtitle file for timing, length, or RTL problems.
- Converting SRT to a styled format, or preparing a file for upload.
- Translating subtitles into Persian and adapting them to reading speed.

Not for: dubbing, audio description, or video editing decisions outside the subtitle track.

## Hard rules

1. **Two lines maximum per subtitle event.** More lines cover the picture and split attention.
2. **42 characters per line at most.** Netflix's English guide uses 42. Persian glyphs are wider; aim for 38–42 and test on the target screen.
3. **Reading speed is a limit, not a target.** Netflix allows up to 20 characters per second for adult programs and 17 for children's programs. For Persian, 14–16 CPS is comfortable; faster is tiring.
4. **Use the checker.** Do not estimate CPS in your head. Run `scripts/cps.mjs` on every event.
5. **Minimum duration is about 5/6 of a second.** Avoid events shorter than one second; split long events that run past roughly 7 seconds.
6. **Break lines at phrase boundaries.** Break after punctuation or before conjunctions (`و، ولی، اما، که، چون`). Do not separate a noun from its ezafe complement or split a number from its unit.
7. **Preserve right-to-left rendering.** Save UTF-8, use a bidi-aware player, and never reverse text manually. Keep Latin names, URLs, and numbers as their own runs.
8. **Persian orthography applies.** ZWNJ, Persian `ی/ک`, Persian punctuation (`، ؛ ؟ « »`), and Persian digits in dialogue.
9. **Condense, do not paraphrase away meaning.** Cut filler, repetitions, and false starts. Keep names, numbers, and the register of the speech.
10. **Watch the whole video with subtitles at 1× before delivery.** A file can pass every count and still be unreadable in motion.

## Workflow

1. Transcribe or align the speech; keep timecodes.
2. Segment by sentence or clause, not by arbitrary character counts.
3. Condense each segment to fit the reading speed while preserving meaning.
4. Time each event: in with the speech, out at the end, no overlaps.
5. Break lines at phrase boundaries; keep both lines balanced.
6. Run `scripts/cps.mjs` for each event; fix over-limit events.
7. Render in the target player and check RTL, punctuation, and line breaks.
8. Run `references/qa-checklist.md` and watch the full video at 1×.

## Examples

| Wrong                                   | Right                                                           | Why                                                  |
| --------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------- |
| A single 60-character line              | Two lines of at most 42 characters, broken at a phrase boundary | The viewer cannot track a long line.                 |
| 25 CPS adult subtitle                   | Condensed to 15–18 CPS                                          | Reading speed, not screen space, is the limit.       |
| `می شود`                                | `می‌شود`                                                        | ZWNJ, not a space.                                   |
| `اما, ما ادامه دادیم;`                  | `اما، ما ادامه دادیم؛`                                          | Persian punctuation, not Latin.                      |
| Text reversed by manual direction marks | Correct UTF-8 with bidi-aware rendering                         | Manual reversal breaks mixed Latin/Persian runs.     |
| One event held for 9 seconds            | Split into two events                                           | Long holds drift out of sync and hide the next line. |

## Reference files

| File                                   | Load when                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------- |
| `references/standards.md`              | You need the timing, CPS, line-length, and format standards with sources. |
| `references/persian-subtitle-style.md` | You are writing or reviewing Persian subtitle text.                       |
| `references/qa-checklist.md`           | You are doing the final pass before delivery.                             |

## Deterministic helpers

Check reading speed and line length with the script:

```bash
node scripts/cps.mjs --seconds 3.5 --text "این یک زیرنویس آزمایشی است."
node scripts/cps.mjs --seconds 4.2 --text "خط اول\nخط دوم" --profile adult
node scripts/cps.mjs --seconds 4.2 --text "..." --profile child
node scripts/cps.mjs --self-test
```

It counts Unicode code points excluding line breaks, reports CPS with and without spaces, the recommended minimum duration, and any line over 42 characters. Exit 1 means the event is over the limit.

## Sources

- Netflix Timed Text Style Guide: General Requirements (retrieved 2026-12-13)
- Netflix English Timed Text Style Guide (retrieved 2026-12-13)
- YouTube supported subtitle and caption files (retrieved 2026-12-13)
- SubRip — Wikipedia (retrieved 2026-12-13)
- Unicode Bidirectional Algorithm, UAX #9 (retrieved 2026-12-13)
- Full ledger: `sources.md`
