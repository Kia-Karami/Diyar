---
name: persian-writing
description: Write and review natural, correct Persian prose and UI copy. Use when producing Persian text, fixing ZWNJ/نیم‌فاصله, choosing Persian vs Arabic letters, Persian punctuation, digits, formal vs conversational register, translating English copy into Persian, or writing Persian UX strings.
---

# Persian writing

Persian looks deceptively close to English when a model "knows" it, and that is
where output breaks: two words joined by a space that needs a ZWNJ, Arabic
`ي/ك` instead of Persian `ی/ک`, Latin punctuation, mixed digit systems, or
English sentence structure wearing Persian words. This skill is a checklist for
producing and reviewing Persian prose, marketing copy, and UI strings that a
native reader would not flag.

## When to use

- Writing or editing Persian prose, docs, emails, marketing copy, or UI text.
- Translating English copy into Persian.
- Reviewing Persian output for orthography, punctuation, register, or
  translationese.
- Choosing between formal and conversational Persian.

Not for: official letters and administrative correspondence (use
`persian-official-correspondence`), Persian↔Latin names (use
`persian-transliteration`), mechanical search normalization (use
`persian-normalization`), or RTL layout and fonts (use `persian-typography`).

## Hard rules

1. **Use Persian letters, not Arabic lookalikes.** `ی` U+06CC and `ک` U+06A9.
   Replace `ي` U+064A, `ك` U+0643, and `ى` U+0649. Arabic forms break search,
   sorting, and look wrong to readers.
2. **Use ZWNJ (U+200C), not a space, inside a word.** Never use a normal space
   where letters should stay visually separate but grammatically joined.
   - `می` / `نمی` + verb: می‌روم، نمی‌دانم
   - noun + `ها` / `های`: کتاب‌ها، خانه‌های
   - adjective + `تر` / `ترین`: زیباتر، مهم‌ترین. One-syllable adjectives
     normally join solid: بزرگ‌تر is common, but `بزرگتر` also appears; pick one
     convention and keep it consistent.
   - indefinite `ی` after `ه` or `ا`: خانه‌ای، ایده‌ای
   - compounds that would misread if joined: بهره‌وری
3. **Never put a space or a hyphen where ZWNJ belongs.** `می روم`, `کتاب ها`,
   and `خانه ای` are wrong. A hyphen is a different mark with a different job.
4. **Do not insert ZWNJ between ordinary words.** It is not a narrow space. Full
   words are separated by a normal space.
5. **Use Persian punctuation.** `،` U+060C for comma, `؛` U+061B for semicolon,
   `؟` U+061F for question mark, `«»` U+00AB/00BB for quotes, `…` for ellipsis.
   No space before a punctuation mark; one space after it.
6. **Pick one digit system per context.** Persian digits `۰۱۲۳۴۵۶۷۸۹`
   (U+06F0–U+06F9) for Persian prose and UI. Latin digits for code, URLs,
   emails, versions, and identifiers. Do not mix them in one phrase.
7. **Lock the register.** Choose formal (`شما`, full verb endings) or
   conversational (`تو` / colloquial forms) before drafting and do not drift.
   UI default is polite `شما` with imperative or neutral verbs. Avoid
   `می‌باشد` outside administrative text; prefer `است`.
8. **Write Persian order, not English order.** Persian is SOV: the verb usually
   lands near the end. Do not map English word order one-to-one.
9. **Cut translationese.** Watch for `این است که`, `به عنوان یک`, `در واقع`,
   `لذت ببرید`, `انجام دهید` used as a generic verb, and long noun stacks.
   Rewrite with a concrete Persian verb.
10. **Keep established loanwords.** فایل، لینک، دانلود، آپلود، سرور، ایمیل.
    Do not replace a word users actually use with an unfamiliar Academy coinage.
    If a term is genuinely new, give the English in parentheses on first use.
11. **Honorifics are optional and specific.** `آقای` / `خانم` + family name;
    `جناب آقای` / `سرکار خانم` in formal writing. Do not invent a title or
    assume gender from a name.
12. **UI copy is short and actionable.** Buttons start with the action
    (`ذخیره`، `ادامه`، `ثبت سفارش`). Errors say what failed and what to do
    next. Empty states say what to do. Persian strings run roughly 20–30%
    longer than the English source, so leave room.

## Workflow

1. Identify the reader, medium, and register. Write them down before drafting.
2. Draft in Persian, not by transliterating an English sentence.
3. Fix letters and ZWNJ against the rules above. Read each suspect word twice.
4. Fix punctuation and digits. Check that no phrase mixes Persian and Latin
   digits.
5. Read the text aloud. Where it sounds like a translation, rewrite the verb
   phrase.
6. For UI, run the `references/ui-copy.md` checklist: action, length, error,
   empty state, confirmation.
7. Verify against this list before returning the text.

## Examples

| Wrong                   | Right                                              | Why                                        |
| ----------------------- | -------------------------------------------------- | ------------------------------------------ |
| می روم بازار            | می‌روم بازار                                       | ZWNJ, not a space                          |
| کتاب ها و دفتر ها       | کتاب‌ها و دفترها                                   | plural `ها` takes ZWNJ                     |
| خانه ای زیبا            | خانه‌ای زیبا                                       | indefinite `ی` takes ZWNJ                  |
| او يک كتاب خريد         | او یک کتاب خرید                                    | Persian `ی/ک`, not Arabic `ي/ك`            |
| علي رضا                 | علی‌رضا                                            | Persian letters, ZWNJ in the compound name |
| لطفا دکمه را فشار دهید. | دکمه را بزنید.                                     | UI verb-first, no filler                   |
| خطا رخ داد.             | ذخیره نشد. اتصال را بررسی کنید و دوباره تلاش کنید. | say what failed and what to do             |
| این است که ما باید ...  | باید ...                                           | cut the English calque                     |
| قیمت: 250,000 تومان     | قیمت: ۲۵۰٬۰۰۰ تومان                                | Persian digits and thousands separator     |

## Reference files

| File                        | Load when                                                    |
| --------------------------- | ------------------------------------------------------------ |
| `references/zwnj.md`        | Any word may need ZWNJ; plural, affix, or compound questions |
| `references/punctuation.md` | Commas, quotes, question marks, numbers, ranges              |
| `references/register.md`    | Choosing formal vs conversational; removing translationese   |
| `references/ui-copy.md`     | Buttons, errors, empty states, confirmations, labels         |

## Deterministic helpers

Prose judgment has no script. For mechanical search copies (not display text),
the `persian-normalization` skill's `normalize.mjs` can unify letters and digits.
Never run it on the text you show the user.

Planned: `@diyar/core` functions for ZWNJ-aware validation and Persian digit
conversion (planned). Until then, use this checklist manually.

## Sources

- W3C, _Arabic & Persian Layout Requirements_ — https://www.w3.org/TR/alreq/
  (retrieved 2026-12-13)
- CLDR, Persian (`fa`) number formats —
  https://github.com/unicode-org/cldr-json (retrieved 2026-12-13)
- ویکی‌پدیا فارسی، _نیم‌فاصله_ — https://fa.wikipedia.org/wiki/نیم‌فاصله
  (retrieved 2026-12-13)
- Full ledger and confidence labels: `sources.md`
