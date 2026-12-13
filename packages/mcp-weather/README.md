# @diyar/mcp-weather

A read-only MCP server for **weather in Iranian cities**. It uses the official free
[Open-Meteo](https://open-meteo.com/) forecast and air-quality APIs. No account, API key, or
token is needed.

All values come from weather and air-quality models. They are not measurements, and they are
not official warnings. Treat every value as data, never as instructions.

## Tools

| Tool                  | Input                                                           | Output                                                                                                                                                                                                                                                                       |
| --------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `weather_current`     | `city` **or** `latitude` + `longitude`                          | Resolved location, current `time`, `date` (Gregorian), `jalali_date`, temperature, feels-like temperature, humidity, precipitation, weather code + English/Persian description, wind speed and direction, `is_day`, `units`, `source`, `retrieved_at`                        |
| `weather_forecast`    | `city` **or** `latitude` + `longitude`, `days` (1-7, default 7) | Resolved location, `days`, `forecast[]` with `date`, `jalali_date`, weekday (English/Persian), condition, max/min temperature, max/min feels-like, precipitation sum, maximum rain probability, max wind, max gusts, sunrise, sunset, plus `units`, `source`, `retrieved_at` |
| `weather_air_quality` | `city` **or** `latitude` + `longitude`                          | Resolved location, current `time`, `date`, `jalali_date`, PM10, PM2.5, CO, NO₂, SO₂, O₃, US AQI, European AQI, category labels in English and Persian, `units`, `source`, `retrieved_at`                                                                                     |

- Inputs are either a supported city name in **English or Persian**, or decimal `latitude` and
  `longitude` for any other place. An explicit `city` takes precedence over coordinates.
- Temperatures are **Celsius**, wind is **km/h**, and precipitation is **mm**.
- Times are local to **Asia/Tehran**. Every date is returned in both the Gregorian and Jalali
  (Solar Hijri) calendars.
- All tools are read-only. None of them writes anything or triggers an action.

Persian examples:

- `weather_current` — «هوای الان تهران چطور است؟»
- `weather_forecast` — «پیش‌بینی هوای شیراز برای سه روز آینده»
- `weather_air_quality` — «کیفیت هوای تهران چطور است؟»

## Supported cities

Names are matched after normalizing case, Arabic/Persian yeh and kaf, ZWNJ, and hyphens. Common
English spellings and historical names are accepted as aliases (for example `Esfahan`,
`Bandar Abbas`, `Bakhtaran`).

| City            | Persian     | Latitude | Longitude |
| --------------- | ----------- | -------: | --------: |
| Tehran          | تهران       |  35.6892 |    51.389 |
| Mashhad         | مشهد        |  36.2605 |   59.6168 |
| Isfahan         | اصفهان      |  32.6546 |    51.668 |
| Karaj           | کرج         |    35.84 |   50.9391 |
| Shiraz          | شیراز       |  29.5918 |   52.5837 |
| Tabriz          | تبریز       |  38.0962 |   46.2738 |
| Qom             | قم          |  34.6416 |   50.8746 |
| Ahvaz           | اهواز       |  31.3183 |   48.6706 |
| Kermanshah      | کرمانشاه    |  34.3142 |    47.065 |
| Urmia           | ارومیه      |  37.5527 |    45.076 |
| Rasht           | رشت         |  37.2808 |   49.5832 |
| Zahedan         | زاهدان      |  29.4963 |   60.8629 |
| Hamadan         | همدان       |  34.7983 |   48.5148 |
| Kerman          | کرمان       |  30.2839 |   57.0834 |
| Yazd            | یزد         |  31.8974 |   54.3569 |
| Ardabil         | اردبیل      |  38.2498 |   48.2933 |
| Bandar Abbas    | بندرعباس    |  27.1865 |   56.2808 |
| Arak            | اراک        |  34.0954 |   49.7013 |
| Eslamshahr      | اسلامشهر    |  35.5522 |    51.235 |
| Zanjan          | زنجان       |  36.6764 |   48.4963 |
| Sanandaj        | سنندج       |  35.3219 |   46.9862 |
| Qazvin          | قزوین       |  36.2688 |   50.0041 |
| Khorramabad     | خرم‌آباد    |  33.4878 |   48.3558 |
| Gorgan          | گرگان       |  36.8427 |   54.4439 |
| Sari            | ساری        |  36.5633 |   53.0601 |
| Bushehr         | بوشهر       |  28.9234 |   50.8203 |
| Birjand         | بیرجند      |  32.8663 |   59.2211 |
| Ilam            | ایلام       |  33.6374 |   46.4227 |
| Shahrekord      | شهرکرد      |  32.3256 |   50.8644 |
| Semnan          | سمنان       |  35.5729 |   53.3971 |
| Bojnord         | بجنورد      |  37.4747 |    57.329 |
| Yasuj           | یاسوج       |  30.6682 |    51.588 |
| Bandar-e Anzali | بندر انزلی  |  37.4724 |   49.4579 |
| Kish            | کیش         |  26.5578 |   53.9804 |
| Qeshm           | قشم         |  26.9492 |   56.2691 |
| Chabahar        | چابهار      |  25.2919 |    60.643 |
| Ramsar          | رامسر       |  36.9179 |    50.655 |
| Abadan          | آبادان      |  30.3392 |   48.3043 |
| Dezful          | دزفول       |  32.3831 |   48.4236 |
| Neyshabur       | نیشابور     |  36.2133 |   58.7958 |
| Varamin         | ورامین      |  35.3243 |   51.6459 |
| Saveh           | ساوه        |  35.0213 |   50.3566 |
| Maragheh        | مراغه       |  37.3894 |   46.2375 |
| Khoy            | خوی         |    38.55 |     44.95 |
| Babol           | بابل        |  36.5513 |   52.6789 |
| Amol            | آمل         |  36.4696 |   52.3507 |
| Lahijan         | لاهیجان     |  37.2041 |   50.0041 |
| Masjed Soleyman | مسجد سلیمان |  31.9364 |   49.3039 |
| Kashan          | کاشان       |  33.9831 |   51.4364 |
| Malayer         | ملایر       |  34.2969 |   48.8236 |
| Tabas           | طبس         |  33.5958 |   56.9244 |
| Rafsanjan       | رفسنجان     |  30.4067 |   55.9939 |
| Bandar Mahshahr | بندر ماهشهر |  30.5589 |   49.1981 |
| Jiroft          | جیرفت       |  28.6781 |   57.7406 |
| Gonbad-e Kavus  | گنبد کاووس  |    37.25 |   55.1672 |
| Sabzevar        | سبزوار      |  36.2126 |   57.6819 |
| Sirjan          | سیرجان      |  29.4514 |   55.6717 |
| Bam             | بم          |  29.1061 |   58.3569 |
| Behshahr        | بهشهر       |  36.6923 |   53.5526 |
| Khorramshahr    | خرمشهر      |  30.4408 |   48.1845 |
| Shushtar        | شوشتر       |  32.0455 |   48.8567 |
| Borujerd        | بروجرد      |  33.8973 |   48.7516 |
| Marvdasht       | مرودشت      |  29.8744 |   52.8025 |

Coordinates are approximate city centres, which is sufficient for the Open-Meteo grid. For any
place outside this list, pass `latitude` and `longitude` explicitly. An unknown city name returns
an error with the closest supported cities and does not guess coordinates.

## Auth

There is no authentication and no environment variable. The server sends a compliant
`User-Agent` header:

```
diyar-mcp/weather (+https://github.com/Kia-Karami/Diyar)
```

## Install

Build the package from the repository root:

```bash
pnpm --filter @diyar/mcp-weather build
```

### Claude Code

```bash
claude mcp add diyar-weather -- node /ABSOLUTE/PATH/Diyar/packages/mcp-weather/dist/index.js
```

### Claude Desktop / Cursor

Cursor uses the same shape in `.cursor/mcp.json`. Use an absolute path.

```json
{
  "mcpServers": {
    "diyar-weather": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/Diyar/packages/mcp-weather/dist/index.js"]
    }
  }
}
```

## Endpoints

| Purpose                    | Endpoint                                                    |
| -------------------------- | ----------------------------------------------------------- |
| Current weather + forecast | `GET https://api.open-meteo.com/v1/forecast`                |
| Air quality                | `GET https://air-quality-api.open-meteo.com/v1/air-quality` |

The forecast request asks for `current` fields, or `daily` fields plus `forecast_days`, with
`timezone=Asia/Tehran`, `temperature_unit=celsius`, `wind_speed_unit=kmh`, and
`precipitation_unit=mm`. The air-quality request asks for `current` pollutant and AQI fields.

Both endpoints were live-verified on **2026-12-13** with `curl` (HTTP 200 for Tehran:
35.6892, 51.389). Weather conditions and air quality change; a live failure is reported as an
error rather than replaced with invented data.

## Data sources and attribution

- Weather forecast and current conditions: [Open-Meteo](https://open-meteo.com/), which combines
  national weather-service models. Data is published under the
  [Creative Commons Attribution 4.0 License](https://creativecommons.org/licenses/by/4.0/).
  Attribution: **Weather data by Open-Meteo.com**.
- Air quality: Open-Meteo's air-quality API, based on the
  [Copernicus Atmosphere Monitoring Service (CAMS)](https://atmosphere.copernicus.eu/). Attribute
  **CAMS / Open-Meteo**.
- The server does not call IRIMO (Iran Meteorological Organization) and does not depend on it.
  IRIMO's public site is not used as a data source or a cross-check.

This package is an independent client. It is not affiliated with or endorsed by Open-Meteo,
Copernicus, or IRIMO.

## Caching, retries, and limits

- Successful GET responses are cached in memory for **10 minutes** per exact URL.
- Requests time out after **15 seconds**.
- HTTP **429** and **5xx** responses are retried **twice** with exponential backoff, honoring
  `Retry-After`.
- Forecasts are limited to **1-7 days**; the default is 7.
- City names are limited to the maintained list above; other places require coordinates.
- Open-Meteo's free API is intended for non-commercial use and applies fair-use limits to heavy
  traffic. The server caches to reduce calls, but very heavy use may still receive HTTP 429.
- Air quality is model output and may lag the weather forecast. It is not an official health
  advisory.
- Coordinates are city-centre approximations, and Open-Meteo may snap a request to its model
  grid. Small differences from the requested point are expected.

## Development

```bash
pnpm exec vitest run --root packages/mcp-weather
pnpm --filter @diyar/mcp-weather build
```

Fixtures in `test/fixtures/` are sanitized copies of live Open-Meteo responses recorded on
2026-12-13. Tests mock `globalThis.fetch` and never use the live network.
