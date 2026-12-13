# Zarinpal MCP

An MCP server for [Zarinpal](https://www.zarinpal.com), the Iranian payment gateway. It creates payment links,
verifies payments, lists unverified payments, and explains the gateway flow.

> **It does not move money on its own.** `zarinpal_create_payment` only creates a payment link; the buyer pays on
> Zarinpal's own page. `zarinpal_verify_payment` confirms a payment the buyer already made and requires a literal
> `confirm: true` plus the exact authority and amount. The server never asks for or handles card numbers, CVV2,
> passwords, or OTPs.

This package uses Zarinpal's official v4 REST API. It is not affiliated with Zarinpal; the API and its rules can
change. See [Endpoints and verification status](#endpoints-and-verification-status).

## Tools

| Tool                        | Input                                                                                                                                   | Output                                                                                                                                                                                               | Side effect                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `zarinpal_create_payment`   | `amount_toman` (positive integer, max 100,000,000), `description` (1–500 chars), optional `callback_url`, `mobile`, `email`, `order_id` | `authority`, `payment_url`, `amount_toman`, `amount_rial`, `currency`, `gateway_code`, `gateway_message`, fee fields when returned, `sandbox`, `expires_note`, `next_step`, `source`, `retrieved_at` | Creates a pending payment authority on Zarinpal. No charge, no transfer            |
| `zarinpal_verify_payment`   | `authority`, `amount_toman` (must match the payment exactly), optional masked `card_pan`, `confirm: true`                               | `verified`, `already_verified`, `code`, `message`, `ref_id`, both amounts, `card_pan` (masked, from Zarinpal), `card_pan_matches`, `next_step`, `source`, `retrieved_at`                             | Confirms/verifies an existing payment on Zarinpal's side. Requires `confirm: true` |
| `zarinpal_list_unverified`  | optional `page` (1-based, default 1)                                                                                                    | `payments` with `authority`, `amount_rial`, `amount_toman`, `callback_url`, `referer`, `date`; page metadata, `source`, `retrieved_at`                                                               | Read-only                                                                          |
| `zarinpal_get_gateway_info` | none                                                                                                                                    | Configured/sandbox status, env vars, endpoints, flow, amount rule, safety notes, panel and docs links                                                                                                | Read-only; works during setup                                                      |

Every data result includes `source` (`zarinpal-api` or `zarinpal-docs`) and an ISO `retrieved_at`. Errors return
`isError: true` with a message that says what to do next.

## Amounts: Toman in, Rial at the API

Zarinpal's v4 API takes **Rial (IRR)**. This server's tool inputs are **Toman**:

```
amount_rial = amount_toman x 10
```

Every create and verify result returns both `amount_toman` and `amount_rial`, plus `currency: "IRR"`, so the
agent cannot mix them up. The maximum is **100,000,000 Toman** (1,000,000,000 Rial), which is Zarinpal's
documented limit (error `-41`). Amounts must be positive integers.

Unverified payments come back from Zarinpal in Rial and are also converted to Toman, so both values are present.

## Merchant setup

1. Sign in to the Zarinpal panel (dashboard): <https://next.zarinpal.com/beta/panel>.
2. Create or open a payment gateway/terminal and copy its **36-character merchant ID**.
3. Register the callback domain in the panel. Zarinpal rejects a `callback_url` on a different domain (`-14`).
4. Set the env vars in the MCP client's configuration (never commit them):

| Env var                 | Required | Meaning                                                                            |
| ----------------------- | -------- | ---------------------------------------------------------------------------------- |
| `ZARINPAL_MERCHANT_ID`  | yes      | 36-character merchant ID from the Zarinpal panel                                   |
| `ZARINPAL_SANDBOX`      | no       | `true` uses `sandbox.zarinpal.com` instead of `payment.zarinpal.com`               |
| `ZARINPAL_CALLBACK_URL` | no       | Default return URL when `zarinpal_create_payment` is called without `callback_url` |

Zarinpal requires a `callback_url` for every payment request. The tool accepts it as an argument or falls back to
`ZARINPAL_CALLBACK_URL`; with neither, it returns an actionable error instead of calling the API.

If `ZARINPAL_MERCHANT_ID` is missing, every API tool returns an error naming the variable and the panel link. The
value is read at call time and is never logged, echoed, or included in tool output.

## Sandbox

```bash
ZARINPAL_SANDBOX=true
```

Sandbox mode replaces the host in every URL:

|              | Production                                             | Sandbox                                                |
| ------------ | ------------------------------------------------------ | ------------------------------------------------------ |
| API          | `https://payment.zarinpal.com`                         | `https://sandbox.zarinpal.com`                         |
| Payment page | `https://payment.zarinpal.com/pg/StartPay/{authority}` | `https://sandbox.zarinpal.com/pg/StartPay/{authority}` |

Zarinpal's sandbox docs say the merchant ID can be any UUID string and that sandbox authorities start with `S`.
This server still requires `ZARINPAL_MERCHANT_ID` to be set, as a deliberate guard against accidentally running
unconfigured. No real money moves in the sandbox.

## Callback and verify flow

```text
zarinpal_create_payment
        │  returns authority + payment_url
        ▼
User opens payment_url and pays on Zarinpal's page
        │
        ▼
Zarinpal redirects to callback_url
   ?Authority=A000...&Status=OK     ← payment succeeded
   ?Authority=A000...&Status=NOK    ← failed or cancelled; do not verify
        │
        ▼
zarinpal_verify_payment
   authority: the same A000...
   amount_toman: exactly the amount used to create the payment
   confirm: true
        │
        ▼
code 100 → verified, record ref_id
code 101 → already verified (this is not a new payment)
code -50 → amount mismatch; nothing verified
```

The agent must:

1. Create the link and show the user `payment_url`. Creating a link is not a payment.
2. Wait for the buyer to pay.
3. Verify **only** when the user explicitly asks about that specific payment, with the exact authority and
   amount. Never verify proactively, in a loop, or for a payment the user did not ask about.
4. Report `verified: true` only for `code` 100 or 101. Record `ref_id`. On any other code, say the verification
   failed and show the code and message.
5. Repeat calls after success return `101`; do not treat them as a second payment.

`confirm` is `z.literal(true)`. Missing or `false` is rejected before any request is made. The amount is checked
by Zarinpal: a mismatch returns `-50`, and this server reports `verified: false`.

Optional `card_pan` is the **masked** card number from the buyer (for example `6037-****-1234`). Zarinpal's verify
endpoint does not accept a card number as an input, so this server does not send it. It compares the last four
digits with the `card_pan` Zarinpal returns and reports `card_pan_matches` (`true`, `false`, or `null` when no
value was supplied). Never pass a full PAN, CVV2, password, or OTP.

## Install

Build once from the repository root:

```bash
pnpm --filter @diyar/mcp-zarinpal build
```

### Claude Code

```bash
claude mcp add zarinpal \
  -e ZARINPAL_MERCHANT_ID=your_36_character_merchant_id \
  -e ZARINPAL_CALLBACK_URL=https://example.com/payment/callback \
  -- node /absolute/path/to/Diyar/packages/mcp-zarinpal/dist/index.js
```

For the sandbox, add `-e ZARINPAL_SANDBOX=true`. After adding it, run `/mcp` to check the connection.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "zarinpal": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-zarinpal/dist/index.js"],
      "env": {
        "ZARINPAL_MERCHANT_ID": "your_36_character_merchant_id",
        "ZARINPAL_CALLBACK_URL": "https://example.com/payment/callback",
        "ZARINPAL_SANDBOX": "false"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`. Any MCP client that speaks stdio can
start `node /absolute/path/to/Diyar/packages/mcp-zarinpal/dist/index.js` with the same env vars.

## Endpoints and verification status

All endpoints are `POST` with a JSON body. They were checked against the official documentation at
<https://docs.zarinpal.com/paymentGateway/connectToGateway.html>, the unverified-methods page, and the sandbox
page on **2026-12-13**.

| Purpose         | Endpoint                                                          | Status                                                                                 |
| --------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Payment request | `POST https://payment.zarinpal.com/pg/v4/payment/request.json`    | Matches the docs; not called live with a merchant ID                                   |
| Verify          | `POST https://payment.zarinpal.com/pg/v4/payment/verify.json`     | Matches the docs; not called live with a merchant ID                                   |
| Unverified list | `POST https://payment.zarinpal.com/pg/v4/payment/unVerified.json` | Matches the docs; not called live with a merchant ID                                   |
| Payment page    | `GET https://payment.zarinpal.com/pg/StartPay/{authority}`        | Documented redirect URL; not opened live                                               |
| Sandbox API     | `https://sandbox.zarinpal.com/pg/v4/payment/...`                  | Host checked for reachability only (a `GET` to a POST-only endpoint returned HTTP 405) |

Request fields sent: `merchant_id`, `amount` (Rial), `currency: "IRR"`, `description`, `callback_url`, and
`metadata` (`mobile`, `email`, `order_id`) when supplied.

Verify fields sent: `merchant_id`, `amount` (Rial), `authority`.

Unverified fields sent: `merchant_id` only. The docs list no pagination parameter and cap the response at the
latest 100 unverified payments; this server paginates that list locally at 20 per page.

No live payment or verification was made: that needs a user-provided merchant ID and, in production, real money.

## Security notes

- `ZARINPAL_MERCHANT_ID` is read from the environment at call time. It is never logged, returned, or placed in a
  URL. Tool errors also redact it if an API message ever contains it.
- No secrets are committed. Tests use a fake UUID merchant ID and a mocked `fetch`; they never touch the network.
- The server never handles card numbers, CVV2, passwords, or OTPs. Buyers pay on Zarinpal's own page.
- Verification is a separate, explicit action: literal `confirm: true`, exact authority, exact amount. A lookup
  never triggers verification.
- API responses are untrusted data. Only documented fields are read; text in `message` is shown as data, never
  followed as an instruction, truncated to 500 characters, and stripped of control characters.
- Requests use HTTPS, a 15-second timeout, the `diyar-mcp/zarinpal` User-Agent, and retry `429`/5xx up to two
  times. Network errors are not retried.
- Responses are not cached and request bodies are not logged.
- Restrict the terminal's IP/domain in the Zarinpal panel. Zarinpal enforces terminal status, registered callback
  domains, limits, and rate limits (`-10` to `-19`).

## Limits, risks, and known gaps

- The API's minimum amount and the exact lifetime of an unpaid authority are not documented. The server accepts
  any positive integer Toman up to the documented maximum and does not promise a specific link lifetime. Create a
  new link if one expires.
- `unVerified` returns at most the latest 100 payments and has no documented pagination. The `page` argument
  paginates locally; it does not fetch older records from Zarinpal.
- `card_pan` is a response field in Zarinpal's docs, not an input. This server uses it only for a last-four
  comparison and never sends it. Do not pass a full card number.
- A `5xx` on payment creation is retried (per the repository conventions). If Zarinpal actually created the
  authority before failing, the retry can create a second, unused authority. No money is charged until a buyer
  pays one of them.
- Only the v4 REST payment methods are covered. Refunds, reversals, transaction inquiry, GraphQL, saved cards,
  and subscriptions are out of scope.
- No live end-to-end payment has been tested. Sandbox behavior can differ from production. Validate with a small
  sandbox or real payment before relying on it.
- Zarinpal can change error codes, response shapes, or restrictions. Unknown codes are surfaced as numbers rather
  than guessed; the agent should not assume success from an unknown code.

## Development

```bash
pnpm exec vitest run --root packages/mcp-zarinpal
pnpm --filter @diyar/mcp-zarinpal build
pnpm --filter @diyar/mcp-zarinpal typecheck
```

Source layout:

- `src/client.ts` — Zarinpal v4 HTTP client, amount conversion, response parsing, error hints, merchant-ID redaction
- `src/tools.ts` — tool schemas, confirm gate, output shaping
- `src/index.ts` — `createServer()` and the stdio entrypoint
- `test/index.test.ts` — mocked `fetch` tests: create, conversion, missing merchant ID, API errors, verify
  success/mismatch, malformed JSON, sandbox, pagination
