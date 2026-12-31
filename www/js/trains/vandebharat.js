// Vande Bharat chair-car trainset. Local +X faces the cab, Y is height above rail.
// The reference profiles are visual approximations within the existing vehicle dimensions.
import { THREE, V3, PI, Batch, box, cyl, panel, extrude, textDecal, decal, sideDecal, FONT, lerp, clamp, smooth, canvasTex, flagDraw } from '../lib/util.js';
import { underframe, gangway, bogieDetails, pivotOffset } from './vbEquipment.js';
import { M, LIT } from '../lib/materials.js';
import { bogieFIAT, makePantograph } from './components.js';
import { makeVehicle, collectDecals } from './vehicle.js';
import { buildVBCab } from './vbCab.js';

export const VB_LIVERIES = {
  blue: { name: 'White and blue (first generation)', base: '#f4f6f5', acc: '#103883', door: '#103883', win: '#04060a', skirt: '#3d4249', text: '#103883', logo: '#103883', roof: '#cfd5db' },
  saffron: { name: 'Saffron and grey (from 2023)', base: '#ef6c22', acc: '#2f343a', door: '#2f343a', win: '#04060a', skirt: '#3d4249', text: '#ffffff', logo: '#ffffff', roof: '#c4cad0' },
};
const HW = 1.62, YB = 1.12, YT = 4.03, X0 = -11.75, XN = 8.35, CHIN = 0.72;
const DOORS = { car: [-10.28, 10.28], dtc: [3.65] };
const CREW = 7.45;
const matCache = new Map();

