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
// barView: the bar the state shows (section 5: staff, client view, signed out); undo: the kit's undo bar is shown.
const STATES = [
  { name: 'default', query: '' },
  { name: 'menu', query: 'menu=1' },
  { name: 'phone-view', query: 'open=phone' },
  { name: 'detail', query: 'detail=1' },
  { name: 'undo', query: 'undo=1', undo: true },
  { name: 'client', query: 'view=client', barView: 'client' },
  { name: 'signedout', query: 'view=signedout', barView: 'signedout' }
].concat(TABS.map(t => ({ name: 'tab-' + t, query: '', hash: '#/' + t, tab: t, plan: 'tab' })));
const LANGS = ['en', 'ru'];
const state = (name) => { const s = STATES.find(x => x.name === name); if (!s) throw new Error('unknown state ' + name); return s; };

// What the model page is expected to hold (the library's defaults are the kit's names), per state: each state names
// its own tables, fold points and matrix, and how many frames and tables at least are drawn, so a check whose target
// is gone fails instead of passing on nothing.
const EXP = {
  barView: 'staff',
  currency: { mode: 'menu' },
  bottomBar: { sel: '.v4-bottom', rows: 1, maxH: 80, upTo: 899 }
};
const MATRIX = { table: '#f-matrix .tbl.mx', denied: 'td.nr', key: '#mkey' };
const FOLD = {
  lines: { table: '.tbl.ln', frame: '#f-lines', limit: 640, total: true },  // total: it shows a total row (contrast)
  // share and personal target: the two short fields side by side (section 2, Folding table; G22)
  split: { table: '.tbl.sp', frame: '#f-split', limit: 800, selector: 'th[scope=row] select', action: 'td.act', editable: true,
    fields: ['td:nth-of-type(1) input.n', 'td:nth-of-type(2) input.n'] },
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
  lock: { folds: [], matrix: false, beside: false, frames: 1, tables: 0 },
  lines: { folds: ['lines'], matrix: false, beside: false, frames: 1, tables: 1 },
  split: { folds: ['split'], matrix: false, beside: false, frames: 1, tables: 1 },
  matrix: { folds: ['matrix'], matrix: true, beside: false, frames: 1, tables: 1 },
  devices: { folds: ['devices'], matrix: false, beside: false, frames: 1, tables: 1 },
  latest: { folds: ['latest'], matrix: false, beside: false, frames: 1, tables: 1 }
};
const expFor = (lang, st) => {
  const h = st.tab ? HOLDS[st.tab] : st.name === 'phone-view' ? HOLDS.record : st.barView === 'signedout' ? HOLDS.lock : HOLDS.overview;
  const staff = !st.barView || st.barView === 'staff';
  return Object.assign({}, EXP, {
    barView: st.barView || EXP.barView,
    // no menu in client view or signed out, so no Currency switch anywhere; the signed-out page has no bottom bar
    currency: staff ? EXP.currency : { mode: 'none' },
    bottomBar: st.barView === 'signedout' ? null : EXP.bottomBar,
    undoShown: !!st.undo,
    greyed: [lang === 'ru' ? 'Бета' : 'Beta'],
    folds: h.folds.map(k => FOLD[k]),
    totals: h.folds.filter(k => FOLD[k].total).map(k => FOLD[k].frame + ' ' + FOLD[k].table),
    matrix: h.matrix ? Object.assign({ deniedName: lang === 'ru' ? 'нет права' : 'no right' }, MATRIX) : null,
    beside: h.beside ? [{ table: '#f-matrix', area: '#f-latest' }] : [],
    expect: { frames: h.frames, tables: h.tables },
    currentTab: '#/' + (st.tab || 'overview'),
    fixture: h === HOLDS.overview ? FIXTURE : null
  });
};
const FIXTURE = { matrix: '#f-matrix .tbl.mx', denied: 'td.nr', latest: '#f-latest .tbl.le', lines: '#f-lines .tbl.ln', summary: '#f-summary .card .keynum' };

