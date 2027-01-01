// AI railway traffic on the network: trains with timetables and stopping patterns, a dispatcher that allocates
// platforms, sets interlocked routes, holds slow trains on loops for faster ones and crosses opposing trains on
// single line, plus spawning at the network boundaries and pooled, distance-based rendering.
//
//   NetTrain (base) / AITrainController / PlayerTrain
//   TrainTimetableManager   services, stopping patterns, scheduled times
//   StationManager / PlatformManager   platform occupancy, line-clear promises, announcements
//   RailwayDispatcher       route requests, platform choice, precedence, single-line crossings
//   TrainSpawnManager       warm start (trains already out on the line) and boundary entries
//   TrainTrafficManager     owns all of the above for a session, plus visuals (full consists near, proxies far)
import { THREE, V3, clamp, rng } from '../lib/util.js';
import { buildConsistGen } from '../trains/database.js';
import { TrainOnTrack, mergeStatic, cloneConsist } from '../game/train.js';
import { buildConsist, FORMATIONS } from '../trains/database.js';
import { speedLimitAt } from '../world/route.js';
import { LINE_D } from './network.js';
import { TRAIN_SERVICES } from '../data/TrainServiceDatabase.js';

export const CATS = {
  vb: { label: 'Vande Bharat', formation: 'vb', pri: 9, vmax: 130, acc: 0.6, dec: 0.7, dwell: 30, stops: 'major' },
  tejas: { label: 'Tejas Express', formation: 'tejas', loco: 'wap5', pri: 9, vmax: 130, acc: 0.42, dec: 0.6, dwell: 30, stops: 'major' },
  rajdhani: { label: 'Rajdhani', formation: 'rajdhani', loco: 'wap7', pri: 8, vmax: 130, acc: 0.36, dec: 0.55, dwell: 35, stops: 'major' },
  shatabdi: { label: 'Shatabdi', formation: 'shatabdi', loco: 'wap5', pri: 8, vmax: 130, acc: 0.4, dec: 0.6, dwell: 30, stops: 'major' },
  humsafar: { label: 'Humsafar', formation: 'humsafar', loco: 'wap7', pri: 7, vmax: 120, acc: 0.35, dec: 0.55, dwell: 35, stops: 'major' },
  superfast: { label: 'Superfast', formation: 'duronto', loco: 'wap7', pri: 7, vmax: 120, acc: 0.34, dec: 0.55, dwell: 35, stops: 'major' },
  express: { label: 'Express', formation: 'garibrath', loco: 'wap7', pri: 6, vmax: 110, acc: 0.32, dec: 0.55, dwell: 40, stops: 'medium' },
  intercity: { label: 'Intercity', formation: 'passenger', loco: 'wap7', livery: 'icfblue', pri: 5, vmax: 110, acc: 0.34, dec: 0.55, dwell: 35, stops: 'medium' },
  passenger: { label: 'Passenger', formation: 'passenger', loco: 'wdm3a', livery: 'icfbrown', maxCars: 14, pri: 4, vmax: 90, acc: 0.3, dec: 0.5, dwell: 30, stops: 'all' },
  memu: { label: 'MEMU Local', formation: 'memu', pri: 4, vmax: 100, acc: 0.58, dec: 0.72, dwell: 25, stops: 'all' },
  demu: { label: 'DEMU Local', formation: 'demu', pri: 4, vmax: 100, acc: 0.45, dec: 0.65, dwell: 25, stops: 'all' },
  local: { label: 'Local', formation: 'passenger', loco: 'wap7', livery: 'icfblue', maxCars: 8, pri: 3, vmax: 80, acc: 0.45, dec: 0.6, dwell: 25, stops: 'all' },
  container: { label: 'Container Freight', formation: 'container', loco: 'wag12b', maxCars: 45, pri: 3, vmax: 85, acc: 0.25, dec: 0.42, dwell: 0, stops: 'none' },
  freight: { label: 'Freight', formation: 'freight', loco: 'wag9', pri: 2, vmax: 65, acc: 0.16, dec: 0.35, dwell: 0, stops: 'none' },
  superfreight: { label: 'WAG-12B Coal Freight', formation: 'superfreight', loco: 'wag12b', maxCars: 72, pri: 2, vmax: 75, acc: 0.22, dec: 0.38, dwell: 0, stops: 'none' },
  goods: { label: 'Goods', formation: 'freight', loco: 'wdg4', maxCars: 42, pri: 1, vmax: 55, acc: 0.14, dec: 0.32, dwell: 0, stops: 'none' },
};
// No train stands at a platform longer than this (s): dwell, overtaking holds and the starter all fit inside it.
const STOP_MAX = 60;
// The player never waits longer than this (s) stopped at a red signal: the controller sorts the route out by then.
const RED_MAX = 50;
// dispatch order: a train that has stood at a platform for 35 s or more goes first, so its starter clears in time
// does the player's train call at station i? Everywhere else it runs through (a session without the list calls everywhere)
const calls = (S, i) => !S.required || S.required.includes(i) && !(S.skipped && S.skipped.has(i));
// A train this near (m) can be seen: it is never taken off the line, the player waits for it
const SEEN = 1700;
const TEST_REACH = 6000; // how far ahead (m) the road of the test train is made ready: 43 seconds at 500 km/h
const effPri = (t, now) => (t.pri || 0) + (t.platformSince != null && now - t.platformSince > 35 ? 20 : 0);
const visKey = (c) => `${c.formation}|${c.loco || ''}|${c.livery || ''}|${c.maxCars || ''}`;
// vehicle lengths of each rake (measured from the builders), so trains run, occupy track and draw as proxies
// without building their full models; full models are built only for the nearest trains
const LHB = 24.4, ICF = 22.3, BOXN = 10.71, BLC = 13.6, WAP7 = 20.56, WAG9 = 20.56, WAG12B = 19.15, WAP5 = 18.16, WDM = 17.13, WDG4 = 21.24, MEMU = 22.3;
// rake lengths follow the real formations in database.js
const nCars = (f) => FORMATIONS[f].cars.length;
const SPEC = {
  vb: [25, ...Array(nCars('vb') - 2).fill(24), 25],
  memu: Array(nCars('memu')).fill(MEMU),
  demu: [24.1, ...Array(nCars('demu') - 2).fill(23.4), 24.1],
  tejas: [WAP5, ...Array(nCars('tejas')).fill(LHB)],
  rajdhani: [WAP7, ...Array(nCars('rajdhani')).fill(LHB)],
  shatabdi: [WAP5, ...Array(nCars('shatabdi')).fill(LHB)],
  humsafar: [WAP7, ...Array(nCars('humsafar')).fill(LHB)],
  duronto: [WAP7, ...Array(nCars('duronto')).fill(LHB)],
  garibrath: [WAP7, ...Array(nCars('garibrath')).fill(LHB)],
  passenger: [WAP7, ...Array(nCars('passenger')).fill(ICF)],
  container: [WAG12B, WAG12B, ...Array(nCars('container')).fill(BLC)],
  freight: [WAG9, WAG9, ...Array(nCars('freight')).fill(BOXN)],
  superfreight: [WAG12B, WAG12B, ...Array(nCars('superfreight')).fill(BOXN)],
};
function specOf(c) {
  let L = SPEC[c.formation] || SPEC.passenger;
  const locoUnits = c.loco === 'wag12b' ? [WAG12B, WAG12B] : [c.loco === 'wdm3a' ? WDM : c.loco === 'wdg4' ? WDG4 : c.loco === 'wap5' ? WAP5 : WAP7];
  if (c.formation === 'passenger') L = [...locoUnits, ...Array(c.maxCars || nCars('passenger')).fill(ICF)];
  else if (c.formation === 'freight' && c.maxCars) L = [...(c.loco === 'wag12b' ? locoUnits : [locoUnits[0], locoUnits[0]]), ...Array(c.maxCars).fill(BOXN)];
  else if (c.formation === 'superfreight') L = [WAG12B, WAG12B, ...Array(c.maxCars || nCars('superfreight')).fill(BOXN)];
  else if (c.formation === 'container') L = [...locoUnits, ...Array(c.maxCars || nCars('container')).fill(BLC)];
  const off = []; let a = 0; for (const l of L) { off.push(a + l / 2); a += l; } return { lengths: L, offsets: off, length: a };
}
const MAX_FULL = 2;
// [number, name, category] per direction (+1 = increasing chainage). Names and numbers follow real services on these corridors; layouts are fictionalised.
const SERVICES = {
  punjab: {
    dn: [['12014', 'Amritsar–New Delhi Shatabdi', 'shatabdi'], ['22488', 'Amritsar–New Delhi Vande Bharat', 'vb'], ['12460', 'Amritsar–New Delhi Intercity', 'intercity'], ['12904', 'Golden Temple Mail', 'express'], ['54614', 'Amritsar–Jalandhar Passenger', 'passenger'], ['12426', 'Jammu Tawi Rajdhani', 'rajdhani'], ['64552', 'Amritsar–Jalandhar MEMU', 'memu'], ['12054', 'Jan Shatabdi', 'superfast']],
    up: [['12013', 'New Delhi–Amritsar Shatabdi', 'shatabdi'], ['22487', 'New Delhi–Amritsar Vande Bharat', 'vb'], ['12459', 'New Delhi–Amritsar Intercity', 'intercity'], ['12903', 'Golden Temple Mail', 'express'], ['54613', 'Jalandhar–Amritsar Passenger', 'passenger'], ['12053', 'Jan Shatabdi', 'superfast'], ['64551', 'Jalandhar–Amritsar MEMU', 'memu']],
    branch: [['74631', 'Pathankot–Amritsar DEMU', 'demu'], ['74632', 'Amritsar–Pathankot DEMU', 'demu']],
  },
  rajasthan: {
    dn: [['12015', 'Ajmer Shatabdi', 'shatabdi'], ['20978', 'Delhi Cantt–Ajmer Vande Bharat', 'vb'], ['12958', 'Swarna Jayanti Rajdhani', 'rajdhani'], ['19708', 'Aravali Express', 'express'], ['59809', 'Jaipur–Phulera Passenger', 'passenger'], ['12988', 'Sealdah–Ajmer Superfast', 'superfast']],
    up: [['12016', 'Ajmer Shatabdi', 'shatabdi'], ['20977', 'Ajmer–Delhi Cantt Vande Bharat', 'vb'], ['12957', 'Swarna Jayanti Rajdhani', 'rajdhani'], ['19707', 'Aravali Express', 'express'], ['59810', 'Phulera–Jaipur Passenger', 'passenger'], ['12987', 'Ajmer–Sealdah Superfast', 'superfast']],
    branch: [],
  },
  ghats: {
    dn: [['12124', 'Deccan Queen', 'superfast'], ['12128', 'Pune–Mumbai Intercity', 'intercity'], ['22226', 'Solapur–Mumbai Vande Bharat', 'vb'], ['11008', 'Deccan Express', 'express'], ['12126', 'Pragati Express', 'superfast'], ['51318', 'Pune–Karjat Passenger', 'passenger']],
    up: [['12123', 'Deccan Queen', 'superfast'], ['12127', 'Mumbai–Pune Intercity', 'intercity'], ['22225', 'Mumbai–Solapur Vande Bharat', 'vb'], ['11007', 'Deccan Express', 'express'], ['12125', 'Pragati Express', 'superfast'], ['51317', 'Karjat–Pune Passenger', 'passenger']],
    branch: [['KP-21', 'Khopoli–Pune local', 'local'], ['KP-22', 'Pune–Khopoli local', 'local']],
  },
  konkan: {
    dn: [['22120', 'Karmali–Mumbai Tejas', 'tejas'], ['22230', 'Madgaon–CSMT Vande Bharat', 'vb'], ['10104', 'Mandovi Express', 'humsafar'], ['10112', 'Konkan Kanya Express', 'express'], ['50104', 'Ratnagiri–Sawantwadi Passenger', 'passenger']],
    up: [['22119', 'Mumbai–Karmali Tejas', 'tejas'], ['22229', 'CSMT–Madgaon Vande Bharat', 'vb'], ['10103', 'Mandovi Express', 'humsafar'], ['10111', 'Konkan Kanya Express', 'express'], ['50103', 'Sawantwadi–Ratnagiri Passenger', 'passenger']],
    branch: [['50108', 'Madgaon–Sawantwadi Passenger', 'passenger'], ['50107', 'Sawantwadi–Madgaon Passenger', 'passenger']],
  },
  himalaya: {
    dn: [['52455', 'Himalayan Queen', 'passenger'], ['52451', 'Shivalik Deluxe Express', 'passenger'], ['72453', 'Kalka–Shimla DEMU', 'demu']],
    up: [['52456', 'Himalayan Queen', 'passenger'], ['52452', 'Shivalik Deluxe Express', 'passenger'], ['72454', 'Shimla–Kalka DEMU', 'demu']],
    branch: [],
  },
  gangetic: {
    dn: [['12302', 'Howrah Rajdhani', 'rajdhani'], ['22436', 'New Delhi–Varanasi Vande Bharat', 'vb'], ['22539', 'Prayagraj–DDU Tejas', 'tejas'], ['22466', 'Humsafar Express', 'humsafar'], ['63234', 'Prayagraj–DDU MEMU', 'memu'], ['12418', 'Prayagraj Express', 'superfast']],
    up: [['12301', 'Howrah Rajdhani', 'rajdhani'], ['22435', 'Varanasi–New Delhi Vande Bharat', 'vb'], ['22540', 'DDU–Prayagraj Tejas', 'tejas'], ['22465', 'Humsafar Express', 'humsafar'], ['63233', 'DDU–Prayagraj MEMU', 'memu'], ['12417', 'Prayagraj Express', 'superfast']],
    branch: [['63236', 'Patna–DDU MEMU', 'memu'], ['63235', 'DDU–Patna MEMU', 'memu']],
  },
  grand: {
    dn: [['12302', 'New Delhi–Howrah Rajdhani', 'rajdhani'], ['22302', 'Sealdah Vande Bharat', 'vb'], ['12011', 'Kalka–Shimla Shatabdi', 'shatabdi'], ['12988', 'Ajmer–Sealdah Superfast', 'superfast'], ['12314', 'Sealdah Rajdhani', 'rajdhani'], ['22436', 'Varanasi Vande Bharat', 'vb'], ['63234', 'Kanpur–Patna MEMU', 'memu'], ['CON-1', 'DFCC Container', 'container'], ['COL-1', 'Dhanbad–Dadri Coal', 'superfreight']],
    up: [['12301', 'Howrah–New Delhi Rajdhani', 'rajdhani'], ['22301', 'Sealdah Vande Bharat', 'vb'], ['12012', 'Kalka–New Delhi Shatabdi', 'shatabdi'], ['12987', 'Sealdah–Ajmer Superfast', 'superfast'], ['12313', 'Sealdah–New Delhi Rajdhani', 'rajdhani'], ['22435', 'Varanasi–NDLS Vande Bharat', 'vb'], ['63233', 'Patna–Kanpur MEMU', 'memu'], ['CON-2', 'JNPT Container', 'container'], ['FR-1', 'Eastern Goods', 'freight']],
    branch: [],
  },
};
export const DENSITY = { low: { label: 'Low traffic', perHour: 4, cap: 4 }, normal: { label: 'Normal traffic', perHour: 7, cap: 6 }, busy: { label: 'Busy traffic', perHour: 10, cap: 8 }, vbusy: { label: 'Very busy traffic', perHour: 14, cap: 11 } };

