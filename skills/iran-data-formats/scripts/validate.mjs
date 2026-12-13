#!/usr/bin/env node
// Iranian identifier validation: national ID, legal-entity ID, postal code,
// IBAN/Sheba, bank card, mobile number, vehicle plate. Zero dependencies.
//
// These checks validate format and checksum. A valid checksum does not prove
// that an identifier exists or belongs to anyone.
//
// Usage:
//   node scripts/validate.mjs national-id 0499370899
//   node scripts/validate.mjs legal-id 10101010109
//   node scripts/validate.mjs postal-code 1234567890
//   node scripts/validate.mjs iban IR820540102680020817909002
//   node scripts/validate.mjs card 6037991234567893
//   node scripts/validate.mjs mobile +989123456789
//   node scripts/validate.mjs plate "۱۲ ب ۳۴۵ ۶۷"
//   node scripts/validate.mjs --self-test

import { pathToFileURL } from "node:url";

const PERSIAN_ZERO = 0x06f0;
const ARABIC_ZERO = 0x0660;
const LATIN_ZERO = 0x0030;

function digitValue(codePoint) {
  if (codePoint >= PERSIAN_ZERO && codePoint <= PERSIAN_ZERO + 9) return codePoint - PERSIAN_ZERO;
  if (codePoint >= ARABIC_ZERO && codePoint <= ARABIC_ZERO + 9) return codePoint - ARABIC_ZERO;
  if (codePoint >= LATIN_ZERO && codePoint <= LATIN_ZERO + 9) return codePoint - LATIN_ZERO;
  return undefined;
}

function toLatinDigits(input) {
  let out = "";
  for (const ch of String(input)) {
    const cp = ch.codePointAt(0);
    const value = cp === undefined ? undefined : digitValue(cp);
    out += value === undefined ? ch : String(value);
  }
  return out;
}

function ok(kind, normalized, details = {}) {
  return { kind, valid: true, normalized, reason: null, ...details };
}

function bad(kind, normalized, reason, details = {}) {
  return { kind, valid: false, normalized, reason, ...details };
}

export function validateNationalId(input) {
  const digits = toLatinDigits(input).replace(/[\s-]/g, "");
  if (!/^\d{10}$/.test(digits)) {
    return bad("national-id", digits, "National ID must be exactly 10 digits.");
  }
  if (/^(\d)\1{9}$/.test(digits)) {
    return bad("national-id", digits, "All ten digits are identical.");
  }
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(digits[i]) * (10 - i);
  const remainder = sum % 11;
  const expected = remainder < 2 ? remainder : 11 - remainder;
  const check = Number(digits[9]);
  if (check !== expected) {
    return bad("national-id", digits, `Check digit is ${check}; expected ${expected}.`, {
      expected_check_digit: expected,
    });
  }
  return ok("national-id", digits, { check_digit: check });
}

// Legal-entity national ID (شناسه ملی اشخاص حقوقی), 11 digits. The checksum
// convention is widely implemented, but entity-type rules are set by the
// official registry; confirm against the registry for legal work.
export function validateLegalId(input) {
  const digits = toLatinDigits(input).replace(/[\s-]/g, "");
  if (!/^\d{11}$/.test(digits)) {
    return bad("legal-id", digits, "Legal-entity ID must be exactly 11 digits.");
  }
  if (/^(\d)\1{10}$/.test(digits)) {
    return bad("legal-id", digits, "All eleven digits are identical.");
  }
  let sum = 0;
  for (let i = 0; i < 10; i += 1) sum += Number(digits[i]) * (11 - i);
  const remainder = sum % 11;
  const expected = remainder < 2 ? remainder : 11 - remainder;
  const check = Number(digits[10]);
  if (check !== expected) {
    return bad("legal-id", digits, `Check digit is ${check}; expected ${expected}.`, {
      expected_check_digit: expected,
    });
  }
  return ok("legal-id", digits, { check_digit: check });
}

