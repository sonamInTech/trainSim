// Checks every tunnel of the game: is the mouth open, does any piece of land lie in the way, does a signal stand inside,
// do the wall of the portal and its side walls stand on the ground (some mouths open right onto a bridge)?
// The ground is measured on the triangles that are drawn, on the strip beside the rails and on the squares of land of every size.
//   node scripts/audit-tunnels.mjs [part/of] [route id …]        WHERE=1 lists the places
import { registerHooks } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
const www = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../www'), url = (p) => pathToFileURL(path.join(www, p)).href;
registerHooks({ resolve(s, c, next) { return s === 'three' ? { shortCircuit: true, url: url('vendor/three/build/three.module.js') } : s.startsWith('three/addons/') ? { shortCircuit: true, url: url('vendor/three/examples/jsm/' + s.slice(13)) } : next(s, c); } });
const net0 = globalThis.fetch; globalThis.fetch = async (u, o) => (String(u).startsWith('assets/') ? new Response(fs.readFileSync(path.join(www, String(u)))) : net0(u, o));
globalThis.createImageBitmap = async (b) => { const v = new DataView(await b.arrayBuffer()), t = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15)); let w, h; if (t === 'VP8 ') { w = v.getUint16(26, true) & 0x3fff; h = v.getUint16(28, true) & 0x3fff; } else if (t === 'VP8L') { const n = v.getUint32(21, true); w = (n & 0x3fff) + 1; h = (n >> 14 & 0x3fff) + 1; } else { w = 1 + (v.getUint32(24, true) & 0xffffff); h = 1 + (v.getUint32(26, true) >> 8); } return { width: w, height: h, close() {} }; };
const ctx = () => new Proxy({ measureText: () => ({ width: 20 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w = 512, h = 512) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(120) }) }, { get: (t, k) => (k in t ? t[k] : () => {}) });
globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: ctx }) }; globalThis.window = globalThis;
const { ROUTES, Path, buildLayout } = await import(url('js/world/route.js')), { REAL } = await import(url('js/data/real/lines.js')), { loadReal, RealLand } = await import(url('js/world/real.js'));
const { RailwayNetworkManager } = await import(url('js/rail/network.js')), { Yards } = await import(url('js/world/yardTracks.js')), { Ground, terrainChunk } = await import(url('js/world/terrain.js'));
const { crownY, roomOf, boreOf, tunnelLook, bankAt, wingOf, FOOT } = await import(url('js/world/tunnel.js')), { synthesizeCorridorRoute } = await import(url('js/game/RoutePlanner.js')), { TownLand } = await import(url('js/world/townLand.js')), { loadTowns } = await import(url('js/world/townMap.js'));
const CORR = JSON.parse(fs.readFileSync(path.join(www, 'js/data/corridors.json'))).corridors;
const args = process.argv.slice(2), part = (args[0] || '').includes('/') ? args.shift().split('/').map(Number) : [0, 1], only = args;
const packs = new Map(), reader = async (n) => packs.get(n) || packs.set(n, JSON.parse(fs.readFileSync(path.join(www, 'assets/real/towns', n + '.json')))).get(n);
const real = Object.values(REAL).filter((r) => r.tunnels?.length), classic = Object.values(ROUTES).filter((r) => !r.real && r.tunnels?.length), made = [];
for (const c of CORR) { const r = synthesizeCorridorRoute({ fromCode: c.stations[0], toCode: c.stations.at(-1), stopCodes: c.stations }); if (r?.tunnels?.length) made.push(r); }
const mat = null, drain = (it) => { let r; while (!(r = it.next()).done); return r.value; };
// one job = one line, long ones by map section, so that the parts take about the same time
const jobs = []; for (const r of real) { const by = new Map(); for (const [i, t] of r.tunnels.entries()) for (const e of [0, 1]) { const k = Math.floor((e ? t.s1 : t.s0) / 12000); by.has(k) || by.set(k, []); by.get(k).push([i, e]); } for (const [k, L] of by) jobs.push([r, L, k]); } for (const r of [...classic, ...made]) jobs.push([r, r.tunnels.flatMap((t, i) => [[i, 0], [i, 1]]), -1]);
let mouths = 0, shut = 0, sigs = 0, hang = 0, lines = new Set(); const kept = new Map();
async function lay(route) { // the line as the game lays it
  if (kept.has(route)) return kept.get(route); if (!route.real) await loadTowns(route, reader); const data = route.real ? await loadReal(route, 0) : null, P = new Path(route), layout = buildLayout(route, P), net = new RailwayNetworkManager(route, P, layout); net.yards = new Yards(P, net); const o = { data, P, layout, net }; kept.set(route, o);
  const T = route.tunnels || [], wrong = new Set(); for (const g of net.signals) for (const t of T) if (g.s > t.s0 - 14 && g.s < t.s1 + 14) wrong.add(`${g.kind}${g.dir > 0 ? '+' : '-'} ${Math.round(g.s)} (${Math.round(t.s0)}-${Math.round(t.s1)})`);
  for (const g of layout.signals) for (const t of T) if (g.s > t.s0 - 14 && g.s < t.s1 + 14) wrong.add(`layout ${g.type} ${Math.round(g.s)}`); if (wrong.size) { sigs += wrong.size; console.log(route.id.padEnd(12), wrong.size, 'SIGNALS IN A TUNNEL', process.env.WHERE ? [...wrong].join(', ') : ''); }
  return o; }
