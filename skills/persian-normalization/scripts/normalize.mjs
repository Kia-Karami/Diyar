#!/usr/bin/env node
/**
 * Persian text normalizer for search and matching.
 *
 * Usage:
 *   node normalize.mjs "متن"
 *   echo "متن" | node normalize.mjs --profile search --digits latin --zwnj remove
 *   node normalize.mjs --profile compare "سلام، دنیا!"
 *   node normalize.mjs --self-test
 *
 * Profiles:
 *   search  (default) unify letters, digits to Latin, remove ZWNJ and
 *           diacritics, normalize punctuation, lowercase, collapse spaces.
 *   compare search plus remove punctuation and symbols.
 *   display NFC and trim only. Never use a display profile on display text
 *           that you are about to show; it is here so callers can build a
 *           normalization pipeline with an explicit no-op mode.
 *
 * Output is JSON on stdout.
 * Exit codes: 0 ok, 1 self-test failed, 2 empty input, 3 bad usage.
 */

const HELP = `Persian normalizer (search/matching)

Usage:
  node normalize.mjs [options] [text]
  echo "text" | node normalize.mjs [options]

Options:
  --profile search|compare|display   default: search
  --digits latin|persian|keep        default: latin
  --zwnj remove|space|keep           default: remove
  --json                             accepted for compatibility; output is JSON
  --self-test                        run known-answer vectors
  -h, --help                         show this help

Notes:
  "display" ignores --digits and --zwnj and only applies NFC + trim.
  Never write normalized output back over display text. Keep a separate
  normalized copy for the index.`;

const LETTER_MAP = {
  ي: "ی", // ي -> ی
  ك: "ک", // ك -> ک
  ى: "ی", // ى -> ی
  ة: "ه", // ة -> ه
  أ: "ا", // أ -> ا
  إ: "ا", // إ -> ا
  آ: "ا", // آ -> ا
  ؤ: "و", // ؤ -> و
  ئ: "ی", // ئ -> ی
  ۀ: "ه", // ۀ -> ه
};

const DIACRITICS = /[ً-ٰٟۖ-ۭ]/g;
const INVISIBLE = /[​‍‎‏‪-‮⁦-⁩﻿]/g;
const TATWEEL = /ـ/g;
const ZWNJ = /‌/g;
const WHITESPACE = /\s+/g;
const PUNCT_TO_LATIN = /[،؛؟٪٫٬«»…]/g;
const PUNCT_MAP = {
  "،": ",",
  "؛": ";",
  "؟": "?",
  "٪": "%",
  "٫": ".",
  "٬": ",",
  "«": '"',
  "»": '"',
  "…": "...",
};

const PROFILES = new Set(["search", "compare", "display"]);
const DIGITS = new Set(["latin", "persian", "keep"]);
const ZWNJ_MODES = new Set(["remove", "space", "keep"]);

function mapDigits(text, target) {
  if (target === "keep") return text;
  const out = [];
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if (target === "latin") {
      if (code >= 0x06f0 && code <= 0x06f9) out.push(String.fromCodePoint(0x30 + code - 0x06f0));
      else if (code >= 0x0660 && code <= 0x0669)
        out.push(String.fromCodePoint(0x30 + code - 0x0660));
      else out.push(ch);
    } else {
      if (code >= 0x30 && code <= 0x39) out.push(String.fromCodePoint(0x06f0 + code - 0x30));
      else if (code >= 0x0660 && code <= 0x0669)
        out.push(String.fromCodePoint(0x06f0 + code - 0x0660));
      else out.push(ch);
    }
  }
  return out.join("");
}

function unifyLetters(text) {
  let out = "";
  for (const ch of text) out += LETTER_MAP[ch] ?? ch;
  return out;
}

