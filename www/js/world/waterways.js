// All coordinates here are in the railway alignment frame, in metres.
// The bank, water surface and scenery exclusion use the same centreline.
import { THREE, lerp, smooth, clamp, rng } from '../lib/util.js';
import { dominantRegionAt } from './route.js';

export function crossing(br,d) {
  const canal = br.type === 'canal', t = smooth(18,180,Math.abs(d));
  const bend = canal ? 0 : t*(Math.sin(d/88)*.16 + Math.sin(d/46)*.045)*Math.min(255,br.len);
  const width = canal ? 9 : br.len*(.31 + t*(.055*Math.sin(d/67)+.024*Math.cos(d/23)));
  return {center:br.s+bend,width:br.fall ? width*(1-.6*smooth(8,70,br.fall[0]-fallAt(br,d))) : width};
}
// The bed of a river that crosses the line in the hills goes down with its valley (br.fall, absolute heights every 20 m, made by Ground.fall):
// [level at the bridge, 31 values to the left, 31 to the right]. Where it runs down it is a narrower stream.
export const FALL = 31;
export function fallAt(br,d) {
  const F = br.fall, u = Math.min(Math.abs(d)/20,FALL-1.001), i = Math.floor(u), o = d<0 ? 1 : 1+FALL;
  return lerp(F[o+i],F[o+i+1],u-i);
}

// Find open land between towns and crossings. Use one bank of the railway
// only, clear of the roads, farms near hamlets and any coastal shoreline.
export function planRivers(world) {
  const result = [], R = world.route;
  const blocked = [
    ...world.townZones.map(z=>[z.s0-140,z.s1+140]),
    ...R.crossings.map(s=>[s-90,s+90]),
    ...R.bridges.map(b=>[b.s-b.len*.7-105,b.s+b.len*.7+105]),
    ...R.tunnels.map(t=>[t.s0-125,t.s1+125]),
    ...world.waterfalls.map(([s])=>[s-95,s+95]),
    [world.path.length-90,world.path.length]
  ].sort((a,b)=>a[0]-b[0]);
  let start = 100;
  for (const [end,next] of blocked) {
    if (end-start>650 && (!result.length || start-result.at(-1).b>1200)) {
      const region = dominantRegionAt(R,(start+end)/2);
      const sides = region==='konkan'||region==='kerala' ? [1] :
        region.startsWith('coastal') ? [-1] : result.length%2 ? [-1,1] : [1,-1];
      for (const side of sides) {
        if (R.roads.some(([a,b,d])=>a<end && b>start && side*d>0)) continue;
        if (world.canals.some(c=>c.a<end && c.b>start && side*c.d>0)) continue;
        if (R.landmarks.some(l=>l.s>start-70 && l.s<end+70 && side*l.d>0 && Math.abs(l.d)<160)) continue;
        if (R.villages.some(([s,d])=>s>start-80 && s<end+80 && side*d>0 && Math.abs(d)<200)) continue;
        if (region==='rajasthan' && result.length) break;
        result.push({a:start,b:end,side,region});
        break;
      }
    }
    start = Math.max(start,next);
  }
  return result;
}

export function riverSection(reach,s) {
  const fade = smooth(0,145,Math.min(s-reach.a,reach.b-s));
  const width = (19+4*Math.sin(s/97)+3.4*Math.cos(s/51)+1.85*Math.sin(s/18)+1.1*Math.cos(s/11))*(.54+.46*fade);
  const center = reach.side*(78+14*Math.sin(s/119)+6*Math.cos(s/53)+32*(1-fade));
  return {center,width,fade};
}

