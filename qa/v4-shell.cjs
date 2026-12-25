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
//     and contrast, rowHeight and the tool's own assertions (V4.TOOL_SETS, in the states that name them) run on it as well.
// After the sweep the suite proves on changed copies that it can fail.
// Run from anywhere:  node qa/v4-shell.cjs                 everything (qa/run-all.sh runs this)
//                     node qa/v4-shell.cjs --fast          the 8 main sizes (or V4_FAST=1); stale entries are not checked
//                     node qa/v4-shell.cjs --update-known  writes qa/v4-known.json from a full run (read the difference!)
// Options: TOOLS=tasks,crm some tools; STATES=my,team some states of them; ONLY=check,check some checks; V4_JOBS=n pages at once (default 6); V4_FRESH=1
// opens every size afresh instead of resizing the page; V4_VERBOSE=1 prints every finding; V4_STEP=V2 as if that step
// were on; V4_PROOF=0 leaves the proof out, V4_PROOF=only runs nothing else (with TOOLS: the changed copies of those tools).
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const S = require('./lib/v4sweep.cjs');
const L = require('./lib/v4shell.cjs');

const KNOWN = path.join(__dirname, 'v4-known.json');
const list = (v) => (v || '').split(',').map(s => s.trim()).filter(Boolean);
const FAST = process.argv.includes('--fast') || process.env.V4_FAST === '1', UPDATE = process.argv.includes('--update-known');
const TOOLS = list(process.env.TOOLS), STATES = list(process.env.STATES), ONLY = list(process.env.ONLY), VERBOSE = process.env.V4_VERBOSE === '1';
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
  r.unrun.forEach(x => console.log('FAIL ' + x + ': the tool is on v4, and no state in qa/lib/v4tools.cjs runs this assertion of its set'));
  r.stale.slice(0, VERBOSE ? 1e9 : 20).forEach(s => console.log('FAIL stale ' + s.tool + ': ' + s.id + ' — ' + s.why));
  if (!VERBOSE && r.stale.length > 20) console.log('FAIL stale: … and ' + (r.stale.length - 20) + ' more');
  r.lapsed.forEach(p => console.log('FAIL ' + (p.task === 'open' ? 'open question' : 'pending until ' + p.task) + ' ' + p.tool + ' ' + p.check + ': "' + p.why + '" is no longer found. Take the entry out of qa/lib/v4shell.cjs'));
  const live = L.EXCEPTIONS.filter(x => r.stats[x.tool] && !L.isOn(x.tool, ctx));
  if (live.length) console.log('Exceptions (bar), each until its tool\'s step: ' + live.map(x => x.tool + ' ' + x.part + ' (' + x.why + ') until ' + x.ends).join('; '));
  const show = (title, ps) => { if (!ps.length) return; console.log('**** ' + title); ps.forEach(p => console.log('**** ' + p.tool + ' ' + p.check + ': ' + p.why + ' [' + p.hits + ' findings' + (p.where.size ? ', at ' + Array.from(p.where).slice(0, 6).join(' ') + (p.where.size > 6 ? ' and ' + (p.where.size - 6) + ' more sizes' : '') : '') + ']')); };
  const here = r.pending.filter(p => r.stats[p.tool] && p.hits);
  show('PENDING, NOT PASSING: shell faults left to a task of the slice, which must fix them and take them off the list', here.filter(p => /^6\./.test(p.task)));
  show('FOUND, NOT PASSING: shell faults no task of this slice fixes. The tool\'s own step ends them', here.filter(p => !/^6\./.test(p.task) && p.task !== 'open'));
  show('FOUND, NOT PASSING: shell faults that need a decision', here.filter(p => p.task === 'open'));
  if (!r.full) console.log('stale entries not checked: that needs every size, state and check (a run without --fast, STATES or ONLY)');
}

