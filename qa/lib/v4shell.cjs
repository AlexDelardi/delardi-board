// What qa/v4-shell.cjs runs on the live tools, and how it judges what it finds. The assertions are the shared ones
// (qa/lib/v4checks.cjs), the pages come from qa/lib/v4tools.cjs. Two classes of result:
//   A, the shell (SHELL): must pass. Two lists soften it, both exact: EXCEPTIONS (bar parts a tool keeps until its own
//      step) and PENDING (faults a named task is about to fix).
//   B, the content (CONTENT): compared with qa/v4-known.json, tool by tool; only a finding that is not listed fails.
'use strict';
const V4 = require('./v4checks.cjs');
const REGISTRY = require('../../ui/registry.json');
const T = require('./v4tools.cjs');
const S = require('./v4sweep.cjs');

// state: what the state is about is still drawn, before and after the checks. signedOut: runSignedOut below.
const SHELL = ['state', 'signedOut', 'pageErrors', 'pageScroll', 'bar', 'menu', 'currency', 'keyboard', 'tabs', 'phoneTabs', 'pinning'];
// contrast and rowHeight describe the v4 look (frames, filled heads, tinted 48 px rows), which no tool has before its
// step: listing them now would only list every table there is. They run on a tool once its step is on, and must be clean.
const CONTENT = ['boxScroll', 'spill', 'mixedFrame', 'targets', 'textSize'];
const LOOK = ['contrast', 'rowHeight'];
const SIZE_CLASSES = [['P', 0], ['S', 600], ['T', 721], ['L', 900], ['D', 1100], ['W', 1500]];   // the guideline's 599, 720, 899, 1099 and the wide screens
const sizeClass = (w) => SIZE_CLASSES.reduce((c, [k, from]) => (w >= from ? k : c), 'P');

// ---- exceptions: what a tool's bar still holds beyond section 5, exactly, until its own step takes it out ----
// holds: the controls of that part by name (English or Russian), in order. Anything else in the bar still fails.
const EXCEPTIONS = [
  { tool: 'catalogue', part: 'switches', ends: 'V2', from: 600, why: 'Selection, Show to a client and Hide amounts',
    holds: ['^(Selection|Подборка)(: .*)?$', '^(Show to a client|Показать клиенту)$', '^(Hide|Show) amounts$|^(Скрыть|Показать) цены$'] },
  { tool: 'crm', part: 'switches', ends: 'V4a', from: 600, why: 'Hide amounts', holds: ['^(Hide|Show) amounts$|^(Скрыть|Показать) суммы$'] },
  { tool: 'performance', part: 'switches', ends: 'V4b', from: 600, states: ['month', 'year', 'brands', 'incentive', 'menu'], why: 'UZS | USD', holds: ['^UZS$', '^USD$'] },
  { tool: 'home', part: 'rule', ends: 'V5', from: 600, why: 'the rule before the title (section 5: Home shows the wordmark only)' },
  { tool: 'home', part: 'title', ends: 'V5', from: 0, why: 'the title "Tools" (section 5: Home shows the wordmark only)' }
];

