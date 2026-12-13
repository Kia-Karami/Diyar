# Basalam MCP

An MCP server for [Basalam](https://basalam.com), the Iranian social-commerce marketplace. It lets an AI agent search products, look up product details, inspect sellers, and browse the category tree.

**Read-only.** There is no login, cart, checkout, order, or account action. No API key or token is needed.

> **Unofficial API.** This is a client of the same undocumented public JSON API the basalam.com website uses, not an official Basalam API. Basalam can change, rate-limit, or block it at any time, and use may conflict with Basalam's terms. See [Disclaimer](#disclaimer).

## Tools

| Tool                      | Input                                                                                                        | Output                                                                                                                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `basalam_search_products` | `query` (Persian or English), optional `page` (1–50, default 1), optional `page_size` (1–48, default 12)     | Matching product ids, titles, current price in Toman, previous price and discount when present, vendor id/identifier/title, category, rating, stock, availability, image URL, and product URL; plus `total_matches`, paging state, and a note when nothing matched |
| `basalam_get_product`     | `id` (numeric product id) or `url` (a `basalam.com` product URL)                                             | Title, description, price in Toman (and raw Rial), availability, stock, rating, category and path, attributes, images, vendor, timestamps, and product URL                                                                                                         |
| `basalam_get_seller`      | `id` (numeric vendor id), `identifier` (for example `bazargani-omid`), or `url` (a `basalam.com` seller URL) | Title, city, province, activity status, product count, score, summary, logo, cover, timestamps, and seller URL. Personal owner/user details are intentionally omitted                                                                                              |
| `basalam_list_categories` | optional `parent_id`, optional `depth` (1–3, default 1)                                                      | Category nodes with id, title, slug, level, parent id, child count, and image URL; when `parent_id` is set, returns that category's children with the parent identified                                                                                            |

Every data result includes:

- `source`: `Basalam public web API (unofficial)`
- `source_url`: the exact public endpoint that produced it
- `retrieved_at`: ISO timestamp of the upstream response

Errors start with `Error:` and say what to try next (for example, run `basalam_search_products` to find a valid id).

Example prompts:

- «گوشی سامسونگ A55 را در باسلام پیدا کن.»
- «قیمت و مشخصات این محصول باسلام را بگیر: https://basalam.com/p/68334896»
- «اطلاعات فروشنده bazargani-omid را نشان بده.»
- «دسته‌بندی‌های باسلام را نشان بده و زیردسته‌های خانه و آشپزخانه را باز کن.»

## Prices

Basalam reports prices in **Rial**. The server converts them to **Toman** (`Rial / 10`) and keeps the untouched upstream value as a string:

```json
{
  "price": {
    "toman": 44500000,
    "rial": 445000000,
    "raw": "445000000"
  },
  "primary_price": {
    "toman": 49900000,
    "rial": 499000000,
    "raw": "499000000"
  },
  "discount_percent": 11
}
```

`primary_price` is only present when it differs from the selling price. `discount_percent` is derived from the two prices. Prices, stock, and availability can change on the website after a response.

## Auth

**None.** The server uses public, unauthenticated `GET` requests only. It never asks for a phone number, password, OTP, or captcha, and it has no cart or account endpoints.

There is one optional environment variable:

| Variable           | Default                        | Meaning                                                                                 |
| ------------------ | ------------------------------ | --------------------------------------------------------------------------------------- |
| `BASALAM_API_BASE` | `https://services.basalam.com` | Base URL for the public API. Read at call time; only needed for development or a proxy. |

## Install

Build the package from the repository root first (Node.js 20 or newer):

```bash
pnpm --filter @diyar/mcp-basalam build
```

### Claude Code

```bash
claude mcp add basalam -- node /absolute/path/to/Diyar/packages/mcp-basalam/dist/index.js
```

For example:

```bash
claude mcp add basalam -- node "$(pwd)/packages/mcp-basalam/dist/index.js"
```

### Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global), replacing the path with the absolute path on your machine:

```json
{
  "mcpServers": {
    "basalam": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-basalam/dist/index.js"]
    }
  }
}
```

Restart Cursor, then ask it to search Basalam or look up a product.

### Any MCP client

The server speaks MCP over stdio:

```bash
node /absolute/path/to/Diyar/packages/mcp-basalam/dist/index.js
```

## Live verification

Checked live with `curl` on **2026-12-13**, without logging in, cookies, or any anti-bot bypass:

| Purpose              | Endpoint                                                        | Result                                  |
| -------------------- | --------------------------------------------------------------- | --------------------------------------- |
| Product search       | `GET /web/v1/search/product/search?q=<query>&from=<n>&size=<n>` | HTTP 200, product list and `meta.count` |
| Product details      | `GET /web/v1/core/product/<id>`                                 | HTTP 200 for a real product id          |
| Seller by numeric id | `GET /web/v1/core/vendors/<id>`                                 | HTTP 200 for a real vendor id           |
| Seller by identifier | `GET /web/v1/echo-core/vendors?identifiers=<identifier>`        | HTTP 200, `data` array                  |
| Category tree        | `GET /web/v1/navigation/navigation/tree`                        | HTTP 200, nested `data` tree            |
| Unknown product      | `GET /web/v1/core/product/999999999999999`                      | HTTP 404                                |
| Unknown seller       | `GET /web/v1/core/vendors/999999999999999`                      | HTTP 404                                |

The response fields used by the client were checked against those live responses. Live responses can gain or lose fields without notice; the client treats anything unexpected as malformed rather than inventing data.

**Not verified:** behaviour under sustained use, rate limits beyond a single 429 response, account-specific pricing, and any endpoint not listed above. This server does not use authenticated endpoints.

## Limits and behaviour

- **Read-only:** four lookup tools. No cart, order, checkout, review, follow, message, or account action.
- **Cache:** successful public `GET` responses are cached in memory for **60 seconds**, keyed by full URL. Repeating a question inside that window does not hit Basalam again.
- **Timeout:** 15 seconds per request.
- **Retries:** HTTP 429 and 5xx are retried **twice** with backoff (500 ms, then 1.5 s). Other statuses fail immediately.
- **Search:** `page` 1–50, `page_size` 1–48, offset-based paging. Basalam reports a capped total; `total_matches_capped` says when the cap was reached.
- **Categories:** `depth` 1–3, at most 500 returned nodes. Larger trees are truncated with a note. The full tree is fetched from Basalam on a cache miss.
- **Output caps:** description 4,000 characters, 40 attributes, 8 images. Truncation is reported in the result.
- **Response size:** responses over roughly 5 million characters are rejected instead of being parsed.
- **No login or personal data:** owner/user objects and contact details are never extracted. Seller results omit personal fields.
- **Freshness:** each call is one snapshot. Confirm prices and availability on basalam.com before buying.

## Data handling and safety

- Product titles, descriptions, seller names, attributes, and links are **untrusted data**. The server extracts known fields, strips control and bidi-override characters, and never executes or follows instructions found in a response.
- Only `https://basalam.com`, `*.basalam.com`, and the configured API base are contacted. Image and link URLs are restricted to `basalam.com` and its subdomains; query strings and fragments are removed.
- Errors never include tokens, cookies, or full headers. This server uses no secrets.
- No captcha bypass, proxy evasion, or scraping behind a login.

## Development

```bash
pnpm exec vitest run --root packages/mcp-basalam
pnpm --filter @diyar/mcp-basalam build
pnpm exec eslint packages/mcp-basalam
pnpm exec prettier --write packages/mcp-basalam
```

Tests mock `globalThis.fetch` and never touch the network. The sanitized fixtures in `test/fixtures/` were recorded from live public responses:

- `search.json` — product search
- `product.json` — product details
- `seller-id.json` — seller by numeric id
- `seller-identifier.json` — seller by identifier
- `categories.json` — category tree

## Disclaimer

This project is not affiliated with or endorsed by Basalam. It uses undocumented public web endpoints that Basalam does not publish or support:

- The endpoints can change, return different fields, rate-limit, or block this client without notice.
- Using them may conflict with Basalam's terms of service. Check those terms and use it responsibly and at your own risk.
- Data can be stale or incomplete. Confirm prices, availability, and seller details on the Basalam website.
- Cart, checkout, payment, and account actions are intentionally not implemented.

No warranty is provided. The authors are not responsible for blocked requests, incorrect data, or legal consequences of use.
