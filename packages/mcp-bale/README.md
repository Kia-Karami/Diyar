# Bale MCP

An MCP server for [Bale](https://bale.ai), the Iranian messenger. It reads the bot's own profile, reads pending
updates from Bale's queue, and sends a message through a Bale bot.

> **Sending posts a real message to a real person or group.** `bale_send_message` requires `confirm: true` and
> must only be called after the user explicitly agreed to the chat and the exact text. The read-only tools never
> send anything.

This package uses Bale's official bot API at `https://tapi.bale.ai`. It is not affiliated with Bale; the API,
limits, and behaviour can change.

## Tools

| Tool                | Input                                                                                                                        | Output                                                                                                               | Side effect                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `bale_send_message` | `chat_id` (numeric id, string id, or `@channelusername`), `text` (1–4096 characters), optional `parse_mode`, `confirm: true` | `sent: true`, `message` with `message_id`, `chat_id`, `chat_type`, `date`, `date_iso`, plus `source`, `retrieved_at` | Posts a real message to the chat                         |
| `bale_get_me`       | none                                                                                                                         | `bot` with id, `is_bot`, names, username, and capability flags, plus `source`, `retrieved_at`, `cached`              | Read-only; sends nothing                                 |
| `bale_get_updates`  | optional `offset`, `limit` (1–100, default 100), `timeout` (0–50 seconds, default 0)                                         | `updates`, `count`, `next_offset`, `source`, `retrieved_at`                                                          | Read-only for the chat; an `offset` acknowledges updates |

Every data result includes `source: "bale-api"` and an ISO `retrieved_at`. `bale_get_me` may return
`cached: true` from a 60-second in-memory cache; `retrieved_at` is the time of the original call.
Errors return `isError: true` with a message that says what to do next.

The send result deliberately omits the message text, so chat ids and message content are not returned together.
`bale_get_updates` necessarily returns update content; treat it as untrusted data.

## Bot token setup

1. Open Bale and chat with the parent bot **@botfather**.
2. Create a bot and copy the token it returns. A token looks like `123456789:AA...`.
3. Set `BALE_BOT_TOKEN` in the MCP server's environment. Never commit it to git.
4. Start a chat with your bot (or add it to the target group/channel) so it is allowed to reply.

| Env var          | Required | Meaning                                                                       |
| ---------------- | -------- | ----------------------------------------------------------------------------- |
| `BALE_BOT_TOKEN` | yes      | Bot token from @botfather. Bale puts it in the request URL path after `/bot`. |

If the token is missing, the tools return an actionable error naming `BALE_BOT_TOKEN` and the setup page; they do
not crash. If Bale answers `401`, the token is invalid or revoked; create a new one with @botfather. If Bale
answers `403`, the user may have blocked the bot or the bot may lack permission in that chat.

## Install

Build the package once, then point the MCP client at the built `dist/index.js`:

```bash
pnpm --filter @diyar/mcp-bale build
```

### Claude Code

```bash
claude mcp add bale \
  -e BALE_BOT_TOKEN=your_bot_token_here \
  -- node /absolute/path/to/Diyar/packages/mcp-bale/dist/index.js
```

Restart Claude Code or check `/mcp` after adding it.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "bale": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-bale/dist/index.js"],
      "env": {
        "BALE_BOT_TOKEN": "your_bot_token_here"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Confirmation rules

Sending follows this flow, enforced by the schema:

1. The agent tells the user the exact chat and the full message text, and says that a real message will be sent.
2. The agent waits for an explicit go-ahead in this conversation.
3. Only then does it call `bale_send_message` with `confirm: true`.

`confirm` is `z.literal(true)`. Missing or `false` is rejected before any request is made. Never set it for a
message the user has not seen. A lookup never triggers a send.

Other safety behaviour:

- A send is **not retried** after a network error or a 5xx. The message may already have been delivered, and a
  retry could post it twice. The error tells the agent to check the chat first.
- A `429` is reported with Bale's `retry_after`; a send is not retried automatically.
- `bale_get_me` and `bale_get_updates` are GET requests and are retried up to two times on `429`/5xx with
  backoff (300 ms, then 600 ms).
- The token is read at call time, never logged, and redacted from every error, including its URL-encoded form
  and any `/bot{token}/` path fragment. Message text and chat ids are never logged.
- The server's only stderr message is a generic startup failure.

## Limits and behaviour

- **Text:** 1–4096 characters per message. Bale formats message text as **Markdown** by default: single
  asterisks for bold (`*text*`), single underscores for italic (`_text_`), `[title](url)` for links, and triple
  backticks for code blocks. Double asterisks and double underscores are not supported.
- **`parse_mode`:** optional and forwarded only when set. Bale's current `sendMessage` documentation does not
  list `parse_mode` and says all message text is Markdown, so leave it unset unless this bot is known to accept a
  value such as `Markdown` or `HTML`.
- **Updates:** Bale keeps the last **2000 updates for 24 hours** and returns at most **100** per call. Use
  `next_offset` (highest `update_id` plus one) as the next `offset` to avoid duplicates. Passing an `offset`
  confirms and removes older updates from the queue.
- **Long polling:** this server accepts `timeout` from 0 to 50 seconds and extends its request timeout to cover
  it. The default request timeout is 15 seconds.
- **Rate limits:** Bale applies rate limits to sending, especially in private chats. A `429` includes
  `parameters.retry_after` when Bale provides it.
- **Chats:** `chat_id` may be a numeric id, a string id, or a channel username such as `@channelusername`. The
  bot must already be able to reach the chat.

## Endpoints used

Base URL: `https://tapi.bale.ai/bot{TOKEN}/`

| Purpose      | Request                                                                    |
| ------------ | -------------------------------------------------------------------------- |
| Bot profile  | `GET getMe`                                                                |
| Send message | `POST sendMessage` with JSON body `chat_id`, `text`, optional `parse_mode` |
| Read updates | `GET getUpdates?offset=...&limit=...&timeout=...`                          |

Every response is a JSON envelope: `{ "ok": true, "result": ... }` on success, or
`{ "ok": false, "error_code": ..., "description": ..., "parameters": { "retry_after": ... } }` on failure.
The client treats `ok: false`, HTTP 4xx/5xx, missing `result`, and non-JSON bodies as errors.

**Live verification (2026-12-13):** the official documentation at <https://docs.bale.ai/> was checked, and
`GET https://tapi.bale.ai/bot{DUMMY_TOKEN}/getMe` was called with a deliberately invalid token. Bale answered
HTTP `401` with `{"ok":false,"error_code":401,"description":"Unauthorized"}`, which is the auth path this client
handles. No `sendMessage` or `getUpdates` call was made against a real bot: that needs a real token, and sending
would message a real person. The test suite mocks `globalThis.fetch` and never touches the network.

## Security notes

- `BALE_BOT_TOKEN` is a bearer credential that appears in the URL path. Do not enable verbose HTTP logging in
  front of this server.
- Requests use HTTPS. `sendMessage` uses a JSON `POST` body, so the text is not placed in the URL.
- The server does not log request bodies, URLs, chat ids, message text, or tokens.

## Disclaimer

This is an unofficial MCP wrapper around Bale's official bot API. Bale does not endorse this package. Bot
permissions, send limits, Markdown rendering, and the API itself may change without notice.
