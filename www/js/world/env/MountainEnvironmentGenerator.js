// MountainEnvironmentGenerator.js: Deccan Plateau weathered granite boulder tors,
// plus re-exported mountain waterfall and scarp builders.
import { THREE, V3, PI, rng } from '../../lib/util.js';
import { biomeWeightsAt } from '../route.js';
export { buildWaterfall } from '../features.js';

let TOR_GEO = null;
let TOR_MAT = null;

function torAssets() {
  if (!TOR_GEO) {
    TOR_GEO = new THREE.DodecahedronGeometry(1, 1);
    const p = TOR_GEO.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i, x * 1.15, y * 0.72, z * 1.05);
    }
    TOR_GEO.computeVertexNormals();
    TOR_GEO.userData.shared = true;
  }
  if (!TOR_MAT) {
    TOR_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, flatShading: true });
  }
  return { TOR_GEO, TOR_MAT };
}

// Builds stacked granite boulder tors characteristic of the Bengaluru/Hyderabad/Deccan plateau
export function buildPlateauTorsChunk(path, ground, region, s0, s1, seed, avoid) {
  const midS = (s0 + s1) / 2;
  const bw = ground.route && ground.route.biomes ? biomeWeightsAt(ground.route, midS) : { [region]: 1 };
  const decW = bw.deccan || 0;
  if (decW < 0.25) return null;

  const { TOR_GEO: geo, TOR_MAT: mat } = torAssets();
  const r = rng(seed + 311);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new V3(), sc = new V3(), p = {};
  const mats = [], cols = [];

  const nClusters = r() < 0.38 ? 1 : 0;
  for (let c = 0; c < nClusters; c++) {
    const cs = s0 + (0.1 + r() * 0.8) * (s1 - s0);
    const cd = (r() < 0.5 ? -1 : 1) * (105 + r() * 230);
    if (avoid(cs, cd)) continue;
    const baseY = ground.height(cs, cd);
    path.at(cs, p);
    const bx = p.x - Math.sin(p.h) * cd, bz = p.z + Math.cos(p.h) * cd;
    const boulders = 3 + Math.floor(r() * 5);
    for (let k = 0; k < boulders; k++) {
      const sz = (1.6 + r() * 3.4) * (k === 0 ? 1.35 : 0.85);
      const ox = (r() - 0.5) * 6.5, oz = (r() - 0.5) * 6.5, oy = k === 1 ? sz * 0.72 : 0;
      e.set((r() - 0.5) * 0.4, r() * PI * 2, (r() - 0.5) * 0.35);
      q.setFromEuler(e);
      m4.compose(v.set(bx + ox, baseY + oy + sz * 0.25, bz + oz), q, sc.set(sz, sz * (0.7 + r() * 0.4), sz));
      mats.push(m4.clone());
      const shade = new THREE.Color(r() < 0.5 ? 0x867c72 : 0x736b64);
      cols.push(shade);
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
