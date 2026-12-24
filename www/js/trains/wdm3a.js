// WDM-3A, ALCO high short hood. +X leads, Y is measured from rail level.
import { THREE, V3, PI, Batch, box, cyl, panel, frameGeo, rng, decal, sideDecal, FONT, lerp, canvasTex, flagDraw, springGeo, extrude } from '../lib/util.js';
import { M } from '../lib/materials.js';
import { makeWheelset, addBuffers, addCBC, addHoses } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { buildALCOCab } from './alcoCab.js';

export const WDM3A_LIVERIES = {
  classic: { name: 'Blue and cream · 16556', number: '16556', body: '#194476', band: '#ffe8bb', cabRoof: '#dfd7c9', beam: '#a52420', frame: '#333439', bogie: '#595552', text: '#ffcc18', note: 'Weathered blue ALCO with a cream chevron, white cab canopy and red buffer beams.' },
  orange: { name: 'Orange and cream (Shed scheme)', number: '14666', shed: 'RTM', body: '#df411f', band: '#edd4a6', bandEdge: '#b81d22', cabRoof: '#f0f1f3', beam: '#c42126', frame: '#2c3037', bogie: '#4a4e55', text: '#f6c824', note: 'Vibrant vermilion orange and cream WDM-3A livery with white cab roof heat-shield, red chevron pinstripe and charcoal underframe.' },
  blue: { name: 'Blue and cream (14056 ALCO)', number: '14056', shed: 'KYN', body: '#1c448e', band: '#f0dfc0', bandEdge: null, cabRoof: null, beam: '#c1272b', frame: '#484d54', bogie: '#5a5f66', text: '#f6c21b', note: 'Classic deep blue and cream ALCO livery (14056 reference sheet).' },
  red: { name: 'Red and cream (classic ALCO)', number: '14057', shed: 'ED', body: '#962a23', band: '#efe0b8', bandEdge: null, cabRoof: '#eceee9', beam: '#1d1f22', frame: '#363a40', bogie: '#52565c', text: '#efe0b8', note: 'Traditional maroon-red and cream WDM-3A scheme.' },
};

