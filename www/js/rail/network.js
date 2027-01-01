// Living railway network: a track graph laid out in the route's (s, d) frame. Every track follows the surveyed
// alignment at a lateral offset; turnouts are eased S-curves between offsets. On top of the graph sit block
// occupancy, route reservation with interlocked switches and fouling protection, single-line block tokens and
// colour-light signals (automatic block on double line, absolute block with IBS on single line).
//
//   RailwayNetworkManager  builds and owns everything below for one route
//   TrackGraph / TrackSection / TrackSwitch
//   BlockOccupancyManager  which train occupies which section (sequential release)
//   RouteReservationManager  finds signal-to-signal routes and reserves them
//   InterlockingManager  switch locks, fouling zones, single-line tokens, conflicting-route checks
//   SignalSystem  aspects (R / Y / G) and junction route indicators from occupancy + routes
import { LINE_DS, LADDER, LEFT_LADDER } from '../world/stationTracks.js';
import { HANG } from '../world/bridgeLayout.js';
// lateral place of every line: L1, L2 ... from the main line to the right, K1, K2 ... to the left (only big stations have those)
export const LINE_D = { ...Object.fromEntries(LINE_DS.map((d, i) => ['L' + (i + 1), d])), ...Object.fromEntries(LINE_DS.slice(0, 14).map((_, i) => ['K' + (i + 1), +(-LINE_DS[i + 1] - (i & 1 ? 0 : 6.7)).toFixed(2)])), G1: LINE_DS[5] };
export const SIG_OFF = 2.9; // signal posts stand on the driver's (left) side of their track
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : (1 - Math.cos(Math.PI * t)) / 2);
const key = (line, s, dir) => `${line}:${s.toFixed(1)}:${dir}`;
const MAST = 45;
// keep signals clear of the 45 m OHE mast grid
export function clearOfMasts(s) { const m = ((s % MAST) + MAST) % MAST; return m < 3 ? s + (3 - m) : m > MAST - 3 ? s + (MAST - m) + 3 : s; }

export class TrackSection {
  constructor(o) {
    Object.assign(this, { kind: 'main', vmax: 999, dirs: 'both', station: null, platform: null, curve: 'ease', line: null, electrified: true }, o);
    this.prev = []; this.next = []; this.occ = new Set(); this.res = null; this.foul = []; this.junction = null; this.junctionPrev = null;
    this.length = Math.hypot(this.s1 - this.s0, this.d1 - this.d0);
  }
  d(s) { if (this.d0 === this.d1) return this.d0; const t = Math.min(1, Math.max(0, (s - this.s0) / (this.s1 - this.s0))); return this.d0 + (this.d1 - this.d0) * (this.curve === 'in' ? t * t : ease(t)); }
  allows(dir) { return this.dirs === 'both' || (dir > 0 ? this.dirs === 'dn' : this.dirs === 'up'); }
  freeFor(id) { for (const o of this.occ) if (o !== id) return false; return this.res === null || this.res === id; }
  clear() { return this.occ.size === 0 && this.res === null; }
  holder() { for (const o of this.occ) return o; return this.res; }
  get turnout() { return this.kind === 'cross' || this.kind === 'loop' || this.kind === 'siding-t'; }
}
export class TrackSwitch {
  constructor(id, sec, end) { this.id = id; this.trunk = sec; this.end = end; this.legs = end === 'next' ? sec.next : sec.prev; this.s = end === 'next' ? sec.s1 : sec.s0; this.pos = 0; this.lock = null; }
  canSet(leg, id) { const i = this.legs.indexOf(leg); return i >= 0 && (!this.lock || this.lock === id || this.pos === i); }
  set(leg, id) { this.pos = this.legs.indexOf(leg); this.lock = id; }
}
export class TrackGraph {
  constructor() { this.sections = []; this.buckets = new Map(); this.switches = []; }
  add(o) {
    const sec = new TrackSection({ id: this.sections.length, ...o }); this.sections.push(sec);
    for (let b = Math.floor(sec.s0 / 25); b <= Math.floor(sec.s1 / 25); b++) { if (!this.buckets.has(b)) this.buckets.set(b, []); this.buckets.get(b).push(sec); }
    return sec;
  }
  link(a, b) { if (!a || !b) return; if (!a.next.includes(b)) a.next.push(b); if (!b.prev.includes(a)) b.prev.push(a); }
  at(s) { return this.buckets.get(Math.floor(s / 25)) || []; }
  // lateral distance from (s, d) to the nearest track centre line (Infinity if no track at s)
  nearest(s, d, skipMain = false) { let best = Infinity; for (const sec of this.at(s)) if (s >= sec.s0 && s <= sec.s1 && !(skipMain && sec.line === 'L1')) { const x = Math.abs(d - sec.d(s)); if (x < best) best = x; } return best; }
  finalize() {
    for (const sec of this.sections) {
      if (sec.next.length > 1) { const sw = new TrackSwitch(this.switches.length, sec, 'next'); this.switches.push(sw); sec.junction = sw; }
      if (sec.prev.length > 1) { const sw = new TrackSwitch(this.switches.length, sec, 'prev'); this.switches.push(sw); sec.junctionPrev = sw; }
    }
  }
}

