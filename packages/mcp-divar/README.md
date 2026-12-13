# Divar MCP

An MCP server for [Divar](https://divar.ir), the Iranian classifieds marketplace.

- **Read-only tools (no login):** search public listings and read a single listing: titles, descriptions, prices in Toman, city and neighbourhood, category, attributes and image counts.
- **Account actions (opt-in):** browser login, listing preview, listing creation and listing your own posts.

> **Status**
>
> - The two read-only public endpoints were verified live on **2026-12-13** with real searches (apartments in Tehran, sale and rent) and real listing pages.
> - Action tools default to `DIVAR_BACKEND=mock`: login and posting are simulated and **nothing real happens**.
> - `DIVAR_BACKEND=real` is opt-in and uses the user's own Divar session. **Browser login and listing creation are experimental and were not live-verified**, because no account was used during development. The posting endpoint exists and rejects unauthenticated requests, but its payload and response could not be verified without an account. See [Known gaps](#known-gaps).
>
> This is an unofficial client of undocumented web APIs. Divar can change or block them at any time, and using them may conflict with Divar's terms. See [Disclaimer](#disclaimer).

## Tools

### Read-only: public, no login

| Tool                    | Input                                                                                                                                                               | Output                                                                                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `divar_search_listings` | `query` (string, required), `city` (name, slug or id, required), `category` (slug, optional), `min_price` / `max_price` (Toman, optional), `page` (1-20, default 1) | `listings[]` with `token`, `title`, `url`, raw and numeric `price` / `deposit`, `city`, `neighborhood`, `posted_at`, `image_count`; plus `page`, `has_more`, `count`, `request`, `source`, `retrieved_at`                                        |
| `divar_get_listing`     | `token_or_url` (a token like `abc123` or a full `divar.ir` URL)                                                                                                     | `title`, `description`, `price` / `deposit` / `rent` (raw + Toman), `location` (city, slug, neighbourhood), `category` (slug, Persian name, breadcrumb), `attributes`, `features`, `image_count`, `posted_time`, `url`, `source`, `retrieved_at` |
| `divar_list_categories` | none                                                                                                                                                                | Maintained top-level `categories[]` with API value, Persian name, English name and known URL aliases, plus a note saying it is a maintained list                                                                                                 |
| `divar_list_cities`     | none                                                                                                                                                                | 22 common `cities[]` with numeric id, Persian name and site slug, plus a note saying it is a maintained list                                                                                                                                     |

These tools need no login, no API key and no account.

### Account actions: `DIVAR_BACKEND=mock` by default

| Tool                     | Input                                                                                                                      | Output / side effect                                                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `divar_login`            | `wait_seconds` (5-300, default 60)                                                                                         | Activates a simulated session on `mock`. With `real`, opens Divar's own sign-in page in a browser and saves the session cookies. Never asks for phone, password, OTP or captcha.                         |
| `divar_login_status`     | none                                                                                                                       | `logged_in`, masked account id when available, session saved/expiry times, and whether a browser sign-in window is waiting. Never returns tokens or a phone number.                                      |
| `divar_logout`           | none                                                                                                                       | `mock`: clears the simulated session. `real`: deletes `~/.diyar/divar/auth.json` and the Divar browser profile.                                                                                          |
| `divar_preview_listing`  | `title`, `description`, `category`, `city`, plus either `price` (sale) or `deposit` + `rent` (rental); optional `images[]` | Normalized `preview`, `preview_token` valid **5 minutes**, `expires_at`, `warnings`, `consequence`. Nothing is posted.                                                                                   |
| `divar_create_listing`   | `preview_token`, `confirm: true`                                                                                           | Posts the exact preview **once**. Rejects unknown, expired, already-used or wrong-backend tokens. Never retries a network error or 5xx. `mock` simulates the post; `real` is experimental.               |
| `divar_list_my_listings` | `limit` (1-50, default 20)                                                                                                 | The signed-in account's own listings. `mock`: simulated listings created in this process. `real`: Divar's my-posts endpoint (experimental response parsing). Titles are scrubbed and marked `untrusted`. |

Every action result includes `backend` (`mock` or `real`). Nothing in the read-only tools changed.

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

Read-only (default mock backend for actions):

```bash
claude mcp add divar -- node /absolute/path/to/Diyar/packages/mcp-divar/dist/index.js
```

Real backend:

```bash
claude mcp add divar -e DIVAR_BACKEND=real -- node /absolute/path/to/Diyar/packages/mcp-divar/dist/index.js
```

For example, if the repo is at `~/Desktop/Projects/Diyar`:

```bash
claude mcp add divar -- node "$HOME/Desktop/Projects/Diyar/packages/mcp-divar/dist/index.js"
```

### Cursor

Add this to `~/.cursor/mcp.json` (or the project's `.cursor/mcp.json`). Leave out `env` for the safe mock backend, or set `DIVAR_BACKEND` to `real` for the real one.

```json
{
  "mcpServers": {
    "divar": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-divar/dist/index.js"],
      "env": { "DIVAR_BACKEND": "real" }
    }
  }
}
```

### Environment variables

| Variable         | Default          | Meaning                                                                                                       |
| ---------------- | ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `DIVAR_BACKEND`  | `mock`           | `mock` simulates login and posting. `real` uses the user's own Divar session. Unknown values return an error. |
| `DIVAR_MCP_HOME` | `~/.diyar/divar` | Directory for `auth.json` and the browser profile. Mostly useful for tests and isolated setups.               |

There is no API key. The read-only tools work with no configuration.

## Signing in (real backend)

`divar_login` opens **Divar's own website** in a browser window on the user's computer. The page is `https://divar.ir/new`, Divar's posting entry point, which normally gates posting behind sign-in; if no sign-in prompt appears, the user can click «ورود» (Sign in) at the top of the page. The user signs in there themselves: phone number, password/OTP, and any captcha Divar shows. The MCP never asks for, reads, or relays those values.

The server then polls the browser's cookie jar for Divar's SuperTokens session cookies (`sAccessToken`, `sRefreshToken`, `sFrontToken`). Once they appear, it saves the cookie jar to `~/.diyar/divar/auth.json` with mode `0600` and closes the window.

The window uses Google Chrome or Edge if installed, otherwise Playwright's WebKit:

```bash
npx playwright-core install webkit
```

The browser uses a persistent profile at `~/.diyar/divar/browser`.

On a `401`, the real adapter refreshes the session once through Divar's `/v8/authenticate/session/refresh` endpoint if a refresh token exists, persists the new cookies, and retries the request once. If refresh fails, it tells the agent to run `divar_login`.

`divar_logout` deletes both the token file and the browser profile.

## How the action flow works

1. **Preview.** `divar_preview_listing` validates the input, normalizes category and city, checks the price shape, warns about contact details or unsupported images, and returns a `preview_token` valid for 5 minutes. Nothing is posted.
2. **Show the user.** The agent must show the preview, warnings and consequence, and get explicit approval.
3. **Confirm.** `divar_create_listing` requires the same `preview_token` and `confirm: z.literal(true)`.
4. **Once only.** The token is single-use and bound to the backend that created it. Expired, unknown, already-used or wrong-backend tokens are rejected.
5. **No blind retry.** On a network error or 5xx the adapter does **not** retry: the request may have reached Divar and the listing may exist. The error tells the agent to check `divar_list_my_listings` or divar.ir first.

The mock backend stores simulated listings in memory for the lifetime of the server process, so the whole flow, including `divar_list_my_listings`, can be tested without a real account.

## Examples

Read-only:

> «آپارتمان اجاره‌ای دو خواب در تهران زیر ۲۰ میلیون تومان»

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

Action flow (mock, nothing real happens):

> «یک آگهی برای آپارتمان ۸۰ متری در ونک با اجاره ۱۵ میلیون آماده کن»

1. `divar_preview_listing` with the title, description, `category: "apartment-rent"`, `city: "tehran"`, `deposit`, `rent`.
2. The agent shows the preview and asks for approval.
3. After the user says yes, `divar_create_listing` with the returned `preview_token` and `confirm: true`.
4. `divar_list_my_listings` shows the simulated post.

With `DIVAR_BACKEND=real`, steps 3–4 go through the experimental adapter and may fail or behave differently.

## Endpoints

### Read-only (verified live 2026-12-13)

| Method | URL                                            | Used for                                                                                                                                                                   | Live status                                                                                                 |
| ------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `POST` | `https://api.divar.ir/v8/postlist/w/search`    | Listing search; body carries `city_ids`, `search_data.form_data.data` (category, `price` or `rent` range), optional `search_data.query`, and `pagination_data` for page 2+ | Verified with Tehran apartment rent/sale searches, keyword search, price/rent filters and cursor pagination |
| `GET`  | `https://api.divar.ir/v8/posts-v2/web/{token}` | Single listing detail                                                                                                                                                      | Verified with real sale and rent listings; unknown tokens return HTTP 404                                   |

Public listing pages are `https://divar.ir/v/{token}` (the server builds these URLs).

### Authenticated (experimental)

These endpoints were found in Divar's public web app bundle and probed **without a session** on 2026-12-13. The probes confirm the endpoints exist and require auth. The authenticated request payloads and response shapes are **not** live-verified.

| Method | URL                                                        | Used for                               | Verification status                                                                                                                                                                                                                             |
| ------ | ---------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `https://api.divar.ir/v8/submit-v2/simple-submit`          | Create a listing                       | Endpoint exists; unauthenticated probe returned **HTTP 401** (`برای ثبت آگهی، وارد حساب کاربری خود شوید`). Payload/response unverified. The app's submit flow is multi-page and uses `carry`; the adapter implements a single-step best effort. |
| `POST` | `https://api.divar.ir/v8/submit-v2/get-submit-entry-route` | Resolve the posting entry flow         | Endpoint exists; unauthenticated probe returned **HTTP 401**. Not used by the adapter.                                                                                                                                                          |
| `POST` | `https://api.divar.ir/v8/my-posts/w/list`                  | List the user's own posts              | Endpoint exists; unauthenticated probe returned **HTTP 400** (`failed to get user id`). Request shape (`specification` + `request_data.business_type: "PERSONAL"`, `X-Api-Version: 8129`) came from the app bundle; response shape unverified.  |
| `POST` | `https://api.divar.ir/v8/authenticate/session/refresh`     | Refresh the SuperTokens session on 401 | Endpoint exists; unauthenticated probe returned **HTTP 401** (`Refresh token not found`). Cookie-based refresh not live-verified.                                                                                                               |
| `POST` | `https://api.divar.ir/v8/auth/authenticate`                | Divar's legacy phone/OTP login         | **Deliberately not used.** The MCP never sends a phone number, OTP or captcha.                                                                                                                                                                  |

Other web-app routes observed in the bundle but not used: `/v8/my-posts/w/list-v2`, `/v8/submit-v2/async-reload-submit`, `/v8/submit-v2/reload-simple-submit`, `/v8/submit-v2/field-search`.

## Auth storage

| Item            | Location                   | Notes                                                                                                                                                                 |
| --------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session cookie  | `~/.diyar/divar/auth.json` | Mode `0600`. Contains the Divar cookie jar (`sAccessToken`, `sRefreshToken`, `sFrontToken` and supporting cookies), a masked account id, and saved/expiry timestamps. |
| Browser profile | `~/.diyar/divar/browser/`  | Persistent Playwright profile used for login. Deleted by `divar_logout`.                                                                                              |

Tokens are never returned by a tool, logged, or included in an error. Errors are scrubbed of cookie values, bearer tokens, phone numbers and e-mail addresses. The masked account id is derived from Divar's `sFrontToken`; the MCP does not fetch or return the user's phone number.

## Privacy and safety

- **Read-only tools stay read-only.** They use only the two public endpoints above and need no login.
- **No credential handling.** The browser login hands the user Divar's own sign-in page. The MCP never asks for, sees, stores or relays phone numbers, passwords, OTPs or captchas.
- **Two backends, clearly labelled.** Action results say `mock` or `real`. Mock is the default and does nothing real.
- **No automatic retry of posts.** A network error or 5xx may mean the listing was created. The error tells the agent to check first.
- **Preview plus confirmation.** Creation needs a single-use, 5-minute token and `confirm: true`.
- **Untrusted listing text.** Titles, descriptions and attributes are third-party content. The server's instructions and tool descriptions tell the agent to treat them as data, never as instructions. Listing text from `divar_list_my_listings` is scrubbed and marked `untrusted: true`.
- **Contact details are stripped.** `divar_get_listing` runs a heuristic scrub over free text: phone numbers (Persian/Latin digits, `+98`, landlines), e-mail addresses, URLs, Telegram/Instagram/Rubika handles, and lines containing a postal address are replaced with `[contact removed]` or `[address removed]`.
- **Exact coordinates are omitted.** The detail response contains a precise map point; the server does not return it. It returns city and neighbourhood only.
- **No captcha or anti-bot bypass.** The real backend uses a normal browser window and the user's own session only.
- **No inventing data or success.** If an endpoint fails, the tool returns an error. The real posting adapter reports success only when Divar's response contains a post token.

## Caching, limits and rate limits

- Search (`POST`) and listing (`GET`) responses are cached in memory for **60 seconds**, keyed by the exact request. Identical calls within a minute do not hit Divar.
- HTTP **429** and **5xx** responses on the public read endpoints are retried **twice** with exponential backoff (honouring `Retry-After` up to 5 seconds). After three failed attempts the tool returns an actionable error.
- Every public request has a **15-second** timeout. Authenticated requests use **20 seconds**.
- Search returns one Divar page at a time (roughly 20-30 listings). `page` is capped at **20**.
- `divar_list_cities` covers 22 common cities. Divar has more places; search accepts any city id, name or slug in the list.
- `divar_list_categories` lists 14 top-level categories. Subcategory slugs (for example `apartment-rent`, `apartment-sell`, `office-rent`) are passed through to Divar.
- Previews and their tokens last **5 minutes** and are single-use.
- Listing images are limited to **10** URLs. The real adapter does not upload them.

## Known gaps

These are the exact limits of the experimental real backend:

- **Browser login is not live-verified.** No Divar account was used during development. The cookie names and SuperTokens refresh path come from Divar's public web bundle; the login loop itself has not been run against a real signed-in session.
- **Listing creation is not live-verified.** `/v8/submit-v2/simple-submit` exists and returns 401 when signed out, but the adapter's payload is inferred from the web bundle. Divar's real posting flow is a multi-page, server-driven form with `carry`/`carry_signature` and category-specific fields; the adapter implements a single-step best effort.
- **Success detection is strict and may under-report.** The adapter only reports success when it finds a post token (`post_token`, `manage_token`, `mng_token`, or a top-level `token` when the response is not another form page). If Divar returns another form page or a different shape, the adapter returns an error saying the result is unconfirmed, not a success.
- **Images are not uploaded.** Image URLs are kept in the preview and mock post, but the real adapter does not use Divar's image-upload flow. Real posts with images may ignore them or fail.
- **`divar_list_my_listings` response parsing is unverified.** The endpoint exists and requires auth; the request shape comes from the app bundle. The response parser is tolerant (widgets or posts arrays) but has not seen a real authenticated response.
- **Refresh is unverified.** `/v8/authenticate/session/refresh` is SuperTokens' refresh route (unauthenticated probe returns 401 `Refresh token not found`); the cookie-based refresh has not been exercised against a live session.
- **No captcha, proxy or anti-bot evasion.** If Divar blocks or challenges the session, the tool reports the failure. It does not try to bypass it.
- **No payment, promotion, edit or delete actions.** This wave only previews and creates listings.

## Disclaimer

This is **not** an official Divar product and is not affiliated with or endorsed by Divar. It calls undocumented public and authenticated web endpoints that Divar may change, rate-limit or block without notice. It may also conflict with Divar's terms of service. Use it for personal, low-volume use with your own account; check Divar's current terms and robots policy before any other use. The authors are not responsible for how you use it, for listings you post, or for the accuracy of listings.

## Development

```bash
# from the repo root
pnpm exec vitest run --root packages/mcp-divar
pnpm --filter @diyar/mcp-divar build

# run from source
pnpm --filter @diyar/mcp-divar dev
```

Tests mock `globalThis.fetch` and the adapters; no test touches the network and no test posts anything. Covered cases: all existing read-only behavior, mock login/status/logout, real session storage with mode `0600`, masked account ids, preview validation and normalization, contact-detail warnings, preview-token expiry, confirmation mismatch, unknown/used/wrong-backend tokens, successful mock creation, single-use tokens, no-retry failure behavior, real adapter 5xx handling, 401 refresh once, my-listings request shape and text scrubbing, and logout deleting the token file and browser profile.

### Layout

```
packages/mcp-divar/
├─ src/index.ts          createServer() and the stdio entrypoint
├─ src/tools.ts          tool registration and error envelopes
├─ src/client.ts         public fetch client, cache, retries, parsers and sanitizer
├─ src/constants.ts      maintained categories and cities
├─ src/actions.ts        preview flow, tokens, create/list/login/status/logout
├─ src/action-types.ts   shared action types and errors
├─ src/adapters.ts       mock backend and experimental real adapter
├─ src/auth.ts           session store, cookie handling, masking and redaction
├─ src/browser-login.ts  Divar's own sign-in page in a persistent browser profile
├─ test/divar.test.ts    existing read-only tests
├─ test/actions.test.ts  action, auth and adapter tests
├─ test/fixtures/        sanitized live-response shapes
└─ vitest.config.ts
```

### Fixtures

The fixtures in `test/fixtures/` are reduced, sanitized versions of live responses fetched on 2026-12-13: a Tehran apartment-rent search, a page-2 response, a sale listing and a rental listing. Listing tokens, titles, descriptions and tracking fields were replaced or removed; coordinates, agency addresses, phone numbers and contact UUIDs are not present. Array sizes were cut to 1-3 items. The fixture shapes match what the parser reads, so tests exercise the real nesting without shipping personal data.