// Sections in metres above the rail. Monotone Hermite slopes avoid overshoot at
// the tip and keep the cab tangent to the parallel coach sides.
export function profile(points) {
  const slopes = points.slice(1).map(([x,y],i) => (y-points[i][1])/(x-points[i][0]));
  const tangents = points.map((_,i) => {
    const a = slopes[i-1], b = slopes[i];
    if (!i) return b;
    if (i === slopes.length) return a;
    return a*b > 0 ? 2*a*b/(a+b) : 0;
  });
  return x => {
    let i = 0;
    while (i < points.length-2 && x > points[i+1][0]) i++;
    const [x0,y0] = points[i], [x1,y1] = points[i+1], d = x1-x0;
    const t = clamp((x-x0)/d,0,1);
    return lerp(y0,y1,t*t*(3-2*t)) + d*t*(1-t)*((1-t)*tangents[i]-t*tangents[i+1]);
  };
}
const tip = profile([
  [.72,12.04],[.75,12.21],[.85,12.38],[1.02,12.475],[1.19,12.5],
  [1.45,12.445],[1.75,12.29],[2.15,11.94],[2.56,11.49],[3.28,10.61],
  [3.66,10.10],[3.85,9.77],[3.97,9.43],[4.02,9.08],[YT,XN]
]);
const width = profile([
  [.72,1.41],[.79,1.5],[1.12,1.575],[1.42,1.61],[1.8,HW],[3.28,HW],
  [3.54,1.597],[3.73,1.51],[3.87,1.32],[3.96,1.04],[4.01,.63],[4.027,.3],[YT,0]
]);
const back = y => XN + 1.94*smooth(1.12,1.08,y) + .43*clamp((YB-y)/.4,0,1);
const plan = t => 1-(1-Math.cos(t))**2.65;
// Trim the lower fairing at the wheel cutout without changing the front curvature.
const edgeAngle = y => y>=YB ? PI/2 : Math.acos(1-((tip(y)-back(y))/(tip(y)-XN))**(1/2.65));
function nose(t,y) {
  return new V3(lerp(XN,tip(y),plan(t)),y,width(y)*Math.sin(t));
}
const frontAngle = (z,y) => Math.asin(clamp(z/width(y),-1,1));
function sideAngle(x,y) {
  let lo = 0, hi = PI/2;
  for (let i=0;i<18;i++) {
    const t = (lo+hi)/2;
    if (nose(t,y).x > x) lo=t; else hi=t;
  }
  return (lo+hi)/2;
}
function grid(cols,rows,sample) {
  const xyz=[], uv=[], idx=[];
  for (let j=0;j<=rows;j++) for(let i=0;i<=cols;i++) {
    const [p,u,v] = sample(i/cols,j/rows,j);
    xyz.push(p.x,p.y,p.z); uv.push(u,v);
    if (i && j) {
      const a=j*(cols+1)+i, b=a-cols-1;
      idx.push(b-1,b,a,a,a-1,b-1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const levels = [YB,1.2,1.3,1.42,1.6,1.8,3.28,3.42,3.54,3.64,3.73,3.8,3.87,3.92,3.96,3.99,4.01,4.02,4.027,YT];
const section = [...levels.map(y=>[width(y),y]),...levels.slice(0,-1).reverse().map(y=>[-width(y),y])];
function endCap(x,sign) {
  const shape = new THREE.Shape(section.map(([z,y])=>new THREE.Vector2(z,y)));
  return new THREE.ShapeGeometry(shape).rotateY(sign*PI/2).translate(x,0,0);
}
function paintMaterial(key,tex) {
  const mat=new THREE.MeshPhysicalMaterial({map:tex,roughness:.31,metalness:.045,clearcoat:.52,clearcoatRoughness:.21,side:THREE.DoubleSide});
  matCache.set(key,mat);
  return mat;
}
function coachPaint(lv,driving) {
  const key=lv.name+driving;
  if(matCache.has(key)) return matCache.get(key);
  const end=driving?XN:-X0;
  const tex=canvasTex(2048,512,(c,w,h)=>{
    c.scale(w/(end-X0),-h/(YT-YB)); c.translate(-X0,-YT);
    const rect=(x,y,dx,dy,color)=>{c.fillStyle=color;c.fillRect(x,y,dx,dy)};
    rect(-12,1,24,3.2,lv.base);
    rect(-12,3.91,24,.2,lv.roof);
    rect(-12,3.64,24,.22,lv.acc);
    rect(-12,3.60,24,.017,lv.win);
    rect(-12,1.7,24,driving ? .13 : .17,lv.acc);
    rect((driving?-4.5:0)-.5,1.66,1,.24,lv.base);
    if(!driving){
      rect(-12,1.68,1.72,.22,lv.base);
      rect(10.28,1.68,1.72,.22,lv.base);
      rect(-7.35,1.65,2.79,.27,lv.base);
    }
    rect(-12,1.12,24,.06,'#b9babc');
    if(driving) {
      rect(CREW-.435,1.24,.87,2.2,lv.base);
      rect(CREW+.44,1.69,.5,.15,'#087449');
    }
    for (const x of driving?DOORS.dtc:DOORS.car) {
      const w=driving?1.04:1.23;
      rect(x-w/2,1.173,w,2.373,lv.door);
    }
  });
  return paintMaterial(key,tex);
}

// The paint and the fittings share one projection. Draw the visor and lamp
// surrounds in front elevation, and the cab windows in profile.
function facePaint(lv) {
  const key=lv.name+'face';
  if(matCache.has(key)) return matCache.get(key);
  const tex=canvasTex(2048,1536,(c,w,h)=>{
    c.fillStyle=lv.base; c.fillRect(0,0,w,h);
    c.translate(w/2,h); c.scale(w/PI,-h/(YT-CHIN)); c.translate(0,-CHIN);
    const trace=(pts,fill,stroke,line=.005,angle=frontAngle)=>{
      c.beginPath();
      pts.forEach(([x,y],i)=>{
        if(!i){c.moveTo(angle(x,y),y);return;}
        const [a,b]=pts[i-1];
        const n=Math.max(2,Math.ceil(Math.hypot(x-a,y-b)*55));
        for(let k=1;k<=n;k++){
          const yy=lerp(b,y,k/n);
          c.lineTo(angle(lerp(a,x,k/n),yy),yy);
        }
      });
      if(fill){c.closePath();c.fillStyle=fill;c.fill();}
      if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke();}
    };
    const symmetrical=(points,color)=>trace([...points,...points.slice().reverse().map(([x,y])=>[-x,y])],color);
    const glass='#101b2a', seam='#737782';
    for(const s of [1,-1]) {
      c.save(); c.scale(s,1);
      const inner=[[.77,.72],[.785,1.25],[.84,1.62],[.95,2.12],[1.12,2.62],[1.24,3.12],[1.25,3.4],[1.18,3.62],[1.04,3.81],[.82,3.94],[.50,4.00]];
      const outer=[[.59,4],[.98,3.94],[1.23,3.81],[1.385,3.62],
        ...[[10.05,3.4],[10.53,3.03],[11.08,2.57],[11.48,2.2],[11.82,1.86],[12.02,1.57],[12.10,1.31],[12.10,1.12],[12.04,.98],[11.93,.87],[11.74,.78],[11.55,.72]].map(([x,y])=>[nose(sideAngle(x,y),y).z,y])];
      trace([...inner,...outer],lv.acc);
      trace([[.84,1.6],[.968,2.08],[1.088,2.48],[1.25,2.50],[1.417,2.57],[1.39,2.38],[1.31,2.11],[1.24,1.97],[.84,1.6]],'#111b28','#e5e7e9',.009);
      trace([[.986,1.88],[1.03,2.15],[1.123,2.42],[1.348,2.48],[1.28,2.19],[1.19,2.04]],'#253449');
      trace([[8.35,3.64],[8.35,3.86],[8.53,3.85],[8.69,3.62]],lv.acc,null,0,sideAngle);
      trace([[8.35,1.69],[8.35,1.84],[10.84,1.84],[11.07,1.69]],'#087449',null,0,sideAngle);
      trace([[8.62,3.36],[8.68,3.4],[9.47,3.42],[10.58,2.47],[10.51,2.45],[9.03,2.64],[8.96,2.7],[8.62,3.36]],'#101721','#6b7380',.009,sideAngle);
      const side=c.createLinearGradient(0,2.46,0,3.4);
      side.addColorStop(0,'#192935');side.addColorStop(.68,'#445968');side.addColorStop(1,'#243441');
      trace([[8.76,3.31],[9.43,3.33],[10.31,2.56],[9.08,2.72]],side,null,0,sideAngle);
      trace([[8.84,3.25],[9.24,3.28],[9.95,2.67],[9.66,2.7]],'#a6bfce24',null,0,sideAngle);
      c.restore();
    }
    symmetrical([[0,3.997],[.42,3.977],[.67,3.921],[.89,3.8],[1.035,3.635],[1.093,3.46],[1.089,3.27],[1.03,2.99],[.918,2.63],[.805,2.30],[.63,2.35],[.35,2.382],[0,2.39]],glass);
    trace([[-.88,1.54],[0,1.53],[.88,1.54]],null,seam);
    trace([[0,.72],[0,1.53]],null,seam);
    trace([[-.97,2.01],[-.64,2.07],[0,2.1],[.64,2.07],[.97,2.01]],null,seam);
    trace([[-.64,2.07],[-.67,2.29],[-.64,2.33],[0,2.37],[.64,2.33],[.67,2.29],[.64,2.07]],null,seam);
    trace([[0,2.1],[0,2.38]],null,seam);
    trace([[-1.44,3.35],[0,3.4],[1.44,3.35]],null,'#080f1d',.004);
    trace([[-.98,3.65],[0,3.69],[.98,3.65]],null,'#080f1d',.004);
    symmetrical([[0,3.962],[.22,3.948],[.29,3.74],[0,3.74]],'#060d15');
    symmetrical([[0,3.922],[.155,3.918],[.188,3.776],[0,3.776]],'#384452');
  });
  return paintMaterial(key,tex);
}
function buildShell(H,b,lv,driving,base) {
  const end=driving?XN:-X0;
  const add=(geo,mat)=>{
    const mesh=new THREE.Mesh(geo,mat);
    mesh.castShadow=mesh.receiveShadow=true;
    H.add(mesh);
  };
  const paint=coachPaint(lv,driving);
  for(const s of [-1,1]){
    add(grid(1,levels.length-1,(u,v,j)=>{
      const y=levels[j], f=s>0?u:1-u;
      return [new V3(lerp(X0,end,f),y,s*width(y)),f,(y-YB)/(YT-YB)];
    }),paint);
  }
  b.add(endCap(X0,-1),base);
  if(!driving)b.add(endCap(end,1),base);
  b.add(box(end-X0,.09,3.12),M.dark,(end+X0)/2,YB-.044,0);
  if(!driving)return;

  const heights=[CHIN,.73,.74,.75,.77,.79,.82,.85,.9,.96,1.02,1.08,1.1,1.12];
  for(let i=1;i<76;i++)heights.push(lerp(YB,3.95,i/75));
  heights.push(3.96,3.97,3.985,4,4.01,4.02,4.027,YT);
  const cols=100;
  add(grid(cols,heights.length-1,(u,v,j)=>{
    const y=heights[j];
    const t=(1-2*u)*edgeAngle(y);
    return [nose(t,y),.5-t/PI,(y-CHIN)/(YT-CHIN)];
  }),facePaint(lv));
  // Close the chin underneath and return the fairing to the underframe.
  b.add(grid(cols,1,(u,v)=>{
    const p=nose((2*u-1)*edgeAngle(CHIN),CHIN);
    if(!v)p.x=back(CHIN);
    return [p,u,v];
  }),base);
  b.add(grid(1,13,(u,v,j)=>{
    const y=heights[j];
    return [new V3(back(y),y,(2*u-1)*width(y)*Math.sin(edgeAngle(y))),u,v];
  }),base);
}

function cabFittings(H,b,lv,base,reversed) {
  const point=(z,y,lift=0)=>{
    const p=nose(frontAngle(z,y),y);
    p.x+=lift;
    return p;
  };
  // Bend glass, sign and printed artwork around the shell, including the
  // compound curve over the removable centre panel.
  function patch(mesh,y0,y1,half,lift) {
    mesh.geometry.dispose();
    mesh.geometry=grid(36,22,(u,v)=>{
      const y=lerp(y0,y1,v);
      return [point((1-2*u)*half(v),y,lift),u,v];
    });
    H.add(mesh);
  }
  const pane=v=>lerp(.745,.935,v)-.027*(1-smooth(0,.045,Math.min(v,1-v)));
  patch(new THREE.Mesh(undefined,M.black),2.53,3.35,v=>pane(v)+.032,.012);
  patch(new THREE.Mesh(undefined,cabGlassMat()),2.56,3.32,pane,.022);
  patch(destDecal(),3.43,3.635,()=>.59,.016);
  patch(badgeDecal(),1.94,2.275,()=>.17,.012);
  patch(frontLogoDecal(lv),1.596,1.944,()=>.5,.012);

  function lamp(z,y,r,mat) {
    const p=point(z,y,y<3 ? .023 : .014);
    const normal=point(z,y+.002).sub(point(z,y-.002)).cross(point(z+.002,y).sub(point(z-.002,y))).normalize();
    // Projector lenses point ahead inside recessed, raked bezels.
    if(y<3) normal.lerp(new V3(1,0,0),.32).normalize();
    const angle=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0,1,0),normal));
    for(const [radius,h,off,m] of [[r*1.26,.051,-.012,M.dark],[r*1.11,.015,.015,M.chrome],[r*.94,.011,.021,mat]]) {
      const q=p.clone().addScaledVector(normal,off);
      b.add(cyl(radius,h,20),m,q.x,q.y,q.z,angle.x,angle.y,angle.z);
    }
  }
  const led=reversed?M.black:M.lens;
  lamp(0,3.843,.044,M.dark);
  for(const s of [-1,1]){
    for(const y of [3.805,3.881])lamp(s*.108,y,.036,led);
    lamp(s*.78,3.535,.058,doorGlassMat());
    lamp(s*1.202,2.305,.056,led);
    lamp(s*1.174,2.201,.055,led);
    lamp(s*1.095,2.015,.055,reversed?M.lensRed:M.lens);
    // Double pantograph wiper arms, blade, pivots and linkage.
    for(const offset of [0,.061]){
      const foot=point(s*(.345+offset),2.414,.042);
      const knee=point(s*(.677+offset),2.995,.067);
      b.rod(foot,knee,.014,M.black,8);
      b.rod(foot,point(s*(.39+offset),2.49,.053),.024,M.dark,8);
      b.rod(knee,point(s*.762,2.995,.07),.014,M.black,8);
    }
    b.rod(point(s*.709,2.61,.044),point(s*.779,3.24,.043),.012,M.black,8);

    const mark=sideLogoDecal(lv);
    mark.geometry.dispose();
    mark.geometry=grid(28,8,(u,v)=>{
      const x=9.61+s*(u-.5)*2.3, y=1.86+v*.575;
      const p=nose(s*sideAngle(x,y),y);
      p.z+=s*.01;
      return [p,u,v];
    });
    H.add(mark);
  }

  // Swept lower pilot, narrow dark joint and raised centre clearance.
  const lip=(u,v)=>{
    const a=u*2-1, r=Math.abs(a);
    const y=lerp(.218+.059*(1-smooth(.54,.61,r))+.08*r**5,.686,v);
    return new V3(11.9+.162*(1-v)**2-.375*r*r,y,a*lerp(1.25,1.42,v));
  };
  b.add(grid(60,4,(u,v)=>[lip(1-u,v),u,v]),base);
  for(const v of [0,1]) b.add(grid(60,1,(u,t)=>{
    const p=lip(v?u:1-u,v);
    p.x=lerp(p.x,10.83,t);
    return [p,u,t];
  }),base);
  for(const s of [0,1])b.add(grid(1,4,(u,v)=>{
    const p=lip(s,v); p.x=lerp(10.83,p.x,s?u:1-u);
    return [p,u,v];
  }),base);
  for (const u of [.22,.5,.78]) {
    for(let j=0;j<4;j++){
      const a=lip(u,j/4), c=lip(u,(j+1)/4);
      a.x+=.003; c.x+=.003;
      b.rod(a,c,.004,M.midGrey,5);
    }
  }
  b.add(box(1.09,.056,2.5),M.black,11.1,.707,0);
  b.add(grid(60,1,(u,v)=>{
    const p=lip(1-u,1);p.y+=v*.052; p.x-=.028; p.z*=.988;
    return [p,u,v];
  }),M.black);
}
let WIN = null, CAB_WIN = null, DOOR_GLASS = null;
export function glazedPanel(w,h,r) {
  const g=panel(w,h,r), p=g.attributes.position, uv=g.attributes.uv;
  for(let i=0;i<p.count;i++) uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);
  return g;
}
function winGeo(w,view=0,mirror=false) {
  const g=glazedPanel(w,.847,.058), uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++) {
    const u=uv.getX(i);
    uv.setX(i,(view+.005+.99*(mirror?1-u:u))/4);
  }
  return g;
}

