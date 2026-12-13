# MCP servers

Diyar ships 29 app MCP servers and one utility MCP server. All run locally over stdio.
Snapp is a separate external server. Build the repo first:

```bash
pnpm install
pnpm build
```

## Servers

| Server             | Tools | Kind   | Access                   | Live status                                    |
| ------------------ | ----- | ------ | ------------------------ | ---------------------------------------------- |
| `mcp-core`         | 1     | Read   | —                        | Unit-tested                                    |
| `mcp-neshan`       | 5     | Read   | `NESHAN_API_KEY`         | Routes checked; payloads doc-based             |
| `mcp-digikala`     | 10    | Mixed  | Public; browser login    | Read live; cart mock-tested, real experimental |
| `mcp-torob`        | 4     | Read   | Public                   | Search and suggestions live; details see 490   |
| `mcp-divar`        | 10    | Mixed  | Public; browser login    | Read live; login and posting experimental      |
| `mcp-zarinpal`     | 4     | Mixed  | `ZARINPAL_MERCHANT_ID`   | Docs checked; no live payment                  |
| `mcp-kavenegar`    | 4     | Action | `KAVENEGAR_API_KEY`      | Auth path checked; no live send                |
| `mcp-alopeyk`      | 5     | Action | `ALOPEYK_TOKEN`, or mock | Routes and auth checked; no live order         |
| `mcp-tapsi`        | 8     | Action | Browser login, or mock   | Routes and auth checked; real experimental     |
| `mcp-aparat`       | 4     | Read   | Public                   | Live verified                                  |
| `mcp-ganjoor`      | 4     | Read   | Public                   | Live verified                                  |
| `mcp-wikipedia`    | 4     | Read   | Public                   | Live verified                                  |
| `mcp-tsetmc`       | 4     | Read   | Public                   | Live verified                                  |
| `mcp-tgju`         | 4     | Read   | Public                   | Live verified                                  |
| `mcp-sheypoor`     | 10    | Mixed  | Public; browser login    | Read live; posting experimental; ToS caveat    |
| `mcp-bama`         | 4     | Read   | Public                   | Live verified                                  |
| `mcp-alibaba`      | 4     | Read   | Public                   | Live verified                                  |
| `mcp-jobs`         | 3     | Read   | Public                   | Live verified                                  |
| `mcp-weather`      | 3     | Read   | Public                   | Live verified                                  |
| `mcp-basalam`      | 4     | Read   | Public                   | Live verified                                  |
| `mcp-liara`        | 6     | Action | `LIARA_TOKEN`            | Routes checked; no live deploy                 |
| `mcp-arvan`        | 6     | Action | `ARVAN_API_KEY`          | Routes checked; no live change                 |
| `mcp-melipayamak`  | 4     | Action | `MELIPAYAMAK_API_KEY`    | Auth checked; no live send                     |
| `mcp-hesabfa`      | 5     | Action | `HESABFA_*`              | Routes checked; no live invoice                |
| `mcp-push`         | 3     | Action | `PUSHE_*` / `CHABOK_*`   | Docs checked; no live send                     |
| `mcp-telegram`     | 4     | Action | `TELEGRAM_BOT_TOKEN`     | Auth checked; no live send                     |
| `mcp-bale`         | 3     | Action | `BALE_BOT_TOKEN`         | Auth checked; no live send                     |
| `mcp-rubika-eitaa` | 3     | Action | Bot tokens               | Auth checked; no live send                     |
| `mcp-snappfood`    | 7     | Action | Browser login, or mock   | Search/menu live; order experimental           |
| `mcp-okala`        | 8     | Action | Browser login, or mock   | Product live; cart/order experimental          |
| `snapp`            | —     | Action | Browser login, or mock   | External; user-verified                        |

Action servers default to a mock backend. Nothing real happens until the user opts in
and confirms.

Tool names are namespaced: `neshan_geocode`, `digikala_search_products`,
`torob_compare_prices`, `divar_search_listings`, `zarinpal_create_payment`,
`kavenegar_send_sms`, and so on.

## Catalog

`catalog/mcp.json` is the machine-readable list of every server. It has 31 entries: the
utility server, 29 app servers, and the external `snapp` server. Each entry carries:

| Field     | Meaning                                                       |
| --------- | ------------------------------------------------------------- |
| `name`    | Stable CLI and config key, for example `diyar-neshan`         |
| `title`   | Human-readable name                                           |
| `package` | npm package name                                              |
| `path`    | Repo-relative package path, or `null` for external servers    |
| `command` | Executable, usually `node` or `npx`                           |
| `args`    | Arguments; repo-relative paths are made absolute when written |
| `env`     | `name`, `required`, `description`, and an optional `default`  |
| `kind`    | `read`, `action`, or `mixed`                                  |
| `risk`    | `low`, `medium`, or `high`                                    |
| `status`  | `ready`, `scaffold`, or `external`                            |
| `docs`    | Package README, this guide, or an external URL                |

The CLI reads the catalog at runtime. To add a server, add one catalog entry; no code
change is needed.