/* ---------------- trains ---------------- */
let NEXT_ID = 1;
export class NetTrain {
  constructor(tm, o) {
    this.tm = tm; this.net = tm.net; this.id = o.id || 'T' + NEXT_ID++; Object.assign(this, o);
    this.path = []; this.occ = new Set(); this.tokens = new Set(); this.v = this.v || 0; this.reason = ''; this.served = new Set(); this.holdFor = null; this.holdsTaken = 0; this.promise = null;
  }
  get tail() { return this.head - this.dir * this.length; }
  get line() { const s = this.sectionAt(this.head); return s ? s.line : null; }
  sectionAt(s) { for (const sec of this.path) if (s >= sec.s0 - 0.01 && s <= sec.s1 + 0.01) return sec; return null; }
  latAt(s) {
    const sec = this.sectionAt(s); if (sec) return sec.d(s);
    if (!this.path.length) return 0; const a = this.path[0], b = this.path[this.path.length - 1];
    const lo = Math.min(a.s0, b.s0) < Math.min(a.s1, b.s1) ? (a.s0 < b.s0 ? a : b) : a, hi = a.s1 > b.s1 ? a : b;
    return s < lo.s0 ? lo.d(lo.s0) : hi.d(hi.s1);
  }
  pathEndS() { const l = this.path[this.path.length - 1]; return this.dir > 0 ? l.s1 : l.s0; }
  appendRoute(secs) { for (const sec of secs) if (!this.path.includes(sec)) this.path.push(sec); }
  // unique continuations and automatic blocks (when their signal is off) join the path; controlled signals wait for the dispatcher
  extend() {
    const net = this.net;
    for (let g = 0; g < 16 && this.path.length; g++) {
      const last = this.path[this.path.length - 1]; if ((this.pathEndS() - this.head) * this.dir > (this.reach || 2600)) return;
      const sg = net.sigAtExit(last, this.dir);
      if (sg) { if (sg.kind === 'auto' && sg.aspect !== 'R' && sg.block) { this.appendRoute(sg.block); continue; } return; }
      const nx = (this.dir > 0 ? last.next : last.prev).filter((n) => n.allows(this.dir));
      if (nx.length === 1) { this.path.push(nx[0]); continue; }
      return;
    }
  }
  nextSignal() {
    for (const sec of this.path) { const b = this.dir > 0 ? sec.s1 : sec.s0; if ((b - this.head) * this.dir < 0.3) continue; const sg = this.net.sigAtExit(sec, this.dir); if (sg) return { sig: sg, dist: (b - this.head) * this.dir }; }
    return null;
  }
  // controlled signal at the end of the known path (the next thing the dispatcher must clear)
  pendingSignal() { if (!this.path.length) return null; const last = this.path[this.path.length - 1], sg = this.net.sigAtExit(last, this.dir); return sg && sg.kind !== 'auto' && !sg.route ? sg : null; }
  // signals the head crossed this step (dispatcher puts controlled ones back to danger)
  crossed(prev) {
    const out = [];
    for (const sec of this.path) { const b = this.dir > 0 ? sec.s1 : sec.s0; if ((b - prev) * this.dir > 0 && (b - this.head) * this.dir <= 0) { const sg = this.net.sigAtExit(sec, this.dir); if (sg) { sg.passAspect = sg.aspect; out.push(sg); } } }
    return out;
  }
  passSignals(list) { for (const sg of list) if (sg.kind !== 'auto' && sg.route && sg.route.train === this.id) this.net.routes.passed(sg); }
  secLimitAt(s) { const sec = this.sectionAt(s); return sec ? sec.vmax : 999; }
  stationAhead() {
    const sts = this.net.stations; let best = null;
    for (const r of sts) { const d = (r.st.s - this.head) * this.dir; if (d > -r.st.platLen / 2 - 40 && (!best || d < best.d)) best = { r, d }; }
    return best;
  }
}

export class AITrainController extends NetTrain {
  constructor(tm, o) { super(tm, o); this.cat = CATS[o.cat]; this.state = 'run'; this.dwellT = 0; this.vmaxMs = this.cat.vmax / 3.6; }
  stopsAt(i) { return this.stops.has(i); }
  stopPoint(rec) { return this.dir > 0 ? rec.st.stop : rec.st.s0 + 18; }
  // where this train must come to a stand next (station stop on its platform, or the end of its authority)
  authority() {
    const net = this.net, last = this.path[this.path.length - 1], end = this.pathEndS(), sg = net.sigAtExit(last, this.dir);
    let dist = net.isEdge(last, this.dir) && !sg ? Infinity : (end - this.head) * this.dir - (sg ? 9 : 5);
    const nx = this.nextStation();
    if (nx && this.path.some((sec) => sec.station === nx.index && sec.platform)) dist = Math.min(dist, (this.stopPoint(nx) - this.head) * this.dir);
    return dist;
  }
  nextStation() { let best = null; for (const r of this.net.stations) { if (!this.stopsAt(r.index) || this.served.has(r.index)) continue; const d = (this.stopPoint(r) - this.head) * this.dir; if (d > -30 && (!best || d < best.d)) best = { r, d }; } return best ? best.r : null; }
  speedCap() {
    const R = this.net.route, lay = this.net.layout; let v = this.vmaxMs;
    for (const sec of this.occ) v = Math.min(v, sec.vmax / 3.6);
    v = Math.min(v, speedLimitAt(R, lay, this.head) / 3.6, speedLimitAt(R, lay, this.tail) / 3.6);
    const b = this.cat.dec;
    for (let k = 50; k <= 1400; k += 50) { const s = this.head + this.dir * k, lim = Math.min(this.secLimitAt(s), speedLimitAt(R, lay, s)) / 3.6; v = Math.min(v, Math.sqrt(lim * lim + 2 * b * (k - 5))); }
    return v;
  }
  update(dt) {
    if (this.state === 'stabled' || this.state === 'ended') return;
    const prev = this.head;
    if (this.state === 'dwell') {
      this.v = 0; this.dwellT -= dt;
      if (this.dwellT <= 0 && this.svc && this.svc.last === this.dwellAt) { this.state = 'ended'; this.served.add(this.dwellAt); this.holdFor = null; this.reason = 'Ends here'; this.platformSince = null; for (const [ln, id] of this.net.stations[this.dwellAt].promises) if (id === this.id) this.net.stations[this.dwellAt].promises.delete(ln); }
      else if (this.dwellT <= 0 && !this.holdFor) { this.served.add(this.dwellAt); this.state = 'run'; this.tm.stations.departed(this, this.dwellAt); }
      if (this.state === 'dwell' && this.holdFor && this.platformSince != null && this.tm.session.elapsed - this.platformSince > STOP_MAX - 8) { this.holdFor = null; this.reason = ''; }
    } else {
      const auth = this.authority(), cap = this.speedCap(), b = this.cat.dec;
      let vt = Math.min(cap, auth === Infinity ? cap : Math.sqrt(Math.max(0, 2 * b * Math.max(0, auth - 1.5))));
      if (auth < 1.2) vt = 0;
      if (this.v < vt) this.v = Math.min(vt, this.v + this.cat.acc * dt); else this.v = Math.max(vt, this.v - Math.max(b * 1.6, (this.v - vt) * 0.8) * dt);
      this.head += this.dir * this.v * dt;
      const nx = this.nextStation();
      if (nx && this.v < 0.05 && Math.abs(this.stopPoint(nx) - this.head) < 6 && this.path.some((sec) => sec.station === nx.index && sec.platform)) { this.state = 'dwell'; this.dwellAt = nx.index; this.dwellT = Math.min(STOP_MAX - 15, this.cat.dwell * (0.8 + Math.random() * 0.5)); this.platformSince = this.tm.session.elapsed; this.tm.stations.arrived(this, nx.index); }
    }
    const cr = this.crossed(prev); for (const sg of cr) if (sg.aspect === 'R' && !(sg.route && sg.route.train === this.id)) { const A = this.tm.audit || (this.tm.audit = { overlaps: 0, spads: 0, log: [] }); A.spads++; if (A.log.length < 12) A.log.push(`AI SPAD ${this.no} at ${sg.number}`); }
    this.passSignals(cr);
    this.net.occupancy.occupy(this);
    this.extend();
    if (this.v < 0.1 && this.state === 'run' && !this.reason) { const ns = this.nextSignal(); if (ns && ns.sig.aspect === 'R' && ns.dist < 60) this.reason = `Held at signal ${ns.sig.number}`; }
    if (this.v > 1) this.reason = this.reason && this.reason.startsWith('Held at signal') ? '' : this.reason;
    if (this.v > 1) this.platformSince = null;
  }
  readyFor(sg) {
    if (sg.kind === 'starter') {
      const rec = this.net.stations[sg.station];
      if (rec && this.stopsAt(rec.index) && !this.served.has(rec.index)) return false;
      if (this.holdFor) return false;
      // Avoid gridlock on single-line or tight junctions: don't enter main block until outgoing starter isn't obviously held
    }
    return true;
  }
  get name() { return `${this.no} ${this.title}`; }
}

export class PlayerTrain extends NetTrain {
  constructor(tm, o) { super(tm, { id: 'player', dir: 1, ...o }); this.isPlayer = true; this.stationLines = new Map(); }
  sync(s) {
    const prev = this.head; this.head = s;
    // teleports (menu demo loop, debugging): rebuild the path on the main line around the new position
    if (Math.abs(s - prev) > 60 || !this.sectionAt(s)) { this.net.occupancy.vacate(this); this.net.interlocking.releaseTokens(this); for (const sg of this.net.signals) if (sg.route && sg.route.train === this.id) sg.route = null; this.path = this.net.graph.sections.filter((x) => x.line === 'L1' && x.s1 > s - this.length - 5 && x.s0 < s + 5).sort((p, q) => p.s0 - q.s0); this.net.occupancy.occupy(this); this.extend(); return []; }
    // a driver who ran past the end of his authority still needs track under the train
    for (let g = 0; g < 6 && this.path.length && (this.pathEndS() - this.head) * this.dir < 2; g++) { const last = this.path[this.path.length - 1], nx = (this.dir > 0 ? last.next : last.prev).filter((n) => n.allows(this.dir)); if (!nx.length) break; this.path.push(nx.find((n) => n.line === last.line) || nx[0]); }
    const crossed = this.crossed(prev);
    this.net.occupancy.occupy(this); this.extend();
    return crossed;
  }
  readyFor(sg) {
    const S = this.tm.session;
    if (sg.kind === 'starter') {
      if (S.attract) return true;
      if (sg.station === S.fromIdx) { if (S.elapsed < S.departAt) return false; }
      else { const ss = S.stopState.get(sg.station); if (S.mustStop(sg.station) && !(ss && ss.done)) return false; }
      if (this.holdFor) return false;
    }
    return true;
  }
  get name() { return this.tm.session.consist.formation.name; }
}

