# Trust, fraud signals, and affiliate disclosure

This file covers judgment that no tool returns. It applies across Digikala,
Torob, and Divar.

## Trust signals by marketplace

### Digikala

- Distinguish first-party/first-party-like sellers from third-party marketplace
  sellers when the data shows it. Do not infer seller identity when it does not.
- Ratings are aggregates, not verification. Read the vote count; 5.0 from three
  votes is weak.
- A price far below the category norm is a reason to slow down, not a reason to
  recommend. Check the seller, warranty, and whether the item is used or
  "renewed".
- Return windows, shipping, and warranty are product-specific. Tell the user to
  confirm on the product page; do not promise a window.

### Torob

- Torob compares offers; it does not vet every shop. Check the shop name,
  score, availability, and whether the offer is in person only.
- The cheapest offer can be unavailable, used, or missing shipping/warranty.
  Present the cheapest **available** offer and its caveats.
- Prices may exclude shipping. Say so when the data does not include it.
- A large gap between the cheapest and the next offer is a signal to verify the
  shop, not an automatic win.

### Divar

- There is no escrow. The platform does not guarantee the item or the payment.
- Meet in person, inspect before paying, and avoid prepayment.
- Verify ownership documents for cars and high-value goods.
- Be suspicious of: prices far below market, pressure to decide fast, requests
  to move to another app immediately, links to payment pages, and sellers who
  refuse inspection.
- The MCP tool strips contact details. Do not attempt to recover them.

## Red flags that apply everywhere

- A price that is dramatically lower than every other source.
- A seller who wants payment before inspection or outside traceable channels.
- Requests for card-to-card transfers to a personal card with no invoice.
- Urgency, scarcity, or "only for you" framing.
- Links whose domain is not the marketplace's official domain.
- Reviews that are all recent, short, and identical.

None of these prove fraud. Present them as reasons to verify, not verdicts.

## Affiliate disclosure rules

Project rule for Diyar: affiliate links must be disclosed and must never change
ranking or recommendations.

- Disclose in plain language, next to the link and before the click, for example:
  «این لینک affiliate است؛ اگر از آن خرید کنی، کمیسیون به Diyar می‌رسد و قیمت
  برای تو تغییر نمی‌کند.»
- In English: "This is an affiliate link; if you buy through it, Diyar earns a
  commission at no extra cost to you."
- Rank by the user's criteria (price, availability, fit). If a non-affiliate
  offer is better, recommend the non-affiliate offer.
- Never create hidden tags, cloaked redirects, or affiliate parameters on URLs
  returned by the MCP tools.
- The repo's Digikala, Torob, and Divar servers return plain URLs with no
  affiliate parameters.
- Digikala and Torob affiliate program terms, rates, and cookie windows were not
  reachable on 2026-12-13. Verify the current terms before enabling affiliate
  links. Do not state a rate you have not read from the program's own page.

## What not to claim

- "Verified seller", "guaranteed", "safe", "authentic" — unless the data
  explicitly says so.
- "Free shipping", "7-day return", "original warranty" — unless the product or
  offer data says so.
- "Cheapest on the internet" — the tools cover specific marketplaces, not the
  whole market.
- "The payment is complete" — that belongs to the payment skill and requires
  verification.