// Iranian postal codes are 10 digits. There is no public checksum; the first
// digits identify the routing area and the rest the delivery point.
export function validatePostalCode(input) {
  const digits = toLatinDigits(input).replace(/[\s-]/g, "");
  if (!/^\d{10}$/.test(digits)) {
    return bad("postal-code", digits, "Postal code must be exactly 10 digits.");
  }
  return ok("postal-code", digits);
}

function ibanRemainder(text) {
  let remainder = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      remainder = (remainder * 100 + (code - 55)) % 97;
    } else {
      throw new Error(`Unexpected IBAN character: ${ch}`);
    }
  }
  return remainder;
}

export function validateIban(input) {
  const clean = toLatinDigits(input).replace(/[\s-]/g, "").toUpperCase();
  if (!/^IR\d{24}$/.test(clean)) {
    return bad(
      "iban",
      clean,
      "Iranian IBAN must be IR followed by exactly 24 digits (26 characters total).",
    );
  }
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  const remainder = ibanRemainder(rearranged);
  if (remainder !== 1) {
    return bad("iban", clean, `IBAN checksum failed (mod 97 = ${remainder}, expected 1).`);
  }
  const formatted = clean.match(/.{1,4}/g).join(" ");
  return ok("iban", clean, { formatted });
}

export function validateCard(input) {
  const digits = toLatinDigits(input).replace(/[\s-]/g, "");
  if (!/^\d{16}$/.test(digits)) {
    return bad("card", digits, "Iranian bank card numbers are 16 digits.");
  }
  if (/^(\d)\1{15}$/.test(digits)) {
    return bad("card", digits, "All sixteen digits are identical.");
  }
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let value = Number(digits[i]);
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  if (sum % 10 !== 0) return bad("card", digits, "Luhn checksum failed.");
  return ok("card", digits);
}

export function validateMobile(input) {
  let clean = toLatinDigits(input).replace(/[\s()-]/g, "");
  if (clean.startsWith("00")) clean = `+${clean.slice(2)}`;

  let national;
  if (clean.startsWith("+98")) national = `0${clean.slice(3)}`;
  else if (clean.startsWith("0098")) national = `0${clean.slice(4)}`;
  else if (clean.startsWith("98") && clean.length === 12) national = `0${clean.slice(2)}`;
  else if (/^9\d{9}$/.test(clean)) national = `0${clean}`;
  else if (/^09\d{9}$/.test(clean)) national = clean;
  else {
    return bad(
      "mobile",
      clean,
      "Expected 09xxxxxxxxx, 9xxxxxxxxx, +989xxxxxxxxx, or 00989xxxxxxxxx.",
    );
  }

  if (!/^09\d{9}$/.test(national)) {
    return bad("mobile", clean, "Iranian mobile numbers are 11 digits starting with 09.");
  }
  return ok("mobile", national, { e164: `+98${national.slice(1)}` });
}

const PLATE_LETTERS = "بجدسصطقلمنوهی";

export function validatePlate(input) {
  const latinDigits = toLatinDigits(input).trim();
  const match = latinDigits.match(/^(\d{2})\s*([؀-ۿ])\s*(\d{3})\s*(\d{2})$/);
  if (!match) {
    return bad(
      "plate",
      latinDigits,
      "Expected the Iranian format NN L NNN NN (for example ۱۲ ب ۳۴۵ ۶۷).",
    );
  }
  if (!PLATE_LETTERS.includes(match[2])) {
    return bad(
      "plate",
      latinDigits,
      `Plate letter ${match[2]} is not in the public series (${PLATE_LETTERS.split("").join(" ")}).`,
    );
  }
  const normalized = `${match[1]} ${match[2]} ${match[3]} ${match[4]}`;
  return ok("plate", normalized, {
    parts: {
      two_digits: match[1],
      letter: match[2],
      three_digits: match[3],
      province_code: match[4],
    },
  });
}

