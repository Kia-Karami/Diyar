#!/usr/bin/env node
// Persian number conversion, parsing, formatting, and collation. Zero dependencies.
//
// Usage:
//   node scripts/numbers.mjs convert "۱۲۳" --to latin
//   node scripts/numbers.mjs parse "۲.۵ میلیون"
//   node scripts/numbers.mjs format 1250000 --digits persian
//   node scripts/numbers.mjs sort "پ,ا,ب,آ"
//   node scripts/numbers.mjs --self-test

import { pathToFileURL } from "node:url";

const PERSIAN_ZERO = 0x06f0;
const ARABIC_ZERO = 0x0660;
const LATIN_ZERO = 0x0030;
const THOUSANDS_FA = "٬"; // ٬ ARABIC THOUSANDS SEPARATOR
const DECIMAL_FA = "٫"; // ٫ ARABIC DECIMAL SEPARATOR
const PERCENT_FA = "٪"; // ٪ ARABIC PERCENT SIGN

const ZERO_BY_TARGET = { persian: PERSIAN_ZERO, arabic: ARABIC_ZERO, latin: LATIN_ZERO };

function digitValue(codePoint) {
  if (codePoint >= PERSIAN_ZERO && codePoint <= PERSIAN_ZERO + 9) return codePoint - PERSIAN_ZERO;
  if (codePoint >= ARABIC_ZERO && codePoint <= ARABIC_ZERO + 9) return codePoint - ARABIC_ZERO;
  if (codePoint >= LATIN_ZERO && codePoint <= LATIN_ZERO + 9) return codePoint - LATIN_ZERO;
  return undefined;
}

export function convertDigits(input, target = "persian") {
  const zero = ZERO_BY_TARGET[target];
  if (zero === undefined) throw new Error(`Unknown digit target: ${target}`);
  let out = "";
  for (const ch of String(input)) {
    const cp = ch.codePointAt(0);
    const value = cp === undefined ? undefined : digitValue(cp);
    out += value === undefined ? ch : String.fromCodePoint(zero + value);
  }
  return out;
}

export function toLatinDigits(input) {
  return convertDigits(input, "latin");
}

function normalizeForParsing(input) {
  let text = toLatinDigits(input).trim();
  // Arabic yeh/kaf variants and diacritics are common in copied prices.
  text = text.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ً-ٟ|ٰ/g, "");
  text = text.replace(/[‌‍]/g, "");
  text = text.replace(new RegExp(THOUSANDS_FA, "g"), ",");
  text = text.replace(new RegExp(DECIMAL_FA, "g"), ".");
  text = text.replace(/،/g, ",");
  text = text.replace(/[٪%]/g, "%");
  return text;
}

const MULTIPLIERS = [
  { words: ["تریلیون", "تریلیارد"], factor: 1e12, name: "تریلیون" },
  { words: ["میلیارد"], factor: 1e9, name: "میلیارد" },
  { words: ["میلیون"], factor: 1e6, name: "میلیون" },
  { words: ["هزار"], factor: 1e3, name: "هزار" },
];

export function parseNumber(input) {
  const normalized = normalizeForParsing(input);
  const percent = normalized.includes("%");
  const cleaned = normalized.replace("%", "").trim();

  let multiplier = 1;
  let multiplierName = null;
  let text = cleaned;

  for (const entry of MULTIPLIERS) {
    const word = entry.words.find((w) => cleaned.includes(w));
    if (word) {
      multiplier = entry.factor;
      multiplierName = entry.name;
      text = cleaned.replace(word, "").trim();
      break;
    }
  }

  // Accept "1.2M"-style shorthand only when it is unambiguous and Latin.
  const latinMatch = text.match(/^(-?\d[\d,\s]*)(?:\.(\d+))?\s*([kKmMbB])$/);
  if (multiplierName === null && latinMatch) {
    const suffix = latinMatch[3].toLowerCase();
    multiplier = suffix === "k" ? 1e3 : suffix === "m" ? 1e6 : 1e9;
    multiplierName = suffix === "k" ? "thousand" : suffix === "m" ? "million" : "billion";
    text = `${latinMatch[1]}${latinMatch[2] ? `.${latinMatch[2]}` : ""}`;
  }

  text = text.replace(/[\s,]/g, "");
  if (!/^-?\d*\.?\d+$/.test(text)) {
    throw new Error(`Cannot parse a number from: ${JSON.stringify(input)}`);
  }

  const base = Number(text);
  const value = base * multiplier;
  if (!Number.isFinite(value)) throw new Error(`Number out of range: ${JSON.stringify(input)}`);

  return {
    input,
    value,
    percent,
    multiplier,
    multiplier_word: multiplierName,
    had_fraction: text.includes("."),
    exact: Number.isSafeInteger(value),
  };
}

