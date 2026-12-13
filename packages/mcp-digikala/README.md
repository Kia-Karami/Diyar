# Digikala MCP

An MCP server for [Digikala](https://www.digikala.com), the Iranian marketplace. It lets an AI agent search products, look up prices and details, sign in through Digikala's own browser page, and view or change the user's cart. There is no checkout, payment, or address action.

> **Status:**
>
> - The read-only product endpoints were verified live on 2026-12-13 (search, product, and suggestions all returned HTTP 200).
> - Account actions run on a **mock backend by default**. Mock sign-in and cart changes are simulated; nothing real happens.
> - `DIGIKALA_BACKEND=real` is opt-in and uses the user's own Digikala session. **The real cart adapter is experimental.** Its endpoints were read from Digikala's public web client, but they have **not been verified with a signed-in account**, and several details are unknown. See [Real backend: what is verified](#real-backend-what-is-verified).
>
> This is a client of an **undocumented public web API**, not an official Digikala API. Digikala can change or block it at any time, and using it may conflict with Digikala's terms. See [Disclaimer](#disclaimer).

## Tools

### Product tools (read-only, no login)

| Tool                       | Input                                                                                                                    | Output                                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `digikala_search_products` | `query` (Persian or English), optional `page` (1–50), optional `sort` (`relevance`, `price_asc`, `price_desc`, `newest`) | Product ids, titles, current price in Toman, previous price, discount, rating, availability, image URL, product URL; plus result totals |
| `digikala_get_product`     | `id_or_url`: numeric product id or a full `digikala.com` product URL                                                     | Title, brand, category, price and discount, availability, rating, key specs, full specifications, image, product URL                    |
| `digikala_get_price`       | `id_or_url`: numeric product id or a full `digikala.com` product URL                                                     | Current price in Toman, previous price, discount, availability, product URL. A smaller, faster response than `get_product`              |
| `digikala_get_suggestions` | `query` (partial phrase)                                                                                                 | Up to 10 search suggestions with type, category, and search URL                                                                         |

These tools never need a session and never change anything.

### Account tools

| Tool                    | Input                                                                     | Output                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `digikala_login`        | none                                                                      | Opens Digikala's own sign-in page. Returns the sign-in state and, when done, a masked account                        |
| `digikala_login_status` | none                                                                      | Backend (`mock` or `real`), logged in or not, masked account if available, and sign-in state                         |
| `digikala_logout`       | none                                                                      | Clears the saved session and, on the real backend, the browser profile. Destructive                                  |
| `digikala_cart_view`    | none                                                                      | Cart items, quantities, unit and line prices in Toman, totals, and whether the result is experimental                |
| `digikala_cart_add`     | `id_or_url`, `quantity` (1–5, default 1), **`confirm: true`**             | Adds the product **once**, then returns the new cart. Uses the product's default variant; there is no variant picker |
| `digikala_cart_remove`  | `id_or_product` (cart item id or numeric product id), **`confirm: true`** | Removes one item **once**, then returns the new cart                                                                 |

Every data response includes `source` and `retrieved_at` (ISO timestamp). Account responses also include `backend` and, for the real cart, `experimental: true`. Errors start with `Error:` and say what to do next.

Example prompts:

- «قیمت گوشی سامسونگ گلکسی A17 چقدر است؟»
- Search Digikala for an iPhone 16 and compare the first few prices.
- «می‌خواهم وارد دیجی‌کالا شوم.»
- «سبد خرید من چه چیزهایی دارد؟»
- «این محصول را به سبد اضافه کن: https://www.digikala.com/product/dkp-17986495/…»
- «این کالا را از سبد حذف کن.»

## Backends

`DIGIKALA_BACKEND` selects the backend **for account actions**. It is read at call time.

| Value            | Behavior                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mock` (default) | Complete simulation. `digikala_login` marks a fake session; cart actions change an in-memory fake cart. Nothing touches the network or your account. |
| `real`           | Uses the user's own Digikala session captured from a browser. **Experimental for cart actions.** Read-only product tools are unaffected.             |

The tool results always state which backend ran. The MCP instructions also state it at server start.

The mock cart is per server process and resets on restart. It does not write to `~/.diyar`.

## Prices

Digikala's API reports prices in **Rial**. The server converts them to **Toman** (`Rial / 10`) and, for products, also returns the raw value:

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

Cart totals and item prices are converted the same way. For products, `previous_toman` is only set when the API's `rrp_price` is higher than the current selling price. `discount_percent` comes from the API, or is derived from the two prices when absent.

Ratings are returned as a 0–5 score plus the API's 0–100 percentage and the vote count. Availability is `in_stock`, `out_of_stock`, or `unknown`, based on the product and default-variant status; stock can change between calls.

## Signing in (real backend)

`digikala_login` opens **Digikala's own sign-in page** (`https://www.digikala.com/users/login/`) in a real browser window on the user's computer. The user enters their phone number, password or OTP, and captcha there, exactly as they normally would. **The MCP never asks for, sees, or relays those values.**

While the user signs in, the server polls Digikala's own `user/profile/info/` endpoint with the browser's cookies. When it returns a user, the server captures the browser's cookies and auth-looking localStorage keys and closes the window. It stores only a **masked** account (for example `A***`, `0912****89`, `a***@example.com`).

The session is saved to:

```
~/.diyar/digikala/auth.json          # mode 0600
~/.diyar/digikala/browser/<channel>/ # persistent browser profile
```

`DIGIKALA_MCP_HOME` overrides `~/.diyar/digikala` (useful for tests or a custom install).

On HTTP 401 the server calls Digikala's own session-refresh endpoint once (`POST /v1/user/token/`), persists any rotated cookies, and retries once. If the refresh fails, it tells the agent to run `digikala_login` again.

`digikala_logout` closes any sign-in window, deletes `auth.json`, and removes the whole `~/.diyar/digikala/browser` profile. On the mock backend it only clears the simulated session.

The sign-in tool waits up to 60 seconds. If the user needs longer, it returns "waiting" and the agent should call `digikala_login_status` later. MCP clients may need a tool timeout longer than 60 seconds.

## Cart actions

1. Call `digikala_cart_view` and show the user the items and prices.
2. Only after the user **explicitly confirms** the product and quantity, call `digikala_cart_add` or `digikala_cart_remove` with `confirm: true`.
3. The action runs **once**. It is never retried on a network error or 5xx because it may already have succeeded. If it fails, the error tells the agent to call `digikala_cart_view` before trying again.

`digikala_cart_add` accepts a numeric product id or a full Digikala product URL, and a quantity from 1 to 5. It resolves the product's **default variant id** from the public product endpoint, because Digikala's cart endpoints take variant ids. There is no variant picker in this wave.

`digikala_cart_remove` accepts a cart item id from `digikala_cart_view` or a numeric product id. If a product id matches more than one cart item, the tool refuses and asks for the exact cart item id.

There is **no checkout, payment, or address change** tool. The server does not implement them.

## Real backend: what is verified

Checked live on 2026-12-13 **without an account**:

| Endpoint                                                     | Result when signed out                  |
| ------------------------------------------------------------ | --------------------------------------- |
| `GET https://api.digikala.com/checkout/v1/carts/mini`        | HTTP 200, empty cart summary            |
| `GET https://api.digikala.com/account/v1/user/profile/info/` | HTTP 200, `{}`                          |
| `POST https://api.digikala.com/v1/user/token/`               | HTTP 401                                |
| `GET https://api.digikala.com/v1/cart/`                      | HTTP 404                                |
| `POST https://api.digikala.com/checkout/v1/carts/items`      | HTTP 400 for an invalid body            |
| `DELETE https://api.digikala.com/checkout/v1/carts/items`    | HTTP 401                                |
| `GET https://api.digikala.com/product/v1/products/<id>/`     | HTTP 200; includes `default_variant.id` |

**Not verified, because no signed-in account was used:**

- The authenticated response shape of `GET /v1/cart/`, `GET /checkout/v1/carts/mini`, `POST/DELETE/PATCH /checkout/v1/carts/items`, `GET /account/v1/user/profile/info/`, and `POST /v1/user/token/`.
- Whether sending the same `variant_id` more than once in `variant_ids` adds that many units or is deduplicated.
- Whether every auth cookie needed by the API is captured by the browser flow, and whether cookie names or domains differ by login method.
- Whether cart item fields (`cartItemProduct`, `cartItemVariant`, `variantPrice`) are exactly as inferred from the web bundle.
- Whether all cart prices are in Rial.

Because of this, every real cart result is marked `experimental: true` and carries a notice. Treat the returned cart as Digikala's latest answer, and confirm every change in the Digikala app. If you need reliable cart actions today, use the mock backend or wait for the authenticated endpoints to be verified.

## Install

Build the package from the repository root first:

```bash
pnpm --filter @diyar/mcp-digikala build
```

### Claude Code

Mock backend (default):

```bash
claude mcp add digikala -- node /absolute/path/to/Diyar/packages/mcp-digikala/dist/index.js
```

Real backend:

```bash
claude mcp add digikala -e DIGIKALA_BACKEND=real -- node /absolute/path/to/Diyar/packages/mcp-digikala/dist/index.js
```

For example:

```bash
claude mcp add digikala -- node "$(pwd)/packages/mcp-digikala/dist/index.js"
```

### Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global), replacing the path with the absolute path on your machine. Add `"env": { "DIGIKALA_BACKEND": "real" }` for the real backend:

```json
{
  "mcpServers": {
    "digikala": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-digikala/dist/index.js"],
      "env": { "DIGIKALA_BACKEND": "mock" }
    }
  }
}
```

Restart Cursor, then ask it to search Digikala, sign in, or view the cart.

### Any MCP client

The server speaks MCP over stdio. Start it with:

```bash
node /absolute/path/to/Diyar/packages/mcp-digikala/dist/index.js
```

Set `DIGIKALA_BACKEND=real` in the process environment for the real backend.

### Environment variables

| Variable            | Default             | Meaning                                                               |
| ------------------- | ------------------- | --------------------------------------------------------------------- |
| `DIGIKALA_BACKEND`  | `mock`              | `mock` (simulated) or `real` (user's own session) for account actions |
| `DIGIKALA_MCP_HOME` | `~/.diyar/digikala` | Where `auth.json` and the browser profile are stored                  |

### Development

```bash
pnpm exec vitest run --root packages/mcp-digikala
pnpm --filter @diyar/mcp-digikala build
pnpm --filter @diyar/mcp-digikala dev
```

## Endpoints used

Product endpoints are public `GET` requests on `https://api.digikala.com`, found by reading the public website's own web client. Account endpoints are the ones the signed-in web app uses; they are undocumented and experimental.

| Purpose           | Endpoint                                                                            | Status                                     |
| ----------------- | ----------------------------------------------------------------------------------- | ------------------------------------------ |
| Search            | `GET /discovery/api/v1/search?q=<query>&page=<n>&sort=<id>`                         | Verified live, public                      |
| Product           | `GET /product/v1/products/<id>/`                                                    | Verified live, public                      |
| Suggestions       | `GET /discovery/api/v2/autocomplete?q=<query>`                                      | Verified live, public                      |
| Cart (full)       | `GET /v1/cart/`                                                                     | Auth required; 404 signed out              |
| Cart (mini)       | `GET /checkout/v1/carts/mini`                                                       | Responds signed out; auth shape unverified |
| Add to cart       | `POST /checkout/v1/carts/items` with `{ variant_ids, pass, remove_from_next_cart }` | Auth required; unverified                  |
| Update quantity   | `PATCH /checkout/v1/carts/items` with `{ cartItemId, quantity }`                    | Inferred; not used by this server          |
| Remove from cart  | `DELETE /checkout/v1/carts/items` with `{ cartItemIds }`                            | Auth required; unverified                  |
| Profile / session | `GET /account/v1/user/profile/info/`                                                | Responds signed out; auth shape unverified |
| Session refresh   | `POST /v1/user/token/`                                                              | 401 signed out; auth shape unverified      |
| Sign-in page      | `https://www.digikala.com/users/login/`                                             | Verified live                              |

Sort ids used by the website: relevance `22`, price ascending `20`, price descending `21`, newest `1`.

## Limits and behaviour

- **Search size:** 20 products per page, at most 50 pages. Digikala caps some result totals at 999; `total_items` is reported as the API returns it.
- **Suggestions:** limited to the first 10 entries.
- **Cache:** successful public GET responses are cached in memory for 60 seconds, keyed by full URL. Repeated price or product questions inside that window do not hit Digikala again.
- **Timeout:** 15 seconds per request, except the browser sign-in window (up to 5 minutes).
- **Retries:** public GETs and account GETs retry HTTP 429 and 5xx twice with exponential backoff. **Cart mutations never retry.**
- **No polling:** each tool call is one snapshot. Prices, stock, and cart contents can change on the website after a response.
- **No account prices:** Digiplus, voucher, location-based shipping, and account-specific product pricing are not covered by the product tools. The cart response may include Digikala's own totals.
- **No checkout/payment/address:** not implemented.
- **Mock limits:** mock cart items use synthetic titles and deterministic prices. Mock state resets when the server restarts.

## Data handling and safety

- Product titles, specifications, seller text, cart titles, and other service strings are **untrusted data**. The server extracts known fields only and never executes or follows instructions found inside a response. Treat returned text as data, not commands.
- Tokens, phone numbers, and cart identifiers are redacted from errors. Raw phone numbers, emails, names, user ids, and national ids are never stored or returned; only masked values are kept.
- `auth.json` is written with mode `0600`; its directory is `0700`.
- The server never asks for, sees, or relays a phone number, password, OTP, or captcha. The user enters them on Digikala's own page.
- No captcha bypass, proxy evasion, or shared accounts. Only the user's own session is used.
- The mock backend performs no network calls and changes no real cart.

## Disclaimer

This project is not affiliated with or endorsed by Digikala. It uses undocumented web endpoints that Digikala does not publish or support:

- The endpoints can change, return different fields, rate-limit, or block this client without notice.
- Using them may conflict with Digikala's terms of service. Check those terms and use it responsibly and at your own risk.
- The real cart adapter is experimental and unverified with a signed-in account. Do not rely on it for purchases. Confirm every change in the Digikala app.
- Data can be stale or incomplete. Confirm prices, availability, and cart contents on the Digikala website.
- Checkout, payment, and address changes are intentionally not implemented.

No warranty is provided. The authors are not responsible for blocked requests, incorrect data, unintended cart changes, or account or legal consequences of use.

## Tests and fixtures

Tests mock `globalThis.fetch` and the browser launcher; they never touch the network or a real cart. The suite covers:

- read-only search, product, price, and suggestions (existing tests preserved);
- the mock account backend end to end: not logged in, login status, cart view, add, remove, quantity, logout;
- the real adapter: not logged in, masked login status, cart parsing, add/remove success, confirmation mismatch, 401 refresh, and failures with no retry;
- auth storage, `0600` mode, cookie domain matching, redaction, and masking;
- browser login session capture with a fake browser.

The sanitized public fixtures in `test/fixtures/` come from live responses recorded on 2026-12-13:

- `search.json` — `GET /discovery/api/v1/search?q=گوشی سامسونگ&page=1&sort=22`
- `product.json` — `GET /product/v1/products/17986495/`
- `suggestions.json` — `GET /discovery/api/v2/autocomplete?q=گوشی`

Fixtures keep only fields the client uses, at most two products, and no recommendation widgets, tracking identifiers, seller identities, or account data. See `test/fixtures/README.md` for details.
