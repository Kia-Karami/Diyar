# Subtitle standards

## Reading speed and line length

| Guideline                         | Value                                 | Source                                          | Confidence |
| --------------------------------- | ------------------------------------- | ----------------------------------------------- | ---------- |
| Characters per line               | 42 maximum                            | Netflix English Timed Text Style Guide          | High       |
| Lines per event                   | 2 maximum                             | Netflix General Requirements                    | High       |
| Adult reading speed               | Up to 20 characters per second        | Netflix English guide                           | High       |
| Children's reading speed          | Up to 17 characters per second        | Netflix English guide                           | High       |
| Minimum event duration            | 5/6 second (e.g. 20 frames at 24 fps) | Netflix General Requirements                    | High       |
| Comfortable Persian reading speed | 14–16 CPS                             | Practitioner guidance, not a published standard | Low        |
| Persian line length               | 38–42 characters                      | Practitioner guidance; Persian glyphs are wider | Low        |

Netflix's numbers come from its English style guide. They are a defensible default for Persian, but a Persian viewer reads a different script and a different average word length. Treat 14–16 CPS as the working target and 20 CPS as the hard ceiling for adult content.

## Timing

- The subtitle appears when the speech starts and disappears when it ends.
- Do not leave a subtitle on screen through a long pause; split or clear it.
- Avoid overlaps. Two events on screen at once confuse the viewer.
- Respect shot changes: do not carry a subtitle across a cut if it can be avoided.
- Keep events between roughly 1 and 7 seconds. Split longer ones at a phrase boundary.

## File formats

| Format    | Extension       | Use                                               | Notes                                                    |
| --------- | --------------- | ------------------------------------------------- | -------------------------------------------------------- |
| SubRip    | `.srt`          | The default for YouTube, Aparat, and most players | Plain UTF-8; no styling; sequence number, timecode, text |
| SubViewer | `.sbv` / `.sub` | YouTube basic upload                              | Plain UTF-8; timing differs from SRT                     |
| WebVTT    | `.vtt`          | Web players and YouTube advanced upload           | Styling and positioning; CSS not fully standardized      |
| TTML      | `.ttml`         | Broadcasting and advanced YouTube                 | SMPTE-TT extensions; complex                             |
| ASS / SSA | `.ass` / `.ssa` | Local players such as VLC and mpv                 | Styling, positioning, fonts; not a YouTube basic format  |

Always save as UTF-8. If the target player shows mojibake, the encoding is wrong, not the text.

## SRT anatomy

```
1
00:00:01,000 --> 00:00:04,200
این یک زیرنویس آزمایشی است.

2
00:00:04,400 --> 00:00:07,000
و این خط دوم است.
```

- Sequence numbers increase by one.
- Timecodes use `HH:MM:SS,mmm`.
- A blank line separates events.
- Do not add HTML styling to SRT unless the platform documents support for it. YouTube ignores most SRT markup.

## Platform notes

- **YouTube** supports SubRip (`.srt`), SubViewer (`.sbv` / `.sub`), MPsub, LRC, and advanced formats such as WebVTT and TTML. Basic SRT must be plain UTF-8 and carries no styling.
- **Aparat** subtitle support and limits are defined by its upload form and were not verified here. Export SRT as UTF-8 as the safe default.
- **Broadcast** has its own delivery specs; follow the broadcaster's file format and timing requirements over these defaults.

## What the standards do not cover

- Persian-specific line breaking. See `persian-subtitle-style.md`.
- Font choice and size. Those belong to the player or the broadcaster.
- Translation quality. The checker counts characters; it does not judge meaning.
