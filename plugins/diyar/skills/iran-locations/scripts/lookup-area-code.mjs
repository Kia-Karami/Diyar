#!/usr/bin/env node
/**
 * Look up an Iranian province by landline area code, name, transliteration,
 * capital, or abbreviation.
 *
 * Usage:
 *   node lookup-area-code.mjs --code 021
 *   node lookup-area-code.mjs --province تهران
 *   node lookup-area-code.mjs --capital Karaj
 *   node lookup-area-code.mjs --list
 *   node lookup-area-code.mjs --self-test
 *
 * Output is JSON. Exit 0 when found, 2 when not found, 1 on a usage or
 * self-test failure.
 */

/** The 31 provinces with their province-level landline area codes. */
const PROVINCES = [
  {
    code: "021",
    province: "Tehran",
    fa: "تهران",
    translit: "Tehran",
    capital: "Tehran",
    capital_fa: "تهران",
    abbrev: "TE",
  },
  {
    code: "026",
    province: "Alborz",
    fa: "البرز",
    translit: "Alborz",
    capital: "Karaj",
    capital_fa: "کرج",
    abbrev: "AL",
  },
  {
    code: "031",
    province: "Isfahan",
    fa: "اصفهان",
    translit: "Isfahan",
    capital: "Isfahan",
    capital_fa: "اصفهان",
    abbrev: "IS",
  },
  {
    code: "034",
    province: "Kerman",
    fa: "کرمان",
    translit: "Kerman",
    capital: "Kerman",
    capital_fa: "کرمان",
    abbrev: "KN",
  },
  {
    code: "035",
    province: "Yazd",
    fa: "یزد",
    translit: "Yazd",
    capital: "Yazd",
    capital_fa: "یزد",
    abbrev: "YA",
  },
  {
    code: "038",
    province: "Chaharmahal and Bakhtiari",
    fa: "چهارمحال و بختیاری",
    translit: "Chaharmahal va Bakhtiari",
    capital: "Shahr-e Kord",
    capital_fa: "شهرکرد",
    abbrev: "CB",
  },
  {
    code: "041",
    province: "East Azerbaijan",
    fa: "آذربایجان شرقی",
    translit: "Azarbaijan-e Sharqi",
    capital: "Tabriz",
    capital_fa: "تبریز",
    abbrev: "EA",
  },
  {
    code: "044",
    province: "West Azerbaijan",
    fa: "آذربایجان غربی",
    translit: "Azarbaijan-e Gharbi",
    capital: "Urmia",
    capital_fa: "ارومیه",
    abbrev: "WA",
  },
  {
    code: "045",
    province: "Ardabil",
    fa: "اردبیل",
    translit: "Ardabil",
    capital: "Ardabil",
    capital_fa: "اردبیل",
    abbrev: "AR",
  },
  {
    code: "051",
    province: "Razavi Khorasan",
    fa: "خراسان رضوی",
    translit: "Khorasan-e Razavi",
    capital: "Mashhad",
    capital_fa: "مشهد",
    abbrev: "RK",
  },
  {
    code: "054",
    province: "Sistan and Baluchestan",
    fa: "سیستان و بلوچستان",
    translit: "Sistan va Baluchestan",
    capital: "Zahedan",
    capital_fa: "زاهدان",
    abbrev: "SB",
  },
  {
    code: "056",
    province: "South Khorasan",
    fa: "خراسان جنوبی",
    translit: "Khorasan-e Jonubi",
    capital: "Birjand",
    capital_fa: "بیرجند",
    abbrev: "SK",
  },
  {
    code: "058",
    province: "North Khorasan",
    fa: "خراسان شمالی",
    translit: "Khorasan-e Shomali",
    capital: "Bojnord",
    capital_fa: "بجنورد",
    abbrev: "NK",
  },
  {
    code: "061",
    province: "Khuzestan",
    fa: "خوزستان",
    translit: "Khuzestan",
    capital: "Ahvaz",
    capital_fa: "اهواز",
    abbrev: "KH",
  },
  {
    code: "066",
    province: "Lorestan",
    fa: "لرستان",
    translit: "Lorestan",
    capital: "Khorramabad",
    capital_fa: "خرم‌آباد",
    abbrev: "LO",
  },
  {
    code: "071",
    province: "Fars",
    fa: "فارس",
    translit: "Fars",
    capital: "Shiraz",
    capital_fa: "شیراز",
    abbrev: "FA",
  },
  {
    code: "074",
    province: "Kohgiluyeh and Boyer-Ahmad",
    fa: "کهگیلویه و بویراحمد",
    translit: "Kohgiluyeh va Boyer-Ahmad",
    capital: "Yasuj",
    capital_fa: "یاسوج",
    abbrev: "KB",
  },
  {
    code: "076",
    province: "Hormozgan",
    fa: "هرمزگان",
    translit: "Hormozgan",
    capital: "Bandar Abbas",
    capital_fa: "بندرعباس",
    abbrev: "HO",
  },
  {
    code: "077",
    province: "Bushehr",
    fa: "بوشهر",
    translit: "Bushehr",
    capital: "Bushehr",
    capital_fa: "بوشهر",
    abbrev: "BU",
  },
  {
    code: "081",
    province: "Hamadan",
    fa: "همدان",
    translit: "Hamadan",
    capital: "Hamadan",
    capital_fa: "همدان",
    abbrev: "HA",
  },
  {
    code: "083",
    province: "Kermanshah",
    fa: "کرمانشاه",
    translit: "Kermanshah",
    capital: "Kermanshah",
    capital_fa: "کرمانشاه",
    abbrev: "KE",
  },
  {
    code: "084",
    province: "Ilam",
    fa: "ایلام",
    translit: "Ilam",
    capital: "Ilam",
    capital_fa: "ایلام",
    abbrev: "IL",
  },
  {
    code: "086",
    province: "Markazi",
    fa: "مرکزی",
    translit: "Markazi",
    capital: "Arak",
    capital_fa: "اراک",
    abbrev: "MA",
  },
  {
    code: "087",
    province: "Kurdistan",
    fa: "کردستان",
    translit: "Kordestan",
    capital: "Sanandaj",
    capital_fa: "سنندج",
    abbrev: "KU",
  },
  {
    code: "011",
    province: "Mazandaran",
    fa: "مازندران",
    translit: "Mazandaran",
    capital: "Sari",
    capital_fa: "ساری",
    abbrev: "MN",
  },
  {
    code: "013",
    province: "Gilan",
    fa: "گیلان",
    translit: "Gilan",
    capital: "Rasht",
    capital_fa: "رشت",
    abbrev: "GN",
  },
  {
    code: "017",
    province: "Golestan",
    fa: "گلستان",
    translit: "Golestan",
    capital: "Gorgan",
    capital_fa: "گرگان",
    abbrev: "GO",
  },
  {
    code: "023",
    province: "Semnan",
    fa: "سمنان",
    translit: "Semnan",
    capital: "Semnan",
    capital_fa: "سمنان",
    abbrev: "SE",
  },
  {
    code: "024",
    province: "Zanjan",
    fa: "زنجان",
    translit: "Zanjan",
    capital: "Zanjan",
    capital_fa: "زنجان",
    abbrev: "ZA",
  },
  {
    code: "025",
    province: "Qom",
    fa: "قم",
    translit: "Qom",
    capital: "Qom",
    capital_fa: "قم",
    abbrev: "QM",
  },
  {
    code: "028",
    province: "Qazvin",
    fa: "قزوین",
    translit: "Qazvin",
    capital: "Qazvin",
    capital_fa: "قزوین",
    abbrev: "QA",
  },
];

