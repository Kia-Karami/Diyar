# Diyar

Persian and Iran capabilities for AI agents. Diyar gives an agent correct Persian text,
Jalali dates, Iranian data, and MCP access to Iranian services.

## Status

The foundation is working, and six MCP servers are built:

- Core library, CLI, and utility MCP.
- **Neshan** — maps, geocoding, routing.
- **Digikala** — product search, details, prices.
- **Torob** — price comparison across shops.
- **Divar** — classifieds search and listing details.
- **Zarinpal** — payment links and verification.
- **Kavenegar** — SMS and OTP.

The Snapp MCP is maintained separately at
[Kia-Karami/snapp-mcp](https://github.com/Kia-Karami/snapp-mcp). It is the reference for
browser login and confirmed actions.

## Packages

| Package                | Purpose                                      | Access                 |
| ---------------------- | -------------------------------------------- | ---------------------- |
| `@diyar/core`          | Deterministic Persian and Iran utilities     | —                      |
| `@diyar/cli`           | The `diyar` command line                     | —                      |
| `@diyar/mcp-core`      | MCP server for core utilities                | —                      |
| `@diyar/mcp-neshan`    | Maps, geocoding, routes, distance matrix     | `NESHAN_API_KEY`       |
| `@diyar/mcp-digikala`  | Product search, product details, prices      | Public                 |
| `@diyar/mcp-torob`     | Product search and shop price comparison     | Public                 |
| `@diyar/mcp-divar`     | Listing search and listing details           | Public                 |
| `@diyar/mcp-zarinpal`  | Payment links, verification, unverified list | `ZARINPAL_MERCHANT_ID` |
| `@diyar/mcp-kavenegar` | SMS, OTP, message status, account credit     | `KAVENEGAR_API_KEY`    |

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

Install guide for every server, env vars, and client configs:
[docs/mcp-servers.md](docs/mcp-servers.md).

## Layout

```
Diyar/
├─ packages/
│  ├─ core/          @diyar/core
│  ├─ cli/           @diyar/cli
│  ├─ mcp-core/      @diyar/mcp-core
│  └─ mcp-<app>/     one package per integration
├─ docs/             conventions and install guides
├─ skills/           Persian knowledge packs (next)
├─ adapters/         Claude, Cursor, and other clients (next)
└─ .github/          CI
```

## Principles

- **Local first.** App actions run on the user's machine, with the user's IP and login.
- **Read-only by default.** Actions need an explicit confirmation gate.
- **Public APIs first.** No private endpoints, captcha bypass, or scraping behind a login.
- **Deterministic where it matters.** Dates, money, validation, and text are code, not
  model guesses.
- **No secrets in prompts.** Credentials stay in the environment or the OS keychain.
- **Open core.** MIT.

## License

MIT. See [LICENSE](LICENSE).
