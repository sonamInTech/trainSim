// BLW WAP-7 AD 37873. Cab contours and equipment placement estimated from photographs.
// X points towards cab 1, Y is height above the rail and Z spans the body.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, canvasTex, decal, textDecal, sideDecal, insulatorGeo, FONT, flagDraw } from '../lib/util.js';
import { M, liveryMaterial, bands } from '../lib/materials.js';
import { locoShell } from '../lib/shell.js';
import { bogieCoCo, makePantograph, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';

export const WAP7AD_LIVERIES = {
  tkd: { name: 'Tughlakabad · 37873', number: '37873', shed: 'TKD', zone: 'WCR',
    base: '#f3efe7', stripe: '#f04915', low: '#8a8c8e', note: 'BLW aerodynamic cab with a wraparound vermilion stripe.' },
};
const W = 1.576, end = 9.54, roof = 4.08, base = 1.26, slope = 1.055;
// The painted nose overhangs the buffer beam. Its lower lip returns to the
// beam face so the added body length never changes the coupling positions.
const overhang = .39, nose = end + overhang, corner = .34;
const incline = Math.atan(slope), sides = [-1, 1];
// Side profile from the TKD close-up. The fullest part is just below the stripe.
// The two arcs have a common vertical tangent, then meet the glass at its slope.
function rake(y) {
  if (y < 1.945) return overhang * ((1.945 - y) / (1.945 - base)) ** 1.88;
  if (y < 2.465) return slope * (y - 1.945) ** 2 / 1.04;
  return slope * (y - 2.205);
}

function paint(lv, face) {
  return liveryMaterial(base, roof, (c, w, h, Y) => {
    bands(c, w, Y, lv.base, [[base, 1.55, lv.low], [2, 2.26, lv.stripe], [3.985, roof, '#92979d']]);
    if (!face) return;
    // Fine access hatch seam just below the wiper pivots.
    c.strokeStyle = 'rgba(51,49,45,.57)';
    c.lineWidth = 2;
    c.strokeRect(w * .326, Y(2.705), w * .348, Y(2.295) - Y(2.705));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#15171a';
    const label = (t, z, y, size, font = FONT.sans) => {
      c.font = '800 ' + size + 'px ' + font;
      c.fillText(t, w * (.5 - z / (2 * W)), Y(y));
    };
    label('WAP 7', 1.03, 1.846, 43);
    label('AD', 1.03, 1.706, 40);
    label('पमरे', 1.03, 1.576, 40, FONT.dev);
    label(lv.number, -1.03, 1.836, 48);
    label('टीकेडी', -1.03, 1.625, 43, FONT.dev);
    c.save();
    c.translate(w / 2 - 75, Y(2.65));
    flagDraw(c, 150, 85);
    c.restore();
  }, face ? { w: 1024, h: 1024 } : {});
}

// Wide at the brow, narrower at the sill, with rounded corners in the plane of the glass.
function windscreen(border) {
  const t = 1.105 + border, d = .853 + border, h = .423 / Math.cos(incline) + border;
  const s = new THREE.Shape();
  s.moveTo(-t + .15, h);
  s.lineTo(t - .15, h);
  s.quadraticCurveTo(t + .035, h, t - .015, h - .17);
  s.lineTo(d + .035, -h + .125);
  s.quadraticCurveTo(d, -h, d - .14, -h);
  s.lineTo(-d + .14, -h);
  s.quadraticCurveTo(-d, -h, -d - .035, -h + .125);
  s.lineTo(-t + .015, h - .17);
  s.quadraticCurveTo(-t - .035, h, -t + .15, h);
  return new THREE.ShapeGeometry(s, 8).rotateY(PI / 2).rotateZ(incline);
}

function cab(b, fx, front, glass) {
  const y = 3.19;
  b.add(windscreen(.044), M.midGrey, fx(y) + .009, y);
  b.add(windscreen(.029), M.rubber, fx(y) + .017, y);
  const pane = windscreen(0);
  const { position, uv } = pane.attributes;
  for (let i = 0; i < position.count; ++i) {
    uv.setXY(i, .5 - position.getZ(i) / 2.21, .5 + position.getY(i) / .846);
  }
  b.add(pane, glass, fx(y) + .026, y);
  b.add(panel(1.91, .14, .065).rotateY(PI / 2).rotateZ(incline), M.dark, fx(3.81) + .012, 3.81);
  for (let i = -1; i <= 1; ++i) {
    const h = 3.81 + i * .034;
    b.add(box(.022, .011, 1.80), M.grey, fx(h) + .024, h, 0, 0, 0, incline);
  }
  const disk = (x, h, z, r, m, depth = .016) => b.add(cyl(r, depth, 24), m, x, h, z, 0, 0, PI / 2);
  // Project each fitting along the nose profile. Subdivide the lamp backplates
  // so the housings remain flush even where the nose starts rolling underneath.
  const mount = (geo, mat, h, z, gap) => {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; ++i) pos.setX(i, pos.getX(i) + fx(h + pos.getY(i)) + gap);
    geo.computeVertexNormals();
    b.add(geo, mat, 0, h, z);
  };
  const lens = (mat, h, z, radius, gap, depth = .016) =>
    mount(cyl(radius, depth, 24).rotateZ(PI / 2), mat, h, z, gap);
  mount(panel(.434, .238, .104).rotateY(PI / 2), M.grey, 2.13, 0, .024);
  for (const s of sides) {
    lens(M.dark, 2.13, s * .092, .094, .042);
    lens(M.midGrey, 2.13, s * .092, .082, .055);
    // Paired wiper links and separate blades follow the rake all the way to the brow.
    const point = (h, z) => new V3(fx(h) + .068, h, s * z);
    b.add(box(.075, .043, .165), M.black, fx(2.535) + .04, 2.535, s * .375);
    for (const dz of [-.034, .034]) {
      b.rod(point(2.535, .375 + dz), point(3.16, .815 + dz), .011, M.dark);
    }
    b.rod(point(2.86, .715), point(3.52, .928), .019, M.rubber);
    b.rod(point(3.14, .78), point(3.18, .85), .018, M.black);

    const z = s * 1.025;
    mount(new THREE.PlaneGeometry(.254, .401, 1, 12).rotateY(PI / 2), M.steel, 2.11, z, .01);
    mount(new THREE.PlaneGeometry(.221, .372, 1, 12).rotateY(PI / 2), M.black, 2.11, z, .016);
    for (const a of sides) {
      const h = 2.11 + a * .087;
      lens(M.chrome, h, z, .083, .03);
      lens((a > 0) === front ? (front ? M.lens : M.lensRed) : M.glass, h, z, .065, .045);
    }
    const socket = s > 0 ? 1.87 : 1.66;
    mount(box(.118, .214, .214), M.dark, socket, s * .573, .044);
    lens(M.black, socket, s * .573, .086, .122, .07);
    mount(box(.122, .026, .217), M.steel, socket + .098, s * .573, .063);
    lens(M.steel, 1.875, s * .078, .047, .048, .112);
    // Trumpet horn bells, above the glass and outside the central roof fairing.
    b.add(box(.29, .106, .113), M.grey, 7.395, 4.12, s * .89);
    b.add(cyl(.113, .395, 20, .033), M.dark, 7.475, 4.235, s * .89, 0, 0, -PI / 2);
    disk(7.676, 4.235, s * .89, .094, M.black);
  }
  b.add(box(.55, .167, .89), M.roofGrey, 7.42, 4.149, 0);
  b.add(box(.58, .036, .926), M.midGrey, 7.42, 4.236, 0);

  // Headstock, slatted pilot and the worn yellow rims on the leading buffers.
  // Recess the beam only at its outside corners, following the cab's plan radius.
  const sill = box(1.928, base - .813, 2.848, 1, 1, 32);
  const pos = sill.attributes.position;
  for (let i = 0; i < pos.count; ++i) {
    const d = Math.max(0, Math.abs(pos.getZ(i)) - (W - corner));
    if (pos.getX(i) > 0) pos.setX(i, pos.getX(i) - corner + Math.sqrt(corner ** 2 - d ** 2));
  }
  sill.computeVertexNormals();
  b.add(sill, M.grey, end - .964, (base + .813) / 2, 0);
  for (const s of sides) {
    // Mounting plates, hex heads and the small lifting slots beside the coupling.
    b.add(box(.042, .432, .48), M.dark, end + .006, 1.04, s * .978);
    for (const a of sides) for (const h of [.868, 1.209]) {
      b.add(cyl(.024, .028, 6), M.steel, end + .052, h, s * .978 + a * .181, 0, 0, PI / 2);
    }
    for (let i = 0; i < 3; ++i) {
      b.add(box(.014, .098, .042), M.black, end + .003, 1.163, s * (.44 + i * .081), s * .42);
    }
    b.add(box(.29, .118, .014), M.dark, end - .437, 1.049, s * 1.426);
    b.add(box(.241, .074, .019), M.midGrey, end - .437, 1.049, s * 1.432);
  }
  b.add(box(.068, .357, .66), M.dark, end + .008, .988, 0);
  b.add(box(.192, .592, 2.65), M.black, end - .18, .564, 0);
  for (let i = -7; i <= 7; ++i) b.add(box(.07, .57, .027), M.grey, end + .014, .53, i * .17);
  for (let i = 0; i < 5; ++i) b.add(box(.05, .029, 2.59), M.grey, end + .068, .28 + i * .126, 0);
  b.add(box(.11, .089, 2.52), M.midGrey, end + .04, .213, 0);
  for (const s of sides) {
    b.rod(new V3(end, .89, 1.39 * s), new V3(end + .04, .361, 1.39 * s), .055, M.midGrey);
    b.rod(new V3(end + .04, .361, 1.39 * s), new V3(end + .04, .21, 1.21 * s), .055, M.midGrey);
    if (front) {
      disk(end + .59, 1.04, s * .978, .223, M.yellow);
      disk(end + .602, 1.04, s * .978, .136, M.dark);
      for (let i = 0; i < 8; ++i) disk(end + .603, 1.04 + .109 * Math.sin(i * PI / 4),
        s * .978 + .116 * Math.cos(i * PI / 4), .035 + .012 * Math.sin(5 * i), M.dark);
    }
  }
  addBuffers(b, end, { y: 1.04, white: false });
  addCBC(b, end, { y: .96, reach: .47 });
  addHoses(b, end + .02, .92);
}

