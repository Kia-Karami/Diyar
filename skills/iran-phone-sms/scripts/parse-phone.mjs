#!/usr/bin/env node
/**
 * Normalize and classify Iranian phone numbers.
 *
 * Usage:
 *   node parse-phone.mjs 09123456789
 *   node parse-phone.mjs "۰۹۱۲ ۳۴۵ ۶۷۸۹" "+98 21 8888 7777"
 *   printf '09123456789\n02188887777\n' | node parse-phone.mjs
 *   node parse-phone.mjs --self-test
 *
 * Output: pretty-printed JSON. Exit 0 when every input is valid, 2 when any
 * input is invalid, 1 on a usage or self-test failure.
 */

import { readFileSync } from "node:fs";

/** Province-level landline area codes after the هم‌کدسازی plan. */
const AREA_CODES = {
  "011": "Mazandaran",
  "013": "Gilan",
  "017": "Golestan",
  "021": "Tehran",
  "023": "Semnan",
  "024": "Zanjan",
  "025": "Qom",
  "026": "Alborz",
  "028": "Qazvin",
  "031": "Isfahan",
  "034": "Kerman",
  "035": "Yazd",
  "038": "Chaharmahal and Bakhtiari",
  "041": "East Azerbaijan",
  "044": "West Azerbaijan",
  "045": "Ardabil",
  "051": "Razavi Khorasan",
  "054": "Sistan and Baluchestan",
  "056": "South Khorasan",
  "058": "North Khorasan",
  "061": "Khuzestan",
  "066": "Lorestan",
  "071": "Fars",
  "074": "Kohgiluyeh and Boyer-Ahmad",
  "076": "Hormozgan",
  "077": "Bushehr",
  "081": "Hamadan",
  "083": "Kermanshah",
  "084": "Ilam",
  "086": "Markazi",
  "087": "Kurdistan",
};

const OPERATORS = [
  {
    name: "MCI",
    fa: "همراه اول",
    prefixes: [
      "0910",
      "0911",
      "0912",
      "0913",
      "0914",
      "0915",
      "0916",
      "0917",
      "0918",
      "0919",
      "0990",
      "0991",
      "0992",
      "0993",
      "0994",
      "0996",
    ],
    note: "0994 is also reported for the Anarestan child SIM; operator attribution there is ambiguous.",
  },
  {
    name: "Irancell",
    fa: "ایرانسل",
    prefixes: [
      "0900",
      "0901",
      "0902",
      "0903",
      "0904",
      "0905",
      "0930",
      "0933",
      "0935",
      "0936",
      "0937",
      "0938",
      "0939",
      "0941",
    ],
    note: "0941 is TD-LTE.",
  },
  { name: "RighTel", fa: "رایتل", prefixes: ["0920", "0921", "0922", "0923"], note: null },
  { name: "Taliya", fa: "تالیا", prefixes: ["0932"], note: "MVNO on the MCI network." },
  {
    name: "Espadan",
    fa: "اسپادان",
    prefixes: ["0931"],
    note: "Isfahan regional operator; now roams on MCI.",
  },
  { name: "TeleKish", fa: "تله‌کیش", prefixes: ["0934"], note: "Kish Island." },
  { name: "MobinNet", fa: "مبین‌نت", prefixes: ["0955"], note: "TD-LTE data." },
  { name: "HiWeb", fa: "های‌وب", prefixes: ["0995"], note: "Data and rural service." },
  {
    name: "MVNO",
    fa: "اپراتور مجازی",
    prefixes: ["0998", "0999"],
    note: "The four-digit prefix identifies the MVNO, not the host network.",
  },
];

