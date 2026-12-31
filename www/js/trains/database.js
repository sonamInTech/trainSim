// Train database: specifications (with sources), liveries, formations, unlocks and the reference manifest.
// All lengths are metres inside the engine; spec tables keep the published millimetre values.
import { buildWAP7, WAP7_LIVERIES } from './wap7.js';
import { buildWAP7AD, WAP7AD_LIVERIES } from './wap7ad.js';
import { buildWAP7HS, WAP7HS_LIVERIES } from './wap7hs.js';
import { buildWAP5, WAP5_LIVERIES } from './wap5.js';
import { buildWDM3A, WDM3A_LIVERIES } from './wdm3a.js';
import { buildWAG9, WAG9_LIVERIES } from './wag9.js';
import { buildWAG12B, WAG12B_LIVERIES } from './wag12b.js';
import { buildWDG4, WDG4_LIVERIES } from './wdg4.js';
import { buildVBCar, VB_LIVERIES } from './vandebharat.js';
import { buildMEMUCar, MEMU_LIVERIES } from './memu.js';
import { buildDEMUCar, DEMU_LIVERIES } from './demu.js';
import { buildB28Car, B28_LIVERIES } from './b28.js';
import { buildLHB, buildICF, COACH_LIVERIES } from './coaches.js';
import { buildBOXN, buildBLC } from './wagons.js';

const SRC = {
  wap7wiki: { title: 'Indian locomotive class WAP-7 (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Indian_locomotive_class_WAP-7' },
  wap7info: { title: 'loco-info.com WAP-7 data sheet', url: 'https://www.loco-info.com/view.aspx?id=13199' },
  wap5wiki: { title: 'Indian locomotive class WAP-5 (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Indian_locomotive_class_WAP-5' },
  irfcaE: { title: 'IRFCA FAQ: AC electric locomotive classes', url: 'https://irfca.org/faq/faq-loco2e.html' },
  irfcaD: { title: 'IRFCA FAQ: broad-gauge diesel classes', url: 'https://irfca.org/faq/faq-loco-2d.html' },
  serDiesel: { title: 'SER: main parameters of IR diesel locomotives', url: 'https://ser.indianrailways.gov.in/cris/uploads/files/1458887185017-LocoParameter.htm' },
  wdm3awiki: { title: 'Indian locomotive class WDM-3A (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Indian_locomotive_class_WDM-3A' },
  vbwiki: { title: 'Vande Bharat Express (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Vande_Bharat_Express' },
  vbtrain: { title: 'Vande Bharat (trainset) (Wikipedia)', url: 'https://www.wikipedia.org/wiki/Train_18' },
  vbspec: { title: 'ICF Specifications and Standards for Vande Bharat Trains (ICF MD SPEC-398)', url: 'https://www.scribd.com/document/601100243/VandeBharatTrains-spec-1' },
  vblivery: { title: 'Saffron-grey Vande Bharat livery (Zee News, Sep 2023)', url: 'https://zeenews.india.com/railways/indias-first-saffron-coloured-tirunelveli-madurai-chennai-vande-bharat-express-flagged-off-2666603.html' },
  b28wiki: { title: 'B28 trainset (Wikipedia)', url: 'https://en.wikipedia.org/wiki/B28_trainset' },
  b28bt: { title: "India's first bullet train (Business Today, 2 Nov 2026)", url: 'https://www.businesstoday.in/india/story/indias-first-bullet-train-is-almost-here-with-280-kmph-speed-wi-fi-557-seats-what-to-expect-565027-2026-11-02' },
  b28draw: { title: "BEML's drawing of the driving car, shown in this video (YouTube)", url: 'https://www.youtube.com/watch?v=_I16g88s9dk' },
  b28look: { title: 'Official colours of the B28, shown in this video (YouTube)', url: 'https://www.youtube.com/watch?v=X9Q8qtigagg' },
  colours: { title: 'Coach colour schemes (Zee News explainer)', url: 'https://zeenews.india.com/railways/indian-railways-explained-different-colour-of-train-coaches-rajdhani-shatabdi-vande-bharat-and-more-2492392.html' },
  railmitra: { title: 'Coach liveries (RailMitra)', url: 'https://www.railmitra.com/blog/different-colour-schemes-of-train-coaches-all-that-you-need-to-know' },
  lhbwiki: { title: 'LHB coach (Wikipedia)', url: 'https://www.wikipedia.org/wiki/LHB_coach' },
  shatabdi: { title: 'Shatabdi coaches (SATHEE, IIT Kanpur)', url: 'https://sathee.iitk.ac.in/sathee-railway-exams/student-corner/railway-gk/rolling-stock/shatabdi-coaches' },
};

// Trains without a locomotive: who builds their cars
const SETS = { vb: buildVBCar, memu: buildMEMUCar, demu: buildDEMUCar, b28: buildB28Car };

