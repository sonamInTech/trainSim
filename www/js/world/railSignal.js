// Indian Railways three-aspect colour-light posts. Local -X faces the driver.
// Keep the castings shared. Only the lit lenses, route arm and ID vary per post.
import { THREE, Batch, box, cyl, canvasTex, FONT, PI, V3, rrect } from '../lib/util.js';
import { weather } from './photo.js';
import { frameAt } from './station.js';

const levels = { R: 5.09, Y: 5.53, G: 5.97 };
const black=0x161a1d, iron=0x41474b, zinc=0x939995, pale=0xe4e2d7;
const paint = weather(new THREE.MeshStandardMaterial({
  vertexColors:true, roughness:.69, metalness:.23, side:THREE.DoubleSide
}),{k:.55,scale:1.25,bump:.19});

// Open-bottom sunshade. Its top projects further than the cheeks, leaving
// the light unobstructed even from a cab close to the foot of the post.
function hood() {
  const pos=[],idx=[];
  for(let i=0;i<=20;i++){
    const a=(i/20-.5)*PI*1.12, y=Math.cos(a)*.157,z=Math.sin(a)*.157;
    pos.push(0,y,z,-.13-.2*Math.cos(a),y-.017,z);
    const j=i*2;
    if(i) idx.push(j-2,j-1,j,j,j-1,j+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const C=h=>new THREE.Color(h);
function castings() {
  const b=new Batch();
  const part=(geo,h,x,y,z,rx=0,ry=0,rz=0)=>b.add(geo,paint,x,y,z,rx,ry,rz,1,1,1,C(h));
  const block=(w,h,d,col,x,y,z)=>part(box(w,h,d),col,x,y,z);
  const bar=(a,d,r,col)=>b.rod(new V3(...a),new V3(...d),r,paint,8,C(col));
  const disc=(r,len,col,x,y,z)=>part(cyl(r,len,24),col,x,y,z,0,0,PI/2);
  const finish=()=>{
    const root=new THREE.Group(), [mesh]=b.build(root);
    mesh.geometry.userData.shared=true;
    return mesh;
  };
  // Anchor cage, concrete plinth, flanged foot, cable riser and terminal box.
  block(.78,1.26,.78,0x88837a,0,-.81,0);
  block(.64,.11,.64,0xb6aea0,0,-.14,0);
  block(.45,.049,.45,iron,0,-.065,0);
  for(const x of [-.177,.177]) for(const z of [-.177,.177]){
    part(cyl(.035,.05,6),zinc,x,-.02,z);
    part(cyl(.017,.04,8),iron,x,.012,z);
  }
  part(cyl(.082,5.54,16,.105),zinc,0,2.72,0);
  part(cyl(.124,.36,16,.174),iron,0,.14,0);
  for(const y of [.47,1.07,1.67]) part(cyl(.108,.3),black,0,y,0);
  for(const y of [.77,1.37,1.97]) part(cyl(.108,.3),pale,0,y,0);
  for(const y of [.32,2.24,3.72,4.69]) part(cyl(.117,.065),iron,0,y,0);
  block(.21,.48,.32,iron,0,.73,-.236);
  block(.026,.42,.28,zinc,-.113,.73,-.236);
  bar([0,-.12,-.24],[0,.57,-.24],.036,black);
  bar([0,.91,-.15],[0,4.95,-.15],.018,black);
  // Rear access ladder, standoffs and the inspection platform.
  for(const z of [-.186,.186]){
    block(.045,5.8,.032,iron,.55,2.36,z);
    for(const y of [.38,2.27,4.25]) bar([.015,y,0],[.55,y,z],.022,zinc);
  }
  for(let i=0;i<16;i++) bar([.55,.05+i*.282,-.18],[.55,.05+i*.282,.18],.015,zinc);
  for(let i=0;i<8;i++) block(.065,.045,.76,iron,.015+i*.083,4.29,0);
  for(const z of [-.357,.357]){
    bar([.02,3.68,0],[.6,4.28,z],.022,iron);
    bar([.55,4.28,z],[.55,5.23,z],.02,zinc);
    bar([.55,5.23,z],[.025,5.23,z],.02,zinc);
  }
  // Rounded sighting board with a pale border, three gasketed rear doors,
  // individual barrel castings, lens retaining rings and mounting bolts.
  for(const [x,w,h,col] of [[-.153,.802,1.78,pale],[-.162,.76,1.74,black]])
    part(new THREE.ExtrudeGeometry(rrect(w,h,.23),{depth:.01,bevelEnabled:false,curveSegments:5}),col,x,5.53,0,0,-PI/2);
  block(.31,1.31,.405,iron,.003,5.53,0);
  for(const y of Object.values(levels)){
    block(.054,.405,.39,black,.186,y,0);
    block(.023,.359,.344,iron,.224,y,0);
    for(const k of [-1,1]) block(.056,.072,.048,zinc,.198,y+k*.126,-.198);
    disc(.174,.052,iron,-.195,y,0);
    disc(.149,.064,black,-.247,y,0);
    disc(.127,.012,0x515454,-.286,y,0);
    disc(.117,.014,0x111619,-.297,y,0);
    part(hood(),black,-.212,y,0);
    for(const side of [-1,1]) disc(.013,.02,zinc,-.179,y,side*.304);
  }
  block(.082,.29,.56,iron,-.128,4.45,0);
  const mast=finish();
  // Local route indicator rises at 45 degrees. The lamp centres and
  // enclosure share the same transform, including on left-hand routes.
  block(.09,.38,.084,iron,0,6.49,0);
  part(box(.15,.174,.865),black,-.066,6.83,.24,-PI/4);
  for(let i=0;i<5;i++) disc(.069,.045,iron,-.155,6.59+i*.12,i*.12);
  const arm=finish();
  for(let i=0;i<5;i++) disc(.052,.013,pale,-.186,6.59+i*.12,i*.12);
  const dots=finish();
  dots.material=new THREE.MeshBasicMaterial({color:0xfff8db,toneMapped:false});
  dots.castShadow=false;
  return {mast,arm,dots};
}
function badge(label,round=false){
  const map=canvasTex(240,round?240:114,(ctx,w,h)=>{
    ctx.fillStyle='#f2f2e9';ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='#1c2022';ctx.lineWidth=7;
    if(round){ctx.beginPath();ctx.arc(w/2,h/2,w*.47,0,2*PI);ctx.stroke();}
    else ctx.strokeRect(4,4,w-8,h-8);
    ctx.fillStyle='#101315';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='800 '+h*.83+'px '+FONT.bar;ctx.fillText(label,w*.5,h*.54,w*.89);
  });
  const m=new THREE.MeshStandardMaterial({map,roughness:.62});
  m.userData.own=true;
  const sign=new THREE.Mesh(round?new THREE.CircleGeometry(.174,24):new THREE.PlaneGeometry(.54,.26),m);
  sign.rotation.y=-PI/2;sign.position.set(-.177,round?4.02:4.45,0);
  sign.name=round?'Automatic marker':'Signal number';return sign;
}
function optics(){
  const lenses={};
  for(const [aspect,colour,core] of [['R','#ff1707','#ff8b72'],['Y','#ffb300','#ffe38a'],['G','#00ef72','#85ffb9']]){
    const map=canvasTex(128,128,(ctx,w,h)=>{
      ctx.fillStyle=colour;ctx.fillRect(0,0,w,h);
      for(let i=0;i<16;i++) for(let j=0;j<16;j++) {
        ctx.fillStyle=core;ctx.beginPath();ctx.arc(4+8*i,4+8*j,2.15,0,PI*2);ctx.fill();
      }
    });
    lenses[aspect]=new THREE.MeshBasicMaterial({map,toneMapped:false});
  }
  const glow=canvasTex(128,128,ctx=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(255,255,255,.84)');g.addColorStop(.3,'rgba(255,255,255,.31)');
    g.addColorStop(.58,'rgba(255,255,255,.09)');g.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  });
  const halos={};
  for(const [aspect,color] of Object.entries({R:0xff2311,Y:0xffae09,G:0x00fb6b}))
    halos[aspect]=new THREE.MeshBasicMaterial({map:glow,color,blending:THREE.AdditiveBlending,
      transparent:true,depthWrite:false,toneMapped:false});
  // A distant LED still subtends a small glow. Keep depth testing and fog,
  // so a signal behind a building cannot shine through it.
  for(const m of Object.values(halos)) m.onBeforeCompile=sh=>{
    sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float rangeToPost=length(modelViewMatrix[3].xyz);
      transformed.xy*=clamp(rangeToPost/98.,1.,4.);`);
  };
  return {lenses,halos};
}
let kit;
function turnSide(path){
  const turn=path?.find(sec=>sec.turnout && sec.d0!==sec.d1);
  return turn ? Math.sign(turn.d1-turn.d0) : 0;
}
export function buildSignal(path,sig,routes){
  kit ||= {...castings(),...optics()};
  const kind=sig.kind ?? sig.type, f=frameAt(path,sig.s,sig.vd ?? -2.9);
  if(sig.dir<0) f.rotateY(PI);
  f.name='Signal '+sig.number;
  f.add(kit.mast.clone(),badge(sig.number || ''));
  if(kind==='auto') f.add(badge('A',true));
  const lens=new THREE.Mesh(new THREE.CircleGeometry(.111,28),kit.lenses.R);
  const glow=new THREE.Mesh(new THREE.PlaneGeometry(.76,.76),kit.halos.R);
  lens.name='Active lens';glow.name='Lens halo';
  lens.rotation.y=glow.rotation.y=-PI/2;
  lens.position.x=-.306;glow.position.x=-.336;
  f.add(lens,glow);
  // The ironwork stays fixed when routes change. Only fit an arm
  // where a signal can actually clear a diverging movement.
  const indicators=[];
  if(kind==='home'||kind==='starter'){
    const sides=routes ? routes.candidates(sig).map(c=>turnSide(c.path)) : [turnSide(sig.route?.path)||1];
    for(const side of new Set(sides)) if(side){
      const arm=kit.arm.clone(),dots=kit.dots.clone();
      dots.name='Route lights';
      arm.scale.z=dots.scale.z=side;
      f.add(arm,dots); indicators.push(dots);
    }
  }
  const api={group:f,sig};
  api.set=(aspect,feather=false)=>{
    const safe=Object.hasOwn(levels,aspect)?aspect:'R';
    if(safe!==api.aspect){
      api.aspect=safe;
      lens.material=kit.lenses[safe];glow.material=kit.halos[safe];
      lens.position.y=glow.position.y=levels[safe];
    }
    const selected=feather && safe!=='R' ? turnSide(sig.route?.path) || indicators[0]?.scale.z : 0;
    api.feather=false;
    for(const dots of indicators){
      dots.visible=dots.scale.z===selected;
      if(dots.visible) api.feather=true;
    }
  };
  api.set(sig.aspect,sig.feather);
  return api;
}
