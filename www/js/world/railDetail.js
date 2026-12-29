import { biharRail } from '../data/real/biharRail.js';
import { stationRail } from '../data/real/stationRail.js';
import { gridPoint } from './corridor.js';

// Platforms and tracks of a station as the map has them (for the profile of the station and the route map).
export function* mappedWays(id, st) {
  const [x,z] = gridPoint(id,st.lat,st.lon);
  for (const [kind,way,...coords] of (stationRail[id]?.[st.id]?.ways || biharRail[st.id] || [])) {
    const points = [];
    for (let i=0; i<coords.length; i+=2)
      points.push([x+coords[i]/10,z+coords[i+1]/10]);
    yield {kind,way,points};
  }
}
