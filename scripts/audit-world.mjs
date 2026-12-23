// Automated verification suite for the India-wide Railway Network Simulator.
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wwwDir = path.resolve(__dirname, '../www');
const threeUrl = pathToFileURL(path.join(wwwDir, 'vendor/three/build/three.module.js')).href;
const addonsBase = pathToFileURL(path.join(wwwDir, 'vendor/three/examples/jsm')).href + '/';

registerHooks({
  resolve(specifier, ctx, next) {
    if (specifier === 'three') return { shortCircuit: true, url: threeUrl };
    if (specifier.startsWith('three/addons/')) return { shortCircuit: true, url: addonsBase + specifier.slice('three/addons/'.length) };
    return next(specifier, ctx);
  },
});

const mkCtx = () => new Proxy({
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
  arc() {}, ellipse() {}, fill() {}, stroke() {}, closePath() {}, save() {}, restore() {},
  translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, quadraticCurveTo() {},
  bezierCurveTo() {}, roundRect() {}, measureText: () => ({ width: 20 }),
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  getImageData: (x, y, w = 512, h = 512) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
}, { get(t, k) { return k in t ? t[k] : (() => {}); } });

globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: mkCtx }) };
globalThis.window = globalThis;

import assert from 'node:assert/strict';
import fs from 'node:fs';
const {THREE}=await import('../www/js/lib/util.js');
const {architecture,namedStations}=await import('../www/js/world/StationArchitecture.js');
const {ROUTES,biomeWeightsAt}=await import('../www/js/world/route.js');
const {getStationIdentity}=await import('../www/js/world/StationIdentityManager.js');
const {planTurn,sampleTurn}=await import('../www/js/world/TownTurn.js');
const {weatherAt,localClimate}=await import('../www/js/world/env/RegionalClimate.js');
const {coastalInfoAt}=await import('../www/js/world/terrain.js');
const {BIOME_PROFILES}=await import('../www/js/world/env/RegionalBiomeManager.js');
const {TYPES,model}=await import('../www/js/world/vehicles.js');
const {initTrees}=await import('../www/js/world/nature.js');
const {creatureGeo,ANIMAL_COL}=await import('../www/js/world/creatures.js');
const {PREFAB,initPrefabs}=await import('../www/js/world/props.js');
const read=file=>fs.readFileSync(path.join(wwwDir,file));
const db=JSON.parse(read('js/data/stations.json')).stations;
const catalog=[];
function add(category,name,file,lod,regions,geometry){
  const list=[geometry].flat();
  const dimensions=list.map(g=>{
    g.computeBoundingBox();
    const size=g.boundingBox.getSize(new THREE.Vector3()).toArray();
    assert(size.every(Number.isFinite),name);
    return size.map(n=>+n.toFixed(3));
  });
  catalog.push({category,name,file,lod,regions,dimensions});
}
for(const type of TYPES)add('vehicles',type,'js/world/vehicles.js','body and complete far vehicle',type==='tractor'?['punjab','gangetic','deccan']:['all'],[model(type).geo,model(type,true).geo]);
for(const [name,variants] of Object.entries(initTrees())) {
 const regions=Object.values(BIOME_PROFILES).filter(r=>r.treeTypes.includes(name)).map(r=>r.id);
 add('vegetation',name,'js/world/nature.js','instanced variants, distant atlas',regions.length?regions:['mixed'],variants);
}
for(const name of Object.keys(ANIMAL_COL))add('animals',name,'js/world/creatures.js','rigged high and low',name==='camel'?['rajasthan']:name==='egret'?['wetland']:['rural'],[creatureGeo(name),creatureGeo(name,true)]);
initPrefabs(false);
for(const [name,g] of Object.entries(PREFAB))if(g?.isBufferGeometry)add('props',name,'js/world/props.js','shared mesh',['all'],g);
const manifest=JSON.parse(read('assets/chars/blender-chars.json')),bin=read(manifest.bin);
for(const [name,record] of Object.entries(manifest.chars)){
 const meshes=['hi','lo'].map(key=>{
  const {p,nv}=record[key],a=new Float32Array(nv*3);
  for(let i=0;i<a.length;i++)a[i]=bin.readInt16LE(p+i*2)/manifest.posScale;
  return new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(a,3));
 });
 add('characters',name,manifest.bin,'hi and lo',['all'],meshes);
}
for(const [category,name,file,lod,dimensions] of [
 ['buildings','house, apartment, shop, industrial','city','tiled facades, nearby rooftop props','3 m bay, 3.8 m ground floor, 3.2 m upper floors'],
 ['stations','concourse and waiting halls','StationGenerator','static batch','depth 10–17 m plus forecourt, variable frontage'],
 ['roads','station road, streets, junctions','city','4 m subdivision','width 9, 6.5, 6 m'],
 ['railway','platform','station','baked static','0.8 m above rail'],
 ['railway','overhead wire','track','near fasteners','5.55 m contact height, 45 m nominal span'],
 ['wildlife','flock and kite','life','instanced wing animation','1.1 m base wingspan'],
 ['landscape','ground','terrain','variable lateral grid','1240 m width'],
 ['structures','tunnel','features','swept profile','7 m clear width, 6.8 m crown'],
 ['structures','bridge','features','span batches','4.8 m deck, variable length']
])catalog.push({category,name,file:'js/world/'+file+'.js',lod,dimensions,regions:['all']});
for(const item of catalog)assert(fs.existsSync(path.join(wwwDir,item.file)),item.file);
for(const st of db)assert.equal(getStationIdentity(st).code,st.code);
assert.equal(new Set(db.filter(s=>namedStations.includes(s.code)).map(s=>architecture(s).code)).size,42);
for(const r of Object.values(ROUTES)){
 let prev;
 for(let s=0;s<r.stations.at(-1).s;s+=10){
  const w=biomeWeightsAt(r,s);
  assert(Math.abs(Object.values(w).reduce((a,b)=>a+b)-1)<.0001);
  if(prev)for(const id in w)assert(Math.abs(w[id]-(prev[id]||0))<.012,r.id);
  prev=w;
  const climate=weatherAt(w,localClimate(r,s),12);
  assert(Object.values(climate).every(Number.isFinite));
 }
}
assert(coastalInfoAt(ROUTES.konkan,'konkan',3480).open>.9);
for(const sign of [1,-1]){
 const t=planTurn({d:46*sign,dir:-sign},100,112*sign);
 let prev;
 for(let i=0;i<=500;i++){
  t.travel=t.length*i/500;
  const [s,d,a]=sampleTurn(t);
  assert(Math.abs(d)>46 && [s,d,a].every(Number.isFinite));
  if(prev)assert(Math.hypot(prev[0]-s,prev[1]-d)<.2);
  prev=[s,d];
 }
 assert(Math.abs(prev[1]-sign*110.25)<.01);
}
fs.writeFileSync(path.join(wwwDir,'js/data/AssetRegistry.json'),JSON.stringify({units:'metres, XYZ bounds for each variant in order',manifest:'assets/chars/blender-chars.json',atlas:manifest.atlas,assets:catalog},null,2)+'\n');
console.log(catalog.length,'assets',db.length,'identities',namedStations.length,'named plans. Blends, coast and both turn directions passed.');
