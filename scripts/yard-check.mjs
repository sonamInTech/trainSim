// The yards beside the running lines without a browser: lays them as the game does and looks for faults. Used by test-real.mjs,
// test-network.mjs and audit-yards.mjs. No track may begin or end in the open: it hangs on the running line or on another track by a
// turnout, ends at a buffer stop, or runs off out of sight. None may touch the running lines, and none may stand alone.
const js = (f) => import(new URL('../www/js/' + f, import.meta.url).href);
const { yardOf, onLine } = await js('world/sidings.js'), { Yards } = await js('world/yardTracks.js'), { gridPoint } = await js('world/corridor.js');
const end = (it) => { let r; while (!(r = it.next()).done); return r.value; };

// all yards of a real line. file: the contents of its yards.json; land: ground kept free beside the platforms
export function layRealYards(route, P, L, net, file) {
  const Y = net.yards = new Yards(P, net), runs = new Map(), N = L.stations;
  for (const st of N) {
    const i = st.index, a = Math.max(0, st.s0 - 2100, i ? (N[i - 1].s1 + st.s0) / 2 : 0), b = Math.min(P.length, st.s1 + 2100, i < N.length - 1 ? (N[i + 1].s0 + st.s1) / 2 : 1e9), list = file[st.id]; if (!list) continue;
    const T = end(onLine(P, list, gridPoint(route.real, st.lat, st.lon), a, b)), R = end(yardOf({ net, route, path: P }, st, T, { s0: a, s1: b }, st.side ? [-12.5, st.rightMax + 35] : [-41, st.rightMax + 4], () => 0));
    end(Y.add(i, R, (s) => P.at(s, {}).y - 0.67)); runs.set(st.id, R);
  }
  return { yards: Y, runs, close: (x, z, r = 4) => Y.near(x, z, r) < r };
}

const seg = (p, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(p[0] - a[0] - ux * t, p[1] - a[1] - uz * t); };
const to = (p, P) => { let b = 1e9; for (let i = 0; i + 1 < P.length; i++) b = Math.min(b, seg(p, P[i], P[i + 1])); return b; };
// faults in the yard of one station: [text, …]
export function yardFaults(R, net) {
  const bad = [], hiLo = (s) => { let a = 1e9, b = -1e9; for (const x of net.graph.at(s)) if (x.kind !== 'branch' && s >= x.s0 - 1 && s <= x.s1 + 1) { const d = x.d(s); a = Math.min(a, d); b = Math.max(b, d); } return [a, b]; }, B = (k, p) => bad.push(`${k} at ${Math.round(p[0])}/${Math.round(p[1])}`);
  // a group of joined tracks belongs to the picture when it meets the running line, or crosses the land from one side to the other
  const held = new Set(), seen = new Set(); for (const x of R) if (!seen.has(x)) { const g = [x]; seen.add(x); for (const y of g) for (const z of R) if (!seen.has(z) && (y.on.some((o) => R[o] === z) || z.on.some((o) => R[o] === y))) { seen.add(z); g.push(z); } if (g.some((y) => y.e.includes('line')) || g.reduce((n, y) => n + y.e.filter((e) => e === 'away').length, 0) > 1) for (const y of g) held.add(y); }
  R.forEach((x) => {
    if (!held.has(x)) B('stands alone', x.P[0]);
    x.e.forEach((e, k) => { const p = x.P[k ? x.P.length - 1 : 0]; if (e === 'track') { const o = R[x.on[k]]; if (!o || to(p, o.P) > 0.6) B('loose end', p); } else if (e === 'line') { const [a, b] = hiLo(p[0]); if (Math.min(Math.abs(p[1] - a), Math.abs(p[1] - b)) > 0.4) B('end beside the line', p); } else if (e === 'away') { if (Math.abs(p[1]) < 550) B('leaves in sight', p); } else if (e !== 'stop') B('open end', p); });
    for (const p of x.P) { const [a, b] = hiLo(p[0]); if (p[1] > a - 2.2 && p[1] < b + 2.2 && !(x.e.includes('line') && Math.min(Math.abs(p[1] - a), Math.abs(p[1] - b)) < 2.3)) { B('on the running lines', p); break; } }
  });
  return bad;
}

// walls and fences (world/walls.js) of a whole line: none nearer than 3.5 m to any track. Gives [panels, faults]
const { Walls } = await js('world/walls.js');
export function wallFaults(route, path, layout, net, yards, more = {}, from = 6, to = path.length - 6) {
  const W = { route, path, layout, net, yards, region: route.region, ground: { height: (s) => path.at(s, {}).y - 0.64 }, ...more }, walls = new Walls(W), bad = []; let n = 0;
  for (const e of [0, 1, 2, 3]) for (let k = Math.ceil(from / 3); (k + 2) * 3 < to; k++) {
    if (!walls.at(e, k)) continue; n++; const A = walls.post(e, k), B = walls.post(e, k + 1);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) { const s = A.s + (B.s - A.s) * t, d = A.d + (B.d - A.d) * t, m = Math.min(net.nearTrack(s, d), yards ? yards.near(A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t, 6) : 99); if (m < 3.5) { bad.push(`wall ${m.toFixed(1)} m from a track at ${Math.round(s)}/${d.toFixed(1)}`); break; } }
  }
  return [n, bad];
}
