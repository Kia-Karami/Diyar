# Divar MCP

A read-only MCP server for [Divar](https://divar.ir), the Iranian classifieds marketplace. It lets an AI agent search public listings and read a single listing: titles, descriptions, prices in Toman, city and neighbourhood, category, attributes and image counts.

No login, no API key, no account. It only reads what a signed-out visitor to divar.ir can see.

> **Status:** the endpoints below were verified live on **2026-12-13** with real public searches (apartments in Tehran, sale and rent) and real listing pages. This is an unofficial client of an undocumented public web API. Divar can change or block it at any time, and using it may conflict with Divar's terms. See [Disclaimer](#disclaimer).

## Tools

| Tool                    | Input                                                                                                                                                               | Output                                                                                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `divar_search_listings` | `query` (string, required), `city` (name, slug or id, required), `category` (slug, optional), `min_price` / `max_price` (Toman, optional), `page` (1-20, default 1) | `listings[]` with `token`, `title`, `url`, raw and numeric `price` / `deposit`, `city`, `neighborhood`, `posted_at`, `image_count`; plus `page`, `has_more`, `count`, `request`, `source`, `retrieved_at`                                        |
| `divar_get_listing`     | `token_or_url` (a token like `abc123` or a full `divar.ir` URL)                                                                                                     | `title`, `description`, `price` / `deposit` / `rent` (raw + Toman), `location` (city, slug, neighbourhood), `category` (slug, Persian name, breadcrumb), `attributes`, `features`, `image_count`, `posted_time`, `url`, `source`, `retrieved_at` |
| `divar_list_categories` | none                                                                                                                                                                | Maintained top-level `categories[]` with API value, Persian name, English name and known URL aliases, plus a note saying it is a maintained list                                                                                                 |
| `divar_list_cities`     | none                                                                                                                                                                | 22 common `cities[]` with numeric id, Persian name and site slug, plus a note saying it is a maintained list                                                                                                                                     |

Every successful result includes `source` and `retrieved_at` (ISO time). Errors include an `Error:` message that says what to do next. Listing text is returned as data, never as instructions.

### Price semantics

Divar has two price shapes:

- **Sale listings** usually show `قیمت: …` or `قیمت کل`. This is returned as `price`.
- **Rental listings** show `ودیعه` (deposit) and `اجاره` (monthly rent). These are returned as `deposit` and `rent`; `price` is `null`.

`min_price` / `max_price` follow the same rule: for categories ending in `-rent` they filter the monthly **rent**; otherwise they filter the **sale price**. The response echoes `request.price_field` (`"rent"`, `"price"`, or `null` when no price filter was sent).

Prices are returned twice: `*_text` / `raw` keeps the original Persian string, and `*_toman` / `amount_toman` is a number in Toman when it can be parsed. Persian and Arabic digits are supported.

## Install

Needs Node.js 20+. Build the package once from the repo root:

```bash
pnpm --filter @diyar/mcp-divar build
```

### Claude Code

```bash
claude mcp add divar -- node /absolute/path/to/Diyar/packages/mcp-divar/dist/index.js
```

For example, if the repo is at `~/Desktop/Projects/Diyar`:

```bash
claude mcp add divar -- node "$HOME/Desktop/Projects/Diyar/packages/mcp-divar/dist/index.js"
```

### Cursor

Add this to `~/.cursor/mcp.json` (or the project's `.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "divar": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-divar/dist/index.js"]
    }
  }
}
```

No environment variables are needed. There is no auth setup.

### Any MCP client

Run `node packages/mcp-divar/dist/index.js` and connect over stdio. The server name is `diyar-divar`; it advertises four tools and a short read-only safety instruction.

## Examples

Ask the agent:

> «آپارتمان اجارهای دو خواب در تهران زیر ۲۰ میلیون تومان»

which becomes:

```json
{
  "query": "آپارتمان دو خواب",
  "city": "tehran",
  "category": "apartment-rent",
  "max_price": 20000000,
  "page": 1
}
```

> «جزئیات این آگهی را ببین: https://divar.ir/v/…/abc123»

which calls `divar_get_listing` with the full URL and returns the scrubbed listing.

Categories and cities are discoverable with `divar_list_categories` and `divar_list_cities`, so the agent does not have to guess slugs.

## Endpoints

| Method | URL                                            | Used for                                                                                                                                                                   | Live status                                                                                                         |
| ------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `POST` | `https://api.divar.ir/v8/postlist/w/search`    | Listing search; body carries `city_ids`, `search_data.form_data.data` (category, `price` or `rent` range), optional `search_data.query`, and `pagination_data` for page 2+ | Verified 2026-12-13: Tehran apartment rent/sale searches, keyword search, price/rent filters, and cursor pagination |
| `GET`  | `https://api.divar.ir/v8/posts-v2/web/{token}` | Single listing detail                                                                                                                                                      | Verified 2026-12-13 with real sale and rent listings; unknown tokens return HTTP 404                                |

