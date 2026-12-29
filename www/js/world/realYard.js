import { officeAt } from './biharStations.js';
// The railway's land round a station of a real line: the same car parks, stands, offices and quarters as on the classic lines
// (stationYard.js), laid out on the open strip the map houses keep clear of, on the side where the station building stands.
import { THREE, rng } from '../lib/util.js';
import { yardDetail } from './yardDetail.js';
import { Builder } from './buildings.js';
import { cityLook, townSize } from './cityStyles.js';
import { buildStationYard } from './stationYard.js';
import { forecourt } from './biharForecourt.js';
import { stationBridges, turnShift, frameAt, stationMaterials } from './station.js';
import { turnedPath } from '../rail/network.js';
import { parkMany } from './vehicles.js';
import { precinctGen } from './precinctBuild.js';
import { plantTrees } from './nature.js';

export function* realYardGen(world, st) {
  const g = new THREE.Group(), land = world.land; if (st.size === 'halt' || st.category === 'rural_halt') {
    if (land.sidings) yield* yardDetail(world,st,g,[]);
    return g;
  }
  const region = land.styleAt({ x: st.lx, z: st.lz }).reg, S = cityLook(st, region), size = townSize(st, S), c = st.s, k = st.side ? turnShift(st) : 0;
  const Q = land.yard(st); if (Q) { // planned one by one, like the yards of the classic lines
    const B = new Builder({ tile: 260 }); yield* precinctGen(Q, { g, path: world.path, B, land, S, reg: region, lite: world.lite, shadows: world.gfx.shadows !== 'off', up: 0.17 }); yield* B.buildGen(g); if (land.sidings && land.corridor) yield* yardDetail(world, st, g, B.trees); else plantTrees(g, B.trees); return g;
  }
  const P = st.side ? turnedPath(world.path, c, k) : world.path, own = (s) => (st.side ? 2 * c - s : s), B = new Builder({ tile: 260 }), r = rng(st.index * 911 + 77);
  const F = { xz: (s, d) => { const p = P.world(s, d, 0); return [p.x, p.z]; }, y: (s, d) => { const p = P.world(s, d, 0); return land.surface(p.x, p.z); }, head: (s) => P.at(s, {}).h };
  const clear = (s, d) => { const p = P.world(s, d, 0), x = p.x, z = p.z; return !officeAt(st,own(s),st.side?k-d:d,14) && !land.isTaken(x, z) && land.wet(x, z) < 0.1 && land.roads.hit(x, z) > 1.5 && Math.abs(land.surface(x, z) - world.path.at(own(s), {}).y) < 2.4; };
  const ok = (s, d) => d === 0 || (d < 0 ? [-11.5, 0, 11.5] : [-4, 0, 4]).every((u) => clear(s, d + u)), reach = size > 0.85 ? 80 : size > 0.45 ? 40 : -60; // a small station has a stand and an office, no more
  const yard = yield* buildStationYard({ B, F, g, st, S, r, region, size, bench: false, ok, lite: world.lite, s0: st.s0 - reach, s1: st.s1 + reach, bridges: stationBridges(st, region).map(own), track: (s, d) => world.net.nearTrack(own(s), st.side ? k - d : d) }); yield;
  if (st.site && ['MBI','SPJ','PNBE'].includes(st.id)) {
    const frame = frameAt(P,c,0,-.39);
    forecourt(frame,st.id,stationMaterials(),yard.cars,world.lite);
    if (st.id === 'MBI') {
      B.at(frame.position.x,frame.position.z,frame.position.y,frame.rotation.y);
      for (const side of [-1,1]) {
        B.tree(side*20,-39,'neem',.74);
        B.tree(side*31,-34,'mango',.85);
      }
    }
    g.add(frame);
  }
  yield* B.buildGen(g);
  if (land.sidings) yield* yardDetail(world,st,g,B.trees);
  yield* parkMany(g, yard.cars, region, world.gfx.shadows !== 'off', world.lite); return g;
}