PROVINCES.sort((a, b) => a.code.localeCompare(b.code));

function normalize(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/‌/g, "")
    .replace(/\s+/g, " ");
}

function normalizeCode(value) {
  const digits = normalize(value).replace(/\D/g, "");
  if (digits.length === 2) return `0${digits}`;
  if (digits.length === 3 && digits.startsWith("0")) return digits;
  return digits;
}

function find(query) {
  const code = normalizeCode(query.code ?? "");
  const text = normalize(query.value ?? "");

  if (code.length === 3) {
    const byCode = PROVINCES.find((entry) => entry.code === code);
    if (byCode) return byCode;
  }

  if (!text) return null;
  return (
    PROVINCES.find((entry) => {
      const fields = [
        entry.province,
        entry.fa,
        entry.translit,
        entry.capital,
        entry.capital_fa,
        entry.abbrev,
        entry.code,
      ];
      return fields.some((field) => normalize(field) === text);
    }) ?? null
  );
}

function selfTest() {
  const cases = [
    [{ code: "021" }, "Tehran"],
    [{ code: "21" }, "Tehran"],
    [{ value: "تهران" }, "Tehran"],
    [{ value: "isfahan" }, "Isfahan"],
    [{ value: "Karaj" }, "Alborz"],
    [{ value: "مشهد" }, "Razavi Khorasan"],
  ];

  let failed = 0;
  for (const [query, expected] of cases) {
    const result = find(query);
    if (result?.province !== expected) {
      failed += 1;
      console.error(
        `FAIL ${JSON.stringify(query)}: got ${result?.province ?? "null"} (expected ${expected})`,
      );
    }
  }

  if (PROVINCES.length !== 31) {
    failed += 1;
    console.error(`FAIL province table length: ${PROVINCES.length} (expected 31)`);
  }

  if (find({ value: "Atlantis" }) !== null) {
    failed += 1;
    console.error("FAIL unknown province should return null");
  }

  console.log(
    JSON.stringify({ passed: cases.length + 2 - failed, failed, total: cases.length + 2 }),
  );
  process.exit(failed === 0 ? 0 : 1);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) {
    selfTest();
    return;
  }

  if (args.includes("--list")) {
    console.log(JSON.stringify(PROVINCES, null, 2));
    return;
  }

  const flagIndex = args.findIndex((arg) =>
    ["--code", "--province", "--capital", "--abbrev"].includes(arg),
  );

  let query;
  if (flagIndex >= 0) {
    const flag = args[flagIndex];
    const value = args[flagIndex + 1];
    if (!value) {
      console.error(`Usage: node lookup-area-code.mjs ${flag} <value>`);
      process.exit(1);
    }
    query = flag === "--code" ? { code: value } : { value };
  } else if (args.length > 0) {
    query = { value: args.join(" ") };
  } else {
    console.error(
      "Usage: node lookup-area-code.mjs --code 021 | --province تهران | --capital Karaj | --list | --self-test",
    );
    process.exit(1);
  }

  const result = find(query);
  if (!result) {
    console.log(
      JSON.stringify(
        {
          found: false,
          query: query.value ?? query.code,
          hint: "Use --list to see the 31 provinces.",
        },
        null,
        2,
      ),
    );
    process.exit(2);
  }

  console.log(JSON.stringify({ found: true, ...result }, null, 2));
}

main();
