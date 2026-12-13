---
name: persian-official-correspondence
description: Write Persian business letters and administrative emails with the correct structure, rank-aware address, tone, and closing. Use when drafting a نامه اداری, a formal request or complaint, a follow-up to an organization, or a professional Persian email.
---

# Persian official correspondence

A Persian administrative letter is a form, not just polite prose. It has a
header with date, number, and attachment status; a body that states one request;
and a footer with the sender's name, title, signature, and copies. Rank changes
the verb used to address the reader. This skill produces letters and emails that
an Iranian office will accept without reformatting.

## When to use

- Drafting a `نامه اداری` to a company, university, or government office.
- Writing a formal request, complaint, follow-up, or introduction.
- Writing a professional Persian email with a formal register.
- Reviewing an existing letter for structure, tone, or missing fields.

Not for: legal advice, contract drafting (use `iran-contracts`), casual email,
or internal chat messages.

This skill is informational. It is not legal advice. For legal effect, have the
text reviewed by a qualified Iranian lawyer.

## Hard rules

1. **Header fields are mandatory.** `تاریخ` (Jalali), `شماره`, and `پیوست`
   (`دارد` / `ندارد`). If a value is unknown, use a bracketed placeholder such
   as `[شماره نامه]`; never invent one.
2. **Address by rank, not by guess.**
   - To a higher rank: `به استحضار می‌رساند`
   - To a peer: `به آگاهی می‌رساند`
   - To a lower rank: `به اطلاع می‌رساند`
     Using the wrong verb is a visible protocol error.
3. **One letter, one ask.** State the request in the first two paragraphs. Put
   background after it or in an attachment.
4. **Reference prior correspondence exactly.** `پیرو نامه شماره ۱۲۳ مورخ
۱۴۰۴/۰۹/۰۱` — if the number or date is unknown, leave a placeholder.
5. **Facts before adjectives.** Give dates, amounts, names, and reference
   numbers. Cut flattery that carries no information.
6. **Complaints stay neutral.** Describe what happened, when, the impact, the
   remedy requested, and a reasonable deadline. Do not accuse or threaten.
7. **Say what is attached.** `پیوست: تصویر قرارداد (۲ برگ)` and set
   `پیوست: دارد`. If nothing is attached, write `ندارد`.
8. **Footer is complete.** Sender name, organizational title, signature, date.
   Add `رونوشت` for anyone who must be kept informed.
9. **Formal register throughout.** No colloquial contractions, no `تو`, no
   emoji, no English punctuation.
10. **Do not invent a tracking number, legal citation, title, or deadline.**
    Placeholders and a question to the user are always better.
11. **Minimize personal data.** Include only what the request needs. Do not put
    national ID numbers, card numbers, or addresses in a letter unless the
    recipient requires them.

## Workflow

1. Identify the sender, the recipient's rank, the purpose, the desired outcome,
   and any deadline.
2. Choose a template: request, complaint, follow-up, or introduction
   (`references/templates.md`).
3. Fill the header: date, number, attachment status.
4. Write the body in four moves: context (one short paragraph), request, facts
   or evidence, requested action and deadline. Close with one line of thanks.
5. Fill the footer: name, title, signature line, copies.
6. Check names, titles, dates, and reference numbers against the source. Replace
   anything unverified with a placeholder.
7. For email, shorten the body and use a specific subject line
   (`references/email.md`).

## Example

A compact request letter. Bracketed values are placeholders.

```text
[سربرگ سازمان]

تاریخ: ۱۴۰۴/۰۹/۲۲
شماره: [شماره نامه]
پیوست: دارد

جناب آقای [نام و نام خانوادگی]
مدیر محترم [واحد]

با سلام و احترام،

به استحضار می‌رساند این واحد در تاریخ ۱۴۰۴/۰۹/۰۱ درخواست تمدید قرارداد شماره
[شماره قرارداد] را ارسال کرده است. تا این تاریخ پاسخی دریافت نشده و توقف
خدمات، روند [نام فرایند] را متوقف می‌کند.

خواهشمند است دستور فرمایید وضعیت درخواست بررسی و نتیجه تا تاریخ ۱۴۰۴/۰۹/۳۰
به این واحد اعلام شود. تصویر درخواست پیشین پیوست است.

پیشاپیش از توجه شما سپاسگزارم.

ارادتمند،
[نام و نام خانوادگی]
[سمت]
[امضا]

رونوشت: [واحد مربوطه]
```

## Common mistakes

| Wrong                                  | Right                                             | Why                                |
| -------------------------------------- | ------------------------------------------------- | ---------------------------------- |
| Dear Sir, hello                        | با سلام و احترام،                                 | Persian formal opening             |
| به اطلاع می‌رساند to a director        | به استحضار می‌رساند                               | Rank mismatch                      |
| Please do something soon               | خواهشمند است نتیجه را تا ۱۴۰۴/۰۹/۳۰ اعلام فرمایید | No concrete deadline               |
| A three-page background before the ask | Request first, background after                   | Reader cannot find the ask         |
| Missing date/number/attachment         | Fill all three header fields                      | The letter is not registerable     |
| Invented reference number              | [شماره نامه]                                      | False records are worse than a gap |

## Reference files

| File                           | Load when                                          |
| ------------------------------ | -------------------------------------------------- |
| `references/letter-anatomy.md` | Building or auditing the full structure            |
| `references/phrases.md`        | Choosing openings, transitions, requests, closings |
| `references/templates.md`      | Request, complaint, follow-up, introduction        |
| `references/email.md`          | Sending the same content as a professional email   |

## Deterministic helpers

- Dates must be Jalali and consistent. Use the `jalali-dates` skill for
  conversion and formatting; never compute a Jalali date in-head.
- Planned: `@diyar/core` Jalali formatting (planned).

## Sources

- ویکی‌پدیا فارسی، _نامه اداری_ — https://fa.wikipedia.org/wiki/نامه_اداری
  (retrieved 2026-12-13)
- Full ledger and confidence labels: `sources.md`
