// WDM-3A, ALCO high short hood. +X leads, Y is measured from rail level. Sizes after the Indian Railways data sheet: 17,132 mm overall,
// 15,862 mm over the buffer beams, bogie centres 10,516 mm, axles 1,702 + 2,108 mm (the short step outside), wheels 1,092 mm.
// Shapes after photographs of 16447 of Gooty (Wikimedia Commons).
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, rng, decal, sideDecal, FONT, lerp, canvasTex, flagDraw, springGeo, extrude } from '../lib/util.js';
import { M } from '../lib/materials.js';
import { makeWheelset, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { buildALCOCab } from './alcoCab.js';

export const WDM3A_LIVERIES = {
  gooty: { name: 'Gooty red (GTY) · 16447', number: '16447', shed: 'GOOTY', zone: 'SCR', hex: true, body: '#8f1d1f', band: '#c9c4ba', bandEdge: null, cabRoof: '#a3a7a8', beam: '#8f1d1f', frame: '#393b3d', bogie: '#45423e', text: '#d9a520', note: 'Colours, white line and lozenge after a photograph of 16447 at Kachiguda (Wikimedia Commons).' },
  classic: { name: 'Blue and cream · 16556', number: '16556', body: '#194476', band: '#ffe8bb', cabRoof: '#a9aba8', beam: '#a52420', frame: '#333439', bogie: '#595552', text: '#ffcc18', note: 'Weathered blue ALCO with a cream chevron, white cab canopy and red buffer beams.' },
  orange: { name: 'Orange and cream (Shed scheme)', number: '14666', shed: 'RTM', body: '#df411f', band: '#edd4a6', bandEdge: '#b81d22', cabRoof: '#f0f1f3', beam: '#c42126', frame: '#2c3037', bogie: '#4a4e55', text: '#f6c824', note: 'Vibrant vermilion orange and cream WDM-3A livery with white cab roof heat-shield, red chevron pinstripe and charcoal underframe.' },
  blue: { name: 'Blue and cream (14056 ALCO)', number: '14056', shed: 'KYN', body: '#1c448e', band: '#f0dfc0', bandEdge: null, cabRoof: null, beam: '#c1272b', frame: '#484d54', bogie: '#5a5f66', text: '#f6c21b', note: 'Classic deep blue and cream ALCO livery (14056 reference sheet).' },
  red: { name: 'Red and cream (classic ALCO)', number: '14057', shed: 'ED', body: '#962a23', band: '#efe0b8', bandEdge: null, cabRoof: '#eceee9', beam: '#1d1f22', frame: '#363a40', bogie: '#52565c', text: '#efe0b8', note: 'Traditional maroon-red and cream WDM-3A scheme.' },
};

const DECK=1.51, HS=7.931, OUT=.585, CAB=5.33, HALF=1.02, WIDTH=1.045, TOP=3.86, ROOF=.05; // OUT: how far the ends moved out when the model got its true length
const sides=[-1,1];
const T = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(1, 1, 1));
const at = (Mx, ...a) => Mx.clone().multiply(T(...a));

/* ---------------- curved ALCO hood & cab block builder ---------------- */
// Builds a smooth cross-section with curved roof shoulders + pitched barrel crown + rounded vertical end corners
function alcoBlock(o) {
  const { x0, x1, hw, y0 = DECK, yS, yT, rSide = 0.24, pitchDrop = 0.22, cornerR = 0.14, endSlant = 0.08, endSlopeY = 3.22, hoodCap = false } = o;
  // Cross-section half-profile (right side z >= 0 from bottom up to crown z = 0): [z, y]
  const prof = [];
  const vy = (y) => (y - y0) / (yT - y0);
  // Straight lower wall
  for (let i = 0; i <= 14; i++) prof.push([hw, lerp(y0, yS, i / 14)]);
  if (o.flat) { // sheet-steel roof: a sloping plane on either side of a nearly level middle
    const f = o.flat, q = [[hw, yS], [hw - 0.012, yS + 0.028], [hw - 0.04, yS + 0.05]]; for (let i = 1; i <= 7; i++) q.push([lerp(hw - 0.04, f + 0.04, i / 7), lerp(yS + 0.05, yT - 0.045, i / 7)]);
    q.push([f, yT - 0.022], [f - 0.05, yT - 0.012]); for (let i = 1; i <= 6; i++) q.push([lerp(f - 0.05, 0, i / 6), lerp(yT - 0.012, yT, i / 6)]); prof.push(...q.slice(1));
  } else {
  // Rounded ALCO shoulder arc (tangent from vertical wall -> pitched roof shoulder)
  const yCenter = yS, zCenter = hw - rSide, shoulderAng = Math.PI * 0.36;
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * shoulderAng;
    prof.push([zCenter + rSide * Math.cos(a), yCenter + rSide * Math.sin(a)]);
  }
  // Curved pitched barrel roof crowning smoothly to [0, yT]
  const [zE, yE] = prof[prof.length - 1];
  const crownDrop = hoodCap ? pitchDrop : Math.max(0.08, yT - yE);
  for (let i = 1; i <= 10; i++) {
    const t = i / 10, z = lerp(zE, 0, t);
    const arc = Math.sin(t * PI * 0.5);
    const y = hoodCap ? lerp(yE, yT, Math.pow(arc, 0.85)) : yE + crownDrop * Math.sin(t * PI * 0.5);
    prof.push([z, y]);
  }
  }
  // Mirror to full perimeter: left (-z) bottom -> left crown -> right crown -> right (+z) bottom
  const full = [];
  for (let i = 0; i < prof.length; i++) full.push([-prof[i][0], prof[i][1]]);
  for (let i = prof.length - 2; i >= 0; i--) full.push([prof[i][0], prof[i][1]]);

  const nosePull = (y, z) => {
    const cr = cornerR > 0 ? cornerR * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, Math.abs(z) - (hw - cornerR)) / cornerR, 2)))) : 0;
    const sl = endSlant > 0 && y > endSlopeY ? ((y - endSlopeY) / Math.max(0.01, yT - endSlopeY)) * endSlant : 0;
    return cr + sl;
  };
  const xF = (y, z) => x1 - (o.roundF ? nosePull(y, z) : 0);
  const xR = (y, z) => x0 + (o.roundR ? nosePull(y, z) : 0);

  // Sample longitudinally with finer curve steps near the rounded front/rear nose ends
  const ts = [0, 0.012, 0.03, 0.06, 0.14, 0.3, 0.5, 0.7, 0.86, 0.94, 0.97, 0.988, 1];
  const nP = full.length, nL = ts.length;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nP; j++) {
    const [z, y] = full[j];
    const a = xR(y, z), b = xF(y, z);
    for (let k = 0; k < nL; k++) {
      const x = lerp(a, b, ts[k]);
      pos.push(x, y, z);
      uv.push((x - x0) / (x1 - x0), vy(y));
    }
  }
  for (let j = 0; j < nP - 1; j++) for (let k = 0; k < nL - 1; k++) {
    const i0 = j * nL + k, i1 = (j + 1) * nL + k;
    idx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
  }
  const mkGeo = (p, u, ix) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(ix); g.computeVertexNormals(); return g;
  };
  const cap = (front) => {
    const us = [];
    for (let i = 0; i <= 28; i++) us.push(-1 + (2 * i) / 28);
    const C = us.length, R = prof.length, p = [], t = [], ix = [];
    for (let r = 0; r < R; r++) {
      const [hMax, y] = prof[r];
      for (let c = 0; c < C; c++) {
        const z = us[c] * hMax;
        p.push(front ? xF(y, z) : xR(y, z), y, z);
        t.push(front ? (hw - z) / (2 * hw) : (z + hw) / (2 * hw), vy(y));
      }
    }
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) {
      const a = r * C + c, b = a + C;
      if (front) ix.push(a, a + 1, b, b, a + 1, b + 1);
      else ix.push(a, b, a + 1, b, b + 1, a + 1);
    }
    return mkGeo(p, t, ix);
  };
  return { shell: mkGeo(pos, uv, idx), front: cap(true), rear: cap(false), prof };
}


