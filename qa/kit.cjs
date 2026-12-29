// Run with Node. Checks ui/kit.css (and the <style> of kit pages) against the palette rules. No packages.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const KIT_PAGES = ['registry/index.html', 'inventory/index.html'];
const PALETTE = ['082966', '001A4A', '5B6478', '8FA8CC', 'D3DCE9', 'EEF1F7', 'FFFFFF', '8C2F2F'];
const CHANNELS = ['0,26,74', '8,41,102', '91,100,120', '143,168,204', '211,220,233', '238,241,247', '255,255,255', '140,47,47'];
let checks = 0;
function ok(cond, label) {
  if (!cond) { console.error('FAIL: ' + label); process.exit(1); }
  checks++;
}
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const exists = f => fs.existsSync(path.join(root, f));
function clean(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\([^)]*\)/g, 'url()');
}
function checkCss(css, name) {
  const c = clean(css);
  for (const [, h] of c.matchAll(/#([0-9a-fA-F]{3,8})\b/g)) {
    const full = h.length === 3 ? h.split('').map(x => x + x).join('') : h;
    ok(PALETTE.includes(full.toUpperCase()), name + ' hex in palette: #' + h);
  }
  for (const [, args] of c.matchAll(/rgba?\(([^)]*)\)/g)) {
    const parts = args.split(',').map(s => s.trim());
    ok(CHANNELS.includes(parts.slice(0, 3).join(',')), name + ' rgb channels in palette: ' + args);
  }
  for (const [, v] of c.matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/g)) {
    ok(v.trim().split(/\s+/).every(x => /^0(px)?$/.test(x)), name + ' border-radius is 0: ' + v.trim());
  }
  for (const [, v] of c.matchAll(/box-shadow\s*:\s*([^;}]+)/g)) {
    ok(/^none\b/.test(v.trim()), name + ' box-shadow none: ' + v.trim());
  }
  for (const bad of ['prefers-color-scheme', 'data-theme', 'sysdark']) ok(!c.includes(bad), name + ' has no ' + bad);
}
ok(exists('ui/kit.css'), 'ui/kit.css exists');
const kit = read('ui/kit.css');
checkCss(kit, 'ui/kit.css');
const kc = clean(kit);
for (const v of ['navy', 'navy-deep', 'slate', 'sky', 'mist', 'card', 'white', 'alert', 'sans', 'serif', 'tap', 'radius']) {
  ok(new RegExp('--' + v + '\\s*:').test(kc), 'custom property --' + v);
}
const sansStack = (kc.match(/--sans\s*:\s*([^;]+);/) || [])[1] || '';
ok(!/Century Gothic/i.test(sansStack), '--sans has no Century Gothic (renders wide on Windows PCs)');
ok(/^"Evolventa"/.test(sansStack.trim()) && /Segoe UI/.test(sansStack) && /-apple-system/.test(sansStack), '--sans: Evolventa, then Segoe UI / system fonts');
const literal = { navy: '082966', 'navy-deep': '001A4A', slate: '5B6478', sky: '8FA8CC', mist: 'D3DCE9', card: 'EEF1F7', white: 'FFFFFF', alert: '8C2F2F' };
for (const [k, hex] of Object.entries(literal)) {
  const m = kc.match(new RegExp('--' + k + '\\s*:\\s*#([0-9a-fA-F]{6})'));
  ok(m && m[1].toUpperCase() === hex, '--' + k + ' literal #' + hex);
}
const extra = [...new Set([...kc.matchAll(/(--[a-z][\w-]*)\s*:\s*#[0-9a-fA-F]{3,8}/g)].map(m => m[1].slice(2)))].filter(k => !literal[k]);
ok(!extra.length, 'the kit names the colours of the palette only: ' + extra.join(', '));
ok(/--radius\s*:\s*0\s*[;}]/.test(kc), '--radius is 0');
ok(/:focus-visible\s*{[^}]*outline:\s*2px solid #082966[^}]*outline-offset:\s*2px/i.test(kc), ':focus-visible rule');
for (const [, rule] of kc.matchAll(/(?:^|[}\s,])body\s*{([^}]*)}/g)) {
  for (const [, v] of rule.matchAll(/background(?:-color)?\s*:\s*([^;]+)/g)) ok(/^(#FFFFFF|var\(--white\))$/i.test(v.trim()), 'body background is white only: ' + v.trim());
}
const classes = ['kit-head', 'kit-brand', 'kit-rule', 'kit-tool', 'kit-spacer', 'kit-hbtn', 'kit-lang', 'kit-burger', 'kit-shell-menu', 'kit-shell-panel', 'kit-tabs', 'kit-tab', 'kit-tabs-side', 'kit-top',
  'btn', 'primary', 'quiet', 'danger', 'big', 'lbl', 'title', 'h2', 'item', 'keynum', 'small', 'tbl', 'r',
  'tag', 'act', 'info', 'done', 'line', 'alert', 'band', 'panel-wrap', 'panel-scrim', 'panel',
  'modal-wrap', 'modal-scrim', 'modal', 'confirm', 'toast', 'err', 'notice', 'sr-only'];
for (const cl of classes) ok(new RegExp('\\.' + cl.replace('-', '\\-') + '(?![\\w-])').test(kc), 'class .' + cl);
const rule = sel => { const m = kc.match(new RegExp('(?:^|})\\s*' + sel.replace(/[.\\[\\]]/g, '\\$&') + '\\s*{([^}]*)}')); return m ? m[1] : ''; };
ok(/font:\s*normal 17px\/1\.35 var\(--serif\)/.test(rule('.item')), '.item is serif 17/1.35 normal weight');
ok(/height:\s*18px/.test(kc.match(/\.kit-brand img[^{]*{([^}]*)}/)[1]), 'header wordmark is 18px high (vector wordmark, no tagline)');
ok(/min-height:\s*48px/.test(rule('.kit-tab')) && /column-gap:\s*28px/.test(rule('.kit-tabs')), 'tabs 48px high, 28px gap');
ok(/flex-wrap:\s*wrap/.test(rule('.kit-tabs')) && !/overflow-x/.test(rule('.kit-tabs')) && !/\.top\.phone/.test(kc), 'the tab row wraps; no sideways tab row is left in the kit');
ok(/color:\s*var\(--white\)/.test(rule('.kit-staff')) && /font:\s*14px/.test(rule('.kit-staff')), '.kit-staff white 14px');
ok(/font:\s*13px\/1\.45/.test(rule('.band')), '.band text is 13px');
ok(/height:\s*48px/.test(rule('.tbl tbody tr')), 'table rows are 48px high (.tbl tbody tr)');
ok(/text-overflow:\s*ellipsis/.test(rule('.kit-staff')) && /max-width/.test(rule('.kit-staff')), '.kit-staff truncates with an ellipsis');
const z = sel => Number((rule(sel).match(/z-index:\s*(\d+)/) || [])[1]);
ok(z('.toast') > z('.modal-wrap') && z('.modal-wrap') > z('.panel-wrap'), '.toast stacks above modals, and modals above panels');
ok(/\[aria-current=["']?page["']?\]/.test(kc), 'aria-current page style');
ok(/\[aria-invalid=["']?true["']?\]/.test(kc), 'aria-invalid style');
// Fields (guideline v4, section 2): the border is seen, at least 3:1 on white; disabled stays mist, invalid alert; the focus
// ring is the page's own.
const contrast = hex => { const v = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 1.05 / (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] + 0.05); };
const hexOf = v => (/^#/.test(v) ? v.slice(1) : (kc.match(new RegExp('--' + v.slice(6, -1) + '\\s*:\\s*#([0-9a-fA-F]{6})')) || [])[1]);
for (const s of ['input, select, textarea', '.kit-choice-sel']) {
  const line = (rule(s).match(/border:\s*1px solid ([^;]+);/) || [])[1];
  ok(line && hexOf(line).toUpperCase() === '5B6478' && contrast(hexOf(line)) >= 3, 'the border of ' + s + ' is slate, at least 3:1 on white: ' + line);
}
ok(/border-color:\s*var\(--mist\)/.test(rule('input:disabled, select:disabled, textarea:disabled')), 'a disabled field keeps the mist border');
ok(/input\[aria-invalid="true"\][^{]*{[^}]*border-color:\s*var\(--alert\)/.test(kc), 'an invalid field keeps the alert border');
ok(!exists('ui/tools.js'), 'ui/tools.js is gone (its one function was unused)');
// The tool list: ui/registry.json is what hub_registry() returns (qa/registry-parity.sh compares them); the kit reads it.
const REG = JSON.parse(read('ui/registry.json'));
ok(Array.isArray(REG) && REG.length === 8, 'ui/registry.json has 8 entries');
ok(REG.map(t => t.id).join() === 'registry,inventory,crm,catalogue,tasks,performance,labels,access', 'registry ids, in order');
ok(REG.every(t => t.name && t.name.en && t.name.ru && t.short && t.short.en && t.short.ru && t.desc && t.art && /^(grey|hide)$/.test(t.no_right) && Array.isArray(t.aliases)), 'registry entry fields');
ok(exists('ui/registry.js') && exists('ui/inline_registry.py'), 'ui/registry.js and ui/inline_registry.py exist');
const regSrc = read('ui/registry.js');
ok(regSrc.split('/*__KIT_REGISTRY__*/[]').length === 2, 'the registry marker appears exactly once in ui/registry.js');
const builtIn = regSrc.replace('/*__KIT_REGISTRY__*/[]', JSON.stringify(REG));
// A tiny page: enough for the kit's bar and menu (ui/shell.js) to build the menu's list of tools, and for the tests to read it.
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.attrs = {}; this.kids = []; this.textContent = ''; this.hidden = false; this.className = ''; this.classList = { add() {} }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { this.kids.push(c); return c; }
  replaceChildren(...k) { this.kids = k; }
  addEventListener() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
  focus() {}
  contains() { return false; }
}
function world(stored) {
  const store = {};
  if (stored !== undefined) store.delardi_session = JSON.stringify(stored);
  const box = {
    document: { createElement: t => new El(t), addEventListener() {}, removeEventListener() {}, querySelector: () => null, documentElement: new El('html'), body: new El('body'), activeElement: null },
    queueMicrotask,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    window: { matchMedia: () => ({ matches: false }), addEventListener() {}, location: {} },
    location: { hash: '' }, fetch: () => Promise.reject(new Error('no network')), console,
  };
  box.store = store;
  vm.createContext(box);
  vm.runInContext(read('ui/hub.js') + '\n' + builtIn + '\n' + read('ui/shell.js'), box);
  box.run = code => vm.runInContext(code, box);
  // the Tools part of the kit's menu, as kitHeader and the open menu build it for the tool cur
  box.menu = (cur, lang) => {
    box.run('kitHeader({ tool: ' + JSON.stringify(cur) + ', lang: ' + JSON.stringify(lang || 'en') + ' }); kitShellOpen();');
    const tools = box.run('kitShell.panel').kids.find(k => k.getAttribute('data-part') === 'tools');
    box.run('kitMenuClose()');
    return tools.kids[1].kids.map(li => li.kids[0]);
  };
  return box;
}
const session = extra => Object.assign({ token: 't', name: 'ZzTest', expires_at: new Date(Date.now() + 3600000).toISOString(), tools: {} }, extra || {});
const ids = w => w.run('kitTools().map(t => t.id).join()');
let w = world();
ok(w.run('typeof KIT_TOOLS') === 'undefined', 'KIT_TOOLS (the hand-written list) is gone');
ok(ids(w) === REG.map(t => t.id).join(), 'no session: kitTools() has the 8 built-in entries');
w = world(session({ tools: { sales: true, stock: true } }));
ok(ids(w) === REG.map(t => t.id).join(), 'a session stored before go-live (no registry): the 8 built-in entries');
w = world(session({ registry: [] }));
ok(ids(w) === REG.map(t => t.id).join(), 'an empty stored registry: the built-in entries');
const ninth = { id: 'zzextra', aliases: [], name: { en: 'Zz Extra Tool', ru: 'Зз Доп' }, short: { en: 'ZzExtra', ru: 'ЗзДоп' }, desc: { en: 'd', ru: 'д' }, art: 'x.webp', no_right: 'grey' };
w = world(session({ registry: REG.concat([ninth]) }));
ok(ids(w).split(',').length === 9, 'a stored registry of 9 entries: 9 tools');
let m = w.menu('registry', 'en');
ok(m.length === 9 && m[8].textContent === 'ZzExtra' && m[8].getAttribute('href') === '../zzextra/', 'the ninth tool is in the menu by its short name, with no rebuild');
ok(w.menu('registry', 'ru')[8].textContent === 'ЗзДоп', 'the ninth tool in Russian');
w = world(session({ registry: REG.filter(t => t.id !== 'crm') }));
ok(!ids(w).split(',').includes('crm') && !w.menu('registry').some(n => n.textContent === 'CRM'), 'an entry missing from the stored list is not in the menu');
ok(w.run('kitTool("crm")') === null, 'kitTool of an entry missing from the stored list is null');
// A stored list is not trusted: ids and aliases are used in addresses.
const good = REG[2];
const bads = ['../../x', 'a/b', 'https://evil.example', 'Registry', 'abcdefghijklmnopqrstu', '', 'a', 'x y'];
for (const bad of bads) {
  w = world(session({ registry: [Object.assign({}, ninth, { id: bad }), good] }));
  ok(ids(w) === 'crm', 'a stored entry with the id ' + JSON.stringify(bad) + ' is ignored');
  ok(w.run('kitTool(' + JSON.stringify(bad) + ')') === null && w.run('kitToolHref(' + JSON.stringify(bad) + ", '', '')") === null, 'kitTool and kitToolHref of ' + JSON.stringify(bad) + ' are null, even with base empty');
  ok(!w.menu('crm').some(n => n.getAttribute('href') && !/^\.\.\/[a-z]{2,20}\/$/.test(n.getAttribute('href'))), 'no menu address from ' + JSON.stringify(bad));
}
w = world(session({ registry: [Object.assign({}, ninth, { id: '../../x' })] }));
ok(ids(w) === REG.map(t => t.id).join(), 'a stored list with no well-formed entry: the built-in copy');
w = world(session({ registry: [Object.assign({}, ninth, { aliases: ['zzold', '../x', 'A', 5, null, 'https://e.example'] })] }));
ok(w.run('kitTool("zzextra").aliases.join()') === 'zzold' && w.run('kitTool("zzold").id') === 'zzextra' && w.run('kitTool("../x")') === null && w.run('kitToolHref("https://e.example", "", "")') === null, 'a bad alias is dropped, the entry stays');
for (const [what, reg] of [['an object', { id: 'crm' }], ['a string', 'crm'], ['a number', 5], ['null', null], ['true', true]]) {
  w = world(session({ registry: reg }));
  ok(ids(w) === REG.map(t => t.id).join() && w.menu('registry').length === 8, 'a stored registry that is ' + what + ': the built-in copy');
}
w = world(session({ registry: [null, 5, 'crm', [], undefined, ninth] }));
ok(ids(w) === 'zzextra', 'null, numbers, strings and arrays inside the stored list are skipped');
w = world(session({ registry: [{ id: 'zzbare' }, { id: 'zzhalf', name: { en: 'Zz Half' }, short: 'x' }, { id: 'zzobj', name: { en: {}, ru: 7 }, short: { en: null } }] }));
ok(w.run('kitToolName("zzbare", "en")') === 'zzbare' && w.run('kitToolName("zzbare", "ru", true)') === 'zzbare', 'an entry with no name and no short still gives a usable name (the label)');
ok(w.run('kitToolName("zzhalf", "ru")') === 'Zz Half' && w.run('kitToolName("zzhalf", "en", true)') === 'Zz Half', 'a missing name falls back to the other language and the other kind of name');
ok(w.run('kitToolName("zzobj", "en")') === 'zzobj' && w.run('kitToolName("zzobj", "ru", true)') === 'zzobj' && !/object/.test(w.run('kitToolName("zzobj", "en")')), 'a name that is an object or a number is never shown');
ok(w.menu('zzbare').every(n => !/object/i.test(n.textContent) && n.textContent), 'the menu has a text for every entry');
w = world(); w.store.delardi_session = '{not json';
ok(ids(w) === REG.map(t => t.id).join() && w.run('kitHubAllowed("crm")') === true && w.menu('registry').length === 8, 'invalid JSON in the session: the built-in copy');
w = world(session({ tools: { registry: 'yes', inventory: 1, crm: null, catalogue: true } }));
ok(w.run('kitHubAllowed("registry")') === false && w.run('kitHubAllowed("inventory")') === false && w.run('kitHubAllowed("crm")') === false && w.run('kitHubAllowed("catalogue")') === true && w.run('kitHubAllowed("tasks")') === true, 'kitHubAllowed: only true allows; no entry is unknown');
w = world();
ok(w.run('kitTool("sales").id') === 'registry' && w.run('kitTool("registry").id') === 'registry', "kitTool('sales').id is 'registry'");
ok(w.run('kitTool("perf").id') === 'performance' && w.run('kitTool("nope")') === null && w.run('kitTool("")') === null && w.run('kitTool(undefined)') === null, 'kitTool: alias, unknown, empty, missing');
ok(w.run("kitToolName('perf', 'ru', true)") === 'Панель показателей', "kitToolName('perf', 'ru', true)");
ok(w.run("kitToolName('perf', 'ru')") === 'Показатели' && w.run("kitToolName('tasks', 'en')") === 'Tasks' && w.run("kitToolName('tasks', 'en', true)") === 'Task Manager', 'kitToolName short and full');
ok(w.run("kitToolName('nope', 'en')") === 'nope' && w.run("kitToolName('nope', 'ru', true)") === 'nope', 'kitToolName of an unknown label is the label');
ok(w.run("kitToolHref('stock', '#/x')") === '../inventory/#/x', "kitToolHref('stock', '#/x')");
ok(w.run("kitToolHref('crm')") === '../crm/' && w.run("kitToolHref('crm', '', './')") === './crm/' && w.run("kitToolHref('nope')") === null, 'kitToolHref: default base, base given, unknown');
for (const t of REG) {
  ok(w.run('kitToolName(' + JSON.stringify(t.id) + ", 'en', true)") === t.name.en && w.run('kitToolName(' + JSON.stringify(t.id) + ", 'ru')") === t.short.ru, 'names of ' + t.id + ' are those of the registry');
  for (const a of t.aliases) ok(w.run('kitTool(' + JSON.stringify(a) + ').id') === t.id, 'alias ' + a + ' of ' + t.id);
}
// The menu
w = world();
m = w.menu('sales', 'en');
ok(m.map(n => n.textContent).join('|') === REG.map(t => t.short.en).join('|'), 'the menu lists every tool by its short name (no session)');
ok(m[0].getAttribute('aria-current') === 'page' && m[0].tagName === 'SPAN' && m.slice(1).every(n => n.tagName === 'A'), 'the current tool (by its old label) is not a link; the others are');
ok(m[1].getAttribute('href') === '../inventory/', 'menu links use the id');
ok(w.menu('performance', 'ru').map(n => n.textContent).join('|') === REG.map(t => t.short.ru).join('|'), 'the menu in Russian');
const lookAt = tools => { const ww = world(session({ tools })); return ww.menu('registry', 'en'); };
m = lookAt({ registry: true, inventory: true, crm: true, catalogue: true, tasks: true, performance: true, labels: true, access: true });
ok(m.some(n => n.textContent === 'Access' && n.tagName === 'A'), 'the menu lists Access for a person with the right');
m = lookAt({ registry: true, inventory: true, crm: true, catalogue: true, tasks: true, performance: true, labels: true, access: false });
const acc = m.find(n => n.textContent.startsWith('Access'));
ok(m.length === 8 && acc && acc.tagName === 'SPAN' && acc.getAttribute('href') === null && acc.getAttribute('aria-disabled') === 'true' && acc.title === 'No access', 'the menu lists Access greyed without the right, no link, and says why (no_right: grey, since wave 6)');
{ // a tool whose row says hide is still left out without the right, and is there with it
  const hidden = REG.concat([Object.assign({}, ninth, { no_right: 'hide' })]);
  const names = zzextra => world(session({ registry: hidden, tools: { zzextra } })).menu('registry', 'en').map(n => n.textContent);
  ok(names(false).length === 8 && !names(false).includes('ZzExtra') && names(true).includes('ZzExtra'), 'a tool with no_right hide is not listed without the right');
}
m = lookAt({ registry: true, inventory: false, crm: true, catalogue: true, tasks: true, performance: false, labels: true, access: false });
const grey = m.filter(n => n.getAttribute('aria-disabled'));
ok(grey.map(n => n.textContent).join() === 'Inventory,Performance,Access' && grey.every(n => n.tagName === 'SPAN' && n.getAttribute('href') === null), 'a greyed entry is listed, is not a link');
m = lookAt({ sales: true, stock: false, perf: false, crm: true });
ok(m.find(n => n.textContent === 'Inventory').getAttribute('aria-disabled') && m.find(n => n.textContent === 'Performance').getAttribute('aria-disabled'), 'a session stored before go-live (old keys only) greys by the alias entries');
// kitHubAllowed through aliases
w = world(session({ tools: { stock: false, sales: true } }));
ok(w.run("kitHubAllowed('inventory')") === false && w.run("kitHubAllowed('stock')") === false && w.run("kitHubAllowed('registry')") === true && w.run("kitHubAllowed('sales')") === true, 'kitHubAllowed falls back to the alias entries');
w = world(session({ tools: { inventory: true, stock: false } }));
ok(w.run("kitHubAllowed('stock')") === true, 'kitHubAllowed: the id entry wins over the alias entry');
ok(w.run("kitHubAllowed('crm')") === true && w.run("kitHubAllowed('zzunknown')") === true, 'kitHubAllowed: no entry at all counts as yes');
// hub.js: labels resolved to the id
w = world();
ok(w.run("kitHubNext('sales')").startsWith('next=registry') && w.run("kitHubNext('perf', 'idle')") === 'next=performance&why=idle' && w.run("kitHubNext('access')") === 'next=access', "kitHubNext('sales') starts with next=registry");
w = world(session({ registry: REG, tools: { crm: true } }));
w.run("kitHubWrite({ token: 't2', name: 'ZzTest', expires_at: '2099-01-01T00:00:00Z', tools: { crm: true } })");
ok(JSON.parse(w.store.delardi_session).registry.length === 8 && JSON.parse(w.store.delardi_session).token === 't2', 'kitHubWrite keeps the stored registry when the new session has none');
w.run("kitHubWrite({ token: 't3', name: 'ZzTest', expires_at: '2099-01-01T00:00:00Z', tools: {}, registry: [" + JSON.stringify(ninth) + "] })");
ok(JSON.parse(w.store.delardi_session).registry.length === 1, 'kitHubWrite stores a new registry when it is given');
w = world();
w.run("kitHubWrite({ token: 't4', name: 'ZzTest', expires_at: '2099-01-01T00:00:00Z', tools: {} })");
ok(!('registry' in JSON.parse(w.store.delardi_session)) || JSON.parse(w.store.delardi_session).registry === undefined, 'no registry given and none stored: none is invented');
const sandbox = world();
// the old drop-down (kitToolsMenu, kitCloseMenus) and phone menu (kitPhoneMenu) are gone, with their styles: the kit's
// bar and menu (ui/shell.js) are the only ones
ok(sandbox.run('typeof kitToolsMenu') === 'undefined' && sandbox.run('typeof kitPhoneMenu') === 'undefined' && sandbox.run('typeof kitCloseMenus') === 'undefined', 'kitToolsMenu, kitPhoneMenu and kitCloseMenus are gone');
ok(!/\.kit-menu\b|\.kit-tool-wrap|data-kit-menu|\.head-panel|\.head-menu|\.head-scrim|\.head-close|\.menu-btn/.test(read('ui/kit.css')), 'ui/kit.css has none of their styles (.kit-menu, .kit-tool-wrap, .head-panel, .head-menu, .menu-btn)');
ok(/\.kit-shell-panel \{[^}]*right: 0;[^}]*\}/.test(read('ui/kit.css')) && /@keyframes head-panel-in/.test(read('ui/kit.css')) && /\.menu-bars \{/.test(read('ui/kit.css')), 'the kit\'s menu is a panel on the right edge, sliding in; the burger has its lines');
// ---- the way back to another tool's page (ui/back.js): the two halves, on a small history of its own
// A tab: a list of history entries ({ href, state }) and a place in it, the tab's sessionStorage, and how the page on
// screen was opened. page(type) starts a page there (a new script world, as a load does), with ui/hub.js, unsaved.js and back.js.
function backTab() {
  const tab = { entries: [{ href: 'https://t.example/crm/#DLD-0003', state: null }], at: 0, ss: {}, went: [], assigned: [] };
  tab.page = (type, extra) => {
    const here = () => tab.entries[tab.at];
    const box = {
      console, setTimeout, clearTimeout,
      sessionStorage: { getItem: k => (k in tab.ss ? tab.ss[k] : null), setItem: (k, v) => { tab.ss[k] = String(v); }, removeItem: k => { delete tab.ss[k]; } },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      performance: { getEntriesByType: () => [{ type: type || 'navigate' }] },
      history: {
        get length() { return tab.entries.length; },
        get state() { return here().state; },
        replaceState(st, t, href) { tab.entries[tab.at] = { href: href || here().href, state: st === undefined ? null : JSON.parse(JSON.stringify(st)) }; },
        pushState(st, t, href) { tab.entries.length = tab.at + 1; tab.entries.push({ href: href || here().href, state: JSON.parse(JSON.stringify(st)) }); tab.at++; },
        go(n) { tab.went.push(n); },
        back() { tab.went.push(-1); },
      },
      location: { get href() { return here().href; }, get hash() { const i = here().href.indexOf('#'); return i < 0 ? '' : here().href.slice(i); },
        assign(to) { tab.assigned.push(to); tab.entries.length = tab.at + 1; tab.entries.push({ href: to, state: null }); tab.at++; },
        replace(to) { tab.replaced = to; } },
      window: { matchMedia: () => ({ matches: false }), addEventListener() {} },
      document: { addEventListener() {}, removeEventListener() {}, activeElement: null, get referrer() { return tab.referrer || ''; } },
      fetch: () => Promise.reject(new Error('no network')),
    };
    vm.createContext(box);
    vm.runInContext(read('ui/hub.js') + '\n' + read('ui/unsaved.js') + '\n' + read('ui/back.js') + '\n' + (extra || ''), box);
    box.run = code => vm.runInContext(code, box);
    return box;
  };
  // a link element, as far as kitBackLink reads it
  tab.link = (box, href, target) => {
    const a = { href, on: null, getAttribute: k => (k === 'target' ? target || null : null), addEventListener(t, f) { this.on = f; } };
    box.a = a;
    a.click = mod => { const e = Object.assign({ button: 0, defaultPrevented: false, prevented: false, preventDefault() { this.prevented = true; } }, mod); a.on(e); return e; };
    return a;
  };
  return tab;
}
const tick = () => new Promise(r => setTimeout(r, 0));
(async () => {
  const CAT = 'https://t.example/catalogue/#/model/zz-1?v=zz-1a';
  ok(exists('ui/back.js'), 'ui/back.js exists');
  for (const t of ['access', 'catalogue', 'crm', 'inventory', 'labels', 'performance', 'registry', 'tasks', 'home']) {
    const b = read(t + '/src/build.py');
    ok(b.split('\n').some(l => l.indexOf("unsaved.js'") >= 0 && l.indexOf("unsaved.js'") < l.indexOf("back.js'") && l.indexOf("back.js'") < l.indexOf("shell.js'")), t + '/src/build.py inlines ui/back.js after unsaved.js and before shell.js');
  }
  // the departure: a plain click writes the mark and follows the link in the same tab
  let tab = backTab(), src = tab.page();
  let a = tab.link(src, CAT);
  src.run("kitBackLink(a, { from: 'crm', thing: 'client', lang: 'en', keep: () => ({ id: 'DLD-0003', tab: 'purchases' }) })");
  let e = a.click();
  await tick(); await tick(); await tick();
  let mark = JSON.parse(tab.ss.delardi_back || 'null');
  ok(e.prevented && tab.assigned.join() === CAT, 'kitBackLink: a plain click follows the link in the same tab');
  ok(mark && mark.from === 'crm' && mark.thing === 'client' && mark.to === CAT && mark.len === 2 && mark.steps === 1 && typeof mark.at === 'number' && mark.ref === 'https://t.example/crm/#DLD-0003', 'kitBackLink: the mark names the tool, the thing, the address, the page left and the history length there');
  ok(JSON.parse(tab.ss.delardi_back_left).keep.tab === 'purchases', 'kitBackLink: what keep() gives is put aside for the return');
  // the arrival: the page that opens reads the mark once and writes the way back into its own history entry
  let dst = tab.page('navigate');
  ok(dst.run('JSON.stringify(kitBackHere())') === '{"from":"crm","thing":"client","steps":1}', 'arrival with the mark: the way back is found');
  ok(!('delardi_back' in tab.ss) && tab.entries[1].state.kitBack.thing === 'client', 'arrival: the mark is used up and the way back is in the history entry');
  ok(dst.run("kitBackLabel('en')") === 'Back to client' && dst.run("kitBackLabel('ru')") === 'Назад к клиенту', 'arrival: "Back to client" / «Назад к клиенту»');
  ok((await dst.run("kitBackGo('en')")) === true && tab.went.join() === '-1', 'kitBackGo: one step back in the history');
  // a refresh of that entry: the page before it is still the one left, so the way back is still true
  dst = tab.page('reload');
  ok(dst.run('kitBackHere()') !== null && dst.run("kitBackLabel('ru')") === 'Назад к клиенту', 'a refresh of the entry opened from the link keeps its way back');
  // one step further inside the tool: a new entry, the normal Back
  dst.run("history.pushState(null, '', 'https://t.example/catalogue/#/list')");
  ok(dst.run('kitBackHere()') === null && dst.run("kitBackLabel('en')") === 'Back', 'a step further inside the tool: no way back, plain "Back"');
  ok((await dst.run("kitBackGo('en')")) === false && tab.went.join() === '-1', 'kitBackGo with no way back does nothing and says so');
  tab.at = 1;
  ok(dst.run('kitBackHere()') !== null, 'back on the entry opened from the link: its way back again');
  // the steps a tool or the unsaved guard pushes over the entry carry it, one step longer
  dst.run("history.pushState(kitBackState({ crm: 'card', depth: 1 }, kitBackHere(), 1), '', location.href)");
  ok(dst.run('JSON.stringify(history.state)') === '{"crm":"card","depth":1,"kitBack":{"from":"crm","thing":"client","steps":2}}', 'kitBackState carries the way back one step further');
  tab.went.length = 0;
  ok((await dst.run("kitBackGo('en')")) === true && tab.went.join() === '-2', 'kitBackGo from a carried step: two steps back');
  ok(dst.run("JSON.stringify(kitBackState({ a: 1 }, null, 1))") === '{"a":1}', 'kitBackState with no way back leaves the state as it is');
  tab.at = 1; tab.entries.length = 2;
  dst = tab.page('reload', "kitUnsaved(() => true); kitUnsavedBack({ lang: 'en' });");
  await new Promise(r => setTimeout(r, 20));
  ok(tab.entries.length === 3 && tab.entries[2].state.kitUnsavedGuard === 1 && tab.entries[2].state.kitBack.steps === 2, 'the unsaved guard step carries the way back (two steps)');
  // no mark, or a mark that does not fit: never a false "Back to client"
  const cold = (what, set, type, referrer) => {
    const t = backTab();
    t.entries.push({ href: CAT, state: null }); t.at = 1;
    t.ss.delardi_back = JSON.stringify(Object.assign({ from: 'crm', thing: 'client', steps: 1, to: CAT, len: 2, at: Date.now() }, set));
    if (set === null) delete t.ss.delardi_back;
    t.referrer = referrer || '';
    const p = t.page(type || 'navigate');
    ok(p.run('kitBackHere()') === null && p.run("kitBackLabel('en')") === 'Back' && !('delardi_back' in t.ss) && t.entries[1].state === null, what + ': no way back, and the mark is thrown away');
  };
  cold('a direct link (no mark)', null);
  cold('a mark for another address', { to: CAT + 'x' });
  cold('a mark for a shorter history than the page has', { len: 1 });
  cold('a mark from a page that is not the one before (the browser names another)', { ref: 'https://t.example/crm/#DLD-0003' }, 'navigate', 'https://t.example/tasks/');
  cold('a mark with a malformed page left', { ref: 7 });
  cold('an old mark', { at: Date.now() - 11 * 60 * 1000 });
  cold('a mark with no time', { at: undefined });
  cold('a refresh with a mark left over', {}, 'reload');
  cold('Back or Forward onto the address with a mark left over', {}, 'back_forward');
  cold('a mark that names no tool', { from: '../x' });
  cold('a mark with more steps than the history has', { steps: 2 });
  cold('a mark kept over the sign-in, 31 minutes old', { kept: 1, at: Date.now() - 31 * 60 * 1000 });
  cold('a mark kept over the sign-in with no time', { kept: 1, at: undefined });
  cold('a mark kept over the sign-in for another history length', { kept: 1, len: 3 });
  // the second trip: after "Back to client" the page left keeps the step ahead of it, so the same link replaces that
  // step and the history does not grow
  tab = backTab(); src = tab.page(); a = tab.link(src, CAT);
  src.run("kitBackLink(a, { from: 'crm', thing: 'client', lang: 'en' })");
  a.click(); await tick(); await tick();
  dst = tab.page('navigate');
  ok(dst.run("kitBackLabel('en')") === 'Back to client' && (await dst.run("kitBackGo('en')")) === true, 'two trips: the first has Back to client, and goes back');
  tab.at = 0;                                                        // history.go(-1): the client's page again, the model's step still ahead
  src = tab.page('back_forward'); a = tab.link(src, CAT);
  src.run("kitBackLink(a, { from: 'crm', thing: 'client', lang: 'en' })");
  a.click(); await tick(); await tick();
  mark = JSON.parse(tab.ss.delardi_back || 'null');
  ok(tab.entries.length === 2 && tab.at === 1 && mark && mark.len === 3, 'two trips: the second click replaces the step ahead (the history stays 2 long, the mark allows 3)');
  dst = tab.page('navigate');
  ok(dst.run('JSON.stringify(kitBackHere())') === '{"from":"crm","thing":"client","steps":1}' && dst.run("kitBackLabel('ru')") === 'Назад к клиенту', 'two trips: the second arrival has Back to client again');
  ok((await dst.run("kitBackGo('en')")) === true && tab.went.join() === '-1,-1', 'two trips: and it goes one step back');
  // a browser that has stopped counting (50 steps: the home-screen app never starts a new history): the click drops the
  // oldest step, the history stays 50 long, and one step back is still the page left
  tab = backTab(); tab.entries = Array.from({ length: 49 }, (_, i) => ({ href: 'https://t.example/crm/#s' + i, state: null })).concat([{ href: CAT, state: null }]); tab.at = 49;
  tab.ss.delardi_back = JSON.stringify({ from: 'crm', thing: 'client', steps: 1, to: CAT, len: 51, at: Date.now(), ref: 'https://t.example/crm/#s48' });
  dst = tab.page('navigate');
  ok(dst.run('history.length') === 50 && dst.run('JSON.stringify(kitBackHere())') === '{"from":"crm","thing":"client","steps":1}', 'at the 50-step limit: the way back is still found, one step');
  // the page before, when the browser names it: the same page (its #part is not sent) fits
  tab = backTab(); tab.entries.push({ href: CAT, state: null }); tab.at = 1; tab.referrer = 'https://t.example/crm/';
  tab.ss.delardi_back = JSON.stringify({ from: 'crm', thing: 'client', steps: 1, to: CAT, len: 2, at: Date.now(), ref: 'https://t.example/crm/#DLD-0003' });
  ok(tab.page('navigate').run("kitBackLabel('en')") === 'Back to client', 'the browser names the page left (without its #part): the way back is found');
  // an unknown thing is the plain word; a broken history entry is no way back
  tab = backTab(); tab.entries.push({ href: CAT, state: null }); tab.at = 1;
  tab.ss.delardi_back = JSON.stringify({ from: 'zz', thing: '<b>', steps: 1, to: CAT, len: 2, at: Date.now() });
  dst = tab.page();
  ok(dst.run('kitBackHere().thing') === 'back' && dst.run("kitBackLabel('en')") === 'Back' && dst.run("kitBackLabel('ru')") === 'Назад', 'an unknown thing: the way back with the plain "Back" / «Назад»');
  for (const [thing, en, ru] of [['piece', 'Back to piece', 'Назад к изделию'], ['model', 'Back to model', 'Назад к модели'], ['ticket', 'Back to ticket', 'Назад к чеку'], ['task', 'Back to task', 'Назад к задаче']]) {
    ok(dst.run("kitBackLabel('en', { from: 'zz', thing: '" + thing + "' })") === en && dst.run("kitBackLabel('ru', { from: 'zz', thing: '" + thing + "' })") === ru, 'label: ' + en + ' / ' + ru);
  }
  tab.entries[1].state = { kitBack: { from: 'crm', thing: 'client', steps: 7 } };
  ok(dst.run('kitBackHere()') === null, 'a history entry that asks for more steps than there are: no way back');
  tab.entries[1].state = { kitBack: 'client' };
  ok(dst.run('kitBackHere()') === null, 'a history entry with a malformed way back: none');
  // a modified click and a link with a target are the browser's: no mark
  tab = backTab(); src = tab.page(); a = tab.link(src, CAT);
  src.run("kitBackLink(a, { from: 'crm', thing: 'client', lang: 'en' })");
  e = a.click({ ctrlKey: true }); await tick(); await tick();
  ok(!e.prevented && !tab.assigned.length && !('delardi_back' in tab.ss), 'a Ctrl-click is left to the browser, with no mark');
  a = tab.link(src, CAT, '_blank'); src.run("kitBackLink(a, { from: 'crm', thing: 'client', lang: 'en' })");
  e = a.click(); await tick(); await tick();
  ok(!e.prevented && !tab.assigned.length && !('delardi_back' in tab.ss), 'a link with target="_blank" is left to the browser, with no mark');
  // before() can refuse; unsaved typing asks first
  a = tab.link(src, CAT); src.run("kitBackLink(a, { from: 'crm', thing: 'client', lang: 'en', before: () => false })");
  a.click(); await tick(); await tick(); await tick();
  ok(!tab.assigned.length && !('delardi_back' in tab.ss), 'before() says no: the page stays, with no mark');
  src.run("var asked = 0; kitUnsavedAsk = function (lang) { asked++; return Promise.resolve(false); };");
  a = tab.link(src, CAT); src.run("kitBackLink(a, { from: 'crm', thing: 'client', lang: 'ru' })");
  a.click(); await tick(); await tick(); await tick();
  ok(src.run('asked') === 1 && !tab.assigned.length && !('delardi_back' in tab.ss), 'unsaved typing: the question is asked, Stay keeps the page and writes no mark');
  // the sign-in: the entry is replaced on the way out and on the return; the way back is kept for the returning page
  tab = backTab(); tab.entries.push({ href: CAT, state: { kitBack: { from: 'crm', thing: 'client', steps: 1 } } }); tab.at = 1;
  dst = tab.page('reload');
  dst.run("kitHubHome('next=catalogue')");
  ok(tab.replaced === '../?next=catalogue' && JSON.parse(tab.ss.delardi_back).kept === 1 && JSON.parse(tab.ss.delardi_back).to === CAT && Math.abs(Date.now() - JSON.parse(tab.ss.delardi_back).at) < 5000, 'the sign-in takes the page away: the way back is kept in the mark, with its time');
  tab.entries[1] = { href: CAT, state: null };
  dst = tab.page('navigate');
  ok(dst.run("kitBackLabel('ru')") === 'Назад к клиенту' && dst.run('kitBackHere().steps') === 1, 'the page that returns from the sign-in has its way back again');
  tab.entries[1] = { href: CAT, state: null };
  tab.ss.delardi_back = JSON.stringify({ from: 'crm', thing: 'client', steps: 1, to: CAT, len: 2, kept: 1, at: Date.now() - 29 * 60 * 1000 });
  ok(tab.page('navigate').run("kitBackLabel('en')") === 'Back to client', 'a sign-in that took 29 minutes: the way back is still there');
  tab = backTab(); tab.entries.push({ href: CAT, state: { kitBack: { from: 'crm', thing: 'client', steps: 1 } } }); tab.at = 1;
  dst = tab.page('reload');
  dst.run("kitHubNoPlace(); kitHubHome('next=catalogue')");
  ok(!('delardi_back' in tab.ss), 'Lock (no place carried): no way back is kept');
  // the return: what keep() put aside is given once, only to the page opened by Back at the address left
  const ret = (type, href) => {
    const t = backTab();
    t.ss.delardi_back_left = JSON.stringify({ href: href || t.entries[0].href, keep: { id: 'DLD-0003', tab: 'purchases' } });
    const p = t.page(type);
    const first = p.run('JSON.stringify(kitBackReturned())'), second = p.run('JSON.stringify(kitBackReturned())');
    return [first, second, 'delardi_back_left' in t.ss];
  };
  let r = ret('back_forward');
  ok(r[0] === '{"id":"DLD-0003","tab":"purchases"}' && r[1] === 'null' && r[2] === false, 'kitBackReturned: after Back, what was put aside, once');
  ok(ret('navigate')[0] === 'null' && ret('reload')[0] === 'null' && ret('navigate')[2] === false, 'kitBackReturned: a link or a refresh gets nothing, and it is dropped');
  r = ret('back_forward', 'https://t.example/crm/#DLD-0004');
  ok(r[0] === 'null' && r[2] === true, 'kitBackReturned: another address gets nothing, and what that page put aside stays for it');
  r = ret('navigate', 'https://t.example/tasks/#/task/7');
  ok(r[0] === 'null' && r[2] === true, 'kitBackReturned: the page a link opened leaves the source page\'s record alone');
  finish();
})().catch(err => { console.error('FAIL: ' + (err && err.stack || err)); process.exit(1); });
function finish() {
if (!process.env.KIT_ONLY) {
  for (const page of KIT_PAGES) {
    ok(exists(page), page + ' exists');
    for (const [, css] of read(page).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) checkCss(css, page);
  }
}
console.log(checks + ' kit checks passed');
}
