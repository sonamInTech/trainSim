// Opens the game as a new player in India would: the main menu, every page of it, then the daily challenge as a drive.
//   node scripts/menu-check.cjs <port> [YYYY-MM-DD …]      (a server on www or on a finished build must run at that port; more days = the menu on those days too)
// Needs Playwright with Chromium. OUT=folder keeps pictures. Prints what failed and ends with 1.
const { chromium } = require('playwright'), [, , port, ...days] = process.argv, OUT = process.env.OUT, noise = /GPU stall|GL Driver|Automatic fallback|No available adapters|KHR_parallel|READ-usage/;
const PAGES = ['career', 'free', 'planner', 'timetable', 'freight', 'collection', 'settings'];
async function day(b, when, full) {
  const c = await b.newContext({ viewport: { width: 700, height: 460 }, timezoneId: 'Asia/Kolkata' }), p = await c.newPage(), L = [], say = [];
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !noise.test(m.text())) L.push(m.text().slice(0, 250)); }); p.on('pageerror', (e) => L.push('PE ' + e.message)); p.on('response', (r) => { if (r.status() >= 400) L.push(r.status() + ' ' + r.url()); });
  if (when) await p.addInitScript((d) => { const R = Date, off = new R(d + 'T12:00:00').getTime() - R.now(); globalThis.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }; }, when);
  try {
    await p.goto(`http://localhost:${port}/`, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => document.querySelector('#dailyGo') && document.querySelector('#menu.on'), null, { timeout: 90000, polling: 300 });
    say.push('menu open, ' + await p.evaluate(() => document.querySelector('#daily').textContent.replace(/\s+/g, ' ')));
    if (OUT) await p.screenshot({ path: `${OUT}/menu-${when || 'now'}.png`, timeout: 60000 }).catch(() => {});
    if (full) {
      for (const g of PAGES) { const on = await p.evaluate((g) => { document.querySelector(`[data-go="${g}"]`).click(); const o = document.querySelector('.scr.on'); o?.querySelector('[data-back]')?.click(); return (o && o.id) + (document.querySelector('#menu.on') ? '' : ' (no way back)'); }, g); if (on !== (/timetable|freight/.test(g) ? 'career' : g)) /* these two are parts of the career page */ L.push(`page ${g} shows ${on}`); }
      say.push(PAGES.length + ' pages'); await p.evaluate(() => document.querySelector('#dailyGo').click());
      await p.waitForFunction(() => window.__app && __app.mode === 'drive' && __app.session && __app.session.world, null, { timeout: 110000, polling: 300 }); await p.waitForTimeout(3000); say.push('the challenge drives');
    }
  } catch (e) { L.push(e.message.slice(0, 200)); }
  await c.close(); console.log(when || 'today', '|', say.join(', ') || 'NOT OPEN', '|', L.join('; ') || 'clean'); return L.length;
}
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); let bad = await day(b, '', true); for (const d of days) bad += await day(b, d, false); await b.close(); process.exit(bad ? 1 : 0); })();
