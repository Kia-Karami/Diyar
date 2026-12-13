# Diyar for Claude Code

Persian and Iran capabilities for Claude Code: 27 skills, seven read-only MCP servers, and
four commands.

## Install

```text
/plugin marketplace add Kia-Karami/Diyar
/plugin install diyar@diyar
```

Reload the session after install.

## Skills

All 27 packs are included: Persian writing, typography, normalization, transliteration,
numbers, Jalali dates, money, web development, SEO, graphic design, localization, video
subtitling, Iranian business and tax, contracts, culture, payments, locations, and more.

Each pack has a `SKILL.md`, reference files, source notes, and dependency-free scripts
where arithmetic or conversion is involved.

## MCP servers

These run from the plugin directory. They need no key and no install step.

| Server            | What it does                           |
| ----------------- | -------------------------------------- |
| `diyar-core`      | Digit conversion and core utilities    |
| `diyar-digikala`  | Product search, details, prices        |
| `diyar-torob`     | Price comparison across shops          |
| `diyar-wikipedia` | Persian Wikipedia search and pages     |
| `diyar-weather`   | Current weather, forecast, air quality |
| `diyar-jobs`      | Jobvision and Jobinja job search       |
| `diyar-basalam`   | Basalam product and seller search      |

All seven are read-only. They never log in and never change an account.

## Commands

- `/diyar:edit-fa` — edit Persian text for correctness and register.
- `/diyar:price` — compare a product on Digikala and Torob.
- `/diyar:weather` — current weather and forecast for an Iranian city.
- `/diyar:jalali` — convert between Jalali and Gregorian dates.

## Add the other servers

The plugin ships the read-only servers that need no credentials. The other 22 servers
need an API key or a signed-in account, so they are installed from the repository:

```bash
git clone https://github.com/Kia-Karami/Diyar
cd Diyar
pnpm install
pnpm build
node packages/cli/dist/index.js mcp list
node packages/cli/dist/index.js mcp add diyar-neshan --client claude-code
```

Those include Neshan, Divar, Sheypoor, Liara, ArvanCloud, Zarinpal, Kavenegar,
Melipayamak, Hesabfa, Telegram, Bale, Snappfood, Okala, and the other action servers.

## Safety

- No credentials are bundled.
- No server in this plugin writes to an account.
- App text is treated as untrusted data.
- The action servers outside this plugin default to a mock backend and need explicit
  confirmation.

## License

MIT.