export class RailwayNetworkManager {
  constructor(route, path, layout) {
    this.route = route; this.path = path; this.layout = layout; this.L = path.length; this.lo = layout.lo ?? 0; this.hi = layout.hi ?? path.length; this.double = !!route.double;
    this.graph = new TrackGraph(); this.signals = []; this.sigAt = new Map(); this.tokens = []; this.stations = []; this.trains = new Map();
    this.wire = route.wire !== false; // every line of the game has its overhead line, also the one to Shimla, which has none in reality (Sona, 30 Dec 2026); `wire: false` in a route takes it away
    this.build();
    this.occupancy = new BlockOccupancyManager(this);
    this.interlocking = new InterlockingManager(this);
    this.routes = new RouteReservationManager(this);
    this.signalling = new SignalSystem(this);
  }
  build() {
    const R = this.route, L = this.L, dbl = this.double, G = this.graph;
    const lines = {}; for (const k of Object.keys(LINE_D)) lines[k] = { d: LINE_D[k], ext: [], bp: new Set() };
    const lo = this.lo, hi = this.hi; lines.L1.ext.push([lo, hi]); if (dbl) lines.L2.ext.push([lo, hi]);
    const turnouts = [], brSpec = [];
    for (const st of this.layout.stations) {
      // turnout ladders: line k -> k+1 on the approach (ending 25 m + yardLead before the platforms), mirrored after the starters
      const main = st.main || 1, n = st.nLines - main + 1, lns = Array.from({ length: n }, (_, k) => 'L' + (k + 1)), left = ['L1', ...Array.from({ length: main - 1 }, (_, k) => 'K' + (k + 1))], yLead = st.yardLead || 0, E = st.s0 - 25 - yLead, A = Math.max(14, E - st.ladder), B = st.s1 + 60;
      const appr = [], dep = []; let x = Math.max(14, E - (st.fan ? st.fan.right : st.ladder));
      for (let k = 0; k < n - 1; k++) { appr.push([lns[k], x, lns[k + 1], x + LADDER[k], k === 0 ? 'cross' : 'loop', st.index]); x += LADDER[k] + 6; }
      let y = B; for (let k = n - 2; k >= 0; k--) { dep.push([lns[k + 1], y, lns[k], y + LADDER[k], k === 0 ? 'cross' : 'loop', st.index]); y += LADDER[k] + 6; }
      const right = [...appr]; if (main > 1) { // the points to the left of the main line, mirrored
        x = E - st.fan.left; for (let k = 0; k < main - 1; k++) { appr.push([left[k], x, left[k + 1], x + LEFT_LADDER[k], 'loop', st.index]); x += LEFT_LADDER[k] + 6; }
        let z = B; for (let k = main - 2; k >= 0; k--) { if (!k) z = B + st.fan.left - LEFT_LADDER[0]; dep.push([left[k + 1], z, left[k], z + LEFT_LADDER[k], 'loop', st.index]); z += LEFT_LADDER[k] + 6; } y = Math.max(y, z);
      }
      if (st.dead) (st.dead < 0 ? appr : dep).length = 0; // a terminus has points on one side only
      const junction = R.branch && R.branch.at === st.id, yard = st.gD !== null && st.gD !== undefined, big = st.size === 'major' ? 1 : st.size === 'medium' ? 0.7 : 0.45;
      const gD = st.gD ?? (LINE_DS[n - 1] + 5.3);
      const rec = { st, index: st.index, cL: st.platLen * (0.32 + 0.18 * big), cS: st.head ? st.s + st.dead * st.platLen * 0.25 : st.s, a0: st.dead < 0 ? lo - 6 : A, b0: st.dead > 0 ? hi + 6 : y - 6, junction, yard, lines: [...lns, ...left.slice(1)], plats: st.plats, outer: lns[n - 1], gD, promises: new Map(), appr, dep };
      this.stations.push(rec);
      for (let k = 1; k < n; k++) {
        const ln = lns[k]; if (dbl && ln === 'L2') continue;
        const start = st.dead < 0 ? lo : right[k - 1][3], endT = dep.find((t) => t[0] === ln); let end = st.dead > 0 ? hi : endT ? endT[1] : B;
        if (k === n - 1 && junction) { const zoneEnd = st.s + 160 + 520 * (st.size === 'major' ? 1 : st.size === 'medium' ? 0.6 : 0.25); rec.bDiv = Math.max(rec.b0 + 120, Math.min(zoneEnd, L - 260)); end = rec.bDiv; brSpec.push(rec); }
        lines[ln].ext.push([start, end]);
      }
      for (let k = 1; k < main; k++) lines[left[k]].ext.push([st.dead < 0 ? lo : appr.find((t) => t[2] === left[k])[3], st.dead > 0 ? hi : dep.find((t) => t[0] === left[k])[1]]);
      turnouts.push(...appr, ...dep);
      if (yard) { const o = rec.outer, s0 = right[n - 2][3] + 8; rec.g0 = n % 2 === 0 ? Math.min(st.s0 - 14, s0 + 70) : s0 + 60; rec.g1 = st.s1 - 10; lines.G1.ext.push([rec.g0, rec.g1]); turnouts.push([o, s0, 'G1', rec.g0, 'siding-t', st.index]); }
    }
    const inExt = (ln, s) => lines[ln].ext.some(([a, b]) => s >= a - 0.01 && s <= b + 0.01);
    // ---- signals (positions first: they are section boundaries) ----
    const sigs = [];
    const addSig = (o) => { const s = o.legacy !== undefined ? o.s : clearOfMasts(o.s); if (!inExt(o.line, s)) return null; const sg = { id: sigs.length, aspect: 'R', feather: false, route: null, block: null, nextSig: null, token: null, ...o, s }; sigs.push(sg); lines[o.line].bp.add(s); return sg; };
    for (const sg of this.layout.signals) addSig({ s: sg.s, dir: 1, line: 'L1', kind: sg.type, station: sg.station ?? null, number: sg.number, legacy: sg.id });
    const st0 = this.stations[0];
    if (st0 && !this.layout.signals.some((x) => x.type === 'home' && x.station === 0)) addSig({ s: Math.max(6, st0.a0 - 30), dir: 1, line: 'L1', kind: 'home', station: 0 });
    const upLine = dbl ? 'L2' : 'L1', autos = this.layout.signals.filter((x) => x.type === 'auto');
    // double line: down trains use the odd lines (L1, L3, L5), up trains the even ones; single line: any line, either way
    // a big station: down trains use the main and what lies left of it, up trains the other side, so they do not cross each other's way
    const wide = (rec) => dbl && rec.lines.includes('K1'), dnLines = (rec) => rec.lines.filter((l, i) => !dbl || (wide(rec) ? l === 'L1' || l[0] === 'K' : i % 2 === 0)), upLines = (rec) => rec.lines.filter((l, i) => !dbl || (wide(rec) ? l !== 'L1' && l[0] === 'L' : i % 2 === 1));
    for (const rec of this.stations) {
      const st = rec.st, i = rec.index; rec.dnLines = dnLines(rec); rec.upLines = upLines(rec);
      for (const ln of rec.dnLines) if (ln !== 'L1') addSig({ s: st.s1 + 40, dir: 1, line: ln, kind: 'starter', station: i });
      const uh = Math.min(rec.b0 + 45, L - 20); if (uh > rec.b0 + 10) addSig({ s: uh, dir: -1, line: upLine, kind: 'home', station: i });
      // up starters stand between the end of the arrival ladder (s0 - 25) and the platform, so the outermost line gets one too
      for (const ln of rec.upLines) addSig({ s: st.s0 - 20, dir: -1, line: ln, kind: 'starter', station: i });
      if (rec.junction) addSig({ s: rec.bDiv - 60, dir: -1, line: rec.outer, kind: 'home', station: i, branch: true });
    }
    for (const a of autos) addSig({ s: a.s, dir: -1, line: upLine, kind: 'auto' });
    // turnout ends and fouling marks are boundaries too
    const FOUL = 60;
    for (const [A, sa, B, sb] of turnouts) {
      lines[A].bp.add(sa); lines[B].bp.add(sb);
      if (inExt(A, sa + FOUL) && inExt(A, sa + 1)) lines[A].bp.add(sa + FOUL);
      if (inExt(B, sb - FOUL) && inExt(B, sb - 1)) lines[B].bp.add(sb - FOUL);
    }
    for (const rec of brSpec) lines[rec.outer].bp.add(rec.bDiv);
    // ---- straight sections per line ----
    const nIn = new Map(), nOut = new Map();
    const stationAt = (s) => this.stations.find((r) => s > r.a0 - 1 && s < r.b0 + 1);
    for (const [ln, def] of Object.entries(lines)) for (const [e0, e1] of def.ext) {
      const bps = [...new Set([e0, e1, ...[...def.bp].filter((x) => x > e0 + 0.01 && x < e1 - 0.01)])].sort((a, b) => a - b);
      let prev = null;
      for (let k = 0; k < bps.length - 1; k++) {
        const s0 = bps[k], s1 = bps[k + 1]; if (s1 - s0 < 0.3) continue;
        const rec = stationAt((s0 + s1) / 2), ov = rec ? Math.min(s1, rec.st.s1) - Math.max(s0, rec.st.s0) : 0, inPlat = rec && ln !== 'G1' && ov > rec.st.platLen * 0.6;
        let dirs = 'both';
        // double line: the mains are one-way except the short links inside the ladders that crossing moves use
        const link = rec && s1 - s0 < 30 && !inPlat;
        if (dbl && ln === 'L1' && !link) dirs = 'dn';
        if (dbl && ln === 'L2' && !link) dirs = 'up';
        const main = ln === 'L1' || (dbl && ln === 'L2'), vmax = main ? 999 : ln === 'G1' ? 15 : 50;
        const gOff = ln === 'G1' && rec ? rec.gD : def.d;
        const sec = G.add({ kind: ln === 'G1' ? 'siding' : rec && rec.junction && ln === rec.outer && s0 >= rec.b0 - 0.01 ? 'branch' : main ? 'main' : 'loop-line', line: ln, s0, s1, d0: gOff, d1: gOff, dirs, vmax, station: rec ? rec.index : null, platform: inPlat ? (ln === 'G1' ? null : (rec.st.lines ? rec.st.lines.pf[ln] : +ln.slice(1)) || null) : null });
        if (prev && Math.abs(prev.s1 - s0) < 0.01) G.link(prev, sec);
        nIn.set(`${ln}:${s1.toFixed(1)}`, sec); nOut.set(`${ln}:${s0.toFixed(1)}`, sec); prev = sec;
      }
    }
    const getIn = (ln, s) => nIn.get(`${ln}:${s.toFixed(1)}`), getOut = (ln, s) => nOut.get(`${ln}:${s.toFixed(1)}`);
    // ---- turnouts with fouling zones ----
    for (const [A, sa, B, sb, kind, si] of turnouts) {
      const vmax = kind === 'siding-t' ? 15 : 30;
      const dirs = dbl && kind === 'cross' ? 'dn' : 'both';
      const gRec = this.stations[si];
      const dB = B === 'G1' && gRec ? gRec.gD : LINE_D[B];
      const t = G.add({ kind, line: null, s0: sa, s1: sb, d0: LINE_D[A], d1: dB, dirs, vmax, station: si });
      const a = getIn(A, sa), b = getOut(B, sb); G.link(a, t); G.link(t, b);
      const fa = getOut(A, sa); if (fa && fa.s1 - fa.s0 <= FOUL + 0.1) t.foul.push(fa);
      const fb = getIn(B, sb); if (fb && fb.s1 - fb.s0 <= FOUL + 0.1) t.foul.push(fb);
    }
    // ---- branch line beyond the junction: keeps diverging until it leaves the world ----
    for (const rec of brSpec) {
      const s0 = rec.bDiv, s1 = L - 0.5, len = s1 - s0, dO = LINE_D[rec.outer], d1 = dO + Math.min(150, len * 0.25);
      const br = G.add({ kind: 'branch', line: 'B', s0, s1, d0: dO, d1, curve: 'in', vmax: 80, station: null });
      G.link(getIn(rec.outer, s0), br); rec.branchSec = br; rec.branchName = this.route.branch.name;
    }
    G.finalize();
    // ---- signal wiring: entry sections, automatic blocks, next signals ----
    this.signals = sigs;
    for (const sg of sigs) { this.sigAt.set(key(sg.line, sg.s, sg.dir), sg); sg.d = LINE_D[sg.line]; sg.vd = sg.d + (sg.dir > 0 ? -SIG_OFF : SIG_OFF); sg.entry = sg.dir > 0 ? getOut(sg.line, sg.s) : getIn(sg.line, sg.s); }
    sigs.forEach((sg, i) => { if (!sg.number) sg.number = (sg.kind === 'auto' ? 'A' : sg.kind === 'home' ? 'H' : 'S') + (sg.dir > 0 ? 300 : 500) + i; });
    for (const sg of sigs) if (sg.kind === 'auto' && sg.entry) { const r = this.walkStraight(sg.entry, sg.dir); sg.block = r.path; sg.nextSig = r.next; }
    // ---- single-line block tokens (absolute block between stations, plus the boundary blocks) ----
    if (!dbl) {
      const cuts = [0, ...this.stations.flatMap((r) => [r.st.s0 - 40, r.st.s1 + 40]), L];
      for (let k = 0; k < cuts.length; k += 2) {
        const a = cuts[k], b = cuts[k + 1]; if (b - a < 1) continue;
        const tok = { id: this.tokens.length, a, b, dir: 0, holders: new Set(), from: k === 0 ? null : (k / 2 - 1), to: k / 2 < this.stations.length ? k / 2 : null, secs: new Set() };
        for (const sec of G.sections) if (sec.line === 'L1' && sec.s0 >= a - 0.01 && sec.s1 <= b + 0.01) { tok.secs.add(sec); sec.token = tok; }
        this.tokens.push(tok);
      }
      for (const sg of sigs) if (sg.kind === 'auto' && sg.entry && sg.entry.token) sg.token = sg.entry.token;
    }
  }
  // follow the unique permitted continuation until the next same-direction signal (an automatic block)
  walkStraight(sec, dir, max = 40) {
    const path = []; let cur = sec;
    while (cur && path.length < max) {
      path.push(cur);
      const nx = this.sigAtExit(cur, dir); if (nx) return { path, next: nx };
      const cand = (dir > 0 ? cur.next : cur.prev).filter((n) => n.allows(dir));
      if (cand.length !== 1) return { path, next: null, exit: cand.length === 0 && this.isEdge(cur, dir) };
      cur = cand[0];
    }
    return { path, next: null };
  }
  sigAtExit(sec, dir) { if (!sec.line) return null; return this.sigAt.get(key(sec.line, dir > 0 ? sec.s1 : sec.s0, dir)) || null; }
  // the buffers of a terminus
  atBuffers(sec, dir) { return dir > 0 ? this.hi < this.L - 1 && sec.s1 >= this.hi - 1 : this.lo > 1 && sec.s0 <= this.lo + 1; }
  isEdge(sec, dir) { return dir > 0 ? sec.s1 >= this.L - 1 : sec.s0 <= 1; }
  // tracks present at s (for geometry and clearances)
  tracksAt(s) { return this.graph.at(s).filter((sec) => s >= sec.s0 && s <= sec.s1); }
  nearTrack(s, d) { return this.graph.nearest(s, d); }
  rightEdge(s) { let m = 0; for (const sec of this.graph.at(s)) if (s >= sec.s0 && s <= sec.s1 && sec.line !== 'B') m = Math.max(m, sec.d(s)); return m; }
  /* ---- the overhead line ---- */
  // the platform under (s, d)
  platAt(s, d) { for (const r of this.stations) if (s > r.st.s0 - 0.5 && s < r.st.s1 + 0.5) for (const p of r.plats) if (d > p.a - 0.3 && d < p.b + 0.3) return p; return null; }
  // Over a yard of three or more tracks, and at points where a mast has no room, one lattice portal carries all the wires, where no road bridge is in the way; on a platform its uprights
  // stand back from the edge and pass through the roof. { ds: tracks, a, z: outer uprights, posts } for mast position k (every 45 m), or null.
  // noPortal(s): the world's own objections, asked once.
  portalAt(k) {
    const P = (this._portals ||= new Map()); if (P.has(k)) return P.get(k); let r = null; const s = k * MAST, on = this.graph.at(s).filter((t) => s >= t.s0 && s <= t.s1 && t.kind !== 'branch'), lines = on.filter((t) => t.line);
    if (this.wire && lines.length && (lines.length >= 3 || on.length > 1 && lines.some((t) => !this.postSide(s, t.d(s), t))) && !(this.route.tunnels || []).some((t) => s > t.s0 - 6 && s < t.s1 + 6) && !this.route.bridges.some((b) => Math.abs(s - b.s) < b.len / 2 + 3) && !(this.noPortal && this.noPortal(s))) {
      const d = on.map((t) => t.d(s)), lo = Math.min(...d), hi = Math.max(...d), Y = this.yards, end = (e, q) => { const p = this.platAt(s, e + q * 3.3), x = p ? this.postSpot(p, -q) : e + q * 3.3; return p ? (Y && Y.at(s, x, 2.4) < 2.4 ? null : x) : Y ? Y.clear(s, x, q) : x; };
      const a = end(lo, -1), z = end(hi, 1), posts = a !== null && z !== null ? this.portalPosts(s, a, z, d) : null; if (posts) r = { a, z, posts, ds: on.map((t) => { const q = t.d(s), free = (side) => on.every((o) => o === t || Math.abs(o.d(s) - q - side * 2.65) > 1.85); return { d: q, arm: !!t.line && t.kind !== 'siding', side: free(1) ? 1 : -1 }; }) };
    }
    P.set(k, r); return r;
  }
  // where a mast stands on a platform: 4.75 m from the middle of the track, clear of the columns in the middle. e: at its low (-1) or high edge
  postSpot(p, e = -1) { const o = Math.min(3.11, Math.max(0.7, p.b - p.a - 0.7)); return e > 0 ? p.b - o : p.a + o; }
  // uprights of a portal: at both ends, and over a wide yard also between two tracks that leave room, at most 48 m apart
  portalPosts(s, a, z, ds) {
    const P = [a], C = new Set(); if (z - a > 48) for (let q = a + 6; q < z - 6; q += 0.5) { const p = this.platAt(s, q); if (p) C.add(this.postSpot(p)); else if (ds.every((d) => Math.abs(d - q) > 2.55) && !(this.yards && this.yards.at(s, q, 2.55) < 2.55)) C.add(q); }
    let last = a, best = null; for (const q of [...C].sort((x, y) => x - y)) { if (z - last <= 48) break; if (q - last > 48) { if (best === null) return null; P.push(last = best); best = null; } if (q - last > 14) best = q; }
    if (z - last > 48) { if (best === null || z - best > 48 || best - last > 48) return null; P.push(best); } P.push(z); return P;
  }
  // mast of a track at (s, d): on its right (1) or its left (-1), or none (0), because a portal, a truss or nothing at all carries the wire there
  mastSide(s, d, sec = null) {
    if (!this.wire || this.portalAt(Math.round(s / MAST)) || this.route.bridges.some((b) => HANG[b.kind] && Math.abs(s - b.s) < b.len / 2)) return 0; // in a truss the wires hang from the truss
    return this.postSide(s, d, sec);
  }
  // the side with room for a mast, beside a platform rather than on it
  postSide(s, d, sec = null) {
    const ok = (side) => { const md = d + side * 3.4; if (this.yards && this.yards.at(s, md, 2.3) < 2.3) return false; for (const t of this.graph.at(s)) if (t !== sec && s >= t.s0 && s <= t.s1 && Math.abs(md - t.d(s)) < 2.5) return false; return true; }, R = ok(1), L = ok(-1);
    return R && L ? (this.platAt(s, d + 3.4) && !this.platAt(s, d - 3.4) ? -1 : 1) : R ? 1 : L ? -1 : 0;
  }
  // every mast and upright that stands on the platforms of a station: [s, d]
  platformPosts(st) {
    const out = []; if (this.wire) for (let k = Math.ceil((st.s0 - 1) / MAST); k * MAST <= st.s1 + 1; k++) { const s = k * MAST, po = this.portalAt(k); if (po) { for (const q of po.posts) if (this.platAt(s, q)) out.push([s, q]); continue; } for (const t of this.graph.at(s)) if (t.line && !t.turnout && t.kind !== 'siding' && s >= t.s0 && s <= t.s1) { const d = t.d(s), q = d + this.mastSide(s, d, t) * 3.4; if (q !== d && this.platAt(s, q)) out.push([s, q]); } }
    return out;
  }
  roofAt(s, d) { for (const r of this.stations) if (Math.abs(s - r.cS) < r.cL + 4) for (const p of r.plats) if (d > p.a - 0.8 && d < p.b + 0.8) return true; return false; }
  stationRec(i) { return this.stations[i]; }
  section(line, s) { for (const sec of this.graph.at(s)) if (sec.line === line && s >= sec.s0 - 0.01 && s <= sec.s1 + 0.01) return sec; return null; }
  update() { this.signalling.update(); }
}

