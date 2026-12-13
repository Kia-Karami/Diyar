# Alopeyk MCP

An MCP server for [Alopeyk](https://alopeyk.com) (الوپیک), the Iranian on-demand delivery
service. It gets delivery quotes, places one order after the user confirms the exact price,
tracks the order and courier, cancels an order, and reports whether the API token works.

> **Two backends.**
>
> - `mock` (default): an in-memory simulation. Nothing is sent to Alopeyk, no order is
>   placed and no money is charged.
> - `real`: opt-in with `ALOPEYK_BACKEND=real`. It uses the user's own Alopeyk API token
>   (`ALOPEYK_TOKEN`) and can create a real, chargeable delivery.
>
> This is a client of Alopeyk's official On-Demand API v2, documented at
> <https://docs.alopeyk.com>. API access tokens are issued by Alopeyk sales. Use it only
> with your own account and in line with Alopeyk's terms.

## Tools

| Tool                    | Input                                                              | Output                                                                                      | Side effect       |
| ----------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ----------------- |
| `alopeyk_get_quote`     | `origin`, `destination` (address or `lat,lng`), optional `vehicle` | `quote_id` (5 min, single-use), price in Toman, ETA, distance, resolved coordinates, expiry | None              |
| `alopeyk_request_order` | `quote_id`, `confirmed_price_toman`                                | `order_id`, status, actual price, whether it matches the quote, invoice number              | Places one order  |
| `alopeyk_get_status`    | `order_id`                                                         | status, courier name/vehicle/plate/masked phone, ETA, progress, timestamps, next address    | None              |
| `alopeyk_cancel_order`  | `order_id`, `confirm: true`                                        | cancelled status and any fee Alopeyk reports                                                | Cancels one order |
| `alopeyk_login_status`  | none                                                               | backend, `logged_in`, masked account name/phone/credit, token status                        | None              |

`vehicle` is one of `motorbike` (default, parcel delivery), `motor_taxi`, `cargo`,
`cargo_s`, or `car`.

Locations can be a `lat,lng` pair or an address/landmark. Addresses are resolved with
Alopeyk's own `GET /api/v2/locations?input=...` search. If Alopeyk returns several matches,
the quote includes `ambiguous: true` and up to three alternatives; confirm the resolved
place with the user before ordering.

## Safety gates

1. **Quote first, then order.** `alopeyk_request_order` needs the `quote_id` from
   `alopeyk_get_quote` and the exact `confirmed_price_toman` the user saw. A mismatch is
   rejected before any HTTP request.
2. **Quotes expire and are single-use.** They last 5 minutes. Once an order request starts,
   the quote is consumed and cannot be reused.
3. **No retry on an action.** `alopeyk_request_order` and `alopeyk_cancel_order` send at
   most one HTTP request. On a network error or 5xx the tool says the outcome is unknown
   and tells the agent to check the order status or the Alopeyk panel instead of retrying.
4. **Explicit cancellation.** `alopeyk_cancel_order` refuses unless `confirm` is literally
   `true`.
5. **Mock is the default.** Real access is opt-in with `ALOPEYK_BACKEND=real`.
6. **Privacy.** Tokens are never logged or returned. Phone numbers are masked in tool
   output and redacted from error text. Addresses are not written to logs.

A quote is not consent. An agent must show the price and wait for the user to ask for the
order. A status lookup never implies permission to order or cancel.

## Authentication

Alopeyk's API uses a pre-issued JWT sent as `Authorization: Bearer <token>`. Request a token
from Alopeyk sales: <https://alopeyk.com/contact?unit=sales>. The authentication docs are at
<https://docs.alopeyk.com/alopeyk/authentication>.

```bash
export ALOPEYK_TOKEN="..."          # required for the real backend
export ALOPEYK_BACKEND=real        # default is mock
export ALOPEYK_ENVIRONMENT=production  # or sandbox; default production
```

The token is read from the environment at call time. This server does not store a session
file. It never asks for a phone number, password, OTP, or captcha. There is no browser
login because the official API issues long-lived API tokens rather than a web session.

`alopeyk_login_status` checks the token against `GET /api/v2/show-profile?columns=*,credit`
and returns a masked account summary (`0912***67`), never the full number.

## Install

Build from the repo root first:

```bash
pnpm --filter @diyar/mcp-alopeyk build
```

### Claude Code

Mock backend (safe):

```bash
claude mcp add diyar-alopeyk -- node /ABSOLUTE/PATH/Diyar/packages/mcp-alopeyk/dist/index.js
```

Real backend:

```bash
claude mcp add diyar-alopeyk \
  -e ALOPEYK_BACKEND=real \
  -e ALOPEYK_TOKEN=YOUR_TOKEN \
  -- node /ABSOLUTE/PATH/Diyar/packages/mcp-alopeyk/dist/index.js
```

### Cursor

Add this to `.cursor/mcp.json` (project) or the global Cursor MCP config:

```json
{
  "mcpServers": {
    "diyar-alopeyk": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/Diyar/packages/mcp-alopeyk/dist/index.js"],
      "env": {
        "ALOPEYK_BACKEND": "real",
        "ALOPEYK_TOKEN": "YOUR_TOKEN"
      }
    }
  }
}
```

Omit `ALOPEYK_BACKEND` and `ALOPEYK_TOKEN` to run the mock backend.

## Endpoints used

All paths below are `/api/v2` on `https://api.alopeyk.com` (production) or
`https://sandbox-api.alopeyk.com` (sandbox). Every request carries
`Authorization: Bearer <token>` and `X-Requested-With: XMLHttpRequest`.

| Method | Path                              | Purpose                        |
| ------ | --------------------------------- | ------------------------------ |
| `GET`  | `/locations?input=...`            | Resolve an address or landmark |
| `POST` | `/orders/price/calc`              | Price and ETA                  |
| `POST` | `/orders`                         | Create one order               |
| `GET`  | `/orders/{id}?columns=...`        | Order status, courier, ETA     |
| `GET`  | `/orders/{id}/cancel?comment=...` | Cancel                         |
| `GET`  | `/show-profile?columns=*,credit`  | Token/account check            |

## Live-verification status

Verified on 2026-12-13 against <https://docs.alopeyk.com> and the official SDKs
([PHP](https://github.com/AloPeyk/AloPeyk-Api-PHP),
[Laravel](https://github.com/AloPeyk/AloPeyk-Api-Laravel)):

- The documentation is live and describes exactly these v2 paths, the bearer JWT, and the
  `X-Requested-With` header.
- Production `GET /api/v2/orders/{id}`, `/orders/{id}/cancel`, `/locations`, `/show-profile`,
  and `POST /orders/price/calc` all returned `401 {"error":"unauthorized"}` without a token,
  so the routes exist and are auth-gated. `POST /orders/{id}` returned `405 Method Not
Allowed`, confirming that status is `GET`.
- An unknown path returned `404 {"status":"fail",...}`.
- `POST /api/v2/orders` (create order) was not probed live, because a write probe is not
  acceptable for verification and no token was available. Its path, body, and response are
  documented at <https://docs.alopeyk.com/alopeyk/orders> and implemented in the official
  PHP SDK.
- The sandbox host returned an HTML `403 Access Forbidden` from the development network
  (likely a WAF or regional gate), so sandbox payloads were not exercised.
- **No live quote or order was made:** no `ALOPEYK_TOKEN` was available during development.
  Success payload mapping is covered by tests using sanitized shapes from the official
  documentation. Run a quote with your own token before trusting ordering with money.

## Limits and risks

- Alopeyk's price API is stateless: it does not return a quote token. The `quote_id`,
  expiry, and single-use behavior are enforced by this MCP server in memory. Restarting the
  server invalidates outstanding quotes. A quote is a local agreement to a price, not an
  Alopeyk reservation; your token's account can still be charged a different final price.
- Alopeyk's price response contains the estimated **trip duration**, not a courier pickup
  ETA. `alopeyk_get_quote` returns it as `eta_minutes` with `eta_kind: "trip_duration"`.
  `alopeyk_get_status` returns Alopeyk's `eta_minimal` for the next action once an order
  exists.
- Alopeyk's create-order API has no idempotency key. If a response is lost after the order
  was created, the server cannot recover the order id automatically; check the Alopeyk
  panel. This is why order creation is never retried.
- Address resolution uses Alopeyk location search. A wrong top match can send a courier to
  the wrong place. Check `ambiguous` and the resolved coordinates with the user.
- `alopeyk_get_quote` is a `POST` (price calculation) but is read-only. It is retried on 429
  and 5xx. Order creation and cancellation are never retried.
- Cancellation fees are reported only if Alopeyk's response includes one. If the response
  omits a fee, the tool says so; check the Alopeyk panel or invoice.
- Courier phone numbers are masked. Use the Alopeyk tracking page for direct contact.
- Alopeyk rate limits and availability are outside this server's control. No rate limit
  figure is documented here because none was verified.
- The mock backend resets orders and quotes when the server restarts.
- Tested with Node.js 20+ on macOS. No live delivery was created in tests.

## Development

```bash
pnpm exec vitest run --root packages/mcp-alopeyk
pnpm --filter @diyar/mcp-alopeyk build
pnpm exec eslint packages/mcp-alopeyk
pnpm exec prettier --write packages/mcp-alopeyk
```

The tests mock `fetch` and the adapter. They never call Alopeyk and never place an order.

## Disclaimer

Alopeyk and its marks belong to their owner. This package is not affiliated with or endorsed
by Alopeyk. The API can change or be restricted at any time. Creating a delivery incurs real
charges and is done at your own risk. Use only your own account, keep your token secret, and
follow Alopeyk's terms of service.
