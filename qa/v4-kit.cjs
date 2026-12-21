// The v4 sweep (wave 6, slice 6.1, task 6.1-3): every shared assertion of guideline v4, section 8 (qa/lib/v4checks.cjs)
// on the model page (qa/fixtures/v4/kit.html), at every width of section 8, in every state, in English and Russian.
// The page is served from the repository under a made-up address, as in qa/shell.cjs; it holds invented data only.
// Prints one line per check (views passed, views failed) with the first findings under a failing one, then one total
// line; exits non-zero on any finding. pageErrors counts script errors, responses with status 400 or over and failed
// requests.
// Run from anywhere:  node qa/v4-kit.cjs            the full sweep (qa/run-all.sh runs this)
//                     node qa/v4-kit.cjs --fast     the 8 main widths only (or V4_FAST=1), for daily building
// Options: ONLY=name,name runs those checks only (an unknown name stops the run); V4_JOBS=n pages at once (default 4); V4_PAGE=path another page
// (relative to the repository, for a broken copy).
'use strict';
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const V4 = require('./lib/v4checks.cjs');

const ROOT = path.join(__dirname, '..');
const BASE = 'https://tools.test/delardi-board/';
const PAGE = BASE + (process.env.V4_PAGE || 'qa/fixtures/v4/kit.html');
const FAST = process.argv.includes('--fast') || process.env.V4_FAST === '1';
const JOBS = Math.max(1, Number(process.env.V4_JOBS) || 4);
const ONLY = (process.env.ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };

// Section 8: 360, 390, 768 × 1024, 810, 1024, 1080 × 810, 1280 and a short phone 360 × 568 (the main eight); 768 × 525
// and 768 × 526 for the pinning rule; both sides of each house and component breakpoint. Heights where section 8 gives
// none: the phone's 740 (390: 844, as in qa/shell.cjs), 1024 for tablet portrait widths, 800 from 900 px.
const MAIN = [[360, 740], [390, 844], [768, 1024], [810, 1080], [1024, 768], [1080, 810], [1280, 800], [360, 568]];
const EDGES = [599, 600, 719, 720, 721, 899, 900, 901, 999, 1000, 1023, 1099, 1100, 1101, 1499, 1500, 1799, 1800, 1849, 1850];
const height = (w) => (w <= 599 ? 740 : w <= 899 ? 1024 : 800);
const SIZES = FAST ? MAIN : MAIN.concat([[768, 525], [768, 526]], EDGES.map(w => [w, height(w)]));
const TABS = ['overview', 'lines', 'split', 'matrix', 'devices', 'latest'];
const STATES = [
  { name: 'default', query: '' },
  { name: 'menu', query: 'menu=1' },
  { name: 'phone-view', query: 'open=phone' },
  { name: 'detail', query: 'detail=1' }
].concat(TABS.map(t => ({ name: 'tab-' + t, query: '', hash: '#/' + t, tab: t, plan: 'tab' })));
const LANGS = ['en', 'ru'];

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
const expFor = (lang, state) => {
  const h = state.tab ? HOLDS[state.tab] : state.name === 'phone-view' ? HOLDS.record : HOLDS.overview;
  return Object.assign({}, EXP, {
    greyed: [lang === 'ru' ? 'Бета' : 'Beta'],
    folds: h.folds.map(k => FOLD[k]),
    matrix: h.matrix ? MATRIX : null,
    beside: h.beside ? [{ table: '#f-matrix', area: '#f-latest' }] : [],
    expect: { frames: h.frames, tables: h.tables },
    currentTab: '#/' + (state.tab || 'overview')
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
const ORDER = ['pageErrors'].concat(Object.keys(V4.CHECKS));
const UNKNOWN = ONLY.filter(n => !ORDER.includes(n));
if (UNKNOWN.length) { console.error('v4-kit: unknown check name(s) in ONLY: ' + UNKNOWN.join(', ') + '. Known: ' + ORDER.join(', ')); process.exit(1); }

async function main() {
  const t0 = Date.now();
  const browser = await chromium.launch();
  const stats = {};
  for (const c of ORDER) stats[c] = { views: 0, failed: 0, findings: [] };
  const jobs = [];
  for (const [w, h] of SIZES) for (const s of STATES) for (const lang of LANGS) jobs.push({ w, h, s, lang });

  const worker = async () => {
    const ctx = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'Asia/Tashkent', locale: 'en-GB' });
    await ctx.route('**/*', async (r) => {
      const u = r.request().url();
      if (u.startsWith('data:')) return r.continue();
      if (!u.startsWith(BASE)) return r.abort();
      const rel = decodeURIComponent(new URL(u).pathname.slice('/delardi-board/'.length));
      const f = path.join(ROOT, rel);
      if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
      return r.fulfill({ status: 404, contentType: 'text/html', body: '<!DOCTYPE html><title>gone</title>' });
    });
    for (;;) {
      const j = jobs.shift();
      if (!j) break;
      const view = j.w + 'x' + j.h + ' ' + j.s.name + ' ' + j.lang;
      const page = await ctx.newPage();
      await page.setViewportSize({ width: j.w, height: j.h });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('response', (r) => { if (r.status() >= 400) errors.push('response ' + r.status() + ' for ' + r.url()); });
      page.on('requestfailed', (r) => errors.push('request failed (' + ((r.failure() && r.failure().errorText) || '?') + ') for ' + r.url()));
      const q = [j.lang === 'ru' ? 'lang=ru' : '', j.s.query].filter(Boolean).join('&');
      await page.goto(PAGE + (q ? '?' + q : '') + (j.s.hash || ''));
      await page.waitForSelector('header.kit-head [data-part]');
      await page.mouse.move(0, 0);
      const record = (name, list) => {
        if (ONLY.length && !ONLY.includes(name)) return;
        const st = stats[name];
        st.views++;
        if (list.length) { st.failed++; list.forEach(x => st.findings.push(view + '  ' + x.selector + ': ' + x.detail)); }
      };
      const exp = expFor(j.lang, j.s);
      for (const name of PLAN[j.s.plan || j.s.name]) {
        if (ONLY.length && !ONLY.includes(name)) continue;
        if (APPLIES[name] && !APPLIES[name](j.w)) continue;
        if (name === 'matrix' && !exp.matrix) continue;  // this view holds no matrix (its list says so)
        let list;
        try { list = await V4.CHECKS[name](page, exp); } catch (e) { list = [{ check: name, selector: '-', detail: 'did not run to the end: ' + e.message.split('\n')[0] }]; }
        record(name, list);
      }
      record('pageErrors', errors.map(m => ({ check: 'pageErrors', selector: 'page', detail: m })));
      await page.close();
    }
    await ctx.close();
  };
  const total = jobs.length;
  await Promise.all(Array.from({ length: Math.min(JOBS, total) }, worker));
  await browser.close();

  let pass = 0, fail = 0;
  for (const name of ORDER) {
    const st = stats[name];
    if (!st.views) continue;
    pass += st.views - st.failed; fail += st.failed;
    console.log((st.failed ? 'FAIL ' : 'PASS ') + name + ': ' + (st.views - st.failed) + ' of ' + st.views + ' views clean' + (st.failed ? ', ' + st.findings.length + ' findings' : ''));
    st.findings.slice(0, 8).forEach(x => console.log('       ' + x));
    if (st.findings.length > 8) console.log('       … and ' + (st.findings.length - 8) + ' more');
  }
  console.log('v4-kit' + (FAST ? ' (fast)' : '') + ': ' + SIZES.length + ' sizes × ' + STATES.length + ' states × ' + LANGS.length + ' languages = ' + total + ' views in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); console.log('0 passed, 1 failed'); process.exit(1); });
