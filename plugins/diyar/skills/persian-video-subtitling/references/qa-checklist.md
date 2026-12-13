# Persian subtitle QA checklist

Run this on the exported file in the target player, not only in the subtitle editor.

## Meaning

- [ ] No line changes the meaning of the speech.
- [ ] Negations are present and in the right place.
- [ ] Numbers, dates, and units match the audio.
- [ ] Names and terms are spelled consistently across the file.
- [ ] Register matches the speaker; no accidental formalization or slang.
- [ ] Idioms are translated as meaning, not word for word.
- [ ] Nothing important is dropped to meet the CPS limit.

## Timing

- [ ] Each event starts when the speech starts.
- [ ] Each event ends when the speech ends; no trailing text through silence.
- [ ] No overlapping events.
- [ ] No event shorter than about one second.
- [ ] Long events are split at phrase boundaries.
- [ ] Subtitles respect shot changes where possible.
- [ ] The last event does not outlive the video.

## Reading speed and lines

- [ ] Every event passes `scripts/cps.mjs`.
- [ ] Adult events are at or below 20 CPS; the working target is 14–16.
- [ ] Children's events are at or below 17 CPS.
- [ ] No line exceeds 42 characters.
- [ ] No event has more than two lines.
- [ ] Lines are balanced, not 38/4.
- [ ] Breaks fall at punctuation or before conjunctions.

## Persian orthography

- [ ] ZWNJ is present and correct.
- [ ] Persian `ی/ک` throughout; no Arabic `ي/ك`.
- [ ] Persian punctuation; no Latin comma, semicolon, or question mark.
- [ ] Persian digits in dialogue; Latin digits only for codes, URLs, or brands.
- [ ] No Arabic-Indic digits.
- [ ] Quotation marks are `« »`.
- [ ] No stray spaces before punctuation.

## Rendering

- [ ] File is UTF-8.
- [ ] RTL text displays in the correct order.
- [ ] Mixed Latin/Persian runs display in the correct order.
- [ ] Numbers next to Persian text do not jump.
- [ ] No mojibake, boxes, or missing glyphs.
- [ ] Font and size are readable on the target screen and at the target resolution.
- [ ] Subtitle background or outline is legible over bright and dark scenes.

## File format

- [ ] Sequence numbers are consecutive.
- [ ] Timecodes are valid and ordered.
- [ ] Blank line between events.
- [ ] No unsupported styling markup.
- [ ] Encoding declared or saved as UTF-8 without an unexpected BOM.
- [ ] The file opens in the target platform without conversion errors.

## Final pass

- [ ] Watched the full video at 1× with subtitles on.
- [ ] Watched on a phone-sized screen.
- [ ] A native Persian reader reviewed the file.
- [ ] File name and version are clear.