function selfTest() {
  const failures = [];
  const expect = (result, valid, label) => {
    if (result.valid !== valid) {
      failures.push(`${label}: expected valid=${valid}, got ${JSON.stringify(result)}`);
    }
  };

  expect(validateNationalId("0499370899"), true, "national id 0499370899");
  expect(validateNationalId("0013542419"), true, "national id 0013542419");
  expect(validateNationalId("۰۴۹۹۳۷۰۸۹۹"), true, "national id persian digits");
  expect(validateNationalId("0499370898"), false, "national id bad check");
  expect(validateNationalId("1111111111"), false, "national id all same");
  expect(validateNationalId("123456789"), false, "national id too short");

  expect(validateLegalId("10101010109"), true, "legal id generated valid");
  expect(validateLegalId("10101010108"), false, "legal id bad check");
  expect(validateLegalId("1010101010"), false, "legal id too short");

  expect(validatePostalCode("1234567890"), true, "postal code 10 digits");
  expect(validatePostalCode("123456789"), false, "postal code 9 digits");
  expect(validatePostalCode("۱۲۳۴۵۶۷۸۹۰"), true, "postal code persian digits");

  expect(validateIban("IR820540102680020817909002"), true, "known Iranian IBAN");
  expect(validateIban("IR82 0540 1026 8002 0817 9090 02"), true, "IBAN with spaces");
  expect(validateIban("IR820540102680020817909003"), false, "IBAN bad check");
  expect(validateIban("IR82054010268002081790900"), false, "IBAN too short");

  expect(validateCard("6037991234567893"), true, "card Luhn valid");
  expect(validateCard("4532015112830366"), true, "classic Luhn vector");
  expect(validateCard("6037991234567890"), false, "card Luhn invalid");
  expect(validateCard("603799123456789"), false, "card 15 digits");

  expect(validateMobile("09123456789"), true, "mobile national");
  expect(validateMobile("+989123456789"), true, "mobile e164");
  expect(validateMobile("00989123456789"), true, "mobile 0098");
  expect(validateMobile("9123456789"), true, "mobile missing zero");
  expect(validateMobile("۰۹۱۲۳۴۵۶۷۸۹"), true, "mobile persian digits");
  expect(validateMobile("0912345678"), false, "mobile too short");
  expect(validateMobile("08123456789"), false, "mobile wrong prefix");

  expect(validatePlate("۱۲ ب ۳۴۵ ۶۷"), true, "plate persian digits");
  expect(validatePlate("12 ب 345 67"), true, "plate latin digits");
  expect(validatePlate("۱۲ ژ ۳۴۵ ۶۷"), false, "plate invalid letter");
  expect(validatePlate("۱۲ ب ۳۴ ۶۷"), false, "plate wrong digit count");

  const mobile = validateMobile("09123456789");
  if (mobile.e164 !== "+989123456789") failures.push("mobile e164 conversion");

  const iban = validateIban("IR820540102680020817909002");
  if (iban.formatted !== "IR82 0540 1026 8002 0817 9090 02") {
    failures.push(`IBAN formatting: ${iban.formatted}`);
  }

  return { ok: failures.length === 0, failures };
}

const KINDS = {
  "national-id": validateNationalId,
  "legal-id": validateLegalId,
  "postal-code": validatePostalCode,
  iban: validateIban,
  sheba: validateIban,
  card: validateCard,
  mobile: validateMobile,
  plate: validatePlate,
};

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

function main(argv) {
  const [command, value] = argv;

  if (command === "--self-test" || command === "self-test") {
    const result = selfTest();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (!command || !(command in KINDS)) {
    return fail(`Usage: validate.mjs <${Object.keys(KINDS).join("|")}> <value> | --self-test`);
  }
  if (!value) return fail(`Usage: validate.mjs ${command} <value>`);

  try {
    process.stdout.write(`${JSON.stringify(KINDS[command](value), null, 2)}\n`);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

const isEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) main(process.argv.slice(2));