/* ---------------- timetable ---------------- */
export class TrainTimetableManager {
  constructor(tm, routeId, clock, density, seed, at = 0) {
    this.tm = tm; this.list = []; const net = tm.net, r = rng(seed);
    // on a long line only the stretch round the player has trains: from lo to hi, which moves on with him. Beyond it nobody sees them
    const long = net.L > 52000, cut = (s) => { for (const x of net.stations) if (s > x.a0 - 900 && s < x.b0 + 900) return s < x.st.s ? x.a0 - 900 : x.b0 + 900; return s; };
    this.at = at; this.lo = long && at > 17000 ? Math.max(0, cut(at - 13000)) : 0; this.hi = long && at < net.L - 29000 ? Math.min(net.L, cut(at + 25000)) : net.L;
    const sts = net.stations.filter((x) => x.st.s >= this.lo && x.st.s <= this.hi), L = net.L, hasBranch = this.hi === L && net.stations.some((x) => x.junction);
    const whole = net.stations, stationCodes = new Set(whole.map((x) => x.st.code || x.st.id)), w0 = whole.indexOf(sts[0]), w1 = whole.indexOf(sts[sts.length - 1]);
    let pool = SERVICES[routeId];
    const stopMaps = new Map();
    if (!pool) {
      // Build corridor pool from real TRAIN_SERVICES touching >=2 stations on this corridor
      const matched = [];
      for (const s of TRAIN_SERVICES) {
        const hit = s.stops.filter((st) => stationCodes.has(st.code));
        if (hit.length >= 2) {
          const iA = whole.findIndex((x) => (x.st.code || x.st.id) === hit[0].code);
          const iB = whole.findIndex((x) => (x.st.code || x.st.id) === hit[hit.length - 1].code);
          if (sts.length && (Math.max(iA, iB) < w0 + 1 || Math.min(iA, iB) > w1 - 1)) continue; // it does not come through this stretch
          const dir = iB >= iA ? 1 : -1;
          matched.push({ dir, def: [s.number, s.name, s.catKey in CATS ? s.catKey : 'express', s.stopSet, s.category] });
          stopMaps.set(s.number, s.stopSet);
        }
      }
      const dn = matched.filter((m) => m.dir > 0).map((m) => m.def);
      const up = matched.filter((m) => m.dir < 0).map((m) => m.def);
      const firstSt = sts[0]?.st.name || whole[0]?.st.name || 'Origin', lastSt = sts[sts.length - 1]?.st.name || whole[whole.length - 1]?.st.name || 'Destination', own = 6 * (Math.floor(at / 9000) % 40);
      if (!dn.length) dn.push(...[0, 2, 4].flatMap((q) => [[String(12314 + own + q), `${firstSt}–${lastSt} Express`, 'superfast'], [String(63234 + own + q), `${firstSt}–${lastSt} MEMU`, 'memu']]));
      if (!up.length) up.push(...[0, 2, 4].flatMap((q) => [[String(12313 + own + q), `${lastSt}–${firstSt} Express`, 'superfast'], [String(63233 + own + q), `${lastSt}–${firstSt} MEMU`, 'memu']]));
      pool = { dn, up, branch: [] };
    }
    const per = DENSITY[density] || DENSITY.normal, gap = 3600 / (per.perHour * (net.double ? 1 : 0.6)); // single line carries fewer trains
    // a repeating pattern over a two-hour window around now: alternating directions, a freight every few slots
    let t = clock - 2700, k = 0, ci = { dn: 0, up: 0, br: 0 };
    while (t < clock + 5400) {
      const dir = k % 2 === 0 ? -1 : 1, side = dir > 0 ? 'dn' : 'up';
      let def;
      if (k % 5 === 3) {
        const useCont = net.route.electrified && r() < 0.45;
        const useW12 = net.route.electrified && r() < 0.45;
        def = ['', useCont ? 'CONCOR container freight' : useW12 ? 'WAG-12B mega coal' : 'BOXN coal goods', useCont ? 'container' : useW12 ? 'superfreight' : (!net.route.electrified || r() < 0.4) ? 'goods' : 'freight'];
      }
      else if (hasBranch && pool.branch.length && k % 7 === 5) def = pool.branch[(ci.br++) % pool.branch.length];
      else { const arr = pool[side]; def = arr[(ci[side]++) % arr.length]; }
      const branch = pool.branch.includes(def), cat = def[2], c = CATS[cat] || CATS.express;
      const no = def[0] || (cat === 'goods' || cat === 'freight' ? `${['N', 'E', 'C'][k % 3]}-${4100 + k * 7}` : String(10000 + k));
      // branch services run between the branch end and the far end of the main line through the junction platform
      const bdir = branch ? (def === pool.branch[0] ? -1 : 1) : dir;
      const entry = branch ? (bdir < 0 ? 'branch' : 'start') : dir > 0 ? 'start' : 'end';
      const exit = branch ? (bdir < 0 ? 'start' : 'branch') : dir > 0 ? 'end' : 'start';
      const forcedStops = def[3] || stopMaps.get(no);
      const stops = new Set();
      for (const s of whole) {
        const code = s.st.code || s.st.id, sz = s.st.size;
        if (forcedStops) { if (forcedStops.has(code)) stops.add(s.index); }
        else if (c.stops === 'all' || (c.stops === 'medium' && sz !== 'small') || (c.stops === 'major' && sz === 'major') || (branch && s.junction)) stops.add(s.index);
      }
      const svc = { no, title: def[1], category: def[4] || c.label, cat, dir: bdir, entry, exit, stops, tEntry: t + (r() - 0.5) * gap * 0.3, toBranch: branch && bdir > 0, fromBranch: branch && bdir < 0 };
      this.terminus(svc); svc.sched = this.schedule(svc);
      this.list.push(svc); t += gap * (0.75 + r() * 0.5); k++;
    }
    this.list.sort((a, b) => a.tEntry - b.tEntry);
  }
  // At a terminus trains come from a platform and stay at one: svc.from, svc.last = index of that station. Goods trains have no business there:
  // they come out of the next station (svc.yard) and are taken out behind it when nobody looks
  terminus(svc) {
    const net = this.tm.net, S = net.stations, n = S.length - 1, a = this.lo === 0 && S[0].st.dead < 0 ? 0 : null, z = this.hi === net.L && S[n].st.dead > 0 ? n : null, goods = !CATS[svc.cat].dwell && n > 2;
    const from = svc.entry === 'start' ? a : svc.entry === 'end' ? z : null, last = svc.exit === 'start' ? a : svc.exit === 'end' ? z : null;
    if (goods) { if (from !== null) svc.yard = from ? n - 1 : 1; if (last !== null) svc.out = last ? n - 1 : 1; } else if (from !== null) svc.from = from; if (last !== null) { svc.last = last; svc.stops.add(last); }
  }
  // planned times at each station from cruise running plus dwell (what "late" is measured against)
  schedule(svc) {
    const net = this.tm.net, c = CATS[svc.cat], L = this.hi, v = Math.min(c.vmax, net.route.lineSpeed) / 3.6 * 0.82, out = [];
    const startS = svc.entry === 'end' ? L : svc.entry === 'branch' ? L : this.lo;
    let t = svc.tEntry, s = startS;
    const order = net.stations.filter((x) => x.st.s >= this.lo && x.st.s <= L).sort((a, b) => (a.st.s - b.st.s) * svc.dir);
    for (const r of order) { const d = Math.abs(r.st.s - s); t += d / v; const stop = svc.stops.has(r.index); out.push({ i: r.index, arr: t, dep: t + (stop ? c.dwell : 0), stop }); t += stop ? c.dwell + 25 : 0; s = r.st.s; }
    out.exit = t + Math.abs((svc.exit === 'end' || svc.exit === 'branch' ? L : this.lo) - s) / v;
    return out;
  }
  // where the service should be at clock time t, from its plan
  planned(svc, t) {
    const net = this.tm.net, c = CATS[svc.cat], v = Math.min(c.vmax, net.route.lineSpeed) / 3.6 * 0.82, L = this.hi, sc = svc.sched;
    if (t < svc.tEntry || t > sc.exit) return null;
    let s = svc.entry === 'start' ? this.lo : L, tt = svc.tEntry; const first = svc.from ?? svc.yard, end = svc.last ?? svc.out, pos = (i) => net.stations[i].st.s; /* at a terminus it has not left yet, or its run is over: no train goes on through the building */
    for (const e of sc) { const st = net.stations[e.i].st; if (t <= e.arr) { const q = s + svc.dir * v * (t - tt); return first !== undefined && (q - pos(first)) * svc.dir < 0 ? svc.from !== undefined ? { s: pos(first), at: first } : null : { s: q, at: null }; } if (t <= e.dep) return { s: st.s, at: e.i }; if (e.i === end) return null; s = st.s; tt = e.dep; }
    return { s: s + svc.dir * v * (t - tt), at: null };
  }
}

/* ---------------- stations and platforms ---------------- */
export class StationManager {
  constructor(tm) { this.tm = tm; this.net = tm.net; }
  platformOf(train, i) { for (const sec of train.path) if (sec.station === i && sec.platform) return sec.platform; for (const sec of train.occ) if (sec.station === i && sec.platform) return sec.platform; return null; }
  occupants(i) { const out = {}; for (const sec of this.net.graph.sections) if (sec.station === i && sec.platform) { const h = sec.holder(); if (h) out[sec.platform] = h; } return out; }
  lineFree(i, line, train) {
    const M = (this.secs ||= new Map()), key = i + line; let L = M.get(key); if (!L) M.set(key, L = this.net.graph.sections.filter((sec) => sec.station === i && sec.line === line && sec.platform)); for (const sec of L) if (!sec.freeFor(train.id)) return false;
    const pr = this.net.stations[i].promises.get(line); return !pr || pr === train.id;
  }
  // single line "line clear": the next station reserves a line for an approaching train, always keeping one line
  // free for a crossing unless the train can run straight on through
  promise(train, j, depth = 0) {
    const rec = this.net.stations[j]; if (!rec) return true;
    for (const [, id] of rec.promises) if (id === train.id) return true;
    const pref = train.dir > 0 ? rec.dnLines : rec.upLines, need = (train.toBranch || train.fromBranch) && rec.junction ? [rec.outer] : pref;
    const used = rec.lines.filter((l) => !this.lineFree(j, l, train)).length, freeLn = need.find((l) => this.lineFree(j, l, train)); if (!freeLn) return false;
    if (rec.lines.length - used <= 1 && !train.isPlayer && !this.onward(train, j, depth) && !this.originFull(train)) return false; // the player may take the last line: whoever comes against him cannot enter the section without one
    rec.promises.set(freeLn, train.id); return true;
  }
  // a train standing at a station whose lines are all taken may have the last line ahead: moving it frees room
  originFull(train) {
    if (!train.head) return false;
    const rec = this.net.stations.find((r) => train.head > r.a0 && train.head < r.b0); if (!rec) return false;
    return rec.lines.every((l) => !this.lineFree(rec.index, l, { id: '__none' }));
  }
  // could this train leave station j straight away in its direction?
  onward(train, j, depth) {
    if (depth > 0) return false;
    const tok = this.net.tokens.find((t) => (train.dir > 0 ? t.from === j : t.to === j)); if (!tok) return true;
    if (tok.dir !== 0 && tok.dir !== train.dir) return false;
    const k = train.dir > 0 ? tok.to : tok.from; if (k === null || k === undefined) return true;
    const rec = this.net.stations[k]; return rec.lines.some((l) => this.lineFree(k, l, train)) && rec.lines.filter((l) => !this.lineFree(k, l, train)).length < rec.lines.length - 1;
  }
  arrived(train, i) { this.announce(train, i, 'arrive'); }
  departed(train, i) { const rec = this.net.stations[i]; for (const [ln, id] of rec.promises) if (id === train.id) rec.promises.delete(ln); this.announce(train, i, 'depart'); }
  announce(train, i, what) {
    const S = this.tm.session; if (S.attract || !S.app.audio.announce) return;
    const st = this.net.stations[i].st; if (Math.abs(S.s - st.s) > 650) return;
    const now = S.elapsed; if (this.lastAnn && now - this.lastAnn < 22) return; this.lastAnn = now;
    const pf = this.platformOf(train, i) || 1;
    S.app.audio.announce(what === 'depart' ? 'depart' : 'arrive', {
      number: train.no,
      name: train.title,
      category: (train.svc && train.svc.category) || '',
      platform: pf,
      station: st.name,
      stationHi: st.hi || st.name,
    });
  }
}

