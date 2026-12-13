#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { VERSION } from "@diyar/core";

export interface CommandResult {
  code: number;
  output: string;
}

export const HELP = `Diyar ${VERSION}

Usage:
  diyar <command>

Commands:
  help      Show this help.
  version   Show the version.
  doctor    Check the local environment.
`;

export function run(argv: readonly string[]): CommandResult {
  const [command = "help"] = argv;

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