export const TRAINS = {
  wap7: {
    id: 'wap7', name: 'WAP-7', category: 'electric', builder: (lv) => buildWAP7(lv), liveries: WAP7_LIVERIES, defaultLivery: 'bza',
    desc: 'Three-phase 25 kV AC passenger workhorse built by CLW since 2000; the passenger sibling of the WAG-9.',
    specs: [['Axle arrangement', 'Co-Co'], ['Length over buffers', '20,562 mm'], ['Width', '3,152 mm'], ['Height (pantograph locked)', '4,255 mm'], ['Wheel diameter', '1,092 mm new'], ['Bogie wheelbase', '1,850 + 1,850 mm'], ['Weight', '123 t'], ['Power', '6,350 hp (4,740 kW) max'], ['Starting tractive effort', '322.4 kN'], ['Max speed', '140 km/h in game (WAP-7HS: 160)'], ['Traction', '25 kV AC, 3-phase IGBT']],
    phys: { powerKW: 4740, teKN: 322, vmax: 140, mass: 123, service: 0.55, emergency: 1.0, sound: 'electric', horn: [311, 370, 466] },
    unlock: { rank: 0, coins: 0 }, sources: [SRC.wap7wiki, SRC.wap7info, SRC.irfcaE],
    notes: 'Built from published dimensions and photographs of 39342 (Vijayawada) and others on Wikimedia Commons.',
  },
  wap7ad: {
    id: 'wap7ad', name: 'WAP-7 AD', category: 'electric', builder: buildWAP7AD, liveries: WAP7AD_LIVERIES, defaultLivery: 'tkd',
    desc: 'Tughlakabad 37873 pairs a wide, single windscreen with a sloping nose. Built by Banaras Locomotive Works in 2025.',
    specs: [['Locomotive', '37873 · WAP-7 AD'], ['Shed', 'Tughlakabad Electric'], ['Builder', 'BLW · 2025'], ['Propulsion', 'Medha'], ['Axle arrangement', 'Co-Co'], ['Power in game', '4,740 kW'], ['Mass in game', '123 t'], ['Max speed in game', '140 km/h']],
    phys: { powerKW: 4740, teKN: 322, vmax: 140, mass: 123, service: 0.55, emergency: 1.0, sound: 'electric', horn: [311, 370, 466] },
    unlock: { rank: 0, coins: 0 }, sources: [{ title: 'IRFCA · WAP-7 AD 37873', url: 'https://irfca.org/apps/locos/24222' }, SRC.wap7info],
    notes: 'Modelled from the supplied side, front, roof and three-quarter drawings of 37873, with a furnished driving cab. Driving performance uses the standard WAP-7 simulation.',
  },
  wap7hs: {
    id: 'wap7hs', name: 'WAP-7HS', category: 'electric', builder: (lv) => buildWAP7HS(lv), liveries: WAP7HS_LIVERIES, defaultLivery: 'gomoh',
    desc: 'High-speed (160 km/h) 25 kV AC 3-phase passenger variant with re-geared 3.2 transmission, yaw dampers, and 18.2 t lighter axle load for Shatabdi, Rajdhani, and Tejas corridors.',
    specs: [['Axle arrangement', 'Co-Co (yaw-damped)'], ['Length over buffers', '20,562 mm'], ['Width', '3,160 mm'], ['Height (pantograph locked)', '4,255 mm'], ['Height (pantograph raised)', '6,420 mm'], ['Weight', '109 t (18.2 t axle load)'], ['Power', '6,000 hp (4,476 kW)'], ['Starting tractive effort', '286 kN'], ['Gear ratio', '3.2'], ['Max service speed', '160 km/h (design 180 km/h)'], ['Traction', '25 kV AC, 3-phase IGBT']],
    phys: { powerKW: 4476, teKN: 286, vmax: 160, mass: 109, service: 0.62, emergency: 1.05, sound: 'electric', horn: [311, 370, 466] },
    unlock: { rank: 1, coins: 2200 }, sources: [SRC.wap7wiki, SRC.wap7info, SRC.irfcaE],
    notes: 'The real body of the WAP-7 with the lettering, colours and dark underframe of 39112 Gomoh from the supplied drawings, yaw dampers on the bogies and a furnished driving cab. Also in the colours of 30750, 11577 and P7 30201.',
  },
  wap5: {
    id: 'wap5', name: 'WAP-5', category: 'electric', builder: (lv) => buildWAP5(lv), liveries: WAP5_LIVERIES, defaultLivery: 'gzb30022',
    desc: 'Lightweight Bo-Bo high-speed passenger locomotive (ABB Lok 2000 family) that hauls Shatabdi and Gatimaan services.',
    specs: [['Axle arrangement', 'Bo-Bo'], ['Length over buffers', '18,162 mm'], ['Length over headstocks', '16,880 mm'], ['Bogie wheelbase', '2,800 mm'], ['Wheelbase', '13,000 mm'], ['Wheel diameter', '1,092 mm new'], ['Axle load', '19.5 t'], ['Weight', '78 t'], ['Power', '6,000 hp (4,500 kW)'], ['Starting tractive effort', '220 kN (estimated)'], ['Max speed', '160 km/h']],
    phys: { powerKW: 4500, teKN: 220, vmax: 160, mass: 78, service: 0.6, emergency: 1.05, sound: 'electric', horn: [349, 440, 523] },
    unlock: { rank: 2, coins: 2500 }, sources: [SRC.wap5wiki, SRC.irfcaE],
    notes: 'Modelled from the supplied drawings of 30022, with a furnished driving cab. Starting TE not found in sources inspected; 220 kN is an estimate scaled from axle load and adhesion. Livery: white with two red stripes; GZB units carry large "P-5" decals (Wikipedia).',
  },
  wdm3a: {
    id: 'wdm3a', name: 'WDM-3A', category: 'diesel', builder: (lv) => buildWDM3A(lv), liveries: WDM3A_LIVERIES, defaultLivery: 'classic',
    desc: 'DLW-built 3,100 hp ALCO mixed-traffic diesel. High short hood, Co-Co running gear and a blue and cream 16556 livery.',
    specs: [['Axle arrangement', 'Co-Co (ALCO cast trimount)'], ['Length overall', '17,132 mm'], ['Length over buffer beams', '15,862 mm'], ['Bogie centres', '10,516 mm'], ['Height', '4,185 mm'], ['Wheel diameter', '1,092 mm'], ['Weight', '112.8 t'], ['Axle load', '18.8 t'], ['Engine', 'ALCO 251-C, 16 cyl'], ['Power', '3,100 hp (later 3,300 hp)'], ['Starting tractive effort', '30.4 t (298 kN)'], ['Max speed', '120 km/h']],
    phys: { powerKW: 1900, teKN: 298, vmax: 120, mass: 112.8, service: 0.5, emergency: 0.95, sound: 'diesel', horn: [233, 294] },
    unlock: { rank: 0, coins: 0 }, sources: [SRC.irfcaD, SRC.serDiesel, SRC.wdm3awiki],
    notes: 'Rail power of 1,900 kW is estimated from the 3,100 hp gross rating. Sizes after the Indian Railways data sheet, shapes and the red 16447 after photographs (Wikimedia Commons); the other liveries are representative.',
  },
  vb: {
    id: 'vb', name: 'Vande Bharat', category: 'trainset', liveries: VB_LIVERIES, defaultLivery: 'blue',
    desc: 'ICF-built semi-high-speed electric multiple unit. No locomotive: traction is distributed along the set. Shown as the 16-car rake.',
    specs: [['Formation', '16 cars (2 driving trailers)'], ['Car length', '24,000 mm coupler to coupler'], ['Width', '3,240 mm'], ['Height', '4,140 mm'], ['Max service speed', '160 km/h'], ['Design speed', '180 km/h'], ['Power (16-car)', '7,200 kW (estimated)'], ['Weight (8-car)', '430 t (estimated)'], ['Body', 'Light-weight stainless steel']],
    phys: { powerKW: 7200, teKN: 380, vmax: 160, mass: 0, service: 0.85, emergency: 1.2, sound: 'emu', horn: [523, 659, 784] },
    unlock: { rank: 4, coins: 6000 }, sources: [SRC.vbwiki, SRC.vbtrain, SRC.vbspec, SRC.vblivery],
    notes: 'Car dimensions from ICF data (Wikipedia draft/table). Power for the 16-car set is an estimate (twice the 8-car figure). Liveries: first-gen white-blue and 2023 saffron-grey.',
  },
  // Test train: `test` switches on the quick physics (TrainPhysics.quick) and the test run (Session.test, TrainTrafficManager.testRoad)
  b28: {
    id: 'b28', name: 'B28 Bullet Train', category: 'trainset', liveries: B28_LIVERIES, defaultLivery: 'saffron',
    desc: "India's own bullet train, built by BEML with ICF for the Mumbai–Ahmedabad line. In the game it is the test train: 500 km/h in about ten seconds, an instant stop, no speed limits, and signals that clear by themselves.",
    specs: [['In the game', '500 km/h · instant stop · broad gauge'], ['Formation', '8 cars (two units of 4)'], ['Real service speed', '250 km/h'], ['Real design speed', '280 km/h'], ['Real gauge', '1,435 mm (standard)'], ['Length of the train', 'about 202 m'], ['Body', 'Stainless steel SUS301L'], ['Drive', 'IGBT, motors spread along the train'], ['Seats', '557 (3+2, one executive car 2+2)'], ['Height and width of the model', '4.05 m · 3.24 m (measured from the drawing)'], ['First train due', 'March 2027']],
    phys: { powerKW: 9000, teKN: 420, vmax: 500, mass: 0, service: 1, emergency: 2, sound: 'emu', horn: [392, 494, 587], test: true },
    unlock: { rank: 0, coins: 0 }, sources: [SRC.b28wiki, SRC.b28bt, SRC.b28draw, SRC.b28look],
    notes: 'Outside after the drawing and the official colours; sizes measured from the drawing. Bogies, roof fittings and the desk of the cab are estimated, as no pictures of them were found. Power lever = the speed you want (100% = 500 km/h). Full brake or the stop button = the train stands at once; move the power lever to go on.',
  },
  wag9: {
    id: 'wag9', name: 'WAG-9', category: 'electric', builder: (lv) => buildWAG9(lv), liveries: WAG9_LIVERIES, defaultLivery: 'bza',
    desc: 'Heavy 25 kV AC 3-phase freight locomotive built by CLW; the freight counterpart of the WAP-7 with geared traction for high tractive effort.',
    specs: [['Axle arrangement', 'Co-Co'], ['Length over buffers', '20,562 mm'], ['Width', '3,152 mm'], ['Weight', '123 t (WAG-9HC: 135 t)'], ['Power', '6,120 hp (4,565 kW)'], ['Starting tractive effort', '450 kN'], ['Max speed', '100 km/h'], ['Traction', '25 kV AC, 3-phase GTO/IGBT']],
    phys: { powerKW: 4565, teKN: 450, vmax: 100, mass: 123, service: 0.5, emergency: 0.95, sound: 'electric', horn: [277, 349, 415] },
    unlock: { rank: 1, coins: 1600 }, sources: [SRC.irfcaE, SRC.wap7wiki],
    notes: 'The same body as the WAP-7, in green with the yellow V on its front, drawn after photographs of 31179 (Wikimedia Commons). Built for heavy coal and container rakes.',
  },
  wag12b: {
    id: 'wag12b', name: 'WAG-12B', category: 'electric', builder: (lv) => buildWAG12B(lv), liveries: WAG12B_LIVERIES, defaultLivery: 'sre',
    desc: 'Alstom Prima T8 twin-section 25 kV AC heavy electric freight locomotive built at Madhepura; India\'s most powerful locomotive at 12,000 kW (16,000 hp).',
    specs: [['Axle arrangement', 'Bo-Bo + Bo-Bo (twin articulated sections)'], ['Length (overall)', '38,300 mm (2 × 19,150 mm)'], ['Width', '3,200 mm'], ['Height (roof)', '4,260 mm (pantograph locked)'], ['Weight', '180 t (2 × 90 t)'], ['Power', '12,000 kW (16,000 hp)'], ['Starting tractive effort', '706 kN'], ['Max speed', '120 km/h'], ['Traction', '25 kV AC, 50 Hz IGBT']],
    phys: { powerKW: 12000, teKN: 706, vmax: 120, mass: 180, service: 0.55, emergency: 1.0, sound: 'electric', horn: [293, 370, 440] },
    unlock: { rank: 2, coins: 3500 }, sources: [SRC.irfcaE],
    notes: 'Modelled from the Saharanpur (SRE 60033 / 60077) and 60027 Alstom Prima T8 reference photographs and orthographic sheets.',
  },
  wdg4: {
    id: 'wdg4', name: 'WDG-4 (EMD)', category: 'diesel', builder: (lv) => buildWDG4(lv), liveries: WDG4_LIVERIES, defaultLivery: 'classic',
    desc: 'EMD GT46MAC heavy freight diesel-electric with a wide cab, long engine hood and flared rear radiators.',
    specs: [['Axle arrangement', 'Co-Co (HTSC)'], ['Length over buffers', '21,240 mm'], ['Width', '3,050 mm'], ['Weight', '126 t'], ['Engine', 'EMD 16-710G3B-EC, 16 cyl'], ['Power', '4,000 hp (2,980 kW)'], ['Starting tractive effort', '520 kN'], ['Max speed', '105 km/h']],
    phys: { powerKW: 2980, teKN: 520, vmax: 105, mass: 126, service: 0.5, emergency: 0.95, sound: 'diesel', horn: [220, 277, 330] },
    unlock: { rank: 2, coins: 2800 }, sources: [SRC.irfcaD, SRC.serDiesel],
    notes: 'Built to haul heavy freight over steep ghats and non-electrified trunk routes like Konkan.',
  },
  memu: {
    id: 'memu', name: '3-Phase MEMU', category: 'trainset', liveries: MEMU_LIVERIES, defaultLivery: 'green',
    desc: 'Self-propelled 3-phase Mainline Electric Multiple Unit for rapid inter-station suburban and regional commuter runs. Shown as a 12-car rake.',
    specs: [['Formation', '12 cars (DMC + TC + MC × 4)'], ['Car length', '22,300 mm coupler to coupler'], ['Width', '3,250 mm'], ['Max service speed', '110 km/h'], ['Power (12-car)', '4,800 kW (estimated)'], ['Starting tractive effort', '340 kN'], ['Traction', '25 kV AC, 3-phase IGBT EMU']],
    phys: { powerKW: 4800, teKN: 340, vmax: 110, mass: 0, service: 0.85, emergency: 1.2, sound: 'emu', horn: [440, 554] },
    unlock: { rank: 1, coins: 1800 }, sources: [SRC.irfcaE],
    notes: 'High acceleration and rapid braking tuned for frequent suburban stops.',
  },
  demu: {
    id: 'demu', name: '12-Car DEMU', category: 'trainset', liveries: DEMU_LIVERIES, defaultLivery: 'redblue',
    desc: 'Diesel-Electric Multiple Unit for branch lines and non-electrified commuter routes: two Driving Motor Cars (DMC) with onboard diesel generators and ten Trailer Coaches (TC).',
    specs: [['Formation', '12 cars (DMC + 10 × TC + DMC)'], ['Coach length', '23,540 mm (DMC) / 22,860 mm (TC)'], ['Width', '3,200 mm'], ['Height', '4,000 mm'], ['Max speed', '110–120 km/h'], ['Power (2 × DMC)', '2,100 kW (2 × 1,400 hp est.)'], ['Traction', 'Diesel engine + electric traction']],
    phys: { powerKW: 2100, teKN: 260, vmax: 110, mass: 0, service: 0.78, emergency: 1.15, sound: 'diesel', horn: [247, 311] },
    unlock: { rank: 0, coins: 0 }, sources: [SRC.irfcaD],
    notes: 'Drawn after photographs of units at Nizamabad, Jaynagar and Jalna: one wide windscreen, radiator behind its lattice, roof fans, open doorways.',
  },
};