// ---- pending: faults of today's shell that task 6.2-2 (tabs and pinning) fixes. TEMPORARY. An entry whose fault is gone
// fails the suite, so the task that fixes it takes the entry out. match is tested on "selector: detail"; anything the same
// check finds that no entry matches still fails. at: where the fault was seen, written as in the known list ("states
// classes", "/ru" for one language). full: only the full run holds the sizes that show it (e.g. 768 × 525).
// min: the tabs (by the first group of match) and the smallest width of each (the second group), 2 px less at most.
const SLACK = V4.SLACK;
const ROW = String.raw`^tabs \S+ nav\.kit-tabs( "[^"]*")?`;       // the row itself, not a box inside it
const swipes = (tool, at) => ({ tool, check: 'tabs', at, match: new RegExp(ROW + ': scrolls sideways'), why: 'the tab row does swipe sideways' });
const outside = (tool, at) => ({ tool, check: 'tabs', at, match: new RegExp('^tabs tab a#tab-[a-z]+( "[^"]*")?: tab outside the window or the row$|' + ROW + '>tabs .*: box at \\S+ x \\S+ leaves '), why: 'tabs or controls of the row are off the screen' });
const narrow = (tool, min) => ({ tool, check: 'tabs', min, match: /^tabs tab (?:.* )?a(#tab-[a-z]+|\.kit-tab~\d)(?: "[^"]*")?: ([\d.]+) × (?:4[4-9]|5\d)(?:\.\d+)? px; at least 44/, why: 'a tab with a short word is under 44 px wide' });
const PENDING = [].concat(...['registry', 'inventory', 'tasks', 'performance', 'access'].map(tool => [
  { tool, check: 'tabs', match: /^\.kit-tabs: the row does not wrap/, why: 'the tab row does not wrap' },
  { tool, check: 'tabs', match: /^\.kit-tabs: the row can scroll sideways/, why: 'the tab row is set to swipe sideways' },
  { tool, check: 'pinning', match: /reach 20% of/, full: true, why: 'the bar does not scroll away when bar and tabs take 20% of the height' }
]), [
  swipes('inventory', 'pieces,review,colibri,import,piece,piece-edit P'), outside('inventory', 'pieces,review,colibri,import,piece,piece-edit P'),
  swipes('tasks', '* P/ru'), outside('tasks', '* P/ru'),
  { tool: 'tasks', check: 'tabs', at: 'my,team,done S', full: true, match: /^tabs tab a#tab-(my|team)( "[^"]*")?>tabs tab a#tab-\1( "[^"]*")?: text .* leaves /, why: 'at 600 px the row squeezes "My tasks" and "Team" narrower than their words' },
  swipes('performance', 'month,year,brands,incentive,managers,my,inputs,rules P; brands L; incentive,managers L/ru'), outside('performance', 'month,year,brands,incentive,managers,my,inputs,rules P; brands L'),
  swipes('access', '* P'), outside('access', '* P/ru'),
  narrow('registry', { '.kit-tab~2': 36.2 }),                         // «Чеки»; the till's tabs have no ids
  narrow('performance', { '#tab-year': 25.9, '#tab-inputs': 43.6 })   // «Год», "Inputs"
]).map(p => Object.assign({ task: '6.2-2' }, p));

// ---- found by this suite, NOT a fault 6.2-2 is there to fix: kept apart and printed loudly. task: the tool's own step that
// ends it (the entry stops counting once that step is on), or 'open' while it waits for a decision. The same rules hold:
// exact, and an entry whose fault is gone fails. max: the most the first group of match may say. ----
const FOUND = [
  { tool: 'inventory', check: 'pageScroll', match: /page is (\d+) px wide/, max: 725, sizes: (w) => w >= 600 && w <= 721, at: 'pieces,training,colibri,menu S; pieces,menu T/ru; review S/ru', full: true,
    task: 'V2', why: 'between 600 and 721 px the tables of Pieces, Review, Colibri and Training are wider than the page, so their right side is cut off (the list is rebuilt in V2)' },
  { tool: 'catalogue', check: 'keyboard', match: /Tab order 0,,1,2,3,4;/, sizes: (w) => w === 600, at: 'start S/ru', full: true,
    task: 'V2', why: 'in Russian at 600 px the three extra buttons squeeze the name «Каталог» in the bar to no width at all, yet Tab still stops on it (it is cut short to about 665 px); it ends when V2 takes the buttons out' },
  { tool: 'home', check: 'bar', match: /^\.kit-head: the wordmark leads to \.\/; expected a plain image, no link$/, at: 'signed-out PSTLDW',
    task: 'open', why: 'signed out, the wordmark is still a link (to the home page itself); section 5 asks for a plain image (ui/shell.js makes it one in client view only)' }
];
const ended = (p, ctx) => stepNo(p.task) >= 0 && isOn(p.tool, ctx);
// Does the entry cover this finding of this view?
function covers(p, v, check, text) {
  if (p.tool !== v.tool || p.check !== check) return false;
  if (p.at && !placesOf(p.tool, p.at).has([v.state, sizeClass(v.w), v.lang].join('|'))) return false;
  if (p.sizes && !p.sizes(v.w)) return false;
  const m = p.match.exec(text);
  if (!m) return false;
  if (p.min) return p.min[m[1]] !== undefined && Number(m[2]) >= p.min[m[1]] - SLACK;
  return p.max === undefined || Number(m[1]) <= p.max;
}

// ---- a stable name for an element, put in the page before its scripts ----
// Tag, id or classes and a few telling attributes, up to three steps up to the nearest id; numbers in ids become N;
// state classes are left out; brothers of the same kind are counted up to four (a control added beside others is new),
// rows, cells and longer series are not (one more row of data is not). The words follow between ⟦ ⟧ and are not in the key.
const NAMER = String.raw`
window.__v4desc = (function () {
  const STATE = /^(on|off|open|show|active|current|selected|busy|out|first|last|is-.*|has-.*|in-season)$/;
  const one = (e) => {
    let s = e.tagName.toLowerCase();
    if (e.id) s += '#' + e.id.replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/gi, 'ID').replace(/\d+/g, 'N');
    const c = (typeof e.className === 'string' ? e.className : (e.className && e.className.baseVal) || '').split(/\s+/).filter(x => x && !STATE.test(x)).map(x => x.replace(/\d{3,}/g, 'N'));
    if (!e.id) c.slice(0, 3).forEach(x => { s += '.' + x; });
    for (const a of ['data-part', 'data-act', 'data-tab', 'type']) { const v = e.getAttribute(a); if (v && !(a === 'type' && /^(button|submit|text)$/.test(v))) s += '[' + (a === 'type' ? '' : a.slice(5) + '=') + v + ']'; }
    return s;
  };
  return (el) => {
    const zone = el.closest('#kit-menu') ? 'menu ' : el.closest('header.kit-head') ? 'bar ' : el.closest('nav.kit-tabs') ? (el.closest('.kit-tab') ? 'tabs tab ' : 'tabs ') : '';
    const own = one(el), path = [own];
    if (!el.id && el.parentElement && !/^(TR|TD|TH|LI|OPTION|TBODY)$/.test(el.tagName)) {
      const same = Array.from(el.parentElement.children).filter(x => one(x) === own);
      if (same.length > 1 && same.length <= 4) path[0] += '~' + (same.indexOf(el) + 1);
    }
    for (let a = el.parentElement, n = 0; !path[0].includes('#') && a && a !== document.body && a.id !== 'app' && n < 3; a = a.parentElement) {
      const o = one(a);
      if (o === 'div' || o === 'span') continue;
      path.unshift(o); n++;
    }
    const sc = window.__v4scope, out = sc && !el.closest(sc) ? 'outside ' : '';
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30).replace(/[⟦⟧]/g, '');
    return out + zone + path.join(' ') + '⟦' + t + '⟧';
  };
})();`;
const keyOf = (selector) => selector.replace(/⟦[^⟧]*⟧/g, '').replace(/\s+/g, ' ').trim();
const wordsOf = (selector) => selector.replace(/⟦\s*⟧/g, '').replace(/⟦/g, ' "').replace(/⟧/g, '"');

// ---- steps ----
const stepNo = (s) => V4.STEPS.indexOf(s);
function stepOf() {
  const s = process.env.V4_STEP || 'V1';
  if (stepNo(s) < 0) throw new Error('unknown step ' + s + ' in V4_STEP; known: ' + V4.STEPS.join(', '));
  return s;
}
// A tool is on v4 when its entry in v4-known.json says done, or the run asks for its step (V4_STEP).
const isOn = (tool, ctx) => !!(ctx.known.tools[tool] && ctx.known.tools[tool].done) || stepNo(ctx.step) >= stepNo(T.TOOLS[tool].step);

// ---- what a view is expected to hold ----
const exceptionsFor = (tool, st, w, ctx) => (isOn(tool, ctx) ? [] : EXCEPTIONS.filter(x => x.tool === tool && w >= x.from && (!x.states || x.states.includes(st.name))));
// The menu's tools for this view, from the registry's own file, in its order (ui/shell.js, kitShellFill): the tool in use is
// plain text; one the person may not open is greyed, or left out when the registry says so; the rest are links.
function toolList(tool, st, lang) {
  const no = st.noRight || [], home = T.TOOLS[tool].home;
  return REGISTRY.filter(r => r.id === tool || !no.includes(r.id) || r.no_right !== 'hide')
    .map(r => ({ name: r.short[lang], href: r.id === tool || no.includes(r.id) ? null : (home ? '' : '../') + r.id + '/', state: r.id === tool ? 'here' : no.includes(r.id) ? 'greyed' : 'link' }));
}
const BAR_ORDER = ['brand', 'rule', 'title', 'switches', 'person', 'lock', 'burger'];
function expFor(tool, st, lang, w, ctx) {
  const t = T.TOOLS[tool], on = isOn(tool, ctx), staff = st.kind !== 'client' && st.kind !== 'signedout';
  const extra = staff ? exceptionsFor(tool, st, w, ctx) : [];
  const base = !staff ? st.kind : V4.barList(t.home ? 'home' : 'staff', w);
  // Performance's own screens that show money hold the switch; the others have none (today, and in the menu from V4b)
  const money = tool === 'performance' && EXCEPTIONS.find(x => x.tool === 'performance').states.includes(st.name);
  const switches = on ? money : w <= 599 && EXCEPTIONS.some(x => x.tool === tool && x.part === 'switches' && (!x.states || x.states.includes(st.name)));
  const here = t.menuHere ? t.menuHere.length > 0 : true;
  const kitTabs = t.kitTabs || (tool === 'crm' && on);
  return {
    barView: staff ? BAR_ORDER.filter(p => base.includes(p) || extra.some(x => x.part === p)) : base,
    barHolds: Object.fromEntries(extra.filter(x => x.holds).map(x => [x.part, x.holds])),
    menuOrder: ['person', 'tools'].concat(here ? ['sections'] : [], switches ? ['switches'] : [], ['lang', 'news', 'help', 'lock']),
    menuHere: kitTabs ? null : t.menuHere || null,
    menuInUse: t.home ? 0 : 1,
    tabCount: t.tabCount || null,
    menuToolList: toolList(tool, st, lang),
    brandLink: !staff ? null : t.home ? './' : '../',
    hasTabs: kitTabs,
    currentTab: st.tab === null ? false : st.tab || null,
    currency: !money ? { mode: 'none' } : on ? { mode: 'menu-only' } : { mode: 'where-today', where: w <= 599 ? '#kit-menu' : '.kit-head' },
    lengthen: 'main', spillOuter: true,
    expect: on && st.kind === 'page' ? { frames: 1, tables: st.tables || 0 } : { frames: 0, tables: 0 }
  };
}

// ---- which checks run in which view ----
const main = new Set(S.MAIN.map(([w, h]) => w + 'x' + h));
function planFor(tool, st, w, h, ctx) {
  const t = T.TOOLS[tool], kitTabs = t.kitTabs || (tool === 'crm' && isOn(tool, ctx));
  const content = CONTENT.concat(isOn(tool, ctx) ? LOOK : []), shell = ['pageScroll', 'bar'];
  if (st.kind === 'menu') return shell.concat(['menu', 'currency'], content, ['keyboard']);
  if (st.kind === 'panel') return shell.concat(content);
  if (st.kind !== 'page') return shell.concat(['currency'], content);
  // the keyboard walk is the same on every screen of a tool: everywhere on its first screen, at the main sizes on the rest
  const walk = st === t.states[0] || main.has(w + 'x' + h);
  return shell.concat(['currency'], kitTabs ? ['tabs', w <= 599 ? 'phoneTabs' : 'pinning'] : [], walk ? ['keyboard'] : [], content);
}

// What the state is about, all of it drawn? → a broken finding (never on a list) for each part that is not.
async function lost(page, st, when) {
  await V4.ensure(page);
  const gone = await page.evaluate((sels) => sels.filter(s => !Array.from(document.querySelectorAll(s)).some(window.__v4.drawn)), st.here.concat(st.scope || []));
  return gone.map(s => ({ check: 'state', selector: s, detail: 'the state "' + st.name + '" is lost: not drawn ' + when + ' the checks', broken: true }));
}

// One open page at one size: every check of its plan, and the state itself before and after them (also with ONLY). Findings of the content checks that sit in the shell (the bar, the
// menu, the tab row and its tabs) are the shell's: they join the class A check of that part.
async function checkView(o, w, h, lang, ctx) {
  const tool = o.tool.id, st = o.state, exp = expFor(tool, st, lang, w, ctx), out = { state: await lost(o.page, st, 'before') };
  const add = (name, f) => { (out[name] = out[name] || []).push(f); };
  for (const name of planFor(tool, st, w, h, ctx)) {
    if (ctx.only && ctx.only.length && !ctx.only.includes(name)) continue;
    let list;
    try { list = await V4.CHECKS[name](o.page, exp); } catch (e) { list = [{ check: name, selector: '-', detail: 'did not run to the end: ' + e.message.split('\n')[0], broken: true }]; }
    out[name] = out[name] || [];
    for (const f of list) {
      if (SHELL.includes(name) || f.broken) { add(name, f); continue; }
      const key = keyOf(f.selector);
      if (key.startsWith('outside ')) continue;             // under an open panel: listed by the page's own state
      if (key.startsWith('menu ')) add('menu', f);
      else if (key.startsWith('bar ')) add('bar', f);
      else if (key.startsWith('tabs ') && (name === 'boxScroll' || name === 'spill' || key.startsWith('tabs tab '))) add('tabs', f);
      else add(name, f);
    }
  }
  if (!out.state.length) out.state = await lost(o.page, st, 'after');
  const errs = o.errors.splice(0);
  if (!ctx.only || !ctx.only.length || errs.length) out.pageErrors = errs.map(m => ({ check: 'pageErrors', selector: 'page', detail: m }));
  return out;
}

// Everything: one page per tool, state and language, taken through the sizes (or opened afresh at each with ctx.fresh).
// jobs: [{ tool, state, lang, sizes, transform?, after? }]. → [{ tool, state, kind, lang, w, h, checks, job }]
async function runJobs(browser, jobs, ctx) {
  const left = jobs.slice(), views = [];
  const init = (st) => NAMER + (st.scope ? 'window.__v4scope = ' + JSON.stringify(st.scope) + ';' : '');
  const failAll = (j, sizes, why) => sizes.forEach(([w, h]) => views.push({ tool: j.tool, state: j.state.name, kind: j.state.kind, lang: j.lang, w, h, job: j, unopened: true,
    checks: { pageErrors: [{ check: 'pageErrors', selector: 'page', detail: why }] } }));
  const worker = async () => {
    for (;;) {
      const j = left.shift();
      if (!j) break;
      const groups = ctx.fresh ? j.sizes.map(s => [s]) : [j.sizes];
      for (const sizes of groups) {
        let o = null, i = 0;
        try {
          o = await T.open(browser, { tool: j.tool, state: j.state, lang: j.lang, w: sizes[0][0], h: sizes[0][1], transform: j.transform, init: init(j.state) });
          if (j.after) await j.after(o.page);
          for (; i < sizes.length; i++) {
            const [w, h] = sizes[i];
            if (i) await T.resize(o, w, h);
            views.push({ tool: j.tool, state: j.state.name, kind: j.state.kind, lang: j.lang, w, h, job: j, checks: await checkView(o, w, h, j.lang, ctx) });
          }
        } catch (e) { failAll(j, sizes.slice(i), (o ? 'the page did not settle: ' : 'the page did not open: ') + e.message.split('\n')[0]); }
        if (o) await o.close().catch(() => {});
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(ctx.jobs || 4, left.length) }, worker));
  return views;
}
// Signed out. A tool has no signed-out screen: without the shared session it covers its page at once and goes to the home
// page to sign in (ui/hub.js: kitHubAdopt at the start, kitHubGate wherever the tool is locked; kitHubEnd for a session
// that ends while the page is open). So the bar "wordmark, title and language" of section 5 is seen on Home only and is
// checked there (its state signed-out); the Catalogue does build one while locked, but the cover hides it. What is checked
// per tool: it goes to the home page's sign-in for this tool, and nothing of its own is seen on the way, with an empty
// browser (then it asks its service for nothing either) and with the tool's own session of an earlier visit left behind.
async function runSignedOut(browser, ctx, opts) {
  const left = [], views = [], [w, h] = [390, 844];
  for (const tool of Object.keys(T.TOOLS)) if (!T.TOOLS[tool].home && (!opts.tools.length || opts.tools.includes(tool))) for (const lang of ['en', 'ru']) for (const old of [false, true]) left.push({ tool, lang, old });
  const worker = async () => {
    for (let j = left.shift(); j; j = left.shift()) {
      const fs = [], add = (detail) => fs.push({ check: 'signedOut', selector: 'page', detail }), want = T.SITE + '?next=' + j.tool;
      try {
        const r = await T.openSignedOut(browser, { tool: j.tool, lang: j.lang, w, h, left: j.old, transform: opts.transform });
        if (!r.asked.length) add('does not go to the home page');
        else if (r.asked.some(u => u !== want)) add('goes to ' + r.asked.join(', ') + '; expected ' + want);
        if (r.asked.length && !r.signIn) add('the home page shows no sign-in at ' + r.asked[0]);
        r.shown.forEach(add);
        if (!j.old && r.calls.length) add('asks its service without a session: ' + r.calls.join(', '));
        r.errors.forEach(add);
      } catch (e) { add('did not run to the end: ' + e.message.split('\n')[0]); }
      views.push({ tool: j.tool, state: j.old ? 'signed-out-old-session' : 'signed-out', kind: 'signedout', lang: j.lang, w, h, checks: { signedOut: fs } });
    }
  };
  await Promise.all(Array.from({ length: ctx.jobs || 4 }, worker));
  return views;
}
function allJobs(sizes, tools) {
  const out = [];
  for (const [id, t] of Object.entries(T.TOOLS)) if (!tools.length || tools.includes(id)) for (const state of t.states) for (const lang of ['en', 'ru']) out.push({ tool: id, state, lang, sizes });
  return out;
}

// ---- the known list ----
// In the file: tool → check → element key → "states classes; states classes": the states (comma between them, * for
// every ordinary screen of the tool) and the size classes the finding shows in; "/en" or "/ru" after the classes when it
// shows in one language only. For targets " = width×height" follows: the smallest the control was drawn, in px; more than
// 2 px under either fails. In memory: a set of "check|key|state|class|lang".
const pageStates = (tool) => T.TOOLS[tool].states.filter(s => s.kind === 'page').map(s => s.name);
// "states classes; states classes" → a set of "state|class|lang"
const places = {};
function placesOf(tool, where) {
  const memo = tool + ' ' + where;
  if (places[memo]) return places[memo];
  const out = new Set();
  for (const part of where.split('; ')) {
    const [names, cls] = part.split(' '), [letters, lang] = cls.split('/');
    for (const n of names.split(',').flatMap(x => (x === '*' ? pageStates(tool) : [x]))) for (const c of letters) for (const l of lang ? [lang] : ['en', 'ru']) out.add([n, c, l].join('|'));
  }
  return (places[memo] = out);
}
function expand(tool, checks) {
  const out = new Set();
  for (const [check, keys] of Object.entries(checks || {})) for (const [key, where] of Object.entries(keys)) for (const p of placesOf(tool, where.split(' = ')[0])) out.add(check + '|' + key + '|' + p);
  return out;
}
const sizeOf = (detail) => { const m = /^([\d.]+) × ([\d.]+) px/.exec(detail); return m && [Number(m[1]), Number(m[2])]; };
// the smallest width and height of every control in the findings of targets: key → [w, h]
function smallest(views) {
  const out = {};
  for (const v of views) for (const f of v.checks.targets || []) { const s = sizeOf(f.detail), k = keyOf(f.selector); if (s) out[k] = out[k] ? [Math.min(out[k][0], s[0]), Math.min(out[k][1], s[1])] : s; }
  return out;
}
function compact(tool, set, sizes) {
  const by = {};
  for (const x of set) { const [check, key, st, c, l] = x.split('|'); (((by[check] = by[check] || {})[key] = by[check][key] || {})[st] = by[check][key][st] || {})[l] = (by[check][key][st][l] || '') + c; }
  const order = SIZE_CLASSES.map(x => x[0]), sort = (s) => order.filter(c => s.includes(c)).join('');
  const all = pageStates(tool), names = T.TOOLS[tool].states.map(s => s.name), out = {};
  for (const check of CONTENT.concat(LOOK)) if (by[check]) {
    out[check] = {};
    for (const key of Object.keys(by[check]).sort()) {
      const groups = new Map();
      for (const st of names) {
        const l = by[check][key][st];
        if (!l) continue;
        const both = order.filter(c => (l.en || '').includes(c) && (l.ru || '').includes(c)).join('');
        const put = (w) => { if (w) groups.set(w, (groups.get(w) || []).concat(st)); };
        put(both);
        for (const x of ['en', 'ru']) { const s = sort((l[x] || '').split('').filter(c => !both.includes(c)).join('')); put(s && s + '/' + x); }
      }
      out[check][key] = Array.from(groups).map(([w, sts]) => (all.length > 1 && all.every(a => sts.includes(a)) ? ['*'].concat(sts.filter(s => !all.includes(s))) : sts).join(',') + ' ' + w).join('; ');
      if (check === 'targets' && sizes && sizes[key]) out[check][key] += ' = ' + sizes[key].map(n => Math.round(n * 10) / 10).join('×');
    }
  }
  return out;
}
const idsOf = (v) => { const out = []; for (const c of CONTENT.concat(LOOK)) for (const f of v.checks[c] || []) if (!f.broken) out.push({ id: [c, keyOf(f.selector), v.state, sizeClass(v.w), v.lang].join('|'), check: c, f }); return out; };

// ---- the verdict ----
// opts: { full: every size, state and check was run (then stale entries count), pending: the list to use }
// → { stats: { tool: { check: { views, failed, first: [] } } }, stale: [], pending: [...], fails: number, passes, known }
function judge(views, ctx, opts) {
  const pend = (opts.pending || PENDING.concat(FOUND)).map(p => Object.assign({ hits: 0, where: new Set() }, p)), stats = {}, stale = [], found = {}, lists = {};
  for (const v of views) {
    const targets = ((ctx.known.tools[v.tool] || {}).known || {}).targets || {};
    if (!lists[v.tool]) lists[v.tool] = expand(v.tool, (ctx.known.tools[v.tool] || {}).known);
    const on = isOn(v.tool, ctx), list = lists[v.tool], seen = found[v.tool] = found[v.tool] || new Set(), at = v.w + 'x' + v.h + ' ' + v.state + ' ' + v.lang + '  ';
    for (const [check, fs] of Object.entries(v.checks)) {
      const s = ((stats[v.tool] = stats[v.tool] || {})[check] = stats[v.tool][check] || { views: 0, failed: 0, listed: 0, first: [] });
      const bad = fs.map(f => {                         // null: covered by a list; else the finding, as it is reported
        if (f.broken) return f;
        if (!SHELL.includes(check)) {
          const id = [check, keyOf(f.selector), v.state, sizeClass(v.w), v.lang].join('|');
          seen.add(id);
          if (on || !list.has(id)) return f;
          if (check === 'targets') {
            const now = sizeOf(f.detail), was = ((targets[keyOf(f.selector)] || '').split(' = ')[1] || '').split('×').map(Number);
            if (was.length !== 2 || now.some((n, i) => n < was[i] - SLACK)) return Object.assign({}, f, { detail: f.detail + '; on the known list with ' + (was.length === 2 ? was.join(' × ') : 'no size') + ', so it got smaller' });
          }
          s.listed++;
          return null;
        }
        const p = pend.filter(x => !ended(x, ctx) && covers(x, v, check, wordsOf(f.selector) + ': ' + f.detail));
        p.forEach(x => { x.hits++; x.where.add(v.w + 'x' + v.h); });
        return p.length ? null : f;
      }).filter(Boolean);
      s.views++;
      if (bad.length) { s.failed++; bad.forEach(f => s.first.push(at + wordsOf(f.selector) + ': ' + f.detail)); }
    }
  }
  const tools = Object.keys(stats);
  for (const t of tools) {
    if (isOn(t, ctx)) { if (lists[t].size) stale.push({ tool: t, id: lists[t].size + ' entries', why: 'its step ' + T.TOOLS[t].step + ' is on: its known list must be empty' }); }
    else if (opts.full) for (const id of lists[t]) if (!found[t].has(id)) stale.push({ tool: t, id: id.split('|').join('  '), why: 'no longer occurs: take it out (--update-known)' });
  }
  const lapsed = pend.filter(p => tools.includes(p.tool) && !p.hits && !ended(p, ctx) && (opts.full || (opts.fast && !p.full)));
  let passes = 0, fails = stale.length + lapsed.length, known = 0;
  for (const t of tools) for (const s of Object.values(stats[t])) { passes += s.views - s.failed; fails += s.failed; }
  for (const t of tools) for (const k of Object.values((ctx.known.tools[t] || {}).known || {})) known += Object.keys(k).length;
  return { full: !!opts.full, stats, stale, pending: pend, lapsed, passes, fails, known, found };
}

module.exports = { SHELL, CONTENT, LOOK, SIZE_CLASSES, sizeClass, EXCEPTIONS, PENDING, FOUND, NAMER, keyOf, wordsOf, stepOf, isOn, expFor, planFor, checkView, runJobs, runSignedOut, allJobs, expand, compact, smallest, idsOf, judge, TOOLS: T.TOOLS };
