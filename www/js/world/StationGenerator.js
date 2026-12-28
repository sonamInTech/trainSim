// StationGenerator.js: Distinctive Indian railway station architectures (12 major hubs + suburban/halt tiers),
// forecourts, parking, taxi/auto stands, ticket & waiting halls, underpasses, escalators and live LED boards.
import { THREE, V3, PI, Batch, box, boxUV, cyl, canvasTex, FONT } from '../lib/util.js';
import { stationMaterials, frameAt } from './station.js';
import { concourse } from './Concourse.js';
import { architecture } from './StationArchitecture.js';
import { grandBuilding } from './stationkit.js';
import { stationBoardEntries } from '../data/TimetableDatabase.js';
import { getStationIdentity } from './StationIdentityManager.js';

const C = (h) => new THREE.Color(h);
const PH = 0.8;

function boardMesh(txt, w, h, bg = '#1b3d7a', fg = '#fff', font = FONT.bar) {
  const t = canvasTex(512, Math.max(64, Math.round(512 * h / w)), (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let sz = Math.round(H * 0.56);
    g.font = `800 ${sz}px ${font}`;
    while (g.measureText(txt).width > W - 36 && sz > 18) { sz -= 3; g.font = `800 ${sz}px ${font}`; }
    g.fillText(txt, W / 2, H * 0.54);
  });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, side: THREE.DoubleSide });
  m.userData.own = true;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

// Live amber/green LED timetable display driven by TimetableDatabase for the station code
function liveTimetableDisplay(st, w = 8.4, h = 2.8) {
  const rows = stationBoardEntries(st.code || st.id, 5);
  const t = canvasTex(1024, 340, (g, W, H) => {
    g.fillStyle = '#07090c'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#182433'; g.fillRect(0, 0, W, 54);
    g.fillStyle = '#f5c518'; g.font = `800 32px ${FONT.bar}`; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillText(`ARRIVAL / DEPARTURE · ${st.name.toUpperCase()} (${st.code || st.id})`, 20, 28);
    if (!rows.length) {
      g.fillStyle = '#ffb22e'; g.font = `700 34px ${FONT.bar}`;
      g.fillText('REGIONAL CORRIDOR SERVICES OPERATING ON SCHEDULE', 20, 175);
      return;
    }
    rows.forEach((r, i) => {
      const y = 64 + i * 54;
      g.fillStyle = i % 2 ? '#0e1218' : '#121820'; g.fillRect(8, y, W - 16, 48);
      g.font = `700 30px ${FONT.bar}`;
      g.fillStyle = '#ffb22e'; g.textAlign = 'left';
      g.fillText(r.number, 20, y + 25);
      g.fillText(r.name.slice(0, 28).toUpperCase(), 155, y + 25);
      g.fillStyle = '#ffd670';
      g.fillText((r.destinationName || r.destination).slice(0, 16).toUpperCase(), 635, y + 25);
      g.fillStyle = '#7dff6a'; g.textAlign = 'right';
      g.fillText(`${r.time}  PF ${r.platform}`, W - 22, y + 25);
    });
  });
  const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5 });
  m.userData.own = true;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

export const DISTINCT_MAJOR_STYLES = new Set([
  'ndls_modern', 'sdah_brick', 'hwh_red', 'pnbe_arch', 'csmt_gothic', 'mmct_deco',
  'mas_indo_saracenic', 'ghy_assam', 'adi_heritage', 'lko_charbagh', 'cnb_colonial', 'sbc_granite',
  'jp_rajput', 'sina_kashmiri', 'bza_junction', 'bbs_kalinga',
]);

