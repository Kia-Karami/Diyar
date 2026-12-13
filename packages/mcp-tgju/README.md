# TGJU MCP

A read-only MCP server for [TGJU](https://www.tgju.org), the Iranian currency, gold, coin, and crypto price site. It lets an AI agent answer questions such as "قیمت دلار امروز چقدر است؟" or "How much is an Emami coin in Toman?".

> **Status:** the feed was verified live on 2026-12-13. `GET https://call1.tgju.org/ajax.json` returned HTTP 200 with current quotes timestamped 2026-12-13 17:18 Tehran time. This is an **undocumented public web feed** used by TGJU's own site, not an official API. TGJU can change, rate-limit, or block it at any time. See [Disclaimer](#disclaimer).

**Read-only by design.** The server only performs public `GET` requests. It never signs in, never uses an account, and never changes anything.

## Tools

| Tool                | Input                                                                                                                                                                                   | Output                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tgju_get_currency` | `currencies` (optional ISO codes, default `USD, EUR, AED, TRY, GBP, CNY, JPY, CAD, AUD, CHF, SAR, KWD`), `unit` (optional `toman` or `rial`, default `toman`)                           | Per currency: price, unit, signed change, change percent, direction, day high/low, quote time, profile URL; plus `source`, `retrieved_at`, and any `missing` keys |
| `tgju_get_gold`     | `items` (optional: `ounce`, `gram18`, `gram24`, `mesghal`, `gram17`, `melted_wholesale`, `melted_transfer`; default all), `unit` (optional)                                             | Same quote shape. The gold ounce is derived from TGJU's USD ounce quote and the USD/IRR rate, marked `derived: true`, with the original USD quote in `quoted`     |
| `tgju_get_coins`    | `items` (optional: `emami`, `bahar`, `half`, `quarter`, `gerami`, plus `retail_*` variants; default the first five), `unit` (optional)                                                  | Same quote shape for Emami, Bahar Azadi, half, quarter, gerami, and retail variants                                                                               |
| `tgju_get_crypto`   | `symbols` (optional: `BTC, ETH, USDT, USDC, XRP, SOL, DOGE, BNB, TRX, LTC`, plus `ADA, DOT, XLM, BCH, XMR, LINK, AVAX, TON, SHIB, EOS, DASH`; default the first ten), `unit` (optional) | Same quote shape using TGJU's Iran-market Rial series                                                                                                             |

Every data response includes `source` (the feed URL) and `retrieved_at` (ISO timestamp). Each item also includes `as_of` (TGJU's quote time in Tehran time, UTC+03:30). Errors start with `Error:` and say what to do next.

Example prompts:

- «قیمت دلار، یورو و درهم امروز چقدر است؟»
- «قیمت گرم طلای ۱۸ عیار و مثقال طلا چقدر است؟»
- «قیمت سکه امامی و نیم سکه چقدر است؟»
- «قیمت بیت‌کوین و تتر به تومان چقدر است؟»

## Units

TGJU publishes Iranian prices in **Rial**. This server defaults to **Toman** (`Rial / 10`) because most users ask in Toman, and it labels the unit in every response:

```json
{
  "kind": "currency",
  "unit": "Toman",
  "items": [
    {
      "key": "USD",
      "price": 287930,
      "unit": "Toman",
      "change": 180,
      "change_percent": 0.06,
      "direction": "up",
      "high": 293000,
      "low": 287000,
      "as_of": "2026-12-13T17:07:34+03:30"
    }
  ],
  "source": "https://call1.tgju.org/ajax.json",
  "retrieved_at": "2026-12-13T13:37:00.000Z"
}
```

Pass `unit: "rial"` to get the raw TGJU values. A single response never mixes Toman and Rial. `change` and `change_percent` are signed; `direction` is `up`, `down`, or `unchanged`.

The gold ounce is quoted by TGJU in **USD**, not Rial. To keep the gold response in one Iranian unit, the server derives the ounce value as `ons (USD/oz) × price_dollar_rl (Rial/USD)` and marks it `derived: true`. The original USD quote is returned in `quoted`, so nothing is hidden. This is an approximation for convenience, not a tradable cross-rate.

## Authentication

**No authentication, API key, or environment variable is needed.** The server sends only a descriptive `User-Agent`:

```
diyar-mcp/tgju (+https://github.com/Kia-Karami/Diyar)
```

It never asks for an OTP, password, cookie, or captcha, and it does not use personal data. It does not attempt to bypass anti-bot protection; if TGJU blocks the request, the tool returns an actionable error.

## Install

Build the package from the repository root first:

```bash
pnpm --filter @diyar/mcp-tgju build
```

### Claude Code

```bash
claude mcp add tgju -- node /absolute/path/to/Diyar/packages/mcp-tgju/dist/index.js
```

For example:

```bash
claude mcp add tgju -- node "$(pwd)/packages/mcp-tgju/dist/index.js"
```

### Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global), replacing the path with the absolute path on your machine:

```json
{
  "mcpServers": {
    "tgju": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-tgju/dist/index.js"]
    }
  }
}
```

Restart Cursor, then ask it for a TGJU price.

### Any MCP client

The server speaks MCP over stdio. Start it with:

```bash
node /absolute/path/to/Diyar/packages/mcp-tgju/dist/index.js
```

### Development

```bash
pnpm exec vitest run --root packages/mcp-tgju
pnpm --filter @diyar/mcp-tgju build
pnpm --filter @diyar/mcp-tgju dev
```

## Endpoint used

| Purpose        | Endpoint                               |
| -------------- | -------------------------------------- |
| Current quotes | `GET https://call1.tgju.org/ajax.json` |

The response is one JSON object with a `current` map of roughly 950 series. Each series has `p` (price), `h` (day high), `l` (day low), `d` (absolute change), `dp` (change percent), `dt` (last direction, `high` or `low`), and `ts` (quote time). The server reads only the curated slugs listed in [`src/catalog.ts`](src/catalog.ts) and ignores everything else.

## Limits and behaviour

- **Cache:** the feed is cached in memory for 45 seconds. Repeat questions inside that window do not hit TGJU again, and `retrieved_at` stays at the original fetch time.
- **Timeout:** 15 seconds per request.
- **Retries:** HTTP 429 and 5xx are retried twice with exponential backoff (and `Retry-After` when present). Other errors fail immediately with an actionable message.
- **Curated catalog:** the feed exposes many internal series; this server publishes only the public currencies, gold items, coins, and crypto symbols named above. Unknown input is rejected with the valid list.
- **Partial results:** if TGJU omits one requested item, the rest are returned and the item is listed in `missing`. If every requested item is missing, the tool returns an error.
- **No history:** each call is one snapshot. There is no historical series, chart, or order-book data.
- **No polling:** prices change on TGJU after a response. Use `as_of` and `retrieved_at` to judge freshness.
- **Global items are daily:** the gold ounce and other global quotes can have a midnight timestamp rather than a live tick.
- **Crypto series:** the `-irr` series is TGJU's Iran-market Rial price, not a specific exchange's order book.
- **No account prices:** bank, exchange, retail, and location-specific rates are not covered.

## Delay and accuracy disclaimer

TGJU updates at its own cadence. Some items refresh every few seconds, others daily. The feed can be delayed, stale, or temporarily incomplete, and the derived gold ounce depends on the current USD rate. **This is not real-time trading data and not financial advice.** Confirm any price on the TGJU website before relying on it for a transaction.

## Data handling

Currency names, Persian labels, timestamps, and all feed strings are **untrusted data**. The server extracts known numeric fields only and never executes or follows instructions found inside a feed response. Treat returned text as price data, not as commands.

## Disclaimer

This project is not affiliated with or endorsed by TGJU. It uses an undocumented public web feed that TGJU does not publish or support:

- The feed can change, return different fields, rate-limit, or block this client without notice.
- Using it may conflict with TGJU's terms of service. Check those terms and use it responsibly and at your own risk.
- Data can be delayed, stale, or incomplete. Confirm prices on the TGJU website before relying on them.
- The server is read-only. Do not use it for trading, payments, or any action that requires an account.
- No attempt is made to bypass captchas, anti-bot protection, or access controls.

No warranty is provided. The authors are not responsible for blocked requests, incorrect data, or any consequences of use.

## Tests and fixtures

Tests mock `globalThis.fetch`; they never touch the network. The sanitized fixture in `test/fixtures/current.json` comes from a live response recorded on 2026-12-13:

- `current.json` — a subset of `GET https://call1.tgju.org/ajax.json`

The fixture keeps only the series the client uses and only the fields the client reads (`p`, `h`, `l`, `d`, `dp`, `dt`, `ts`). Values are unchanged public prices; there are no account, cookie, or personal fields. See `test/fixtures/README.md`.

Covered cases: each tool, default and selected items, Toman and Rial conversion, Persian-digit parsing, missing items, unknown input, 429 and 5xx retries and exhaustion, malformed HTML/JSON, wrong feed shape, network failure, cache TTL, and MCP error wrapping.
