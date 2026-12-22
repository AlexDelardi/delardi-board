// The v4 checks on the real tools (wave 6, slice 6.2, task 6.2-1; guideline v4 section 8, "From V1"). The seven built
// tools and the home page are opened on their own invented mock data (qa/lib/v4tools.cjs), signed in, in their useful
// states, in English and Russian, at the widths of section 8. Nothing reaches the network.
//   Must pass: the state itself (what it is about stays drawn, before and after the checks, at every size); a signed-out
//     open of each tool (it hands over to the home page's sign-in); the shell (pageErrors, pageScroll, bar, menu, currency,
//     keyboard, and in the tools with the kit's tab row tabs, phoneTabs and pinning). Two exact lists soften the shell, in
//     qa/lib/v4shell.cjs: EXCEPTIONS (bar parts a tool keeps until its own step) and PENDING / FOUND (faults waiting for a
//     task, a step or a decision; one that is gone fails until it is taken off the list).
//   Compared with qa/v4-known.json: the content (boxScroll, spill, mixedFrame, targets, textSize). A finding that is not
//     listed fails, and so does a listed control that got smaller; in a full run an entry that no longer occurs fails too.
//     Once a tool is "done" there (or V4_STEP names its step or a later one) its list must be empty, its exceptions end,
//     and contrast and rowHeight run on it as well.
// After the sweep the suite proves on changed copies that it can fail.
// Run from anywhere:  node qa/v4-shell.cjs                 everything (qa/run-all.sh runs this)
//                     node qa/v4-shell.cjs --fast          the 8 main sizes (or V4_FAST=1); stale entries are not checked
//                     node qa/v4-shell.cjs --update-known  writes qa/v4-known.json from a full run (read the difference!)
// Options: TOOLS=tasks,crm some tools; ONLY=check,check some checks; V4_JOBS=n pages at once (default 6); V4_FRESH=1
// opens every size afresh instead of resizing the page; V4_VERBOSE=1 prints every finding; V4_STEP=V2 as if that step
// were on; V4_PROOF=0 leaves the proof out.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const S = require('./lib/v4sweep.cjs');
const L = require('./lib/v4shell.cjs');

const KNOWN = path.join(__dirname, 'v4-known.json');
const list = (v) => (v || '').split(',').map(s => s.trim()).filter(Boolean);
const FAST = process.argv.includes('--fast') || process.env.V4_FAST === '1', UPDATE = process.argv.includes('--update-known');
const TOOLS = list(process.env.TOOLS), ONLY = list(process.env.ONLY), VERBOSE = process.env.V4_VERBOSE === '1';
const stop = (m) => { console.error('v4-shell: ' + m); console.log('0 passed, 1 failed'); process.exit(1); };

function readKnown() {
  const k = fs.existsSync(KNOWN) ? JSON.parse(fs.readFileSync(KNOWN, 'utf8')) : { tools: {} };
  for (const [t, x] of Object.entries(k.tools)) {
    if (!L.TOOLS[t]) stop('qa/v4-known.json names an unknown tool: ' + t);
    if (x.step !== L.TOOLS[t].step) stop('qa/v4-known.json gives ' + t + ' the step ' + x.step + '; it is ' + L.TOOLS[t].step);
    for (const [c, keys] of Object.entries(x.known || {})) {
      if (!L.CONTENT.includes(c)) stop('qa/v4-known.json lists "' + c + '" for ' + t + ': only ' + L.CONTENT.join(', ') + ' can be listed');
      for (const [key, all] of Object.entries(keys)) {
        const [where, size] = all.split(' = ');
        if (c === 'targets' ? !/^[\d.]+×[\d.]+$/.test(size || '') : size !== undefined) stop('qa/v4-known.json, ' + t + ' ' + c + ' "' + key + '": ' + (c === 'targets' ? 'needs the smallest size, " = width×height"' : 'only targets have a size'));
        for (const part of where.split('; ')) {
        const [names, cls, more] = part.split(' '), states = L.TOOLS[t].states.map(s => s.name);
        if (more !== undefined || !/^[PSTLDW]+(\/(en|ru))?$/.test(cls || '') || !names.split(',').every(n => n === '*' || states.includes(n))) stop('qa/v4-known.json, ' + t + ' ' + c + ' "' + key + '": "' + part + '" is not "states classes" with states of the tool');
        }
      }
    }
  }
  return k;
}
function writeKnown(views, known) {
  const out = { about: 'Findings of qa/v4-shell.cjs in the content of today\'s tools, waiting for each tool\'s own step. Written by node qa/v4-shell.cjs --update-known. '
    + 'element: "states sizes" (* = every ordinary screen; sizes P to 599, S 600-720, T 721-899, L 900-1099, D 1100-1499, W from 1500; /en or /ru = in that language only). '
    + 'targets: then " = width×height", the smallest the control was drawn, in px; it fails when it gets more than 2 px smaller. '
    + 'done: true switches the tool to v4: its list must then be empty.', tools: {} };
  for (const [t, x] of Object.entries(L.TOOLS)) {
    const set = new Set();
    for (const v of views) if (v.tool === t) L.idsOf(v).forEach(y => set.add(y.id));
    const done = !!(known.tools[t] && known.tools[t].done);
    out.tools[t] = { step: x.step, done, known: done ? {} : L.compact(t, set, L.smallest(views.filter(v => v.tool === t))) };
  }
  fs.writeFileSync(KNOWN, JSON.stringify(out, null, 1) + '\n');
}