// Which checks run in which state. The scrolling checks (phoneTabs, pinning, bottomBar) run wherever the page scrolls
// under its pinned parts: the overview, the phone record, each tab (made long enough to scroll), the detail panel (the
// page scrolls under it) and the undo bar; not with the menu open. The client view and the signed-out page have no
// tabs and no menu.
const ALL = ['pageScroll', 'boxScroll', 'spill', 'mixedFrame', 'bar', 'tabs', 'currency', 'targets', 'textSize', 'contrast', 'matrix', 'rowHeight', 'folded'];
const SCROLL = ['phoneTabs', 'pinning', 'bottomBar'];
const NO_TABS = ALL.filter(c => c !== 'tabs');
const PLAN = {
  default: ['fixture'].concat(ALL, SCROLL, ['foldPoints', 'keyboard']),
  menu: ALL.concat(['menu', 'keyboard']),
  'phone-view': ALL.filter(c => c !== 'matrix').concat(SCROLL, ['foldPoints']),
  detail: ALL.concat(SCROLL),
  undo: ALL.concat(SCROLL),
  client: NO_TABS.concat(['bottomBar']),
  signedout: NO_TABS.filter(c => c !== 'matrix' && c !== 'folded' && c !== 'rowHeight').concat(['bottomBar']),
  tab: ALL.concat(SCROLL)
};
// Checks that apply only at some widths are not counted elsewhere.
const APPLIES = { phoneTabs: (w) => w <= 599, pinning: (w) => w >= 600 };
// The model page's own check (not a library check: it reads the kit's invented data), section 8 "Fixtures agree with
// each other" (VIS-18 F6). The page exposes its one event list (window.__v4fixture: tools, events with person, tool,
// date and time); the check reads what the page draws and finds: an event in a cell without the right; a matrix count,
// total or "Last entry" (the newest event with the right) that differs from the events; a Latest entries table that is
// not the newest events, newest first; a lines total or Summary figure that does not add up.
async function fixture(page, exp) {
  const fx = exp && exp.fixture;
  if (!fx) return [];
  const out = await page.evaluate((fx) => {
    const o = [], F = window.__v4fixture;
    if (!F || !Array.isArray(F.events) || !F.events.length) return [['window.__v4fixture', 'the page exposes no event list']];
    const txt = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
    const num = (x) => Number(String(x).replace(/[^0-9]/g, '') || NaN);
    const T = F.tools.length, dash = '\u2014';
    const newest = (list) => list.slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const mx = document.querySelector(fx.matrix);
    if (!mx) return [[fx.matrix, 'not found']];
    const denied = new Set();
    for (const r of mx.querySelectorAll(':scope > tbody > tr')) {
      const person = txt(r.cells[0]), cells = Array.from(r.cells);
      if (cells.length !== T + 3) { o.push([fx.matrix, person + ': ' + cells.length + ' cells; expected ' + (T + 3)]); continue; }
      const mine = F.events.filter(e => e.person === person);
      let sum = 0;
      F.tools.forEach((tool, i) => {
        const c = cells[2 + i], n = mine.filter(e => e.tool === tool).length;
        if (c.matches(fx.denied)) { if (n) o.push([fx.matrix, person + ' / ' + tool + ': ' + n + ' event(s) in a cell without the right']); denied.add(person + '|' + tool); return; }
        sum += n;
        const want = n ? String(n) : dash;
        if (txt(c) !== want) o.push([fx.matrix, person + ' / ' + tool + ': shows "' + txt(c) + '"; the events give ' + want]);
      });
      if (num(txt(cells[T + 2])) !== sum) o.push([fx.matrix, person + ': total "' + txt(cells[T + 2]) + '"; the events give ' + sum]);
      const top = newest(mine.filter(e => !denied.has(e.person + '|' + e.tool)))[0];
      const want = top ? top.date + ' · ' + top.tool : dash;
      if (txt(cells[1]) !== want) o.push([fx.matrix, person + ': last entry "' + txt(cells[1]) + '"; the newest event with the right is ' + want]);
    }
    const le = document.querySelector(fx.latest);
    if (!le) o.push([fx.latest, 'not found']);
    else {
      const rows = Array.from(le.querySelectorAll(':scope > tbody > tr'));
      const ok = newest(F.events.filter(e => !denied.has(e.person + '|' + e.tool)));
      if (!rows.length) o.push([fx.latest, 'no rows']);
      rows.forEach((r, i) => {
        const e = ok[i], got = Array.from(r.cells).map(txt).join(' | ');
        const want = e ? [e.date + ', ' + e.time, e.person, e.tool].join(' | ') : '(no event)';
        if (got !== want) o.push([fx.latest, 'row ' + (i + 1) + ' is "' + got + '"; the events give "' + want + '"']);
      });
    }
    const ln = document.querySelector(fx.lines);
    if (ln) {
      const rows = Array.from(ln.querySelectorAll(':scope > tbody > tr')), foot = ln.querySelector(':scope > tfoot > tr');
      const qty = rows.reduce((a, r) => a + num(txt(r.cells[3])), 0), amt = rows.reduce((a, r) => a + num(txt(r.cells[4])), 0);
      if (!foot) o.push([fx.lines, 'no total row']);
      else {
        if (num(txt(foot.cells[3])) !== qty) o.push([fx.lines, 'total quantity ' + txt(foot.cells[3]) + '; the lines add up to ' + qty]);
        if (num(txt(foot.cells[4])) !== amt) o.push([fx.lines, 'total amount ' + txt(foot.cells[4]) + '; the lines add up to ' + amt]);
      }
      const k = Array.from(document.querySelectorAll(fx.summary)).map(txt);
      if (num(k[0]) !== qty) o.push([fx.summary, 'Summary count ' + k[0] + '; the lines add up to ' + qty]);
      if (num(k[1]) !== amt) o.push([fx.summary, 'Summary amount ' + k[1] + '; the lines add up to ' + amt]);
    }
    return o;
  }, fx);
  return out.map(([selector, detail]) => ({ check: 'fixture', selector, detail }));
}
const SWEEP_CHECKS = { fixture };

// Every counted check: pageErrors (script errors, responses with status 400 or over, failed requests), the model
// page's fixture check and the library's.
const ORDER = ['pageErrors'].concat(Object.keys(SWEEP_CHECKS), Object.keys(V4.CHECKS));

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
      try { out[name] = await (V4.CHECKS[name] || SWEEP_CHECKS[name])(page, exp); } catch (e) { out[name] = [{ check: name, selector: '-', detail: 'did not run to the end: ' + e.message.split('\n')[0] }]; }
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

module.exports = { ROOT, BASE, KIT, serveRepo, newContext, MAIN, EDGES, height, sizes, TABS, STATES, LANGS, state, EXP, MATRIX, FOLD, HOLDS, FIXTURE, expFor, ALL, PLAN, APPLIES, ORDER, SWEEP_CHECKS, runView };
