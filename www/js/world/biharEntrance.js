// Local ticket office and Madhubani entrance. The elevations and wall
// paintings are original interpretations, not surveyed architectural plans.
import { THREE, Batch, box, canvasTex, FONT } from '../lib/util.js';

const bay = 5.4;
export function entranceBays(st) {
  if (!st.bihar) return 0;
  if (st.id === 'SPJ') return 25;
  if (st.id === 'MBI') return 17;
  return st.size === 'halt' ? 3 : 0;
}

export const entranceHalf = bays => bays * bay / 2 + 3;

function paintedPanel() {
  const map = canvasTex(512, 256, (g,w,h) => {
    g.fillStyle = '#f9d992'; g.fillRect(0,0,w,h);
    g.strokeStyle = '#472421'; g.lineWidth = 5;
    g.strokeRect(4,4,w-8,h-8);
    for (const y of [21,235]) for (let x = 16; x < w; x += 32) {
      g.fillStyle = (x & 32) ? '#b53728' : '#105f62';
      g.beginPath(); g.moveTo(x-13,y); g.lineTo(x,y-11); g.lineTo(x+13,y);
      g.lineTo(x,y+11); g.fill();
    }
    // Two facing fish, with striped fins and a flowering stem between them.
    g.translate(256,128);
    for (const side of [1,-1]) {
      g.save(); g.scale(side,1);
      g.fillStyle = '#cf492d';
      g.beginPath(); g.moveTo(38,0); g.quadraticCurveTo(106,-114,188,0);
      g.lineTo(225,-43); g.lineTo(225,43); g.lineTo(188,0);
      g.quadraticCurveTo(106,114,38,0); g.fill(); g.stroke();
      g.fillStyle = '#fff4c4'; g.beginPath(); g.arc(76,-3,12,0,Math.PI*2); g.fill(); g.stroke();
      g.fillStyle = '#311a27'; g.beginPath(); g.arc(74,-3,6,0,Math.PI*2); g.fill();
      for (let x=99;x<167;x+=11) {
        const y=49-Math.abs(x-115)*.54;
        g.beginPath(); g.moveTo(x,-y); g.quadraticCurveTo(x+20,0,x,y); g.stroke();
      }
      g.restore();
    }
    g.fillStyle = '#1d7468';
    for (let i=0;i<8;i++) {
      g.beginPath(); g.ellipse(0,19,7,16,0,0,Math.PI*2); g.fill(); g.stroke();
      g.rotate(Math.PI/4);
    }
  });
  const material = new THREE.MeshStandardMaterial({ map, roughness: .94 });
  material.userData.own = true;
  return new THREE.Mesh(new THREE.PlaneGeometry(3.9,1.95), material);
}

export function buildEntrance(frame, st, bays, S, boardDecal) {
  const b = new Batch(), small = bays === 3, L = bay*bays, D = small ? 6 : 14;
  const junction = st.id === 'SPJ';
  const plaster = junction ? '#efdfc7' : '#f8e4bc', trim = junction ? '#9c5446' : '#a44532', shade = '#303e42';
  const block = (x,y,z,w,h,d,color) =>
    b.add(box(w,h,d), S.plain, x,y,z, 0,0,0, 1,1,1, new THREE.Color(color));
  block(0,.7,-D/2,L+5,1.4,D+5,'#9e9686');
  block(0,3.4,-D/2,L,4,D,plaster);
  block(0,1.72,-D/2,L+.08,.64,D+.08,trim);
  block(0,5.46,-D/2,L+.8,.24,D+.8,'#bdb6a9');
  const panel = st.id === 'MBI' && paintedPanel();
  for (const side of [1,-1]) {
    const face = side===1 ? 0 : -D;
    const at = z => face + side*z;
    block(0,4.93,at(1.12),L+.6,.19,2.7,'#d7c5a8');
    block(0,4.85,at(2.46),L+.6,.28,.13,trim);
    for (let i=0;i<=bays;i++) {
      const x = i*bay-L/2;
      block(x,3.1,at(2.08),.29,3.4,.29,plaster);
      block(x,1.84,at(2.08),.37,.88,.37,trim);
      if (i===bays) continue;
      const k=i-(bays-1)/2, mid=k*bay;
      if (Math.abs(k) <= (small ? 0 : 1)) {
        block(mid,2.94,at(.07),3.8,3.08,.16,shade);
        block(mid,4.51,at(.18),4.1,.18,.42,trim);
      } else if (panel && Math.abs(k)%3 === 0) {
        const mural = panel.clone();
        mural.position.set(mid,3.34,at(.08)); mural.rotation.y = side===1 ? 0 : Math.PI;
        frame.add(mural);
      } else {
        block(mid,3.33,at(.07),2.5,1.65,.16,shade);
        block(mid,2.47,at(.19),2.85,.12,.56,trim);
        for (let j=-3;j<=3;j++) block(mid+j*.31,3.33,at(.17),.045,1.65,.05,'#b6aca0');
      }
    }
    const board = boardDecal([[st.hi,FONT.dev],[st.name.toUpperCase(),FONT.bar]],small?4.8:7,small?1.5:2.2);
    board.position.set(0,small?5.99:7.46,at(.32)); board.rotation.y=side===1 ? 0 : Math.PI;
    frame.add(board);
  }
  const W = small ? 6 : junction ? L : bay*5, H = small ? 1.4 : 3.6;
  block(0,5.5+H/2,-D/2,W,H,D+.46,plaster);
  block(0,5.5+H,-D/2,W+.7,.22,D+1,trim);
  if (!small) for (const x of [-10,-6,6,10]) {
    block(x,7.35,-D/2,3,1.88,D+.55,shade);
    for (const dx of [-1,0,1]) block(x+dx,7.35,-D/2,.09,1.88,D+.6,plaster);
  }
  if (junction) {
    // A long upper office block and shaded central portico on the street.
    for (let i=-12;i<=12;i++) {
      if (Math.abs(i) <= 2) continue;
      const x = i*bay;
      block(x,7.32,-D/2,3.4,1.74,D+.58,shade);
      block(x,7.32,-D/2,.12,1.74,D+.65,plaster);
      block(x,8.25,-D/2,3.8,.15,D+1.4,trim);
    }
    block(0,5.32,-D-3.45,29,.4,6.8,plaster);
    block(0,5.41,-D-6.85,29,.27,.16,trim);
    block(0,.7,-D-4.8,29,1.4,5.1,'#9e9686');
    for (let i=-2.5;i<=2.5;i++) block(i*bay,3.26,-D-6.3,.51,3.72,.51,trim);
  }
  b.build(frame);
  return frame;
}

