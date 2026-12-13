#!/usr/bin/env node
// Diyar skill helper: سنوات and عیدی estimates.
//
// Usage:
//   node entitlements.mjs '{"lastMonthlyWage":10000000,"serviceDays":365}'
//   node entitlements.mjs --self-test
//
// Inputs (Toman):
//   lastMonthlyWage  the worker's last monthly wage
//   serviceDays      days of service used for the calculation
//
// Outputs:
//   severance        one month's wage per year of service
//   eidi.minimum     two months' wage per year, pro-rated
//   eidi.maximum     three months' wage per year, pro-rated
//
// Assumptions: 365-day year; one month's wage per year for سنوات; عیدی is
// 2-3 months for the current service year, pro-rated and capped at the current
// year. Excludes unused leave, notice pay, and other settlement items.
// Exit 2 = invalid input, 3 = invalid number.

const USAGE = `Usage:
  node entitlements.mjs '{"lastMonthlyWage":10000000,"serviceDays":365}'
  node entitlements.mjs --self-test
`;

function fail(message, code = 2) {
  process.stderr.write(`entitlements: ${message}\n${USAGE}`);
  process.exit(code);
}

function readNumber(obj, key, { required = false } = {}) {
  const value = obj[key];
  if (value === undefined) {
    if (required) fail(`missing required field "${key}"`);
    return 0;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(`field "${key}" must be a finite number`, 3);
  }
  if (value < 0) fail(`field "${key}" must be >= 0`, 3);
  return value;
}

function round(value) {
  return Math.round(value);
}

function calculate(input) {
  const lastMonthlyWage = readNumber(input, "lastMonthlyWage", {
    required: true,
  });
  const serviceDays = readNumber(input, "serviceDays", { required: true });

  if (lastMonthlyWage <= 0) {
    fail('field "lastMonthlyWage" must be > 0', 3);
  }

  const years = serviceDays / 365;
  const currentYearFraction = Math.min(serviceDays, 365) / 365;
  const severance = lastMonthlyWage * years;
  const eidiMinimum = lastMonthlyWage * 2 * currentYearFraction;
  const eidiMaximum = lastMonthlyWage * 3 * currentYearFraction;

  return {
    currency: "Toman",
    input: { lastMonthlyWage, serviceDays },
    years: Number(years.toFixed(4)),
    severance: round(severance),
    eidi: {
      minimum: round(eidiMinimum),
      maximum: round(eidiMaximum),
    },
    assumptions: [
      "365-day year",
      "severance is one month of last wage per year of service",
      "eidi is 2-3 months of wage for the current service year, pro-rated",
      "unused leave, notice pay, and other settlement items are excluded",
    ],
    note: "Planning estimate only. Verify the current Labor Law and Supreme Labor Council decision before paying a final settlement.",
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
  const fullYear = calculate({
    lastMonthlyWage: 10_000_000,
    serviceDays: 365,
  });
  assertClose(fullYear.severance, 10_000_000, "full year severance");
  assertClose(fullYear.eidi.minimum, 20_000_000, "full year eidi min");
  assertClose(fullYear.eidi.maximum, 30_000_000, "full year eidi max");

  const halfYear = calculate({
    lastMonthlyWage: 10_000_000,
    serviceDays: 182.5,
  });
  assertClose(halfYear.severance, 5_000_000, "half year severance");
  assertClose(halfYear.eidi.minimum, 10_000_000, "half year eidi min");
  assertClose(halfYear.eidi.maximum, 15_000_000, "half year eidi max");

  const twoYears = calculate({
    lastMonthlyWage: 10_000_000,
    serviceDays: 730,
  });
  assertClose(twoYears.severance, 20_000_000, "two year severance");
  assertClose(twoYears.eidi.minimum, 20_000_000, "eidi capped at current year");

  const none = calculate({ lastMonthlyWage: 10_000_000, serviceDays: 0 });
  assertClose(none.severance, 0, "zero days severance");
  assertClose(none.eidi.minimum, 0, "zero days eidi");

  process.stdout.write(JSON.stringify({ selfTest: "ok", cases: 4 }, null, 2) + "\n");
}

const args = process.argv.slice(2);
if (args[0] === "--self-test") {
  selfTest();
} else {
  const input = parseInput(args[0]);
  const result = calculate(input);
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}