// A canal beside the line ends in the main canal, over a weir: its water level, from the rails, between c.a (above) and c.m (below)
export function weir(c,s) {
  const u = clamp((c.a-s)/(c.a-c.m),0,1);
  return -.96-(c.drop)*(.12*smooth(.02,.12,u)+.4*smooth(.14,.26,u)+.36*smooth(.5,.62,u)+.12*smooth(.8,1,u));
}
export function waterwayHeight(ground,s,d,trackY,h) {
  if (Math.abs(d)>20 && Math.abs(d)<175) for (const reach of ground.rivers) {
    if (s<reach.a || s>reach.b || d*reach.side<20 || Math.abs(d)>175) continue;
    const {center,width,fade} = riverSection(reach,s);
    const bank = Math.abs(d-center)-width;
    const y = trackY-2.85 + 3.65*smooth(-6,5,bank);
    // Close the ends against raised banks even on the downhill side.
    const edge = 1-smooth(8,30,bank);
    const cap = smooth(0,32,Math.min(s-reach.a,reach.b-s));
    h = lerp(h,lerp(trackY-.35,y,fade),edge*cap);
  }
  for (const c of ground.canals) {
    const offset = Math.abs(d-c.d);
    if (c.m && s>c.m && s<c.a && offset<6) h = Math.min(h,lerp(trackY+weir(c,s)-.9,h,smooth(3.2,5.6,offset)));
    if (s<c.a || s>c.b || offset>=6 || c.gaps.some(([a,b])=>s>a && s<b)) continue;
    h = lerp(trackY-1.85,h,smooth(2.6,5.2,offset));
  }
  for (const fall of ground.falls) {
    const u = Math.abs(s-fall.s), v = d*fall.side;
    if (u>65 || v<60 || v>225) continue;
    const slope = smooth(129,154,v);
    const pool = Math.hypot(u/21,(v-114)/17);
    const shoulder = smooth(10,35,u)*(1-smooth(34,63,u))*smooth(108,132,v);
    const bed = fall.y + .95 - 2.9*(1-smooth(.64,1.16,pool)) + (fall.height-1.1)*slope + shoulder*fall.height*.37;
    const k = (1-smooth(20,65,u))*smooth(60,96,v)*(1-smooth(158,225,v));
    h = lerp(h,bed,k);
  }
  return h;
}

export function nearWater(ground,s,d,pad=4) {
  if (Math.abs(d)>20-pad && Math.abs(d)<154+pad) for (const reach of ground.rivers) if (s>=reach.a-pad && s<=reach.b+pad) {
    const {center,width} = riverSection(reach,s);
    if (Math.abs(d-center)<width+pad) return true;
  }
  for (const f of ground.falls) if (Math.abs(s-f.s)<42+pad && d*f.side>92-pad && d*f.side<162+pad) return true;
  for (const br of ground.bridges) if (Math.abs(s-br.s)<br.len*.7+pad) {
    const {center,width} = crossing(br,d);
    if (Math.abs(s-center)<width+pad) return true;
  }
  return false;
}

// Use a UV grid, including the exact segment endpoints. Physical water
// needs UVs for its tangent frame even when wave motion is world mapped.
export function waterStrip(a,b,step,cols,sample,material) {
  const rows = Math.max(1,Math.ceil((b-a)/step)), pos=[], uv=[], idx=[];
  for (let i=0;i<=rows;i++) for (let j=0;j<=cols;j++) {
    const p=sample(lerp(a,b,i/rows),j/cols);
    pos.push(p.x,p.y,p.z); uv.push(j/cols,i/rows);
    if (i<rows && j<cols) {
      const k=i*(cols+1)+j,l=k+cols+1;
      idx.push(k,k+1,l,l,k+1,l+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);
  mesh.receiveShadow=true;
  return mesh;
}

const reeds = new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:1});
export function riverChunk(path,reach,a,b,material) {
  const water=waterStrip(a,b,5,4,(s,t)=>{
    const {center,width}=riverSection(reach,s);
    const t0=smooth(0,40,Math.min(s-reach.a,reach.b-s));
    return path.world(s,center+(width+7)*(2*t-1),-1.46-40*(1-t0));
  },material);
  // Clumps at the waterline in one draw per chunk. Roots go below the
  // entire wet ledge, including where the coarse ground triangles meet.
  const rand=rng(Math.floor(a)*101+71), pos=[],col=[];
  for (let s=a+2; s<b; s+=5+rand()*13) {
    const {center,width,fade}=riverSection(reach,s);
    if (fade<.94) continue;
    const sign=rand()>.5?1:-1;
    for(let i=0;i<60;i++) {
      const p=path.world(s+(rand()-.5)*5,center+sign*(width-1.35+rand()*2),-1.46);
      const h=.24+rand()*.92, angle=rand()*Math.PI*2;
      const x=Math.cos(angle)*.072,z=Math.sin(angle)*.072;
      pos.push(p.x-x,p.y-1,p.z-z,p.x+x,p.y-1,p.z+z,p.x+rand()*.5-.25,p.y+h,p.z+rand()*.5-.25);
      const t=.55+rand()*.5;
      col.push(.04,.08,.018,.04,.08,.018,.33*t,.42*t,.105*t);
    }
  }
  if(pos.length){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    geo.computeVertexNormals();
    water.add(new THREE.Mesh(geo,reeds));
  }
  return water;
}
export function crossingWater(path,br,material) {
  const y = path.at(br.s,{}).y-br.depth+(br.type==='canal'?1.3:2.1), y1 = (d) => br.fall ? y+fallAt(br,d)-br.fall[0] : y;
  return waterStrip(-620,620,8,Math.ceil(br.len/11),(d,t)=>{
    const {center,width}=crossing(br,d);
    const p=path.world(center+(width+8)*(1-2*t),d);
    p.y=y1(d);
    return p;
  },material);
}
