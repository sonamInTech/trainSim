// All coordinates here are in the railway alignment frame, in metres.
// The bank, water surface and scenery exclusion use the same centreline.
import { THREE, lerp, smooth, clamp, rng } from '../lib/util.js';
import { dominantRegionAt } from './route.js';
import { coastalShoreDist, SEA_DEPTH } from './terrain.js';
import { Kit, civil, mul, blend, BRICK, OLDCONC } from './civil.js';

// The small waters under the bridges of the invented lines. Each has its own course: in the plains often a canal with paved banks, long and
// straight, elsewhere a stream that winds, wide or narrow. Near a coast it widens, comes down to the level of the sea and ends there.
// share of canals with paved banks; colour of the small waters; colour of the rivers
const LAND = { punjab: [.6,'#4f7f78','#5b7a73'], gangetic: [.5,'#5a7560','#627a6c'], rajasthan: [.75,'#4b7c74','#6b7a62'], deccan: [.35,'#57704f','#4c7268'], coastal_ap: [.35,'#4f7258','#587868'],
  coastal_tn: [.15,'#4d7464','#50766a'], bengal: [.15,'#566f4a','#5e7464'], assam: [0,'#56704f','#62766a'], konkan: [0,'#3f6a55','#386e68'], kerala: [0,'#3d6850','#386c60'], ghats: [0,'#456c5c','#40706a'],
  foothill: [.1,'#4c7a72','#4c8079'], himalaya: [0,'#4f857f','#4b8580'], coalbelt: [.1,'#55664f','#56705f'] };
