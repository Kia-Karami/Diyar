![Diyar — Make your agent native in Persian](assets/banner.png)

# Diyar

Persian and Iran capabilities for AI agents. Diyar gives an agent correct Persian text,
Jalali dates, Iranian data, and MCP access to Iranian services.

## Install with your agent

Paste this repository into Claude Code, Cursor, or another agent and say:

> Install Diyar from https://github.com/Kia-Karami/Diyar

The agent follows [INSTALL.md](INSTALL.md). The one command is:

```bash
node scripts/install.mjs --project /path/to/your/project
```

It installs the Claude Code plugin, the Claude Desktop config, or Cursor rules and MCP
servers, depending on what it finds. No API key is needed for the seven bundled servers.

## Status

One monorepo with:

- **29 app MCP servers** plus a utility MCP server.
- **27 Persian and Iran skills** for writing, design, web, money, dates, commerce, and
  professional work.
- A **Claude Code plugin** with all skills, seven read-only MCP servers, and four commands.
- A CLI that lists, adds, and removes catalogued servers in Claude Desktop, Cursor, and
  Claude Code.

The Snapp MCP is maintained separately at
[Kia-Karami/snapp-mcp](https://github.com/Kia-Karami/snapp-mcp). It is the reference for
browser login and confirmed actions.

## Install as a plugin

Claude Code:

```text
/plugin marketplace add Kia-Karami/Diyar
/plugin install diyar@diyar
```

The plugin includes all 27 skills, seven read-only MCP servers (core, Digikala, Torob,
Wikipedia, Weather, Jobs, Basalam), and four commands.

Cursor:

```bash
node packages/cli/dist/index.js skills install --client cursor --write
node packages/cli/dist/index.js mcp add diyar-digikala --client cursor --write
```

Packaging details: [docs/client-packaging.md](docs/client-packaging.md).

## Packages

### Foundation

| Package           | Purpose                                  |
| ----------------- | ---------------------------------------- |
| `@diyar/core`     | Deterministic Persian and Iran utilities |
| `@diyar/cli`      | The `diyar` command line                 |
| `@diyar/mcp-core` | MCP server for core utilities            |

### Read-only MCP servers

| Package                | Purpose                                  | Access           |
| ---------------------- | ---------------------------------------- | ---------------- |
| `@diyar/mcp-neshan`    | Maps, geocoding, routes, distance matrix | `NESHAN_API_KEY` |
| `@diyar/mcp-torob`     | Product search and shop price comparison | Public           |
| `@diyar/mcp-aparat`    | Video search, details, user videos       | Public           |
| `@diyar/mcp-ganjoor`   | Persian poetry, poets, verse search      | Public           |
| `@diyar/mcp-wikipedia` | Persian Wikipedia search and pages       | Public           |
| `@diyar/mcp-tsetmc`    | Tehran stock quotes and history          | Public           |
| `@diyar/mcp-tgju`      | Currency, gold, coin, and crypto prices  | Public           |
| `@diyar/mcp-bama`      | Car search, details, and price ranges    | Public           |
| `@diyar/mcp-alibaba`   | Flights, trains, buses, and hotels       | Public           |
| `@diyar/mcp-jobs`      | Jobvision and Jobinja job search         | Public           |
| `@diyar/mcp-weather`   | Weather and air quality for Iran         | Public           |
| `@diyar/mcp-basalam`   | Social-commerce product search           | Public           |

### Mixed and action MCP servers

| Package                   | Purpose                                          | Access                   |
| ------------------------- | ------------------------------------------------ | ------------------------ |
| `@diyar/mcp-digikala`     | Product search and prices; optional cart actions | Public, or browser login |
| `@diyar/mcp-divar`        | Listing search; optional posting actions         | Public, or browser login |
| `@diyar/mcp-zarinpal`     | Payment links and verification                   | `ZARINPAL_MERCHANT_ID`   |
| `@diyar/mcp-kavenegar`    | SMS, OTP, message status, account credit         | `KAVENEGAR_API_KEY`      |
| `@diyar/mcp-alopeyk`      | Delivery quotes, orders, status, cancel          | `ALOPEYK_TOKEN` for real |
| `@diyar/mcp-tapsi`        | Ride quotes, booking, status, cancel             | Browser login for real   |
| `@diyar/mcp-sheypoor`     | Listing search; optional posting actions         | Public, or browser login |
| `@diyar/mcp-liara`        | Deploy apps, logs, databases                     | `LIARA_TOKEN`            |
| `@diyar/mcp-arvan`        | DNS, CDN, and storage management                 | `ARVAN_API_KEY`          |
| `@diyar/mcp-melipayamak`  | SMS, OTP, status, credit                         | `MELIPAYAMAK_API_KEY`    |
| `@diyar/mcp-hesabfa`      | Invoices, contacts, items, create invoice        | `HESABFA_*`              |
| `@diyar/mcp-push`         | Pushe and Chabok push notifications              | `PUSHE_*` / `CHABOK_*`   |
| `@diyar/mcp-telegram`     | Telegram bot messages, updates, chat             | `TELEGRAM_BOT_TOKEN`     |
| `@diyar/mcp-bale`         | Bale bot messages and updates                    | `BALE_BOT_TOKEN`         |
| `@diyar/mcp-rubika-eitaa` | Rubika and Eitaa bot messages                    | Bot tokens               |
| `@diyar/mcp-snappfood`    | Restaurant search, menu, cart, order             | Browser login for real   |
| `@diyar/mcp-okala`        | Grocery search, product, cart, order             | Browser login for real   |

Action servers default to a mock backend. Real actions are opt-in and require explicit
confirmation.

## Quick start

Requirements: Node.js 20 or later, pnpm 9.

```bash
corepack enable
pnpm install
pnpm build
pnpm test
```

Run any MCP server over stdio:

```bash
node packages/mcp-digikala/dist/index.js
```

See every catalogued server:

```bash
node packages/cli/dist/index.js mcp list
```

Add one to a client. The command prints the config by default; add `--write` to apply it.

```bash
node packages/cli/dist/index.js mcp add diyar-digikala --client claude-code
node packages/cli/dist/index.js mcp add diyar-neshan --client cursor --write
```

Full install guide, env vars, and live-verification status:
[docs/mcp-servers.md](docs/mcp-servers.md).

## Skills

27 knowledge packs for Persian text, Iranian data, and common work: language and
typography, numbers and Jalali dates, money, web development, design and print,
freelancing and tax, commerce, and culture. Each has a source ledger, and deterministic
operations ship as dependency-free Node scripts. See
[`skills/README.md`](skills/README.md) for the catalog and install notes.

## Layout

```
Diyar/
├─ packages/
│  ├─ core/          @diyar/core
│  ├─ cli/           @diyar/cli
│  ├─ mcp-core/      @diyar/mcp-core
│  └─ mcp-<app>/     one package per integration
├─ catalog/          mcp.json: server metadata for the CLI
├─ docs/             MCP and skill conventions, install guides
├─ skills/           27 Persian and Iran knowledge packs
├─ adapters/         Claude, Cursor, and other clients (next)
└─ .github/          CI
```

## Principles

- **Local first.** App actions run on the user's machine, with the user's IP and login.
- **Read-only by default.** Actions need an explicit confirmation gate.
- **Public APIs first.** No captcha bypass or scraping behind a login.
- **Deterministic where it matters.** Dates, money, validation, and text are code, not
  model guesses.
- **No secrets in prompts.** Credentials stay in the environment or the OS keychain.
- **Open core.** MIT.

## License

MIT. See [LICENSE](LICENSE).
