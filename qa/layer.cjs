// The kit's controller for pop-up panels (ui/layer.js: kitLayer; guideline v4, usability item 6), on a small invented page
// that loads the kit's own files, with a panel deep in the page as the tools draw theirs, the confirm (ui/confirm.js) over
// it, the undo bar and the unsaved question. The kit's dialog, which stands on it, is checked by qa/shell.cjs and
// qa/actions.cjs. Ends with changed copies of the script that must each fail.
// Run from anywhere:  node qa/layer.cjs   (ONLY="text" runs the groups whose name contains it)
'use strict';
const { chromium } = require('playwright');
const S = require('./lib/v4sweep.cjs');
const URL = S.BASE + 'zz-layer.html', FILE = 'ui/layer.js', ONLY = process.env.ONLY || '';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>zz layer</title><link rel="stylesheet" href="ui/kit.css"></head><body>
<header id="head"><button id="lock">Lock</button></header>
<div id="app"><nav id="nav"><a href="#a">Zz tab</a></nav>
<main id="main"><div id="list"><button id="open">Open</button><button id="other">Other</button></div><div id="hidden-before" aria-hidden="true">zz</div><div id="inert-before" inert>zz</div><div id="host"></div></main></div>
<script src="ui/layer.js"></script><script src="ui/dialog.js"></script><script src="ui/confirm.js"></script><script src="ui/undo.js"></script><script src="ui/unsaved.js"></script><script src="ui/shell.js"></script>
<script>
const $ = (s) => document.querySelector(s);
const log = [];
// a side panel as the tools draw it, inside main; opts go to kitLayer
function panel(opts, inner) {
  const w = document.createElement('div');
  w.className = 'panel-wrap'; w.id = 'pw';
  w.innerHTML = '<div class="panel-scrim" id="ps"></div><aside class="panel" id="pp" role="dialog" aria-modal="true" aria-label="Zz">' +
    (inner === undefined ? '<button id="p1">One</button><input id="p2"><button id="p3" disabled>Off</button><button id="p4">Last</button>' : inner) + '</aside>';
  $('#host').appendChild(w);
  window.L = kitLayer(w, Object.assign({ inside: w.querySelector('.panel'), scrim: w.querySelector('.panel-scrim'), onClose: (r) => log.push(r) }, opts));
  return window.L;
}
$('#open').addEventListener('click', () => panel(window.OPTS || {}));
</script></body></html>`;

let pass = 0, fail = 0, quiet = null;
const check = (name, ok, got) => {
  if (quiet) { if (!ok) quiet.push(name); return; }
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(got)));
};
async function open(browser, edit) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
  await S.serveRepo(ctx, (rel, text) => (edit && rel === FILE ? edit(text) : null));
  await ctx.route(URL, r => r.fulfill({ status: 200, contentType: 'text/html', body: HTML }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL);
  return { ctx, page, errors };
}
const at = (page) => page.evaluate(() => { const a = document.activeElement; return a ? a.id || a.className || a.tagName : null; });
const open1 = async (page) => { await page.focus('#open'); await page.keyboard.press('Enter'); };
// what of the page is free and what is shut: the ids of the inert and the aria-hidden elements
const shut = (page) => page.evaluate(() => ({ inert: [...document.querySelectorAll('[inert]')].map(n => n.id || n.className).sort().join(), hidden: [...document.querySelectorAll('[aria-hidden=true]')].map(n => n.id || n.className).sort().join() }));
const CALM = { inert: 'inert-before', hidden: 'hidden-before' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tick = (page) => page.evaluate(() => new Promise(r => setTimeout(r, 20)));

const GROUPS = {
  'focus in': async (page) => {
    await open1(page);
    check('focus goes to the first control', await at(page) === 'p1', await at(page));
    await page.evaluate(() => { L.close(); panel({ focus: '#p2' }); });
    check('focus goes to the control given by a selector', await at(page) === 'p2', await at(page));
    await page.evaluate(() => { L.close(); panel({ focus: '#nowhere' }); });
    check('a control that is not there: the first one', await at(page) === 'p1', await at(page));
    await page.evaluate(() => { L.close(); panel({ focus: '#p3' }); });
    check('a disabled control: the first one', await at(page) === 'p1', await at(page));
    await page.evaluate(() => { L.close(); panel({}, '<p>Zz no controls</p>'); });
    check('no control at all: the panel itself', await at(page) === 'pp', await at(page));
    await page.keyboard.press('Tab');
    check('and Tab stays on it', await at(page) === 'pp', await at(page));
  },
  'tab': async (page) => {
    await open1(page);
    const seen = [];
    for (let i = 0; i < 4; i++) { seen.push(await at(page)); await page.keyboard.press('Tab'); }
    check('Tab goes round inside, past the disabled one', same(seen, ['p1', 'p2', 'p4', 'p1']), seen);
    await page.evaluate(() => $('#p1').focus());
    await page.keyboard.press('Shift+Tab');
    check('Shift+Tab from the first goes to the last', await at(page) === 'p4', await at(page));
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Tab');
    check('focus lost to the page: Tab comes back in', await at(page) === 'p1', await at(page));
  },
  'page behind': async (page) => {
    await open1(page);
    const s = await shut(page);
    check('everything beside the panel is inert, at every level; what was already inert is left alone', s.inert === 'head,hidden-before,inert-before,list,nav', s);
    check('and hidden from screen readers', s.hidden === 'head,hidden-before,list,nav', s);
    await page.keyboard.press('Escape');
    check('Escape closes it, and the page is as it was', same(await shut(page), CALM) && !(await page.$('#pw')), await shut(page));
    check('onClose is told how', same(await page.evaluate(() => log), ['escape']), await page.evaluate(() => log));
    check('focus is back on what opened it', await at(page) === 'open', await at(page));
    await open1(page);
    await page.mouse.click(20, 400);
    check('a tap on the scrim closes it too', !(await page.$('#pw')) && (await page.evaluate(() => log[1])) === 'scrim', await page.evaluate(() => log));
  },
  'focus back': async (page) => {
    await open1(page);
    await page.evaluate(() => { $('#list').innerHTML = '<button id="open">Open again</button>'; L.close(); });
    check('the opener was drawn again: the element with its id', await at(page) === 'open', await at(page));
    await page.evaluate(() => { panel({ fallback: '#nav a' }); $('#list').innerHTML = ''; L.close(); });
    check('the opener is gone: the fallback', await page.evaluate(() => document.activeElement === $('#nav a')), await at(page));
    await page.evaluate(() => { $('#list').innerHTML = '<button id="b1">B</button>'; $('#b1').focus(); panel({}); $('#b1').remove(); L.close(); });
    check('no fallback: the main content', await at(page) === 'main', await at(page));
    await page.evaluate(() => { $('#list').innerHTML = '<button id="b2">B</button><button id="b3">C</button>'; $('#b2').focus(); panel({ fallback: () => $('#b3') }); $('#b2').disabled = true; L.close(); });
    check('the opener cannot take the focus (disabled): the fallback', await at(page) === 'b3', await at(page));
    await page.evaluate(() => { $('#b3').focus(); panel({}); L.close(); $('#list').innerHTML = '<button id="b3">Drawn later</button>'; });
    await tick(page);
    check('the page is drawn again just after: the new opener', await at(page) === 'b3', await at(page));
    await page.evaluate(() => { panel({ opener: $('#nav a') }); L.close(); });
    check('an opener given by the tool', await page.evaluate(() => document.activeElement === $('#nav a')), await at(page));
    await page.evaluate(() => { panel({}); L.close(false); });
    check('close(false) leaves the focus where it is', await at(page) === 'BODY', await at(page));
  },
  'asks first': async (page) => {
    await page.evaluate(() => { window.asked = []; window.ANSWER = false; window.OPTS = { canClose: (r) => { asked.push(r); return ANSWER; } }; });
    await open1(page);
    await page.keyboard.press('Escape');
    check('canClose says false: Escape leaves it open, focus and page as they were', !!(await page.$('#pw')) && await at(page) === 'p1' && (await shut(page)).inert.includes('list'), await at(page));
    await page.mouse.click(20, 400);
    check('the scrim asks too', same(await page.evaluate(() => asked), ['escape', 'scrim']) && !!(await page.$('#pw')), await page.evaluate(() => asked));
    await page.evaluate(() => { ANSWER = new Promise((r) => { window.say = r; }); asked.length = 0; });
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    check('a Promise: open while it waits, asked once for two presses', !!(await page.$('#pw')) && (await page.evaluate(() => asked.length)) === 1, await page.evaluate(() => asked));
    await page.evaluate(() => say(false)); await tick(page);
    check('it answers false: still open', !!(await page.$('#pw')));
    await page.evaluate(() => { ANSWER = Promise.reject(new Error('zz')); ANSWER.catch(() => {}); });
    await page.keyboard.press('Escape'); await tick(page);
    check('it fails: still open', !!(await page.$('#pw')));
    const left = await page.evaluate(() => { ANSWER = false; return L.leave('close'); });
    check('leave() asks and says it stayed', left === false && !!(await page.$('#pw')), left);
    await page.evaluate(() => { ANSWER = Promise.resolve(true); });
    await page.keyboard.press('Escape'); await tick(page);
    check('it answers true: closed, focus back', !(await page.$('#pw')) && await at(page) === 'open', await at(page));
    await page.evaluate(() => { ANSWER = false; asked.length = 0; });
    await open1(page);
    await page.evaluate(() => L.close(true, 'saved'));
    check('close() never asks, and gives its own reason', !(await page.$('#pw')) && (await page.evaluate(() => asked.length)) === 0 && (await page.evaluate(() => log[log.length - 1])) === 'saved');
  },
  'nested': async (page) => {
    await open1(page);
    await page.evaluate(() => { $('#p4').focus(); kitConfirm({ title: 'Zz delete?', ok: 'Delete', lang: 'en' }).then((v) => { window.said = v; }); });
    const s = await shut(page);
    check('a confirm over a panel: the panel is shut with the page', s.inert === 'app,head,inert-before' && !!(await page.$('.kit-dlg')), s);
    await page.keyboard.press('Shift+Tab');
    check('Tab stays in the confirm', await page.evaluate(() => !!document.activeElement.closest('.kit-dlg')));
    await page.keyboard.press('Escape'); await tick(page);
    check('Escape closes the confirm only', !(await page.$('.kit-dlg')) && !!(await page.$('#pw')) && (await page.evaluate(() => said)) === false);
    check('focus is back on the panel\'s button', await at(page) === 'p4', await at(page));
    check('the panel is free again and the page beside it still shut', (await shut(page)).inert === 'head,hidden-before,inert-before,list,nav', await shut(page));
    await page.evaluate(() => { $('#p4').focus(); kitConfirm({ title: 'Zz delete?', ok: 'Delete', lang: 'en' }); $('#pp').innerHTML = '<button id="q1">New</button>'; });
    await page.keyboard.press('Escape'); await tick(page);
    check('the panel was drawn again under the confirm: focus stays in the panel', await at(page) === 'q1', await at(page));
    await page.evaluate(() => { kitConfirm({ title: 'Zz again?', ok: 'Do it', lang: 'en' }); L.close(); });
    check('the panel closed under an open confirm: the confirm keeps the focus and the page stays shut', await page.evaluate(() => !!document.activeElement.closest('.kit-dlg')) && (await shut(page)).inert.split(',').includes('app'), await shut(page));
    await page.keyboard.press('Escape'); await tick(page);
    check('then the page is as it was', same(await shut(page), CALM), await shut(page));
    // two panels
    await open1(page);
    await page.evaluate(() => { const w = document.createElement('div'); w.id = 'w2'; w.innerHTML = '<button id="z1">Z</button>'; document.body.appendChild(w); window.L2 = kitLayer(w, {}); });
    await page.keyboard.press('Escape');
    check('two panels: one press closes the upper one', !(await page.$('#w2')) && !!(await page.$('#pw')) && await at(page) === 'p1', await at(page));
    await page.keyboard.press('Escape');
    check('the next press the lower one', !(await page.$('#pw')) && await at(page) === 'open' && same(await shut(page), CALM), await at(page));
  },
  'unsaved typing': async (page) => {
    await page.evaluate(() => { kitUnsaved(() => !!$('#p2') && $('#p2').value !== ''); window.OPTS = { canClose: () => kitUnsavedAsk('en') }; });
    await open1(page);
    await page.fill('#p2', 'zz');
    await page.keyboard.press('Escape'); await page.waitForSelector('.kit-dlg');
    await page.click('[data-kit-cancel]'); await tick(page);
    check('Stay keeps the panel, the typing and the cursor', (await page.inputValue('#p2')) === 'zz' && await at(page) === 'p2', await at(page));
    await page.keyboard.press('Escape'); await page.waitForSelector('.kit-dlg'); await page.waitForTimeout(320);
    await page.click('[data-kit-ok]'); await tick(page);
    check('Leave closes the panel and gives the focus back', !(await page.$('#pw')) && !(await page.$('.kit-dlg')) && await at(page) === 'open' && same(await shut(page), CALM), await at(page));
  },
  'undo bar': async (page) => {
    await page.evaluate(() => { window.undone = 0; kitUndo({ text: 'Zz done', undo: () => { undone++; }, lang: 'en', seconds: 60 }); });
    await open1(page);
    check('the undo bar stays usable beside a panel', !(await shut(page)).inert.includes('kit-undo'), await shut(page));
    await page.evaluate(() => $('#p4').focus());
    await page.keyboard.press('Tab');
    check('and is reached by Tab after the last control', await at(page) === 'kit-undo-btn', await at(page));
    await page.keyboard.press('Tab');
    check('then the round begins again', await at(page) === 'p1', await at(page));
    await page.evaluate(() => { kitConfirm({ title: 'Zz?', ok: 'Do it', lang: 'en' }); });
    check('under a dialog it is shut, as before', (await shut(page)).inert.includes('kit-undo'), await shut(page));
    await page.keyboard.press('Escape');
    await page.click('.kit-undo-btn');
    check('a tap on Undo works with the panel open', (await page.evaluate(() => undone)) === 1 && !!(await page.$('#pw')));
  },
  'lock': async (page) => {
    await page.evaluate(() => { window.asked = 0; window.OPTS = { canClose: () => { asked++; return false; } }; });
    await open1(page);
    await page.evaluate(() => { kitConfirm({ title: 'Zz?', ok: 'Do it', lang: 'en' }); kitMenuClose(); });
    check('kitMenuClose (lock) closes the confirm and the panel without asking, and the page is free', !(await page.$('#pw')) && !(await page.$('.kit-dlg')) && (await page.evaluate(() => asked)) === 0 && same(await shut(page), CALM), await shut(page));
    await page.evaluate(() => { kitDialog({ title: 'Zz tool dialog' }); kitMenuClose(); });
    check('a dialog of the tool\'s own is left to the tool, as before', !!(await page.$('.kit-dlg')));
    await page.keyboard.press('Escape');
  },
  'taken away': async (page) => {
    await open1(page);
    await page.evaluate(() => $('#pw').remove());
    await page.keyboard.press('Shift');
    check('a panel taken out of the page without closing: the next key frees the page', same(await shut(page), CALM), await shut(page));
    await page.evaluate(() => { window.OPTS = { remove: false, onClose: () => { $('#pw').hidden = true; } }; });
    await open1(page);
    await page.keyboard.press('Escape');
    check('remove: false leaves the element for the tool to hide', await page.evaluate(() => $('#pw').hidden) && await at(page) === 'open', await at(page));
    const err = await page.evaluate(() => { const was = console.error, got = []; console.error = (...a) => got.push(String(a[0])); $('#pw').remove(); panel({ onClose: () => { throw new Error('zz'); } }); L.close(); console.error = was; return got; });
    check('an error in onClose is reported, and the panel is closed all the same', err.length === 1 && /onClose failed/.test(err[0]) && same(await shut(page), CALM), err);
  }
};

const swap = (a, b) => (t) => { if (t.split(a).length !== 2) throw new Error('the edit expects "' + a + '" once'); return t.replace(a, () => b); };
const BROKEN = [
  ['focus does not go in', swap("(kitLayerFocusables(me.inside)[0] || me.inside).focus();", ';'), 'focus in'],
  ['Tab leaves the panel', swap("if (e.key !== 'Tab') return;", 'return;'), 'tab'],
  ['the page behind is not shut', swap("n.inert = true;", ''), 'page behind'],
  ['only the panel\'s own neighbours are shut', swap('n !== document.body && n.parentElement; n = n.parentElement', 'n === top.el; n = n.parentElement'), 'page behind'],
  ['focus does not go back', swap("if (take(node)) return;", 'return;'), 'focus back'],
  ['Escape does not ask', swap("top.leave('escape')", "top.close(true, 'escape')"), 'asks first'],
  ['Escape closes every layer', swap("top.leave('escape')", "kitLayers.slice().reverse().forEach(l => l.leave('escape'))"), 'nested'],
  ['the undo bar is shut under a panel', swap("'.kit-undo, .toast'", "'.toast'"), 'undo bar'],
  ['the lock leaves the panel open', swap("if (!l.dialog) l.close(false, 'page');", ''), 'lock']
];

(async () => {
  const browser = await chromium.launch();
  const runGroup = async (name, edit) => {
    const o = await open(browser, edit);
    try { await GROUPS[name](o.page); } catch (e) { check(name + ': did not run to the end', false, e.message.split('\n')[0]); }
    check(name + ': no script errors', !o.errors.length, o.errors);
    await o.ctx.close();
  };
  for (const name of Object.keys(GROUPS)) if (name.includes(ONLY)) await runGroup(name);
  for (const [fault, edit, group] of BROKEN) {
    if (!group.includes(ONLY)) continue;
    quiet = [];
    await runGroup(group, edit);
    const got = quiet; quiet = null;
    check('changed copy, ' + fault + ': "' + group + '" fails', got.length > 0, got);
  }
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(pass + ' passed, ' + (fail + 1) + ' failed'); process.exit(1); });
