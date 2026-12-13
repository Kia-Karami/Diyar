import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadCatalog, run } from "../src/index.js";

const APP_SERVERS = [
  "diyar-alibaba",
  "diyar-alopeyk",
  "diyar-aparat",
  "diyar-arvan",
  "diyar-bale",
  "diyar-bama",
  "diyar-basalam",
  "diyar-digikala",
  "diyar-divar",
  "diyar-ganjoor",
  "diyar-hesabfa",
  "diyar-jobs",
  "diyar-kavenegar",
  "diyar-liara",
  "diyar-melipayamak",
  "diyar-neshan",
  "diyar-okala",
  "diyar-push",
  "diyar-rubika-eitaa",
  "diyar-sheypoor",
  "diyar-snappfood",
  "diyar-tapsi",
  "diyar-telegram",
  "diyar-tgju",
  "diyar-torob",
  "diyar-tsetmc",
  "diyar-weather",
  "diyar-wikipedia",
  "diyar-zarinpal",
];

let tempDirs: string[] = [];

function tempDir(): string {
  const directory = mkdtempSync(join(tmpdir(), "diyar-cli-"));
  tempDirs.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of tempDirs) {
    rmSync(directory, { recursive: true, force: true });
  }
  tempDirs = [];
});

describe("catalog", () => {
  it("loads the utility server, all app servers, and Snapp", () => {
    const catalog = loadCatalog();
    expect(catalog).toHaveLength(APP_SERVERS.length + 2);

    const names = catalog.map((server) => server.name);
    expect(names).toContain("diyar-core");
    expect(names).toContain("snapp");
    for (const name of APP_SERVERS) {
      expect(names).toContain(name);
    }
  });

  it("gives every entry the catalog fields", () => {
    for (const server of loadCatalog()) {
      expect(server.name).toMatch(/^[a-z0-9-]+$/);
      expect(server.title.length).toBeGreaterThan(0);
      expect(server.package.length).toBeGreaterThan(0);
      expect(server.command.length).toBeGreaterThan(0);
      expect(server.args.length).toBeGreaterThan(0);
      expect(["read", "action", "mixed"]).toContain(server.kind);
      expect(["low", "medium", "high"]).toContain(server.risk);
      expect(server.status.length).toBeGreaterThan(0);
      expect(server.docs.length).toBeGreaterThan(0);
      for (const variable of server.env) {
        expect(variable.name.length).toBeGreaterThan(0);
        expect(typeof variable.required).toBe("boolean");
        expect(variable.description.length).toBeGreaterThan(0);
      }
    }
  });

  it("describes the Snapp server exactly", () => {
    const snapp = loadCatalog().find((server) => server.name === "snapp");
    expect(snapp).toBeDefined();
    expect(snapp?.command).toBe("npx");
    expect(snapp?.args).toEqual(["-y", "github:Kia-Karami/snapp-mcp"]);
    expect(snapp?.env).toEqual([
      expect.objectContaining({ name: "SNAPP_BACKEND", required: false, default: "mock" }),
    ]);
  });
});

describe("mcp list", () => {
  it("prints a human-readable list", () => {
    const result = run(["mcp", "list"]);
    expect(result.code).toBe(0);
    expect(result.output).toContain(`Diyar MCP catalog (${loadCatalog().length} servers)`);
    expect(result.output).toContain("diyar-neshan");
    expect(result.output).toContain("snapp");
  });

  it("prints the catalog as JSON", () => {
    const result = run(["mcp", "list", "--json"]);
    expect(result.code).toBe(0);
    const catalog = JSON.parse(result.output) as Array<{ name: string }>;
    expect(catalog).toHaveLength(APP_SERVERS.length + 2);
    expect(catalog.map((server) => server.name)).toContain("diyar-core");
  });
});