// Perspective interior behind the smoked glass. A small shared texture lets
// all cars retain their seat rows and lighting at the distant train LOD.
export function winMat() {
  if (WIN) return WIN;
  const t=canvasTex(2048,224,(c,atlasWidth,h)=>{
    const w=atlasWidth/4;
    for(let view=0;view<4;view++){
      c.save(); c.translate(w*view,0); c.beginPath(); c.rect(0,0,w,h); c.clip();
      const g=c.createLinearGradient(0,0,0,h);
      for(const [pos,col] of [[0,'#0a131d'],[.24,'#5d6b66'],[.27,'#253a40'],[.65,'#376367'],[1,'#071521']])g.addColorStop(pos,col);
      c.fillStyle=g;c.fillRect(0,0,w,h);
      c.fillStyle='#122731';c.fillRect(35,54,442,10);
      c.fillStyle='#203640';c.fillRect(182,75,148,120);
      c.fillStyle='#28494d';c.fillRect(189,80,134,115);
      for(const s of [1,-1]){
        c.save();
        if(s<0){c.translate(w,0);c.scale(-1,1);}
        c.fillStyle='#0c1e26';c.beginPath();c.moveTo(0,0);c.lineTo(112,72);c.lineTo(112,224);c.lineTo(0,224);c.fill();
        c.fillStyle='#efe4b2';c.shadowBlur=11;c.shadowColor='#efde90';c.fillRect(62,25,181,6);c.shadowBlur=0;
        c.fillStyle='#a6af98';c.fillRect(106,46,135,3);
        // Shift the rows away from the aisle as the viewing angle changes.
        const rows=[
          [[142,101,.57],[96,104,.74],[48,109,.9],[0,114,1.02]],
          [[134,116,.64],[81,110,.76],[18,109,1.07]],
          [[171,99,.65],[114,101,.88],[40,106,1.16]],
          [[148,89,.86],[64,95,1.19]]
        ][view];
        for(const [x,y,k] of rows){
          c.save();c.translate(x+s*[0,57,31,7][view],y);c.scale(k*(view===3?1.24:1),k);
          c.fillStyle='#06152a';c.beginPath();c.roundRect(-8,1,65,157,16);c.fill();
          const seat=c.createLinearGradient(0,0,51,0);
          seat.addColorStop(0,'#0a2346');seat.addColorStop(.69,view===3?'#9c6638':'#15509a');seat.addColorStop(1,'#071a34');
          c.fillStyle=seat;c.beginPath();c.roundRect(-4,1,53,151,15);c.fill();
          c.fillStyle=view===3?'#e8ca94':'#427c9b';c.beginPath();c.roundRect(28,3,17,48,7);c.fill();
          c.fillStyle='#c2c796';c.fillRect(43,11,3,32);
          c.strokeStyle='#06142c';c.lineWidth=4;c.strokeRect(1,54,40,94);
          c.restore();
        }
        c.restore();
      }
      const shine=c.createLinearGradient(0,0,w,h);
      for(const [k,col] of [[0,'#bbdeff28'],[.39,'#adcdf200'],[.54,'#c5edff13'],[.99,'#0e1a2807']]) shine.addColorStop(k,col);
      c.fillStyle=shine;c.fillRect(0,0,w,h);
      c.restore();
    }
  });
  WIN=new THREE.MeshPhysicalMaterial({map:t,color:0x36393c,roughness:.28,metalness:.42,clearcoat:.12,clearcoatRoughness:.2,emissive:0xffffff,emissiveMap:t,emissiveIntensity:0});
  WIN.userData.litScale=.17;LIT.add(WIN);
  return WIN;
}
let entryGlass;
export function entryMaterial() {
  if(entryGlass)return entryGlass;
  const map=canvasTex(128,256,(c,w,h)=>{
    const grad=c.createLinearGradient(0,0,0,h);
    grad.addColorStop(0,'#13222c');grad.addColorStop(.15,'#80b2b6');grad.addColorStop(.53,'#29636e');grad.addColorStop(1,'#102838');
    c.fillStyle=grad;c.fillRect(0,0,w,h);
    c.fillStyle='#112c37';c.fillRect(11,32,5,220);c.fillRect(78,30,3,211);c.fillRect(100,63,7,178);
    c.fillStyle='#dfedde';c.fillRect(34,26,58,4);
    c.fillStyle='#abbec4';c.fillRect(82,119,4,44);
  });
  entryGlass=new THREE.MeshStandardMaterial({map,color:0x28292a,metalness:.4,roughness:.28});
  return entryGlass;
}
function cabGlassMat() {
  if (CAB_WIN) return CAB_WIN;
  const t = canvasTex(256, 192, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#182b42'); g.addColorStop(0.55, '#476178'); g.addColorStop(1, '#101e29');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255, 224, 170, 0.10)'; c.fillRect(w * 0.40, 14, w * 0.20, 7);
    for (const sx of [w * 0.26, w * 0.62]) {
      c.fillStyle = 'rgba(14, 36, 68, 0.16)'; c.beginPath(); c.roundRect(sx, h * 0.54, w * 0.14, h * 0.32, 8); c.fill();
    }
    const r = c.createLinearGradient(0, 0, w, h); r.addColorStop(0, 'rgba(255,255,255,.15)'); r.addColorStop(0.45, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(180,210,245,.09)');
    c.fillStyle = r; c.fillRect(0, 0, w, h);
  });
  CAB_WIN = new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.03, metalness: 0.16, clearcoat: 1, clearcoatRoughness: 0.02, color: 0xffffff });
  return CAB_WIN;
}
function doorGlassMat() {
  if (DOOR_GLASS) return DOOR_GLASS;
  DOOR_GLASS = new THREE.MeshPhysicalMaterial({ color: 0x090d12, roughness: 0.12, metalness: 0.18, clearcoat: 1, clearcoatRoughness: 0.02 });
  return DOOR_GLASS;
}
function wordmark(c,lv) {
  c.save();
  c.translate(450,0);
  c.transform(1,0,-.13,1,20,0);
  c.fillStyle=lv.logo; c.textAlign='center';
  c.font=`800 185px ${FONT.dev}`;
  c.fillText('वंदे भारत',0,169,795);
  c.font='italic 700 76px Arial';
  c.fillText('EXPRESS',175,267,373);
  for (const [y,col] of [[0,'#ff8715'],[36,'#087d3a']]) {
    c.fillStyle=col; c.beginPath();
    c.moveTo(-414,262+y);
    c.bezierCurveTo(-259,155+y,-178,294+y,-34,218+y);
    c.bezierCurveTo(-176,339+y,-245,194+y,-414,262+y);
    c.fill();
  }
  c.restore();
}
function frontLogoDecal(lv) {
  return decal(900,320,c=>wordmark(c,lv),.35);
}
function sideLogoDecal(lv,scale=.54) {
  return decal(900,360,c=>{
    c.fillStyle=lv.logo;
    c.beginPath(); c.moveTo(620,25);
    c.bezierCurveTo(250,-22,16,110,20,214);
    c.bezierCurveTo(24,266,90,295,219,306);
    c.bezierCurveTo(-49,242,185,5,620,25);
    c.fill();
    c.translate(166,75); c.scale(.8,.89); wordmark(c,lv);
  },scale);
}
function badgeDecal(scale=.24) {
  return decal(384,384,c=>{
    c.translate(192,192);
    const gold='#ffde85', red='#b31c23';
    function circle(r,color){
      c.fillStyle=color; c.beginPath(); c.arc(0,0,r,0,2*PI); c.fill();
    }
    circle(190,gold); circle(185,red); circle(132,gold); circle(125,red); circle(120,gold);
    c.fillStyle=red; c.font='bold 125px Georgia'; c.textAlign='center'; c.fillText('IR',0,38);
    c.lineWidth=7; c.strokeStyle=red;
    for(const y of [56,75]){c.beginPath();c.moveTo(-70,y);c.lineTo(70,y);c.stroke();}
    c.fillStyle=gold; c.font='bold 32px Arial'; c.textBaseline='middle';
    const name='INDIAN RAILWAYS';
    for(let i=0;i<name.length;i++){
      c.save(); c.rotate((i-7)*.195); c.fillText(name[i],0,-157); c.restore();
    }
    c.font=`700 32px ${FONT.dev}`; c.fillText('भारतीय रेल',0,154,130);
  },scale);
}
function destDecal(txt = 'Vande Bharat', scale = 0.21) {
  return decal(768, 140, (c, w, h) => {
    c.fillStyle = '#04060a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ff9e24'; c.font = `600 117px ${FONT.bar}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = '#ff8a00'; c.shadowBlur = 12; c.fillText(txt, w / 2, h * 0.54,w*.92);
    c.globalAlpha = 0.16; c.fillStyle = '#000'; for (let x = 0; x < w; x += 6) c.fillRect(x, 0, 2, h); for (let y = 0; y < h; y += 6) c.fillRect(0, y, w, 2);
  }, scale, { emissive: true });
}
export function buildVBCar(kind, liveryId = 'blue', label = 'C2', reversed = false) {
  const lv = VB_LIVERIES[liveryId] || VB_LIVERIES.blue;
  const driving = kind === 'DTC';
  const group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const H = new THREE.Group(); body.add(H);
  const b = new Batch();
  const base = new THREE.MeshPhysicalMaterial({ color: lv.base, roughness: .3, clearcoat: .5, side: THREE.DoubleSide });
  base.userData.own = true;
  buildShell(H,b,lv,driving,base);
  for (const end of driving ? [-1] : [-1,1]) gangway(b,end,base,entryMaterial(),glazedPanel);

  if (driving) {
    cabFittings(H,b,lv,base,reversed);

    // Horns, cab equipment and antennae.
    b.add(box(1.3, 0.12, 1.15), M.midGrey, 8.2, YT + 0.02, 0);
    for (let k = 0; k < 6; k++) b.add(box(0.03, 0.10, 1.05), M.grey, 7.68 + k * 0.20, YT + 0.04, 0);
    for (const z of [-0.66, 0.66]) {
      b.add(new THREE.LatheGeometry([new THREE.Vector2(0.025, 0), new THREE.Vector2(0.03, 0.22), new THREE.Vector2(0.063, 0.34), new THREE.Vector2(0.092, 0.42), new THREE.Vector2(0.08, 0.42), new THREE.Vector2(0.0, 0.32)], 16), M.black, 9.10, YT + 0.105, z, 0, z > 0 ? -0.15 : 0.15, -PI / 2);
      b.add(box(.19,.21,.125), M.dark, 9.14, YT-.01, z);
    }
    for (const z of [-0.22, 0.22]) b.add(box(.28,.133,.08),M.black,9.23,YT-.005, z);
    b.add(box(0.36, 0.06, 0.24), M.dark, 7.0, YT + 0.03, 0.6); b.add(cyl(0.012, 0.3, 6), M.dark, 7.0, YT + 0.2, 0.6);
    b.add(cyl(0.09, 0.06, 14), M.white, 6.6, YT + 0.04, -0.6);

    // Crew door (white, black-tinted glass, grab rails) + standalone front square black-tinted window + 'ICF' + side flag
    for (const s of [-1, 1]) {
      const z = s * HW, ry = s > 0 ? 0 : PI, cx = CREW;
      for (const x of [cx - 0.36, cx + 0.36]) b.add(box(0.012, 2.05, 0.036), M.dark, x, 2.32, z + s * 0.006);
      b.add(box(0.72, 0.012, 0.036), M.dark, cx, 3.35, z + s * 0.006); b.add(box(0.72, 0.012, 0.036), M.dark, cx, 1.3, z - s * 0.006);
      b.add(panel(0.438, 1.015, 0.06), M.rubber, cx, 2.72, z + s * 0.004, 0, ry); b.add(glazedPanel(.38,.946,.05), entryMaterial(), cx, 2.72, z + s * 0.008, 0, ry);
      b.add(box(.42,.026,.024),M.steel,cx,2.66,z+s*.023);
      b.add(box(.31,.075,.026),M.dark,cx,3.28,z+s*.014);
      b.add(box(.033,.14,.046),M.chrome,cx-.26,2.04,z+s*.02);
      for (const x of [cx - 0.48, cx + 0.48]) { b.rod(new V3(x, 1.5, z + s * 0.06), new V3(x, 3.0, z + s * 0.06), 0.014, M.steel, 6); for (const y of [1.5, 3.0]) b.add(cyl(0.01, 0.06, 6), M.steel, x, y, z + s * 0.03, PI / 2); }
      for (const y of [0.62, 0.92]) b.add(box(0.55, 0.03, 0.22), M.steel, cx, y, s * 1.44);
      for (const x of [cx - 0.29, cx + 0.29]) b.add(box(0.03, 0.64, 0.22), M.midGrey, x, 0.86, s * 1.44);
      b.add(panel(1.53, 0.90, 0.07), M.rubber, 5.45, 2.66, z + s * 0.005, 0, ry);
      b.add(winGeo(1.40), winMat(), 5.45, 2.66, z + s * 0.008, 0, ry);

    }
    sideDecal(H, textDecal('ICF', `700 80px ${FONT.bar}`, lv.text, .205), 6.49, 2.78, HW);
    sideDecal(H, textDecal('ICF', `700 80px ${FONT.bar}`, lv.text, 0.15), 4.42, 2.24, HW);
    sideDecal(H, badgeDecal(0.4), -4.5, 1.84, HW);
  }

  const doorsX = driving ? DOORS.dtc : DOORS.car;
  for (const s of [-1,1]) {
    const z=s*HW, ry=s>0?0:PI;
    const bandWidth=driving?14.08:18.19;
    b.add(panel(bandWidth,driving ? .94:1.017,.09),M.black,driving?-4.255:0,2.66,z+s*.003,0,ry);
    const count=driving?4:7;
    for(let i=0;i<count;i++) {
      const x=driving?lerp(-9.52,1.01,i/3):lerp(-6.89,7.87,i/6);
      const w=driving?3.26:1.986;
      b.add(panel(w+.087,.902,.071),M.black,x,2.66,z+s*.005,0,ry);
      const view=/^E/.test(label)?3:[1,2,0,1,0,2,1][i];
      b.add(winGeo(w,view,(i<count/2)===(s<0)),winMat(),x,2.66,z+s*.009,0,ry);
    }
    if(!driving){
      b.add(panel(.677,.782,.048),M.dark,-8.598,2.66,z+s*.008,0,ry);
      for(let i=0;i<12;i++) b.add(box(.614,.024,.018),M.black,-8.598,2.344+i*.057,z+s*.023);
      for(const x of [-9.328,-1.04,1.04,9.328]) {
        b.add(cyl(.064,.052,10),M.midGrey,x,3.38,z+s*.019,PI/2);
        b.add(cyl(.037,.056,10),M.black,x,3.38,z+s*.03,PI/2);
      }
    }
    for(const d of doorsX) {
      const half=driving ? .52:.615;
      for(const dx of [-half,half]){
        b.add(box(.023,2.35,.045),M.rubber,d+dx,2.352,z+s*.002);
        b.add(box(.038,.172,.035),M.brass,d+dx*.83,2.036,z+s*.033);
      }
      b.add(box(2*half,.026,.045),M.black,d,3.535,z+s*.002);
      b.add(box(2*half,.053,.076),M.steel,d,1.171,z-s*.022);
      b.add(panel(.58,1.035,.088),M.black,d,2.683,z+s*.012,0,ry);
      b.add(glazedPanel(.494,.939,.064),entryMaterial(),d,2.683,z+s*.02,0,ry);
      b.add(box(.37,.031,.018),M.midGrey,d,3.073,z+s*.031);
      if(driving)b.add(box(.019,2.302,.018),M.black,d,2.349,z+s*.039);
    }
    b.add(box(driving?19.9:23.44,.036,.042),M.midGrey,driving?-1.7:0,1.138,s*1.561);
  }

  const acUnit = (x) => {
    const fairing=[[-1.875,-.081],[-1.83,.091],[-1.72,.201],[-1.54,.26],[1.54,.26],[1.72,.201],[1.83,.091],[1.875,-.081]];
    b.add(extrude(fairing,2.06,0),M.roofGrey,x,YT,-1.03);
    b.add(box(3.77,.067,2.14),M.grey,x,YT-.041,0);
    // every layer stands well clear of the one below: faces at (nearly) the same height flicker
    b.add(box(2.87,.05,1.94),M.midGrey,x,YT+.262,0);
    for (const dx of [-0.92, 0, 0.92]) {
      b.add(cyl(.397,.03,24),M.roofGrey,x+dx,YT+.297,0);
      b.add(cyl(.365,.03,24),M.black,x+dx,YT+.312,0);
      b.add(cyl(.078,.05,12),M.midGrey,x+dx,YT+.337,0);
      for (let k=0;k<8;k++) b.add(box(.706,.014,.02),M.midGrey,x+dx,YT+.343+k*.0004,0,0,k*PI/8);
      for (const z of [-.66,.66]) {
        b.add(box(.78,.04,.38),M.black,x+dx,YT+.291,z);
        for (let i=-3;i<=3;i++) b.add(box(.03,.03,.37),M.midGrey,x+dx+i*.10,YT+.314,z);
      }
    }
    for(const s of [-1,1]){
      const dir=x>0?1:-1;
      const vent=x+dir*.69;
      b.add(box(1.59,.179,.04),M.dark,vent,YT+.108,s*1.034);
      for(let i=0;i<18;i++) b.add(box(.024,.18,.04),M.midGrey,vent-.73+i*.086,YT+.109,s*1.054);
      b.add(box(1.58,.02,.05),M.midGrey,vent,YT+.113,s*1.061);
      for(const d of [.19,.95,1.53]) {
        b.add(box(.024,.235,.04),M.grey,x-dir*d,YT+.096,s*1.028);
        b.add(box(.062,.037,.05),M.steel,x-dir*d,YT+.066,s*1.046);
      }
    }
  };
  for(const x of driving?[-9.22,2.11]:[-9.073,9.073]) acUnit(x);
  for(let k=-6;k<=6;k++){
    const z=k*.152;
    b.add(box(driving?19.5:23,.05,.05),M.midGrey,driving?-1.56:0,YT-.003-.0615*z*z,z);
  }
  for(const x of driving?[-5.6,-1.4]:kind==='TC'?[-4.26,4.92]:[-4.29,0,4.29]){
    b.add(box(.862,.069,.926),M.grey,x,YT+.025,0);
    b.add(box(.824,.048,.88),M.roofGrey,x,YT+.075,0);
    for(const d of [-1,1]) for(const s of [-1,1])b.add(box(.049,.022,.049),M.steel,x+d*.347,YT+.105,s*.375);
  }

  underframe(b,kind,doorsX);
  b.build(H);

  const pantos = [];
  if (kind === 'TC' || driving) {
    const redPantoMat = new THREE.MeshStandardMaterial({ color: '#c92323', roughness: .36, metalness: .35 });
    redPantoMat.userData.own = true;
    const mount = driving ? 5.71 : 2.2;
    const p = makePantograph(YT - 0.065, {armMat:redPantoMat,insulH:.193});
    p.group.position.x = mount;

    p.target = reversed ? 0 : 1;
    p.set(p.target); H.add(p.group);
    if (!reversed) pantos.push(p);
    const rb = new Batch();
    rb.add(box(2.85,.055,1.62),M.midGrey,mount,YT+.007,0);
    for (const z of [-.67,.67]) rb.add(box(2.86,.06,.055),M.steel,mount,YT+.055,z);
    for (const dx of [-1.2,1.21]) rb.add(box(.36,.19,.47),M.grey,mount+dx,YT+.1,.4);
    rb.add(cyl(.024,2.53,8),M.copper,mount,YT+.155,-.5,0,0,PI/2);
    rb.build(H);
  }

  const sequence = /^E/.test(label) ? 14 : 0;
  const num = 'भा रे  IR ' + (235014 + sequence + (Number(String(label).slice(1)) || 1));
  if (!driving) {
    sideDecal(H, textDecal(num, `700 84px ${FONT.dev}`, lv.text, .296), -5.95, 3.384, HW);
    sideDecal(H, decal(360, 120, (c, w, h) => {
      c.fillStyle = '#080b10'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffb22e'; c.font = `800 84px ${FONT.bar}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, w / 2, h * 0.54);
    }, .352), 0, 3.398, HW);
    sideDecal(H, sideLogoDecal(lv, .666), -5.95, 1.794, HW);
    sideDecal(H, badgeDecal(.566), 0, 1.786, HW);
    sideDecal(H, decal(300, 200, flagDraw, .245), -11.324, 3.268, HW);
    sideDecal(H, decal(300, 200, flagDraw, .245), 11.324, 3.268, HW);
  } else {
    sideDecal(H,decal(320,112,(c,w,h)=>{
      c.fillStyle='#111c27'; c.fillRect(0,0,w,h);
      c.textAlign='center'; c.fillStyle='#ffb437'; c.font=`700 74px ${FONT.bar}`;
      c.fillText(label,w/2,82,w*.92);
    },.234),-.8,3.35,HW);
    sideDecal(H, decal(300, 200, flagDraw, 0.18), 8.14, 3.34, HW);
    sideDecal(H, textDecal(num, `700 80px ${FONT.dev}`, lv.text, 0.14), -4.5, 3.24, HW);
  }

  const motor = kind === 'MC';
  const bogies = [{ ...bogieFIAT({ motor, dir: -1 }), x: pivotOffset(driving) }, { ...bogieFIAT({ motor }), x: -pivotOffset(driving) }];
  for (const bg of bogies) bogieDetails(bg);
  const v = makeVehicle({ group, body, bogies, length: driving ? 25.0 : 24.0, mass: motor ? 58 : 50, kind: driving ? 'dtc' : 'car', pantos, name: 'Vande Bharat ' + kind, cab: driving && !reversed ? { x: 8.86, y: 2.95, pitch: -0.2, yaw: -0.13, fov: 66 } : null });
  if (driving && !reversed) v.cabKit = () => { const kit = buildVBCab({ nose, sideAngle, frontAngle, width, YT, XN }); kit.root.position.x = -0.5; return kit; }; // interior, built for the train the player drives
  v.decals = collectDecals(body);
  v.doors = doorsX.slice();
  if (reversed) { v.orientation = -1; H.rotation.y = PI; v.doors = doorsX.map((d) => -d); }
  if (driving) { H.position.x = reversed ? 0.5 : -0.5; v.doors = v.doors.map((d) => d + (reversed ? 0.5 : -0.5)); }
  return v;
}
