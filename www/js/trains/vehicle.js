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
