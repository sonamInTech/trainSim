// TrainServiceDatabase.js: structured service metadata separate from network geometry and timetables.
import { STATION_MAP } from './StationDatabase.js';
import { FORMATIONS, TRAINS } from '../trains/database.js';

async function loadJson(rel) {
  const url = new URL(rel, import.meta.url);
  if (typeof fetch === 'function' && url.protocol !== 'file:') {
    const res = await fetch(url);
    if (res.ok) return res.json();
  }
  const { readFileSync } = await import('node:fs');
  return JSON.parse(readFileSync(url, 'utf8'));
}

const RAW = await loadJson('./trains.json');

export const TRAIN_SERVICE_META = RAW.meta;
export const SERVICE_CATEGORIES = {
  rajdhani: { label: 'Rajdhani Express', priority: 9, stopsTier: 'scheduled', maxSpeed: 130 },
  vb: { label: 'Vande Bharat Express', priority: 9, stopsTier: 'scheduled', maxSpeed: 130 },
  tejas: { label: 'Tejas Express', priority: 9, stopsTier: 'scheduled', maxSpeed: 130 },
  duronto: { label: 'Duronto Express', priority: 8, stopsTier: 'scheduled', maxSpeed: 130 },
  shatabdi: { label: 'Shatabdi Express', priority: 8, stopsTier: 'scheduled', maxSpeed: 130 },
  humsafar: { label: 'Humsafar Express', priority: 7, stopsTier: 'scheduled', maxSpeed: 120 },
  superfast: { label: 'Superfast Express', priority: 6, stopsTier: 'scheduled', maxSpeed: 120 },
  express: { label: 'Mail / Express', priority: 5, stopsTier: 'scheduled', maxSpeed: 110 },
  passenger: { label: 'Passenger', priority: 4, stopsTier: 'all', maxSpeed: 90 },
  memu: { label: 'MEMU', priority: 4, stopsTier: 'all', maxSpeed: 100 },
  demu: { label: 'DEMU', priority: 4, stopsTier: 'all', maxSpeed: 100 },
  local: { label: 'Suburban Local', priority: 4, stopsTier: 'all', maxSpeed: 100 },
  superfreight: { label: 'Heavy Coal Freight', priority: 2, stopsTier: 'yards', maxSpeed: 75 },
  freight: { label: 'Freight', priority: 2, stopsTier: 'yards', maxSpeed: 65 },
  container: { label: 'Container Freight', priority: 3, stopsTier: 'yards', maxSpeed: 85 },
};

export const TRAIN_SERVICES = RAW.services.map((svc) => {
  const f = FORMATIONS[svc.formation] || FORMATIONS.passenger;
  const loco = f.trainset ? TRAINS[f.trainset] : (TRAINS[svc.loco] || TRAINS.wap7);
  for (const st of svc.stops) {
    const rec = STATION_MAP.get(st.code);
    if (rec) rec.services.add(svc.number);
  }
  return {
    ...svc,
    formationName: f.name,
    locoName: loco ? loco.name : svc.loco,
    coachCount: f.cars ? f.cars.length : 16,
    stopCodes: svc.stops.map((s) => s.code),
    stopSet: new Set(svc.stops.map((s) => s.code)),
  };
});

export const SERVICE_MAP = new Map(TRAIN_SERVICES.map((s) => [s.number, s]));

export function getTrainService(number) {
  return SERVICE_MAP.get(String(number)) || null;
}

export function listServicesByCategory(catKey = '') {
  return catKey ? TRAIN_SERVICES.filter((s) => s.catKey === catKey) : TRAIN_SERVICES;
}
