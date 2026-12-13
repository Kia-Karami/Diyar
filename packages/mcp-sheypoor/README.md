# Sheypoor MCP

An MCP server for [Sheypoor](https://www.sheypoor.com), the Iranian classifieds marketplace.

- **Read-only tools (no login):** search public listings and read a single listing: titles, descriptions, prices in Toman, city and neighbourhood, category, attributes and image counts.
- **Account actions (opt-in):** browser login, listing preview, listing creation and listing your own posts.

> **Status**
>
> - The three read-only public endpoints were verified live on **2026-12-13** against real public searches (Tehran sale, rent, vehicles, keyword and price-filtered searches) and real listing pages.
> - Action tools default to `SHEYPOOR_BACKEND=mock`: login and posting are simulated and **nothing real happens**.
> - `SHEYPOOR_BACKEND=real` is opt-in and uses the user's own Sheypoor session. **Browser login and listing creation are experimental and were not live-verified**, because no account was used during development. The authenticated endpoints exist and reject unauthenticated requests, but their payloads and response shapes could not be verified without an account. See [Known gaps](#known-gaps).
>
> This is an unofficial client of undocumented web APIs. Sheypoor can change or block them at any time, and using them may conflict with Sheypoor's terms. See [Disclaimer](#disclaimer).

## Tools

### Read-only: public, no login

| Tool                       | Input                                                                                                                                                                   | Output                                                                                                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheypoor_search_listings` | `query` (string, required), `city` (slug or Persian name, required), `category` (slug, optional), `min_price` / `max_price` (Toman, optional), `page` (1–20, default 1) | `listings[]` with numeric `token`, `title`, `url`, `price` plus all `prices[]` entries, `city`, `neighborhood`, `posted_time`, `image_count`, `category_id`; plus `page`, `has_more`, `count`, `total`, `request`, `source`, `retrieved_at` |
| `sheypoor_get_listing`     | `token_or_url` (a numeric token like `123456789` or a full sheypoor.com URL)                                                                                            | `title`, `description`, `price` plus all `prices[]` entries, `location` (province, city, neighbourhood), `category` (ids + breadcrumb), `attributes`, `image_count`, `posted_time`, `added_at`, `url`, `source`, `retrieved_at`             |
| `sheypoor_list_categories` | none                                                                                                                                                                    | Maintained top-level `categories[]` with numeric id, API slug, Persian name and English name, plus a note saying it is a maintained list                                                                                                    |
| `sheypoor_list_cities`     | none                                                                                                                                                                    | 42 common `cities[]` with search slug, Persian name and aliases, plus a note saying it is a maintained list                                                                                                                                 |

These tools need no login, no API key and no account. Their behaviour and output are unchanged by this release.

### Account actions: `SHEYPOOR_BACKEND=mock` by default

| Tool                        | Input                                                                | Output / side effect                                                                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheypoor_login`            | `wait_seconds` (5–300, default 60)                                   | Activates a simulated session on `mock`. With `real`, opens Sheypoor's own sign-in page in a browser and saves the session cookies. Never asks for phone, OTP or captcha.                                                           |
| `sheypoor_login_status`     | none                                                                 | `logged_in`, a masked account id/phone when available, session saved/expiry times, and whether a browser sign-in window is waiting. Never returns tokens or a full phone number.                                                    |
| `sheypoor_logout`           | none                                                                 | `mock`: clears the simulated session. `real`: deletes `~/.diyar/sheypoor/auth.json` and the Sheypoor browser profile.                                                                                                               |
| `sheypoor_preview_listing`  | `title`, `description`, `category`, `city`, optional `price` (Toman) | Normalized `preview`, `preview_token` valid **5 minutes**, `expires_at`, `warnings`, `consequence`. Nothing is posted. Omit `price` for a negotiable (توافقی) listing.                                                              |
| `sheypoor_create_listing`   | `preview_token`, `confirm: true`                                     | Posts the exact preview **once**. Rejects unknown, expired, already-used or wrong-backend tokens. Never retries a network error or 5xx. `mock` simulates the post; `real` is experimental.                                          |
| `sheypoor_list_my_listings` | `limit` (1–50, default 20)                                           | The signed-in account's own listings. `mock`: simulated listings created in this process. `real`: Sheypoor's `/api/v10.0.0/user/listings/active` endpoint (experimental response parsing). Text is scrubbed and marked `untrusted`. |

Every action result includes `backend` (`mock` or `real`). Nothing in the read-only tools changed.

### Price semantics

Sheypoor returns a `price` array whose labels depend on the listing type:

- **Sale listings** usually have one entry with an empty label or `قیمت` (price). This is a sale price.
- **Rental listings** usually have two entries: `رهن` (deposit) and `اجاره` (monthly rent). Either may be missing, or both may say `توافقی` (negotiable).

Every read result returns the full `prices[]` array, each entry with:

```json
{
  "label": "رهن",
  "amount_text": "500,000,000",
  "amount_toman": 500000000,
  "currency": "تومان"
}
```

`price` is a convenience pointer to the first entry that has a numeric amount. `amount_toman` is `null` for `توافقی` and other non-numeric amounts. Persian and Arabic digits are supported.

`min_price` / `max_price` are passed to Sheypoor as the public `mnp` / `mxp` query parameters. They filter the listing's main price field; for rentals that is typically the deposit/price field Sheypoor indexes, not specifically the monthly rent.

## Auth and storage

There is no API key. The read-only tools need no configuration.

Action tools read `SHEYPOOR_BACKEND` at call time.

| Variable            | Default             | Meaning                                                                                                          |
| ------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `SHEYPOOR_BACKEND`  | `mock`              | `mock` simulates login and posting. `real` uses the user's own Sheypoor session. Unknown values return an error. |
| `SHEYPOOR_MCP_HOME` | `~/.diyar/sheypoor` | Directory for `auth.json` and the browser profile. Mostly useful for tests and isolated setups.                  |

| Item            | Location                      | Notes                                                                                                                                                                                                                                              |
| --------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session cookies | `~/.diyar/sheypoor/auth.json` | Mode `0600`. Contains the Sheypoor cookie jar, a masked account (`user_id_masked`, `phone_masked`, `identity_verified`), the signal that proved sign-in, and saved/expiry timestamps. Raw tokens and full phone numbers are not returned to tools. |
| Browser profile | `~/.diyar/sheypoor/browser/`  | Persistent Playwright profile used for login. Deleted by `sheypoor_logout`.                                                                                                                                                                        |

Tokens are never returned by a tool, logged, or included in an error. Errors are scrubbed of cookie values, bearer tokens, phone numbers and e-mail addresses.

## Signing in (real backend)

`sheypoor_login` opens **Sheypoor's own website** at `https://www.sheypoor.com/session` in a browser window on the user's computer. The user signs in there themselves: phone number, SMS code and any captcha Sheypoor shows. The MCP never asks for, reads, or relays those values.

The server polls the browser's cookie jar and localStorage for Sheypoor's signed-in state:

- cookie `user_logged_in` (older sites: `user-logged-in`) equal to `"1"`, or
- localStorage `X.userInfo` / `X.authInfo` with a `userId`/`userPhone`.

Once present, it saves the cookie jar to `~/.diyar/sheypoor/auth.json` with mode `0600` and closes the window. The account is stored only in masked form.

The window uses Google Chrome or Edge if installed, otherwise Playwright's WebKit:

```bash
npx playwright-core install webkit
```

The browser uses a persistent profile at `~/.diyar/sheypoor/browser`.

On a `401` the real adapter does **not** attempt an invented refresh flow: it tells the agent to run `sheypoor_login` again. Sheypoor's refresh behaviour was not verified.

`sheypoor_logout` deletes both the token file and the browser profile.

## How the action flow works

1. **Preview.** `sheypoor_preview_listing` validates the input, normalizes category and city, checks the price, warns about contact details, and returns a `preview_token` valid for 5 minutes. Nothing is posted.
2. **Show the user.** The agent must show the preview, warnings and consequence, and get explicit approval.
3. **Confirm.** `sheypoor_create_listing` requires the same `preview_token` and `confirm: z.literal(true)`.
4. **Once only.** The token is single-use and bound to the backend that created it. Expired, unknown, already-used or wrong-backend tokens are rejected.
5. **No blind retry.** On a network error or 5xx the adapter does **not** retry: the request may have reached Sheypoor and the listing may exist. The error tells the agent to check `sheypoor_list_my_listings` or sheypoor.com first.

The mock backend stores simulated listings in memory for the lifetime of the server process, so the whole flow, including `sheypoor_list_my_listings`, can be tested without a real account.

## Install

Needs Node.js 20+. Build the package once from the repo root:

```bash
pnpm --filter @diyar/mcp-sheypoor build
```

### Claude Code

Read-only (default mock backend for actions):

```bash
claude mcp add sheypoor -- node /absolute/path/to/Diyar/packages/mcp-sheypoor/dist/index.js
```

Real backend:

```bash
claude mcp add sheypoor -e SHEYPOOR_BACKEND=real -- node /absolute/path/to/Diyar/packages/mcp-sheypoor/dist/index.js
```

For example, if the repo is at `~/Desktop/Projects/Diyar`:

```bash
claude mcp add sheypoor -- node "$HOME/Desktop/Projects/Diyar/packages/mcp-sheypoor/dist/index.js"
```

### Cursor

Add this to `~/.cursor/mcp.json` (or the project's `.cursor/mcp.json`). Leave out `env` for the safe mock backend, or set `SHEYPOOR_BACKEND` to `real` for the real one.

```json
{
  "mcpServers": {
    "sheypoor": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-sheypoor/dist/index.js"],
      "env": { "SHEYPOOR_BACKEND": "real" }
    }
  }
}
```

### Any MCP client

Run `node packages/mcp-sheypoor/dist/index.js` and connect over stdio. The server name is `diyar-sheypoor`; it advertises ten tools and short safety instructions that say which backend is active and that the real posting path is experimental.

## Examples

Read-only:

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

Action flow (mock, nothing real happens):

> «یک آگهی برای آپارتمان ۸۰ متری در ونک با قیمت ۱۲ میلیارد آماده کن»

1. `sheypoor_preview_listing` with the title, description, `category: "real-estate"`, `city: "tehran"`, `price: 12000000000`.
2. The agent shows the preview and asks for approval.
3. After the user says yes, `sheypoor_create_listing` with the returned `preview_token` and `confirm: true`.
4. `sheypoor_list_my_listings` shows the simulated post.

With `SHEYPOOR_BACKEND=real`, steps 3–4 go through the experimental adapter and may fail or behave differently.

## Endpoints

### Read-only (verified live 2026-12-13)

| Method | URL                                                               | Used for                                                                                  | Live status                                                                                                           |
| ------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/search/{city}[/{category}]` | Listing search; query string carries `q`, `page`, `mnp` (min price) and `mxp` (max price) | Verified 2026-12-13: Tehran sale/rent, vehicles, Persian keyword search, price filters, page 2, and subcategory paths |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/listings/{id}`              | Single listing detail                                                                     | Verified 2026-12-13 with real sale and rent listings; unknown ids return HTTP 404 with a JSON:API error               |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/categories/compact`         | Top-level category list                                                                   | Verified 2026-12-13; returned 11 top-level categories                                                                 |

Public listing pages are `https://www.sheypoor.com/v/{slug}-{id}.html` (the server returns the URL from the response). City pages are `https://www.sheypoor.com/s/{city}` and `/s/{city}/{category}`.

Additional public endpoints used only while preparing the experimental real adapter:

| Method | URL                                               | Used for                                           | Live status                                                                                                                |
| ------ | ------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `https://www.sheypoor.com/api/web/locations`      | Numeric city ids                                   | Verified 2026-12-13; returned provinces and cities. The ids were baked into `src/constants.ts`.                            |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/categories` | Full category tree (subcategory slug → numeric id) | Verified public on 2026-12-13; returns JSON:API `data`/`included` nodes. Used at create time when a slug is not top-level. |

### Authenticated (experimental)

These endpoints were found in Sheypoor's public Next.js bundles and probed **without a session** on 2026-12-13. The probes confirm the endpoints exist and require auth. The authenticated request payloads and response shapes are **not live-verified**.

| Method | URL                                                         | Used for                  | Verification status                                                                                                                                                                                               |
| ------ | ----------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `https://www.sheypoor.com/api/v10.0.0/listings`             | Create a listing          | Endpoint exists; unauthenticated probe returned **HTTP 401** (`لطفا وارد حساب کاربری خود شوید`). Payload/response unverified. The adapter's flat JSON body is inferred from Sheypoor's legacy public submit form. |
| `GET`  | `https://www.sheypoor.com/api/v10.0.0/user/listings/active` | List the user's own posts | Endpoint exists; unauthenticated probe returned **HTTP 401**. Response shape unverified. The adapter parses a tolerant `data[]` array.                                                                            |
| `POST` | `https://www.sheypoor.com/api/v10.0.0/auth/logout`          | Server-side logout        | Endpoint exists (unauthenticated probe HTTP 401). **Deliberately not used**; `sheypoor_logout` only deletes local storage so it works without a session.                                                          |
| `POST` | `https://www.sheypoor.com/api/v10.0.0/auth/send` etc.       | Phone/OTP login           | **Deliberately not used.** The MCP never sends a phone number, OTP or captcha; the user signs in in the browser.                                                                                                  |

## Privacy and safety

- **Read-only tools stay read-only.** They use only the three public GET endpoints above and need no login.
- **No credential handling.** The browser login hands the user Sheypoor's own sign-in page. The MCP never asks for, sees, stores or relays phone numbers, OTPs or captchas.
- **Two backends, clearly labelled.** Action results say `mock` or `real`. Mock is the default and does nothing real.
- **No automatic retry of posts.** A network error or 5xx may mean the listing was created. The error tells the agent to check first.
- **Preview plus confirmation.** Creation needs a single-use, 5-minute token and `confirm: true`.
- **Untrusted listing text.** Titles, descriptions and attributes are third-party content. The server's instructions and tool descriptions tell the agent to treat them as data, never as instructions. Listing text from `sheypoor_list_my_listings` is scrubbed and marked `untrusted: true`.
- **Contact details are stripped from public reads.** `sheypoor_get_listing` runs a heuristic scrub over free text: phone numbers (Persian/Latin digits, `+98`, landlines, and Sheypoor's masked `0939XXX0218` form), the `نمایش کامل` phone-reveal label, e-mail addresses, URLs, Telegram/Instagram/Rubika handles, and lines containing a postal address are replaced with `[contact removed]` or `[address removed]`.
- **Seller fields are omitted.** The detail response's `phone`, `seller`, `consultant` and `actions` fields are never returned.
- **Exact coordinates are omitted.** The detail response contains a precise map point (`position`); the server does not return it. It returns province, city and neighbourhood only.
- **No captcha or anti-bot bypass.** The real backend uses a normal browser window and the user's own session only.
- **No inventing data or success.** If an endpoint fails, the tool returns an error. The real posting adapter reports success only when Sheypoor's response contains a listing id/token.

## Caching, limits and rate limits

- Search, listing and category responses are cached in memory for **60 seconds**, keyed by the exact request URL. Identical calls within a minute do not hit Sheypoor.
- HTTP **429** and **5xx** responses on the public read endpoints are retried **twice** with exponential backoff (honouring `Retry-After` up to 5 seconds). After three failed attempts the tool returns an actionable error.
- Every public request has a **15-second** timeout. Authenticated action requests use **20 seconds** and are never retried.
- Search returns one Sheypoor page at a time (roughly 24 listings). `page` is capped at **20**.
- `sheypoor_list_cities` covers 42 common cities. Sheypoor has more places; search accepts a city from this list by slug or Persian name.
- `sheypoor_list_categories` lists 11 top-level categories. Subcategory slugs (for example `houses-apartments-for-sale`, `house-apartment-for-rent`, `mobile-tablet`) are passed through to Sheypoor.
- Previews and their tokens last **5 minutes** and are single-use.
- Listing title limit used here: **80** characters. Description limit used here: **4,000** characters.
- The real adapter posts **one** listing at a time and has no image-upload support.

## Known gaps

These are the exact limits of the experimental real backend:

- **Browser login is not live-verified.** No Sheypoor account was used during development. The sign-in URL, cookie names and `X.userInfo` shape come from Sheypoor's public web app; the login loop itself has not been run against a real signed-in session.
- **Listing creation is not live-verified.** `POST /api/v10.0.0/listings` exists and returns 401 when signed out, but the adapter's payload is inferred from Sheypoor's legacy public submit form (`name`, `description`, `category`, `city`, `price`, `attributes`, `tags`). The current Next.js posting flow may require additional fields, a different envelope, or a multi-step flow.
- **Success detection is strict and may under-report.** The adapter only reports success when it finds a listing id/token (`data.id`, `id`, `token`, `listing_id`, `listingId`, `post_token`). If Sheypoor returns another shape, the adapter returns an error saying the result is unconfirmed, not a success.
- **`sheypoor_list_my_listings` response parsing is unverified.** The endpoint exists and requires auth; the adapter's `data[]` parser is tolerant but has not seen a real authenticated response.
- **No session refresh.** A 401 tells the agent to run `sheypoor_login` again. No refresh endpoint was verified, so the server does not invent one.
- **Images are not uploaded.** The preview and create tools do not accept images.
- **No captcha, proxy or anti-bot evasion.** If Sheypoor blocks or challenges the session, the tool reports the failure. It does not try to bypass it.
- **No payment, promotion, edit or delete actions.** This wave only previews and creates listings.
- **The city ids and category tree were read on 2026-12-13.** Sheypoor may add or rename cities/categories; the adapter re-reads the category tree for unknown slugs and reports a clear error if a match is missing.

## Disclaimer

This is **not** an official Sheypoor product and is not affiliated with or endorsed by Sheypoor. It calls undocumented public and authenticated web endpoints that Sheypoor may change, rate-limit or block without notice. It may also conflict with Sheypoor's terms of service or robots policy. Use it for personal, low-volume use with your own account; check Sheypoor's current terms before any other use. The authors are not responsible for how you use it, for listings you post, or for the accuracy of listings.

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

Tests mock `globalThis.fetch` and the adapters; no test touches the network and no test posts anything. Covered cases: sale and rent search mapping, nested `special` groups, Persian city and category names, price and page parameters, subcategory pass-through, rent deposit/rent entries, 60-second cache, unknown city/category, URL/token parsing, unknown listing (404), 429 and 5xx retries, malformed JSON, contact/address scrubbing, HTML stripping, coordinate and seller omission, tool success/error envelopes, mock login/status/logout, real session storage with mode `0600`, masked account ids and phone numbers, preview validation and normalization, negotiable listings, contact-detail warnings, preview-token expiry, confirmation mismatch, unknown/used/wrong-backend tokens, successful mock creation, single-use tokens, no-retry failure behavior, real adapter 401/5xx handling, my-listings request shape and text scrubbing, and logout deleting the token file and browser profile.

### Layout

```text
packages/mcp-sheypoor/
├─ src/index.ts          createServer() and the stdio entrypoint
├─ src/tools.ts          tool registration and error envelopes
├─ src/client.ts         public fetch client, cache, retries, parsers and sanitizer
├─ src/constants.ts      maintained categories and cities, plus verified numeric city ids
├─ src/actions.ts        preview flow, tokens, create/list/login/status/logout
├─ src/action-types.ts   shared action types and errors
├─ src/adapters.ts       mock backend and experimental real adapter
├─ src/auth.ts           session store, cookie handling, masking and redaction
├─ src/browser-login.ts  Sheypoor's own sign-in page in a persistent browser profile
├─ test/sheypoor.test.ts existing read-only tests
├─ test/actions.test.ts  action, auth and adapter tests
├─ test/fixtures/        sanitized live-response shapes
└─ vitest.config.ts
```

### Fixtures

The fixtures in `test/fixtures/` are reduced, sanitized versions of live responses fetched on 2026-12-13: a Tehran sale search (including a nested `special` group and ignored banner/native-ad rows), a Tehran rent search, a sale listing and a rental listing.

Real listing ids, titles, descriptions, seller fields, phone numbers, coordinates, map images and CDN URLs were replaced, removed or redacted; array sizes were cut to 2–4 items. The fixture shapes match what the parser reads, so tests exercise the real nesting without shipping personal data.
