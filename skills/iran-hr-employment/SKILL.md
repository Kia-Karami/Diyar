---
name: iran-hr-employment
description: Hire and manage employees under Iranian labor law. Use when drafting employment contracts, calculating insurance or عیدی and سنوات, handling leave or overtime, or planning a lawful termination.
---

# Iranian employment and HR

Iranian labor relations are governed by قانون کار (۱۳۶۹) and the social
security law, with the minimum wage set each year by the Supreme Labor Council.
The common failures are informal hiring, a single "all-in" salary with no
breakdown, unpaid overtime, and a termination with no notice or settlement.
This skill gets the contract, payroll, and exit structure right and forces a
current-year check before any rate is used.

> Informational only, not legal advice. For a dismissal dispute or a large
> workforce, consult a labor lawyer.

## When to use

- Drafting or reviewing an employment contract.
- Choosing between مدت معین, غیر معین, and کار معین.
- Calculating payroll, insurance, عیدی, or سنوات.
- Planning leave, overtime, or a shift schedule.
- Planning a termination and final settlement.

Not for: contractor/freelance engagements (use `iran-contracts` or
`iran-freelancing`), tax filing mechanics (use `iran-invoicing-tax`).

## Hard rules

1. **Written contract, in Persian, before work starts.** Three copies: worker,
   employer, and the labor office where required. An oral contract is still
   evidence of employment, but it is a losing position.
2. **State the contract type.** مدت معین (fixed term), غیر معین (open-ended), or
   کار معین (specific task). The type controls notice, renewal, and termination.
3. **Trial period is limited and paid.** Commonly up to three months; longer
   only where the law allows for the role, with approval. Never an unpaid
   "test".
4. **Working time is 44 hours per week.** Overtime is voluntary, capped
   (commonly four hours per day), and paid at a premium (commonly 40%).
5. **Friday is the weekly rest day**, with exceptions for continuous operations.
6. **Annual leave is 30 days paid per year**, plus public holidays. Track it.
7. **Insurance is mandatory.** Employer and employee shares are a percentage of
   the insurance base; register the worker and pay monthly. Verify the current
   rates before calculating.
8. **عیدی is a legal entitlement.** For a full year, commonly at least two
   months' wage and at most three; pro-rated for partial years. It is not a
   gift and not optional.
9. **سنوات accrues.** One month's last wage per year of service, payable on
   termination. Track the accrual monthly.
10. **Termination needs notice and settlement.** Notice length depends on
    service; pay severance, unused leave, and owed wages. Document the reason.
11. **Minimum wage is annual.** Never quote a figure from memory; check the
    current year's Supreme Labor Council decision.
12. **Keep a personnel file.** Contract, ID, insurance records, leave, overtime,
    payslips, and disciplinary notes.

## Workflow

1. Classify the role and choose the contract type.
2. Check the current minimum wage, insurance rates, and tax brackets from
   `sources.md`.
3. Draft the contract with `references/contract-checklist.md`.
4. Register the worker with تأمین اجتماعی and open a personnel file.
5. Run monthly payroll with `references/payroll-components.md`.
6. Track leave and overtime in writing.
7. At year end, calculate عیدی and update the سنوات accrual. Use
   `scripts/entitlements.mjs` for the arithmetic.
8. On exit, follow `references/leave-and-termination.md` and settle in writing.

## Examples

| Wrong                                   | Right                                                                             | Why                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| «قرارداد شفاهی هم قبوله.»               | «قرارداد کتبی فارسی در سه نسخه، قبل از شروع کار، با ثبت در تأمین اجتماعی.»        | An oral deal leaves wages, hours, and termination undefined. |
| «اضافه‌کاری حساب نمی‌کنیم، حقوق ثابته.» | «ساعت کاری هفتگی ۴۴ ساعت است؛ ساعت اضافه با ۴۰٪ اضافه پرداخت می‌شود.»             | Unpaid overtime is a common labor claim.                     |
| «عیدی همون حقوق ماه آخره.»              | «عیدی حداقل دو ماه حقوق برای سال کامل است و برای سال ناقص به نسبت محاسبه می‌شود.» | Underpaying عیدی creates immediate liability.                |
| «سنوات را فقط اگر خودش برود می‌دهیم.»   | «سنوات هر ماه تعلق می‌گیرد و در پایان کار پرداخت می‌شود.»                         | Accrued severance is a statutory debt.                       |

## Reference files

| File                                  | Load when                               |
| ------------------------------------- | --------------------------------------- |
| `references/contract-checklist.md`    | Drafting or reviewing a contract        |
| `references/payroll-components.md`    | Running payroll or explaining a payslip |
| `references/leave-and-termination.md` | Leave, overtime, exit, or settlement    |

## Deterministic helpers

- `scripts/entitlements.mjs` — given `lastMonthlyWage` and `serviceDays`,
  computes سنوات and the minimum/maximum عیدی for the current service year,
  with stated assumptions. `--self-test` covers known vectors. Exit 2 = invalid
  input, 3 = invalid number.
- `(planned)` `diyar hr entitlements` wrapper in the CLI.

## Sources

- قانون کار جمهوری اسلامی ایران (۱۳۶۹) and amendments.
- قانون نحوه پرداخت عیدی و پاداش.
- سازمان تأمین اجتماعی: https://tamin.ir
- وزارت تعاون، کار و رفاه اجتماعی: https://molsamd.gov.ir
- Full ledger and verification queue: `sources.md`.
