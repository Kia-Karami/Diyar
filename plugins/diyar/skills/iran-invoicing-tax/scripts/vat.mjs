#!/usr/bin/env node
// Diyar skill helper: add or split Iranian VAT.
//
// Usage:
//   node vat.mjs add '{"net":1000000,"rate":10}'
//   node vat.mjs split '{"gross":1100000,"rate":10}'
//   node vat.mjs --self-test
//
// rate is a percentage (0-100). Amounts are in Toman. Output is JSON on
// stdout, rounded to the nearest Toman. Exit 2 = invalid input, 3 = invalid
// number.

const USAGE = `Usage:
  node vat.mjs add '{"net":1000000,"rate":10}'
  node vat.mjs split '{"gross":1100000,"rate":10}'
  node vat.mjs --self-test
`;

function fail(message, code = 2) {
  process.stderr.write(`vat: ${message}\n${USAGE}`);
  process.exit(code);
}

function readNumber(obj, key, { required = false, fallback = 0 } = {}) {
  const value = obj[key];
  if (value === undefined) {
    if (required) fail(`missing required field "${key}"`);
    return fallback;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(`field "${key}" must be a finite number`, 3);
  }
  if (value < 0) fail(`field "${key}" must be >= 0`, 3);
  return value;
}

function readRate(obj) {
  const rate = readNumber(obj, "rate", { required: true });
  if (rate > 100) fail('field "rate" must be <= 100', 3);
  return rate;
}

function round(value) {
  return Math.round(value);
}

function add(input) {
  const net = readNumber(input, "net", { required: true });
  const rate = readRate(input);
  const vat = (net * rate) / 100;
  return {
    mode: "add",
    currency: "Toman",
    net: round(net),
    rate,
    vat: round(vat),
    gross: round(net + vat),
  };
}

function split(input) {
  const gross = readNumber(input, "gross", { required: true });
  const rate = readRate(input);
  const divisor = 1 + rate / 100;
  const net = gross / divisor;
  const vat = gross - net;
  return {
    mode: "split",
    currency: "Toman",
    gross: round(gross),
    rate,
    net: round(net),
    vat: round(vat),
  };
}

function parseInput(raw) {
  if (!raw) fail("missing JSON input");
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    fail("input is not valid JSON");
  }
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    fail("input must be a JSON object");
  }
  return input;
}

function assertClose(actual, expected, label) {
  if (Math.abs(actual - expected) > 0.5) {
    process.stderr.write(`self-test failed: ${label}: got ${actual}, expected ${expected}\n`);
    process.exit(1);
  }
}

function selfTest() {
  const added = add({ net: 1_000_000, rate: 10 });
  assertClose(added.vat, 100_000, "add.vat");
  assertClose(added.gross, 1_100_000, "add.gross");

  const splitResult = split({ gross: 1_100_000, rate: 10 });
  assertClose(splitResult.net, 1_000_000, "split.net");
  assertClose(splitResult.vat, 100_000, "split.vat");

  const zero = add({ net: 1_000_000, rate: 0 });
  assertClose(zero.gross, 1_000_000, "zero rate");

  process.stdout.write(JSON.stringify({ selfTest: "ok", cases: 3 }, null, 2) + "\n");
}

const args = process.argv.slice(2);
if (args[0] === "--self-test") {
  selfTest();
} else {
  const command = args[0];
  if (command !== "add" && command !== "split") {
    fail(`unknown command "${command ?? ""}"`);
  }
  const input = parseInput(args[1]);
  const result = command === "add" ? add(input) : split(input);
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}