/* ---------------- textures ---------------- */
const PXM = 210;
function paintMat(wm, hm, draw, { clearcoat = 0.09, rough = 0.62 } = {}) {
  const W = Math.min(4096, Math.ceil(wm * PXM)), H = Math.min(2048, Math.ceil(hm * PXM));
  const t = canvasTex(W, H, (g) => draw(g, W, H));
  const m = new THREE.MeshPhysicalMaterial({ map: t, roughness: rough, metalness: 0.08, clearcoat, clearcoatRoughness: 0.26, side: THREE.DoubleSide });
  m.userData.own = true; return m;
}
function sideMat(x0, x1, y0, y1, draw) {
  return paintMat(x1 - x0, y1 - y0, (g, W, H) => {
    const X = (x) => ((x - x0) / (x1 - x0)) * W, Y = (y) => (1 - (y - y0) / (y1 - y0)) * H;
    draw(g, X, Y, W, H);
    grime(g, Y(y0 + 0.45), H, W);
  });
}
function endMat(hw, y0, y1, front, draw) {
  return paintMat(2 * hw, y1 - y0, (g, W, H) => {
    const Z = (z) => (front ? (hw - z) / (2 * hw) : (z + hw) / (2 * hw)) * W, Y = (y) => (1 - (y - y0) / (y1 - y0)) * H;
    draw(g, Z, Y, W, H);
    grime(g, Y(y0 + 0.45), H, W);
  });
}

