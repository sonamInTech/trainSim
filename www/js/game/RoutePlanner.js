// RoutePlanner.js: Journey planner (direct + multi-leg connecting journeys) and real-corridor
// 3D route synthesizer connecting the India-wide railway graph into the existing 3D World engine.
import { STATION_MAP, getStation } from '../data/StationDatabase.js';
import { TRAIN_SERVICES, SERVICE_MAP, getTrainService } from '../data/TrainServiceDatabase.js';
import { directServicesBetween, parseTimeMin } from '../data/TimetableDatabase.js';
import { INDIA_RAIL_GRAPH } from '../data/RailwayNetworkGraph.js';
import { enu } from '../data/geo.js';
import { clamp } from '../lib/util.js';
import { stationReach } from '../world/townMap.js';

// How long the way between two stations is in the game. 'real': the true distance up to 15 km, so what lies in and round a city is where it
// belongs; what is longer only adds a fifth, because the small stations out there are not in the game. 'full': true all the way.
// 'short': the few kilometres of earlier versions. A journey through half the country is kept to a length a tablet can hold.
const FAR = 460000;
let DISTANCES = 'real'; // the player's choice on the Free Roam page
export const setDistances = (mode) => { DISTANCES = ['real', 'full', 'short'].includes(mode) ? mode : 'real'; };
export function hopLengths(kms, reach, mode) {
  const need = kms.map((k, i) => reach[i] + reach[i + 1] + 520), make = (A) => kms.map((k, i) => Math.max(need[i], 1000 * Math.min(k, A) + Math.max(0, k - A) * 200)), sum = (L) => L.reduce((a, b) => a + b, 0);
  if (mode === 'full') { const L = kms.map((k, i) => Math.max(need[i], k * 1000)); if (sum(L) <= FAR) return L; }
  let hi = mode === 'full' ? 60 : 15, L = make(hi); if (sum(L) <= FAR) return L; let lo = 3; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (sum(make(m)) > FAR) hi = m; else lo = m; } return make(lo);
}

