// Goods wagons: BOXN open coal wagon and BLC container flat. Pressed steel with rust, coal dust and chalk marks; corrugated containers with door ends.
import { THREE, PI, Batch, box, cyl, extrude, textDecal, sideDecal, canvasTex, FONT, lerp, rng } from '../lib/util.js';
import { M, oneSided } from '../lib/materials.js';
import { bogieCasnub, addCBC } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

const sides = [-1, 1], std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
let OWN = null;
function mats() {
  if (OWN) return OWN;
  const blot = (g, x, y, s, c, a) => { const q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - s, y - s, 2 * s, 2 * s); };
  const run = (g, x, y, w, l, c, a) => { const q = g.createLinearGradient(0, y, 0, y + l); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x, y, w, l); };
  const steel = canvasTex(1024, 256, (g, w, h) => { // oxide paint, years old
    const r = rng(813); g.fillStyle = '#6e4436'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) blot(g, r() * w, r() * h, 16 + r() * 60, r() < 0.5 ? '58,38,32' : r() < 0.6 ? '128,88,66' : '96,52,34', 0.1 + r() * 0.16);
    for (let i = 0; i < 200; i++) blot(g, r() * w, h * (0.5 + r() * 0.5), 2 + r() * 9, r() < 0.6 ? '122,66,30' : '48,30,24', 0.2 + r() * 0.35);
    for (let i = 0; i < 260; i++) run(g, r() * w, r() * h * 0.4, 1 + r() * 5, 30 + r() * 170, r() < 0.55 ? '30,26,25' : r() < 0.5 ? '130,82,52' : '176,158,140', 0.07 + r() * 0.16);
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(24,22,22,.62)'); q.addColorStop(0.16, 'rgba(24,22,22,.12)'); q.addColorStop(0.75, 'rgba(90,72,56,0)'); q.addColorStop(1, 'rgba(104,84,66,.5)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  });
  const coal = canvasTex(256, 256, (g, w) => { const r = rng(5); g.fillStyle = '#141415'; g.fillRect(0, 0, w, w); for (let i = 0; i < 1500; i++) { const x = r() * w, y = r() * w, s = 2 + r() * 7, k = 14 + r() * 44; g.fillStyle = `rgb(${k},${k},${k + 3})`; g.beginPath(); for (let a = 0; a < 5; a++) g.lineTo(x + Math.cos(a * 1.26 + i) * s * (0.6 + r() * 0.5), y + Math.sin(a * 1.26 + i) * s * (0.6 + r() * 0.5)); g.fill(); if (r() < 0.3) { g.fillStyle = 'rgba(190,195,205,.35)'; g.fillRect(x, y, 1.5, 1.5); } } }); coal.wrapS = coal.wrapT = THREE.RepeatWrapping;
  const wall = canvasTex(512, 256, (g, w, h) => { // six metres of corrugated side, white so that any colour can be laid over it
    const r = rng(99); g.fillStyle = '#e4e4e0'; g.fillRect(0, 0, w, h); const n = 22, p = w / n;
    for (let i = 0; i < n; i++) { const x = i * p; g.fillStyle = 'rgba(20,22,26,.5)'; g.fillRect(x, 0, p * 0.13, h); g.fillStyle = 'rgba(20,22,26,.2)'; g.fillRect(x + p * 0.13, 0, p * 0.36, h); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + p * 0.49, 0, p * 0.1, h); }
    for (let i = 0; i < 60; i++) blot(g, r() * w, r() * h, 12 + r() * 46, r() < 0.6 ? '70,64,56' : '255,255,250', 0.06 + r() * 0.12);
    for (let i = 0; i < 150; i++) run(g, r() * w, r() * h * 0.6, 1 + r() * 4, 20 + r() * 120, r() < 0.5 ? '110,62,32' : '54,50,46', 0.08 + r() * 0.2); for (let i = 0; i < 70; i++) blot(g, r() * w, r() < 0.7 ? h - r() * 26 : r() * h, 1.5 + r() * 6, '112,58,26', 0.4 + r() * 0.4);
    const q = g.createLinearGradient(0, h * 0.7, 0, h); q.addColorStop(0, 'rgba(100,84,66,0)'); q.addColorStop(1, 'rgba(100,84,66,.4)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  }); wall.wrapS = THREE.RepeatWrapping;
  return (OWN = { wall, steel: std({ map: steel, roughness: 0.82, metalness: 0.12 }), coal: std({ map: coal, roughness: 0.75 }), frame: oneSided(std({ color: 0x4a403a, roughness: 0.9 })), iron: std({ color: 0x393532, roughness: 0.85, metalness: 0.2 }), lock: std({ color: 0xa8822a, roughness: 0.7 }) });
}
const ends = (body, L2) => { for (const e of sides) { const q = new Batch(), g = new THREE.Group(); addCBC(q, 0, { y: 1.05, reach: 0.45 }); g.position.x = e * L2; if (e < 0) g.rotation.y = PI; q.build(g); body.add(g); } };
const brakes = (b, A, s, x) => { b.add(cyl(0.19, 0.95, 14), A.iron, x, 0.74, s * 0.62, 0, 0, PI / 2); b.add(cyl(0.028, 3.6, 6), A.iron, 0, 0.78, s * 0.3, 0, 0, PI / 2); };

export function buildBOXN(number = '24051', loaded = true) {
  const A = mats(), group = new THREE.Group(), body = new THREE.Group(), b = new Batch(), L2 = 4.83, W2 = 1.6, H0 = 1.2, H1 = 3.22, H = H1 - H0; group.add(body);
  b.add(box(9.8, 0.26, 0.5), A.frame, 0, 1.0, 0); for (const s of sides) b.add(box(9.76, 0.2, 0.14), A.frame, 0, 1.08, s * 1.46); for (let i = 0; i <= 8; i++) b.add(box(0.1, 0.16, 2.9), A.frame, lerp(-4.7, 4.7, i / 8), 1.05, 0); b.add(box(9.6, 0.03, 3.1), A.frame, 0, H0 - 0.02, 0);
  const post = extrude([[-0.12, 0], [-0.07, 0.085], [0.07, 0.085], [0.12, 0]], H - 0.1, 0); post.rotateX(-PI / 2); // pressed stanchion standing on the sill, its back to the wall
  for (const s of sides) {
    b.add(box(9.66, H, 0.03), A.steel, 0, (H0 + H1) / 2, s * W2);
    for (let i = 0; i <= 8; i++) { const g = post.clone(); if (s > 0) g.rotateY(PI); b.add(g, A.steel, lerp(-4.7, 4.7, i / 8), H0 + 0.02, s * (W2 + 0.012)); }
    b.add(box(9.74, 0.09, 0.15), A.steel, 0, H1, s * (W2 + 0.03)); b.add(box(9.74, 0.03, 0.17), A.frame, 0, H1 + 0.05, s * (W2 + 0.03)); b.add(box(9.7, 0.13, 0.12), A.steel, 0, H0 + 0.05, s * (W2 + 0.05));
    for (const x of [-2.94, 0.588, 2.94]) { // flap doors near the floor with their hinges and cotters
      b.add(box(0.9, 0.56, 0.025), A.steel, x, 1.62, s * (W2 + 0.028)); b.add(box(0.96, 0.05, 0.05), A.steel, x, 1.92, s * (W2 + 0.04)); for (const c of sides) { b.add(box(0.05, 0.62, 0.05), A.iron, x + c * 0.3, 1.64, s * (W2 + 0.05)); b.add(cyl(0.035, 0.12, 8), A.iron, x + c * 0.3, 1.93, s * (W2 + 0.06), 0, 0, PI / 2); }
    }
    brakes(b, A, s, s * 0.7); b.add(cyl(0.2, 0.03, 16), A.iron, s * 3.9, 1.0, s * 1.56, PI / 2); // hand-brake wheel
  }
  for (const e of sides) {
    b.add(box(0.03, H, 3.2), A.steel, e * L2, (H0 + H1) / 2, 0, 0, 0, 0); for (const z of [-1.1, -0.37, 0.37, 1.1]) b.add(box(0.09, H, 0.13), A.steel, e * (L2 + 0.05), (H0 + H1) / 2, z); b.add(box(0.14, 0.09, 3.3), A.steel, e * (L2 + 0.03), H1, 0); b.add(box(0.09, 0.09, 3.2), A.steel, e * (L2 + 0.05), 2.2, 0); b.add(box(0.16, 0.36, 3.0), A.frame, e * (L2 + 0.03), 1.05, 0);
    for (let k = 0; k < 6; k++) b.add(cyl(0.013, 0.42, 6), A.iron, e * (L2 + 0.14), 1.35 + k * 0.32, e * 1.36, PI / 2);
  }
  if (loaded) {
    const r = rng(parseInt(number, 10) || 7), geo = new THREE.PlaneGeometry(9.6, 3.14, 34, 12); geo.rotateX(-PI / 2); const p = geo.attributes.position, u = geo.attributes.uv, two = r() < 0.6;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 4.8, z = p.getZ(i) / 1.57, heap = two ? Math.max(0, 1 - ((Math.abs(x) - 0.5) / 0.52) ** 2) : 1 - x * x; p.setY(i, 0.52 * heap * (1 - z * z) + (Math.abs(x) < 0.99 && Math.abs(z) < 0.99 ? (r() - 0.5) * 0.13 : 0)); u.setXY(i, p.getX(i) / 1.6, p.getZ(i) / 1.6); }
    geo.computeVertexNormals(); b.add(geo, A.coal, 0, H1 - 0.3, 0);
  }
  b.build(body); ends(body, L2);
  const mk = (t, f, h, x, y) => sideDecal(body, textDecal(t, f, '#cfc6b8', h), x, y, W2 + 0.028);
  mk('BOXNHL', `700 90px ${FONT.bar}`, 0.24, -1.76, 2.72); mk(number, `700 80px ${FONT.bar}`, 0.24, 1.76, 2.72); mk('पू.म.रे   ECR', `800 80px ${FONT.dev}`, 0.16, -0.59, 2.74); mk('CC 71.3t   TARE 20.6t', `700 60px ${FONT.bar}`, 0.09, 1.76, 2.44);
  const v = makeVehicle({ group, body, bogies: [{ ...bogieCasnub(), x: 3.26 }, { ...bogieCasnub(), x: -3.26 }], length: 10.713, mass: loaded ? 81 : 22.5, kind: 'wagon', name: 'BOXN' });
  v.decals = collectDecals(body); return v;
}

