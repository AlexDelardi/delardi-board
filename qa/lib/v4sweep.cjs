// What the v4 sweep (qa/v4-kit.cjs) and its proof (qa/v4-proof.cjs) share: the repository served under a made-up
// address, the sizes, states and languages of guideline v4 section 8, what the model page (qa/fixtures/v4/kit.html)
// is expected to hold in each state, which checks run in which state, and one view run from start to end.
// Kept in one place so the proof runs exactly the plan the sweep runs.
'use strict';
const fs = require('fs'), path = require('path');
const V4 = require('./v4checks.cjs');

const ROOT = path.join(__dirname, '..', '..');
const BASE = 'https://tools.test/delardi-board/';
const KIT = 'qa/fixtures/v4/kit.html';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };

// Serves the repository at BASE in a browser context; nothing else is reached. transform(rel, text) may return another
// text for a file (a broken copy served under the same address), or null/undefined to serve the file as it is.
async function serveRepo(ctx, transform) {
  await ctx.route('**/*', async (r) => {
    const u = r.request().url();
    if (u.startsWith('data:')) return r.continue();
    if (!u.startsWith(BASE)) return r.abort();
    const rel = decodeURIComponent(new URL(u).pathname.slice('/delardi-board/'.length));
    const f = path.join(ROOT, rel);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      let body = fs.readFileSync(f);
      if (transform) { const t = transform(rel, body.toString('utf8')); if (t !== null && t !== undefined) body = Buffer.from(t, 'utf8'); }
      return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body });
    }
    return r.fulfill({ status: 404, contentType: 'text/html', body: '<!DOCTYPE html><title>gone</title>' });
  });
}
const newContext = (browser) => browser.newContext({ deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'Asia/Tashkent', locale: 'en-GB' });

// Section 8: 360, 390, 768 × 1024, 810, 1024, 1080 × 810, 1280 and a short phone 360 × 568 (the main eight); 768 × 525
// and 768 × 526 for the pinning rule; both sides of each house and component breakpoint. Heights where section 8 gives
// none: the phone's 740 (390: 844, as in qa/shell.cjs), 1024 for tablet portrait widths, 800 from 900 px.
const MAIN = [[360, 740], [390, 844], [768, 1024], [810, 1080], [1024, 768], [1080, 810], [1280, 800], [360, 568]];
const EDGES = [599, 600, 719, 720, 721, 899, 900, 901, 999, 1000, 1023, 1099, 1100, 1101, 1499, 1500, 1799, 1800, 1849, 1850];
const height = (w) => (w <= 599 ? 740 : w <= 899 ? 1024 : 800);
const sizes = (fast) => (fast ? MAIN : MAIN.concat([[768, 525], [768, 526]], EDGES.map(w => [w, height(w)])));
const TABS = ['overview', 'lines', 'split', 'matrix', 'devices', 'latest'];
const STATES = [
  { name: 'default', query: '' },
  { name: 'menu', query: 'menu=1' },
  { name: 'phone-view', query: 'open=phone' },
  { name: 'detail', query: 'detail=1' }
].concat(TABS.map(t => ({ name: 'tab-' + t, query: '', hash: '#/' + t, tab: t, plan: 'tab' })));
const LANGS = ['en', 'ru'];
const state = (name) => { const s = STATES.find(x => x.name === name); if (!s) throw new Error('unknown state ' + name); return s; };

// What the model page is expected to hold (the library's defaults are the kit's names), per state: each state names
// its own tables, fold points and matrix, and how many frames and tables at least are drawn, so a check whose target
// is gone fails instead of passing on nothing.
const EXP = {
  barView: 'staff',
  currency: { mode: 'menu' },
  bottomBar: { sel: '.v4-bottom', max: 80, upTo: 899 }
};
const MATRIX = { table: '#f-matrix .tbl.mx', denied: 'td.nr', key: '#mkey' };
const FOLD = {
  lines: { table: '.tbl.ln', frame: '#f-lines', limit: 640 },
  split: { table: '.tbl.sp', frame: '#f-split', limit: 800, selector: 'th[scope=row] select', action: 'td.act', editable: true },
  matrix: { table: '.tbl.mx', frame: '#f-matrix', limit: 900 },
  latest: { table: '.tbl.le', frame: '#f-latest', limit: 520 },
  devices: { table: '.tbl.dv', frame: '#f-devices', limit: 1000, action: 'td.act', editable: false },
  history: { table: '.tbl.hi', frame: '#f-history', limit: 520 }
};
// what each view of the page holds: the overview (also under the menu and the detail panel), the phone record, a tab
const OVERVIEW = { folds: ['lines', 'split', 'matrix', 'latest', 'devices'], matrix: true, beside: true, frames: 7, tables: 5 };
const HOLDS = {
  overview: OVERVIEW,
  record: { folds: ['history'], matrix: false, beside: false, frames: 3, tables: 1 },
  lines: { folds: ['lines'], matrix: false, beside: false, frames: 1, tables: 1 },
  split: { folds: ['split'], matrix: false, beside: false, frames: 1, tables: 1 },
  matrix: { folds: ['matrix'], matrix: true, beside: false, frames: 1, tables: 1 },
  devices: { folds: ['devices'], matrix: false, beside: false, frames: 1, tables: 1 },
  latest: { folds: ['latest'], matrix: false, beside: false, frames: 1, tables: 1 }
};
const expFor = (lang, st) => {
  const h = st.tab ? HOLDS[st.tab] : st.name === 'phone-view' ? HOLDS.record : HOLDS.overview;
  return Object.assign({}, EXP, {
    greyed: [lang === 'ru' ? 'Бета' : 'Beta'],
    folds: h.folds.map(k => FOLD[k]),
    matrix: h.matrix ? MATRIX : null,
    beside: h.beside ? [{ table: '#f-matrix', area: '#f-latest' }] : [],
    expect: { frames: h.frames, tables: h.tables },
    currentTab: '#/' + (st.tab || 'overview')
  });
};

