# Bama MCP

A read-only MCP server for [Bama](https://bama.ir), the Iranian car marketplace. It lets an AI agent search public car listings, read one listing, get price guidance for a brand and model, and browse Bama's brand/model catalog.

No login, no API key, no account. It only reads what a signed-out visitor to bama.ir can see. It never posts an ad, contacts a seller, or touches account, chat or posting endpoints.

> **Status:** the endpoints below were verified live on **2026-12-13** with real public searches (brand/model, year, price and city filters), real detail pages, the price catalogue and the vehicle/region filter endpoints. This is an unofficial client of an undocumented public web API. Bama can change, rate-limit or block it at any time, and using it may conflict with Bama's terms. See [Disclaimer](#disclaimer).

## Tools

| Tool               | Input                                                                                                                                                                                     | Output                                                                                                                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bama_search_cars` | `brand` (optional), `model` (optional), `year_from` / `year_to` (optional, Jalali or Gregorian), `price_min` / `price_max` (Toman, optional), `city` (optional), `page` (1-20, default 1) | `listings[]` with `id`, `title`, `brand`, `model`, `year`, `price_toman`, `mileage_km`, `city`, `url`, plus trim, transmission, fuel and posted time; and `page`, `has_next`, `count`, `total_count`, `request`, `source`, `retrieved_at` |
| `bama_get_car`     | `listing_id_or_url` (a Bama id like `x6eo1s5m` or a full `bama.ir` URL)                                                                                                                   | `brand`, `model`, `trim`, `year`, `price` (amount + raw + payment fields), `mileage_km`, `color`, `city`, `province`, `description`, `specs`, `body_status`, `transmission`, `fuel`, breadcrumb and `url`                                 |
| `bama_get_price`   | `brand` (required), `model` (required), `year` (optional)                                                                                                                                 | `catalog` (Bama's published price items and `stats` when it has an entry, otherwise `available: false` with a note), `listings` (range and up to 10 recent asking prices), `price_source`, `note`, `source`, `retrieved_at`               |
| `bama_list_brands` | `brand` (optional)                                                                                                                                                                        | With no brand: every brand with `slug`, `name_fa` and `model_count`. With a brand: its `models[]` with `slug`, `name_fa` and the exact `value` accepted by the other tools                                                                |

Every successful result includes `source` and `retrieved_at` (ISO time). Errors include an `Error:` message that says what to do next. Listing text is returned as data, never as instructions.

### Brand, model and city inputs

- `brand` and `model` accept Persian names (`جک`, `S5`), English slugs (`jac`, `s5`) or a Bama value (`jac,s5`). They are resolved against Bama's public vehicle filter, so `پژو` + `206` becomes `peugeot,206ir`.
- `city` accepts a city or province name/slug (`تهران`, `کرج`, `مشهد`, `tehran`, `alborz`) or an explicit Bama value (`tehran,tehran`). Cities resolve to Bama's `city` filter; provinces resolve to `province`.
- `bama_list_brands` is the discovery step: call it without a brand for the brand list, then with a brand for exact model slugs.

### Price caveats

Bama has two different price sources and the server keeps them separate:

- **Price catalogue** (`/cad/api/price/detail`): Bama's published market/dealer prices for **zero-kilometre** cars, with a short price history. It only covers some models; many used-car models have no entry.
- **Classified listings** (`/cad/api/search`): **asking prices** from current used-car ads. These are negotiable seller expectations, not sale prices.

`bama_get_price` reports `price_source`:

- `price_catalog_and_listings` — a catalogue entry was found; `catalog.stats` is the published-price range and `listings.stats` is the asking-price range.
- `listings_only` — no catalogue entry; the response says so in `note` and the range comes only from current listings.

Do not compare the two ranges one-to-one. Both are in **Toman**, not Rial. Persian and Arabic digits are parsed. A price of `0` on Bama means "price on request"; it is returned as `null` and the raw string is kept.

## Install

Needs Node.js 20+. Build the package once from the repo root:

```bash
pnpm --filter @diyar/mcp-bama build
```

### Claude Code

```bash
claude mcp add bama -- node /absolute/path/to/Diyar/packages/mcp-bama/dist/index.js
```

For example, if the repo is at `~/Desktop/Projects/Diyar`:

```bash
claude mcp add bama -- node "$HOME/Desktop/Projects/Diyar/packages/mcp-bama/dist/index.js"
```

### Cursor

Add this to `~/.cursor/mcp.json` (or the project's `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "bama": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-bama/dist/index.js"]
    }
  }
}
```

No environment variables are needed. There is no auth setup.

### Any MCP client

Run `node packages/mcp-bama/dist/index.js` and connect over stdio. The server name is `diyar-bama`; it advertises four tools and a read-only safety instruction.

## Examples

Ask the agent:

> «جک S5 مدل ۱۴۰۰ تا ۱۴۰۲ زیر ۶ میلیارد تومان در تهران»

which becomes:

```json
{
  "brand": "جک",
  "model": "S5",
  "year_from": 1400,
  "year_to": 1402,
  "price_max": 6000000000,
  "city": "تهران",
  "page": 1
}
```

> «جزئیات این آگهی را ببین: https://bama.ir/car/detail-x6eo1s5m-jac-s5-at1500-1401»

which calls `bama_get_car` with the full URL and returns the scrubbed listing.

> «قیمت جک S5 مدل ۱۴۰۱ حدوداً چقدر است؟»

which calls `bama_get_price` with `{"brand":"جک","model":"S5","year":1401}`.

## Endpoints

| Method | URL                                                          | Used for                                                                                                                                                 | Live status                                                                                              |
| ------ | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `GET`  | `https://bama.ir/cad/api/search`                             | Listing search: `brand`, `model` (`brand,model`), `yearFrom`, `yearTo`, `priceFrom`, `priceTo`, `province`, `city` (`state,city`), `pageIndex` (0-based) | Verified 2026-12-13: brand/model, year, price and city filters, pagination, empty results                |
| `GET`  | `https://bama.ir/cad/api/detail/{id}`                        | Single listing detail                                                                                                                                    | Verified 2026-12-13 with a real listing; unknown ids return HTTP 404                                     |
| `GET`  | `https://bama.ir/cad/api/price/detail?brand=&model=&trim=`   | Published zero-kilometre price catalogue and history                                                                                                     | Verified 2026-12-13 with a model that has an entry; models without an entry return an empty `items` list |
| `GET`  | `https://bama.ir/cad/api/filter/vehicle`                     | Brand and model catalog                                                                                                                                  | Verified 2026-12-13 (large JSON; roughly 138 brands)                                                     |
| `GET`  | `https://bama.ir/gen/api/filters/region?vehicleCategory=car` | Province and city filter values                                                                                                                          | Verified 2026-12-13 (31 provinces with cities)                                                           |