const lhb = (kind, code, n) => ({ t: 'lhb', kind, code, n });
const icf = (kind, code, n) => ({ t: 'icf', kind, code, n });
// Real-length rakes (coach positions from IRCTC / trainman.in charts, Nov 2026). Numbers are made up but unique.
const seq = (t, kind, pre, from, to, base) => Array.from({ length: to - from + 1 }, (_, i) => ({ t, kind, code: pre + (from + i), n: String(base + i) }));
const same = (t, kind, code, count, base) => Array.from({ length: count }, (_, i) => ({ t, kind, code, n: String(base + i) }));
export const FORMATIONS = {
  rajdhani: { id: 'rajdhani', name: 'Rajdhani Express', category: 'passenger', loco: 'wap7', compatible: ['wap7hs', 'wap7', 'wap5', 'wap7ad'], livery: 'rajdhani', unlock: { rank: 1, coins: 1500 },
    desc: 'All-AC overnight express linking state capitals with New Delhi. 20 LHB coaches: 1 First AC, 5 AC 2-tier, 11 AC 3-tier, pantry car and two end-on-generation cars.',
    cars: [lhb('EOG', 'EOG', '211001'), lhb('AC1', 'H1', '221042'), ...seq('lhb', 'AC2', 'A', 1, 5, 221118), lhb('PC', 'PC', '231209'), ...seq('lhb', 'AC3', 'B', 1, 11, 230457), lhb('EOG', 'EOG', '211002')] },
  shatabdi: { id: 'shatabdi', name: 'Shatabdi Express', category: 'passenger', loco: 'wap5', compatible: ['wap5', 'wap7hs', 'wap7', 'wap7ad'], livery: 'shatabdi', unlock: { rank: 2, coins: 2500 },
    desc: 'Day intercity chair-car express. 18 LHB coaches: 2 Executive Chair, 14 AC Chair Car and two generator cars.',
    cars: [lhb('EOG', 'EOG', '211031'), ...seq('lhb', 'EC', 'E', 1, 2, 241011), ...seq('lhb', 'CC', 'C', 1, 14, 242101), lhb('EOG', 'EOG', '211032')] },
  duronto: { id: 'duronto', name: 'Duronto Express', category: 'passenger', loco: 'wap7', compatible: ['wap7hs', 'wap7', 'wap7ad'], livery: 'duronto', unlock: { rank: 3, coins: 3500 },
    desc: 'Non-stop long-distance express in the yellow-green vinyl wrap. 20 LHB coaches: 1A, 2 × 2A, 6 × 3A, 8 sleepers, pantry, generator car and luggage van.',
    cars: [lhb('EOG', 'EOG', '211061'), lhb('AC1', 'H1', '221301'), ...seq('lhb', 'AC2', 'A', 1, 2, 221311), ...seq('lhb', 'AC3', 'B', 1, 6, 230701), lhb('PC', 'PC', '231401'), ...seq('lhb', 'SL', 'S', 1, 8, 250311), lhb('SLR', 'SLR', '251061')] },
  garibrath: { id: 'garibrath', name: 'Garib Rath', category: 'passenger', loco: 'wap7', compatible: ['wap7', 'wap7hs', 'wdm3a', 'wap7ad'], livery: 'garibrath', unlock: { rank: 1, coins: 1200 },
    desc: 'Affordable all-AC train in green livery. 22 LHB coaches: 20 AC 3-tier economy (G1–G20) and two generator cars.',
    cars: [lhb('EOG', 'EOG', '211081'), ...seq('lhb', 'AC3', 'G', 1, 20, 230901), lhb('EOG', 'EOG', '211082')] },
  lhbmail: { id: 'lhbmail', name: 'Mail/Express (LHB)', category: 'passenger', loco: 'wap7', compatible: ['wap7', 'wap7hs', 'wap7ad', 'wdm3a'], livery: 'rajdhani', unlock: { rank: 0, coins: 0 },
    desc: 'Mixed red and silver rake with General, Sleeper, First AC, AC Two Tier, AC Three Tier, pantry, generator and luggage coaches.',
    cars: [lhb('EOG','EOG','211063'), lhb('GEN','GS1','226433'), lhb('AC1','H1','212496'),
      ...seq('lhb','AC2','A',1,2,211561), ...seq('lhb','AC3','B',1,4,213407),
      lhb('PC','PC','193267'), ...seq('lhb','SL','S',1,6,204638),
      lhb('GEN','GS2','226434'), lhb('SLR','SLR','201783')] },
  passenger: { id: 'passenger', name: 'Mail/Express (ICF)', category: 'passenger', loco: 'wdm3a', compatible: ['wdm3a', 'wap7', 'wap7hs', 'wap7ad'], livery: 'icfblue', liveries: ['icfblue', 'icfbrown'], unlock: { rank: 0, coins: 0 },
    desc: '22-coach ICF mail/express rake: general coaches at both ends, 9 sleepers, 3 AC 3-tier and guard vans.',
    cars: [icf('SLR', 'SLR', '07101'), ...same('icf', 'GS', 'GS', 4, 7421), ...seq('icf', 'SL', 'S', 1, 9, 7511), ...seq('icf', 'AC', 'B', 1, 3, 7611), ...same('icf', 'GS', 'GS', 4, 7431), icf('SLR', 'SLR', '07102')] },
  freight: { id: 'freight', name: 'Coal freight (BOXN)', category: 'freight', loco: 'wag9', compatible: ['wag12b', 'wag9', 'wdg4', 'wdm3a', 'wap7'], locoCount: 2, unlock: { rank: 1, coins: 1000 },
    desc: 'A full 58-wagon rake of loaded BOXN open wagons behind heavy freight units, about 4,700 tonnes.',
    cars: Array.from({ length: 58 }, (_, i) => ({ t: 'boxn', n: String(24051 + i * 7) })) },
  superfreight: { id: 'superfreight', name: 'WAG-12B Mega Coal (72 BOXN)', category: 'freight', loco: 'wag12b', compatible: ['wag12b'], locoCount: 1, unlock: { rank: 2, coins: 3500 },
    desc: '72-wagon heavy BOXN coal rake (~6,000 tonnes) hauled by a single 12,000 kW twin-section WAG-12B locomotive.',
    cars: Array.from({ length: 72 }, (_, i) => ({ t: 'boxn', n: String(31001 + i * 7) })) },
  container: { id: 'container', name: 'CONCOR Container (BLC)', category: 'freight', loco: 'wag9', compatible: ['wag12b', 'wag9', 'wdg4', 'wdm3a'], locoCount: 1, unlock: { rank: 2, coins: 2200 },
    desc: '45-wagon CONCOR intermodal container flat rake (BLC) carrying 20 ft and 40 ft ISO shipping containers, ~3,100 tonnes.',
    cars: Array.from({ length: 45 }, (_, i) => ({ t: 'blc', n: String(52101 + i * 3) })) },
  tejas: { id: 'tejas', name: 'Tejas Express', category: 'passenger', loco: 'wap5', compatible: ['wap5', 'wap7hs', 'wap7', 'wap7ad'], livery: 'tejas', unlock: { rank: 3, coins: 3800 },
    desc: 'Premium high-speed day express in golden-saffron LHB livery. 18 coaches: 2 Executive Chair, 14 AC Chair Car, 2 EOG.',
    cars: [lhb('EOG', 'EOG', '261011'), ...seq('lhb', 'EC', 'E', 1, 2, 261101), ...seq('lhb', 'CC', 'C', 1, 14, 262101), lhb('EOG', 'EOG', '261012')] },
  humsafar: { id: 'humsafar', name: 'Humsafar Express', category: 'passenger', loco: 'wap7', compatible: ['wap7', 'wap7hs', 'wap5', 'wdg4', 'wap7ad'], livery: 'humsafar', unlock: { rank: 2, coins: 2400 },
    desc: 'All-AC 3-tier overnight express in blue-saffron-green vinyl wrap. 20 LHB coaches: 18 AC 3-tier and two generator cars.',
    cars: [lhb('EOG', 'EOG', '271001'), ...seq('lhb', 'AC3', 'B', 1, 18, 270101), lhb('EOG', 'EOG', '271002')] },
  vb: { id: 'vb', name: 'Vande Bharat Express', category: 'trainset', trainset: 'vb', unlock: { rank: 4, coins: 6000 }, desc: 'Self-propelled 16-car Vande Bharat rake: 14 chair cars and 2 executive cars, 384 m long.',
    cars: [['DTC', 'C1'], ['MC', 'C2'], ['TC', 'C3'], ['MC', 'C4'], ['MC', 'C5'], ['TC', 'C6'], ['MC', 'C7'], ['MC', 'E1'], ['MC', 'E2'], ['TC', 'C8'], ['MC', 'C9'], ['MC', 'C10'], ['TC', 'C11'], ['MC', 'C12'], ['MC', 'C13'], ['DTC', 'C14']] },
  b28: { id: 'b28', name: 'B28 Bullet Train (500 km/h test train)', category: 'trainset', trainset: 'b28', unlock: { rank: 0, coins: 0 }, desc: '8-car B28 bullet train for testing tracks: 500 km/h, instant stop, no speed limits, signals always clear.',
    cars: [['DTC', 'C1'], ['MC', 'C2'], ['TC', 'C3'], ['MC', 'C4'], ['MC', 'C5'], ['EX', 'E1'], ['MC', 'C6'], ['DTC', 'C7']] },
  memu: { id: 'memu', name: 'Mainline EMU (MEMU)', category: 'trainset', trainset: 'memu', unlock: { rank: 1, coins: 1800 }, desc: 'Self-propelled 12-car 3-phase MEMU commuter rake with rapid acceleration for all-station runs.',
    cars: [['DMC', 'C1'], ['TC', 'C2'], ['MC', 'C3'], ['TC', 'C4'], ['TC', 'C5'], ['MC', 'C6'], ['TC', 'C7'], ['MC', 'C8'], ['TC', 'C9'], ['MC', 'C10'], ['TC', 'C11'], ['DMC', 'C12']] },
  demu: { id: 'demu', name: '12-Car DEMU', category: 'trainset', trainset: 'demu', unlock: { rank: 0, coins: 0 }, desc: '12-car Diesel-Electric Multiple Unit (DMC + 10 × TC + DMC, ~282 m) for branch and non-electrified commuter routes.',
    cars: [['DMC', 'D1'], ['TC', 'C1'], ['TC', 'C2'], ['TC', 'C3'], ['TC', 'C4'], ['TC', 'C5'], ['TC', 'C6'], ['TC', 'C7'], ['TC', 'C8'], ['TC', 'C9'], ['TC', 'C10'], ['DMC', 'D2']] },
};

