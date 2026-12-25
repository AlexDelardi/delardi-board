// The kit's parts of guideline v4 that no tool uses yet, and the field borders (wave 6, tasks 6.2-3 and 6.2-5):
//  1. The v4 look (ui/kit.css, its last section) is off until a page sets class="v4" on <html>: every rule of it, and every
//     rule ui/fold.js writes, hangs on that class; a page without the class is drawn as if the section were not there; and
//     only a tool whose own step is done (qa/v4-known.json) sets it.
//  2. With the class: the frame's heading and padding, the hover, the sums box, the key (the rest is measured on the model
//     page by qa/v4-kit.cjs and proved by qa/v4-proof.cjs). The section alone, without the rest of the kit and with other
//     colour variables, draws the same: so the CRM and the Catalogue can take it.
//  3. kitFold: by the frame, a limit per table, only under the class.
//  4. kitHeader's menuSwitches: in the menu at every size under its heading, never in the bar.
//  5. Every plain field of the five tools has a border of at least 3:1 on white; Home's stays as it was until its step.
//  6. On the styles of every built page: a button that is switched off, by disabled or aria-disabled, keeps its colours
//     under the pointer, whatever its kind; the small quiet button (.btn.subtle) is one and the same everywhere; a button
//     with no font of its own (a close sign) takes the font of the page, not the browser's. And the name of a folded total
//     row is not in bold.
//  7. On the styles of every built page: the error panel, in each markup the tools have for it (also the one of a tool that did not
//     open, which qa/v4-shell.cjs has no state for), is drawn the one way of qa/lib/v4checks.cjs, errorPanel.
// Invented data only. Run from anywhere:  node qa/kit-parts.cjs
'use strict';
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const S = require('./lib/v4sweep.cjs'), T = require('./lib/v4tools.cjs'), V4 = require('./lib/v4checks.cjs');
const read = f => fs.readFileSync(path.join(S.ROOT, f), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) pass++; else fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(got))); };

const CSS = read('ui/kit.css'), FROM = '/* ---- the v4 look', TO = '/* ---- end of the v4 look ---- */';
const LOOK = CSS.slice(CSS.indexOf(FROM), CSS.indexOf(TO)), BASE_CSS = CSS.slice(0, CSS.indexOf(FROM)) + CSS.slice(CSS.indexOf(TO));
// the selectors of a piece of css, those inside @media and @container too
function selectors(css) {
  const out = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*(?=\{)/g)) out.push(...m[1].split(/,(?![^(]*\))/).map(x => x.trim()));
  return out;
}
const TABLE = (cls) => `<table class="tbl ${cls}"><thead><tr><th>Name</th><th class="r">Sum</th><th>Right</th></tr></thead><tbody>
  <tr><th scope="row">Zz A</th><td class="r" data-label="Sum">1</td><td data-label="Right" class="nr"><span class="w">No right</span></td></tr>
  <tr id="r2"><th scope="row">Zz B</th><td class="r" data-label="Sum">2</td><td data-label="Right">3</td></tr></tbody>
  <tfoot><tr><th scope="row">Total</th><td class="r" data-label="Sum">3</td><td></td></tr></tfoot></table>`;
const BODY = `<section class="frame" id="fr"><h2 class="h2">Zz heading</h2>${TABLE('tbl-matrix aa')}
  <p class="tbl-key"><span><span class="nr"></span>no right</span></p><dl class="sums"><div><dt>Sum</dt><dd>3</dd></div><div class="main"><dt>Estimate</dt><dd>4</dd></div></dl></section>`;
const page0 = (css, cls, body, head) => `<!DOCTYPE html><html lang="en" class="${cls}"><head><meta charset="utf-8"><title>zz parts</title><style>${css}</style>${head || ''}</head><body>${body}</body></html>`;

