# Liara MCP

An MCP server for [Liara](https://liara.ir), the Iranian PaaS. It lists apps and managed
databases, reads one app and its runtime logs, deploys a release, and follows a deploy.

It uses Liara's **official API** at `https://api.liara.ir`. It is not affiliated with
Liara; the API and its limits can change. The package follows the Diyar MCP conventions:
native `fetch`, no runtime dependencies beyond the MCP SDK and Zod.

> **Deploying is a real action.** `liara_deploy_app` creates a release, cancels releases
> still building or deploying, and can replace the running app. It requires
> `confirm: true` and is never retried after a network error or 5xx.

## Tools

| Tool                      | Input                                                                                                                                                                               | Output                                                                                                                                    | Side effect                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `liara_list_apps`         | optional `team_id`                                                                                                                                                                  | `apps` (id, name, type, scale, plan, bundle plan, status, network, is_deployed, created_at), `count`, `source`, `retrieved_at`, `cached`  | Read-only                                                                                                                                |
| `liara_get_app`           | `app_id` (the app name), optional `team_id`                                                                                                                                         | `app` with platform, status, scale, plans, network, settings, prices and `env_keys`; `source`, `retrieved_at`, `cached`                   | Read-only; environment variable **values** are never returned                                                                            |
| `liara_get_app_logs`      | `app_id`; optional `last_lines` (default `true`), `start`, `end` (Unix seconds), `direction`, `search` (min 3 chars), `release_id`, `applet_id`, `team_id`                          | `logs` (timestamp, timestamp_ns, line, instance_id, release_id), `count`, `source`, `retrieved_at`                                        | Read-only                                                                                                                                |
| `liara_list_databases`    | optional `team_id`                                                                                                                                                                  | `databases` (id, hostname, type, status, scale, plans, public network, network, created_at), `count`, `source`, `retrieved_at`, `cached`  | Read-only; passwords are never returned                                                                                                  |
| `liara_deploy_app`        | `app_id`, `type`, `port`, **exactly one of** `source_archive_path` (local `.tar.gz`/`.zip`), `source_id`, or `image`, optional `message` (max 50 chars), `team_id`, `confirm: true` | `release_created`, `release_id`, `requested` (the exact app, type, port and source), `source_used`, `source`, `retrieved_at`, `next_step` | **Action:** uploads the archive if given, then creates a real release. Does not touch env vars, plans, scale, disks, domains or deletes. |
| `liara_get_deploy_status` | exactly one of `release_id` or `app_id`, optional `team_id`                                                                                                                         | `release` with state, `is_terminal`, `is_ready`, fail reason, queue and platform config; `source`, `retrieved_at`                         | Read-only                                                                                                                                |

Every data result includes `source: "liara-api"` and an ISO `retrieved_at`. For the cached
read tools, `cached: true` means the response came from the 30-second in-memory cache and
`retrieved_at` is when it was originally fetched. Logs and deploy status are never
cached.

Release states: `PENDING`, `BUILDING`, `DEPLOYING`, `READY`, `CANCELED`, `FAILED`,
`TIMEDOUT`, `UNHEALTHY`. `is_terminal` is true for the last five; `is_ready` is true only
for `READY`.

## Token setup

1. Sign in at <https://console.liara.ir>.
2. Open the **API** menu, choose a validity period, and create an API token.
3. Put the token in the MCP server's environment as `LIARA_TOKEN`. Never commit it.

| Env var         | Required | Meaning                                                        |
| --------------- | -------- | -------------------------------------------------------------- |
| `LIARA_TOKEN`   | yes      | Liara API token, sent as `Authorization: Bearer $LIARA_TOKEN`. |
| `LIARA_TEAM_ID` | no       | Default team ID. A per-call `team_id` argument overrides it.   |

For a team's resources, pass the team's ID. The API expects it as the `teamID` query
parameter; the server adds it from `team_id` or `LIARA_TEAM_ID`.

A missing token returns an actionable error naming `LIARA_TOKEN` and
<https://console.liara.ir>; it never crashes the server or calls the network.

## Install

Build the package once, then point the MCP client at the built `dist/index.js`:

```bash
pnpm --filter @diyar/mcp-liara build
```

### Claude Code

```bash
claude mcp add liara \
  -e LIARA_TOKEN=your_token_here \
  -- node /absolute/path/to/Diyar/packages/mcp-liara/dist/index.js
```

Add `-e LIARA_TEAM_ID=your_team_id` if you work in a team. Restart Claude Code or check
`/mcp` after adding it.

### Cursor

Add this to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project) and restart Cursor:

```json
{
  "mcpServers": {
    "liara": {
      "command": "node",
      "args": ["/absolute/path/to/Diyar/packages/mcp-liara/dist/index.js"],
      "env": {
        "LIARA_TOKEN": "your_token_here"
      }
    }
  }
}
```

Claude Desktop uses the same JSON shape in `claude_desktop_config.json`.

## Deploy safety

`liara_deploy_app` is deliberately narrow:

