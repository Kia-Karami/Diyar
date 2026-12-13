# Pricing, VAT, and ad disclosure

## Unit and display

- Pick Toman or Rial per surface and never leave a bare number.
- Use Persian digits and separators for consumer-facing UI:
  `۱٬۵۰۰٬۰۰۰ تومان`.
- Keep Latin digits and an ISO code in machine-to-machine fields:
  `amount_rial: 15000000`, `currency: "IRR"`.
- Put the unit in the field name or the column header, not only in the copy.
- State the unit in the cart, checkout, invoice, email, and payment redirect
  summary. The most common Iranian pricing bug is a factor of ten.

## VAT

- VAT is governed by the Value Added Tax Act (قانون مالیات بر ارزش افزوده,
  enacted 2 Khordad 1400). The applicable rate and exemptions change with annual
  budget laws and tax administration guidance. Recent years have commonly been
  cited at 10%; verify the current fiscal year's rate before invoicing.
- Check whether the business must issue invoices through the Moadian electronic
  invoice system (سامانه مودیان), and whether the invoice must carry the
  product/service identifier (شناسه کالا و خدمات) and the tax administration's
  price rate. Confirm the current obligation with the tax authority.
- Store the rate with an effective date:

  ```json
  { "vat": { "rate": 0.1, "effective_from": "1404-01-01", "source": "budget-law-1404" } }
  ```

- Display the final consumer price, and on the invoice show the net amount, the
  VAT amount, and the total.
- Decide and document rounding (per line or per invoice) and keep it consistent.
- If a product or service is exempt, say so and cite the basis; do not silently
  omit VAT.
- If the displayed price includes VAT, say `شامل مالیات بر ارزش افزوده`. If it
  does not, say so before checkout.

Example calculation, with the rate as a variable:

```js
const rate = 0.1; // replace with the verified current rate
const gross = 1_500_000; // Toman, VAT-inclusive
const net = Math.round(gross / (1 + rate));
const vat = gross - net;
// net + vat = gross
```

## Discounts and prior prices

- A crossed-out price must be a real price the business charged; do not invent
  an anchor.
- State the discount end date or the condition, if any.
- Do not use fake countdowns, fake stock counters, or "only one left" when it is
  not true.
- Keep the discount and the final price consistent across the product page,
  cart, checkout, and invoice.

## Shipping and installments

- Show shipping cost and estimated delivery before payment.
- If free shipping has a threshold, state the threshold and whether it includes
  VAT.
- Installment or cheque payment is a commercial commitment; state the terms,
  the down payment, and the consequences of late payment. Have the contract
  reviewed.

## Advertising and affiliate disclosure

Label paid influence close to the claim, in Persian, in a way a normal reader
understands:

- `تبلیغ` for a paid advertisement.
- `رپورتاژ آگهی` for a paid article.
- `این مطلب با همکاری [نام برند] منتشر شده است` for sponsored content.
- `این مطلب شامل لینک همکاری در فروش است` for affiliate links.

Rules:

- Disclosure must be visible before the user clicks, not buried in a footer.
- Commission must not change ranking, ratings, reviews, or the recommendation.
- Do not write a review as if it were independent when it is paid.
- Keep the disclosure in the same language and direction as the content.
- For video and audio, say it in the content, not only in the description.
- For influencer posts, require the disclosure in the first lines or on-screen.

## Reviews and trust

- Do not buy, fabricate, or edit reviews to be more positive.
- Mark verified purchases if you claim verification.
- Allow negative reviews to remain; removing them undermines the trust signals
  the business is paying to build.
- Do not use another business's e-namad or trust badge.

## Audit checklist

- [ ] Every price has a unit.
- [ ] The VAT rate is configured with an effective date and a source.
- [ ] Displayed price, cart, checkout, invoice, and email agree.
- [ ] Discount anchors are real and dated.
- [ ] Shipping cost and delivery window appear before payment.
- [ ] Paid ads, sponsored articles, and affiliate links are labeled.
- [ ] Commission does not affect ranking or reviews.
- [ ] No fake urgency, scarcity, or reviews.
