---
name: iran-web-compliance
description: Handle Iranian web compliance basics for online shops and services: e-namad (Electronic Commerce Symbol), Persian terms and privacy pages, VAT-inclusive pricing, business identity, return policy, ad disclosure, and cookie notices. Use when launching or auditing an Iranian e-commerce site, adding an e-namad badge, or writing Persian legal pages.
---

# Iranian web compliance

Iranian online commerce runs on visible trust signals: a verified business
identity, the Electronic Commerce Symbol (e-namad), clear Persian terms, a
working return policy, and unambiguous prices. This skill covers the practical
surfaces to build. It is informational, not legal advice; confirm current rules
with the relevant authority or a qualified Iranian lawyer before launch.

## When to use

- Launching or auditing an Iranian online shop or paid service.
- Adding or checking an e-namad badge.
- Writing or reviewing Persian terms, privacy, returns, and contact pages.
- Deciding how to display prices, VAT, discounts, and shipping.
- Reviewing affiliate, sponsored, or influencer content.

Not for: legal representation, tax filing, or sector licensing advice. For
payments and OTP implementation, use `persian-web-development`.

## Hard rules

1. **Never fabricate or borrow an e-namad.** The Electronic Commerce Symbol
   (نماد تجارت الکترونیکی) is a government mark issued only by the E-Commerce
   Development Center (مرکز توسعه تجارت الکترونیکی), Ministry of Industry, Mine
   and Trade. Display the badge issued to this business, link it to its live
   verification page, and remove it when suspended or expired. Using another
   business's code is deception.

2. **Treat e-namad as a real gate, not decoration.** Many payment service
   providers require a valid e-namad before enabling an online gateway, and
   customers are told to check the public list. Registration runs through
   `https://reg2.enamad.ir`; requirements, fees, and renewal rules change, so
   read the current checklist instead of trusting an old blog post.

3. **Show who you are.** Publish the legal name, registration or national ID,
   registered address, phone, email, and a complaint channel. A shop that hides
   its identity fails the trust test the symbol exists to solve.

4. **Publish Persian terms, returns, and privacy pages.** Link them from the
   footer and from checkout. The terms should state delivery times, shipping
   cost, cancellation and return windows, refund method and timing, warranty,
   and how disputes are handled.

5. **Make the return policy operational.** A policy that promises a return
   window but has no address, form, or process is worse than none. State who
   pays return shipping, what condition the item must be in, and which items are
   excluded.

6. **Display consumer prices with the unit and tax treatment.** State `تومان`
   or `ریال` next to every amount. If VAT applies, show the final price and the
   VAT line on the invoice, and say whether the displayed price includes it.

7. **Do not hard-code the VAT rate.** VAT is governed by the Value Added Tax
   Act (قانون مالیات بر ارزش افزوده, enacted 2 Khordad 1400); the applicable
   rate and exemptions change with annual budget laws and tax administration
   guidance. Recent years have commonly been cited at 10%, but the current
   fiscal year's rate and the Moadian e-invoice rules must be verified with the
   tax administration or a tax professional. Treat any rate in code or copy as
   configuration with an effective date.

8. **Disclose paid content and affiliate links.** Label advertisements,
   sponsored posts, and paid articles (`تبلیغ`, `رپورتاژ آگهی`). Disclose
   affiliate relationships near the link or recommendation. Commission must
   never change ranking, ratings, or reviews.

9. **Do not collect card secrets.** Card number, CVV2, expiry, password, and OTP
   belong on the payment provider's page, never in your forms, logs, or
   analytics. Store only the provider's authority, reference ID, masked PAN if
   the provider returns it, and the verified amount.

10. **Publish a privacy notice that matches reality.** List what you collect
    (identity, contact, order, payment metadata, device, cookies/analytics), why,
    how long you keep it, who you share it with, and how a user can request
    access or deletion. If you serve users outside Iran, check whether GDPR or
    another regime applies.

