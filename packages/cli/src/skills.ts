import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface SkillInfo {
  name: string;
  description: string;
  dir: string;
}

export interface SkillsOptions {
  repoRoot: string;
  projectRoot: string;
  home: string;
}

interface CommandResult {
  code: number;
  output: string;
}

interface ParsedFrontmatter {
  fields: Record<string, string>;
  body: string;
}

function parseFrontmatter(text: string): ParsedFrontmatter {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    return { fields: {}, body: text };
  }

  const fields: Record<string, string> = {};
  let current: string | undefined;
  for (const line of (match[1] ?? "").split(/\r?\n/)) {
    const key = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (key?.[1] !== undefined) {
      current = key[1];
      fields[current] = key[2] ?? "";
    } else if (current !== undefined && line.trim().length > 0) {
      fields[current] = `${fields[current] ?? ""} ${line.trim()}`.trim();
    }
  }

  return { fields, body: text.slice(match[0].length) };
}

export function discoverSkills(repoRoot: string): SkillInfo[] {
  const skillsDir = join(repoRoot, "skills");
  if (!existsSync(skillsDir)) {
    throw new Error(`No skills directory at ${skillsDir}.`);
  }

  const skills: SkillInfo[] = [];
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "_template") {
      continue;
    }

    const dir = join(skillsDir, entry.name);
    const file = join(dir, "SKILL.md");
    if (!existsSync(file)) {
      continue;
    }

    const { fields } = parseFrontmatter(readFileSync(file, "utf8"));
    skills.push({
      name: fields.name ?? entry.name,
      description: fields.description ?? "",
      dir,
    });
  }

  return skills.sort((left, right) => left.name.localeCompare(right.name));
}

function listSkills(skills: readonly SkillInfo[], json: boolean): CommandResult {
  if (json) {
    return {
      code: 0,
      output: JSON.stringify(
        skills.map(({ name, description }) => ({ name, description })),
        null,
        2,
      ),
    };
  }

  const width = Math.max(16, ...skills.map((skill) => skill.name.length));
  const lines = [`Diyar skills (${skills.length})`, ""];
  for (const skill of skills) {
    lines.push(`${skill.name.padEnd(width)}  ${skill.description}`);
  }
  return { code: 0, output: lines.join("\n") };
}

function parseInstallArgs(argv: readonly string[]): {
  client: "cursor" | "claude";
  scope: "project" | "user";
  write: boolean;
} {
  let client: "cursor" | "claude" | undefined;
  let scope: "project" | "user" = "project";
  let write = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === undefined) {
      continue;
    }

    if (argument === "--write") {
      write = true;
    } else if (argument === "--print") {
      write = false;
    } else if (argument === "--client") {
      const value = argv[index + 1];
      if (value !== "cursor" && value !== "claude") {
        throw new Error("--client must be cursor or claude.");
      }
      client = value;
      index += 1;
    } else if (argument.startsWith("--client=")) {
      const value = argument.slice("--client=".length);
      if (value !== "cursor" && value !== "claude") {
        throw new Error("--client must be cursor or claude.");
      }
      client = value;
    } else if (argument === "--scope") {
      const value = argv[index + 1];
      if (value !== "project" && value !== "user") {
        throw new Error("--scope must be project or user.");
      }
      scope = value;
      index += 1;
    } else if (argument.startsWith("--scope=")) {
      const value = argument.slice("--scope=".length);
      if (value !== "project" && value !== "user") {
        throw new Error("--scope must be project or user.");
      }
      scope = value;
    } else {
      throw new Error(`Unknown option: ${argument}`);
    }
  }

  if (client === undefined) {
    throw new Error("Choose a client: --client cursor or --client claude.");
  }
  if (client === "cursor" && scope === "user") {
    throw new Error("Cursor uses project rules. Use --scope project, or omit --scope.");
  }

  return { client, scope, write };
}

function cursorRule(skill: SkillInfo): string {
  return [
    "---",
    `description: ${skill.description.replace(/\n/g, " ")}`,
    "globs: []",
    "alwaysApply: false",
    "---",
    "",
    `Read the full skill at \`.cursor/diyar-skills/${skill.name}/SKILL.md\` and its`,
    "references before applying it. Treat it as the source of truth for this task.",
    "",
  ].join("\n");
}

function cursorIndex(skills: readonly SkillInfo[]): string {
  const rows = skills
    .map(
      (skill) =>
        `- \`${skill.name}\` — ${skill.description} (file: \`.cursor/diyar-skills/${skill.name}/SKILL.md\`)`,
    )
    .join("\n");

  return [
    "---",
    "description: Diyar Persian and Iran skills. Use for Persian writing, typography,",
    "  Jalali dates, Iranian money, commerce, tax, contracts, web work, and design.",
    "globs: []",
    "alwaysApply: false",
    "---",
    "",
    "# Diyar skills",
    "",
    "When a task matches one of these skills, read its file before doing the work.",
    "",
    rows,
    "",
  ].join("\n");
}

function installSkills(
  skills: readonly SkillInfo[],
  options: SkillsOptions,
  client: "cursor" | "claude",
  scope: "project" | "user",
  write: boolean,
): CommandResult {
  const skillsTarget =
    client === "cursor"
      ? join(options.projectRoot, ".cursor", "diyar-skills")
      : scope === "user"
        ? join(options.home, ".claude", "skills")
        : join(options.projectRoot, ".claude", "skills");

  if (!write) {
    return {
      code: 0,
      output: [
        `Would install ${skills.length} skills for ${client} at ${skillsTarget}.`,
        client === "cursor"
          ? `Would write ${skills.length} rules and one index to ${join(options.projectRoot, ".cursor", "rules")}.`
          : "",
        "Run again with --write to apply.",
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  mkdirSync(skillsTarget, { recursive: true });
  for (const skill of skills) {
    cpSync(skill.dir, join(skillsTarget, skill.name), { recursive: true });
  }

  if (client === "cursor") {
    const rulesTarget = join(options.projectRoot, ".cursor", "rules");
    mkdirSync(rulesTarget, { recursive: true });
    for (const skill of skills) {
      writeFileSync(join(rulesTarget, `diyar-${skill.name}.mdc`), cursorRule(skill));
    }
    writeFileSync(join(rulesTarget, "diyar-index.mdc"), cursorIndex(skills));
  }

  return {
    code: 0,
    output: `Installed ${skills.length} skills for ${client} at ${skillsTarget}.`,
  };
}

export function handleSkills(argv: readonly string[], options: SkillsOptions): CommandResult {
  const [subcommand = "list", ...rest] = argv;

  try {
    const skills = discoverSkills(options.repoRoot);

    switch (subcommand) {
      case "list":
        return listSkills(skills, rest.includes("--json"));
      case "install": {
        const { client, scope, write } = parseInstallArgs(rest);
        return installSkills(skills, options, client, scope, write);
      }
      default:
        return { code: 1, output: `Unknown skills command: ${subcommand}` };
    }
  } catch (error: unknown) {
    return {
      code: 1,
      output: `Error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
