// Live weather from Open-Meteo (free, no API key), shaped like frontend/js/data.js
// and analysed by the Prolog rules.
const { runPrediction } = require('./prolog');

const CODES = {};
const add = (codes, condition, icon) => codes.forEach((c) => (CODES[c] = [condition, icon]));
add([0], 'Clear Sky', 'wb_sunny');
add([1], 'Mostly Clear', 'wb_sunny');
add([2], 'Partly Cloudy', 'partly_cloudy_day');
add([3], 'Overcast', 'cloud');
add([45, 48], 'Fog', 'foggy');
add([51, 53, 55, 56, 57], 'Drizzle', 'rainy');
add([61, 63, 65, 66, 67], 'Rain', 'rainy');
add([71, 73, 75, 77, 85, 86], 'Snow', 'weather_snowy');
add([80, 81, 82], 'Rain Showers', 'rainy');
add([95, 96, 99], 'Thunderstorm', 'thunderstorm');

function describe(code, isDay = 1) {
  const [condition, icon] = CODES[code] || ['Unknown', 'cloud'];
  const night = !isDay && (icon === 'wb_sunny' || icon === 'partly_cloudy_day');
  return { condition, icon: night ? 'nights_stay' : icon };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (deg) => COMPASS[Math.round((deg || 0) / 22.5) % 16];

function hour12(iso, withMinutes) {
  const hr = Number(iso.slice(11, 13));
  const ap = hr >= 12 ? 'PM' : 'AM';
  const h = hr % 12 || 12;
  return withMinutes ? `${h}:${iso.slice(14, 16)} ${ap}` : `${h} ${ap}`;
}

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('Upstream error ' + r.status);
  return r.json();
}

const geoCache = new Map();
async function geocode(q) {
  const k = q.toLowerCase();
  if (geoCache.has(k)) return geoCache.get(k);
  const url = 'https://geocoding-api.open-meteo.com/v1/search?' +
    new URLSearchParams({ name: q, count: '1', language: 'en', format: 'json' });
  const g = ((await getJson(url)).results || [])[0];
  const loc = g ? { lat: g.latitude, lon: g.longitude, name: `${g.name}, ${g.country_code || g.country || ''}` } : null;
  geoCache.set(k, loc);
  return loc;
}

