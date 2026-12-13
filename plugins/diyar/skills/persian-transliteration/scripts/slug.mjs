#!/usr/bin/env node
/**
 * Slug a Latin-script string after a Persian romanization has been chosen.
 *
 * This script deliberately does NOT romanize Persian. Unvocalized Persian has
 * no deterministic short vowels, so a Persian letter map would produce wrong
 * names ("Tehran" would become "thran"). Choose the Latin spelling first
 * (references/romanization-tables.md), then slug it here.
 *
 * Usage:
 *   node slug.mjs "Ali Reza"
 *   node slug.mjs --max-length 60 "Café, Tehran"
 *   echo "Ali Reza" | node slug.mjs
 *   node slug.mjs --self-test
 *
 * Output: JSON on stdout.
 * Exit codes: 0 ok, 1 self-test failed, 2 Persian/Arabic letters present,
 *             3 bad usage.
 */

const HELP = `Slug a Latin-script string.

Usage:
  node slug.mjs [options] [text]
  echo "text" | node slug.mjs [options]

Options:
  --separator -|_        default: -
  --max-length N         default: 80 (positive integer)
  --self-test            run known-answer vectors
  -h, --help             show this help

Persian/Arabic letters are rejected: romanize them first, then slug the Latin
result. Persian and Arabic-Indic digits are converted to Latin digits.`;

// Arabic/Persian letters only. Digit blocks U+0660–U+0669 and U+06F0–U+06F9
// are excluded; the slugifier converts them and should not reject them.
const PERSIAN_LETTERS = /[ؠ-ٟٮ-ۯۺ-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

function slugify(text, { separator = "-", maxLength = 80 } = {}) {
  if (PERSIAN_LETTERS.test(text)) {
    const error = new Error(
      "Persian/Arabic letters found: choose a romanization first, then slug the Latin result",
    );
    error.code = "PERSIAN_LETTERS";
    throw error;
  }

  let out = text.normalize("NFD").replace(/\p{M}/gu, "");
  out = out
    .replace(/[۰-۹]/g, (c) => String.fromCodePoint(0x30 + c.codePointAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String.fromCodePoint(0x30 + c.codePointAt(0) - 0x0660))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(new RegExp(`\\${separator}+`, "g"), separator)
    .replace(new RegExp(`^\\${separator}|\\${separator}$`, "g"), "");

  if (out.length > maxLength) {
    const full = out;
    out = full.slice(0, maxLength);
    const next = full[maxLength] ?? "";
    if (out.endsWith(separator)) {
      out = out.slice(0, -separator.length);
    } else if (next !== separator) {
      const last = out.lastIndexOf(separator);
      out = last > 0 ? out.slice(0, last) : out;
    }
  }

  return out;
}

function parseArgs(argv) {
  const opts = { separator: "-", maxLength: 80, selfTest: false, help: false };
  const text = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--self-test") opts.selfTest = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--separator") opts.separator = argv[++i];
    else if (arg === "--max-length") opts.maxLength = Number(argv[++i]);
    else if (arg.startsWith("--")) throw new Error(`unknown flag: ${arg}`);
    else text.push(arg);
  }

  if (!["-", "_"].includes(opts.separator))
    throw new Error(`invalid --separator: ${opts.separator}`);
  if (!Number.isInteger(opts.maxLength) || opts.maxLength < 1)
    throw new Error(`invalid --max-length: ${opts.maxLength}`);

  return { opts, text: text.join(" ") };
}

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

function selfTest() {
  const cases = [
    { name: "basic", input: "Hello, World!", expect: "hello-world" },
    { name: "spaces", input: "  Ali   Reza  ", expect: "ali-reza" },
    { name: "diacritics", input: "Café", expect: "cafe" },
    { name: "digits", input: "۱۲۳ Test", expect: "123-test" },
    { name: "underscore", input: "Ali Reza", opts: { separator: "_" }, expect: "ali_reza" },
    { name: "truncate mid-word", input: "abcdefgh ij", opts: { maxLength: 5 }, expect: "abcde" },
    {
      name: "truncate on word boundary",
      input: "abc-def-ghi",
      opts: { maxLength: 7 },
      expect: "abc-def",
    },
    {
      name: "truncate partial word drops it",
      input: "abc-def-ghi",
      opts: { maxLength: 6 },
      expect: "abc",
    },
  ];

  const results = cases.map((c) => {
    const output = slugify(c.input, c.opts ?? {});
    return { name: c.name, input: c.input, expect: c.expect, output, pass: output === c.expect };
  });

  let rejected = false;
  try {
    slugify("علی");
  } catch (error) {
    rejected = error.code === "PERSIAN_LETTERS";
  }
  results.push({
    name: "rejects Persian letters",
    input: "علی",
    expect: "PERSIAN_LETTERS error",
    output: rejected ? "PERSIAN_LETTERS error" : "accepted",
    pass: rejected,
  });

  return { pass: results.every((r) => r.pass), tests: results };
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(JSON.stringify({ error: error.message, hint: "run --help for usage" }));
    process.exit(3);
  }

  const { opts, text } = parsed;

  if (opts.help) {
    console.log(HELP);
    return;
  }

  if (opts.selfTest) {
    const result = selfTest();
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.pass ? 0 : 1);
  }

  let input = text;
  if (!input && !process.stdin.isTTY) input = await readStdin();

  if (!input.trim()) {
    console.error(
      JSON.stringify({
        error: "empty input",
        hint: "pass text as an argument or on stdin",
      }),
    );
    process.exit(3);
  }

  try {
    const slug = slugify(input, opts);
    console.log(
      JSON.stringify(
        {
          input,
          slug,
          separator: opts.separator,
          max_length: opts.maxLength,
          changed: slug !== input,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        error: error.message,
        hint: "romanize Persian first; see references/romanization-tables.md",
      }),
    );
    process.exit(2);
  }
}

main();
