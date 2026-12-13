# Register and translationese

Persian has no single "neutral" voice. A sentence that is correct in a formal
letter can sound stiff in an app, and colloquial forms that are natural in a
chat message are wrong in documentation. Choose the register first, then keep it
for the whole piece.

## Choose the register

| Register       | Reader                 | Pronouns           | Verb style                                   | Typical use             |
| -------------- | ---------------------- | ------------------ | -------------------------------------------- | ----------------------- |
| Administrative | Organization, official | شما / third person | Full endings, `می‌باشد`, `خواهشمند است`      | Letters, notices, terms |
| Formal written | General public, docs   | شما                | Full endings, no contractions                | Articles, help, legal   |
| Polite UI      | Product user           | شما                | Imperative or neutral: `ذخیره کنید`, `ذخیره` | Apps, websites          |
| Conversational | Friend, community      | تو / شما           | Colloquial: `می‌ری`, `می‌خوای`               | Chat, social posts      |
| Marketing      | Customer               | شما                | Direct, active, short                        | Ads, landing pages      |

Rules:

- Never mix `تو` and `شما` in one text unless quoting different speakers.
- Do not mix colloquial contractions (`می‌خوام`, `نمی‌تونم`) with formal verbs
  (`می‌باشد`) in the same paragraph.
- UI copy uses `شما` and either an imperative (`ذخیره کنید`) or a bare action
  label (`ذخیره`). Pick one pattern per product.
- Marketing may be warm but should not become slang unless the brand is
  explicitly informal.

## Translationese patterns

Machine-written Persian often keeps English syntax. Rewrite the verb phrase.

| English-shaped Persian          | Natural Persian              | Why                         |
| ------------------------------- | ---------------------------- | --------------------------- |
| این است که ما باید ...          | باید ...                     | `این است که` is a calque    |
| به عنوان یک کاربر می‌توانید ... | به عنوان کاربر می‌توانید ... | drop the redundant `یک`     |
| در واقع، این ویژگی ...          | این ویژگی ...                | `در واقع` is usually filler |
| ما این سرویس را ارائه می‌دهیم   | این سرویس را ارائه می‌کنیم   | active, shorter             |
| می‌توانید از دکمه استفاده کنید  | دکمه را بزنید                | concrete verb               |
| این کار انجام می‌شود            | این کار را انجام می‌دهیم     | avoid the passive           |
| توسط تیم پشتیبانی بررسی می‌شود  | تیم پشتیبانی بررسی می‌کند    | active agent                |
| لذت ببرید از ...                | از ... لذت ببرید             | Persian order               |
| برای این که بتوانید ...         | برای ...                     | cut the scaffold            |
| هر گونه سوالی دارید، بپرسید     | اگر سوالی دارید، بپرسید      | `هر گونه` is a calque       |

## Sentence shape

- Persian is subject–object–verb. Put the verb near the end of the clause:
  `فردا با قطار به تهران می‌روم.`
- Time and place usually precede the object: `دیروز در دفتر با مدیر جلسه
داشتم.`
- Split sentences that stack three or more nouns. Persian tolerates long
  sentences in literature but UI and help text do not.
- Prefer a concrete verb to a noun + `انجام دادن`: `بررسی کنید` over `بررسی
انجام دهید`.
- Use `را` for a definite direct object; do not drop it to mirror English.
- Use `که` for relative clauses, but do not chain more than two.

## Tone

- Politeness in Persian is carried by verbs and forms of address, not by
  stacking adjectives. One `لطفاً` or `خواهشمند است` per request is enough.
- Avoid `شما باید` in UI. Use the imperative or a neutral label.
- Errors should be calm and specific: what happened, why if known, what to do.
- Do not blame the user. `ورودی نامعتبر است` becomes `شمارهٔ کارت را کامل وارد
کنید.`

## Checklist

1. Is the register named and consistent?
2. Is the pronoun consistent (`تو` or `شما`)?
3. Does any sentence follow English word order?
4. Is there a noun + `انجام دادن` where a verb would be shorter?
5. Is the passive hiding the actor?
6. Would a native speaker say the sentence aloud without pausing?

## Sources

- Editorial guidance in this file is judgment-based, informed by common Persian
  writing practice; it is not a quoted standard.
- W3C, _Arabic & Persian Layout Requirements_ —
  https://www.w3.org/TR/alreq/ (retrieved 2026-12-13)
