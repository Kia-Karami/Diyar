# Neshan MCP (`@diyar/mcp-neshan`)

A read-only [MCP](https://modelcontextprotocol.io) server for [Neshan](https://neshan.org), the Iranian maps
platform. It gives an AI agent geocoding, reverse geocoding, live-traffic routing, distance matrices, and place
search for Iran, using Neshan's public API at [platform.neshan.org](https://platform.neshan.org/).

> **Status:** read-only. Every tool is an HTTP `GET`; nothing writes, books, or changes an account.
>
> **Live verification:** on 2026-12-13 the five endpoints below were called without a key and each returned HTTP
> `480` `"API Key not found or is not valid."` — that confirms the routes exist (a wrong path returns `404`). No
> API key was available, so the **success response shapes are taken from the official docs and are not
> live-verified**. The fixtures in `test/fixtures/` are small, sanitised samples built from those docs.

## Tools

| Tool                     | Inputs                                                                                                               | Output                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `neshan_geocode`         | `address` (non-empty text)                                                                                           | Coordinates, structured components (province/city/neighbourhood/unmatched term), all matches, and a `formatted_address` for the best match |
| `neshan_reverse_geocode` | `location` `"lat,lng"` **or** `lat` + `lng` numbers                                                                  | `formatted_address`, route name/type, neighbourhood, city, state, place, municipality zone, traffic-zone flags, address components         |
| `neshan_route`           | `origin`, `destination` (each `"lat,lng"` or `{lat,lng}`), `vehicle` = `car` \| `motorcycle`, `alternatives` boolean | Per route: distance (m), duration (s), Persian text, summary, overview polyline, turn-by-turn steps                                        |
| `neshan_distance_matrix` | `origins` and `destinations` arrays of `"lat,lng"` or `{lat,lng}` (max 25 each), `vehicle`                           | Origin × destination matrix with per-pair distance/duration and `Ok` / `NoRoute` status                                                    |
| `neshan_search_places`   | `term` (non-empty text), optional `center` (`"lat,lng"` or `{lat,lng}`), optional `radius` in metres                 | Place matches with Persian names, address, category/type, region, coordinates, distance from center                                        |

Every successful result is pretty-printed JSON and includes:

- `source` — the Neshan API name and endpoint,
- `retrieved_at` — ISO-8601 timestamp of the fetch (preserved when served from cache),
- `cached` — `true` when the 60-second cache served the response.

Coordinates can always be passed as a `"lat,lng"` string or as an object with separate numeric fields.
Latitude must be within `[-90, 90]` and longitude within `[-180, 180]`; empty text and malformed coordinates are
rejected before any request is made.

### How the tools map to the API

| Tool                     | Method and endpoint                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `neshan_geocode`         | `GET https://api.neshan.org/geocoding/v1?json={address}` then `GET https://api.neshan.org/v5/reverse` for the top match |
| `neshan_reverse_geocode` | `GET https://api.neshan.org/v5/reverse?lat=…&lng=…`                                                                     |
| `neshan_route`           | `GET https://api.neshan.org/v4/direction?type=…&origin=…&destination=…&alternative=…`                                   |
| `neshan_distance_matrix` | `GET https://api.neshan.org/v1/distance-matrix?type=…&origins=…&destinations=…`                                         |
| `neshan_search_places`   | `GET https://api.neshan.org/v3/search?q={"term":…,"center":{…}}`                                                        |

Notes:

- The route endpoint is `/v4/direction` (singular). `/v5/directions` is not a Neshan route (`404`).
- Neshan's geocoding response has no formatted-address field. `neshan_geocode` makes a second reverse-geocoding
  call for the **best match only** to obtain the real Persian `formatted_address`. If that second call fails, the
  coordinates and components are still returned, `formatted_address` is `null`, and a
  `formatted_address_note` explains why. This means one geocode uses up to two requests from your plan.
- Neshan search (`/v3/search`) has **no radius parameter**. The tool accepts `radius` and filters the returned
  items locally by great-circle distance from `center`. `radius_filter_applied` and `radius_note` say so.
- Search requires a reference point. If `center` is omitted, the server uses central Tehran
  (`35.6892, 51.3890`) and reports `center_defaulted: true`.
- The search service may need to be enabled for your key through a Neshan support ticket.

## Auth setup

1. Create an account and an API key at **<https://platform.neshan.org/>**.
2. Enable the services you need for that key (geocoding, reverse geocoding, routing, distance matrix, search).
3. Set the environment variable **`NESHAN_API_KEY`** in the MCP client's server configuration.

The key is sent only in the `Api-Key` request header. It never appears in a URL, a result, or a log line.
If the variable is missing or empty, every tool returns an actionable error naming `NESHAN_API_KEY` and
<https://platform.neshan.org/> instead of crashing the server.

## Install

Build first (from the repository root):

```bash
pnpm --filter @diyar/mcp-neshan build
```

### Claude Code

```bash
# run from the repository root; $PWD must point at the Diyar checkout
claude mcp add neshan \
  -e NESHAN_API_KEY=your_key \
  -- node "$PWD/packages/mcp-neshan/dist/index.js"
```

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project), using an absolute path:

