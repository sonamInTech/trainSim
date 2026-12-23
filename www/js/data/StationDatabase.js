// StationDatabase.js: structured India-wide railway station directory loaded from stations.json.
import { STATION_GEO, distKm } from './geo.js';

async function loadJson(rel) {
  const url = new URL(rel, import.meta.url);
  if (typeof fetch === 'function' && url.protocol !== 'file:') {
    const res = await fetch(url);
    if (res.ok) return res.json();
  }
  const { readFileSync } = await import('node:fs');
  return JSON.parse(readFileSync(url, 'utf8'));
}

const RAW = await loadJson('./stations.json');

export const STATION_META = RAW.meta;
export const STATIONS = RAW.stations.map((s) => ({
  ...s,
  lines: new Set(),
  connectedStations: new Set(),
  services: new Set(),
  size: s.category === 'major_terminal' || s.category === 'major_junction' ? 'major'
    : s.category === 'medium' || s.category === 'suburban' ? 'medium'
    : 'small',
}));

export const STATION_MAP = new Map(STATIONS.map((s) => [s.code, s]));

// Populate STATION_GEO in geo.js so OSM imports and solar coordinates work for all stations across India.
for (const s of STATIONS) {
  if (!STATION_GEO[s.code]) STATION_GEO[s.code] = { code: s.code, name: s.name, lat: s.lat, lon: s.lon };
}

export function getStation(code) {
  return STATION_MAP.get(String(code || '').toUpperCase()) || null;
}

export function listStations({ query = '', state = '', zone = '', hubsOnly = false } = {}) {
  const q = query.trim().toLowerCase();
  return STATIONS.filter((s) => {
    if (hubsOnly && !s.hub) return false;
    if (state && s.state !== state) return false;
    if (zone && s.zone !== zone) return false;
    if (!q) return true;
    return s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || (s.state && s.state.toLowerCase().includes(q));
  });
}

export function stationDistanceKm(aCode, bCode) {
  const a = getStation(aCode), b = getStation(bCode);
  if (!a || !b) return 0;
  return distKm(a, b);
}

export const MAJOR_DEVELOPED_CODES = ['NDLS', 'SDAH', 'HWH', 'PNBE', 'CSMT', 'MMCT', 'MAS', 'GHY', 'ADI', 'LKO', 'CNB', 'SBC'];
