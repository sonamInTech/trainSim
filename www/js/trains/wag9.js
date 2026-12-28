// WAG-9 / WAG-9H (CLW, Co-Co, 25 kV AC heavy freight locomotive): body, bogies and roof are those of the WAP-7 (wap7.js), as in reality.
// Colours, the yellow V on the front and the lettering after photographs of 31179 and others (Wikimedia Commons).
import { buildCoCo } from './wap7.js';

const std = { wag: true, type: 'WAG-9', base: '#17613f', stripe: '#d9a92c', cabStripe: '#d9a92c', low: '#6d7272', ink: '#c4c8c0', vee: true, s0: 2.24, s1: 2.42 };
export const WAG9_LIVERIES = {
  bza: { ...std, name: 'Vijayawada (BZA) Green & Yellow', number: '31214', shed: 'BZA', zone: 'SCR', shedName: 'विजयवाड़ा' },
  ajj: { ...std, name: 'Arakkonam (AJJ) WAG-9H', number: '31688', shed: 'AJJ', zone: 'SR', shedName: 'अरक्कोणम', type: 'WAG-9H', base: '#155438', stripe: '#d98d22', cabStripe: '#d98d22' },
  kyn: { ...std, name: 'Kalyan (KYN) WAG-9HC Heavy', number: '41105', shed: 'KYN', zone: 'CR', shedName: 'कल्याण', type: 'WAG-9HC', base: '#1c5a40', stripe: '#dcb52e', cabStripe: '#dcb52e' },
};
export function buildWAG9(liveryId = 'bza') { return buildCoCo(WAG9_LIVERIES[liveryId] || WAG9_LIVERIES.bza, 'WAG-9'); }
