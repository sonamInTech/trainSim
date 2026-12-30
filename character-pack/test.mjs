import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(name,ctx,next){
  if(name==='three')return {url:new URL('../www/vendor/three/build/three.module.js',import.meta.url).href,shortCircuit:true};
  return next(name,ctx);
}});
const {createCharacter,createFamily,roster,actions,families}=await import('./index.mjs');
const {Vector3,Box3}=await import('three');
assert.equal(new Set(roster.map(p=>p.id)).size,59);
assert.deepEqual(['civilian','pilot','master'].map(r=>roster.filter(p=>p.role===r).length),[50,4,5]);
let max=0;
for (const p of roster) {
 const a=createCharacter(p.id),g=a.mesh.geometry;
 assert.ok(a.mesh.isSkinnedMesh&&a.mesh.skeleton.bones.length>=20);
 max=Math.max(max,g.index.count/3);
 for(const att of Object.values(g.attributes)) assert.ok(att.array.every(Number.isFinite),p.name);
 const {skinIndex,skinWeight,fabric,position}=g.attributes;
 assert.equal(fabric.count,position.count);
 assert.ok(fabric.array.some(k=>k>0)&&fabric.array.every(k=>k<=5));
 const boneNames=a.mesh.skeleton.bones.map(b=>b.name);
 for(const name of ['lid-1','lid1','jaw']) {
   const index=boneNames.indexOf(name);
   let attached=0;
   for(let i=0;i<position.count;i++){
     if((skinIndex.getX(i)===index&&skinWeight.getX(i)>.5)||
        (skinIndex.getY(i)===index&&skinWeight.getY(i)>.5)) {
       assert.equal(fabric.getX(i),0);
       attached++;
     }
   }
   assert.ok(attached>0,p.name+' missing geometry for '+name);
 }
 // Compare fully open and closed phases of the procedural blink.
 const blink=(2*Math.PI*40-1.42)/1.66-p.index*2.399;
 a.update(blink,'idle');
 assert.ok(a.bones.lid1.scale.y<.1);
 a.update(blink+.6,'idle');
 assert.ok(a.bones.lid1.scale.y>.95);
 assert.ok(skinIndex.array.every(n=>n<a.mesh.skeleton.bones.length));
 for(let i=0;i<skinWeight.count;i++)assert.ok(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1)<1e-5);
 assert.ok(g.index.array.every(n=>n<skinIndex.count));
 for(const motion of actions) {
   a.update(.37,motion);
   assert.ok(a.mesh.skeleton.boneMatrices.every(Number.isFinite));
   const v=new Vector3();
   for(let i=0;i<skinIndex.count;i+=29) {
     a.mesh.getVertexPosition(i,v);
     assert.ok(v.length()<2.8,p.name+' '+motion+' '+v.toArray());
   }
 }
 a.update(0,'idle');
 const bounds=new Box3().setFromObject(a.group,true);
 assert.ok(bounds.min.y>-.05&&bounds.min.y<.05,p.name+' floor '+bounds.min.y);
 assert.ok(Math.abs(bounds.max.y-p.height)<.11,p.name+' height '+bounds.max.y);
 a.update(0,'talk');
 const jaw=a.bones.jaw.rotation.x;
 const moved=Array.from({length:10},(_,i)=>{a.update(.11*i,'talk');return a.bones.jaw.rotation.x;});
 assert.ok(moved.some(x=>x!==jaw));
 a.dispose();
}
for(const name of families){
 const family=createFamily(name);
 assert.ok(family.members.length>=3);
 family.update(2);family.update(5);family.dispose();
 assert.equal(family.group.children.length,0);
}
console.log('Passed 59 characters, '+actions.length+' actions, 3 families. Maximum '+max+' triangles per person.');
