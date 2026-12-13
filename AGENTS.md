# Diyar

Diyar is a TypeScript monorepo with MCP servers for Iranian services, 27 Persian skills,
and a CLI installer.

If the user asks you to install Diyar, read `INSTALL.md` and run:

```bash
node scripts/install.mjs --project <the user's project>
```

Do not ask for API keys. Do not write secrets.

Development:

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm build:plugin
pnpm check:plugin
```

Read `docs/mcp-conventions.md` before adding a server.
