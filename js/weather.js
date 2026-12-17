// Météo via Open-Meteo : gratuit, sans compte ni clé.

const CODES = {
  0: ['Ciel dégagé', 'sun', 'moon'],
  1: ['Plutôt dégagé', 'sun', 'moon'],
  2: ['Partiellement nuageux', 'cloud-sun', 'cloud-moon'],
  3: ['Couvert', 'cloud'],
  45: ['Brouillard', 'cloud-fog'], 48: ['Brouillard givrant', 'cloud-fog'],
  51: ['Bruine légère', 'cloud-drizzle'], 53: ['Bruine', 'cloud-drizzle'], 55: ['Bruine forte', 'cloud-drizzle'],
  56: ['Bruine verglaçante', 'cloud-drizzle'], 57: ['Bruine verglaçante', 'cloud-drizzle'],
  61: ['Pluie faible', 'cloud-rain'], 63: ['Pluie', 'cloud-rain'], 65: ['Forte pluie', 'cloud-rain'],
  66: ['Pluie verglaçante', 'cloud-rain'], 67: ['Pluie verglaçante', 'cloud-rain'],
  71: ['Neige faible', 'cloud-snow'], 73: ['Neige', 'cloud-snow'], 75: ['Forte neige', 'cloud-snow'], 77: ['Grains de neige', 'cloud-snow'],
  80: ['Averses', 'cloud-rain'], 81: ['Averses', 'cloud-rain'], 82: ['Fortes averses', 'cloud-rain'],
  85: ['Averses de neige', 'cloud-snow'], 86: ['Averses de neige', 'cloud-snow'],
  95: ['Orage', 'cloud-lightning'], 96: ['Orage et grêle', 'cloud-lightning'], 99: ['Orage et grêle', 'cloud-lightning'],
};

export function describe(code, isDay = 1) {
  const c = CODES[code] || ['—', 'cloud'];
  return { label: c[0], icon: !isDay && c[2] ? c[2] : c[1] };
}

const cache = new Map();

export async function getWeather(city) {
  const key = `${city.lat},${city.lon}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 15 * 60e3) return hit.data;
  const u = new URL('https://api.open-meteo.com/v1/forecast');
  u.search = new URLSearchParams({
    latitude: city.lat, longitude: city.lon, timezone: 'auto', forecast_days: 4,
    current: 'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
  });
  const r = await fetch(u);
  if (!r.ok) throw new Error('Météo indisponible');
  const data = await r.json();
  cache.set(key, { at: Date.now(), data });
  return data;
}

export async function searchCity(q) {
  const u = new URL('https://geocoding-api.open-meteo.com/v1/search');
  u.search = new URLSearchParams({ name: q, count: 6, language: 'fr', format: 'json' });
  const r = await fetch(u);
  if (!r.ok) throw new Error('Recherche impossible');
  const j = await r.json();
  return (j.results || []).map(c => ({
    name: c.name, lat: c.latitude, lon: c.longitude,
    detail: [c.admin1, c.country].filter(Boolean).join(', '),
  }));
}
