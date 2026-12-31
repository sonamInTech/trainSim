// Original models of the road-facing features. Distances are compressed
// to fit the station reserve and leave the playable tracks unchanged.
import { THREE, Batch, box, boxUV, cyl, FONT, decal, rng } from '../lib/util.js';
import { bodyFor, crowd, dressPerson, MODE } from './creatures.js';
import { paintFor } from './vehicles.js';

const ink = '#252832', gold = '#edb531', ivory = '#f5eee0', steel = '#797e81';

export function forecourt(frame, id, S, cars, lite) {
  const b = new Batch(), random = rng(779);
  const spj = id === 'SPJ', patna = id === 'PNBE';
  const brick = (x,y,z,w,h,d,c) =>
    b.add(box(w,h,d),S.plain,x,y,z,0,0,0,1,1,1,new THREE.Color(c));
  const rod = (x,y,z,r,h,c,rx=0,rz=0) =>
    b.add(cyl(r,h,14),S.plain,x,y,z,rx,0,rz,1,1,1,new THREE.Color(c));
  // The frame lies on the finished paving, x along the station and -z out to town.
  const step = patna ? 35 : spj ? 33.35 : 28.5;
  const half = patna ? 68 : spj ? 54 : 44;
  const edge = 45;
  brick(0,-1.7,-(edge+27)/2,half*2,3.4,edge-27,patna ? '#807b77' : '#bc9e84');
  if (!patna) b.add(boxUV(half*2,.04,edge-27,2.8),S.plat,0,-.014,-(edge+27)/2);
  // Grade the outer apron down into the cut where the road drops below track level.
  const fall = spj ? 1.45 : 3.1, run = 8, angle = Math.atan2(fall,run);
  b.add(box(half*2,.24,Math.hypot(fall,run)),S.plain,0,-fall/2-.12,-edge-run/2,
    -angle,0,0,1,1,1,new THREE.Color('#827971'));
  for (let i=0;i<7;i++) {
    const w = patna ? 30 : spj ? 28 : 21;
    brick(0,(7-i)*.085,-step-.16-i*.32,w,(7-i)*.17,.325,i%2 ? '#d1b698' : '#dfc5a6');
  }
  // A high mast and a row of two-wheelers at either end.
  frame.updateMatrix();
  function park(type,x,z,angle) {
    const p = new THREE.Vector3(x,0,z).applyMatrix4(frame.matrix);
    cars.push({type,x:p.x,y:p.y,z:p.z,yaw:frame.rotation.y+angle+random()*.16-.08,
      paint:paintFor(type,random)});
  }
  for (const side of [-1,1]) {
    const x=side*(half-3), z=-39;
    rod(x,6.2,z,.12,12.4,steel);
    rod(x,.45,z,.54,.9,'#b8b1a6');
    rod(x,12,z,.77,.15,steel);
    for (let i=0;i<6;i++) {
      const a = i*Math.PI/3;
      b.add(box(.58,.36,.24),S.lamp,x+.78*Math.sin(a),12.23,z+.78*Math.cos(a),0,a,0);
    }
    for (let i=0;i<(lite ? 4 : 8);i++)
      park(i%3 ? 'bike' : 'scooter',side*(half-6-i*1.22),-38,1.2);
    for (let i=0;i<8;i++)
      brick(side*(half-1-i),.115,-40.45,1,.23,.37,i%2 ? gold : ink);
  }
  if (patna) {
    for (const side of [-1,1]) for (let i=0;i<6;i++) park('auto',side*(11+i*4),-39,1.65);
  } else {
    // Viewed from the road, negative x is to the right of the gate.
    const w=spj?22:12, y=spj?6.1:5.5, h=spj?1.55:.92, z=-40;
    const face=spj?'#e4e0d9':'#f5d995';
    for (const side of [-1,1]) {
      const x=side*(w/2-.42);
      brick(x,y/2,z,.74,y,.76,face);
      brick(x,.52,z,.85,1.04,.85,'#973e34');
      if (!spj) for (let i=0;i<5;i++)
        b.add(box(.35,.35,.06),S.plain,x,1.46+i*.72,z-.39,0,0,Math.PI/4,1,1,1,new THREE.Color(i%2?'#276d68':'#a7412e'));
    }
    if (spj) brick(3,y/2,z,.53,y,.6,face);
    brick(0,y,z,w,h,.84,face);
    brick(0,y+h/2,z,w+.12,.1,.96,spj ? steel : '#ab4837');
    const sign=decal(2048,Math.round(2048*h/w),(g,W,H)=>{
      g.fillStyle=spj?'#a12d26':'#66412e';
      g.textAlign='center'; g.textBaseline='middle';
      g.font='800 '+Math.floor(H*.64)+'px '+FONT.dev;
      g.fillText(spj?'समस्तीपुर जं.':'अहाँक मधुबनी में हृदय सँ स्वागत अछि',W/2,H*.56,W*.94);
      if (spj) {
        g.font='700 '+Math.floor(H*.32)+'px '+FONT.dev;
        g.fillText('आपकी यात्रा मंगलमय हो ।',W*.82,H*.64,W*.32);
        g.fillText('पूर्व मध्य रेल',W*.18,H*.64,W*.28);
      }
    },h);
    sign.position.set(0,y,z-.43); sign.rotation.y=Math.PI; frame.add(sign);
    // Stalls and the auto rank leave the walk to the entrance open.
    for (let i=0;i<(lite?4:6);i++)
      park(i%3 ? 'auto' : 'erick',14+i*2.35,spj?-34:-35,1.35);
    for (const side of [-1,1]) for (let i=0;i<3;i++) {
      const x=side*(w/2+2.2+i*3.35), paint=['#327792','#ae4337','#38836b'][i];
      brick(x,.6,-39,2.84,1.2,1.55,paint);
      brick(x,1.24,-39.2,3.02,.1,1.88,ivory);
      for (const dx of [-1.31,1.31]) rod(x+dx,1.8,-38.6,.05,2,steel);
      brick(x,2.64,-39,3.24,.14,2.55,i%2 ? '#69767f' : paint);
      brick(x,2.48,-40.22,3.24,.24,.1,paint);
      for (let j=-3;j<=3;j++) rod(x+j*.32,1.46,-39.64,.12,.34,j%2 ? gold : '#a1c5bc');
    }
    for (const side of [-1,1]) {
      park('erick',side*(w/2+2.4),-42.8,side*.22);
      park('auto',side*(w/2+7.15),-42.65,side*.12);
    }
    if (spj) exhibit(brick,rod);
    else for (let i=0;i<6;i++) park(i%2?'auto':'erick',-12-i*2.52,-34,1.7);
  }
  // Small groups waiting beside the steps and vendors, outside the traffic aisle.
  const people = {};
  function waiting(kind,x,z,yaw) {
    (people[kind] ||= []).push({x,y:0,z,yaw,mode:MODE.idle,phase:random()*10,
      ...bodyFor(random,kind), ...dressPerson(random,'gangetic',kind)});
  }
  for (const side of [-1,1]) {
    const z = -step-2.95;
    for (let i=0;i<(lite?2:4);i++) {
      const x = side*(2+i*2.6);
      waiting(i%2?'traveller':'salwar',x,z-random()*.4,side*1.5);
      waiting(i%2?'woman':'man2',x+side*.95,z-.32,-side*1.5);
    }
    if (!patna) for (let i=0;i<3;i++)
      waiting('man2',side*((spj?11:6)+2.2+i*3.35),-37.48,Math.PI);
  }
  for (const [kind,list] of Object.entries(people)) frame.add(crowd(kind,list,{lod:true,local:false}));
  b.build(frame);
}