// Real wall outlines, with inferred floor count, doors, trim and windows.
// Coordinates are in the platform's tangent frame, x along the tracks.
export function mappedOffice(frame, st, S, boardDecal) {
  const b = new Batch(), floors = st.id==='KRBP' ? 1 : st.id==='MFP' ? 2 : 3;
  const cream = new THREE.Color('#eedcc0'), red = new THREE.Color('#9d4030');
  const glass = new THREE.Color('#394e55'), stone = new THREE.Color('#b2a798');
  for (const ring of st.bihar.offices) {
    const outline = new THREE.Shape(ring.map(([x,z])=>new THREE.Vector2(x,-z)));
    const slab = (y,h,c) => b.add(new THREE.ExtrudeGeometry(outline,{depth:h,bevelEnabled:false}),
      S.plain,0,y,0,-Math.PI/2,0,0,1,1,1,c);
    slab(-2,3.4,stone);
    const top = 1.4+4*floors;
    slab(1.4,top-1.4,cream);
    slab(top,.34,red);
    let longest=0, main;
    for (let i=1;i<ring.length;i++) {
      const [x,z]=ring[i-1], [x1,z1]=ring[i];
      const length = Math.hypot(x1-x,z1-z);
      if (length < .1) continue;
      if (length>longest) { longest=length; main=[(x1+x)/2,(z1+z)/2,Math.atan2(z1-z,x1-x)]; }
      const n = Math.floor(length/3.8), angle = -Math.atan2(z1-z,x1-x);
      for (let j=0;j<floors;j++) {
        const y=1.4+4*j;
        b.add(box(length,.22,.54),S.plain,(x+x1)/2,y+3.72,(z+z1)/2,0,angle,0,1,1,1,red);
        for (let k=0;k<n;k++) {
          const t=(k+.5)/n, door=!j && k%4===Math.floor(n/2)%4;
          b.add(box(door?2.9:2.25,door?3:1.8,.13),S.plain,x+(x1-x)*t,y+(door?1.5:2),z+(z1-z)*t,0,angle,0,1,1,1,glass);
          b.add(box(.095,door?3:1.8,.16),S.plain,x+(x1-x)*t,y+(door?1.5:2),z+(z1-z)*t,0,angle,0,1,1,1,stone);
        }
      }
    }
    if (!main) continue;
    const [x,z,a]=main;
    b.add(box(8.25,2.5,.3),S.plain,x,top+1.3,z,0,-a,0,1,1,1,red);
    for (const side of [1,-1]) {
      const sign=boardDecal([[st.hi,FONT.dev],[st.name.toUpperCase(),FONT.bar]],8,2.3);
      sign.position.set(x-side*.17*Math.sin(a),top+1.3,z+side*.17*Math.cos(a));
      sign.rotation.y=-a+(side<0?Math.PI:0);
      frame.add(sign);
    }
  }
  b.build(frame);
  return frame;
}
