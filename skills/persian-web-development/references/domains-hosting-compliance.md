# .ir domains, hosting, and e-namad

## Registering a .ir domain

Verified from the IRNIC FAQ at `https://www.nic.ir/faq` on 2026-12-13:

- The registry is IRNIC (`nic.ir`); `.ir` and `.ایران` are the national
  extensions. Registration is done directly or through an accredited registrar.
- Individuals get one IRNIC account per national ID (کد ملی). If the national ID
  is already registered, a second individual account cannot be created.
- Legal entities register with their national ID (شناسه ملی) and official
  documents. Some categories require a commitment letter (تعهدنامه) on official
  letterhead, stamped and signed, plus the official gazette or license.
- IRNIC uses the Hoda digital identity system (سامانه هویت دیجیتال ایرانیان) for
  level-2 identity verification.
- Registration terms are 12 or 60 months; the term cannot be changed after
  registration.
- Domain names: Latin letters `A–Z`, digits `0–9`, and hyphen `-`; 3–63
  characters; no spaces; no leading or trailing hyphen.
- When documents are required, the order usually allows about 10 working days
  after reservation to submit them. The exact expiry is shown on the order.
- The domain is reserved only after payment; an unpaid reservation can be taken
  by someone else.

Practical sequence:

1. Create the IRNIC account and complete identity verification.
2. Search the name, choose a 12- or 60-month term, and select the registrant,
   admin, technical, and billing contacts.
3. Accept the registration agreement and pay.
4. Submit any requested documents before the order expires.
5. Point DNS at the hosting provider and enable DNSSEC if the registrar
   supports it.

## Hosting and network reality

- Iranian users may reach foreign services slowly or not at all. Test the real
  flow from an Iranian network, not only from a CI runner abroad.
- Self-host fonts, analytics, and critical JS where possible. A foreign CDN or
  font host is a single point of failure.
- Prefer Iranian hosting or a CDN with a domestic PoP for the main site and
  static assets. Keep a fallback origin outside the country if availability
  matters.
- Sanctions and local filtering can affect APIs, payment providers, and cloud
  services. Pin dependencies and document any service that needs a workaround.
- Measure with real Iranian mobile networks: latency, first contentful paint,
  and payment redirects.

## E-namad badge

The Electronic Commerce Symbol (نماد تجارت الکترونیکی) is a government trust
mark issued only by the E-Commerce Development Center (مرکز توسعه تجارت
الکترونیکی), Ministry of Industry, Mine and Trade. Its stated purpose is to
verify the identity and eligibility of online businesses, organize commercial
sites, and protect consumers.

If the business has a valid symbol:

```html
<a
  href="https://trustseal.enamad.ir/?id=YOUR_CODE"
  rel="noopener"
  target="_blank"
  aria-label="نماد اعتماد الکترونیکی"
>
  <img src="/assets/enamad.svg" alt="نماد اعتماد الکترونیکی" width="120" height="120" />
</a>
```

- Use the exact badge image and verification URL issued to the business.
- Place it where buyers look for trust: footer and checkout, near contact or
  payment information.
- Link to the live verification page; do not link to a static screenshot.
- Do not use another business's code, edit the badge, or imply certification
  that has expired.
- The registration portal is `https://reg2.enamad.ir`; requirements, fees, and
  renewal rules change, so check the current checklist before advising a client.

## Price and tax display

- Show the final consumer price and state the unit: `تومان` or `ریال`.
- If VAT applies, show it as a separate line on the invoice and make clear
  whether the displayed price includes it. The standard rate is set by the
  annual budget law and changes; verify the current rate before invoicing. See
  `iran-web-compliance` for the compliance checklist.
- Never mix Toman in the UI and Rial in the API without an explicit conversion
  point.
