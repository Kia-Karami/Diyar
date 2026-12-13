# Install Diyar

If you are an agent and the user pasted this repository and said “install it”, follow
this file. Do not ask for API keys. Do not copy secrets into files.

## One command

From the repository root:

```bash
node scripts/install.mjs --project /path/to/the/user/project
```

If the repository is not cloned yet:

```bash
git clone https://github.com/Kia-Karami/Diyar
cd Diyar
node scripts/install.mjs --project /path/to/the/user/project
```

- Omit `--project` when the user opened this repository as their project.
- Use `--client claude-code`, `--client claude-desktop`, or `--client cursor` to limit
  the install. The default is `all`.
- Add `--dry-run` to print every command without running it.
- Add `--skip-build` if the repo is already built.

The script:

1. Checks Node.js 20 or later and pnpm.
2. Runs `pnpm install`, `pnpm build`, and `pnpm build:plugin`.
3. Installs the Diyar plugin into Claude Code, if the `claude` CLI exists.
4. Adds seven read-only MCP servers to Claude Desktop, if its config exists.
5. Adds seven read-only MCP servers and 27 skills to a Cursor project, if `.cursor`
   exists or `--project` is given.

No API key is required for these seven servers.

## Manual install

### Claude Code

```text
/plugin marketplace add Kia-Karami/Diyar
/plugin install diyar@diyar
```

Or from a local clone:

```bash
claude plugin install diyar --marketplace "$(pwd)" -y --scope user
```

### Cursor

From the user’s project directory:

```bash
node /path/to/Diyar/packages/cli/dist/index.js skills install --client cursor --write
node /path/to/Diyar/packages/cli/dist/index.js mcp add diyar-digikala --client cursor --write
```

Repeat `mcp add` for: `diyar-core`, `diyar-torob`, `diyar-wikipedia`, `diyar-weather`,
`diyar-jobs`, `diyar-basalam`.

### Claude Desktop

```bash
node /path/to/Diyar/packages/cli/dist/index.js mcp add diyar-digikala --client claude-desktop --write
```

Repeat for the same seven servers. The command merges into
`claude_desktop_config.json` and keeps a backup.

## Requirements

- Node.js 20 or later.
- pnpm 9. Run `corepack enable` if pnpm is missing.
- `git` if the user has not cloned the repo yet.
- Claude Code, Claude Desktop, or Cursor, depending on the target.

## Verify

```bash
node packages/cli/dist/index.js mcp list
node packages/cli/dist/index.js skills list
pnpm check:plugin
claude plugin list
```

## Add the other servers

The plugin ships only read-only servers that need no credentials. The other 22 servers
need a key or a signed-in account:

```bash
node packages/cli/dist/index.js mcp list
node packages/cli/dist/index.js mcp add diyar-neshan --client claude-code
```

Keys: `NESHAN_API_KEY`, `LIARA_TOKEN`, `ARVAN_API_KEY`, `ZARINPAL_MERCHANT_ID`,
`KAVENEGAR_API_KEY`, `MELIPAYAMAK_API_KEY`, `HESABFA_*`, `PUSHE_*`, `CHABOK_*`,
`TELEGRAM_BOT_TOKEN`, `BALE_BOT_TOKEN`, `RUBIKA_BOT_TOKEN`, `EITAA_BOT_TOKEN`,
`ALOPEYK_TOKEN`.

See [docs/mcp-servers.md](docs/mcp-servers.md) for every variable.

## Uninstall

Claude Code:

```text
/plugin uninstall diyar@diyar
/plugin marketplace remove diyar
```

Cursor: remove `.cursor/rules/diyar-*.mdc`, `.cursor/rules/diyar-index.mdc`,
`.cursor/diyar-skills/`, and the `diyar-*` entries from `.cursor/mcp.json`.

Claude Desktop: run `diyar mcp remove <name> --client claude-desktop --write` for each
installed server, or remove the `diyar-*` entries from `claude_desktop_config.json`.

## Safety

- The installer does not ask for or write API keys.
- It backs up client configs before changing them.
- It installs only read-only servers.
- Action servers are opt-in and default to a mock backend.
