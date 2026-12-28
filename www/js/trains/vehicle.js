// Vehicle descriptor shared by locomotives, coaches, trainset cars and wagons.
import { THREE } from '../lib/util.js';
export function makeVehicle(o) {
  const v = {
    group: o.group, body: o.body || o.group, bogies: o.bogies || [], length: o.length, mass: o.mass || 50,
    kind: o.kind || 'coach', pantos: o.pantos || [], decals: o.decals || [], beam: o.beam || null, cab: o.cab || null,
    name: o.name || '', doors: o.doors || [], height: o.height || 4.2,
  };
  v.wheelsets = [];
  for (const bg of v.bogies) { bg.group.position.x = bg.x; v.body.add(bg.group); v.wheelsets.push(...bg.wheelsets); }
  v.group.userData.vehicle = v;
  return v;
}
// Collect decal meshes so far vehicles can hide them (cheap LOD).
export function collectDecals(root) { const out = []; root.traverse((o) => { if (o.renderOrder === 3) out.push(o); }); return out; }
export function spinWheels(v, dist) { for (const w of v.wheelsets) w.obj.rotation.z = -dist / w.R; }

/* ---- true height ----
   The electric locomotives were first modelled from pictures that show them too tall. The real ones carry the folded pantograph at 4,255 mm, so the
   roof lies near 3.7 m: lowRoof gives the new height for a height of the model, settle moves the finished body there (wheels, bogies and
   everything below the body stay). Pantographs are built on the new roof, so that they still reach the wire. */
export const ROOF = 3.7;
export function lowRoof(y0, yTop, k = 0.75) { const f = (ROOF - y0) / (yTop - y0); return (y) => (y <= y0 ? y : y <= yTop ? y0 + (y - y0) * f : ROOF + (y - yTop) * k); }
export function settle(v, low) {
  const skip = new Set(); for (const q of [...v.bogies, ...v.pantos]) q.group.traverse((o) => skip.add(o)); v.group.updateMatrixWorld(true); const home = v.group.matrixWorld.clone().invert(), M = v.group.matrixWorld.clone(), back = M.clone(), p = v.group.position.clone(), n = p.clone(), seen = new Map();
  v.group.traverse((o) => { if (skip.has(o)) return; if (o.isLight) { o.position.y = low(o.position.y); return; } if (!o.isMesh || o.isInstancedMesh) return;
    M.multiplyMatrices(home, o.matrixWorld); const key = o.geometry.uuid + M.elements.map((e) => e.toFixed(4)).join(); let g = seen.get(key);
    if (!g) { g = o.geometry.clone(); g.userData = { ...g.userData, shared: false }; back.copy(M).invert(); const P = g.attributes.position, N = g.attributes.normal, e = 0.01; for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(M); const y = p.y, k = (low(y + e) - low(y - e)) / (2 * e); if (N) { n.fromBufferAttribute(N, i).transformDirection(M); n.y /= k; n.normalize().transformDirection(back); N.setXYZ(i, n.x, n.y, n.z); } p.y = low(y); p.applyMatrix4(back); P.setXYZ(i, p.x, p.y, p.z); } g.computeBoundingSphere(); g.computeBoundingBox(); seen.set(key, g); }
    o.geometry = g; });
  return v;
}
