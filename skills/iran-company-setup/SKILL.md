---
name: iran-company-setup
description: Register and maintain a company in Iran. Use when choosing a company type, preparing شرکتنامه and اساسنامه, registering through the companies system, or handling post-registration tax, insurance, and filing obligations.
---

# Registering a company in Iran

Registration is a sequence, not a single form: choose the type, reserve the
name, draft the شرکتنامه and اساسنامه, deposit capital, register, publish in the
Official Gazette, then obtain the tax and insurance identifiers. Most delays
come from a name that is rejected, a شرکتنامه that contradicts the اساسنامه, or
capital that was never deposited.

> Informational only, not legal or tax advice. Fees, capital rules, and portal
> procedures change. Confirm each step with the registration office or a
> lawyer/accountant before paying.

## When to use

- Choosing between مسئولیت محدود, سهامی خاص, and other company types.
- Preparing registration documents.
- Explaining the steps, documents, costs, and timeline.
- Handling post-registration obligations.
- Registering a change (address, board, capital, activity).

Not for: tax filing mechanics (use `iran-invoicing-tax`), employment
(use `iran-hr-employment`), contract drafting (use `iran-contracts`).

## Hard rules

1. **Choose the type by liability and funding, not by habit.** A سهامی خاص with
   one real founder plus two nominees creates governance work; a مسئولیت محدود
   is simpler but cannot raise public capital.
2. **Match the name, subject, and اساسنامه.** A mismatch is a rejection.
3. **Deposit capital according to the law before registration** and keep the
   bank certificate. Do not register with a promise to deposit later.
4. **Use the registered address.** A virtual or residential address may be
   rejected depending on the activity; verify.
5. **Register with the companies system, not a middleman's personal account.**
   Keep the tracking number and the submitted documents.
6. **Publish in the Official Gazette (روزنامه رسمی).** Registration is not
   complete in practice until the notice is published; keep the copy.
7. **Obtain the tax identifiers after registration.** شناسه ملی comes from the
   registration authority; کد اقتصادی/شماره اقتصادی from the tax administration.
   They are not the same number.
8. **Register for VAT and the taxpayers system if in scope.** Separate decision,
   separate threshold.
9. **Register employees with تأمین اجتماعی before or at hire.** Late
   registration creates retroactive liability.
10. **Keep statutory books and assembly minutes.** Annual returns and changes
    depend on them.

## Workflow

1. Pick the company type with `references/company-types.md`.
2. Reserve a name; prepare two or three alternatives.
3. Draft شرکتنامه and اساسنامه.
4. Deposit capital and obtain the bank certificate.
5. Submit to the companies registration system; pay fees.
6. Publish in the Official Gazette.
7. Obtain شناسه ملی and کد اقتصادی.
8. Register for VAT / taxpayers system if required.
9. Register with تأمین اجتماعی when hiring.
10. Open a business bank account and set the annual compliance calendar from
    `references/post-registration.md`.

## Examples

| Wrong                         | Right                                                                                                                                      | Why                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| «یه شرکت ثبت کن، فرقی نداره.» | «اگر سرمایه‌گذار خارج از خانواده نمی‌آید و مسئولیت محدود کافی است، مسئولیت محدود ساده‌تر است. اگر سهام و هیئت‌مدیره می‌خواهید، سهامی خاص.» | Type drives liability, governance, and cost.                       |
| «شناسه ملی همون کد اقتصاده.»  | «شناسه ملی از ثبت شرکت می‌آید؛ کد اقتصادی/شماره اقتصادی را سازمان امور مالیاتی می‌دهد. هر دو را جدا بگیرید.»                               | Using one where the other is required blocks invoices and filings. |
| «اساسنامه رو بعداً می‌نویسیم.» | «شرکتنامه و اساسنامه باید قبل از ثبت آماده و سازگار باشند.»                                                                                | Contradictions cause rejection and later amendments.               |

## Reference files

| File                               | Load when                         |
| ---------------------------------- | --------------------------------- |
| `references/company-types.md`      | Choosing the legal form           |
| `references/registration-steps.md` | Preparing and submitting the file |
| `references/post-registration.md`  | Building the compliance calendar  |

## Deterministic helpers

No script. Use `iran-money` for capital and fee amounts and `jalali-dates` for
the filing calendar. Mark every fee and timeline as "verify current".

## Sources

- سازمان ثبت اسناد و املاک: https://sabt.mporg.ir
- سازمان امور مالیاتی: https://intamedia.ir
- روزنامه رسمی: https://rrk.ir
- Full ledger: `sources.md`.