// Samastipur Station Road's green static steam exhibit, alongside the market.
function exhibit(brick,rod) {
  const green='#286b50', z=-33;
  brick(-20,.66,z,12,1.32,4,'#984738');
  brick(-20,1.35,z,12.2,.16,4.2,ivory);
  for (const side of [-1,1]) {
    rod(-20,1.5,z+side*.88,.08,11.8,steel,0,Math.PI/2);
    for (const x of [-23.2,-21.35,-19.5,-17.65,-15.95]) {
      rod(x,2.32,z+side*.88,.78,.24,ink,Math.PI/2);
      rod(x,2.32,z+side*1.02,.62,.06,'#ad392a',Math.PI/2);
      rod(x,2.32,z+side*1.08,.21,.14,steel,Math.PI/2);
    }
    brick(-20,2.16,z+side*1.19,7.7,.12,.12,ivory);
    brick(-17,4.9,z+side*1.34,1.73,.94,.08,ink);
    brick(-17,4.9,z+side*1.4,.1,.94,.08,gold);
  }
  brick(-20,3,z,10.3,.27,2.64,'#a52f25');
  rod(-21,4.08,z,1,7.1,ink,0,Math.PI/2);
  for (const x of [-24.1,-22.2,-19.6]) rod(x,4.08,z,1.025,.09,gold,0,Math.PI/2);
  brick(-20.3,3.82,z,5.3,1.28,2.48,green);
  brick(-17,4.34,z,2.82,2.55,2.66,green);
  brick(-17,5.68,z,3.25,.18,3,ink);
  rod(-23.6,5.29,z,.32,1.3,ink);
  rod(-23.6,5.94,z,.41,.1,gold);
  rod(-21.4,5.21,z,.44,.52,ink);
}
