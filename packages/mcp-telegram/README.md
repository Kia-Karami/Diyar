# Telegram MCP

An MCP server for **Telegram bots**, built on the official [Telegram Bot API](https://core.telegram.org/bots/api).
It can send a message as the bot, read the bot's own profile, read pending updates, and read one chat's
details.

> **Sending posts a real message to a real chat.** `telegram_send_message` requires `confirm: true` and must
> only be called after the user explicitly agreed to the chat and the exact text. The read-only tools send
> nothing.

This package uses Telegram's official HTTPS Bot API. It is not affiliated with Telegram; the API, its limits,
and its behaviour can change.

## Tools

| Tool                    | Input                                                                                                                                                                              | Output                                                                                                                       | Side effect                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `telegram_send_message` | `chat_id` (numeric id or `@username`), `text` (1–4096 characters), optional `parse_mode` (`HTML`, `MarkdownV2`, `Markdown`), optional `disable_preview` (boolean), `confirm: true` | `sent`, `message_id`, `date`, `date_iso`, `chat` (id, type, title, username, …), `source`, `retrieved_at`                    | Posts a real message to a real chat               |
| `telegram_get_me`       | none                                                                                                                                                                               | `user` (id, is_bot, first_name, last_name, username, language_code, is_premium), `source`, `retrieved_at`, `cached`          | Read-only; sends nothing                          |
| `telegram_get_updates`  | optional `offset`, `limit` (1–100, default 100), `timeout` (0–10 s, default 0)                                                                                                     | `updates` (Telegram update objects), `count`, `source`, `retrieved_at`                                                       | Read-only; confirms updates when `offset` is used |
| `telegram_get_chat`     | `chat_id` (numeric id or `@username`)                                                                                                                                              | `chat` (id, type, title, username, first/last name, description, member_count, is_forum), `source`, `retrieved_at`, `cached` | Read-only; sends nothing                          |

Every data result has `source: "telegram-bot-api"` and an ISO `retrieved_at`. `cached: true` means the
response came from the short in-memory cache (`getMe` 60 s, `getChat` 30 s); `retrieved_at` is the time of the
original fetch. `getUpdates` is never cached because it carries a polling cursor. Errors come back as
`isError: true` with a message that says what to do next.

The sent message is deliberately **not echoed** in the tool result, so message text is not repeated next to the
chat id. The result identifies the chat and the new `message_id` instead.

## Bot token setup

1. Open [@BotFather](https://t.me/BotFather) in Telegram and send `/newbot`.
2. Choose a name and a username ending in `bot`, then copy the token (looks like
   `123456789:AAF...`).
3. Put the bot where it needs to work:
   - A user must message the bot first, or the bot must be added to their group, before it can see that chat.
   - For a channel or group, add the bot and give it the permissions it needs (for example post messages).
   - You can use a public `@username` or the numeric chat id. To discover a numeric id, read
     `telegram_get_updates` after someone messages the bot, or call `telegram_get_chat` with a username.
4. Set `TELEGRAM_BOT_TOKEN` in the MCP server's environment. Never commit it.

| Env var              | Required | Meaning                                                                |
| -------------------- | -------- | ---------------------------------------------------------------------- |
| `TELEGRAM_BOT_TOKEN` | yes      | Bot token from @BotFather, including the numeric prefix and the colon. |

The token is read at call time. If it is missing, every tool returns an actionable error naming
`TELEGRAM_BOT_TOKEN` and linking to @BotFather. To revoke a leaked token, use `/revoke` in @BotFather and set
the new token.

## Install

Build the package once, then point the MCP client at the built `dist/index.js`:

```bash
pnpm --filter @diyar/mcp-telegram build
```

### Claude Code

```bash
claude mcp add telegram \
  -e TELEGRAM_BOT_TOKEN=123456789:your_token_here \
  -- node /absolute/path/to/Diyar/packages/mcp-telegram/dist/index.js
```

Restart Claude Code or check `/mcp` after adding it.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "telegram": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-telegram/dist/index.js"],
      "env": {
        "TELEGRAM_BOT_TOKEN": "123456789:your_token_here"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Confirmation rules

Sending is a two-step interaction, enforced in the schema and repeated in the tool description:

1. The agent tells the user exactly which chat will receive the message and the full text (including any
   formatting), and confirms that the bot can reach that chat.
2. The agent waits for an explicit go-ahead in this conversation.
3. Only then does it call `telegram_send_message` with `confirm: true`.

`confirm` is `z.literal(true)`. Missing or `false` is rejected before any request is made. `confirm: true` is
the user's recorded agreement, not a formality.

Other safety behaviour:

- A send is **not retried** after a network error, a timeout, or a 5xx. It may already have been delivered, so
  the error tells the agent to check the chat before retrying. A `429` is retried only when Telegram asks for a
  wait of 2 seconds or less; a longer wait is returned as an actionable error instead of blocking the call.
  Reads (`getMe`, `getChat`, `getUpdates`) are retried on network errors, `429`, and 5xx, up to two retries.
- `getUpdates` is not cached and never triggers send. A lookup never implies consent to send.
- The server has no generic "send to arbitrary user" shortcut: the bot can only reach chats it has already been
  given access to.
- Message text is not logged, and the token is never logged.

## Telegram limits and behaviour

- **Message text:** Telegram accepts 1–4096 characters after entity parsing. This server rejects longer text
  before making a request (the check counts JavaScript string units, so emoji count as two).
- **Formatting:** `parse_mode` is `HTML`, `MarkdownV2`, or legacy `Markdown`. Invalid markup makes Telegram
  return `400`; the error includes Telegram's description.
- **Link previews:** `disable_preview: true` sends `link_preview_options: { "is_disabled": true }`. When unset,
  Telegram applies its default preview behaviour.
- **Rate limits:** Telegram applies roughly 30 messages per second overall, about one message per second to the
  same chat, and about 20 messages per minute to the same group. These are Telegram's documented limits at the
  time of writing and can change; a `429` includes `retry_after`.
- **getUpdates:** returns at most 100 updates per call and keeps updates for 24 hours. `offset` confirms all
  earlier updates, so use the last `update_id + 1` on the next call. Long polling `timeout` is capped at 10
  seconds here because the HTTP request timeout is 15 seconds. **`getUpdates` and webhooks are mutually
  exclusive**: while a webhook is set, Telegram returns `409`.
- **Visibility:** a bot cannot start a private conversation. It only sees private chats where the user messaged
  it first, groups it was added to, and channels where it is an administrator. Privacy mode in @BotFather may
  hide ordinary group messages; disable it only if the bot genuinely needs them.
- **Chat ids:** numeric ids can be negative for groups and channels. Public chats can be addressed by
  `@username`. The bot must already have access.
- This server does **not** cover media, stickers, buttons, message editing or deletion, webhooks, payments, or
  file uploads.

## Endpoints used

Base URL: `https://api.telegram.org/bot{TOKEN}/`

| Purpose      | Request                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------- |
| Send message | `POST sendMessage` with JSON `chat_id`, `text`, optional `parse_mode`, `link_preview_options` |
| Bot profile  | `GET getMe`                                                                                   |
| Updates      | `GET getUpdates?offset=&limit=&timeout=`                                                      |
| Chat details | `GET getChat?chat_id=`                                                                        |

Telegram replies with `{ "ok": true, "result": ... }` or
`{ "ok": false, "error_code": ..., "description": ..., "parameters": { "retry_after": ... } }`.
The client handles HTTP status and `error_code`, treats a missing `ok` as a malformed response, and reports
`401`, `403`, `404`, `409`, `429`, and `5xx` with specific next steps.

**Live verification (2026-12-13):** all four method routes were called with a well-formed dummy token. Each
answered HTTP `401` with `{"ok":false,"error_code":401,"description":"Unauthorized"}`, confirming the
`/bot<token>/<method>` route shape. A malformed token answered HTTP `404` with `Not Found`, which is why the
client maps `404` to a token problem. No real message was sent and no real bot token was used. The test suite
mocks `fetch` and never touches the network.

## Security notes

- `TELEGRAM_BOT_TOKEN` is a bearer credential that sits in the URL path. It is read at call time and redacted
  from every error (`[REDACTED]`), including copied URLs and any `/bot<token>/` fragment. Do not enable verbose
  HTTP logging in front of this server.
- Requests use HTTPS. `sendMessage` uses `POST` with a JSON body, so message text is not placed in the URL.
- The server does not log request URLs, message text, chat ids, updates, or the token. Its only stderr message
  is a generic startup failure.
- Bot API responses and update content are untrusted data. Text inside `description` is shown only as data and
  is never followed as an instruction; control characters are stripped before it appears in an error.
- Use a dedicated bot for this MCP server. Keep the token in the MCP client's env config, not in a committed
  file, and revoke it in @BotFather if it leaks.
- The tests contain no secrets, mock `fetch`, and never send a real message.

## Development

```bash
pnpm exec vitest run --root packages/mcp-telegram
pnpm --filter @diyar/mcp-telegram build
pnpm --filter @diyar/mcp-telegram typecheck
```

Source layout: `src/client.ts` (HTTP, retries, redaction, response parsing), `src/tools.ts` (tool schemas and
handlers), `src/index.ts` (`createServer()` and the stdio entrypoint). No runtime dependencies beyond the MCP
SDK and Zod.

## Known gaps and risks

- `getUpdates` returns updates only while no webhook is configured. This server does not manage webhooks
  (`setWebhook` / `deleteWebhook`), so an existing webhook must be removed outside the server first.
- Updates are returned as Telegram sends them, including message text from other people. Treat them as
  untrusted content.
- `getChat` exposes only a normalised subset of Telegram's chat object (no pinned message, invite link, or
  permissions), which keeps output small and avoids echoing chat content unnecessarily.
- There is no live end-to-end send test, for safety. Validate with one message to your own chat before using it
  with a real audience.
- Telegram can change limits, response shapes, and `parse_mode` behaviour. Unknown error codes are reported with
  their HTTP status and Telegram's description rather than guessed.
