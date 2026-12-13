# Diyar project instructions

Diyar is a TypeScript monorepo: MCP servers for Iranian apps, Persian skills, and a CLI
installer. See `README.md` for the overview.

## If the user asks to install Diyar

1. Read `INSTALL.md`.
2. Ask for the user's project path only if you are not already inside it.
3. Run `node scripts/install.mjs --project <path>`.
4. Report exactly which clients were configured and which were skipped.
5. Do not ask for API keys and do not write secrets.

## Development

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm build:plugin
pnpm check:plugin
```

- TypeScript, ESM, Node 20 or later.
- One package per MCP server under `packages/mcp-<app>/`.
- Read `docs/mcp-conventions.md` and `docs/action-mcp-conventions.md` before adding a
  server.
- Tests mock the network. No real order, post, payment, SMS, or notification in tests.
- Action servers default to a mock backend and require explicit confirmation.

## Packaging

- `plugins/diyar/` is generated. Do not edit `servers/`, `skills/`, or `.mcp.json` by
  hand. Run `pnpm build:plugin`.
- The plugin ships read-only servers only. Digikala runs with `DIGIKALA_ACCOUNT=off`.
- Validate with `claude plugin validate plugins/diyar --strict --profile directory`.
- The marketplace manifest is `.claude-plugin/marketplace.json`.

## Commit style

- Imperative subject.
- Do not commit secrets, `dist/`, or agent scratch directories.
