import { AlibabaError } from "./errors.js";

export interface CityAlias {
  /** Three-letter city code used by the flight and train APIs. */
  code: string;
  fa: string;
  en: string;
}

/**
 * Common Iranian cities. The APIs identify flights and trains by a three-letter
 * city code; this list lets callers use a Persian or English city name instead.
 * Any other three-letter code is passed through untouched.
 */
export const CITIES: CityAlias[] = [
  { code: "THR", fa: "تهران", en: "Tehran" },
  { code: "MHD", fa: "مشهد", en: "Mashhad" },
  { code: "IFN", fa: "اصفهان", en: "Isfahan" },
  { code: "SYZ", fa: "شیراز", en: "Shiraz" },
  { code: "TBZ", fa: "تبریز", en: "Tabriz" },
  { code: "AWZ", fa: "اهواز", en: "Ahvaz" },
  { code: "KIH", fa: "کیش", en: "Kish" },
  { code: "GSM", fa: "قشم", en: "Qeshm" },
  { code: "BND", fa: "بندرعباس", en: "Bandar Abbas" },
  { code: "RAS", fa: "رشت", en: "Rasht" },
  { code: "SRY", fa: "ساری", en: "Sari" },
  { code: "GBT", fa: "گرگان", en: "Gorgan" },
  { code: "KER", fa: "کرمان", en: "Kerman" },
  { code: "KSH", fa: "کرمانشاه", en: "Kermanshah" },
  { code: "URM", fa: "ارومیه", en: "Urmia" },
  { code: "ADU", fa: "اردبیل", en: "Ardabil" },
  { code: "ZAH", fa: "زاهدان", en: "Zahedan" },
  { code: "BJB", fa: "بیرجند", en: "Birjand" },
  { code: "NSH", fa: "نوشهر", en: "Noshahr" },
  { code: "RZR", fa: "رامسر", en: "Ramsar" },
  { code: "LRR", fa: "لار", en: "Lar" },
  { code: "CQD", fa: "چابهار", en: "Chabahar" },
  { code: "ACZ", fa: "زابل", en: "Zabol" },
  { code: "TCX", fa: "طبس", en: "Tabas" },
  { code: "SDG", fa: "سنندج", en: "Sanandaj" },
  { code: "ILM", fa: "ایلام", en: "Ilam" },
  { code: "YAS", fa: "یاسوج", en: "Yasuj" },
  { code: "HDM", fa: "همدان", en: "Hamadan" },
  { code: "PFQ", fa: "پارس‌آباد", en: "Parsabad" },
  { code: "JYR", fa: "جیرفت", en: "Jiroft" },
  { code: "KHY", fa: "خوی", en: "Khoy" },
  { code: "LFM", fa: "لامرد", en: "Lamerd" },
];

function normalizeName(value: string): string {
  return value
    .trim()
    .replace(/[‌\s_-]+/g, "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .toLowerCase();
}

export function findCityAlias(input: string): CityAlias | undefined {
  const key = normalizeName(input);
  return CITIES.find(
    (city) =>
      normalizeName(city.fa) === key ||
      normalizeName(city.en) === key ||
      city.code.toLowerCase() === key,
  );
}

/**
 * Resolve a city name or three-letter code to the code the flight and train
 * APIs expect. Unknown values are rejected with an actionable message.
 */
export function normalizeCityCode(input: string): string {
  const trimmed = input.trim();
  if (/^[A-Za-z]{3}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const alias = findCityAlias(trimmed);
  if (alias !== undefined) {
    return alias.code;
  }
  throw new AlibabaError(
    `Unknown city "${input}". Use a three-letter city code such as THR (Tehran) or MHD (Mashhad), or a supported Persian or English city name.`,
  );
}

/**
 * Keyword to send to Alibaba's hotel suggestion endpoint. Persian works best;
 * known English names are mapped to Persian, everything else is passed through.
 */
export function hotelSearchKeyword(input: string): string {
  return findCityAlias(input)?.fa ?? input.trim();
}
