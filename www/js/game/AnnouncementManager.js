// Station PA. Select a continuous take for the train number and name, then
// a matching platform clause. Every clip plays through the game audio bus.
import { serviceVoice } from './paServices.js';

const hiNumbers = 'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस'.split(' ');
const enNumbers = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four'.split(' ');
const delays = [5, 10, 15, 20, 25, 30, 45, 60];
const platformClips = (kind, pf) => Number.isInteger(+pf) && pf >= 1 && pf <= 12 ? kind + Number(pf) : null;

function script(kind, data, brief) {
  const { platform = 1, newPlatform = 2, station, stationHi, delayMin = 15, via = '' } = data;
  const { digits, key, en, hi, freight } = serviceVoice(data);
  const title = digits ? 'Train number ' + [...digits].join(' ') + ', ' + en : en;
  const titleHi = digits ? 'गाड़ी संख्या ' + [...digits].map(d => hiNumbers[d]).join(' ') + ', ' + hi : hi;
  const pf = enNumbers[platform] || platform, hpf = hiNumbers[platform] || platform;
  const intro = brief ? 'attention2' : 'attention';
  const clip = platformClips(kind, platform);
  switch (kind) {
    case 'arrive': return {
      en: title + ' is arriving on platform ' + pf + (station ? ' at ' + station : '') + '.',
      hi: titleHi + ', ' + (stationHi || station ? (stationHi || station) + ' के ' : '') + 'प्लेटफॉर्म नंबर ' + hpf + ' पर आ रही है।',
      clips: [intro, key, clip],
    };
    case 'boarding': return {
      en: title + (freight ? ' is standing' : ' is now boarding') + ' on platform ' + pf + '.',
      hi: titleHi + ', प्लेटफॉर्म नंबर ' + hpf + ' पर खड़ी है।',
      clips: [intro, key, clip], freight,
    };
    case 'depart': return {
      en: title + ' is leaving platform ' + pf + '.',
      hi: titleHi + ', प्लेटफॉर्म नंबर ' + hpf + ' से रवाना हो रही है।',
      clips: ['notice', key, clip],
    };
    case 'pass': return {
      en: title + ' will pass through platform ' + pf + ' without stopping. Please stand behind the yellow line.',
      hi: titleHi + ', प्लेटफॉर्म नंबर ' + hpf + ' से बिना रुके गुज़रेगी। कृपया पीली रेखा के पीछे खड़े रहें।',
      clips: ['notice', key, clip, 'safe'],
    };
    case 'platform_change': return {
      en: title + ' will now use platform ' + (enNumbers[newPlatform] || newPlatform) + ' instead of platform ' + pf + '.',
      hi: titleHi + ', अब प्लेटफॉर्म नंबर ' + hpf + ' की जगह प्लेटफॉर्म नंबर ' + (hiNumbers[newPlatform] || newPlatform) + ' पर आएगी।',
      clips: ['change', key, platformClips('change', newPlatform)],
    };
    case 'delay': return {
      en: title + ' is running about ' + delayMin + (+delayMin === 1 ? ' minute late.' : ' minutes late.'),
      hi: titleHi + ', लगभग ' + delayMin + ' मिनट की देरी से चल रही है।',
      clips: ['notice', key, delays.includes(+delayMin) ? 'delay' + Number(delayMin) : null, 'sorry'],
    };
    case 'cancelled': return {
      en: title + ' has been cancelled today. We apologise for the inconvenience.',
      hi: titleHi + ', आज रद्द कर दी गई है। असुविधा के लिए हमें खेद है।',
      clips: ['notice', key, 'cancelled', 'sorry'],
    };
    case 'diverted': return {
      en: title + (via ? ' will run via ' + via : ' will run on a different route') + ' today.',
      hi: titleHi + (via ? ', आज ' + via + ' होकर जाएगी।' : ', आज बदले हुए रास्ते से जाएगी।'),
      clips: ['notice', key, via ? null : 'diverted'],
    };
    default: return {
      en: 'Please use the footbridge or subway to cross the tracks. Stand behind the yellow line.',
      hi: 'पटरी पार करने के लिए पुल या सबवे का इस्तेमाल करें। पीली रेखा के पीछे खड़े रहें।',
      clips: ['cross', 'safe'],
    };
  }
}

export class AnnouncementManager {
  constructor(audioEngine) {
    this.audio = audioEngine;
    this.mode = 'bilingual';
    this.queue = [];
    this.cache = new Map();
    this.active = null;
    this.lastKey = '';
    this.brief = false;
  }

  setMode(mode) {
    if (['en', 'hi', 'bilingual'].includes(mode) && this.mode !== mode) {
      this.clear();
      this.mode = mode;
    }
  }

  compose(kind, data = {}) {
    const { en, hi } = script(kind, data, false);
    return { en, hi };
  }

  announce(kind, data = {}, opts = {}) {
    const msg = script(kind, data, this.brief);
    const now = performance.now();
    if (!opts.force && this.lastKey === msg.en && now - this.lastAt < 8000) return null;
    this.lastKey = msg.en;
    this.lastAt = now;
    this.brief = !this.brief;
    if (this.queue.length >= 2) this.queue.shift();
    this.queue.push({ ...msg, kind, preview: opts.preview, time: now });
    this._pump();
    return { en: msg.en, hi: msg.hi };
  }

  async _clip(lang, id, signal) {
    const path = lang + '-' + id + '.ogg';
    if (this.cache.has(path)) return this.cache.get(path);
    const url = new URL('../../audio/pa/' + path, import.meta.url);
    const response = await fetch(url, { signal });
    if (!response.ok) throw Error('PA clip unavailable');
    const buffer = await this.audio.ctx.decodeAudioData(await response.arrayBuffer());
    if (signal.aborted) throw Error('Cancelled');
    if (this.cache.size >= 24) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(path, buffer);
    return buffer;
  }

