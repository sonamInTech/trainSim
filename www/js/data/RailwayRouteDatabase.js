// RailwayRouteDatabase.js: physical railway corridor alignments separate from train timetables.
import { STATION_MAP, stationDistanceKm } from './StationDatabase.js';

async function loadJson(rel) {
  const url = new URL(rel, import.meta.url);
  if (typeof fetch === 'function' && url.protocol !== 'file:') {
    const res = await fetch(url);
    if (res.ok) return res.json();
  }
  const { readFileSync } = await import('node:fs');
  return JSON.parse(readFileSync(url, 'utf8'));
}

const RAW = await loadJson('./corridors.json');

export const CORRIDOR_META = RAW.meta;
export const CORRIDORS = RAW.corridors.map((c) => {
  const segments = [];
  for (let i = 0; i < c.stations.length - 1; i++) {
    segments.push([c.stations[i], c.stations[i + 1]]);
  }
  for (const e of c.extraEdges || []) segments.push(e);

  const rivers = new Map();
  for (const r of c.majorRivers || []) {
    rivers.set(`${r.between[0]}:${r.between[1]}`, r);
    rivers.set(`${r.between[1]}:${r.between[0]}`, r);
  }
  const mtn = new Set();
  for (const [a, b] of c.mountainSegments || []) {
    mtn.add(`${a}:${b}`);
    mtn.add(`${b}:${a}`);
  }

  const edges = segments.map(([a, b, detour = 0]) => { // detour: kilometres by which trains avoid this way when another one leads there too
    const sa = STATION_MAP.get(a), sb = STATION_MAP.get(b);
    const geoKm = sa && sb ? Math.max(1.5, +(stationDistanceKm(a, b) * 1.09).toFixed(stationDistanceKm(a, b) < 12 ? 1 : 0)) : 25;
    if (sa && sb) {
      sa.lines.add(c.id); sb.lines.add(c.id);
      sa.connectedStations.add(b); sb.connectedStations.add(a);
    }
    return {
      from: a,
      to: b,
      corridorId: c.id,
      corridorName: c.name,
      double: !!c.double,
      electrified: !!c.electrified && sa?.electrified !== false && sb?.electrified !== false,
      vmax: c.lineSpeed || 110,
      km: geoKm, detour,
      river: rivers.get(`${a}:${b}`) || null,
      mountain: mtn.has(`${a}:${b}`),
    };
  });

  return { ...c, edges };
});

export const CORRIDOR_MAP = new Map(CORRIDORS.map((c) => [c.id, c]));

export function getCorridor(id) {
  return CORRIDOR_MAP.get(id) || null;
}

export function allCorridorEdges() {
  return CORRIDORS.flatMap((c) => c.edges);
}
