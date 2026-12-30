// The railway's land round a station of a real line: the yard in front of the building with its offices (precinct.js), every one after its
// own ground and joined to a road, and the small things beside the tracks (yardDetail.js).
import { THREE } from '../lib/util.js';
import { yardDetail } from './yardDetail.js';
import { Builder } from './buildings.js';
import { cityLook } from './cityStyles.js';
import { forecourt } from './biharForecourt.js';
import { turnShift, frameAt, stationMaterials } from './station.js';
import { turnedPath } from '../rail/network.js';
import { parkMany } from './vehicles.js';
import { precinctGen } from './precinctBuild.js';
import { plantTrees } from './nature.js';

export function* realYardGen(world, st) {
  const g = new THREE.Group(), land = world.land; if (st.size === 'halt' || st.category === 'rural_halt') {
    if (land.sidings) yield* yardDetail(world,st,g,[]);
    return g;
  }
  const region = land.styleAt({ x: st.lx, z: st.lz }).reg, S = cityLook(st, region), Q = land.yard(st), B = new Builder({ tile: 260 }), shadows = world.gfx.shadows !== 'off'; if (!Q) return g;
  // planned one by one, like the yards of the classic lines, and joined to a road by land.layDrives
  yield* precinctGen(Q, { g, path: world.path, B, land, S, reg: region, lite: world.lite, shadows, up: 0.17 });
  if (Q.drawn) { // Madhubani and Samastipur: the forecourt drawn after pictures
    const cars = [], frame = frameAt(st.side ? turnedPath(world.path, st.s, turnShift(st)) : world.path, st.s, 0, -.39);
    forecourt(frame, st.id, stationMaterials(), cars, world.lite);
    if (st.id === 'MBI') {
      B.at(frame.position.x, frame.position.z, frame.position.y, frame.rotation.y);
      for (const side of [-1, 1]) {
        B.tree(side * 20, -39, 'neem', .74);
        B.tree(side * 31, -34, 'mango', .85);
      }
    }
    g.add(frame); yield; yield* parkMany(g, cars, region, shadows, world.lite);
  }
  yield* B.buildGen(g); if (land.sidings && land.corridor) yield* yardDetail(world, st, g, B.trees); else plantTrees(g, B.trees); return g;
}
