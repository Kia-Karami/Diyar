# Client packaging

Diyar ships as a Claude Code plugin, a Cursor install command, and MCP configs for other
clients. This page explains what is packaged where.

## Claude Code plugin

The plugin lives at `plugins/diyar/`. It contains:

- 27 skills.
- 7 read-only MCP servers: core, Digikala, Torob, Wikipedia, Weather, Jobs, Basalam.
- 4 commands: `edit-fa`, `price`, `weather`, `jalali`.

Install from the repository marketplace:

```text
/plugin marketplace add Kia-Karami/Diyar
/plugin install diyar@diyar
```

Reload the session after install.

The plugin’s `.mcp.json` uses `${CLAUDE_PLUGIN_ROOT}`, so the bundled servers run from the
plugin directory. No npm install and no key are needed for these seven servers.

The other 22 servers need an API key or a signed-in account. Install them from the repo
with the CLI.

### Build and validate

```bash
pnpm build
pnpm build:plugin
pnpm check:plugin
claude plugin validate plugins/diyar --strict --profile directory
claude plugin validate .claude-plugin/marketplace.json --strict
```

`build:plugin` bundles the seven servers with esbuild and copies the skills.
`check:plugin` starts every bundled server and confirms it lists tools.

## Cursor

Install the skills as project rules and skill files:

```bash
node packages/cli/dist/index.js skills install --client cursor --write
```

This writes:

```
.cursor/
├─ rules/
│  ├─ diyar-index.mdc
│  └─ diyar-<skill>.mdc
└─ diyar-skills/
   └─ <skill>/SKILL.md
```

Each rule carries the skill description and points at the full skill file. The full
content is not copied into the rule, so context stays small.

Install MCP servers into the project Cursor config:

```bash
node packages/cli/dist/index.js mcp add diyar-digikala --client cursor --write
node packages/cli/dist/index.js mcp add diyar-neshan --client cursor --write
```

The first command needs no key. The second needs `NESHAN_API_KEY` in the environment.

## Claude Desktop

MCP servers:

```bash
node packages/cli/dist/index.js mcp add diyar-digikala --client claude-desktop --write
```

This merges the server into `claude_desktop_config.json` and keeps a backup.

Skills for Claude Desktop are not packaged yet. Use Claude Code for the skill library, or
copy the `skills/` folders into the Desktop skill location for your build.

## ChatGPT

Not packaged. ChatGPT needs a remote HTTPS MCP server and a reviewed app. The current
servers are local stdio. Treat ChatGPT as a later hosting project.

## Why the plugin ships only seven servers

A plugin that starts 29 MCP servers would flood the model with tools and require keys that
most users do not have. The plugin ships the read-only servers that work with no account.
Everything else is one CLI command away.

## Cursor scope

Cursor uses project rules only in this packaging. `--scope user` is refused for Cursor.
For Claude skills, `--scope project` writes `.claude/skills`; `--scope user` writes
`~/.claude/skills`.
