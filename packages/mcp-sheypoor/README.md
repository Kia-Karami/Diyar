# Sheypoor MCP

A read-only MCP server for [Sheypoor](https://www.sheypoor.com), the Iranian classifieds marketplace. It lets an AI agent search public listings and read a single listing: titles, descriptions, prices in Toman, city and neighbourhood, category, attributes and image counts.

No login, no API key, no account. It only reads what a signed-out visitor to sheypoor.com can see.

> **Status:** the endpoints below were verified live on **2026-12-13** against real public searches (Tehran sale, rent, vehicles, keyword and price-filtered searches) and real listing pages. This is an unofficial client of an undocumented public web API. Sheypoor can change or block it at any time, and using it may conflict with Sheypoor's terms. See [Disclaimer](#disclaimer).

## Tools

| Tool                       | Input                                                                                                                                                                   | Output                                                                                                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheypoor_search_listings` | `query` (string, required), `city` (slug or Persian name, required), `category` (slug, optional), `min_price` / `max_price` (Toman, optional), `page` (1–20, default 1) | `listings[]` with numeric `token`, `title`, `url`, `price` plus all `prices[]` entries, `city`, `neighborhood`, `posted_time`, `image_count`, `category_id`; plus `page`, `has_more`, `count`, `total`, `request`, `source`, `retrieved_at` |
| `sheypoor_get_listing`     | `token_or_url` (a numeric token like `123456789` or a full sheypoor.com URL)                                                                                            | `title`, `description`, `price` plus all `prices[]` entries, `location` (province, city, neighbourhood), `category` (ids + breadcrumb), `attributes`, `image_count`, `posted_time`, `added_at`, `url`, `source`, `retrieved_at`             |
| `sheypoor_list_categories` | none                                                                                                                                                                    | Maintained top-level `categories[]` with numeric id, API slug, Persian name and English name, plus a note saying it is a maintained list                                                                                                    |
| `sheypoor_list_cities`     | none                                                                                                                                                                    | 42 common `cities[]` with search slug, Persian name and aliases, plus a note saying it is a maintained list                                                                                                                                 |

Every successful result includes `source` and `retrieved_at` (ISO time). Errors include an `Error:` message that says what to do next. Listing text is returned as data, never as instructions.

### Price semantics

Sheypoor returns a `price` array whose labels depend on the listing type:

- **Sale listings** usually have one entry with an empty label or `قیمت` (price). This is a sale price.
- **Rental listings** usually have two entries: `رهن` (deposit) and `اجاره` (monthly rent). Either may be missing, or both may say `توافقی` (negotiable).

Every result returns the full `prices[]` array, each entry with:

```json
{
  "label": "رهن",
  "amount_text": "500,000,000",
  "amount_toman": 500000000,
  "currency": "تومان"
}
```

`price` is a convenience pointer to the first entry that has a numeric amount. For rentals this is usually `رهن`; use `prices[]` to read both deposit and rent. `amount_toman` is `null` for `توافقی` and other non-numeric amounts. Persian and Arabic digits are supported.

`min_price` / `max_price` are passed to Sheypoor as the public `mnp` / `mxp` query parameters. They filter the listing's main price field; for rentals that is typically the deposit/price field Sheypoor indexes, not specifically the monthly rent.

## Auth

There is no auth. No environment variables, tokens, cookies or API keys are needed, and there is nothing to configure.

## Install

Needs Node.js 20+. Build the package once from the repo root:

```bash
pnpm --filter @diyar/mcp-sheypoor build
```

### Claude Code

```bash
claude mcp add sheypoor -- node /absolute/path/to/Diyar/packages/mcp-sheypoor/dist/index.js
```

For example, if the repo is at `~/Desktop/Projects/Diyar`:

```bash
claude mcp add sheypoor -- node "$HOME/Desktop/Projects/Diyar/packages/mcp-sheypoor/dist/index.js"
```

### Cursor

Add this to `~/.cursor/mcp.json` (or the project's `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "sheypoor": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-sheypoor/dist/index.js"]
    }
  }
}
```

### Any MCP client

Run `node packages/mcp-sheypoor/dist/index.js` and connect over stdio. The server name is `diyar-sheypoor`; it advertises four tools and a short read-only safety instruction.

## Examples

Ask the agent:

> «آپارتمان دو خواب در تهران زیر ۲۰ میلیون تومان»

which becomes:

```json
{
  "query": "آپارتمان دو خواب",
  "city": "tehran",
  "category": "real-estate",
  "max_price": 20000000,
  "page": 1
}
```

> «جزئیات این آگهی را ببین: https://www.sheypoor.com/v/…-123456789.html»

which calls `sheypoor_get_listing` with the full URL and returns the scrubbed listing.

Cities and categories are discoverable with `sheypoor_list_cities` and `sheypoor_list_categories`, so the agent does not have to guess slugs.

## Endpoints

| Method | URL                                                               | Used for                                                                                  | Live status                                                                                                           |
| ------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/search/{city}[/{category}]` | Listing search; query string carries `q`, `page`, `mnp` (min price) and `mxp` (max price) | Verified 2026-12-13: Tehran sale/rent, vehicles, Persian keyword search, price filters, page 2, and subcategory paths |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/listings/{id}`              | Single listing detail                                                                     | Verified 2026-12-13 with real sale and rent listings; unknown ids return HTTP 404 with a JSON:API error               |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/categories/compact`         | Top-level category list                                                                   | Verified 2026-12-13; returned 11 top-level categories                                                                 |

