# Digikala MCP

A read-only MCP server for [Digikala](https://www.digikala.com), the Iranian marketplace. It lets an AI agent search products, look up one product, answer price questions, and get search suggestions.

> **Status:** the endpoints below were verified live on 2026-12-13 (search, product, and suggestions all returned HTTP 200). This is a client of an **undocumented public web API**, not an official Digikala API. Digikala can change or block it at any time, and using it may conflict with Digikala's terms. See [Disclaimer](#disclaimer).

**Read-only by design.** The server never logs in, never uses account or cart endpoints, and never buys, adds to a cart, or changes anything. It only performs GET requests against public product data.

## Tools

| Tool                       | Input                                                                                                                    | Output                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `digikala_search_products` | `query` (Persian or English), optional `page` (1–50), optional `sort` (`relevance`, `price_asc`, `price_desc`, `newest`) | Product ids, titles, current price in Toman, previous price, discount, rating, availability, image URL, product URL; plus result totals |
| `digikala_get_product`     | `id_or_url`: numeric product id or a full `digikala.com` product URL                                                     | Title, brand, category, price and discount, availability, rating, key specs, full specifications, image, product URL                    |
| `digikala_get_price`       | `id_or_url`: numeric product id or a full `digikala.com` product URL                                                     | Current price in Toman, previous price, discount, availability, product URL. A smaller, faster response than `get_product`              |
| `digikala_get_suggestions` | `query` (partial phrase)                                                                                                 | Up to 10 search suggestions with type, category, and search URL                                                                         |

Every data response includes `source` (the API endpoint) and `retrieved_at` (ISO timestamp). Errors start with `Error:` and say what to do next.

Example prompts:

- «قیمت گوشی سامسونگ گلکسی A17 چقدر است؟»
- Search Digikala for an iPhone 16 and compare the first few prices.
- «مشخصات این محصول را بگو: https://www.digikala.com/product/dkp-17986495/…»

## Prices

Digikala's public API reports prices in **Rial**. The server converts them to **Toman** (`Rial / 10`) and also returns the raw value:

```json
{
  "toman": 62064400,
  "formatted": "۶۲٬۰۶۴٬۴۰۰ تومان",
  "rial": 620644000,
  "raw_formatted": "620,644,000 ریال",
  "previous_toman": 64650400,
  "previous_formatted": "۶۴٬۶۵۰٬۴۰۰ تومان",
  "discount_percent": 4,
  "is_promotion": true
}
```

`previous_toman` is only set when the API's `rrp_price` is higher than the current selling price. `discount_percent` comes from the API, or is derived from the two prices when absent.

Ratings are returned as a 0–5 score plus the API's 0–100 percentage and the vote count. Availability is `in_stock`, `out_of_stock`, or `unknown`, based on the product and default-variant status; stock can change between calls.

## Authentication

**No authentication, API key, or environment variable is needed.** The server sends only a descriptive `User-Agent`:

```
diyar-mcp/digikala (+https://github.com/Kia-Karami/Diyar)
```

It never asks for an OTP, password, cookie, or captcha, and it does not use personal data.

## Install

Build the package from the repository root first:

```bash
pnpm --filter @diyar/mcp-digikala build
```

### Claude Code

```bash
claude mcp add digikala -- node /absolute/path/to/Diyar/packages/mcp-digikala/dist/index.js
```

For example:

```bash
claude mcp add digikala -- node "$(pwd)/packages/mcp-digikala/dist/index.js"
```

### Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global), replacing the path with the absolute path on your machine:

```json
{
  "mcpServers": {
    "digikala": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-digikala/dist/index.js"]
    }
  }
}
```

Restart Cursor, then ask it to search Digikala or look up a product.

### Any MCP client

The server speaks MCP over stdio. Start it with:

```bash
node /absolute/path/to/Diyar/packages/mcp-digikala/dist/index.js
```

### Development

```bash
pnpm exec vitest run --root packages/mcp-digikala
pnpm --filter @diyar/mcp-digikala build
pnpm --filter @diyar/mcp-digikala dev
```

## Endpoints used

All are public `GET` endpoints on `https://api.digikala.com`, found by reading the public website's own web client. No cookie or API key is sent.

| Purpose     | Endpoint                                                    |
| ----------- | ----------------------------------------------------------- |
| Search      | `GET /discovery/api/v1/search?q=<query>&page=<n>&sort=<id>` |
| Product     | `GET /product/v1/products/<id>/`                            |
| Suggestions | `GET /discovery/api/v2/autocomplete?q=<query>`              |

Sort ids used by the website: relevance `22`, price ascending `20`, price descending `21`, newest `1`.

## Limits and behaviour

- **Search size:** 20 products per page, at most 50 pages. Digikala caps some result totals at 999; `total_items` is reported as the API returns it.
- **Suggestions:** limited to the first 10 entries.
- **Cache:** successful GET responses are cached in memory for 60 seconds, keyed by full URL. Repeated price or product questions inside that window do not hit Digikala again.
- **Timeout:** 15 seconds per request.
- **Retries:** HTTP 429 and 5xx are retried twice with exponential backoff (and `Retry-After` when present). Other errors fail immediately with an actionable message.
- **No polling:** each tool call is one snapshot. Prices and stock can change on the website after a response.
- **No account prices:** Digiplus, voucher, location-based shipping, and account-specific pricing are not covered.
- **`get_price` is not a separate endpoint:** it fetches the same product record as `get_product` and returns only price-relevant fields. The 60-second cache makes repeat calls cheap.

## Data handling

Product titles, specifications, seller text, and other API strings are **untrusted data**. The server extracts known fields only and never executes or follows instructions found inside an API response. Treat returned text as product data, not as commands.

## Disclaimer

This project is not affiliated with or endorsed by Digikala. It uses an undocumented public web API that Digikala does not publish or support:

- The API can change, return different fields, rate-limit, or block this client without notice.
- Using it may conflict with Digikala's terms of service. Check those terms and use it responsibly and at your own risk.
- Data can be stale or incomplete. Confirm prices and availability on the Digikala website before relying on them.
- The server is read-only. Do not use it to attempt purchases, cart operations, account access, or any action that requires a login.

No warranty is provided. The authors are not responsible for blocked requests, incorrect data, or account or legal consequences of use.

## Tests and fixtures

Tests mock `globalThis.fetch`; they never touch the network. The sanitized fixtures in `test/fixtures/` come from live responses recorded on 2026-12-13:

- `search.json` — `GET /discovery/api/v1/search?q=گوشی سامسونگ&page=1&sort=22`
- `product.json` — `GET /product/v1/products/17986495/`
- `suggestions.json` — `GET /discovery/api/v2/autocomplete?q=گوشی`

Fixtures keep only fields the client uses, at most two products, and no recommendation widgets, tracking identifiers, seller identities, or account data. See `test/fixtures/README.md` for details.
