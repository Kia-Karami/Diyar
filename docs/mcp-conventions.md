# MCP server conventions

Every package in `packages/mcp-<app>` is a standalone stdio MCP server. It must work with
Claude Code, Claude Desktop, Cursor, and any MCP client.

## Package layout

```
packages/mcp-<app>/
├─ package.json
├─ tsconfig.json
├─ src/
│  ├─ index.ts        createServer() + stdio entrypoint
│  ├─ client.ts       HTTP client for the app
│  └─ tools.ts        tool registration (optional)
├─ test/
│  ├─ *.test.ts
│  └─ fixtures/       recorded, sanitized API responses
└─ README.md
```

## Server rules

- `src/index.ts` exports `createServer(): McpServer`.
- Start stdio only when the file is the entrypoint:
  `import.meta.url === pathToFileURL(process.argv[1]).href`.
- Server name: `diyar-<app>`. Version: `0.0.0` for now.
- Use `server.registerTool(name, { title, description, inputSchema }, handler)`.
- Tool names: `<app>_<verb>`, snake_case. One job per tool.
- Tool descriptions: English first, then a short Persian example. State side effects.
- Success: `{ content: [{ type: "text", text }] }`. JSON is pretty-printed.
- Every data result includes `source` (API or page) and `retrieved_at` (ISO time).
- Error: `{ content: [{ type: "text", text: "Error: ..." }], isError: true }`. The message
  must say what the agent should do next.

## HTTP rules

- Native `fetch` only. Do **not** add dependencies.
- Timeout: `AbortSignal.timeout(15_000)`.
- Retry 429 and 5xx up to 2 times, with backoff.
- Cache GET responses in memory with a short TTL (30–120 s).
- `User-Agent: diyar-mcp/<app> (+https://github.com/Kia-Karami/Diyar)`.
- Never log tokens, API keys, cookies, or full headers.
- Redact secrets from URLs before they appear in errors. Kavenegar puts the key in the path.
- Read env vars at call time. A missing key returns an actionable error, not a crash.

## Auth rules

- API key or token comes from an env var. Document it in the README.
- Missing key: return an error with the exact env var name and the setup URL.
- Never ask for an OTP, password, or captcha in the model context.
- Browser login is Wave 2. Copy the pattern from `MCPS/Snapp mcp`, not its code:
  open the app's own page, let the user sign in, capture the session, never see the OTP.
- If a token must be stored, use mode `0o600`.

## Safety rules

- Use public or official APIs only. No private endpoints, no captcha bypass, no scraping
  behind a login in this wave.
- Read-only by default.
- Actions need explicit confirmation. Use a preview step plus a confirm token, or a
  literal `confirm: true` argument, and never trigger an action from a lookup.
- Do not invent data. If an endpoint fails, say it failed.
- Include the app's ToS/unofficial-API disclaimer in the README when relevant.

## Tests

- Vitest. Mock `globalThis.fetch` with `vi.stubGlobal`.
- No live network in tests.
- Cover: happy path, missing auth, HTTP error, malformed response.
- Optional `scripts/live.ts` for manual checks. It is not part of the test suite.
- Run from the repo root:
  `pnpm exec vitest run --root packages/mcp-<app>`
- Build from the repo root:
  `pnpm --filter @diyar/mcp-<app> build`

## Do not edit

- Root `package.json`, `pnpm-lock.yaml`, `vitest.config.ts`, `tsconfig.base.json`.
- Any other package.
- Do not run `pnpm install`, `pnpm add`, or any `git` command.
- Do not import `@diyar/core` in this wave.

## README contents

- What the server does.
- Tools table: name, input, output.
- Auth setup with the exact env var.
- Install commands for Claude Code and Cursor.
- Limits, rate limits, and risks.
- Disclaimer when the API is unofficial.

## Report format

1. Files created.
2. Tools and their inputs/outputs.
3. Endpoints used, with live-verification status.
4. Auth env vars.
5. Build and test results.
6. Known gaps and risks.
