// Joins roads that end a few metres short of the road they lead to (counted as loose by scripts/audit-roads.mjs), in the sections s<k>.json of a real line.
//   WHERE=1 node scripts/audit-roads.mjs r_tirhut > found.txt; node scripts/real/ends.mjs found.txt
// The last point of the road goes to the nearest point or end of another road within 12 m, and a road that ran past its junction ends there.
import { readFileSync, writeFileSync, renameSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
// nearest place on any other road within 12 m
function foot(D, R, x, z) { let b = 12, to = null; for (const Q of D.roads) if (Q !== R) for (let j = 1; j < Q.length - 2; j += 2) { const ux = Q[j + 2] - Q[j], uz = Q[j + 3] - Q[j + 1], t = Math.min(1, Math.max(0, ((x - Q[j]) * ux + (z - Q[j + 1]) * uz) / (ux * ux + uz * uz || 1))), px = Q[j] + ux * t, pz = Q[j + 1] + uz * t, e = Math.hypot(x - px, z - pz); if (e < b) { b = e; to = [px, pz]; } } return { b, to }; }
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../www/assets/real');
for (const f of process.argv.slice(2)) for (const l of readFileSync(f, 'utf8').split('\n')) {
  const m = /^\s+loose (\S+) .* (-?\d+) (-?\d+)\s*$/.exec(l); if (!m) continue;
  for (const name of readdirSync(path.join(dir, m[1])).filter((n) => /^s\d+\.json$/.test(n))) {
    const file = path.join(dir, m[1], name), text = readFileSync(file, 'utf8'), D = JSON.parse(text), x = +m[2] - D.o[0], z = +m[3] - D.o[1];
    for (const R of D.roads) for (const i of [1, R.length - 2]) {
      if (i > R.length - 2 || Math.hypot(R[i] - x, R[i + 1] - z) > 2) continue; let e = foot(D, R, R[i], R[i + 1]), n = 0, last = i === 1 ? 1 : R.length - 2;
      for (let q; R.length > 7 && (q = foot(D, R, R[i === 1 ? 3 : last - 2], R[i === 1 ? 4 : last - 1])).b < e.b && q.b < 1.5; n++) { R.splice(last, 2); if (i > 1) last -= 2; e = q; } // it ran past its junction
      console.log(m[1], name, 'end at', m[2], m[3], e.to ? `${n} points cut, moved ${e.b.toFixed(1)} m` : 'nothing near'); if (!e.to) continue;
      R[last] = Math.round(e.to[0] * 10) / 10; R[last + 1] = Math.round(e.to[1] * 10) / 10; writeFileSync(file + '.new', JSON.stringify(D)); renameSync(file + '.new', file);
    }
  }
}