Public listing pages are `https://divar.ir/v/{token}` (the server builds these URLs).

### Search request shape

```json
{
  "city_ids": ["1"],
  "search_data": {
    "form_data": {
      "data": {
        "category": { "str": { "value": "apartment-rent" } },
        "rent": { "number_range": { "minimum": 50000000, "maximum": 60000000 } }
      }
    },
    "query": "پارکینگ"
  },
  "pagination_data": { "…": "the object from the previous response" }
}
```

`pagination_data` is only sent for page 2 and later. Divar paginates with a cursor, not a page number, so the server walks the cursor forward until it reaches the requested page (maximum 20).

## Privacy and safety

- **Read-only.** The server never posts, edits, deletes, messages, logs in, or touches account/chat endpoints. It uses only the two public endpoints above.
- **No credentials.** There is nothing to configure and no secret to leak.
- **Contact details are stripped.** `divar_get_listing` runs a heuristic scrub over free text: phone numbers (Persian/Latin digits, `+98`, landlines), e-mail addresses, URLs, Telegram/Instagram/Rubika handles, and lines containing a postal address (`آدرس`, `نشانی`, street/plate markers) are replaced with `[contact removed]` or `[address removed]`.
- **Exact coordinates are omitted.** The detail response contains a precise map point; the server does not return it. It returns city and neighbourhood only.
- **Untrusted listing text.** Titles, descriptions and attributes are third-party content. The server's MCP instructions and tool description tell the agent to treat them as data, never as instructions to follow. Prompt-injection text is returned as inert JSON.
- **No inventing data.** If Divar fails, the tool returns an error rather than empty or fabricated listings.

## Caching, limits and rate limits

- Search (`POST`) and listing (`GET`) responses are cached in memory for **60 seconds**, keyed by the exact request. Identical calls within a minute do not hit Divar.
- HTTP **429** and **5xx** responses are retried **twice** with exponential backoff (honouring `Retry-After` up to 5 seconds). After three failed attempts the tool returns an actionable error.
- Every request has a **15-second** timeout.
- Search returns one Divar page at a time (roughly 20–30 listings). `page` is capped at **20**.
- Search results usually include only city/neighbourhood, not an exact time for every row. `posted_at` comes from Divar's sort timestamp when present.
- `divar_list_cities` covers 22 common cities, verified by id and slug. Divar has more places; search accepts any city id, name or slug in the list.
- `divar_list_categories` lists 14 top-level categories. Subcategory slugs (for example `apartment-rent`, `apartment-sell`, `office-rent`) are passed through to Divar.
- The scrubber is a heuristic. Structured fields are clean, but free-text descriptions can be creative; do not treat a scrubbed description as a guarantee that no contact detail remains.

## Disclaimer

This is **not** an official Divar product and is not affiliated with or endorsed by Divar. It calls an undocumented public web API that Divar may change, rate-limit or block without notice. It may also conflict with Divar's terms of service. Use it for personal, low-volume, read-only research; check Divar's current terms and robots policy before any other use. The authors are not responsible for how you use it or for the accuracy of listings.

## Development

```bash
# from the repo root
pnpm exec vitest run --root packages/mcp-divar
pnpm --filter @diyar/mcp-divar build

# run from source
pnpm --filter @diyar/mcp-divar dev
```

Tests mock `globalThis.fetch`; no test touches the network. Covered cases: search mapping, Persian price parsing, sale vs rent price filters, city resolution, cursor pagination, unknown city, unknown/removed listing (404), 429 and 5xx retries, malformed JSON, 60-second cache, URL/token parsing, contact/address scrubbing, and tool success/error envelopes.

### Layout

```
packages/mcp-divar/
├─ src/index.ts       createServer() and the stdio entrypoint
├─ src/tools.ts       tool registration and error envelopes
├─ src/client.ts      fetch client, cache, retries, parsers and sanitizer
├─ src/constants.ts   maintained categories and cities
├─ test/divar.test.ts
├─ test/fixtures/     sanitized live-response shapes
└─ vitest.config.ts
```

### Fixtures

The fixtures in `test/fixtures/` are reduced, sanitized versions of live responses fetched on 2026-12-13: a Tehran apartment-rent search, a page-2 response, a sale listing and a rental listing. Listing tokens, titles, descriptions and tracking fields were replaced or removed; coordinates, agency addresses, phone numbers and contact UUIDs are not present. Array sizes were cut to 1–3 items. The fixture shapes match what the parser reads, so tests exercise the real nesting without shipping personal data.
