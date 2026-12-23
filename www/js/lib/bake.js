// Bake static meshes under `root` into one mesh per (material, attribute layout, shadow flags): the same pixels with a
// fraction of the draw calls. Instanced, skinned and animated parts (userData.dynamic on the mesh or an ancestor) and
// invisible ones are left alone. Returns { before, after } mesh counts.
import { THREE } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export function bakeStatic(...a) { const it = bakeStaticGen(...a); let r; while (!(r = it.next()).done); return r.value; }
// the same in slices, one material at a time, for things baked while the train is running
export function* bakeStaticGen(root, { minCount = 2 } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), buckets = new Map(); let before = 0;
  root.traverse((m) => {
    if (!m.isMesh || m === root) return; before++; // the root itself may be referenced (a spinning wheelset): never moved
    if (m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material) || m.morphTargetInfluences || !m.geometry.attributes.position) return;
    for (let p = m; p && p !== root; p = p.parent) if (p.userData.dynamic || !p.visible) return;
    const g = m.geometry, key = `${m.material.uuid}|${Object.keys(g.attributes).sort().join(',')}|${g.index ? 'i' : 'n'}|${m.castShadow}${m.receiveShadow}|${m.renderOrder}|${m.userData.nearOnly || ''}`;
    (buckets.get(key) || buckets.set(key, []).get(key)).push(m);
  });
  let after = before; const m4 = new THREE.Matrix4();
  for (const list of buckets.values()) {
    if (list.length < minCount) continue;
    yield;
    const geos = list.map((m) => { const g = m.geometry.clone(); g.applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld)); for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k]; return g; });
    const merged = mergeGeometries(geos, false); geos.forEach((g) => g.dispose()); if (!merged) continue;
    const a = list[0], mesh = new THREE.Mesh(merged, a.material);
    mesh.castShadow = a.castShadow; mesh.receiveShadow = a.receiveShadow; mesh.renderOrder = a.renderOrder; if (a.userData.nearOnly) mesh.userData.nearOnly = a.userData.nearOnly;
    root.add(mesh); after -= list.length - 1;
    for (const m of list) { m.parent.remove(m); m.geometry.dispose(); }
  }
  return { before, after };
}
