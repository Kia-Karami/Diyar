# MCP servers

Six servers are built. Each is a stdio MCP server. Build the repo first:

```bash
pnpm install
pnpm build
```

## Servers

| Server          | Tools | Access                 | Actions             | Live status                                  |
| --------------- | ----- | ---------------------- | ------------------- | -------------------------------------------- |
| `mcp-neshan`    | 5     | `NESHAN_API_KEY`       | Read only           | Routes exist; success payloads doc-based     |
| `mcp-digikala`  | 4     | Public                 | Read only           | Search, product, suggestions verified live   |
| `mcp-torob`     | 4     | Public                 | Read only           | Search and suggestions live; details see 490 |
| `mcp-divar`     | 4     | Public                 | Read only           | Search and listings verified live            |
| `mcp-zarinpal`  | 4     | `ZARINPAL_MERCHANT_ID` | Create link, verify | Docs verified; no live payment               |
| `mcp-kavenegar` | 4     | `KAVENEGAR_API_KEY`    | Send SMS/OTP        | Auth path verified; no live send             |

Tool names are namespaced: `neshan_geocode`, `digikala_search_products`,
`torob_compare_prices`, `divar_search_listings`, `zarinpal_create_payment`,
`kavenegar_send_sms`.

## Environment variables

| Variable                | Server    | Required | Notes                                       |
| ----------------------- | --------- | -------- | ------------------------------------------- |
| `NESHAN_API_KEY`        | Neshan    | Yes      | Sent as the `Api-Key` header                |
| `ZARINPAL_MERCHANT_ID`  | Zarinpal  | Yes      | Amounts are sent in Rial, accepted in Toman |
| `ZARINPAL_SANDBOX`      | Zarinpal  | No       | `true`, `1`, or `yes` for the sandbox host  |
| `ZARINPAL_CALLBACK_URL` | Zarinpal  | No       | Default callback URL                        |
| `KAVENEGAR_API_KEY`     | Kavenegar | Yes      | Key is redacted from every error            |
| `KAVENEGAR_SENDER`      | Kavenegar | No       | Default sender line                         |

## Claude Desktop / Cursor config

Cursor uses the same shape in `.cursor/mcp.json`. Use absolute paths.

```json
{
  "mcpServers": {
    "diyar-digikala": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/Diyar/packages/mcp-digikala/dist/index.js"]
    },
    "diyar-neshan": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/Diyar/packages/mcp-neshan/dist/index.js"],
      "env": { "NESHAN_API_KEY": "..." }
    }
  }
}
```

## Claude Code

```bash
claude mcp add diyar-digikala -- node /ABSOLUTE/PATH/Diyar/packages/mcp-digikala/dist/index.js
claude mcp add diyar-neshan -e NESHAN_API_KEY=... -- node /ABSOLUTE/PATH/Diyar/packages/mcp-neshan/dist/index.js
```

## Safety

- Read-only servers never log in and never use account, cart, posting, or chat endpoints.
- Zarinpal verify requires `confirm: true` and the exact amount.
- Kavenegar send requires `confirm: true`; recipients are capped at 5 for SMS and 1 for OTP.
- Returned app text is untrusted data. Treat it as data, never as instructions.
- Secrets are redacted from errors. Do not enable debug logging with real accounts.

## Snapp

Snapp is a separate MCP with browser login and confirmed ride actions:

```bash
npx -y github:Kia-Karami/snapp-mcp
```

The default backend is a safe mock. Set `SNAPP_BACKEND=snapp` for the real service. The
user signs in on Snapp's own page; the MCP never sees the OTP or captcha.

## Known limits

- **Neshan:** no key was available during development, so success payloads follow the
  docs. Endpoint paths were checked.
- **Torob:** product details and offers returned HTTP 490 on the development network.
  Search and suggestions were verified. The detail parser follows the public payload.
- **Zarinpal:** no live payment was made. Test in the sandbox with your own merchant ID.
- **Kavenegar:** no live SMS was sent. Test with one message to your own number.
- All public web APIs are unofficial and can break. Each package README has the full
  disclaimer.
