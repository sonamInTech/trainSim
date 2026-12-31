// Shared by the bridge meshes and the audio contact points: what kind of bridge stands where, and where its piers are.
import { clamp, smooth } from '../lib/util.js';
const SPAN = { truss: 61, deck: 61, plate: 18.3, slab: 12.2, box: 38, arch: 15, gallery: 6.6, bow: 97.5 };
export const SEAT = -0.375; // where the sleepers lie on steel
// from the rails down to the lowest part of a span of L metres
export const spanDepth = (kind, L) => ({ truss: 1.74, deck: 8.1, plate: -SEAT + clamp(L / 11.5, 0.95, 2.2) + 0.16, slab: L < 13 ? 1.02 + clamp(L / 13, 0.85, 1.7) * 0.6 + 0.06 : 1.12 + clamp(L / 13, 0.85, 1.7), box: 1.25 + clamp(L / 13, 1.7, 3), bow: 2.4 }[kind]);
// The railway's bank ends at the end walls of a bridge and never fills up into its spans. side: metres beyond the shoulder of the bank. Gives null, or
// how far the land lies open there (0 to 1) and how many metres below the rails it may reach; beside the end walls the bank falls away in a cone.
export function under(br, s, side) {
  const e = br.len / 2, a = br.from ? -99 : br.s - e - s, b = br.more ? -99 : s - br.s - e, out = Math.max(a, b); if (out > 14 || side > 45 || br.from && s < br.s - e || br.more && s > br.s + e) return null;
  const k = (1 - smooth(-0.4 - Math.max(0, side - 4) * 0.7 /* a high hill beside the end walls comes down in a long slope */, 1.5, out - Math.min(12, side * 0.8))) * (1 - smooth(14, 45, side)), deep = br.deep ?? 2.6; return k > 0 ? [k, Math.max(deep + 0.7, Math.min(br.depth - 0.5, deep + 0.7 + clamp(-out * 0.35, 0, 3))) - Math.max(0, side - 4) * 0.9] : null; /* where the bridge stands at the foot of a hill its opening is no box with walls of earth: the hillside goes on up beside it */
}
export const OPEN = { truss: 1, deck: 1, plate: 1 }; // steel decks: the sleepers lie on the girders, there is no ballast
export const HANG = { truss: 1, bow: 1 }; // the overhead wires hang from the bridge itself
export function bridgeLayout(br) {
  const a = br.s - br.len / 2, z = br.s + br.len / 2; if (!br.kind) return { a, z, spans: Math.max(1, Math.round(br.len / ({ viaduct: 36, archviaduct: 20, girder: 24, bowstring: 45 }[br.type] || 30))) };
  let n = Math.max(1, Math.round(br.len / (br.span || SPAN[br.kind]))); if (br.road && n > 1 && n % 2 === 0) n += br.len / n > SPAN[br.kind] ? 1 : -1; return { a, z, spans: n };
}
// Chooses the make of a bridge once and for good: steel or stone, old or new, its paint and its piers. The great names follow the real ones.
const H = (s, n) => { const v = Math.sin(s * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
const SOUTH = /konkan|kerala|coastal/, HILL = /himalaya|foothill/, PLAIN = /punjab|gangetic|bengal|grand/;
export function dressBridge(br, region = 'gangetic', real = false) {
  if (br.kind || /doubledeck|anji|chenab/.test(br.type)) return br;
  const q = Math.round(br.s), h = (n) => H(q, n), N = br.name || ''; let kind = 'slab', old = h(1) < 0.55;
  if (br.type === 'truss') { kind = /Naini|Yamuna–Ganga|Koilwar/.test(N) ? 'deck' : 'truss'; if (/Yamuna|Son|Naini|Beas|Narmada|Chambal|Krishna|Saraighat|Sutlej/.test(N)) old = true; if (/Mahanadi|Mahi|Gandak|Bagmati/.test(N)) old = false; if (/Dehri/.test(N)) br.span = 30.5; else if (br.len < 200) br.span = h(2) < 0.5 ? 45.7 : 61; else if (br.len > 400 && kind === 'truss' && h(2) < 0.5) br.span = 76.2; if (/Saraighat/.test(N)) br.span = 122; }
  else if (br.type === 'bowstring') { kind = /Godavari/.test(N) ? 'bow' : 'truss'; old = true; }
  else if (br.type === 'canal') kind = SOUTH.test(region) || h(3) < 0.3 ? 'slab' : 'plate';
  else if (br.type === 'viaduct') { kind = SOUTH.test(region) || real && HILL.test(region) ? 'box' : HILL.test(region) ? 'gallery' : region === 'ghats' && br.depth > 18 && h(3) < 0.6 ? 'plate' : 'arch'; old = kind !== 'box'; }
  else if (br.type === 'archviaduct') { kind = HILL.test(region) && br.depth > 13 ? 'gallery' : 'arch'; old = true; }
  else if (br.road) { kind = br.len > 17 && h(3) < 0.35 ? 'plate' : 'slab'; br.span = br.len > 32 ? 16 : 40; }
  else kind = SOUTH.test(region) || real && HILL.test(region) ? 'slab' : br.len > 200 || h(3) < 0.62 ? 'plate' : 'slab';
  if (br.plats && !/slab|box/.test(kind)) { kind = br.depth > 9 ? 'box' : 'slab'; old = false; } // platforms stand on concrete
  if (kind === 'plate') { if (HILL.test(region)) old = true; br.span ||= br.len > 200 || br.depth > 14 ? 24.4 : h(4) < 0.4 ? 12.2 : 18.3; } if (kind === 'slab') { br.span ||= h(4) < 0.5 ? 12.2 : 18.3; old = false; } if (kind === 'bow') old = false;
  br.kind = kind; br.old = old; const p = h(5);
  br.paint = SOUTH.test(region) ? (p < 0.4 ? 'blue' : p < 0.7 ? 'green' : 'silver') : p < 0.45 ? 'oxide' : p < 0.8 ? 'silver' : 'smoke'; if (/Yamuna Bridge|Old Naini|Yamuna–Ganga/.test(N)) br.paint = 'smoke'; if (/Koilwar|Dehri|Krishna/.test(N)) br.paint = 'oxide'; if (/Beas|Saraighat|Mahanadi|Gandak/.test(N)) br.paint = 'silver';
  const m = h(6); br.pier = /slab|box|bow/.test(kind) || !old && m < 0.7 ? 'conc' : PLAIN.test(region) && m < 0.5 && kind !== 'truss' || region === 'assam' && m < 0.5 ? 'brick' : 'stone';
  br.deep = spanDepth(kind === 'deck' ? 'plate' : kind, kind === 'deck' ? 20 : br.len / bridgeLayout(br).spans) ?? 1.7;
  br.stone = { rajasthan: 'red', ghats: 'basalt', konkan: 'laterite', kerala: 'laterite', himalaya: 'grey', foothill: 'grey', deccan: 'grey', coalbelt: 'grey', coastal_tn: 'grey', coastal_ap: 'grey', assam: 'grey' }[region] || 'buff'; return br;
}
// all bridges of a line; regionAt(s): the region the line runs through there
export function dressBridges(route, regionAt) { (route.bridges || []).forEach((b, i, L) => { dressBridge(b, regionAt(b.s), !!route.real); if (b.more && L[i + 1]) { L[i + 1].from = 1; b.join = L[i + 1].type !== 'chenab'; } }); /* from, join: a long bridge in lengths has piers there, no end walls */ return route.bridges || []; }
export const openDeck = (b) => (!b.kind ? b.type !== 'anji' : !!OPEN[b.kind]); // no ballast on it