function report(views, ctx, r) {
  for (const [t, checks] of Object.entries(r.stats)) {
    const order = L.SHELL.concat(L.CONTENT, L.LOOK).filter(c => checks[c]), bad = order.filter(c => checks[c].failed);
    const n = order.reduce((a, c) => a + checks[c].views, 0), listed = order.reduce((a, c) => a + checks[c].listed, 0);
    console.log((bad.length ? 'FAIL ' : 'PASS ') + t + (L.isOn(t, ctx) ? ' (on v4)' : '') + ': ' + (n - order.reduce((a, c) => a + checks[c].failed, 0)) + ' of ' + n + ' checks clean or listed; ' + listed + ' findings on the known list');
    for (const c of bad) {
      const s = checks[c];
      console.log('  FAIL ' + t + ' ' + c + ': ' + s.failed + ' of ' + s.views + ' views, ' + s.first.length + ' findings');
      s.first.slice(0, VERBOSE ? 1e9 : 6).forEach(x => console.log('       ' + x));
      if (!VERBOSE && s.first.length > 6) console.log('       … and ' + (s.first.length - 6) + ' more');
    }
  }
  r.stale.slice(0, VERBOSE ? 1e9 : 20).forEach(s => console.log('FAIL stale ' + s.tool + ': ' + s.id + ' — ' + s.why));
  if (!VERBOSE && r.stale.length > 20) console.log('FAIL stale: … and ' + (r.stale.length - 20) + ' more');
  r.lapsed.forEach(p => console.log('FAIL ' + (p.task === 'open' ? 'open question' : 'pending until ' + p.task) + ' ' + p.tool + ' ' + p.check + ': "' + p.why + '" is no longer found. Take the entry out of qa/lib/v4shell.cjs'));
  const live = L.EXCEPTIONS.filter(x => r.stats[x.tool] && !L.isOn(x.tool, ctx));
  if (live.length) console.log('Exceptions (bar), each until its tool\'s step: ' + live.map(x => x.tool + ' ' + x.part + ' (' + x.why + ') until ' + x.ends).join('; '));
  const show = (title, ps) => { if (!ps.length) return; console.log('**** ' + title); ps.forEach(p => console.log('**** ' + p.tool + ' ' + p.check + ': ' + p.why + ' [' + p.hits + ' findings' + (p.where.size ? ', at ' + Array.from(p.where).slice(0, 6).join(' ') + (p.where.size > 6 ? ' and ' + (p.where.size - 6) + ' more sizes' : '') : '') + ']')); };
  const here = r.pending.filter(p => r.stats[p.tool] && p.hits);
  show('PENDING, NOT PASSING: ' + here.filter(p => p.task === '6.2-2').length + ' shell faults left to task 6.2-2, which must fix them and take them off the list', here.filter(p => p.task === '6.2-2'));
  show('FOUND, NOT PASSING: shell faults no task of this slice fixes. The tool\'s own step ends them', here.filter(p => p.task !== '6.2-2' && p.task !== 'open'));
  show('FOUND, NOT PASSING: shell faults that need a decision', here.filter(p => p.task === 'open'));
  if (!r.full) console.log('stale entries not checked: that needs every size, state and check (a run without --fast or ONLY)');
}

