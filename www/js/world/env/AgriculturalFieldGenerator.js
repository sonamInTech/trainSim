// AgriculturalFieldGenerator.js: Assam contoured tea garden bushes & shade canopies,
// plus re-exported crop/canal field layout helpers from nature.js / features.js.
import { THREE, V3, PI, rng } from '../../lib/util.js';
import { biomeWeightsAt } from '../route.js';
export { CROPS, FIELD_PERIOD, fieldLayout, fieldAt } from '../nature.js';
export { canalChunk } from '../features.js';

let TEA_GEO = null;
let TEA_MAT = null;

function teaAssets() {
  if (!TEA_GEO) {
    // Low pillowed tea-bush hedge row segment with uneven organic top vertices
    TEA_GEO = new THREE.BoxGeometry(3.2, 0.95, 1.35, 3, 2, 2);
    const p = TEA_GEO.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > 0.1) {
        const x = p.getX(i), z = p.getZ(i);
        p.setY(i, y + 0.16 * Math.cos(x * 1.1) * Math.cos(z * 1.8));
      }
    }
    TEA_GEO.translate(0, 0.48, 0);
    TEA_GEO.computeVertexNormals();
    TEA_GEO.userData.shared = true;
  }
  if (!TEA_MAT) {
    TEA_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  }
  return { TEA_GEO, TEA_MAT };
}

// Builds terraced bright-green Assam tea bush hedgerows along hillside slopes
export function buildTeaEstateChunk(path, ground, region, s0, s1, seed, avoid) {
  const midS = (s0 + s1) / 2;
  const bw = ground.route && ground.route.biomes ? biomeWeightsAt(ground.route, midS) : { [region]: 1 };
  const assamW = bw.assam || 0;
  if (assamW < 0.28) return null;

  const { TEA_GEO: geo, TEA_MAT: mat } = teaAssets();
  const r = rng(seed + 193);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new V3(), sc = new V3(), p = {};
  const mats = [], cols = [];

  for (const side of [-1, 1]) {
    if (r() > 0.72) continue;
    const baseS = s0 + 18 + r() * 45;
    const maxS = Math.min(s1 - 12, baseS + 90 + r() * 70);
    const baseD = side * (28 + r() * 24);
    const rows = 5 + Math.floor(r() * 5);
    for (let row = 0; row < rows; row++) {
      const d = baseD + side * row * 4.4;
      for (let s = baseS; s < maxS; s += 3.6) {
        if (avoid(s, d)) continue;
        const y = ground.height(s, d);
        path.at(s, p);
        const x = p.x - Math.sin(p.h) * d, z = p.z + Math.cos(p.h) * d;
        e.set(0, -p.h + (r() - 0.5) * 0.08, 0);
        q.setFromEuler(e);
        const sy = 0.85 + r() * 0.3;
        m4.compose(v.set(x, y - 0.08, z), q, sc.set(1.0 + r() * 0.15, sy, 0.95 + r() * 0.18));
        mats.push(m4.clone());
        const c = new THREE.Color(r() < 0.45 ? 0x3f5f2c : r() < 0.8 ? 0x4d6e33 : 0x344f26);
        cols.push(c);
      }
    }
  }

  if (!mats.length) return null;
  const g = new THREE.Group();
  const im = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((mm, i) => {
    im.setMatrixAt(i, mm);
    im.setColorAt(i, cols[i]);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  g.add(im);
  return g;
}
