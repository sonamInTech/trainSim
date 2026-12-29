// Coach roofs and end walls: a true rounded arc of sheet steel with seams, rain marks,
// soot and rust; the raised middle of three-tier coaches; packaged air-conditioners.
import { THREE, Batch, PI, V3, box, cyl, tubeAlong, canvasTex, rng, FONT } from '../lib/util.js';
import { M, oneSided } from '../lib/materials.js';

const sides = [-1, 1];
const P = .9, Q = .97; // a little fuller at the shoulders than a plain ellipse
const smooth = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// Dirt of a roof: rain runs from the crown to the gutters, soot stays on top.
let sheet, wall;
export function roofSheet() {
  return sheet || (sheet = canvasTex(1024, 512, (g, w, h) => {
    const r = rng(4711);
    g.fillStyle = '#d4d5d2'; g.fillRect(0, 0, w, h);
    const cloud = (n, size, dark, light) => {
      for (let i = 0; i < n; i++) {
        const x = r() * w, y = r() * h, s = size * (.4 + r()), a = r() < .6 ? dark : light;
        for (const ox of [-w, 0, w]) {
          const q = g.createRadialGradient(x + ox, y, 0, x + ox, y, s);
          q.addColorStop(0, a); q.addColorStop(1, a.replace(/[\d.]+\)$/, '0)'));
          g.fillStyle = q; g.fillRect(x + ox - s, y - s, 2 * s, 2 * s);
        }
      }
    };
    cloud(70, 110, 'rgba(84,80,74,.17)', 'rgba(244,244,238,.2)');
    cloud(160, 34, 'rgba(70,62,54,.13)', 'rgba(250,250,246,.15)');
    const soot = g.createLinearGradient(0, 0, 0, h);
    soot.addColorStop(0, 'rgba(70,64,56,.36)'); soot.addColorStop(.09, 'rgba(70,64,56,.05)');
    soot.addColorStop(.36, 'rgba(60,56,52,.05)'); soot.addColorStop(.5, 'rgba(60,56,52,.27)'); soot.addColorStop(.64, 'rgba(60,56,52,.05)');
    soot.addColorStop(.91, 'rgba(70,64,56,.05)'); soot.addColorStop(1, 'rgba(70,64,56,.36)');
    g.fillStyle = soot; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 560; i++) {
      const up = r() < .5, x = r() * w, a = h * (.5 + r() * .34), len = h * (.05 + r() * .3), y0 = up ? h - a : a, y1 = up ? Math.max(0, y0 - len) : Math.min(h, y0 + len);
      const q = g.createLinearGradient(0, y0, 0, y1), c = r() < .24 ? '118,78,48' : r() < .5 ? '64,60,56' : '236,236,230', k = .05 + r() * .15;
      q.addColorStop(0, `rgba(${c},0)`); q.addColorStop(.35, `rgba(${c},${k})`); q.addColorStop(1, `rgba(${c},${k * .3})`);
      g.fillStyle = q; g.fillRect(x, Math.min(y0, y1), 1 + r() * 4, Math.abs(y1 - y0));
    }
    for (let i = 0; i < 6; i++) { // welded joints of the roof sheets
      const x = (i + .5) * w / 6;
      g.fillStyle = 'rgba(40,38,36,.5)'; g.fillRect(x, 0, 2, h);
      g.fillStyle = 'rgba(255,255,250,.45)'; g.fillRect(x + 2, 0, 1.5, h);
      const q = g.createLinearGradient(x - 16, 0, x + 18, 0);
      q.addColorStop(0, 'rgba(80,68,56,0)'); q.addColorStop(.5, 'rgba(80,68,56,.2)'); q.addColorStop(1, 'rgba(80,68,56,0)');
      g.fillStyle = q; g.fillRect(x - 16, 0, 34, h);
    }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(110,64,34,${.1 + r() * .3})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
    g.fillStyle = 'rgba(40,36,32,.55)'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
  }), sheet.wrapS = THREE.RepeatWrapping, sheet);
}
const mats = new Map();
export function roofMaterial(tone = 0xb3bbc1) {
  if (!mats.has(tone)) mats.set(tone, new THREE.MeshStandardMaterial({ map: roofSheet(), color: tone, roughness: .72, metalness: .12, side: THREE.DoubleSide })); if (tone === 0xb3bbc1) oneSided(mats.get(tone)); /* the roof of the LHB coaches is closed, the others have open ends */
  return mats.get(tone);
}
// Upright corrugated sheet of an end wall, dusty towards the bottom.
export function endMaterial(tone = 0xaab1b6) {
  const key = 'e' + tone;
  wall = wall || canvasTex(512, 512, (g, w, h) => {
    const r = rng(77);
    g.fillStyle = '#d6d7d5'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      const x = i * w / 24, q = g.createLinearGradient(x, 0, x + w / 24, 0);
      q.addColorStop(0, 'rgba(40,42,44,.36)'); q.addColorStop(.2, 'rgba(40,42,44,.02)'); q.addColorStop(.5, 'rgba(255,255,255,.2)'); q.addColorStop(.85, 'rgba(40,42,44,.04)'); q.addColorStop(1, 'rgba(40,42,44,.36)');
      g.fillStyle = q; g.fillRect(x, h * .02, w / 24 + 1, h * .96);
    }
    for (let i = 0; i < 240; i++) { const y = r() * h, l = 20 + r() * 150; g.fillStyle = `rgba(${r() < .4 ? '112,74,46' : '58,54,50'},${.04 + r() * .1})`; g.fillRect(r() * w, y, 1 + r() * 5, l); }
    const q = g.createLinearGradient(0, h * .4, 0, h); q.addColorStop(0, 'rgba(94,74,54,0)'); q.addColorStop(1, 'rgba(94,74,54,.5)');
    g.fillStyle = q; g.fillRect(0, 0, w, h);
  });
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ map: wall, color: tone, roughness: .74, metalness: .1, side: THREE.DoubleSide }));
  return mats.get(key);
}