/** Historical region associations. They no longer prove where the owner lives. */
const PREFIX_NOTES = {
  "0910": "National MCI range.",
  "0911": "Originally Mazandaran; also used in Golestan and Gilan.",
  "0912": "Originally Tehran; also used in Semnan, Zanjan, Qom, Saveh, Alborz, and Qazvin.",
  "0913": "Originally Isfahan; also used in Yazd, Kerman, and Chaharmahal and Bakhtiari.",
  "0914": "Originally East Azerbaijan; also used in West Azerbaijan and Ardabil.",
  "0915":
    "Originally Razavi Khorasan; also used in North and South Khorasan and Sistan and Baluchestan.",
  "0916": "Originally Khuzestan; also used in Lorestan and Fars.",
  "0917": "Originally Fars; also used in Bushehr, Kohgiluyeh and Boyer-Ahmad, and Hormozgan.",
  "0918": "Originally Hamadan; also used in Kurdistan, Ilam, Kermanshah, and Markazi.",
  "0919": "National prepaid MCI range.",
  "0990": "National MCI range.",
  "0991": "National MCI range.",
  "0992": "National MCI range.",
  "0993": "National MCI range.",
  "0994": "National MCI range; also reported for Anarestan.",
  "0996": "National MCI range.",
};

function normalize(raw) {
  return String(raw)
    .trim()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\s  \-–—.()‌]/g, "");
}

function isDomesticLandline(digits) {
  return /^[2-8]\d{9}$/.test(digits) && Boolean(AREA_CODES[`0${digits.slice(0, 2)}`]);
}

function mobileResult(raw, national, assumptions) {
  const prefix = national.slice(0, 4);
  const operator = OPERATORS.find((entry) => entry.prefixes.includes(prefix)) ?? null;
  return {
    input: String(raw),
    valid: true,
    kind: "mobile",
    national,
    e164: `+98${national.slice(1)}`,
    subscriber: national.slice(1),
    operator: operator?.name ?? "Unknown",
    operator_fa: operator?.fa ?? null,
    operator_note:
      operator?.note ?? "Prefix not in the maintained list; it may be new or reassigned.",
    prefix_note: PREFIX_NOTES[prefix] ?? null,
    area_code: null,
    province: null,
    assumptions,
  };
}

function landlineResult(raw, national, assumptions) {
  const areaCode = national.slice(0, 3);
  return {
    input: String(raw),
    valid: true,
    kind: "landline",
    national,
    e164: `+98${national.slice(1)}`,
    subscriber: national.slice(3),
    operator: null,
    operator_fa: null,
    operator_note: null,
    prefix_note: null,
    area_code: areaCode,
    province: AREA_CODES[areaCode],
    assumptions,
  };
}

function invalid(raw, reason) {
  return { input: String(raw), valid: false, kind: "invalid", reason };
}

function classify(raw) {
  const cleaned = normalize(raw);
  if (!cleaned) {
    return invalid(raw, "Empty input after removing spaces and punctuation.");
  }

  let digits = cleaned;
  const assumptions = [];
  let international = false;

  if (digits.startsWith("+98")) {
    digits = digits.slice(3);
    international = true;
    assumptions.push("Stripped the +98 country code.");
  } else if (digits.startsWith("0098")) {
    digits = digits.slice(4);
    international = true;
    assumptions.push("Stripped the 0098 country code.");
  } else if (digits.startsWith("98") && digits.length === 12) {
    const rest = digits.slice(2);
    if (/^9\d{9}$/.test(rest) || isDomesticLandline(rest)) {
      digits = rest;
      international = true;
      assumptions.push("Treated leading 98 as the country code.");
    }
  }

  if (international && digits.startsWith("0")) {
    digits = digits.replace(/^0/, "");
    assumptions.push("Removed the trunk 0 after the country code.");
  }

  if (!/^\d+$/.test(digits)) {
    return invalid(raw, "Contains characters that are not digits after normalization.");
  }

  if (/^9\d{9}$/.test(digits)) {
    return mobileResult(raw, `0${digits}`, assumptions);
  }

  if (digits.length === 10 && isDomesticLandline(digits)) {
    assumptions.push("Added the missing trunk 0.");
    return landlineResult(raw, `0${digits}`, assumptions);
  }

  if (digits.length === 11 && digits.startsWith("0")) {
    if (/^09\d{9}$/.test(digits)) {
      return mobileResult(raw, digits, assumptions);
    }
    const areaCode = digits.slice(0, 3);
    if (AREA_CODES[areaCode]) {
      return landlineResult(raw, digits, assumptions);
    }
    return invalid(
      raw,
      `Unknown landline area code "${areaCode}". Use a province code from references/area-codes.md.`,
    );
  }

  if (digits.length <= 7) {
    if (AREA_CODES[digits.slice(0, 3)]) {
      return invalid(
        raw,
        "Too short for a landline number. A full landline is 11 digits: 0 + 2-digit area code + 8-digit local number.",
      );
    }
    return {
      input: String(raw),
      valid: true,
      kind: "short",
      national: digits,
      e164: null,
      subscriber: null,
      operator: null,
      operator_fa: null,
      operator_note: null,
      prefix_note: null,
      area_code: null,
      province: null,
      assumptions,
      note: "Short service code; no operator or area-code attribution.",
    };
  }

  if (digits.length === 8) {
    return invalid(
      raw,
      "An 8-digit local landline needs its province area code. Use 0 + area code + 8 digits (11 total).",
    );
  }

  if (digits.length === 10 && digits.startsWith("0")) {
    return invalid(
      raw,
      "A number starting with the trunk 0 must be 11 digits: 09… for mobile, or 0 + area code + 8 digits for landline.",
    );
  }

  return invalid(
    raw,
    `Unrecognized length (${digits.length} digits). Expected 11 for mobile or landline, or 3–7 for a service code.`,
  );
}

