// Rounds bends that are tighter than their road is wide (counted as corner and pinch by scripts/audit-roads.mjs), in the sections s<k>.json of a real line.
//   WHERE=1 node scripts/audit-roads.mjs r_kashmir > found.txt; node scripts/real/bends.mjs found.txt
// Only the bend itself moves, by a few metres; the ends of a road and the points where others join it stay.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const SP = +process.env.SPREAD || 3; // points to each side that move with a tight one
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../www/assets/real'), HALF = [5.4, 4.2, 3.2, 2.2, 1.5], spots = {};
for (const f of process.argv.slice(2)) for (const l of readFileSync(f, 'utf8').split('\n')) { const m = /^\s+(corner|pinch) (\S+) .* (-?\d+) (-?\d+)\s*$/.exec(l); if (m) (spots[m[2]] ||= []).push([+m[3], +m[4]]); }
for (const line in spots) for (const f of readdirSync(path.join(dir, line)).filter((f) => /^s\d+\.json$/.test(f))) {
  const file = path.join(dir, line, f), D = JSON.parse(readFileSync(file, 'utf8')), at = spots[line].map(([x, z]) => [x - D.o[0], z - D.o[1]]); let n = 0;
  D.roads = D.roads.map((R, ri) => {
    let P = []; for (let i = 1; i < R.length; i += 2) P.push([R[i], R[i + 1]]); if (!at.some(([x, z]) => P.some((p, i) => i && seg(x, z, P[i - 1], p) < 1.6))) return R;
    // points every 3 m round the tight place, 40 m to each side
    const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), m = at.some(([x, z]) => seg(x, z, P[i - 1], P[i]) < 40) ? Math.ceil(l / 3) : 1; for (let e = 1; e <= m; e++) Q.push([P[i - 1][0] + (P[i][0] - P[i - 1][0]) * e / m, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * e / m]); }
    const joins = D.roads.flatMap((o, i) => (i === ri ? [] : [[o[1], o[2]], [o.at(-2), o.at(-1)]])), held = Q.map((p, i) => !i || i === Q.length - 1 || joins.some(([x, z]) => Math.hypot(x - p[0], z - p[1]) < 2.5)), want = HALF[R[0]] + (+process.env.MORE || 2.6); let moved = 0; const was = Q.map((p) => p.slice());
    for (let go = 0; go < 900; go++) { const T = Q.map((p, i) => (i && i < Q.length - 1 && at.some(([x, z]) => Math.hypot(x - was[i][0], z - was[i][1]) < 30) && radius(Q, i) < want ? 1 : 0)); if (!T.some(Boolean)) break; const N = Q.map((p, i) => { let w = 0; for (let e = -SP; e <= SP; e++) if (T[i + e]) w = 1; if (!w || held[i]) return p; const a = Q[i - 1], b = Q[i + 1]; return [p[0] + 0.3 * ((a[0] + b[0]) / 2 - p[0]), p[1] + 0.3 * ((a[1] + b[1]) / 2 - p[1])]; }); N.forEach((p, i) => { Q[i] = p; }); }
    const O = Q.filter((p, i) => !i || i === Q.length - 1 || Math.hypot(p[0] - Q[i - 1][0], p[1] - Q[i - 1][1]) > 0.8); moved = Math.max(...Q.map((p, i) => Math.hypot(p[0] - was[i][0], p[1] - was[i][1]))); n++; console.log(line, f, 'road', ri, 'k' + R[0], 'moved by up to', moved.toFixed(1), 'm'); return [R[0], ...O.flatMap((p) => [+p[0].toFixed(1), +p[1].toFixed(1)])];
  });
  if (n) writeFileSync(file, JSON.stringify(D));
}
function seg(x, z, a, b) { const ux = b[0] - a[0], uz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t); }
// of the bend through three points some 4 m apart
function radius(Q, i) { let a = i, b = i, l = 0; while (a > 0 && l < 4) { l += Math.hypot(Q[a][0] - Q[a - 1][0], Q[a][1] - Q[a - 1][1]); a--; } l = 0; while (b < Q.length - 1 && l < 4) { l += Math.hypot(Q[b][0] - Q[b + 1][0], Q[b][1] - Q[b + 1][1]); b++; } const ux = Q[i][0] - Q[a][0], uz = Q[i][1] - Q[a][1], vx = Q[b][0] - Q[i][0], vz = Q[b][1] - Q[i][1], t = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); return (Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2 / (t || 1e-9); }