  _source(node, end) {
    const job = this.active;
    job.sources.add(node);
    node.onended = () => {
      job.sources.delete(node);
      node.disconnect();
      if (this.active === job) end?.();
    };
    return node;
  }

  _chime(c, bus, start) {
    // Soft two-part bell tones with a short decay before the first syllable.
    [659.25, 783.99, 1046.5, 783.99].forEach((hz, i) => {
      for (const harmonic of [1, 2]) {
        const osc = this._source(c.createOscillator()), g = c.createGain();
        osc.frequency.value = hz * harmonic;
        const t = start + i * .19;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(harmonic === 1 ? .084 : .018, t + .014);
        g.gain.exponentialRampToValueAtTime(.0001, t + .5);
        osc.connect(g).connect(bus);
        osc.start(t);
        osc.stop(t + .51);
      }
    });
  }

  _play(tracks, item) {
    const { ctx: c, master } = this.audio;
    // A little high-frequency rolloff and one quiet platform reflection.
    const bus = c.createGain(), low = c.createBiquadFilter(), high = c.createBiquadFilter();
    high.type = 'highpass'; high.frequency.value = 145;
    low.type = 'lowpass'; low.frequency.value = 6700;
    const reflection = c.createDelay(.2), wet = c.createGain();
    reflection.delayTime.value = .086; wet.gain.value = .085;
    bus.connect(high).connect(low).connect(master);
    low.connect(reflection).connect(wet).connect(master);
    this.active.bus = bus;
    this.audio.ambience?.gain.setTargetAtTime(.56, c.currentTime, .15);
    let time = c.currentTime + .045;
    this._chime(c, bus, time);
    time += 1.06;
    tracks.forEach((buffers, i) => {
      if (i) time += .55;
      buffers.forEach((buffer, j) => {
        if (j) time += j === 2 ? .045 : .21;
        const last = i === tracks.length - 1 && j === buffers.length - 1;
        const src = this._source(c.createBufferSource(), last ? () => this._finish() : null);
        src.buffer = buffer;
        src.connect(bus);
        src.start(time);
        time += buffer.duration;
      });
    });
    if (!item.preview) this.onCaption?.({ ...item, duration: time - c.currentTime });
  }

  async _pump() {
    if (this.active) return;
    // Do not announce old platform events after a long queue or a pause.
    while (this.queue.length && performance.now() - this.queue[0].time > 24000) this.queue.shift();
    const item = this.queue.shift();
    if (!item) return;
    const job = this.active = { controller: new AbortController(), sources: new Set() };
    const languages = this.mode === 'bilingual' ? ['en', 'hi'] : [this.mode];
    if (this.audio?.ctx && item.clips.every(Boolean)) {
      const timeout = setTimeout(() => job.controller.abort(), 5000);
      try {
        const tracks = await Promise.all(languages.map(lang => Promise.all(item.clips.map(id => {
          const take = item.freight && lang === 'en' ? id.replace('boarding', 'standing') : id;
          return this._clip(lang, take, job.controller.signal);
        }))));
        if (job === this.active) this._play(tracks, item);
        return;
      } catch {
        if (job !== this.active) return;
        job.bus?.disconnect();
        for (const src of job.sources) { src.onended = null; src.stop(); }
      } finally {
        clearTimeout(timeout);
      }
    }
    if (!item.preview) this.onCaption?.(item);
    this._fallback(item, languages);
  }

  // Custom numbers, arbitrary delays, diversions or missing assets use device speech.
  _fallback(item, languages) {
    const synth = globalThis.speechSynthesis, job = this.active;
    const next = () => {
      if (job !== this.active) return;
      if (!languages.length) return this._finish();
      const lang = languages.shift();
      if (!synth || !globalThis.SpeechSynthesisUtterance) {
        job.timer = setTimeout(() => this._finish(), 7000);
        return;
      }
      try {
        const voices = synth.getVoices().filter(v => v.lang.toLowerCase().startsWith(lang));
        const score = v => (/-in$/i.test(v.lang) ? 4 : 0) + (/natural|neural|enhanced|premium/i.test(v.name) ? 2 : 0);
        const voice = voices.sort((a,b) => score(b) - score(a))[0];
        const text = lang === 'en' ? item.en.replace(/Train number ([\d ]+),/, (_, n) =>
          'Train number ' + n.split(' ').map(d => enNumbers[d]).join(' ') + ',') : item.hi;
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang + '-IN';
        if (voice) u.voice = voice;
        u.rate = .94;
        u.volume = this.audio?.vol ?? .8;
        job.speech = u;
        const done = () => {
          if (job !== this.active || job.speech !== u) return;
          job.speech = null;
          clearTimeout(job.timer);
          job.timer = setTimeout(next, 420);
        };
        u.onend = u.onerror = done;
        job.timer = setTimeout(() => { done(); synth.cancel(); }, 30000);
        synth.speak(u);
      } catch { this._finish(); }
    };
    next();
  }

  _finish() {
    this.active?.bus?.disconnect();
    this.active = null;
    this.audio?.ambience?.gain.setTargetAtTime(1, this.audio.ctx.currentTime, .3);
    this.onEnd?.();
    this._pump();
  }

  clear() {
    this.queue.length = 0;
    this.lastKey = '';
    const job = this.active;
    this.active = null;
    if (!job) return;
    clearTimeout(job.timer);
    job.controller.abort();
    job.bus?.disconnect();
    for (const src of job.sources) { src.onended = null; src.stop(); src.disconnect(); }
    if (job.speech) globalThis.speechSynthesis?.cancel();
    this._finish();
  }
}