const DECK=1.51, HS=7.346, CAB=4.49, WIDTH=1.045, TOP=3.81;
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
    if(r>.972 || (r>.90 && y>ya)) {
      g.fillStyle='#452410ac';g.fillRect(x,y,4,5);
      g.fillStyle='#cb925bce';g.fillRect(x+.5,y,3,2);
      g.fillStyle='#86512852';g.fillRect(x,y+4,3,rand()*17);
    }
  }
}
const dark=new THREE.MeshStandardMaterial({color:0x28292a,roughness:.72});
const patina=new THREE.MeshStandardMaterial({color:0x997657,roughness:.81});
const iron=new THREE.MeshStandardMaterial({color:0x595350,roughness:.67,metalness:.26});
const green=new THREE.MeshStandardMaterial({color:0x427563,roughness:.55});
const glass=new THREE.MeshPhysicalMaterial({color:0x284551,transparent:true,opacity:.79,
  metalness:.32,roughness:.17,clearcoat:.65,depthWrite:false,side:THREE.FrontSide});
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
  const nose=e===1, x0=nose?5.235:-6.96, x1=nose?6.96:3.74;
  const geo=alcoBlock({x0,x1,hw:WIDTH,yS:3.435,yT:TOP,rSide:.135,roundF:nose,roundR:!nose,
    endSlant:.023,cornerR:.137,endSlopeY:3.49});
  const mat=sideMat(x0,x1,DECK,TOP,(c,X,Y,w,h)=>{
    c.fillStyle=lv.body;c.fillRect(0,0,w,h);
    const rand=rng(16556);
    for(let j=0;j<w*.34;j++){
      c.fillStyle=j%2?'#a6a5b811':'#1d141319';
      c.fillRect(rand()*w,rand()*h,rand()*17,rand()*31);
    }
    c.fillStyle=lv.band;c.fillRect(0,Y(2.81),w,Y(2.30)-Y(2.81));
    if(lv.bandEdge) {
      c.fillStyle=lv.bandEdge;for(const y of [2.30,2.81])c.fillRect(0,Y(y),w,3);
    }
    seam(c,0,Y(3.22),w,Y(3.22)); seam(c,0,Y(1.59),w,Y(1.59));
    for(let x=nose?5.3:-4.19;x<x1-.3;x+=nose?.73:.56)
      seamRect(c,X(x),Y(3.18),X(x+(nose?.72:.55)),Y(1.62),3);
  });
  const end=endMat(WIDTH,DECK,TOP,nose,(c,Z,Y,w,h)=>{
    c.fillStyle=lv.body;c.fillRect(0,0,w,h);
    if(nose) {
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
  const face=(y,z=0,offset=0)=>T(e*(6.96+offset),y,z,0,e*PI/2);
  b.addM(box(.616,.353,.13),dark,face(3.535,0,.023));
  for(const s of sides) {
    lamp(b,face(3.544,s*.141,.073),.108,nose?M.lens:M.grey,false);
    for(const y of [1.625,1.89,2.268,2.863,3.26,3.40])b.addM(cyl(.016,.025,6),iron,at(face(y,s*.84),0,0,.009,PI/2));
    const x=nose?6.215:-6.215;
    b.rod(new V3(x,3.228,s*1.092),new V3(e*6.86,3.228,s*1.092),.018,dark);
    rail(b,[new V3(e*6.625,3.23,s*1.093),new V3(e*7.003,3.23,s*1.093),
      new V3(e*7.003,3.23,s*(nose?.424:.20))],.015,.14);
    for(const z of [.45,.835])b.addM(box(.06,.049,.081),dark,face(3.23,s*z,.022));
    const side=(x,y,d=.009)=>T(x,y,s*(WIDTH+d),0,s>0?0:PI);
    if(nose){
      for(const xx of [5.55,5.97])grille(b,side(xx,1.991),.324,.532,dark);
      for(const y of [1.663,2.163,2.92,3.36])for(const xx of [5.33,6.28,6.734])stud(b,xx,y,s*1.05);
      b.add(box(.222,.025,.044),iron,6.49,2.18,s*1.06);
      horn(b,T(6.48,4.047,s*.116,0,PI/2));
      b.add(box(.097,.287,.061),dark,6.501,3.905,s*.116);
    }else{
      // Full-height radiator bank, smaller pairs of louvred engine intakes.
      grille(b,side(-5.506,2.455),2.482,1.52,dark);
      b.add(box(2.535,.044,.037),iron,-5.506,2.45,s*1.096);
      for(let j=0;j<12;j++)b.add(box(.013,1.52,.03),iron,-6.688+j*.216,2.463,s*1.081);
      for(const x of [-3.492,2.91]) {
        grille(b,side(x,3.157),1.032,.485,dark);
        for(const d of [-.274,.274])grille(b,side(x+d,2.54),.399,.425,iron);
        b.add(box(1.156,.028,.141),paint,x,3.437,s*1.094);
        for(const d of [-.49,.49]) for(const y of [1.778,2.08])
          b.add(box(.086,.042,.068),iron,x+d,y,s*1.077);
      }
      b.add(box(7.953,.034,.045),dark,-.215,3.206,s*1.065);
      for(let j=0;j<=13;j++){
        const x=-4.19+j*.56;
        for(const y of [1.702,2.197,2.979,3.33])stud(b,x,y,s*1.052);
        for(const y of Math.abs(x+.3)>2.53?[1.78]:[1.78,3.089]){
          b.add(cyl(.021,.099,7),iron,x+.027,y,s*1.071);
          b.add(box(.095,.03,.049),dark,x+.065,y,s*1.064);
        }
      }
    }
  }
  if(nose){
    b.addM(cyl(.092,.145,20),dark,at(face(3.516,.575,.047),0,0,0,PI/2));
    b.addM(cyl(.064,.015,18),M.black,at(face(3.516,.575,.124),0,0,0,PI/2));
    b.add(cyl(.373,.045,32),paint,5.932,3.814,0);
    b.add(box(.145,.059,.338),iron,6.504,3.993,0);
    for(const s of sides)b.add(cyl(.081,.01,24),M.black,6.797,4.047,s*.116,0,0,PI/2);
  }else{
    sideDecal(body,lettering('INDIAN RAILWAYS',3.97,.407,lv.body),-.348,2.549,WIDTH+.006);
    grille(b,face(2.417),.681,1.497,dark);
    for(let i=0;i<26;i++)b.addM(box(.689,.021,.042),iron,face(1.714+i*.055,0,.061));
    b.addM(box(.035,1.495,.046),paint,face(2.416,0,.08));
  }
}

function roof(b,paint) {
  // Raised spine, engine inspection panels, oil cooler and turbo outlet.
  b.add(box(4.12,.149,1.16),paint,-.716,3.758,0);
  for(const s of sides) {
    b.add(box(4.19,.048,.051),iron,-.735,3.807,s*.589);
    for(let i=0;i<8;i++)b.add(cyl(.022,.025,6),patina,-2.594+i*.535,3.84,s*.462);
    b.add(box(.47,.105,.351),paint,-3.164,3.753,s*.619);
    b.add(cyl(.106,.06,8),dark,-3.164,3.825,s*.61);
  }
  for(const x of [-6.37,-4.005]){
    const w=x<-6?.644:1.036;
    b.add(box(w,.139,1.22),paint,x,3.747,0);
    grille(b,T(x,3.819,0,-PI/2),w-.06,.944,dark);
  }
  for(const x of [-5.942,-4.98,-3.472,-2.695,-1.338,.065,1.35,3.59])
    b.add(box(.028,.032,1.082),iron,x,3.817,0);
  b.add(box(.657,.123,.626),dark,-5.412,3.822,0);
  b.add(box(.505,.174,.493),iron,-5.412,3.908,0);
  b.add(box(.41,.022,.385),M.black,-5.412,3.995,0);
  const x=2.454;
  b.add(box(1.965,.163,1.6),paint,x,3.684,0);
  b.add(cyl(.689,.111,52),dark,x,3.796,0);
  b.add(cyl(.641,.014,48),M.black,x,3.855,0);
  for(let i=0;i<12;i++){
    const m=T(x,3.879,0,0,i*PI/6);
    b.addM(box(.464,.014,.154),iron,at(m,.377,0,0,.195));
    b.addM(box(.663,.023,.018),dark,at(m,.33,.052,0));
  }
  for(let i=1;i<=9;i++)
    b.add(new THREE.TorusGeometry(.12+i*.06,i===9?.019:.006,5,52),iron,x,3.926,0,PI/2);
  b.add(cyl(.166,.08,24),iron,x,3.93,0);
  b.add(cyl(.034,.02,8),patina,x,3.98,0);
}

function trimount(x,cast) {
  const group=new THREE.Group(), b=new Batch(), R=.528, axles=[-1.55,0,1.55];
  const hanger=extrude([[-.788,.747],[-.55,.747],[-.46,.512],[-.39,.43],[.39,.43],
    [.46,.512],[.55,.747],[.788,.747],[.646,.363],[.49,.216],[.391,.194],
    [-.391,.194],[-.49,.216],[-.646,.363]],.148,.022);
  const upper=extrude([[-2.177,.663],[-2.168,.871],[-1.911,1.022],[1.911,1.022],
    [2.168,.871],[2.177,.663],[1.735,.663],[1.56,.746],[-1.56,.746],[-1.735,.663]],.215,.023);
  for(const s of sides) {
    const z=s*1.204;
    b.add(upper,cast,0,0,z-.107);
    for(const ax of axles) {
      b.add(box(.398,.438,.287),iron,ax,.559,z);
      for(const [r,ofs,mat] of [[.177,.148,dark],[.151,.18,cast],[.105,.211,iron],[.071,.231,patina]])
        b.add(cyl(r,.05,16),mat,ax,R,z+s*ofs,PI/2);
      for(let j=0;j<6;j++)stud(b,ax+.129*Math.cos(j*PI/3),R+.129*Math.sin(j*PI/3),s*1.419);
      b.add(box(.563,.126,.294),dark,ax,1.073,z);
      b.add(cyl(.16,.196,12),iron,ax,1.18,s*1.104);
      b.add(box(.414,.045,.354),cast,ax,1.266,s*1.105);
      for(const d of sides) {
        b.add(box(.066,.254,.214),cast,ax+d*.204,.625,z);
        stud(b,ax+d*.185,.718,s*1.328,.021);
      }
      for(const dx of [-.49,.49])b.add(box(.059,.266,.145),M.rubber,ax+dx,.509,s*.936);
    }
    for(const d of sides){
      const h=d*.775;
      b.add(hanger,cast,h,0,z-.046);
      b.add(box(.933,.425,.417),dark,h,.625,s*.815);
      b.add(cyl(.267,1.014,12),iron,h,.607,0,PI/2);
      for(const dx of [-.288,.288]) {
        b.add(springGeo(.103,.292,4.4,.021),iron,h+dx,.586,z);
        b.add(cyl(.087,.274,9),M.black,h+dx,.59,z);
        stud(b,h+dx,.302,s*1.337,.021);
      }
      for(const y of [.425,.741])b.add(box(.843,.039,.24),dark,h,y,z);
      b.add(cyl(.113,.381,14),cast,1.77*d,.973,s*1.334,0,0,PI/2);
      b.add(cyl(.044,.438,10),ALU,1.388*d,.973,s*1.334,0,0,PI/2);
      b.add(box(.099,.163,.146),dark,d*1.186,.971,s*1.334);
      for(let i=0;i<6;i++)stud(b,d*(.095+i*.287),.866,s*1.339,.022);
      if(s>0)b.add(box(.342,.225,2.17),cast,h,1.03,0);
    }
  }
  b.add(cyl(.443,.18,20),dark,0,1.163,0);
  for(const s of sides){
    b.add(box(4.042,.146,.189),iron,0,1.102,s*.903);
    b.rod(new V3(-1.593,1.189,s*1.318),new V3(1.593,1.189,s*1.318),.024,dark);
    for(const xx of [-1.34,-.621,.621,1.34])b.add(box(.063,.178,.248),cast,xx,1.126,s*1.234);
  }
  b.build(group);
  const wheelsets=axles.map(ax=>{
    const obj=makeWheelset(R,{gearCase:true});obj.position.x=ax;group.add(obj);return {obj,R};
  });
  return {group,x,wheelsets,R};
}

function chassis(b,body,lv) {
  const frame=worn(lv.frame), red=worn(lv.beam), tank=worn('#46433f');
  b.add(box(14.663,.206,2.319),frame,0,1.377,0);
  b.add(box(13.48,.168,2.94),frame,0,1.426,0);
  b.add(box(13.411,.104,2.04),dark,0,1.276,0);
  // Rounded transverse section, end plates, straps and filler caps.
  b.add(cyl(.461,3.684,32),tank,0,.694,0,0,0,PI/2,1,1,2.568);
  for(const x of [-1.733,-.687,.687,1.733])
    b.add(cyl(.475,.049,30),dark,x,.696,0,0,0,PI/2,1,1,2.562);
  for(const s of sides) {
    b.add(box(13.4,.026,.038),iron,0,1.503,s*1.46);
    b.add(box(12.2,.081,.161),dark,0,1.277,s*1.205);
    for(let i=0;i<20;i++)stud(b,-6.31+i*.663,1.411,s*1.474,.02);
    for(const d of sides) {
      b.add(box(.427,.737,.786),dark,d*2.043,.831,s*.803);
      for(const y of [.592,.821,1.061])b.add(box(.309,.029,.046),iron,d*2.038,y,s*1.204);
      b.rod(new V3(d*2.223,.763,s*1.23),new V3(d*2.38,1.297,s*1.237),.024,iron);
      b.add(cyl(.116,1.597,16),frame,d*.845,1.158,s*.979,0,0,PI/2);
      b.add(cyl(.065,.241,12),iron,d*.667,1.085,s*1.162,PI/2);
      b.add(cyl(.081,.043,12),dark,d*.667,1.085,s*1.296,PI/2);
    }
  }
  for(const e of sides){
    const E=(x,y,z,rx=0)=>T(e*x,y,e*z,rx,e>0?0:PI);
    b.addM(box(.202,.803,2.818),red,E(HS-.101,.997,0));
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
      for(const x of [6.717,7.218])b.addM(box(.044,1.24,.336),dark,E(x,.835,s*1.323));
      for(let i=0;i<4;i++){
        const y=.313+i*.311;
        b.addM(box(.504,.041,.353),frame,E(6.964,y,s*1.31));
        b.addM(box(.504,.029,.031),M.yellow,E(6.964,y,s*1.493));
      }
      const z=s*1.482;
      rail(b,[new V3(e*7.238,.375,z),new V3(e*7.238,2.513,z),
        new V3(e*6.726,2.513,z),new V3(e*6.726,DECK,z)],.02,.068);
      rail(b,[new V3(e*7.238,2.513,z),new V3(e*7.238,2.513,s*1.165),
        new V3(e*7.238,DECK,s*1.165)],.019,.056);
      if(e>0)rail(b,[new V3(6.728,DECK,z),new V3(6.728,2.513,z),
        new V3(5.391,2.513,z),new V3(5.391,DECK,z)],.016,.083);
    }
    for(const s of sides){
      b.addM(cyl(.178,.014,24),iron,at(E(HS+.572,.919,s*.978),0,0,0,0,0,PI/2));
      b.addM(cyl(.089,.018,18),frame,at(E(HS+.576,.919,s*.978),0,0,0,0,0,PI/2));
      b.addM(box(.102,.238,.059),iron,E(HS+.473,.974,s*.189));
    }
    const coupling=new Batch();
    addBuffers(coupling,HS-.021,{y:.919,white:false});
    addCBC(coupling,HS,{y:.974,reach:.315});addHoses(coupling,HS,.938);
    coupling.build(body).forEach(mesh=>{mesh.rotation.y=e>0?0:PI;});
    if(e>0){
      endMark(body,lettering('WDM3A',.883,.196,lv.text),e,HS+.009,1.284,.808);
      endMark(body,lettering(lv.number,.779,.196,lv.text),e,HS+.009,1.284,-.838);
    }else endMark(body,lettering(lv.number,.766,.19,lv.text),e,HS+.009,1.285);
  }
}

function cab(b,body,lv,paint) {
  const roofMat=lv.cabRoof?worn(lv.cabRoof):paint;
  const cap=alcoBlock({x0:3.657,x1:5.323,hw:1.553,y0:3.318,yS:3.402,yT:3.84,rSide:.119});
  b.add(cap.shell,roofMat);b.add(cap.front,paint);b.add(cap.rear,paint);
  b.add(box(1.577,.128,2.979),dark,CAB,DECK,0);
  b.add(box(1.534,.061,2.943),green,CAB,3.342,0);
  b.add(box(.437,.083,.439),dark,CAB,3.868,0);
  b.add(cyl(.146,.069,12),iron,CAB,3.929,0);
  for(const s of sides){
    const z=s*1.493, y=2.906;
    b.add(box(1.598,.977,.075),paint,CAB,1.999,z);
    b.add(box(1.592,.88,.042),green,CAB,2.016,s*1.439);
    for(const dx of [-.744,.744])b.add(box(.107,.945,.081),paint,CAB+dx,y,z);
    b.add(box(1.618,.069,.168),ALU,CAB,3.343,z);
    b.add(box(1.694,.039,.101),iron,CAB,3.384,s*1.542);
    b.add(box(1.617,.071,.108),paint,CAB,2.469,z);
    // Three sliding panes in a recessed steel frame.
    const side=(d=0)=>T(CAB,y,s*(1.496+d),0,s>0?0:PI);
    b.addM(panel(1.366,.811,.043),glass,side());
    b.addM(frameGeo(1.401,.865,.059,.049,.05),dark,side(.022));
    b.addM(frameGeo(1.363,.825,.045,.023,.029),ALU,side(.052));
    for(const dx of [-.207,.207]) {
      b.add(box(.051,.802,.052),dark,CAB+dx,y,z);
      b.add(box(.029,.793,.058),ALU,CAB+dx,y,s*1.532);
    }
    for(const dx of [-.723,.723])for(const yy of [1.634,1.93,2.335,2.541,3.226])
      stud(b,CAB+dx,yy,s*1.541);
    const x=CAB+s*.758;
    b.add(box(.071,.966,2.977),paint,x,1.992,0);
    b.add(box(.087,.917,.169),green,x,2.892,0);
    for(const d of sides) {
      const end=T(x,2.901,d*.759,0,s*PI/2);
      b.addM(frameGeo(1.391,.942,.107,.075,.063),green,end);
      b.addM(frameGeo(1.31,.853,.095,.043,.031),M.rubber,at(end,0,0,.022));
      b.addM(panel(1.294,.82,.091),glass,at(end,0,0,.023));
      b.add(box(.081,.913,.095),paint,x,2.889,d*1.439);
      if(s>0){
        const p=(y,u)=>new V3(5.328,y,d*u);
        b.rod(p(2.505,1.116),p(2.715,1.278),.01,dark,6);
        b.rod(p(2.572,1.303),p(3.154,1.204),.013,M.rubber,6);
      }
      b.add(box(.086,.052,1.45),dark,x,2.485,d*.739);
      b.add(box(.093,.047,1.457),paint,x,3.314,d*.751);
    }
    // Rear wall ends the driver's sightline at the engine compartment.
    if(s<0)b.add(box(.072,.874,2.116),green,x,2.9,0);
    b.add(box(.397,.114,.444),M.rubber,3.984,2.026,s*.755);
    b.add(box(.104,.749,.426),dark,3.808,2.36,s*.755);
    b.add(cyl(.063,.499,12),iron,3.984,1.773,s*.755);
  }
  sideDecal(body,lettering(lv.number,.978,.312,lv.text),CAB,2.197,1.534);
  sideDecal(body,lettering('WDM3A',.782,.19,lv.text),CAB,1.909,1.534);
  return desk(b,body);
}

function desk(b,body) {
  b.add(box(.309,.784,2.806),green,5.022,1.941,0);
  b.add(box(.495,.044,2.778),green,4.945,2.304,0);
  b.add(box(.12,.252,2.802),green,5.123,2.461,0);
  b.add(box(.043,.289,1.054),dark,5.043,2.45,-.539);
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
  endMark(body,dial,-1,-5.016,2.45,-.539);
  const needles=['speed','power','brake'].map((label,i)=>{
    const needle=new THREE.Mesh(box(.005,.051,.005).translate(0,.018,0),M.stripe);
    needle.name=label+'Needle';needle.userData.keep=true;
    needle.position.set(5.009,2.512,-.539+(i-.5)*328*.27/338);
    needle.rotation.x=-.74*PI;body.add(needle);return needle;
  });
  for(let i=0;i<9;i++){
    const z=.383+i*.088;
    b.add(box(.028,.167,.075),dark,5.036,2.465,z);
    b.add(box(.045,.059,.042),i%3?iron:M.stripe,5.008,2.465,z);
  }
  for(const s of sides) {
    for(let j=0;j<4;j++)b.add(cyl(.017,.016,10),j===0?lit:ALU,4.815,2.342,s*(.602+j*.081));
    b.add(box(.184,.027,.234),dark,4.845,2.332,s*1.073);
    b.add(cyl(.016,.145,9),ALU,4.842,2.404,s*1.073);
    b.add(cyl(.031,.085,12),M.rubber,4.842,2.512,s*1.073);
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
  const v=makeVehicle({group,body,bogies:[trimount(4.517,cast),trimount(-4.517,cast)],
    length:15.862,mass:112.8,kind:'loco',name:'WDM-3A',cab:{x:4.2,y:2.94,z:-1.07,pitch:-.27,yaw:-.29,fov:66,hood:short},height:4.15});
  v.cabKit=()=>buildALCOCab({number:lv.number}); // interior, built for the train the player drives
  v.decals=collectDecals(body);
  v.headlight=new V3(7.165,3.544,0);
  v.exhaust=new V3(-5.412,4.015,0);
  v.updateInstruments=updateInstruments;
  return v;
}
