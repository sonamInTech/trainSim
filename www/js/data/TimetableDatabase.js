// TimetableDatabase.js: scheduled times, halts, operating days and station boards separate from topology.
import { TRAIN_SERVICES, SERVICE_MAP } from './TrainServiceDatabase.js';
import { getStation } from './StationDatabase.js';

export function parseTimeMin(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function formatTimeMin(min) {
  if (min == null || !isFinite(min)) return '—';
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function scheduledStops(serviceNumber) {
  const svc = SERVICE_MAP.get(String(serviceNumber));
  return svc ? svc.stops.map((s) => ({ ...s, station: getStation(s.code) })) : [];
}

export function directServicesBetween(fromCode, toCode) {
  const a = String(fromCode || '').toUpperCase();
  const b = String(toCode || '').toUpperCase();
  const out = [];
  for (const svc of TRAIN_SERVICES) {
    const iA = svc.stops.findIndex((s) => s.code === a);
    const iB = svc.stops.findIndex((s) => s.code === b);
    if (iA >= 0 && iB > iA) {
      const subStops = svc.stops.slice(iA, iB + 1);
      const startKm = subStops[0].km ?? 0;
      const endKm = subStops[subStops.length - 1].km ?? svc.distanceKm;
      out.push({
        service: svc,
        fromIndex: iA,
        toIndex: iB,
        stops: subStops,
        legDistanceKm: Math.max(10, endKm - startKm),
        dep: subStops[0].dep || subStops[0].arr,
        arr: subStops[subStops.length - 1].arr || subStops[subStops.length - 1].dep,
      });
    }
  }
  return out;
}

export function stationBoardEntries(stationCode, limit = 10) {
  const code = String(stationCode || '').toUpperCase();
  const rows = [];
  for (const svc of TRAIN_SERVICES) {
    const st = svc.stops.find((x) => x.code === code);
    if (!st) continue;
    const tStr = st.dep || st.arr || '12:00';
    rows.push({
      number: svc.number,
      name: svc.name,
      category: svc.category,
      origin: svc.origin,
      destination: svc.destination,
      destinationName: getStation(svc.destination)?.name || svc.destination,
      time: tStr,
      min: parseTimeMin(tStr) ?? 720,
      platform: st.platform || ((Number(svc.number.replace(/\D/g, '')) || 1) % Math.max(1, getStation(code)?.platforms || 4)) + 1,
      halt: st.halt || 0,
      isTermination: !st.dep,
    });
  }
  rows.sort((a, b) => a.min - b.min);
  return rows.slice(0, limit);
}