export const COACH_LIBRARY = [
  ['lhb', 'AC1', 'LHB AC First (H)'], ['lhb', 'AC2', 'LHB AC 2-tier (A)'], ['lhb', 'AC3', 'LHB AC 3-tier (B)'], ['lhb', 'CC', 'LHB Chair Car (C)'], ['lhb', 'EC', 'LHB Executive Chair (E)'],
  ['lhb', 'SL', 'LHB Sleeper (S)'], ['lhb', 'GEN', 'LHB General (GS)'], ['lhb', 'PC', 'LHB Pantry Car'], ['lhb', 'EOG', 'LHB Generator Car'], ['lhb', 'SLR', 'LHB Luggage/Brake'],
  ['icf', 'GS', 'ICF General'], ['icf', 'SL', 'ICF Sleeper'], ['icf', 'AC', 'ICF AC 3-tier'], ['icf', 'CC', 'ICF Chair Car'], ['icf', 'SLR', 'ICF Luggage Van'],
  ['boxn', '', 'BOXN open wagon'], ['blc', '', 'BLC container flat wagon'],
  ['vbcar', 'DTC', 'Vande Bharat driving car'], ['vbcar', 'MC', 'Vande Bharat motor car'], ['vbcar', 'TC', 'Vande Bharat pantograph car'],
  ['b28car', 'DTC', 'B28 driving car'], ['b28car', 'MC', 'B28 motor car'], ['b28car', 'TC', 'B28 pantograph car'], ['b28car', 'EX', 'B28 executive car'],
  ['memucar', 'DMC', 'MEMU driving motor car'], ['memucar', 'MC', 'MEMU motor car'], ['memucar', 'TC', 'MEMU trailer car'],
  ['demucar', 'DMC', 'DEMU driving motor car'], ['demucar', 'TC', 'DEMU trailer car'],
];
export function buildLibraryItem([t, kind], livery) {
  if (t === 'lhb') return buildLHB(kind, livery || (kind === 'EOG' ? 'eog' : ['CC', 'EC'].includes(kind) ? 'shatabdi' : 'rajdhani'), kind, ({AC1:'212496',AC2:'211561',AC3:'213407',SL:'204638',GEN:'226433',PC:'193267',SLR:'201783',EOG:'211063'})[kind] || '230457');
  if (t === 'icf') return buildICF(kind, livery || 'icfblue', kind, '07421');
  if (t === 'boxn') return buildBOXN('24051', true);
  if (t === 'blc') return buildBLC('52101', true);
  if (t === 'memucar') return buildMEMUCar(kind, livery || 'green', 'C1');
  if (t === 'demucar') return buildDEMUCar(kind, livery || 'redblue', kind === 'DMC' ? 'D1' : 'C1');
  if (t === 'b28car') return buildB28Car(kind, livery || 'saffron', { DTC: 'C1', EX: 'E1' }[kind] || 'C3');
  return buildVBCar(kind, livery || 'saffron', kind === 'DTC' ? 'C1' : 'C3');
}

