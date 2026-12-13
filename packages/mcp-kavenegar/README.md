# Kavenegar MCP

An MCP server for [Kavenegar](https://kavenegar.com), the Iranian SMS service. It can send a real SMS, send an
OTP through a Kavenegar verification template, check message delivery status, and read the account's remaining
credit.

> **Sending costs money and reaches real people.** Both sending tools require `confirm: true` and must only be
> called after the user explicitly agreed to the recipients and the exact content. The read-only tools never send
> anything.

This package uses Kavenegar's official REST API. It is not affiliated with Kavenegar; the API and its prices can
change.

## Tools

| Tool                       | Input                                                                                                                                               | Output                                                                                                                                             | Side effect                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `kavenegar_send_sms`       | `receptor` (1–5 Iranian mobile numbers; string, comma-separated string, or array), `message` (1–500 characters), optional `sender`, `confirm: true` | `message_ids`, `messages` (id, status, status text and meaning, sender, receptor, timestamp, cost), `cost_total_rials`, `source`, `retrieved_at`   | Sends a real, paid SMS to every recipient                  |
| `kavenegar_send_otp`       | `receptor` (one Iranian mobile number), `token`, `template`, optional `type` (`sms` or `call`, default `sms`), `confirm: true`                      | `message_ids`, `messages`, `cost_total_rials`, `source`, `retrieved_at`                                                                            | Sends a real OTP SMS or voice call through `verify/lookup` |
| `kavenegar_message_status` | `message_ids` (1–500 numeric ids; comma-separated string or array)                                                                                  | `message_ids`, `messages` with status, status text and meaning, timestamp and cost when Kavenegar returns them, `source`, `retrieved_at`, `cached` | Read-only; sends nothing                                   |
| `kavenegar_account_info`   | none                                                                                                                                                | `account` with `remaining_credit_rials`, `remaining_credit_tomans`, `expires_at`, `account_type`, plus `source`, `retrieved_at`, `cached`          | Read-only; sends nothing                                   |

Every data result has `source: "kavenegar-api"` and an ISO `retrieved_at`. For read-only calls, `cached: true`
means the response came from the 30-second in-memory cache; `retrieved_at` is the time of the original fetch,
not the time the cached copy was served. Errors come back as `isError: true` with a message that says what to
do next.

Accepted Iranian mobile forms: `09121234567`, `9121234567`, `+989121234567`, `00989121234567`. The server
normalises them to `09xxxxxxxxx` before sending. Duplicate recipients in one call are rejected, because that
would send and charge twice.

## API key setup

1. Sign in or create an account at <https://console.kavenegar.com/>.
2. Create an API key and make sure the account has credit and an approved sender line.
3. Set `KAVENEGAR_API_KEY` in the MCP server's environment. Never put it in a file that is committed to git.

| Env var             | Required | Meaning                                                                                                             |
| ------------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| `KAVENEGAR_API_KEY` | yes      | API key. Kavenegar puts it in the URL path.                                                                         |
| `KAVENEGAR_SENDER`  | no       | Default sender line. When unset, `kavenegar_send_sms` omits `sender` and Kavenegar uses the account's default line. |

The sender line must belong to the account. An invalid line returns Kavenegar status `412`; the tool reports it
with that hint. OTP templates manage their own sender line in the Kavenegar panel.

## Install

Build the package once, then point the MCP client at the built `dist/index.js`:

```bash
pnpm --filter @diyar/mcp-kavenegar build
```

### Claude Code

```bash
claude mcp add kavenegar \
  -e KAVENEGAR_API_KEY=your_api_key_here \
  -e KAVENEGAR_SENDER=10004346 \
  -- node /absolute/path/to/Diyar/packages/mcp-kavenegar/dist/index.js
```

Remove the `-e KAVENEGAR_SENDER=...` line to use the account's default sender. Restart Claude Code or check
`/mcp` after adding it.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "kavenegar": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-kavenegar/dist/index.js"],
      "env": {
        "KAVENEGAR_API_KEY": "your_api_key_here",
        "KAVENEGAR_SENDER": "10004346"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Confirmation rules

Sending is a two-step interaction, enforced in the schema and repeated in the tool descriptions:

1. The agent tells the user exactly who will receive the message, the sender line, and the full text (or the OTP
   template and token), and says that sending costs money.
2. The agent waits for an explicit go-ahead in this conversation.
3. Only then does it call `kavenegar_send_sms` or `kavenegar_send_otp` with `confirm: true`.

`confirm` is `z.literal(true)`. Missing or `false` is rejected before any request is made. Treat it as the
user's recorded agreement, not a formality, and never set it for a message the user has not seen.

Other safety behaviour:

- The message text is not echoed in tool output or logs, so it is not stored next to phone numbers.
- OTP tokens are never echoed in errors or summaries.
- A `POST` (send or OTP) is **not** retried after a network error or a 5xx. It may already have been accepted,
  and a retry could deliver and charge twice. A `429` is safe to retry because Kavenegar rejected the request.
  `GET` requests (status and account) are retried up to two times on `429`/5xx.
- A lookup never triggers an action.

## Costs, limits, and statuses

- Every SMS is charged against the account credit. Long messages are split into segments, and each segment is
  charged separately. Kavenegar documents roughly 70 characters per Persian (Unicode) segment and 140 per Latin
  segment. This server caps the text at 500 characters, which can still be several segments.
- OTP messages through `verify/lookup` are also billed per message or voice call. The template must exist and
  be approved in the Kavenegar panel, contain `%token`, and may require Kavenegar's advanced service.
- Credit is returned in **Rials**. `remaining_credit_tomans` is Rials divided by 10, because 1 Toman = 10 Rials.
- This server allows at most **5 recipients** per SMS call and **500 message ids** per status call. Kavenegar
  itself allows up to 200 recipients and 500 status ids per request, so the recipient limit is deliberately
  stricter.
- Kavenegar status values: `1` queued, `2` scheduled, `4`/`5` sent to carrier, `6` failed, `10` delivered,
  `11` undelivered, `13` cancelled, `14` blocked, `100` invalid or unknown id.
- Status is available for the last 48 hours. Older or foreign ids come back as status `100`.
- Kavenegar applies IP restrictions and rate limits (`407`, `416`, `429`, `451`). The tool surfaces these as
  actionable errors.
- Read-only GET responses (status and account) are cached in memory for **30 seconds** per request shape. A
  repeated status check within that window can return the cached snapshot with `cached: true`; wait a few
  seconds for a fresh one.

Check the [Kavenegar panel](https://console.kavenegar.com/) for current prices and line permissions.

## Endpoints used

Base URL: `https://api.kavenegar.com/v1/{API-KEY}/`

| Purpose        | Request                                                                |
| -------------- | ---------------------------------------------------------------------- |
| Send SMS       | `POST sms/send.json` with `receptor`, `message`, optional `sender`     |
| Send OTP       | `POST verify/lookup.json` with `receptor`, `token`, `template`, `type` |
| Message status | `GET sms/status.json?messageid=...`                                    |
| Account info   | `GET account/info.json`                                                |

Kavenegar wraps every response in `{ "return": { "status": 200, "message": "..." }, "entries": ... }`.
The client handles the case where the HTTP status and `return.status` disagree, and treats any non-`200`
`return.status` as an error. HTTP `401`/`403` (and `return.status` `401`/`403`) are reported as an invalid API
key without echoing the request URL.

**Live verification (2026-12-13):** the documentation at <https://kavenegar.com/rest.html> was checked, and
`GET account/info.json` was called with a deliberately invalid key. Kavenegar answered HTTP `403` with
`return.status: 403` and a JSON body, which is the auth path this client handles. No send, OTP, or status call
was made against a real account: that requires a real key, costs money, and would send to a real person. The
tests use a mocked `fetch` and never touch the network.

## Security notes

- `KAVENEGAR_API_KEY` is a bearer credential that appears in the URL path. It is read at call time and redacted
  from every error (`[REDACTED]`), including any `/v1/{key}/` fragment. Do not enable verbose HTTP logging in
  front of this server.
- Requests are sent over HTTPS. Send and OTP use `POST` with a form body so the message text and token are not
  placed in the URL.
- The server does not log request bodies, URLs, phone numbers, message text, or tokens. Its only stderr message
  is a generic startup failure.
- API responses are untrusted data. Only known fields are read; text inside `return.message` is shown as data
  and never followed as an instruction.
- Use a dedicated API key, keep it in the MCP client's env config, and rotate it if it leaks.
- The tests mock `fetch`; there are no secrets in the code, tests, or fixtures, and no test sends an SMS.

## Development

```bash
pnpm exec vitest run --root packages/mcp-kavenegar
pnpm --filter @diyar/mcp-kavenegar build
pnpm --filter @diyar/mcp-kavenegar typecheck
```

Source layout: `src/client.ts` (HTTP, redaction, response parsing), `src/tools.ts` (tool schemas and handlers),
`src/index.ts` (`createServer()` and the stdio entrypoint). No runtime dependencies beyond the MCP SDK and Zod.

## Known gaps and risks

- Kavenegar's `sms/status.json` returns only `messageid`, `status`, and `statustext`. A message timestamp and
  cost are included only when Kavenegar returns them; the API does not expose a separate "delivered at" field.
  The `date` field, when present, is Kavenegar's message Unix timestamp.
- No scheduled sends, inbound SMS, delivery callbacks, or bulk send-array support. The tool set is deliberately
  small.
- There is no live end-to-end test of sending with a real key, for cost and safety reasons. Validate with one
  message to your own number before using it with customers.
- The OTP template must already exist and be approved in the Kavenegar panel. Creating templates is not exposed
  as a tool.
- Kavenegar may change response shapes or add restrictions. Unknown status codes are returned as numbers; the
  meaning is left `null` rather than guessed.