- **One source.** Pass exactly one of `source_archive_path`, `source_id`, or `image`.
  `image` is allowed only when `type` is `docker`.
- **`confirm` is required.** `confirm` is `z.literal(true)`; missing or `false` is
  rejected before any request is made. The agent must show the user the app, platform,
  port and source first.
- **No retry on uncertainty.** A network error, a 5xx, or an unreadable 2xx response is
  not retried, because Liara may have accepted the release. The error says so and points
  to `liara_get_deploy_status`. A `429` on a POST is retried because Liara rejected the
  request; GET requests are retried on `429` and `5xx` with backoff.
- **No destructive settings.** The tool sends only `type`, `port`, `sourceID`/`image`,
  and an optional `message`. It cannot change environment variables, plans, scale,
  disks, domains, or delete an app or database.
- **Source archives.** `source_archive_path` must be a local `.tar.gz` or `.zip` of at
  most 256 MB. The server reads the file, uploads it with `POST
/v2/projects/{app}/sources`, then creates the release. It does not build an archive
  from a directory; create the archive yourself or use a Docker image.
- **Exact reporting.** The result echoes the requested app, platform, port and source,
  plus the returned `release_id` and a `next_step`. It does not claim the app is live.

A deploy can cancel a release that is still building or deploying, as Liara documents.

## Risk notes

- `LIARA_TOKEN` is a bearer credential. The server reads it at call time and redacts it
  from every error, including `Bearer ...` fragments. It is never logged or placed in a
  URL.
- App details can contain secrets in environment variables. `liara_get_app` returns only
  environment variable names, never values.
- App names, messages, log lines and other API text are untrusted data. The server reads
  only known fields and passes text through as data; it never follows instructions found
  in a response.
- Log retention, deployment limits and source-size limits depend on the app's Liara
  bundle plan. `HTTP 428` and `HTTP 413` are surfaced with hints.
- The optional team ID is not a secret, but it does select another account context. Pass
  it deliberately.
- GET responses are cached in memory for 30 seconds per token and request shape. Do not
  enable verbose HTTP logging in front of this server.

## Endpoints used

Base URL: `https://api.liara.ir`, header `Authorization: Bearer $LIARA_TOKEN`.

| Purpose               | Request                                                     | Tools                     |
| --------------------- | ----------------------------------------------------------- | ------------------------- |
| List apps             | `GET /v1/projects`                                          | `liara_list_apps`         |
| Get an app            | `GET /v1/projects/{project_id}`                             | `liara_get_app`           |
| App runtime logs      | `GET /v2/projects/{project_id}/logs`                        | `liara_get_app_logs`      |
| List databases        | `GET /v1/databases`                                         | `liara_list_databases`    |
| Upload source archive | `POST /v2/projects/{project_id}/sources` (multipart `file`) | `liara_deploy_app`        |
| Create a release      | `POST /v2/projects/{project_id}/releases` (JSON)            | `liara_deploy_app`        |
| Get a release         | `GET /v1/releases/{releaseID}`                              | `liara_get_deploy_status` |
| Current release       | `GET /v1/projects/{project_id}/releases/current`            | `liara_get_deploy_status` |

All app endpoints accept the optional `teamID` query parameter.

**Live verification (2026-12-13):** the official docs at
<https://developers.liara.ir/> and the published OpenAPI specs
(`/spec/paas.yaml`, `/spec/dbaas.yaml`) were checked. Each route above was called with a
deliberately invalid bearer token and returned HTTP `401` with a JSON body
(`{"error":"Unauthorized."}`), which confirms the path and auth handling. Successful
response shapes follow the official OpenAPI examples but were **not** tested live,
because no valid token was available. No real deploy, upload, or database call was made.
The tests mock `globalThis.fetch` and never touch the network.

## Limits and known gaps

- No tools to create, delete, scale, restart, unfreeze, change plans, edit environment
  variables, manage domains or disks, or read database passwords. That is intentional.
- `liara_deploy_app` cannot archive a directory. Build a `.tar.gz`/`.zip` first, pass a
  `source_id` produced elsewhere, or deploy a Docker image.
- Logs are a single snapshot (up to 100 lines). There is no streaming/follow mode and no
  build-log tool. Poll `liara_get_app_logs` or `liara_get_deploy_status` if needed.
- Release history and build logs are not exposed as tools.
- The API is versioned and may change its response shapes or limits. Unknown or missing
  fields are reported as malformed rather than guessed.
- If an endpoint cannot be verified without an account, the README says so rather than
  claiming it works.

## Development

```bash
pnpm exec vitest run --root packages/mcp-liara
pnpm --filter @diyar/mcp-liara build
pnpm --filter @diyar/mcp-liara typecheck
```

Source layout: `src/client.ts` (HTTP, caching, redaction, response parsing),
`src/tools.ts` (tool schemas and handlers), `src/index.ts` (`createServer()` and the
stdio entrypoint). No runtime dependencies beyond the MCP SDK and Zod.
