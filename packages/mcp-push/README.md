# Push MCP (Pushe + Chabok)

An MCP server for the Iranian push notification services [Pushe](https://pushe.co) and
[Chabok](https://github.com/chabok-io/chabok-docs). It sends one real push notification through
either provider and reports whether the provider is configured.

> **Sending is a real, irreversible action.** A notification goes to real devices, and without
> `target` it is broadcast to every user of the configured app. The sending tool requires
> `confirm: true` and must only be called after the user explicitly agreed to the provider, the
> exact title and body, and the audience. The other two tools are read-only and send nothing.

This package uses the providers' documented HTTP APIs. It is not affiliated with Pushe or Chabok;
their APIs, limits, and prices can change.

## Tools

| Tool                     | Input                                                                                                                            | Output                                                                                                                                                                                                  | Side effect                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `push_send_notification` | `provider` (`pushe` or `chabok`), `title` (1–200 chars), `body` (1–4000 chars), optional `target` (1–500 chars), `confirm: true` | `sent`, `provider`, `mode` (`broadcast`/`targeted`), `target_type`, `target_count`, `broadcast`, `broadcast_scope`, `http_status`, `malformed_response`, sanitized `response`, `source`, `retrieved_at` | Sends one real push notification to one recipient or to all app users |
| `push_provider_info`     | optional `provider`                                                                                                              | Configuration for one or both providers: env var names, base URL, auth style, send endpoints, whether token/app id are set, `source`, `retrieved_at`                                                    | Read-only; sends nothing and never returns token values               |
| `push_validate_token`    | `provider`                                                                                                                       | `ready`, `token_configured`, `app_id_configured`, `locally_well_formed`, `remote_checked: false`, `notification_sent: false`, note, `source`, `retrieved_at`                                            | Read-only and offline; sends nothing                                  |

Every data result includes `source` and an ISO `retrieved_at`. Errors come back as `isError: true`
with a message that says what to do next.

### Audience and `target`

| Provider | No `target` (broadcast)                                                         | With `target`                                                           |
| -------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Pushe    | `POST /v2/messaging/notifications/` (`app_ids` + `data`), every user of the app | `POST /v2/messaging/rapid/` (`app_id` + `custom_id: [target]` + `data`) |
| Chabok   | `POST /api/push/notifyUsers` with `target: {}`, every user of the app           | `POST /api/push/notifyUser` with `userId: target`                       |

- A Pushe `target` is a **`custom_id`** that your app assigns through the Pushe SDK.
- A Chabok `target` is a **Chabok `userId`**.
- The broadcast default is documented by both providers. The tool result sets `broadcast: true`
  and fills `broadcast_scope` with the exact default, so the agent can state it to the user.
- The target value, title, and body are not echoed in tool results.

## Environment variables

| Env var         | Required for | Meaning                                                                                              |
| --------------- | ------------ | ---------------------------------------------------------------------------------------------------- |
| `PUSHE_TOKEN`   | Pushe        | Pushe authentication key. Sent as `Authorization: Token <PUSHE_TOKEN>`.                              |
| `PUSHE_APP_ID`  | Pushe        | Pushe application id. Required by both Pushe send endpoints.                                         |
| `CHABOK_TOKEN`  | Chabok       | Chabok access token. Sent as the `access_token` query parameter.                                     |
| `CHABOK_APP_ID` | Chabok       | Chabok application id. The production base URL is `https://{CHABOK_APP_ID}.push.adpdigital.com/api`. |

A tool that needs a provider errors with the exact env var name when one is missing. The app id
variables are separate because both documented APIs require an app identifier in addition to the
token.

### Getting the values

- **Pushe:** sign in at <https://console.pushe.co>. The authentication key is under the web
  service / API menu, and the app id is shown on the app page. Docs:
  <https://docs.pushe.co/docs/mobile-api/authentication> and
  <https://docs.pushe.co/docs/mobile-api/get-app-id>.
- **Chabok:** copy the access token and app id from the Chabok panel under settings / accesses and
  tokens. The official docs repository is
  <https://github.com/chabok-io/chabok-docs/blob/dev/rest-api/guide.md>. On 2026-12-13
  `doc.chabok.io` did not resolve and `chabok.io` did not serve the documentation from this
  environment, so the GitHub repository is the source used here.

Never commit tokens. Keep them in the MCP client's environment configuration and rotate them if
they leak.

## Install

Build the package once, then point the MCP client at the built `dist/index.js`:

```bash
pnpm --filter @diyar/mcp-push build
```

### Claude Code

```bash
claude mcp add push \
  -e PUSHE_TOKEN=your_pushe_token \
  -e PUSHE_APP_ID=your_pushe_app_id \
  -e CHABOK_TOKEN=your_chabok_token \
  -e CHABOK_APP_ID=your_chabok_app_id \
  -- node /absolute/path/to/Diyar/packages/mcp-push/dist/index.js
```

Omit the two env vars for a provider you do not use. Restart Claude Code or check `/mcp` after
adding it.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "push": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-push/dist/index.js"],
      "env": {
        "PUSHE_TOKEN": "your_pushe_token",
        "PUSHE_APP_ID": "your_pushe_app_id",
        "CHABOK_TOKEN": "your_chabok_token",
        "CHABOK_APP_ID": "your_chabok_app_id"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Confirmation and safety rules

1. The agent states the provider, the exact title and body, and the audience (one recipient or
   broadcast to all users), and says that the notification cannot be undone.
2. The user explicitly agrees in the conversation.
3. Only then does the agent call `push_send_notification` with `confirm: true`.

`confirm` is `z.literal(true)`. Missing or `false` is rejected before any request is made.

Other safety behaviour:

- **No retries on send.** A network error or 5xx may mean the notification was accepted. The
  error tells the agent to check the provider panel before retrying, to avoid sending it twice.
  A 429 is also returned without retrying.
- **No token, device id, user id, title, or body logging.** Chabok carries the token in the query
  string, so request URLs are never included in errors. Provider responses are sanitized before
  they are returned, and `[REDACTED]` replaces any echoed token or request value.
- **No lookup triggers a send.** `push_provider_info` and `push_validate_token` never call the
  provider.
- **App id validation.** `CHABOK_APP_ID` must be a single hostname label, so it cannot change the
  request host.
- **Redirects are not followed.** A 3xx response is treated as a failed send, so a redirect
  cannot forward the Pushe `Authorization` header or the Chabok `access_token` to another host.
- **Server limits.** Title 200 characters, body 4000 characters, target 500 characters. These are
  this server's limits, not claims about the providers' exact limits.

## Endpoints used

### Pushe

Base URL: `https://api.pushe.co`

| Purpose         | Request                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------- |
| Broadcast       | `POST /v2/messaging/notifications/` with `app_ids` and `data.title` / `data.content`      |
| One `custom_id` | `POST /v2/messaging/rapid/` with `app_id`, `custom_id`, and `data.title` / `data.content` |

Authentication: `Authorization: Token <PUSHE_TOKEN>`. Docs:
<https://docs.pushe.co/docs/mobile-api/simple-notification> and
<https://docs.pushe.co/docs/mobile-api/transactional-notification>.

### Chabok

Production base URL: `https://{CHABOK_APP_ID}.push.adpdigital.com/api`

| Purpose      | Request                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------- |
| Broadcast    | `POST /push/notifyUsers?access_token=...` with `target: {}`, `content`, `notification.title/body` |
| One `userId` | `POST /push/notifyUser?access_token=...` with `userId`, `content`, `notification.title/body`      |

Authentication: the `access_token` query parameter. Docs:
<https://github.com/chabok-io/chabok-docs/blob/dev/rest-api/send-push-notification.md>.
The documented example base URL is `https://sandbox.push.adpdigital.com/api`; production uses the
app-id subdomain above.

## Live verification status

Checked on **2026-12-13**.

- **Pushe documentation:** fetched from `docs.pushe.co`: authentication, simple notification,
  transactional notification, app id, and notification keys pages. The base URL
  `https://api.pushe.co`, the `Authorization: Token` header, and both send paths are stated
  directly in those pages.
- **Pushe live API:** a `POST` with a deliberately invalid token and an incomplete body was
  attempted against both endpoints. The connection timed out from this environment, so the auth
  error path was not observed live. No notification was sent.
- **Chabok documentation:** the official `chabok-io/chabok-docs` repository (dev branch),
  `rest-api/guide.md` and `rest-api/send-push-notification.md`, documents the base URL,
  `access_token` query auth, `notifyUsers`, and `notifyUser`, including the `target: {}` broadcast
  default. The official `chabokpush/chabok-php-demo` Swagger client independently confirms the
  sandbox base URL and `/push/notifyUsers` / `/push/notifyUser` paths.
- **Chabok live API:** a `POST` with a deliberately invalid token was attempted against the
  sandbox. `sandbox.push.adpdigital.com` did not resolve from this environment, so the auth error
  path was not observed live. No notification was sent.
- **End-to-end send:** not tested. A real send needs a real token and app id, sends to real
  devices, and cannot be undone with either provider. The test suite mocks `fetch` and never
  touches the network.

Treat the send endpoints as documentation-verified, not live-proven. Validate with one message to
your own device before using the server with customers.

## Development

```bash
pnpm exec vitest run --root packages/mcp-push
pnpm --filter @diyar/mcp-push build
pnpm exec eslint packages/mcp-push
pnpm exec prettier --write packages/mcp-push
```

Source layout: `src/client.ts` (HTTP, provider request building, redaction, response parsing),
`src/tools.ts` (tool schemas and handlers), `src/index.ts` (`createServer()` and the stdio
entrypoint). No runtime dependencies beyond the MCP SDK and Zod.

## Risks and known gaps

- **Broadcast is broad.** Omitting `target` reaches every user of the app. There is no preview or
  dry-run tool, because neither provider documents one.
- **Pushe transactional notifications are not stored in the panel** and have no statistics. This
  is documented behaviour of `/v2/messaging/rapid/`; use it when that trade-off is acceptable.
- **No delivery status.** Neither reviewed API documents a token-introspection, account, or
  message-status endpoint. `push_validate_token` is therefore a local configuration check with
  `remote_checked: false`; it does not invent a remote validation call.
- **No retries.** This is deliberate for a non-idempotent action. A 5xx or timeout can leave the
  outcome unknown; check the provider panel before retrying.
- **Provider rate limits are not documented in the reviewed pages**, so the server does not claim
  a number. A 429 is surfaced as an actionable error.
- **Chabok documentation hosting was unreachable from this environment** on 2026-12-13. The
  implementation follows the official docs repository and the official Swagger client. Confirm
  the current base URL and auth in the Chabok panel before production use.
- **Pushe response bodies are not documented** on the reviewed pages. The tool returns the parsed
  body as sanitized `response` data and marks `malformed_response: true` if a 2xx body is not
  JSON; it does not guess at fields.
- **Titles and bodies are passed through unchanged**, apart from the length limits. The server
  does not translate, truncate, or rewrite them.
- **Only one recipient per call.** Bulk sends and segments beyond `target` are not exposed.
  Pushe's transactional endpoint accepts up to 500 ids per request and Chabok supports segment
  filters, but this server deliberately sends one notification at a time.
