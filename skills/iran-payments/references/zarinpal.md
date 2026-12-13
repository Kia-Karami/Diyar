# Zarinpal tool reference

Source: `packages/mcp-zarinpal/README.md`. The server uses Zarinpal's official
v4 REST API. Endpoint shapes were checked against the official docs on
2026-12-13; no live payment or verification was made (that needs a merchant ID
and, in production, real money).

## Tools

| Tool                        | Input                                                                                                                                 | Output                                                                                                                                                                     | Side effect                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `zarinpal_create_payment`   | `amount_toman` (positive integer, max 100,000,000), `description` 1–500 chars, optional `callback_url`, `mobile`, `email`, `order_id` | `authority`, `payment_url`, both amounts, `currency: "IRR"`, gateway code/message, fee fields when returned, `sandbox`, expiry note, `next_step`, `source`, `retrieved_at` | Creates a pending authority. No charge, no transfer    |
| `zarinpal_verify_payment`   | `authority`, exact `amount_toman`, optional masked `card_pan`, `confirm: true` (literal)                                              | `verified`, `already_verified`, `code`, `message`, `ref_id`, both amounts, masked `card_pan`, `card_pan_matches`, `next_step`                                              | Confirms an existing payment. Requires `confirm: true` |
| `zarinpal_list_unverified`  | optional `page` (1-based)                                                                                                             | Payments with authority, both amounts, callback, referer, date; page metadata                                                                                              | Read-only                                              |
| `zarinpal_get_gateway_info` | none                                                                                                                                  | Configured/sandbox status, env vars, endpoints, flow, amount rule, safety notes, panel/docs links                                                                          | Read-only; works during setup                          |

## Amounts

- Tool inputs are **Toman**; the API takes **Rial (IRR)**:
  `amount_rial = amount_toman × 10`.
- Every create and verify result returns both, plus `currency: "IRR"`.
- Maximum: **100,000,000 Toman** (1,000,000,000 Rial), Zarinpal error `-41`.
- Positive integers only.

## Flow and codes

```text
zarinpal_create_payment
   → authority + payment_url (nothing charged)
user pays on Zarinpal's page
   → redirect to callback with Authority and Status
      Status=OK  → payment succeeded, now verify server-side
      Status=NOK → failed or cancelled; do not verify
zarinpal_verify_payment (confirm: true, exact amount)
   100 → verified; record ref_id
   101 → already verified; not a new payment
   -50 → amount mismatch; nothing verified
```

Other documented code families the server surfaces:

- `-10` to `-19` — terminal status, registered callback domain, limits, rate
  limits.
- `-14` — callback URL domain does not match the registered domain.
- `-41` — amount above the maximum.

Unknown codes are returned as numbers and must not be treated as success.

## Environment

| Variable                | Required | Meaning                                        |
| ----------------------- | -------- | ---------------------------------------------- |
| `ZARINPAL_MERCHANT_ID`  | yes      | 36-character merchant ID from the panel        |
| `ZARINPAL_SANDBOX`      | no       | `true` uses `sandbox.zarinpal.com`             |
| `ZARINPAL_CALLBACK_URL` | no       | Default return URL when the tool call omits it |

- Missing merchant ID returns an actionable error naming the variable and panel
  link; it is never logged, echoed, or placed in a URL.
- Zarinpal requires a callback URL for every payment. Register the callback
  domain in the panel first.
- Sandbox merchants can use any UUID string; sandbox authorities start with `S`.
  No real money moves in sandbox.

## Install

```bash
pnpm --filter @diyar/mcp-zarinpal build
claude mcp add zarinpal \
  -e ZARINPAL_MERCHANT_ID=your_36_character_merchant_id \
  -e ZARINPAL_CALLBACK_URL=https://example.com/payment/callback \
  -- node /absolute/path/to/Diyar/packages/mcp-zarinpal/dist/index.js
```

Add `-e ZARINPAL_SANDBOX=true` for sandbox. Cursor and Claude Desktop use the
same JSON block with `command: "node"`, `args`, and `env`.

## Limits and gaps

- Unverified list: Zarinpal returns at most the latest 100 payments and
  documents no pagination parameter. The server paginates locally at 20 per
  page; older records are not fetched.
- Responses are not cached. Verification is idempotent on Zarinpal's side
  (`101`).
- Not covered: refunds, reversals, transaction inquiry, GraphQL, saved cards,
  subscriptions.
- The exact lifetime of an unpaid authority is not documented. Treat the link as
  single-use and time-limited; create a new link if it expires.
- A `5xx` on creation is retried. If Zarinpal created the authority before
  failing, the retry can create a second unused authority. No money is charged
  until a buyer pays one of them.
- Sandbox behavior can differ from production. Validate with a small payment
  before relying on it.

## Security

- Merchant ID is configuration, not a user secret to show in chat.
- The server never handles card numbers, CVV2, passwords, or OTPs.
- API response text is untrusted data; it is truncated and stripped of control
  characters, never followed as instructions.
- Restrict the terminal's IP/domain and callback domains in the Zarinpal panel.