// Build architectural station building customized per station identity and tier
const styleOf = (st) => { const id = getStationIdentity(st); return (id && id.id !== 'generic' ? id.id : st.style) || 'brick'; };
export function distinctLength(st, region, big) { // length of the building along the platform
  const style = styleOf(st), plan = architecture(st, region); if (style === 'csmt_gothic') return 184;
  return style === 'hwh_red' ? 185 : big >= 1 || st.category === 'major_terminal' || st.category === 'major_junction' ? (DISTINCT_MAJOR_STYLES.has(style) ? 155 : 93 + plan.seed % 42) : 37 + 68 * big + plan.seed % 12;
}
export function buildDistinctStation(path, st, region, big, r) {
  const S = stationMaterials();
  const identity = getStationIdentity(st);
  const f = frameAt(path, st.s, -12, 0);
  f.position.y = path.at(st.s, {}).y - 0.6;
  const g = new THREE.Group(), b = new Batch();
  const stStyle = (identity && identity.id !== 'generic' ? identity.id : st.style) || 'brick';

  // Reuse heritage CSMT/Rajput grand engine where mapped, plus enrich with forecourt
  if (stStyle === 'csmt_gothic') {
    const gr = grandBuilding(path, st, 'stone', 170);
    g.add(gr.group);
    addPlinthAndForecourt(b, st, 170, 20, S, f, g, big, true);
    b.build(f); g.add(f);
    return g;
  }

  const isTerm = big>=1 || st.category === 'major_terminal' || st.category === 'major_junction';
  const blueprint=architecture(st,region);
  const L = distinctLength(st, region, big);
  const D = isTerm ? 17 : 10 + 6 * big;
  const y0 = 1.4;

  // Forecourt concrete plinth under building
  b.add(box(L + 12, 1.4, D + 8), S.plain, 0, 0.7, -(D / 2 + 2), 0, 0, 0, 1, 1, 1, C('#aba59b'));

  if (!DISTINCT_MAJOR_STYLES.has(stStyle) || stStyle==='sdah_brick'||stStyle==='bza_junction') {
    const plan=blueprint;
    const signY=concourse(b,S,plan,L,D,y0);
    addEntranceCanopy(b,S,Math.min(L*.65,plan.code==='SDAH'?55:28),-D,y0,C(plan.trim));
    addBuildingSign(f,st,signY,Math.min(L*.4,25),1.45,D);
  } else if (stStyle === 'ndls_modern') {
    // New Delhi: Red terracotta wings flanking a soaring white steel/glass vaulted central atrium + concourse skybridge portico
    const H = 13, Hc = 22;
    b.add(boxUV(L, H, D, 4), S.brick, 0, y0 + H / 2, -D / 2);
    for (const y of [y0 + 0.4, y0 + 6.0, y0 + H - 0.3]) b.add(box(L + 0.4, 0.5, D + 0.4), S.plain, 0, y, -D / 2, 0, 0, 0, 1, 1, 1, C('#f3efe6'));
    for (let x = -L / 2 + 4; x <= L / 2 - 4; x += 6) {
      if (Math.abs(x) < 22) continue;
      for (const [z, fc] of [[0.12, 1], [-D - 0.12, -1]]) {
        b.add(box(3.2, 3.6, 0.25), S.glass, x, y0 + 3.4, z);
        b.add(box(3.2, 3.6, 0.25), S.glass, x, y0 + 9.2, z);
        b.add(box(0.5, H, 0.35), S.plain, x - 3, y0 + H / 2, z, 0, 0, 0, 1, 1, 1, C('#f3efe6'));
      }
    }
    // Sweeping white atrium shell & glass curtain hall
    b.add(box(44, Hc, D + 2), S.plain, 0, y0 + Hc / 2, -D / 2, 0, 0, 0, 1, 1, 1, C('#e9edf2'));
    for (const z of [1.1, -D - 1.1]) {
      b.add(box(38, Hc - 4, 0.3), S.glass, 0, y0 + (Hc - 4) / 2 + 1, z);
      const front=z>0?.27:-.27;
      for (let x = -18; x <= 18; x += 3) b.add(box(.14,Hc-4,.28),S.steel,x,y0+(Hc-4)/2+1,z+front);
      for(let y=4;y<19;y+=3)b.add(box(38,.13,.29),S.steel,0,y0+y,z+front);
      for(let i=-4;i<=4;i++){
        const x=i*4.5,h=8*Math.sqrt(1-(x/24)**2);
        b.add(box(.18,h,.25),S.steel,x,y0+Hc+h/2,z+front*7.3);
      }
    }
    b.add(new THREE.CylinderGeometry(24,24,D+6,32,1,false,-PI/2,PI), S.plain, 0, y0 + Hc, -D / 2, -PI / 2, 0, 0, 1, 1, .34, C('#dce4ec'));
    addEntranceCanopy(b, S, 42, -D, y0, C('#e9edf2'));
    for (let i=-5;i<=5;i++){
      b.add(new THREE.TorusGeometry(1,.014,5,26,PI),S.plain,0,y0+Hc,-D/2+i*1.98,0,0,0,24.18,8.26,15,C('#faf5e8'));
    }
    for(const [k,colour] of ['#ce7932','#fff8e6','#427654'].entries())
      b.add(box(42,.38,D+2.7),S.plain,0,y0+Hc-3.2-k*.4,-D/2,0,0,0,1,1,1,C(colour));
    addBuildingSign(f, st, y0 + Hc - 1.6, 26, 1.6, D);
  } else if (stStyle === 'hwh_red') {
    // Sealdah & Howrah: Terracotta Calcutta Victorian brickwork, cream pilasters, wide arched arcades & clock towers
    const H = 15;
    b.add(boxUV(L, H, D, 4), S.brick, 0, y0 + H / 2, -D / 2);
    for (const y of [y0 + 0.5, y0 + 6.5, y0 + H - 0.3]) b.add(box(L + 0.4, 0.6, D + 0.4), S.plain, 0, y, -D / 2, 0, 0, 0, 1, 1, 1, C('#f2e6d5'));
    for (let x = -L / 2 + 3; x <= L / 2 - 3; x += 6) {
      for (const [z, fc] of [[0.1, 1], [-D - 0.1, -1]]) {
        b.add(box(2.4, 3.8, 0.3), S.glass, x, y0 + 3.4, z);
        b.add(box(2.2, 3.2, 0.3), S.glass, x, y0 + 9.6, z);
        b.add(box(0.65, H, 0.4), S.plain, x - 3, y0 + H / 2, z, 0, 0, 0, 1, 1, 1, C('#f2e6d5'));
      }
    }
    const towerXs = [-L / 2 + 4, -L * 0.24, 0, L * 0.24, L / 2 - 4];
    for(let x=-L/2+3;x<L/2-2;x+=6)for(const z of [.3,-D-.3])
      b.add(new THREE.TorusGeometry(1.64,.22,5,12,PI),S.plain,x,y0+4.3,z,0,0,0,1,1,1,C('#f2e6d5'));
    for (const tx of towerXs) {
      const ht = tx === 0 ? H + 14 : H + 8;
      const tw = tx === 0 ? 14 : 8;
      b.add(boxUV(tw, ht, tw + 2, 4), S.brick, tx, y0 + ht / 2, -D / 2);
      b.add(box(tw + 0.8, 0.7, tw + 2.8), S.plain, tx, y0 + ht, -D / 2, 0, 0, 0, 1, 1, 1, C('#f2e6d5'));
      b.add(new THREE.ConeGeometry(tw * 0.55, tx === 0 ? 7.5 : 4.5, 4), S.tile, tx, y0 + ht + (tx === 0 ? 3.8 : 2.3), -D / 2, 0, PI / 4, 0);
      if (tx === 0) for (const [z, ry] of [[tw / 2 + 1.15, 0], [-tw / 2 - 1.15, PI]]) {
        b.add(new THREE.CircleGeometry(1.7, 24), S.plain, 0, y0 + ht - 3.0, -D / 2 + z, 0, ry, 0, 1, 1, 1, C('#faf6ea'));
      }
    }
    addEntranceCanopy(b, S, 32, -D, y0, C('#f2e6d5'));
    addBuildingSign(f, st, y0 + H + 3.2, 24, 1.5, D);
  } else if (stStyle === 'mas_indo_saracenic') {
    // Chennai Central: Bold Madras crimson & bright white Indo-Saracenic clock tower + tiered onion cupolas
    const H = 14, madras = C('#9c2c24'), white = C('#f7f4ec');
    b.add(boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, madras);
    for (const y of [y0 + 0.5, y0 + 6.5, y0 + H]) b.add(box(L + 0.5, 0.7, D + 0.5), S.plain, 0, y, -D / 2, 0, 0, 0, 1, 1, 1, white);
    for (let x = -L / 2 + 4; x <= L / 2 - 4; x += 5) for (const z of [0.1, -D - 0.1]) {
      b.add(box(2.2, 3.8, 0.25), S.glass, x, y0 + 3.5, z); b.add(box(2.2, 3.2, 0.25), S.glass, x, y0 + 9.5, z);
    }
    // Signature central clock tower
    const Ht = H + 22;
    b.add(boxUV(16, Ht, 16, 4), S.wall, 0, y0 + Ht / 2, -D / 2, 0, 0, 0, 1, 1, 1, madras);
    b.add(box(17, 1.0, 17), S.plain, 0, y0 + Ht, -D / 2, 0, 0, 0, 1, 1, 1, white);
    b.add(new THREE.SphereGeometry(5.5, 18, 10, 0, PI * 2, 0, PI / 2), S.plain, 0, y0 + Ht + 0.5, -D / 2, 0, 0, 0, 1, 1.4, 1, white);
    for (const [z, ry] of [[8.1, 0], [-8.1, PI]]) b.add(new THREE.CircleGeometry(2.1, 24), S.plain, 0, y0 + Ht - 5.5, -D / 2 + z, 0, ry, 0, 1, 1, 1, C('#faf6ea'));
    for (const tx of [-L / 2 + 6, -L * 0.25, L * 0.25, L / 2 - 6]) {
      b.add(boxUV(8, H + 7, 8, 4), S.wall, tx, y0 + (H + 7) / 2, -D / 2, 0, 0, 0, 1, 1, 1, madras);
      b.add(new THREE.SphereGeometry(3.2, 14, 8, 0, PI * 2, 0, PI / 2), S.plain, tx, y0 + H + 7, -D / 2, 0, 0, 0, 1, 1.35, 1, white);
    }
    addEntranceCanopy(b, S, 36, -D, y0, white);
    addBuildingSign(f, st, y0 + H + 2.6, 26, 1.5, D);
  } else if (stStyle === 'pnbe_arch' && st.bihar) {
    // Patna north entrance. Broad, shallow arches span both levels of the wings.
    const cream = C('#f2e8d7'), dark = C('#324248'), H = 11.6;
    const wall = (x,y,z,w,h,d,col) => b.add(box(w,h,d),S.plain,x,y,z,0,0,0,1,1,1,col);
    wall(0,y0+H/2,-D/2,L,H,D,cream);
    wall(0,y0+H,-D/2,L+.6,.36,D+.8,C('#ded4c6'));
    const opening = new THREE.Shape();
    opening.moveTo(-4,0); opening.lineTo(-4,2.2);
    opening.quadraticCurveTo(0,3.9,4,2.2); opening.lineTo(4,0); opening.closePath();
    const arch = new THREE.ExtrudeGeometry(opening,{depth:.24,bevelEnabled:false,curveSegments:10});
    const n = Math.floor((L/2-15)/9);
    for (const side of [1,-1]) {
      const z = side>0 ? 0 : -D;
      for (let i=-n-1;i<=n+1;i++) {
        const x = i*9;
        wall(x,y0+2.08,z+side*.08,7.9,4.16,.25,dark);
        for (const dx of [-2.6,0,2.6])
          wall(x+dx,y0+2.1,z+side*.27,.13,4.2,.19,cream);
        b.add(arch,S.plain,x,y0+7,z-.12,0,0,0,1,1,1,dark);
        for (const dx of [-2,0,2]) wall(x+dx,y0+8.44,z+side*.15,.08,2.88,.1,cream);
        wall(x,y0+6.78,z+side*.35,8.6,.25,1,C('#cabdaf'));
        for (const dx of [-4.27,4.27])
          wall(x+dx,y0+H/2,z+side*.5,.5,H,1.3,cream);
      }
      for (const dir of [-1,1]) {
        const title=boardMesh(dir*side<0 ? st.hi : 'PATNA JN.',10,2.1,'#211e23','#ff5637',dir*side<0?FONT.dev:FONT.bar);
        title.material.emissiveMap=title.material.map;
        title.material.emissive.setHex(0xffffff);
        title.material.emissiveIntensity=.85;
        title.position.set(dir*7,y0+H+1.63,z+side*.24);
        title.rotation.y=side>0?0:PI;
        f.add(title);
      }
    }
    wall(0,y0+H+1.36,-D/2,26,2.72,D+.35,cream);
    addEntranceCanopy(b,S,30,-D,y0,cream);
  } else if (stStyle === 'lko_charbagh' || stStyle === 'pnbe_arch') {
    // Lucknow Charbagh (Mughal-Awadhi chessboard cupolas) & Patna Jn (creamy arched Indo-Saracenic terminal)
    const pink = C(stStyle === 'lko_charbagh' ? '#b35640' : '#f3e9da'), trim = C('#f9f3e7'), H = 13;
    b.add(boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, pink);
    b.add(box(L + 0.8, 0.7, D + 0.8), S.plain, 0, y0 + H + 0.35, -D / 2, 0, 0, 0, 1, 1, 1, trim);
    for (let x = -L / 2 + 4; x <= L / 2 - 4; x += 5) for (const z of [0.1, -D - 0.1]) {
      b.add(box(2.2, 4.0, 0.28), S.glass, x, y0 + 3.6, z); b.add(box(2.0, 3.0, 0.28), S.glass, x, y0 + 9.2, z);
    }
    const chhatriXs = stStyle === 'lko_charbagh' ? [-65,-42,-20,0,20,42,65].filter(x=>Math.abs(x)<L/2-3) : [];
    if(stStyle==='pnbe_arch'){
      for(const z of [.5,-D-.5]){
        for(const x of [-8,0,8])b.add(new THREE.TorusGeometry(3.55,.4,6,20,PI),S.plain,x,y0+4.5,z,0,0,0,1,1,1,C('#ae4331'));
        for(let k=-14;k<=14;k++) b.add(box(.42,4,.72),S.plain,k*1.08,y0+10.6,z,0,0,0,1,1,1,trim);
      }
      b.add(box(34,4,D),S.plain,0,y0+H+2,-D/2,0,0,0,1,1,1,trim);
    };
    for (const cx of chhatriXs) {
      const s = cx === 0 ? 2.1 : 1.25, yb = y0 + H + (cx === 0 ? 5.5 : 0.7);
      if (cx === 0) b.add(boxUV(24, 6, D + 1, 4), S.wall, 0, y0 + H + 2.8, -D / 2, 0, 0, 0, 1, 1, 1, pink);
      b.add(cyl(1.9 * s, 2.8 * s, 8), S.plain, cx, yb + 1.4 * s, -D / 2, 0, 0, 0, 1, 1, 1, trim);
      b.add(new THREE.SphereGeometry(2.1 * s, 16, 8, 0, PI * 2, 0, PI / 2), S.plain, cx, yb + 2.8 * s, -D / 2, 0, 0, 0, 1, 1.35, 1, C('#f4ece0'));
      b.add(new THREE.ConeGeometry(0.2 * s, 0.9 * s, 6), S.plain, cx, yb + 5.7 * s, -D / 2, 0, 0, 0, 1, 1, 1, C('#d6a640'));
    }
    addEntranceCanopy(b, S, 30, -D, y0, trim);
    addBuildingSign(f, st, y0 + H + 2.4, 24, 1.5, D);
  } else if (stStyle === 'mmct_deco' || stStyle === 'cnb_colonial') {
    // Mumbai Central (Art Deco vaulted terminal) / Kanpur Central (Colonial sandstone portico & clock tower)
    const bodyC = C(stStyle === 'mmct_deco' ? '#efe3c6' : '#f2dfc2'), bandC = C('#9c563a'), H = 14;
    b.add(boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, bodyC);
    b.add(box(L + 0.4, 0.6, D + 0.4), S.plain, 0, y0 + 6.2, -D / 2, 0, 0, 0, 1, 1, 1, bandC);
    b.add(box(L + 0.6, 0.8, D + 0.6), S.plain, 0, y0 + H + 0.4, -D / 2, 0, 0, 0, 1, 1, 1, bandC);
    for (let x = -L / 2 + 4; x <= L / 2 - 4; x += 5.5) for (const z of [0.1, -D - 0.1]) b.add(box(2.6, 3.8, 0.25), S.glass, x, y0 + 3.4, z), b.add(box(2.6, 3.8, 0.25), S.glass, x, y0 + 9.8, z);
    // Tall stepped central Art Deco clock hall / barrel vault
    b.add(boxUV(28, H + 8, D + 1.5, 4), S.wall, 0, y0 + (H + 8) / 2, -D / 2, 0, 0, 0, 1, 1, 1, bodyC);
    b.add(new THREE.CylinderGeometry(11,11,D+2,24,1,false,-PI/2,PI), S.glass, 0, y0 + 8.0, -D / 2, -PI / 2, 0, 0, 1, 1, .85);
    if(stStyle==='cnb_colonial')for(const x of [-L*.36,L*.36]) {
      b.add(cyl(4,3,12),S.brick,x,y0+H+1.5,-D/2);
      b.add(new THREE.SphereGeometry(4.3,16,8,0,2*PI,0,PI/2),S.plain,x,y0+H+3,-D/2,0,0,0,1,1,1,C('#f5edd7'));
    }
    b.add(new THREE.CircleGeometry(1.6, 24), S.plain, 0, y0 + H + 5.2, 0.9, 0, 0, 0, 1, 1, 1, C('#faf6ea'));
    addEntranceCanopy(b, S, 34, -D, y0, bodyC);
    addBuildingSign(f, st, y0 + H + 2.2, 24, 1.5, D);
  } else if (stStyle === 'ghy_assam' || stStyle === 'adi_heritage' || stStyle === 'sbc_granite') {
    // Guwahati (sloped Ekra Assam hipped roofs), Ahmedabad (jharokha & twin minars), Bengaluru (granite + skybridge)
    const wallC = C(stStyle === 'ghy_assam' ? '#f3ecd8' : stStyle === 'adi_heritage' ? '#e5c89e' : '#8d9297');
    const accent = C(stStyle === 'ghy_assam' ? '#7b2520' : stStyle === 'adi_heritage' ? '#b05d38' : '#b24835');
    const H = isTerm ? 13 : 8 + 4 * big;
    b.add(boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, wallC);
    for (let x = -L / 2 + 3.5; x <= L / 2 - 3.5; x += 5) for (const z of [0.1, -D - 0.1]) {
      b.add(box(2.4, 3.2, 0.26), S.glass, x, y0 + 3.2, z); if (H > 10) b.add(box(2.2, 2.8, 0.26), S.glass, x, y0 + 8.6, z);
    }
    if (stStyle === 'ghy_assam') {
      const hip = new THREE.Shape([[-D / 2 - 1.5, 0], [D / 2 + 1.5, 0], [0, 4.4]].map(([u, v]) => new THREE.Vector2(u, v)));
      b.add(new THREE.ExtrudeGeometry(hip, { depth: L + 3, bevelEnabled: false }), S.plain, -L / 2 - 1.5, y0 + H, -D / 2, 0, PI / 2, 0, 1, 1, 1, accent);
      b.add(boxUV(24, H + 5, D + 2, 4), S.wall, 0, y0 + (H + 5) / 2, -D / 2, 0, 0, 0, 1, 1, 1, wallC);
      b.add(new THREE.ConeGeometry(9.5, 4.8, 4), S.plain, 0, y0 + H + 7.4, -D / 2, 0, PI / 4, 0, 1, 1, 1, accent);
    } else if (stStyle === 'adi_heritage') {
      for (const tx of [-13, 13]) {
        b.add(cyl(1.8, H + 11, 12), S.plain, tx, y0 + (H + 11) / 2, -D / 2, 0, 0, 0, 1, 1, 1, wallC);
        b.add(new THREE.SphereGeometry(2.0, 14, 8, 0, PI * 2, 0, PI / 2), S.plain, tx, y0 + H + 11, -D / 2, 0, 0, 0, 1, 1.3, 1, accent);
      }
      b.add(box(32, H + 6, D + 1.2), S.plain, 0, y0 + (H + 6) / 2, -D / 2, 0, 0, 0, 1, 1, 1, wallC);
    } else {
      // SBC modern granite + steel glass skywalk roof
      b.add(box(L + 2, 0.8, D + 2), S.plain, 0, y0 + H + 0.4, -D / 2, 0, 0, 0, 1, 1, 1, accent);
      b.add(box(34, H + 5, D + 1.5), S.plain, 0, y0 + (H + 5) / 2, -D / 2, 0, 0, 0, 1, 1, 1, C('#dde3ea'));
      b.add(box(28, H, 0.3), S.glass, 0, y0 + H / 2 + 2, 0.9);
      b.add(box(28, H, 0.3), S.glass, 0, y0 + H / 2 + 2, -D - 0.9);
    }
    addEntranceCanopy(b, S, 28, -D, y0, C('#f4eee2'));
    if(stStyle==='ghy_assam')for(const side of [-1,1]){
      b.add(box(15.4,.33,7.5),S.tile,side*7.25,y0+7,-D-3.4,0,0,-side*.21);
    }
    addBuildingSign(f, st, y0 + H + 1.8, Math.min(24, L * 0.45), 1.4, D);
  } else if (stStyle === 'jp_rajput') {
    // Jaipur Junction: Pink City terracotta sandstone facade, jharokha balconies, cusped parapet & Rajput chhatris
    const pink = C('#d98468'), buff = C('#f6dec2'), H = 13.5;
    b.add(boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, pink);
    for (const y of [y0 + 0.5, y0 + 6.4, y0 + H]) b.add(box(L + 0.7, 0.7, D + 0.7), S.plain, 0, y, -D / 2, 0, 0, 0, 1, 1, 1, buff);
    // Ornamental crenellated kangura parapet along roof edge
    for (let x = -L / 2 + 2; x <= L / 2 - 2; x += 2.6) for (const z of [0.1, -D - 0.1]) {
      b.add(box(1.3, 1.1, 0.45), S.plain, x, y0 + H + 0.85, z, 0, 0, 0, 1, 1, 1, pink);
    }
    for (let x = -L / 2 + 4; x <= L / 2 - 4; x += 6) for (const z of [0.1, -D - 0.1]) {
      b.add(box(2.4, 3.8, 0.28), S.glass, x, y0 + 3.4, z);
      b.add(box(2.2, 3.2, 0.28), S.glass, x, y0 + 9.6, z);
      // Corbelled stone jharokha hood over windows
      b.add(box(3.1, 0.45, 0.9), S.plain, x, y0 + 11.4, z + (z > 0 ? 0.3 : -0.3), 0, 0, 0, 1, 1, 1, buff);
    }
    // Central Tripoliya gateway pavilion + chhatris
    b.add(boxUV(32, H + 7.5, D + 2, 4), S.wall, 0, y0 + (H + 7.5) / 2, -D / 2, 0, 0, 0, 1, 1, 1, pink);
    for (const cx of [-L * 0.34, -13, 0, 13, L * 0.34]) {
      const topY = cx === 0 || Math.abs(cx) === 13 ? y0 + H + 7.6 : y0 + H + 0.6;
      const sc = cx === 0 ? 1.55 : 1.0;
      for (const [px, pz] of [[-1.6 * sc, -1.6 * sc], [1.6 * sc, -1.6 * sc], [1.6 * sc, 1.6 * sc], [-1.6 * sc, 1.6 * sc]]) {
        b.add(cyl(0.24 * sc, 3.2 * sc, 6), S.plain, cx + px, topY + 1.6 * sc, -D / 2 + pz, 0, 0, 0, 1, 1, 1, buff);
      }
      b.add(new THREE.SphereGeometry(2.6 * sc, 14, 8, 0, PI * 2, 0, PI / 2), S.plain, cx, topY + 3.1 * sc, -D / 2, 0, 0, 0, 1, 1.25, 1, buff);
      b.add(new THREE.ConeGeometry(0.24 * sc, 1.0 * sc, 6), S.plain, cx, topY + 6.4 * sc, -D / 2, 0, 0, 0, 1, 1, 1, C('#d6a038'));
    }
    addEntranceCanopy(b, S, 32, -D, y0, pink);
    addBuildingSign(f, st, y0 + H + 4.4, 24, 1.5, D);
  } else if (stStyle === 'sina_kashmiri') {
    // Srinagar: Kashmiri dressed stone base + warm deodar-timber lattice facade + triple sloped emerald pagoda snow roofs
    const stone = C('#7d7c78'), plaster = C('#f2eadb'), timber = C('#5b3a24'), pineGreen = C('#1b4a3a'), snow = C('#f1f6fb'), H = 10.5;
    b.add(box(L, 3.6, D), S.plain, 0, y0 + 1.8, -D / 2, 0, 0, 0, 1, 1, 1, stone);
    b.add(boxUV(L - 2, H - 3.6, D - 0.8, 4), S.wall, 0, y0 + 3.6 + (H - 3.6) / 2, -D / 2, 0, 0, 0, 1, 1, 1, plaster);
    for (let x = -L / 2 + 3; x <= L / 2 - 3; x += 4.5) {
      b.add(box(0.32, H - 3.4, D + 0.1), S.wood, x, y0 + 7.1, -D / 2, 0, 0, 0, 1, 1, 1, timber);
      for (const z of [0.1, -D - 0.1]) b.add(box(2.1, 2.8, 0.24), S.glass, x + 2.2, y0 + 6.8, z);
    }
    // Deep-eaved emerald roof & clean white snow cap over wings
    b.add(box(L + 3.2, 0.45, D + 3.2), S.plain, 0, y0 + H + 0.22, -D / 2, 0, 0, 0, 1, 1, 1, pineGreen);
    const hip = new THREE.Shape([[-D / 2 - 1.5, 0], [D / 2 + 1.5, 0], [0, 4.6]].map(([u, v]) => new THREE.Vector2(u, v)));
    b.add(new THREE.ExtrudeGeometry(hip, { depth: L + 2.6, bevelEnabled: false }), S.plain, -L / 2 - 1.3, y0 + H + 0.45, -D / 2, 0, PI / 2, 0, 1, 1, 1, snow);
    // Central Kashmiri multi-tiered pagoda tower with spire
    for (let tier = 0; tier < 3; tier++) {
      const tw = 24 - tier * 6, td = D + 2 - tier * 4, ty = y0 + H + tier * 3.8;
      b.add(box(tw * 0.72, 2.4, td * 0.72), S.wood, 0, ty + 1.2, -D / 2, 0, 0, 0, 1, 1, 1, timber);
      b.add(new THREE.ConeGeometry(tw * 0.56, 2.8, 4), S.plain, 0, ty + 3.4, -D / 2, 0, PI / 4, 0, 1, 1, 1, tier === 2 ? snow : pineGreen);
    }
    b.add(cyl(0.18, 4.2, 6), S.plain, 0, y0 + H + 14.5, -D / 2, 0, 0, 0, 1, 1, 1, C('#d6a038'));
    addEntranceCanopy(b, S, 26, -D, y0, timber);
    addBuildingSign(f, st, y0 + H - 1.4, 22, 1.45, D);
  } else if (stStyle === 'bbs_kalinga') {
    // Bhubaneswar: Odisha Kalinga sandstone & laterite terminal with stepped Pidha/Rekha deul temple-spire entrance towers
    const stone = C('#d8b892'), lat = C('#8f4530'), trim = C('#f5ebe0'), H = 13;
    b.add(box(L + 4, 2.2, D + 3), S.plain, 0, y0 + 1.1, -D / 2, 0, 0, 0, 1, 1, 1, lat);
    b.add(boxUV(L, H, D, 4), S.wall, 0, y0 + H / 2, -D / 2, 0, 0, 0, 1, 1, 1, stone);
    for (let x = -L / 2 + 4; x <= L / 2 - 4; x += 5) for (const z of [0.1, -D - 0.1]) {
      b.add(box(2.3, 3.8, 0.26), S.glass, x, y0 + 3.5, z); b.add(box(2.1, 3.0, 0.26), S.glass, x, y0 + 9.4, z);
    }
    // Signature Kalinga stepped-tier Pidha Deul spire pavilions
    for (const tx of [-34, 0, 34]) {
      const sc = tx === 0 ? 1.45 : 0.95;
      b.add(boxUV(14 * sc, H + 4 * sc, D + 1.5, 4), S.wall, tx, y0 + (H + 4 * sc) / 2, -D / 2, 0, 0, 0, 1, 1, 1, lat);
      for (let tier = 0; tier < 5; tier++) {
        const w = (15 - tier * 2.2) * sc;
        b.add(box(w, 1.15 * sc, w * 0.92), S.plain, tx, y0 + H + 4 * sc + tier * 1.15 * sc, -D / 2, 0, 0, 0, 1, 1, 1, tier % 2 ? stone : lat);
      }
      b.add(cyl(1.8 * sc, 1.4 * sc, 12), S.plain, tx, y0 + H + 10.2 * sc, -D / 2, 0, 0, 0, 1, 1, 1, trim);
      b.add(new THREE.ConeGeometry(0.45 * sc, 1.8 * sc, 8), S.plain, tx, y0 + H + 11.8 * sc, -D / 2, 0, 0, 0, 1, 1, 1, C('#d6a038'));
    }
    addEntranceCanopy(b, S, 36, -D, y0, trim);
    addBuildingSign(f, st, y0 + H + 2.4, 24, 1.5, D);
  }

  addPlinthAndForecourt(b, st, L, D, S, f, g, big, isTerm || st.category === 'medium' || st.category === 'suburban');
  b.build(f);
  g.add(f);
  return g;
}

