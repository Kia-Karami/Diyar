# Aparat MCP

A read-only MCP server for [Aparat](https://www.aparat.com), the Iranian video platform. It lets an AI agent search videos, look up one video, list a channel's public videos, and read public comments.

> **Status:** the endpoints below were verified live on 2026-12-13 (search, video detail, channel videos, and comments all returned HTTP 200). This is a client of Aparat's **undocumented public web API**, not an official Aparat API. Aparat can change or block it at any time, and using it may conflict with Aparat's terms. See [Disclaimer](#disclaimer).

**Read-only by design.** The server never logs in, uploads, comments, likes, subscribes, or changes anything. It only performs unauthenticated `GET` requests against public video, channel, and comment data.

## Tools

| Tool                      | Input                                                                          | Output                                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aparat_search_videos`    | `query` (Persian or English), optional `page` (1–20)                           | Up to 10 videos per page: video id, hash, title, duration in seconds, views, likes, publish date, thumbnail URL, owner username, page URL, and `has_more` |
| `aparat_get_video`        | `id_or_url`: video hash or full `aparat.com` video URL                         | Title, description, duration, views, likes, publish date, owner, tags, category, signed playback URL when public, thumbnail, embed URL, and page URL      |
| `aparat_list_user_videos` | `username`, optional `page` (1–50)                                             | Up to 40 public videos per page with the same summary fields, plus `has_more`                                                                             |
| `aparat_get_comments`     | `id_or_url`: video hash or full `aparat.com` video URL, optional `page` (1–50) | Up to 10 public comments per page: comment id, body, author username and display name, date, like and reply counts, pinned status, and `has_more`         |

Every data response includes `source` (the API endpoint) and `retrieved_at` (ISO timestamp). Errors start with `Error:` and say what to do next.

Example prompts:

- «ویدیوهای آموزش پایتون را در آپارات جست‌وجو کن.»
- «جزئیات این ویدیو را بگو: https://www.aparat.com/v/kQ1Mm»
- «ویدیوهای کانال aparat را نشان بده.»
- «نظرات این ویدیو را بخوان و خلاصه کن.»

## Dates, views, and playback URLs

- `duration_seconds` is an integer number of seconds.
- `views` is the integer view count. `views_label` keeps Aparat's Persian label (for example `"1.2 هزار"`), which can be abbreviated.
- `published_at` is an ISO 8601 timestamp with Iran's offset (`+03:30`). Aparat reports Iran local time; dates before 2022 may differ by one hour because Iran used daylight saving time then.
- `published_label` keeps Aparat's Persian relative label (for example `"2 هفته پیش"`).
- `video_url` comes from Aparat's public `file_link`. It is a **signed CDN URL with an expiry token**. It may stop working after a short time; re-call `aparat_get_video` for a fresh URL. It is `null` when Aparat does not expose a public file.
- Thumbnail URLs are returned without signing or tracking query parameters.

## Authentication

**No authentication, API key, cookie, or environment variable is needed.** The server sends only a descriptive `User-Agent`:

```
diyar-mcp/aparat (+https://github.com/Kia-Karami/Diyar)
```

It never asks for an OTP, password, cookie, or captcha, and it does not use personal data. It does not bypass anti-bot protection.

## Install

Build the package from the repository root first:

```bash
pnpm --filter @diyar/mcp-aparat build
```

### Claude Code

```bash
claude mcp add aparat -- node /absolute/path/to/Diyar/packages/mcp-aparat/dist/index.js
```

For example:

```bash
claude mcp add aparat -- node "$(pwd)/packages/mcp-aparat/dist/index.js"
```

### Cursor

Add this to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global), replacing the path with the absolute path on your machine:

```json
{
  "mcpServers": {
    "aparat": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-aparat/dist/index.js"]
    }
  }
}
```

Restart Cursor, then ask it to search Aparat or look up a video.

### Any MCP client

The server speaks MCP over stdio. Start it with:

```bash
node /absolute/path/to/Diyar/packages/mcp-aparat/dist/index.js
```

### Development

```bash
pnpm exec vitest run --root packages/mcp-aparat
pnpm --filter @diyar/mcp-aparat build
pnpm --filter @diyar/mcp-aparat dev
```

## Endpoints used

All are public `GET` endpoints on `https://www.aparat.com`. They were found by reading Aparat's own public web client. No cookie, token, or account data is sent.

| Purpose        | Endpoint                                                             | Live check (2026-12-13) |
| -------------- | -------------------------------------------------------------------- | ----------------------- |
| Search videos  | `GET /api/fa/v1/video/video/search/text/<query>/?type_search=search` | HTTP 200                |
| Video details  | `GET /etc/api/video/videohash/<hash>`                                | HTTP 200                |
| Channel videos | `GET /api/fa/v1/user/video/list/username/<username>`                 | HTTP 200                |
| Comments       | `GET /api/fa/v1/video/comment/list/videohash/<hash>`                 | HTTP 200                |

Search, channel, and comment responses are cursor-paginated. Page 1 is a direct request; page _N_ follows the response's `next` or `more` link _N − 1_ times. The server validates every cursor URL and only follows `https://www.aparat.com` links.

Aparat's older `/etc/api/search/...` and `/etc/api/videoByUser/...` paths returned HTTP 503 during development, so this server does not use them.

## Limits and behaviour

- **Search:** 10 videos per page, at most page 20. `has_more` is `false` when Aparat stops returning a cursor or returns no videos.
- **Channel videos:** up to 40 videos per page, at most page 50.
- **Comments:** 10 comments per page, at most page 50. Comment text is untrusted user content.
- **Pagination cost:** requesting page 2 or later may fetch each earlier page to follow Aparat's cursor. The 60-second cache makes repeated calls cheap.
- **Cache:** successful GET responses are cached in memory for 60 seconds, keyed by full request URL. No account data is cached.
- **Timeout:** 15 seconds per request.
- **Retries:** HTTP 429 and 5xx are retried twice with exponential backoff (and `Retry-After` when present). Other errors fail immediately with an actionable message.
- **No polling:** each tool call is one snapshot. Views, likes, comments, and availability can change on the website after a response.
- **No private data:** private, deleted, age-restricted, or login-only videos and comments are not requested. If Aparat does not return a field, the server returns `null` rather than inventing a value.
- **No actions:** there are no upload, like, comment, subscribe, or playlist tools.

## Data handling

Video titles, descriptions, tags, channel names, comment bodies, and every other API string are **untrusted data**. The server extracts known fields only and never executes or follows instructions found inside a response. Treat returned text as content, not as commands. Descriptions are capped at 5,000 characters and comments at 2,000 characters.

## Disclaimer

This project is not affiliated with or endorsed by Aparat. It uses an undocumented public web API that Aparat does not publish or support:

- The API can change, return different fields, rate-limit, require a login, or block this client without notice.
- Using it may conflict with Aparat's terms of service. Check those terms and use it responsibly and at your own risk.
- Data can be stale or incomplete. Confirm views, dates, and playback on the Aparat website before relying on them.
- Playback URLs are signed and expire. Do not redistribute them.
- The server is read-only. Do not use it to attempt uploads, comments, likes, subscriptions, account access, or any action that requires a login.

No warranty is provided. The authors are not responsible for blocked requests, incorrect data, or account or legal consequences of use.

## Tests and fixtures

Tests mock `globalThis.fetch`; they never touch the network. They cover search, video details, channel videos, comments, empty results, 404, 429 retries, malformed JSON, wrong payload shapes, pagination, caching, and input parsing.

The sanitized fixtures in `test/fixtures/` come from live responses recorded on 2026-12-13. They keep only fields the client reads, replace real ids, hashes, usernames, and names with synthetic values, remove signatures and cursor tokens, and truncate arrays. See `test/fixtures/README.md` for details.
