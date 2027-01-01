// EnvironmentStreamingManager.js: Coordinates regional chunk props (coastlines, oceans,
// Kerala backwaters, Assam tea estates & Deccan granite tors)
// cleanly inside World chunk streaming with proper disposal.
import { buildCoastalChunk } from './CoastalEnvironmentGenerator.js';
import { buildTeaEstateChunk } from './AgriculturalFieldGenerator.js';
import { buildPlateauTorsChunk } from './MountainEnvironmentGenerator.js';

export function buildRegionalEnvironmentChunk(world, s0, s1, seed, avoid) {
  const groups = [];
  const coast = buildCoastalChunk(world.path, world.ground, world.region, s0, s1, seed, avoid);
  if (coast) groups.push(coast);

  const tea = buildTeaEstateChunk(world.path, world.ground, world.region, s0, s1, seed, avoid);
  if (tea) groups.push(tea);

  const tors = buildPlateauTorsChunk(world.path, world.ground, world.region, s0, s1, seed, avoid);
  if (tors) groups.push(tors);
  return groups;
}
