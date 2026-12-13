/**
 * Static data used by the Sheypoor MCP server.
 *
 * The category list was read from the public
 * `https://www.sheypoor.com/api/v10.0.0/categories/compact` endpoint on
 * 2026-12-13. The city list was verified on the same day by fetching
 * `https://www.sheypoor.com/s/<slug>` and by calling the public search API
 * for each slug. Sheypoor adds and renames categories and cities over time;
 * these lists are intentionally small, maintained by hand, and the tools say
 * so in their output.
 */

export interface Category {
  /** Numeric category id used by the public API. */
  id: string;
  /** Slug accepted in `/search/<city>/<category>` paths. */
  slug: string;
  /** Persian label as shown on sheypoor.com. */
  name: string;
  /** English label for MCP clients. */
  name_en: string;
}

export const CATEGORIES: Category[] = [
  { id: "43626", slug: "vehicles", name: "وسایل نقلیه", name_en: "Vehicles" },
  { id: "43603", slug: "real-estate", name: "املاک", name_en: "Real estate" },
  { id: "43618", slug: "jobs", name: "استخدام", name_en: "Jobs" },
  { id: "43633", slug: "services", name: "خدمات و کسب و کار", name_en: "Services and business" },
  { id: "43608", slug: "home", name: "لوازم خانگی", name_en: "Home appliances" },
  {
    id: "43619",
    slug: "sports-games-hobbies",
    name: "ورزش فرهنگ فراغت",
    name_en: "Sports, culture and hobbies",
  },
  {
    id: "43596",
    slug: "electronics",
    name: "لوازم الکترونیکی",
    name_en: "Electronics",
  },
  {
    id: "43631",
    slug: "industrial-commercial",
    name: "صنعتی، اداری و تجاری",
    name_en: "Industrial, office and commercial",
  },
  {
    id: "44096",
    slug: "mobile-tablet-accessories",
    name: "موبایل، تبلت و لوازم",
    name_en: "Mobile, tablet and accessories",
  },
  { id: "43612", slug: "personal-stuff", name: "لوازم شخصی", name_en: "Personal items" },
  { id: "53015", slug: "social", name: "اجتماعی", name_en: "Social" },
];

export interface City {
  /** Slug used in sheypoor.com/s/<city> pages and the search API. */
  slug: string;
  /** Persian city name. */
  name: string;
  /**
   * Numeric Sheypoor city id, read from the public
   * `https://www.sheypoor.com/api/web/locations` endpoint on 2026-12-13.
   * Used only by the experimental real posting adapter; read-only tool output
   * does not include it.
   */
  id?: string;
  /** Additional accepted spellings. */
  aliases?: string[];
}

/**
 * Common Sheypoor cities with a verified slug. Every slug below returned HTTP
 * 200 from the public search API on 2026-12-13 with at least one listing.
 */
export const CITIES: City[] = [
  { slug: "tehran", name: "تهران" },
  { slug: "mashhad", name: "مشهد" },
  { slug: "isfahan", name: "اصفهان" },
  { slug: "shiraz", name: "شیراز" },
  { slug: "tabriz", name: "تبریز" },
  { slug: "karaj", name: "کرج" },
  { slug: "ahvaz", name: "اهواز" },
  { slug: "qom", name: "قم" },
  { slug: "kermanshah", name: "کرمانشاه" },
  { slug: "rasht", name: "رشت" },
  { slug: "urmia", name: "ارومیه" },
  { slug: "zahedan", name: "زاهدان" },
  { slug: "hamedan", name: "همدان" },
  { slug: "kerman", name: "کرمان" },
  { slug: "yazd", name: "یزد" },
  { slug: "ardabil", name: "اردبیل" },
  { slug: "bandar-abbas", name: "بندرعباس", aliases: ["بندر عباس"] },
  { slug: "arak", name: "اراک" },
  { slug: "eslamshahr", name: "اسلامشهر", aliases: ["اسلام شهر"] },
  { slug: "zanjan", name: "زنجان" },
  { slug: "sanandaj", name: "سنندج" },
  { slug: "qazvin", name: "قزوین" },
  { slug: "gorgan", name: "گرگان" },
  { slug: "sari", name: "ساری" },
  { slug: "babol", name: "بابل" },
  { slug: "amol", name: "آمل" },
  { slug: "neyshabur", name: "نیشابور" },
  { slug: "dezful", name: "دزفول" },
  { slug: "khomeyni-shahr", name: "خمینی شهر", aliases: ["خمینیشهر"] },
  { slug: "shahin-shahr", name: "شاهین شهر", aliases: ["شاهینشهر"] },
  { slug: "qods", name: "قدس" },
  { slug: "varamin", name: "ورامین" },
  { slug: "pakdasht", name: "پاکدشت" },
  { slug: "andimeshk", name: "اندیمشک" },
  { slug: "abadan", name: "آبادان" },
  { slug: "borujerd", name: "بروجرد" },
  { slug: "maragheh", name: "مراغه" },
  { slug: "sabzevar", name: "سبزوار" },
  { slug: "semnan", name: "سمنان" },
  { slug: "shahrud", name: "شاهرود" },
  { slug: "gonbad-kavus", name: "گنبدکاووس", aliases: ["گنبد کاووس"] },
  { slug: "lahijan", name: "لاهیجان" },
];

