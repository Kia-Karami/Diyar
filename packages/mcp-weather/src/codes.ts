/** WMO weather codes and AQI category labels returned by Open-Meteo. */

export interface WeatherCondition {
  code: number | null;
  description: string | null;
  description_fa: string | null;
}

const WEATHER_CODES: Record<number, { en: string; fa: string }> = {
  0: { en: "Clear sky", fa: "آسمان صاف" },
  1: { en: "Mainly clear", fa: "عمدتاً صاف" },
  2: { en: "Partly cloudy", fa: "نیمه‌ابری" },
  3: { en: "Overcast", fa: "ابری" },
  45: { en: "Fog", fa: "مه" },
  48: { en: "Depositing rime fog", fa: "مه یخ‌زده" },
  51: { en: "Light drizzle", fa: "نم‌نم باران سبک" },
  53: { en: "Moderate drizzle", fa: "نم‌نم باران متوسط" },
  55: { en: "Dense drizzle", fa: "نم‌نم باران شدید" },
  56: { en: "Light freezing drizzle", fa: "نم‌نم باران یخ‌زن سبک" },
  57: { en: "Dense freezing drizzle", fa: "نم‌نم باران یخ‌زن شدید" },
  61: { en: "Slight rain", fa: "باران سبک" },
  63: { en: "Moderate rain", fa: "باران متوسط" },
  65: { en: "Heavy rain", fa: "باران شدید" },
  66: { en: "Light freezing rain", fa: "باران یخ‌زن سبک" },
  67: { en: "Heavy freezing rain", fa: "باران یخ‌زن شدید" },
  71: { en: "Slight snow fall", fa: "برف سبک" },
  73: { en: "Moderate snow fall", fa: "برف متوسط" },
  75: { en: "Heavy snow fall", fa: "برف شدید" },
  77: { en: "Snow grains", fa: "دانه‌های برف" },
  80: { en: "Slight rain showers", fa: "رگبار سبک" },
  81: { en: "Moderate rain showers", fa: "رگبار متوسط" },
  82: { en: "Violent rain showers", fa: "رگبار شدید" },
  85: { en: "Slight snow showers", fa: "رگبار برف سبک" },
  86: { en: "Heavy snow showers", fa: "رگبار برف شدید" },
  95: { en: "Thunderstorm", fa: "رعد و برق" },
  96: { en: "Thunderstorm with slight hail", fa: "رعد و برق با تگرگ سبک" },
  99: { en: "Thunderstorm with heavy hail", fa: "رعد و برق با تگرگ شدید" },
};

export function weatherCondition(code: number | null): WeatherCondition {
  if (code === null) return { code: null, description: null, description_fa: null };

  const entry = WEATHER_CODES[code];
  if (entry === undefined) {
    return { code, description: null, description_fa: null };
  }

  return { code, description: entry.en, description_fa: entry.fa };
}

export interface AqiInfo {
  value: number | null;
  category: string | null;
  category_fa: string | null;
}

function labelCategory(
  value: number | null,
  bands: ReadonlyArray<{ max: number; en: string; fa: string }>,
  overflow: { en: string; fa: string },
): AqiInfo {
  if (value === null) return { value: null, category: null, category_fa: null };

  for (const band of bands) {
    if (value <= band.max) {
      return { value, category: band.en, category_fa: band.fa };
    }
  }

  return { value, category: overflow.en, category_fa: overflow.fa };
}

const US_AQI_BANDS = [
  { max: 50, en: "Good", fa: "خوب" },
  { max: 100, en: "Moderate", fa: "متوسط" },
  { max: 150, en: "Unhealthy for sensitive groups", fa: "ناسالم برای گروه‌های حساس" },
  { max: 200, en: "Unhealthy", fa: "ناسالم" },
  { max: 300, en: "Very unhealthy", fa: "بسیار ناسالم" },
] as const;

/** US EPA AQI category for a numeric index. */
export function usAqi(value: number | null): AqiInfo {
  return labelCategory(value, US_AQI_BANDS, { en: "Hazardous", fa: "خطرناک" });
}

const EUROPEAN_AQI_BANDS = [
  { max: 20, en: "Good", fa: "خوب" },
  { max: 40, en: "Fair", fa: "نسبتاً خوب" },
  { max: 60, en: "Moderate", fa: "متوسط" },
  { max: 80, en: "Poor", fa: "بد" },
  { max: 100, en: "Very poor", fa: "بسیار بد" },
] as const;

/** European AQI category for a numeric index. */
export function europeanAqi(value: number | null): AqiInfo {
  return labelCategory(value, EUROPEAN_AQI_BANDS, {
    en: "Extremely poor",
    fa: "فوق‌العاده بد",
  });
}
