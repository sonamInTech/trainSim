// Real station coordinates (WGS84) from the datameet Indian Railways dataset (CC0 1.0 public domain):
// https://github.com/datameet/railways (stations.json). Game station ids are kept for save compatibility;
// `code` is the real station code (Jalandhar City is JUC; JRC is Jalandhar Cantt).
export const STATION_GEO = {
  ASR: { code: 'ASR', name: 'Amritsar Jn', lat: 31.631512, lon: 74.858025 },
  BEAS: { code: 'BEAS', name: 'Beas', lat: 31.519374, lon: 75.290809 },
  JRC: { code: 'JUC', name: 'Jalandhar City', lat: 31.331665, lon: 75.591499 },
  JP: { code: 'JP', name: 'Jaipur Jn', lat: 26.920203, lon: 75.786923 },
  JOB: { code: 'JOB', name: 'Asalpur Jobner', lat: 26.900084, lon: 75.423467 },
  FL: { code: 'FL', name: 'Phulera Jn', lat: 26.872814, lon: 75.245456 },
  PUNE: { code: 'PUNE', name: 'Pune Jn', lat: 18.529378, lon: 73.873086 },
  TGN: { code: 'TGN', name: 'Talegaon', lat: 18.734829, lon: 73.672014 },
  LNL: { code: 'LNL', name: 'Lonavala', lat: 18.748883, lon: 73.407657 },
  KJT: { code: 'KJT', name: 'Karjat', lat: 18.911158, lon: 73.320691 },
  RN: { code: 'RN', name: 'Ratnagiri', lat: 16.990215, lon: 73.337812 },
  VID: { code: 'VID', name: 'Vilavade', lat: 16.654012, lon: 73.591024 },
  KKW: { code: 'KKW', name: 'Kankavli', lat: 16.269044, lon: 73.702518 },
  SWV: { code: 'SWV', name: 'Sawantwadi Rd', lat: 15.908011, lon: 73.841033 },
  KLK: { code: 'KLK', name: 'Kalka', lat: 30.836412, lon: 76.935518 },
  KOTI: { code: 'KOTI', name: 'Koti', lat: 30.880522, lon: 76.989011 },
  DMP: { code: 'DMP', name: 'Dharampur', lat: 30.901245, lon: 77.022541 },
  SML: { code: 'SML', name: 'Shimla', lat: 31.103418, lon: 77.159712 },
  PRYJ: { code: 'PRYJ', name: 'Prayagraj Jn', lat: 25.446812, lon: 81.829514 },
  MZP: { code: 'MZP', name: 'Mirzapur', lat: 25.133721, lon: 82.564418 },
  DDU: { code: 'DDU', name: 'Pt. DDU Jn', lat: 25.276814, lon: 83.122522 },
  NDLS: { code: 'NDLS', name: 'New Delhi', lat: 28.642892, lon: 77.219089 },
  SOL: { code: 'SOL', name: 'Solan', lat: 30.908420, lon: 77.096730 },
  CNB: { code: 'CNB', name: 'Kanpur Central', lat: 26.453915, lon: 80.351166 },
  PNBE: { code: 'PNBE', name: 'Patna Jn', lat: 25.603360, lon: 85.137604 },
  KIUL: { code: 'KIUL', name: 'Kiul Jn', lat: 25.174610, lon: 86.101420 },
  ASN: { code: 'ASN', name: 'Asansol Jn', lat: 23.688940, lon: 86.979140 },
  BWN: { code: 'BWN', name: 'Barddhaman Jn', lat: 23.250420, lon: 87.870610 },
  SDAH: { code: 'SDAH', name: 'Sealdah', lat: 22.567610, lon: 88.370540 },
};
export const GEO_SOURCES = [
  { what: 'Real map lines (track, roads, water, buildings)', who: '© OpenStreetMap contributors, Overture Maps Foundation', url: 'https://www.openstreetmap.org/copyright', licence: 'ODbL' },
  { what: 'Real map lines (heights)', who: 'Copernicus DEM GLO-30, © DLR e.V., © Airbus Defence and Space', url: 'https://doi.org/10.5270/ESA-c5d3d65', licence: 'provided under COPERNICUS by the European Union and ESA' },
  { what: 'Real map lines (colours of the ground)', who: 'modified Copernicus Sentinel data 2023-2025', url: 'https://sentinels.copernicus.eu', licence: 'free, full and open' },
  { what: 'Real map lines (land cover)', who: '© ESA WorldCover project 2021, modified Copernicus Sentinel data', url: 'https://esa-worldcover.org', licence: 'CC BY 4.0' },
  { what: 'Madhubani to Patna: brick kilns, some ponds, landmarks and station details', who: 'drawn by hand after Esri World Imagery (Esri, Vantor, Airbus DS), no picture included', url: 'https://www.arcgis.com/home/item.html?id=8e90a00a0a6845a49262e0b756f57a10', licence: 'tracing allowed by Esri' },
  { what: 'Recordings of trains, rain, thunder and a station', who: 'nikitralala, byronbyron, Wakerone, odilonmarcenaro, JotrainG, alanafreesound, brianbaltar, TRP, thma, tijaylfs (Freesound)', url: 'https://freesound.org', licence: 'CC0 1.0' },
  { what: 'Software', who: 'Three.js', url: 'https://threejs.org', licence: 'MIT' },
  { what: 'Glow, colours and edge smoothing', who: 'Postprocessing, Raoul van Rüschen', url: 'https://github.com/pmndrs/postprocessing', licence: 'Zlib' },
  { what: 'Contact shadows', who: 'N8AO, N8python', url: 'https://github.com/N8python/n8ao', licence: 'CC0 1.0' },
  { what: 'Station coordinates', who: 'datameet Indian Railways data', licence: 'CC0 1.0', url: 'https://github.com/datameet/railways' },
  { what: 'Imported maps (optional)', who: 'OpenStreetMap contributors', licence: 'ODbL 1.0', url: 'https://www.openstreetmap.org/copyright' },
];
const R_LAT = 110574, R_LON = 111320;
// local metres east/north of an origin
export function enu(lat, lon, lat0, lon0) { return [(lon - lon0) * R_LON * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * R_LAT]; }
export function distKm(a, b) { const [e, n] = enu(b.lat, b.lon, a.lat, a.lon); return Math.hypot(e, n) / 1000; }
// Sun position (NOAA general solar position equations). hours = local time in IST (UTC+5:30).
// Returns elevation (rad) and azimuth (rad, clockwise from true north).
export function solarPosition(lat, lon, date, hours) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0), doy = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start) / 864e5);
  const utcH = hours - 5.5, g = ((2 * Math.PI) / 365) * (doy - 1 + (utcH - 12) / 24);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = hours * 60 + eqt + 4 * lon - 60 * 5.5, ha = ((tst / 4 - 180) * Math.PI) / 180, phi = (lat * Math.PI) / 180;
  const cz = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha), zen = Math.acos(Math.max(-1, Math.min(1, cz)));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI;
  return { elev: Math.PI / 2 - zen, az };
}
