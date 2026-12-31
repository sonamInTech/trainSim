import * as T from 'three';
import {sculpt,tau} from './surface.mjs';
import {dressMaterial} from './fabric.mjs';
import {portrait} from './portrait.mjs';
import {tailor} from './tailor.mjs';
import {baggage,carried} from './baggage.mjs';
import {roster,families} from './roster.mjs';
export {roster,families};
export const actions=Object.freeze(['idle','look','talk','listen','wave','walk','drive','signal']);

export function createCharacter(id) {
  const p=roster.find(v=>v.id===id);
  if(!p) throw Error('Unknown character '+id);
  const child=p.age<15;
  const m={
    skin:[0,0xe5ac81,0xcf8b60,0xb9744f,0x995737,0x74402c][p.tone],
    hair:p.age>=60?0x8f8881:p.age>50?0x473d38:[0x211c1d,0x241b19,0x33201a][p.index%3],
    headScale:child?1+(16-p.age)*.039:1.035,
    shoulder:(p.female?.168:.188)*p.build, hip:.09*p.build,
    elbow:(p.female?.213:.224)*p.build, grip:(p.female?.24:.251)*p.build
  };
  const group=new T.Group(), bones={}, indices={}, list=[];
  function joint(name,parent,x,y,z=0){
    const j=new T.Bone(); j.name=name;
    j.position.set(x,y,z);
    if(parent) {
      const a=bones[parent];
      j.position.sub(a.userData.bind); a.add(j);
    }
    j.userData.bind=new T.Vector3(x,y,z);
    bones[name]=j; indices[name]=list.length; list.push(j);
  }
  joint('hips',null,0,.923);
  joint('waist','hips',0,1.068);
  joint('chest','waist',0,1.227);
  joint('neck','chest',0,1.474);
  joint('head','neck',0,1.547);
  joint('jaw','head',0,1.52+.085*m.headScale,-.022);
  for(const s of [-1,1]){
    joint('lid'+s,'head',s*.031,1.52+(child?.118:.123)*m.headScale,.086);
    joint('arm'+s,'chest',s*m.shoulder,1.419);
    joint('fore'+s,'arm'+s,s*m.elbow,1.146);
    joint('hand'+s,'fore'+s,s*m.grip,.878);
    joint('thigh'+s,'hips',s*m.hip,.923);
    joint('shin'+s,'thigh'+s,s*m.hip,.48);
    joint('foot'+s,'shin'+s,s*m.hip,.094);
  }
  if(p.bag==='flag') joint('flag','hand1',m.grip,.802,.216);
  const g=sculpt(indices);
  tailor(g,p,m); portrait(g,p,m); baggage(g,p,m);
  const geometry=g.finish();
  const material=dressMaterial(p);
  const mesh=new T.SkinnedMesh(geometry,material);
  mesh.name=p.name; mesh.add(bones.hips); mesh.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(list);
  mesh.bind(skeleton);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),1.62);
  group.name=p.id; group.add(mesh);
  const scale=p.height/(1.52+.242*m.headScale);
  group.scale.setScalar(scale);
  const pace=(child?1.18:1)*(p.age>=60?.82:1)*(.9+p.index%5*.038);
  const reach=p.outfit==='sari'?.175:p.age>=60?.194:.241;
  const speed=4*reach*pace*scale;
  let disposed=false;

  // Absolute seconds make replay and camera cuts deterministic. Walking is
  // in place. Advancing the parent along local +Z by speed*dt plants the feet.
  function update(t,action=p.action) {
    if(!actions.includes(action)) throw Error('Unknown action '+action);
    const phase=p.index*2.399, u=t+phase, breath=Math.sin(2.2*u);
    const walk=action==='walk', drive=action==='drive', chat=action==='talk', listen=action==='listen';
    const step=((t*pace+p.index*.37)%1+1)%1, swing=Math.cos(tau*step);
    const weight=walk?Math.sin(tau*step):Math.sin(u*1.27);
    const turn=.12*Math.sin(u*1.64)+.055*Math.cos(u*.83);
    const hips=bones.hips;
    hips.position.set((drive?0:walk?.025:.009)*weight,drive?.501:walk?.913-.043*swing*swing:.923,0);
    hips.rotation.set(0,walk?-.065*swing:turn*.12,weight*(walk?.035:.011)+(drive||walk?0:.019*Math.cos(phase)));
    bones.waist.rotation.set(drive?.09:walk?.042:.016+.009*breath,walk?.115*swing:.28*turn,-hips.rotation.z*.77);
    bones.chest.rotation.set(-.012+breath*.009,chat?.085*Math.sin(3*u):.3*turn,drive||walk?0:.025*Math.sin(phase+.5));
    bones.neck.rotation.set(0,.32*turn,0);
    const syllable=Math.max(0,.4+.37*Math.sin(17*u)+.23*Math.sin(28*u))*(Math.sin(2.1*u)>-.65?1:.12);
    bones.head.rotation.set((chat?.07*syllable:listen?.087*Math.sin(4*u):.026*breath)+(drive?.1:0),
      action==='look'?.63*Math.sin(u*.9):turn,listen?.076:.035*Math.sin(u*1.38));
    bones.jaw.rotation.x=chat?.115*syllable:0;
    if(bones.flag) bones.flag.rotation.z=.22*Math.sin(t*6.1);
    for(const side of [-1,1]){
      const arm=bones['arm'+side],fore=bones['fore'+side],hand=bones['hand'+side];
      const thigh=bones['thigh'+side],shin=bones['shin'+side],foot=bones['foot'+side];
      const busy=side===1&&carried.has(p.bag), free=side===-1;
      bones['lid'+side].scale.y=1-.94*Math.pow(Math.max(0,Math.cos(u*1.66+1.42)),175);
      let pitch=.117+.035*breath+side*.045*Math.sin(phase+.4);
      let spread=.009+.019*Math.sin(phase+side), bend=-.234-.062*Math.sin(u*.9+side), roll=-side*.038;
      if(walk){ pitch+=side*swing*.41; bend=-.24-.085*side*swing; }
      if(chat&&free){ pitch=-.13+.21*Math.sin(2.86*u); bend=-1.12-.28*Math.sin(3.7*u);spread=.16+.084*Math.sin(u*3);roll=-.34; }
      if(action==='wave'&&free){pitch=-1.52;spread=.40+.19*Math.sin(5*t);bend=-1.43;roll=.23*Math.sin(5*t);}
      if(busy){spread=.184;pitch=.043+(walk?.095*swing:0);bend=-.094;}
      if(drive){pitch=-.61+.06*Math.sin(2*u+side);bend=-.91;spread=-.105;}
      if(action==='signal'&&side===1){spread=1.05+.31*Math.sin(3*t);pitch=-.24;bend=-.13;}
      arm.rotation.set(pitch,busy?0:-side*.075,side*spread,'ZXY');
      fore.rotation.set(bend,0,roll);
      hand.rotation.set(busy&&!drive?-(pitch+bend):0,action==='signal'&&side===1?1.12:busy?0:side*.21,busy&&action!=='signal'?-side*spread:0);
      let hip=0,knee=0,toe=0;
      if(walk) {
        // Sagittal two-link inverse kinematics. Constant velocity during
        // stance, a smooth swing back to the next heel strike.
        const v=(step+(side===1?0:.5))%1, a=.443, b=.386;
        const z=reach*(v<.5?1-4*v:-Math.cos(tau*(v-.5)));
        const lift=v<.5?0:Math.sin(tau*(v-.5))**2;
        const down=hips.position.y-.094-.093*lift;
        knee=Math.acos(T.MathUtils.clamp((down*down+z*z-a*a-b*b)/(2*a*b),-1,1));
        hip=-Math.atan2(z,down)-Math.atan2(b*Math.sin(knee),a+b*Math.cos(knee));
        toe=.18*lift;
      } else if(drive){hip=-1.54;knee=1.42;}
      const rest=!drive&&!walk;
      if(rest) {
        hip=-.048*side*Math.cos(phase+.25)-.033;
        knee=.056+.021*side;
      }
      thigh.rotation.set(hip,0,drive?side*.085:rest?side*(.032+.023*Math.sin(phase))-hips.rotation.z:0);
      shin.rotation.x=knee;
      foot.rotation.set(toe-hip-knee,side*(rest?.139+.046*side*Math.sin(phase):.077),-hips.rotation.z-thigh.rotation.z);
    }
    group.updateMatrixWorld(true);
    skeleton.update();
  }
  function dispose(){
    if(disposed)return;
    disposed=true; group.removeFromParent(); geometry.dispose();material.dispose();skeleton.dispose();
  }
  update(0);
  return {group,mesh,bones,profile:p,update,dispose,speed};
}

export function createFamily(name) {
  if(!families.includes(name)) throw Error('Unknown family '+name);
  const group=new T.Group();
  const members=roster.filter(p=>p.family===name).map(p=>createCharacter(p.id));
  members.forEach(({group:person},i)=>{
    person.position.set([-.71,.70,0,1.41][i],0,[0,0,.43,.38][i]);
    person.rotation.y=[.93,-.98,-.18,-.58][i]; group.add(person);
  });
  function update(t){
    const speaker=Math.floor(t/3.6)%2;
    members.forEach((a,i)=>a.update(t,i<2?(i===speaker?'talk':'listen'):a.profile.action));
  }
  function dispose(){members.forEach(a=>a.dispose());group.removeFromParent();}
  update(0);
  return {group,members,update,dispose};
}
