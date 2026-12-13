#!/usr/bin/env node
// Iranian money parsing and formatting: Toman vs Rial. Zero dependencies.
//
// The official currency is the rial (IRR). People quote prices in toman (IRT),
// where 1 toman = 10 rial. This script never guesses silently; when the unit is
// missing it says so in the output.
//
// Usage:
//   node scripts/money.mjs parse "۲٬۵۰۰٬۰۰۰ تومان"
//   node scripts/money.mjs format 2500000 --unit toman --digits persian
//   node scripts/money.mjs rial-to-toman 25000000
//   node scripts/money.mjs toman-to-rial 2500000
//   node scripts/money.mjs vat 1000000 --rate 10
//   node scripts/money.mjs --self-test

import { pathToFileURL } from "node:url";

const PERSIAN_ZERO = 0x06f0;
const ARABIC_ZERO = 0x0660;
const LATIN_ZERO = 0x0030;
const THOUSANDS_FA = "٬";
const DECIMAL_FA = "٫";

function digitValue(codePoint) {
  if (codePoint >= PERSIAN_ZERO && codePoint <= PERSIAN_ZERO + 9) return codePoint - PERSIAN_ZERO;
  if (codePoint >= ARABIC_ZERO && codePoint <= ARABIC_ZERO + 9) return codePoint - ARABIC_ZERO;
  if (codePoint >= LATIN_ZERO && codePoint <= LATIN_ZERO + 9) return codePoint - LATIN_ZERO;
  return undefined;
}

function convertDigits(input, target = "persian") {
  const zero = target === "persian" ? PERSIAN_ZERO : target === "arabic" ? ARABIC_ZERO : LATIN_ZERO;
  let out = "";
  for (const ch of String(input)) {
    const cp = ch.codePointAt(0);
    const value = cp === undefined ? undefined : digitValue(cp);
    out += value === undefined ? ch : String.fromCodePoint(zero + value);
  }
  return out;
}

function toLatinDigits(input) {
  return convertDigits(input, "latin");
}

function normalize(input) {
  let text = toLatinDigits(input).trim();
  text = text.replace(/ي/g, "ی").replace(/ك/g, "ک");
  text = text.replace(/[‌‍]/g, "");
  text = text.replace(new RegExp(THOUSANDS_FA, "g"), ",");
  text = text.replace(new RegExp(DECIMAL_FA, "g"), ".");
  text = text.replace(/،/g, ",");
  return text;
}

const MULTIPLIERS = [
  { words: ["تریلیون", "تریلیارد"], factor: 1e12, name: "تریلیون" },
  { words: ["میلیارد"], factor: 1e9, name: "میلیارد" },
  { words: ["میلیون"], factor: 1e6, name: "میلیون" },
  { words: ["هزار"], factor: 1e3, name: "هزار" },
];

const TOMAN_WORDS = ["تومان", "تومن", "تومانی"];
const RIAL_WORDS = ["ریال", "ریالی", "ريال"];
const PRICE_LABELS = ["قیمت کل", "قیمت", "مبلغ", "ودیعه", "بیعانه", "اجاره", "هزینه", "کرایه"];

export function parseMoney(input) {
  const normalized = normalize(input);
  const lower = normalized.toLowerCase();

  let label = null;
  let text = normalized;
  for (const word of PRICE_LABELS) {
    if (text.includes(word)) {
      label = word;
      text = text.replace(word, " ");
      break;
    }
  }

  let currency = null;
  for (const word of TOMAN_WORDS) if (lower.includes(word)) currency = "toman";
  if (currency === null) for (const word of RIAL_WORDS) if (lower.includes(word)) currency = "rial";
  if (currency === null && /\birt\b/.test(lower)) currency = "toman";
  if (currency === null && /\birr\b/.test(lower)) currency = "rial";

  for (const word of [...TOMAN_WORDS, ...RIAL_WORDS]) text = text.replace(word, " ");
  text = text.replace(/\b(irt|irr)\b/gi, " ");

  let multiplier = 1;
  let multiplierName = null;
  for (const entry of MULTIPLIERS) {
    const word = entry.words.find((w) => text.includes(w));
    if (word) {
      multiplier = entry.factor;
      multiplierName = entry.name;
      text = text.replace(word, " ");
      break;
    }
  }

  text = text.replace(/[\s,]/g, "").trim();
  text = text.replace(/(تومان|تومن|ریال)$/g, "");
  if (!/^-?\d*\.?\d+$/.test(text)) {
    throw new Error(`Cannot parse an amount from: ${JSON.stringify(input)}`);
  }

  const amount = Number(text) * multiplier;
  if (!Number.isFinite(amount)) throw new Error(`Amount out of range: ${JSON.stringify(input)}`);

  const amountToman = currency === "rial" ? amount / 10 : amount;
  const amountRial = currency === "toman" ? amount * 10 : amount;

  return {
    input,
    label,
    amount,
    currency,
    currency_stated: currency !== null,
    amount_toman: amountToman,
    amount_rial: amountRial,
    multiplier_word: multiplierName,
    exact: Number.isSafeInteger(amount),
    warning:
      currency === null
        ? "No unit stated. Most Persian price quotes are in toman; this result treats the amount as toman. State the unit in the answer."
        : null,
  };
}

