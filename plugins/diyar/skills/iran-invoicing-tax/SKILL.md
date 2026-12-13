---
name: iran-invoicing-tax
description: Invoice and report tax correctly as an Iranian freelancer or small business. Use when issuing فاکتور رسمی or ساده, working with سامانه مودیان, calculating VAT, filing returns, or deciding what records to keep.
---

# Iranian invoicing and tax

Iranian tax runs on three layers: the annual income tax return, value added tax
(VAT / مالیات بر ارزش افزوده), and the e-invoicing system (سامانه مودیان) created
by the 1398 law on store terminals and the taxpayers system. Rates, thresholds,
and deadlines are set or changed by annual budget laws and directives, so the
skill's job is to get the _structure_ right and force a current-source check
before any number is used.

> Informational only, not professional tax advice. For complex cases, a
> certified accountant (حسابدار رسمی) is cheaper than a penalty.

## When to use

- Issuing a فاکتور رسمی or فاکتور ساده and deciding the required fields.
- Adding or extracting VAT on a price.
- Registering for VAT or the taxpayers system.
- Filing an annual income tax return or a VAT return.
- Deciding what records to keep and for how long.
- Explaining why a client's request for a "no-invoice" deal is risky.

Not for: legal drafting (use `iran-contracts`), price presentation
(use `iran-money`).

## Hard rules

1. **Never quote a tax rate from memory.** The VAT rate is set in the annual
   budget law; recent years have been around 10%. State the rate only after
   checking the current year's law, and say which year it applies to.
2. **Show net and VAT separately on B2B invoices.** A single VAT-inclusive
   number hides the tax and creates disputes.
3. **Use the exact legal identifiers.** Seller and buyer need the right
   شناسه ملی, کد اقتصادی, and (for the taxpayers system) the unique tax memory
   ID. A wrong digit can invalidate the invoice.
4. **Issue the invoice when the transaction happens, not months later.**
   Back-dated invoices are a common audit finding.
5. **Submit to سامانه مودیان through approved software.** Do not fake the
   confirmation or borrow another taxpayer's کارپوشه.
6. **File by the statutory deadline.** Individuals (مشاغل): end of خرداد.
   Legal entities: four months after the fiscal year ends (end of تیر for a
   calendar year). VAT and payroll have shorter cycles. Verify each year.
7. **Keep records.** Invoices, bank statements, contracts, payroll, and
   insurance receipts — commonly five years, some documents longer. Verify the
   current retention rule.
8. **Separate business and personal money.** One business bank account makes
   reconciliation and audit defence possible.
9. **Do not "not issue" an invoice to reduce VAT.** It shifts risk to you and
   blocks the buyer's deduction.
10. **Reserve tax quarterly.** Do not discover the bill at year end.
    `scripts/vat.mjs` handles the VAT split; the income tax reserve is a
    planning estimate, not a filing.

## Workflow

1. Classify the taxpayer: natural person / legal entity, VAT-registered or not,
   subject to the taxpayers system or not.
2. Confirm the current VAT rate, thresholds, and deadlines from the official
   portals listed in `sources.md`.
3. Collect both parties' legal identifiers and addresses.
4. Build the invoice with `references/invoice-fields.md`.
5. Add or split VAT with `scripts/vat.mjs`.
6. Issue through the mandated channel; keep the confirmation.
7. Record the transaction and reconcile with the bank.
8. File VAT returns and the annual income tax return on schedule.
9. Archive the file with `references/record-keeping.md`.

## Examples

| Wrong                                            | Right                                                                                                                          | Why                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| «هزینهٔ پروژه ۱۱ میلیون تومان، مالیات هم داخلشه.» | «مبلغ خدمت ۱۰٬۰۰۰٬۰۰۰ تومان + ۱٬۰۰۰٬۰۰۰ تومان مالیات بر ارزش افزوده (۱۰٪) = ۱۱٬۰۰۰٬۰۰۰ تومان.»                                 | The client can see the tax and the rate.                         |
| «فاکتور رسمی لازم نیست، یه رسید کافیه.»          | «اگر خریدار فاکتور رسمی می‌خواهد یا تکلیف سامانه مودیان شامل شما می‌شود، فاکتور رسمی صادر کنید. رسید ساده جای آن را نمی‌گیرد.» | A receipt does not satisfy e-invoicing or the buyer's deduction. |
| «مالیات را سال بعد حساب می‌کنم.»                 | «هر فصل بخشی از درآمد را برای مالیات کنار بگذارید و اظهارنامه را تا مهلت قانونی ثبت کنید.»                                     | Year-end surprises cause penalties and cash-flow shocks.         |

## Reference files

| File                           | Load when                              |
| ------------------------------ | -------------------------------------- |
| `references/invoice-fields.md` | Building or checking an invoice        |
| `references/moadian.md`        | Registering for or using سامانه مودیان |
| `references/deadlines.md`      | Planning filings and payments          |
| `references/record-keeping.md` | Setting up or auditing records         |

## Deterministic helpers

- `scripts/vat.mjs` — `add` a VAT rate to a net amount, or `split` VAT out of a
  gross amount. JSON in, JSON out, rounded to Toman. `--self-test` covers
  known vectors. Exit 2 = invalid input, 3 = invalid number.
- `(planned)` `diyar tax vat` wrapper in the CLI; until then use the script.

## Sources

- Official tax portal: https://intamedia.ir
- Taxpayers system: https://moadian.tax.gov.ir
- Full ledger and verification queue: `sources.md`