function aqiLabel(v) {
  if (v <= 50) return 'Good';
  if (v <= 100) return 'Moderate';
  if (v <= 150) return 'Unhealthy for Sensitive';
  if (v <= 200) return 'Unhealthy';
  if (v <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

function uvLabel(v) {
  if (v <= 2) return 'Low';
  if (v <= 5) return 'Moderate';
  if (v <= 7) return 'High';
  if (v <= 10) return 'Very High';
  return 'Extreme';
}

function outdoorTag(a) {
  if (!a) return 'Live Conditions';
  if (a.rain === 'rain') return 'Rain Expected';
  if (a.rain === 'possible_rain') return 'Showers Possible';
  if (a.wind === 'windy') return 'Windy Conditions';
  if (['uv_high', 'uv_very_high', 'uv_extreme'].includes(a.uv)) return 'High UV Alert';
  return 'Good Outdoor Conditions';
}

async function buildCity(loc) {
  const base = { latitude: String(loc.lat), longitude: String(loc.lon) };
  const forecastUrl = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
    ...base,
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,visibility',
    hourly: 'temperature_2m,precipitation_probability,wind_speed_10m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max,daylight_duration',
    timezone: 'auto',
    forecast_days: '10',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph'
  });
  const aqiUrl = 'https://air-quality-api.open-meteo.com/v1/air-quality?' +
    new URLSearchParams({ ...base, current: 'us_aqi' });

  const [f, aqiRes] = await Promise.all([getJson(forecastUrl), getJson(aqiUrl).catch(() => null)]);
  const c = f.current, h = f.hourly, d = f.daily;

  const aqiVal = aqiRes && aqiRes.current && aqiRes.current.us_aqi;
  const aqi = aqiVal == null ? 'AQI —' : `AQI ${Math.round(aqiVal)} · ${aqiLabel(aqiVal)}`;

  const now = describe(c.weather_code, c.is_day);
  const start = Math.max(0, h.time.findIndex((t) => t >= c.time.slice(0, 13) + ':00'));
  const hourly = [];
  for (let i = 0; i < 8 && start + i < h.time.length; i++) {
    const k = start + i;
    hourly.push({
      label: i === 0 ? 'Now' : hour12(h.time[k]),
      tempF: Math.round(h.temperature_2m[k]),
      precip: h.precipitation_probability[k] ?? 0,
      wind: Math.round(h.wind_speed_10m[k]),
      icon: describe(h.weather_code[k], h.is_day[k]).icon
    });
  }

  const tenDay = d.time.map((date, i) => {
    const w = describe(d.weather_code[i]);
    const dayName = i === 0 ? 'Today'
      : new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    return {
      day: dayName,
      icon: w.icon,
      precip: d.precipitation_probability_max[i] ?? 0,
      lowF: Math.round(d.temperature_2m_min[i]),
      highF: Math.round(d.temperature_2m_max[i]),
      detail: `${w.condition}. Wind up to ${Math.round(d.wind_speed_10m_max[i])} mph, UV peak ${Math.round(d.uv_index_max[i] ?? 0)}.`
    };
  });

  // ---- Prolog analysis of the current conditions ----
  const uvNow = clamp(c.uv_index ?? 0, 0, 15);
  let analysis = null;
  try {
    analysis = await runPrediction({
      temperature: c.temperature_2m,
      unit: 'f',
      humidity: clamp(c.relative_humidity_2m, 0, 100),
      pressure: clamp(c.pressure_msl, 800, 1100),
      windSpeed: Math.round(c.wind_speed_10m * 1.609 * 10) / 10,
      uvIndex: uvNow
    });
  } catch (e) {
    console.warn('Prolog analysis skipped:', e.message);
  }

  const hiF = Math.round(d.temperature_2m_max[0]);
  const loF = Math.round(d.temperature_2m_min[0]);
  const visMi = Math.round((c.visibility ?? 16093) / 1609.34);
  const dl = d.daylight_duration[0];
  const lat = loc.lat, lon = loc.lon;

  return {
    key: loc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name: loc.name,
    lat,
    lon,
    coords: `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'} · Updated ${hour12(c.time, true)} ${f.timezone_abbreviation || ''}`.trim(),
    aqi,
    outdoorTag: outdoorTag(analysis),
    icon: now.icon,
    tempF: Math.round(c.temperature_2m),
    feelsF: Math.round(c.apparent_temperature),
    highF: hiF,
    lowF: loF,
    condition: now.condition,
    daylight: `${Math.floor(dl / 3600)}h ${Math.round((dl % 3600) / 60)}m`,
    // The Prolog advice is shown in its own card, so the summary stays short.
    summary: `${now.condition} with a high of ${hiF}° and a low of ${loF}°.`,
    uv: `${Math.round(uvNow)} ${uvLabel(uvNow)}`,
    uvNote: `Today's peak ${Math.round(d.uv_index_max[0] ?? 0)}`,
    windMph: Math.round(c.wind_speed_10m),
    gustMph: Math.round(c.wind_gusts_10m),
    windDir: compass(c.wind_direction_10m),
    visMi,
    visNote: visMi >= 10 ? 'Clear visibility' : visMi >= 5 ? 'Moderate visibility' : 'Low visibility',
    pressure: `${Math.round(c.pressure_msl)} hPa`,
    humidity: `${Math.round(c.relative_humidity_2m)}%`,
    hourly,
    tenDay,
    prolog: analysis
  };
}

// 10-minute cache so we don't hammer the free API
const cache = new Map();
const TTL = 10 * 60 * 1000;

const CACHE_MAX = 300;

async function cityFromLoc(loc) {
  const k = `${loc.lat.toFixed(2)},${loc.lon.toFixed(2)}|${loc.name}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < TTL) return hit.city;
  const city = await buildCity(loc);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value); // drop the oldest entry
  cache.set(k, { at: Date.now(), city });
  return city;
}

async function getCityWeather(q) {
  const loc = await geocode(q);
  return loc ? cityFromLoc(loc) : null;
}

// Used by the "My location" button and by saved favorites (exact coordinates, no geocoding).
async function getCityWeatherByCoords(lat, lon, name) {
  return cityFromLoc({ lat, lon, name: name || 'My location' });
}

module.exports = {
  getCityWeather,
  getCityWeatherByCoords,
  _internals: { describe, aqiLabel, uvLabel, outdoorTag, compass, hour12 } // exported for tests
};
