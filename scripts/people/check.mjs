// Compares the movements of the game (www/js/world/folkPose.js) with those of the character pack, and the baked files with their source.
//   node scripts/people/check.mjs        used by scripts/test-network.mjs as well
import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), url = (p) => pathToFileURL(path.join(root, p)).href;
export async function checkPeople(dir = path.join(root, 'www/assets/people')) {
  registerHooks({ resolve: (s, c, next) => (s === 'three' ? { shortCircuit: true, url: url('www/vendor/three/build/three.module.js') } : next(s, c)) });
  const { createCharacter, roster } = await import(url('character-pack/index.mjs')), { pose, gait, JOINTS } = await import(url('www/js/world/folkPose.js')), J = JSON.parse(fs.readFileSync(path.join(dir, 'people.json'))), T = await import('three');
  const h = createHash('sha256'); for (const f of ['baggage', 'fabric', 'index', 'portrait', 'roster', 'surface', 'tailor']) h.update(fs.readFileSync(path.join(root, 'character-pack', f + '.mjs'), 'utf8').replace(/\r\n/g, '\n')); if (h.digest('hex').slice(0, 16) !== J.source) throw Error('the character pack has changed: run scripts/people/bake.mjs');
  if (J.people.length !== roster.length) throw Error('people.json has ' + J.people.length + ' of ' + roster.length + ' people'); let worst = 0, where = '', n = 0; const out = new Float32Array(252), M = new T.Matrix4(), v = new T.Vector3(), w = new T.Vector3(); const light = fs.readFileSync(path.join(dir, 'mid.bin')), mid = light.length;
  for (const [i, p] of J.people.entries()) {
    const c = createCharacter(p.id), g = gait(p), names = Object.keys(c.bones); if (names.some((b, k) => b !== JOINTS[k])) throw Error(p.id + ': other joints than expected'); if (Math.abs(g.speed - c.speed) > 1e-4) throw Error(p.id + ': other pace'); if (fs.statSync(path.join(dir, 'near', i + '.bin')).size < 20 * p.forms.near[0]) throw Error(p.id + ': near form too short'); if (p.forms.far[2] + 20 * p.forms.far[0] > mid) throw Error('mid.bin too short');
    for (const a of ['idle', 'look', 'talk', 'listen', 'wave', 'walk', 'drive', 'signal']) for (const t of [0.3, 2.77, 11.1]) { c.update(t, a); pose(p, g, t, a, ((t * g.pace + p.index * 0.37) % 1 + 1) % 1, out); names.forEach((b, k) => { const B = c.bones[b]; M.copy(c.group.matrixWorld).invert().multiply(B.matrixWorld); const o = B.userData.bind; for (const d of [[0.1, 0, 0], [0, 0.1, 0], [0, 0, 0.1]]) { v.set(...d).applyMatrix4(M); const q = [o.x + d[0], o.y + d[1], o.z + d[2]], e = Math.hypot(...[0, 1, 2].map((r) => out[k * 12 + r * 4] * q[0] + out[k * 12 + r * 4 + 1] * q[1] + out[k * 12 + r * 4 + 2] * q[2] + out[k * 12 + r * 4 + 3] - v.getComponent(r))); n++; if (e > worst) { worst = e; where = p.id + ' ' + a + ' ' + b; } } }); }
    for (const [form, b, at] of [['near', fs.readFileSync(path.join(dir, 'near', i + '.bin')), 0], ['mid', light, p.forms.mid[2]], ['far', light, p.forms.far[2]]]) { // no triangle may be longer than the cloth: a mixed-up list of corners
      const [m, k] = p.forms[form], P = new Int16Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + m * 8)), I = new Uint16Array(b.buffer.slice(b.byteOffset + at + m * 20, b.byteOffset + at + m * 20 + k * 2)), len = []; for (let t = 0; t < k; t += 3) len.push(Math.max(...[[0, 1], [1, 2], [2, 0]].map(([x, y]) => Math.hypot(...[0, 1, 2].map((r) => (P[I[t + x] * 4 + r] - P[I[t + y] * 4 + r]) / 32767 * J.span))))); len.sort((x, y) => x - y);
      if (len.at(-1) > { near: 0.8, mid: 0.9, far: 1.1 }[form] || len[len.length >> 1] > { near: 0.06, mid: 0.12, far: 0.25 }[form]) throw Error(`${p.id} ${form}: triangles up to ${len.at(-1).toFixed(2)} m long, half of them over ${len[len.length >> 1].toFixed(3)} m`); }
    c.dispose();
  }
  if (worst > 0.0015) throw Error('movement differs by ' + worst.toFixed(4) + ' m: ' + where); return `${J.people.length} people of the character pack: baked from the present pack, movements within ${(worst * 1000).toFixed(2)} mm of it (${n} points).`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(await checkPeople(process.env.OUT));