// Sections a train covers, with sequential release of everything its tail has left behind.
export class BlockOccupancyManager {
  constructor(net) { this.net = net; }
  occupy(train) {
    const lo = Math.min(train.head, train.tail), hi = Math.max(train.head, train.tail), now = new Set();
    for (const sec of train.path) if (sec.s1 > lo + 0.05 && sec.s0 < hi - 0.05) now.add(sec);
    for (const sec of train.occ) if (!now.has(sec)) { sec.occ.delete(train.id); this.net.routes.releaseSection(sec, train); }
    for (const sec of now) sec.occ.add(train.id);
    train.occ = now;
    // drop the passed sections from the front of the path
    while (train.path.length > 1 && !now.has(train.path[0])) train.path.shift();
  }
  vacate(train) { for (const sec of train.occ) { sec.occ.delete(train.id); this.net.routes.releaseSection(sec, train); } train.occ = new Set(); for (const sec of train.path) this.net.routes.releaseSection(sec, train); train.path = []; }
}

// Switch locking, fouling zones, single-line tokens and line-clear promises.
export class InterlockingManager {
  constructor(net) { this.net = net; }
  switchesOn(path) {
    const out = [];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], [p, q] = a.s1 <= b.s0 + 0.01 ? [a, b] : [b, a];
      if (p.junction && p.next.length > 1) out.push([p.junction, q]);
      if (q.junctionPrev && q.prev.length > 1) out.push([q.junctionPrev, p]);
    }
    return out;
  }
  tokenFor(path) { const set = new Set(); for (const sec of path) if (sec.token) set.add(sec.token); return [...set]; }
  tokenOk(sg, id) {
    const toks = sg.kind === 'auto' ? (sg.token ? [sg.token] : []) : sg.route ? this.tokenFor(sg.route.path) : [];
    return toks.every((t) => t.dir === 0 || (t.dir === sg.dir && (!id || t.holders.has(id) || sg.kind === 'auto')));
  }
  canSet(path, train, dir) {
    for (const sec of path) { if (!sec.freeFor(train.id)) return { ok: false, by: sec.holder(), sec }; for (const f of sec.foul) if (!f.freeFor(train.id)) return { ok: false, by: f.holder(), sec: f }; }
    for (const [sw, leg] of this.switchesOn(path)) if (!sw.canSet(leg, train.id)) return { ok: false, by: sw.lock, sw };
    for (const t of this.tokenFor(path)) if (t.dir !== 0 && t.dir !== dir) return { ok: false, by: [...t.holders][0], token: t };
    return { ok: true };
  }
  lock(path, train, dir) {
    for (const sec of path) { sec.res = train.id; for (const f of sec.foul) if (f.res === null) { f.res = train.id; (f.foulBy ||= new Set()).add(sec); } }
    for (const [sw, leg] of this.switchesOn(path)) sw.set(leg, train.id);
    for (const t of this.tokenFor(path)) { t.dir = dir; t.holders.add(train.id); train.tokens.add(t); }
  }
  releaseSwitches(sec, train) { for (const sw of [sec.junction, sec.junctionPrev, ...sec.prev.map((p) => p.junction), ...sec.next.map((n) => n.junctionPrev)]) if (sw && sw.lock === train.id) { const still = [sw.trunk, ...sw.legs].some((x) => x !== sec && (x.occ.has(train.id) || x.res === train.id)); if (!still) sw.lock = null; } }
  releaseTokens(train) {
    for (const t of [...train.tokens]) {
      const inside = [...t.secs].some((sec) => sec.occ.has(train.id) || sec.res === train.id);
      if (!inside) { t.holders.delete(train.id); train.tokens.delete(t); if (!t.holders.size) t.dir = 0; }
    }
  }
}

