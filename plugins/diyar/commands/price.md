---
description: Compare a product's price on Digikala and Torob.
argument-hint: <product name or Digikala link>
---

Find prices for `$ARGUMENTS`.

1. Call `digikala_search_products` with the product name. If the input is a Digikala link, call `digikala_get_price` instead.
2. Call `torob_search_products` with the same name. If a product match is clear, call `torob_compare_prices`.
3. Show a short table: shop, price in Toman, availability, link.
4. State the cheapest option and the price spread.
5. Add a one-line caveat that prices change and shipping is not included.

If Torob details are blocked (HTTP 490), say so and use its search results only.
Never invent a price. Every number must come from a tool result.