/* ---------------- dispatcher ---------------- */
export class RailwayDispatcher {
  constructor(tm) { this.tm = tm; this.net = tm.net; this.t = 0; }
  tick() {
    const now = this.tm.session.elapsed, trains = [...this.tm.all()].sort((a, b) => effPri(b, now) - effPri(a, now));
    for (const t of trains) {
      t.blockInfo = null;
      this.updateHold(t);
      const sg = t.pendingSignal(); if (!sg) continue;
      const dist = (sg.s - t.head) * t.dir; if (dist > 3000) continue;
      if (!t.readyFor(sg)) {
        if (t.holdFor) t.reason = t.holdFor.text;
        else if (t.isPlayer) {
          const S = this.tm.session;
          if (sg.station === S.fromIdx && S.elapsed < S.departAt) {
            t.blockInfo = { kind: 'depart', eta: Math.max(1, Math.ceil(S.departAt - S.elapsed)), text: `Departure hold` };
          } else {
            const ss = S.stopState.get(sg.station);
            if (ss && ss.arrived && !ss.done) {
              const need = S.stations[sg.station]?.halt ? Math.min(25, Math.max(15, S.stations[sg.station].halt * 3)) : 20;
              t.blockInfo = { kind: 'dwell', eta: Math.max(1, Math.ceil(need - ss.dwell)), text: `Scheduled halt` };
            }
          }
        }
        continue;
      }
      const cands = this.rank(t, sg, this.net.routes.candidates(sg));
      let fail = null, done = false;
      for (const c of cands) {
        const lc = this.lineClear(t, sg, c); if (!lc.ok) { fail = lc; continue; }
        const r = this.net.routes.set(sg, c, t);
        if (r.ok) { done = true; t.reason = ''; t.blockInfo = null; this.afterSet(t, sg, c); break; }
        fail = r;
      }
      if (!done) {
        t.reason = this.explain(t, sg, fail, cands.length);
        t.blockInfo = this.inspectBlock(sg, fail, cands);
      }
    }
  }
  // which lines a train may use at a station, best first
  rank(t, sg, cands) {
    const net = this.net, dbl = net.double, rec = net.stations[sg.station];
    if (sg.kind === 'home') {
      // own-direction platform lines, nearest the main line first (single line: up trains prefer the loop)
      let lines = !rec ? [] : t.dir > 0 ? [...rec.dnLines] : [...rec.upLines]; if (!dbl && t.dir < 0 && lines.includes('L2')) lines = ['L2', ...lines.filter((l) => l !== 'L2')];
      const stopping = t.isPlayer ? calls(this.tm.session, sg.station) : t.stopsAt && t.stopsAt(sg.station);
      if (!dbl && !stopping && t.dir < 0 && rec) lines = [...rec.lines];
      const needL3 = (t.toBranch || t.fromBranch) && rec && rec.junction; if (needL3) lines = [rec.outer];
      const loop = !needL3 && this.shouldLoop(t, rec, stopping);
      if (loop) { const alt = lines.filter((l) => l !== (dbl ? (t.dir > 0 ? 'L1' : 'L2') : 'L1') && rec.lines.includes(l)); if (alt.length) { lines = alt; t.loopFor = loop; } }
      const pr = [...(rec ? rec.promises : [])].find(([, id]) => id === t.id); if (pr) lines = [pr[0], ...lines.filter((l) => l !== pr[0])];
      return lines.flatMap((ln) => cands.filter((c) => c.line === ln && !c.branch && (rec ? this.tm.stations.lineFree(rec.index, ln, t) : true)));
    }
    if (sg.kind === 'starter') return cands.filter((c) => (t.toBranch && rec && rec.junction ? c.branch : !c.branch));
    return cands;
  }
  // slow train at a station with a faster train coming up behind: put it on a loop and hold it until overtaken
  shouldLoop(t, rec, stopping) {
    const key = t.isPlayer ? t.categoryKey : t.svc?.cat;
    if (!rec || !stopping || key === 'rajdhani' || (key === 'vb' && t.holdsTaken >= 1)) return null;
    let best = null;
    for (const f of this.tm.all()) {
      if (f === t || f.dir !== t.dir) continue;
      // A speed-restricted VB may yield once to a faster premium through service.
      if ((f.pri || 0) <= (t.pri || 0) && !(key === 'vb' && f.pri >= 8)) continue;
      if (f.isPlayer ? this.tm.session.mustStop(rec.index) : f.stopsAt(rec.index)) continue;
      if (f.v < 1.5 || (f.blockInfo && f.blockInfo.blockerId === t.id)) continue;
      if (f.isPlayer && this.tm.session.elapsed < this.tm.session.departAt) continue;
      const fv = f.isPlayer ? Math.min(this.tm.session.tr.vmax, this.net.route.lineSpeed) : f.cat.vmax, tv = t.isPlayer ? Math.min(this.tm.session.tr.vmax, this.net.route.lineSpeed) : t.cat.vmax;
      if (fv < tv + 15) continue;
      const gap = (t.head - f.head) * t.dir; if (gap < 250 || gap > 6000) continue;
      if (!best || gap < best.gap) best = { f, gap };
    }
    return best ? best.f : null;
  }
  afterSet(t, sg, c) {
    const rec = this.net.stations[sg.station];
    if (sg.kind === 'home' && rec) {
      rec.promises.forEach((id, ln) => { if (id === t.id) rec.promises.delete(ln); });
      if (t.loopFor && c.line !== (this.net.double ? (t.dir > 0 ? 'L1' : 'L2') : 'L1')) { const f = t.loopFor; t.holdFor = { train: f, station: rec.index, until: null, text: `Held on loop (PF ${c.platform}) for ${f.isPlayer ? 'your train' : f.name} to overtake` }; }
      t.loopFor = null;
      if (t.isPlayer) t.stationLines.set(rec.index, c.line);
    }
  }
  updateHold(t) {
    const h = t.holdFor; if (!h) return;
    const f = h.train, rec = this.net.stations[h.station];
    const far = t.dir > 0 ? rec.st.s1 + 60 : rec.st.s0 - 60;
    const fStalledBehind = f && this.tm.has(f) && f.v < 0.3 && (t.head - f.head) * t.dir > 0 && Math.abs(t.head - f.head) < 1600 && (t.stuck || 0) > 12;
    const atPlat = t.platformSince != null && this.tm.session.elapsed - t.platformSince > STOP_MAX - 8;
    const S = this.tm.session;
    // Reserving the loop can happen kilometres out. Only charge a halt once
    // the train comes to rest at its own stopping point.
    const target = t.isPlayer ? (S.stations?.[h.station]?.stop ?? rec.st.stop) : t.stopPoint(rec);
    const standing = t.isPlayer
      ? Math.abs(S.phys.v) < .001 && (Math.abs(t.head - target) <= (S.stopConfig?.acceptable ?? 3) || t.platformSince != null)
      : t.state === 'dwell' && t.dwellAt === h.station;
    const gone = !this.tm.has(f) || (f.tail - far) * t.dir > 0 || fStalledBehind ||
      (h.until != null && (S.elapsed >= h.until || atPlat));
    if (!gone && h.until == null && standing) {
      t.holdsTaken++;
      const budget = (t.categoryKey || t.svc?.cat) === 'vb' ? 30 : STOP_MAX - 8;
      h.until = S.elapsed + budget;
    }
    if (gone) { t.holdFor = null; if (t.reason === h.text) t.reason = ''; }
  }
  // single line: before entering a block section the train needs the token and a line at the next station
  lineClear(t, sg, c) {
    if (this.net.double || sg.kind !== 'starter') return { ok: true };
    const toks = this.net.interlocking.tokenFor(c.path); if (!toks.length) return { ok: true };
    for (const tok of toks) if (tok.dir !== 0 && tok.dir !== t.dir) return { ok: false, token: tok, by: [...tok.holders][0] };
    const j = t.dir > 0 ? toks[0].to : toks[0].from; if (j === null || j === undefined) return { ok: true };
    return this.tm.stations.promise(t, j) ? { ok: true } : { ok: false, reception: this.net.stations[j] };
  }
  explain(t, sg, fail, n) {
    const who = (id) => { const o = this.tm.byId(id); return o ? (o.isPlayer ? 'your train' : o.name) : 'another train'; };
    if (!fail) { const rec = this.net.stations[sg.station]; return sg.kind === 'home' && rec ? `Waiting for a free platform at ${rec.st.name}` : `Waiting at ${sg.number}`; }
    if (fail.token) return `Single line: waiting for ${who(fail.by)} to clear the section`;
    if (fail.reception) return `Waiting for a free line at ${fail.reception.st.name}`;
    if (fail.sw) return `Junction route set for ${who(fail.by)}`;
    if (fail.sec && fail.sec.platform && sg.kind === 'home') return `Platform ${fail.sec.platform} occupied by ${who(fail.by)}`;
    if (fail.sec) return `Route blocked by ${who(fail.by)}`;
    return `Waiting at ${sg.number}`;
  }
  inspectBlock(sg, fail, cands = []) {
    if (!fail) return { kind: 'wait', sig: sg, blockerId: null, blocker: null, cands };
    const blockerId = fail.by || (fail.token && [...fail.token.holders][0]) || (fail.sec && fail.sec.holder()) || null;
    const blocker = blockerId ? this.tm.byId(blockerId) : null;
    const kind = fail.token ? 'token' : fail.sw ? 'switch' : fail.reception ? 'reception' : 'block';
    return { kind, sig: sg, fail, blockerId, blocker, cands };
  }
}