11. **Handle cookies and tracking honestly.** Iran does not have a
    cookie-specific consent statute equivalent to the EU's, but that is not a
    license to hide tracking. Disclose analytics and advertising cookies, offer
    an opt-out where your policy promises one, and do not load non-essential
    trackers before consent if your own policy says you wait.

12. **Check sector licenses before launch.** Health, food, supplements, finance,
    crypto, education, and some digital goods have additional regulators or
    content rules. A valid e-namad does not replace a sector license.

13. **Keep evidence of consent and versions.** Store which version of the terms
    and privacy policy a user accepted, with a timestamp. When the terms change,
    version them and re-prompt where the change is material.

14. **Do not copy legal text from another site.** It may be wrong for your
    business, outdated, or copyrighted. Use a checklist and have a lawyer review
    the final text.

## Workflow

1. Identify the business type, the sector, and any license the activity needs.
2. Register or verify the e-namad; collect the exact badge and verification URL.
3. Write the identity block: legal name, registration/national ID, address,
   contact, complaint channel.
4. Write terms, returns/refunds, shipping, warranty, and privacy pages in
   Persian. Version and date them.
5. Decide the price display: unit, VAT treatment, discounts, shipping. Make the
   invoice match.
6. Add ad/affiliate disclosure wherever money changes hands.
7. Add the cookie/analytics notice and connect it to actual behavior.
8. Link every legal page from the footer and checkout, and test the links.
9. Re-review annually, and whenever a law, rate, or platform rule changes.

## Examples

| Wrong                                   | Right                                                                   | Why                                                          |
| --------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------ |
| Badge copied from another shop          | Issued badge linked to its live verification page                       | A copied badge is deception and can be revoked.              |
| `قیمت: 1,500,000`                       | `۱٬۵۰۰٬۰۰۰ تومان`                                                       | Unit and Persian formatting remove the Rial/Toman ambiguity. |
| VAT hidden until the invoice            | Final price shown, VAT line on the invoice                              | Buyers must see the real cost before paying.                 |
| Affiliate link with no label            | `این مطلب شامل لینک همکاری در فروش است` near the link                   | Paid influence must be identifiable.                         |
| Generic terms copied from a template    | Terms that match this business's returns, shipping, and dispute process | Copied terms are often unenforceable or wrong.               |
| Collecting card number in your form     | Redirect to the PSP's page                                              | Card secrets must not touch your systems.                    |
| Privacy page listing no data categories | A table of categories, purpose, retention, and sharing                  | The notice must describe what actually happens.              |

## Reference files

| File                                    | Load when                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------- |
| `references/enamad-and-registration.md` | E-namad facts, badge markup, registration checklist, review cycle.         |
| `references/legal-pages.md`             | Persian terms, privacy, returns, contact, and checkout disclosures.        |
| `references/pricing-and-ads.md`         | VAT display, invoices, Toman/Rial, discounts, affiliate and ad disclosure. |

## Deterministic helpers

Do VAT arithmetic in code with the rate as a dated configuration value:

```bash
node -e "const rate=0.10; const gross=1500000; const net=Math.round(gross/(1+rate)); console.log({net, vat: gross-net})"
node -e "console.log(new Intl.NumberFormat('fa-IR').format(1500000))"
```

Planned, not shipped as of 2026-12-13:

- `@diyar/core` invoice/VAT helpers and Persian normalization (planned).
- `diyar` CLI compliance checkers (planned).

## Sources

- E-namad "About" — https://enamad.ir/About (retrieved 2026-12-13)
- E-namad site and registration links — https://enamad.ir/ (retrieved 2026-12-13)
- Zarinpal gateway docs (callback and verification model) — https://docs.zarinpal.com/paymentGateway/connectToGateway.html (retrieved 2026-12-13)
- Full ledger, including unverified rates and market practices: `sources.md`