// Signal-to-signal routes: enumerate, check, reserve, release.
export class RouteReservationManager {
  constructor(net) { this.net = net; }
  candidates(sg) {
    const net = this.net, out = [], dir = sg.dir;
    if (!sg.entry) return out;
    const walk = (sec, path) => {
      if (path.length > 90) return;
      const p = path.concat(sec), end = net.sigAtExit(sec, dir);
      if (end) { out.push({ path: p, next: end, exit: false }); return; }
      const nx = (dir > 0 ? sec.next : sec.prev).filter((n) => n.allows(dir));
      if (!nx.length) { const buffers = net.atBuffers(sec, dir), edge = net.isEdge(sec, dir); out.push({ path: p, next: null, exit: edge, buffers, dead: !edge && !buffers }); return; }
      for (const n of nx) walk(n, p);
    };
    walk(sg.entry, []);
    for (const c of out) { c.diverging = c.path.some((s) => s.turnout); c.line = this.endLine(c, dir); c.platform = c.path.find((s) => s.platform)?.platform ?? null; c.branch = c.path.some((s) => s.kind === 'branch' || s.line === 'B'); }
    return out.filter((c) => !c.dead);
  }
  endLine(c, dir) { for (let i = c.path.length - 1; i >= 0; i--) if (c.path[i].platform) return c.path[i].line; return c.path[c.path.length - 1].line; }
  set(sg, cand, train) {
    const il = this.net.interlocking; const chk = il.canSet(cand.path, train, sg.dir); if (!chk.ok) return chk;
    il.lock(cand.path, train, sg.dir);
    sg.route = { train: train.id, path: cand.path, next: cand.next, buffers: cand.buffers, diverging: cand.diverging, platform: cand.platform };
    train.appendRoute(cand.path);
    return { ok: true };
  }
  releaseSection(sec, train) {
    if (sec.res === train.id) sec.res = null;
    for (const f of this.net.graph.sections.length ? sec.foul : []) if (f.res === train.id && f.foulBy) { f.foulBy.delete(sec); if (!f.foulBy.size) { f.res = null; f.foulBy = null; } }
    this.net.interlocking.releaseSwitches(sec, train);
    this.net.interlocking.releaseTokens(train);
  }
  // signal goes back to danger once the train has passed it
  passed(sg) { sg.route = null; }
}