/* ---------- BLC low container flat with one 40 ft or two 20 ft boxes ---------- */
const BOXES = [[0x35597f, 'CONCOR', '#e6e8e6'], [0x35597f, 'CONCOR', '#e6e8e6'], [0x7d3a2c, 'CONTAINER', '#e4dfd4'], [0x5d6a4d, 'CARGO', '#e4e2d2'], [0x8a8f90, 'INDIA CARGO', '#2f3a4a'], [0x9a5a26, 'LOGISTICS', '#ece4d4'], [0x2f5a50, 'EXIM', '#e2e6dc'], [0x5b2f35, 'FREIGHT', '#e6ddd4']], paints = new Map();
const paint = (c) => { if (!paints.has(c)) paints.set(c, std({ map: mats().wall, color: c, roughness: 0.66, metalness: 0.12 })); return paints.get(c); };
function container(b, A, cx, len, m, turn) {
  const y0 = 1.2, h = 2.591, y = y0 + h / 2, w = 2.438, side = new THREE.PlaneGeometry(len - 0.16, h - 0.24), top = new THREE.PlaneGeometry(len - 0.1, w - 0.1); for (const g of [side, top]) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * Math.round(len / 6)); }
  for (const s of sides) { b.add(side, m, cx, y, s * (w / 2 - 0.035), 0, s > 0 ? 0 : PI); b.add(box(len, 0.13, 0.07), m, cx, y0 + 0.065, s * (w / 2 - 0.035)); b.add(box(len, 0.08, 0.06), m, cx, y0 + h - 0.05, s * (w / 2 - 0.03)); }
  b.add(top, m, cx, y0 + h - 0.02, 0, -PI / 2);
  for (const e of sides) {
    const x = cx + e * (len / 2 - 0.045); b.add(new THREE.PlaneGeometry(w - 0.12, h - 0.2), m, x, y, 0, 0, e * PI / 2);
    for (const s of sides) { b.add(box(0.16, h, 0.14), m, cx + e * (len / 2 - 0.08), y, s * (w / 2 - 0.07)); for (const q of [y0 + 0.06, y0 + h - 0.06]) b.add(box(0.18, 0.12, 0.165), A.iron, cx + e * (len / 2 - 0.088), q, s * (w / 2 - 0.08)); }
    b.add(box(0.1, 0.12, w), m, cx + e * (len / 2 - 0.05), y0 + 0.06, 0); b.add(box(0.1, 0.12, w), m, cx + e * (len / 2 - 0.05), y0 + h - 0.06, 0);
    if (e === turn) { b.add(box(0.05, h - 0.3, 0.03), A.iron, x + e * 0.02, y, 0); for (const z of [-0.85, -0.32, 0.32, 0.85]) { b.add(cyl(0.017, h - 0.24, 6), A.iron, x + e * 0.055, y, z); b.add(box(0.03, 0.05, 0.3), A.iron, x + e * 0.08, y0 + 1.0, z + 0.1); for (const q of [0.5, 1.3, 2.1]) b.add(box(0.05, 0.06, 0.09), A.iron, x + e * 0.035, y0 + q, z); } }
  }
}
export function buildBLC(number = '52101', loaded = true) {
  const A = mats(), group = new THREE.Group(), body = new THREE.Group(), b = new Batch(), L2 = 6.28; group.add(body);
  b.add(box(12.5, 0.34, 0.46), A.frame, 0, 0.95, 0); for (const s of sides) { b.add(box(12.5, 0.26, 0.12), A.frame, 0, 1.03, s * 1.36); b.add(box(12.5, 0.03, 0.2), A.iron, 0, 1.165, s * 1.33); brakes(b, A, s, s * 1.1); b.add(cyl(0.2, 0.03, 16), A.iron, s * 5.5, 1.0, s * 1.46, PI / 2); }
  for (let i = 0; i <= 10; i++) b.add(box(0.13, 0.18, 2.7), A.frame, lerp(-5.9, 5.9, i / 10), 1.06, 0); for (const x of [-6.0, -0.18, 0.18, 6.0]) for (const s of sides) b.add(box(0.2, 0.12, 0.2), A.lock, x, 1.16, s * 1.18);
  for (const e of sides) b.add(box(0.26, 0.36, 2.86), A.frame, e * L2, 1.03, 0);
  if (loaded) {
    const r = rng(parseInt(number, 10) || 19), two = r() < 0.65;
    for (const [cx, len] of two ? [[-3.08, 6.058], [3.08, 6.058]] : [[0, 12.192]]) { const [c, brand, fg] = BOXES[Math.floor(r() * BOXES.length)]; container(b, A, cx, len, paint(c), r() < 0.5 ? 1 : -1); sideDecal(body, textDecal(brand, `800 95px ${FONT.bar}`, fg, 0.62), cx, 2.72, 1.2); sideDecal(body, textDecal('CXDU ' + (100000 + Math.floor(r() * 899999)) + ' ' + Math.floor(r() * 9), `700 60px ${FONT.bar}`, fg, 0.13), cx + len / 2 - 0.95, 3.5, 1.2); }
  }
  b.build(body); ends(body, L2);
  sideDecal(body, textDecal('BLCA  ' + number, `700 72px ${FONT.bar}`, '#cfc6b8', 0.15), 0, 1.03, 1.425);
  const v = makeVehicle({ group, body, bogies: [{ ...bogieCasnub(), x: 4.35 }, { ...bogieCasnub(), x: -4.35 }], length: 13.6, mass: loaded ? 68 : 21, kind: 'wagon', name: 'BLC' });
  v.decals = collectDecals(body); return v;
}
