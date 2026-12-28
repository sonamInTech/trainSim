// Run offline with node scripts/test-bihar.mjs. Test against the shipped
// route files, so a new map export cannot silently shift the comparison pins.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { REAL } from '../www/js/data/real/lines.js';
import { mappedWays } from '../www/js/world/railDetail.js';
import { decodeLine, gridPoint, locationAt, satelliteURL, mapped, footprint, crossTrackRadius } from '../www/js/world/corridor.js';

const read = (id, name) => JSON.parse(readFileSync(new URL(
  '../www/assets/real/' + id + '/' + name + '.json', import.meta.url), 'utf8'));
assert.equal(mapped(REAL.r_ghats), false);
assert.equal(mapped(null), false);
assert.equal(crossTrackRadius(40, 8, 0), 4);
assert.equal(crossTrackRadius(40, 8, Math.PI / 2), 20);
assert.ok(crossTrackRadius(40, 8, Math.PI / 4) > 16);
const sites = new Set(), platforms = new Set();
let stations = 0, buildings = 0, sections = 0;
for (const route of [REAL.r_mithila, REAL.r_tirhut]) {
  assert.ok(mapped(route));
  const { line:raw, n } = read(route.real, 'line');
  const line = decodeLine(route.real,raw);
  for (const st of route.stations) {
    const i = Math.round(st.s / line.step);
    const [lat,lon] = locationAt(route.real, line.x[i], line.z[i]);
    const [a,b] = locationAt(route.real, ...gridPoint(route.real,st.lat,st.lon));
    assert.ok(Math.abs(st.lat-a)<1e-8 && Math.abs(st.lon-b)<1e-8);
    const ways = [...mappedWays(route.real,st)];
    assert.ok(ways.some(w=>w.kind==='rail'),st.id);
    for (const w of ways) {
      assert.ok(w.points.length>=2 && w.points.flat().every(Number.isFinite),st.id);
      if (w.kind==='platform') platforms.add(st.id);
    }
    sites.add(st.id);
    // A mapped station point may be on the platform/building rather than
    // the centreline, and samples are spaced twenty metres apart.
    const offset = Math.hypot((lat-st.lat)*110650,(lon-st.lon)*111320*Math.cos(lat*Math.PI/180));
    assert.ok(offset < 65, st.name + ' offset ' + offset);
    const url = new URL(satelliteURL(lat, lon));
    assert.equal(url.hostname, 'www.google.com');
    assert.equal(url.searchParams.get('basemap'), 'satellite');
    assert.equal(url.searchParams.get('center'), lat.toFixed(6)+','+lon.toFixed(6));
    stations++;
  }
  for (let k = 0; k < n; k++) {
    const d = read(route.real, 's'+k);
    const bytes = gunzipSync(Buffer.from(d.b,'base64'));
    assert.equal(bytes.byteLength, 10*d.bn);
    d.b = new Int16Array(bytes.buffer,bytes.byteOffset,d.bn*5);
    for (let j = 0; j < d.bn; j++) {
      const h = footprint(d,j);
      assert.ok(h.l >= 3 && h.w >= 2 && h.a >= 0 && h.a <= Math.PI);
      assert.ok(Number.isFinite(h.x + h.z));
      buildings++;
    }
    sections++;
  }
}
assert.equal(sites.size,42);
assert.equal(platforms.size,20);
console.log('Checked station pins and rail geometry for',sites.size,'locations.');
console.log('Checked', stations, 'station positions,', sections, 'map sections and', buildings, 'footprint records.');

// A shoreline must survive streaming a neighbouring map section out of
// memory, and a dry island inside a pond must stay dry.
const { PondBed } = await import('../www/js/world/pondBed.js');
const mask = new PondBed();
const square = (lo,hi) => [lo,lo,10,hi,lo,10,hi,hi,10,lo,hi,10];
const section = { D: { o: [-12,-12], water: [['l',null,[square(0,24),square(6,18)]]] } };
const other = { D: { o: [20,20], water: [['l',null,[square(0,24)]]] } };
for (const s of [section, other]) for (const _ of mask.attach(s)) {}
assert.ok(mask.at(-10,-10) < 1);
assert.equal(mask.at(0,0),Infinity);
assert.equal(mask.at(14,14),Infinity);
mask.detach(section);
assert.equal(mask.at(-10,-10),Infinity);
assert.ok(mask.at(21,21) < 1);
mask.detach(other);
assert.equal(mask.cells.size,0);

const water = { D: read('r_mithila','s0') };
for (const _ of mask.attach(water)) {}
const { line } = read('r_mithila','line');
const i = REAL.r_mithila.stations[0].s / line.step;
const x = line.x[i]/10, z = line.z[i]/10;
assert.ok(Number.isFinite(mask.at(x+45,z)), 'Madhubani pond missing');
assert.equal(mask.at(x,z),Infinity);
console.log('Verified the Madhubani pond, dry islands and section unloading.');