// Build a complete consist, front first. opts: {loco, locoLivery, livery, maxCars, custom}.
// Keep the exact order, labels and running numbers used by each vehicle builder.
function describeCars(out, cars, trainset) {
  const start = out.length - cars.length;
  cars.forEach((item, i) => {
    const car = Array.isArray(item) ? {kind:item[0],code:item[1]} : item;
    const type = trainset || car.t;
    const kind = car.kind || (type === 'lhb' ? 'AC3' : type === 'icf' ? 'SL' : type.toUpperCase());
    const wagon = type === 'boxn' || type === 'blc';
    out[start+i].car = {
      type, kind, number:car.n || (trainset ? '' : String(23001+i)),
      code:car.code || car.label || (trainset ? 'C'+(i+1) : wagon ? 'W'+(i+1) : kind),
    };
  });
}
export function buildConsist(formationId, opts = {}) {
  const f = FORMATIONS[formationId] || FORMATIONS.passenger;
  if (opts.custom) return buildCustomConsist(f, opts);
  const out = [];
  let traction;
  if (f.trainset) {
    const T = TRAINS[f.trainset], lv = opts.locoLivery || T.defaultLivery;
    f.cars.forEach(([kind, label], i) => out.push(SETS[f.trainset](kind, lv, label, i === f.cars.length - 1)));
    traction = { ...T.phys, id: f.trainset };
  } else {
    const locoId = opts.loco || f.loco, lt = TRAINS[locoId];
    const n = locoId === 'wag12b' ? 1 : (f.locoCount || 1);
    for (let i = 0; i < n; i++) {
      const built = lt.builder(opts.locoLivery || lt.defaultLivery);
      if (Array.isArray(built)) out.push(...built);
      else out.push(built);
    }
    traction = { ...lt.phys, powerKW: lt.phys.powerKW * n, teKN: lt.phys.teKN * n, id: locoId, count: n };
    const lv = opts.livery || f.livery;
    const cars = f.cars.slice(0, opts.maxCars || f.cars.length);
    cars.forEach((c, i) => {
      const last = i === cars.length - 1;
      if (c.t === 'lhb') out.push(buildLHB(c.kind, c.kind === 'EOG' ? (lv === 'shatabdi' || lv === 'rajdhani' || lv === 'tejas' || lv === 'humsafar' ? 'eog' : lv) : lv, c.code, c.n, { tail: last }));
      else if (c.t === 'icf') out.push(buildICF(c.kind, lv, c.code, c.n, { tail: last }));
      else if (c.t === 'blc') out.push(buildBLC(c.n, true));
      else out.push(buildBOXN(c.n, true));
    });
  }
  describeCars(out, f.trainset ? f.cars : f.cars.slice(0, opts.maxCars || f.cars.length), f.trainset);
  const mass = out.reduce((s, v) => s + v.mass, 0);
  const length = out.reduce((s, v) => s + v.length, 0);
  return { vehicles: out, traction, mass, length, formation: f };
}
export function buildCustomConsist(f, opts = {}) {
  const baseF = f || FORMATIONS.passenger;
  const c = opts.custom || {}, out = [];
  let traction;
  if (c.trainset) {
    const lv = c.livery || opts.locoLivery || TRAINS[c.trainset].defaultLivery;
    const cars = c.cars && c.cars.length ? c.cars : baseF.cars;
    const builder = SETS[c.trainset];
    cars.forEach((item, i) => {
      const [kind, label] = Array.isArray(item) ? item : [item.kind, item.code || item.label || 'C' + (i + 1)];
      out.push(builder(kind, lv, label, i === cars.length - 1));
    });
    describeCars(out, cars, c.trainset);
    const baseN = Math.max(1, baseF.cars ? baseF.cars.length : cars.length);
    const scale = out.length / baseN;
    const tp = TRAINS[c.trainset].phys;
    traction = { ...tp, powerKW: Math.round(tp.powerKW * scale), teKN: Math.round(tp.teKN * scale), id: c.trainset, count: out.length };
  } else {
    const front = c.locos && c.locos.length ? c.locos : [{ id: opts.loco || baseF.loco || 'wap7', livery: opts.locoLivery }];
    const rear = c.rearLocos || [];
    const pushLoco = (l) => {
      const lt = TRAINS[l.id] || TRAINS.wap7;
      const built = lt.builder(l.livery || lt.defaultLivery);
      if (Array.isArray(built)) out.push(...built);
      else out.push(built);
    };
    for (const l of front) pushLoco(l);
    const cars = c.cars || [];
    const defLv = opts.livery || baseF.livery || 'rajdhani';
    cars.forEach((car, i) => {
      const last = i === cars.length - 1 && rear.length === 0;
      const lv = car.livery || defLv;
      const num = car.n || String(23001 + i);
      const code = car.code || car.kind || 'C' + (i + 1);
      if (car.t === 'lhb') out.push(buildLHB(car.kind || 'AC3', car.kind === 'EOG' && !car.livery ? (['shatabdi', 'rajdhani', 'tejas', 'humsafar'].includes(lv) ? 'eog' : lv) : lv, code, num, { tail: last }));
      else if (car.t === 'icf') out.push(buildICF(car.kind || 'SL', car.livery || (lv.startsWith('icf') ? lv : 'icfblue'), code, num, { tail: last }));
      else if (car.t === 'blc') out.push(buildBLC(num, true));
      else if (car.t === 'boxn') out.push(buildBOXN(num, true));
      else if (car.t === 'vbcar') out.push(buildVBCar(car.kind || 'MC', car.livery || 'blue', code, last));
      else if (car.t === 'b28car') out.push(buildB28Car(car.kind || 'MC', car.livery || 'saffron', code, last));
      else if (car.t === 'memucar') out.push(buildMEMUCar(car.kind || 'TC', car.livery || 'green', code, last));
      else if (car.t === 'demucar') out.push(buildDEMUCar(car.kind || 'TC', car.livery || 'redblue', code, last));
    });
    describeCars(out, cars);
    for (const l of rear) pushLoco(l);
    const allLocos = [...front, ...rear];
    const leadT = TRAINS[allLocos[0].id] || TRAINS.wap7;
    traction = {
      ...leadT.phys,
      powerKW: allLocos.reduce((s, l) => s + (TRAINS[l.id] ? TRAINS[l.id].phys.powerKW : 4740), 0),
      teKN: allLocos.reduce((s, l) => s + (TRAINS[l.id] ? TRAINS[l.id].phys.teKN : 322), 0),
      vmax: Math.min(...allLocos.map((l) => (TRAINS[l.id] ? TRAINS[l.id].phys.vmax : 140))),
      id: leadT.id,
      count: allLocos.length,
    };
  }
  const mass = out.reduce((s, v) => s + v.mass, 0);
  const length = out.reduce((s, v) => s + v.length, 0);
  return { vehicles: out, traction, mass, length, formation: { ...baseF, custom: true, trainset: c.trainset } };
}
// Same consist, built one vehicle per step (AI traffic builds while the train is still a distant proxy, so a
// new train coming into view never stalls a frame for the whole rake).
export function* buildConsistGen(formationId, opts = {}) {
  const f = FORMATIONS[formationId], out = []; let traction;
  if (f.trainset) {
    const T = TRAINS[f.trainset], lv = opts.locoLivery || T.defaultLivery;
    for (let i = 0; i < f.cars.length; i++) { const [kind, label] = f.cars[i]; out.push(SETS[f.trainset](kind, lv, label, i === f.cars.length - 1)); yield out[out.length - 1]; }
    traction = { ...T.phys, id: f.trainset };
  } else {
    const locoId = opts.loco || f.loco, lt = TRAINS[locoId], n = locoId === 'wag12b' ? 1 : (f.locoCount || 1);
    for (let i = 0; i < n; i++) {
      const built = lt.builder(opts.locoLivery || lt.defaultLivery);
      for (const u of (Array.isArray(built) ? built : [built])) { out.push(u); yield u; }
    }
    traction = { ...lt.phys, powerKW: lt.phys.powerKW * n, teKN: lt.phys.teKN * n, id: locoId, count: n };
    const lv = opts.livery || f.livery, cars = f.cars.slice(0, opts.maxCars || f.cars.length);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], last = i === cars.length - 1;
      if (c.t === 'lhb') out.push(buildLHB(c.kind, c.kind === 'EOG' ? (lv === 'shatabdi' || lv === 'rajdhani' || lv === 'tejas' || lv === 'humsafar' ? 'eog' : lv) : lv, c.code, c.n, { tail: last }));
      else if (c.t === 'icf') out.push(buildICF(c.kind, lv, c.code, c.n, { tail: last }));
      else if (c.t === 'blc') out.push(buildBLC(c.n, true));
      else out.push(buildBOXN(c.n, true));
      yield out[out.length - 1];
    }
  }
  return { vehicles: out, traction, mass: out.reduce((s, v) => s + v.mass, 0), length: out.reduce((s, v) => s + v.length, 0), formation: f };
}
export function unlocked(save, item) { return (save.owned || []).includes(item.id) || (item.unlock.rank <= save.rank && item.unlock.coins === 0); }

export const REFERENCE_MANIFEST = Object.values(TRAINS).map((t) => ({ train: t.name, sources: t.sources, notes: t.notes, licensing: 'No photographs are reused. All textures and markings are generated in code.' }))
  .concat([{ train: 'LHB / ICF liveries', sources: [SRC.colours, SRC.railmitra, SRC.shatabdi, SRC.lhbwiki], notes: 'Rajdhani red with grey top and bottom; Shatabdi light blue with grey; Duronto yellow-green vinyl; Garib Rath green; ICF blue and 2018 beige-brown. LHB body 23.54 m, ICF 21.32 m inside body.', licensing: 'Generated textures.' },
    { train: 'BOXN wagon', sources: [], notes: 'No dimension source was reachable during research; length 10.713 m, height 3.233 m and payload are estimates from memory and are marked as such.', licensing: 'Generated.' }]);
export const RESEARCH_LIMITS = 'Web research returned text and data, not photographs, so shapes were checked against written descriptions and the supplied WAP-7 photo, not against reference images.';
export { COACH_LIVERIES };
