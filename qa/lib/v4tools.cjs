// Opens the eight built tools and the home page for the v4 shell suite (qa/v4-shell.cjs), signed in, on their own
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
// the service fails at one call: what the page says then is what the state shows
const failing = (action) => (m) => { const h = m.handle; m.handle = (b, ...more) => (b.action === action ? [500, { error: 'Zz the service is resting.' }] : h.call(m, b, ...more)); };
const click = (sel) => (page) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error('no ' + s + ' to click'); n.click(); }, sel);
const wait = (sel) => (page) => page.waitForSelector(sel);
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };

// Each state: name; kind (page: a screen with the shell's own checks; panel: something open over the page, only what is
// inside `scope` is listed; menu; client; signedout; default page); how to reach it (hash, query, local: entries put in
// localStorage, pass: the mock's person, prep: a change to the mock first, act: steps on the page); tab: the kit tab that must be current
// (null: none may be); noRight: the tools this person may not open; frames, tables: at least this many `.frame` and `.tbl`
// are drawn once the tool is on v4 (a screen: one frame and no table unless said); few: opened at the main sizes and four
// more only (v4shell.cjs FEW), for a screen made of parts that another state takes through every size; from: only at this
// width and wider; here: what only this state draws, one selector or
// several, all of which must be drawn (with the scope, for a panel or the menu) before and after the checks at every size; set: the tool's own
// assertions this state shows (v4checks.cjs TOOL_SETS, 'set.assertion'), run once the tool is on v4, with the tool's setExp;
// waits: what is on its way is what the state shows, so it is not waited for;
// errors: at least so many error panels are drawn (v4checks.cjs, errorPanel);
// refuses, errs: the service answers 409, or 500, on purpose (any other answer of 400 and over is an error of the page).
const menu = (over) => Object.assign({ name: 'menu', kind: 'menu', scope: '#kit-menu', act: steps(click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) }, over || {});
// Home: what the seller of its stand-in may not open, both of Home's assertions, invented news, the passcode typed and sent, and what a state's tiles must be.
const HOME_NO = ['inventory', 'performance', 'access'], HOME_SET = ['home.tiles', 'home.accessBadge'];
const HOME_NEWS = [{ id: 1, published_at: '2026-11-16T07:00:00Z', title: { en: 'Zz a new page', ru: 'Зз новая страница' }, body: { en: 'Zz the first line.\nZz the second line.', ru: 'Зз первая строка.\nЗз вторая строка.' } }];
const signIn = (code) => async (page) => { await page.waitForSelector('#signin:not([hidden])'); await page.fill('#pass', code); await page.click('#signin button[type=submit]'); };
const homeExp = (st, m) => { const no = st.noRight || [];
  return { tools: require('../../ui/registry.json').map(r => ({ id: r.id, name: r.short, href: r.id + '/', open: !no.includes(r.id) })), planned: 1, unread: m.world.unread, mayAccess: !no.includes('access'),
    words: { no: { en: 'No access', ru: 'Нет доступа' }, soon: { en: 'Coming soon', ru: 'Скоро' } } }; };
// A state of inventory/src/qa/states.js by its name, with what this suite adds to it.
const INVENTORY = require(path.join(ROOT, 'inventory/src/qa/states.js'));
const inv = (name, more) => { const s = INVENTORY.find(x => x.name === name); if (!s) throw new Error('inventory/src/qa/states.js has no state ' + name); return Object.assign({ few: true }, s, more); };
// A state of crm/src/qa/states.js by its name; the rest of them are only for its pictures (crm/src/qa/shots.js) and its own suite.
const CRM = require(path.join(ROOT, 'crm/src/qa/states.js'));
// A client's page has a row of tabs of its own in place of the tool's (section 5's one exception; v4checks.cjs, ownTabs), and its
// two assertions: the Overview's columns, the bar at a phone's foot.
const onClient = (tab) => ({ ownTabs: { hasTabs: false, ownTabs: tab, tabsRow: '#drawer .card-tabs', tab: '#drawer .card-tabs .card-tab', main: '#card-panel', barNext: '#card-back' } });
const crm = (name, more) => { const s = CRM.state(name); return Object.assign({ few: true }, s, s.cardTab ? onClient(s.cardTab) : {}, more); };
// a form on a client's page: in the page from 721 px, a panel from the bottom of a phone. What is around it has its own states
const crmForm = (name, more) => crm(name, Object.assign({ kind: 'panel', scope: '#drawer form.editor', ownTabs: undefined }, more));
const CRM_SETS = { crm: { grid: '#card-panel .ov', col: ':scope > .ov-col', foot: '#drawer .drawer-foot', body: '#card-panel' } };
// Performance's states (performance/src/qa/states.js) by their names, on its fuller data: the frames and tables each draws at every size, the
// same on a phone as on a wide screen. All of them must be named below: one that is not would never be looked at.
const PERF = require(path.join(ROOT, 'performance/src/qa/states.js')), perfNamed = new Set();
const perf = (frames, tables, names, more) => names.split(' ').map(n => { perfNamed.add(n); return Object.assign({ few: true }, PERF.state(n), { frames, tables }, more); });
const CHARTS = { set: ['performance.chartTableParity'] };
// Tasks' states (tasks/src/qa/states.js) by their names. What is open over or beside the lists is a panel there (only what is in it is
// looked at); `beside` looks at the whole page with a task open beside its list, from 901 px. All of them must be named below, too.
const TASKS = require(path.join(ROOT, 'tasks/src/qa/states.js')), tasksNamed = new Set();
const tasks = (names, more) => names.split(' ').map(n => { tasksNamed.add(n); return Object.assign({ few: true }, TASKS.state(n), more); });
const beside = (name, of, hash, more) => tasks(of, Object.assign({ name, kind: 'page', scope: undefined, tab: hash, hash, from: 901, frames: 3, set: OPEN_TASK }, more));
const OPEN_TASK = ['tasks.panelWidths'], READ_TASK = OPEN_TASK.concat('tasks.factsColumns');
// Access's states by their names: People (access/src/qa/states.js), Rights (states_rights.js), Devices, Notices and Logins
// (states_more.js). `mine` there: this browser is one of the remembered ones, known by its marker. All of them must be named below, too.
const ACCESS = ['states.js', 'states_rights.js', 'states_more.js'].flatMap(f => { const m = require(path.join(ROOT, 'access/src/qa', f)); return m.STATES || m; }), accessNamed = new Set();
const MINE = { delardi_device: require(path.join(ROOT, 'access/src/qa/mock.js')).MARKER };
const acc = (names, more) => names.split(' ').map(n => { accessNamed.add(n); const s = ACCESS.find(x => x.name === n); if (!s) throw new Error('access/src/qa has no state ' + n); return Object.assign({ few: true }, s, s.mine ? { local: MINE } : {}, more); });
const ASK = { kind: 'panel', scope: '.kit-confirm' };
const PICKER = { set: ['accessPeople.picker'] }, DEVICES = { tables: 1, set: ['accessDevices.folds'] }, UNREAD = { set: ['accessNotices.unreadRow'] };
const LOGINS = { frames: 2, tables: 2, set: ['accessLogins.folds', 'accessLogins.beside'] };
// What Access's own assertions look at (accessPeople to accessLogins in V4.TOOL_SETS): Devices and Logins each have folds of their own.
const LOGIN_FRAME = ['.logins-two > .frame:first-child', '.logins-two > .frame:last-child'];
const accessExp = (st) => ({ access: { picker: '.who-pick #who', list: '.who-frame', detail: '#one > .frame',
  folds: st.hash === '#/devices' ? [{ id: 'devices', table: '#devices', frame: '#screen-devices > .frame' }] : [{ id: 'matrix', table: '#usage', frame: LOGIN_FRAME[0] }, { id: 'latest', table: '#recent', frame: LOGIN_FRAME[1] }],
  matrixFrame: LOGIN_FRAME[0], matrixTable: '#usage', latest: LOGIN_FRAME[1],
  rename: { table: '#devices', field: '.dev-input', save: '.dev-save', cancel: '.dev-cancel', name: '.dev-name', edit: '.dev-edit' },
  notices: { list: '#notices', unread: '.is-unread', tag: '.tag', word: { en: 'Unread', ru: 'Не прочитано' } },
  matrix: { table: '#usage', denied: 'td.nr', key: '.tbl-key', deniedName: { en: 'No right', ru: 'Нет права' } } } });
