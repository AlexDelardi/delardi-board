// Opens the seven built tools and the home page for the v4 shell suite (qa/v4-shell.cjs), signed in, on their own
// invented mock data, in one state and language. The mocks are the tools' own (<tool>/src/qa/mock.js) and, for Home,
// the hub-api stand-in (qa/lib/hub-mock.cjs); nothing is copied here. Every opened page gets its own fresh mock, so
// pages can run side by side.
// - The clock is fixed, in the page and in the mock, so the findings do not change with the day the suite runs.
// - Nothing reaches the network: every request is answered here, and an address nobody expects is an error of the page.
// - A page that does not open, or a state that cannot be reached, throws: the caller counts it as failed.
// - The pages are opened with a mouse, not a touch screen, at every width: some pages enlarge controls for touch only,
//   and guideline v4 asks for 44 px everywhere, so this is the stricter reading.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), { createRequire } = require('module');
const { world, hub } = require('./hub-mock.cjs');

const ROOT = path.join(__dirname, '..', '..');
const SITE = 'https://tools.test/delardi-board/';
const FN = 'https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/';
const PHOTOS = [FN.replace('functions/v1/', 'storage/v1/object/public/'), 'https://zz-photos.invalid/'];   // the photo store, and the Inventory mock's own
const NOW = '2026-11-18T07:00:00Z';                     // a Wednesday, noon in Tashkent, before the season
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
const TYPES = { '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

// A fresh copy of a tool's mock, its Date standing at `now`.
const sources = {};
function loadMock(tool, now) {
  const file = path.join(ROOT, tool, 'src/qa/mock.js');
  const src = sources[tool] || (sources[tool] = new vm.Script('(function (exports, require, module, __filename, __dirname, Date) {' + fs.readFileSync(file, 'utf8') + '\n})', { filename: file }));
  const at = new Date(now).getTime();
  class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } }
  const m = { exports: {} };
  src.runInThisContext()(m.exports, createRequire(file), m, file, path.dirname(file), FixedDate);
  return m.exports;
}

// ---- how each tool starts: what the home page's sign-in leaves behind, and which service answers what ----
const session = (key, d, fields) => ({ [key]: JSON.stringify(Object.fromEntries(['token', 'name', 'expires_at'].concat(fields || []).map(k => [k, d[k]]))) });
const go = (hash) => ({ hash });
const click = (sel) => (page) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error('no ' + s + ' to click'); n.click(); }, sel);
const wait = (sel) => (page) => page.waitForSelector(sel);
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };

// the till: a sale of two pieces, walk-in, on to the payment, the review and a refused post
const scan = (code) => async (page) => {
  const n = await page.locator('#lines .line').count();
  await page.fill('#q', code);
  await page.press('#q', 'Enter');
  await page.waitForFunction((n) => document.querySelectorAll('#lines .line').length === n + 1, n);
};
const sale = steps(scan('2000000000031'), scan('2000000000048'), async (page) => { await page.selectOption('#seller', 'Zz Rep A.'); await page.click('#walk-in'); });
const pay = steps(sale, click('#to-pay'), wait('#screen-pay'), click('#add-cash'), wait('.pay-row input.amt'), async (page) => {
  await page.fill('.pay-row input.amt', '276 500 000');
  await page.dispatchEvent('.pay-row input.amt', 'change');
});
const review = steps(pay, async (page) => { await page.click('#to-review'); }, wait('#screen-review'));
const refused = steps(review, async (page, m) => { m.sellBehind('ZZ.00.30001'); await page.click('#post'); }, wait('#post-outcome.refused'));

// Each state: name; kind (page: a screen with the shell's own checks; panel: something open over the page, only what is
// inside `scope` is listed; menu; client; signedout; default page); how to reach it (hash, query, local: entries put in
// localStorage, pass: the mock's person, prep: a change to the mock first, act: steps on the page); tab: the kit tab that must be current.
const menu = (over) => Object.assign({ name: 'menu', kind: 'menu', scope: '#kit-menu', act: steps(click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) }, over || {});
const tabbed = (names, first) => names.map(n => ({ name: n, hash: '#/' + n, tab: '#/' + n }));