/* ---------------- spawning ---------------- */
export class TrainSpawnManager {
  constructor(tm) { this.tm = tm; this.net = tm.net; }
  entryPath(svc) {
    const net = this.net, L = net.L;
    if (svc.entry === 'start') { const sec = net.section('L1', 0.5); return sec ? { path: [sec], head: 1, dir: 1 } : null; }
    if (svc.entry === 'end') { const sec = net.section(net.double ? 'L2' : 'L1', L - 0.5); return sec ? { path: [sec], head: L - 1, dir: -1 } : null; }
    const br = net.stations.find((r) => r.branchSec); return br ? { path: [br.branchSec], head: L - 1.5, dir: -1 } : null;
  }
  canPlace(path, head, len, dir, id) {
    const lo = Math.min(head, head - dir * len), hi = Math.max(head, head - dir * len);
    for (const sec of path) if (sec.s1 > lo && sec.s0 < hi && !sec.freeFor(id)) return false;
    for (const o of this.tm.all()) { const a = Math.min(o.head, o.tail), b = Math.max(o.head, o.tail); if (o.path.some((s) => path.includes(s)) && b > lo - 2800 && a < hi + 2800) return false; }
    return true;
  }
  // nobody can see what stands at station i or happens to it
  unseen(i) { const st = this.net.stations[i].st, c = this.tm.session.app.camera.position, p = this.net.path.world(st.s, 0, 0); return Math.hypot(p.x - c.x, p.z - c.z) > st.platLen / 2 + 900; }
  tryEntry(svc) {
    const T = this.tm.timetable; if (svc.from !== undefined) return this.unseen(svc.from) && this.placeAtStation(svc, svc.from, true);
    if (svc.yard !== undefined) { const r = this.net.stations[svc.yard]; for (let k = 0; k < 6; k++) { const s = svc.dir > 0 ? r.b0 + 500 + k * 650 : r.a0 - 500 - k * 650, q = this.net.path.world(clamp(s, 1, this.net.L - 1), 0, 0), c = this.tm.session.app.camera.position; if (Math.hypot(q.x - c.x, q.z - c.z) > 1600 && this.placeOnLine(svc, s)) return true; } return false; } if (svc.entry === 'start' ? T.lo > 0 : T.hi < this.net.L) { // out on the line, where nobody looks
      for (let k = 0; k < 6; k++) { const s = svc.dir > 0 ? T.lo + 400 + k * 650 : T.hi - 400 - k * 650; if (this.placeOnLine(svc, s)) return true; } return false;
    }
    const e = this.entryPath(svc); if (!e) return false;
    const cam = this.tm.session.app.camera.position, p = this.net.path.world(e.head, e.path[0].d(e.head), 0);
    if (Math.hypot(p.x - cam.x, p.z - cam.z) < 700) return false;
    const len = this.tm.lengthOf(svc.cat); if (!this.canPlace(e.path, e.head, len, e.dir, null)) return false;
    for (const sec of e.path) if (sec.token && sec.token.dir !== 0 && sec.token.dir !== e.dir) return false;
    const tok0 = e.path.find((x) => x.token)?.token, first = tok0 ? (e.dir > 0 ? tok0.to : tok0.from) : null;
    const probe = { id: 'probe', dir: e.dir, toBranch: svc.toBranch, fromBranch: svc.fromBranch };
    if (first !== null && first !== undefined && !this.tm.stations.promise(probe, first)) return false;
    const t = this.tm.addAI(svc, e.head, e.dir, e.path, 0); t.v = Math.min(CATS[svc.cat].vmax / 3.6 * 0.7, Math.sqrt(2 * CATS[svc.cat].dec * Math.max(0, t.authority() - 10)));
    for (const rec of this.net.stations) for (const [ln, id] of rec.promises) if (id === 'probe') rec.promises.set(ln, t.id);
    for (const sec of e.path) if (sec.token) { sec.token.dir = e.dir; sec.token.holders.add(t.id); t.tokens.add(sec.token); }
    return true;
  }
  // trains that are already out on the line when the session starts
  warmStart(clock) {
    const net = this.net, tt = this.tm.timetable;
    for (const svc of tt.list) {
      if (svc.tEntry > clock) continue;
      const p = tt.planned(svc, clock); if (!p) { svc.done = true; continue; }
      const placed = p.at !== null ? this.placeAtStation(svc, p.at) : this.placeOnLine(svc, p.s);
      svc.spawned = true; if (!placed) svc.done = true;
      if (this.tm.ai.length >= this.tm.cap) break;
    }
  }
  placeOnLine(svc, s) {
    const net = this.net, dir = svc.dir, line = svc.fromBranch && s > (net.stations.find((r) => r.junction)?.bDiv ?? 1e9) ? 'B' : dir > 0 ? 'L1' : net.double ? 'L2' : 'L1';
    if (net.stations.some((r) => s > r.a0 - 60 && s < r.b0 + 60)) return false; // inside station limits: leave it to the timetable
    { const tail = s - dir * this.tm.lengthOf(svc.cat); if (Math.min(s, tail) < net.lo || Math.max(s, tail) > net.hi) return false; } // beyond the buffers of a terminus there is no track
    const len = this.tm.lengthOf(svc.cat), head = clamp(s, 5, net.L - 5);
    const secs = net.graph.sections.filter((sec) => (sec.line === line || (line === 'B' && sec.kind === 'branch')) && sec.s1 > Math.min(head, head - dir * len) - 1 && sec.s0 < Math.max(head, head - dir * len) + 1).sort((a, b) => (a.s0 - b.s0) * dir);
    if (!secs.length || !this.canPlace(secs, head, len, dir, null)) return false;
    for (let k = 0; k < secs.length - 1; k++) if (net.sigAtExit(secs[k], dir)) return false;
    let halt = 1e9; { const last = secs[secs.length - 1], end = dir > 0 ? last.s1 : last.s0; if (net.sigAtExit(last, dir) && (halt = (end - head) * dir) < 300) return false; } // no faster than it can stop at the next signal
    const pl = this.tm.player;
    if (pl) {
      const sameTrack = secs.some((x) => pl.path.includes(x)) || (line === 'L1' && dir > 0);
      const aheadDist = (head - pl.head) * dir;
      if (sameTrack && ((dir > 0 && aheadDist > -1800 && aheadDist < 4200) || Math.abs(pl.head - head) < 2600)) return false;
    }
    const toks = new Set(secs.map((x) => x.token).filter(Boolean)); for (const tok of toks) if (tok.dir !== 0 && tok.dir !== dir) return false;
    // a single-line train between stations must also have its next station able to receive it
    const t = this.tm.addAI(svc, head, dir, secs, Math.min(Math.min(CATS[svc.cat].vmax, speedLimitAt(net.route, net.layout, head)) / 3.6 * 0.85, Math.sqrt(0.6 * Math.max(1, halt - 90))));
    for (const tok of toks) { tok.dir = dir; tok.holders.add(t.id); t.tokens.add(tok); }
    if (toks.size) { const tok = [...toks][0], j = dir > 0 ? tok.to : tok.from; if (j !== null && j !== undefined && !this.tm.stations.promise(t, j)) { this.tm.removeAI(t); return false; } }
    return true;
  }
  placeAtStation(svc, i, free = false) {
    const net = this.net, rec = net.stations[i], dir = svc.dir;
    const pl = this.tm.player, S = this.tm.session;
    if (!free && pl && dir === pl.dir && (i === S.fromIdx || i === S.fromIdx + 1)) return false;
    const prefs = dir > 0 ? [...rec.dnLines].reverse() : [...rec.upLines].reverse(); // outer platforms first, keeping the mains clear
    const lines = (svc.toBranch || svc.fromBranch) && rec.junction ? [rec.outer] : prefs;
    const len = this.tm.lengthOf(svc.cat), out = rec.st.dead * dir < 0, head = out ? (dir > 0 ? Math.max(rec.st.stop, net.lo + len + 2) : Math.min(rec.st.s0 + 18, net.hi - len - 2)) : dir > 0 ? rec.st.stop : rec.st.s0 + 18; if (out && (dir > 0 ? head > rec.st.s1 + 28 : head < rec.st.s0 - 28)) return false; // at the buffers the whole train has to fit in
    for (const ln of lines) {
      const secs = net.graph.sections.filter((sec) => sec.line === ln && sec.station === i && sec.s1 > Math.min(head, head - dir * len) && sec.s0 < Math.max(head, head - dir * len)).sort((a, b) => (a.s0 - b.s0) * dir);
      if (!secs.length || !this.canPlace(secs, head, len, dir, null)) continue;
      if (pl && secs.some((x) => pl.path.includes(x))) continue;
      const t = this.tm.addAI(svc, head, dir, secs, 0); t.state = 'dwell'; t.dwellAt = i; t.dwellT = 8 + Math.random() * 40; t.platformSince = this.tm.session.elapsed;
      return true;
    }
    return false;
  }
  // A terminus is never empty: some trains have come in and wait at their platforms. Two lines each way stay free
  stock(rec) {
    const net = this.net, i = rec.index, up = rec.st.dead < 0, n = Math.min({ low: 2, normal: 3, busy: 5 }[this.tm.density] ?? 3, Math.floor((rec.lines.length - 4) / 2)), code = rec.st.code || rec.st.id, real = TRAIN_SERVICES.filter((s) => s.stops.at(-1)?.code === code).map((s) => ({ no: s.number, title: s.name, category: s.category, cat: s.catKey in CATS ? s.catKey : 'express', dir: up ? -1 : 1, last: i, stops: new Set([i]) })), L = real.length > 2 ? real : [...real, ...this.tm.timetable.list.filter((x) => x.last === i && CATS[x.cat].dwell)]; if (!L.length) return;
    for (let k = 0, done = 0; k < 3 * n && done < n; k++) { const x = L[(k + Math.floor(this.tm.session.clock / 1800)) % L.length], free = (up ? rec.upLines : rec.dnLines).filter((l) => this.tm.stations.lineFree(i, l, { id: '__none' })).length; if (free < 3) return;
      if (this.tm.ai.some((t) => t.no === x.no) || !this.placeAtStation({ ...x, spawned: true }, i, true)) continue; const t = this.tm.ai.at(-1); t.state = 'ended'; t.reason = 'Ends here'; t.served.add(i); t.stock = true; done++; }
  }
  stable(rec) {
    const net = this.net, secs = net.graph.sections.filter((s) => s.line === 'G1' && s.station === rec.index).sort((a, b) => a.s0 - b.s0); if (!secs.length) return;
    const svc = { no: 'Yard', title: 'Stabled BOXN rake', cat: 'goods', dir: 1, stops: new Set(), stabled: true };
    const len = this.tm.lengthOf('goods'), head = secs[secs.length - 1].s1 - 12; if (head - len < secs[0].s0) return;
    const t = this.tm.addAI(svc, head, 1, secs, 0); t.state = 'stabled'; t.reason = 'Stabled in the goods siding';
  }
}

