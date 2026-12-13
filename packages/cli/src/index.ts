#!/usr/bin/env node
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { VERSION } from "@diyar/core";
import { handleSkills } from "./skills.js";

export interface CommandResult {
  code: number;
  output: string;
}

export type McpKind = "read" | "action" | "mixed";
export type McpRisk = "low" | "medium" | "high";
export type McpClient = "claude-desktop" | "cursor" | "claude-code";

export interface CatalogEnvVar {
  name: string;
  required: boolean;
  description: string;
  default?: string;
}

export interface CatalogServer {
  name: string;
  title: string;
  package: string;
  path: string | null;
  command: string;
  args: string[];
  env: CatalogEnvVar[];
  kind: McpKind;
  risk: McpRisk;
  status: string;
  docs: string;
}

export interface RunOptions {
  /** Directory that holds claude_desktop_config.json. Injected by tests. */
  configRoot?: string;
  /** Project directory used for .cursor/mcp.json. Defaults to the current directory. */
  projectRoot?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  catalogPath?: string;
  /** Home directory used for user-scope skill installs. Injected by tests. */
  home?: string;
  /** Repository root that holds skills/. Injected by tests. */
  repoRoot?: string;
}

interface ServerConfig {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string | true>;
}

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(MODULE_DIR, "..", "..", "..");
const DEFAULT_CATALOG_PATH = join(REPO_ROOT, "catalog", "mcp.json");
const CLIENTS: readonly McpClient[] = ["claude-desktop", "cursor", "claude-code"];

export const HELP = `Diyar ${VERSION}

Usage:
  diyar <command>

Commands:
  help                                      Show this help.
  version                                   Show the version.
  doctor                                    Check the local environment.
  mcp list [--json]                         List catalogued MCP servers.
  mcp show <name> [--json]                  Show one catalogued server.
  mcp add <name> --client <client> [--print|--write]
                                             Add a server to a client config.
  mcp remove <name> --client <client> [--write]
                                             Remove a server from a client config.
  skills list [--json]                       List the bundled skills.
  skills install --client cursor|claude [--scope project|user] [--write]
                                             Install skills as Cursor rules or Claude skills.

MCP clients:
  claude-desktop, cursor, claude-code
`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): CommandResult {
  return { code: 1, output: `Error: ${message}` };
}

function repoRootFor(catalogPath: string): string {
  return resolve(dirname(catalogPath), "..");
}

function parseCatalogEntry(value: unknown, index: number, catalogPath: string): CatalogServer {
  if (!isRecord(value)) {
    throw new Error(`Catalog entry ${index} in ${catalogPath} is not an object.`);
  }

  const {
    name,
    title,
    package: packageName,
    path,
    command,
    args,
    env,
    kind,
    risk,
    status,
    docs,
  } = value;

  if (typeof name !== "string" || name.length === 0) {
    throw new Error(`Catalog entry ${index} in ${catalogPath} has no name.`);
  }
  if (typeof command !== "string" || command.length === 0) {
    throw new Error(`Catalog entry "${name}" has no command.`);
  }
  if (!Array.isArray(args) || !args.every((arg) => typeof arg === "string")) {
    throw new Error(`Catalog entry "${name}" has invalid args.`);
  }

  return {
    name,
    title: typeof title === "string" ? title : name,
    package: typeof packageName === "string" ? packageName : "",
    path: typeof path === "string" ? path : null,
    command,
    args: args as string[],
    env: Array.isArray(env)
      ? env.filter(isRecord).map((variable) => ({
          name: typeof variable.name === "string" ? variable.name : "",
          required: variable.required === true,
          description: typeof variable.description === "string" ? variable.description : "",
          ...(typeof variable.default === "string" ? { default: variable.default } : {}),
        }))
      : [],
    kind: kind === "action" || kind === "mixed" ? kind : "read",
    risk: risk === "medium" || risk === "high" ? risk : "low",
    status: typeof status === "string" ? status : "unknown",
    docs: typeof docs === "string" ? docs : "",
  };
}

