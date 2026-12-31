// Joins the stations of the classic lines and of the all-India network to a main road, where the map gives none that fits the land of the game.
//   node scripts/real/doors.mjs ways [CODE ...]    looks for the way from the yard to the next main road, or out of sight, over the game's own ground and
//                                                  keeps it as the road to the door (key w of the town packs). Without codes: the list below
//   node scripts/real/doors.mjs wide [part/of]     every lane that is part of the way to the main road becomes as wide as a main road (class 3 -> 2)
//   node scripts/real/doors.mjs real [CODE ...]    the real lines: looks for the ways of REAL_WAYS and writes www/js/data/real/doors.js
//   node scripts/real/doors.mjs lanes [line ...]   the real lines: makes the lanes on the way to the main road wider (sections s<k>.json)
// Run it after pack_towns.py (it writes into the packs), then scripts/audit-access.mjs until every station is joined.
import { readFileSync, writeFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), towns = path.join(root, 'www/js/data/real/towns.js'), packs = path.join(root, 'www/assets/real/towns'), tmp = mkdtempSync(path.join(tmpdir(), 'doors-'));
// Stations whose building stands on the other side than the map (or, where it names none, the houses round about) said: a hill or a ridge on their own
// side leaves no road there, or the real main road runs beside the line on this side. 0 = left of the axis of the map, 1 = right.
const SIDE = { DPU: 0, JTJ: 1 }; // the stations on the hills: scripts/real/hills.mjs
// no road of the map comes near, or rails and canals of the game lie between: looked for on the game's ground
const WAYS = 'DPU FKG NBQ NJP DWK MTJ USK BWH GMR BXR DDU PNVL JTJ ANVT SRC'.split(' ');
const run = (args, env, n) => new Promise((ok, no) => { const out = path.join(tmp, n + '.json'); let e = ''; const p = spawn('node', [path.join(root, 'scripts/audit-access.mjs'), ...args], { env: { ...process.env, ...env, OUT: out }, stdio: ['ignore', 'ignore', 'pipe'] }); p.stderr.on('data', (d) => { e += d; }); p.on('close', (c) => (c ? no(new Error(e)) : ok(JSON.parse(readFileSync(out))))); });
const all = {}; for (const f of readdirSync(packs)) all[f] = JSON.parse(readFileSync(path.join(packs, f), 'utf8')); const home = (c) => Object.keys(all).find((f) => all[f][c]), save = (F) => { for (const f of F) writeFileSync(path.join(packs, f), JSON.stringify(all[f])); };
const [mode, ...args] = process.argv.slice(2);
// the corner of a drawn road next to a point
const corner = (P, [x, y]) => { let b = 0, m = 1e9; for (let i = 1; i < P.length; i += 2) { const d = Math.hypot(P[i] - x, P[i + 1] - y); if (d < m) { m = d; b = i; } } return b; }, length = (P, a, b) => { let l = 0; for (let i = a + 2; i <= b; i += 2) l += Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]); return l; };
// class 2 from a to b; what is left over beyond the last junction stays a lane, a short rest goes with it
function widen(P, a, b, rest = 60) {
  let i = corner(P, a), j = corner(P, b); if (i > j) [i, j] = [j, i]; const end = P.length - 2; if (length(P, 1, i) < rest) i = 1; if (length(P, j, end) < rest) j = end; if (j <= i) { if (length(P, 1, i) < length(P, i, end)) i = 1; else j = end; }
  return [[2, ...P.slice(i, j + 2)], ...(i > 1 ? [[P[0], ...P.slice(1, i + 2)]] : []), ...(j < end ? [[P[0], ...P.slice(j)]] : [])];
}
if (mode === 'ways') {
  const codes = args.length ? args : WAYS; let T = readFileSync(towns, 'utf8'); for (const c of codes) if (c in SIDE) T = T.replace(new RegExp(`("${c}": \\[\\d+,\\d+,\\d+,)[01]`), `$1${SIDE[c]}`); writeFileSync(towns, T);
  const n = 4, rows = (await Promise.all(Array.from({ length: n }, (_, k) => codes.filter((_, i) => i % n === k)).filter((q) => q.length).map((q, k) => run(['towns', ...q], { LONG: '1', SOFT: '1', ANEW: '1' }, 'w' + k)))).flat(), F = new Set();
  for (const o of rows) { if (o.main === 0 && !o.found) { const f = home(o.id); delete all[f][o.id].w; F.add(f); console.log(o.id, 'a street stands at the door'); continue; } if (!o.found || o.bad === 'NO ROAD' || o.bad === 'LEADS NOWHERE') { console.log(o.id, 'no way found', o.bad); continue; } const f = home(o.id); all[f][o.id].w = [2, ...o.found]; F.add(f); console.log(o.id, o.name, o.main ?? '-', o.away ?? '-', 'm', o.bad); } save(F);
} else if (mode === 'wide') {
  // three rounds: a road that has become wide may no longer fit past a yard or a track, then the station gets its lanes back
  const parts = args.length ? args : ['0/4', '1/4', '2/4', '3/4'], ask = async (codes, tag) => (await Promise.all((codes ? parts.map((_, k) => ['towns', ...codes.filter((_, i) => i % parts.length === k)]).filter((q) => q.length > 1) : parts.map((p) => ['towns', p])).map((a, k) => run(a, {}, tag + k)))).flat(), thin = (o) => (o.thin[3] || 0) + (o.thin[4] || 0) + (o.main === null && o.away === null ? 1e5 : 0);
  let rows = await ask(null, 'l'); const F = new Set(), start = rows.filter((o) => o.wide.length).length; let kept = 0;
  for (let go = 0; go < 3; go++) {
    const old = new Map(); for (const o of rows) { const L = o.wide.filter((w) => w.src >= 0); if (!L.length || !o.rank) continue; const D = all[home(o.id)][o.id], add = []; old.set(o.id, [JSON.stringify(D.roads), thin(o)]); for (const w of L) if (D.roads[w.src][0] === 3) { const [p, ...more] = widen(D.roads[w.src], w.a, w.b); D.roads[w.src] = p; add.push(...more); } D.roads.push(...add); F.add(home(o.id)); }
    if (!old.size) break; save(F); rows = await ask([...old.keys()], 'r' + go); let back = 0; for (const o of rows) { const [R, t] = old.get(o.id); if (thin(o) < t - 5) { kept++; continue; } all[home(o.id)][o.id].roads = JSON.parse(R); back++; o.wide = []; } save(F); console.log('round', go + 1, old.size, 'stations,', back, 'keep their lanes');
  }
  console.log(start, 'stations with lanes on the way,', kept, 'made wider');
}

