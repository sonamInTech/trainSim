// EnvironmentStreamingManager.js: Coordinates regional chunk props (coastlines, oceans,
// Kerala backwaters, Assam tea estates, Dhanbad-Asansol coal industry & Deccan granite tors)
// cleanly inside World chunk streaming with proper disposal & smoke emitter registration.
import { buildCoastalChunk } from './CoastalEnvironmentGenerator.js';
import { buildTeaEstateChunk } from './AgriculturalFieldGenerator.js';
import { buildPlateauTorsChunk } from './MountainEnvironmentGenerator.js';
import { buildCoalIndustryChunk } from './BuildingPlacementSystem.js';

export function buildRegionalEnvironmentChunk(world, s0, s1, seed, avoid, dyn = null) {
  const groups = [];
  const coast = buildCoastalChunk(world.path, world.ground, world.region, s0, s1, seed, avoid);
  if (coast) groups.push(coast);

  const tea = buildTeaEstateChunk(world.path, world.ground, world.region, s0, s1, seed, avoid);
  if (tea) groups.push(tea);

  const tors = buildPlateauTorsChunk(world.path, world.ground, world.region, s0, s1, seed, avoid);
  if (tors) groups.push(tors);

  const coal = buildCoalIndustryChunk(world.path, world.ground, world.region, s0, s1, seed, avoid);
  if (coal) {
    groups.push(coal);
    if (coal.userData && coal.userData.chimneys && world.smoke) {
      coal.userData.chimneys.forEach((pos) => {
        const e = { pos, rate: 5.5, spread: 0.7, rise: 2.0, s0: 1.0, s1: 9.0, life: 12, alpha: 0.34, shade: 0.42 };
        world.smoke.emitters.add(e);
        if (dyn) dyn.push(['smoke', e]);
      });
    }
  }
  return groups;
}
