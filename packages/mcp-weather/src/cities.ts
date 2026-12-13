/**
 * Maintained list of common Iranian cities with city-centre coordinates.
 *
 * Coordinates are approximate city centres (four decimal places) and are good
 * enough for the weather models behind Open-Meteo. Add a city by appending one
 * entry; both English and Persian names are accepted, plus the aliases below.
 */

export interface City {
  id: string;
  name: string;
  name_fa: string;
  latitude: number;
  longitude: number;
  aliases: readonly string[];
}

export const CITIES: readonly City[] = [
  {
    id: "tehran",
    name: "Tehran",
    name_fa: "تهران",
    latitude: 35.6892,
    longitude: 51.389,
    aliases: ["طهران"],
  },
  {
    id: "mashhad",
    name: "Mashhad",
    name_fa: "مشهد",
    latitude: 36.2605,
    longitude: 59.6168,
    aliases: ["mashad", "meshed", "مشهد مقدس"],
  },
  {
    id: "isfahan",
    name: "Isfahan",
    name_fa: "اصفهان",
    latitude: 32.6546,
    longitude: 51.668,
    aliases: ["esfahan", "isfahan", "اصفهان"],
  },
  {
    id: "karaj",
    name: "Karaj",
    name_fa: "کرج",
    latitude: 35.84,
    longitude: 50.9391,
    aliases: [],
  },
  {
    id: "shiraz",
    name: "Shiraz",
    name_fa: "شیراز",
    latitude: 29.5918,
    longitude: 52.5837,
    aliases: [],
  },
  {
    id: "tabriz",
    name: "Tabriz",
    name_fa: "تبریز",
    latitude: 38.0962,
    longitude: 46.2738,
    aliases: [],
  },
  {
    id: "qom",
    name: "Qom",
    name_fa: "قم",
    latitude: 34.6416,
    longitude: 50.8746,
    aliases: ["ghom", "kom"],
  },
  {
    id: "ahvaz",
    name: "Ahvaz",
    name_fa: "اهواز",
    latitude: 31.3183,
    longitude: 48.6706,
    aliases: ["ahwaz"],
  },
  {
    id: "kermanshah",
    name: "Kermanshah",
    name_fa: "کرمانشاه",
    latitude: 34.3142,
    longitude: 47.065,
    aliases: ["bakhtaran"],
  },
  {
    id: "urmia",
    name: "Urmia",
    name_fa: "ارومیه",
    latitude: 37.5527,
    longitude: 45.076,
    aliases: ["orumiyeh", "urmiyeh", "رضائیه"],
  },
  {
    id: "rasht",
    name: "Rasht",
    name_fa: "رشت",
    latitude: 37.2808,
    longitude: 49.5832,
    aliases: [],
  },
  {
    id: "zahedan",
    name: "Zahedan",
    name_fa: "زاهدان",
    latitude: 29.4963,
    longitude: 60.8629,
    aliases: [],
  },
  {
    id: "hamadan",
    name: "Hamadan",
    name_fa: "همدان",
    latitude: 34.7983,
    longitude: 48.5148,
    aliases: ["hamedan"],
  },
  {
    id: "kerman",
    name: "Kerman",
    name_fa: "کرمان",
    latitude: 30.2839,
    longitude: 57.0834,
    aliases: [],
  },
  {
    id: "yazd",
    name: "Yazd",
    name_fa: "یزد",
    latitude: 31.8974,
    longitude: 54.3569,
    aliases: [],
  },
  {
    id: "ardabil",
    name: "Ardabil",
    name_fa: "اردبیل",
    latitude: 38.2498,
    longitude: 48.2933,
    aliases: ["ardebil"],
  },
  {
    id: "bandar-abbas",
    name: "Bandar Abbas",
    name_fa: "بندرعباس",
    latitude: 27.1865,
    longitude: 56.2808,
    aliases: ["bandar abbas", "bandarabbas"],
  },
  {
    id: "arak",
    name: "Arak",
    name_fa: "اراک",
    latitude: 34.0954,
    longitude: 49.7013,
    aliases: ["sultanabad"],
  },
  {
    id: "eslamshahr",
    name: "Eslamshahr",
    name_fa: "اسلامشهر",
    latitude: 35.5522,
    longitude: 51.235,
    aliases: ["islamshahr"],
  },
  {
    id: "zanjan",
    name: "Zanjan",
    name_fa: "زنجان",
    latitude: 36.6764,
    longitude: 48.4963,
    aliases: ["zenjan"],
  },
  {
    id: "sanandaj",
    name: "Sanandaj",
    name_fa: "سنندج",
    latitude: 35.3219,
    longitude: 46.9862,
    aliases: ["sinneh"],
  },
  {
    id: "qazvin",
    name: "Qazvin",
    name_fa: "قزوین",
    latitude: 36.2688,
    longitude: 50.0041,
    aliases: ["ghazvin", "kazvin"],
  },
  {
    id: "khorramabad",
    name: "Khorramabad",
    name_fa: "خرم‌آباد",
    latitude: 33.4878,
    longitude: 48.3558,
    aliases: ["khoramabad", "خرم آباد"],
  },
  {
    id: "gorgan",
    name: "Gorgan",
    name_fa: "گرگان",
    latitude: 36.8427,
    longitude: 54.4439,
    aliases: ["astarabad"],
  },
  {
    id: "sari",
    name: "Sari",
    name_fa: "ساری",
    latitude: 36.5633,
    longitude: 53.0601,
    aliases: [],
  },
  {
    id: "bushehr",
    name: "Bushehr",
    name_fa: "بوشهر",
    latitude: 28.9234,
    longitude: 50.8203,
    aliases: ["bushire", "boushehr"],
  },
  {
    id: "birjand",
    name: "Birjand",
    name_fa: "بیرجند",
    latitude: 32.8663,
    longitude: 59.2211,
    aliases: [],
  },
  {
    id: "ilam",
    name: "Ilam",
    name_fa: "ایلام",
    latitude: 33.6374,
    longitude: 46.4227,
    aliases: [],
  },
  {
    id: "shahrekord",
    name: "Shahrekord",
    name_fa: "شهرکرد",
    latitude: 32.3256,
    longitude: 50.8644,
    aliases: ["shahr e kord", "shahre kord", "shahr-e kord", "شهر کرد"],
  },
  {
    id: "semnan",
    name: "Semnan",
    name_fa: "سمنان",
    latitude: 35.5729,
    longitude: 53.3971,
    aliases: [],
  },
  {
    id: "bojnord",
    name: "Bojnord",
    name_fa: "بجنورد",
    latitude: 37.4747,
    longitude: 57.329,
    aliases: ["bojnourd", "bojnoord"],
  },
  {
    id: "yasuj",
    name: "Yasuj",
    name_fa: "یاسوج",
    latitude: 30.6682,
    longitude: 51.588,
    aliases: ["yasouj"],
  },
  {
    id: "bandar-anzali",
    name: "Bandar-e Anzali",
    name_fa: "بندر انزلی",
    latitude: 37.4724,
    longitude: 49.4579,
    aliases: ["bandar e anzali", "bandar anzali", "anzali", "بندر انزلی", "بندر انزلی"],
  },
  {
    id: "kish",
    name: "Kish",
    name_fa: "کیش",
    latitude: 26.5578,
    longitude: 53.9804,
    aliases: [],
  },
  {
    id: "qeshm",
    name: "Qeshm",
    name_fa: "قشم",
    latitude: 26.9492,
    longitude: 56.2691,
    aliases: [],
  },
  {
    id: "chabahar",
    name: "Chabahar",
    name_fa: "چابهار",
    latitude: 25.2919,
    longitude: 60.643,
    aliases: ["chahbahar"],
  },
  {
    id: "ramsar",
    name: "Ramsar",
    name_fa: "رامسر",
    latitude: 36.9179,
    longitude: 50.655,
    aliases: [],
  },
  {
    id: "abadan",
    name: "Abadan",
    name_fa: "آبادان",
    latitude: 30.3392,
    longitude: 48.3043,
    aliases: [],
  },
  {
    id: "dezful",
    name: "Dezful",
    name_fa: "دزفول",
    latitude: 32.3831,
    longitude: 48.4236,
    aliases: ["dezfol"],
  },
  {
    id: "neyshabur",
    name: "Neyshabur",
    name_fa: "نیشابور",
    latitude: 36.2133,
    longitude: 58.7958,
    aliases: ["nishapur", "nishabur", "neishabur"],
  },
  {
    id: "varamin",
    name: "Varamin",
    name_fa: "ورامین",
    latitude: 35.3243,
    longitude: 51.6459,
    aliases: [],
  },
  {
    id: "saveh",
    name: "Saveh",
    name_fa: "ساوه",
    latitude: 35.0213,
    longitude: 50.3566,
    aliases: ["save"],
  },
  {
    id: "maragheh",
    name: "Maragheh",
    name_fa: "مراغه",
    latitude: 37.3894,
    longitude: 46.2375,
    aliases: ["maragha"],
  },
  {
    id: "khoy",
    name: "Khoy",
    name_fa: "خوی",
    latitude: 38.55,
    longitude: 44.95,
    aliases: ["khoi"],
  },
  {
    id: "babol",
    name: "Babol",
    name_fa: "بابل",
    latitude: 36.5513,
    longitude: 52.6789,
    aliases: [],
  },
  {
    id: "amol",
    name: "Amol",
    name_fa: "آمل",
    latitude: 36.4696,
    longitude: 52.3507,
    aliases: [],
  },
  {
    id: "lahijan",
    name: "Lahijan",
    name_fa: "لاهیجان",
    latitude: 37.2041,
    longitude: 50.0041,
    aliases: [],
  },
  {
    id: "masjed-soleyman",
    name: "Masjed Soleyman",
    name_fa: "مسجد سلیمان",
    latitude: 31.9364,
    longitude: 49.3039,
    aliases: ["masjed-e soleyman", "masjed solaiman", "مسجدسلیمان"],
  },
  {
    id: "kashan",
    name: "Kashan",
    name_fa: "کاشان",
    latitude: 33.9831,
    longitude: 51.4364,
    aliases: [],
  },
  {
    id: "malayer",
    name: "Malayer",
    name_fa: "ملایر",
    latitude: 34.2969,
    longitude: 48.8236,
    aliases: [],
  },
  {
    id: "tabas",
    name: "Tabas",
    name_fa: "طبس",
    latitude: 33.5958,
    longitude: 56.9244,
    aliases: [],
  },
  {
    id: "rafsanjan",
    name: "Rafsanjan",
    name_fa: "رفسنجان",
    latitude: 30.4067,
    longitude: 55.9939,
    aliases: [],
  },
  {
    id: "bandar-mahshahr",
    name: "Bandar Mahshahr",
    name_fa: "بندر ماهشهر",
    latitude: 30.5589,
    longitude: 49.1981,
    aliases: ["mahshahr", "bandar-e mahshahr", "بندر ماهشهر"],
  },
  {
    id: "jiroft",
    name: "Jiroft",
    name_fa: "جیرفت",
    latitude: 28.6781,
    longitude: 57.7406,
    aliases: [],
  },
  {
    id: "gonbad-kavus",
    name: "Gonbad-e Kavus",
    name_fa: "گنبد کاووس",
    latitude: 37.25,
    longitude: 55.1672,
    aliases: ["gonbad kavus", "gonbad-e kavus", "gonbad qabus", "گنبد کاووس"],
  },
  {
    id: "sabzevar",
    name: "Sabzevar",
    name_fa: "سبزوار",
    latitude: 36.2126,
    longitude: 57.6819,
    aliases: [],
  },
  {
    id: "sirjan",
    name: "Sirjan",
    name_fa: "سیرجان",
    latitude: 29.4514,
    longitude: 55.6717,
    aliases: [],
  },
  {
    id: "bam",
    name: "Bam",
    name_fa: "بم",
    latitude: 29.1061,
    longitude: 58.3569,
    aliases: [],
  },
  {
    id: "behshahr",
    name: "Behshahr",
    name_fa: "بهشهر",
    latitude: 36.6923,
    longitude: 53.5526,
    aliases: [],
  },
  {
    id: "khorramshahr",
    name: "Khorramshahr",
    name_fa: "خرمشهر",
    latitude: 30.4408,
    longitude: 48.1845,
    aliases: [],
  },
  {
    id: "shushtar",
    name: "Shushtar",
    name_fa: "شوشتر",
    latitude: 32.0455,
    longitude: 48.8567,
    aliases: [],
  },
  {
    id: "borujerd",
    name: "Borujerd",
    name_fa: "بروجرد",
    latitude: 33.8973,
    longitude: 48.7516,
    aliases: ["boroujerd", "burujird"],
  },
  {
    id: "marvdasht",
    name: "Marvdasht",
    name_fa: "مرودشت",
    latitude: 29.8744,
    longitude: 52.8025,
    aliases: [],
  },
];