// ---- the proof: changed copies, each of which must fail its own check and nothing else ----
const swap = (from, to) => (html) => { const n = html.split(from).length - 1; if (n !== 1) throw new Error('the edit expects ' + JSON.stringify(from) + ' once in the built page; found ' + n); return html.replace(from, () => to); };
const css = (text) => (html) => { const i = html.lastIndexOf('</head>'); if (i < 0) throw new Error('no </head>'); return html.slice(0, i) + '<style>' + text + '</style>' + html.slice(i); };
const tool = (id) => `#kit-menu [data-kit-key="tool:${id}"]`;
const GOOD_ROW = '#app .top .kit-tabs{flex-wrap:wrap!important;overflow-x:visible!important}#app .top .kit-tab{min-width:44px!important}';
const PROOF = [
  { fault: 'a panel that goes away when the window is resized', tool: 'tasks', state: 'task', sizes: [[1280, 800], [768, 1024], [360, 740]], fails: ['state'], from: 1,
    after: (page) => page.evaluate(() => addEventListener('resize', () => document.querySelectorAll('#task-panel, .panel, #task-form').forEach(x => x.remove()))) },
  { fault: 'main emptied', tool: 'tasks', state: 'my', sizes: [[360, 740]], fails: ['state'], after: (page) => page.evaluate(() => { document.querySelector('main').replaceChildren(); }) },
  { fault: 'main emptied behind the open menu', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['state'], after: (page) => page.evaluate(() => { document.querySelector('main').replaceChildren(); }) },
  { fault: 'an error in place of the screen', tool: 'registry', state: 'tickets', sizes: [[360, 740]], fails: ['state'],
    after: (page) => page.evaluate(() => { const p = document.createElement('p'); p.textContent = 'Something went wrong'; document.querySelector('main').replaceChildren(p); }) },
  { fault: 'a tool missing in the menu', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => document.querySelector(s).parentElement.remove(), tool('tasks')) },
  { fault: 'a tool in the menu under another name', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => { document.querySelector(s).textContent = 'Zz'; }, tool('tasks')) },
  { fault: 'a tool in the menu that leads elsewhere', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => document.querySelector(s).setAttribute('href', '../crm/'), tool('tasks')) },
  { fault: 'the menu lists the tools in another order', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => { const li = document.querySelector(s).parentElement; li.parentElement.append(li); }, tool('inventory')) },
  { fault: 'the menu marks another tool as the one in use', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'],
    after: (page) => page.evaluate((s) => { document.querySelector('#kit-menu .kit-p-item[aria-current]').removeAttribute('aria-current'); document.querySelector(s).setAttribute('aria-current', 'page'); }, tool('tasks')) },
  { fault: 'the wordmark of a tool leads elsewhere', tool: 'registry', state: 'tickets', sizes: [[1280, 800]], fails: ['bar'], after: (page) => page.evaluate(() => document.querySelector('.kit-head a.kit-brand').setAttribute('href', './')) },
  { fault: 'the wordmark of Home leads elsewhere', tool: 'home', state: 'tiles', sizes: [[1280, 800]], fails: ['bar'], after: (page) => page.evaluate(() => document.querySelector('.kit-head a.kit-brand').setAttribute('href', '../')) },
  { fault: 'the wordmark is a link in client view', tool: 'catalogue', state: 'client-list', sizes: [[1280, 800]], fails: ['bar'], transform: swap("brand = kitShellEl('span', 'kit-brand');", "brand = kitShellEl('a', 'kit-brand'); brand.href = '../';") },
  { fault: 'a tab marked current on the page of a piece', tool: 'inventory', state: 'piece', sizes: [[1280, 800]], fails: ['tabs'], after: (page) => page.evaluate(() => document.querySelector('.kit-tab').setAttribute('aria-current', 'page')) },
  { fault: 'a control on the known list drawn smaller', tool: 'registry', state: 'tickets', sizes: [[360, 740], [1280, 800]], fails: ['targets'], transform: css('a.tk-no{display:inline-block!important;width:9px!important;height:9px!important;min-height:0!important;padding:0!important;overflow:hidden;text-overflow:ellipsis}') },
  { fault: 'a tab with a short word drawn narrower than its entry', tool: 'performance', state: 'my', sizes: [[1280, 800]], fails: ['tabs'], transform: css('#tab-year{width:20px!important;min-width:0!important;overflow:hidden;text-overflow:ellipsis}') },
  { fault: 'the tab row taken out on a phone', tool: 'access', state: 'people', sizes: [[360, 740]], fails: ['tabs', 'phoneTabs', 'keyboard'], says: 'no tab row', after: (page) => page.evaluate(() => document.querySelector('nav.kit-tabs').remove()) },
  { fault: 'the tab row taken out on a wide screen', tool: 'access', state: 'people', sizes: [[1280, 800]], fails: ['tabs', 'pinning', 'keyboard'], says: 'no tab row', after: (page) => page.evaluate(() => document.querySelector('nav.kit-tabs').remove()) },
  { fault: 'the bar taken out', tool: 'crm', state: 'clients', sizes: [[1280, 800]], fails: ['bar', 'keyboard'], says: 'no bar', after: (page) => page.evaluate(() => document.querySelector('header.kit-head').remove()) },
  { fault: 'an extra button in the bar', tool: 'tasks', state: 'my', sizes: [[360, 740], [1280, 800]], fails: ['bar'],
    transform: swap("part(lock, 'lock');", "part(lock, 'lock'); part(kitShellEl('button', 'kit-hbtn', 'Extra'), 'extra');") },
  { fault: 'a fourth button beside the three the Catalogue may keep', tool: 'catalogue', state: 'brands', sizes: [[1280, 800]], fails: ['bar'], transform: swap('clientButton(), amountsButton()]', 'clientButton(), amountsButton(), amountsButton()]') },
  { fault: 'control: a repaired tab row that wraps (nothing pending)', tool: 'tasks', state: 'my', sizes: [[360, 740], [1024, 768]], fails: [], nothingPending: true, transform: css(GOOD_ROW) },
  { fault: 'a tab row that swipes sideways (nothing pending)', tool: 'tasks', state: 'my', sizes: [[360, 740], [1024, 768]], fails: ['tabs'], nothingPending: true,
    transform: css(GOOD_ROW + '#app .top .kit-tabs{flex-wrap:nowrap!important;overflow-x:auto!important}') },
  { fault: 'a tab 30 px wide (nothing pending)', tool: 'tasks', state: 'my', sizes: [[1024, 768]], fails: ['tabs'], nothingPending: true, transform: css(GOOD_ROW + '#app .top #tab-done{min-width:0!important;max-width:30px;overflow:hidden;text-overflow:ellipsis}') },
  { fault: 'a new small button that is not on the known list', tool: 'registry', state: 'tickets', sizes: [[360, 740], [1280, 800]], fails: ['targets'],
    after: (page) => page.evaluate(() => { const b = document.createElement('button'); b.className = 'v4-new'; b.style.cssText = 'width:20px;height:20px;padding:0'; b.textContent = '?'; document.querySelector('main').append(b); }) },
  { fault: 'the page is wider than the window', tool: 'home', state: 'tiles', sizes: [[360, 740]], fails: ['pageScroll'], transform: css('html::after{content:"";position:absolute;top:0;left:100%;width:40px;height:1px}') },
  { fault: 'the menu has lost Lock', tool: 'crm', state: 'menu', sizes: [[390, 844]], fails: ['menu'], transform: css('#kit-menu .kit-p-lock,#kit-menu [data-part="lock"]{display:none!important}') },
  { fault: 'Currency in the bar and in the menu', tool: 'performance', state: 'month', sizes: [[1280, 800]], fails: ['currency'], transform: css('.kit-shell-panel .kit-p-sw{display:flex!important}') },
  { fault: 'the menu button drawn first, reached last', tool: 'access', state: 'people', sizes: [[1280, 800]], fails: ['keyboard'], transform: css('.kit-head .kit-burger{order:-1}') },
  { fault: 'the tabs scroll away on a phone', tool: 'access', state: 'people', sizes: [[390, 844]], fails: ['phoneTabs'], transform: css('.top.phone{position:static!important}') },
  { fault: 'the bar and tabs scroll away on a tablet', tool: 'access', state: 'people', sizes: [[768, 1024]], fails: ['pinning'], transform: css('.top{position:static!important}') },
  { fault: 'a page whose script does not start', tool: 'tasks', state: 'my', sizes: [[1280, 800]], fails: ['pageErrors'], transform: swap('const TOOL_ID = "tasks"', 'const TOOL_ID = = "tasks"'), quick: true },
  { fault: 'a page that asks another site for something', tool: 'home', state: 'tiles', sizes: [[1280, 800]], fails: ['pageErrors'], after: (page) => page.evaluate(() => { new Image().src = 'https://tools.test/elsewhere.png'; return new Promise(r => setTimeout(r, 200)); }) }
];
async function proof(browser, ctx) {
  let pass = 0, fail = 0;
  const say = (ok, what, more) => { (ok ? pass++ : fail++); console.log((ok ? 'PASS ' : 'FAIL ') + 'proof: ' + what + (more ? ' — ' + more : '')); };
  const state = (p) => L.TOOLS[p.tool].states.find(s => s.name === p.state);
  const jobs = PROOF.map(p => ({ tool: p.tool, state: state(p), lang: 'ru', sizes: p.sizes, transform: p.transform, after: p.after, proof: p }));
  // one more, unchanged: a page with findings on the known list, for the verdict's own proofs
  const plain = { tool: 'access', state: L.TOOLS.access.states.find(s => s.name === 'devices'), lang: 'en', sizes: [[360, 740], [1280, 800]] };
  const views = await L.runJobs(browser, jobs.concat([plain]), Object.assign({}, ctx, { only: [], fresh: false }));
  for (const p of PROOF) {
    const mine = views.filter(v => v.job.proof === p), r = L.judge(mine, ctx, { pending: p.nothingPending ? [] : undefined });
    const failing = Object.entries(r.stats[p.tool]).filter(([, s]) => s.failed).map(([c]) => c);
    const everywhere = mine.length === p.sizes.length && p.fails.every(c => mine.slice(p.from || 0).every(v => (v.checks[c] || []).length))
      && mine.slice(0, p.from || 0).every(v => p.fails.every(c => !v.checks[c].length)) && (!p.says || p.fails.every(c => mine.every(v => (v.checks[c] || []).every(f => f.detail === p.says))));
    say(everywhere && JSON.stringify(failing) === JSON.stringify(p.fails), p.fault + ' (' + p.tool + ' ' + p.state + ')', (p.fails.length ? 'fails ' + p.fails.join(', ') : 'passes') + (JSON.stringify(failing) === JSON.stringify(p.fails) ? '' : '; got ' + (failing.join(', ') || 'none') + failing.map(c => ' | ' + c + ' ' + r.stats[p.tool][c].first[0]).join('')));
  }
  // the verdict on a list that is right, too short, too long, or closed
  const mine = views.filter(v => v.job === plain), ids = new Set(mine.flatMap(v => L.idsOf(v).map(y => y.id)));
  const withList = (set, more) => ({ step: 'V1', known: { tools: { access: Object.assign({ step: 'V5', known: L.compact('access', set, L.smallest(mine)) }, more) } } });
  const judged = (set, opts, more) => L.judge(mine, withList(set, more), Object.assign({ pending: L.PENDING.filter(p => p.tool === 'access' && !p.full) }, opts));
  const content = (r) => Object.entries(r.stats.access).filter(([c, s]) => L.CONTENT.includes(c) && s.failed).length, one = Array.from(ids).find(x => /\|D\|/.test(x));
  const right = judged(ids, { full: true, pending: [] });
  say(ids.size > 0 && content(right) === 0 && right.stale.length === 0, 'the known list as it is', 'no content finding fails, nothing is stale');
  const short = judged(new Set(Array.from(ids).filter(x => x !== one)));
  say(!!one && content(short) === 1, 'a known finding at a size class that is not listed', 'fails ' + (one || '').split('|')[0]);
  const long = judged(new Set(Array.from(ids).concat(['targets|main button.gone|devices|P|en'])), { full: true, pending: [] });
  say(long.stale.length === 1 && content(long) === 0, 'an entry that no longer occurs', 'is reported as stale and fails');
  const done = judged(ids, {}, { done: true });
  say(done.stale.length === 1 && content(done) > 0, 'a tool marked done with a list that is not empty', 'fails');
  const gone = judged(ids, { full: true, pending: [{ tool: 'access', check: 'bar', match: /never/, why: 'x', task: '6.2-2' }] });
  say(gone.lapsed.length === 1, 'a pending fault that no longer occurs', 'fails until its entry is taken out');
  // the pending and found entries cover what was seen and no more: the same words at another size, language or box fail
  const alone = (tool, st, w, lang, check, selector, detail) => L.judge([{ tool, state: st, lang, w, h: 800, checks: { [check]: [{ check, selector, detail }] } }], ctx, {}).stats[tool][check].failed;
  const row = 'tabs div.top nav.kit-tabs⟦Zz⟧', wide = (px) => 'page is ' + px + ' px wide in a 600 px window';
  say(!alone('tasks', 'my', 360, 'ru', 'tabs', row, 'scrolls sideways: 371 px in 360') && [['my', 1280, 'ru', row], ['my', 360, 'en', row], ['my', 360, 'ru', 'tabs nav.kit-tabs div.zz⟦Zz⟧']].every(([st, w, l, sel]) => alone('tasks', st, w, l, 'tabs', sel, 'scrolls sideways: 371 px in 360')),
    'a pending swipe at another size class, in the other language, or of a box inside the row', 'fails tabs');
  say(!alone('inventory', 'pieces', 600, 'ru', 'pageScroll', 'html', wide(725)) && alone('inventory', 'pieces', 600, 'ru', 'pageScroll', 'html', wide(726)), 'the Inventory page wider than the widest seen', 'fails pageScroll');
  // a signed-out tool that does not hand over: it stays open on its old session, or nothing covers it on the way out
  for (const [fault, transform, says] of [
    ['a signed-out tool that opens with its old session', swap('if (!h) { kitHubCover(); kitHubHome(kitHubNext(tool)); return false; }', 'if (!h) return false;'), /does not go to the home page/],
    ['a signed-out tool that shows its page on the way out', swap("c.id = 'hub-cover';", "c.id = 'hub-cover'; c.hidden = true; c.className = 'zz';"), null],
    ['a signed-out tool that goes to another address', swap("location.replace('../' + (query ? '?' + query : ''));", "location.replace('../');"), /expected .*next=tasks/]]) {
    const out = await L.runSignedOut(browser, ctx, { tools: ['tasks'], transform }), hit = out.filter(v => v.checks.signedOut.some(f => (says || /cover/).test(f.detail)));
    say(L.judge(out, ctx, { pending: [] }).stats.tasks.signedOut.failed > 0 && hit.length >= 2, fault, 'fails signedOut: ' + (hit.length ? hit[0].checks.signedOut[0].detail : 'not found'));
  }
  return { pass, fail, views: views.length };
}