// how far a mesh reaches into the clear room of the mouth: from 60 m in front of it to 120 m inside
function blocked(route, P, t, e, m) {
  const [dl, dr] = roomOf(!!route.double), s0 = e ? t.s1 : t.s0, dir = e ? 1 : -1, pos = m.geometry.attributes.position.array, ix = m.geometry.index.array, q = P.at(s0, {}), p = {}, out = [], far = 150, long = t.s1 - t.s0, first = e ? t.s1 : 0; let n = 0, at = [0, 0, 0];
  const sd = (x, z) => { let s = s0 + (x - q.x) * Math.cos(q.h) + (z - q.z) * Math.sin(q.h); for (let i = 0; i < 4; i++) { s = Math.max(1, Math.min(P.length - 1, s)); P.at(s, p); s += (x - p.x) * Math.cos(p.h) + (z - p.z) * Math.sin(p.h); } P.at(Math.max(0, Math.min(P.length, s)), p); out[0] = s; out[1] = -(x - p.x) * Math.sin(p.h) + (z - p.z) * Math.cos(p.h); out[2] = p.y; return out; };
  const V = pos.length / 3, near = new Uint8Array(V); for (let i = 0; i < V; i++) near[i] = Math.hypot(pos[i * 3] - q.x, pos[i * 3 + 2] - q.z) < far + 420 ? 1 : 0;
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i], b = ix[i + 1], c = ix[i + 2]; if (a === b || b === c || a === c /* taken out by openBores */ || !(near[a] || near[b] || near[c])) continue; const A = a * 3, B = b * 3, C = c * 3; if (Math.min(pos[A + 1], pos[B + 1], pos[C + 1]) > q.y + 40 || Math.max(pos[A + 1], pos[B + 1], pos[C + 1]) < q.y - 40) continue;
    const ux = pos[B] - pos[A], uz = pos[B + 2] - pos[A + 2], vx = pos[C] - pos[A], vz = pos[C + 2] - pos[A + 2], big = Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz), Math.hypot(ux - vx, uz - vz), Math.abs(pos[B + 1] - pos[A + 1]) * 0.7, Math.abs(pos[C + 1] - pos[A + 1]) * 0.7), N = Math.min(60, Math.max(2, Math.ceil(big / 1.6)));
    for (let j = 0; j <= N; j++) for (let k = 0; k <= N - j; k++) { const f = j / N, g = k / N, x = pos[A] + ux * f + vx * g, z = pos[A + 2] + uz * f + vz * g; if (Math.abs(x - q.x) > far || Math.abs(z - q.z) > far) continue; const y = pos[A + 1] + (pos[B + 1] - pos[A + 1]) * f + (pos[C + 1] - pos[A + 1]) * g, [s, d, y0] = sd(x, z), inn = (s - s0) * -dir; if (inn < -60 || inn > Math.min(120, long - 1)) continue; if (route.tunnels.some((o) => o !== t && s > o.s0 - 40 && s < o.s1 + 40)) continue;
      const top = inn > 0 ? crownY(!!route.double, d) - 0.15 : 6.4, wide = inn > 0 ? d > dl + 0.15 && d < dr - 0.15 : d > -2.4 && d < (route.double ? 7.7 : 2.4); if (wide && y - y0 > (inn > 0 ? -0.4 : 0.1) && y - y0 < top) { n++; if (y - y0 > at[2]) at = [Math.round(inn), +d.toFixed(1), +(y - y0).toFixed(1)]; } } }
  return n > 3 ? [n, ...at] : null; }