function seam(g, x0, y0, x1, y1, w = 2) { g.strokeStyle = 'rgba(0,0,0,.44)'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 2, y0 + 1); g.lineTo(x1 + 2, y1 + 1); g.stroke(); }
function seamRect(g, x0, y0, x1, y1, r = 6) { g.strokeStyle = 'rgba(0,0,0,.38)'; g.lineWidth = 2; g.beginPath(); g.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), r); g.stroke(); }
function roundel(g, cx, cy, R) {
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx, cy, R, 0, PI * 2); g.fill();
  g.strokeStyle = '#c62026'; g.lineWidth = R * 0.12; g.beginPath(); g.arc(cx, cy, R * 0.93, 0, PI * 2); g.stroke();
  g.lineWidth = R * 0.05; g.beginPath(); g.arc(cx, cy, R * 0.62, 0, PI * 2); g.stroke();
  g.fillStyle = '#c62026'; g.font = `800 ${Math.round(R * 0.24)}px ${FONT.bar}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const txt = 'INDIAN RAILWAYS';
  for (let i = 0; i < txt.length; i++) { const a = -PI * 0.86 + (i / (txt.length - 1)) * PI * 0.72; g.save(); g.translate(cx + Math.cos(a - PI / 2) * R * 0.77, cy + Math.sin(a - PI / 2) * R * 0.77); g.rotate(a); g.fillText(txt[i], 0, 0); g.restore(); }
  g.lineWidth = R * 0.05; g.beginPath(); g.arc(cx, cy - R * 0.05, R * 0.3, 0, PI * 2); g.stroke();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * PI * 2; g.beginPath(); g.moveTo(cx, cy - R * 0.05); g.lineTo(cx + Math.cos(a) * R * 0.3, cy - R * 0.05 + Math.sin(a) * R * 0.3); g.stroke(); }
  g.fillRect(cx - R * 0.42, cy + R * 0.3, R * 0.84, R * 0.06); g.fillRect(cx - R * 0.34, cy + R * 0.4, R * 0.68, R * 0.05);
}

let GRILL = null, GRILL_TRANS = null;
function grillMat(transparent = false) {
  if (!transparent && GRILL) return GRILL;
  if (transparent && GRILL_TRANS) return GRILL_TRANS;
  const t = canvasTex(64, 64, (c, w, h) => {
    if (transparent) c.clearRect(0, 0, w, h);
    else { c.fillStyle = '#0c0e11'; c.fillRect(0, 0, w, h); }
    c.strokeStyle = transparent ? 'rgba(26,30,36,.9)' : '#5a626c'; c.lineWidth = 4;
    for (let i = 0; i <= w; i += 16) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); }
    c.strokeStyle = transparent ? 'rgba(18,22,26,.65)' : '#2b2f35'; c.lineWidth = 2;
    for (let i = 8; i <= w; i += 16) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({ map: t, transparent, alphaTest: transparent ? 0.15 : 0, roughness: 0.6, metalness: 0.55, side: THREE.DoubleSide });
  if (transparent) GRILL_TRANS = m; else GRILL = m;
  return m;
}
const ALU = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.28, metalness: 0.85, side: THREE.DoubleSide });
function grille(b, Mx, w, h, frameMat, { seeThrough = false, bg = null, depth = 0.042 } = {}) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 8, uv.getY(i) * h * 8);
  if (!seeThrough) b.addM(box(w, h, 0.012), bg || M.black, at(Mx, 0, 0, 0.005));
  b.addM(g, grillMat(seeThrough), at(Mx, 0, 0, depth * 0.48));
  for (const [x, y, ww, hh] of [[0, h / 2, w + 0.055, 0.04], [0, -h / 2, w + 0.055, 0.04], [w / 2, 0, 0.04, h], [-w / 2, 0, 0.04, h]]) b.addM(box(ww, hh, depth), frameMat, at(Mx, x, y, depth * 0.5));
  for (let x = -w / 2 + 0.44; x < w / 2 - 0.18; x += 0.44) b.addM(box(0.026, h, depth * 0.85), frameMat, at(Mx, x, 0, depth * 0.45));
}

function rail(b, pts, r = 0.019, rad = 0.1) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1].clone().sub(p).normalize(), c = pts[i + 1].clone().sub(p).normalize();
    const d = Math.min(rad, pts[i - 1].distanceTo(p) / 2, pts[i + 1].distanceTo(p) / 2);
    const p0 = p.clone().addScaledVector(a, d), p1 = p.clone().addScaledVector(c, d);
    for (let k = 0; k <= 4; k++) { const t = k / 4; out.push(new V3().addScaledVector(p0, (1 - t) * (1 - t)).addScaledVector(p, 2 * t * (1 - t)).addScaledVector(p1, t * t)); }
  }
  out.push(pts[pts.length - 1]);
  for (let i = 1; i < out.length; i++) b.rod(out[i - 1], out[i], r, M.yellow, 8);
  for (const p of [pts[0], pts[pts.length - 1]]) if (Math.abs(p.y - DECK) < 0.02) b.add(cyl(0.035, 0.03, 10), M.yellow, p.x, DECK + 0.015, p.z);
}
function lamp(b, Mx, r, lens, hood = true, squareBox = false, frameMat = M.dark) {
  if (squareBox) b.addM(box(0.24, 0.24, 0.1), frameMat, at(Mx, 0, 0, 0.04));
  else b.addM(cyl(r * 1.4, 0.08, 24), M.chrome, at(Mx, 0, 0, 0.04, PI / 2));
  b.addM(cyl(r * 1.12, 0.08, 24), M.black, at(Mx, 0, 0, 0.05, PI / 2));
  b.addM(cyl(r, 0.045, 24), lens, at(Mx, 0, 0, 0.08, PI / 2));
  if (hood) b.addM(new THREE.CylinderGeometry(r * 1.42, r * 1.42, 0.1, 20, 1, true, -PI / 2, PI), M.black, at(Mx, 0, 0, 0.11, PI / 2));
}
function horn(b, Mx) {
  const pr = [[0.014, 0], [0.02, 0.12], [0.034, 0.2], [0.058, 0.26], [0.09, 0.31], [0.094, 0.32]].map(([r, y]) => new THREE.Vector2(r, y));
  b.addM(new THREE.LatheGeometry(pr, 20), M.dark, at(Mx, 0, 0, 0, PI / 2));
  b.addM(box(0.075, 0.075, 0.095), M.dark, at(Mx, 0, 0, -0.03));
}


// Paint chips are seeded so the wear stays fixed on reload. Keep grime heavier
// near the sill and around the seams between removable engine panels.
function grime(g, ya, yb, w) {
  const rand=rng(w+16556), n=Math.ceil(w*yb/75);
  const grad=g.createLinearGradient(0,ya,0,yb);
  grad.addColorStop(0,'#24190d00'); grad.addColorStop(1,'#20150973');
  g.fillStyle=grad; g.fillRect(0,ya,w,yb-ya);
  for(let i=0;i<n;i++) {
    const x=rand()*w, y=rand()*yb, r=rand();
    g.fillStyle=i%2?'#e9d6bc12':'#180c0820';
    g.fillRect(x,y,r*3+.5,rand()*9+.4);
    if(r>.994 || (r>.965 && y>ya)) {
      g.fillStyle='#452410ac';g.fillRect(x,y,4,5);
      g.fillStyle='#cb925bce';g.fillRect(x+.5,y,3,2);
      g.fillStyle='#86512852';g.fillRect(x,y+4,3,rand()*17);
    }
  }
}
const dark=new THREE.MeshStandardMaterial({color:0x28292a,roughness:.72});
const patina=new THREE.MeshStandardMaterial({color:0x5f5045,roughness:.85});
const iron=new THREE.MeshStandardMaterial({color:0x595350,roughness:.67,metalness:.26});
const green=new THREE.MeshStandardMaterial({color:0x427563,roughness:.55});
const glass=new THREE.MeshPhysicalMaterial({color:0x284551,transparent:true,opacity:.79,
  metalness:.32,roughness:.17,clearcoat:.65,depthWrite:false,side:THREE.FrontSide});
const rusty=new THREE.MeshStandardMaterial({color:0x6a2f28,roughness:.8});
const amber=new THREE.MeshStandardMaterial({color:0xd9851c,roughness:.3});
const lit=new THREE.MeshBasicMaterial({color:0xffbf61});
function worn(color) {
  const m=paintMat(1.5,1.5,(g,w,h)=>{
    g.fillStyle=color;g.fillRect(0,0,w,h);grime(g,h*.86,h,w);
  });
  m.map.wrapS=m.map.wrapT=THREE.RepeatWrapping;
  return m;
}
function lettering(str,w,h,color) {
  return decal(Math.round(w/h*156),156,(c,W,H)=>{
    c.font='800 156px '+FONT.bar;
    const {width,actualBoundingBoxAscent:a=105,actualBoundingBoxDescent:d=1}=c.measureText(str);
    c.translate(W*.5,H*.5);c.scale(W*.965/width,H*.9/(a+d));
    c.fillStyle=color;c.fillText(str,-width*.5,(a-d)*.5);
  },h);
}
function endMark(body,mesh,e,x,y,z=0) {
  mesh.position.set(e*x,y,z);mesh.rotation.y=e*PI/2;body.add(mesh);
}
const stud=(b,x,y,z,r=.016)=>b.add(cyl(r,.023,6),patina,x,y,z,PI/2);
function hood(b,body,lv,paint,e) {
  const nose=e===1, x0=nose?6.28:-7.545, x1=nose?7.545:4.38;
  const geo=alcoBlock({x0,x1,hw:WIDTH,yS:3.33,yT:TOP,rSide:.135,flat:.56,roundF:nose,roundR:!nose,
    endSlant:.023,cornerR:.137,endSlopeY:3.49});
  const mat=sideMat(x0,x1,DECK,TOP,(c,X,Y,w,h)=>{
    c.fillStyle=lv.body;c.fillRect(0,0,w,h);
    const rand=rng(16556);
    for(let j=0;j<w*.34;j++){
      c.fillStyle=j%2?'#a6a5b811':'#1d141319';
      c.fillRect(rand()*w,rand()*h,rand()*17,rand()*31);
    }
    if(lv.hex) { // thin white line, broken by a lozenge with the number
      c.fillStyle=lv.band;c.fillRect(0,Y(3.09),w,Y(3.05)-Y(3.09));
      if(!nose){const L=[[-1.62,2.86],[-1.28,3.09],[.58,3.09],[.92,2.86],[.58,2.63],[-1.28,2.63]];c.fillStyle=lv.body;c.beginPath();for(const [x,y] of [[-2.2,3.2],[1.5,3.2],[1.5,2.6],[-2.2,2.6]])c.lineTo(X(x),Y(y));c.fill();
        c.strokeStyle=lv.band;c.lineWidth=11;c.lineJoin='miter';c.beginPath();for(const [x,y] of L)c.lineTo(X(x),Y(y));c.closePath();c.stroke();c.lineWidth=8;for(const e1 of [-1,1]){const m=-.35;c.beginPath();for(const [x,y] of [[e1*1.85,3.07],[e1*1.5,3.07],[e1*1.66,2.9],[e1*1.42,2.9]])c.lineTo(X(m+x),Y(y));c.stroke();}}
    } else {c.fillStyle=lv.band;c.fillRect(0,Y(2.81),w,Y(2.30)-Y(2.81));}
    if(lv.bandEdge) {
      c.fillStyle=lv.bandEdge;for(const y of [2.30,2.81])c.fillRect(0,Y(y),w,3);
    }
    seam(c,0,Y(3.22),w,Y(3.22)); seam(c,0,Y(1.59),w,Y(1.59));
    for(let x=nose?6.34:-4.4;x<x1-.3;x+=nose?.73:.56)
      seamRect(c,X(x),Y(3.18),X(x+(nose?.72:.55)),Y(1.62),3);
  });
  const end=endMat(WIDTH,DECK,TOP,nose,(c,Z,Y,w,h)=>{
    c.fillStyle=lv.body;c.fillRect(0,0,w,h);
    if(lv.hex) { c.fillStyle=lv.band;c.fillRect(0,Y(3.09),w,Y(3.05)-Y(3.09)); }
    else if(nose) {
      // The cream wings meet in a double V. The white pinstripe follows
      // the curve underneath the main stripe across both access doors.
      for(const [dy,height] of [[0,.42],[-.475,.038]]) {
        c.fillStyle=lv.band;c.beginPath();c.moveTo(0,Y(2.81+dy));
        for(let j=0;j<=100;j++){
          const t=j/50-1;
          c.lineTo(w*j/100,Y(2.81+dy-.365*Math.pow(Math.max(0,1-Math.abs(t)*1.9),1.38)));
        }
        for(let j=100;j>=0;j--){
          const t=j/50-1;
          c.lineTo(w*j/100,Y(2.81+dy-height-.365*Math.pow(Math.max(0,1-Math.abs(t)*1.9),1.38)));
        }
        c.closePath();c.fill();
      }
      c.save();c.translate(Z(.76),Y(3.18));c.scale(w*.209/360,h*.104/240);flagDraw(c,360,240);c.restore();
      roundel(c,Z(0),Y(2.694),w*.108);
    }else{c.fillStyle=lv.band;c.fillRect(0,Y(2.81),w,Y(2.30)-Y(2.81));}
    seam(c,Z(0),Y(2.435),Z(0),Y(DECK));
    for(const y of [1.59,2.327,3.239])seam(c,0,Y(y),w,Y(y),1);
  });
  b.add(geo.shell,mat);b.add(nose?geo.front:geo.rear,end);b.add(nose?geo.rear:geo.front,paint);
  const face=(y,z=0,offset=0)=>T(e*(6.96+OUT+offset),y,z,0,e*PI/2);
  b.addM(box(.616,.353,.13),dark,face(3.535,0,.023));
  for(const s of sides) {
    lamp(b,face(3.544,s*.141,.073),.108,nose?M.lens:M.grey,false);
    for(const y of [1.625,1.89,2.268,2.863,3.26,3.40])b.addM(cyl(.016,.025,6),iron,at(face(y,s*.84),0,0,.009,PI/2));
    const x=nose?6.8:-6.8;
    b.rod(new V3(x,3.228,s*1.092),new V3(e*(6.86+OUT),3.228,s*1.092),.018,dark);
    rail(b,[new V3(e*(6.625+OUT),3.23,s*1.093),new V3(e*(7.003+OUT),3.23,s*1.093),
      new V3(e*(7.003+OUT),3.23,s*(nose?.424:.20))],.015,.14);
    for(const z of [.45,.835])b.addM(box(.06,.049,.081),dark,face(3.23,s*z,.022));
    const side=(x,y,d=.009)=>T(x,y,s*(WIDTH+d),0,s>0?0:PI);
    if(nose){
      for(const xx of [6.6,7.02])grille(b,side(xx,1.991),.324,.532,dark);
      for(const y of [1.663,2.163,2.92,3.36])for(const xx of [6.4,6.86,7.32])stud(b,xx,y,s*1.05);
      b.add(box(.222,.025,.044),iron,7.075,2.18,s*1.06);
      grille(b,side(6.93,3.1),1.0,.34,dark); // air for the braking resistors under the roof
      horn(b,T(CAB+.05,4.07,s*.42,0,PI/2)); horn(b,T(CAB-.2,4.07,s*.42,0,-PI/2)); b.add(box(.12,.2,.1),dark,CAB-.07,3.96,s*.42);
    }else{
      // Full-height radiator bank, smaller pairs of louvred engine intakes.
      grille(b,side(-5.95,2.44),2.98,1.6,dark);
      for(const y of [1.95,2.44,2.93])b.add(box(3.03,.034,.037),iron,-5.95,y,s*1.096);
      for(let j=0;j<=22;j++)b.add(box(.013,1.6,.03),iron,-7.38+j*.13,2.44,s*1.081);
      for(const [x,w,low] of [[-3.7,.84,[-.36,.18]],[2.95,1.5,[.3]]]) {
        grille(b,side(x,3.05),w,.42,dark);
        for(const d of low)grille(b,side(x+d,2.47),.42,.44,iron);
        b.add(box(w+.1,.028,.1),paint,x,3.29,s*1.08);
        for(const d of [-.4,.4]) for(const y of [1.778,2.08])
          b.add(box(.086,.042,.068),iron,x+d,y,s*1.077);
      }
      b.rod(new V3(-7.4,3.27,s*1.11),new V3(4.3,3.27,s*1.11),.013,M.yellow,7); for(let j=0;j<8;j++)b.add(box(.03,.03,.07),dark,-7.2+j*1.6,3.27,s*1.08);
      for(let j=0;j<=13;j++){
        const x=-4.36+j*.62;
        for(const y of [1.702,2.197,2.979])stud(b,x,y,s*1.052);
        for(const y of Math.abs(x+.3)>2.4?[1.78]:[1.78,2.95]){
          b.add(cyl(.021,.099,7),iron,x+.027,y,s*1.071);
          b.add(box(.095,.03,.049),dark,x+.065,y,s*1.064);
        }
      }
    }
  }
  if(nose){
    b.addM(cyl(.092,.145,20),dark,at(face(3.48,.5,.047),0,0,0,PI/2));
    b.addM(cyl(.07,.02,18),amber,at(face(3.48,.5,.124),0,0,0,PI/2));
    fan(b,6.93,TOP,.6); // over the braking resistors
  }else{
    if(lv.hex)sideDecal(body,lettering(lv.number,1.25,.3,lv.band),-.35,2.86,WIDTH+.006);
    else sideDecal(body,lettering('INDIAN RAILWAYS',3.97,.407,lv.body),-.348,2.549,WIDTH+.006);
    grille(b,face(2.417),.9,1.4,dark);
    for(let i=0;i<26;i++)b.addM(box(.9,.021,.042),iron,face(1.74+i*.054,0,.061));
    b.addM(box(.035,1.4,.046),paint,face(2.416,0,.08));
  }
}

// Fan let into the roof: deep black ring, blades, wire guard.
function fan(b,x,y,r) {
  b.add(cyl(r+.05,.09,52),dark,x,y+.02,0);b.add(cyl(r,.012,48),M.black,x,y+.07,0);
  for(let i=0;i<12;i++){
    const m=T(x,y+.09,0,0,i*PI/6);
    b.addM(box(r*.72,.012,.15),iron,at(m,r*.56,0,0,.2));b.addM(box(r+.03,.018,.014),dark,at(m,(r+.03)/2,.05,0));
  }
  for(let i=1;i<=6;i++)b.add(new THREE.TorusGeometry(r*i/6,i===6?.018:.006,5,48),i===6?dark:iron,x,y+.14,0,PI/2);
  b.add(cyl(r*.24,.06,22),dark,x,y+.13,0);
}
function roof(b,paint) {
  // Radiator fan over the far end, silencer outlet behind it, lift-off covers of the engine with their handles, lifting eyes.
  b.add(box(2.7,.05,1.12),paint,-5.95,TOP+.012,0); fan(b,-5.95,TOP+.02,.72);
  b.add(box(1.0,.09,.9),dark,-3.35,TOP+.03,0);b.add(box(.62,.17,.5),iron,-3.35,TOP+.13,0);b.add(box(.52,.03,.4),M.black,-3.35,TOP+.215,0);
  for(let i=0;i<6;i++){
    const x=-2.3+i*1.06; b.add(box(1.0,.035,1.06),paint,x,TOP+.008,0);
    for(const s of sides){b.add(tubeHandle(),iron,x,TOP+.025,s*.36);for(const d of [-.45,.45])b.add(cyl(.016,.02,6),patina,x+d,TOP+.032,s*.47);}
  }
  for(const x of [-7.2,-4.4,-1.77,.88,3.5])for(const s of sides){b.add(box(.05,.1,.03),iron,x,TOP-.02,s*.62);b.add(new THREE.TorusGeometry(.032,.01,6,14),iron,x,TOP+.05,s*.62);}
}
let handle;
function tubeHandle() { return handle ||= new THREE.TorusGeometry(.06,.009,5,12,PI); }

// Cast bogie of ALCO: three axles, the outer pair closer together; deep frame drooping between the axle boxes, twin coil springs in the
// hollows, brake cylinders along the top, sand boxes at both ends. e: +1 under the short hood, -1 at the radiator end.
function trimount(e,cast) {
  const group=new THREE.Group(), b=new Batch(), R=.546, axles=[1.905,.203,-1.905].map(x=>x*e);
  const box3=new THREE.MeshStandardMaterial({color:0x8a857c,roughness:.7,metalness:.2});
  // outline of the frame: over every axle box it rises to an arch, between the boxes it hangs down
  const X=axles.slice().sort((p,q)=>p-q), top=[[X[0]-.62,.78],[X[0]-.52,1.0],[X[0]-.2,1.09],[X[0]+.3,1.08]], low=[];
  for(let k=0;k<2;k++){const m=(X[k]+X[k+1])/2;top.push([m-.3,.98],[m+.3,.98],[X[k+1]-.3,1.08]);}
  top.push([X[2]+.2,1.09],[X[2]+.52,1.0],[X[2]+.62,.78]);
  low.push([X[2]+.62,.6],[X[2]+.34,.62],[X[2]+.27,.82],[X[2]-.27,.82]);
  for(let k=1;k>=0;k--){const p=X[k],q=X[k+1];low.push([q-.36,.62],[q-.52,.4],[q-.66,.33],[p+.66,.33],[p+.52,.4],[p+.36,.62],[p+.27,.82]);if(k)low.push([p-.27,.82]);}
  low.push([X[0]-.27,.82],[X[0]-.34,.62],[X[0]-.62,.6]);
  const inner=[]; // windows in which the springs stand
  const shape=new THREE.Shape([...top,...low].map(([x,y])=>new THREE.Vector2(x,y)));
  for(let k=0;k<2;k++){const p=X[k]+.5,q=X[k+1]-.5;shape.holes.push(new THREE.Path([[p,.72],[p+.12,.5],[q-.12,.5],[q,.72],[q-.06,.85],[p+.06,.85]].map(([x,y])=>new THREE.Vector2(x,y))));inner.push([(p+q)/2,q-p]);}
  const side=new THREE.ExtrudeGeometry(shape,{depth:.15,bevelEnabled:true,bevelThickness:.018,bevelSize:.016,bevelSegments:2});
  for(const s of sides) {
    const z=s*1.2;
    b.add(side,cast,0,0,z-.075);
    for(const ax of axles) {
      b.add(box(.36,.42,.28),dark,ax,.6,z);b.add(box(.3,.32,.06),box3,ax,.57,s*1.36);
      for(const [r,ofs,mat] of [[.125,.2,box3],[.09,.225,iron]])b.add(cyl(r,.05,18),mat,ax,R,z+s*ofs,PI/2);
      for(let j=0;j<4;j++)stud(b,ax+(j%2?.12:-.12),.57+(j<2?.13:-.13),s*1.395,.018);
      b.add(box(.2,.05,.03),ALU,ax,.8,s*1.35); // name plate of the bearing
      for(const d of sides)b.add(box(.05,.5,.24),cast,ax+d*.215,.62,z);
      b.add(box(.24,.07,.24),cast,ax,1.1,z);
      for(const d of sides)b.add(box(.07,.3,.13),M.rubber,ax+d*.6,.54,s*.93);
    }
    for(const [x,w] of inner){
      for(const d of sides){b.add(springGeo(.11,.33,4.2,.024),iron,x+d*Math.min(.19,w/4),.52,z);b.add(cyl(.085,.33,10),M.black,x+d*Math.min(.19,w/4),.68,z);}
      b.add(box(w*.95,.05,.24),dark,x,.87,z);b.add(box(w*.8,.05,.24),dark,x,.5,z);b.add(cyl(.267,1.0,12),iron,x,.62,0,PI/2);
    }
    for(const d of sides){ // brake cylinder with its rod, sand box with the pipe to the rail
      const x=d*1.62;b.add(cyl(.105,.36,16),box3,x+d*.42,1.14,s*1.33,0,0,PI/2);b.add(cyl(.12,.04,16),cast,x+d*.24,1.14,s*1.33,0,0,PI/2);b.add(cyl(.03,.5,8),ALU,x-d*.04,1.14,s*1.33,0,0,PI/2);b.add(box(.08,.22,.1),dark,x-d*.3,1.1,s*1.33);
      b.add(box(.24,.4,.3),d===e?cast:rusty,d*2.68,.82,s*1.28);b.add(box(.27,.05,.33),dark,d*2.68,1.04,s*1.28);b.add(cyl(.022,.42,7),M.rubber,d*2.6,.44,s*1.05,.3,0,d*.25);
    }
    b.rod(new V3(-2.2,1.2,s*1.3),new V3(2.2,1.2,s*1.3),.018,dark);b.add(box(4.5,.16,.16),iron,0,1.02,s*.92);
  }
  for(const x of [(X[0]+X[1])/2,(X[1]+X[2])/2])b.add(box(.34,.24,2.1),cast,x,.98,0);
  b.add(cyl(.42,.16,22),dark,0,1.17,0);
  b.build(group);
  const wheelsets=axles.map(ax=>{const obj=makeWheelset(R,{gearCase:true});obj.position.x=ax;group.add(obj);return {obj,R};});
  return {group,x:e*5.258,wheelsets,R};
}

function chassis(b,body,lv) {
  const frame=worn(lv.frame), red=worn(lv.beam), tank=worn('#46433f');
  b.add(box(15.8,.2,2.32),frame,0,1.38,0);
  b.add(box(14.6,.23,2.94),frame,0,1.395,0);
  for(const s of sides)b.add(extrude([[2.2,1.3],[6.35,1.3],[6.15,1.16],[2.4,1.16]],.05,0),frame,0,0,s*1.44-.025); // deeper girder below the cab
  b.add(box(14.5,.104,2.04),dark,0,1.25,0);
  // Rounded transverse section, end plates, straps and filler caps.
  b.add(cyl(.461,3.684,32),tank,0,.694,0,0,0,PI/2,1,1,2.568);
  for(const x of [-1.733,-.687,.687,1.733])
    b.add(cyl(.475,.049,30),dark,x,.696,0,0,0,PI/2,1,1,2.562);
  for(const s of sides) {
    b.add(box(14.6,.026,.038),iron,0,1.503,s*1.46);
    b.add(cyl(.03,4.6,8),iron,.2,1.24,s*1.36,0,0,PI/2);b.add(cyl(.02,4.2,8),dark,-.1,1.17,s*1.38,0,0,PI/2);
    for(let i=0;i<20;i++)stud(b,-6.9+i*.726,1.411,s*1.474,.016);
    for(const d of sides) {
      b.add(box(.427,.737,.786),dark,d*2.2,.831,s*.803);
      for(const y of [.592,.821,1.061])b.add(box(.309,.029,.046),iron,d*2.2,y,s*1.204);
      b.rod(new V3(d*2.223,.763,s*1.23),new V3(d*2.38,1.297,s*1.237),.024,iron);
      b.add(cyl(.116,1.597,16),frame,d*.845,1.158,s*.979,0,0,PI/2);
      b.add(cyl(.065,.241,12),iron,d*.667,1.085,s*1.162,PI/2);
      b.add(cyl(.081,.043,12),dark,d*.667,1.085,s*1.296,PI/2);
    }
  }
  for(const e of sides){
    const E=(x,y,z,rx=0)=>T(e*x,y,e*z,rx,e>0?0:PI);
    b.addM(box(.202,.9,2.818),red,E(HS-.101,1.05,0));
    b.addM(box(.39,.091,2.988),frame,E(HS-.163,1.467,0));
    b.addM(box(.168,.237,2.772),dark,E(HS-.095,.508,0));
    // The pilots have slotted steel bars across the centre and striped wings.
    for(let i=-7;i<=7;i++)b.addM(box(.047,.31,.027),iron,E(HS+.017,.406,i*.162));
    for(const y of [.229,.34,.469,.591])b.addM(box(.042,.031,2.535),y<.3?M.yellow:dark,E(HS+.056,y,0));
    for(const s of sides) {
      b.addM(box(.113,.237,.521),dark,E(HS,.337,s*1.036));
      for(let i=0;i<3;i++)b.addM(box(.033,.26,.079),M.yellow,E(HS+.07,.335,s*(.867+i*.166),-s*.507));
      for(const z of [.388,.731,1.261])for(const y of [.667,1.149])
        b.addM(cyl(.021,.031,6),patina,at(E(HS+.012,y,s*z),0,0,0,0,0,PI/2));
      if(e<0) lamp(b,T(-HS,1.285,s*.849,0,-PI/2),.076,M.lensRed,false);
      for(const x of [6.717+OUT,7.218+OUT])b.addM(box(.044,1.24,.336),dark,E(x,.835,s*1.323));
      for(let i=0;i<4;i++){
        const y=.313+i*.311;
        b.addM(box(.504,.041,.353),frame,E(6.964+OUT,y,s*1.31));
        b.addM(box(.504,.029,.031),M.yellow,E(6.964+OUT,y,s*1.493));
      }
      const z=s*1.482;
      rail(b,[new V3(e*(7.238+OUT),.375,z),new V3(e*(7.238+OUT),2.513,z),
        new V3(e*(6.726+OUT),2.513,z),new V3(e*(6.726+OUT),DECK,z)],.02,.068);
      rail(b,[new V3(e*(7.238+OUT),2.513,z),new V3(e*(7.238+OUT),2.513,s*1.165),
        new V3(e*(7.238+OUT),DECK,s*1.165)],.019,.056);
      if(e>0)rail(b,[new V3(6.728+OUT,DECK,z),new V3(6.728+OUT,2.513,z),
        new V3(6.46,2.513,z),new V3(6.46,DECK,z)],.016,.083);
    }
    for(const s of sides){
      b.addM(cyl(.178,.014,24),iron,at(E(HS+.572,1.09,s*.978),0,0,0,0,0,PI/2));
      b.addM(cyl(.089,.018,18),frame,at(E(HS+.576,1.09,s*.978),0,0,0,0,0,PI/2));
      b.addM(box(.102,.238,.059),iron,E(HS+.473,1.06,s*.189));
    }
    const coupling=new Batch();
    addBuffers(coupling,HS-.021,{y:1.09,white:false});
    addCBC(coupling,HS,{y:1.06,reach:.315});addHoses(coupling,HS,.938);
    coupling.build(body).forEach(mesh=>{mesh.rotation.y=e>0?0:PI;});
    if(e>0){
      endMark(body,lettering('WDM3A',.62,.135,lv.text),e,HS+.009,1.365,.85);
      endMark(body,lettering(lv.number,.55,.135,lv.text),e,HS+.009,1.365,-.85);
    }else endMark(body,lettering(lv.number,.55,.135,lv.text),e,HS+.009,1.365);
  }
}

function cab(b,body,lv,paint) {
  const roofMat=lv.cabRoof?worn(lv.cabRoof):paint;
  const cap=alcoBlock({x0:CAB-HALF-.03,x1:CAB+HALF+.06,hw:1.553,y0:3.318,yS:3.36,yT:TOP+.03,rSide:.119,flat:.6});
  b.add(cap.shell,roofMat);b.add(cap.front,paint);b.add(cap.rear,paint);
  b.add(box(2.02,.128,2.979),dark,CAB,DECK,0);
  b.add(box(1.97,.061,2.943),green,CAB,3.342,0);
    for(const s of sides){
    const z=s*1.493, y=2.906;
    b.add(box(2.04,.977,.075),paint,CAB,1.999,z);
    b.add(box(2.03,.88,.042),green,CAB,2.016,s*1.439);
    for(const dx of [-.92,.92])b.add(box(.2,.945,.081),paint,CAB+dx,y,z);
    b.add(box(2.06,.069,.168),paint,CAB,3.343,z);
    b.add(box(2.12,.039,.101),iron,CAB,3.384,s*1.542);
    b.add(box(2.06,.071,.108),paint,CAB,2.469,z);
    // Three sliding panes in a recessed steel frame.
    const side=(d=0)=>T(CAB,y,s*(1.496+d),0,s>0?0:PI);
    b.addM(panel(1.6,.811,.043),glass,side());
    b.addM(frameGeo(1.64,.865,.059,.049,.05),dark,side(.022));
    b.addM(frameGeo(1.6,.825,.045,.023,.029),ALU,side(.052));
    for(const dx of [-.02,.4]) {
      b.add(box(.051,.802,.052),dark,CAB+dx,y,z);
      b.add(box(.029,.793,.058),ALU,CAB+dx,y,s*1.532);
    }
    for(const dx of [-.94,.94])for(const yy of [1.634,1.93,2.335,2.541,3.226])
      stud(b,CAB+dx,yy,s*1.541);
    const x=CAB+s*.985;
    b.add(box(.071,.966,2.977),paint,x,1.992,0);
    b.add(box(.087,.917,.169),green,x,2.892,0);
    for(const d of sides) {
      const end=T(x,2.901,d*.759,0,s*PI/2);
      b.addM(frameGeo(1.391,.942,.107,.075,.063),green,end);
      b.addM(frameGeo(1.31,.853,.095,.043,.031),M.rubber,at(end,0,0,.022));
      b.addM(panel(1.294,.82,.091),glass,at(end,0,0,.023));
      b.add(box(.081,.913,.095),paint,x,2.889,d*1.439);
      if(s>0){
        const p=(y,u)=>new V3(CAB+HALF+.03,y,d*u);
        b.rod(p(2.505,1.116),p(2.715,1.278),.01,dark,6);
        b.rod(p(2.572,1.303),p(3.154,1.204),.013,M.rubber,6);
      }
      b.add(box(.086,.052,1.45),dark,x,2.485,d*.739);
      b.add(box(.093,.047,1.457),paint,x,3.314,d*.751);
    }
    // Rear wall ends the driver's sightline at the engine compartment.
    if(s<0)b.add(box(.072,.874,2.116),green,x,2.9,0);
    b.add(box(.397,.114,.444),M.rubber,CAB-.506,2.026,s*.755);
    b.add(box(.104,.749,.426),dark,CAB-.68,2.36,s*.755);
    b.add(cyl(.063,.499,12),iron,CAB-.506,1.773,s*.755);
  }
  sideDecal(body,lettering(lv.number,.978,.312,lv.text),CAB,2.197,1.534);
  if(lv.hex){sideDecal(body,lettering(lv.zone,.36,.13,lv.text),CAB-.5,1.9,1.534);sideDecal(body,lettering(lv.shed,.52,.13,lv.text),CAB+.45,1.9,1.534);}
  else sideDecal(body,lettering('WDM3A',.782,.19,lv.text),CAB,1.909,1.534);
  return desk(b,body);
}

function desk(b,body) {
  b.add(box(.309,.784,2.806),green,5.862,1.941,0);
  b.add(box(.495,.044,2.778),green,5.785,2.304,0);
  b.add(box(.12,.252,2.802),green,5.963,2.461,0);
  b.add(box(.043,.289,1.054),dark,5.883,2.45,-.539);
  const dial=decal(1312,338,(c,w,h)=>{
    c.fillStyle='#1e2525';c.fillRect(0,0,w,h);
    c.strokeStyle='#50544f';c.lineWidth=3;c.strokeRect(6,6,w-12,h-12);
    for(const x of [22,329,657,984,1290])for(const y of [23,h-23]){
      c.fillStyle='#aa9a7a';c.beginPath();c.arc(x,y,6,0,2*PI);c.fill();
      c.fillStyle='#31332f';c.fillRect(x-4,y-1,8,2);
    }
    // Ammeter selector and the small indicator lamps between the dials.
    for(const x of [324,655,982]){
      for(let j=0;j<3;j++){
        c.fillStyle='#747467';c.beginPath();c.arc(x,84+j*36,13,0,PI*2);c.fill();
        c.fillStyle=['#d19231','#294e48','#792f1e'][j];c.beginPath();c.arc(x,84+j*36,10,0,PI*2);c.fill();
      }
      c.fillStyle='#090c0f';c.beginPath();c.arc(x,235,23,0,PI*2);c.fill();
      c.fillStyle='#5d6264';c.fillRect(x-6,212,12,46);
    }
    for(let i=0;i<8;i++){
      c.save();c.translate(164+328*(i%4),i<4?92:253);
      c.fillStyle='#96927d';c.beginPath();c.arc(0,0,79,0,2*PI);c.fill();
      c.fillStyle=i<4?'#edead3':'#232724';c.beginPath();c.arc(0,0,70,0,2*PI);c.fill();
      for(let j=0;j<=24;j++){
        c.save();c.rotate((j/24-.5)*1.48*PI);
        c.fillStyle=j>21?'#d43b20':i<4?'#252222':'#f9dfa8';
        c.fillRect(-2,-66,4,j%4?6:13);c.restore();
      }
      c.fillStyle=i<4?'#1a201c':'#f6e8c2';c.font='bold 17px '+FONT.sans;c.textAlign='center';
      c.fillText(['MR','km/h','POWER','BRAKE','BP','OIL','TEMP','VOLTS'][i],0,37);
      if(i===1)for(let j=0;j<=6;j++){
        const angle=(j/6-.5)*1.48*PI;
        c.fillText(String(j*20),43*Math.sin(angle),-43*Math.cos(angle)+6);
      }
      if(i===0||i>3){
        c.rotate([.71,0,0,0,-.38,.11,-.16,.65][i]);
        c.fillStyle=i?'#ffb64f':'#c42e14';c.fillRect(-3,-53,6,64);
      }
      c.fillStyle='#a78752';c.beginPath();c.arc(0,0,7,0,2*PI);c.fill();c.restore();
    }
  },.27,{emissive:true});
  endMark(body,dial,-1,-5.856,2.45,-.539);
  const needles=['speed','power','brake'].map((label,i)=>{
    const needle=new THREE.Mesh(box(.005,.051,.005).translate(0,.018,0),M.stripe);
    needle.name=label+'Needle';needle.userData.keep=true;
    needle.position.set(5.849,2.512,-.539+(i-.5)*328*.27/338);
    needle.rotation.x=-.74*PI;body.add(needle);return needle;
  });
  for(let i=0;i<9;i++){
    const z=.383+i*.088;
    b.add(box(.028,.167,.075),dark,5.876,2.465,z);
    b.add(box(.045,.059,.042),i%3?iron:M.stripe,5.848,2.465,z);
  }
  for(const s of sides) {
    for(let j=0;j<4;j++)b.add(cyl(.017,.016,10),j===0?lit:ALU,5.655,2.342,s*(.602+j*.081));
    b.add(box(.184,.027,.234),dark,5.685,2.332,s*1.073);
    b.add(cyl(.016,.145,9),ALU,5.682,2.404,s*1.073);
    b.add(cyl(.031,.085,12),M.rubber,5.682,2.512,s*1.073);
  }
  return ph=>{
    const values=[Math.abs(ph.v)*3.6/120,ph.notch/8,ph.brakeApplied];
    needles.forEach((m,i)=>m.rotation.x=(Math.min(1,Math.max(0,values[i]))-.5)*PI*1.48);
  };
}

export function buildWDM3A(liveryId='classic') {
  const lv=WDM3A_LIVERIES[liveryId] || WDM3A_LIVERIES.classic;
  const group=new THREE.Group(), body=new THREE.Group(), short=new THREE.Group();
  group.add(body); body.add(short);
  // Keep the high hood separate for the unobstructed driver's cutaway.
  short.userData.keep=true;
  const paint=worn(lv.body), cast=worn(lv.bogie);
  const b=new Batch();
  hood(b,body,lv,paint,1);b.build(short);
  hood(b,body,lv,paint,-1);
  roof(b,paint);
  chassis(b,body,lv);
  const updateInstruments=cab(b,body,lv,paint);
  b.build(body);
  const v=makeVehicle({group,body,bogies:[trimount(1,cast),trimount(-1,cast)],
    length:17.132,mass:112.8,kind:'loco',name:'WDM-3A',cab:{x:5.04,y:2.94,z:-1.07,pitch:-.27,yaw:-.29,fov:66,hood:short},height:4.185});
  v.cabKit=()=>{const c=buildALCOCab({number:lv.number});c.root.position.x=.84;return c;}; // interior, built for the train the player drives
  v.decals=collectDecals(body);
  v.headlight=new V3(7.75,3.544,0);
  v.exhaust=new V3(-3.35,4.1,0);
  v.updateInstruments=updateInstruments;
  return v;
}
