// WeatherManager.js: Region-aware atmosphere, weather presets (including Light snowfall,
// Monsoon, Dense fog, Clear, Cloudy, Light rain, Thunderstorm), smooth fog transitions & lighting.
import { SkySystem, WEATHER, TIMES } from '../sky.js';
import { blendBiomeProperty, defaultWeatherForBiome } from './RegionalBiomeManager.js';
export { SkySystem, WEATHER, TIMES };

export function blendedFogDensityFor(bw, sky) {
  if (!sky || !bw) return null;
  const w = sky.weather || WEATHER.clear;
  const morning = 0.3 * (sky.morning || 0);
  const base = blendBiomeProperty(bw, (p) => p.weather.fogBase, 0.00095);
  return base * (w.fog * (1 + morning)) * (1 + (sky.night || 0) * 0.4);
}

export function recommendedWeatherForRegion(region) {
  return defaultWeatherForBiome(region);
}