// The till's states (registry/src/qa/states.js): these by their names, or all that no earlier call took.
const TILL = require(path.join(ROOT, 'registry/src/qa/states.js')).slice();
const till = (names) => (names || TILL.map(s => s.name)).map((n) => { const i = TILL.findIndex(s => s.name === n); if (i < 0) throw new Error('registry/src/qa/states.js has no state ' + n); return Object.assign({}, TILL.splice(i, 1)[0], tillSet(n)); });
// What the till's own assertions look at in a state (cashRegistry in V4.TOOL_SETS): the main action; what the panel over the review is about.
const TILL_MAIN = { pay: '#to-review', 'pay-card': '#to-review', 'pay-empty': '#to-review', review: '#post', 'review-long': '#post', refused: '#back, #back-foot', 'refused-price': '#back, #back-foot', 'refused-other': '#post',
  unknown: '#oc-check', 'unknown-train': '#oc-check', 'unknown-checked': '#oc-check', 'unknown-found': '#oc-match', receipt: '#new-sale', 'receipt-posted': '#new-sale', 'receipt-training': '#new-sale' };
const TILL_REFUSED = { refused: 'stock', 'refused-price': 'price', 'refused-other': 'other', unknown: 'unknown', 'unknown-train': 'unknown', 'unknown-checked': 'unknown', 'unknown-found': 'unknown' };
const onSale = (n) => n === 'sale' || n.startsWith('sale-') || n === 'case-open';
// The search's open list lies over the bar, as it should, so the frames and the bar are not measured under it.
function tillSet(n) {
  const main = onSale(n) ? '#to-pay' : TILL_MAIN[n], set = [onSale(n) && n !== 'sale-search' && 'saleColumns', main && 'mainAction', TILL_REFUSED[n] && 'refusedPanel'].filter(Boolean);
  return set.length ? { set: set.map(a => 'cashRegistry.' + a), till: { main, refused: TILL_REFUSED[n], inSight: onSale(n) || ['stock', 'price'].includes(TILL_REFUSED[n]) } } : {};
}
// Colibri with more lines than one page holds (100)
const manyDiffs = (m) => { for (let k = m.diffs.length; k < 130; k++) { const p = m.pieces[k % 30], price = k % 4 > 0;
  m.diffs.push({ diff_id: 1000 + k, piece_id: p.piece_id, brand: p.brand, serial: 'ZZ-' + String(k).padStart(5, '0'), article: 'ZZ' + k, field: price ? 'price' : 'size', ours: price ? '1000000' : '52', colibri: price ? '2000000' : '53', raised_at: '2026-11-10T10:00:00Z', status: 'open' }); } };
// the Catalogue: the page of a design picked from the mock, and a selection of the first three
const design = (pred, colour) => (m) => { const x = m.MODELS.find(pred); if (!x) throw new Error('the mock has no such design'); return '#/model/' + encodeURIComponent(x.model_id) + (colour ? '?v=' + encodeURIComponent(x.model_id + '-' + colour) : ''); };
const onDesign = (name, pred, more) => Object.assign({ name, few: true, here: 'main .mp-top .mp-info', hash: design(pred), act: wait('.mp-gallery, .mp-photo, .g-strip') }, more);
const tabbed = (screens) => Object.entries(screens).map(([n, here]) => ({ name: n, here, hash: '#/' + n, tab: '#/' + n }));
// Labels' states (labels/src/qa/states.js), all of them, as they are. The list is one frame with one table at every width (a piece is a
// row from 1200 px and a block of lines below). The list, the list of all pieces, the menu and the preview of the tags go through every
// size. What opens over the list, the preview of the tags and the question after a print, is a panel there: only what is in it is looked at.
const LABELS = require(path.join(ROOT, 'labels/src/qa/states.js'));
const LABELS_FULL = ['list', 'list-all', 'menu', 'preview-58'];
const labels = () => LABELS.map((s) => Object.assign({ few: !LABELS_FULL.includes(s.name) }, s, s.kind === 'page' ? { tables: 1 } : {}, s.name === 'list-error' ? { errors: 1 } : {}));