// One cab's flank, duplicated by rotating the complete cab for the other end.
function flank(b, s, glass) {
  const z = W * s;
  const side = (geo, m, x, y, inset) => b.add(geo, m, x, y, z + s * inset, 0, s > 0 ? 0 : PI);
  const outline = new THREE.Shape();
  // Sliding rectangular pane plus a swept triangular quarter-light.
  outline.moveTo(-.439, -.329);
  outline.lineTo(.66, -.329);
  outline.quadraticCurveTo(.827, -.329, .727, -.201);
  outline.lineTo(.179, .296);
  outline.quadraticCurveTo(.142, .329, .087, .329);
  outline.lineTo(-.439, .329);
  outline.quadraticCurveTo(-.515, .329, -.515, .247);
  outline.lineTo(-.515, -.247);
  outline.quadraticCurveTo(-.515, -.329, -.439, -.329);
  for (const [scale, mat, gap] of [[1.08, M.steel, .008], [1.04, M.rubber, .014], [1, glass, .02]]) {
    side(new THREE.ShapeGeometry(outline).scale(scale * s, scale, 1), mat, 8.011, 2.996, gap);
  }
  b.add(box(.042, .722, .041), M.midGrey, 8.074, 2.996, z + .032 * s);
  b.add(box(.104, .096, .052), M.dark, 7.516, 3.559, z + .024 * s);
  b.add(cyl(.032, .063, 10), M.steel, 7.516, 3.559, z + .074 * s, PI / 2);
  // Keep the painted band visible through the door frame.
  side(frameGeo(.66, 2.07, .081, .027, .025), M.dark, 7.018, 2.605, .005);
  side(frameGeo(.716, 2.126, .088, .027, .02), M.steel, 7.018, 2.605, .004);
  side(panel(.439, .735, .085), M.rubber, 7.018, 3.15, .014);
  side(panel(.388, .683, .069), glass, 7.018, 3.15, .021);
  b.add(box(.136, .037, .058), M.steel, 6.853, 2.581, z + .047 * s);
  for (const a of sides) {
    const x = 7.018 + a * .406;
    b.add(cyl(.021, 1.44, 8), M.steel, x, 2.26, z + s * .089);
    for (const h of [1.54, 2.98]) b.add(box(.039, .045, .111), M.steel, x, h, z + s * .043);
    b.add(box(.034, .858, .042), M.steel, 7.018 + a * .255, .963, s * 1.532);
  }
  b.add(box(.49, .162, .025), M.black, 7.018, 1.394, z);
  for (const h of [.554, .821, 1.088, 1.31]) b.add(box(.528, .044, .19), M.midGrey, 7.018, h, s * 1.493);
  side(frameGeo(2.266, 1.099, .029, .033, .055), M.midGrey, 5, 3.07, .004);
  side(panel(2.219, 1.06, .012), M.dark, 5, 3.07, .013);
  for (let i = -15; i <= 15; ++i) b.add(box(2.201, .011, .016), M.grey, 5, 3.07 + i * .033, z + .029 * s);
  for (let i = -22; i <= 22; ++i) {
    const post = i % 11 === 0;
    b.add(box(post ? .026 : .007, 1.034, .014), post ? M.midGrey : M.grey, 5 + i * .05, 3.07, z + .042 * s);
  }
  b.add(box(2.207, .024, .018), M.midGrey, 5, 3.07, z + .047 * s);
}