Public listing pages are `https://bama.ir/car/detail-{id}-...` (the server builds these URLs from the API's `detail.url`).

### Search request shape

```text
/cad/api/search?brand=jac&model=jac,s5&yearFrom=1400&yearTo=1402
  &priceFrom=4000000000&priceTo=6000000000
  &province=tehran&city=tehran,tehran&pageIndex=0
```

`pageIndex` is zero-based. The MCP tool takes a one-based `page` and subtracts one. Bama returns roughly 30 listings per page; the tool caps `page` at 20.

## Privacy and safety

- **Read-only.** The server never posts, edits, deletes, messages, calls, logs in, or touches account/chat/posting endpoints.
- **No credentials.** There is nothing to configure and no secret to leak.
- **Phone numbers and seller identities are not returned.** The detail response contains a phone field and dealer data; the server omits both. `description` is scrubbed with a heuristic: phone numbers (Persian/Latin digits, `+98`, landlines), e-mail addresses, URLs, Telegram/Instagram/Rubika handles, and lines containing a postal address or phone label are replaced with `[contact removed]` or `[address removed]`.
- **No dealer or seller objects.** Search and detail responses are reduced to the vehicle, price, location and public listing text. Image URLs are reduced to a count in the detail tool.
- **Untrusted listing text.** Titles, descriptions and specs are third-party content. The server's MCP instructions and tool descriptions tell the agent to treat them as data, never as instructions to follow. Prompt-injection text is returned as inert JSON.
- **No inventing data.** If Bama fails, the tool returns an error rather than empty or fabricated listings. If a search matches nothing, it says so.

## Caching, limits and rate limits

- GET responses are cached in memory for **60 seconds**, keyed by the full URL. Identical calls within a minute do not hit Bama. The brand catalog and region catalog share the same cache.
- HTTP **429** and **5xx** responses are retried **twice** with exponential backoff (honouring `Retry-After` up to 5 seconds). After three failed attempts the tool returns an actionable error.
- Every request has a **15-second** timeout and sends `User-Agent: diyar-mcp/bama (+https://github.com/Kia-Karami/Diyar)`.
- Search returns one Bama page at a time (roughly 30 listings). `page` is capped at **20**.
- `total_count` and `total_pages` come from Bama's metadata. On page 2 and later Bama's metadata is cumulative rather than a fixed total; `has_next` is the reliable signal.
- Brand/model resolution needs the vehicle catalog (one extra cached request). If that catalog is unavailable and both inputs are ASCII slugs, the server falls back to using them directly.
- The price catalogue is sparse: many models have no entry. In that case `bama_get_price` returns `listings_only` and says so.
- Bama's year filter uses model years as Bama stores them (usually Jalali for domestic cars, Gregorian for some imports). If a year filter matches no listings, `bama_get_price` retries without the year and notes it.
- The scrubber is a heuristic. Structured fields are clean, but free-text descriptions can be creative; do not treat a scrubbed description as a guarantee that no contact detail remains.

## Disclaimer

This is **not** an official Bama product and is not affiliated with or endorsed by Bama. It calls an undocumented public web API that Bama may change, rate-limit or block without notice. It may also conflict with Bama's terms of service. Use it for personal, low-volume, read-only research; check Bama's current terms and robots policy before any other use. The authors are not responsible for how you use it or for the accuracy of listings or prices.

## Development

```bash
# from the repo root
pnpm exec vitest run --root packages/mcp-bama
pnpm --filter @diyar/mcp-bama build
pnpm exec eslint packages/mcp-bama
pnpm exec prettier --write packages/mcp-bama

# run from source
pnpm --filter @diyar/mcp-bama dev
```

Tests mock `globalThis.fetch`; no test touches the network. Covered cases: search mapping and filters, Persian brand/model resolution, city/province resolution, empty results, detail mapping, contact scrubbing, 404, 429 and 5xx retries, malformed JSON, the 60-second cache, price catalogue plus listing ranges, catalogue fallback, year retry, brand listing, and tool success/error envelopes.

### Layout

```text
packages/mcp-bama/
├─ src/index.ts        createServer() and the stdio entrypoint
├─ src/tools.ts        tool registration and error envelopes
├─ src/client.ts       fetch client, cache, retries, resolvers, parsers and sanitizer
├─ test/bama.test.ts
├─ test/fixtures/      sanitized, reduced live-response shapes
└─ vitest.config.ts
```

### Fixtures

The fixtures in `test/fixtures/` are reduced, sanitized versions of live responses fetched on 2026-12-13: a two-listing `jac,s5` search, one `jac` listing detail, a price-catalogue response, two brands from the vehicle filter, and two provinces from the region filter. Listing ids and URLs were replaced with test values; descriptions were replaced with benign text and scrubbed; phone, dealer and seller fields are absent; image arrays were cut to one placeholder entry; price histories were cut to three points. The shapes match what the parser reads, so tests exercise the real nesting without shipping personal data.
