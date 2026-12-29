// Shared PBR materials (reused across every train) and livery texture factory.
import { THREE, canvasTex } from './util.js';
const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
export const M = {
  white: phys({ color: 0xf1f2f0, roughness: 0.38, clearcoat: 0.4 }),
  roofGrey: std({ color: 0xc3c7ca, roughness: 0.55, metalness: 0.2 }),
  grey: std({ color: 0x50545a, roughness: 0.62, metalness: 0.3 }),
  midGrey: std({ color: 0x7c8187, roughness: 0.55, metalness: 0.3 }),
  dark: std({ color: 0x2b2e32, roughness: 0.7, metalness: 0.35 }),
  black: std({ color: 0x121315, roughness: 0.55, metalness: 0.2 }),
  rubber: std({ color: 0x18191a, roughness: 0.9 }),
  steel: std({ color: 0x9a9ea3, roughness: 0.32, metalness: 0.95 }),
  chrome: std({ color: 0xe2e5e8, roughness: 0.12, metalness: 1 }),
  wheel: std({ color: 0x46494d, roughness: 0.5, metalness: 0.8 }),
  tread: std({ color: 0xc8ccd0, roughness: 0.18, metalness: 1 }),
  glass: phys({ color: 0x0f1822, roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 }),
  glassLit: phys({ color: 0x18222c, roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xffd9a0, emissiveIntensity: 0 }),
  stripe: std({ color: 0xe0573a, roughness: 0.42 }),
  insul: phys({ color: 0x7b4630, roughness: 0.2, clearcoat: 0.9 }),
  insulGrey: std({ color: 0x8e959c, roughness: 0.35 }),
  copper: std({ color: 0xb8794a, roughness: 0.3, metalness: 1 }),
  carbon: std({ color: 0x222222, roughness: 0.8 }),
  lens: std({ color: 0xfff8e8, emissive: 0xfff0c8, emissiveIntensity: 0.15, roughness: 0.1 }),
  lensRed: std({ color: 0x5a0d0b, emissive: 0xff2a14, emissiveIntensity: 0.3, roughness: 0.2 }),
  spring: std({ color: 0x33363a, roughness: 0.45, metalness: 0.6 }),
  yellow: std({ color: 0xe8b51c, roughness: 0.5 }),
  brass: std({ color: 0xc7a14a, roughness: 0.3, metalness: 1 }),
  disc: std({ color: 0x5a5d61, roughness: 0.35, metalness: 0.9 }),
  rust: std({ color: 0x6b3a26, roughness: 0.85, metalness: 0.3 }),
  coal: std({ color: 0x1b1b1c, roughness: 0.95 }),
  hood: std({ color: 0x3d4248, roughness: 0.6, metalness: 0.3 }),
};
for (const m of Object.values(M)) m.side = THREE.DoubleSide;
// Backface culling: paint of closed bodies whose inside nobody ever sees. Only for those that showed no back face from fifty places round
// every train (scripts/back-faces.cjs); open sheets, the noses of the engines and end walls need both sides. The shadow stays as it was.
export const oneSided = (m) => { m.side = THREE.FrontSide; m.shadowSide = THREE.DoubleSide; return m; };
for (const k of ['grey', 'wheel', 'disc', 'roofGrey', 'carbon', 'white']) oneSided(M[k]);
// Shared extras set up by the game: a grime roughness map (MATX.rough) and the set of interior-lit window materials.
export const MATX = { rough: null };
export const LIT = new Set([M.glassLit]);
export function setInteriorLights(k) { for (const m of LIT) m.emissiveIntensity = k * (m.userData.litScale || 1); }
export function applyGrime(rough) {
  MATX.rough = rough;
  for (const k of ['grey', 'midGrey', 'dark', 'black', 'hood', 'wheel', 'spring', 'steel', 'roofGrey', 'white', 'rust', 'disc']) { M[k].roughnessMap = rough; M[k].needsUpdate = true; }
}

// A livery is drawn on a 2048 x 512 canvas: x = along the body (0 rear .. 1 front), y = height mapped from y0..y1.
// Coaches of one livery share one painted texture and material (a 2048 x 512 canvas is ~5 MB on the GPU; a 22-coach
// rake would otherwise paint 22 identical copies). Cached materials are never disposed with a train.
const LIVERY_CACHE = new WeakMap();
export function liveryMaterial(y0, y1, draw, opts = {}) {
  if (!opts.cache) return paintLivery(y0, y1, draw, opts); // locomotives paint their own (one per train)
  const key = [y0, y1, opts.clearcoat, opts.rough, opts.w, opts.h].join(',');
  let per = LIVERY_CACHE.get(draw); if (!per) LIVERY_CACHE.set(draw, (per = new Map()));
  let m = per.get(key); if (m && MATX.rough === m.roughnessMap) return m;
  m = paintLivery(y0, y1, draw, opts); m.userData.own = false; m.userData.cached = true; per.set(key, m);
  return m;
}
function paintLivery(y0, y1, draw, { clearcoat = 0.5, rough = 0.38, w = 2048, h = 512, closed = false } = {}) {
  const tex = canvasTex(w, h, (g) => {
    const Y = (y) => (1 - (y - y0) / (y1 - y0)) * h;
    draw(g, w, h, Y);
    const gr = g.createLinearGradient(0, Y(y0 + 0.9), 0, h);
    gr.addColorStop(0, 'rgba(60,50,40,0)'); gr.addColorStop(1, 'rgba(60,50,40,0.14)');
    g.fillStyle = gr; g.fillRect(0, Y(y0 + 0.9), w, h);
  });
  const m = new THREE.MeshPhysicalMaterial({ map: tex, roughness: rough, metalness: 0.06, clearcoat, clearcoatRoughness: 0.25, side: THREE.DoubleSide, roughnessMap: MATX.rough || null });
  m.userData.own = true; if (closed) oneSided(m);
  return m;
}
// Horizontal colour bands helper: bands = [[yFrom, yTo, colour], ...]
export function bands(g, w, Y, base, list) {
  g.fillStyle = base; g.fillRect(0, 0, w, 99999);
  for (const [a, b, c] of list) { g.fillStyle = c; g.fillRect(0, Y(b), w, Y(a) - Y(b)); }
}
export function setHeadlights(lens, on) { lens.emissiveIntensity = on ? 3.2 : 0.15; }
