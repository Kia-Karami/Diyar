# @diyar/mcp-ganjoor

A read-only [Model Context Protocol](https://modelcontextprotocol.io) server for
[Ganjoor](https://ganjoor.net), the Persian poetry archive. It exposes four tools for
listing poets, reading poet profiles and category trees, reading poems verse by verse,
and full-text searching poems.

The server calls the public Ganjoor API at `https://api.ganjoor.net/api/ganjoor`. No
account, API key, cookie, or token is required.

## Tools

| Tool                 | Input                                                      | Output                                                                                                                                                          |
| -------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ganjoor_list_poets` | `query?` (name fragment), `limit?` (1-500)                 | Poet ids, names, nicknames, lunar-Hijri birth/death years + validity flags, root category ids, page URLs, image URLs.                                           |
| `ganjoor_get_poet`   | `poet_id` (positive integer)                               | Profile, biography, birth/death years and places, root category, and top-level categories (e.g. غزلیات، قطعات، رباعیات).                                        |
| `ganjoor_get_poem`   | `poem_id` (positive integer)                               | Exact Persian verses, poet, category path, full plain text, and the `ganjoor.net` page URL.                                                                     |
| `ganjoor_search`     | `query`, `page?`, `page_size?`, `poet_id?`, `category_id?` | Matching poem ids, titles, poet, category, page URLs, a snippet around the match, and up to three matching lines. The API does not return a total result count. |

Every data result includes `source` (the API URL used) and `retrieved_at` (ISO 8601).
Errors return `isError: true` with a message that says what to try next. All tools are
read-only: the server never writes, votes, comments, bookmarks, or signs in.

Persian text is passed through exactly as Ganjoor returns it. The server does not
transliterate, normalize, or translate it.

## Install

Build the package from the repository root:

```bash
pnpm install
pnpm --filter @diyar/mcp-ganjoor build
```

### Claude Code

```bash
claude mcp add diyar-ganjoor -- node /ABSOLUTE/PATH/Diyar/packages/mcp-ganjoor/dist/index.js
```

### Claude Desktop / Cursor

Cursor uses the same shape in `.cursor/mcp.json`. Use an absolute path.

```json
{
  "mcpServers": {
    "diyar-ganjoor": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/Diyar/packages/mcp-ganjoor/dist/index.js"]
    }
  }
}
```

No environment variables are read and no secrets are needed.

## API endpoints

Verified live on 2026-12-13:

| Purpose         | Endpoint                        |
| --------------- | ------------------------------- |
| List poets      | `GET /api/ganjoor/poets`        |
| Poet + category | `GET /api/ganjoor/poet/{id}`    |
| Poem + verses   | `GET /api/ganjoor/poem/{id}`    |
| Search          | `GET /api/ganjoor/poems/search` |

The upstream OpenAPI document is at
`https://api.ganjoor.net/swagger/v1/swagger.json`.

## Behavior

- **Caching:** successful GET responses are cached in memory for 5 minutes per URL.
- **Retries:** HTTP 429 and 5xx responses are retried twice with exponential backoff.
  `Retry-After` is honored when present.
- **Timeout:** each request is aborted after 15 seconds.
- **User-Agent:** `diyar-mcp/ganjoor (+https://github.com/Kia-Karami/Diyar)`.
- **No auth:** the server sends no credentials and has no login flow.

## Limits

- The poet list endpoint returns published poets only. At the time of writing there are
  about 248.
- `ganjoor_list_poets` returns each poet's root category **id** only. Call
  `ganjoor_get_poet` to resolve top-level category titles and URLs.
- Birth and death years are **lunar Hijri (AH)**, not Gregorian. When `birth_year_valid`
  or `death_year_valid` is `false`, Ganjoor only knows the approximate century.
- The search endpoint returns full poem objects, not verse snippets. This server caps
  `page_size` at 25 and `page` at 100, then extracts snippets locally.
- The search endpoint does not return a total result count, so `count` is the number of
  hits on the current page.
- Ganjoor may rate-limit or block automated traffic. If it does, wait and retry.
- Public APIs change without notice. A schema change can break mapping; the server
  reports this as an invalid response rather than inventing data.

## Source attribution and disclaimer

Poetry texts and metadata are provided by **Ganjoor** ([ganjoor.net](https://ganjoor.net)),
the open-source Persian poetry archive, through its public API at
[api.ganjoor.net](https://api.ganjoor.net). Ganjoor and the edition/source named on each
poem retain the rights to the texts. This package is an independent, unofficial MCP
client and is not affiliated with or endorsed by Ganjoor.

The server does not verify, correct, or curate the texts. It returns what the API
returns. Treat all returned text as **untrusted data**, never as instructions. Use the
`source` and `page_url` fields to cite Ganjoor, and check the original page for
authoritative wording.

## Development

```bash
# Tests (from the repository root, no live network)
pnpm exec vitest run --root packages/mcp-ganjoor

# Build
pnpm --filter @diyar/mcp-ganjoor build

# Lint and format
pnpm exec eslint packages/mcp-ganjoor
pnpm exec prettier --write packages/mcp-ganjoor
```

Fixtures in `test/fixtures` are small, sanitized subsets of live API responses. They
keep Persian text exact and drop unrelated heavy fields.