const WAYS = new WeakMap(), STEP = 10, HALF = 66, PART = 2*HALF+1; // places every 10 m from -660 to 660
const hash = (s,n) => { const v = Math.sin(Math.round(s)*12.9898+n*78.233)*43758.5453; return v-Math.floor(v); };
export function planWays(route,path,stations) {
  if (route.real) return;
  for (const br of route.bridges || []) { const W = {route,path,stations}; WAYS.set(br,W);
    br.gorge = gorgeOf(route,br); // a viaduct in the hills: half the width of the stream at the bottom of its ravine, else 0
    if (br.type!=='canal' && !br.town && !/viaduct/.test(br.type)) { // the water of a river that reaches the sea within sight is the sea's own, the bridge stands that low
      for (let d=-600;d<=600;d+=40) if (coastalShoreDist(route,route.region,br.own ? br.s+br.own.C[Math.round(d/10)+HALF] : crossing(br,d).center,d,stations)>-10) { br.depth = Math.min(br.depth,2.1-SEA_DEPTH-.25); break; } }
  }
}
// Viaducts stand over dry ravines with a mountain stream at the bottom, never over a lake as wide as the bridge (Sona, 1 Jan 2027, Barog gallery).
function gorgeOf(route,br) {
  if (br.own || br.type==='canal') return 0; const hill = /himalaya|foothill/.test(route.biomes?.length ? dominantRegionAt(route,br.s) : route.region);
  return /viaduct/.test(br.type) || hill && br.depth>=16 ? hill && br.len>250 ? 13 : 4.5+3.5*hash(br.s,11) : 0;
}
export function wayOf(br) {
  const W = WAYS.get(br); if (!W || W.lv) return W || null;
  const {route,path,stations} = W, small = br.type==='canal', R = route.biomes?.length ? dominantRegionAt(route,br.s) : route.region, L = LAND[R] || LAND.gangetic, h = (n) => hash(br.s,n), y0 = path.at(br.s,{}).y-br.depth+(small?1.3:2.1);
  const sea = (s,d) => coastalShoreDist(route,route.region,s,d,stations), C = new Float32Array(PART), B = new Float32Array(PART), lv = new Float32Array(PART), sd = new Float32Array(PART); W.tint = L[small?1:2]; W.ends = [-620,620]; const own = br.own;
  if (own) { W.C = C; W.B = B; W.far = own.far; W.wide = 0; for (let i=0;i<PART;i++) { C[i] = br.s+own.C[i]; B[i] = own.B[i]; W.wide = Math.max(W.wide,B[i]); } } /* a real one: its course comes from the map, see townRivers.js */
  else if (small) {
    // how far it may wander to both sides: not into a town, a road over the rails, another bridge or a tunnel
    let room = 85; const keep = (a,b) => { room = Math.min(room,Math.max(a-br.s,br.s-b)); };
    for (const st of stations || []) { const z = st.zone; if (z) keep(z.s0-130,z.s1+130); else keep(st.s-600,st.s+600); } for (const c of route.crossings || []) keep(c-95,c+95); for (const o of route.bridges) if (o!==br) keep(o.s-o.len/2-130,o.s+o.len/2+130);
    for (const t of route.tunnels || []) keep(t.s0-190,t.s1+190); for (const [s] of route.villages || []) keep(s-150,s+150); for (const l of route.landmarks || []) if (l.type!=='pylons') keep(l.s-150,l.s+150); room = Math.max(0,room);
    let coast = false; for (let d=-600;d<=600;d+=30) if (sea(br.s,d)>-120) coast = true; W.paved = !coast && h(1)<L[0];
    const lean = (h(2)-.5)*(W.paved?.6:.75), run = W.paved?260:150, l1 = 48+46*h(3), a1 = l1*(.16+.26*h(4)), l2 = 18+12*h(5), a2 = l2*(.1+.16*h(6)), f1 = h(7)*6.283, f2 = h(8)*6.283, w0 = W.paved ? 6.4+h(9)*4.6 : 5.6+h(9)**1.6*6.8;
    const O = (d) => { const t = smooth(9,105,Math.abs(d)); return lean*run*Math.tanh(d/run)+(W.paved ? 0 : t*(a1*Math.sin(d/l1+f1)+a2*Math.sin(d/l2+f2))); };
    let far = 0; for (let i=0;i<PART;i++) { C[i] = O((i-HALF)*STEP); far = Math.max(far,Math.abs(C[i])); } const k = far>room ? room/far : 1; W.far = far*k;
    for (let i=0;i<PART;i++) { const d = (i-HALF)*STEP, v = (O(d+4)-O(d-4))/8*k; C[i] = br.s+C[i]*k; B[i] = w0*Math.min(1.45,Math.hypot(1,v))*(W.paved ? 1 : 1+.17*Math.sin(d/33+f2)+.1*Math.sin(d/14+f1)); W.wide = Math.max(W.wide || 0,B[i]); }
  } else for (let i=0;i<PART;i++) C[i] = br.s;
  for (let i=0;i<PART;i++) { const d = (i-HALF)*STEP, c = small || own ? C[i] : crossing(br,d,true).center, e = sd[i] = sea(c,d), t = /viaduct/.test(br.type) ? 0 : smooth(-95,-3,e); if (t>0) W.sea = true; lv[i] = t>0 ? lerp(y0,path.at(c,{}).y+SEA_DEPTH-.1,t) : y0; if (small) B[i] *= 1+1.3*smooth(-120,10,e); }
  for (const g of [0,1]) for (let i=0;i<=HALF;i++) { const d = (g?1:-1)*i*STEP; if (sd[HALF+(g?i:-i)]>(/viaduct/.test(br.type)?-125:9)) { W.ends[g] = d; break; } }
  if (small) { W.C = C; W.B = B; } W.lv = lv; return W;
}
const pick = (A,d) => { const u = clamp(d/STEP+HALF,0,PART-1.001), i = Math.floor(u); return lerp(A[i],A[i+1],u-i); };
// level of the water at the distance d from the line: absolute height, null where the sea has taken over
export function streamLevel(br,d,path) {
  const W = wayOf(br), rise = br.type==='canal'?1.3:2.1, y = W ? pick(W.lv,d) : path.at(br.s,{}).y-br.depth+rise; if (W && (d<W.ends[0] || d>W.ends[1])) return null; return br.fall && !W?.sea ? y+fallAt(br,d)-br.fall[0] : y;
}
// The same for the bed (its lowest part), and how the bank rises from it, metres from the edge of the water
export const bedLevel = (br,d,path) => { const W = wayOf(br), rise = br.type==='canal'?1.3:2.1; return W && (W.sea || !br.fall) ? pick(W.lv,d)-rise : br.fall ? fallAt(br,d) : path.at(br.s,{}).y-br.depth; };
export const bankRise = (br,bank) => br.type==='canal' ? 2.25*(WAYS.get(br)?.paved ? smooth(-2.2,3.6,bank) : smooth(-7,5,bank)) : 3.6*smooth(-7,5,bank)-(br.gorge ? 1.7*(1-smooth(-5,2,bank)) : 0);
// half the length of line that the water of a bridge and its banks may touch
export const wayReach = (br) => { if (br.own) return Math.max(br.own.far+30,br.len*.5+20); const W = br.type==='canal' && wayOf(br); return W ? W.far+W.wide*2.3 : br.len*.78; };
export function crossing(br,d,plain=false) {
  const W = plain ? null : WAYS.get(br); if (W && (br.type==='canal' || br.own)) { if (br.own) return {center:br.s+pick(br.own.C,d),width:pick(br.own.B,d)}; const w = wayOf(br); return {center:pick(w.C,d),width:pick(w.B,d)}; }
  const canal = br.type === 'canal', t = smooth(18,180,Math.abs(d));
  const bend = canal ? 0 : t*(Math.sin(d/88)*.16 + Math.sin(d/46)*.045)*Math.min(255,br.len);
  const width = canal ? 9 : br.len*(.31 + t*(.055*Math.sin(d/67)+.024*Math.cos(d/23)));
  if (br.gorge) return {center:br.s+bend,width:br.gorge*(1+.2*Math.sin(d/31)+.13*Math.sin(d/12))*(1+smooth(260,540,Math.abs(d)))};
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
  for (const br of ground.bridges) { const W = br.type==='canal' && wayOf(br); if (Math.abs(s-br.s)>=(br.own ? wayReach(br) : W ? W.far+W.wide*2.3 : br.len*.7)+pad) continue;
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
// a water in its own colour, for the material `stream`
export function tinted(water,tint) { const c = new THREE.Color(tint), col = new Float32Array(water.geometry.attributes.position.count*3); for (let i=0;i<col.length;i+=3) c.toArray(col,i); water.geometry.setAttribute('color',new THREE.BufferAttribute(col,3)); return water; }
export function crossingWater(path,br,material) {
  const W = wayOf(br), [a,b] = W ? W.ends : [-620,620], small = br.type==='canal', over = small ? (W?.paved ? 1.2 : 6) : 8, n = small ? 4 : Math.min(64,Math.ceil(br.len/11));
  const water = waterStrip(a,b,small?6:8,n,(d,t)=>{
    const {center,width}=crossing(br,d);
    const p=path.world(center+(width+over)*(1-2*t),d);
    p.y=streamLevel(br,d,path);
    return p;
  },material);
  if (W) tinted(water,W.tint);
  // the paved banks of a canal, of brick or concrete: slope with a damp foot, coping, and a back that goes into the earth
  if (W && W.paved) {
    const K = new Kit(), old = hash(br.s,10)<.45, mat = old ? civil().brick : civil().conc, tone = old ? blend(BRICK,OLDCONC,.28) : OLDCONC, n = Math.ceil((b-a)/8), per = mat.userData.per;
    const P = [[-1.9,-.75,.4],[.3,.17,.58],[1.6,.72,.95],[2.15,.76,1.08],[2.75,.1,.8]], V = [0]; for (let j=1;j<P.length;j++) V.push(V[j-1]+Math.hypot(P[j][0]-P[j-1][0],P[j][1]-P[j-1][1])*per);
    const at = (i,j,side) => { const d = lerp(a,b,i/n), {center,width} = crossing(br,d), p = path.world(center+side*(width+P[j][0]),d); return [p.x,streamLevel(br,d,path)+P[j][1],p.z]; }, col = P.map((q) => mul(tone,q[2]));
    for (const side of [-1,1]) for (let i=0;i<n;i++) for (let j=0;j+1<P.length;j++) { const [e,f] = side>0 ? [i,i+1] : [i+1,i]; K.quad(mat,at(e,j,side),at(f,j,side),at(f,j+1,side),at(e,j+1,side),[col[j],col[j],col[j+1],col[j+1]],[lerp(a,b,e/n)*per,lerp(a,b,f/n)*per,V[j],V[j+1]]); }
    K.build(water);
  }
  return water;
}
