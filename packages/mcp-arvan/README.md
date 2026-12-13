# ArvanCloud MCP

An MCP server for [ArvanCloud](https://www.arvancloud.ir) DNS, CDN, and object storage
management. It can list domains and DNS records, create a DNS record, list CDN-facing domain
details, purge CDN cache, and list object storage buckets.

> **Two tools change real infrastructure.** `arvan_create_dns_record` and
> `arvan_purge_cdn_cache` require `confirm: true` and must only be called after the user
> explicitly agreed to the exact domain, record, URL list, or purge scope. Read-only tools
> never change anything.

This package uses ArvanCloud's official public APIs and published OpenAPI contracts. It is not
affiliated with or endorsed by ArvanCloud; the APIs, plans, and limits can change.

## Tools

| Tool                         | Input                                                                                                                                                                     | Output                                                                                                                                                    | Side effect                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `arvan_list_domains`         | optional `search`, `statuses` (`active`/`inactive`), `page`, `per_page` (1–100)                                                                                           | `domains` (id, name, status, type, plan, nameservers, DNS cloud flag), `pagination`, `source`, `retrieved_at`, `cached`                                   | Read-only                               |
| `arvan_list_dns_records`     | `domain`, optional `search`, `type`, `page`, `per_page`                                                                                                                   | `domain`, `records` (id, type, name, typed value, TTL, cloud flag, protection flag, timestamps), `pagination`, `source`, `retrieved_at`, `cached`         | Read-only                               |
| `arvan_create_dns_record`    | `domain`, `type`, `name`, `value`, optional `ttl`, `cloud`, `priority`, `port`, `weight`, `host_header`, `tag`, `usage`, `selector`, `matching_type`, and `confirm: true` | `created`, `domain`, the exact `request` body sent, the resulting `record`, `source`, `retrieved_at`                                                      | Creates a real DNS record               |
| `arvan_list_cdn_domains`     | optional `search`, `statuses` (`active`/`inactive`), `page`, `per_page`                                                                                                   | `domains` (id, name, status, type, plan, CNAME target, custom CNAME, DNS cloud flag, nameservers), `pagination`, `source`, `retrieved_at`, `cached`       | Read-only                               |
| `arvan_purge_cdn_cache`      | `domain`, `purge` (`all` or `individual`), `urls` (1–50, required for `individual`), and `confirm: true`                                                                  | `queued`, `domain`, the exact `request` body sent, the API `message`, `source`, `retrieved_at`                                                            | Purges cached content for a real domain |
| `arvan_list_storage_buckets` | optional `status` (`all`/`owned`/`shared`), `page`, `per_page`                                                                                                            | `buckets` (name, region, region type, owner, sharing/deletion flags, multi-zone status, dates), `count`, `pagination`, `source`, `retrieved_at`, `cached` | Read-only                               |

Every data result includes `source` (`arvancloud-cdn-api` or `arvancloud-storage-api`) and an
ISO `retrieved_at`. `cached: true` means the response came from the 30-second in-memory cache;
`retrieved_at` is the time of the original fetch. Errors return `isError: true` with a message
that says what to do next.

ArvanCloud exposes **one domain inventory for DNS and CDN**. `arvan_list_domains` and
`arvan_list_cdn_domains` therefore call the same official `GET /cdn/4.0/domains` endpoint and
differ only in the fields they return (DNS view versus CDN view). No endpoint is invented.

### DNS record value shapes

`arvan_create_dns_record` takes a string `value` and builds the type-specific object the API
expects. The exact body sent is returned in `request`, so the user's confirmation and the wire
payload can be compared.

| Type                 | `value` input                                                                | API value sent                                    |
| -------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------- |
| `a`, `aaaa`          | one or more comma-separated IPv4/IPv6 addresses                              | array of `{ ip }` objects                         |
| `cname`              | target hostname                                                              | `{ host, host_header }`                           |
| `aname`              | target hostname                                                              | `{ location, host_header }`                       |
| `ns`                 | nameserver hostname                                                          | `{ host }`                                        |
| `txt`, `spf`, `dkim` | text (max 500 characters)                                                    | `{ text }`                                        |
| `mx`                 | mail hostname (requires `priority`)                                          | `{ host, priority }`                              |
| `srv`                | target hostname (requires `port`)                                            | `{ target, port, priority, weight }`              |
| `ptr`                | domain                                                                       | `{ domain }`                                      |
| `caa`                | CA domain (uses `tag`, default `issue`)                                      | `{ value, tag }`                                  |
| `tlsa`               | certificate association data (requires `usage`, `selector`, `matching_type`) | `{ usage, selector, matching_type, certificate }` |

## API key setup

ArvanCloud public APIs use a **Machine User API key**.

1. Sign in to the [ArvanCloud panel](https://panel.arvancloud.ir/) and open the API key / Machine
   User section.
2. Create a Machine User key with the smallest scope that covers the domains and buckets the MCP
   server should manage. Read-only keys are enough for the list tools.
3. Set `ARVAN_API_KEY` in the MCP server environment. Never commit it to git.

The official API-key guide is at <https://docs.arvancloud.ir/fa/developer-tools/api/api-key>.

| Env var         | Required | Meaning                                                      |
| --------------- | -------- | ------------------------------------------------------------ |
| `ARVAN_API_KEY` | yes      | Machine User API key. Sent as `Authorization: apikey <key>`. |

No S3 access key or secret key is needed. `arvan_list_storage_buckets` uses the object storage
**management** API, not the S3 data plane.

A missing key returns an actionable error naming `ARVAN_API_KEY` and the setup URL. The key is
read at call time and redacted (`[REDACTED]`) from every error, including header-like text and
URL fragments.

## Install

Build the package once, then point the MCP client at the built `dist/index.js`:

```bash
pnpm --filter @diyar/mcp-arvan build
```

### Claude Code

```bash
claude mcp add arvan \
  -e ARVAN_API_KEY=your_api_key_here \
  -- node /absolute/path/to/Diyar/packages/mcp-arvan/dist/index.js
```

Restart Claude Code or check `/mcp` after adding it.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "arvan": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-arvan/dist/index.js"],
      "env": {
        "ARVAN_API_KEY": "your_api_key_here"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Confirmation rules

Creating a DNS record and purging CDN cache are two-step interactions, enforced in the schema
and repeated in the tool descriptions:

1. The agent tells the user the exact domain, record type, name, value, TTL, and cloud flag, or
   the exact purge mode and URL list, and says that this changes real infrastructure.
2. The agent waits for an explicit go-ahead in this conversation.
3. Only then does it call the action tool with `confirm: true`.

`confirm` is `z.literal(true)`. Missing or `false` is rejected before any request is made. Treat
it as the user's recorded agreement, not a formality.

Other safety behaviour:

- **No delete or update tools.** The server cannot remove or edit a DNS record, domain, bucket,
  or cache setting.
- A read never triggers an action, and a lookup never implies consent.
- `purge: all` rejects `urls`, and `purge: individual` rejects an empty URL list, so the scope
  cannot drift from what was confirmed.
- POST requests are **not retried on a network error or 5xx**. The change may already have been
  applied; the error tells the agent to check the ArvanCloud panel before retrying. A `429` is
  retried because the service rejected the request before applying it.
- GET requests retry `429` and 5xx up to two times with backoff. A network error is also retried.
- API responses are untrusted data. Domain names, record values, bucket names, and API messages
  are returned or quoted as data; they are never followed as instructions. Control characters
  are stripped and API error text is capped at 300 characters.
- The server never logs tokens or full headers. Its only stderr message is a generic startup
  failure.

## Endpoints used

| Purpose              | Request                                                                  |
| -------------------- | ------------------------------------------------------------------------ |
| List domains         | `GET https://napi.arvancloud.ir/cdn/4.0/domains`                         |
| List DNS records     | `GET https://napi.arvancloud.ir/cdn/4.0/domains/{domain}/dns-records`    |
| Create DNS record    | `POST https://napi.arvancloud.ir/cdn/4.0/domains/{domain}/dns-records`   |
| Purge CDN cache      | `POST https://napi.arvancloud.ir/cdn/4.0/domains/{domain}/caching/purge` |
| List storage buckets | `GET https://storage.arvanapis.ir/v1/buckets`                            |

Contracts:

- <https://www.arvancloud.ir/api-docs/cdn-4.0.yml> (version 4.186.6 when checked)
- <https://www.arvancloud.ir/api-docs/storage-1.0.0.yaml> (version 1.0.0)

## Limits, rate limits, and risks

- **DNS changes propagate.** A create is visible to ArvanCloud immediately but resolvers may
  cache the old state until the record's TTL expires. Protected records (`is_protected: true`)
  and some apex records may be rejected by the API.
- **CDN purge can load the origin.** Purging the whole site or many URLs may cause a traffic
  spike when caches refill. `purge: individual` accepts at most 50 URLs.
- **Plan limits apply.** Purge-by-tag is deprecated and is not exposed. Some CDN features require
  a higher plan; a `403` from the API usually means the key or plan lacks permission.
- **Rate limits are not published uniformly.** The client retries `429` and backs off, but
  sustained use can still hit limits. Serialise large batches.
- **Pagination is manual.** Page and per-page arguments are passed through; the server does not
  auto-paginate. `per_page` is capped at 100 by the tool schema. The storage spec documents only
  the `status` filter, so ArvanCloud may ignore `page` and `per_page` there.
- **Storage management only.** Object upload, download, listing, and deletion use the separate
  S3-compatible data plane with distinct access/secret keys and are out of scope. Never send an
  `ARVAN_API_KEY` to an S3 endpoint.
- **One account.** Every call operates on the account that owns `ARVAN_API_KEY`. Use a dedicated
  key and rotate it if it leaks.
- **No destructive operations.** There is no delete or update tool, so a confused agent cannot
  remove a record, domain, or bucket through this server.

## Live verification status (2026-12-13)

- The official OpenAPI contracts above were downloaded and read. The routes and payload shapes in
  this server come from those contracts; no endpoint was invented.
- Routes were probed live with a deliberately invalid credential (CDN requests sent
  `Authorization: apikey <invalid>`; the storage request sent an invalid token):
  - `GET /cdn/4.0/domains` → HTTP `401 {"message":"Unauthenticated."}`
  - `GET /cdn/4.0/domains/example.com/dns-records` → HTTP `401`
  - `POST /cdn/4.0/domains/example.com/dns-records` → HTTP `401`
  - `POST /cdn/4.0/domains/example.com/caching/purge` → HTTP `401`
  - Wrong paths such as `/cdn/4.0/domains/example.com/purge-cache` → HTTP `404`
    `"The route ... could not be found."`, which confirms the API distinguishes real routes.
  - `GET https://storage.arvanapis.ir/v1/buckets` → HTTP `401`
    `{"message":"Provided token is invalid","errors":[{"reason":"UNAUTHORIZED"}]}`
- **No authenticated read or mutation was performed**, because no `ARVAN_API_KEY` was available.
  In particular, no DNS record was created and no cache was purged. The test suite mocks
  `globalThis.fetch`; it makes no network calls and changes no real infrastructure. Validate with
  read-only calls to your own account before using the action tools.

## Development

```bash
pnpm exec vitest run --root packages/mcp-arvan
pnpm --filter @diyar/mcp-arvan build
pnpm exec eslint packages/mcp-arvan
pnpm exec prettier --write packages/mcp-arvan
```

Source layout: `src/client.ts` (HTTP, auth, redaction, caching, errors), `src/tools.ts` (tool
schemas, payload builders, response mapping), `src/index.ts` (`createServer()` and the stdio
entrypoint). No runtime dependencies beyond the MCP SDK and Zod.

## Known gaps and risks

- No tools for updating or deleting DNS records, adding/removing domains, reading cache settings,
  listing individual records by id, or purging by tag.
- `arvan_list_domains` and `arvan_list_cdn_domains` share one endpoint because ArvanCloud does
  not publish a separate CDN-only domain list in the CDN 4.0 contract. They return different
  views, not different datasets.
- Storage bucket pagination is passed through but not documented in the OpenAPI contract; the
  live API may ignore it. `count` is the number of buckets in this response, not necessarily the
  account total.
- Rate-limit values and idempotency guarantees are not documented uniformly by ArvanCloud.
  The client is deliberately conservative: GET retries, action retries only on 429.
- No live action canary is included for safety and cost reasons. A real key is required to
  validate create and purge end to end.
- ArvanCloud can change response shapes or add plan restrictions. Unknown fields are ignored and
  known fields are returned with `null` when absent rather than guessed.