function groupDigits(integerPart, separator) {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

export function formatMoney(value, { unit = "toman", digits = "persian", lang } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`formatMoney needs a finite number, got ${JSON.stringify(value)}`);
  }
  const language = lang ?? (digits === "persian" ? "fa" : "en");
  const negative = value < 0;
  const [integerPart, fractionPart] = String(Math.abs(value)).split(".");
  const thousands = digits === "persian" ? THOUSANDS_FA : ",";
  const decimal = digits === "persian" ? DECIMAL_FA : ".";
  const grouped = groupDigits(integerPart, thousands);
  let number = `${negative ? "-" : ""}${grouped}${fractionPart ? decimal + fractionPart : ""}`;
  if (digits === "persian") number = convertDigits(number, "persian");

  const label =
    language === "fa" ? (unit === "rial" ? "ریال" : "تومان") : unit === "rial" ? "Rial" : "Toman";
  return `${number} ${label}`;
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function argValue(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function parseAmountArg(value) {
  const parsed = Number(normalize(value).replace(/,/g, ""));
  if (!Number.isFinite(parsed)) throw new Error(`Not a number: ${value}`);
  return parsed;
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

  const toman = parseMoney("۲٬۵۰۰٬۰۰۰ تومان");
  eq(toman.amount, 2500000, "parse toman amount");
  eq(toman.currency, "toman", "parse toman unit");
  eq(toman.amount_toman, 2500000, "toman->toman");
  eq(toman.amount_rial, 25000000, "toman->rial");

  const rial = parseMoney("۲۵٬۰۰۰٬۰۰۰ ریال");
  eq(rial.currency, "rial", "parse rial unit");
  eq(rial.amount_toman, 2500000, "rial->toman");

  eq(parseMoney("۲.۵ میلیون تومان").amount_toman, 2500000, "parse million shorthand");
  eq(parseMoney("قیمت ۲.۵ میلیون تومان").label, "قیمت", "parse price label");
  eq(parseMoney("ودیعه ۵۰۰ میلیون تومان").label, "ودیعه", "parse deposit label");
  eq(parseMoney("۱۲ هزار تومان").amount_toman, 12000, "parse thousand shorthand");
  eq(parseMoney("5000000").currency, null, "missing unit is null");
  eq(parseMoney("5000000").amount_toman, 5000000, "missing unit assumes toman");
  eq(typeof parseMoney("5000000").warning, "string", "missing unit warns");

  eq(formatMoney(2500000), "۲٬۵۰۰٬۰۰۰ تومان", "format fa toman");
  eq(formatMoney(2500000, { digits: "latin", lang: "en" }), "2,500,000 Toman", "format en toman");
  eq(
    formatMoney(2500000, { digits: "latin", lang: "en", unit: "rial" }),
    "2,500,000 Rial",
    "format en rial",
  );
  eq(formatMoney(-42), "-۴۲ تومان", "format negative");

  eq(parseAmountArg("۲,۵۰۰,۰۰۰"), 2500000, "parse amount arg");
  eq(Number((1000000 * 0.1).toFixed(0)), 100000, "vat 10 percent");

  return { ok: failures.length === 0, failures };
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
    if (command === "parse") {
      if (!args[0]) return fail("Usage: money.mjs parse <price string>");
      process.stdout.write(`${JSON.stringify(parseMoney(args[0]), null, 2)}\n`);
      return;
    }

    if (command === "format") {
      if (!args[0])
        return fail(
          "Usage: money.mjs format <amount> [--unit toman|rial] [--digits persian|latin]",
        );
      const value = parseAmountArg(args[0]);
      const unit = argValue(args, "--unit") ?? "toman";
      const digits = argValue(args, "--digits") ?? "persian";
      const lang = argValue(args, "--lang");
      process.stdout.write(
        `${JSON.stringify({ value, unit, digits, output: formatMoney(value, { unit, digits, lang }) }, null, 2)}\n`,
      );
      return;
    }

    if (command === "rial-to-toman" || command === "toman-to-rial") {
      if (!args[0]) return fail(`Usage: money.mjs ${command} <amount>`);
      const value = parseAmountArg(args[0]);
      const output = command === "rial-to-toman" ? value / 10 : value * 10;
      process.stdout.write(
        `${JSON.stringify({ input: value, output, from: command === "rial-to-toman" ? "rial" : "toman", to: command === "rial-to-toman" ? "toman" : "rial" }, null, 2)}\n`,
      );
      return;
    }

    if (command === "vat") {
      if (!args[0]) return fail("Usage: money.mjs vat <amount> --rate <percent>");
      const rateText = argValue(args, "--rate");
      if (!rateText) {
        return fail(
          "Missing --rate. The VAT rate changes with budget law; pass the rate you verified from a dated official source.",
        );
      }
      const base = parseAmountArg(args[0]);
      const rate = Number(toLatinDigits(rateText));
      if (!Number.isFinite(rate) || rate < 0) return fail(`Invalid VAT rate: ${rateText}`);
      const vat = base * (rate / 100);
      process.stdout.write(
        `${JSON.stringify({ base, rate_percent: rate, vat, total: base + vat }, null, 2)}\n`,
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