(async () => {
  // 1. off by default
  check('the v4 section of ui/kit.css is there once, after the slice the CRM and the Catalogue take today', CSS.split(FROM).length === 2 && CSS.split(TO).length === 2 && CSS.indexOf(FROM) > CSS.indexOf('/* ---- end of the slice the CRM and the Catalogue take'));
  const sel = selectors(LOOK), off = sel.filter(x => !x.startsWith(':where(.v4) '));
  check('each of its ' + sel.length + ' selectors hangs on .v4', sel.length > 25 && !off.length, off);
  check('nothing else in the kit speaks of .v4', !/\.v4\b/.test(BASE_CSS.replace(/\/\*[\s\S]*?\*\//g, '')));
  const kitFoldCss = new Function(read('ui/fold.js') + '; return kitFoldCss;')();
  const fsel = selectors(kitFoldCss('zz', 600));
  check('and so does every rule kitFold writes', fsel.length > 15 && fsel.every(x => x.startsWith(':where(.v4) .tbl.zz')), fsel.filter(x => !x.startsWith(':where(.v4) .tbl.zz')));
  const known = JSON.parse(read('qa/v4-known.json')).tools;
  for (const id of Object.keys(T.TOOLS)) {
    const html = read((id === 'home' ? '' : id + '/') + 'index.html'), on = /<html[^>]*\sclass="[^"]*\bv4\b/.test(html) || /classList\.(add|toggle)\(["']v4["']/.test(html);
    check(id + ': the v4 look is ' + (on ? 'on' : 'off') + ', as its step says', on === !!(known[id] && known[id].done), { on });
  }
  for (const a of [[], ['', 5], ['a b', 5], ['zz', 0], ['zz', '5']]) {
    let threw = false; try { kitFoldCss(...a); } catch (e) { threw = true; }
    check('kitFold refuses ' + JSON.stringify(a), threw);
  }

  const browser = await chromium.launch();
  const ctx = await S.newContext(browser);
  const page = await ctx.newPage();
  // every computed property of every element of the page, and of its label in front
  const look = () => page.evaluate(() => [...document.body.querySelectorAll('*')].map(n => [null, '::before'].map(p => { const cs = getComputedStyle(n, p); return Array.from(cs).map(k => k + ':' + cs.getPropertyValue(k)).join(';'); }).join('|')));
  const diff = (a, b) => { const o = []; a.forEach((x, i) => { if (x !== b[i]) { const y = b[i].split(';'); o.push(i + ' ' + x.split(';').filter((l, j) => l !== y[j]).slice(0, 3)); } }); return o.slice(0, 4); };
  for (const w of [390, 1024]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.setContent(page0(BASE_CSS, '', BODY)); const without = await look();
    await page.setContent(page0(CSS + kitFoldCss('aa', 5000), '', BODY)); const withIt = await look();
    check(w + ' px, no class: drawn as if the section and the fold were not there', !diff(without, withIt).length && without.length > 25, diff(without, withIt));
    // 2. the section alone, on a page with other colour variables and the few things any page sets
    await page.setContent(page0(CSS, 'v4', BODY)); const whole = await look();
    const vars = 'html{-webkit-text-size-adjust:100%}:root{--navy:#001A4A;--sky:red;--mist:red;--card:red;--slate:red;' + CSS.match(/--serif:[^;]*;/)[0] + CSS.match(/--sans:[^;]*;/)[0] + '} *{box-sizing:border-box} body{margin:0;color:#001A4A;font:15px/1.5 var(--sans)}.h2{color:#001A4A;font:normal 21px/1.3 var(--serif)}';
    await page.setContent(page0(vars + LOOK, 'v4', BODY)); const alone = await look();
    const strip = (l) => l.map(x => x.replace(/--[a-z0-9-]+:[^;|]*;?/g, ''));
    check(w + ' px, class v4: the section alone draws the same as with the whole kit', !diff(strip(whole), strip(alone)).length && !!diff(whole, without).length, diff(strip(whole), strip(alone)));
    const g = await page.evaluate(() => { const c = (s) => getComputedStyle(document.querySelector(s)); return { pad: c('#fr').padding, head: c('#fr > .h2').borderBottom, th: c('thead th').font, sums: c('.sums').borderTop + ' ' + c('.sums').backgroundColor, main: c('.sums .main dd').fontWeight, other: c('.sums dd').fontWeight, key: c('.tbl-key .nr').backgroundImage.slice(0, 25) }; });
    check(w + ' px: padding ' + (w < 600 ? 12 : 20) + ', the heading over a mist rule, the sums box with its bold line, the key',
      g.pad === (w < 600 ? '12px' : '20px') && g.head === '1px solid rgb(211, 220, 233)' && /^700 12px/.test(g.th) && g.sums === '3px solid rgb(8, 41, 102) rgb(238, 241, 247)' && g.main === '700' && g.other === '400' && /^repeating-linear/.test(g.key), g);
    await page.setContent(page0(CSS, 'v4', BODY));
    await page.hover('#r2');
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('#r2')).backgroundColor);
    check(w + ' px: a row under the pointer is mist', bg === 'rgb(211, 220, 233)', bg);
  }

  // 3. the fold
  await page.setViewportSize({ width: 1280, height: 800 });
  const two = `<div style="display:flex"><section class="frame" id="f1" style="width:542px">${TABLE('aa')}</section><section class="frame" id="f2" style="width:543px">${TABLE('aa')}<div style="container-type:inline-size;width:200px">${TABLE('bb')}</div></section></div>`;
  await page.setContent(page0(CSS, 'v4', two + '<div id="late" class="frame" style="width:300px"></div>'));
  await page.addScriptTag({ content: read('ui/fold.js') + ';kitFold("aa", 500); kitFold("bb", 400);' });
  const folds = () => page.evaluate(() => [...document.querySelectorAll('table')].map(t => getComputedStyle(t).display === 'block' ? 'folded' : 'whole').join());
  check('two frames in one window: folded at 500 px inside, whole at 501; a table with another limit goes by its frame, not by a box between', await folds() === 'folded,whole,whole', await folds());
  await page.evaluate((h) => { document.getElementById('late').innerHTML = h; kitFold('aa', 600); }, TABLE('aa'));
  check('a second call replaces the limit, and a table drawn later folds by itself', await folds() === 'folded,folded,whole,folded' && await page.evaluate(() => document.querySelectorAll('style[id^=kit-fold-]').length) === 2, await folds());
  await page.evaluate(() => { document.documentElement.className = ''; });
  check('without the class nothing folds', await folds() === 'whole,whole,whole,whole', await folds());
  await ctx.close();

  // 4. menuSwitches, on a page that loads the kit's own scripts
  const URL = S.BASE + 'zz-parts.html';
  const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>zz</title><link rel="stylesheet" href="ui/kit.css"></head><body><div id="top"></div><main id="main">zz</main>
<script src="ui/registry.js"></script><script src="ui/hub.js"></script><script src="ui/layer.js"></script><script src="ui/dialog.js"></script><script src="ui/confirm.js"></script><script src="ui/unsaved.js"></script><script src="ui/shell.js"></script><script>
const S = { lang: 'en', cur: 'som', old: false, sections: 1 };
const btn = (text, on, go) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'kit-hbtn'; b.textContent = text; b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', go); return b; };
function draw() {
  const ru = S.lang === 'ru', o = { title: { en: 'Zz', ru: 'Зз' }, tool: null, lang: S.lang, person: 'Zz Person', onLang: (l) => { S.lang = l; draw(); }, onLock: () => {} };
  if (S.sections) o.menuSwitches = () => [{ label: ru ? 'Валюта' : 'Currency', nodes: [btn(ru ? 'сум' : "so'm", S.cur === 'som', () => { S.cur = 'som'; draw(); }), btn('$', S.cur === 'usd', () => { S.cur = 'usd'; draw(); })] }, { label: 'Empty', nodes: [] }];
  if (S.old) o.switches = () => [btn('Old', false, () => {})];
  document.getElementById('top').replaceChildren(kitHeader(o));
}
draw();
</script></body></html>`;
  for (const w of [360, 768, 1280]) {
    const c = await S.newContext(browser); await S.serveRepo(c);
    await c.route(URL, r => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
    const p = await c.newPage(); const errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.setViewportSize({ width: w, height: 800 }); await p.goto(URL);
    const state = () => p.evaluate(() => {
      const drawn = (n) => n.getClientRects().length > 0, panel = document.querySelector('.kit-shell-panel');
      return { bar: [...document.querySelectorAll('header [data-part]')].filter(drawn).map(n => n.getAttribute('data-part')).join(), barText: document.querySelector('header').textContent,
        menu: panel && [...panel.querySelectorAll('[data-part]')].filter(drawn).map(n => n.getAttribute('data-part')).join(),
        sw: panel && [...panel.querySelectorAll('[data-part=switches]')].filter(drawn).map(n => n.textContent + '|' + ((n.querySelector('[role=group]') || n).getAttribute('aria-label') || '') + '|' + [...n.querySelectorAll('button')].map(b => b.getAttribute('aria-pressed') + Math.round(b.getBoundingClientRect().height)).join()) };
    });
    await p.click('.kit-burger');
    let s = await state();
    check(w + ' px: the section stands in the menu once, before Language, under its heading, and its buttons are 44 px', s.menu === 'person,tools,switches,lang,news,help,lock' && s.sw.join() === "Currencyso'm$|Currency|true44,false44", s);
    check(w + ' px: never in the bar', !/switches/.test(s.bar) && !/\$/.test(s.barText), s);
    await p.click('.kit-shell-panel .kit-p-sec button:has-text("$")');
    s = await state();
    check(w + ' px: a choice redraws the bar, the menu stays open and the focus on the choice', s.sw[0].endsWith('false44,true44') && await p.evaluate(() => document.activeElement.textContent) === '$', s);
    await p.click('.kit-shell-panel [lang=ru]');
    s = await state();
    check(w + ' px: in Russian under «Валюта»', s.sw.join() === 'Валютасум$|Валюта|false44,true44', s);
    await p.evaluate(() => { S.lang = 'en'; S.old = true; draw(); });
    s = await state();
    check(w + ' px: a tool\'s own switches stay as they were (' + (w < 600 ? 'in the menu' : 'in the bar') + ')', w < 600 ? s.sw.length === 2 && s.sw[0].startsWith('Old') && !/switches/.test(s.bar) : s.sw.length === 1 && /switches/.test(s.bar) && s.barText.includes('Old'), s);
    await p.evaluate(() => { S.old = false; S.sections = 0; draw(); });
    s = await state();
    check(w + ' px: without the option there is no section', s.menu === 'person,tools,lang,news,help,lock' && !errors.length, [s.menu, errors]);
    // links among the menu's switches, one bare and one inside another element: ways out like the rest
    await p.evaluate(() => {
      const link = (id, href) => { const a = document.createElement('a'); a.id = id; a.className = 'kit-hbtn'; a.href = href; a.textContent = id; return a; };
      window.typed = true; window.left = []; kitUnsaved(() => window.typed); kitShellClose(false);
      const o = { title: { en: 'Zz', ru: 'Зз' }, tool: null, lang: 'en', onLang() {}, onLock() {}, beforeLeave: (h) => { left.push(h.split('#')[1]); return true; },
        menuSwitches: () => { const box = document.createElement('span'); box.appendChild(link('m2', '#two')); return [{ label: 'Views', nodes: [link('m1', '#one'), box] }]; } };
      document.getElementById('top').replaceChildren(kitHeader(o));
    });
    for (const [id, to] of [['m1', '#one'], ['m2', '#two']]) {
      await p.click('.kit-burger'); await p.click('#' + id);
      await p.waitForSelector('.kit-dlg', { timeout: 1500 }).catch(() => {});
      const q = await p.evaluate(() => ({ hash: location.hash, title: (document.querySelector('.kit-dlg-title') || {}).textContent, menu: !!document.querySelector('#kit-menu') }));
      check(w + ' px: a link among them (' + id + ') closes the menu and asks the unsaved question before it goes', q.title === 'Leave without saving?' && q.hash === '' && !q.menu, q);
      if (q.title) { await p.click('[data-kit-cancel]'); }
      check(w + ' px: Stay stays (' + id + ')', await p.evaluate(() => location.hash === '' && !left.length), await p.evaluate(() => [location.hash, left]));
      await p.evaluate(() => { typed = false; }); await p.click('.kit-burger'); await p.click('#' + id); await p.waitForTimeout(50);
      check(w + ' px: with nothing typed it goes, after beforeLeave (' + id + ')', await p.evaluate((to) => location.hash === to && left.join() === to.slice(1), to), await p.evaluate(() => [location.hash, left]));
      await p.evaluate(() => { typed = true; left.length = 0; history.replaceState(null, '', location.pathname); });
    }
    check(w + ' px: no script errors with links among them', !errors.length, errors);
    await c.close();
  }

  // 5. the borders of the fields, in every state of the five tools; Home's keeps the sky line until its own step
  const FIELDS = () => {
    const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => x / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    return [...document.querySelectorAll('input, select, textarea')].filter(n => n.getBoundingClientRect().width > 2 && !n.disabled && !/^(checkbox|radio|range|hidden)$/.test(n.type)).map(n => {
      const cs = getComputedStyle(n), worst = Math.min(...['Top', 'Right', 'Bottom', 'Left'].map(s => (parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] === 'solid' ? 1.05 / (lum(cs['border' + s + 'Color']) + 0.05) : 0)));
      return { what: n.tagName.toLowerCase() + (n.id ? '#' + n.id : '.' + n.className), colour: cs.borderTopColor, ratio: Math.round(worst * 10) / 10 };
    });
  };
  for (const id of ['registry', 'inventory', 'tasks', 'performance', 'access']) {
    let n = 0; const bad = [], seen = new Set();
    const left = T.TOOLS[id].states.filter(s => s.kind !== 'menu');
    await Promise.all([1, 2, 3].map(async () => { for (let st = left.shift(); st; st = left.shift()) {      // three pages at once
      const o = await T.open(browser, { tool: id, state: st, lang: 'en', w: 1280, h: 800 });
      for (const f of await o.page.evaluate(FIELDS)) { n++; seen.add(f.colour); if (f.ratio < 3) bad.push(st.name + ' ' + f.what + ' ' + f.colour + ' ' + f.ratio + ':1'); }
      await o.close();
    } }));
    check(id + ': ' + n + ' fields drawn over its states, every border at least 3:1 on white (' + [...seen].join(', ') + ')', n > 0 && !bad.length, bad);
  }
  const h = await T.open(browser, { tool: 'home', state: 'signed-out', lang: 'en', w: 1280, h: 800 });
  const hf = await h.page.evaluate(FIELDS); await h.close();
  check('home: the border of the passcode field is at least 3:1 on white', hf.length === 1 && hf[0].ratio >= 3, hf);

  // 6. the buttons, on the styles of each built page: one after the other, the pointer away and then on it
  const bp = await browser.newPage(), KINDS = ['', 'primary', 'quiet', 'subtle', 'danger', 'primary big', 'subtle close'], OFF = [['disabled', 'disabled'], ['aria-disabled', 'aria-disabled="true"']];
  const offs = (c, where) => OFF.map(([n, a]) => `<p><button type="button" class="btn ${c}" ${a} data-n="${where}${c || 'second'}, ${n}">Zz</button></p>`).join('');
  const colours = (n) => { const c = getComputedStyle(n); return [c.backgroundColor, c.color, c.borderTopColor, c.textDecorationLine].join(' / '); };
  await bp.setViewportSize({ width: 1280, height: 1600 });
  for (const id of Object.keys(T.TOOLS)) {
    const css = [...read((id === 'home' ? '' : id + '/') + 'index.html').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
    await bp.setContent(page0(css, 'v4', `<main style="padding:20px">${KINDS.map(c => offs(c, '')).join('')}
      <div class="kit-confirm"><div class="kit-dlg-actions">${['', 'primary', 'danger'].map(c => offs(c, 'in a question: ')).join('')}</div></div>
      <button type="button" class="btn subtle" id="sub">Zz</button><button type="button" class="btn subtle close" id="sign">×</button><button type="button" id="bare">×</button></main>`));
    const moved = [];
    for (const h of await bp.$$('[data-n]')) {
      await bp.mouse.move(1270, 5); const a = await h.evaluate(colours), b = await h.boundingBox();
      await bp.mouse.move(b.x + b.width / 2, b.y + b.height / 2); const c = await h.evaluate(colours);
      if (a !== c) moved.push(await h.getAttribute('data-n') + ': ' + a + ' → ' + c);
    }
    check(id + ': a button that is switched off looks the same under the pointer (' + KINDS.length + ' kinds and the three of a question, both ways)', !moved.length, moved);
    await bp.mouse.move(1270, 5);
    const rest = await bp.$eval('#sub', colours), weight = await bp.$eval('#sub', n => getComputedStyle(n).fontWeight);
    await bp.hover('#sub'); const over = await bp.$eval('#sub', colours);
    check(id + ': the small quiet button is text alone in navy, underlined under the pointer', rest === 'rgba(0, 0, 0, 0) / rgb(8, 41, 102) / rgba(0, 0, 0, 0) / none' && weight === '400' && over === 'rgb(238, 241, 247) / rgb(8, 41, 102) / rgba(0, 0, 0, 0) / underline', [rest, weight, over]);
    await bp.hover('#sign'); const sign = await bp.$eval('#sign', colours);
    check(id + ': as a close sign it is navy, with no line under it', sign === 'rgb(238, 241, 247) / rgb(8, 41, 102) / rgba(0, 0, 0, 0) / none', sign);
    const fonts = await bp.evaluate(() => ['#bare', 'body'].map(q => getComputedStyle(document.querySelector(q)).fontFamily));
    check(id + ': a button without a font of its own has the font of the page', fonts[0] === fonts[1] && /Evolventa/.test(fonts[0]), fonts);
  }
  await bp.setViewportSize({ width: 390, height: 800 }); await bp.setContent(page0(CSS + kitFoldCss('aa', 5000), 'v4', BODY));
  const total = await bp.evaluate(() => ['tfoot th', 'tbody th', 'tfoot td'].map(q => { const c = getComputedStyle(document.querySelector(q)); return c.fontWeight + ' ' + c.fontFamily.split(',')[0]; }));
  check('a folded total row: its name as the names of the other blocks, Palatino and not bold; its figures bold', total[0] === total[1] && /^400 .*Palatino/.test(total[0]) && /^700/.test(total[2]), total);

  // 7. the error panel under each of its names
  const again = '<button type="button" class="btn">Try again</button>', ERRS = [
    `<div class="err-panel" role="alert"><p class="err-h">Zz title</p><p class="err-t">Zz reason</p>${again}</div>`,
    `<div class="err-box" role="alert"><p>Zz line</p>${again}</div>`, `<div class="err-box" role="alert"><h2 class="h2">Zz title</h2><p>Zz line</p>${again}</div>`,
    `<div class="notice err-box" role="alert"><p>Zz line</p>${again}</div>`, `<div class="frame err-box" role="alert"><p>Zz line</p>${again}</div>`,
    `<div class="notice start-err" role="alert"><p>Zz line</p>${again}</div>`, `<div class="notice start-err" role="alert"><div><p>Zz line</p><p id="start-sale">Zz more</p></div>${again}</div>`];
  for (const id of Object.keys(T.TOOLS)) {
    const css = [...read((id === 'home' ? '' : id + '/') + 'index.html').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n'), bad = [];
    for (const w of [390, 1280]) {
      await bp.setViewportSize({ width: w, height: 1000 }); await bp.setContent(page0(css, 'v4', `<main id="main">${ERRS.join('')}</main>`));
      bad.push(...(await V4.PAGE_CHECKS.errorPanel(bp, { expect: { errors: ERRS.length } })).map(f => w + ' ' + f.selector + ': ' + f.detail));
      const at = await bp.evaluate(() => [...document.querySelectorAll('[role=alert]')].map(n => { const b = n.querySelector('.btn').getBoundingClientRect(), t = [...n.querySelectorAll('p')].pop().getBoundingClientRect(); return b.top >= t.bottom && Math.abs(b.left - t.left) < 1; }));
      if (at.includes(false)) bad.push(w + ' Try again does not stand under the words: ' + at.join());
    }
    check(id + ': the error panel looks the same under each of its ' + ERRS.length + ' markups, at 390 and 1280 px', !bad.length, bad.slice(0, 6));
  }
  await bp.close();

  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(pass + ' passed, ' + (fail + 1) + ' failed'); process.exit(1); });