const accPerson = (n, sel) => async (page) => { await page.waitForSelector('#who-list'); await page.evaluate((n) => { location.hash = location.hash.split('/').slice(0, 2).join('/') + '/' + allPeople().find((p) => p.name === n).person_id; }, n); await page.waitForSelector(sel); };
const TOOLS = {
  registry: { title: 'Cash Registry', step: 'V3', kitTabs: true, pass: 'demo',
    api: { 'sales-api': (m, b) => m.handle(b), 'crm-api': (m, b) => m.crmHandle(b) },
    seed: (m, pass) => ({ session: Object.assign(session('sales_session', m.signIn(pass), ['rights']), { sales_crm_session: JSON.stringify(m.crmSignIn(pass)) }) }),
    ready: () => typeof S !== 'undefined' && !S.locked && !!S.ref && !!document.querySelector('main [id^=screen-]') && !document.querySelector('main [aria-busy=true]'),
    setExp: (st) => ({ cashRegistry: st.till }),
    states: [
      ...till(['sale', 'pay', 'review', 'refused']),
      Object.assign({ name: 'receipt', here: '#screen-receipt .receipt', hash: '#/receipt/30000000-0000-4000-8000-000000000003', tab: '#/sale', act: wait('#screen-receipt .receipt') }, tillSet('receipt')),
      { name: 'tickets', here: '#tk-list .tk-row', tables: 1, hash: '#/tickets', tab: '#/tickets', act: wait('#tk-list .tk-row') },
      { name: 'ticket', here: '#screen-ticket .tl-row', hash: '#/ticket/30000000-0000-4000-8000-000000000004', tab: '#/tickets', act: wait('#screen-ticket h1, #screen-ticket .title') },
      { name: 'admin', here: '#screen-admin > *', hash: '#/admin', tab: '#/admin', act: wait('#screen-admin') },
      ...till(),
      menu({ here: '#screen-sale #q', hash: '#/sale' })] },
  inventory: { title: 'Inventory', step: 'V2', kitTabs: true, tabCount: '\\s*\\d+$', pass: 'demo',
    api: { 'stock-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('stock_session', m.signIn(pass), ['rights']) }),
    ready: () => typeof S !== 'undefined' && !S.locked && !S.listBusy && S.reviewCount !== null && !!document.querySelector('main > *') && !document.querySelector('main [aria-busy=true]'),
    setExp: () => ({ inventory: { table: '.tbl.pieces', row: 'tr.prow', name: '.c-piece .item', meta: '.meta.at-rows', state: '.c-state', price: '.c-price' } }),
    states: [
      { name: 'pieces', here: '#rows tr.prow', set: ['inventory.phoneRowGroups'], frames: 0, tables: 1, hash: '#/pieces', tab: '#/pieces', act: wait('#rows tr.prow') },
      { name: 'review', here: '#rv-rows tr', frames: 0, tables: 1, hash: '#/review', tab: '#/review', act: wait('#screen-review') },
      { name: 'colibri', here: '#df-rows tr', frames: 0, tables: 1, hash: '#/colibri', tab: '#/colibri' },
      { name: 'import', here: '#screen-import #imp-guide', hash: '#/import', tab: '#/import' },
      { name: 'piece', here: '#piece-page .pc-body', hash: '#/pieces', tab: null, act: steps(wait('#rows tr.prow'), click('#rows tr.prow'), wait('#piece-page')) },
      { name: 'piece-edit', here: ['#piece-page .pc-body', '#pc-editor-band'], hash: '#/pieces', tab: null, act: steps(wait('#rows tr.prow'), click('#rows tr.prow'), wait('#pc-editor-switch'), click('#pc-editor-switch'), wait('#pc-editor-band')) },
      { name: 'training', here: ['#train-band', '#rows tr.prow'], frames: 0, tables: 1, hash: '#/pieces', tab: '#/pieces', act: steps(wait('#rows tr.prow'), click('#train-toggle'), wait('#train-band'), wait('#rows tr.prow')) },
      // the pieces list with something open over it
      inv('pieces-more', { kind: 'panel', scope: '#filters-panel' }),
      inv('pieces-totals', { kind: 'panel', scope: '.kit-dlg', tables: 1 }),
      inv('pieces-checklist', { kind: 'panel', scope: '#facet-pop', from: 721 }),   // to 720 px there are no column heads: State is in More filters
      inv('review-answer', { frames: 0, tables: 1 }),
      inv('review-same', { frames: 0, tables: 1 }),
      inv('review-same-only', { frames: 0 }),
      { name: 'colibri-page-2', few: true, here: ['#df-rows tr', '#df-pager'], frames: 0, tables: 1, hash: '#/colibri', tab: '#/colibri', prep: manyDiffs,
        act: steps(wait('#df-pager'), click('#df-next'), (page) => page.waitForFunction(() => !S.df.busy && /2/.test((document.querySelector('#df-pager .pg-n') || {}).textContent || ''))) },
      { name: 'colibri-error', few: true, here: '#df-host .err-panel', frames: 0, errors: 1, errs: true, hash: '#/colibri', tab: '#/colibri', prep: failing('diffs'), act: wait('#df-host .err-panel') },
      inv('piece-reserve'), inv('piece-arrive'), inv('piece-edit-typed'), inv('piece-no-serial'), inv('piece-sold'), inv('piece-colibri'), inv('piece-origin'),
      { name: 'import-guide', few: true, here: '#imp-guide[open] #imp-guide-cols', tables: 1, hash: '#/import', tab: '#/import', act: steps(wait('#imp-guide'), click('#imp-guide > summary'), wait('#imp-guide[open] #imp-guide-cols')) },
      inv('import-new', { tables: 1 }), inv('import-errors', { tables: 1 }), inv('import-refused'), inv('import-waiting', { tables: 1 }),
      inv('training-piece'),
      menu({ here: '#rows tr.prow', hash: '#/pieces' })] },
  crm: { title: 'CRM', step: 'V4a', kitTabs: true, pass: 'demo', settleMs: 140,   // it sets its pinned heights 120 ms after a resize
    api: { 'crm-api': (m, b) => m.handle(b), 'crm-cockpit': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ local: { crm_session: JSON.stringify(m.signIn(pass)) } }),
    ready: () => typeof S !== 'undefined' && !S.locked && !!document.querySelector('main > *') && !document.querySelector('main [aria-busy=true]'),
    setExp: () => CRM_SETS,
    states: [
      { name: 'clients', here: '#list-host [data-id]', tables: 1, tab: './', act: wait('#list-host[aria-busy="false"] [data-id]') },
      { name: 'cockpit', here: '#cockpit-host .ck-card', query: 'view=cockpit', tab: './?view=cockpit', pass: 'rep', act: wait('#cockpit-host > *') },
      { name: 'insights', here: '#ins-host .icard', query: 'view=insights', tab: './?view=insights', act: wait('#ins-host > *') }]
      // a client's page has its own row of tabs (the guideline's one exception): no tab of the CRM is marked there
      .concat(['overview', 'purchases', 'cleanup', 'history'].map(t => ({ name: 'client-' + t, tab: null, ...onClient(t), set: t === 'overview' ? ['crm.columns', 'crm.bottomBar'] : ['crm.bottomBar'],
        here: ['#drawer .card-tab[data-tab=' + t + '][aria-selected=true]', '#card-panel .frame'], act: steps(wait('#list-host[aria-busy="false"] [data-id]'),
          async (page, m) => { await page.evaluate((id) => { openCard(id); }, m.RICH_ID); await page.waitForSelector('#drawer[aria-busy="false"] .drawer-body[role=tabpanel]'); await page.click('#drawer .card-tab[data-tab=' + t + ']'); },
          wait('#drawer .card-tab[data-tab=' + t + '][aria-selected=true]')) })))
      // the list: with everything a row may hold (two languages, eleven figures), on several pages, with something open over it or on it
      .concat(['list-full', 'list-paged', 'list-pills', 'list-drill', 'list-shortcut', 'list-hidden-amounts', 'list-toast', 'list-offline', 'list-viewer', 'list-rep'].map(n => crm(n, { tables: 1 })))
      .concat([crm('list-empty'), crm('list-filters-open'), crm('list-facet', { kind: 'panel', scope: '#facet-pop' }), crm('list-recent', { kind: 'panel', scope: '.recent-drop' }),
        crm('add'), crm('add-errors'), crm('add-duplicate'), crm('export'),
        crm('cockpit-rep'), crm('cockpit-manager'), crm('cockpit-pick'), crm('cockpit-none'), crm('cockpit-empty'), crm('insights-full'), crm('insights-numbers'),
        crm('list-error', { errors: 1 }), crm('cockpit-error', { frames: 0, errors: 1 }), crm('insights-error', { frames: 0, errors: 1 })])
      // a client's page: what its tabs hold, what the client may be, its forms
      .concat(['client-long-names', 'client-bare', 'client-dnc', 'client-viewer', 'client-set-aside', 'client-deleted', 'client-merged'].map(n => crm(n, CRM.state(n).cardTab === 'overview' ? { set: ['crm.columns'] } : {})))
      .concat(['client-full-record', 'client-long-names-details', 'client-viewer-details', 'client-details-bare', 'client-suggested-chat', 'client-purchases-category', 'client-purchases-none', 'client-history-none'].map(n => crm(n)))
      .concat(['client-merge', 'client-log-contact', 'client-log-error', 'client-owner', 'client-contact-prefs', 'client-note', 'client-sizes', 'client-prefs', 'client-about', 'client-date', 'client-edit-name', 'client-edit-phone',
        'client-park', 'client-delete', 'client-lookup'].map(n => crmForm(n)))
      .concat([menu({ here: '#list-host [data-id]', tab: './', act: steps(wait('#list-host[aria-busy="false"] [data-id]'), click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) })]) },
  catalogue: { title: 'Catalogue', step: 'V2', kitTabs: false, pass: '1234',
    menuHere: ['#/', '#/brands', '#/categories', '#/collections', '#/list?avail=order', '#/reports'],   // the selection stands under "With a client", with its count
    api: { 'catalogue-api': (m, b) => m.handle(b, []), 'assistant-api': (m, b) => m.handleAsk(b) },
    seed: (m, pass) => ({ local: { cat_session: JSON.stringify(m.signIn(pass)), cat_cart: JSON.stringify(m.MODELS.slice(0, 3).map(x => ({ m: x.model_id, v: null }))) } }),
    ready: () => typeof S !== 'undefined' && !S.locked && !!document.querySelector('main > *') && !document.querySelector('main [aria-busy=true]'),
    setExp: (st, m) => ({ catalogue: { grid: '.cards', item: '.cards .card', row: '.listbar', search: '#q-list', filters: '#scope-filters', picked: '.scope-sel', client: 'main .client-on',
      view: st.kind === 'client' ? 'client' : 'staff', selected: 3, secrets: Array.from(new Set(m.MODELS.flatMap(x => [x.brand, x.article].concat(x.brand_raw || [])))).filter(Boolean) } }),
    states: [
      { name: 'start', here: 'main .cards a.card', frames: 0, hash: '#/' },
      { name: 'brands', here: 'main a.tile:not(.cat)', frames: 0, hash: '#/brands' },
      { name: 'categories', here: 'main a.tile.cat', frames: 0, hash: '#/categories' },
      { name: 'kinds', few: true, here: 'main a.tile.cat', frames: 0, hash: '#/cat/jewellery' },
      { name: 'collections', here: ['main .chiprow a.chip', 'main a.tile'], frames: 0, hash: '#/collections' },
      { name: 'list', here: ['main .listbar', 'main a.card'], set: ['catalogue.columns', 'catalogue.scopeRow'], frames: 0, hash: '#/list', act: wait('main a.card') },
      { name: 'model', here: 'main .mp-top .mp-info', hash: (m) => '#/model/' + encodeURIComponent(m.MODELS[0].model_id), act: wait('.mp-gallery, .mp-photo, .g-strip') },
      onDesign('model-photos', x => !!x.image_key, { here: ['main .mp-top .mp-info', '.mp-gallery .g-thumbs .g-thumb'] }),
      onDesign('model-order', x => x.to_order && !x.in_stock && !(x.qty_transit > 0)),
      onDesign('model-transit', x => !x.in_stock && x.qty_transit > 0),
      onDesign('model-out', x => !x.in_stock && !(x.qty_transit > 0) && !x.to_order),
      { name: 'model-error', few: true, here: 'main .err-panel', frames: 0, errors: 1, errs: true, hash: design(() => true), prep: failing('model'), act: wait('main .err-panel') },
      onDesign('model-held', x => x.model_id === 'HD0002', { prep: (m) => m.setHeld('new') }),
      { name: 'selection', here: 'main .sel-row .nm', hash: '#/selection', act: wait('.sel-row .nm') },
      { name: 'reports', here: 'main .rep', hash: '#/reports', prep: (m) => m.handle({ token: m.signIn('1234').token, action: 'report_create', model_id: m.MODELS[0].model_id, message: 'Zz the size is wrong' }, []), act: wait('.rep, .report, main li, main .row') },
      { name: 'filters', here: ['main a.card', '.sheet .grp .chip .cnt'], kind: 'panel', scope: '.sheet', hash: '#/list', act: steps(wait('main a.card'), async (page) => { await page.click('.listbar .btn:has-text("Filters"), .listbar .btn:has-text("Фильтры")'); }, wait('.sheet .grp .chip .cnt')) },
      { name: 'sheet', few: true, here: ['main .sel-row .nm', '.sel-sheet #sheet-go:not([disabled])'], kind: 'panel', scope: '.sel-sheet', hash: '#/selection',
        act: steps(wait('.sel-row .nm'), wait('.sel-actions .btn.primary:not([disabled])'), click('.sel-actions .btn.primary'), wait('.sel-sheet #sheet-go:not([disabled])')) },
      { name: 'report', few: true, here: ['main .mp-top .mp-info', '.report #rep-msg'], kind: 'panel', scope: '.report', hash: design(() => true), act: steps(wait('#report-btn'), click('#report-btn'), wait('.report #rep-msg')) },
      // the assistant: its panel before the first question, and with an answer that has all its parts
      { name: 'ask', few: true, here: ['main .listbar #ask-btn', '.ask .ask-ex'], kind: 'panel', scope: '.ask', hash: '#/list', prep: (m) => m.setAsk(true), act: steps(wait('#ask-btn'), wait('main a.card'), click('#ask-btn'), wait('.ask .ask-ex')) },
      { name: 'ask-answer', few: true, here: ['main .mp-actions #ask-btn', '.ask .ask-card', '.ask .ask-more', '.ask .ask-client', '.ask .ask-wrong'], kind: 'panel', scope: '.ask', hash: design(() => true),
        prep: (m) => { m.setAsk(true); m.nextAsk({ text: 'Zz two designs.', cards: m.MODELS.slice(0, 2).map(x => x.model_id), more: { filters: { types: ['ring'] }, total: 15 }, client_text: 'Zz a ring.' }); },
        act: steps(wait('#ask-btn'), click('#ask-btn'), wait('.ask .ask-ex'), click('.ask .ask-ex'), wait('.ask .ask-card'), click('.ask-foot button:last-child'), wait('.ask .ask-wrong')) },
      { name: 'client-start', here: ['.kit-head.kit-client', 'main .cards .card'], kind: 'client', hash: '#/', local: { cat_client: '1' } },
      { name: 'client-list', here: ['.kit-head.kit-client', 'main .card'], set: ['catalogue.columns', 'catalogue.scopeRow', 'catalogue.clientView'], kind: 'client', hash: '#/list', local: { cat_client: '1' }, act: wait('main .card') },
      { name: 'client-model', set: ['catalogue.clientView'], here: ['.kit-head.kit-client', 'main .mp-top .mp-info'], kind: 'client', hash: (m) => '#/model/' + encodeURIComponent(m.MODELS[0].model_id), local: { cat_client: '1' }, act: wait('.mp-gallery, .mp-photo, .g-strip') },
      { name: 'client-selection', set: ['catalogue.clientView'], few: true, here: ['.kit-head.kit-client', 'main .sel-row .nm'], kind: 'client', hash: '#/selection', local: { cat_client: '1' }, act: wait('.sel-row .nm') },
      { name: 'client-model-held', set: ['catalogue.clientView'], few: true, here: ['.kit-head.kit-client', 'main .mp-top .mp-info'], kind: 'client', prep: (m) => m.setHeld('new'), hash: design(x => x.model_id === 'HD0002'), local: { cat_client: '1' }, act: wait('.mp-gallery, .mp-photo, .g-strip') },
      { name: 'selection-empty', few: true, here: 'main .sel-empty', frames: 0, hash: '#/selection', local: { cat_cart: '[]' }, act: wait('.sel-empty') },
      menu({ here: 'main .cards a.card', hash: '#/' })] },
  tasks: { title: 'Tasks', step: 'V5', kitTabs: true, tabCount: '\\s*\\d+$', pass: 'demo',
    api: { 'tasks-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('tasks_session', m.signIn(pass)) }),
    setExp: () => ({ tasks: { panel: '#task-panel', list: '#list', facts: '#t-facts', fact: '.fact' } }),
    ready: () => typeof S !== 'undefined' && (!!S.doc || !!S.err) && !!document.querySelector('main .screen') && !document.querySelector('main [aria-busy=true]'),
    states: [
      ...tasks('my team done archive', { few: false }),
      ...tasks('my-full my-empty my-rep my-undo team-full team-back team-none team-undo team-waiting team-gone done-empty done-full done-reopened archive-empty'), ...tasks('error', { errors: 1 }),
      // a task beside its list, the whole page
      ...beside('my-beside', 'task-full', '#/my', { few: false }), ...beside('team-beside', 'team-task', '#/team', { few: false }), ...beside('undo-beside', 'task-undo', '#/my'), ...beside('edit-beside', 'task-edit-full', '#/my'),
      // the open task alone, read
      ...tasks('task', { few: false, set: READ_TASK, frames: 2 }),
      ...tasks('task-full task-nocrm task-sensitive task-back task-done task-undo task-step-failed task-history task-given task-archived team-task', { set: READ_TASK, frames: 2 }),
      // its form, a new one, what is said in it
      ...tasks('task-edit', { few: false, set: OPEN_TASK, frames: 2 }),
      ...tasks('task-edit-full task-edit-date task-edit-archived task-pending', { set: OPEN_TASK, frames: 2 }),
      ...tasks('task-new task-new-error task-new-nolist task-gone task-closed task-closed-typed', { set: OPEN_TASK, frames: 1 }),
      // a window over it
      ...tasks('ask-person ask-persons ask-clash ask-archive ask-leave'),
      ...tasks('menu', { few: false })] },
  performance: { title: 'Performance', step: 'V4b', kitTabs: true, pass: 'boss', now: '2031-10-20T08:00:00Z',   // the month its invented sales are in
    api: { 'perf-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('perf_session', m.signIn(pass)) }),
    ready: () => typeof S !== 'undefined' && !S.busy && !!document.querySelector('main .screen') && !document.querySelector('main [aria-busy=true]') && !document.querySelector('#month-loading'),
    setExp: (st) => ({ performance: { over: st.name === 'managers-past', folds: st.name === 'inputs' ? ['inputs'] : st.name.startsWith('managers') ? ['managers'] : [] } }),
    states: [
      ...perf(10, 7, 'month', { few: false, ...CHARTS }), ...perf(10, 7, 'month-usd month-neg', CHARTS), ...perf(10, 7, 'month-viewer'), ...perf(10, 5, 'month-empty'), ...perf(0, 0, 'month-error', { errors: 1 }),
      ...perf(0, 0, 'month-ticket month-unsaved'),       // a box over the page: only what is in it is looked at
      ...perf(6, 4, 'year', { few: false, ...CHARTS }), ...perf(6, 4, 'year-neg year-prev year-usd', CHARTS), ...perf(0, 0, 'year-error', { errors: 1 }),
      ...perf(6, 5, 'brands', { few: false, ...CHARTS }), ...perf(6, 5, 'brands-year brands-neg', CHARTS), ...perf(6, 4, 'brands-empty', CHARTS), ...perf(0, 0, 'brands-error', { errors: 1 }),
      ...perf(7, 7, 'incentive', { few: false }), ...perf(7, 7, 'incentive-usd incentive-viewer incentive-err'), ...perf(0, 0, 'incentive-none incentive-confirm'),
      ...perf(6, 8, 'inputs', { few: false, set: ['performance.folds'] }), ...perf(6, 8, 'inputs-viewer inputs-off inputs-err'), ...perf(5, 3, 'inputs-next'), ...perf(6, 7, 'inputs-undo'), ...perf(6, 5, 'inputs-legacy'), ...perf(0, 0, 'inputs-confirm'),
      ...perf(3, 1, 'managers', { few: false, set: ['performance.managersEstimate', 'performance.folds'] }), ...perf(2, 1, 'managers-past', { set: ['performance.managersEstimate', 'performance.folds'] }), ...perf(1, 0, 'managers-empty'), ...perf(6, 0, 'managers-edit'), ...perf(0, 0, 'managers-delete'),
      ...perf(2, 0, 'my-seller', { few: false }), ...perf(2, 0, 'my-as my-reached my-noelig'), ...perf(1, 0, 'my'),
      ...perf(4, 0, 'rules', { few: false }), ...perf(4, 0, 'rules-form'), ...perf(3, 0, 'rules-viewer'), ...perf(0, 0, 'rules-remove'),
      ...perf(10, 7, 'menu', { few: false }), ...perf(3, 1, 'menu-managers')] },
  // one screen: no tab row and no sections in the menu. Ready: the start and a list (or why it did not come) are there, nothing is on its way
  labels: { title: 'Labels', step: 'V5', kitTabs: false, pass: 'demo', menuHere: [],
    api: { 'labels-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('labels_session', m.signIn(pass)) }),
    ready: () => typeof S !== 'undefined' && !S.locked && !!S.start && (!!S.list || !!S.listErr) && !S.loading && !qTimer && !pvReading && !!document.querySelector('#pieces tbody') && !document.querySelector('main [aria-busy=true]'),
    states: labels() },
  access: { title: 'Access', step: 'V5', kitTabs: true, pass: 'demo', now: '2031-03-03T06:00:00Z',               // the days its invented sign-ins are in
    api: { 'access-api': (m, b) => m.handle(b) },
    seed: (m, pass) => ({ session: session('access_session', m.signIn(pass)) }),
    // waits: the state is one of waiting (`waits` below), so what is on its way is what it shows
    ready: (waits) => typeof S !== 'undefined' && !!S.doc && !!document.querySelector('main .screen') && (waits || !document.querySelector('main [aria-busy=true]')),
    setExp: accessExp,
    states: [
      // People: the list and one person
      ...acc('people', { few: false }), ...acc('person', { few: false, ...PICKER }),
      ...acc('people-full people-search-none', PICKER),
      ...acc('person-long person-long-name person-me person-off person-no-code person-test person-admin person-no-rights person-typed person-saving person-not-known person-switch-not-known person-refused person-clash', PICKER),
      ...acc('add add-error', PICKER),
      ...acc('code-shown', { kind: 'panel', scope: '#pass-box' }),      // a press on the bar or the menu hides it, as it should: only its box is looked at
      ...acc('add-done code-new code-own ask-code ask-off ask-on ask-leave'),
      // Rights: the frame over the list, one person's rights, the history under both
      ...acc('rights-lead', { few: false, ...PICKER }), ...acc('rights-nobody rights-own rights-off rights-rich rights-paper rights-unsure rights-who history-all history-one', PICKER),
      ...acc('rights-who-none', { ...PICKER, here: '#who-has-n, #people-none',       // said under the picker, or in the list where it stands
        act: async (page) => { await page.selectOption('#who-right', 'can_import_crm'); await page.waitForSelector('#who-has-n', { state: 'attached' }); } }),
      ...acc('rights-ask', ASK),
      // Devices
      ...acc('devices', { few: false, ...DEVICES }), ...acc('devices-many', DEVICES), ...acc('devices-saving', DEVICES),
      ...acc('devices-rename', { tables: 1, set: ['accessDevices.folds', 'accessDevices.rename'] }), ...acc('devices-forget', ASK), ...acc('devices-empty'), ...acc('devices-error', { frames: 0, errors: 1 }), ...acc('devices-loading', { waits: true }),
      // Notices
      ...acc('notices', { few: false, ...UNREAD }), ...acc('notices-many', UNREAD), ...acc('notices-kind notices-empty'), ...acc('notices-error', { frames: 0, errors: 1 }), ...acc('notices-loading', { waits: true }),
      // Logins
      ...acc('logins', { few: false, ...LOGINS }), ...acc('logins-many', { ...LOGINS, set: LOGINS.set.concat('accessLogins.denied') }), ...acc('logins-none', { frames: 2, tables: 1 }), ...acc('logins-error', { frames: 0, errors: 1 }), ...acc('logins-loading', { waits: true }),
      menu({ here: '#who-list', hash: '#/people' })] },
  home: { title: 'Home', step: 'V5', kitTabs: false, home: true, pass: 'boss', menuHere: [],
    api: { 'hub-api': (m, b) => m.handle(b) },
    seed: (m, pass) => (pass ? { local: { delardi_session: m.signIn(pass) } } : {}),
    ready: () => !!document.querySelector('.kit-head') && (!!document.querySelector('#tools:not([hidden]) .tool') || !!document.querySelector('#signin:not([hidden])')),
    setExp: (st, m) => ({ home: homeExp(st, m) }),
    states: [
      { name: 'tiles', here: ['#tools a.tool', '#tools .coming h2', '.tool .badge'], frames: 0, prep: (m) => { m.world.unread = 3; }, act: wait('#tools:not([hidden]) .tool .badge:not([hidden])'), set: HOME_SET },
      // the service counts for them too: the badge stays away
      { name: 'tiles-few-rights', here: ['#tools a.tool', '#tools .tool.off'], frames: 0, pass: 'rep', noRight: HOME_NO, prep: (m) => { m.world.unread = 4; }, act: wait('#tools:not([hidden]) .tool.off'), set: HOME_SET },
      { name: 'tiles-no-notices', here: '#tools a.tool', frames: 0, few: true, act: wait('#tools:not([hidden]) .tool'), set: ['home.accessBadge'] },
      { name: 'tiles-99-more', here: '.tool .badge', frames: 0, few: true, prep: (m) => { m.world.unread = 120; }, act: wait('#tools:not([hidden]) .tool .badge:not([hidden])'), set: ['home.accessBadge'] },
      // what is said over the tiles: the service failed (an error panel; the tiles stay), a tool that sent the person back (framed)
      { name: 'tiles-unanswered', here: ['#tools a.tool', '#notice-box #notice', '#notice-box #again'], frames: 0, errors: 1, errs: true, prep: (m) => { m.fails = 'me'; }, act: wait('#notice-box #again:not([hidden])'), set: ['home.tiles'] },
      { name: 'tiles-denied', here: ['#tools .tool.off', '#notice-box #notice', '#notice-box #notice-x'], few: true, pass: 'rep', noRight: HOME_NO, query: 'denied=performance', act: wait('#notice-box #notice-x:not([hidden])'), set: ['home.tiles'] },
      { name: 'tile-why', here: '#say .toast p', kind: 'panel', scope: '#say .toast', few: true, pass: 'rep', noRight: HOME_NO, act: steps(wait('#tools:not([hidden]) .tool.off'), click('.tool[data-tool="inventory"]'), wait('#say .toast p')) },
      { name: 'news', here: '.kit-dlg .kit-news-item', kind: 'panel', scope: '.kit-dlg', few: true, pass: null, prep: (m) => { m.world.news = HOME_NEWS; }, act: steps(signIn('boss'), wait('.kit-dlg .kit-news-item')) },
      { name: 'signed-out', here: '#signin #pass', kind: 'signedout', pass: null, act: wait('#signin:not([hidden])') },
      { name: 'signed-out-ended', here: ['#signin #pass', '#notice-box #notice'], kind: 'signedout', frames: 1, few: true, pass: null, query: 'why=idle', act: wait('#notice-box #notice:not([hidden])') },
      { name: 'signed-out-error', here: ['#signin #pass', '#signin-err'], kind: 'signedout', few: true, pass: null, errs: true, prep: (m) => { m.fails = 'unlock'; }, act: steps(signIn('boss'), wait('#signin-err:not([hidden])')) },
      menu({ here: '#tools a.tool', act: steps(wait('#tools:not([hidden]) .tool'), click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) }),
      menu({ name: 'menu-few-rights', here: '#tools .tool.off', pass: 'rep', noRight: HOME_NO, act: steps(wait('#tools:not([hidden]) .tool'), click('.kit-burger'), wait('#kit-menu .kit-shell-panel')) })] }
};
for (const [id, all, named] of [['performance', PERF, perfNamed], ['tasks', TASKS, tasksNamed], ['access', ACCESS, accessNamed]]) { const out = all.filter(s => !named.has(s.name)); if (out.length) throw new Error(id + '/src/qa has states nobody looks at: ' + out.map(s => s.name).join(', ')); }
for (const [id, t] of Object.entries(TOOLS)) { t.id = id; t.states.forEach(s => {
  s.kind = s.kind || 'page';
  s.here = [].concat(s.here || []);
  if (!s.here.length) throw new Error(id + ' ' + s.name + ': no `here`, so nothing would tell that the state is lost');
}); }
// The home page's stand-in, in the shape of a tool's mock. fails: the call the service answers with 500.
function homeMock(now) {
  const w = world(), at = new Date(now).getTime();
  // the stand-in signs in on the real clock; the page's clock is fixed
  const move = (d) => (d && d.expires_at ? Object.assign({}, d, { expires_at: new Date(at + 8 * 3600e3).toISOString() }) : d);
  return { world: w, fails: null, handle(b) { if (b.action === this.fails) return [500, { error: 'stand-in failure' }]; const [s, d] = hub(w, b); return [s, move(d)]; },
    signIn: (code) => { const d = move(hub(w, { action: 'unlock', passcode: code })[1]); return JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: d.tools }); } };
}

const pages = {};
const built = (id) => fs.readFileSync(path.join(ROOT, id === 'home' ? '' : id, 'index.html'), 'utf8');
function pageText(id) {
  if (pages[id]) return pages[id];
  const html = built(id);
  if (id === 'home') return (pages[id] = html);
  // the single sign-in (ui/hub.js) is off, as in the tools' own suites: the page starts from a session put in the tab
  const out = html.replace('<head>', '<head><script>window.__HUB_OFF = true;</script>');
  if (out === html) throw new Error(id + ': no <head> in the built page');
  return (pages[id] = out);
}

// Wait until the page has nothing on its way and has been drawn twice. waits: the state is what stands there meanwhile.
async function settle(page, tool, waits) {
  await page.waitForFunction(tool.ready, !!waits);
  if (tool.settleMs) await page.waitForTimeout(tool.settleMs);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// What an earlier visit left in the browser, put in before the page's own scripts, once per tab.
const plant = (ctx, session, local) => ctx.addInitScript(([s, l]) => {
  try {
    if (sessionStorage.getItem('__v4seeded')) return;
    sessionStorage.setItem('__v4seeded', '1');
    for (const k in s) sessionStorage.setItem(k, s[k]);
    for (const k in l) localStorage.setItem(k, l[k]);
  } catch (e) { /* no storage */ }
}, [session || {}, local || {}]);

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
          const body = JSON.parse(q.postData() || '{}'), [status, data] = api(mock, body);
          // Access's stand-in may hold an answer back (it does not come while the page is open) or lose it once, the change made
          if (id === 'access' && mock.delay[body.action]) return;
          if (id === 'access' && mock.lost[body.action] === 'drop') { delete mock.lost[body.action]; return r.abort('connectionreset'); }
          // a refused post is the one answer of 409 that a state asks for
          if (status >= 400 && !(st.refuses && status === 409) && !(st.errs && status === 500)) errors.push(u.slice(FN.length) + ' answers ' + status + ': ' + JSON.stringify(data));
          return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(data) });
        }
      }
      // the site's own pictures (brand marks, cards) from the repository; photos kept elsewhere are a made-up pixel
      const pic = path.join(ROOT, decodeURIComponent(new URL(u).pathname).replace('/delardi-board/', ''));
      if (u.startsWith(SITE) && TYPES[path.extname(pic)] && pic.startsWith(ROOT + path.sep) && fs.existsSync(pic)) return r.fulfill({ status: 200, contentType: TYPES[path.extname(pic)], body: fs.readFileSync(pic) });
      if (/^(image|fetch)$/.test(q.resourceType()) && PHOTOS.some(p => u.startsWith(p))) return r.fulfill({ status: 200, contentType: 'image/gif', headers: { 'Access-Control-Allow-Origin': '*' }, body: PIXEL });   // (the client's PDF fetches them)
      errors.push('asks for ' + u);
      return r.abort();
    });
    const pass = st.pass === undefined ? tool.pass : st.pass, seed = tool.seed(mock, pass);
    await plant(ctx, seed.session, Object.assign({ delardi_lang: lang }, seed.local, st.local));
    if (init) await ctx.addInitScript(init);
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push('script error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.clock.setFixedTime(new Date(now));
    const hash = typeof st.hash === 'function' ? st.hash(mock) : st.hash || '';
    await page.goto(base + '?season=off' + (st.query ? '&' + st.query : '') + hash);
    await settle(page, tool, st.waits);
    if (st.act) await st.act(page, mock);
    await settle(page, tool, st.waits);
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
  await settle(o.page, o.tool, o.state.waits);
}

