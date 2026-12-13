#!/usr/bin/env node
// Diyar skill helper: Iranian freelance quote breakdown.
//
// Usage:
//   node quote.mjs '{"amount":10000000,"platformFeePercent":10,"vatPercent":10,"taxReservePercent":0}'
//   node quote.mjs --from-net '{"net":9000000,"platformFeePercent":10,"vatPercent":10,"taxReservePercent":0}'
//   node quote.mjs --self-test
//
// amount            pre-tax project amount charged to the client, in Toman
// platformFeePercent percentage of amount kept by the platform (0-100)
// vatPercent        VAT added to the client total (0-100), not income
// taxReservePercent percentage of the post-fee amount set aside for income tax
//
// Output: JSON on stdout. Exit 2 = invalid input, 3 = invalid number.

const USAGE = `Usage:
  node quote.mjs '{"amount":10000000,"platformFeePercent":10,"vatPercent":10,"taxReservePercent":0}'
  node quote.mjs --from-net '{"net":9000000,"platformFeePercent":10,"vatPercent":10,"taxReservePercent":0}'
  node quote.mjs --self-test
`;

function fail(message, code = 2) {
  process.stderr.write(`quote: ${message}\n${USAGE}`);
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
  if (value > 100 && key.endsWith("Percent")) {
    fail(`field "${key}" must be <= 100`, 3);
  }
  return value;
}

function roundToman(value) {
  return Math.round(value);
}

function breakdown(input) {
  const amount = readNumber(input, "amount", { required: true });
  const platformFeePercent = readNumber(input, "platformFeePercent");
  const vatPercent = readNumber(input, "vatPercent");
  const taxReservePercent = readNumber(input, "taxReservePercent");

  const platformFee = (amount * platformFeePercent) / 100;
  const vat = (amount * vatPercent) / 100;
  const clientTotal = amount + vat;
  const netBeforeReserve = amount - platformFee;
  const taxReserve = (netBeforeReserve * taxReservePercent) / 100;
  const netToYou = netBeforeReserve - taxReserve;

  return {
    mode: "quote",
    currency: "Toman",
    input: {
      amount,
      platformFeePercent,
      vatPercent,
      taxReservePercent,
    },
    amount: roundToman(amount),
    platformFee: roundToman(platformFee),
    vat: roundToman(vat),
    clientTotal: roundToman(clientTotal),
    netBeforeReserve: roundToman(netBeforeReserve),
    taxReserve: roundToman(taxReserve),
    netToYou: roundToman(netToYou),
    note: "VAT is collected for the tax authority, not income. The tax reserve is a planning estimate, not a tax calculation.",
  };
}

function fromNet(input) {
  const net = readNumber(input, "net", { required: true });
  const platformFeePercent = readNumber(input, "platformFeePercent");
  const vatPercent = readNumber(input, "vatPercent");
  const taxReservePercent = readNumber(input, "taxReservePercent");

  const factor = (1 - platformFeePercent / 100) * (1 - taxReservePercent / 100);
  if (factor <= 0) {
    fail("platform fee and tax reserve leave no net to you", 3);
  }

  const result = breakdown({
    amount: net / factor,
    platformFeePercent,
    vatPercent,
    taxReservePercent,
  });
  return { ...result, mode: "from-net", targetNet: roundToman(net) };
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
  const a = breakdown({
    amount: 10_000_000,
    platformFeePercent: 10,
    vatPercent: 10,
    taxReservePercent: 0,
  });
  assertClose(a.platformFee, 1_000_000, "platformFee");
  assertClose(a.vat, 1_000_000, "vat");
  assertClose(a.clientTotal, 11_000_000, "clientTotal");
  assertClose(a.netToYou, 9_000_000, "netToYou");

  const b = fromNet({
    net: 9_000_000,
    platformFeePercent: 10,
    vatPercent: 10,
    taxReservePercent: 0,
  });
  assertClose(b.amount, 10_000_000, "fromNet.amount");
  assertClose(b.netToYou, 9_000_000, "fromNet.netToYou");

  const c = breakdown({ amount: 1_000_000 });
  assertClose(c.netToYou, 1_000_000, "no fee or tax");
  assertClose(c.vat, 0, "no vat");

  process.stdout.write(JSON.stringify({ selfTest: "ok", cases: 3 }, null, 2) + "\n");
}

const args = process.argv.slice(2);
if (args[0] === "--self-test") {
  selfTest();
} else {
  const mode = args[0] === "--from-net" ? "from-net" : "quote";
  const raw = mode === "from-net" ? args[1] : args[0];
  const input = parseInput(raw);
  const result = mode === "from-net" ? fromNet(input) : breakdown(input);
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}
