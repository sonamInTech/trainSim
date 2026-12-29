import { officeAt } from './biharStations.js';
// Trees round the yards of the two lines of Bihar. The tracks themselves are laid by sidings.js and drawn by yardTracks.js.
import { rng } from '../lib/util.js';
import { plantTrees } from './nature.js';
import { stationLand } from './station.js';

export function* yardDetail(world, st, group, trees) {
  const {land, path} = world;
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
    if (!hue || land.isTaken(x,z) || officeAt(st,s,d,4) || land.inYard(s,d,2) ||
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