/* A roof from -L to L over walls of half width W whose top is at y0.
   hump: { h, half, run } raises the middle (three-tier coaches), falling off over `run` metres. */
export function roofForm({ L, W, y0, rise, hump }) {
  const lift = x => hump ? hump.h * (1 - smooth((Math.abs(x) - hump.half) / hump.run)) : 0;
  const top = (x, z) => y0 + (rise + lift(x)) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(z) / W), 2 / P)), Q / 2);
  const arc = (x, n = 26) => Array.from({ length: n + 1 }, (_, i) => {
    const a = PI * i / n, c = Math.cos(a), s = Math.sin(a);
    return [-W * Math.sign(c) * Math.pow(Math.abs(c), P), y0 + (rise + lift(x)) * Math.pow(Math.max(0, s), Q)];
  });
  const shell = () => {
    const xs = [-L, L];
    if (hump) for (const e of sides) for (let i = 0; i <= 6; i++) xs.push(e * (hump.half + hump.run * i / 6));
    xs.push(0); xs.sort((a, b) => a - b);
    const pos = [], uv = [], idx = [], n = 26;
    xs.forEach((x, k) => arc(x, n).forEach(([z, y], i) => {
      pos.push(x, y, z); uv.push(x / 13.5 + .5, i / n);
      if (k && i) { const a = k * (n + 1) + i, b = a - n - 1; idx.push(b - 1, a - 1, a, b - 1, a, b); }
    }));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); g.userData.shared = true;
    if (g.attributes.normal.getY(((n + 1) * (xs.length >> 1)) + (n >> 1)) < 0) { // faces must look outwards
      for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
      g.setIndex(idx); g.computeVertexNormals();
    }
    return g;
  };
  // the closed end below the arc; `foot` = outline of the wall under the eaves, from the eaves down
  const cap = (x, foot) => {
    const right = arc(x), pts = [...foot.map(([z, y]) => [-z, y]).reverse(), ...right, ...foot];
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))));
    const p = g.attributes.position, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (2 * W) + .5, (p.getY(i) - 1.15) / 2.9);
    g.rotateY(PI / 2);
    g.translate(x, 0, 0); g.userData.shared = true;
    return g;
  };
  const rim = (x, r = .018) => tubeAlong(arc(x, 20).map(([z, y]) => new V3(x, y, z)), r, 30, 5);
  return { L, W, y0, rise, lift, top, arc, shell, cap, rim };
}

// Long pressed ribs beside the crown, at a constant height over the sheet.
export function roofRibs(b, f, mat, half, zs = [.3, .42, .54, .66, .78]) {
  for (const s of sides) for (const z of zs) b.add(box(2 * half, .034, .026), mat, 0, f.top(0, z) + .004, s * z);
}

