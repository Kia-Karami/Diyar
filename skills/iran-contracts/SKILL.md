---
name: iran-contracts
description: Draft and review common Iranian service, work, consulting, and contracting agreements. Use when writing or checking a قرارداد, defining scope and payment clauses, spotting risky terms, or planning dispute resolution before signing.
---

# Iranian contracts for services and work

Most Iranian freelance and small-business disputes are not about bad faith;
they are about a contract that never said what "done" means, when money is
paid, or who owns the result. Iranian contract law gives parties wide freedom
(قانون مدنی, ماده ۱۰) and treats a valid contract as binding (ماده ۲۱۹), so a
clear contract is enforceable — and a vague one is expensive.

> Informational only, not legal advice. For high-value, employment, or
> real-estate matters, have a lawyer review the final text.

## When to use

- Writing a service, consulting, or project contract.
- Reviewing a contract a client sent before signing.
- Adding payment, acceptance, termination, or IP clauses.
- Deciding how a dispute will be resolved.
- Explaining a red flag to a user who is about to sign.

Not for: employment contracts (use `iran-hr-employment`), company formation
(use `iran-company-setup`), tax treatment (use `iran-invoicing-tax`).

## Hard rules

1. **Identify the parties exactly.** Legal name, شناسه ملی or کد ملی, registered
   address, and a reachable phone. A contract with a nickname or an unregistered
   brand is hard to enforce.
2. **Define the subject and deliverables.** What, how many, in what format, and
   what counts as acceptance. "Website" is not a deliverable; "a 5-page
   WordPress site with X, Y, Z, accepted in writing" is.
3. **Tie payment to milestones.** State amount, currency (Toman), due date, and
   what triggers each payment. State who pays platform fees and VAT.
4. **Put a revision limit and a change-order process in the contract.** This is
   the single most effective clause against scope creep.
5. **State the duration and the consequences of delay.** Include a delay
   damages clause (خسارت تأخیر) if the project is time-sensitive.
6. **Decide IP ownership explicitly.** Who owns the deliverables, when the
   transfer happens (usually on full payment), and whether the contractor may
   show the work in a portfolio.
7. **Include termination and dispute clauses.** Notice period, payment for work
   already done, and a named forum (داوری or دادگاه).
8. **Sign and date every page; attach annexes.** A signature page alone invites
   page substitution. Annexes (scope, price list, samples) are part of the
   contract.
9. **No blank clauses or personal guarantees.** Do not sign a template with
   blanks to "fill later". Do not guarantee someone else's debt.
10. **Use formal Persian and standard clause names.** Avoid chat language and
    vague words like «ممکن است» or «در صورت لزوم» without a standard.

## Workflow

1. Identify the deal type: خدمات, کار معین, مشاوره, or پیمانکاری.
2. Fill the clause checklist in `references/clause-checklist.md`.
3. Draft from `references/contract-template.md` for a service contract.
4. Run the red-flag review in `references/red-flags.md` on the final text.
5. Check every amount with `iran-money`; check every date with `jalali-dates`.
6. Confirm signatures, dates, annexes, and copies.
7. Keep the signed original and a scan.

## Examples

| Wrong                                                         | Right                                                                                                                                                                        | Why                                                    |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| «قرارداد بین طرفین منعقد شد. مبلغ پس از تحویل پرداخت می‌شود.» | «طرفین: [نام] با شناسهٔ ملی [شماره] و [نام] با شناسهٔ ملی [شماره]. موضوع: [خروجی مشخص]. مبلغ: [مبلغ] تومان؛ ۴۰٪ پیش‌پرداخت، ۴۰٪ پس از تحویل مرحلهٔ اول، ۲۰٪ پس از پذیرش نهایی.» | Parties, scope, and payment are enforceable details.   |
| «هر اختلافی با توافق حل می‌شود.»                              | «اختلاف ابتدا از طریق مذاکره به مدت ۳۰ روز حل می‌شود؛ در غیر این صورت به داوری [نام/مرجع] یا دادگاه عمومی حقوقی [شهر] ارجاع می‌شود.»                                         | A named forum turns a promise into a process.          |
| «مالکیت اثر بعد از پرداخت.»                                   | «مالکیت مادی و معنوی خروجی‌ها پس از پرداخت کامل مبلغ به کارفرما منتقل می‌شود. مجری حق نمایش نمونه‌کار را دارد، مگر خلاف آن توافق شود.»                                       | Ownership and portfolio rights are separate questions. |

## Reference files

| File                              | Load when                               |
| --------------------------------- | --------------------------------------- |
| `references/clause-checklist.md`  | Drafting or reviewing any contract      |
| `references/contract-template.md` | Starting a service contract in Persian  |
| `references/red-flags.md`         | Before signing, or when advising a user |
| `references/dispute.md`           | A disagreement has started              |

## Deterministic helpers

No script. Contract review is judgment. For amounts use `iran-money`, for dates
use `jalali-dates`, and for invoice/tax wording use `iran-invoicing-tax`.

## Sources

- قانون مدنی: مواد ۱۰ (freedom of contract), ۱۸۳ (definition), ۲۱۹ (binding),
  ۲۳۰ (delay damages).
- قانون آیین دادرسی مدنی: arbitration provisions.
- Full ledger: `sources.md`.
