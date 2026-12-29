import { officeAt } from './biharStations.js';
// Adjacent freight and workshop tracks. These sit outside the dispatched
// railway. The detailed track kit supplies the same broad gauge and sleepers.
import { rng } from '../lib/util.js';
import { trackChunk } from './track.js';
import { plantTrees } from './nature.js';
import { stationLand } from './station.js';

function sidingPath(points) {
  let i = 0;
  return { at(u,p) {
    while (i && points[i].u > u) i--;
    while (i < points.length-2 && points[i+1].u < u) i++;
    const a = points[i], b = points[i+1], t = (u-a.u)/(b.u-a.u);
    p.x = a.x+(b.x-a.x)*t;
    p.z = a.z+(b.z-a.z)*t;
    p.y = a.y+(b.y-a.y)*t;
    p.h = Math.atan2(b.z-a.z,b.x-a.x);
    return p;
  }};
}

function addTrack(group, pts) {
  if (pts.length < 2 || pts.at(-1).u-pts[0].u < 32) return;
  // Smooth isolated bumps in the elevation grid under a yard lead.
  const heights = pts.map(p=>p.y);
  for (let i=2;i<pts.length-2;i++) {
    const avg = (heights[i-2]+heights[i+2]+2*(heights[i-1]+heights[i+1])+3*heights[i])/9;
    pts[i].y = Math.max(avg, heights[i]-.12);
  }
  const g = trackChunk(sidingPath(pts),pts[0].u,pts.at(-1).u,{ electrified:false });
  for (const m of [...g.children]) {
    if (m.userData.nearOnly && !m.userData.nearAt)
      m.userData.nearAt = pts[pts.length>>1];
    group.add(m);
  }
}

export function* yardDetail(world, st, group, trees) {
  const {land, path} = world;
  for (const run of land.sidings.runs.get(st.id) || []) {
    let part = [];
    for (const {x,z,s,d,u} of run) {
      // Stop short of a level road or pond. Only the main network has
      // controlled crossings. Track in the fine strip uses its height.
      if (Number.isFinite(land.ponds?.at(x,z)) || land.roads.hit(x,z)<1.5) {
        addTrack(group,part);
        part = [];
        continue;
      }
      const y = Math.abs(d)<60 ? world.ground.height(s,d) : land.surface(x,z);
      part.push({x,z,u,y:y+.53});
    }
    addTrack(group,part);
    yield;
  }
  if (!land.corridor) return;
  // Fill gaps along banks and streets using WorldCover and the colour of
  // the local Sentinel sample. Yard trees are taken from the building kit.
  const rand = rng(Math.round(st.lat*100000));
  const [left,right] = stationLand(st);
  const max = world.lite ? 130 : 300;
  for (let i=0;i<3400 && trees.length<max;i++) {
    if (i%80===0) yield;
    const s = st.s0-80 + rand()*(st.platLen+160);
    const sign = rand()<.5 ? -1 : 1;
    const d = (sign<0 ? left : right) + sign*(4+rand()*225);
    const {x,z} = path.world(s,d);
    const hue = land.hue(x,z);
    if (!hue || land.isTaken(x,z) || officeAt(st,s,d,4) ||
        world.net.nearTrack(s,d)<9 || Number.isFinite(land.ponds.at(x,z))) continue;
    const cover = land.cover(x,z);
    const bank = [[10,0],[-10,0],[0,10],[0,-10]].some(([a,b])=>Number.isFinite(land.ponds.at(x+a,z+b)));
    const green = hue[1]-hue[0]>.005 && hue[1]>hue[2];
    if (!bank && !green && cover!==1 && cover!==2 && (cover!==5 || rand()>.32)) continue;
    if ((cover===4 && !bank) || cover===8) continue;
    const road = land.roads.hit(x,z);
    if (road<2.4 || (cover===5 && !bank && !green && road>22)) continue;
    const y = Math.abs(d)<60 ? world.ground.height(s,d) : land.surface(x,z);
    if (trees.some(t=>(t[0]-x)**2+(t[2]-z)**2<32)) continue;
    trees.push([x,y,z,rand()<.42?'mango':'neem',.52+rand()*.53,rand()*6.28]);
  }
  if (trees.length) plantTrees(group,trees);
}
