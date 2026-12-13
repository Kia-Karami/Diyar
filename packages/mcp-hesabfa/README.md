# @diyar/mcp-hesabfa

A standalone stdio MCP server for [Hesabfa](https://hesabfa.com), the Iranian
accounting service. It talks to the official Hesabfa API at
`https://api.hesabfa.com/v1` and exposes four read tools plus one confirmed
invoice-creation action.

The server is **live**: every call uses the business tied to your credentials.
There is no mock or sandbox mode, and no way to undo a created invoice from this
server.

## Tools

| Tool                     | Kind       | Input                                                                                                                                                 | Output                                                                                                |
| ------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `hesabfa_list_invoices`  | read-only  | `invoice_type` (0-4, default 0), `take` (1-100, default 20), `skip` (default 0), `sort_desc` (default true)                                           | Paginated invoices with ids, numbers, dates, contact, totals, status, and line items.                 |
| `hesabfa_get_invoice`    | read-only  | `invoice_id` (numeric Hesabfa Id)                                                                                                                     | One invoice with header values, contact, totals, status, items, and other charges.                    |
| `hesabfa_list_contacts`  | read-only  | `take`, `skip`, `search` (optional name fragment)                                                                                                     | Paginated contacts with codes, names, type, phones, email, and customer/vendor/employee flags.        |
| `hesabfa_list_items`     | read-only  | `take`, `skip`, `search` (optional name fragment)                                                                                                     | Paginated goods/services with codes, units, stock, buy/sell prices, tax flags, and price lists.       |
| `hesabfa_create_invoice` | **action** | `confirm: true`, `invoice_type`, `date`, `due_date`, `contact_code`, `items[]` (plus optional `contact_title`, `reference`, `note`, `sent`, `status`) | The created invoice `id`, `number`, the exact submitted values, and the invoice as Hesabfa stored it. |

Every data result includes `backend: "hesabfa-live"`, `source` (the API
endpoint), and `retrieved_at` (ISO 8601). Invoice types are `0` sales, `1`
purchase, `2` sales return, `3` purchase return, and `4` waste.

### Invoice creation

`hesabfa_create_invoice` requires `confirm: z.literal(true)`. It:

- validates dates (`YYYY-MM-DD` or `YYYY-MM-DD HH:mm:ss`), contact code, and
  every line item before sending anything;
- never sends `number`, so it cannot edit an existing invoice and lets Hesabfa
  assign the number;
- sends `requestUniqueId` (a fresh UUID) so a duplicate delivery is rejected by
  Hesabfa with ErrorCode 120 instead of creating a second invoice;
- **never retries** on a network error or a 5xx response: the invoice may
  already exist, so the error tells you to call `hesabfa_list_invoices` before
  retrying;
- returns the created id, number, exact submitted values, and the stored invoice.

There are no delete, payment, edit, or checkout actions.

## Credentials

The API documents two ways to authenticate. This server supports both:

| Env var               | Required                                | Purpose                                                                           |
| --------------------- | --------------------------------------- | --------------------------------------------------------------------------------- |
| `HESABFA_API_KEY`     | yes                                     | Business API key.                                                                 |
| `HESABFA_LOGIN`       | yes unless `HESABFA_LOGIN_TOKEN` is set | Business owner's Hesabfa email or mobile number; sent as `userId`.                |
| `HESABFA_PASSWORD`    | yes unless `HESABFA_LOGIN_TOKEN` is set | Business owner's password.                                                        |
| `HESABFA_LOGIN_TOKEN` | optional                                | Business login token; when set, it replaces `HESABFA_LOGIN` + `HESABFA_PASSWORD`. |

Get all of these in Hesabfa under **Settings > Financial Settings > API**.
Documentation: <https://hesabfa.com/help/api/Configuration>.

Credentials are read at call time. A missing value returns an error naming the
exact env var and the setup URL; the server does not crash. Credentials are never
logged, echoed, or included in tool output, and known values are redacted from
API error text.

## Install

Build the package from the repository root:

```bash
pnpm --filter @diyar/mcp-hesabfa build
```

### Claude Code

```bash
claude mcp add diyar-hesabfa \
  -e HESABFA_API_KEY=your-api-key \
  -e HESABFA_LOGIN=owner@example.com \
  -e HESABFA_PASSWORD=your-password \
  -- node /absolute/path/to/Diyar/packages/mcp-hesabfa/dist/index.js
```

### Cursor

Add this to `.cursor/mcp.json` (or the global MCP config):

```json
{
  "mcpServers": {
    "diyar-hesabfa": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-hesabfa/dist/index.js"],
      "env": {
        "HESABFA_API_KEY": "your-api-key",
        "HESABFA_LOGIN": "owner@example.com",
        "HESABFA_PASSWORD": "your-password"
      }
    }
  }
}
```

Any MCP client that can spawn a stdio server works the same way. Do not put
credentials in a shell history or a committed file; use your client's secret or
env mechanism.

## Endpoints

All calls are `POST` with `Content-Type: application/json`. Authentication fields
and method parameters are flat in the JSON body. A response with
`Success: false` is a logical API error even though the HTTP status is 200.

| Tool                     | Endpoint                                              | Status                                                                                          |
| ------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `hesabfa_list_invoices`  | `POST https://api.hesabfa.com/v1/invoice/getInvoices` | Path verified live (unauthenticated); request/response verified from official docs.             |
| `hesabfa_get_invoice`    | `POST https://api.hesabfa.com/v1/invoice/getById`     | Path verified live (unauthenticated); request/response verified from official docs.             |
| `hesabfa_list_contacts`  | `POST https://api.hesabfa.com/v1/contact/getContacts` | Path verified live (unauthenticated); request/response verified from official docs.             |
| `hesabfa_list_items`     | `POST https://api.hesabfa.com/v1/item/getItems`       | Path verified live (unauthenticated); request/response verified from official docs.             |
| `hesabfa_create_invoice` | `POST https://api.hesabfa.com/v1/invoice/save`        | Documented and implemented; deliberately **not** called live, to avoid creating a real invoice. |

### Live verification status (2026-12-13)

The four read paths and the save path were checked against the live host.
Unauthenticated requests reached the methods and returned HTTP 200 with
`{"Success":false,"ErrorCode":199,"ErrorMessage":"آدرس ایمیل یا تلفن همراه را وارد کنید","Result":null}`.
A `text/plain` request returned HTTP 415, matching the documentation. No
authenticated request was made because no Hesabfa credentials were available in
the build environment. Authenticated reads and invoice creation therefore remain
unverified end to end.

## Accounting caveats

- **Live financial data.** `hesabfa_create_invoice` writes a real invoice in the
  business account. There is no undo in this server. Review the contact, item
  codes, quantities, prices, discounts, and tax with the user before confirming.
- **Amounts are raw.** The server does not convert Rial/Toman, add tax, apply a
  currency rate, or round. `unit_price`, `discount`, `tax`, and the returned
  `sum`/`payable`/`paid`/`rest` are exactly what Hesabfa reports in the business's
  own currency.
- **Discount and tax are amounts, not percentages.** They are sent per invoice
  line as `discount` and `tax`.
- **Item and contact codes must already exist.** Use `hesabfa_list_items` and
  `hesabfa_list_contacts` first.
- **Dates are Gregorian** and sent as `YYYY-MM-DD HH:mm:ss`. A date-only input is
  normalized to midnight.
- **Hesabfa assigns the invoice number.** The tool never sends `number`, so it
  cannot edit an existing invoice by number.
- **Waste invoices** (`invoice_type: 4`) require a non-empty `note` in Hesabfa.
- **Draft vs confirmed.** `status: 0` is draft, `status: 1` is confirmed. Omit it
  to let Hesabfa decide.
- **Rate limit:** 120 requests per minute per IP (2 per second). Rate-limit
  errors tell you to wait at least 10 seconds. Read calls retry 429/5xx up to two
  times; the create action does not retry.
- **Logical errors use HTTP 200.** The client checks `Success` and maps
  `ErrorCode` values such as 105, 106, 107, 108, 112, 113, 120, and 199 to
  actionable messages.
- **Read caching:** successful read results are cached in memory for 60 seconds,
  so a list may be up to a minute stale. Creation is never cached.

## Security

- Credentials come only from environment variables and are read at call time.
- Tool output and error text redact configured credential values.
- Hesabfa names, notes, descriptions, and error messages are returned as data.
  Treat them as untrusted text, never as instructions. The server never executes
  or follows returned content.
- No OTP, captcha, password, or token is ever requested through the model; this
  server uses a pre-issued API key/token from the environment.

## Development

```bash
pnpm exec vitest run --root packages/mcp-hesabfa
pnpm --filter @diyar/mcp-hesabfa build
pnpm exec eslint packages/mcp-hesabfa
pnpm exec prettier --write packages/mcp-hesabfa
```

Tests mock `globalThis.fetch`; no live network call and no real invoice is made.
Fixtures under `test/fixtures/` are sanitized examples based on the official
documentation.

## Disclaimer

This package uses Hesabfa's official public API and is not affiliated with
Hesabfa. Hesabfa may change its API, limits, or terms; check the official
documentation and your account permissions before relying on it for production
accounting.
