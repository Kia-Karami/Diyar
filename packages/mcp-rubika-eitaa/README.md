# Rubika and Eitaa MCP

An MCP server for the official [Rubika](https://rubika.ir/botapi) and [Eitaa](https://eitaayar.ir/api)
bot APIs. It can send a real text message from a bot, read the bot's own profile, and read pending
Rubika updates by long polling.

> **Sending reaches real people.** `messenger_send_message` posts a real message and requires
> `confirm: true`. Call it only after the user explicitly agreed to the provider, the exact
> `chat_id`, and the exact text. The read-only tools never send anything.

This package uses the providers' documented bot APIs. It is not affiliated with Rubika or Eitaa.
Neither API is a general-purpose public web API: you need a bot token created in the provider's
own bot panel.

## Provider status

| Provider | Send | getMe | getUpdates | Status                                                                                   |
| -------- | ---- | ----- | ---------- | ---------------------------------------------------------------------------------------- |
| Rubika   | Yes  | Yes   | Yes        | Official docs checked; base URL and token-in-path auth probed live; no real message sent |
| Eitaa    | Yes  | Yes   | **No**     | Official docs checked; base URL and token-in-path auth probed live; no real message sent |

**Eitaa has no `getUpdates`.** The official Eitaa PDF documents only `getMe`, `sendMessage`, and
`sendDocument`. It has no long-polling or `getUpdates` method, so `messenger_get_updates` returns a
clear error for `provider: "eitaa"` instead of inventing an endpoint. `sendDocument` is not exposed
by this server.

## Tools

| Tool                     | Input                                                                               | Output                                                             | Side effect                           |
| ------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------- |
| `messenger_send_message` | `provider` (`rubika` or `eitaa`), `chat_id`, `text` (1-4096 chars), `confirm: true` | `sent`, `provider`, `message_id`, `source`, `retrieved_at`         | Posts a real message to a real chat   |
| `messenger_get_me`       | `provider`                                                                          | `provider`, `me` (bot profile), `source`, `retrieved_at`, `cached` | Read-only; sends nothing              |
| `messenger_get_updates`  | `provider`, optional `offset_id`, optional `limit` (1-100, default 10)              | `provider`, `updates`, `next_offset_id`, `source`, `retrieved_at`  | Read-only; Rubika only; sends nothing |

Every data result includes `source` (`rubika-bot-api` or `eitaa-bot-api`) and an ISO `retrieved_at`.
`messenger_get_me` is cached in memory for **60 seconds** per provider and token; `cached: true`
means the response came from that cache. `messenger_get_updates` is never cached, because polling
must see fresh events. Errors come back as `isError: true` with a message that says what to do next.

The message text and `chat_id` are not echoed in the send result or in errors. A successful send
returns only the provider, the `message_id`, `source`, and `retrieved_at`.

## Auth setup

The selected provider's token is read from the environment at call time. A missing token returns an
actionable error naming the exact env var; the server does not crash at startup.

| Env var            | Provider | Required for      | Where to get it                                                                  |
| ------------------ | -------- | ----------------- | -------------------------------------------------------------------------------- |
| `RUBIKA_BOT_TOKEN` | Rubika   | every Rubika tool | Create a bot with Rubika's BotFather at <https://rubika.ir/BotFather>            |
| `EITAA_BOT_TOKEN`  | Eitaa    | every Eitaa tool  | Create a bot in the Eitaa bot panel at <https://eitaayar.ir/> and copy its token |

Rubika tokens look like `<bot_id>:<secret>`; the colon is part of the token and is kept in the URL
path. Keep both tokens in the MCP client's environment config, never in a file committed to git.

### Missing token

If `RUBIKA_BOT_TOKEN` is not set, every Rubika call fails with an error naming that variable and
<https://rubika.ir/BotFather>. If `EITAA_BOT_TOKEN` is not set, every Eitaa call fails with an error
naming that variable and <https://eitaayar.ir/>. The other provider keeps working.

## Install

Build the package once:

```bash
pnpm --filter @diyar/mcp-rubika-eitaa build
```

Then point the MCP client at the built `dist/index.js`.

### Claude Code

```bash
claude mcp add rubika-eitaa \
  -e RUBIKA_BOT_TOKEN=your_rubika_token_here \
  -e EITAA_BOT_TOKEN=your_eitaa_token_here \
  -- node /absolute/path/to/Diyar/packages/mcp-rubika-eitaa/dist/index.js
```

You may pass only the token for the provider you use. Restart Claude Code or run `/mcp` after
adding the server.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "rubika-eitaa": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-rubika-eitaa/dist/index.js"],
      "env": {
        "RUBIKA_BOT_TOKEN": "your_rubika_token_here",
        "EITAA_BOT_TOKEN": "your_eitaa_token_here"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Endpoints used

### Rubika

Base: `POST https://botapi.rubika.ir/v3/{RUBIKA_BOT_TOKEN}/{method}` with a JSON body. Responses
use `{ "status": "OK", "data": ... }`; failures use a non-`OK` `status`, for example
`{ "status": "INVALID_ACCESS", "dev_message": "token is not valid." }`.

| Tool                     | Method        | Body                                  | Relevant data                                          |
| ------------------------ | ------------- | ------------------------------------- | ------------------------------------------------------ |
| `messenger_send_message` | `sendMessage` | `{ "chat_id": "...", "text": "..." }` | `{ "message_id": "..." }`                              |
| `messenger_get_me`       | `getMe`       | none                                  | `{ "bot": { ... } }` (direct bot fields also accepted) |
| `messenger_get_updates`  | `getUpdates`  | `{ "offset_id": "...", "limit": 10 }` | `{ "updates": [ ... ], "next_offset_id": "..." }`      |

Pass `next_offset_id` from the previous call as `offset_id` to continue. The docs describe
long-polling every few seconds (the guide uses 5 seconds as an example) or a webhook; this server
implements polling only.

### Eitaa

Base: `POST https://eitaayar.ir/api/{EITAA_BOT_TOKEN}/{method}`. The official guide accepts a JSON
body, a URL query string, or a form body; this server sends JSON. Responses use
`{ "ok": true, "result": ... }`; failures use `{ "ok": false, "error_code": 401, "description": "Unauthorized" }`.
Eitaa can return HTTP `200` with `ok: false`, so the client checks the body, not just the HTTP status.

| Tool                     | Method        | Body                                  | Relevant data             |
| ------------------------ | ------------- | ------------------------------------- | ------------------------- |
| `messenger_send_message` | `sendMessage` | `{ "chat_id": "...", "text": "..." }` | `{ "message_id": 85917 }` |
| `messenger_get_me`       | `getMe`       | none                                  | bot profile object        |
| `messenger_get_updates`  | —             | —                                     | Not available             |

`chat_id` is the channel or group id from the Eitaa panel, or the channel username with `@`, for
example `1404` or `@eitaa`.

## Confirmation and safety rules

1. The agent tells the user the provider, the exact `chat_id`, and the full text, and says it will
   post a real message.
2. The agent waits for an explicit go-ahead in this conversation.
3. Only then does it call `messenger_send_message` with `confirm: true`.

`confirm` is `z.literal(true)`; missing or `false` is rejected before any request is made. Treat it
as the user's recorded agreement, not a formality.

Other behaviour:

- The message text is never logged, and it is never returned next to the `chat_id`. The send result
  contains only `sent`, `provider`, `message_id`, `source`, and `retrieved_at`.
- Tokens are part of the request URL. Every error is passed through `redactSecrets`, which removes
  both configured tokens, their URL-encoded forms, `/v3/{token}/` and `/api/{token}/` fragments, and
  token query parameters.
- A `POST` that sends a message is **not retried after a network error or a 5xx**. It may already
  have reached the chat, and a retry could post twice. A `429` is retried, because the request was
  rejected and not delivered. Read-only calls (`getMe`, `getUpdates`) retry `429` and `5xx` up to
  two times with backoff.
- A lookup never triggers a send. `getMe` and `getUpdates` are read-only.
- API responses are untrusted data. Only known fields are read; API error text is shown as data,
  never followed as an instruction.
- The server does not log request bodies, URLs, tokens, chat ids, or message text. Its only stderr
  message is a generic startup failure.

## Limits, rate limits, and risks

- **Text length:** this server caps `text` at **4096 characters** as a conservative limit. Neither
  provider's docs state a hard text limit, so the real limit may be lower; if a send is rejected,
  shorten the text.
- **Updates:** Rubika `limit` is capped at **100** and defaults to **10**. Poll no faster than the
  provider allows; the Rubika guide uses a 5-second interval as an example. There is no webhook
  tool.
- **Rate limits:** both APIs can return HTTP `429`. The client retries `429` up to two times with
  backoff. If it still fails, the error tells the agent to wait and try again.
- **Timeouts:** every request uses a 15-second timeout.
- **Eitaa coverage:** only `getMe` and `sendMessage` are exposed. Eitaa's documented `sendDocument`
  method and any receive/webhook mechanism are out of scope. `getUpdates` is explicitly unavailable.
- **No live send was made.** Sending was tested only against a mocked `fetch`, to avoid posting to a
  real chat. Validate with one message to your own bot or a private test channel before using this
  with real audiences.
- **API stability:** Rubika and Eitaa can change response shapes, status names, or limits. Unknown
  provider statuses are returned as errors with the raw status text rather than guessed.
- **Token safety:** a bot token grants control of the bot. Use a dedicated bot per deployment,
  keep tokens in the MCP client's env config, and rotate a token if it leaks. Do not enable verbose
  HTTP logging in front of this server.

## Live verification

Checked on **2026-12-13**:

- **Rubika docs:** <https://rubika.ir/botapi>, <https://rubika.ir/botapi/methods>, and
  <https://rubika.ir/botapi/models> were fetched. They document the `POST
https://botapi.rubika.ir/v3/{token}/{method}` format, JSON bodies, `getMe`, `sendMessage`,
  `getUpdates`, and the `{ status, data }` envelope.
- **Rubika live probe:** `POST https://botapi.rubika.ir/v3/<syntactically-valid-fake-token>/getMe`
  returned HTTP `200` with `{"status":"INVALID_ACCESS","dev_message":"token is not valid."}`. This
  verifies the base URL, the POST method, and token-in-path auth. A malformed token returned
  `{"status":"INVALID_INPUT"}`.
- **Eitaa docs:** the PDF linked from <https://eitaayar.ir/api>
  (<https://eitaayar.ir/assets/download/API_eitaayar.ir.pdf>) was fetched and read. It documents
  `https://eitaayar.ir/api/{token}`, `getMe`, `sendMessage`, `sendDocument`, and the
  `{ ok, result }` / `{ ok: false, error_code, description }` envelopes.
- **Eitaa live probe:** `POST https://eitaayar.ir/api/<fake-token>/getMe` returned HTTP `200` with
  `{"ok":false,"error_code":401,"description":"Unauthorized"}`. This verifies the base URL and
  token-in-path auth.

No real message was sent to either provider. No real bot token was used.

## Development

```bash
pnpm exec vitest run --root packages/mcp-rubika-eitaa
pnpm --filter @diyar/mcp-rubika-eitaa build
pnpm --filter @diyar/mcp-rubika-eitaa typecheck
```

Source layout: `src/client.ts` (HTTP, envelopes, retries, cache, redaction), `src/tools.ts` (tool
schemas and handlers), `src/index.ts` (`createServer()` and the stdio entrypoint). No runtime
dependencies beyond the MCP SDK and Zod. Tests mock `globalThis.fetch` and never touch the network.

## Known gaps

- Eitaa `getUpdates` is unavailable because the official API does not document it.
- Eitaa `sendDocument`, file sends, polls, keypads, edits, deletes, and webhooks are not exposed.
- Rubika webhooks, files, polls, keypads, edits, and deletes are not exposed.
- There is no live end-to-end send test, for safety and to avoid posting to real chats.
- The Eitaa guide labels itself an experimental version; response shapes follow that document.
- Neither provider's docs state message-length or per-bot rate limits, so the limits above are
  deliberately conservative and may need tuning.
