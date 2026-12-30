// What single stations look like under their roofs and in their halls: colours of columns, ceilings, roof edges, floors, the diamond plates with
// the name. Noted by eye from photographs of the platforms and interiors (Wikimedia Commons, categories of the stations); where no picture was
// found the look follows the kind of building and the region. Nothing here is a copy of a picture.
import { rng } from '../lib/util.js';
import { lin, blend } from './civil.js';

const codeOf = (st) => String(st.code || st.id || '').toUpperCase(), seedOf = (st, k) => { let s = k; for (const c of codeOf(st)) s = (Math.imul(s, 31) + c.charCodeAt(0)) >>> 0; return s % 99991 + 3; };

/* ---------- platforms ---------- */
// col: foot, ring and shaft of the columns · sheet: roof · trim: edge of the roof, two colours = stripes · lining: flat ceiling under the roof
// plate: ground, ring and bar of the diamond with the name · num: box with the platform number · floor · apron: tracks in concrete beside the platforms
// brow: a long board with the name over the end of the roof · discs: round lamps with advertisements on the columns · colfan: fans on the columns
const BLUE = '#27548f', NAVY = '#23365e', MAROON = '#5e2a2a';
export const PLATFORMS = {
  NDLS: { col: ['#b5432b', '#d8d3c6', '#23406f'], sheet: '#4f7ea6', trim: ['#c2562f'], lining: '#e3dac2', plate: ['#efece2', '#b83227', NAVY], num: 'black', floor: 'granite', strip: 1, apron: 1, colfan: 1, post: 'rcc', form: 'gable' },
  DLI: { col: ['#7c2f26', '#e6dfd0', '#a8483a'], sheet: '#5479a0', trim: ['#e4ddcd'], plate: ['#efece2', '#b83227', NAVY], num: 'blue', floor: 'granite', post: 'rcc' },
  NZM: { col: ['#6a2f28', '#d9b13a', '#c9c5b8'], sheet: '#7f9298', trim: ['#d9d3c4'], plate: ['#e6b820', '#c8501f', '#2f6b3f'], num: 'blue', floor: 'granite', clock: 1, apron: 1 },
  ANVT: { col: ['#4d5458', '#b9bcbb', '#c4c6c4'], sheet: '#8fa0a8', trim: ['#c9ccca'], plate: ['#efece2', '#b83227', BLUE], num: 'blue', floor: 'granite', form: 'gable', post: 'tube', apron: 1 },
  HWH: { col: [MAROON, '#d8c9a4', '#7a3a34'], sheet: '#8a8f8e', trim: ['#d8d2c0'], num: 'blue', floor: 'kota', post: 'joist' },
  SDAH: { col: ['#b5482c', '#e8e2d2', '#dedacd'], sheet: '#80868a', trim: ['#e6e0d0'], num: 'blue', floor: 'kota' },
  KOAA: { col: ['#7a2f28', '#e6d8b0', '#dcd6c6'], sheet: '#6f9a84', trim: ['#3f8a62', '#ecebe4'], nose: 'bands', num: 'blue', floor: 'granite' },
  CSMT: { col: ['#3f464a', '#c9b25c', '#a6a89e'], sheet: '#8a8f8c', trim: ['#cfcabb'], plate: ['#efece2', '#b83227', NAVY], num: 'blue', floor: 'kota', apron: 1 },
  MMCT: { col: ['#2f5d8c', '#e7e2d4', '#e0dccf'], sheet: '#8c9698', trim: ['#e2ddce'], plate: ['#eef0ef', '#2d66a3', '#2d66a3'], num: 'blue', floor: 'granite' },
  LTT: { col: ['#2a5a93', '#e9e4d6', '#d9b23a'], sheet: '#6a8ea6', trim: ['#2a5a93'], plate: ['#efece2', '#b83227', NAVY], num: 'blue', floor: 'granite' },
  BDTS: { col: ['#4a4f52', '#c9b13f', '#b9b8ae'], sheet: '#767d80', trim: ['#c9c5b6'], num: 'blue', floor: 'conc', plate: ['#efece2', '#b83227', NAVY] },
  DR: { col: ['#27435c', '#d9b13a', '#c9cac4'], sheet: '#8b9396', trim: ['#d9d3c2'], plate: ['#ecdfae', '#b83227', NAVY], num: 'blue', floor: 'granite', clock: 1 },
  TNA: { col: ['#27435c', '#d9b13a', '#c4c6c0'], sheet: '#8b9396', trim: ['#d4cfbf'], plate: ['#efece2', '#b83227', NAVY], num: 'blue', floor: 'granite', clock: 1 },
  KYN: { col: ['#5a2c26', '#d9b13a', '#c9c5b6'], sheet: '#8b9396', trim: ['#d4cfbf'], plate: ['#efece2', '#b83227', NAVY], num: 'blue', floor: 'kota' },
  MAS: { col: ['#8f2a24', '#d8d3c4', '#5b6264'], sheet: '#84898a', trim: ['#cfccc0'], num: 'blue', floor: 'kota' },
  MS: { col: ['#4b5256', '#c9b25c', '#7f8789'], sheet: '#5f86a6', trim: ['#8f3a30'], num: 'blue', floor: 'granite' },
  YPR: { col: ['#7a3b2a', '#e6dfcd', '#cfc8b4'], sheet: '#5f9a72', trim: ['#6fa882'], num: 'black', floor: 'chequer', tile: '#b98a6a' },
  LKO: { col: ['#5e2a2a', '#d9b13a', '#8f9ba3'], sheet: '#8b8f92', trim: ['#a8453a', '#ece6d8'], num: 'violet', floor: 'conc', plate: ['#efece2', '#b83227', BLUE] },
  CNB: { col: ['#2d63a8', '#5a2622', '#cfcfc8'], sheet: '#8a9194', trim: ['#d6d2c6'], plate: ['#ecebe6', '#b83a30', NAVY], num: 'blue', floor: 'granite', stone: '#5f6a63', discs: 1, post: 'joist', form: 'gable' },
  PNBE: { col: ['#33475e', '#c9c4b4', '#8b8f8a'], sheet: '#7f6a60', trim: ['#a4504a', '#e6dfd2'], num: 'blue', floor: 'conc', form: 'slab' },
  BSB: { col: ['#7c3a2c', '#e6d8b4', '#d3c6a6'], sheet: '#9aa2a4', trim: ['#d9cfb4'], num: 'blue', floor: 'chequer', plate: ['#efece2', '#b83227', NAVY] },
  DDU: { col: ['#6b2f2a', '#d8c9a4', '#d0cabb'], sheet: '#7c8285', trim: ['#cfc8b6'], num: 'navy', floor: 'granite', stone: '#7a4d42' },
  PRYJ: { col: ['#5a2c26', '#d9b13a', '#c9cabf'], sheet: '#84908f', trim: ['#d9d3c2'], num: 'blue', floor: 'granite', plate: ['#efece2', '#b83227', NAVY] },
  ADI: { col: ['#3c4246', '#c9b25c', '#a7a89f'], sheet: '#83888a', trim: ['#cfcabb'], num: 'violet', floor: 'kota', plate: ['#efece2', '#b83227', NAVY] },
  GZB: { col: ['#8f3f36', '#d9cba8', '#a8a9a2'], sheet: '#5b8fbe', trim: ['#cfc9ba'], brow: 'yellow', num: 'blue', floor: 'kota', bench: 'conc', plate: ['#efece2', '#b83227', NAVY] },
  GAYA: { col: ['#7a3a30', '#e6e0d2', '#dcd8cc'], sheet: '#84807c', trim: ['#a4483e', '#e6dfd2'], form: 'slab', num: 'blue', floor: 'granite', stone: '#a39f97', plate: ['#efece2', '#b83227', BLUE], seat: 1 },
  JP: { col: ['#7c4236', '#5a2a24', '#ddd8ca'], sheet: '#2f74b8', trim: ['#2f74b8'], form: 'slab', num: 'blue', floor: 'kota', plate: ['#efece2', '#b83227', NAVY], clock: 1, seat: 1 },
  ST: { col: ['#a8392e', '#e9e4d8', '#e4ded0'], sheet: '#8d9698', trim: ['#d9d3c2'], num: 'blue', floor: 'granite', plate: ['#efece2', '#a8322a', NAVY] },
  PUNE: { col: ['#4a4f52', '#c9b25c', '#b9bab2'], sheet: '#8f4f3e', trim: ['#cfcabb'], num: 'blue', floor: 'chequer', plate: ['#efece2', '#b83227', NAVY] },
  NGP: { col: ['#7a3a2c', '#e6d8b4', '#c4c6c0'], sheet: '#8d9698', trim: ['#cfcabb'], num: 'blue', floor: 'kota', plate: ['#f1efe8', '#c8401f', NAVY] },
  BPL: { col: ['#4d5458', '#c9b25c', '#aeb3b1'], sheet: '#767d80', trim: ['#c9c5b6'], num: 'blue', floor: 'granite', clock: 1 },
  RKMP: { col: ['#6f777b', '#d8dcdc', '#dde0df'], sheet: '#5b8fbe', trim: ['#dfe2e1'], num: 'navy', floor: 'granite', clock: 1, form: 'wing' },
  VGLJ: { col: ['#8a3a34', '#e6d8b4', '#8f9698'], sheet: '#7a7f80', trim: ['#b9b5a8'], num: 'blue', floor: 'chequer', tile: '#8a5a4c', plate: ['#efece2', '#b83227', NAVY] },
  GWL: { col: ['#33475e', '#d9d3c4', '#c4c8c6'], sheet: '#8d9698', trim: ['#b23a34', '#ece8de'], num: 'blue', floor: 'granite', stone: '#a7a59c', plate: ['#efece2', '#b83227', NAVY] },
  AGC: { col: ['#23262a', '#c9b25c', '#b9bcb8'], sheet: '#7f8688', trim: ['#cfcabb'], num: 'navy', floor: 'granite', stone: '#63666a', clock: 1, plate: ['#efece2', '#b83227', NAVY] },
  MTJ: { col: ['#7c3a2c', '#e6d8b4', '#c9c5b6'], sheet: '#84908f', trim: ['#b0463c', '#e6dfd2'], num: 'blue', floor: 'kota', plate: ['#efece2', '#b83227', NAVY] },
  BZA: { col: ['#27435c', '#d9d3c4', '#c6c8c2'], sheet: '#3d8fb8', trim: ['#3d8fb8', '#d8c9a4'], num: 'blue', floor: 'granite', stone: '#7f7d78', brow: 'yellow' },
  SC: { col: ['#1f2123', '#b9b5a8', '#e4dfd2'], sheet: '#8d9698', trim: ['#dcd6c6'], form: 'slab', num: 'blue', floor: 'granite', stone: '#9a8a80', brow: 'yellow', clock: 1 },
  HYB: { col: ['#7a3b34', '#e9dfc0', '#e4dcc4'], sheet: '#8d9698', trim: ['#8a4038'], num: 'blue', floor: 'granite' },
  KCG: { col: ['#8f9698', '#d8dcdc', '#a9afb0'], sheet: '#2f74b0', trim: ['#2f74b0'], num: 'blue', floor: 'granite', stone: '#8a8078' },
  VSKP: { col: ['#23262a', '#d9b13a', '#c4c8c6'], sheet: '#3f86b8', trim: ['#3f86b8'], num: 'navy', floor: 'granite', plain: 'chequer', tile: '#9a4f42' },
  BBS: { col: ['#27435c', '#d9d3c4', '#c4c8c6'], sheet: '#3a95bd', trim: ['#3a95bd'], num: 'blue', floor: 'granite', plain: 'chequer', tile: '#a5684e' },
  PURI: { col: ['#1f2b28', '#d8d2c0', '#c9cac4'], sheet: '#3f86b8', trim: ['#cfcabb'], num: 'navy', floor: 'granite', stone: '#a59a8a', clock: 1 },
  KGP: { col: ['#23262a', '#c9b25c', '#c9cac4'], sheet: '#7f9fb8', trim: ['#2f62a0', '#e6e6e0'], num: 'blue', floor: 'chequer', tile: '#a5604e', brow: 'yellow', plate: ['#e6ecf0', '#e6ecf0', '#3f7fb5'] },
  TATA: { col: ['#7c3a2c', '#e6d8b4', '#c9c5b6'], sheet: '#5b8fae', trim: ['#c9c5b6'], num: 'blue', floor: 'chequer', tile: '#a0604c' },
  DHN: { col: ['#2f66b0', '#8f2f28', '#b9bdbc'], sheet: '#3f7fc0', trim: ['#3f7fc0'], num: 'blue', floor: 'granite', stone: '#6d6f70', brow: 'blue', plate: ['#d98a2b', '#efece2', '#2f66b0'], bench: 'granite' },
  ASN: { col: ['#7a3a34', '#5a2a24', '#3f6f52'], sheet: '#5b9fc0', trim: ['#4f7f62'], num: 'blue', floor: 'granite', stone: '#9a948c', plate: ['#e6b820', '#efece2', BLUE], seat: 1 },
  NJP: { col: ['#2f62a0', '#d9d3c4', '#b9bdbc'], sheet: '#8d9698', trim: ['#b9bdbc'], num: 'blue', floor: 'granite', clock: 1, plate: ['#e6e8e8', '#b83227', NAVY] },
  ASR: { col: ['#7a3b34', '#e6dfcd', '#c9c5b6'], sheet: '#8d9698', trim: ['#cfcabb'], num: 'blue', floor: 'conc', brow: 'yellow' },
  CDG: { col: ['#8f9698', '#cfd3d2', '#d8dad6'], sheet: '#b0b7b9', trim: ['#dcdcd4'], num: 'blue', floor: 'granite', stone: '#a7a194', plate: ['#e6e0d2', '#e6e0d2', '#5b6f8f'], form: 'gable' },
  UMB: { col: ['#7a3b34', '#e6dfcd', '#c4c8c6'], sheet: '#4f86c0', trim: ['#4f86c0'], num: 'blue', floor: 'granite' },
  LDH: { col: ['#7a3b34', '#e6dfcd', '#c9c5b6'], sheet: '#4f7fae', trim: ['#4f7fae'], num: 'blue', floor: 'conc' },
  JAT: { col: ['#7c3a2c', '#e6d8b4', '#c9c5b6'], sheet: '#84908f', trim: ['#cfcabb'], num: 'blue', floor: 'chequer' },
  SVDK: { col: ['#5a4a44', '#d9d3c4', '#d8d4c8'], sheet: '#9a9fa0', trim: ['#8a5a3c'], num: 'blue', floor: 'granite', stone: '#b9b09c' },
  SML: { col: ['#2f62a0', '#d9d3c4', '#c4c8c6'], sheet: '#a07a4a', trim: ['#2f62a0'], num: 'blue', floor: 'conc' },
  KLK: { col: ['#2f6fb0', '#e6e6e0', '#e2e2da'], sheet: '#a5483c', trim: ['#e2e2da'], num: 'navy', floor: 'granite', stone: '#a7a59c' },
  HW: { col: ['#8f3a2c', '#e6d8b4', '#c9c5b6'], sheet: '#4f8fc4', trim: ['#cfcabb'], num: 'blue', floor: 'granite', stone: '#7a7c7a', brow: 'yellow', plate: ['#efece2', '#c8401f', NAVY] },
  DDN: { col: ['#8f3a34', '#e6dfcd', '#cfc9b6'], sheet: '#84908f', trim: ['#cfcabb'], num: 'black', floor: 'conc', plate: ['#e9e0c4', '#c8501f', '#3a2f2c'] },
  ERS: { col: ['#8f2f34', '#e9e6de', '#dfe0da'], sheet: '#8d9698', trim: ['#dfe0da'], num: 'blue', floor: 'granite', stone: '#a59f92' },
  TVC: { col: ['#7f868a', '#c9cccb', '#d2d4d2'], sheet: '#7f8688', trim: ['#c9cccb'], num: 'blue', floor: 'granite', stone: '#a8937a', plain: 'chequer', tile: '#96483c' },
  CBE: { col: ['#7a3b34', '#e6dfcd', '#cfcdc2'], sheet: '#8d9698', trim: ['#cfcabb'], num: 'black', floor: 'granite', plain: 'chequer', tile: '#96483c' },
  MDU: { col: ['#1f2123', '#d9d3c4', '#dcdcd4'], sheet: '#b9bdbc', trim: ['#dcdcd4'], num: 'violet', floor: 'granite', stone: '#7f8284' },
  TPJ: { col: ['#27435c', '#d9b13a', '#c9cac4'], sheet: '#7f9298', trim: ['#cfcabb'], num: 'blue', floor: 'granite', plain: 'chequer', tile: '#96483c' },
  MYS: { col: ['#3c4a44', '#d8d2c0', '#d8d4c8'], sheet: '#9a5a48', trim: ['#cfcabb'], num: 'blue', floor: 'kota', clock: 1 },
  MAO: { col: ['#7a3b34', '#e6dfcd', '#b9bdbc'], sheet: '#a5503c', trim: ['#cfcabb'], num: 'blue', floor: 'block', plate: ['#f1efe8', '#c8322a', '#2f3a7a'] },
  R: { col: ['#7a3b34', '#d9b13a', '#c4c8c6'], sheet: '#2f74c0', trim: ['#2f74c0'], num: 'blue', floor: 'granite', stone: '#7a7c7a', brow: 'blue', plain: 'chequer', plate: ['#efece2', '#b83227', BLUE] },
  BSP: { col: ['#7a3b34', '#e6dfcd', '#c4c6bc'], sheet: '#8d9698', trim: ['#c9c5b6'], num: 'blue', floor: 'granite', stone: '#8f8c84', clock: 1, plate: ['#f1efe8', '#b83250', '#4f86c0'] },
  KOTA: { col: ['#8f4a34', '#e6dfcd', '#e2ddd0'], sheet: '#8d9698', trim: ['#cfcabb'], num: 'blue', floor: 'granite', plate: ['#eef0ef', null, '#3f9fc8', '#c8322a'] },
  JU: { col: ['#8f4f3e', '#e6d8b4', '#cfc6b0'], sheet: '#3f86c0', trim: ['#3f86c0'], num: 'blue', floor: 'granite', brow: 'yellow' },
  AII: { col: ['#23262a', '#c9b25c', '#aeb3b1'], sheet: '#b4b9ba', trim: ['#c9c5b6'], num: 'blue', floor: 'granite', stone: '#5f6468', plate: ['#efece2', '#b83227', NAVY] },
  BKN: { col: ['#8f4f3e', '#e6d8b4', '#cfc6b0'], sheet: '#8d9698', trim: ['#4f86c0', '#e6e6e0'], num: 'blue', floor: 'kota' },
};
// changes the look S that platforms.js has drawn for the station into the real one, as far as it is known
export function platformKnown(st, S) {
  const p = PLATFORMS[codeOf(st)], r = rng(seedOf(st, 61)), K = S.K; S.num = r() < 0.75 ? 'blue' : 'black'; S.plate = K > 1 ? [['#efece2', '#b83227', NAVY], ['#efece2', '#b83227', BLUE], ['#e6b820', '#c8501f', '#2f6b3f'], ['#ecdfae', '#b83227', NAVY], ['#f1efe8', '#c8401f', NAVY]][Math.floor(r() * 5)] : null; S.clock = K > 2 && r() < 0.5; S.colfan = K > 2 && r() < 0.35; S.discs = false; S.apron = K > 2 && r() < 0.45; S.lining = null; S.trims = [S.trim]; S.brow = K > 1 && !st.site && r() < 0.4 ? 'yellow' : null; if (p) S.brow = p.brow || null;
  if (K > 1 && !p && r() < 0.16) S.trims = [lin('#a4483e'), lin('#e6dfd2')]; if (!p) return S;
  S.column = p.col.map(lin); if (p.sheet && !st.site) S.sheet = lin(p.sheet); S.trims = p.trim.map(lin); S.trim = S.trims[0]; if (p.lining) S.lining = lin(p.lining); if (p.plate) S.plate = p.plate; S.num = p.num || S.num; S.good = p.floor || S.good; if (p.tile) S.tile = lin(p.tile); S.stone = p.stone ? lin(p.stone) : null; if (p.post) S.post = p.post; if (p.nose) S.nose = p.nose; S.plain = p.plain || (S.hue === 'yellow' && S.plain === 'block' ? 'conc' : S.plain); if (p.bench) S.bench = p.bench; if (p.seat) S.seat = true; if (p.form && !st.site) S.form = S.form1 = p.form; S.strip = true; for (const k of ['clock', 'colfan', 'discs', 'apron']) S[k] = !!p[k]; return S;
}

