// Makes the figures of the character pack (character-pack/, 59 people of some 50,000 triangles each) light enough for the game.
//   npm install --no-save meshoptimizer@1.3.0 ; node scripts/people/bake.mjs [id …]
// Writes www/assets/people/people.json (who, sizes, places in the files), mid.bin (all people in two light forms) and near/<n>.bin (one
// person each in the full form of the game, fetched when somebody comes close). `source` in people.json is the hash of the pack: the
// tests compare it, so nobody forgets to bake again after a change of the pack.
import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), out = process.env.OUT || path.join(root, 'www/assets/people'), pack = path.join(root, 'character-pack');
registerHooks({ resolve: (s, c, next) => (s === 'three' ? { shortCircuit: true, url: pathToFileURL(path.join(root, 'www/vendor/three/build/three.module.js')).href } : next(s, c)) });
export const packHash = () => { const h = createHash('sha256'); for (const f of ['baggage', 'fabric', 'index', 'portrait', 'roster', 'surface', 'tailor']) h.update(fs.readFileSync(path.join(pack, f + '.mjs'), 'utf8').replace(/\r\n/g, '\n')); return h.digest('hex').slice(0, 16); };
const { MeshoptSimplifier: S, MeshoptEncoder: EN } = await import(process.env.MESHOPT ? pathToFileURL(process.env.MESHOPT).href : 'meshoptimizer'); await S.ready; await EN.ready;
const { createCharacter, roster } = await import(pathToFileURL(path.join(pack, 'index.mjs')).href);
const FORMS = [{ name: 'near', tris: +(process.env.NEAR || 9000), err: 0.02 }, { name: 'mid', tris: +(process.env.MID || 2400), err: 0.06 }, { name: 'far', tris: +(process.env.FAR || 520), err: 0.3 }], SPAN = 2.4; // metres that ±32767 stand for
// 20 bytes a point, one after the other: place 4 x int16, normal 4 x int8, colour 4 x uint8 (square root), then two joints, the share of the
// second (of 255) and the kind of cloth; last the corners of the triangles as uint16
function pack20(P, N, C, F, I, W, idx) {
  const at = new Map(), order = [], ix = new Uint16Array(idx.length + idx.length % 2); idx.forEach((v, i) => { let j = at.get(v); if (j === undefined) { at.set(v, j = order.length); order.push(v); } ix[i] = j; });
  const n = order.length, p = new Int16Array(n * 4), q = new Int8Array(n * 4), c = new Uint8Array(n * 4), s = new Uint8Array(n * 4), to = (v, m) => Math.max(-m, Math.min(m, Math.round(v * m)));
  order.forEach((v, j) => { for (let k = 0; k < 3; k++) { p[j * 4 + k] = to(P[v * 3 + k] / SPAN, 32767); q[j * 4 + k] = to(N[v * 3 + k], 127); c[j * 4 + k] = Math.max(0, Math.min(255, Math.round(Math.sqrt(C[v * 3 + k]) * 255))); } s.set([I[v * 4], I[v * 4 + 1], Math.round(W[v * 4 + 1] * 255), F[v]], j * 4); });
  return { n, tris: idx.length / 3, bytes: Buffer.concat([p, q, c, s, ix].map((a) => Buffer.from(a.buffer))), idx: idx.length };
}
const only = process.argv.slice(2), people = [], mid = []; let at = 0; fs.mkdirSync(path.join(out, 'near'), { recursive: true });
for (const [w, p] of roster.entries()) {
  if (only.length && !only.includes(p.id)) continue; const c = createCharacter(p.id), g = c.mesh.geometry, A = (k) => g.attributes[k].array, P = Float32Array.from(A('position')), N = A('normal'), C = A('color'), F = A('fabric'), I = A('skinIndex'), W = A('skinWeight'), n = P.length / 3, ix = Uint32Array.from(g.index.array);
  /* normal, colour, cloth and joints steer what may go: edges of colours (borders, eyes, moustache) and bends stay */
  const wide = 12, T = new Float32Array(n * wide); for (let v = 0; v < n; v++) { T.set([N[v * 3], N[v * 3 + 1], N[v * 3 + 2], C[v * 3], C[v * 3 + 1], C[v * 3 + 2], F[v] ? 1 : 0, 0, 0, 0, 0, 0], v * wide); const j = I[v * 4], k = I[v * 4 + 1], s = W[v * 4 + 1]; for (const [b, m] of [[j, 1 - s], [k, s]]) T[v * wide + 7 + (b % 5)] += m; }
  /* the face counts for more than the shoes: it is what one looks at */
  const e = { id: p.id, name: p.name, female: p.female, age: p.age, role: p.role, outfit: p.outfit, bag: p.bag, action: p.action, family: p.family, index: p.index, build: p.build, trim: p.trim, shirt: p.shirt, pants: p.pants, tone: p.tone, hair: p.hair, face: p.face, height: +p.height.toFixed(3), bind: Object.values(c.bones).flatMap((b) => b.userData.bind.toArray().map((x) => +x.toFixed(4))), scale: +c.group.scale.x.toFixed(5), forms: {} };
  for (const f of FORMS) {
    const face = new Float32Array(P.length); const k = f.name === 'near' ? 1.9 : 1.5; for (let v = 0; v < n; v++) { const y = P[v * 3 + 1], h = y > 1.5 ? k : y > 1.42 ? 1 + (k - 1) * (y - 1.42) / 0.08 : 1; face[v * 3] = P[v * 3] * h; face[v * 3 + 1] = 1.42 + (y - 1.42) * h; face[v * 3 + 2] = P[v * 3 + 2] * h; }
    const [r, err] = S.simplifyWithAttributes(ix, face, 3, T, wide, [0.35, 0.35, 0.35, 0.9, 0.9, 0.9, 0.5, 0.3, 0.3, 0.3, 0.3, 0.3].map((x) => x * (f.name === 'far' ? 0.4 : 0.8)), null, f.tris * 3, f.err, ['Prune', ...(f.name === 'far' ? ['Permissive'] : [])]);
    const order = Uint32Array.from(r), [re] = EN.reorderMesh(order, true, false), was = new Uint32Array(re.length); re.forEach((v, i) => { if (v !== 0xffffffff) was[v] = i; }); for (let i = 0; i < order.length; i++) order[i] = was[order[i]]; // it numbers the points anew
    const m = pack20(P, N, C, F, I, W, order); if (f.name === 'near') { fs.writeFileSync(path.join(out, 'near', w + '.bin'), m.bytes); e.forms.near = [m.n, m.idx]; } else { e.forms[f.name] = [m.n, m.idx, at]; mid.push(m.bytes); at += m.bytes.length; } e.forms[f.name].err = err;
    if (process.env.LOG) console.log(p.id, f.name, m.tris, 'triangles', m.n, 'points', (m.bytes.length / 1024).toFixed(0) + ' KB', 'error', err.toFixed(4));
  }
  c.dispose(); people.push(e);
}
fs.writeFileSync(path.join(out, 'mid.bin'), Buffer.concat(mid)); fs.writeFileSync(path.join(out, 'people.json'), '{"source":"' + packHash() + '","span":' + SPAN + ',"people":[\n' + people.map((e) => JSON.stringify(e)).join(',\n') + '\n]}\n');
console.log(people.length, 'people,', (at / 1048576).toFixed(2), 'MB for all light forms');