function normalize(text, opts) {
  const steps = [];
  let out = text.normalize("NFC");
  steps.push("nfc");

  if (opts.profile === "display") {
    return { output: out.trim(), steps };
  }

  out = out.replace(INVISIBLE, "");
  steps.push("remove-invisible");

  if (opts.zwnj === "remove") {
    out = out.replace(ZWNJ, "");
    steps.push("zwnj-remove");
  } else if (opts.zwnj === "space") {
    out = out.replace(ZWNJ, " ");
    steps.push("zwnj-space");
  } else {
    steps.push("zwnj-keep");
  }

  out = out.replace(TATWEEL, "").replace(DIACRITICS, "");
  steps.push("remove-diacritics");

  out = unifyLetters(out);
  steps.push("unify-letters");

  out = mapDigits(out, opts.digits);
  steps.push(`digits-${opts.digits}`);

  out = out.replace(PUNCT_TO_LATIN, (c) => PUNCT_MAP[c]);
  steps.push("punctuation-normalize");

  if (opts.profile === "compare") {
    out = out.replace(/[\p{P}\p{S}]/gu, " ");
    steps.push("strip-punctuation");
  }

  out = out.toLowerCase();
  steps.push("lowercase");

  out = out.replace(WHITESPACE, " ").trim();
  steps.push("collapse-whitespace");

  return { output: out, steps };
}

function parseArgs(argv) {
  const opts = {
    profile: "search",
    digits: "latin",
    zwnj: "remove",
    selfTest: false,
    help: false,
  };
  const text = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--self-test") opts.selfTest = true;
    else if (arg === "--json") continue;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--profile") opts.profile = argv[++i];
    else if (arg === "--digits") opts.digits = argv[++i];
    else if (arg === "--zwnj") opts.zwnj = argv[++i];
    else if (arg.startsWith("--")) throw new Error(`unknown flag: ${arg}`);
    else text.push(arg);
  }

  if (!PROFILES.has(opts.profile)) throw new Error(`invalid --profile: ${opts.profile}`);
  if (!DIGITS.has(opts.digits)) throw new Error(`invalid --digits: ${opts.digits}`);
  if (!ZWNJ_MODES.has(opts.zwnj)) throw new Error(`invalid --zwnj: ${opts.zwnj}`);

  if (opts.profile === "display") {
    opts.digits = "keep";
    opts.zwnj = "keep";
  }

  return { opts, text: text.join(" ") };
}

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data;
}

function selfTest() {
  const cases = [
    { name: "arabic letter forms", input: "علي كتاب", expect: "علی کتاب" },
    { name: "zwnj removal", input: "می‌روم", expect: "میروم" },
    { name: "plural and zwnj", input: "كتاب‌ها", expect: "کتابها" },
    { name: "digits to latin", input: "۱۲۳٬۴۵۶", expect: "123,456" },
    { name: "diacritics", input: "مُحَمَّد", expect: "محمد" },
    {
      name: "compare strips punctuation",
      input: "سلام، دنیا!",
      expect: "سلام دنیا",
      opts: { profile: "compare", digits: "latin", zwnj: "remove" },
    },
    {
      name: "display is a no-op apart from trim",
      input: "  می‌روم  ",
      expect: "می‌روم",
      opts: { profile: "display", digits: "keep", zwnj: "keep" },
    },
  ];

  const results = cases.map((c) => {
    const opts = c.opts ?? {
      profile: "search",
      digits: "latin",
      zwnj: "remove",
    };
    const { output } = normalize(c.input, opts);
    return { name: c.name, input: c.input, expect: c.expect, output, pass: output === c.expect };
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
  if (!input && !process.stdin.isTTY) {
    input = await readStdin();
  }

  if (!input.trim()) {
    console.error(
      JSON.stringify({
        error: "empty input",
        hint: "pass text as an argument or on stdin",
      }),
    );
    process.exit(2);
  }

  const { output, steps } = normalize(input, opts);
  console.log(
    JSON.stringify(
      {
        profile: opts.profile,
        settings: { digits: opts.digits, zwnj: opts.zwnj },
        input,
        output,
        changed: output !== input,
        steps,
      },
      null,
      2,
    ),
  );
}

main();