export function loadCatalog(catalogPath: string = DEFAULT_CATALOG_PATH): CatalogServer[] {
  const text = readFileSync(catalogPath, "utf8");
  const data: unknown = JSON.parse(text);
  if (!Array.isArray(data)) {
    throw new Error(`Catalog at ${catalogPath} must be an array of servers.`);
  }
  return data.map((entry, index) => parseCatalogEntry(entry, index, catalogPath));
}

function findServer(catalog: readonly CatalogServer[], name: string): CatalogServer | undefined {
  return catalog.find((server) => server.name === name);
}

function resolveArgs(server: CatalogServer, repoRoot: string): string[] {
  return server.args.map((arg) => (arg.startsWith("packages/") ? join(repoRoot, arg) : arg));
}

function buildEnv(server: CatalogServer, env: NodeJS.ProcessEnv): Record<string, string> {
  const result: Record<string, string> = {};
  for (const variable of server.env) {
    const value = env[variable.name];
    if (value !== undefined) {
      result[variable.name] = value;
    } else if (variable.default !== undefined) {
      result[variable.name] = variable.default;
    } else if (variable.required) {
      result[variable.name] = "";
    }
  }
  return result;
}

function buildServerConfig(
  server: CatalogServer,
  repoRoot: string,
  env: NodeJS.ProcessEnv,
): ServerConfig {
  const config: ServerConfig = {
    command: server.command,
    args: resolveArgs(server, repoRoot),
  };
  const resolvedEnv = buildEnv(server, env);
  if (Object.keys(resolvedEnv).length > 0) {
    config.env = resolvedEnv;
  }
  return config;
}

function jsonBlock(server: CatalogServer, repoRoot: string, env: NodeJS.ProcessEnv): string {
  return JSON.stringify(
    { mcpServers: { [server.name]: buildServerConfig(server, repoRoot, env) } },
    null,
    2,
  );
}

function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function claudeCodeCommand(
  server: CatalogServer,
  repoRoot: string,
  env: NodeJS.ProcessEnv,
): string {
  const parts = ["claude", "mcp", "add", server.name];
  for (const [key, value] of Object.entries(buildEnv(server, env))) {
    parts.push("-e", shellQuote(`${key}=${value}`));
  }
  parts.push("--", shellQuote(server.command));
  for (const arg of resolveArgs(server, repoRoot)) {
    parts.push(shellQuote(arg));
  }
  return parts.join(" ");
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === undefined) {
      continue;
    }
    if (!argument.startsWith("--")) {
      positionals.push(argument);
      continue;
    }

    const equals = argument.indexOf("=");
    if (equals !== -1) {
      flags.set(argument.slice(2, equals), argument.slice(equals + 1));
      continue;
    }

    const key = argument.slice(2);
    const next = argv[index + 1];
    if (key === "client" && next !== undefined && !next.startsWith("--")) {
      flags.set(key, next);
      index += 1;
      continue;
    }
    flags.set(key, true);
  }

  return { positionals, flags };
}

function isClient(value: string): value is McpClient {
  return (CLIENTS as readonly string[]).includes(value);
}

function claudeConfigDirectory(options: RunOptions): string {
  if (options.configRoot !== undefined) {
    return options.configRoot;
  }

  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  if (platform === "win32") {
    return join(env.APPDATA ?? homedir(), "Claude");
  }
  if (platform === "linux") {
    return join(homedir(), ".config", "Claude");
  }
  return join(homedir(), "Library", "Application Support", "Claude");
}

function configPathFor(client: McpClient, options: RunOptions): string {
  if (client === "cursor") {
    return join(options.projectRoot ?? process.cwd(), ".cursor", "mcp.json");
  }
  return join(claudeConfigDirectory(options), "claude_desktop_config.json");
}