function pick(result) {
  return {
    valid: result.valid,
    kind: result.kind,
    national: result.national ?? null,
    e164: result.e164 ?? null,
    operator: result.operator ?? null,
    area_code: result.area_code ?? null,
    province: result.province ?? null,
  };
}

function selfTest() {
  const cases = [
    [
      "۰۹۱۲ ۳۴۵ ۶۷۸۹",
      {
        valid: true,
        kind: "mobile",
        national: "09123456789",
        e164: "+989123456789",
        operator: "MCI",
        area_code: null,
        province: null,
      },
    ],
    [
      "+98 912 345 6789",
      {
        valid: true,
        kind: "mobile",
        national: "09123456789",
        e164: "+989123456789",
        operator: "MCI",
        area_code: null,
        province: null,
      },
    ],
    [
      "0098-21-88887777",
      {
        valid: true,
        kind: "landline",
        national: "02188887777",
        e164: "+982188887777",
        operator: null,
        area_code: "021",
        province: "Tehran",
      },
    ],
    [
      "9123456789",
      {
        valid: true,
        kind: "mobile",
        national: "09123456789",
        e164: "+989123456789",
        operator: "MCI",
        area_code: null,
        province: null,
      },
    ],
    [
      "02188887777",
      {
        valid: true,
        kind: "landline",
        national: "02188887777",
        e164: "+982188887777",
        operator: null,
        area_code: "021",
        province: "Tehran",
      },
    ],
    [
      "110",
      {
        valid: true,
        kind: "short",
        national: "110",
        e164: null,
        operator: null,
        area_code: null,
        province: null,
      },
    ],
    [
      "09999999999",
      {
        valid: true,
        kind: "mobile",
        national: "09999999999",
        e164: "+989999999999",
        operator: "MVNO",
        area_code: null,
        province: null,
      },
    ],
    ["12345678", { valid: false, kind: "invalid", national: null, e164: null, operator: null }],
    ["021123", { valid: false, kind: "invalid", national: null, e164: null, operator: null }],
    ["00123456789", { valid: false, kind: "invalid", national: null, e164: null, operator: null }],
  ];

  let failed = 0;
  for (const [input, expected] of cases) {
    const actual = pick(classify(input));
    const mismatch = Object.keys(expected).filter(
      (key) => String(actual[key]) !== String(expected[key]),
    );
    if (mismatch.length > 0) {
      failed += 1;
      console.error(
        `FAIL ${JSON.stringify(input)}: ${mismatch.map((key) => `${key}=${actual[key]} (expected ${expected[key]})`).join(", ")}`,
      );
    }
  }

  console.log(JSON.stringify({ passed: cases.length - failed, failed, total: cases.length }));
  process.exit(failed === 0 ? 0 : 1);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) {
    selfTest();
    return;
  }

  let inputs = args;
  if (inputs.length === 0) {
    inputs = readFileSync(0, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  if (inputs.length === 0) {
    console.error("Usage: node parse-phone.mjs <number...> | --self-test");
    process.exit(1);
  }

  const results = inputs.map(classify);
  console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
  process.exit(results.every((result) => result.valid) ? 0 : 2);
}

main();