// Find direct real services AND connecting multi-leg journeys (max 2 transfers) when no direct train exists.
export function planJourney(fromCode, toCode) {
  const from = String(fromCode || '').toUpperCase();
  const to = String(toCode || '').toUpperCase();
  const stA = getStation(from), stB = getStation(to);
  if (!stA || !stB || from === to) {
    return { from: stA, to: stB, direct: [], connecting: [], physicalPath: null };
  }

  const direct = directServicesBetween(from, to);
  const physicalPath = INDIA_RAIL_GRAPH.shortestPhysicalPath(from, to);

  // If direct trains exist, still compute 1-transfer options for comparison if desired, or primarily when none exist.
  const connecting = [];
  if (direct.length === 0) {
    // 1-transfer search: find services departing from `from` -> junction J, then service from J -> `to`
    const leg1Candidates = [];
    for (const svc of TRAIN_SERVICES) {
      const i0 = svc.stops.findIndex((s) => s.code === from);
      if (i0 < 0) continue;
      for (let j = i0 + 1; j < svc.stops.length; j++) {
        leg1Candidates.push({
          service: svc,
          fromCode: from,
          toCode: svc.stops[j].code,
          dep: svc.stops[i0].dep || svc.stops[i0].arr,
          arr: svc.stops[j].arr || svc.stops[j].dep,
          stops: svc.stops.slice(i0, j + 1),
          km: Math.max(10, (svc.stops[j].km ?? 0) - (svc.stops[i0].km ?? 0)),
        });
      }
    }

    for (const l1 of leg1Candidates) {
      const leg2s = directServicesBetween(l1.toCode, to).filter((d) => d.service.number !== l1.service.number);
      for (const l2 of leg2s) {
        const km = l1.km + l2.legDistanceKm;
        if (physicalPath && km > physicalPath.distanceKm * 1.9 + 200) continue;
        connecting.push({
          legs: [
            l1,
            {
              service: l2.service,
              fromCode: l1.toCode,
              toCode: to,
              dep: l2.dep,
              arr: l2.arr,
              stops: l2.stops,
              km: l2.legDistanceKm,
            },
          ],
          transfers: [l1.toCode],
          totalKm: km,
        });
      }
    }

    // 2-transfer search (e.g. Srinagar SINA -> Katra/Jammu -> New Delhi -> Chennai Central)
    if (connecting.length === 0) {
      for (const l1 of leg1Candidates) {
        for (const s2 of TRAIN_SERVICES) {
          if (s2.number === l1.service.number) continue;
          const j1 = s2.stops.findIndex((x) => x.code === l1.toCode);
          if (j1 < 0) continue;
          for (let k = j1 + 1; k < s2.stops.length; k++) {
            const hub2 = s2.stops[k].code;
            const l3s = directServicesBetween(hub2, to).filter(
              (d) => d.service.number !== s2.number && d.service.number !== l1.service.number
            );
            for (const l3 of l3s) {
              const l2Km = Math.max(10, (s2.stops[k].km ?? 0) - (s2.stops[j1].km ?? 0));
              const totalKm = l1.km + l2Km + l3.legDistanceKm;
              if (physicalPath && totalKm > physicalPath.distanceKm * 1.85 + 250) continue;
              connecting.push({
                legs: [
                  l1,
                  {
                    service: s2,
                    fromCode: l1.toCode,
                    toCode: hub2,
                    dep: s2.stops[j1].dep || s2.stops[j1].arr,
                    arr: s2.stops[k].arr || s2.stops[k].dep,
                    stops: s2.stops.slice(j1, k + 1),
                    km: l2Km,
                  },
                  {
                    service: l3.service,
                    fromCode: hub2,
                    toCode: to,
                    dep: l3.dep,
                    arr: l3.arr,
                    stops: l3.stops,
                    km: l3.legDistanceKm,
                  },
                ],
                transfers: [l1.toCode, hub2],
                totalKm,
              });
            }
          }
        }
      }
    }

    // Deduplicate and rank shortest sensible connecting itineraries
    const seenKey = new Set();
    connecting.sort((a, b) => a.legs.length - b.legs.length || a.totalKm - b.totalKm);
    const filtered = [];
    for (const c of connecting) {
      const k = c.legs.map((l) => l.service.number + '@' + l.fromCode + '>' + l.toCode).join('|');
      if (seenKey.has(k)) continue;
      // Reject connections that backtrack over the same track, e.g. going
      // south to Delhi simply to return north through Ambala.
      const path = INDIA_RAIL_GRAPH.expandStopsToPhysicalRoute(c.legs.flatMap((l, i) =>
        l.stops.slice(i ? 1 : 0).map(stop => stop.code)));
      if (!path || new Set(path.stations).size !== path.stations.length) continue;
      seenKey.add(k);
      filtered.push(c);
      if (filtered.length >= 6) break;
    }
    connecting.length = 0;
    connecting.push(...filtered);
  }

  return { from: stA, to: stB, direct, connecting, physicalPath };
}

const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

const sizeForCategory = (cat) => {
  if (cat === 'major_terminal') return 'terminal';
  if (cat === 'major_junction') return 'junction';
  if (cat === 'suburban') return 'suburban';
  if (cat === 'medium') return 'medium';
  if (cat === 'rural_halt') return 'halt';
  return 'small';
};