export class SignalSystem {
  constructor(net) { this.net = net; }
  update() { const memo = new Map(); for (const sg of this.net.signals) this.aspect(sg, memo); }
  aspect(sg, memo) {
    if (memo.has(sg)) return memo.get(sg);
    memo.set(sg, 'R');
    let a = 'R', feather = false;
    if (sg.kind === 'auto') {
      if (sg.block && sg.block.every((sec) => sec.clear()) && this.net.interlocking.tokenOk(sg, null)) a = sg.nextSig ? (this.aspect(sg.nextSig, memo) === 'R' ? 'Y' : 'G') : 'G';
    } else if (sg.route) {
      const id = sg.route.train;
      if (sg.route.path.every((sec) => sec.freeFor(id)) && this.net.interlocking.tokenOk(sg, id)) { a = sg.route.next ? (this.aspect(sg.route.next, memo) === 'R' ? 'Y' : 'G') : sg.route.buffers ? 'Y' : 'G'; feather = sg.route.diverging; }
    }
    sg.aspect = a; sg.feather = a !== 'R' && feather; memo.set(sg, a); return a;
  }
}
// The same alignment seen from the far side: metre s lies at 2c - s and left becomes right. What is built for the left of a station then
// stands on its right (shift: how far apart the two edges of the station are), lettering and all.
export function turnedPath(path, c, shift) {
  return {
    length: path.length, route: path.route, get ox() { return path.ox; }, get oz() { return path.oz; },
    at(s, o = {}) { path.at(2 * c - s, o); o.x -= Math.sin(o.h) * shift; o.z += Math.cos(o.h) * shift; o.h += Math.PI; return o; },
    world(s, d = 0, up = 0, v) { return path.world(2 * c - s, shift - d, up, v); },
  };
}
// A view of the alignment shifted sideways by D metres (second-track bridges, double-line level crossings)
export function offsetPath(path, D) {
  return {
    length: path.length, route: path.route, get ox() { return path.ox; }, get oz() { return path.oz; },
    at(s, o = {}) { path.at(s, o); o.x -= Math.sin(o.h) * D; o.z += Math.cos(o.h) * D; return o; },
    world(s, d = 0, up = 0, v) { return path.world(s, d + D, up, v); },
  };
}