// ---- the proof: changed copies, each of which must fail its own check and nothing else ----
const swap = (from, to) => (html) => { const n = html.split(from).length - 1; if (n !== 1) throw new Error('the edit expects ' + JSON.stringify(from) + ' once in the built page; found ' + n); return html.replace(from, () => to); };
const css = (text) => (html) => { const i = html.lastIndexOf('</head>'); if (i < 0) throw new Error('no </head>'); return html.slice(0, i) + '<style>' + text + '</style>' + html.slice(i); };
const tool = (id) => `#kit-menu [data-kit-key="tool:${id}"]`;
// Every tool is on v4 now. What only concerns a tool that waits for its step (its known list, its bar, faults that end with the step) is
// proved on a made-up one: Access as if its step were not done, with one fault planted, Edit in Devices 24 px high, and that on its list.
const OLD_EDIT = (h) => css('.dev-first .dev-edit{height:' + h + 'px!important;min-height:0!important;padding-top:0!important;padding-bottom:0!important;line-height:16px!important}');
const OLD_LIST = { targets: { 'tr th div.dev-first button.btn.dev-edit': 'devices PSTLDW = 44×24' } };
// waits: judged as that made-up tool
const PROOF = [
  { fault: 'a panel that goes away when the window is resized', tool: 'tasks', state: 'task', sizes: [[1280, 800], [768, 1024], [360, 740]], fails: ['state', 'mixedFrame', 'contrast', 'toolSet'], from: 1,
    after: (page) => page.evaluate(() => addEventListener('resize', () => document.querySelectorAll('#task-panel, .panel, #task-form').forEach(x => x.remove()))) },
  { fault: 'main emptied', tool: 'tasks', state: 'my', sizes: [[360, 740]], fails: ['state', 'mixedFrame', 'contrast'], after: (page) => page.evaluate(() => { document.querySelector('main').replaceChildren(); }) },
  { fault: 'main emptied behind the open menu', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['state'], after: (page) => page.evaluate(() => { document.querySelector('main').replaceChildren(); }) },
  { fault: 'an error in place of the screen', tool: 'tasks', state: 'my', sizes: [[360, 740]], fails: ['state', 'mixedFrame', 'contrast'],
    after: (page) => page.evaluate(() => { const p = document.createElement('p'); p.textContent = 'Something went wrong'; document.querySelector('main').replaceChildren(p); }) },
  { fault: 'a tool missing in the menu', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => document.querySelector(s).parentElement.remove(), tool('tasks')) },
  { fault: 'a tool in the menu under another name', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => { document.querySelector(s).textContent = 'Zz'; }, tool('tasks')) },
  { fault: 'a tool in the menu that leads elsewhere', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => document.querySelector(s).setAttribute('href', '../crm/'), tool('tasks')) },
  { fault: 'the menu lists the tools in another order', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'], after: (page) => page.evaluate((s) => { const li = document.querySelector(s).parentElement; li.parentElement.append(li); }, tool('inventory')) },
  { fault: 'the menu marks another tool as the one in use', tool: 'registry', state: 'menu', sizes: [[1280, 800]], fails: ['menu'],
    after: (page) => page.evaluate((s) => { document.querySelector('#kit-menu .kit-p-item[aria-current]').removeAttribute('aria-current'); document.querySelector(s).setAttribute('aria-current', 'page'); }, tool('tasks')) },
  { fault: 'the wordmark of a tool leads elsewhere', tool: 'registry', state: 'tickets', sizes: [[1280, 800]], fails: ['bar'], after: (page) => page.evaluate(() => document.querySelector('.kit-head a.kit-brand').setAttribute('href', './')) },
  { fault: 'the wordmark of Home leads elsewhere', tool: 'home', state: 'tiles', sizes: [[1280, 800]], fails: ['bar'], after: (page) => page.evaluate(() => document.querySelector('.kit-head a.kit-brand').setAttribute('href', '../')) },
  { fault: 'the wordmark is a link in client view', tool: 'catalogue', state: 'client-start', sizes: [[1280, 800]], fails: ['bar'], transform: swap("brand = kitShellEl('span', 'kit-brand');", "brand = kitShellEl('a', 'kit-brand'); brand.href = '../';") },
  { fault: 'a tab marked current on the page of a piece', tool: 'inventory', state: 'piece', sizes: [[1280, 800]], fails: ['tabs'], after: (page) => page.evaluate(() => document.querySelector('.kit-tab').setAttribute('aria-current', 'page')) },
  { fault: 'control: a control on the known list as large as it is listed', tool: 'access', waits: true, state: 'devices', sizes: [[360, 740], [1280, 800]], fails: [], transform: OLD_EDIT(24) },
  { fault: 'a control on the known list drawn smaller', tool: 'access', waits: true, state: 'devices', sizes: [[360, 740], [1280, 800]], fails: ['targets'], transform: OLD_EDIT(18) },
  { fault: 'the same small control once the tool is on v4', tool: 'access', state: 'devices', sizes: [[360, 740], [1280, 800]], fails: ['targets'], transform: OLD_EDIT(24) },
  { fault: 'a tab with a short word drawn 20 px wide', tool: 'performance', state: 'my', sizes: [[1280, 800]], fails: ['tabs'], transform: css('#tab-year{width:20px!important;min-width:0!important;overflow:hidden;text-overflow:ellipsis}') },
  { fault: 'the tab row taken out on a phone', tool: 'access', state: 'people', sizes: [[360, 740]], fails: ['tabs', 'phoneTabs', 'keyboard'], says: 'no tab row', after: (page) => page.evaluate(() => document.querySelector('nav.kit-tabs').remove()) },
  { fault: 'the tab row taken out on a wide screen', tool: 'access', state: 'people', sizes: [[1280, 800]], fails: ['tabs', 'pinning', 'keyboard'], says: 'no tab row', after: (page) => page.evaluate(() => document.querySelector('nav.kit-tabs').remove()) },
  { fault: 'the bar taken out', tool: 'crm', state: 'clients', sizes: [[1280, 800]], fails: ['bar', 'tabs', 'pinning', 'keyboard'], says: /^no (bar|menu button to compare)/, after: (page) => page.evaluate(() => document.querySelector('header.kit-head').remove()) },
  { fault: 'an extra button in the bar', tool: 'tasks', state: 'my', sizes: [[360, 740], [1280, 800]], fails: ['bar'],
    transform: swap("part(lock, 'lock');", "part(lock, 'lock'); part(kitShellEl('button', 'kit-hbtn', 'Extra'), 'extra');") },
  { fault: 'a button of its own in the bar of a tool on v4', tool: 'catalogue', state: 'brands', sizes: [[1280, 800]], fails: ['bar'], transform: swap('menuSwitches: () => (closed ? [] : [{ label: tr("With a client")', 'switches: () => [amountsButton()], menuSwitches: () => (closed ? [] : [{ label: tr("With a client")') },
  { fault: 'a button of its own in the bar of a tool that waits for its step', tool: 'access', waits: true, state: 'people', sizes: [[1280, 800]], fails: ['bar'], transform: swap('kitHeader({ tool: TOOL_ID, lang: LANG,', 'kitHeader({ switches: () => [kitShellEl("button", "kit-hbtn", "Zz")], tool: TOOL_ID, lang: LANG,') },
  { fault: 'the currency back in the bar of Performance', tool: 'performance', state: 'month', sizes: [[1280, 800]], fails: ['bar', 'currency'], transform: swap('menuSwitches: () => (S.ready && MONEY_TABS', 'switches: () => curButtons(), menuSwitches: () => (S.ready && MONEY_TABS') },
  { fault: 'the menu of Performance has lost the currency', tool: 'performance', state: 'year', sizes: [[390, 844], [1280, 800]], fails: ['currency'], transform: swap('menuSwitches: () => (S.ready && MONEY_TABS.includes(r) ?', 'menuSwitches: () => (false ?') },
  { fault: 'Hide amounts back in the bar of the CRM', tool: 'crm', state: 'clients', sizes: [[1280, 800]], fails: ['bar'], transform: swap('menuSwitches: () => (on ? [{ label: tr("With a client"), nodes: [discreetBtn()] }] : [])', 'switches: () => (on ? [discreetBtn()] : []), menuSwitches: () => (on ? [{ label: tr("With a client"), nodes: [discreetBtn()] }] : [])') },
  { fault: 'the menu of the CRM has lost Hide amounts', tool: 'crm', state: 'menu', sizes: [[390, 844], [1280, 800]], fails: ['menu'], transform: swap('menuSwitches: () => (on ? [{ label: tr("With a client"), nodes: [discreetBtn()] }] : [])', 'menuSwitches: () => []') },
  { fault: 'the menu of the Catalogue has lost "With a client"', tool: 'catalogue', state: 'menu', sizes: [[390, 844], [1280, 800]], fails: ['menu'], transform: swap('menuSwitches: () => (closed ? [] : [{ label: tr("With a client"), nodes: [selectionMenuLink(), clientMenuButton(), amountsButton()] }])', 'menuSwitches: () => []') },
  // the tools on v4: the look, and their own assertions
  { fault: 'one frame drawn white on white', tool: 'catalogue', state: 'model', sizes: [[390, 844], [1280, 800]], fails: ['contrast'], transform: css('main .frame:first-of-type{border-left-color:#fff!important;border-right-color:#fff!important}') },
  { fault: 'every row of the pieces white', tool: 'inventory', state: 'pieces', sizes: [[390, 844], [1280, 800]], fails: ['contrast'], transform: css('.tbl.pieces tbody tr{background:#fff!important}') },
  { fault: 'an opened question left white', tool: 'inventory', state: 'review-answer', sizes: [[390, 844], [1280, 800]], fails: ['contrast'], transform: css('.tbl.reviews tbody.open tr{background:#fff!important}') },
  { fault: 'the rows of Colibri 40 px high', tool: 'inventory', state: 'colibri', sizes: [[1280, 800]], fails: ['rowHeight'], transform: css('.tbl.diffs tbody tr{height:40px!important}.tbl.diffs tbody :is(td,th){padding-top:0!important;padding-bottom:0!important;line-height:14px!important}.tbl.diffs .item,.tbl.diffs .small{line-height:14px!important}') },
  { fault: 'a side of the photo framed beside the flat facts of a design', tool: 'catalogue', state: 'model', sizes: [[1280, 800]], fails: ['mixedFrame'], transform: css('.mp-top>:first-child{border:1px solid #8FA8CC}') },
  { fault: 'four columns of cards at 1500 px', tool: 'catalogue', state: 'list', sizes: [[1500, 800]], fails: ['toolSet'], transform: css('@media (min-width:1500px) and (max-width:1849px){.cards{grid-template-columns:repeat(4,minmax(0,1fr))!important}}') },
  { fault: 'the row above the grid stays while the page scrolls', tool: 'catalogue', state: 'list', sizes: [[1280, 800]], fails: ['toolSet'], transform: css('.listbar{position:sticky;top:56px}') },
  { fault: 'the number of selected designs gone from the row above the grid', tool: 'catalogue', state: 'list', sizes: [[390, 844]], fails: ['toolSet'], transform: css('.scope-sel{display:none!important}') },
  { fault: 'a client reads a brand', tool: 'catalogue', state: 'client-model', sizes: [[390, 844]], fails: ['toolSet'], after: (page) => page.evaluate(() => { document.querySelector('.mp-title').append(' Aurelle'); }) },
  { fault: 'a client hears a reference (the name of a picture)', tool: 'catalogue', state: 'client-selection', sizes: [[1280, 800]], fails: ['toolSet'], after: (page, m) => page.evaluate((ref) => { document.querySelector('.sel-ph').setAttribute('aria-label', 'Zz ' + ref); }, m.MODELS[0].article) },
  { fault: 'a client reads why a piece is held', tool: 'catalogue', state: 'client-model-held', sizes: [[1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { document.querySelector('.mp-stock .stock').lastChild.textContent = 'В резерве'; }) },
  { fault: 'a client reads how many pieces there are', tool: 'catalogue', state: 'client-model', sizes: [[1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { document.querySelector('.mp-stock').append('2 в наличии'); }) },
  { fault: 'on a phone the price of a piece stands before its state', tool: 'inventory', state: 'pieces', sizes: [[390, 844]], fails: ['toolSet'], transform: css('.tbl.pieces tr.prow{flex-direction:row-reverse}') },
  { fault: 'three-line rows still at 721 px', tool: 'inventory', state: 'pieces', sizes: [[721, 1024]], fails: ['toolSet'], transform: css('.tbl.pieces thead{display:none}') },
  // one look for what could not be loaded, and 16 px in a field up to the widest tablet held sideways
  { fault: 'an error panel framed in red with its words in red', tool: 'performance', state: 'month-error', sizes: [[390, 844], [1280, 800]], fails: ['errorPanel'], transform: css('.err-box{border:1px solid #8C2F2F!important;color:#8C2F2F!important}.err-box p{color:inherit!important}') },
  { fault: 'an error panel in the frame of an ordinary area', tool: 'access', state: 'devices-error', sizes: [[390, 844], [1280, 800]], fails: ['errorPanel'], transform: css('.err-box{border:1px solid #8FA8CC!important;border-top:3px solid #082966!important}') },
  { fault: 'an error in the middle without its rule', tool: 'crm', state: 'insights-error', sizes: [[1280, 800]], fails: ['errorPanel'], transform: css('.err-box{border:0!important;text-align:center!important}') },
  { fault: 'an error panel under a name of its own', tool: 'tasks', state: 'error', sizes: [[390, 844]], fails: ['errorPanel'], after: (page) => page.evaluate(() => document.querySelectorAll('.err-box').forEach(n => { n.className = 'zz'; })) },
  { fault: 'the fields 15 px on a phone', tool: 'tasks', state: 'task-edit', sizes: [[390, 844]], fails: ['fieldSize'], transform: css('input,select,textarea{font-size:15px!important}') },
  { fault: 'the fields 15 px on a tablet held sideways', tool: 'registry', state: 'tickets', sizes: [[1180, 820], [1376, 1032]], fails: ['fieldSize'], transform: css('@media (min-width:1100px){input,select,textarea{font-size:15px!important}}') },
  { fault: 'control: the fields 15 px on a wider screen', tool: 'registry', state: 'tickets', sizes: [[1377, 900]], fails: [], transform: css('@media (min-width:1377px){input,select,textarea{font-size:15px!important}}') },
  // the till (cashRegistry in qa/lib/v4checks.cjs): the two frames and the bar, the main action, the panel after a refusal
  { fault: 'the two frames of a sale as wide as each other', tool: 'registry', state: 'sale', sizes: [[1024, 768], [1280, 800]], fails: ['toolSet'], transform: css('@media (min-width:900px){.sale-cols{grid-template-columns:1fr 1fr!important}}') },
  { fault: 'one column still at 900 px', tool: 'registry', state: 'sale', sizes: [[900, 1200]], fails: ['toolSet'], transform: css('@media (max-width:920px){.sale-cols{grid-template-columns:minmax(0,1fr)!important}}') },
  { fault: 'the bar under a sale higher than 120 px', tool: 'registry', state: 'sale', sizes: [[390, 844]], fails: ['toolSet'], transform: css('#sale-foot{padding-top:40px!important}') },
  { fault: 'the total and Payment scroll away', tool: 'registry', state: 'sale-reason', sizes: [[360, 740]], fails: ['toolSet'], transform: css('#sale-foot{position:static!important}') },
  { fault: 'Payment 44 px high', tool: 'registry', state: 'sale', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('#to-pay{height:44px!important;min-height:0!important}') },
  { fault: 'two main actions on the review', tool: 'registry', state: 'review', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => document.querySelector('#back').classList.add('primary')) },
  { fault: 'after a refusal Back to the sale stands at the end of the page only', tool: 'registry', state: 'refused', sizes: [[360, 740]], fails: ['toolSet'], transform: css('.rv-foot{position:static!important}') },
  { fault: 'a refusal in words that promise too much', tool: 'registry', state: 'refused', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: swap('"Не проведено. Оплата не записана."', '"Не проведено. Ничего не списано."') },
  { fault: 'a refusal beside the sale, not across its top', tool: 'registry', state: 'refused-price', sizes: [[1280, 800]], fails: ['toolSet'], transform: css('#post-outcome{width:60%!important}') },
  { fault: 'Post still offered after the price changed', tool: 'registry', state: 'refused-price', sizes: [[1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn'; b.id = 'post'; b.textContent = 'Провести'; document.querySelector('#screen-review .rv-layout').after(b); }) },
  { fault: 'a sale with unknown status that can be posted again', tool: 'registry', state: 'unknown', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn'; b.id = 'post'; b.textContent = 'Провести'; document.querySelector('#screen-review .rv-layout').after(b); }) },
  { fault: 'a sale with unknown status called not posted', tool: 'registry', state: 'unknown', sizes: [[1280, 800]], fails: ['toolSet'], transform: swap('"Статус продажи неизвестен."', '"Не проведено. Оплата не записана."') },
  // a client's page in the CRM (crm in qa/lib/v4checks.cjs): its columns, the bar at a phone's foot, and its own row of tabs, the one exception to section 5
  { fault: 'two columns on a client\'s page still at 1024 px', tool: 'crm', state: 'client-overview', sizes: [[1024, 768]], fails: ['toolSet'], transform: swap('window.matchMedia("(min-width: 1024px)")', 'window.matchMedia("(min-width: 1025px)")') },
  { fault: 'one column on a client\'s page still at 721 px', tool: 'crm', state: 'client-overview', sizes: [[721, 1024]], fails: ['toolSet'], transform: css('.ov.cols-2{grid-template-columns:minmax(0,1fr)!important}') },
  { fault: 'the contact actions scroll away on a phone', tool: 'crm', state: 'client-overview', sizes: [[390, 844]], fails: ['toolSet'], transform: css('.drawer-foot{position:static!important}') },
  { fault: 'the contact actions shown on a tablet too', tool: 'crm', state: 'client-overview', sizes: [[768, 1024]], fails: ['toolSet'], transform: swap('if (S.edit || !isPhone()) return null;', 'if (S.edit) return null;') },
  { fault: 'what the keyboard reaches lies under the contact actions', tool: 'crm', state: 'client-cleanup', sizes: [[360, 740]], fails: ['toolSet'], transform: css('#card-panel *{scroll-margin-bottom:0!important}') },
  { fault: 'the tool\'s tab row drawn beside the client\'s own', tool: 'crm', state: 'client-overview', sizes: [[1280, 800]], fails: ['tabs'], after: (page) => page.evaluate(() => { const n = document.querySelector('nav.kit-tabs').cloneNode(true); n.style.display = 'flex'; document.body.append(n); }) },
  { fault: 'the client\'s own tabs scroll away', tool: 'crm', state: 'client-overview', sizes: [[390, 844]], fails: ['phoneTabs'], transform: css('.card-tabs{position:static!important}') },
  // Performance (performance in qa/lib/v4checks.cjs): the charts against their tables, the estimate in a manager's sums; and a chart's words as drawn
  { fault: 'the plans of the months gone from the table on a phone, still in the chart', tool: 'performance', state: 'month', sizes: [[390, 844]], fails: ['toolSet'], transform: css('@media (max-width:720px){#months td:nth-child(3){display:none!important}}') },
  { fault: 'a chart and its table give two figures for one month', tool: 'performance', state: 'year', sizes: [[390, 844]], fails: ['toolSet'], after: (page) => page.evaluate(() => { document.querySelector('#yr-months tr[data-month="2031-03"] td').textContent = '1 000 000'; }) },
  { fault: 'brands left out of the chart and not a word of it', tool: 'performance', state: 'brands', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('#br-chart+.note{display:none!important}') },
  { fault: 'a month below zero drawn as nothing', tool: 'performance', state: 'year-neg', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: swap('const a = num(v); if (a === null) return null;', 'const a = num(v); if (a === null || a < 0) return null;') },
  { fault: 'a chart whose table of values is not its own', tool: 'performance', state: 'year', sizes: [[1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { document.querySelector('#yr-chart-cum-values').id = 'zz'; }) },
  { fault: 'last year drawn half as long as it was', tool: 'performance', state: 'brands', sizes: [[1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { document.querySelectorAll('#br-chart .ly-bar.second').forEach(n => { n.style.width = parseFloat(n.style.width) / 2 + '%'; }); }) },
  { fault: 'the estimate of a manager in regular type', tool: 'performance', state: 'managers', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('.mgr-total{font-weight:400!important}') },
  { fault: 'every sum of a manager in Bold', tool: 'performance', state: 'managers-past', sizes: [[1280, 800]], fails: ['toolSet'], transform: css('.mgr-sum>div{font-weight:700!important}') },
  { fault: 'the sums of a manager white on white', tool: 'performance', state: 'managers', sizes: [[1280, 800]], fails: ['toolSet'], transform: css('.mgr-sum{background:#fff!important}') },
  { fault: 'the target split of Inputs still a table in a frame of 800 px', tool: 'performance', state: 'inputs', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: swap('cls: "in-split", id: "in-split", caption: tr("Target split"), fold: 800', 'cls: "in-split", id: "in-split", caption: tr("Target split"), fold: 780') },
  { fault: 'the lines of a manager in blocks already at 901 px of their frame', tool: 'performance', state: 'managers', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: swap('cls: "mgr-lines", fold: 900', 'cls: "mgr-lines", fold: 920') },
  { fault: 'a chart shrunk as a picture, its words with it', tool: 'performance', state: 'month-viewer', sizes: [[390, 844], [1280, 800]], fails: ['textSize'], transform: css('.chart-plot svg{width:70%!important;height:auto!important}') },
  // Tasks (tasks in qa/lib/v4checks.cjs): how wide the open task is, over the page or beside its list, and its facts
  { fault: 'the open task 560 px wide already at 1100 px', tool: 'tasks', state: 'task', sizes: [[901, 800], [1100, 800]], fails: ['toolSet'], transform: css('@media (min-width:901px){.layout.with-task{grid-template-columns:minmax(0,1fr) 560px!important}}') },
  { fault: 'the open task 480 px wide still at 1101 px', tool: 'tasks', state: 'task-edit', sizes: [[1101, 800], [1280, 800]], fails: ['toolSet'], transform: css('@media (min-width:1101px){.layout.with-task{grid-template-columns:minmax(0,1fr) 480px!important}}') },
  { fault: 'the open task over the whole window still at 901 px', tool: 'tasks', state: 'task', sizes: [[901, 800]], fails: ['toolSet'], transform: css('@media (min-width:901px){#task-panel{position:fixed!important;inset:0!important;z-index:100;margin:0!important;max-height:none!important}}') },
  { fault: 'the bar in sight over the open task of a phone', tool: 'tasks', state: 'task', sizes: [[390, 844], [900, 800]], fails: ['toolSet'], transform: css('@media (max-width:900px){#task-panel{top:56px!important}}') },
  { fault: 'the four facts of a task beside each other at 1100 px', tool: 'tasks', state: 'task', sizes: [[1100, 800]], fails: ['toolSet'], transform: css('@media (min-width:1100px){#t-facts{grid-template-columns:repeat(4,minmax(0,1fr))!important}}') },
  { fault: 'the facts of a task two beside each other at 1101 px', tool: 'tasks', state: 'task-full', sizes: [[1101, 800], [1280, 800]], fails: ['toolSet'], transform: css('#t-facts{grid-template-columns:repeat(2,minmax(0,1fr))!important}') },
  { fault: 'a list without its frame beside the framed task', tool: 'tasks', state: 'my-beside', sizes: [[1024, 768]], fails: ['mixedFrame', 'contrast'], transform: css('#list>.screen{border-color:transparent!important;border-width:0!important}') },
  // Access (accessPeople to accessLogins in qa/lib/v4checks.cjs): list or picker, a name being changed, an unread notice, the folds and the hatched cells
  { fault: 'the list of people and the picker both at 719 px', tool: 'access', state: 'person', sizes: [[390, 844], [719, 1024]], fails: ['toolSet'], transform: css('@media (max-width:719px){.who-frame{display:block!important}}') },
  { fault: 'the picker in place of the list still at 720 px', tool: 'access', state: 'rights-lead', sizes: [[720, 1024]], fails: ['toolSet'], transform: css('@media (max-width:720px){.who-frame{display:none!important}.who-pick{display:flex!important}}') },
  { fault: 'the devices still a table in a frame of 1000 px', tool: 'access', state: 'devices', sizes: [[1280, 800]], fails: ['toolSet'], transform: swap('@container kit-frame (max-width: 1000px) {', '@container kit-frame (max-width: 960px) {') },
  { fault: 'a name saved because its field was left', tool: 'access', state: 'devices-rename', sizes: [[390, 844]], fails: ['state', 'toolSet'], transform: swap('oninput: (e) => { st.typed = e.target.value; },', 'oninput: (e) => { st.typed = e.target.value; }, onblur: () => saveName(d),') },
  { fault: 'the old name still beside the field that changes it', tool: 'access', state: 'devices-rename', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { const n = document.createElement('span'); n.className = 'dev-name'; n.textContent = 'Zz'; document.querySelector('.dev-first.is-open').append(n); }) },
  { fault: 'Cancel under Save', tool: 'access', state: 'devices-rename', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('.dev-do{flex-direction:column}') },
  { fault: 'Cancel as strong as Save', tool: 'access', state: 'devices-rename', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('.dev-do .btn{background:#082966!important;color:#fff!important}') },
  { fault: 'an unread notice that does not say so', tool: 'access', state: 'notices', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('.ntc .tag{display:none!important}') },
  { fault: 'an unread notice as white as the read ones', tool: 'access', state: 'notices', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('.ntc.is-unread .ntc-open{background:#fff!important}') },
  { fault: 'a notice that can be pressed on its words only', tool: 'access', state: 'notices', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('.ntc .ntc-open{width:70%!important}') },
  { fault: 'a second button in a notice', tool: 'access', state: 'notices-many', sizes: [[1280, 800]], fails: ['toolSet'], after: (page) => page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Zz'; document.querySelector('#notices li').append(b); }) },
  { fault: 'the matrix of sign-ins whole in a frame of 900 px', tool: 'access', state: 'logins', sizes: [[1280, 800]], fails: ['toolSet'], transform: swap('@container kit-frame (max-width: 900px) {', '@container kit-frame (max-width: 880px) {') },
  { fault: 'the latest sign-ins in blocks already at 521 px of their frame', tool: 'access', state: 'logins', sizes: [[1280, 800]], fails: ['toolSet'], transform: swap('@container kit-frame (max-width: 520px) {', '@container kit-frame (max-width: 560px) {') },
  { fault: 'the latest sign-ins beside the matrix from 1700 px', tool: 'access', state: 'logins', sizes: [[1799, 800]], fails: ['toolSet'], transform: swap('@media (min-width: 1800px) {', '@media (min-width: 1700px) {') },
  { fault: 'the latest sign-ins still under the matrix at 1800 px', tool: 'access', state: 'logins', sizes: [[1800, 800]], fails: ['toolSet'], transform: swap('@media (min-width: 1800px) {', '@media (min-width: 1801px) {') },
  { fault: 'the cells without a right not hatched', tool: 'access', state: 'logins-many', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('#usage .nr{background-image:none!important}') },
  { fault: 'a dash, "no sign-in", where there is no right', tool: 'access', state: 'logins-many', sizes: [[1280, 800]], fails: ['toolSet'], transform: swap('c.allowed ? n || "—" : [n,', 'c.allowed ? n || "—" : [n || "—",') },
  { fault: 'a cell without a right that a screen reader hears nothing of', tool: 'access', state: 'logins-many', sizes: [[1280, 800]], fails: ['toolSet'], transform: css('#usage .nr .sr-only{display:none!important}') },
  { fault: 'a block that does not say "No right" in words', tool: 'access', state: 'logins-many', sizes: [[390, 844]], fails: ['toolSet'], transform: css('#usage .nr .w{display:none!important}') },
  { fault: 'the key of the matrix gone', tool: 'access', state: 'logins-many', sizes: [[390, 844], [1280, 800]], fails: ['toolSet'], transform: css('.tbl-key{display:none!important}') },
  { fault: 'control: the tab row as it is (nothing pending)', tool: 'tasks', state: 'my', sizes: [[360, 740], [1024, 768]], fails: [], nothingPending: true },
  { fault: 'a tab row that swipes sideways (nothing pending)', tool: 'tasks', state: 'my', sizes: [[360, 740], [1024, 768]], fails: ['tabs'], nothingPending: true,
    transform: css('.kit-tabs{flex-wrap:nowrap!important;overflow-x:auto!important}') },
  { fault: 'a tab 30 px wide (nothing pending)', tool: 'tasks', state: 'my', sizes: [[1024, 768]], fails: ['tabs'], nothingPending: true, transform: css('#tab-done{min-width:0!important;max-width:30px;overflow:hidden;text-overflow:ellipsis}') },
  { fault: 'a new small button that is not on the known list', tool: 'registry', state: 'tickets', sizes: [[360, 740], [1280, 800]], fails: ['targets'],
    after: (page) => page.evaluate(() => { const b = document.createElement('button'); b.className = 'v4-new'; b.style.cssText = 'width:20px;height:20px;padding:0'; b.textContent = '?'; document.querySelector('main').append(b); }) },
  { fault: 'the page is wider than the window', tool: 'home', state: 'tiles', sizes: [[360, 740]], fails: ['pageScroll'], transform: css('html::after{content:"";position:absolute;top:0;left:100%;width:40px;height:1px}') },
  { fault: 'the menu has lost Lock', tool: 'crm', state: 'menu', sizes: [[390, 844]], fails: ['menu'], transform: css('#kit-menu .kit-p-lock,#kit-menu [data-part="lock"]{display:none!important}') },
  { fault: 'a currency in the menu of a tool that shows no sums', tool: 'access', state: 'people', sizes: [[1280, 800]], fails: ['currency'], transform: swap('kitHeader({ tool: TOOL_ID, lang: LANG,', 'kitHeader({ menuSwitches: () => [{ label: "Zz", nodes: [kitShellEl("button", "kit-hbtn", "so\'m"), kitShellEl("button", "kit-hbtn", "$")] }], tool: TOOL_ID, lang: LANG,') },
  { fault: 'the menu button drawn first, reached last', tool: 'access', state: 'people', sizes: [[1280, 800]], fails: ['keyboard'], transform: css('.kit-head .kit-burger{order:-1}') },
  { fault: 'the tabs scroll away on a phone', tool: 'access', state: 'people', sizes: [[390, 844]], fails: ['phoneTabs'], transform: css('.kit-top{position:static!important}') },
  { fault: 'the bar and tabs scroll away on a tablet', tool: 'access', state: 'people', sizes: [[768, 1024]], fails: ['pinning'], transform: css('.kit-top{position:static!important}') },
  { fault: 'the bar stays on a window so low that bar and tabs take 20% of it', tool: 'access', state: 'people', sizes: [[768, 525]], fails: ['pinning'], transform: css('.kit-bar-goes .kit-top{top:0!important}') },
  { fault: 'a page whose script does not start', tool: 'tasks', state: 'my', sizes: [[1280, 800]], fails: ['pageErrors'], transform: swap('const TOOL_ID = "tasks"', 'const TOOL_ID = = "tasks"'), quick: true },
  { fault: 'a page that asks another site for something', tool: 'home', state: 'tiles', sizes: [[1280, 800]], fails: ['pageErrors'], after: (page) => page.evaluate(() => { new Image().src = 'https://tools.test/elsewhere.png'; return new Promise(r => setTimeout(r, 200)); }) }
];
async function proof(browser, ctx, copies) {
  let pass = 0, fail = 0;
  const say = (ok, what, more) => { (ok ? pass++ : fail++); console.log((ok ? 'PASS ' : 'FAIL ') + 'proof: ' + what + (more ? ' — ' + more : '')); };
  const state = (p) => L.TOOLS[p.tool].states.find(s => s.name === p.state);
  const jobs = copies.map(p => ({ tool: p.tool, state: state(p), lang: 'ru', sizes: p.sizes, transform: p.transform, after: p.after, proof: p }));
  const waitCtx = Object.assign({}, ctx, { step: 'V1', known: { tools: Object.assign({}, ctx.known.tools, { access: { step: 'V5', done: false, known: OLD_LIST } }) } });
  // one more, for the verdict's own proofs: the made-up tool that waits, a page with a finding on the known list
  const plain = { tool: 'access', state: L.TOOLS.access.states.find(s => s.name === 'devices'), lang: 'en', sizes: [[360, 740], [1280, 800]], transform: OLD_EDIT(24) };
  const run = (js, c) => L.runJobs(browser, js, Object.assign({}, c, { only: [], fresh: false }));
  const views = (await run(jobs.filter(j => !j.proof.waits), ctx)).concat(await run(jobs.filter(j => j.proof.waits).concat([plain]), waitCtx));
  for (const p of copies) {
    const mine = views.filter(v => v.job.proof === p), r = L.judge(mine, p.waits ? waitCtx : ctx, { pending: p.nothingPending ? [] : undefined });
    const failing = Object.entries(r.stats[p.tool]).filter(([, s]) => s.failed).map(([c]) => c);
    const everywhere = mine.length === p.sizes.length && p.fails.every(c => mine.slice(p.from || 0).every(v => (v.checks[c] || []).length))
      && mine.slice(0, p.from || 0).every(v => p.fails.every(c => !v.checks[c].length)) && (!p.says || p.fails.every(c => mine.every(v => (v.checks[c] || []).every(f => (p.says.test ? p.says.test(f.detail) : f.detail === p.says)))));
    say(everywhere && JSON.stringify(failing) === JSON.stringify(p.fails), p.fault + ' (' + p.tool + ' ' + p.state + ')', (p.fails.length ? 'fails ' + p.fails.join(', ') : 'passes') + (JSON.stringify(failing) === JSON.stringify(p.fails) ? '' : '; got ' + (failing.join(', ') || 'none') + failing.map(c => ' | ' + c + ' ' + r.stats[p.tool][c].first[0]).join('')));
  }
  // the verdict on a list that is right, too short, too long, or closed
  const mine = views.filter(v => v.job === plain), ids = new Set(mine.flatMap(v => L.idsOf(v).map(y => y.id)));
  const withList = (set, more) => ({ step: 'V1', known: { tools: { access: Object.assign({ step: 'V5', known: L.compact('access', set, L.smallest(mine)) }, more) } } });
  const judged = (set, opts, more) => L.judge(mine, withList(set, more), Object.assign({ pending: [] }, opts));
  const content = (r) => Object.entries(r.stats.access).filter(([c, s]) => L.CONTENT.includes(c) && s.failed).length, one = Array.from(ids).find(x => /\|D\|/.test(x));
  const right = judged(ids, { full: true, pending: [] });
  say(ids.size > 0 && content(right) === 0 && right.stale.length === 0, 'the known list as it is', 'no content finding fails, nothing is stale');
  const short = judged(new Set(Array.from(ids).filter(x => x !== one)));
  say(!!one && content(short) === 1, 'a known finding at a size class that is not listed', 'fails ' + (one || '').split('|')[0]);
  const long = judged(new Set(Array.from(ids).concat(['targets|main button.gone|devices|P|en'])), { full: true, pending: [] });
  say(long.stale.length === 1 && content(long) === 0, 'an entry that no longer occurs', 'is reported as stale and fails');
  const done = judged(ids, {}, { done: true });
  say(done.stale.length === 1 && content(done) > 0, 'a tool marked done with a list that is not empty', 'fails');
  const gone = judged(ids, { full: true, pending: [{ tool: 'access', check: 'bar', match: /never/, why: 'x', task: '6.x' }] });
  say(gone.lapsed.length === 1, 'a pending fault that no longer occurs', 'fails until its entry is taken out');
  // the pending and found entries cover what was seen and no more: the same words at another size, language or box fail.
  // The lists are empty today, so two entries are made up for it, on the made-up tool that waits.
  const waiting = [
    { tool: 'access', check: 'keyboard', match: /Tab order 0,,1,2,3,4;/, sizes: (w) => w === 600, at: 'people S/ru', full: true, task: 'V5', why: 'zz one stop too many' },
    { tool: 'access', check: 'pageScroll', match: /page is (\d+) px wide/, max: 725, sizes: (w) => w >= 600 && w <= 721, at: 'people S', full: true, task: 'V5', why: 'zz a wide table' }];
  const alone = (tool, st, w, lang, check, selector, detail) => L.judge([{ tool, state: st, lang, w, h: 800, checks: { [check]: [{ check, selector, detail }] } }], waitCtx, { pending: waiting }).stats[tool][check].failed;
  const stop = 'Tab order 0,,1,2,3,4; expected 0,1,2,3,4,5', wide = (px) => 'page is ' + px + ' px wide in a 600 px window';
  say(!alone('access', 'people', 600, 'ru', 'keyboard', 'bar', stop) && [['people', 1280, 'ru', stop], ['people', 600, 'en', stop], ['notices', 600, 'ru', stop], ['people', 600, 'ru', 'Tab order 1,0,2; expected 0,1,2']].every(([st, w, l, d]) => alone('access', st, w, l, 'keyboard', 'bar', d)),
    'a found fault at another size, in the other language, in another state, or another fault of the same check', 'fails keyboard');
  say(!alone('access', 'people', 600, 'ru', 'pageScroll', 'html', wide(725)) && alone('access', 'people', 600, 'ru', 'pageScroll', 'html', wide(726)), 'a page wider than the widest seen', 'fails pageScroll');
  // an entry ends with its tool's step, and a tool on v4 has every assertion of its set run by some state
  const over = L.judge([{ tool: 'access', state: 'people', lang: 'ru', w: 600, h: 800, checks: { keyboard: [{ check: 'keyboard', selector: 'bar', detail: stop }] } }], Object.assign({}, waitCtx, { step: 'V5' }), { pending: waiting });
  say(over.stats.access.keyboard.failed === 1 && over.lapsed.length === 0, 'a found fault still there once the step of its tool is on', 'fails');
  const bare = L.TOOLS.access.states.filter(s => !(s.set || []).includes('accessLogins.denied'));
  say(L.unrun('access', ctx, bare).join() === 'accessLogins.denied' && L.unrun('access', ctx, []).length === 7 && !L.unrun('access', waitCtx, []).length && !Object.keys(L.TOOLS).flatMap(t => L.unrun(t, ctx)).length, 'a tool on v4 with an assertion of its own that no state runs', 'fails, by its name; the seven tools and Home run all of theirs');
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
  const names = Object.entries(L.TOOLS).filter(([t]) => !TOOLS.length || TOOLS.includes(t)).flatMap(([, t]) => t.states.map(s => s.name));
  const bad = TOOLS.filter(t => !L.TOOLS[t]).concat(STATES.filter(s => !names.includes(s))).concat(ONLY.filter(c => !L.SHELL.concat(L.CONTENT, L.LOOK).includes(c)));
  if (bad.length) stop('unknown name(s) in TOOLS, STATES or ONLY: ' + bad.join(', '));
  const PART = ONLY.length || STATES.length;      // a part of the tools' checks: nothing is said of stale entries and of assertions nobody runs
  if (UPDATE && (FAST || TOOLS.length || PART || step !== 'V1')) stop('--update-known needs a full run: no --fast, TOOLS, STATES, ONLY or V4_STEP');
  const ctx = { known, step, only: ONLY, jobs: Math.max(1, Number(process.env.V4_JOBS) || 6), fresh: process.env.V4_FRESH === '1' };
  const alone = process.env.V4_PROOF === 'only', sizes = S.sizes(FAST), browser = await chromium.launch();
  const views = alone ? [] : await L.runJobs(browser, L.allJobs(sizes, TOOLS).filter(j => !STATES.length || STATES.includes(j.state.name)), ctx);
  if (!alone && (!PART || ONLY.includes('signedOut'))) views.push(...await L.runSignedOut(browser, ctx, { tools: TOOLS }));
  if (UPDATE) {
    const un = views.filter(v => v.unopened || Object.values(v.checks).flat().some(f => f.broken));
    if (un.length) { un.slice(0, 10).forEach(v => console.log('       ' + [v.tool, v.state, v.lang, v.w + 'x' + v.h].join(' ') + ': ' + Object.values(v.checks).flat().map(f => f.detail)[0])); stop('the known list is not written: ' + un.length + ' views did not open or a check did not end'); }
    writeKnown(views, known);
    ctx.known = readKnown();
    console.log('v4-shell: qa/v4-known.json written. Read the difference before it is committed: a new entry is a new fault.');
  }
  const r = L.judge(views, ctx, { full: !alone && !FAST && !PART, fast: !alone && FAST && !PART });
  report(views, ctx, r);
  const p = !alone && (process.env.V4_PROOF === '0' || PART || TOOLS.length) ? { pass: 0, fail: 0, views: 0 } : await proof(browser, ctx, PROOF.filter(x => !TOOLS.length || TOOLS.includes(x.tool)));
  await browser.close();
  console.log('v4-shell' + (FAST ? ' (fast)' : '') + ': ' + Object.keys(r.stats).length + ' pages, ' + sizes.length + ' sizes × 2 languages, ' + views.length + ' views and ' + p.views + ' of the proof in ' + Math.round((Date.now() - t0) / 1000) + ' s');
  console.log((r.passes + p.pass) + ' passed, ' + (r.fails + p.fail) + ' failed, ' + r.known + ' known');
  process.exit(r.fails + p.fail ? 1 : 0);
}
main().catch((e) => { console.error(e); console.log('0 passed, 1 failed'); process.exit(1); });
