// BuildingPlacementSystem.js: Regional town placement + Dhanbad–Asansol coal mining
// and steel-industrial belt landmarks (coal heaps, pithead towers, colliery sheds, chimneys).
import { THREE, V3, PI, Batch, box, cyl, rng } from '../../lib/util.js';
import { biomeWeightsAt } from '../route.js';
import { stationMaterials } from '../station.js';
export { buildTown, buildOSM } from '../city.js';
export { buildVillageGen } from '../features.js';

let COAL_MATS = null;
function coalMats() {
  if (!COAL_MATS) {
    COAL_MATS = {
      coal: new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.92, flatShading: true }),
      steel: new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.6, metalness: 0.5 }),
      shed: new THREE.MeshStandardMaterial({ color: 0x5c6066, roughness: 0.8 }),
      brick: new THREE.MeshStandardMaterial({ color: 0x7c3e30, roughness: 0.9 }),
    };
  }
  return COAL_MATS;
}

export function buildCoalIndustryChunk(path, ground, region, s0, s1, seed, avoid) {
  const midS = (s0 + s1) / 2;
  const bw = ground.route && ground.route.biomes ? biomeWeightsAt(ground.route, midS) : { [region]: 1 };
  const coalW = bw.coalbelt || 0;
  if (coalW < 0.28) return null;

  const r = rng(seed + 421);
  if (r() > 0.65) return null;

  const side = r() < 0.5 ? -1 : 1;
  const d = side * (58 + r() * 75);
  if (avoid(midS, d) || avoid(midS + 25, d) || avoid(midS - 25, d)) return null;

  const CM = coalMats();
  const S = stationMaterials();
  const g = new THREE.Group();
  const b = new Batch();
  const p = path.world(midS, d, 0);
  const y = ground.height(midS, d);
  const f = new THREE.Group();
  f.position.set(p.x, y, p.z);
  f.rotation.y = -p.h;
  g.add(f);

  const chimneys = [];
  // Black coal mounds flanking a corrugated coal-loading washery building
  for (const dx of [-16, 16]) {
    b.add(new THREE.ConeGeometry(9.5, 6.2, 9), CM.coal, dx, 2.8, (r() - 0.5) * 8);
  }
  // Colliery washery & corrugated loader shed
  b.add(box(24, 9, 14), CM.shed, 0, 4.5, 0);
  b.add(box(26, 0.5, 16), CM.steel, 0, 9.2, 0);
  // Slanted enclosed coal conveyor chute toward siding
  b.add(box(3.2, 2.6, 22), CM.steel, 0, 9.8, -side * 12, side * 0.25, 0, 0);
  // Twin steel pithead winding frame + wheel
  b.add(box(7, 16, 7), CM.steel, -26, 8, 6);
  b.add(cyl(2.4, 0.5, 14), S.yellow, -26, 15.2, 6, 0, 0, PI / 2);
  // Tall brick thermal / washery chimney emitting industrial smoke
  b.add(cyl(1.45, 28, 14, 2.3), CM.brick, 24, 14, 6);
  chimneys.push(new V3(24, 28.4, 6).applyMatrix4(new THREE.Matrix4().makeRotationY(-p.h)).add(f.position));

  b.build(f);
  f.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.chimneys = chimneys;
  return g;
}