/**
 * Numeric city ids read from the public
 * `https://www.sheypoor.com/api/web/locations` endpoint on 2026-12-13.
 * Used only by the experimental real posting adapter. The read-only tools and
 * `sheypoor_list_cities` output are unchanged.
 */
const CITY_IDS: Record<string, string> = {
  tehran: "301",
  mashhad: "444",
  isfahan: "127",
  shiraz: "647",
  tabriz: "12",
  karaj: "229",
  ahvaz: "476",
  qom: "712",
  kermanshah: "820",
  rasht: "920",
  urmia: "62",
  zahedan: "577",
  hamedan: "1087",
  kerman: "781",
  yazd: "1111",
  ardabil: "100",
  "bandar-abbas": "1035",
  arak: "999",
  eslamshahr: "291",
  zanjan: "536",
  sanandaj: "730",
  qazvin: "703",
  gorgan: "864",
  sari: "972",
  babol: "952",
  amol: "951",
  neyshabur: "450",
  dezful: "496",
  "khomeyni-shahr": "153",
  "shahin-shahr": "176",
  qods: "320",
  varamin: "331",
  pakdasht: "298",
  andimeshk: "475",
  abadan: "478",
  borujerd: "876",
  maragheh: "46",
  sabzevar: "412",
  semnan: "554",
  shahrud: "555",
  "gonbad-kavus": "866",
  lahijan: "936",
};

export function resolveCityId(city: City): string | undefined {
  return city.id !== undefined && city.id.length > 0 ? city.id : CITY_IDS[city.slug];
}

/**
 * Normalize Persian/Arabic characters and separators so that "Bandar Abbas",
 * "bandar-abbas" and "بندر عباس" all match the same city.
 */
function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[‌‎‏]/g, "")
    .replace(/[\s\-_]+/g, "")
    .replace(/[.()]/g, "");
}

export function resolveCity(input: string): City | undefined {
  const key = normalizeKey(input);
  if (key.length === 0) {
    return undefined;
  }
  return CITIES.find(
    (city) =>
      normalizeKey(city.slug) === key ||
      normalizeKey(city.name) === key ||
      (city.aliases ?? []).some((alias) => normalizeKey(alias) === key),
  );
}

/**
 * Map a top-level category name or English label to its slug. Unknown values
 * are passed through as slugs so subcategories such as
 * `houses-apartments-for-sale` work without a maintained list of every
 * subcategory.
 */
export function normalizeCategory(input: string): string {
  const key = input.trim().toLowerCase();
  if (key.length === 0) {
    return key;
  }
  const category = CATEGORIES.find(
    (item) =>
      item.slug === key ||
      item.name_en.toLowerCase() === key ||
      item.name.toLowerCase() === key ||
      normalizeKey(item.name) === normalizeKey(key),
  );
  return category?.slug ?? key;
}
