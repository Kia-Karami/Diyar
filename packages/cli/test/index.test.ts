import { describe, expect, it } from "vitest";
import { run } from "../src/index.js";

describe("cli", () => {
  it("prints help by default", () => {
    const result = run([]);
    expect(result.code).toBe(0);
    expect(result.output).toContain("Usage");
  });

  it("prints the version", () => {
    expect(run(["version"]).output).toBe("0.0.0");
  });

  it("rejects an unknown command", () => {
    const result = run(["nope"]);
    expect(result.code).toBe(1);
    expect(result.output).toContain("Unknown command");
  });
});
