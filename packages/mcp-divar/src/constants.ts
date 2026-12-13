/**
 * Static data used by the Divar MCP server.
 *
 * Everything here was checked against api.divar.ir on 2026-12-13. Divar adds
 * categories and cities over time; these lists are intentionally small and
 * maintained by hand, and the tools say so in their output.
 */

export interface Category {
  /** Value accepted by the public search API. */
  value: string;
  /** Persian label as shown on divar.ir. */
  name: string;
  /** English label for MCP clients. */
  name_en: string;
  /** Site URL slugs that map to this category. */
  aliases?: string[];
}

export const CATEGORIES: Category[] = [
  { value: "real-estate", name: "املاک", name_en: "Real estate" },
  { value: "vehicles", name: "وسایل نقلیه", name_en: "Vehicles" },
  { value: "electronic-devices", name: "کالای دیجیتال", name_en: "Electronic devices" },
  { value: "mobile-phones", name: "موبایل", name_en: "Mobile phones" },
  { value: "home-kitchen", name: "خانه و آشپزخانه", name_en: "Home and kitchen" },
  { value: "services", name: "خدمات", name_en: "Services" },
  { value: "personal", name: "وسایل شخصی", name_en: "Personal goods", aliases: ["personal-goods"] },
  {
    value: "leisure-hobbies",
    name: "سرگرمی و فراغت",
    name_en: "Leisure and hobbies",
    aliases: ["entertainment"],
  },
  { value: "community", name: "اجتماعی", name_en: "Community", aliases: ["social-services"] },
  { value: "jobs", name: "استخدام و کاریابی", name_en: "Jobs" },
  { value: "animals", name: "حیوانات", name_en: "Animals", aliases: ["pets-animals"] },
  {
    value: "tools-materials-equipment",
    name: "تجهیزات و صنعتی",
    name_en: "Tools and industrial equipment",
  },
  { value: "tv-projector", name: "تلویزیون و پروژکتور", name_en: "TV and projectors" },
  { value: "chair-bench", name: "صندلی و نیمکت", name_en: "Chairs and benches" },
];

/** Common site URL slugs that are not the API category value. */
const EXTRA_ALIASES: Record<string, string> = {
  "buy-apartment": "apartment-sell",
  "rent-apartment": "apartment-rent",
  "buy-office": "office-sell",
  "rent-office": "office-rent",
  "buy-shop": "shop-sell",
  "rent-shop": "shop-rent",
  car: "vehicles",
};

export interface City {
  /** Numeric city id used by the search API. */
  id: string;
  name: string;
  /** Slug used in divar.ir/s/<slug> URLs. */
  slug: string;
}

/**
 * Cities with a verified id, Persian name and site slug. Verified live by
 * searching each city id and reading the city object of a real listing.
 */
export const CITIES: City[] = [
  { id: "1", name: "تهران", slug: "tehran" },
  { id: "2", name: "کرج", slug: "karaj" },
  { id: "3", name: "مشهد", slug: "mashhad" },
  { id: "4", name: "اصفهان", slug: "isfahan" },
  { id: "5", name: "تبریز", slug: "tabriz" },
  { id: "6", name: "شیراز", slug: "shiraz" },
  { id: "7", name: "اهواز", slug: "ahvaz" },
  { id: "8", name: "قم", slug: "qom" },
  { id: "9", name: "کرمانشاه", slug: "kermanshah" },
  { id: "10", name: "ارومیه", slug: "urmia" },
  { id: "11", name: "زاهدان", slug: "zahedan" },
  { id: "12", name: "رشت", slug: "rasht" },
  { id: "13", name: "کرمان", slug: "kerman" },
  { id: "14", name: "همدان", slug: "hamedan" },
  { id: "15", name: "اراک", slug: "arak" },
  { id: "16", name: "یزد", slug: "yazd" },
  { id: "17", name: "اردبیل", slug: "ardabil" },
  { id: "18", name: "بندرعباس", slug: "bandar-abbas" },
  { id: "19", name: "قزوین", slug: "qazvin" },
  { id: "20", name: "زنجان", slug: "zanjan" },
  { id: "21", name: "گرگان", slug: "gorgan" },
  { id: "22", name: "ساری", slug: "sari" },
];

/** Normalize Arabic/Persian characters enough for city-name matching. */
function normalizeCityKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[‌‏‎]/g, "")
    .replace(/\s+/g, " ");
}

export function resolveCity(input: string): City | undefined {
  const key = normalizeCityKey(input);
  return CITIES.find(
    (city) => city.id === key || city.slug === key || normalizeCityKey(city.name) === key,
  );
}

export function normalizeCategory(input: string): string {
  const key = input.trim().toLowerCase();
  if (key.length === 0) {
    return key;
  }
  const aliased = CATEGORIES.flatMap((category) =>
    (category.aliases ?? []).map((alias) => [alias, category.value] as const),
  ).find(([alias]) => alias === key)?.[1];
  return aliased ?? EXTRA_ALIASES[key] ?? key;
}
