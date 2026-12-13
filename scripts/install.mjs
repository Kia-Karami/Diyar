#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(repoRoot, "packages", "cli", "dist", "index.js");

const SERVERS = [
  "diyar-core",
  "diyar-digikala",
  "diyar-torob",
  "diyar-wikipedia",
  "diyar-weather",
  "diyar-jobs",
  "diyar-basalam",
];

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const skipBuild = args.includes("--skip-build");
const clientArg = readValue("--client") ?? "all";
const projectArg = readValue("--project");
const project = resolve(projectArg ?? process.cwd());

const CLIENTS = ["all", "claude-code", "claude-desktop", "cursor"];
let failures = 0;

if (!CLIENTS.includes(clientArg)) {
  console.error(`--client must be one of: ${CLIENTS.join(", ")}`);
  process.exit(1);
}

function readValue(name) {
  const index = args.indexOf(name);
  if (index !== -1) {
    return args[index + 1];
  }
  const prefix = `${name}=`;
  const inline = args.find((argument) => argument.startsWith(prefix));
  return inline?.slice(prefix.length);
}

function has(command) {
  return spawnSync(command, ["--version"], { stdio: "ignore" }).status === 0;
}

function run(command, commandArgs, options = {}) {
  const printable = [command, ...commandArgs].join(" ");
  if (dryRun) {
    console.log(`[dry-run] ${printable}`);
    return true;
  }
  const result = spawnSync(command, commandArgs, {
    cwd: options.cwd ?? repoRoot,
    stdio: "inherit",
    env: process.env,
  });
  return result.status === 0;
}

function desktopConfigPath() {
  if (process.platform === "darwin") {
    return join(
      homedir(),
      "Library",
      "Application Support",
      "Claude",
      "claude_desktop_config.json",
    );
  }
  if (process.platform === "win32") {
    return join(process.env.APPDATA ?? homedir(), "Claude", "claude_desktop_config.json");
  }
  return join(homedir(), ".config", "Claude", "claude_desktop_config.json");
}

function installClaudeCode() {
  if (!has("claude")) {
    console.log(
      "Claude Code CLI not found. Skip the plugin, or install the Claude Code CLI first.",
    );
    return;
  }

  console.log("\nInstalling the Diyar plugin for Claude Code...");
  const ok = run("claude", [
    "plugin",
    "install",
    "diyar",
    "--marketplace",
    repoRoot,
    "-y",
    "--scope",
    "user",
  ]);
  if (!ok) {
    console.log("If the plugin is already installed, ignore this. Otherwise run:");
    console.log("  /plugin marketplace add Kia-Karami/Diyar");
    console.log("  /plugin install diyar@diyar");
  }
}

function installDesktop() {
  const config = desktopConfigPath();
  if (!existsSync(config)) {
    console.log(`Claude Desktop config not found at ${config}. Skip Claude Desktop.`);
    return;
  }

  console.log(`\nAdding ${SERVERS.length} read-only servers to Claude Desktop...`);
  for (const server of SERVERS) {
    if (!run("node", [cli, "mcp", "add", server, "--client", "claude-desktop", "--write"])) {
      failures += 1;
    }
  }
}

function installCursor() {
  if (!existsSync(join(project, ".cursor")) && clientArg !== "cursor") {
    console.log(`No .cursor directory in ${project}. Skip Cursor.`);
    console.log("To install Cursor rules, run with --client cursor.");
    return;
  }

  console.log(
    `\nAdding ${SERVERS.length} read-only servers and 27 skills to Cursor in ${project}...`,
  );
  for (const server of SERVERS) {
    if (
      !run("node", [cli, "mcp", "add", server, "--client", "cursor", "--write"], { cwd: project })
    ) {
      failures += 1;
    }
  }
  if (!run("node", [cli, "skills", "install", "--client", "cursor", "--write"], { cwd: project })) {
    failures += 1;
  }
}

console.log("Diyar installer");
console.log(`Repository: ${repoRoot}`);
console.log(`Client: ${clientArg}`);
if (clientArg === "cursor" || projectArg) {
  console.log(`Project: ${project}`);
}
if (dryRun) {
  console.log("Dry run: no command will run.");
}

const nodeMajor = Number.parseInt(process.versions.node, 10);
if (!Number.isInteger(nodeMajor) || nodeMajor < 20) {
  console.error(`Node.js 20 or later is required. Current: ${process.versions.node}`);
  process.exit(1);
}

if (!skipBuild) {
  if (!has("pnpm")) {
    console.log("pnpm not found. Trying corepack...");
    run("corepack", ["enable"]);
  }
  if (!has("pnpm")) {
    console.error("pnpm is required. Run `corepack enable` and try again.");
    process.exit(1);
  }

  console.log("\nInstalling dependencies...");
  if (!run("pnpm", ["install", "--frozen-lockfile"])) {
    if (!run("pnpm", ["install"])) {
      console.error("pnpm install failed.");
      process.exit(1);
    }
  }

  console.log("\nBuilding packages...");
  if (!run("pnpm", ["build"])) {
    console.error("Build failed.");
    process.exit(1);
  }

  console.log("\nBuilding the plugin bundles...");
  if (!run("pnpm", ["build:plugin"])) {
    console.error("Plugin build failed.");
    process.exit(1);
  }
}

if (clientArg === "all" || clientArg === "claude-code") {
  installClaudeCode();
}
if (clientArg === "all" || clientArg === "claude-desktop") {
  installDesktop();
}
if (clientArg === "all" || clientArg === "cursor") {
  installCursor();
}

console.log("\nDone. Restart the client you installed into.");
console.log("Add API keys for keyed servers when you need them: docs/mcp-servers.md.");
console.log("The plugin and the seven read-only servers need no key.");

if (failures > 0) {
  console.error(`\n${failures} install step(s) failed. Read the errors above.`);
  process.exitCode = 1;
}
