// The way out of a station on a hill of the classic and network lines (Shimla, Lumding, Ghats). Tries the building on both sides of the line and several
// limits for cuttings and banks, builds the surroundings each time as the game does and measures the land afterwards: walls of earth (over 9 m between
// two points of the ground), dams (road over 8 m above the land). The best one is kept as the road to the door (key w of the town packs) and the side in towns.js.
//   node scripts/real/hills.mjs [CODE ...]      ONE=<file> only looks (in this process) and writes what it found there; SIDES=0 or 1 tries one side; WHERE=1 lists places
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
const www = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'www'), js = (f) => import(pathToFileURL(path.join(www, 'js', f)).href), lib = (f) => pathToFileURL(path.join(www, 'vendor/three', f)).href;
registerHooks({ resolve: (n, c, next) => n === 'three' ? { shortCircuit: true, url: lib('build/three.module.js') } : n.startsWith('three/addons/') ? { shortCircuit: true, url: lib('examples/jsm/' + n.slice(13)) } : next(n, c) });
globalThis.window = globalThis; const ctx = new Proxy({ measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w = 512, h = 512) => ({ data: new Uint8ClampedArray(w * h * 4) }) }, { get: (t, k) => (k in t ? t[k] : () => {}), set: () => true }); globalThis.document ||= { createElement: () => ({ width: 512, height: 512, getContext: () => ctx }) };
const { ROUTES, Path, buildLayout } = await js('world/route.js'), { RailwayNetworkManager } = await js('rail/network.js'), { Yards } = await js('world/yardTracks.js'), { Ground } = await js('world/terrain.js'), { TownLand } = await js('world/townLand.js'), { loadTowns } = await js('world/townMap.js'), { TOWNS } = await js('data/real/towns.js'), { synthesizeCorridorRoute } = await js('game/RoutePlanner.js');
const { climb } = await import('./climb.mjs'), CORR = JSON.parse(readFileSync(path.join(www, 'js/data/corridors.json'))).corridors, packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n), code = (s) => s.code || s.id;
export const HILLS = 'KOTI DMP SML REAI GMM SWO BOF SOL SLR KDZ SGS TVI JTO SHZ KMTI TSL KEJ KANO'.split(' ');
// what towns.js says now is not the side of the map for these: they were moved to the other side
const MOVED = new Set((process.env.MOVED ?? 'DMP BOF SWO').split(' '));
if (!process.env.ONE) { // four at a time, then the best of each goes into the packs
  const list = process.argv.slice(2).length ? process.argv.slice(2) : HILLS, tmp = mkdtempSync(path.join(tmpdir(), 'hills-')), queue = list.slice(), work = async () => { while (queue.length) { const c = queue.shift(); await new Promise((ok) => spawn('node', [fileURLToPath(import.meta.url), c], { env: { ...process.env, ONE: path.join(tmp, c + '.json') }, stdio: ['ignore', 'inherit', 'ignore'] }).on('close', ok)); } };
  await Promise.all([1, 2, 3, 4].map(work)); const F = {}, file = path.join(www, 'js/data/real/towns.js'); let T = readFileSync(file, 'utf8');
  for (const c of list) { let R = []; try { R = JSON.parse(readFileSync(path.join(tmp, c + '.json')))[c]; } catch {} const o = R.find((q) => q.len && !q.walls && !q.dams); if (!o) { console.log(c, 'NO GOOD WAY FOUND, nothing changed'); continue; } const n = readdirSync(path.join(www, 'assets/real/towns')).find((f) => { F[f] ||= JSON.parse(readFileSync(path.join(www, 'assets/real/towns', f), 'utf8')); return F[f][c]; }); F[n][c].w = [2, ...o.P]; writeFileSync(path.join(www, 'assets/real/towns', n), JSON.stringify(F[n])); T = T.replace(new RegExp(`("${c}": \\[\\d+,\\d+,\\d+,)[01]`), `$1${o.side}`); console.log(c, 'side', o.side, o.len, 'm kept'); }
  writeFileSync(file, T); process.exit(0);
}
const jobs = Object.values(ROUTES).filter((r) => !r.real), all = new Set(jobs.flatMap((r) => r.stations.map(code)));
for (const c of CORR) if (!c.stations.every((x) => all.has(x))) { const r = synthesizeCorridorRoute({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations }); if (r) { jobs.push(r); for (const s of r.stations) all.add(code(s)); } }
const codes = process.argv.slice(2).length ? process.argv.slice(2) : HILLS, best = {};
// walls and dams round the station, as scripts/audit-land.mjs counts them
function measure(T, f, W) {
  const { net, ground, path: P, route } = W, out = { walls: 0, high: 0, dams: 0, top: 0 }; let prev = null; for (let s = Math.max(f.zone.s0 - 500, net.lo); s <= Math.min(f.zone.s1 + 500, net.hi); s += 8) { const D = ground.colsAt(s), Y = D.map((d) => ground.height(s, d)), gap = route.tunnels.some((t) => Math.abs(s - t.s0) < 60 || Math.abs(s - t.s1) < 60) || (route.bridges || []).some((q) => Math.abs(s - q.s) < q.len / 2 + 40); if (!gap) for (let i = 1; i < D.length; i++) { const w = D[i] - D[i - 1], h = Math.abs(Y[i] - Y[i - 1]), e = prev && prev.length === Y.length ? Math.abs(Y[i] - prev[i]) : 0; if (h > 9 && h / w > 1.45 || e > 12.15 && e / 8 > 1.45) { out.walls++; out.high = Math.max(out.high, h, e); if (process.env.WHERE) console.log('   wall', Math.round(s - f.st.s), Math.round(D[i]), h.toFixed(0), e.toFixed(0)); } } prev = Y; }
  for (const R of f.list || []) for (let i = 0; i < R.n; i++) if (!(R.F[i] & 6)) { const up = R.Y[i] - R.G[i]; if (up > 8) out.dams++; if (Math.abs(up) > Math.abs(out.top)) out.top = up; } return out;
}
for (const c of codes) {
  const route = jobs.find((r) => r.stations.some((s) => code(s) === c)); if (!route) { console.log(c, 'not on a line'); continue; } const res = [], old = TOWNS[c][3], was = MOVED.has(c) ? old ^ 1 : old;
  for (const side of process.env.SIDES ? [+process.env.SIDES] : [was, was ^ 1]) if (side === was || !res.some((o) => o.len && !o.walls && !o.dams)) for (const [dig, steep] of [[3, 0.6], [4, 0.85], [3, 0.72], [4, 0.7], [5, 1], []].filter((q) => q.length || side === was)) {
    if (dig && res.some((o) => o.side === side && o.len && !o.walls && !o.dams)) continue; TOWNS[c][3] = side; const t0 = performance.now(), make = async (w) => { await loadTowns(route, reader); const P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout), ground = new Ground(route, P, layout, net), W = { route, path: P, layout, net, ground, yards: (ground.yards = net.yards = new Yards(P, net)), lite: false, root: null }, T = new TownLand(W), f = T.towns.find((q) => code(q.st) === c); f.D = { ...f.D, w }; return { T, f, W }; };
    let { T, f, W } = await make(0);
    T.long = T.soft = true; T.climb = q(dig0(dig), steep); T.prepare(f); const F = f.pre?.found, o = { side, dig, steep, len: F ? Math.round(f.pre.far) : 0, hills: !!f.hills };
    if (F) { o.P = []; for (let i = 0; i < F.length; i += 2) for (let n = i ? Math.ceil(Math.hypot(F[i] - F[i - 2], F[i + 1] - F[i - 1]) / 10) : 1, e = 1; e <= n; e++) { /* a point every 10 m, for straight on the land is not straight beside a curved line */ const u = i ? e / n : 1, j = i || 2, a = T.near(F[j - 2] + (F[i] - F[j - 2]) * u, F[j - 1] + (F[i + 1] - F[j - 1]) * u); o.P.push(...f.uv(a.s, f.unwarp(a.s, a.d)).map((v) => +v.toFixed(1))); } if (process.env.WHERE) console.log('   first', JSON.stringify(measure(T, f, W))); ({ T, f, W } = await make([2, ...o.P])); T.prepare(f); } /* built once more from the stored way, as the game does it */ Object.assign(o, measure(T, f, W), { ms: Math.round(performance.now() - t0) }); res.push(o); if (process.env.WHERE && F) { const l = []; for (let i = 0; i < F.length; i += 2) { const a = T.near(F[i], F[i + 1]); l.push(Math.round(a.s - f.st.s) + ',' + Math.round(a.d)); } console.log('   zone', Math.round(f.zone.s0 - f.st.s), Math.round(f.zone.s1 - f.st.s), 'way', l.join(' ')); } console.log(c, 'side', side, side === was ? '' : '(other)', 'dig', dig ?? '-', 'steep', steep ?? '-', 'way', o.len || '-', 'walls', o.walls, o.high.toFixed(0) + ' m', 'dams', o.dams, 'highest', o.top.toFixed(1), o.ms + ' ms');
  }
  TOWNS[c][3] = old; best[c] = res;
}
function dig0(d) { return d ?? 0; } function q(dig, steep) { return dig ? (l, s, Q, o) => climb(l, s, Q, { ...o, dig, steep, grade: +(process.env.GRADE || 0.1), reach: +(process.env.REACH || 12000), G: +(process.env.STEP || 7) }) : () => null; }
writeFileSync(process.env.ONE, JSON.stringify(best));