// A tool opened by somebody who is not signed in (the single sign-in is on here, as in the live page). left: the tool's own
// session of an earlier visit is still in the browser, so the tool could start and load its data. The home page's address
// answers "no content" at first, which leaves the tool's page standing to be looked at; then the address it asked for is
// opened with the real home page. → { asked, calls, shown, signIn, errors }
async function openSignedOut(browser, { tool: id, lang, w, h, left, transform }) {
  const tool = TOOLS[id], now = tool.now || NOW, mock = loadMock(id, now), base = SITE + id + '/';
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce', timezoneId: 'Asia/Tashkent', locale: 'en-GB' });
  try {
    const asked = [], calls = [], errors = [], seed = left ? tool.seed(mock, tool.pass) : {};
    let home = false, last = Date.now();
    await ctx.route('**/*', async (r) => {
      const q = r.request(), u = q.url(), page = u.split(/[?#]/)[0];
      if (u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
      if (page === base) return r.fulfill({ status: 200, contentType: 'text/html', body: transform ? transform(built(id)) : built(id) });
      if (page === SITE) { if (home) return r.fulfill({ status: 200, contentType: 'text/html', body: built('home') }); asked.push(u); return r.fulfill({ status: 204 }); }
      if (u.startsWith(FN)) {
        const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }, api = tool.api[u.slice(FN.length)];
        if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors, body: 'ok' });
        if (api) {
          calls.push(u.slice(FN.length));
          const [status, data] = api(mock, JSON.parse(q.postData() || '{}'));
          return r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(data) });
        }
      }
      if (q.resourceType() === 'image') return r.fulfill({ status: 200, contentType: 'image/gif', body: PIXEL });
      errors.push('asks for ' + u);
      return r.abort();
    });
    await plant(ctx, seed.session, Object.assign({ delardi_lang: lang }, seed.local));
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push('script error: ' + e.message));
    await page.clock.setFixedTime(new Date(now));
    page.on('request', () => { last = Date.now(); });
    // "commit": the load event never comes on a page that is already leaving. Then half a second in which it asks for
    // nothing more: a tool that wants to load its data has loaded it.
    await page.goto(base + '?season=off', { waitUntil: 'commit' });
    await page.waitForFunction(() => !!document.querySelector('#app'));
    while (Date.now() - last < 500) await page.waitForTimeout(100);
    // what a person sees: at every point of a grid over the window, the opaque cover and nothing else
    const shown = await page.evaluate(() => {
      const c = document.getElementById('hub-cover'), out = new Set();
      if (!c) return ['no cover over the page'];
      const cs = getComputedStyle(c);
      if (cs.opacity !== '1' || cs.visibility !== 'visible' || !/^rgb\(/.test(cs.backgroundColor)) out.add('the cover lets the page through');
      for (let i = 0; i <= 10; i++) for (let j = 0; j <= 20; j++) {
        const e = document.elementFromPoint(Math.min(innerWidth - 1, innerWidth * i / 10), Math.min(innerHeight - 1, innerHeight * j / 20));
        if (e !== c) out.add((e ? e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') : 'nothing') + ' is on top of the cover');
      }
      return Array.from(out).slice(0, 3);
    });
    home = true;
    let signIn = false;
    if (asked.length) {
      await page.goto(asked[0]);
      signIn = await page.waitForSelector('#signin:not([hidden]) #pass').then(() => true, () => false);
    }
    return { asked, calls, shown, signIn, errors };
  } finally { await ctx.close(); }
}

module.exports = { TOOLS, SITE, open, openSignedOut, resize, settle };