/**
 * Normalize Persian/Arabic script and Latin spelling differences so that
 * «تهران», "TEHRAN", and names with ZWNJ or Arabic yeh/kaf all match.
 */
export function normalizeCityName(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\p{Cf}/gu, " ")
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LOOKUP = new Map<string, City>();

for (const city of CITIES) {
  const labels = [city.id, city.name, city.name_fa, ...city.aliases];
  for (const label of labels) {
    const key = normalizeCityName(label);
    if (key !== "" && !LOOKUP.has(key)) LOOKUP.set(key, city);
  }
}

/** Find a maintained city by English name, Persian name, id, or alias. */
export function findCity(value: string): City | null {
  return LOOKUP.get(normalizeCityName(value)) ?? null;
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let previous = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) previous[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    const current = new Array<number>(b.length + 1);
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (current[j - 1] ?? 0) + 1,
        (previous[j] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
    }
    previous = current;
  }

  return previous[b.length] ?? 0;
}

function cityDistance(query: string, city: City): number {
  const labels = [city.id, city.name, city.name_fa, ...city.aliases].map(normalizeCityName);
  let best = Number.POSITIVE_INFINITY;
  for (const label of labels) {
    if (label === "") continue;
    best = Math.min(best, editDistance(query, label));
  }
  return best;
}

/** Closest maintained cities to a misspelled or unsupported name. */
export function suggestCities(value: string, limit = 5): City[] {
  const query = normalizeCityName(value);
  if (query === "") return [];

  return CITIES.map((city) => ({ city, distance: cityDistance(query, city) }))
    .sort((a, b) => a.distance - b.distance || a.city.name.localeCompare(b.city.name))
    .slice(0, limit)
    .map((entry) => entry.city);
}
