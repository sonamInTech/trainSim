// TerrainGenerator.js: Facade exporting the multi-biome Ground heightfield,
// chunk geometry generator and regional configuration profiles.
export { Ground, terrainChunk, REGION_CFG, coastalSeaFactor } from '../terrain.js';
export { getBiomeProfile, normalizeRegionId } from './RegionalBiomeManager.js';