function groupDigits(integerPart, separator) {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

export function formatNumber(value, { digits = "persian", grouping = true } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`formatNumber needs a finite number, got ${JSON.stringify(value)}`);
  }
  const negative = value < 0;
  const absolute = Math.abs(value);
  const text = String(absolute);
  const [integerPart, fractionPart] = text.split(".");

  const thousands = digits === "persian" ? THOUSANDS_FA : ",";
  const decimal = digits === "persian" ? DECIMAL_FA : ".";
  const grouped = grouping ? groupDigits(integerPart, thousands) : integerPart;
  const output = `${negative ? "-" : ""}${grouped}${fractionPart ? decimal + fractionPart : ""}`;
  return digits === "persian" ? convertDigits(output, "persian") : output;
}

const collator = new Intl.Collator("fa", { numeric: true });

export function sortPersian(items) {
  return [...items].sort(collator.compare);
}

function selfTest() {
  const failures = [];
  const eq = (actual, expected, label) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(
        `${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
      );
    }
  };

  eq(convertDigits("۱۲۳", "latin"), "123", "persian->latin");
  eq(convertDigits("١٢٣", "latin"), "123", "arabic->latin");
  eq(convertDigits("123", "persian"), "۱۲۳", "latin->persian");
  eq(convertDigits("123", "arabic"), "١٢٣", "latin->arabic");

  eq(parseNumber("۱٬۲۵۰٬۰۰۰").value, 1250000, "parse grouped persian");
  eq(parseNumber("2,500,000").value, 2500000, "parse grouped latin");
  eq(parseNumber("۲.۵ میلیون").value, 2500000, "parse million shorthand");
  eq(parseNumber("۱٫۵ میلیارد").value, 1500000000, "parse decimal separator + billion");
  eq(parseNumber("۱۲ هزار").value, 12000, "parse thousand shorthand");
  eq(parseNumber("-۴۲").value, -42, "parse negative");
  eq(parseNumber("۵۰٪").percent, true, "parse percent");
  eq(parseNumber("2.5M").value, 2500000, "parse latin shorthand");

  eq(formatNumber(1250000), "۱٬۲۵۰٬۰۰۰", "format persian grouped");
  eq(formatNumber(1234.5, { digits: "latin" }), "1,234.5", "format latin decimal");
  eq(formatNumber(-42), "-۴۲", "format negative");
  eq(formatNumber(1250000, { grouping: false }), "۱۲۵۰۰۰۰", "format without grouping");

  eq(sortPersian(["پ", "ا", "ب"]), ["ا", "ب", "پ"], "sort persian alphabet");
  eq(sortPersian(["۱۰", "۲", "۱"]), ["۱", "۲", "۱۰"], "sort numeric strings collator");

  let threw = false;
  try {
    parseNumber("abc");
  } catch {
    threw = true;
  }
  if (!threw) failures.push("parseNumber should reject non-numbers");

  return { ok: failures.length === 0, failures };
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function argValue(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function main(argv) {
  const [command, ...args] = argv;

  if (command === "--self-test" || command === "self-test") {
    const result = selfTest();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.ok) process.exitCode = 1;
    return;
  }

  try {
    if (command === "convert") {
      if (!args[0]) return fail("Usage: numbers.mjs convert <text> --to persian|arabic|latin");
      const target = argValue(args, "--to") ?? "persian";
      process.stdout.write(
        `${JSON.stringify({ input: args[0], output: convertDigits(args[0], target), target }, null, 2)}\n`,
      );
      return;
    }

    if (command === "parse") {
      if (!args[0]) return fail("Usage: numbers.mjs parse <text>");
      process.stdout.write(`${JSON.stringify(parseNumber(args[0]), null, 2)}\n`);
      return;
    }

    if (command === "format") {
      if (!args[0]) return fail("Usage: numbers.mjs format <number> [--digits persian|latin]");
      const value = Number(toLatinDigits(args[0]).replace(/[,٬]/g, "").replace(/٫/g, "."));
      if (!Number.isFinite(value)) return fail(`Not a number: ${args[0]}`);
      const digits = argValue(args, "--digits") ?? "persian";
      const grouping = !args.includes("--no-group");
      process.stdout.write(
        `${JSON.stringify({ value, output: formatNumber(value, { digits, grouping }), digits, grouping }, null, 2)}\n`,
      );
      return;
    }

    if (command === "sort") {
      if (!args[0]) return fail("Usage: numbers.mjs sort <comma-separated items>");
      const items = args[0]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      process.stdout.write(
        `${JSON.stringify({ input: items, sorted: sortPersian(items) }, null, 2)}\n`,
      );
      return;
    }

    fail("Unknown command. Run with --self-test or see the usage header.");
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) main(process.argv.slice(2));
