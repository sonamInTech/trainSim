// WAP-7HS (CLW, 25 kV AC 3-phase passenger locomotive, Co-Co, 160 km/h): in reality the body of the WAP-7 with other gears and yaw dampers,
// so wap7.js builds it. Here are its colours, lettering and marks after the supplied drawings of 39112 Gomoh.
import { PI, FONT } from '../lib/util.js';
import { buildCoCo } from './wap7.js';

export const WAP7HS_LIVERIES = {
  gomoh: {
    name: 'Gomoh (GMO) "39112"', type: 'WAP7',
    number: '39112', shed: 'GOMOH', zone: 'ECR',
    base: '#f2f2f0', stripe: '#b51a1c', low: '#2f3237', sideBrand: 'INDIAN RAILWAYS', sideFont: 'en',
    note: 'Number, lettering and colours after the supplied drawings of 39112.',
  },
  gzb: {
    name: 'Ghaziabad (GZB) "WAP-7HS 30750"', type: 'WAP-7HS',
    number: '30750', shed: 'GHAZIABAD', zone: 'NR',
    base: '#eceef0', stripe: '#b3271f', low: '#363a40', sideBrand: 'INDIAN RAILWAYS', sideFont: 'en', crest: true,
    note: 'Number, crest and colours of WAP-7HS 30750.',
  },
  gzb11577: {
    name: 'Ghaziabad / Howrah "WAP-7HS 11577"', type: 'WAP-7HS',
    number: '11577', shed: 'GHAZIABAD', zone: 'NR',
    base: '#e8eaec', stripe: '#b1291f', low: '#34383e', sideBrand: 'भारतीय रेल', sideFont: 'dev',
    note: 'Number and colours of 11577.',
  },
  gzbp7: {
    name: 'Ghaziabad "Navkiran P7 30201"', type: 'WAP-7HS',
    number: '30201', shed: 'GHAZIABAD', zone: 'NR',
    base: '#f1f2f0', stripe: '#c0392a', low: '#3f434a', sideBrand: 'भारतीय रेल', sideFont: 'dev', p7: true,
    note: 'Number, colours and P7 lettering of 30201.',
  },
};

function drawIRCrest(c, w, h) {
  const cx = w / 2, cy = h / 2, R = w * 0.43;
  c.fillStyle = '#c82020';
  c.beginPath(); c.arc(cx, cy, R, 0, PI * 2); c.fill();
  c.strokeStyle = '#f5f5f2'; c.lineWidth = w * 0.04;
  c.beginPath(); c.arc(cx, cy, R * 0.86, 0, PI * 2); c.stroke();
  c.strokeStyle = '#ffd24d'; c.lineWidth = w * 0.032;
  c.beginPath(); c.arc(cx, cy, R * 0.54, 0, PI * 2); c.stroke();
  c.fillStyle = '#ffd24d';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 0.16, cy + Math.sin(a) * R * 0.16);
    c.lineTo(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52);
    c.stroke();
  }
  c.fillStyle = '#ffffff';
  c.font = `800 ${Math.round(w * 0.13)}px ${FONT.bar}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('IR', cx, cy + 1);
}

for (const lv of Object.values(WAP7HS_LIVERIES)) Object.assign(lv, { hs: true, cabStripe: lv.stripe, ink: '#1f2226', crest: lv.crest && drawIRCrest });
export function buildWAP7HS(liveryId = 'gomoh') { return buildCoCo(WAP7HS_LIVERIES[liveryId] || WAP7HS_LIVERIES.gomoh, 'WAP-7HS'); }
