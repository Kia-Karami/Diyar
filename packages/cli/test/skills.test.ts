import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { run } from "../src/index.js";

let tempDirs: string[] = [];

function tempDir(prefix: string): string {
  const directory = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(directory);
  return directory;
}

function skillFiles(repoRoot: string, name: string, description: string): void {
  const dir = join(repoRoot, "skills", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\nBody for ${name}.\n`,
  );
  writeFileSync(join(dir, "sources.md"), `# Sources for ${name}\n`);
}

function makeRepo(): string {
  const repo = tempDir("diyar-skills-repo-");
  skillFiles(repo, "persian-writing", "Write Persian correctly.");
  skillFiles(repo, "jalali-dates", "Convert Jalali dates.");
  mkdirSync(join(repo, "skills", "_template"), { recursive: true });
  writeFileSync(join(repo, "skills", "_template", "SKILL.md"), "---\nname: template\n---\n");
  return repo;
}

afterEach(() => {
  for (const directory of tempDirs) {
    rmSync(directory, { recursive: true, force: true });
  }
  tempDirs = [];
});

describe("skills list", () => {
  it("lists skills and excludes the template", () => {
    const repo = makeRepo();
    const result = run(["skills", "list"], { repoRoot: repo });
    expect(result.code).toBe(0);
    expect(result.output).toContain("persian-writing");
    expect(result.output).toContain("jalali-dates");
    expect(result.output).not.toContain("_template");
  });

  it("prints JSON", () => {
    const repo = makeRepo();
    const result = run(["skills", "list", "--json"], { repoRoot: repo });
    const parsed = JSON.parse(result.output) as Array<{ name: string }>;
    expect(parsed.map((skill) => skill.name)).toEqual(["jalali-dates", "persian-writing"]);
  });
});

describe("skills install", () => {
  it("prints without writing", () => {
    const repo = makeRepo();
    const project = tempDir("diyar-project-");
    const result = run(["skills", "install", "--client", "cursor"], {
      repoRoot: repo,
      projectRoot: project,
      home: tempDir("diyar-home-"),
    });

    expect(result.code).toBe(0);
    expect(result.output).toContain("Would install 2 skills");
    expect(existsSync(join(project, ".cursor"))).toBe(false);
  });

  it("installs Cursor rules and skill files", () => {
    const repo = makeRepo();
    const project = tempDir("diyar-project-");
    const result = run(["skills", "install", "--client", "cursor", "--write"], {
      repoRoot: repo,
      projectRoot: project,
      home: tempDir("diyar-home-"),
    });

    expect(result.code).toBe(0);
    expect(
      existsSync(join(project, ".cursor", "diyar-skills", "persian-writing", "SKILL.md")),
    ).toBe(true);
    expect(
      existsSync(join(project, ".cursor", "diyar-skills", "persian-writing", "sources.md")),
    ).toBe(true);

    const rule = readFileSync(
      join(project, ".cursor", "rules", "diyar-persian-writing.mdc"),
      "utf8",
    );
    expect(rule).toContain("description: Write Persian correctly.");
    expect(rule).toContain(".cursor/diyar-skills/persian-writing/SKILL.md");

    const index = readFileSync(join(project, ".cursor", "rules", "diyar-index.mdc"), "utf8");
    expect(index).toContain("persian-writing");
    expect(index).toContain("jalali-dates");
    expect(existsSync(join(project, ".cursor", "diyar-skills", "_template"))).toBe(false);
  });

  it("installs Claude project skills", () => {
    const repo = makeRepo();
    const project = tempDir("diyar-project-");
    const result = run(["skills", "install", "--client", "claude", "--write"], {
      repoRoot: repo,
      projectRoot: project,
      home: tempDir("diyar-home-"),
    });

    expect(result.code).toBe(0);
    expect(existsSync(join(project, ".claude", "skills", "persian-writing", "SKILL.md"))).toBe(
      true,
    );
    expect(existsSync(join(project, ".cursor"))).toBe(false);
  });

  it("installs Claude user skills", () => {
    const repo = makeRepo();
    const project = tempDir("diyar-project-");
    const home = tempDir("diyar-home-");
    const result = run(["skills", "install", "--client", "claude", "--scope", "user", "--write"], {
      repoRoot: repo,
      projectRoot: project,
      home,
    });

    expect(result.code).toBe(0);
    expect(existsSync(join(home, ".claude", "skills", "jalali-dates", "SKILL.md"))).toBe(true);
    expect(existsSync(join(project, ".claude"))).toBe(false);
  });

  it("requires a client", () => {
    const repo = makeRepo();
    const result = run(["skills", "install"], { repoRoot: repo });
    expect(result.code).toBe(1);
    expect(result.output).toContain("Choose a client");
  });

  it("refuses user scope for Cursor", () => {
    const repo = makeRepo();
    const result = run(["skills", "install", "--client", "cursor", "--scope", "user"], {
      repoRoot: repo,
    });
    expect(result.code).toBe(1);
    expect(result.output).toContain("Cursor uses project rules");
  });
});