function equipment(b) {
  b.add(box(17.6, .18, 2.812), M.dark, 0, 1.226, 0);
  b.add(box(1.812, .718, 2.36), M.grey, 0, .801, 0);
  b.add(box(14.97, .054, 2.426), M.midGrey, 0, roof, 0);
  b.add(box(2.88, .315, 1.74), M.roofGrey, 0, 4.203, 0);
  for (const s of sides) {
    // Two axial fans under concentric wire guards.
    const x = s * .687;
    b.add(cyl(.603, .04, 36), M.black, x, 4.372);
    b.add(cyl(.129, .066, 20), M.steel, x, 4.392);
    for (let i = 0; i < 12; ++i) {
      const a = i * PI / 6;
      b.add(box(.442, .048, .097), M.grey, x + .339 * Math.cos(a), 4.392, .339 * Math.sin(a), .26, -a, 0);
      b.rod(new V3(x, 4.45, 0), new V3(x + .602 * Math.cos(a), 4.45, .602 * Math.sin(a)), .009, M.midGrey);
    }
    for (let i = 2; i <= 8; ++i) b.add(new THREE.TorusGeometry(.074 * i, .007, 4, 36), M.midGrey, x, 4.449, 0, PI / 2);
    b.add(box(1.61, .047, 2.01), M.roofGrey, 6.628 * s, 4.125, 0);
    for (const a of sides) {
      b.add(box(.714, .655, .612), M.dark, 1.809 * s, .825, a * .925);
      b.add(box(.638, .57, .042), M.grey, 1.809 * s, .825, a * 1.243);
      b.add(box(.112, .066, .026), M.brass, 1.809 * s, .923, a * 1.276);
      for (const pos of [1.884, 2.545, 3.541]) {
        b.add(insulatorGeo(.345, 5, .043, .088), M.insul, s * pos, 4.103, a * .685);
        b.add(cyl(.057, .048, 10), M.steel, s * pos, 4.449, a * .685);
      }
      b.add(box(2.816, .028, .032), M.copper, s * 3.25, 4.48, a * .685);
      b.rod(new V3(s * 4.645, 4.48, a * .685), new V3(s * 4.645, 4.415, a * .45), .017, M.copper);
    }
    b.add(box(3.78, .022, .03), M.copper, 0, 4.473, s * .685);
  }
}