// Build a live playable 3D route object from ANY real service leg or Free Roam station pair on the India network.
export function synthesizeCorridorRoute({
  serviceNumber = null,
  formation = null,
  fromCode,
  toCode,
  stopCodes = null,
  scaleMode = DISTANCES,
} = {}) {
  let svc = serviceNumber ? getTrainService(serviceNumber) : null;
  const from = String(fromCode || (svc && svc.origin) || 'NDLS').toUpperCase();
  const to = String(toCode || (svc && svc.destination) || 'SDAH').toUpperCase();

  // Match a published run in this direction only. A generic passenger consist
  // is also used for named expresses, so match the service class, not its coaches.
  const allStops = ['passenger', 'lhbmail', 'memu', 'demu', 'local'].includes(formation);
  if (serviceNumber && !svc) return null;
  if (!svc && formation && !allStops && !stopCodes) {
    svc = directServicesBetween(from, to).find(d => d.service.catKey === formation)?.service || null;
  }
  let seqStops = stopCodes;
  if (svc) {
    const a = svc.stopCodes.indexOf(from), b = svc.stopCodes.indexOf(to);
    if (a < 0 || b <= a) return null;
    seqStops = svc.stopCodes.slice(a, b + 1);
  }

  const phys = seqStops && seqStops.length >= 2
    ? INDIA_RAIL_GRAPH.expandStopsToPhysicalRoute(seqStops)
    : INDIA_RAIL_GRAPH.shortestPhysicalPath(from, to);
  if (!phys || phys.stations.length < 2) return null;

  const codes = phys.stations;
  const edges = phys.edges;
  const changeAtKalka = codes.includes('KLK') && edges.some(e => e.corridorId === 'kalka_shimla') &&
    edges.some(e => e.corridorId !== 'kalka_shimla');
  const scheduledSet = new Set(seqStops || [codes[0], codes[codes.length - 1]]);
  if (!seqStops && formation) {
    const freight = ['container', 'freight', 'superfreight', 'goods'].includes(formation);
    for (const code of codes) {
      const st = getStation(code);
      if (allStops || (!freight && (st.hub || st.category.startsWith('major_')))) scheduledSet.add(code);
    }
  }
  if (changeAtKalka) scheduledSet.add('KLK');

  // Keep every modeled station and enough straight track for its turnout ladders.
  const nHops = edges.length;
  const rawKm = phys.distanceKm;
  const reach = codes.map((c) => stationReach(getStation(c)));
  const legsM = (scaleMode === 'short'
    ? edges.map((e, i) => Math.max(reach[i] + reach[i + 1] + 520, clamp(e.km * (rawKm > 400 ? 4600 / Math.max(45, rawKm / nHops) : 120), 2600, 9200)))
    : hopLengths(edges.map((e) => e.km), reach, scaleMode)).map((m) => Math.round(m / 100) * 100);

  // Compute true geodesic headings between consecutive stations from WGS84 lat/lon
  const headings = [];
  for (let i = 0; i < codes.length - 1; i++) {
    const a = getStation(codes[i]), b = getStation(codes[i + 1]);
    const [e, n] = enu(b.lat, b.lon, a.lat, a.lon);
    headings.push(Math.atan2(-n, e)); // match Path heading convention (x = cos(h), z = sin(h) where -z = north)
  }

  // Assemble horizontal geometry segments from true bearings with smooth transition curves at every intermediate station
  const segs = [];
  const LEAD = Math.max(950, Math.ceil(reach[0] / 10) * 10 + 130);
  segs.push([LEAD, 0]);
  const stationS = [LEAD];
  let curS = LEAD;

  for (let i = 0; i < edges.length; i++) {
    const L = legsM[i];
    const nextH = i < edges.length - 1 ? headings[i + 1] : headings[i];
    const dH = clamp(wrapAngle(nextH - headings[i]), -0.42, 0.42);
    const curveLen = Math.abs(dH) > 0.025 ? 700 : 0;
    const midStraight = Math.max(1200, L - curveLen);
    // the open line is long now: every few kilometres it bends a little aside and back again, as real lines do round fields and villages
    const wild = midStraight - reach[i] - reach[i + 1] - 1300, bends = edges[i].corridorId === 'kalka_shimla' ? 0 : Math.floor(wild / 5200);
    if (bends > 0) {
      const lead = reach[i] + 450, part = (wild + 400) / bends; let used = lead; segs.push([lead, 0]);
      for (let k = 0; k < bends; k++) {
        const h = Math.abs(Math.sin((codes[i].charCodeAt(0) * 7 + codes[i + 1].charCodeAt(0) * 13 + k * 5.3) * 12.9898) * 43758.5453) % 1, turn = (h < 0.5 ? -1 : 1) * (0.07 + 0.2 * Math.abs(h - 0.5)), arc = Math.round(520 + 900 * h), flat = Math.max(200, Math.round((part - 2 * arc) * 0.4)), rest = Math.round(part - 2 * arc - flat);
        segs.push([arc, turn / arc], [flat, 0], [arc, -turn / arc], [Math.max(0, rest), 0]); used += 2 * arc + flat + Math.max(0, rest);
      }
      segs.push([midStraight - used, 0]);
    } else segs.push([midStraight, 0]);
    curS += midStraight;
    if (curveLen > 0) {
      const k = dH / curveLen;
      segs.push([curveLen, k]);
      curS += curveLen;
    }
    stationS.push(curS);
  }
  const TAIL = Math.max(950, Math.ceil(reach[reach.length - 1] / 10) * 10 + 330);
  segs.push([TAIL, 0]);

  // Grades, bridges, tunnels, crossings, roads, villages, landmarks, biomes
  const grades = [];
  const bridges = [];
  const tunnels = [];
  const limits = [];
  const crossings = [];
  const roads = [];
  const villages = [];
  const landmarks = [];
  const biomes = [];

  const svcStopMap = svc ? new Map(svc.stops.map((st) => [st.code, st])) : new Map();

  // Distribute timetable kilometres across pass-through locations between
  // successive calls. Keep compressed 3D track metres independent of mileage.
  // A custom all-stops run on the same alignment should report the same
  // distance as its express counterpart without copying its boarding rules.
  let mileposts = svcStopMap;
  if (!svc && !stopCodes) {
    const reference = directServicesBetween(from, to).find(d => {
      if (d.service.confidence !== 'published') return false;
      const path = INDIA_RAIL_GRAPH.expandStopsToPhysicalRoute(d.stops.map(st => st.code));
      return path?.stations.length === codes.length && codes.every((code, j) => path.stations[j] === code);
    });
    if (reference) mileposts = new Map(reference.stops.map(st => [st.code, st]));
  }
  const mileage = [0];
  let anchor = 0;
  for (let i = 1; i < codes.length; i++) {
    mileage[i] = mileage[i - 1] + edges[i - 1].km;
    if (!mileposts.has(codes[i])) continue;
    const end = mileposts.get(codes[i]).km - mileposts.get(from).km;
    const factor = (end - mileage[anchor]) / (mileage[i] - mileage[anchor]);
    for (let j = anchor + 1; j <= i; j++) mileage[j] = mileage[anchor] + (mileage[j] - mileage[anchor]) * factor;
    anchor = i;
  }
  const distanceKm = Math.round(mileage.at(-1));
  const stations = codes.map((code, idx) => {
    const rec = getStation(code);
    const schedInfo = svcStopMap.get(code) || null;
    const sz = sizeForCategory(rec.category);
    const reg = ['PUNE','TGN'].includes(code)?'deccan':
      rec.state==='Gujarat' && rec.region==='gangetic'?'deccan':rec.region||'gangetic';
    if (idx === 0 || biomes[biomes.length - 1].region !== reg) {
      const span=idx ? stationS[idx]-stationS[idx-1] : 0;
      biomes.push({s:idx ? stationS[idx]-span*.5 : 0, region:reg, blend:Math.max(1,Math.min(3600,span*.46))});
    }
    return {
      id: code,
      code,
      name: rec.name,
      state: rec.state, lat:rec.lat, lon:rec.lon,
      zone: rec.zone,
      hi: rec.hi,
      reg: rec.reg,
      script: rec.script || 'dev',
      s: stationS[idx],
      size: sz === 'terminal' || sz === 'junction' ? 'major' : sz === 'halt' ? 'small' : sz === 'suburban' ? 'medium' : sz,
      category: rec.category,
      platforms: rec.platforms || 4,
      nLines: Math.min(24, Math.max(2, rec.platforms || 4)),
      style: rec.style || 'brick',
      region: reg,
      realKm: Math.round(mileage[idx]),
      scheduled: scheduledSet.has(code),
      arr: schedInfo?.arr || null,
      dep: schedInfo?.dep || null,
      halt: schedInfo?.halt ?? (scheduledSet.has(code) ? 3 : 0),
    };
  });

  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const sA = stationS[i], sB = stationS[i + 1], midS = (sA + sB) / 2, lenS = sB - sA;
    // what stands beside the line comes again every few kilometres; near the stations it is the town that decides
    const parts = Math.max(1, Math.round((lenS - 3200) / 5200)), from = parts > 1 ? 1500 : 0, step = (lenS - 2 * from) / parts;
    // Grade profile per hop
    if (e.mountain) {
      const regA = getStation(e.from)?.region, regB = getStation(e.to)?.region;
      const climb = regB === 'himalaya' ? 16 : regA === 'himalaya' ? -15 : 8;
      grades.push([lenS, climb]);
      for (let j = 0; j < parts; j++) { const m = sA + from + step * (j + 0.5), h = parts > 1 ? 185 + 330 * (((i * 5 + j * 3) % 7) / 7) : 185; tunnels.push({ s0: Math.round(m - 175 - h), s1: Math.round(m - 175 + h) }); }
      limits.push({ s0: Math.round(sA + 450), s1: Math.round(sB - 450), v: 65 });
    } else {
      grades.push([lenS, (i % 3 === 1 ? 1.2 : i % 3 === 2 ? -1.0 : 0)]);
    }

    if (e.river) {
      bridges.push({
        s: Math.round(midS + 260),
        len: Math.min(540, Math.max(140, e.river.len || 280)),
        type: e.river.type || 'truss',
        depth: e.river.depth || 13,
        name: e.river.name,
      });
      limits.push({ s0: Math.round(midS + 60), s1: Math.round(midS + 460), v: 110 });
    }
    for (let j = 0; j < parts; j++) {
      const a = sA + from + step * j, b = a + step, m = (a + b) / 2, q = i + j, open = !e.river || Math.abs(m - midS - 260) > 900;
      if (!e.mountain && lenS > 3200 && q % 2 === 0 && open) bridges.push({ s: Math.round(m), len: 65 + (q % 3) * 20, type: 'canal', depth: 5 }); // a mountain hop has its tunnel there
      if (!e.mountain && lenS > 2800) {
        const c = Math.round(a + step * 0.28); if (!e.river || Math.abs(c - midS - 260) > 500) crossings.push(c);
        if (parts === 1) roads.push([Math.round(sA + 700), Math.round(sB - 700), i % 2 === 0 ? -82 : 84]);
        else if (open && (q * 7) % 5 < 3) roads.push([Math.round(a + 400), Math.round(b - 400), q % 2 === 0 ? -82 : 84]);
      }
      villages.push([Math.round(a + step * 0.68), q % 2 === 0 ? 250 : -250]);
    }
    if (i % 3 === 0) landmarks.push({ type: e.mountain ? 'waterfall' : getStation(e.from)?.region === 'rajasthan' ? 'fort' : 'temple', s: Math.round(midS - 300), d: i % 2 === 0 ? -240 : 250 });
  }
  grades.push([LEAD + TAIL, 0]);
  landmarks.push({ type: 'pylons', s: 0, d: 185 });

  const first = stations[0], last = stations[stations.length - 1];
  const vmax = svc ? svc.vmax : Math.min(...edges.map((e) => e.vmax || 110));
  const title = svc
    ? `${svc.number} ${svc.name}`
    : `${first.name} – ${last.name} Corridor`;

  const depTime = first.dep ? (parseTimeMin(first.dep) ?? 600) / 60 : 9.5;

  return {
    id: `net:${svc ? svc.number : 'custom'}:${first.code}-${last.code}`,
    dynamic: true, synth: { serviceNumber, formation, fromCode: from, toCode: to, stopCodes, scaleMode }, // enough to build the same route again
    name: title,
    region: biomes.length > 1 ? 'grand' : first.region,
    biomes: biomes.length > 1 ? biomes : undefined,
    double: phys.double,
    electrified: phys.electrified,
    from: first.name,
    to: last.name,
    fromCode: first.code,
    toCode: last.code,
    realDistanceKm: distanceKm,
    changeAtKalka,
    stopPattern: svc ? svc.number : allStops ? 'All stations' : 'Custom',
    lineSpeed: vmax,
    unlock: { rank: 0 },
    desc: svc
      ? `${svc.category} (${svc.days.join(', ')}) · ${stations.filter((s) => s.scheduled).length} scheduled stops across ${stations.length} corridor stations (${distanceKm} km).`
      : `Approximate railway corridor connecting ${first.name} (${first.code}) to ${last.name} (${last.code}) via ${stations.length - 2} intermediate stations (${distanceKm} km).`,
    difficulty: edges.some((e) => e.mountain) ? 'Hard' : phys.distanceKm > 800 ? 'Medium' : 'Easy',
    weather: edges.some((e) => e.mountain) ? 'snow' : 'clear',
    time: depTime,
    service: svc,
    segs,
    grades,
    stations,
    scheduledStopIndices: stations.map((s, idx) => (s.scheduled ? idx : -1)).filter((x) => x >= 0),
    crossings,
    bridges,
    tunnels,
    limits,
    roads,
    villages,
    landmarks,
  };
}