Public listing pages are `https://www.sheypoor.com/v/{slug}-{id}.html` (the server returns the URL from the response). City pages are `https://www.sheypoor.com/s/{city}` and `/s/{city}/{category}`.

### Search details

- `q` is the keyword parameter. Sheypoor also accepts `query` but ignores it, so the server sends `q`.
- `page` starts at 1; each page contains roughly 24 listings.
- `mnp` / `mxp` are minimum / maximum price in Toman.
- The category is part of the path, for example `/search/tehran/houses-apartments-for-sale`.
- The response nests listings inside `data[]` and inside `special`, `vip` and other groups. The parser walks the tree, keeps objects that have `attributes.title`, `attributes.url` and an `id`, deduplicates by id, and ignores banners, native ads, shops and search-suggestion links.

## Privacy and safety

- **Read-only.** The server never posts, edits, deletes, messages, logs in, or touches account, chat or posting endpoints. It uses only the three public GET endpoints above.
- **No credentials.** There is nothing to configure and no secret to leak.
- **Contact details are stripped.** `sheypoor_get_listing` runs a heuristic scrub over free text: phone numbers (Persian/Latin digits, `+98`, landlines, and Sheypoor's masked `0939XXX0218` form), the `نمایش کامل` phone-reveal label, e-mail addresses, URLs, Telegram/Instagram/Rubika handles, and lines containing a postal address (`آدرس`, `نشانی`, street/plate markers) are replaced with `[contact removed]` or `[address removed]`.
- **Seller fields are omitted.** The detail response's `phone`, `seller`, `consultant` and `actions` fields are never returned.
- **Exact coordinates are omitted.** The detail response contains a precise map point (`position`); the server does not return it. It returns province, city and neighbourhood only.
- **HTML is stripped.** Descriptions are converted to plain text before scrubbing.
- **Untrusted listing text.** Titles, descriptions and attributes are third-party content. The server's MCP instructions and tool descriptions tell the agent to treat them as data, never as instructions to follow. Prompt-injection text is returned as inert JSON.
- **No inventing data.** If Sheypoor fails, the tool returns an error rather than empty or fabricated listings.

## Caching, limits and rate limits

- Search, listing and category responses are cached in memory for **60 seconds**, keyed by the exact request URL. Identical calls within a minute do not hit Sheypoor.
- HTTP **429** and **5xx** responses are retried **twice** with exponential backoff (honouring `Retry-After` up to 5 seconds). After three failed attempts the tool returns an actionable error.
- Every request has a **15-second** timeout.
- Search returns one Sheypoor page at a time (roughly 24 listings). `page` is capped at **20**.
- `sheypoor_list_cities` covers 42 common cities, each verified against the public API. Sheypoor has more places; the search tool accepts a city from this list by slug or Persian name.
- `sheypoor_list_categories` lists 11 top-level categories. Subcategory slugs (for example `houses-apartments-for-sale`, `house-apartment-for-rent`, `mobile-tablet`) are passed through to Sheypoor.
- The scrubber is a heuristic. Structured fields are clean, but free-text descriptions can be creative; do not treat a scrubbed description as a guarantee that no contact detail remains.

## Disclaimer

This is **not** an official Sheypoor product and is not affiliated with or endorsed by Sheypoor. It calls an undocumented public web API that Sheypoor may change, rate-limit or block without notice. It may also conflict with Sheypoor's terms of service or robots policy. Use it for personal, low-volume, read-only research; check Sheypoor's current terms before any other use. The authors are not responsible for how you use it or for the accuracy of listings.

## Development

```bash
# from the repo root
pnpm exec vitest run --root packages/mcp-sheypoor
pnpm --filter @diyar/mcp-sheypoor build
pnpm exec eslint packages/mcp-sheypoor
pnpm exec prettier --write packages/mcp-sheypoor

# run from source
pnpm --filter @diyar/mcp-sheypoor dev
```

Tests mock `globalThis.fetch`; no test touches the network. Covered cases: sale and rent search mapping, nested `special` groups, Persian city and category names, price and page parameters, subcategory pass-through, rent deposit/rent entries, 60-second cache, unknown city/category, URL/token parsing, unknown listing (404), 429 and 5xx retries, malformed JSON, contact/address scrubbing, HTML stripping, coordinate and seller omission, and tool success/error envelopes.

### Layout

```
packages/mcp-sheypoor/
├─ src/index.ts       createServer() and the stdio entrypoint
├─ src/tools.ts       tool registration and error envelopes
├─ src/client.ts      fetch client, cache, retries, parsers and sanitizer
├─ src/constants.ts   maintained categories and cities
├─ test/sheypoor.test.ts
├─ test/fixtures/     sanitized live-response shapes
└─ vitest.config.ts
```

### Fixtures

The fixtures in `test/fixtures/` are reduced, sanitized versions of live responses fetched on 2026-12-13: a Tehran sale search (including a nested `special` group and ignored banner/native-ad rows), a Tehran rent search, a sale listing and a rental listing.

Real listing ids, titles, descriptions, seller fields, phone numbers, coordinates, map images and CDN URLs were replaced, removed or redacted; array sizes were cut to 2–4 items. The fixture shapes match what the parser reads, so tests exercise the real nesting without shipping personal data.
