// Inverse of scripts/real/make.py's local tangent grid (x east, z south).
// Origins are the rounded centres of the waypoints in make_lines.py, not
// the bounding box of the finished track, which has overruns at each end.
import { lay } from '../data/real/stationRail.js';
const origins = {
  r_punjab: [31.482, 75.229],
  r_rajasthan: [26.896, 75.52],
  r_ghats: [18.719, 73.598],
  bhor: [18.83, 73.364],
  r_konkan: [16.435, 73.572],
  r_gangetic: [25.29, 82.474],
  r_mithila: [26.104, 85.932],
  r_tirhut: [25.855, 85.428],
  r_kashmir: [33.11, 74.99],
};
// mapped: the two lines of Bihar with their own style of ponds, streets and halls; charted: every line drawn from map data
export const mapped = route => !!route && (route.real === 'r_mithila' || route.real === 'r_tirhut');
export const charted = route => !!route && Object.hasOwn(origins, route.real);

export function locationAt(id, x, z) {
  const [lat, lon] = origins[id];
  return [lat - z / 110650, lon + x / (111320 * Math.cos(lat * Math.PI / 180))];
}

export function satelliteURL(lat, lon) {
  const params = new URLSearchParams({
    api: '1', map_action: 'map', center: lat.toFixed(6) + ',' + lon.toFixed(6),
    zoom: '18', basemap: 'satellite'
  });
  return 'https://www.google.com/maps/@?' + params;
}

// Shared by the route viewer and the 3D scenery. The packed rectangles
// store half-metre centres, quarter-metre widths and 32 orientations.
export function footprint(section, i) {
  const b = section.b, j = 5 * i, u = b[j + 3] + 16384;
  return {
    x: section.o[0] + b[j] / 2, z: section.o[1] + b[j + 1] / 2,
    l: b[j + 2] + 128, w: (u & 1023) / 4, a: (u >> 10) * Math.PI / 31,
    k: b[j + 4] & 31, f: b[j + 4] >> 5
  };
}

// Width projected across the railway, including the corners of skewed houses.
export function crossTrackRadius(l, w, angle) {
  return (Math.abs(Math.sin(angle)) * l + Math.abs(Math.cos(angle)) * w) / 2;
}

// Inverse of locationAt. Both routes use east/south metres, but each has
// its own tangent origin. Keep shared station detail in geographic space.
export function gridPoint(id, lat, lon) {
  const [a,b] = origins[id];
  return [(lon-b)*111320*Math.cos(a*Math.PI/180), (a-lat)*110650];
}

// The source routes follow different tracks through SPJ. The simulator
// instead extrudes all eight tracks to the right of its reference line.
// Anchor the middle of that bank to the same axis in both projections.
// The long edges of the mapped platforms give an east/south angle of
// about 37.5 degrees. Their outer faces straddle the station pin unevenly.
export function decodeLine(id, raw) {
  const line = { step:raw.step, x:raw.x.map(v=>v/10), z:raw.z.map(v=>v/10), y:raw.y.map(v=>v/100) };
  if (lay[id]) { // the bank of tracks at every station lies where the map has it
    const knots = lay[id], n = line.x.length, x = line.x.slice(), z = line.z.slice(); let k = 0;
    for (let i=0; i<n; i++) {
      const s = i*line.step; while (k<knots.length-2 && knots[k+1][0]<s) k++;
      const [a,p] = knots[k], [b,q] = knots[k+1], t = Math.min(1,Math.max(0,(s-a)/(b-a||1)));
      const d = p+(q-p)*t*t*t*(10+t*(-15+6*t)); if (!d) continue;
      const j = Math.max(0,i-1), m = Math.min(n-1,i+1), h = Math.atan2(z[m]-z[j],x[m]-x[j]);
      line.x[i] -= Math.sin(h)*d; line.z[i] += Math.cos(h)*d;
    }
    return line;
  }
  if (id !== 'r_mithila' && id !== 'r_tirhut') return line;
  shiftBanks(id, line);
  const dir = id === 'r_mithila' ? 1 : -1;
  const stop = dir === 1 ? 75330 : 1060;
  const [x,z] = gridPoint(id,25.85928,85.78664);
  const angle = 37.5*Math.PI/180, u = Math.cos(angle), v = Math.sin(angle);
  const d = 21 - dir * 57.2/2;
  for (let i=0; i<line.x.length; i++) {
    const s = dir*(i*line.step-stop);
    if (Math.abs(s) >= 850) continue;
    // The complete platform is straight. Ease the correction to zero
    // outside the approaches without changing any stop distances or grades.
    const t = Math.max(0, (Math.abs(s)-330)/520);
    const weight = 1 - t*t*t*(10+t*(-15+6*t));
    line.x[i] += (x + s*u - d*v - line.x[i])*weight;
    line.z[i] += (z + s*v + d*u - line.z[i])*weight;
  }
  return line;
}

// Shift a whole bank of platform tracks when the mapped through track is
// near its middle. Signed metres from the route to the first running rail,
// estimated from the outer platform cross sections at these station pins.
// End the transition before nearby level crossings and bridge abutments.
const banks = {
  r_mithila: [
    [18420,-23,515], // Sakri
    [25180,-24,720], // Tarsarai
    [58560,-10,500], // Rambhadrapur
  ],
  r_tirhut: [
    [14620,-14,760], [27960,-15,760], [101440,-8,690],
    [106840,-37,930], // Hajipur
    [115930,-6,730], [127350,-29,850], [133400,-8,740],
  ],
};
function shiftBanks(id, line) {
  for (const [s,offset,reach] of banks[id]) {
    const j = Math.round(s/line.step);
    const a = Math.atan2(line.z[j+3]-line.z[j-3],line.x[j+3]-line.x[j-3]);
    for (let i=Math.ceil((s-reach)/line.step); i*line.step<s+reach; i++) {
      const t = Math.max(0,(Math.abs(i*line.step-s)-175)/(reach-175));
      const d = offset*(1-t*t*t*(10+t*(-15+6*t)));
      line.x[i] -= Math.sin(a)*d;
      line.z[i] += Math.cos(a)*d;
    }
  }
}
