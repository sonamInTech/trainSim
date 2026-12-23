// Headless vehicle and collection checks. Canvas draws are stubbed as in test-network.
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wwwDir = path.resolve(__dirname, '../www');
const threeUrl = pathToFileURL(path.join(wwwDir, 'vendor/three/build/three.module.js')).href;
const addonsBase = pathToFileURL(path.join(wwwDir, 'vendor/three/examples/jsm')).href + '/';

registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier === 'three') return { shortCircuit: true, url: threeUrl };
    if (specifier.startsWith('three/addons/')) return { shortCircuit: true, url: addonsBase + specifier.slice('three/addons/'.length) };
    return next(specifier, ctx);
  },
});

const mkCtx = () => new Proxy({
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
  arc() {}, ellipse() {}, fill() {}, stroke() {}, closePath() {}, save() {}, restore() {},
  translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, quadraticCurveTo() {},
  bezierCurveTo() {}, roundRect() {}, measureText: () => ({ width: 20 }),
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  getImageData: (x, y, w = 512, h = 512) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
}, { get(t, k) { return k in t ? t[k] : (() => {}); } });

globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: mkCtx }) };
globalThis.window = globalThis;

import assert from 'node:assert/strict';
const { TRAINS, FORMATIONS, buildConsist, buildConsistGen, unlocked } = await import('../www/js/trains/database.js');
const { Save } = await import('../www/js/game/save.js');
const ad = TRAINS.wap7ad;
let raw = null;
globalThis.localStorage = { getItem: () => raw, setItem: (_, data) => { raw = data; } };
assert.ok(unlocked(Save.load(), ad));
raw = JSON.stringify({ owned: ['wap7', 'wap7hs'], xp: 1100, coins: 550 });
Save.load();
Save.save();
const old = Save.load();
assert.deepEqual(old.owned, ['wap7', 'wap7hs', 'lhbmail', 'wap7ad']);
assert.equal(old.coins, 550);
assert.equal(old.xp, 1100);
assert.equal(ad.liveries[ad.defaultLivery].number, '37873');
const forms = Object.values(FORMATIONS).filter(f => f.compatible?.includes(ad.id));
assert.equal(forms.length, 8);
assert.ok(forms.some(f => f.id === 'lhbmail'));
for (const f of forms) {
  assert.equal(f.category, 'passenger');
  const opts = { loco: ad.id, maxCars: 1 };
  const c = buildConsist(f.id, opts);
  assert.equal(c.traction.id, ad.id);
  assert.equal(c.traction.vmax, 140);
  const v = c.vehicles[0];
  assert.equal(v.name, ad.name);
  assert.equal(v.length, 20.562);
  // Both lower lips must reach the beam without moving the coupling envelope.
  const ends = v.body.children.find(o => o.material?.name === 'WAP-7 AD cab ends');
  const pos = ends.geometry.attributes.position;
  for (const sign of [-1, 1]) {
    let lip = 0, tip = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = sign * pos.getX(i);
      if (Math.abs(pos.getY(i) - 1.26) < .001) lip = Math.max(lip, x);
      tip = Math.max(tip, x);
    }
    assert.ok(Math.abs(lip - 9.54) < .001, 'lower cab aligns with beam');
    assert.ok(tip > 9.92 && tip < 10.12, 'nose reaches past beam and clears buffers');
  }
  assert.equal(v.wheelsets.length, 6);
  assert.equal(v.bogies.length, 2);
  assert.equal(v.pantos.length, 2);
  assert.equal(v.decals.length, 14);
  for (const p of v.pantos) { p.set(1); p.set(0); }
  v.group.updateMatrixWorld(true);
  v.group.traverse(obj => {
    assert.ok(obj.matrixWorld.elements.every(Number.isFinite));
    if (obj.geometry) assert.ok(obj.geometry.attributes.position.array.every(Number.isFinite));
  });
  const gen = buildConsistGen(f.id, opts);
  let result;
  do { result = gen.next(); } while (!result.done);
  assert.equal(result.value.vehicles[0].name, ad.name);
  console.log(f.name, 'OK');
}