/* ---------- halls ---------- */
// ceil: panel (flat, square lamps), beams, coffer, vault (steel ribs under a curved roof; sky: light through its crown) · tall: through two storeys
// wall, dado (stone up to breast height), floor and its border, col: foot, ring and shaft of the columns, accent: ticket office
export const HALLS = {
  NDLS: { ceil: 'panel', top: '#e6dfcd', wall: '#d9d1bf', dado: '#7a5548', floor: ['#a59d90', '#5d4038'], col: ['#6f4a3e', '#b5432b', '#cfc9bb'], accent: '#c2562f', counter: '#6d4238', clad: 1 },
  DLI: { ceil: 'beams', tall: 1, top: '#e6e0d0', wall: '#e0d8c4', dado: '#7c3a2e', floor: ['#8d8a80', '#6a3a30'], col: ['#7c2f26', '#e6dfd0', '#e2dcca'], accent: '#a8483a', counter: '#6a3a30', fans: 1 },
  NZM: { ceil: 'panel', top: '#dfe2de', wall: '#d6d8d0', dado: '#51685c', floor: ['#a7a69c', '#46564c'], col: ['#46564c', '#c9b25c', '#d3d5cd'], accent: '#3f7a5a', counter: '#46564c' },
  ANVT: { ceil: 'panel', tall: 1, top: '#dcdedd', wall: '#c4c6c4', dado: '#7f8488', floor: ['#b0ada4', '#5b5f62'], col: ['#7f8488', '#b9bcbb', '#cdcfcc'], accent: BLUE, counter: '#5b5f62' },
  HWH: { ceil: 'beams', tall: 1, top: '#e9e4d6', wall: '#e6dfcb', dado: '#6a2f2a', floor: ['#85827a', '#4d2c28'], col: ['#6a2a26', '#d9c48a', '#ebe6d8'], accent: '#6b452b', counter: '#5a3826', round: 1, fans: 1, seat: '#8a5a3a' },
  SDAH: { ceil: 'panel', tall: 1, top: '#8b8d8a', wall: '#e8e3d6', dado: '#b5482c', floor: ['#8f8c84', '#7a3626'], col: ['#b5482c', '#e8e2d2', '#ece8dc'], accent: '#3a5f8a', counter: '#8a3c28', fans: 1 },
  KOAA: { ceil: 'panel', top: '#e4e8ea', wall: '#dfe5e8', dado: '#3b6c9c', floor: ['#aeb0aa', '#3a4f63'], col: ['#3b6c9c', '#ecebe4', '#e6e9ea'], accent: '#2f6aa0', counter: '#3a4f63' },
  CSMT: { ceil: 'coffer', tall: 1, top: '#4a6a94', wall: '#cdb98f', dado: '#8a6a48', floor: ['#8f7a62', '#4a3a30'], col: ['#4a4f55', '#c9a85a', '#9a6a55'], accent: '#a98a4a', counter: '#6b452b', round: 1, fans: 1, seat: '#7a5236' },
  MMCT: { ceil: 'vault', tall: 1, sky: 1, top: '#d5d6d0', rib: '#8d979a', wall: '#e2dccb', dado: '#55748c', floor: ['#a8a294', '#4d5d68'], accent: '#2d66a3', counter: '#4d5d68', fans: 1 },
  LTT: { ceil: 'panel', tall: 1, top: '#e6e6df', wall: '#e4dfcd', dado: '#2a5a93', floor: ['#d3cab4', '#5a4a40'], col: ['#2a5a93', '#e9e4d6', '#d9b23a'], accent: '#2a5a93', counter: '#30527a' },
  BDTS: { ceil: 'beams', top: '#c9c6ba', wall: '#d6cfbd', dado: '#6b6f70', floor: ['#8b887e', '#4b4f50'], col: ['#4a4f52', '#c9b13f', '#c9c7bb'], accent: '#3a5f8a', counter: '#5a4a40', fans: 1 },
  MAS: { ceil: 'vault', tall: 1, sky: 1, top: '#6c6f6f', rib: '#454b4e', wall: '#cbccca', dado: '#2b2b2d', floor: ['#7f8480', '#a8892c'], accent: '#b3261e', counter: '#2b2b2d', seat: '#4a7ab0', fans: 1 },
  MS: { ceil: 'beams', tall: 1, top: '#ece7da', wall: '#e8e0cc', dado: '#8f3a30', floor: ['#8d8a80', '#6a2f28'], col: ['#8f3a30', '#ece7da', '#ece7da'], accent: '#8f3a30', counter: '#6a2f28', round: 1, fans: 1 },
  LKO: { ceil: 'beams', tall: 1, top: '#efe8d8', wall: '#ece2ca', dado: '#a8453a', floor: ['#97938a', '#7a3a30'], col: ['#a8453a', '#efe8d8', '#efe8d8'], accent: '#a8453a', counter: '#7a3a30', fans: 1 },
  CNB: { ceil: 'beams', tall: 1, top: '#e6e2d5', wall: '#e2d6b8', dado: '#6a2f28', floor: ['#69736c', '#3b423e'], col: ['#2d63a8', '#5a2622', '#dcdad0'], accent: NAVY, counter: '#4a5550', fans: 1 },
  PNBE: { ceil: 'panel', top: '#e4e0d2', wall: '#dccfae', dado: '#8a4a3a', floor: ['#9c978a', '#5f3a30'], col: ['#8a4a3a', '#c9b25c', '#dcd5c2'], accent: '#a4504a', counter: '#5f3a30', fans: 1 },
  BSB: { ceil: 'panel', top: '#efe9da', wall: '#ece2c8', dado: '#a9784f', floor: ['#8f6f55', '#5a4032'], col: ['#8f5a3c', '#e6d8b4', '#e9dfc6'], accent: '#c8501f', counter: '#7a4c34', fans: 1 },
  DDU: { ceil: 'panel', top: '#d9d8d0', wall: '#c9c8b6', dado: '#7a4d42', floor: ['#8a5a4c', '#33302e'], col: ['#7a4d42', '#33302e', '#c9c8b6'], accent: '#3f7a9a', counter: '#4a2f2a' },
  ADI: { ceil: 'panel', tall: 1, top: '#dcd8ca', wall: '#d9d1bb', dado: '#6b5a48', floor: ['#9a9074', '#4b4238'], col: ['#6b4a38', '#d9d1bb', '#d9d1bb'], accent: '#2f7a5a', counter: '#5a4838', fans: 1 },
  PRYJ: { ceil: 'vault', tall: 1, top: '#e6dfcc', rib: '#cfc6b0', wall: '#ece2c8', dado: '#2f2b2a', floor: ['#c2a894', '#4a3a34'], accent: '#a8453a', counter: '#4a3a34', fans: 1 },
  JP: { ceil: 'panel', top: '#e6dcca', wall: '#e2c4ac', dado: '#7c3a30', floor: ['#7d868a', '#5a2a24'], col: ['#7c3a30', '#5a2a24', '#ddd8ca'], accent: '#a5483c', counter: '#7c3a30', fans: 1 },
  JU: { ceil: 'beams', top: '#dcd2bc', wall: '#e6c97a', dado: '#7a4038', floor: ['#97a0a8', '#5a4038'], col: ['#a5684e', '#e6d8b4', '#e6c97a'], accent: '#8a4038', counter: '#7a4038', fans: 1 },
  KCG: { ceil: 'beams', top: '#efede6', wall: '#eceae2', dado: '#6b4a38', floor: ['#8f867a', '#4a3a30'], col: ['#6b4a38', '#d8d2c0', '#f0eee6'], accent: '#3f7a4a', counter: '#6b4a38', fans: 1 },
  PURI: { ceil: 'coffer', top: '#e9eaea', wall: '#dcdfe0', dado: '#5a4a44', floor: ['#c4bba8', '#5a4a40'], col: ['#4a3a34', '#c9a85a', '#8f8478'], accent: '#4a5a8a', counter: '#5a4a44' },
  ERS: { ceil: 'beams', top: '#dfe2de', wall: '#e4e4dc', dado: '#8f2f34', floor: ['#8f8f8a', '#5a2a2c'], col: ['#8f2f34', '#e9e6de', '#dfe0da'], accent: '#8f2f34', counter: '#5a2a2c', fans: 1 },
  TVC: { ceil: 'panel', top: '#dcdedc', wall: '#cfd2d0', dado: '#7f868a', floor: ['#b8a890', '#6a5a4a'], col: ['#7f868a', '#c9cccb', '#d2d4d2'], accent: '#2f5f8a', counter: '#5b5f62' },
  RKMP: { ceil: 'panel', tall: 1, top: '#e6e9ea', wall: '#dfe2e3', dado: '#4a5054', floor: ['#b9b9b4', '#4a5054'], col: ['#c9cccc', '#4a5054', '#e2e4e4'], accent: '#1f4f9a', counter: '#4a5054' },
  CDG: { ceil: 'coffer', top: '#cfcdc4', wall: '#c9b49c', dado: '#a5644a', floor: ['#a7a194', '#5a4a40'], col: ['#a5644a', '#cfcdc4', '#cfcdc4'], accent: '#a5644a', counter: '#5a4a40' },
  GAYA: { ceil: 'beams', top: '#e6e0d2', wall: '#e2d2ac', dado: '#7a3a30', floor: ['#a39f97', '#5a2a24'], col: ['#7a3a30', '#e6e0d2', '#dcd8cc'], accent: '#7a2f63', counter: '#7a3a30', fans: 1 },
  GZB: { ceil: 'beams', top: '#e2ddd0', wall: '#cfd8c4', dado: '#8f3f36', floor: ['#6f8480', '#4a5a56'], col: ['#8f3f36', '#d9cba8', '#d8d8cc'], accent: '#8f3f36', counter: '#4a5a56', fans: 1 },
  BSP: { ceil: 'beams', top: '#e6e2d5', wall: '#dfe2d8', dado: '#7a3b34', floor: ['#8f8c84', '#4a4642'], col: ['#7a3b34', '#e6dfcd', '#e2ddd0'], accent: '#a5432f', counter: '#4a4642', fans: 1 },
  YPR: { ceil: 'panel', top: '#dfe0dc', wall: '#d2cfc4', dado: '#6b5548', floor: ['#a89c8c', '#5a4a40'], col: ['#6b5548', '#b9bcbb', '#cfcdc4'], accent: '#7a4a86', counter: '#5a4a40' },
};
const GEN = { // by kind of building: [ceilings, walls, stone of the dado, floors, accents]
  old: { ceil: ['beams', 'beams', 'coffer'], wall: ['#e6dcc4', '#e2d6b8', '#dfe0d6', '#e4d2b2'], dado: ['#7c3f32', '#5f6b52', '#6b4a3a', '#4f6470'], floor: [['#85837a', '#4f4a44'], ['#8d887c', '#6a3a30'], ['#8a6d57', '#4a3a30']], accent: ['#8f3a30', '#2f5f8a', '#6b452b', '#3f6a4a'], fans: 1, round: 0.4 },
  new: { ceil: ['panel', 'panel', 'coffer'], wall: ['#dedbd0', '#e2d8c2', '#d6d9d6', '#e4dfd0'], dado: ['#6d6a66', '#7a5548', '#55606a', '#8a7a64'], floor: [['#a8a294', '#5b4b42'], ['#b2ab9b', '#4d5458'], ['#c2b8a0', '#6a5446'], ['#8f8f8a', '#7a3f32']], accent: ['#2a5a93', '#b5482c', '#2f7a5a', '#8a2f3a'], fans: 0.5, round: 0.2 },
};
export function hallLook(st, S) {
  const h = HALLS[codeOf(st)], r = rng(seedOf(st, 83)), one = (a) => a[Math.floor(r() * a.length)], G = GEN[['modern', 'deco', 'renewed', 'box', 'twin', 'gate'].includes(S.t) ? 'new' : 'old'], f = one(G.floor), wall = one(G.wall), dado = one(G.dado), acc = one(G.accent), fans = r() < G.fans, round = r() < G.round, ceil = one(G.ceil);
  const o = { ceil, tall: S.K > 2 && S.fl.length > 1 && r() < 0.5, top: '#e6e2d6', rib: '#7d868a', wall, dado, floor: f, col: [dado, one(['#d9b13a', '#d8d2c0', '#8f3a30']), wall], accent: acc, counter: dado, fans, round, clad: 0, sky: 0, seat: null, ...(h || {}) }; for (const k of ['top', 'rib', 'wall', 'dado', 'accent', 'counter']) o[k] = lin(o[k]); o.floor = o.floor.map(lin); o.col = o.col.map(lin); o.seat = o.seat ? lin(o.seat) : r() < 0.3 && !h ? blend(lin('#a7acad'), acc ? lin(acc) : lin('#2a5a93'), 0.6) : null; return o;
}
