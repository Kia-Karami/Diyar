# Diyar

Persian and Iran capabilities for AI agents. Diyar gives an agent correct Persian text,
Jalali dates, Iranian data, and — later — MCP access to Iranian services.

## Status

Phase 0: foundation. The repository has a working TypeScript monorepo, a core library,
a CLI skeleton, and one MCP server.

| Package           | Purpose                                  |
| ----------------- | ---------------------------------------- |
| `@diyar/core`     | Deterministic Persian and Iran utilities |
| `@diyar/cli`      | The `diyar` command line                 |
| `@diyar/mcp-core` | MCP server for core utilities            |

## Quick start

Requirements: Node.js 20 or later, pnpm 9.

```bash
corepack enable
pnpm install
pnpm build
pnpm test
```

Run the CLI:

```bash
node packages/cli/dist/index.js help
```

Run the MCP server over stdio:

```bash
node packages/mcp-core/dist/index.js
```

## Layout

```
Diyar/
├─ packages/
│  ├─ core/       @diyar/core
│  ├─ cli/        @diyar/cli
│  └─ mcp-core/   @diyar/mcp-core
├─ skills/        Persian knowledge packs (next)
├─ adapters/      Claude, Cursor, and other clients (next)
├─ docs/
└─ .github/       CI
```

## Principles

- **Local first.** App actions run on the user's machine, with the user's IP and login.
- **Deterministic where it matters.** Dates, money, validation, and text are code, not
  model guesses.
- **No secrets in prompts.** Credentials stay in the OS keychain.
- **Open core.** MIT.

## License

MIT. See [LICENSE](LICENSE).
