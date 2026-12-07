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
const literal = { page: 'FFFFFF', surface: 'FFFFFF', 'surface-2': 'EEF1F7', ink: '001A4A', 'ink-2': '5B6478', muted: '5B6478', line: 'D3DCE9', grid: 'D3DCE9', border: 'D3DCE9', focus: '082966', critical: '8C2F2F' };
for (const [k, hex] of Object.entries(literal)) {
  const m = kc.match(new RegExp('--' + k + '\\s*:\\s*#([0-9a-fA-F]{6})'));
  ok(m && m[1].toUpperCase() === hex, '--' + k + ' literal #' + hex);
}
ok(/--radius\s*:\s*0\s*[;}]/.test(kc), '--radius is 0');
ok(/:focus-visible\s*{[^}]*outline:\s*2px solid #082966[^}]*outline-offset:\s*2px/i.test(kc), ':focus-visible rule');
for (const [, rule] of kc.matchAll(/(?:^|[}\s,])body\s*{([^}]*)}/g)) {
  for (const [, v] of rule.matchAll(/background(?:-color)?\s*:\s*([^;]+)/g)) ok(/^(#FFFFFF|var\(--(white|page)\))$/i.test(v.trim()), 'body background is white only: ' + v.trim());
}
const classes = ['kit-head', 'kit-brand', 'kit-rule', 'kit-tool', 'kit-spacer', 'kit-hbtn', 'kit-lang', 'kit-burger', 'kit-shell-menu', 'kit-shell-panel', 'kit-tabs', 'kit-tab',
  'btn', 'primary', 'quiet', 'danger', 'big', 'lbl', 'title', 'h2', 'item', 'keynum', 'small', 'tbl', 'r',
  'tag', 'act', 'info', 'done', 'line', 'alert', 'band', 'panel-wrap', 'panel-scrim', 'panel',
  'modal-wrap', 'modal-scrim', 'modal', 'confirm', 'toast', 'err', 'notice', 'sr-only'];
for (const cl of classes) ok(new RegExp('\\.' + cl.replace('-', '\\-') + '(?![\\w-])').test(kc), 'class .' + cl);
const rule = sel => { const m = kc.match(new RegExp('(?:^|})\\s*' + sel.replace(/[.\\[\\]]/g, '\\$&') + '\\s*{([^}]*)}')); return m ? m[1] : ''; };
ok(/font:\s*normal 17px\/1\.35 var\(--serif\)/.test(rule('.item')), '.item is serif 17/1.35 normal weight');
ok(/height:\s*18px/.test(kc.match(/\.kit-brand img[^{]*{([^}]*)}/)[1]), 'header wordmark is 18px high (vector wordmark, no tagline)');
ok(/min-height:\s*48px/.test(rule('.kit-tab')) && /gap:\s*28px/.test(rule('.kit-tabs')), 'tabs 48px high, 28px gap');
ok(/color:\s*var\(--white\)/.test(rule('.kit-staff')) && /font:\s*14px/.test(rule('.kit-staff')), '.kit-staff white 14px');
ok(/font:\s*13px\/1\.45/.test(rule('.band')), '.band text is 13px');
ok(/height:\s*48px/.test(rule('.tbl tbody tr')), 'table rows are 48px high (.tbl tbody tr)');
ok(/text-overflow:\s*ellipsis/.test(rule('.kit-staff')) && /max-width/.test(rule('.kit-staff')), '.kit-staff truncates with an ellipsis');
const z = sel => Number((rule(sel).match(/z-index:\s*(\d+)/) || [])[1]);
ok(z('.toast') > z('.modal-wrap') && z('.modal-wrap') > z('.panel-wrap'), '.toast stacks above modals, and modals above panels');
ok(/\[aria-current=["']?page["']?\]/.test(kc), 'aria-current page style');
ok(/\[aria-invalid=["']?true["']?\]/.test(kc), 'aria-invalid style');
ok(exists('ui/tools.js'), 'ui/tools.js exists');
// The tool list: ui/registry.json is what hub_registry() returns (qa/registry-parity.sh compares them); the kit reads it.
const REG = JSON.parse(read('ui/registry.json'));
ok(Array.isArray(REG) && REG.length === 7, 'ui/registry.json has 7 entries');
ok(REG.map(t => t.id).join() === 'registry,inventory,crm,catalogue,tasks,performance,access', 'registry ids, in order');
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
    document: { createElement: t => new El(t), addEventListener() {}, removeEventListener() {}, body: new El('body'), activeElement: null },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    window: { matchMedia: () => ({ matches: false }), addEventListener() {}, location: {} },
    location: { hash: '' }, fetch: () => Promise.reject(new Error('no network')), console,
  };
  box.store = store;
  vm.createContext(box);
  vm.runInContext(read('ui/hub.js') + '\n' + builtIn + '\n' + read('ui/tools.js') + '\n' + read('ui/shell.js'), box);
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
ok(w.run('typeof KIT_TOOLS') === 'undefined' && !/KIT_TOOLS/.test(read('ui/tools.js')), 'KIT_TOOLS (the hand-written list) is gone');
ok(ids(w) === REG.map(t => t.id).join(), 'no session: kitTools() has the 7 built-in entries');
w = world(session({ tools: { sales: true, stock: true } }));
ok(ids(w) === REG.map(t => t.id).join(), 'a session stored before go-live (no registry): the 7 built-in entries');
w = world(session({ registry: [] }));
ok(ids(w) === REG.map(t => t.id).join(), 'an empty stored registry: the built-in entries');
const eighth = { id: 'zzextra', aliases: [], name: { en: 'Zz Extra Tool', ru: 'Зз Доп' }, short: { en: 'ZzExtra', ru: 'ЗзДоп' }, desc: { en: 'd', ru: 'д' }, art: 'x.webp', no_right: 'grey' };
w = world(session({ registry: REG.concat([eighth]) }));
ok(ids(w).split(',').length === 8, 'a stored registry of 8 entries: 8 tools');
let m = w.menu('registry', 'en');
ok(m.length === 8 && m[7].textContent === 'ZzExtra' && m[7].getAttribute('href') === '../zzextra/', 'the eighth tool is in the menu by its short name, with no rebuild');
ok(w.menu('registry', 'ru')[7].textContent === 'ЗзДоп', 'the eighth tool in Russian');
w = world(session({ registry: REG.filter(t => t.id !== 'crm') }));
ok(!ids(w).split(',').includes('crm') && !w.menu('registry').some(n => n.textContent === 'CRM'), 'an entry missing from the stored list is not in the menu');
ok(w.run('kitTool("crm")') === null, 'kitTool of an entry missing from the stored list is null');
// A stored list is not trusted: ids and aliases are used in addresses.
const good = REG[2];
const bads = ['../../x', 'a/b', 'https://evil.example', 'Registry', 'abcdefghijklmnopqrstu', '', 'a', 'x y'];
for (const bad of bads) {
  w = world(session({ registry: [Object.assign({}, eighth, { id: bad }), good] }));
  ok(ids(w) === 'crm', 'a stored entry with the id ' + JSON.stringify(bad) + ' is ignored');
  ok(w.run('kitTool(' + JSON.stringify(bad) + ')') === null && w.run('kitToolHref(' + JSON.stringify(bad) + ", '', '')") === null, 'kitTool and kitToolHref of ' + JSON.stringify(bad) + ' are null, even with base empty');
  ok(!w.menu('crm').some(n => n.getAttribute('href') && !/^\.\.\/[a-z]{2,20}\/$/.test(n.getAttribute('href'))), 'no menu address from ' + JSON.stringify(bad));
}
w = world(session({ registry: [Object.assign({}, eighth, { id: '../../x' })] }));
ok(ids(w) === REG.map(t => t.id).join(), 'a stored list with no well-formed entry: the built-in copy');
w = world(session({ registry: [Object.assign({}, eighth, { aliases: ['zzold', '../x', 'A', 5, null, 'https://e.example'] })] }));
ok(w.run('kitTool("zzextra").aliases.join()') === 'zzold' && w.run('kitTool("zzold").id') === 'zzextra' && w.run('kitTool("../x")') === null && w.run('kitToolHref("https://e.example", "", "")') === null, 'a bad alias is dropped, the entry stays');
for (const [what, reg] of [['an object', { id: 'crm' }], ['a string', 'crm'], ['a number', 5], ['null', null], ['true', true]]) {
  w = world(session({ registry: reg }));
  ok(ids(w) === REG.map(t => t.id).join() && w.menu('registry').length === 7, 'a stored registry that is ' + what + ': the built-in copy');
}
w = world(session({ registry: [null, 5, 'crm', [], undefined, eighth] }));
ok(ids(w) === 'zzextra', 'null, numbers, strings and arrays inside the stored list are skipped');
w = world(session({ registry: [{ id: 'zzbare' }, { id: 'zzhalf', name: { en: 'Zz Half' }, short: 'x' }, { id: 'zzobj', name: { en: {}, ru: 7 }, short: { en: null } }] }));
ok(w.run('kitToolName("zzbare", "en")') === 'zzbare' && w.run('kitToolName("zzbare", "ru", true)') === 'zzbare', 'an entry with no name and no short still gives a usable name (the label)');
ok(w.run('kitToolName("zzhalf", "ru")') === 'Zz Half' && w.run('kitToolName("zzhalf", "en", true)') === 'Zz Half', 'a missing name falls back to the other language and the other kind of name');
ok(w.run('kitToolName("zzobj", "en")') === 'zzobj' && w.run('kitToolName("zzobj", "ru", true)') === 'zzobj' && !/object/.test(w.run('kitToolName("zzobj", "en")')), 'a name that is an object or a number is never shown');
ok(w.menu('zzbare').every(n => !/object/i.test(n.textContent) && n.textContent), 'the menu has a text for every entry');
w = world(); w.store.delardi_session = '{not json';
ok(ids(w) === REG.map(t => t.id).join() && w.run('kitHubAllowed("crm")') === true && w.menu('registry').length === 7, 'invalid JSON in the session: the built-in copy');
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
m = lookAt({ registry: true, inventory: true, crm: true, catalogue: true, tasks: true, performance: true, access: true });
ok(m.some(n => n.textContent === 'Access' && n.tagName === 'A'), 'the menu lists Access for a person with the right');
m = lookAt({ registry: true, inventory: true, crm: true, catalogue: true, tasks: true, performance: true, access: false });
ok(!m.some(n => n.textContent === 'Access') && m.length === 6, 'the menu does not list Access at all without the right (no_right: hide)');
m = lookAt({ registry: true, inventory: false, crm: true, catalogue: true, tasks: true, performance: false, access: false });
const grey = m.filter(n => n.getAttribute('aria-disabled'));
ok(grey.map(n => n.textContent).join() === 'Inventory,Performance' && grey.every(n => n.tagName === 'SPAN' && n.getAttribute('href') === null), 'a greyed entry is listed, is not a link');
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
ok(JSON.parse(w.store.delardi_session).registry.length === 7 && JSON.parse(w.store.delardi_session).token === 't2', 'kitHubWrite keeps the stored registry when the new session has none');
w.run("kitHubWrite({ token: 't3', name: 'ZzTest', expires_at: '2099-01-01T00:00:00Z', tools: {}, registry: [" + JSON.stringify(eighth) + "] })");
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
ok(sandbox.run('typeof kitGuardLink') === 'function', 'kitGuardLink is a function');
if (!process.env.KIT_ONLY) {
  for (const page of KIT_PAGES) {
    ok(exists(page), page + ' exists');
    for (const [, css] of read(page).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) checkCss(css, page);
  }
}
console.log(checks + ' kit checks passed');