describe("mcp show", () => {
  it("prints the exact config block as JSON", () => {
    const result = run(["mcp", "show", "diyar-neshan", "--json"]);
    expect(result.code).toBe(0);
    const block = JSON.parse(result.output) as {
      mcpServers: Record<string, { command: string; args: string[]; env?: Record<string, string> }>;
    };
    const neshan = block.mcpServers["diyar-neshan"];
    expect(neshan?.command).toBe("node");
    expect(neshan?.args[0]).toMatch(/packages[\\/]mcp-neshan[\\/]dist[\\/]index\.js$/);
    expect(neshan?.args[0]?.startsWith("/") || /^[A-Za-z]:/.test(neshan?.args[0] ?? "")).toBe(true);
    expect(neshan?.env).toEqual({ NESHAN_API_KEY: "" });
  });

  it("reads env values from the injected environment", () => {
    const result = run(["mcp", "show", "diyar-neshan", "--json"], {
      env: { ...process.env, NESHAN_API_KEY: "test-key" },
    });
    const block = JSON.parse(result.output) as {
      mcpServers: Record<string, { env?: Record<string, string> }>;
    };
    expect(block.mcpServers["diyar-neshan"]?.env).toEqual({ NESHAN_API_KEY: "test-key" });
  });

  it("prints a readable summary without --json", () => {
    const result = run(["mcp", "show", "diyar-divar"]);
    expect(result.code).toBe(0);
    expect(result.output).toContain("Divar Classifieds");
    expect(result.output).toContain("packages/mcp-divar/README.md");
  });

  it("refuses an unknown server", () => {
    const result = run(["mcp", "show", "no-such-server"]);
    expect(result.code).toBe(1);
    expect(result.output).toContain("Unknown MCP server: no-such-server");
  });
});

describe("mcp add print mode", () => {
  it("prints a Claude Desktop JSON block and does not touch the filesystem", () => {
    const configRoot = tempDir();
    const result = run(["mcp", "add", "diyar-digikala", "--client", "claude-desktop"], {
      configRoot,
    });
    expect(result.code).toBe(0);
    expect(JSON.parse(result.output)).toMatchObject({
      mcpServers: {
        "diyar-digikala": { command: "node" },
      },
    });
    expect(existsSync(join(configRoot, "claude_desktop_config.json"))).toBe(false);
  });

  it("prints the claude mcp add command with -e flags", () => {
    const result = run(["mcp", "add", "diyar-neshan", "--client", "claude-code"], {
      env: { ...process.env, NESHAN_API_KEY: "test-key" },
    });
    expect(result.code).toBe(0);
    expect(result.output).toContain("claude mcp add diyar-neshan");
    expect(result.output).toContain("-e NESHAN_API_KEY=test-key");
    expect(result.output).toContain("-- node");
    expect(result.output).toMatch(/packages\/mcp-neshan\/dist\/index\.js/);
  });

  it("prints the Snapp default mock backend", () => {
    const result = run(["mcp", "add", "snapp", "--client", "claude-desktop"], {
      env: {},
    });
    const block = JSON.parse(result.output) as {
      mcpServers: Record<string, { command: string; args: string[]; env?: Record<string, string> }>;
    };
    expect(block.mcpServers.snapp).toEqual({
      command: "npx",
      args: ["-y", "github:Kia-Karami/snapp-mcp"],
      env: { SNAPP_BACKEND: "mock" },
    });
  });

  it("refuses an unknown client", () => {
    const result = run(["mcp", "add", "diyar-divar", "--client", "nope"]);
    expect(result.code).toBe(1);
    expect(result.output).toContain("Unknown client: nope");
  });

  it("refuses an unknown server", () => {
    const result = run(["mcp", "add", "nope", "--client", "cursor"]);
    expect(result.code).toBe(1);
    expect(result.output).toContain("Unknown MCP server: nope");
  });

  it("refuses --print and --write together", () => {
    const result = run(["mcp", "add", "diyar-divar", "--client", "cursor", "--print", "--write"]);
    expect(result.code).toBe(1);
    expect(result.output).toContain("not both");
  });
});

