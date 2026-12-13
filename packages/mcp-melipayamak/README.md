# Melipayamak MCP

An MCP server for [Melipayamak](https://www.melipayamak.com), the Iranian SMS service. It can send a real SMS, send an
OTP through Melipayamak's OTP service, check delivery status, and read the account's remaining credit.

> **Sending costs money and reaches real people.** Both sending tools require `confirm: true` and must only be
> called after the user explicitly agreed to the recipients, the sender line, and the exact content. The read-only
> tools never send anything.

This package uses Melipayamak's official Console REST API. It is not affiliated with Melipayamak; the API and its
prices can change.

## Tools

| Tool                         | Input                                                                                                                                               | Output                                                                                                                       | Side effect                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `melipayamak_send_sms`       | `receptor` (1–5 Iranian mobile numbers; string, comma-separated string, or array), `message` (1–500 characters), optional `sender`, `confirm: true` | `rec_ids`, `recipients_count`, `source`, `retrieved_at`                                                                      | Sends a real, paid SMS to every recipient |
| `melipayamak_send_otp`       | `receptor` (exactly one Iranian mobile number), optional `otp_record_id`, `confirm: true`                                                           | `code` (the generated OTP), `source`, `retrieved_at`                                                                         | Sends a real, paid OTP SMS to one person  |
| `melipayamak_message_status` | `rec_ids` (1–100 numeric delivery record ids; comma-separated string or array)                                                                      | `results` with `rec_id`, `status_code`, Persian `status_text` and an English `status_meaning`, plus `source`, `retrieved_at` | Read-only; sends nothing                  |
| `melipayamak_account_credit` | none                                                                                                                                                | `account` with `credit_rials` and `credit_tomans`, plus `source`, `retrieved_at`, `cached`                                   | Read-only; sends nothing                  |

Every data result has `source: "melipayamak-api"` and an ISO `retrieved_at`. For the credit call, `cached: true`
means the response came from the 30-second in-memory cache; `retrieved_at` is the time of the original fetch, not
the time the cached copy was served. Errors come back as `isError: true` with a message that says what to do next.

Accepted Iranian mobile forms: `09121234567`, `9121234567`, `+989121234567`, `00989121234567`. The server
normalises them to `09xxxxxxxxx` before sending. Duplicate recipients in one call are rejected, because that would
send and charge twice.

The OTP tool uses Melipayamak's OTP service, which **generates** the code and sends it. The API returns that code,
and the tool passes it back as `code` so the calling system can verify the user. Do not print it to the user, log
it, or put it in a summary.

## Credential setup

The Console REST API authenticates with a **console API key in the URL path**. It does not use the legacy SOAP
username/password credentials, so only `MELIPAYAMAK_API_KEY` is required.

1. Sign in or create an account at <https://console.melipayamak.com/>.
2. Make sure the account has credit and a configured sender line, and that the OTP service is set up if you use
   `melipayamak_send_otp`.
3. Create an API key on the console's API page (<https://console.melipayamak.com/api>).
4. Set `MELIPAYAMAK_API_KEY` in the MCP server's environment. Never put it in a file committed to git.

| Env var               | Required | Meaning                                                                                                                |
| --------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `MELIPAYAMAK_API_KEY` | yes      | Console API key. Melipayamak puts it in the URL path.                                                                  |
| `MELIPAYAMAK_SENDER`  | no       | Default sender line. Used when `melipayamak_send_sms` is called without `sender`. The line must belong to the account. |

A missing API key returns an actionable error naming `MELIPAYAMAK_API_KEY` and the console URL. It does not crash
and it does not call the network.

## Install

Build the package once, then point the MCP client at the built `dist/index.js`:

```bash
pnpm --filter @diyar/mcp-melipayamak build
```

### Claude Code

```bash
claude mcp add melipayamak \
  -e MELIPAYAMAK_API_KEY=your_console_key_here \
  -e MELIPAYAMAK_SENDER=50001234 \
  -- node /absolute/path/to/Diyar/packages/mcp-melipayamak/dist/index.js
```

Remove the `-e MELIPAYAMAK_SENDER=...` line to pass the sender line per call. Restart Claude Code or check `/mcp`
after adding it.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "melipayamak": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-melipayamak/dist/index.js"],
      "env": {
        "MELIPAYAMAK_API_KEY": "your_console_key_here",
        "MELIPAYAMAK_SENDER": "50001234"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Confirmation rules

Sending is a two-step interaction, enforced in the schema and repeated in the tool descriptions:

1. The agent tells the user exactly who will receive the message, the sender line, and the full text (or that an
   OTP will be generated and sent), and says that sending costs money.
2. The agent waits for an explicit go-ahead in this conversation.
3. Only then does it call `melipayamak_send_sms` or `melipayamak_send_otp` with `confirm: true`.

`confirm` is `z.literal(true)`. Missing or `false` is rejected before any request is made. Treat it as the user's
recorded agreement, not a formality, and never set it for a message the user has not seen.

Other safety behaviour:

- The message text and the recipient number are not echoed in tool output. The send result contains only the
  delivery record ids and a count.
- A send is **not** retried after a network error or a 5xx. It may already have been accepted, and a retry could
  deliver and charge twice. A `429` is safe to retry because Melipayamak refused the request before processing.
- Read-only calls (status and credit) are retried up to two times on `429`, 5xx, and network errors.
- A lookup never triggers an action.

## Costs, limits, and statuses

- Every SMS is charged against the account credit. Long messages are split into segments and each segment is
  charged separately. This server caps the text at 500 characters, which can still be several segments.
- The credit endpoint returns the amount **in Rials**; `credit_tomans` is Rials divided by 10, because
  1 Toman = 10 Rials.
- This server allows at most **5 recipients** per SMS call and **100 delivery record ids** per status call.
- Melipayamak OTP service: the code is generated by Melipayamak; the account must have an OTP service configured
  in the console. If the account has more than one OTP settings record, pass `otp_record_id` (sent as `with`).
- Delivery status codes: `1` delivered to phone, `0` sent to carrier, `8` reached carrier, `2` not delivered,
  `100` unknown, `200` sent, `300` filtered, `400` in the send queue, `500` not accepted, `-1` not sent. Negative
  API-level codes (`-2`, `-3`, `-10`, `-108`, `-109`, `-110`) are reported with an English meaning too; unknown
  codes are returned as numbers with the meaning left `null` rather than guessed.
- Read-only credit responses are cached in memory for **30 seconds** per API key. A repeated call within that
  window returns the cached snapshot with `cached: true`.

Check the [Melipayamak console](https://console.melipayamak.com/) and <https://www.melipayamak.com/price/> for
current prices and line permissions.

## Endpoints used

Base URL: `https://console.melipayamak.com/api/`

| Purpose         | Request                                                                  |
| --------------- | ------------------------------------------------------------------------ |
| Send (1)        | `POST send/simple/{API-KEY}` with `{ from, to, text }`                   |
| Send (2–5)      | `POST send/advanced/{API-KEY}` with `{ from, to: [...], text, udh: "" }` |
| Send OTP        | `POST send/otp/{API-KEY}` with `{ to, with? }`                           |
| Delivery status | `POST receive/status/{API-KEY}` with `{ recIds: [...] }`                 |
| Account credit  | `GET receive/credit/{API-KEY}`                                           |

The API returns JSON. Send responses contain `recId` (simple) or `recIds` (advanced); OTP returns `code`; status
returns `results` and `resultsAsCode`; credit returns `amount`. HTTP `400` with a `status` such as
`کلید کنسول معتبر نیست` ("the console key is not valid") is reported as an invalid API key without echoing the
request URL.

**Live verification (2026-12-13):** the console API documentation at <https://console.melipayamak.com/api> and the
JavaScript bundle behind it were checked for the exact paths and request/response shapes. Each endpoint above was
then called with a deliberately invalid key:

- `POST send/simple/...` → HTTP `400` `{"status":"کلید کنسول معتبر نیست"}`
- `POST send/advanced/...` → HTTP `400` with the same body
- `POST send/otp/...` → HTTP `400` with the same body
- `POST receive/status/...` → HTTP `400` with the same body
- `GET receive/credit/...` → HTTP `400` with the same body (and `POST` → HTTP `405`, confirming GET)

No send, OTP, or status call was made against a real account: that requires a real key, costs money, and would
send to a real person. The tests use a mocked `fetch` and never touch the network.

## Security notes

- `MELIPAYAMAK_API_KEY` is a bearer credential that appears in the URL path. It is read at call time and redacted
  from every error (`[REDACTED]`), including any `/api/{scope}/{method}/{key}` fragment. Do not enable verbose
  HTTP logging in front of this server.
- Requests are sent over HTTPS. Send and OTP use `POST` with a JSON body so the message text and the generated OTP
  are not placed in the URL.
- The server does not log request bodies, URLs, phone numbers, message text, or OTP codes. Its only stderr message
  is a generic startup failure.
- API responses are untrusted data. Only known fields are read; text inside `status` is stripped of control
  characters, whitespace-collapsed, length-capped, and shown as data, and is never followed as an instruction.
  Long digit sequences in that text are masked.
- Use a dedicated API key, keep it in the MCP client's env config, and rotate it if it leaks.
- The tests mock `fetch`; there are no secrets in the code, tests, or fixtures, and no test sends an SMS.

## Development

```bash
pnpm exec vitest run --root packages/mcp-melipayamak
pnpm --filter @diyar/mcp-melipayamak build
pnpm --filter @diyar/mcp-melipayamak typecheck
```

Source layout: `src/client.ts` (HTTP, redaction, response parsing), `src/tools.ts` (tool schemas and handlers),
`src/index.ts` (`createServer()` and the stdio entrypoint). No runtime dependencies beyond the MCP SDK and Zod.

## Known gaps and risks

- No scheduled sends, inbound SMS, shared/pattern templates, bulk send-array beyond 5 recipients, or inbox tools.
  The tool set is deliberately small.
- The legacy SOAP API (`rest.payamak-panel.com`, username/password) is not used. This server targets the Console
  REST API only.
- Melipayamak generates the OTP code; there is no way to supply your own code through the official OTP endpoint.
  If you need a pattern with your own token, that is a separate `send/shared` endpoint and is not exposed here.
- There is no live end-to-end test of sending with a real key, for cost and safety reasons. Validate with one
  message to your own number before using it with customers.
- Melipayamak may change response shapes or add restrictions. Unknown status codes are returned as numbers; the
  meaning is left `null` rather than guessed.