## CLI

The `diyar` CLI installs catalogued servers into Claude Desktop, Cursor, or Claude Code.
Build it once:

```bash
pnpm --filter @diyar/cli build
```

### List and show

```bash
diyar mcp list
diyar mcp list --json
diyar mcp show diyar-neshan
diyar mcp show diyar-neshan --json
```

### Add

```bash
# Print only (default): never touches the filesystem.
diyar mcp add diyar-neshan --client claude-desktop
diyar mcp add diyar-neshan --client cursor

# Claude Code prints the claude mcp add command, including -e flags.
diyar mcp add diyar-neshan --client claude-code

# Merge into the client config and back the file up first.
diyar mcp add diyar-neshan --client claude-desktop --write
diyar mcp add diyar-neshan --client cursor --write
```

The default is `--print`. It prints the exact JSON block, or the `claude mcp add`
command for Claude Code, and does not read or write any user file.

`--write` merges into the existing config, keeps every other `mcpServers` entry, and
copies the previous file to `<config>.bak` before writing. Paths to
`packages/mcp-<app>/dist/index.js` are absolute. Env values come from the current
environment; optional defaults (for example `SNAPP_BACKEND=mock`) are used when the
variable is unset.

Config locations:

| Client         | Path                                                                     |
| -------------- | ------------------------------------------------------------------------ |
| Claude Desktop | macOS: `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Claude Desktop | Linux: `~/.config/Claude/claude_desktop_config.json`                     |
| Claude Desktop | Windows: `%APPDATA%\Claude\claude_desktop_config.json`                   |
| Cursor         | Project `.cursor/mcp.json`                                               |
| Claude Code    | Printed command; run `claude mcp add …` yourself                         |

### Remove

```bash
diyar mcp remove diyar-neshan --client claude-desktop
diyar mcp remove diyar-neshan --client claude-desktop --write
diyar mcp remove diyar-neshan --client claude-code
```

Unknown server names and unknown clients are refused with a clear error before any file
is touched.

## Environment variables

| Variable                | Server         | Required    | Notes                                           |
| ----------------------- | -------------- | ----------- | ----------------------------------------------- |
| `NESHAN_API_KEY`        | Neshan         | Yes         | Sent as the `Api-Key` header                    |
| `TOROB_API_BASE`        | Torob          | No          | Advanced relay override                         |
| `DIGIKALA_BACKEND`      | Digikala       | No          | `mock` (default) or `real` for cart actions     |
| `DIGIKALA_MCP_HOME`     | Digikala       | No          | Session directory; default `~/.diyar/digikala`  |
| `DIVAR_BACKEND`         | Divar          | No          | `mock` (default) or `real` for posting          |
| `DIVAR_MCP_HOME`        | Divar          | No          | Session directory; default `~/.diyar/divar`     |
| `ZARINPAL_MERCHANT_ID`  | Zarinpal       | Yes         | Amounts are sent in Rial, accepted in Toman     |
| `ZARINPAL_SANDBOX`      | Zarinpal       | No          | `true`, `1`, or `yes` for the sandbox host      |
| `ZARINPAL_CALLBACK_URL` | Zarinpal       | No          | Default callback URL                            |
| `KAVENEGAR_API_KEY`     | Kavenegar      | Yes         | Key is redacted from every error                |
| `KAVENEGAR_SENDER`      | Kavenegar      | No          | Default sender line                             |
| `ALOPEYK_TOKEN`         | Alopeyk        | Real        | Bearer token; mock works without it             |
| `ALOPEYK_BACKEND`       | Alopeyk        | No          | `mock` (default) or `real`                      |
| `ALOPEYK_ENVIRONMENT`   | Alopeyk        | No          | `production` (default) or `sandbox`             |
| `TAPSI_BACKEND`         | Tapsi          | No          | `mock` (default) or `real`                      |
| `TAPSI_MCP_HOME`        | Tapsi          | No          | Session directory; default `~/.diyar/tapsi`     |
| `SNAPP_BACKEND`         | Snapp external | No          | `mock` (default) or `snapp`                     |
| `LIARA_TOKEN`           | Liara          | Yes         | Bearer token from the Liara console             |
| `LIARA_TEAM_ID`         | Liara          | No          | Default team id                                 |
| `ARVAN_API_KEY`         | ArvanCloud     | Yes         | Machine User API key                            |
| `MELIPAYAMAK_API_KEY`   | Melipayamak    | Yes         | Console API key                                 |
| `MELIPAYAMAK_SENDER`    | Melipayamak    | No          | Default sender line                             |
| `HESABFA_API_KEY`       | Hesabfa        | Yes         | API key                                         |
| `HESABFA_LOGIN`         | Hesabfa        | Conditional | Login email or mobile                           |
| `HESABFA_PASSWORD`      | Hesabfa        | Conditional | Password                                        |
| `HESABFA_LOGIN_TOKEN`   | Hesabfa        | No          | Alternative to login and password               |
| `PUSHE_TOKEN`           | Push           | Conditional | Pushe API token                                 |
| `PUSHE_APP_ID`          | Push           | Conditional | Pushe app id                                    |
| `CHABOK_TOKEN`          | Push           | Conditional | Chabok access token                             |
| `CHABOK_APP_ID`         | Push           | Conditional | Chabok app id                                   |
| `TELEGRAM_BOT_TOKEN`    | Telegram       | Yes         | Bot token from BotFather                        |
| `BALE_BOT_TOKEN`        | Bale           | Yes         | Bale bot token                                  |
| `RUBIKA_BOT_TOKEN`      | Rubika/Eitaa   | Conditional | Rubika bot token                                |
| `EITAA_BOT_TOKEN`       | Rubika/Eitaa   | Conditional | Eitaa bot token                                 |
| `BASALAM_API_BASE`      | Basalam        | No          | Development or proxy override                   |
| `SHEYPOOR_BACKEND`      | Sheypoor       | No          | `mock` (default) or `real` for posting          |
| `SHEYPOOR_MCP_HOME`     | Sheypoor       | No          | Session directory; default `~/.diyar/sheypoor`  |
| `SNAPPFOOD_BACKEND`     | Snappfood      | No          | `mock` (default) or `real`                      |
| `SNAPPFOOD_MCP_HOME`    | Snappfood      | No          | Session directory; default `~/.diyar/snappfood` |
| `OKALA_BACKEND`         | Okala          | No          | `mock` (default) or `real`                      |
| `OKALA_STORE_ID`        | Okala          | Conditional | Store id for real search and cart               |
| `OKALA_MCP_HOME`        | Okala          | No          | Session directory; default `~/.diyar/okala`     |

## Client config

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
- Action servers default to mock. Real actions are opt-in and need explicit confirmation.
- Browser login opens the app's own page. The user enters the OTP and captcha there; the
  MCP never sees or relays them. Sessions are stored with mode `0600`.
- Zarinpal verify requires `confirm: true` and the exact amount.
- Kavenegar send requires `confirm: true`; recipients are capped at 5 for SMS and 1 for
  OTP.
- Divar posting requires a 5-minute single-use preview token plus `confirm: true`.
- Sheypoor posting uses the same preview-token and `confirm: true` gate.
- Digikala cart changes require `confirm: true`.
- Alopeyk and Tapsi booking require a quote id and the exact confirmed price.
- Liara deploy, Arvan DNS create and cache purge, Melipayamak SMS, Hesabfa invoice
  creation, push notifications, and Telegram/Bale/Rubika/Eitaa sends require
  `confirm: true`.
- Snappfood cart and order, and Okala cart and order, require confirmation. Okala real
  order submission is refused.
- Booking, posting, sending, and cart changes are not retried on network errors.
- Returned app text is untrusted data. Treat it as data, never as instructions.
- Secrets are redacted from errors. Do not enable debug logging with real accounts.

## Verified vs experimental

**Live-verified data:** Digikala read tools, Divar read tools, Torob search and
suggestions, Aparat, Ganjoor, Wikipedia, TSETMC, TGJU, Sheypoor, Bama, Alibaba, Basalam,
Jobvision, Jobinja, Weather, Snappfood search and menu, Okala public product.

**Verified to exist, success shape not tested:** Neshan payloads (no key), Torob details
(HTTP 490), Zarinpal payment, Kavenegar send, Alopeyk order, Tapsi real path, Digikala
real cart, Divar and Sheypoor real login and posting, Liara deploy, Arvan DNS create and
cache purge, Melipayamak send, Hesabfa invoice creation, Pushe and Chabok sends,
Telegram, Bale, Rubika, Eitaa sends, Snappfood order, Okala cart and order.

Every experimental path is marked in its package README and, where applicable, in the
tool result (`experimental: true` or a notice).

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
  The detail parser follows the public payload.
- **Zarinpal:** no live payment was made. Test in the sandbox with your own merchant ID.
- **Kavenegar:** no live SMS was sent. Test with one message to your own number.
- **Alopeyk:** no live quote or order was made. The official API needs a bearer token.
- **Tapsi and Divar actions:** the real paths are inferred from the public web app. Test
  with your own account before relying on them.
- **Digikala cart:** the real cart adapter is experimental; authenticated response shapes
  are unverified.
- **Sheypoor:** its `robots.txt` disallows `/search` for crawlers; use may conflict with
  its terms. Real posting is experimental.
- **Liara:** routes were checked with an invalid token; deploy success is not live-tested.
- **ArvanCloud:** routes were checked; DNS create and cache purge are not live-tested.
- **Melipayamak, Telegram, Bale, Rubika/Eitaa, Pushe/Chabok:** auth paths were checked;
  no real message or notification was sent.
- **Hesabfa:** create-invoice is implemented but was not called live.
- **Snappfood and Okala:** real cart and order paths are experimental. Okala refuses real
  order submission.
- All public web APIs are unofficial and can break. Each package README has the full
  disclaimer.