describe("mcp add write mode", () => {
  it("creates a Claude Desktop config when none exists", () => {
    const configRoot = tempDir();
    const configPath = join(configRoot, "claude_desktop_config.json");

    const result = run(["mcp", "add", "diyar-digikala", "--client", "claude-desktop", "--write"], {
      configRoot,
    });
    expect(result.code).toBe(0);
    expect(existsSync(configPath)).toBe(true);
    expect(existsSync(`${configPath}.bak`)).toBe(false);

    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      mcpServers: Record<string, { command: string; args: string[] }>;
    };
    expect(config.mcpServers["diyar-digikala"]?.command).toBe("node");
    expect(config.mcpServers["diyar-digikala"]?.args[0]).toMatch(
      /packages[\\/]mcp-digikala[\\/]dist[\\/]index\.js$/,
    );
  });

  it("merges into an existing config, keeps other servers, and backs up first", () => {
    const configRoot = tempDir();
    const configPath = join(configRoot, "claude_desktop_config.json");
    const original = {
      theme: "dark",
      mcpServers: {
        existing: { command: "node", args: ["/tmp/existing.js"] },
      },
    };
    writeFileSync(configPath, `${JSON.stringify(original, null, 2)}\n`, "utf8");
    const before = readFileSync(configPath, "utf8");

    const result = run(["mcp", "add", "diyar-neshan", "--client", "claude-desktop", "--write"], {
      configRoot,
      env: { ...process.env, NESHAN_API_KEY: "test-key" },
    });
    expect(result.code).toBe(0);
    expect(result.output).toContain("Backup:");
    expect(readFileSync(`${configPath}.bak`, "utf8")).toBe(before);

    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      theme: string;
      mcpServers: Record<string, { command: string; env?: Record<string, string> }>;
    };
    expect(config.theme).toBe("dark");
    expect(config.mcpServers.existing).toEqual({ command: "node", args: ["/tmp/existing.js"] });
    expect(config.mcpServers["diyar-neshan"]?.env).toEqual({ NESHAN_API_KEY: "test-key" });
  });

  it("writes a Cursor project config under the injected project root", () => {
    const projectRoot = tempDir();
    const configPath = join(projectRoot, ".cursor", "mcp.json");

    const result = run(["mcp", "add", "diyar-divar", "--client", "cursor", "--write"], {
      projectRoot,
    });
    expect(result.code).toBe(0);
    expect(existsSync(configPath)).toBe(true);
    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(Object.keys(config.mcpServers)).toEqual(["diyar-divar"]);
  });

  it("refuses --write for claude-code", () => {
    const result = run(["mcp", "add", "diyar-divar", "--client", "claude-code", "--write"]);
    expect(result.code).toBe(1);
    expect(result.output).toContain("no JSON config file");
  });
});

describe("mcp remove", () => {
  it("removes a server, keeps the rest, and backs up the previous config", () => {
    const configRoot = tempDir();
    const configPath = join(configRoot, "claude_desktop_config.json");
    writeFileSync(
      configPath,
      `${JSON.stringify(
        {
          mcpServers: {
            "diyar-divar": { command: "node", args: ["/tmp/divar.js"] },
            other: { command: "node", args: ["/tmp/other.js"] },
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    const before = readFileSync(configPath, "utf8");

    const result = run(["mcp", "remove", "diyar-divar", "--client", "claude-desktop", "--write"], {
      configRoot,
    });
    expect(result.code).toBe(0);
    expect(readFileSync(`${configPath}.bak`, "utf8")).toBe(before);

    const config = JSON.parse(readFileSync(configPath, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(config.mcpServers).not.toHaveProperty("diyar-divar");
    expect(config.mcpServers).toHaveProperty("other");
  });

  it("prints the removal by default and leaves the file alone", () => {
    const configRoot = tempDir();
    const configPath = join(configRoot, "claude_desktop_config.json");
    writeFileSync(
      configPath,
      `${JSON.stringify({ mcpServers: { "diyar-divar": { command: "node", args: [] } } })}\n`,
      "utf8",
    );
    const before = readFileSync(configPath, "utf8");

    const result = run(["mcp", "remove", "diyar-divar", "--client", "claude-desktop"], {
      configRoot,
    });
    expect(result.code).toBe(0);
    expect(result.output).toContain("Would remove diyar-divar");
    expect(readFileSync(configPath, "utf8")).toBe(before);
    expect(existsSync(`${configPath}.bak`)).toBe(false);
  });

  it("refuses a server that is not in the config", () => {
    const configRoot = tempDir();
    const configPath = join(configRoot, "claude_desktop_config.json");
    writeFileSync(configPath, `${JSON.stringify({ mcpServers: {} })}\n`, "utf8");

    const result = run(["mcp", "remove", "diyar-divar", "--client", "claude-desktop", "--write"], {
      configRoot,
    });
    expect(result.code).toBe(1);
    expect(result.output).toContain('MCP server "diyar-divar" was not found');
  });

  it("prints the claude mcp remove command for claude-code", () => {
    const result = run(["mcp", "remove", "diyar-divar", "--client", "claude-code"]);
    expect(result.code).toBe(0);
    expect(result.output).toBe("claude mcp remove diyar-divar");
  });

  it("refuses an unknown server", () => {
    const result = run(["mcp", "remove", "nope", "--client", "cursor"]);
    expect(result.code).toBe(1);
    expect(result.output).toContain("Unknown MCP server: nope");
  });
});
