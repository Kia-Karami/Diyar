# Torob MCP

An MCP server that lets an AI agent search [Torob](https://torob.com), Iran's price-comparison
engine, inspect one product, and compare every shop's offer — read-only, with no account, API key,
cookie, or login.

> **Status:** unofficial client of Torob's public web API. Search and suggestions were verified live
> on 2026-12-13. Product details and seller offers read the same public details payload the torob.com
> product page uses; Torob challenged repeated details requests during development (HTTP 490), so
> that response shape is based on the public payload rather than a fresh capture. Any endpoint can
> change or block clients at any time. Prices and stock change constantly; always confirm on
> torob.com before buying. Not affiliated with or endorsed by Torob.

## Tools

All tools are read-only and unauthenticated. Results are pretty-printed JSON and include `source`
and `retrieved_at`.

| Tool                    | Input                                                              | Output                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `torob_search_products` | `query` (Persian or English), optional `page` (1-based, default 1) | `prk`, title, price (`min_toman`, `max_toman`, `raw`, `is_range`, `is_from`), `seller_count` and its raw text, Torob's `stock_status` (e.g. used), image URL, torob.com URL                                                                     |
| `torob_get_product`     | `prk` **or** `url` (a torob.com product URL)                       | title, category path and ids, specifications, price range, seller count, in-person seller count, product URL                                                                                                                                    |
| `torob_compare_prices`  | `prk` **or** `url`                                                 | every online and in-person offer: shop name, numeric price in Toman, raw price text, availability, shop link, score, and `shop_open` for in-person shops; the cheapest available offer is marked `is_cheapest` and repeated as `cheapest_offer` |
| `torob_get_suggestions` | `query` (partial or colloquial wording)                            | Torob's own suggested search terms (max 10)                                                                                                                                                                                                     |

Example prompts:

- «قیمت گوشی سامسونگ A55 را پیدا کن»
- «مشخصات این گوشی را از ترب بگیر»
- «این گوشی را از کدام فروشگاه ارزان‌تر می‌شود خرید؟»
- «برای عبارت قاب گوشی پیشنهاد جستجو بده»

### Price semantics

- Every numeric price is in **Toman** (not Rial). Torob's raw Persian string travels beside it as
  `raw` / `price_raw`, so nothing is lost in translation.
- `min_toman` is `null` when there is no usable price. `null` is “unknown or unavailable”, never 0.
- `is_range: true` means both ends are known and differ. `is_from: true` means Torob said «از»
  (“from”) — a floor, not a fixed price.
- Search cards expose only the cheapest offer, so a search price is usually a floor. Use
  `torob_compare_prices` for the full spread.
- Offers with `availability: false` are not for sale right now; they are kept in the list so the
  agent can explain why they are excluded from “cheapest”.

## Setup

Node.js 20+ is required. No authentication or environment variable is needed.

### Claude Code

```bash
# from the Diyar repository root
pnpm --filter @diyar/mcp-torob build

claude mcp add torob -- node /absolute/path/to/Diyar/packages/mcp-torob/dist/index.js
```

Run it in development without building:

```bash
claude mcp add torob -- pnpm --dir /absolute/path/to/Diyar --filter @diyar/mcp-torob dev
```

### Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "torob": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-torob/dist/index.js"]
    }
  }
}
```

### Claude Desktop

Add the same block to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "torob": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-torob/dist/index.js"]
    }
  }
}
```

### Optional configuration

| Env var          | Default                 | Meaning                                                                                                        |
| ---------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| `TOROB_API_BASE` | `https://api.torob.com` | Advanced: route requests through a relay that Torob accepts. Only use a relay you trust; it sees your queries. |

## Endpoints used

| Purpose         | Request                                                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Search          | `GET https://api.torob.com/v4/base-product/search/?q=<query>&page=0&size=20&sort=&source=next_desktop`                  |
| Product details | `GET https://api.torob.com/v4/base-product/details/?prk=<prk>` (adds `search_id` learned from a search when available)  |
| Seller offers   | `products_info.result[]` inside the product-details response (online) and `products_in_store_info.result[]` (in person) |
| Suggestions     | `GET https://api.torob.com/suggestion2/?q=<query>&source=next_desktop`                                                  |

No login, account, or `/v4/product-offers/` endpoint is used. Offers are read from the same details
payload the public product page renders.

## Limits and behavior

- **Read-only.** The server sends only a search query or a product id. It never sends account,
  payment, or personal data.
- **Cache:** identical GET requests are cached in memory for **120 seconds**. `retrieved_at` is the
  time the data was actually fetched, including on a cache hit.
- **Retries:** HTTP 429 and 5xx are retried **twice** with backoff. Other statuses fail immediately.
- **Timeout:** each request is aborted after 15 seconds.
- **Paging:** search returns about 20 products per page; `page` is 1-based and capped at 50.
- **Suggestions:** deduplicated and capped at 10. Business-profile suggestions are dropped because
  they are shop domains, not product queries.
- **Bot challenge:** Torob sometimes answers with **HTTP 490** and an arCAPTCHA page instead of
  data. This is an anti-bot decision, not a rate limit. An immediate retry makes it worse. The
  server returns an actionable error: wait 5–30 minutes with no calls, then retry, or open the
  product on torob.com and share its URL. Some networks are blocked outright; no header fixes that.
- **Untrusted data:** titles, shop names, specifications, and links are upstream data. The server
  strips control characters and bidi overrides, restricts URLs to Torob hosts, and never treats
  response content as instructions — but an agent should still treat product text as data only.
- **Malformed responses:** a non-JSON or unexpected response is reported as an error, never
  interpreted as empty results.

## Development

```bash
# tests (mocked fetch, no live network)
pnpm exec vitest run --root packages/mcp-torob

# type-check and build
pnpm --filter @diyar/mcp-torob build

# run over stdio
pnpm --filter @diyar/mcp-torob dev
```

The test fixtures use sanitized live Torob search and suggestion responses; tracking parameters such
as `suid`, `init_suid`, `rank`, and experiment flags were removed. Detail fixtures follow the
documented shape of Torob's public details payload and use fictional shop names.

## Disclaimer

This project is an **unofficial** client of an undocumented public web API. It is not affiliated
with, endorsed by, or supported by Torob. Torob may change endpoints, rename fields, rate-limit, or
block this client at any time, and use of the public API may conflict with Torob's terms of service.
Use it at your own risk, for personal, read-only price research. Always confirm price and
availability on torob.com before buying. All product data, prices, and trademarks belong to their
respective owners.
