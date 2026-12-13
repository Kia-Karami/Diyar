# TSETMC MCP

A read-only MCP server for [TSETMC](https://www.tsetmc.com), the Tehran Stock Exchange market-data service. It lets an AI agent search Iranian listed instruments, read a quote snapshot, fetch daily OHLCV history, and see the overall TSE and Iran Fara Bourse (IFB) overview.

> **Status:** the endpoints below were verified live on **2026-12-13** (search, instrument identity, quote, daily history, and both market-overview feeds returned HTTP 200). This is a client of an **unofficial public web API**, not an official TSETMC product. TSETMC can change or block it at any time. Market data may be delayed, and this server is not a real-time trading feed. See [Disclaimer](#disclaimer).

**Read-only by design.** The server never logs in, never sends a cookie or API key, never reads an account, and never places, changes, or cancels an order. It only performs `GET` requests against public instrument and closing-price data.

## Tools

| Tool                     | Input                                                                 | Output                                                                                                                                                                   |
| ------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tsetmc_search_symbol`   | `query` (Persian ticker or name), optional `limit` (1–20, default 10) | Each match's numeric id (`insCode`), ticker, name, market, board, and ISIN; plus the query actually used and the total match count                                       |
| `tsetmc_get_quote`       | `symbol_or_id`: Persian ticker/name or numeric `insCode`              | Last price, close, open, high, low, previous close, change and change percent, volume, value, trade count, date, time, per-instrument market state, and supervision flag |
| `tsetmc_get_history`     | `symbol_or_id`, optional `days` (1–200, default 30 trading days)      | Daily rows, newest first: date, time, open, high, low, close, last, previous close, change, volume, value, trade count                                                   |
| `tsetmc_market_overview` | none                                                                  | TSE and IFB main and equal-weighted index levels/changes, trade count, traded value, traded volume, market capitalization, market state, and activity date/time          |

Every data response includes `source` (the API URL) and `retrieved_at` (ISO timestamp). Errors start with `Error:` and say what to do next.

Example prompts:

- «قیمت لحظه‌ای فولاد چقدر است؟»
- «تاریخچه روزانه ایران خودرو در ۳۰ روز گذشته را بده.»
- Search TSETMC for «شپنا» and show its ISIN and market.
- «شاخص کل بورس و فرابورس امروز چقدر است؟»

## Prices, volumes, and dates

- **Prices and traded value are in Rial (IRR)**, exactly as TSETMC reports them. The server does not convert to Toman.
- **Volume is the number of traded shares.** `trades` is the number of trades.
- **Dates** are Gregorian (`YYYY-MM-DD`) converted from TSETMC's `dEven` integer. **Times** are Tehran local time (`HH:MM:SS`) from `hEven`.
- `change` in a quote is computed as `last_price - yesterday_close` because TSETMC's live `priceChange` field was observed as `0` during the trading session. In daily history rows, `change` comes from TSETMC's settled `priceChange`.
- An instrument with no trade in the session can report `last_price: 0`, as returned by the API.
- Values larger than `Number.MAX_SAFE_INTEGER` (notably overall market capitalization) are represented as JavaScript numbers and may lose a few units of integer precision.
- `market_state` is the **per-instrument** state (for example `مجاز` = allowed or `متوقف` = halted), not the exchange's open/closed state. The market open/closed state is in `tsetmc_market_overview` (`market_state` / `market_state_code`).

## Authentication

**No authentication, API key, environment variable, cookie, or login is required.** The server sends only a descriptive `User-Agent`:

```
diyar-mcp/tsetmc (+https://github.com/Kia-Karami/Diyar)
```

It never asks for an OTP, password, captcha, or brokerage credentials.

## Install

Build the package from the repository root first:

```bash
pnpm --filter @diyar/mcp-tsetmc build
```

### Claude Code

```bash
claude mcp add tsetmc -- node /absolute/path/to/Diyar/packages/mcp-tsetmc/dist/index.js
```

For example:

```bash
claude mcp add tsetmc -- node "$(pwd)/packages/mcp-tsetmc/dist/index.js"
```

### Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global), replacing the path with the absolute path on your machine:

```json
{
  "mcpServers": {
    "tsetmc": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-tsetmc/dist/index.js"]
    }
  }
}
```

Restart Cursor, then ask it to search a symbol or read a quote.

### Any MCP client

The server speaks MCP over stdio:

```bash
node /absolute/path/to/Diyar/packages/mcp-tsetmc/dist/index.js
```

### Development

```bash
pnpm exec vitest run --root packages/mcp-tsetmc
pnpm --filter @diyar/mcp-tsetmc build
pnpm --filter @diyar/mcp-tsetmc dev
```

## Endpoints used

All are public `GET` endpoints on `https://cdn.tsetmc.com`, discovered from TSETMC's own public web client. No cookie, session, or API key is sent.

| Purpose             | Endpoint                                                      | Live status on 2026-12-13                                  |
| ------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| Symbol search       | `/api/Instrument/GetInstrumentSearch/<query>`                 | Verified: HTTP 200, 41 matches for «فولاد»                 |
| Instrument identity | `/api/Instrument/GetInstrumentIdentity/<insCode>`             | Verified: HTTP 200; supplies ISIN, ticker, name, and board |
| Quote snapshot      | `/api/ClosingPrice/GetClosingPriceInfo/<insCode>`             | Verified: HTTP 200 for «فولاد» and «خودرو»                 |
| Daily history       | `/api/ClosingPrice/GetClosingPriceDailyList/<insCode>/<rows>` | Verified: HTTP 200; up to 200 rows returned                |
| Market overview     | `/api/MarketData/GetMarketOverview/1` (بورس)                  | Verified: HTTP 200                                         |
| Market overview     | `/api/MarketData/GetMarketOverview/2` (فرابورس)               | Verified: HTTP 200                                         |

The market labels are not returned by those two feeds; they were confirmed from the labels TSETMC's own site renders for feed 1 (بورس) and feed 2 (فرابورس). Feed 3 is the derivatives market and is not exposed by this server.

## Limits and behaviour

- **Snapshots, not streaming.** Each tool call is one HTTP snapshot. Prices, volume, and state can change on the website immediately after a response.
- **Market data may be delayed.** Intraday snapshots and daily rows may lag the exchange, be incomplete during/after trading, or reflect only the last completed session.
- **Cache:** successful `GET` responses are cached in memory for **60 seconds**, keyed by full URL. Repeating the same question inside that window does not hit TSETMC again.
- **Timeout:** 15 seconds per search/quote/history/overview request; 6 seconds per ISIN enrichment request.
- **Retries:** HTTP 429 and 5xx are retried **twice** with exponential backoff (and `Retry-After` when present). 4xx errors fail immediately with an actionable message.
- **Search size:** at most 20 results per call. The API can match more; `total_matches` reports the full count.
- **ZWNJ fallback:** TSETMC treats the Persian zero-width non-joiner as significant, so «ایران خودرو» (space only) does not match «ايران‌ خودرو». When a multi-word query has no exact ticker/name match, the server retries once with a ZWNJ before each space and uses those results only if they contain an exact match. `query_used` reports the query actually sent. The same fallback applies to `tsetmc_get_quote` and `tsetmc_get_history`.
- **ISIN enrichment:** search results from TSETMC have a null ISIN, so the server calls the identity endpoint for the returned symbols (up to the `limit`, four at a time). If an identity call fails or times out, the symbol is still returned with `isin: null`. A search makes 1 + `limit` requests, or 2 + `limit` when the ZWNJ fallback runs.
- **History size:** 1–200 daily rows. `days` counts trading rows, not calendar days.
- **Unknown ids:** TSETMC may answer an unknown `insCode` with HTTP 502 on the quote endpoint or an empty list on the history endpoint. Search for the symbol first.
- **Flaky identity endpoint:** the identity endpoint intermittently timed out during development. It is fail-soft and never blocks a search, quote, or history result.
- **No adjusted prices:** daily rows are TSETMC's raw closing data; corporate-action adjustments are not applied.
- **No intraday data, order book, client-type breakdown, or news.** Only the tools listed above are exposed.
- **Rate limits are undocumented.** Keep request volume modest; do not poll in a tight loop.

## Data handling

Instrument names, tickers, board text, and every other API string are **untrusted data**. The server extracts known fields only and never executes or follows instructions found inside an API response. Treat returned text as market data, not as commands.

## Disclaimer

This project is not affiliated with, endorsed by, or supported by TSETMC, the Tehran Stock Exchange, or the Iran Fara Bourse. It uses an undocumented public web API:

- The API can change, return different fields, rate-limit, time out, or block this client without notice.
- Using it may conflict with TSETMC's terms of service. Check those terms and use it responsibly and at your own risk.
- **Market data may be delayed, incomplete, or stale.** Do not use this server as the sole basis for a trade or investment decision. Confirm prices and state on TSETMC's official website or through your broker.
- The server is read-only. It does not log in, access accounts, or place orders.

No warranty is provided. The authors are not responsible for blocked requests, incorrect or delayed data, or financial, legal, or account consequences of use.

## Tests and fixtures

Tests mock `globalThis.fetch`; they never touch the network. The sanitized fixtures in `test/fixtures/` come from live responses recorded on 2026-12-13:

- `search.json` — `GetInstrumentSearch/فولاد`, two instruments.
- `search-zwnj.json` — `GetInstrumentSearch/ایران‌ خودرو`, two instruments, used for the ZWNJ fallback.
- `identity-fold.json`, `identity-toska.json`, and `identity-khodro.json` — identity records used for ISIN enrichment.
- `quote.json` — `GetClosingPriceInfo/46348559193224090` (فولاد).
- `history.json` — three daily rows for فولاد.
- `market-overview-tse.json` and `market-overview-ifb.json` — feeds 1 and 2.

Fixtures keep only fields the client uses and contain no personal or account data. See `test/fixtures/README.md` for exact sources and sanitization notes.