```json
{
  "mcpServers": {
    "neshan": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-neshan/dist/index.js"],
      "env": {
        "NESHAN_API_KEY": "your_key"
      }
    }
  }
}
```

### Claude Desktop

The same block works in `claude_desktop_config.json` under `mcpServers`. Restart the client after editing.

## Limits and behaviour

- **Read-only.** No tool has side effects, and the server performs no account actions.
- **Timeout:** 15 seconds per request (`AbortSignal.timeout(15_000)`).
- **Retries:** HTTP `429` and `5xx` are retried up to 2 times with backoff (and `Retry-After` when present).
- **Cache:** successful `GET` responses are cached in memory for 60 seconds, keyed by path and query. The cache is
  per process and disappears when the server restarts.
- **Rate limits:** quotas are plan-based. Neshan returns `481 LimitExceeded` when the monthly quota is exhausted
  and `482 RateExceeded` when the per-minute limit is exceeded. `480` means the key is missing or invalid. The
  server turns these into messages that say what to check next. See
  [Neshan pricing](https://li.neshan.org/Pricing/).
- **Input limits:** distance matrix accepts at most 25 origins and 25 destinations; search radius is capped at
  50,000 metres. These are server-side guard rails.
- **Output size:** routes can contain many steps. Per-step encoded polylines are omitted; only the route-level
  `overview_polyline` is returned.
- **Persian data:** names, instructions, and formatted addresses are returned exactly as Neshan sends them.

## Tests

The suite mocks `globalThis.fetch` and never uses the network.

```bash
# from the repository root
pnpm exec vitest run --root packages/mcp-neshan
pnpm --filter @diyar/mcp-neshan build
```

Coverage includes the five tools' happy paths, `"lat,lng"` and numeric input forms, missing `NESHAN_API_KEY`,
HTTP `429` and `500` after retries, malformed JSON, out-of-range and malformed coordinates, empty text, local
radius filtering, and the 60-second cache.

`test/fixtures/*.json` are **doc-based fixtures**: field names and shapes come from the official Neshan
documentation, with small sanitised values. They contain no real account data and no API keys. They are not
recorded live responses.

## Endpoints and verification status

| Endpoint                                    | Status on 2026-12-13                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------- |
| `https://api.neshan.org/geocoding/v1`       | Route exists (keyless request returned `480`); success shape doc-based |
| `https://api.neshan.org/v5/reverse`         | Route exists (`480`); success shape doc-based                          |
| `https://api.neshan.org/v3/search`          | Route exists (`480`); success shape doc-based                          |
| `https://api.neshan.org/v4/direction`       | Route exists (`480`); success shape doc-based                          |
| `https://api.neshan.org/v1/distance-matrix` | Route exists (`480`); success shape doc-based                          |

## Known gaps and risks

- **Success payloads are not live-verified.** If Neshan has changed a field since the docs snapshot, a normaliser
  may return `null` for that field instead of failing. The raw structure is intentionally reduced, so check the
  Neshan changelog if a field disappears.
- **Traffic is live.** Distance and duration change minute to minute, and Neshan may return `NoRoute` for some
  pairs.
- **Two requests per geocode.** The formatted address requires a follow-up reverse-geocoding call; a key without
  reverse-geocoding access will still get coordinates plus a note.
- **Radius is a local filter.** It does not change Neshan's ranking or result count; Neshan may return up to its
  own result limit before filtering.
- **Scope.** Waypoints, pedestrian routing, no-traffic matrices, TSP, isochrones, nearby-layer search, and static
  maps are not exposed. Only car and motorcycle routing are supported.
- **Coverage is Iran-only.** Coordinates outside Iran may return no route or no match.
- **Search activation.** The search service can require a support ticket before your key may use it (`483`/`485`
  errors point at key/service mismatch).

## Disclaimer

This is an unofficial MCP client of Neshan's public, documented API. It is not affiliated with, endorsed by, or
supported by Neshan. Map data, place names, and service terms belong to Neshan; use the server in line with your
Neshan plan and [Neshan's terms of use](https://li.neshan.org/tos/). The server is read-only and never asks for a
password, OTP, or captcha. Do not use it to bypass access controls or to scrape data outside the API.