const N = jobs.length, mine = jobs.filter((j, n) => (only.length ? only.includes(j[0].id) : true)).filter((j, n) => n % part[1] === part[0]), t0 = Date.now();
for (const [route, list, k] of mine) {
  const { data, P, layout, net } = await lay(route); lines.add(route.id); let land = null, G = null, T = null;
  if (route.real) { land = new RealLand(data, route, P, layout, net); for (const q of [k - 1, k, k + 1]) if (q >= 0 && q < data.n) for (const _ of land.attach(await data.load(q))); }
  else { G = new Ground(route, P, layout, net); G.yards = net.yards; T = new TownLand({ route, path: P, layout, net, ground: G, yards: net.yards, lite: false, root: null }); for (const f of T.towns) if (f.hills && route.tunnels.some((t) => t.s0 < f.zone.s1 + 200 && t.s1 > f.zone.s0 - 200)) for (f.job = T.prepareGen(f); !f.job.next().done;); }
  for (const [i, e] of list) { const t = route.tunnels[i], s = e ? t.s1 : t.s0; if (s < net.lo + 5 || s > net.hi - 5) continue; mouths++; const w = P.world(s), bad = [];
    { const dir = e ? 1 : -1, room = bankAt(route.bridges, s, dir), len = wingOf(room), S = boreOf(!!route.double, tunnelLook(route, t, i, layout.stations, route.region).kind), H = (q, d) => { const v = P.world(q, d, 0); return (land ? land.surface(v.x, v.z) : G.height(q, d)) - P.at(q, {}).y; }; let low = 0, at = '';
      for (let d = S.top[0] - 0.7; d <= S.top[1] + 0.7; d += 1) { const h = H(s + dir * 0.4, d) - (room < 3 ? FOOT + 0.95 : 0); if (h < low) { low = h; at = 'portal'; } } for (let o = 0.5; o <= len; o += 0.5) for (const sd of [-1, 1]) for (const k of [0.1, 0.6, 1.5]) { const h = H(s + dir * o, (sd < 0 ? S.lo : S.hi) + sd * k); if (h < low) { low = h; at = 'side wall ' + o + ' m out'; } }
      if (low < -1.5) { hang++; if (process.env.WHERE) console.log(route.id.padEnd(12), 'tunnel', i, e ? 'end' : 'start', Math.round(s), at, 'hangs', (-0.9 - low).toFixed(1), 'm over the ground'); } }
    const ck = Math.floor(s / 200); for (let c = Math.max(0, ck - 1); c <= ck + 1 && c * 200 < P.length - 2; c++) { const a = c * 200, b = Math.min(a + 200, P.length - 1), m = land ? drain(land.stripGen(a, b, mat)) : terrainChunk(G, a, b, mat), r = blocked(route, P, t, e, m); if (r) bad.push(['strip', ...r]); m.geometry.dispose?.(); }
    if (land) for (const size of [240, 480, 960]) /* the next size, 1920, only stands more than 1.6 km away */ for (const dx of [-60, 60]) for (const dz of [-60, 60]) { const x = Math.floor((w.x + dx) / size) * size, z = Math.floor((w.z + dz) / size) * size; if (dx > 0 && x === Math.floor((w.x - 60) / size) * size || dz > 0 && z === Math.floor((w.z - 60) / size) * size) continue; const m = drain(land.tileGen(x, z, size)), r = blocked(route, P, t, e, m); if (r) bad.push([size, ...r]); land.retire(m); }
    if (bad.length) { shut++; if (process.env.WHERE) console.log(route.id.padEnd(12), 'tunnel', i, e ? 'end' : 'start', Math.round(s), bad.map((b) => `${b[0]}: ${b[1]} points, highest ${b[4]} m over the rails, ${b[2]} m inside, ${b[3]} beside`).join(' | ')); } }
  if (land) for (const q of [...land.secs.keys()]) land.detach(q);
}
console.log(`part ${part.join('/')}:`, lines.size, 'lines,', mouths, 'mouths looked at,', shut, 'with land in the way,', hang, 'hanging in the air,', sigs, 'signals in tunnels', ((Date.now() - t0) / 1000).toFixed(0) + ' s'); process.exit(shut || sigs || hang ? 1 : 0);