const TOOLS = {
  registry: { title: 'Cash Registry', step: 'V3', kitTabs: true, pass: 'demo',
    api: { 'sales-api': (m, b) => m.handle(b), 'crm-api': (m, b) => m.crmHandle(b) },
    seed: (m, pass) => ({ session: Object.assign(session('sales_session', m.signIn(pass), ['rights']), { sales_crm_session: JSON.stringify(m.crmSignIn(pass)) }) }),
    ready: () => typeof S !== 'undefined' && !S.locked && !!S.ref && !!document.querySelector('main [id^=screen-]') && !document.querySelector('main [aria-busy=true]'),
    states: [
      { name: 'sale', hash: '#/sale', tab: '#/sale', act: sale },
      { name: 'pay', hash: '#/sale', tab: '#/sale', act: pay },
      { name: 'review', hash: '#/sale', tab: '#/sale', act: review },
      { name: 'refused', hash: '#/sale', tab: '#/sale', act: refused },
      { name: 'receipt', hash: '#/receipt/30000000-0000-4000-8000-000000000003', tab: '#/sale', act: wait('#screen-receipt .receipt') },
      { name: 'tickets', hash: '#/tickets', tab: '#/tickets', act: wait('.tk-scroll tbody tr, .tk-row') },
      { name: 'ticket', hash: '#/ticket/30000000-0000-4000-8000-000000000004', tab: '#/tickets', act: wait('#screen-ticket h1, #screen-ticket .title') },
      { name: 'admin', hash: '#/admin', tab: '#/admin', act: wait('#screen-admin') },
      menu({ hash: '#/sale' })] },
  inventory: { title: 'Inventory', step: 'V2', kitTabs: true, tabCount: '\\s*\\(\\d+\\)$', pass: 'demo',
    api: { 'stock-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('stock_session', m.signIn(pass), ['rights']) }),
    ready: () => typeof S !== 'undefined' && !S.locked && !S.listBusy && S.reviewCount !== null && !!document.querySelector('main > *') && !document.querySelector('main [aria-busy=true]'),
    states: [
      { name: 'pieces', hash: '#/pieces', tab: '#/pieces', act: wait('#rows tr.prow') },
      { name: 'review', hash: '#/review', tab: '#/review', act: wait('#screen-review') },
      { name: 'colibri', hash: '#/colibri', tab: '#/colibri' },
      { name: 'import', hash: '#/import', tab: '#/import' },
      { name: 'piece', hash: '#/pieces', tab: null, act: steps(wait('#rows tr.prow'), click('#rows tr.prow'), wait('#piece-page')) },
      { name: 'piece-edit', hash: '#/pieces', tab: null, act: steps(wait('#rows tr.prow'), click('#rows tr.prow'), wait('#pc-editor-switch'), click('#pc-editor-switch'), wait('#pc-editor-band')) },
      { name: 'training', hash: '#/pieces', tab: '#/pieces', act: steps(wait('#rows tr.prow'), click('#train-toggle'), wait('#train-band'), wait('#rows tr.prow')) },
      menu({ hash: '#/pieces' })] },
  crm: { title: 'CRM', step: 'V4a', kitTabs: false, pass: 'demo', settleMs: 140,   // it sets its pinned heights 120 ms after a resize
    menuHere: ['./', './?view=cockpit', './?view=insights'],
    api: { 'crm-api': (m, b) => m.handle(b), 'crm-cockpit': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ local: { crm_session: JSON.stringify(m.signIn(pass)) } }),
    ready: () => typeof S !== 'undefined' && !S.locked && !!document.querySelector('main > *') && !document.querySelector('main [aria-busy=true]'),
    states: [
      { name: 'clients', act: wait('#list-host[aria-busy="false"] [data-id]') },
      { name: 'cockpit', query: 'view=cockpit', pass: 'rep', act: wait('#cockpit-host > *') },
      { name: 'insights', query: 'view=insights', act: wait('#ins-host > *') }]
      .concat(['overview', 'purchases', 'cleanup', 'history'].map(t => ({ name: 'client-' + t, act: steps(wait('#list-host[aria-busy="false"] [data-id]'),
        async (page, m) => { await page.evaluate((id) => { openCard(id); }, m.RICH_ID); await page.waitForSelector('#drawer[aria-busy="false"] .drawer-body[role=tabpanel]'); await page.click('#drawer .card-tab[data-tab=' + t + ']'); },
        wait('#drawer .card-tab[data-tab=' + t + '][aria-selected=true]')) })))
      .concat([menu({ act: steps(wait('#list-host[aria-busy="false"] [data-id]'), click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) })]) },
  catalogue: { title: 'Catalogue', step: 'V2', kitTabs: false, pass: '1234',
    menuHere: ['#/', '#/brands', '#/categories', '#/collections', '#/selection', '#/reports'],
    api: { 'catalogue-api': (m, b) => m.handle(b, []) },
    seed: (m, pass) => ({ local: { cat_session: JSON.stringify(m.signIn(pass)), cat_cart: JSON.stringify(m.MODELS.slice(0, 3).map(x => ({ m: x.model_id, v: null }))) } }),
    ready: () => typeof S !== 'undefined' && !S.locked && !!document.querySelector('main > *') && !document.querySelector('main [aria-busy=true]'),
    states: [
      { name: 'start', hash: '#/' },
      { name: 'brands', hash: '#/brands' },
      { name: 'categories', hash: '#/categories' },
      { name: 'collections', hash: '#/collections' },
      { name: 'list', hash: '#/list', act: wait('main a.card') },
      { name: 'model', hash: (m) => '#/model/' + encodeURIComponent(m.MODELS[0].model_id), act: wait('.mp-gallery, .mp-photo, .g-strip') },
      { name: 'selection', hash: '#/selection', act: wait('.sel-row .nm') },
      { name: 'reports', hash: '#/reports', prep: (m) => m.handle({ token: m.signIn('1234').token, action: 'report_create', model_id: m.MODELS[0].model_id, message: 'Zz the size is wrong' }, []), act: wait('.rep, .report, main li, main .row') },
      { name: 'filters', kind: 'panel', scope: '.sheet', hash: '#/list', act: steps(wait('main a.card'), async (page) => { await page.click('.listbar .btn:has-text("Filters"), .listbar .btn:has-text("Фильтры")'); }, wait('.sheet .grp .chip .cnt')) },
      { name: 'client-start', kind: 'client', hash: '#/', local: { cat_client: '1' } },
      { name: 'client-list', kind: 'client', hash: '#/list', local: { cat_client: '1' }, act: wait('main a.card') },
      { name: 'client-model', kind: 'client', hash: (m) => '#/model/' + encodeURIComponent(m.MODELS[0].model_id), local: { cat_client: '1' }, act: wait('.mp-gallery, .mp-photo, .g-strip') },
      menu({ hash: '#/' })] },
  tasks: { title: 'Tasks', step: 'V5', kitTabs: true, tabCount: '\\s*\\d+$', pass: 'demo',
    api: { 'tasks-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('tasks_session', m.signIn(pass)) }),
    ready: () => typeof S !== 'undefined' && !!S.doc && !!document.querySelector('main .screen') && !document.querySelector('main [aria-busy=true]'),
    states: tabbed(['my', 'team', 'done']).concat([
      { name: 'archive', hash: '#/archive', tab: '#/archive', prep: (m) => m.archive('Old finished floor task', 'Zz Tessa Boss') },
      { name: 'task', kind: 'panel', scope: '#task-panel, .panel, #task-form', hash: '#/team', act: steps(wait('.task-open'), click('.task-open'), wait('#task-form')) },
      menu({ hash: '#/my' })]) },
  performance: { title: 'Performance', step: 'V4b', kitTabs: true, pass: 'boss', now: '2031-10-20T08:00:00Z',   // the month its invented sales are in
    api: { 'perf-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('perf_session', m.signIn(pass)) }),
    ready: () => typeof S !== 'undefined' && !S.busy && !!document.querySelector('main .screen') && !document.querySelector('main [aria-busy=true]') && !document.querySelector('#month-loading'),
    states: tabbed(['month', 'year', 'brands', 'incentive', 'managers', 'my']).concat([
      { name: 'inputs', hash: '#/inputs', tab: '#/inputs', act: steps(wait('#in-month-prev'), click('#in-month-prev')) },   // the month that has a target split
      { name: 'my-seller', hash: '#/my', tab: '#/my', pass: 'ann' },
      { name: 'rules', hash: '#/rules', tab: '#/inputs' },
      menu({ hash: '#/month' })]) },
  access: { title: 'Access', step: 'V5', kitTabs: true, pass: 'demo', now: '2031-03-03T06:00:00Z',               // the days its invented sign-ins are in
    api: { 'access-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('access_session', m.signIn(pass)) }),
    ready: () => typeof S !== 'undefined' && !!S.doc && !!document.querySelector('main .screen') && !document.querySelector('main [aria-busy=true]'),
    states: tabbed(['people', 'rights', 'devices', 'notices', 'logins']).concat([
      { name: 'person', kind: 'panel', scope: '#person-panel', hash: '#/people', act: steps(wait('.person'), async (page) => { await page.locator('.person', { hasText: 'Zz Nina New' }).locator('button').first().click(); }, wait('#person-panel #panel-title')) },
      menu({ hash: '#/people' })]) },
  home: { title: 'Home', step: 'V5', kitTabs: false, home: true, pass: 'boss', menuHere: [],
    api: { 'hub-api': (m, b) => m.handle(b) },
    seed: (m, pass) => (pass ? { local: { delardi_session: m.signIn(pass) } } : {}),
    ready: () => !!document.querySelector('.kit-head') && (!!document.querySelector('#tools:not([hidden]) .tool') || !!document.querySelector('#signin:not([hidden])')),
    states: [
      { name: 'tiles', act: wait('#tools:not([hidden]) .tool') },
      { name: 'tiles-few-rights', pass: 'rep', act: wait('#tools:not([hidden]) .tool.off') },
      { name: 'signed-out', kind: 'signedout', pass: null, act: wait('#signin:not([hidden])') },
      menu({ act: steps(wait('#tools:not([hidden]) .tool'), click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) }),
      menu({ name: 'menu-few-rights', pass: 'rep', greyed: { en: ['Inventory', 'Performance'], ru: ['Склад', 'Показатели'] }, act: steps(wait('#tools:not([hidden]) .tool'), click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) })] }
};
for (const [id, t] of Object.entries(TOOLS)) { t.id = id; t.states.forEach(s => { s.kind = s.kind || 'page'; }); }
// The home page's stand-in, in the shape of a tool's mock.
function homeMock(now) {
  const w = world(), at = new Date(now).getTime();
  // the stand-in signs in on the real clock; the page's clock is fixed
  const move = (d) => (d && d.expires_at ? Object.assign({}, d, { expires_at: new Date(at + 8 * 3600e3).toISOString() }) : d);
  return { world: w, handle: (b) => { const [s, d] = hub(w, b); return [s, move(d)]; },
    signIn: (code) => { const d = move(hub(w, { action: 'unlock', passcode: code })[1]); return JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: d.tools }); } };
}

const pages = {};
function pageText(id) {
  if (pages[id]) return pages[id];
  const html = fs.readFileSync(path.join(ROOT, id === 'home' ? '' : id, 'index.html'), 'utf8');
  if (id === 'home') return (pages[id] = html);
  // the single sign-in (ui/hub.js) is off, as in the tools' own suites: the page starts from a session put in the tab
  const out = html.replace('<head>', '<head><script>window.__HUB_OFF = true;</script>');
  if (out === html) throw new Error(id + ': no <head> in the built page');
  return (pages[id] = out);
}

// Wait until the page has nothing on its way and has been drawn twice.
async function settle(page, tool) {
  await page.waitForFunction(tool.ready);
  if (tool.settleMs) await page.waitForTimeout(tool.settleMs);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// open(browser, { tool, state, lang, w, h, transform, init }) → { page, errors, mock, close }. transform(html) serves a
// changed copy of the page (the suite's own proof); init: a script put in before the page's. errors fills up with script
// errors, console errors, answers of 400 and over, failed requests and addresses outside the page and its services.
async function open(browser, { tool: id, state, lang, w, h, transform, init }) {
  const tool = TOOLS[id], st = typeof state === 'string' ? tool.states.find(s => s.name === state) : state;
  if (!st) throw new Error('no state ' + state + ' of ' + id);
  const now = tool.now || NOW, mock = tool.home ? homeMock(now) : loadMock(id, now);
  if (st.prep) st.prep(mock);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'Asia/Tashkent', locale: 'en-GB' });
  const close = () => ctx.close();
  const errors = [];
  try {
    const base = SITE + (tool.home ? '' : id + '/'), html = transform ? transform(pageText(id)) : pageText(id);
    await ctx.route('**/*', async (r) => {
      const q = r.request(), u = q.url();
      if (u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
      if (u.split(/[?#]/)[0] === base) return r.fulfill({ status: 200, contentType: 'text/html', body: html });
      if (u.startsWith(FN)) {
        const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, api = tool.api[u.slice(FN.length)];
        if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors, body: 'ok' });
        if (api) {
          const [status, data] = api(mock, JSON.parse(q.postData() || '{}'));
          // the refused post is the one answer of 409 that a state asks for
          if (status >= 400 && !(st.name === 'refused' && status === 409)) errors.push(u.slice(FN.length) + ' answers ' + status + ': ' + JSON.stringify(data));
          return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(data) });
        }
      }
      // the site's own pictures (brand marks, cards) from the repository; photos kept elsewhere are a made-up pixel
      const pic = path.join(ROOT, decodeURIComponent(new URL(u).pathname).replace('/delardi-board/', ''));
      if (u.startsWith(SITE) && TYPES[path.extname(pic)] && pic.startsWith(ROOT + path.sep) && fs.existsSync(pic)) return r.fulfill({ status: 200, contentType: TYPES[path.extname(pic)], body: fs.readFileSync(pic) });
      if (q.resourceType() === 'image' && PHOTOS.some(p => u.startsWith(p))) return r.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL });
      errors.push('asks for ' + u);
      return r.abort();
    });
    const pass = st.pass === undefined ? tool.pass : st.pass, seed = tool.seed(mock, pass);
    await ctx.addInitScript(([s, l]) => {
      try {
        if (sessionStorage.getItem('__v4seeded')) return;
        sessionStorage.setItem('__v4seeded', '1');
        for (const k in s) sessionStorage.setItem(k, s[k]);
        for (const k in l) localStorage.setItem(k, l[k]);
      } catch (e) { /* no storage */ }
    }, [seed.session || {}, Object.assign({ delardi_lang: lang }, seed.local, st.local)]);
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push('script error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.clock.setFixedTime(new Date(now));
    const hash = typeof st.hash === 'function' ? st.hash(mock) : st.hash || '';
    await page.goto(base + '?season=off' + (st.query ? '&' + st.query : '') + hash);
    await settle(page, tool);
    if (st.act) await st.act(page, mock);
    await settle(page, tool);
    const now2 = await page.evaluate(() => document.documentElement.lang);
    if (now2 !== lang) throw new Error('the page is in "' + now2 + '", asked for ' + lang);
    return { page, errors, mock, close, tool, state: st };
  } catch (e) {
    await close();
    e.message = e.message.split('\n')[0] + (errors.length ? ' (' + errors.slice(0, 3).join(' | ') + ')' : '');
    throw e;
  }
}
// The open page at another size.
async function resize(o, w, h) {
  await o.page.mouse.move(0, 0);
  await o.page.setViewportSize({ width: w, height: h });
  await o.page.evaluate(() => window.scrollTo(0, 0));
  await settle(o.page, o.tool);
}

module.exports = { TOOLS, open, resize, settle };