async function main() {
  const t0 = Date.now(), known = readKnown(), step = L.stepOf();
  const bad = TOOLS.filter(t => !L.TOOLS[t]).concat(ONLY.filter(c => !L.SHELL.concat(L.CONTENT, L.LOOK).includes(c)));
  if (bad.length) stop('unknown name(s) in TOOLS or ONLY: ' + bad.join(', '));
  if (UPDATE && (FAST || TOOLS.length || ONLY.length || step !== 'V1')) stop('--update-known needs a full run: no --fast, TOOLS, ONLY or V4_STEP');
  const ctx = { known, step, only: ONLY, jobs: Math.max(1, Number(process.env.V4_JOBS) || 6), fresh: process.env.V4_FRESH === '1' };
  const sizes = S.sizes(FAST), browser = await chromium.launch();
  const views = await L.runJobs(browser, L.allJobs(sizes, TOOLS), ctx);
  if (!ONLY.length || ONLY.includes('signedOut')) views.push(...await L.runSignedOut(browser, ctx, { tools: TOOLS }));
  if (UPDATE) {
    const un = views.filter(v => v.unopened || Object.values(v.checks).flat().some(f => f.broken));
    if (un.length) { un.slice(0, 10).forEach(v => console.log('       ' + [v.tool, v.state, v.lang, v.w + 'x' + v.h].join(' ') + ': ' + Object.values(v.checks).flat().map(f => f.detail)[0])); stop('the known list is not written: ' + un.length + ' views did not open or a check did not end'); }
    writeKnown(views, known);
    ctx.known = readKnown();
    console.log('v4-shell: qa/v4-known.json written. Read the difference before it is committed: a new entry is a new fault.');
  }
  const r = L.judge(views, ctx, { full: !FAST && !ONLY.length, fast: FAST && !ONLY.length });
  report(views, ctx, r);
  const p = process.env.V4_PROOF === '0' || ONLY.length || TOOLS.length ? { pass: 0, fail: 0, views: 0 } : await proof(browser, ctx);
  await browser.close();
  console.log('v4-shell' + (FAST ? ' (fast)' : '') + ': ' + Object.keys(r.stats).length + ' pages, ' + sizes.length + ' sizes × 2 languages, ' + views.length + ' views and ' + p.views + ' of the proof in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  console.log((r.passes + p.pass) + ' passed, ' + (r.fails + p.fail) + ' failed, ' + r.known + ' known');
  process.exit(r.fails + p.fail ? 1 : 0);
}
main().catch((e) => { console.error(e); console.log('0 passed, 1 failed'); process.exit(1); });
