# E-namad and site registration

## What it is

The Electronic Commerce Symbol (نماد تجارت الکترونیکی, commonly "e-namad") is a
government trust mark for Iranian online businesses. According to the official
"About" page:

- It is issued only by the E-Commerce Development Center (مرکز توسعه تجارت
  الکترونیکی), Ministry of Industry, Mine and Trade.
- It verifies the identity and eligibility of the online business and supports
  the organizing (ساماندهی) of commercial sites.
- Its goals are trust, consumer protection, and reducing security, social,
  cultural, and economic harm.
- Consumers are expected to check the public list of approved businesses and
  verify the badge shown on a site.

It is not a general business license and does not replace sector-specific
licenses.

## Why it matters commercially

- Many payment service providers require a valid e-namad before enabling an
  online payment gateway. Confirm the current requirement with the PSP you use.
- Customers are explicitly encouraged to verify it. A missing or invalid badge
  is a conversion and trust problem, not just a legal one.
- Platforms, advertisers, and marketplaces may ask for it during onboarding.

Requirements, fees, renewal intervals, and the exact documents change. Always
check the current checklist in the registration portal rather than a secondary
article.

## Registration checklist

Use this as a preparation list, then follow the portal's current steps:

- [ ] Legal identity: individual with national ID, or registered company with
      national ID and official documents.
- [ ] Domain and site are live, stable, and clearly belong to the business.
- [ ] Business contact: phone, email, registered address, complaint channel.
- [ ] Product/service information is complete and prices are clear.
- [ ] Return, refund, and warranty policies are published.
- [ ] Privacy notice is published.
- [ ] The site uses HTTPS and a valid certificate.
- [ ] The payment flow goes through a licensed PSP.
- [ ] Sector license, if the activity needs one.
- [ ] A responsible person is available to answer verification questions.

Registration portal: `https://reg2.enamad.ir`. The main site
(`https://enamad.ir`) carries news, the approved-business list, suspended
symbols, rules, and FAQs.

## Displaying the badge

```html
<footer>
  <a
    href="https://trustseal.enamad.ir/?id=YOUR_CODE"
    target="_blank"
    rel="noopener"
    aria-label="نماد اعتماد الکترونیکی"
  >
    <img src="/assets/enamad.svg" alt="نماد اعتماد الکترونیکی" width="120" height="120" />
  </a>
</footer>
```

Rules:

- Use the exact code and image issued to the business.
- Link to the live verification page, not a screenshot or a local copy.
- Do not recolor, crop, animate, or overlay the badge.
- Remove it immediately if it is suspended or expired.
- Place it where buyers decide: footer, checkout, contact page, and payment
  step.

## Common mistakes

| Mistake                                   | Consequence                                      |
| ----------------------------------------- | ------------------------------------------------ |
| Copying the badge HTML from another site  | Wrong code, deception, possible revocation       |
| Hotlinking another business's badge image | Broken trust signal and possible trademark issue |
| Showing an expired or suspended badge     | Misrepresentation                                |
| Treating e-namad as a sector license      | Operating without the required license           |
| No named contact behind the badge         | Verification and complaints fail                 |
| Badge hidden on a page nobody visits      | Buyers cannot verify it                          |

## Review cycle

- Re-check the badge and verification link at least quarterly.
- Before every renewal, confirm the business details, domain, and policies are
  still accurate.
- After any change of legal entity, domain, or ownership, update the profile
  before promoting the badge.
- Keep a dated archive of the approval, the badge code, and the verification
  page.
