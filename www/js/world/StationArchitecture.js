// The architectural programme is independent of track topology and stopping lengths.
// Frontage motif, wall, fascia, bay spacing (m), storeys, canopy section, crowd multiplier.
const plans = {
  NDLS:['atrium','c87656','edf1f0',6,3,'wing',1.65],
  JAT:['tawi','e3bb69','933528',5,2,'gable',1.1],
  SDAH:['ribbon','eee1cb','ce6039',5,3,'wing',1.7],
  HWH:['arcade','99392d','f6dec0',6,3,'vault',1.65],
  CSMT:['gothic','8d725c','efe3c2',5,3,'vault',1.58],
  PNBE:['jali','f4eee0','b3382d',5,3,'wing',1.48],
  MAS:['campanile','9a3026','f5e3ca',6,3,'vault',1.3],
  GHY:['pavilion','ebdfc0','8b402f',5,2,'gable',1.22],
  ADI:['screen','d5b27e','8f4430',5,3,'wing',1.26],
  JP:['chhatri','e7a38a','ad4639',4,3,'vault',1.16],
  LKO:['cupola','a93e31','efe7d4',5,3,'vault',1.28],
  SBC:['concourse','bbb4a5','31637c',6,3,'wing',1.37],
  SINA:['timber','dbc39d','704735',4,2,'gable',.86],
  MMCT:['artdeco','efe0c2','ad4131',6,3,'vault',1.4],
  BZA:['arcade','f7f3e7','ba9664',6,3,'wing',1.33],
  BBS:['kalinga','deb58d','b65034',5,3,'gable',1.2],
  CNB:['cupola','9c4735','fff0ce',5,3,'vault',1.32],
  AGC:['minarets','cf8258','f6dfb8',4,2,'vault',1.15],
  PRYJ:['wave','eee0c2','e37933',6,3,'vault',1.42],
  DHN:['fins','f1d585','fff4e0',4,3,'wing',1.2],
  ASN:['pediment','ac3f2b','f1cb87',5,2,'vault',1.13],
  DGR:['clock','f1cd81','983a2e',4,2,'wing',1],
  GAYA:['spire','f3d7ad','9b492a',5,2,'gable',1.22],
  DNR:['mural','edd6cc','287981',6,2,'wing',1.08],
  BRC:['wave','e4dfce','24579d',5,2,'vault',1.28],
  ST:['fins','e3a4a0','397697',6,3,'vault',1.32],
  NGP:['pediment','cba476','8b4333',6,3,'gable',1.24],
  BPL:['arcade','944e38','ebe1c9',6,3,'vault',1.19],
  KOTA:['arcade','dc978b','fff1d8',5,2,'wing',1.06],
  NJP:['pavilion','eee6c9','27665d',6,2,'gable',1.13],
  KIR:['mural','d6938c','e7ba6b',4,2,'gable',1.12],
  KYQ:['cupola','f4ddb2','ba8038',5,2,'gable',1.07],
  RNC:['mural','e5cda5','9a3d2d',5,3,'wing',1.12],
  PUNE:['clock','d9bf95','894334',5,2,'gable',1.33],
  ERS:['pavilion','f3e5c8','a4442f',4,2,'gable',1.16],
  CBE:['clock','f3eee6','953b2a',5,2,'wing',1.12],
  MDU:['spire','e3d3b6','49747c',4,3,'wing',1.18],
  MYS:['cupola','e6dbb8','893c32',6,2,'vault',1.14],
  VSKP:['wave','e8ebe5','32748e',7,3,'wing',1.25],
  TGN:['veranda','e5cb9f','8b3e2a',4,1,'gable',.8],
  LNL:['pavilion','e9d5b2','73362c',5,2,'gable',1.06],
  KJT:['pediment','c7b295','6f4234',4,2,'gable',1.04],
};
export const namedStations = Object.keys(plans);
const regional = {
  himalaya:['timber','daaf83','614738'], foothill:['pavilion','ecd9ab','9b533f'],
  assam:['pavilion','e5e1c3','4b6652'], kerala:['pavilion','fff1d5','974431'],
  konkan:['veranda','efd6b1','8e412b'], ghats:['pediment','cbbca9','764033'],
  bengal:['arcade','b5604b','f5dcac'], rajasthan:['minarets','e6af84','994b39'],
  coalbelt:['fins','bba788','675044'], deccan:['veranda','d8bba1','637485'],
  coastal_ap:['wave','e7e6d5','2a6289'], coastal_tn:['spire','e8cfa1','816042'],
  gangetic:['arcade','e1c599','974736'], punjab:['pediment','ebd1a4','8d392b']
};
export function architecture(st,region=st.region) {
  const code=String(st.code||st.id||st.name).toUpperCase();
  let seed=17;
  for (const c of code) seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
  const palette=regional[region]||regional[{rajput:'rajasthan',konkan:'konkan',brick:'bengal'}[st.style]]||regional.punjab;
  // Vary the entrance independently of the regional plaster and stone.
  const accents={punjab:['arcade','clock'],gangetic:['pediment','clock'],bengal:['pediment','arcade'],
    deccan:['fins','clock'],foothill:['timber','veranda'],ghats:['pavilion','clock'],
    konkan:['pavilion','veranda'],rajasthan:['cupola','arcade'],assam:['timber','pavilion']};
  const [motif,wall,trim,bay=4+seed%3,levels=st.size==='major'?3:st.size==='medium'?2:1,
    canopy=['timber','pavilion','veranda'].includes(palette[0])?'gable':['wing','vault','gable'][seed%3],busy=1]=plans[code]||palette;
  const varied=!plans[code]&&accents[region]&&seed%4<2?accents[region][seed%2]:motif;
  return {code,motif:varied,wall:'#'+wall,trim:'#'+trim,bay,levels,canopy,busy,seed,named:!!plans[code]};
}