const hatch = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: .86, metalness: .1 });
const rusty = new THREE.MeshStandardMaterial({ color: 0x6d645a, roughness: .92, metalness: .05 });
const well = new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .8, metalness: .2 });
/* Packaged air-conditioner let into the roof: deep frame, hatches gone brown, two fans under wire. */
export function roofUnit(b, f, mat, x, size = 2.05, half = .94) {
  const top = f.top(x, 0), low = f.top(x, half) - .03, h = top + .1 - low, y = top + .1;
  b.add(box(size, h, half * 2), mat, x, y - h / 2, 0);
  for (const s of sides) { b.add(box(size + .07, .035, .05), mat, x, y + .012, s * (half - .01)); b.add(box(.05, .035, half * 2), mat, x + s * size / 2, y + .012, 0); }
  const fan = size * .36;
  for (const s of sides) {
    b.add(box(size * .27, .016, half * 1.72), rusty, x + s * size * .345, y + .008, 0);
    b.add(box(size * .2, .022, .04), hatch, x + s * size * .345, y + .018, half * .3);
    b.add(box(size * .2, .022, .04), hatch, x + s * size * .345, y + .018, -half * .3);
    b.add(cyl(fan * .5 + .035, .03, 20), hatch, x, y + .012, s * half * .46);
    b.add(cyl(fan * .5, .012, 20), well, x, y + .026, s * half * .46);
    for (let k = -3; k <= 3; k++) { const dz = k * fan / 7.4, l = 2 * Math.sqrt(Math.max(.01, fan * fan / 4 - dz * dz)); b.add(box(l, .012, .012), hatch, x, y + .042, s * half * .46 + dz); }
    b.add(cyl(.055, .03, 10), hatch, x, y + .036, s * half * .46);
  }
}

// "Overhead wires" board riveted to the end wall of every coach.
let board;
export function warningBoard() {
  if (!board) board = new THREE.MeshStandardMaterial({ roughness: .6, map: canvasTex(192, 192, (g, w, h) => {
    g.fillStyle = '#d9d2c2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a3221c'; g.lineWidth = 9; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#a3221c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 38px ' + FONT.dev; g.fillText('सावधान', w / 2, 46);
    g.font = '800 40px ' + FONT.bar; g.fillText('DANGER', w / 2, 88);
    g.font = '700 25px ' + FONT.bar; g.fillText('25 000 VOLTS', w / 2, 124); g.fillText('OVERHEAD', w / 2, 154);
  }) });
  return board;
}

/* Years of running over fresh paint: dust from the wheels, rain marks below gutters and windows. */
export function grime(g, w, Y, y0, y1, k = 1, seed = 31) {
  const r = rng(seed), H = Y(y0) - Y(y1);
  const q = g.createLinearGradient(0, Y(y0 + .95), 0, Y(y0));
  q.addColorStop(0, 'rgba(104,82,60,0)'); q.addColorStop(1, `rgba(104,82,60,${.3 * k})`);
  g.fillStyle = q; g.fillRect(0, Y(y0 + .95), w, Y(y0) - Y(y0 + .95));
  const t = g.createLinearGradient(0, Y(y1), 0, Y(y1 - .3));
  t.addColorStop(0, `rgba(48,42,36,${.3 * k})`); t.addColorStop(1, 'rgba(48,42,36,0)');
  g.fillStyle = t; g.fillRect(0, Y(y1), w, Y(y1 - .3) - Y(y1));
  for (let i = 0; i < 420; i++) {
    const x = r() * w, a = r() < .45 ? 0 : .42 + r() * .3, y = Y(y1) + H * a, l = H * (.05 + r() * .26), c = r() < .3 ? '110,74,46' : r() < .55 ? '50,46,42' : '214,206,192', o = (.03 + r() * .09) * k;
    const s = g.createLinearGradient(0, y, 0, y + l);
    s.addColorStop(0, `rgba(${c},${o})`); s.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = s; g.fillRect(x, y, 1 + r() * 5, l);
  }
}

/* The grey roof in the paint of an engine: mottled by rain, soot below the pantographs, runs down the shoulders. */
export function wornRoof(g, w, Y, y0, y1, seed = 5) {
  const r = rng(seed), top = Y(y1), H = Y(y0) - top, spot = (x, y, s, c, a) => { const q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - s, Math.max(top, y - s), 2 * s, Math.min(2 * s, Y(y0) - Math.max(top, y - s))); };
  for (let i = 0; i < 90; i++) spot(r() * w, top + r() * H, 14 + r() * 46, r() < .55 ? '84,82,78' : '238,240,240', .06 + r() * .12);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < .3 ? '116,80,52' : '60,58,56'},${.05 + r() * .12})`; const y = top + r() * H * .7; g.fillRect(r() * w, y, 1 + r() * 3, Math.min(H * (.1 + r() * .4), Y(y0) - y)); }
}
