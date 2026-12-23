// Save system: persistent progress in this browser (localStorage), with an in-memory fallback.
import { rankFor } from './missions.js';
import { DEV } from '../build.js';
const KEY = DEV ? 'irtuj.save.dev' : 'irtuj.save.v1';
const DEFAULT = { xp: 0, coins: 500, owned: ['wap7', 'wap7ad', 'wdm3a', 'passenger', 'lhbmail', 'freight'], stars: {}, best: {}, achievements: [], settings: { quality: 'high', volume: 0.8, cam: 'follow', annMode: 'bilingual' }, daily: '' };
let mem = null;
export const Save = {
  data: null, persistent: true,
  load() {
    let d = null;
    try { const raw = localStorage.getItem(KEY); if (raw) d = JSON.parse(raw); } catch (e) { this.persistent = false; d = mem; }
    this.data = Object.assign(structuredClone(DEFAULT), d && typeof d === 'object' ? d : {});
    if (!Array.isArray(this.data.owned)) this.data.owned = structuredClone(DEFAULT.owned);
    if (!this.data.owned.includes('lhbmail')) this.data.owned.push('lhbmail');
    if (!this.data.owned.includes('wap7ad')) this.data.owned.push('wap7ad');
    if (!Array.isArray(this.data.achievements)) this.data.achievements = [];
    if (!this.data.stars || typeof this.data.stars !== 'object') this.data.stars = {};
    if (!this.data.best || typeof this.data.best !== 'object') this.data.best = {};
    this.data.settings = Object.assign({}, DEFAULT.settings, this.data.settings && typeof this.data.settings === 'object' ? this.data.settings : {});
    this.data.rank = rankFor(this.data.xp);
    return this.data;
  },
  save() { this.data.rank = rankFor(this.data.xp); try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { this.persistent = false; mem = structuredClone(this.data); } },
  reset() { try { localStorage.removeItem(KEY); } catch (e) {} mem = null; this.load(); },
  award(id) { if (!this.data.achievements.includes(id)) { this.data.achievements.push(id); return true; } return false; },
};