export function buildWAP7AD(liveryId = 'tkd') {
  const lv = WAP7AD_LIVERIES[liveryId] || WAP7AD_LIVERIES.tkd;
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const { geos: [shell, cap], fx } = locoShell({ L2: nose, W2: W, y0: base, yTop: roof,
    r: .33, rc: corner, rf: .192, rake, nS: 54, nL: 10, capUV: true });
  const paintEnd = paint(lv, true);
  paintEnd.name = 'WAP-7 AD cab ends';
  const glass = M.glass.clone();
  glass.color.set(0xffffff);
  // The raked pane faces the studio softbox. Keep the blue tint visible head-on.
  glass.envMapIntensity = .29;
  glass.clearcoat = .18;
  glass.roughness = .24;
  glass.map = canvasTex(256, 128, (c, w, h) => {
    const reflection = c.createLinearGradient(0, 0, 0, h);
    for (const [t, col] of [[0, '#294858'], [.28, '#83adba'], [.36, '#9fbdc8'], [.38, '#527683'], [1, '#1b303d']]) {
      reflection.addColorStop(t, col);
    }
    c.fillStyle = reflection;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(5,18,24,.35)';
    c.fillRect(127, 0, 2, h);
  });
  glass.userData.own = true;
  const b = new Batch();
  b.add(shell, paint(lv, false));
  equipment(b);
  for (const front of [true, false]) {
    const parts = new Batch();
    parts.add(cap, paintEnd);
    cab(parts, fx, front, glass);
    for (const s of sides) flank(parts, s, M.glass);
    // Merge both ends into the same material batches, including the rotated rear cap UVs.
    const turn = new THREE.Matrix4().makeRotationY(front ? 0 : PI);
    for (const [mat, geos] of parts.map) for (const geo of geos) b.addM(geo, mat, turn);
  }
  b.build(body);
  const label = (str, x, y, h, font = FONT.sans) =>
    sideDecal(body, textDecal(str, '800 116px ' + font, '#15171a', h), x, y, W);
  label('भारतीय रेल', 0, 3.054, .865, FONT.dev);
  label(lv.number, 0, 1.746, .49);
  label('WAP 7AD', 5, 1.746, .387);
  const badge = decal(256, 256, (c) => {
    c.fillStyle = '#f1eee1';
    c.strokeStyle = '#95252a';
    c.lineWidth = 8;
    c.beginPath();
    c.arc(128, 128, 122, 0, 2 * PI);
    c.fill();
    c.stroke();
    c.fillStyle = '#942029';
    c.textAlign = 'center';
    c.font = 'bold 54px Arial';
    c.fillText('TKD', 128, 146);
    for (let i = 0; i < 2; ++i) {
      c.beginPath();
      c.moveTo(43, 93); c.lineTo(106, 52); c.lineTo(85, 77);
      c.lineTo(206, 77); c.lineTo(194, 93); c.fill();
      c.translate(256, 256); c.rotate(PI);
    }
  }, .435);
  for (const s of sides) {
    sideDecal(body, badge, s * 8.493, 2.13, W);
    label(s > 0 ? 'BLW' : 'ब.रे.का.', s * 7.018, 2.164, .244, s > 0 ? FONT.bar : FONT.dev);
  }
  const pF = makePantograph(roof, { armMat: M.yellow });
  const pR = makePantograph(roof, { armMat: M.yellow });
  pF.group.position.x = 5.2;
  pF.group.rotation.y = PI;
  pR.group.position.x = -5.2;
  pR.target = 1;
  pR.set(1);
  body.add(pF.group, pR.group);
  const bogies = sides.map(s => ({ ...bogieCoCo({ lifeguard: s }), x: s * 5.75 }));
  const vehicle = makeVehicle({ group, body, bogies, length: 20.562, mass: 123, kind: 'loco',
    pantos: [pF, pR], name: 'WAP-7 AD', cab: { x: nose + .02, y: 3.3 } });
  vehicle.decals = collectDecals(body);
  return vehicle;
}