function addEntranceCanopy(b, S, w, negD, y0, col) {
  b.add(box(w, 0.5, 6.5), S.plain, 0, y0 + 5.2, negD - 3.25, 0, 0, 0, 1, 1, 1, col);
  for (let x = -w / 2 + 3; x <= w / 2 - 3; x += 8) b.add(cyl(0.28, 5.2, 8), S.plain, x, y0 + 2.6, negD - 6.0, 0, 0, 0, 1, 1, 1, col);
}

function addBuildingSign(f, st, signY, signW, signH, D) {
  for (const [z, ry] of [[1.15, 0], [-D - 1.15, PI]]) {
    const sign = boardMesh(`${st.name.toUpperCase()} (${st.code || st.id})`, signW, signH, '#f5c518', '#111');
    sign.position.set(0, signY, z); sign.rotation.y = ry; f.add(sign);
  }
}

function addPlinthAndForecourt(b, st, L, D, S, f, g, big, withFacilities) {
  const y0 = 1.4;
  // Digital LED arrival/departure board on forecourt entrance & platform 1 wall
  const led1 = liveTimetableDisplay(st, 8.6, 2.7);
  led1.position.set(0, y0 + 3.4, -D - 6.6); led1.rotation.y = PI; f.add(led1);
  const led2 = liveTimetableDisplay(st, 7.6, 2.4);
  led2.position.set(0, y0 + 3.2, 0.7); f.add(led2);

  if (!withFacilities) return;

  // Ticket counter hall wing, waiting hall wing & railway offices signage
  const sideWingW = 12, sideWingD = 5;
  for (const [sx, lbl, bg] of [[-1, 'TICKET COUNTERS · टिकट घर', '#1b4785'], [1, 'WAITING HALL · प्रतीक्षालय', '#7b2220']]) {
    const wx = sx * Math.min(L * 0.36, 44);
    b.add(box(sideWingW, 4.4, sideWingD), S.plain, wx, y0 + 2.2, -D - 2.5, 0, 0, 0, 1, 1, 1, C('#e9e4d8'));
    const sb = boardMesh(lbl, 9.5, 1.05, bg, '#fff', FONT.dev);
    sb.position.set(wx, y0 + 3.8, -D - 5.08); sb.rotation.y = PI; f.add(sb);
  }

  // City owns the apron, painted bays and detailed parked fleet.
  const parkSign=boardMesh('TAXI  ·  AUTO STAND',7.4,1,'#1b5e36','#fff');
  parkSign.position.set(-9,5.9,-D-6.6); parkSign.rotation.y=PI; f.add(parkSign);
}