// Which checks run in which state. The scrolling checks need the page itself in front (no menu, no panel).
const ALL = ['pageScroll', 'boxScroll', 'spill', 'mixedFrame', 'bar', 'tabs', 'currency', 'targets', 'textSize', 'contrast', 'matrix', 'rowHeight', 'folded'];
const PLAN = {
  default: ALL.concat(['phoneTabs', 'pinning', 'bottomBar', 'foldPoints', 'keyboard']),
  menu: ALL.concat(['menu', 'keyboard']),
  'phone-view': ALL.filter(c => c !== 'matrix').concat(['phoneTabs', 'pinning', 'bottomBar', 'foldPoints']),
  detail: ALL,
  tab: ALL
};
// Checks that apply only at some widths are not counted elsewhere.
const APPLIES = { phoneTabs: (w) => w <= 599, pinning: (w) => w >= 600 };
// Every counted check: pageErrors (script errors, responses with status 400 or over, failed requests) and the library's.
const ORDER = ['pageErrors'].concat(Object.keys(V4.CHECKS));

// One view: open the page at w × h in the state and language, run every check of the state's plan that applies at
// that width (only: a list of names to keep), and count pageErrors. Returns { name: findings } for the checks run.
async function runView(ctx, { url, w, h, st, lang, only }) {
  const keep = (name) => !only || !only.length || only.includes(name);
  const page = await ctx.newPage();
  await page.setViewportSize({ width: w, height: h });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push('response ' + r.status() + ' for ' + r.url()); });
  page.on('requestfailed', (r) => errors.push('request failed (' + ((r.failure() && r.failure().errorText) || '?') + ') for ' + r.url()));
  const q = [lang === 'ru' ? 'lang=ru' : '', st.query].filter(Boolean).join('&');
  const out = {};
  try {
    await page.goto(url + (q ? '?' + q : '') + (st.hash || ''));
    await page.waitForSelector('header.kit-head [data-part]');
    await page.mouse.move(0, 0);
    const exp = expFor(lang, st);
    for (const name of PLAN[st.plan || st.name]) {
      if (!keep(name)) continue;
      if (APPLIES[name] && !APPLIES[name](w)) continue;
      if (name === 'matrix' && !exp.matrix) continue;  // this view holds no matrix (its list says so)
      try { out[name] = await V4.CHECKS[name](page, exp); } catch (e) { out[name] = [{ check: name, selector: '-', detail: 'did not run to the end: ' + e.message.split('\n')[0] }]; }
    }
  } catch (e) {
    const why = 'the page did not open: ' + e.message.split('\n')[0];
    errors.push(why);
    // A view that cannot open never passes, whatever checks were picked: each picked check fails with the reason too.
    for (const name of PLAN[st.plan || st.name]) if (keep(name) && !out[name]) out[name] = [{ check: name, selector: 'page', detail: why }];
    out.pageErrors = errors.map(m => ({ check: 'pageErrors', selector: 'page', detail: m }));
  }
  if (keep('pageErrors')) out.pageErrors = errors.map(m => ({ check: 'pageErrors', selector: 'page', detail: m }));
  await page.close();
  return out;
}

module.exports = { ROOT, BASE, KIT, serveRepo, newContext, MAIN, EDGES, height, sizes, TABS, STATES, LANGS, state, EXP, MATRIX, FOLD, HOLDS, expFor, ALL, PLAN, APPLIES, ORDER, runView };