function parseConfig(text: string, filePath: string): Record<string, unknown> {
  if (text.trim() === "") {
    return {};
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${filePath} is not valid JSON. Fix it before writing.`);
  }
  if (!isRecord(parsed)) {
    throw new Error(`${filePath} must contain a JSON object.`);
  }
  return parsed;
}

function writeServerConfig(
  filePath: string,
  name: string,
  entry: ServerConfig,
): { backup?: string } {
  mkdirSync(dirname(filePath), { recursive: true });

  const exists = existsSync(filePath);
  const config = exists ? parseConfig(readFileSync(filePath, "utf8"), filePath) : {};
  let backup: string | undefined;

  if (exists) {
    backup = `${filePath}.bak`;
    copyFileSync(filePath, backup);
  }

  const servers = isRecord(config.mcpServers) ? config.mcpServers : {};
  servers[name] = entry;
  config.mcpServers = servers;
  writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return backup === undefined ? {} : { backup };
}

function removeServerConfig(filePath: string, name: string): { backup: string } {
  if (!existsSync(filePath)) {
    throw new Error(`No config file at ${filePath}.`);
  }

  const config = parseConfig(readFileSync(filePath, "utf8"), filePath);
  const servers = isRecord(config.mcpServers) ? config.mcpServers : {};
  if (!(name in servers)) {
    throw new Error(`MCP server "${name}" was not found in ${filePath}.`);
  }

  delete servers[name];
  config.mcpServers = servers;
  const backup = `${filePath}.bak`;
  copyFileSync(filePath, backup);
  writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return { backup };
}

function catalogPathFrom(options: RunOptions): string {
  return options.catalogPath ?? DEFAULT_CATALOG_PATH;
}

function mcpList(argv: readonly string[], options: RunOptions): CommandResult {
  const { flags } = parseArgs(argv);
  const catalog = loadCatalog(catalogPathFrom(options));

  if (flags.has("json")) {
    return { code: 0, output: JSON.stringify(catalog, null, 2) };
  }

  const lines = catalog.map(
    (server) =>
      `${server.name.padEnd(18)} ${server.status.padEnd(9)} ${server.kind.padEnd(6)} ${server.risk.padEnd(6)} ${server.title}`,
  );
  return {
    code: 0,
    output: [`Diyar MCP catalog (${catalog.length} servers)`, "", ...lines].join("\n"),
  };
}

function mcpShow(argv: readonly string[], options: RunOptions): CommandResult {
  const { positionals, flags } = parseArgs(argv);
  const name = positionals[0];
  if (name === undefined) {
    return fail("Usage: diyar mcp show <name> [--json]");
  }

  const catalogPath = catalogPathFrom(options);
  const server = findServer(loadCatalog(catalogPath), name);
  if (server === undefined) {
    return fail(`Unknown MCP server: ${name}. Run "diyar mcp list" to see available servers.`);
  }

  const repoRoot = repoRootFor(catalogPath);
  const env = options.env ?? process.env;
  if (flags.has("json")) {
    return { code: 0, output: jsonBlock(server, repoRoot, env) };
  }

  const envLines =
    server.env.length === 0
      ? ["  (none)"]
      : server.env.map(
          (variable) =>
            `  ${variable.name} (${variable.required ? "required" : "optional"}): ${variable.description}`,
        );
  return {
    code: 0,
    output: [
      `${server.name} — ${server.title}`,
      "",
      `Package: ${server.package}`,
      `Path:    ${server.path ?? "(external)"}`,
      `Kind:    ${server.kind}`,
      `Risk:    ${server.risk}`,
      `Status:  ${server.status}`,
      `Docs:    ${server.docs}`,
      "",
      "Env:",
      ...envLines,
      "",
      "Config:",
      jsonBlock(server, repoRoot, env),
    ].join("\n"),
  };
}

function mcpAdd(argv: readonly string[], options: RunOptions): CommandResult {
  const { positionals, flags } = parseArgs(argv);
  const name = positionals[0];
  if (name === undefined) {
    return fail(
      "Usage: diyar mcp add <name> --client claude-desktop|cursor|claude-code [--print|--write]",
    );
  }

  const rawClient = flags.get("client");
  if (typeof rawClient !== "string") {
    return fail("Missing --client. Use claude-desktop, cursor, or claude-code.");
  }
  if (!isClient(rawClient)) {
    return fail(`Unknown client: ${rawClient}. Use one of: ${CLIENTS.join(", ")}.`);
  }

  const write = flags.get("write") === true;
  const print = flags.get("print") === true;
  if (write && print) {
    return fail("Use either --print or --write, not both.");
  }

  const catalogPath = catalogPathFrom(options);
  const server = findServer(loadCatalog(catalogPath), name);
  if (server === undefined) {
    return fail(`Unknown MCP server: ${name}. Run "diyar mcp list" to see available servers.`);
  }

  const repoRoot = repoRootFor(catalogPath);
  const env = options.env ?? process.env;

  if (rawClient === "claude-code") {
    if (write) {
      return fail(
        "claude-code has no JSON config file to write. Run the printed command or use --print.",
      );
    }
    return { code: 0, output: claudeCodeCommand(server, repoRoot, env) };
  }

  const entry = buildServerConfig(server, repoRoot, env);
  if (!write) {
    return { code: 0, output: jsonBlock(server, repoRoot, env) };
  }

  const filePath = configPathFor(rawClient, options);
  const { backup } = writeServerConfig(filePath, server.name, entry);
  const backupNote = backup === undefined ? "" : ` Backup: ${backup}.`;
  return { code: 0, output: `Added ${server.name} to ${filePath}.${backupNote}` };
}

function mcpRemove(argv: readonly string[], options: RunOptions): CommandResult {
  const { positionals, flags } = parseArgs(argv);
  const name = positionals[0];
  if (name === undefined) {
    return fail(
      "Usage: diyar mcp remove <name> --client claude-desktop|cursor|claude-code [--write]",
    );
  }

  const rawClient = flags.get("client");
  if (typeof rawClient !== "string") {
    return fail("Missing --client. Use claude-desktop, cursor, or claude-code.");
  }
  if (!isClient(rawClient)) {
    return fail(`Unknown client: ${rawClient}. Use one of: ${CLIENTS.join(", ")}.`);
  }

  const catalogPath = catalogPathFrom(options);
  const server = findServer(loadCatalog(catalogPath), name);
  if (server === undefined) {
    return fail(`Unknown MCP server: ${name}. Run "diyar mcp list" to see available servers.`);
  }

  if (rawClient === "claude-code") {
    if (flags.get("write") === true) {
      return fail(
        "claude-code has no JSON config file to write. Run the printed command or use --print.",
      );
    }
    return { code: 0, output: `claude mcp remove ${shellQuote(server.name)}` };
  }

  const filePath = configPathFor(rawClient, options);
  if (flags.get("write") !== true) {
    return {
      code: 0,
      output: `Would remove ${server.name} from ${filePath}. Re-run with --write to apply.`,
    };
  }

  const { backup } = removeServerConfig(filePath, server.name);
  return { code: 0, output: `Removed ${server.name} from ${filePath}. Backup: ${backup}.` };
}

function handleMcp(argv: readonly string[], options: RunOptions): CommandResult {
  const [subcommand = "list", ...rest] = argv;
  switch (subcommand) {
    case "list":
      return mcpList(rest, options);
    case "show":
      return mcpShow(rest, options);
    case "add":
      return mcpAdd(rest, options);
    case "remove":
      return mcpRemove(rest, options);
    default:
      return {
        code: 1,
        output: `Unknown mcp command: ${subcommand}\n\n${HELP}`,
      };
  }
}

export function run(argv: readonly string[], options: RunOptions = {}): CommandResult {
  const [command = "help", ...rest] = argv;

  switch (command) {
    case "help":
    case "--help":
    case "-h":
      return { code: 0, output: HELP };

    case "version":
    case "--version":
    case "-v":
      return { code: 0, output: VERSION };

    case "doctor": {
      const major = Number.parseInt(process.versions.node, 10);
      const ok = Number.isInteger(major) && major >= 20;
      return {
        code: ok ? 0 : 1,
        output: `node ${process.versions.node}: ${ok ? "ok" : "requires Node.js 20 or later"}`,
      };
    }

    case "mcp":
      try {
        return handleMcp(rest, options);
      } catch (error: unknown) {
        return fail(error instanceof Error ? error.message : String(error));
      }

    case "skills":
      return handleSkills(rest, {
        repoRoot: options.repoRoot ?? REPO_ROOT,
        projectRoot: options.projectRoot ?? process.cwd(),
        home: options.home ?? homedir(),
      });

    default:
      return { code: 1, output: `Unknown command: ${command}\n\n${HELP}` };
  }
}

const entrypoint = process.argv[1];
if (entrypoint !== undefined && import.meta.url === pathToFileURL(entrypoint).href) {
  const result = run(process.argv.slice(2));
  process.stdout.write(`${result.output}\n`);
  process.exitCode = result.code;
}