// Subway underpass stair shafts and escalator kiosks on platforms for medium/major/suburban stations
export function addSubwaysAndEscalators(path, st, specs, S) {
  const g = new THREE.Group(), b = new Batch();
  const isMajor = st.size === 'major' || st.category === 'major_terminal' || st.category === 'major_junction';
  const isSub = st.category === 'suburban' || st.size === 'medium';
  if (!isMajor && !isSub) return g;

  const sUnder = st.s - st.platLen * 0.14;
  for (let idx = 0; idx < specs.length; idx++) {
    const p = specs[idx];
    const c = (p.a + p.b) / 2;
    if (p.b - p.a < 5.0) continue;
    const f = frameAt(path, sUnder, c, PH);
    // Subway underpass covered stairwell with illuminated header board
    b.add(box(6.4, 2.7, 2.6), S.plain, 0, 1.35, 0, 0, 0, 0, 1, 1, 1, C('#3a424c'));
    b.add(box(4.8, 0.6, 2.0), S.plain, 0, 0.25, 0, 0, 0, 0, 1, 1, 1, C('#111418')); // dark stairwell pit visual
    b.add(box(6.8, 0.18, 3.0), S.roofTop, 0, 2.8, 0);
    const subSign = boardMesh('SUBWAY · UNDERPASS', 4.4, 0.52, '#1d4f9c', '#fff');
    subSign.position.set(0, 2.45, 1.35); f.add(subSign);
    const subSign2 = subSign.clone(); subSign2.position.z = -1.35; subSign2.rotation.y = PI; f.add(subSign2);
    g.add(f);

  }
  b.build(g, { cast: false });
  return g;
}
