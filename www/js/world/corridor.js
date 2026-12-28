// Inverse of scripts/real/make.py's local tangent grid (x east, z south).
// Origins are the rounded centres of the waypoints in make_lines.py, not
// the bounding box of the finished track, which has overruns at each end.
const origins = { r_mithila: [26.104, 85.932], r_tirhut: [25.855, 85.428] };
export const mapped = route => !!route && Object.hasOwn(origins, route.real);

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