// The real lines. What climb.mjs has to find (dig: how deep a cutting or how high a bank it may take; soft: over a stream on a bridge, and the sidings
// of the map end before it), or the way itself after OpenStreetMap (access.py, followed until it is out of sight).
const REAL_WAYS = {
  r_kashmir: { REAS: { dig: 4, steep: 1.6 }, BKKL: { dig: 8, steep: 1.6 }, DUGA: { dig: 6 } },
  bhor: { PDI: { dig: 3.5 } },
  r_konkan: { NIV: { dig: 4, soft: true }, KRPN: { dig: 3.5, soft: true }, VBW: { dig: 3.5 } },
  r_gangetic: { UND: { dig: 3.5 }, DDU: { dig: 3.5, soft: true } },
  r_tirhut: { GRL: { map: [-11012.4,-8457.2,-11025.7,-8466.8,-11052.6,-8464.3,-11114.9,-8475.7,-11212.6,-8478.8,-11295.2,-8488.9,-11363.6,-8504.9,-11539.6,-8558.4,-11701.9,-8590.1,-11894.9,-8618.8] }, PPTA: { map: [-35904.6,25847.2,-35881.9,25855.8,-35804.2,25653.4,-35688.3,25657.0,-35687.7,25621.8,-35627.8,25622.5,-35623.3,25563.4,-35537.7,25566.8,-35533.0,25578.6,-35530.9,25798.0,-35528.4,25803.7,-35513.9,25805.9,-35511.4,25809.1,-35506.6,25868.1,-35478.3,25867.9,-35426.3,25858.4,-35422.9,25852.8,-35425.2,25822.0,-35419.1,25818.0,-35369.9,25816.8,-35365.3,25820.1,-35361.0,25834.4,-35350.5,25845.3,-35351.7,26086.1] } },
};
if (mode === 'real') {
  const file = path.join(root, 'www/js/data/real/doors.js'), { landAt } = await import('./land.mjs'), { climb } = await import('./climb.mjs'), { DOORS } = await import('../../www/js/data/real/doors.js').catch(() => ({ DOORS: {} })), o = JSON.parse(JSON.stringify(DOORS));
  for (const line in REAL_WAYS) for (const id in REAL_WAYS[line]) { if (args.length && !args.includes(id)) continue; const q = REAL_WAYS[line][id]; let P = q.map; if (!P) { delete DOORS[line]?.[id]; const L = await landAt(line, id), W = climb(L.land, L.st, L.yard, { roads: q.onto ? [] : L.lines, ...q }); if (!W) { console.log(id, 'no way found'); continue; } P = W.P; console.log(id, W.len, 'm to', W.end); } (o[line] ||= {})[id] = P; }
  writeFileSync(file, '// Ways from the yard of a station to the next road, or until they are out of sight: x, z, ... They go before the sidings. Written by scripts/real/doors.mjs;\n// the ones after the map: © OpenStreetMap contributors, ODbL\nexport const DOORS = {\n' + Object.keys(o).map((l) => `  ${l}: {\n` + Object.keys(o[l]).map((c) => `    ${c}: ${JSON.stringify(o[l][c])},\n`).join('') + '  },\n').join('') + '};\n');
}
if (mode === 'lanes') {
  // the same three rounds as above. A gate or an underpass keeps the width it was made for: the widened piece ends before it
  const LINES = [['r_punjab', 'r_rajasthan', 'r_kashmir'], ['r_ghats', 'bhor', 'r_konkan'], ['r_gangetic'], ['r_mithila', 'r_tirhut']].map((l) => l.filter((x) => !args.length || args.includes(x))).filter((l) => l.length), F = new Map(), file = (l, k) => path.join(root, `www/assets/real/${l}/s${k}.json`), sec = (l, k) => { const f = file(l, k); if (!F.has(f)) F.set(f, JSON.parse(readFileSync(f, 'utf8'))); return F.get(f); }, index = new Map(), save = (L) => { for (const f of L) { const D = F.get(f); index.set(f, D.roads.map((r, i) => (r ? i : -1)).filter((i) => i >= 0)); writeFileSync(f, JSON.stringify({ ...D, roads: D.roads.filter(Boolean) })); } }; // a road taken back leaves a hole in memory, so that the numbers of the others stay
  const ask = async (L, tag) => (await Promise.all(L.map((l, k) => run(['real', ...l], {}, tag + k)))).flat(), thin = (o) => (o.thin[3] || 0) + (o.thin[4] || 0) + (o.main === null && o.away === null ? 1e5 : 0), free = (D, P) => !D.cross.some((c) => { for (let i = 1; i + 1 < P.length; i += 2) if (Math.hypot(P[i] - c[3], P[i + 1] - c[4]) < 12) return true; return false; });
  let rows = await ask(LINES, 'l'); const kept = new Set(), start = rows.filter((o) => o.wide.length && o.rank).length, no = new Set(['r_tirhut BNR']); /* Bhagwanpur: the wider road slipped away from its yard */
  for (let go = 0; go < 3; go++) {
    const old = new Map(), T = new Set(); for (const o of rows) { const L = o.wide.filter((w) => w.src >= 0), n = o.line + ' ' + o.id; if (!L.length || !o.rank || no.has(n)) continue; const was = []; for (const w of L) { const D = sec(o.line, w.sec), f = file(o.line, w.sec), i = index.has(f) ? index.get(f)[w.src] : w.src, R = D.roads[i]; if (!R || R[0] !== 3) continue; const at = (p) => [p[0] - D.o[0], p[1] - D.o[1]]; let q = [60, 0].map((m) => widen(R, at(w.a), at(w.b), m)).find((q) => free(D, q[0])); if (!q) continue; was.push([D, i, R, D.roads.length, q.length - 1]); D.roads[i] = q[0]; D.roads.push(...q.slice(1)); T.add(f); }
      if (was.length) old.set(n, [was, thin(o)]); }
    if (!old.size) break; save(T); const L = LINES.map((l) => l.filter((x) => [...old.keys()].some((n) => n.startsWith(x + ' ')))).filter((l) => l.length); rows = await ask(L, 'r' + go); let back = 0;
    for (const o of rows) { const n = o.line + ' ' + o.id, v = old.get(n); if (!v) continue; if (thin(o) < v[1] - 5) { kept.add(n); continue; } for (const [D, i, R, a, m] of v[0].reverse()) { D.roads[i] = R; for (let e = 0; e < m; e++) D.roads[a + e] = null; } back++; no.add(n); console.log(n, 'keeps its lanes:', v[1], '->', thin(o)); } save(T); console.log('round', go + 1, old.size, 'stations,', back, 'keep their lanes');
  }
  console.log(start, 'stations with lanes on the way,', kept.size, 'made wider');
}