/* ---------------- manager + visuals ---------------- */
const PROXY_COL = { vb: 0xe9edf1, memu: 0x3b5fa8, demu: 0x1a3a72, tejas: 0xc9521e, humsafar: 0x1d4e9e, rajdhani: 0x8e2a2a, shatabdi: 0x3f6fb0, duronto: 0xd9c23a, garibrath: 0x2e7d4f, passenger: 0x2c4f8f, freight: 0x5b3a2a, superfreight: 0x5b3a2a, container: 0xd85a1c };
export class TrainTrafficManager {
  constructor(session, opts) {
    this.session = session; this.net = session.world.net; this.ai = []; this.ids = new Map(); this.pool = new Map(); this.protos = new Map(); this.t = 0;
    const app = session.app, save = app.save.data || app.save, set = (save.settings || {});
    this.density = opts.traffic || set.traffic || 'normal'; this.cap = Math.round((DENSITY[this.density] || DENSITY.normal).cap * (this.net.double ? 1 : 0.7));
    this.stations = new StationManager(this); this.dispatcher = new RailwayDispatcher(this); this.spawner = new TrainSpawnManager(this);
    // the player's train is one train among the others
    const f = session.consist.formation, pri = { vb: 9, tejas: 9, rajdhani: 8, shatabdi: 8, duronto: 7, humsafar: 7, garibrath: 6, passenger: 4, freight: 2, superfreight: 2, container: 3 }[(opts.service && opts.service.catKey) || f.id] || 5;
    this.player = new PlayerTrain(this, { head: session.s, length: session.train.length, pri, no: 'You' });
    this.player.categoryKey = opts.service?.catKey || f.id;
    if (this.player.categoryKey === 'vb') this.player.holdsTaken = opts.priorVbHolds || 0;
    this.player.path = this.net.graph.sections.filter((s) => s.line === 'L1' && s.s1 > session.s - session.train.length - 5 && s.s0 < session.s + 5).sort((a, b) => a.s0 - b.s0);
    this.net.occupancy.occupy(this.player); this.player.extend(); this.ids.set('player', this.player);
    if (opts.approachIndex != null) {
      // A jump can start inside a single-line block. Claim its token
      // before placing any opposing trains on the new timetable.
      this.net.interlocking.lock([...this.player.occ], this.player, this.player.dir);
      if (!this.net.double) this.stations.promise(this.player, opts.approachIndex);
    }
    this.enabled = !session.attract || this.net.double;
    this.timetable = new TrainTimetableManager(this, this.net.route.id, session.clock, this.density, Math.floor(session.clock / 900) * 31 + this.net.route.id.length * 7, session.s);
    if (session.attract) this.timetable.list = this.timetable.list.filter((s) => s.dir < 0 && !s.fromBranch && !s.toBranch);
    this.job = null; this.built = 0; this.templates = new Map(); this.lite = !!session.world.lite;
    // one model per train type, cloned for every train of that type (shared geometry and textures). On phones the two
    // commonest types are built during loading, so no train is ever built mid-drive there.
    if (this.lite && !session.attract) {
      const freq = new Map(); for (const svc of this.timetable.list) { const k = visKey(CATS[svc.cat]); freq.set(k, (freq.get(k) || 0) + 1); }
      const top = [...freq].sort((a, b) => b[1] - a[1]).map(([k]) => k), want = [top[0], top.find((k) => k.startsWith('freight')) || top[1]].filter(Boolean);
      for (const k of [...new Set(want)].slice(0, 2)) { const c = Object.values(CATS).find((x) => visKey(x) === k); const cs = buildConsist(c.formation, { loco: c.loco, livery: c.livery, maxCars: c.maxCars }); for (const v of cs.vehicles) mergeStatic(v); this.addTemplate(k, cs); }
    }
    this.proxy = this.makeProxy();
    if (this.enabled) {
      for (const rec of this.net.stations) if (rec.yard) this.spawner.stable(rec);
      if (opts.approachIndex == null && session.mission && session.mission.signalHold) this.slowAhead();
      this.spawner.warmStart(session.clock); { const r = this.net.stations[0]; if (r.st.dead < 0 && session.s < r.st.s1 + 1500 && !session.attract) this.spawner.stock(r); }
    }
  }
  // a goods train that has passed the last station open to it, out of sight
  outside(t) { const r = this.net.stations[t.svc.out], c = this.session.app.camera.position, far = (s) => { const p = this.net.path.world(clamp(s, 0, this.net.L), 0, 0); return Math.hypot(p.x - c.x, p.z - c.z) > 1100; }; return (t.dir > 0 ? t.head > r.st.s : t.head < r.st.s) && far(t.head) && far(t.tail); }
  all() { return [this.player, ...this.ai]; }
  has(t) { return t === this.player || this.ai.includes(t); }
  byId(id) { return this.ids.get(id); }
  lengthOf(cat) { return specOf(CATS[cat]).length; }
  // one consist at a time, one vehicle per frame (static parts merged as each vehicle arrives)
  stepBuild() {
    const j = this.job; if (!j) return;
    const r = j.gen.next();
    if (!r.done) { mergeStatic(r.value); return; }
    this.addTemplate(j.key, r.value); this.job = null;
  }
  addTemplate(key, consist) {
    const v = new TrainOnTrack(consist, this.net.path, this.session.app.scene, { ai: true, merged: true }); v.root.visible = false; v.key = key; v.live = 0; v.used = this.t;
    this.templates.set(key, v); this.built++;
    // keep at most 2 (phones) / 4 types in memory; a type with no train on screen is freed first
    const cap = this.lite ? 2 : 4;
    while (this.templates.size > cap) { const old = [...this.templates.values()].filter((x) => !x.live && x !== v).sort((a, b) => a.used - b.used)[0]; if (!old) break; this.templates.delete(old.key); this.disposeVis(old); }
  }
  trimPool() { return;
    const limit = (this.maxFull || MAX_FULL) + 1;
    for (const [k, list] of this.pool) while (list.length && (this.built > limit || list.length > 1)) this.disposeVis(list.shift());
  }
  startBuild(c) { if (this.job || this.templates.has(visKey(c))) return; this.job = { key: visKey(c), gen: buildConsistGen(c.formation, { loco: c.loco, livery: c.livery, maxCars: c.maxCars }) }; }
  disposeVis(v) {
    this.session.app.scene.remove(v.root); this.built--;
    v.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap']) if (m[k]) m[k].dispose(); m.dispose(); } });
  }
  makeProxy() {
    const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.2 }); m.userData.own = true;
    const im = new THREE.InstancedMesh(g, m, 260); im.count = 0; im.frustumCulled = false; im.castShadow = false; this.session.app.scene.add(im);
    im.setColorAt(0, new THREE.Color()); return im;
  }
  addAI(svc, head, dir, path, v) {
    const c = CATS[svc.cat], t = new AITrainController(this, { no: svc.no, title: svc.title, cat: svc.cat, dir, head, length: this.lengthOf(svc.cat), stops: svc.stops, pri: c.pri, svc, v, toBranch: svc.toBranch, fromBranch: svc.fromBranch });
    t.path = path.slice(); this.net.occupancy.occupy(t); t.extend(); this.ai.push(t); this.ids.set(t.id, t); return t;
  }
  removeAI(t) {
    this.net.occupancy.vacate(t); this.net.interlocking.releaseTokens(t);
    for (const sg of this.net.signals) if (sg.route && sg.route.train === t.id) sg.route = null;
    for (const rec of this.net.stations) for (const [ln, id] of rec.promises) if (id === t.id) rec.promises.delete(ln);
    for (const o of this.all()) if (o.holdFor && o.holdFor.train === t) o.holdFor = null;
    for (const sw of this.net.graph.switches) if (sw.lock === t.id) sw.lock = null;
    this.releaseVis(t); this.ai = this.ai.filter((x) => x !== t); this.ids.delete(t.id);
  }
  // mission "signal hold": a slow goods train out ahead gives the restrictive aspects a real cause
  slowAhead() {
    const svc = { no: 'N-4471', title: 'BOXN coal goods', cat: 'goods', dir: 1, stops: new Set(), entry: 'start', exit: 'end', keep: true };
    this.spawner.placeOnLine(svc, this.player.head + 2600);
  }
  update(dt) {
    const S = this.session, net = this.net; this.t += dt;
    const crossed = this.player.sync(S.s);
    // the player's own time standing at a platform (dispatch priority after 35 s, see effPri)
    { const pl = this.player, v = dt > 0 ? Math.abs(S.s - (this._lastS ?? S.s)) / dt : 0; this._lastS = S.s;
      const atPlat = v < 0.3 && this.net.stations.some((r) => S.s > r.st.s0 && S.s < r.st.s1 + 30);
      pl.platformSince = atPlat ? (pl.platformSince ?? S.elapsed) : null; pl.v = v < 160 ? v : 0; }
    if (this.enabled) {
      for (const t of [...this.ai]) {
        t.update(dt);
        const L = net.L; if (t.svc && (t.state === 'ended' ? !(t.stock && S.s < net.stations[t.dwellAt].st.s) && this.spawner.unseen(t.dwellAt) : t.svc.out !== undefined && this.outside(t))) { this.removeAI(t); continue; }
        if (t.state !== 'stabled' && ((t.dir > 0 && t.tail > L - 1) || (t.dir < 0 && t.tail < 1))) this.removeAI(t);
      }
      for (const t of [...this.ai]) {
        if (t.state === 'stabled' || t.state === 'ended' || (t.state === 'dwell' && t.dwellT > 0)) { t.stuck = 0; continue; }
        t.stuck = t.v < 0.2 ? (t.stuck || 0) + dt : 0;
        if (t.stuck > 25 && t.holdFor) { t.holdFor = null; t.reason = ''; }
        const blocksPlayer = (this.player.blockInfo && this.player.blockInfo.blockerId === t.id) || (t.path && this.player.nextSignal() && t.occ.size && Math.abs(t.head - S.s) < 3500 && (t.head - S.s) * this.player.dir > 0);
        if ((t.stuck > 50 && (blocksPlayer || Math.abs(t.head - S.s) > 650)) || t.stuck > 150) {
          (this.withdrawn ||= []).push(`${t.no} (${t.reason || 'stuck'})`);
          this.removeAI(t);
          if (blocksPlayer && S.flash && !S.attract) S.flash(`Controller cleared route ahead (${t.no})`, 'good');
        }
      }
      // Enforce 30-60s maximum blocked-signal hold for player whenever an AI train blocks their next Red signal
      {
        const ns = this.player.nextSignal();
        const bi = ns && ns.sig.aspect === 'R' ? this.player.blockInfo : null;
        const blk = (bi && bi.blocker) || (ns && ns.sig.aspect === 'R' ? this.estimateClearance(ns.sig, this.player)?.blocker : null);
        if (ns && ns.sig.aspect === 'R' && blk && this.has(blk) && !blk.isPlayer && this.player.readyFor(ns.sig)) {
          if (!this.playerRedHold || this.playerRedHold.sigId !== ns.sig.id) {
            let cap = 36 + ((ns.sig.id * 13) % 21); // 36s..56s hard cap (< 1 min)
            // at a platform the halt already counts: the whole stop stays under STOP_MAX
            if (ns.sig.kind === 'starter' && ns.sig.station != null) { const ss = S.stopState.get(ns.sig.station); if (ss && ss.arrived) cap = Math.max(4, Math.min(cap, STOP_MAX - 3 - Math.max(0, S.clock - ss.time))); }
            this.playerRedHold = { sigId: ns.sig.id, blockerId: blk.id, t: 0, cap };
          }
          this.playerRedHold.t += dt;
          if (blk.holdFor) { blk.holdFor = null; blk.reason = ''; }
          if (blk.state === 'dwell' && blk.dwellT > 10) blk.dwellT = 10;
          if (this.playerRedHold.t >= this.playerRedHold.cap) {
            const name = blk.no || blk.name || 'train ahead';
            this.removeAI(blk);
            this.dispatcher.tick();
            net.update();
            this.playerRedHold = null;
            if (S.flash && !S.attract) S.flash(`Controller cleared route ahead (${name})`, 'good');
          }
        } else {
          this.playerRedHold = null;
        }
      }
      // Universal red-signal watchdog for the player. Covers the cases the block above can't see (no AI train found
      // holding the route: a stale reservation, a token, a line promise or a switch lock left behind).
      {
        const pl = this.player, ns = pl.nextSignal(), v = Math.abs((S.phys && S.phys.v) || 0);
        const waiting = !S.attract && ns && ns.sig.aspect === 'R' && ns.dist < 1500 && v < 0.3 && pl.readyFor(ns.sig);
        if (!waiting) this.redWait = null;
        else {
          if (!this.redWait || this.redWait.sigId !== ns.sig.id) this.redWait = { sigId: ns.sig.id, t: 0, healed: false };
          const w = this.redWait; w.t += dt;
          if (w.t > 15 && !w.healed) { w.healed = true; this.healStale(); }
          if (this.redLeft() <= 0) {
            const names = this.clearRouteFor(ns.sig); this.redWait = null; this.healStale(); this.dispatcher.tick(); net.update();
            if (S.flash) S.flash(names.length ? `Controller cleared the route ahead (${names.join(', ')})` : 'Controller reset the route ahead', 'good');
          }
        }
      }
      // the stretch with trains moves on with the player; those left far behind or gone far ahead are out of the game
      { const T = this.timetable; if ((T.lo > 0 || T.hi < net.L) && Math.abs(S.s - T.at) > 9000) {
        const N = new TrainTimetableManager(this, net.route.id, S.clock, this.density, Math.floor(S.s / 1000) * 31 + net.route.id.length * 7, S.s); N.list = N.list.filter((x) => x.tEntry > S.clock && !this.ai.some((t) => t.no === x.no)); this.timetable = N;
        for (const t of [...this.ai]) if (t.state === 'stabled' ? false : t.head < N.lo - 4000 && t.tail < N.lo - 4000 || t.head > N.hi + 4000 && t.tail > N.hi + 4000) this.removeAI(t);
      } }
      // the terminus ahead has trains at its platforms before one can see it
      { const r = net.stations.at(-1), q = r.st.s0 - S.s; if (r.st.dead > 0 && !this.stocked && !S.attract && q > 1100 && q < 4500 && this.timetable.hi === net.L) { this.stocked = true; this.spawner.stock(r); } }
      // boundary entries from the timetable
      for (const svc of this.timetable.list) if (!svc.spawned && svc.tEntry <= S.clock && this.ai.filter((x) => x.state !== 'stabled' && x.state !== 'ended').length < this.cap) { if (this.spawner.tryEntry(svc)) svc.spawned = true; else if (S.clock - svc.tEntry > 1800) svc.spawned = svc.done = true; }
      if ((this.dispT = (this.dispT || 0) + dt) > 0.25) { this.dispT = 0; if (S.test) this.testRoad(); this.dispatcher.tick(); }
      if (!S.test && (this.openT = (this.openT || 0) + dt) > 1) { this.openT = 0; this.openRoad(this.player.v); }
    } else if ((this.dispT = (this.dispT || 0) + dt) > 0.25) { this.dispT = 0; if (S.test) this.testRoad(); this.dispatcher.tick(); }
    net.update();
    if ((this.cgsT = (this.cgsT || 0) + dt) > 0.5) { this.cgsT = 0; this.updateCoachBoards(); }
    return crossed;
  }
  // seconds before the watchdog clears the player's route: 50 s at a signal, and at a platform the whole stop
  // (halt included) stays under STOP_MAX
  redLeft() {
    const w = this.redWait; if (!w) return RED_MAX;
    let left = RED_MAX - w.t; const ps = this.player.platformSince;
    if (ps != null) left = Math.min(left, STOP_MAX - 3 - (this.session.elapsed - ps));
    return left;
  }
  // drop reservations, occupancy, tokens, promises and switch locks that belong to no train in the session
  healStale() {
    const alive = (id) => id === this.player.id || this.ids.has(id), net = this.net;
    for (const sec of net.graph.sections) { for (const o of [...sec.occ]) if (!alive(o)) sec.occ.delete(o); if (sec.res != null && !alive(sec.res)) sec.res = null; }
    for (const sg of net.signals) if (sg.route && !alive(sg.route.train)) sg.route = null;
    for (const tok of net.tokens) { for (const h of [...tok.holders]) if (!alive(h)) tok.holders.delete(h); if (!tok.holders.size) tok.dir = 0; }
    for (const rec of net.stations) for (const [ln, id] of [...rec.promises]) if (!alive(id)) rec.promises.delete(ln);
    for (const sw of net.graph.switches) if (sw.lock != null && !alive(sw.lock)) sw.lock = null;
  }
  // Is the road through station i set for the player's train, starter included? What is announced and shown as passing really passes.
  through(i) { const pl = this.player, st = this.net.stations[i].st; return pl.path.length > 0 && (pl.dir > 0 ? pl.pathEndS() > st.s1 + 45 : pl.pathEndS() < st.s0 - 25); }
  // A train that does not call runs through. What would still bar its way when it gets there leaves the line in good time, as long as
  // nobody can see it. A train near by is waited for, and the stop is announced as one (Session.update).
  openRoad(v) {
    const S = this.session, pl = this.player, sg = pl.pendingSignal(), net = this.net; if (S.attract || !sg || sg.station == null || !pl.readyFor(sg)) return;
    if (sg.kind === 'starter' && (sg.station === S.fromIdx || calls(S, sg.station))) return; const d = (sg.s - pl.head) * pl.dir; if (d < 0 || d > Math.max(1300, v * v / 0.7 + 700)) return;
    const all = net.routes.candidates(sg), c = this.dispatcher.rank(pl, sg, all)[0] || all[0]; if (!c) return; const ids = new Set();
    for (const sec of c.path) { for (const x of [sec, ...sec.foul]) { for (const o of x.occ) ids.add(o); if (x.res != null) ids.add(x.res); } if (sec.token && sec.token.dir !== 0 && sec.token.dir !== pl.dir) for (const h of sec.token.holders) ids.add(h); }
    if (!net.double && sg.kind === 'starter') { const nx = net.stations[sg.station + pl.dir]; if (nx && !(pl.dir > 0 ? nx.dnLines : nx.upLines).some((l) => this.stations.lineFree(nx.index, l, pl))) { // no line at the next station: whoever is still on the way there gives his up, else one that stands there
      const P = [...nx.promises.values()].map((id) => this.byId(id)).filter((t) => t && !t.isPlayer).sort((a, b) => Math.abs(b.head - pl.head) - Math.abs(a.head - pl.head)); const t = P[0] || Object.values(this.stations.occupants(nx.index)).map((id) => this.byId(id)).find((x) => x && !x.isPlayer && x.state !== 'stabled'); if (t) ids.add(t.id); } }
    ids.delete(pl.id); let n = 0; for (const id of ids) { const t = this.byId(id); if (!t || t.isPlayer || !this.has(t) || t.svc && t.svc.keep || Math.min(Math.abs(t.head - pl.head), Math.abs(t.tail - pl.head)) < SEEN) continue; this.removeAI(t); (this.withdrawn ||= []).push(`${t.no} (road opened)`); n++; }
    if (n) { this.dispatcher.tick(); net.update(); }
  }
  // withdraw every AI train that holds anything the player's route past this signal needs; returns their numbers
  clearRouteFor(sg) {
    const pl = this.player, ids = new Set(), net = this.net;
    for (const c of net.routes.candidates(sg)) for (const sec of c.path) for (const x of [sec, ...sec.foul]) { for (const o of x.occ) ids.add(o); if (x.res != null) ids.add(x.res); }
    for (const tok of net.tokens) if (tok.holders.size && [...tok.secs].some((sec) => net.routes.candidates(sg).some((c) => c.path.includes(sec)))) for (const h of tok.holders) ids.add(h);
    if (sg.station != null) { const nx = net.stations[sg.station + (sg.dir > 0 ? 1 : -1)]; if (nx) for (const id of nx.promises.values()) ids.add(id); }
    ids.delete(pl.id); const names = [];
    for (const id of ids) { const t = this.byId(id); if (t && !t.isPlayer && this.has(t)) { names.push(t.no || t.name || 'train'); this.removeAI(t); } }
    return names;
  }
  // Each vehicle of a train from the front: { len, code }. Code is what coach guidance boards show (ENG for a
  // locomotive, H1, A1, B4, PC, EOG, GS...). null for freight, which has no coach positions.
  rakeOf(t) {
    if (t.isPlayer) {
      const c = this.session.consist; if (!c) return null;
      if (t._rake && t._rake.c === c) return t._rake.r;
      const f = c.formation || {}, vs = c.vehicles;
      let r = null;
      if (!vs.some((v) => v.kind === 'wagon')) {
        const src = (f.custom && this.session.o && this.session.o.custom && this.session.o.custom.cars) || f.cars || [];
        const codes = src.map((x) => (Array.isArray(x) ? x[1] : x && x.code) || ''); let k = 0;
        r = vs.map((v) => ({ len: v.length, code: v.kind === 'loco' ? 'ENG' : codes[k++] || '' }));
      }
      t._rake = { c, r }; return r;
    }
    const cat = t.cat; if (!cat || !cat.dwell) return null;
    if (cat._rake !== undefined) return cat._rake;
    const f = FORMATIONS[cat.formation], L = specOf(cat).lengths;
    if (!f || f.category === 'freight') return (cat._rake = null);
    const nCarsHere = f.trainset ? L.length : cat.formation === 'passenger' && cat.maxCars ? cat.maxCars : f.cars.length, nLoco = Math.max(0, L.length - nCarsHere);
    const codes = f.cars.slice(0, nCarsHere).map((x) => (Array.isArray(x) ? x[1] : x.code) || '');
    return (cat._rake = L.map((len, i) => ({ len, code: i < nLoco ? 'ENG' : codes[i - nLoco] || '' })));
  }
  // Coach guidance boards: on each platform face near the player, show where every coach of the next halting train
  // booked onto that line will stop (the board nearest each coach's centre shows its code). Blank if none is due.
  updateCoachBoards() {
    const S = this.session, W = S.world; if (!W || !W.stations || S.attract) return;
    const lineAt = (t, i) => this.stations.platformOf(t, i);
    const halts = (t, i) => t.isPlayer ? (!(S.mission || S.scheduledMode) || S.required.includes(i) || i === S.fromIdx || i === S.toIdx) : t.state !== 'stabled' && t.stopsAt(i) && !t.served.has(i);
    for (const [i, api] of W.stations) {
      api.clock?.(S.clock); // the clocks on its platforms
      if (!api.cgs || !api.cgs.length) continue;
      const rec = this.net.stations[i]; if (!rec || Math.abs(rec.st.s - S.s) > 2500) continue;
      for (const face of api.cgs) {
        if (face.group?.visible === false) continue;
        let best = null;
        for (const t of this.all()) {
          if (!halts(t, i) || lineAt(t, i) !== face.pf) continue;
          const stop = t.isPlayer ? S.stations[i].stop : t.stopPoint(rec), d = (stop - t.head) * t.dir;
          if (d < -40) continue;
          if (!best || d < best.d) best = { t, d, stop };
        }
        // the player's train stops where its stop plan puts it (session.stations[i].plan, see game/stopping.js)
        const plan = best && best.t.isPlayer && S.stations[i] && S.stations[i].plan;
        const cars = plan && plan.positions ? plan.positions.map((p) => ({ c: p.centre, code: p.role === 'Locomotive' || p.code === 'LOCO' ? 'ENG' : p.role === 'Freight' ? null : p.code }))
          : (() => { const rake = best && this.rakeOf(best.t); if (!rake) return null; let o = 0; return rake.map((v) => { const c = best.stop - best.t.dir * (o + v.len / 2); o += v.len; return { c, code: v.code }; }); })();
        if (!cars || cars.some((x) => x.code === null)) { face.show([]); continue; }
        const out = new Array(face.ss.length).fill('');
        for (const v of cars) {
          const c = v.c;
          let bj = -1, bd = 1e9; for (let j = 0; j < face.ss.length; j++) { const dd = Math.abs(face.ss[j] - c); if (dd < bd) { bd = dd; bj = j; } }
          if (bj >= 0 && bd < face.gap * 0.6 && !out[bj]) out[bj] = v.code;
        }
        face.show(out);
      }
    }
  }
  // full models for the nearest trains (at most MAX_FULL, built over several frames), coloured blocks further out
  render(camera) {
    const cp = camera.position, P = this.net.path, L = this.net.L; let n = 0;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new V3(), sc = new V3(), col = new THREE.Color();
    for (const t of this.ai) { const mid = t.head - t.dir * t.length / 2, mp = P.world(clamp(mid, 0, L - 1), t.latAt(mid), 0); t.camD = Math.hypot(mp.x - cp.x, mp.z - cp.z) - t.length / 2; }
    const lite = this.session.world.lite, maxFull = this.maxFull = ['mobile', 'low'].includes(this.session.world.gfx.preset) ? 1 : MAX_FULL, order = [...this.ai].sort((a, b) => a.camD - b.camD), want = new Set(order.filter((t) => t.camD < (lite ? 900 : 1700)).slice(0, maxFull));
    for (const t of this.ai) if (t.vis && (!want.has(t) || t.camD > (lite ? 650 : 1300))) this.releaseVis(t); // phones: full models only up close
    for (const t of order) {
      if (!want.has(t)) continue;
      if (!t.vis && t.camD < (lite ? 500 : 1100)) t.vis = this.getVis(t);
      if (!t.vis) this.startBuild(t.cat);
    }
    this.stepBuild();
    for (const t of this.ai) {
      if (t.vis) {
        const vis = t.vis; vis.root.visible = true; vis.lat = (s) => t.latAt(s); vis.dir = t.dir; vis.place(t.head, t.v * t.dir); vis.lod(cp);
        const sh = t.camD < 430; if (vis._sh !== sh) { vis._sh = sh; vis.root.traverse((o) => { if (o.isMesh && o.userData.cs === undefined) o.userData.cs = o.castShadow; if (o.isMesh) o.castShadow = sh && o.userData.cs; }); }
        continue;
      }
      if (t.camD > 2600) continue;
      const sp = specOf(t.cat), colr = PROXY_COL[t.cat.formation] || 0x777777;
      sp.lengths.forEach((len, i) => {
        if (n >= this.proxy.instanceMatrix.count) return;
        const c = t.head - t.dir * sp.offsets[i]; if (c < 3 || c > L - 3) return;
        const a = P.world(c + t.dir * len * 0.35, t.latAt(c + t.dir * len * 0.35), 0), b = P.world(c - t.dir * len * 0.35, t.latAt(c - t.dir * len * 0.35), 0);
        q.setFromEuler(e.set(0, -Math.atan2(a.z - b.z, a.x - b.x), 0));
        const isTS = ['vb', 'memu', 'demu'].includes(t.cat.formation);
        const loco = !isTS && (i === 0 || (i === 1 && (t.cat.loco === 'wag12b' || t.cat.formation === 'freight' || t.cat.formation === 'superfreight')));
        const lCol = t.cat.loco === 'wag12b' ? 0x1584db : t.cat.loco === 'wag9' ? 0x1e5b36 : t.cat.loco === 'wdm3a' ? 0xd93e1e : t.cat.loco === 'wdg4' ? 0x2f5aa8 : 0xd8d2c4;
        m4.compose(v.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.95, (a.z + b.z) / 2), q, sc.set(len - 0.8, loco ? 3.4 : 3.05, 3.05));
        this.proxy.setMatrixAt(n, m4); this.proxy.setColorAt(n, col.setHex(loco ? lCol : colr)); n++;
      });
    }
    this.proxy.count = n; this.proxy.instanceMatrix.needsUpdate = true; if (this.proxy.instanceColor) this.proxy.instanceColor.needsUpdate = true;
  }
  // cars of other trains, for the test whether houses or a hill hide them: they may be a few metres further on by then
  *carsAfar() { for (const t of this.ai) if (t.vis) for (const v of t.vis.vehicles) { const p = v.group.position, y = v.group.rotation.y, b = v.box ||= { l: v.length / 2 + 7, w: 2.6 }; b.x = p.x; b.z = p.z; b.c = Math.cos(y); b.s = -Math.sin(y); b.y1 = p.y + 5.8; yield [v, b]; } }
  getVis(t) {
    const k = visKey(t.cat); let tpl = this.templates.get(k);
    if (!tpl && this.lite) tpl = [...this.templates.values()].find((x) => x.key.startsWith('freight') === k.startsWith('freight')); // phones: closest type already in memory
    if (!tpl) return null;
    const v = new TrainOnTrack(cloneConsist(tpl.c), this.net.path, this.session.app.scene, { ai: true, merged: true, noProxy: true });
    v.clone = true; v.tpl = tpl; v.key = tpl.key; tpl.live++; tpl.used = this.t; return v;
  }
  // clones share their type's geometry and textures: releasing one only takes it out of the scene
  releaseVis(t) {
    if (!t.vis) return; const v = t.vis; t.vis = null; v.root.visible = false;
    if (v.clone) { this.session.app.scene.remove(v.root); v.tpl.live = Math.max(0, v.tpl.live - 1); } else this.disposeVis(v);
  }

  // test hook: run the railway (not the renderer) forward quickly, counting any safety violation
  fastForward(sec, dt = 0.25, drive = false) {
    const S = this.session; this.audit = this.audit || { overlaps: 0, spads: 0, log: [] };
    for (let t = 0; t < sec; t += dt) {
      S.clock += dt; S.elapsed += dt;
      if (drive) { // test driver for the player: obeys signals and limits, no station stops
        const pl = this.player, ns = pl.nextSignal(), sg = ns && ns.sig, red = !sg ? null : sg.aspect === 'R' ? sg : sg.aspect === 'Y' ? (sg.route ? sg.route.next : sg.nextSig) : null; // at yellow the signal after it is red: brake from here, as a driver does
        const auth = red ? ns.dist + Math.abs(red.s - sg.s) - 12 : 3000, lim = S.trainLimit() / 3.6;
        const vt = Math.min(lim, Math.sqrt(Math.max(0, 2 * 0.45 * auth))); this.pv = this.pv || 0; this.pv = this.pv < vt ? Math.min(vt, this.pv + 0.35 * dt) : Math.max(vt, this.pv - 0.9 * dt);
        S.prevS = S.s; S.s = Math.min(S.s + this.pv * dt, Math.min(this.net.L - 5, this.net.hi - 6)); S.phys.v = this.pv;
      }
      const cr = this.update(dt);
      if (drive) { for (const sg of cr) if (sg.passAspect === 'R') { this.audit.spads++; this.audit.log.push('PLAYER SPAD ' + sg.number); } this.player.passSignals(cr); }
      this.check();
    }
    return this.audit;
  }
  check() {
    const A = this.audit || (this.audit = { overlaps: 0, spads: 0, log: [] }), all = this.all();
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) for (const sec of all[i].occ) if (all[j].occ.has(sec)) { A.overlaps++; if (A.log.length < 12) A.log.push(`overlap ${all[i].no}/${all[j].no} on ${sec.line || sec.kind}#${sec.id}`); }
  }
  // any AI train close enough to hold a level crossing's booms down
  // Test run: the road belongs to the test train. Six kilometres ahead of it every signal comes off, straight along the main line, and
  // whoever stands or runs there leaves the game; trains on the other tracks stay.
  testRoad() {
    const pl = this.player, net = this.net, S = this.session; pl.reach = TEST_REACH; pl.holdFor = null;
    const clear = (secs) => {
      const ids = new Set(); for (const sec of secs) for (const x of [sec, ...sec.foul]) { for (const o of x.occ) ids.add(o); if (x.res != null) ids.add(x.res); }
      for (const t of net.interlocking.tokenFor(secs)) if (t.dir !== 0 && t.dir !== pl.dir) for (const h of t.holders) ids.add(h);
      for (const [sw, leg] of net.interlocking.switchesOn(secs)) if (!sw.canSet(leg, pl.id)) ids.add(sw.lock);
      ids.delete(pl.id); for (const id of ids) { const t = this.byId(id); if (t && !t.isPlayer && this.has(t)) this.removeAI(t); }
    };
    for (let g = 0; g < 60 && pl.path.length; g++) {
      pl.extend(); if ((pl.pathEndS() - pl.head) * pl.dir > TEST_REACH) return;
      const sg = net.sigAtExit(pl.path[pl.path.length - 1], pl.dir), n = pl.path.length; if (!sg) return;
      if (sg.kind === 'auto') { if (!sg.block) return; clear(sg.block); net.update(); pl.extend(); if (pl.path.length === n) return; continue; }
      if (sg.route && sg.route.train !== pl.id) { const t = this.byId(sg.route.train); if (t && !t.isPlayer) this.removeAI(t); sg.route = null; }
      const all = net.routes.candidates(sg).filter((c) => !c.branch), end = sg.kind === 'home' && sg.station === S.toIdx, c = !end && all.find((x) => x.line === (pl.dir > 0 || !net.double ? 'L1' : 'L2')) || this.dispatcher.rank(pl, sg, all)[0] || all[0]; if (!c) return;
      clear(c.path); if (!net.routes.set(sg, c, pl).ok) return; this.dispatcher.afterSet(pl, sg, c);
    }
  }
  nearCrossing(s) { for (const t of this.ai) { if (t.state === 'stabled') continue; const front = (s - t.head) * t.dir, back = (s - t.tail) * t.dir; if (front < 900 && back > -25) return true; } return false; }
  // HUD: what the player should know right now
  info() {
    const pl = this.player, S = this.session, out = {};
    const nx = pl.stationAhead(); if (nx) { const pf = this.stations.platformOf(pl, nx.r.index); out.platform = pf ? `${nx.r.st.name}: platform ${pf}` : null; }
    if (pl.reason) out.reason = pl.reason;
    else { const ns = pl.nextSignal(); if (ns && ns.sig.aspect === 'R' && ns.dist < 2500) { const h = this.whyRed(ns.sig); if (h) out.reason = h; } }
    const nsSig = pl.nextSignal();
    if (nsSig && nsSig.sig.aspect === 'R') {
      const est = this.estimateClearance(nsSig.sig, pl);
      if (est && est.etaSec > 0) {
        out.clearEta = this.runClock(nsSig.sig, est.etaSec);
        out.clearLabel = est.label;
      } else if (est && est.note) out.clearNote = est.note;
    }
    let near = null;
    for (const t of this.ai) { if (t.state === 'stabled') continue; const gap = Math.abs((t.head + t.tail) / 2 - pl.head); if (gap < 1500 && (!near || gap < near.gap)) near = { t, gap }; }
    if (near) { const t = near.t, opp = t.dir !== pl.dir, ahead = (t.head - pl.head) * pl.dir > 0; const pfn = t.state === 'dwell' || t.state === 'ended' || t.state === 'stabled' ? this.stations.platformOf(t, t.dwellAt ?? -1) : null;
      out.traffic = (t.state === 'dwell' || t.state === 'ended') && pfn ? `${t.no} ${t.title} · at platform ${pfn}` : t.state === 'stabled' ? null : `${t.no} ${t.title} · ${opp ? (ahead ? 'approaching on the other line' : 'passed') : ahead ? 'ahead on your line' : 'behind you'}${t.v < 0.5 ? ' · standing' : ` · ${Math.round(t.v * 3.6)} km/h`}`; }
    out.count = this.ai.filter((t) => t.state !== 'stabled').length;
    return out;
  }
  // The time beside a red signal is a clock, not a guess: an estimate stays the same as long as the train in the way slows down, and
  // looks as if the game hangs. While the player stands it runs down all the time, slower if the estimate grows, so that it ends when the
  // signal must open at the latest (redLeft, STOP_MAX). When the halt is over and another train is still in the way, a new wait begins.
  runClock(sg, est) {
    const S = this.session, pl = this.player, now = S.elapsed, ready = pl.readyFor(sg); let q = this.etaRun;
    if (!(pl.v < 0.3) || !q || q.id !== sg.id || q.ready !== ready && est > q.left + 3) { this.etaRun = { id: sg.id, ready, t: now, left: est }; return est; }
    const dt = Math.max(0, now - q.t); q.t = now; q.ready = ready;
    if (est < q.left) q.left = est;
    else {
      const ps = pl.platformSince, own = ready ? 0 : S.haltLeft?.(sg.station) || est, end = ps != null ? Math.max(own + 2, Math.min(own + RED_MAX, STOP_MAX - 3 - (now - ps))) : own + (own ? RED_MAX : this.redLeft());
      q.left -= dt * clamp(q.left / Math.max(1, end), 0.36, 1);
    }
    return Math.max(1, Math.ceil(q.left));
  }
  whyRed(sg) {
    if (sg.kind === 'auto') { for (const sec of sg.block || []) { const h = sec.holder(); if (h && h !== 'player') { const o = this.byId(h); return o ? `Block ahead occupied by ${o.name}` : 'Block ahead occupied'; } } if (sg.token && sg.token.dir && sg.token.dir !== sg.dir) { const o = this.byId([...sg.token.holders][0]); return `Single line: ${o ? o.name : 'opposing train'} in the section`; } }
    if (this.player.pendingSignal() === sg && this.player.reason) return this.player.reason;
    return null;
  }
  estimateClearance(sg, train = this.player, depth = 0, visited = new Set()) {
    if (!sg || sg.aspect !== 'R' || depth > 3 || visited.has(sg.id)) return null;
    visited.add(sg.id);
    const S = this.session;
    let ownWait = 0, ownLabel = null;
    if (train.isPlayer && !train.readyFor(sg)) {
      if (sg.station === S.fromIdx && S.elapsed < S.departAt) {
        ownWait = Math.max(1, Math.ceil(S.departAt - S.elapsed));
        ownLabel = 'Starter opens in';
      } else {
        const ss = S.stopState.get(sg.station);
        if (ss && ss.arrived && !ss.done) {
          const need = S.stations[sg.station]?.halt ? Math.min(25, Math.max(15, S.stations[sg.station].halt * 3)) : 20;
          ownWait = Math.max(1, Math.ceil(need - ss.dwell));
          ownLabel = 'Scheduled halt clears in';
        } else if (S.mustStop(sg.station) && !(ss && ss.done)) { // it opens after the halt: a time is known only once the train stands
          const left = S.haltLeft?.(sg.station); if (left == null) return { etaSec: 0, note: 'After halt' };
          ownWait = Math.max(1, Math.ceil(left)); ownLabel = 'Scheduled halt clears in';
        } else if (train.holdFor) { // held for a faster train
          const h = train.holdFor, ps = train.platformSince, left = Math.min(h.until != null ? h.until - S.elapsed : STOP_MAX - 8, ps != null ? STOP_MAX - 8 - (S.elapsed - ps) : STOP_MAX - 8);
          ownWait = Math.max(1, Math.ceil(left)); ownLabel = 'Overtaking train clears in';
        }
      }
    }
    let blocker = null, clearS = null, mode = 'ahead';
    if (sg.kind === 'auto') {
      const secs = sg.block || [];
      for (const sec of secs) {
        const h = sec.holder();
        if (h && h !== train.id) { blocker = this.byId(h); break; }
      }
      if (!blocker && sg.token && sg.token.dir && sg.token.dir !== sg.dir && sg.token.holders.size) {
        blocker = this.byId([...sg.token.holders][0]);
        mode = 'opposing';
      }
      if (secs.length) {
        const last = secs[secs.length - 1];
        clearS = blocker && blocker.dir !== sg.dir ? (sg.dir > 0 ? secs[0].s0 : secs[0].s1) : (sg.dir > 0 ? last.s1 : last.s0);
      }
    } else {
      const bi = (train.pendingSignal() === sg && train.blockInfo) ? train.blockInfo : null;
      if (bi && bi.blocker) {
        blocker = bi.blocker;
        if (bi.kind === 'token' || blocker.dir !== sg.dir) {
          mode = 'opposing';
          const rec = this.net.stations[sg.station];
          clearS = rec ? (blocker.dir > 0 ? rec.st.s1 + 15 : rec.st.s0 - 15) : sg.s;
        } else if (bi.fail && bi.fail.sec) {
          clearS = sg.dir > 0 ? bi.fail.sec.s1 + 12 : bi.fail.sec.s0 - 12;
        } else if (bi.cands && bi.cands.length) {
          const p = bi.cands[0].path;
          clearS = p.length ? (sg.dir > 0 ? p[p.length - 1].s1 + 12 : p[0].s0 - 12) : sg.s + sg.dir * 800;
        }
      } else {
        // Fallback: check nearest AI train blocking the candidate route ahead of this signal
        const cands = this.net.routes.candidates(sg);
        if (cands.length) {
          for (const sec of cands[0].path) {
            const h = sec.holder();
            if (h && h !== train.id) {
              blocker = this.byId(h);
              clearS = blocker && blocker.dir !== sg.dir ? (sg.dir > 0 ? cands[0].path[0].s0 - 10 : cands[0].path[0].s1 + 10) : (sg.dir > 0 ? cands[0].path[cands[0].path.length - 1].s1 + 10 : cands[0].path[0].s0 - 10);
              if (blocker && blocker.dir !== sg.dir) mode = 'opposing';
              break;
            }
          }
        }
      }
    }
    if (!blocker) {
      if (ownWait > 0) return { etaSec: ownWait, label: ownLabel };
      const rw = train.isPlayer && this.redWait && this.redWait.sigId === sg.id ? this.redWait : null;
      if (!rw && train.isPlayer) return { etaSec: 0 }; // no train in the way and the clock not started: no time to show, and never one that stands still
      return { etaSec: rw ? Math.max(1, Math.ceil(this.redLeft())) : RED_MAX, label: 'Route clears in' };
    }
    if (blocker.state === 'stabled') return { etaSec: Math.max(ownWait, 5), label: ownWait > 5 ? ownLabel : 'Rerouting clearance in' };
    const distLeft = clearS !== null ? Math.max(0, (clearS - blocker.tail) * blocker.dir) : 600;
    const dwellWait = blocker.state === 'dwell' ? Math.max(0, blocker.dwellT || 0) : 0;
    const holdWait = blocker.holdFor ? Math.min(25, Math.max(0, blocker.holdFor.until - S.elapsed)) : 0;
    const vmax = Math.min(blocker.vmaxMs || 22, (this.net.route.lineSpeed || 110) / 3.6);
    const vCruise = Math.max(8, vmax * 0.72);
    const vEst = blocker.v > 2 ? (blocker.v * 0.65 + vCruise * 0.35) : vCruise;
    const accelWait = blocker.v < 3 ? 6 : 0;
    let upstream = 0;
    if (blocker.v < 0.8 && blocker.state === 'run') {
      const bs = blocker.nextSignal();
      if (bs && bs.sig.aspect === 'R') {
        const sub = this.estimateClearance(bs.sig, blocker, depth + 1, visited);
        if (sub) upstream = Math.min(sub.etaSec, 45);
      }
    }
    let eta = Math.ceil(dwellWait + holdWait + accelWait + distLeft / vEst + upstream);
    if (blocker.stuck > 0) eta = Math.min(eta, Math.max(2, Math.ceil(50 - blocker.stuck)));
    const hold = train.isPlayer && this.playerRedHold && this.playerRedHold.sigId === sg.id ? this.playerRedHold : null;
    const capRemain = hold ? Math.max(2, Math.ceil(hold.cap - hold.t)) : 56;
    const rw = train.isPlayer && this.redWait && this.redWait.sigId === sg.id ? this.redWait : null;
    eta = Math.max(2, Math.min(capRemain, rw ? Math.ceil(this.redLeft()) + 1 : 60, Math.min(60, eta)));
    if (ownWait > eta) return { etaSec: ownWait, label: ownLabel, blocker };
    const label = mode === 'opposing' ? 'Approaching train clears in' : 'Route clears in';
    return { etaSec: eta, label, blocker };
  }
  dispose() { for (const t of this.ai) if (t.vis) this.session.app.scene.remove(t.vis.root); for (const v of this.templates.values()) this.disposeVis(v); this.session.app.scene.remove(this.proxy); this.proxy.geometry.dispose(); this.proxy.material.dispose(); }
}
