# Invoice fields

Two invoice types share a core set of fields. A فاکتور رسمی must be issued
through the required channel and carry the legal identifiers; a فاکتور ساده is
for cases where a formal invoice is not required, but it still needs to be
recorded.

## Core fields

| Field                          | Persian                          | Notes                                             |
| ------------------------------ | -------------------------------- | ------------------------------------------------- |
| Invoice number                 | شمارهٔ فاکتور                     | Sequential, no gaps; keep the series per year     |
| Invoice date                   | تاریخ                            | Jalali date; use `jalali-dates` for conversion    |
| Seller name                    | نام فروشنده                      | Legal name, not a brand or handle                 |
| Seller national/legal ID       | شناسهٔ ملی / کد اقتصادی           | Match the registration documents exactly          |
| Seller address and postal code | نشانی و کد پستی                  | The registered address                            |
| Seller phone                   | شمارهٔ تماس                       | A reachable number                                |
| Buyer name                     | نام خریدار                       | Legal name                                        |
| Buyer national/legal ID        | شناسهٔ ملی / کد اقتصادی           | Required for the buyer's deduction                |
| Buyer address and postal code  | نشانی و کد پستی                  | For formal invoices                               |
| Line description               | شرح کالا یا خدمت                 | Specific: what, how much, for which period        |
| Goods/service code             | کد کالا یا خدمت                  | Required by the taxpayers system where applicable |
| Quantity and unit              | مقدار و واحد                     | Hours, items, months                              |
| Unit price                     | مبلغ واحد                        | Before discount and VAT                           |
| Line total                     | مبلغ کل                          | Quantity × unit price                             |
| Discount                       | تخفیف                            | State whether it applies before VAT               |
| VAT rate and amount            | نرخ و مبلغ مالیات بر ارزش افزوده | Show the rate and the computed amount             |
| Invoice total                  | جمع کل                           | Net + VAT                                         |
| Payment method                 | نحوهٔ پرداخت                      | Transfer, card, cash, cheque                      |
| Unique tax ID / tracking       | شناسهٔ یکتا / شمارهٔ پیگیری        | From the taxpayers system                         |

## Rules

1. **Never reuse an invoice number.** If an invoice is voided, keep it and
   issue a credit note; do not delete the number.
2. **Match names and IDs.** A mismatch between the invoice and the registration
   documents is the most common rejection reason.
3. **Describe services in units the tax authority can audit.** "Consulting" is
   weak; "UX audit, 12 hours, [date range]" is strong.
4. **Show VAT as a separate line.** Do not bury it in the unit price.
5. **Attach the contract or purchase order** for large projects.
6. **Keep the submission confirmation** from the taxpayers system.

## Formal vs simple

|                             | فاکتور رسمی            | فاکتور ساده                      |
| --------------------------- | ---------------------- | -------------------------------- |
| Legal identifiers           | Required               | Best practice                    |
| Taxpayers-system submission | Required when in scope | Not a substitute                 |
| Buyer can deduct            | Yes, when valid        | Usually not                      |
| Use                         | B2B, contracts, audits | Small retail or internal records |

When in doubt, issue the formal invoice. It is easier to defend.
