// The kit's controller for pop-up panels (ui/layer.js: kitLayer; guideline v4, usability item 6), on a small invented page
// that loads the kit's own files, with a panel deep in the page as the tools draw theirs, the confirm (ui/confirm.js) over
// it, the undo bar and the unsaved question. The kit's dialog, which stands on it, is checked by qa/shell.cjs and
// qa/actions.cjs. Ends with changed copies of the script, each of which must fail the check named beside it.
// The seven tools' built pages and Home are opened too (qa/lib/v4tools.cjs): nothing of theirs lies over an open confirm.
// Run from anywhere:  node qa/layer.cjs   (ONLY="text" runs the groups whose name contains it)
'use strict';
const { chromium } = require('playwright');
const S = require('./lib/v4sweep.cjs');
const T = require('./lib/v4tools.cjs');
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
const STOP = new Error('the first failing check of a changed copy');
const check = (name, ok, got) => {
  if (quiet) { if (!ok) { quiet.push(name); throw STOP; } return; }
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  → ' + JSON.stringify(got)));
};
// edit: a changed copy of ui/layer.js, or { file: edit } for several of the kit's files
async function open(browser, edit) {
  const edits = typeof edit === 'function' ? { [FILE]: edit } : edit || {};
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, reducedMotion: 'reduce' });
  await S.serveRepo(ctx, (rel, text) => (edits[rel] ? edits[rel](text) : null));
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

// What lies on top in the middle of the confirm's button: the button itself, or what a tap there would hit instead. A tap
// goes through what is inert, so everything is made to take taps for the look.
const onTop = (page, sel = '.kit-dlg [data-kit-ok]') => page.evaluate((sel) => {
  const b = document.querySelector(sel), r = b.getBoundingClientRect(), was = [...document.querySelectorAll('[inert]')];
  was.forEach(n => { n.inert = false; });
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  was.forEach(n => { n.inert = true; });
  return at === b || b.contains(at) ? 'button' : at ? at.id || at.className || at.tagName : null;
}, sel);

// Where the toast is, and what a tap in the middle of each of the dialog's buttons would hit if everything, the toast too,
// took taps (it is inert under a dialog, and lets them through).
const toastAt = (page) => page.evaluate(() => {
  const t = document.querySelector('#toast'), r = t.getBoundingClientRect(), was = [...document.querySelectorAll('[inert]')], own = t.style.pointerEvents;
  was.forEach(n => { n.inert = false; }); t.style.pointerEvents = 'auto';
  const btns = [...document.querySelectorAll('.kit-dlg-actions button')].map(b => {
    const q = b.getBoundingClientRect(), at = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return { hit: !!at && (at === b || b.contains(at)), over: r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom };
  });
  was.forEach(n => { n.inert = true; }); t.style.pointerEvents = own;
  const cs = getComputedStyle(t);
  return { box: [r.left, r.top, r.right, r.bottom].map(Math.round), w: innerWidth, h: innerHeight, btns, cut: t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1,
    look: [cs.backgroundColor, cs.color, cs.borderTopWidth, cs.opacity].join(' ') };
});
const toastOk = (a) => a.btns.length > 0 && a.btns.every(b => b.hit && !b.over) && a.box[0] >= 8 && a.box[2] <= a.w - 8 && a.box[1] >= 8 && a.box[1] <= 24 && a.box[3] < a.h / 2 && !a.cut &&
  Math.abs(a.box[0] - (a.w - a.box[2])) <= 1;

const GROUPS = {
  'a late modal': async (page) => {
    // a tool's own modal put into the page by an answer that came late, while a confirm is open
    const late = (id, css, at, cls) => page.evaluate(async ([id, css, at, cls]) => {
      const n = document.createElement('div'); n.id = id; n.className = cls; n.style.cssText = css;
      n.innerHTML = '<div class="modal-scrim"></div><section class="modal" style="height:100%;width:100%"><button style="width:100%;height:100%" onclick="log.push(\'hit \' + this.parentNode.parentNode.id)">Zz</button></section>';
      document.querySelector(at).append(n); await new Promise(r => setTimeout(r, 5));
    }, [id, css || '', at || 'body', cls === undefined ? 'modal-wrap' : cls]);
    const ask = () => page.evaluate(() => { $('#open').focus(); window.said = undefined; kitConfirm({ title: 'Zz delete?', ok: 'Delete', danger: true, lang: 'en' }).then(v => { said = v; }); });
    await ask(); await late('m1');
    check('a modal that comes under an open confirm lies under it', await onTop(page) === 'button', await onTop(page));
    check('and is shut', (await shut(page)).inert.split(',').includes('m1'), await shut(page));
    await page.click('[data-kit-cancel]'); await tick(page);
    check('the confirm closed: the modal is free and takes the tap', await page.evaluate(() => said === false && !$('#m1').inert));
    await page.mouse.click(500, 380);
    check('its button works', (await page.evaluate(() => log.join())) === 'hit m1', await page.evaluate(() => log));
    await page.evaluate(() => $('#m1').remove());
    // whatever its place in the stacking order, and however deep in the page
    await ask(); await late('m2', 'z-index: 9999'); await late('m3', 'z-index: 9999', '#main');
    check('nothing the kit shuts is over the dialog: beside it, with a higher z-index', await onTop(page) === 'button', await onTop(page));
    check('a toast alone stays over it', await page.evaluate(async () => { const n = document.createElement('div'); n.className = 'toast'; n.id = 't1'; document.body.append(n); await new Promise(r => setTimeout(r, 5));
      const z = Number(getComputedStyle(n).zIndex); return z > Number(getComputedStyle($('.kit-dlg-wrap')).zIndex) && n.style.zIndex === ''; }));
    await page.keyboard.press('Escape'); await tick(page);
    check('closed: what was put lower is back in its own place', await page.evaluate(() => [$('#m2'), $('#m3')].every(n => n.style.zIndex === '9999' && !n.inert) && $('#app').style.isolation === ''), await page.evaluate(() => [$('#m2').style.cssText, $('#app').style.cssText]));
    await page.evaluate(() => { for (const id of ['m2', 'm3', 't1']) $('#' + id).remove(); });
    check('the page is as it was', same(await shut(page), CALM), await shut(page));
    // the tool's own change to what is shut stays: only what the kit wrote is taken back
    await ask(); await late('m4', 'z-index: 9999'); await late('m5', 'z-index: 9999'); await late('m6', 'position:static', 'body', '');
    const kits = await page.evaluate(async () => { const z = ['m4', 'm5', 'm6'].map(i => $('#' + i).style.zIndex + '/' + $('#' + i).style.isolation).join(); $('#m4').style.zIndex = '7'; $('#m5').style.zIndex = '500'; $('#m6').style.isolation = 'auto'; return z; });
    await late('m7');                                        // the kit looks again: 500 is over the dialog and goes lower once more
    const again = await page.evaluate(() => $('#m5').style.zIndex);
    await page.evaluate(() => { $('#m6').style.isolation = 'auto'; }); await page.keyboard.press('Escape'); await tick(page);
    const own = await page.evaluate(() => [$('#m4').style.zIndex, $('#m5').style.zIndex, $('#m6').style.isolation].join());
    check('closed: a place the tool gave it meanwhile is kept', kits === '114/,114/,/isolate' && again === '114' && own === '7,500,auto', [kits, again, own]);
    await page.evaluate(() => { for (const id of ['m4', 'm5', 'm6', 'm7']) $('#' + id).remove(); });
    // the cover of the sign-in (ui/hub.js) is over everything and is never shut: it takes the taps
    await ask(); await page.evaluate(async () => { const c = document.createElement('div'); c.id = 'hub-cover'; c.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#fff'; document.body.append(c); await new Promise(r => setTimeout(r, 5)); });
    check('the sign-in cover is over a dialog and takes the taps', await page.evaluate(() => { const r = $('[data-kit-ok]').getBoundingClientRect(); return !$('#hub-cover').inert && document.elementFromPoint(r.left + 5, r.top + 5) === $('#hub-cover'); }));
    await page.evaluate(() => { $('#hub-cover').remove(); kitConfirmCancel(); });
  },
  'after the dialog': async (page) => {
    // kitDlgAfter: what must not be drawn while a dialog is open waits for it
    const got = await page.evaluate(async () => {
      const out = [], a = () => out.push('a'), wait = () => new Promise(r => setTimeout(r, 5));
      kitDlgAfter(a); out.push('|');                                                   // none open: at once
      kitDialog({ title: 'Zz', lang: 'en' }); kitDlgAfter(a); kitDlgAfter(a); await wait(); out.push('|');
      const d = kitDialog({ title: 'Zz two', lang: 'en' }); await wait(); out.push('|');   // replaced by another: still waiting
      d.close(); out.push('.'); await wait(); out.push('|');
      const c = kitConfirm({ title: 'Zz', ok: 'Do it', lang: 'en' }); kitDlgAfter(a);
      const next = c.then(() => { out.push('answer'); });                              // the caller's own code runs first
      kitConfirmCancel(); await next; await wait();
      return out.join('');
    });
    check('it waits for the last dialog to close, runs once, after the caller has its answer', got === 'a||' + '|.a|answera', got);
    const order = await page.evaluate(async () => {
      const out = [], wait = () => new Promise(r => setTimeout(r, 20));
      // the caller's caller has the answer too, before what waited: a tool asks inside a function of its own
      const ask = async () => { const yes = await kitConfirm({ title: 'Zz', ok: 'Do it', lang: 'en' }); return yes; }, outer = async () => { const yes = await ask(); return yes; };
      const c = outer().then(() => { out.push('answer'); });
      kitDlgAfter(() => out.push('waited')); kitConfirmCancel(); await c; await wait(); return out.join();
    });
    check('and after everyone who waits for that answer', order === 'answer,waited', order);
    const back = await page.evaluate(async () => {
      const out = [], wait = () => new Promise(r => setTimeout(r, 20)), third = () => out.push('three' + (kitDlgOpen() ? ' under a dialog' : ''));
      const d = kitDialog({ title: 'Zz', lang: 'en' });
      kitDlgAfter(() => out.push('one')); kitDlgAfter(() => { out.push('two'); window.D2 = kitDialog({ title: 'Zz two', lang: 'en' }); }); kitDlgAfter(third);
      d.close(); await wait(); out.push('|'); D2.close(); await wait(); out.push('|');
      // asked again between the closing and its turn: drawn at once, and once
      const e = kitDialog({ title: 'Zz', lang: 'en' }); kitDlgAfter(third); e.close(); kitDlgAfter(third); await wait();
      return out.join();
    });
    check('one of them opens a dialog: the rest wait for that one; none runs twice', back === 'one,two,|,three,|,three', back);
  },
  'toast': async (page) => {
    // the toast and the dialog's sheet on a phone: at the top while a dialog is open, wherever a tool puts it otherwise
    const t = (css, text) => page.evaluate(([css, text]) => { let n = $('#toast'); if (!n) { n = document.createElement('div'); n.id = 'toast'; n.className = 'toast'; document.body.append(n); } n.style.cssText = css; n.textContent = text; }, [css || '', text || 'Zz saved.']);
    const ask = (body) => page.evaluate((body) => { $('#open').focus(); kitConfirm({ title: 'Zz delete?', body, ok: 'Delete', danger: true, lang: 'en' }); }, body || 'Zz');
    const LONG = 'Zz the list could not be read again, and what is on the screen may be old. '.repeat(3);
    await page.setViewportSize({ width: 390, height: 844 });
    await t(); const before = await toastAt(page); await ask();
    check('phone, a toast already up when the dialog opens: at the top, off the buttons', toastOk(await toastAt(page)), await toastAt(page));
    await page.evaluate(() => { kitConfirmCancel(); kitDialog({ title: 'Zz two', lang: 'en' }); });
    check('another dialog in its place: still there', toastOk(await toastAt(page)), await toastAt(page));
    await page.keyboard.press('Escape');
    check('closed: back in its own place', same((await toastAt(page)).box, before.box), [before, await toastAt(page)]);
    await t('bottom: 90px', LONG); await ask();
    check('a long one with a place written on it by the tool', toastOk(await toastAt(page)), await toastAt(page));
    await page.setViewportSize({ width: 360, height: 480 }); await page.evaluate(() => kitConfirmCancel()); await ask('Zz text. '.repeat(200));
    check('a low window, a dialog as high as it gets: over its title at most, never its buttons', toastOk(await toastAt(page)), await toastAt(page));
    await page.evaluate(() => kitConfirmCancel()); await t(); await page.setViewportSize({ width: 721, height: 800 });
    const wide = await toastAt(page); await ask();
    check('from 721 px, where the dialog is in the middle, the toast stays where it is', same((await toastAt(page)).box, wide.box), [wide, await toastAt(page)]);
    await page.evaluate(() => { kitConfirmCancel(); $('#toast').remove(); });
    await page.evaluate(() => { kitDialog({ title: 'Zz', lang: 'en' }).el.remove(); }); await tick(page);
    check('a dialog thrown out of the page without closing leaves nothing behind', await page.evaluate(() => document.documentElement.className) === '', await page.evaluate(() => document.documentElement.className));
  },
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
    const threw = await page.evaluate(async () => { const was = console.error, got = [], ask = window.OPTS.canClose; console.error = (...a) => got.push(String(a[0])); let r; $('#p1').focus();
      L.close(); window.OPTS = { canClose: () => { throw new Error('zz'); } }; $('#open').focus(); $('#open').click();
      try { r = await L.leave('close'); } catch (e) { r = 'threw'; } console.error = was; return { r, got }; });
    await page.keyboard.press('Escape'); await tick(page);
    check('canClose throws: still open, the error reported, nothing uncaught', threw.r === false && threw.got.length === 1 && /canClose failed/.test(threw.got[0]) && !!(await page.$('#pw')), threw);
    await page.evaluate(() => { L.close(); log.length = 0; window.OPTS = { canClose: (r) => { asked.push(r); return ANSWER; } }; $('#open').click(); });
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
  'redrawn behind': async (page) => {
    // the tool's own redraw: the page's content made anew, the page freed and a new bar put in (every tool calls kitHeader)
    const redraw = (how) => page.evaluate((how) => {
      const app = $('#app'), bar = kitHeader({ title: { en: 'Zz', ru: 'Зз' }, tool: null, lang: 'en', onLang() {}, onLock() {} });
      if (how === 'free') { app.inert = false; app.setAttribute('aria-hidden', 'false'); $('#list').innerHTML = '<button id="open">Open</button>'; }
      if (how === 'half') app.inert = false;
      if (how === 'new') { const n = document.createElement('div'); n.id = 'app2'; n.innerHTML = '<button id="open2">New</button>'; app.after(n); }
      $('#head').replaceChildren(bar);
    }, how);
    const over = () => page.evaluate(() => { $('#open').focus(); const w = document.createElement('div'); w.id = 'pw'; w.innerHTML = '<div class="panel" id="pp"><button id="p1">One</button></div>'; document.body.appendChild(w); window.L = kitLayer(w, { inside: w.firstChild }); });
    check('kitLayerOpen: no', await page.evaluate(() => kitLayerOpen()) === false);
    await over();
    check('kitLayerOpen: yes, for a panel too', await page.evaluate(() => kitLayerOpen() && !kitDlgOpen()));
    await redraw('free'); await tick(page);
    let s = await shut(page);
    check('a redraw that frees the page: it is shut again with the new bar', s.inert === 'app,head,inert-before' && s.hidden.split(',').includes('app'), s);
    await redraw('new'); await tick(page);
    s = await shut(page);
    check('a redraw that puts a new page beside it: that is shut too', s.inert.split(',').includes('app2'), s);
    await page.evaluate(() => $('#app2').remove());
    await page.evaluate(() => { $('#app').inert = false; });
    await page.keyboard.press('Shift');
    s = await shut(page);
    check('freed without a new bar: shut again at the next key', s.inert === 'app,head,inert-before', s);
    await redraw('half');
    await page.evaluate(() => { const w = document.createElement('div'); w.id = 'w2'; w.innerHTML = '<button id="z1">Z</button>'; document.body.appendChild(w); window.L2 = kitLayer(w, {}); L2.close(); L.close(); });
    s = await shut(page);
    check('closed after all that: the page is as it was, aria-hidden too', s.inert === 'inert-before' && await page.evaluate(() => [$('#app'), $('#head')].every((n) => n.getAttribute('aria-hidden') === null)) && await page.evaluate(() => !kitLayerOpen()), [s, await page.evaluate(() => $('#app').getAttribute('aria-hidden'))]);
  },
  'no opener': async (page) => {
    // iPad Safari: a tap on a button does not move the focus to it, so the page itself has it
    const none = () => page.evaluate(() => document.activeElement.blur());
    await none();
    await page.evaluate(() => { panel({}); L.close(); });
    check('nothing had the focus: the main content gets it', await at(page) === 'main', await at(page));
    await none();
    await page.evaluate(() => { panel({ fallback: '#other' }); L.close(); });
    check('nothing had the focus: the fallback', await at(page) === 'other', await at(page));
    await none();
    await page.evaluate(() => { panel({}); L.close(); $('#main').outerHTML = '<main id="main"><button id="open">Open</button><div id="host"></div></main>'; });
    await tick(page);
    check('and the page drawn again just after: the new main content', await at(page) === 'main', await at(page));
    await page.evaluate(() => { panel({}); document.activeElement.blur(); kitConfirm({ title: 'Zz?', ok: 'Do it', lang: 'en' }); });
    await page.keyboard.press('Escape'); await tick(page);
    check('a confirm opened by a tap in a panel: the focus goes back into the panel', await at(page) === 'p1', await at(page));
  },
  'radios': async (page) => {
    const G = (n, on, name) => [1, 2, 3].map((i) => '<input type="radio" name="' + (name || n) + '" id="' + n + i + '"' + (i === on ? ' checked' : '') + '>').join('');
    const round = async (key, n) => { const seen = []; for (let i = 0; i < n; i++) { await page.keyboard.press(key); seen.push(await at(page)); } return seen; };
    await page.evaluate((h) => { panel({}, h); }, '<button id="p1">One</button>' + G('r', 2));
    let got = await round('Tab', 3);
    check('a group at the end: Tab goes from its checked radio round to the first control', same(got, ['r2', 'p1', 'r2']), got);
    await page.evaluate(() => $('#p1').focus()); got = await round('Shift+Tab', 2);
    check('Shift+Tab from the first control goes to the checked radio', same(got, ['r2', 'p1']), got);
    await page.evaluate((h) => { L.close(); panel({}, h); }, G('r', 0) + '<button id="p1">One</button>' + G('q', 0));
    check('no radio checked: the first one takes the focus', await at(page) === 'r1', await at(page));
    got = await round('Tab', 3);
    check('no radio checked: each group is one stop, and the round holds', same(got, ['p1', 'q1', 'r1']), got);
    await page.evaluate(() => $('#p1').focus()); got = await round('Shift+Tab', 2);
    check('no radio checked, backwards: from whichever radio the browser stops on, the round holds', /^r\d$/.test(got[0]) && got[1] === 'q1', got);
    await page.evaluate((h) => { L.close(); panel({}, h); }, '<form>' + G('r', 3, 'zz') + '</form><form>' + G('q', 2, 'zz') + '</form>');
    got = [await at(page)].concat(await round('Tab', 2));
    check('the same name in two forms: two groups', same(got, ['r3', 'q2', 'r3']), got);
  },
  'added later': async (page) => {
    // something put in beside the open layer by work that ended late, with no key and no redraw in between
    const later = () => page.evaluate(async () => { window.undone = 0; await new Promise(r => setTimeout(r, 5)); kitUndo({ text: 'Zz late', undo: () => { undone++; }, lang: 'en', seconds: 60 }); await new Promise(r => setTimeout(r, 5)); });
    const bar = () => page.evaluate(() => { const b = $('.kit-undo'); return b && [b.inert, b.getAttribute('aria-hidden')]; });
    const goto = (sel) => page.evaluate(async (sel) => { $(sel).focus(); await null; await null; const a = document.activeElement; return a.id || a.className; }, sel);
    await page.evaluate(() => { $('#open').focus(); kitDialog({ title: 'Zz', lang: 'en' }); });
    await later();
    check('an undo bar that comes while a dialog is open is shut at once', same(await bar(), [true, 'true']), await bar());
    check('and cannot take the focus', (await goto('.kit-undo-btn')) === 'btn primary', await at(page));
    await page.evaluate(() => document.querySelector('.kit-dlg .btn').click());
    check('the dialog closed: the bar is free', same(await bar(), [false, null]), await bar());
    await page.click('.kit-undo-btn');
    check('and its Undo works', (await page.evaluate(() => undone)) === 1);
    await page.evaluate(() => { kitUndoClear(); $('#open').focus(); panel({}); });
    await later();
    check('beside a panel a late undo bar stays usable', same(await bar(), [false, null]) && (await goto('.kit-undo-btn')) === 'kit-undo-btn', await bar());
    // deep in the page, on the panel's own path; and an element that something frees
    await page.evaluate(async () => { const n = document.createElement('div'); n.id = 'late'; n.innerHTML = '<button id="lb">Zz</button>'; $('#main').prepend(n); await null; await null; });
    check('added at another level of the page: shut too', await page.evaluate(() => $('#late').inert), await shut(page));
    await page.evaluate(() => { $('#late').inert = false; $('#p2').focus(); });
    check('the focus taken by something outside comes back to where it was', (await goto('#lb')) === 'p2', await at(page));
    check('nested: a confirm over it shuts what comes late, and frees it when it closes', await page.evaluate(async () => {
      const c = kitConfirm({ title: 'Zz?', ok: 'Do it', lang: 'en' }), n = document.createElement('div'); n.className = 'toast'; document.body.append(n);
      await new Promise(r => setTimeout(r, 5)); const was = n.inert; kitConfirmCancel(); await c; return was && !n.inert && $('#late').inert; }));
    // the watching costs nothing when all is quiet, and ends with the last layer
    const n = await page.evaluate(async () => { const real = kitLayerCover; let calls = 0; window.kitLayerCover = function () { calls++; return real(); };
      const wait = () => new Promise(r => setTimeout(r, 30)), add = () => { const x = document.createElement('i'); document.body.append(x); };
      add(); await wait(); const one = calls; await wait(); const quiet = calls; L.close(); calls = 0; add(); add(); await wait(); const after = calls; window.kitLayerCover = real; return [one, quiet, after]; });
    check('one addition is one look, no loop, and nothing is watched after the last layer', same(n, [1, 1, 0]), n);
    await page.evaluate(() => kitUndoClear());
    check('and the page is as it was', same(await shut(page), CALM), await shut(page));
  },
  'the box itself': async (page) => {
    await page.evaluate(() => { const b = document.createElement('div'); b.innerHTML = '<button id="b1">One</button><p>Zz</p><button id="b2">Two</button>'; $('#open').focus(); kitDialog({ title: 'Zz', body: b, actions: [], lang: 'en' }); });
    check('a dialog with controls in its body only: the focus starts on the box', await at(page) === 'kit-dlg', await at(page));
    await page.keyboard.press('Shift+Tab');
    check('Shift+Tab from the box goes to the last control', await at(page) === 'b2', await at(page));
    await page.evaluate(() => $('.kit-dlg').focus());
    await page.keyboard.press('Tab');
    check('Tab from the box goes to the first', await at(page) === 'b1', await at(page));
    await page.keyboard.press('Escape');
    await page.evaluate(() => { panel({}, '<h2 id="h" tabindex="-1">Zz</h2><button id="p1">One</button><button id="p2">Two</button><p id="t" tabindex="-1">Zz</p>'); $('#h').focus(); });
    await page.keyboard.press('Shift+Tab');
    check('from a heading before the first control: round to the last', await at(page) === 'p2', await at(page));
    await page.evaluate(() => $('#t').focus()); await page.keyboard.press('Tab');
    check('from a text after the last control: round to the first', await at(page) === 'p1', await at(page));
    await page.evaluate(() => { $('#p2').after($('#t')); $('#t').after($('#p1')); $('#t').focus(); }); await page.keyboard.press('Shift+Tab');
    check('from a text between two controls: the one before it', await at(page) === 'p2', await at(page));
  },
  'hidden controls': async (page) => {
    await page.evaluate(() => panel({}, '<input id="v1" style="visibility:hidden"><button id="p1">One</button><button id="p2">Two</button><div style="visibility:hidden"><button id="v2">Zz</button></div>'));
    check('a hidden first field is passed over', await at(page) === 'p1', await at(page));
    await page.keyboard.press('Shift+Tab');
    check('and is no stop: Shift+Tab goes to the last one seen', await at(page) === 'p2', await at(page));
    await page.keyboard.press('Tab');
    check('Tab from there goes to the first one seen', await at(page) === 'p1', await at(page));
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

// The built pages: a modal that comes late, and things with a high z-index beside and inside the page, under an open confirm.
async function tools(browser) {
  for (const [id, t] of Object.entries(T.TOOLS)) {
    const o = await T.open(browser, { tool: id, state: t.states[0], lang: 'en', w: 390, h: 844 }), page = o.page;
    const z = await page.evaluate(async () => {
      kitConfirm({ title: 'Zz delete?', ok: 'Delete', danger: true, lang: 'en' });
      const full = 'position:fixed;inset:0;background:#fff;';
      for (const [css, at] of [['', document.body], ['z-index:110;', document.body], ['z-index:9999;', document.body], ['z-index:9999;', document.querySelector('main')]]) {
        const n = document.createElement('div'); n.className = 'modal-wrap'; n.style.cssText = full + css; n.textContent = 'Zz'; at.append(n);
      }
      await new Promise(r => setTimeout(r, 5));
      const z = (n) => Number(getComputedStyle(n).zIndex), probe = document.createElement('div'); probe.className = 'toast'; document.body.append(probe);
      const out = [z(document.querySelector('.kit-dlg-wrap')), z(document.querySelector('#toast') || probe)]; probe.remove(); return out;
    });
    check(id + ': nothing lies over an open confirm on the built page', await onTop(page) === 'button', await onTop(page));
    if (id !== 'home') check(id + ': a toast does', z[1] > z[0], z);
    check(id + ': no script errors', !o.errors.length, o.errors);
    await o.close();
  }
}

// The tools' own toast with an open confirm on a phone: one already up when it opens, one that comes while it is open, over a
// tool's own panel (Tasks) and with the place the Catalogue writes on it beside its undo bar; afterwards it is back.
// In Access what was refused is another line, which stays and lies under a question (access/src/qa/owncode.js): its passing word is looked at here.
const SAY = { en: ['Zz saved.', 'Zz the connection was lost while the list was read again; what is on the screen may be old.'], ru: ['Zz сохранено.', 'Zz связь прервалась, пока список читался снова; на экране могут быть старые данные.'] };
async function toasts(browser, only, transform) {
  const bad = {};
  for (const [id, t] of Object.entries(T.TOOLS)) for (const lang of ['en', 'ru']) {
    if (t.home || (only && id !== only)) continue;            // Home has no toast
    const states = [t.states[0]].concat(id === 'tasks' ? t.states.filter(s => s.name === 'task') : id === 'crm' ? t.states.filter(s => s.name === 'client-overview') : []);
    for (const st of states) {
      const o = await T.open(browser, { tool: id, state: st, lang, w: 390, h: 844, transform }), page = o.page, wrong = [];
      const say = (n) => page.evaluate(([m, err]) => toast(m, err), [SAY[lang][n], id !== 'access']), rest = () => page.waitForTimeout(260);
      const ask = () => page.evaluate((ru) => { kitConfirm({ title: ru ? 'Zz удалить?' : 'Zz delete?', body: 'Zz', ok: ru ? 'Удалить' : 'Delete', danger: true, lang: ru ? 'ru' : 'en' }); }, lang === 'ru');
      const look = async (what) => { const a = await toastAt(page); if (!toastOk(a) || !/ 1$/.test(a.look)) wrong.push({ what, a }); return a; };
      for (const w of [390, 360]) {
        await page.setViewportSize({ width: w, height: 844 }); await rest();
        for (const bar of id === 'catalogue' ? [false, true] : [false]) {
          if (bar) await page.evaluate(() => { kitUndo({ text: 'Zz removed.', undo: () => true, lang: 'en' }); });
          await say(1); await rest();
          const before = await toastAt(page);
          await ask(); const at = await look(w + (bar ? ' beside the undo bar' : '') + ', already up');
          if (at.look !== before.look) wrong.push({ what: w + ', another look', a: [before.look, at.look] });
          await rest(); await look(w + ', a moment later');
          await page.evaluate(() => kitConfirmCancel()); await rest();
          const after = await toastAt(page); if (!same(after.box, before.box)) wrong.push({ what: w + ', not back', a: [before.box, after.box] });
          await ask(); await say(0); await rest(); await look(w + ', comes while it is open');
          await page.evaluate(() => kitConfirmCancel());
        }
      }
      if (o.errors.length) wrong.push({ what: 'script errors', a: o.errors });
      bad[id + ' ' + st.name + ' ' + lang] = wrong;
      await o.close();
    }
  }
  return bad;
}

const swap = (a, b) => (t) => { if (t.split(a).length !== 2) throw new Error('the edit expects "' + a + '" once'); return t.replace(a, () => b); };
// fault, edit, group, the check that must fail. As in qa/v4-proof.cjs a copy proves something only through its own check:
// every check of the group before it must pass, it must be the first to fail, and a crash (a step that did not run to the
// end, a script error) is not a proof. The group stops there; what follows would only be the consequence.
const BROKEN = [
  ['focus does not go in', swap("(kitLayerFocusables(me.inside)[0] || me.inside).focus();", ';'), 'focus in',
    'focus goes to the first control'],
  ['Tab leaves the panel', swap("if (e.key !== 'Tab') return;", 'return;'), 'tab',
    'Tab goes round inside, past the disabled one'],
  ['the page behind is not shut', swap("n.inert = true;", ''), 'page behind',
    'everything beside the panel is inert, at every level; what was already inert is left alone'],
  ['only the panel\'s own neighbours are shut', swap('n !== document.body && n.parentElement; n = n.parentElement', 'n === top.el; n = n.parentElement'), 'page behind',
    'everything beside the panel is inert, at every level; what was already inert is left alone'],
  ['focus does not go back', swap("if (take(node)) return;", 'return;'), 'focus back',
    'the opener was drawn again: the element with its id'],
  ['Escape does not ask', swap("top.leave('escape')", "top.close(true, 'escape')"), 'asks first',
    'canClose says false: Escape leaves it open, focus and page as they were'],
  ['Escape closes every layer', swap("top.leave('escape')", "kitLayers.slice().reverse().forEach(l => l.leave('escape'))"), 'nested',
    'Escape closes the confirm only'],
  ['the undo bar is shut under a panel', swap("'.kit-undo, .toast'", "'.toast'"), 'undo bar',
    'the undo bar stays usable beside a panel'],
  ['the lock leaves the panel open', swap("if (!l.dialog) l.close(false, 'page');", ';'), 'lock',
    'kitMenuClose (lock) closes the confirm and the panel without asking, and the page is free'],
  ['two presses ask twice', swap('if (asking) return asking;', ''), 'asks first',
    'a Promise: open while it waits, asked once for two presses'],
  ['a canClose that throws closes the panel', swap("ok = false; console.error('kitLayer: canClose failed', err);", "console.error('kitLayer: canClose failed', err);"), 'asks first',
    'canClose throws: still open, the error reported, nothing uncaught'],
  ['aria-hidden is not put back', swap("if (was === null) n.removeAttribute('aria-hidden'); else n.setAttribute('aria-hidden', was);", ''), 'page behind',
    'Escape closes it, and the page is as it was'],
  ['what a redraw left is taken for what was there before', swap('if (!kitLayerHid.has(n)) {', '{'), 'redrawn behind',
    'closed after all that: the page is as it was, aria-hidden too'],
  ['a redraw is not noticed at the next key', swap('const top = kitLayerCover();\n  if (!top) return;', 'const top = kitLayers[kitLayers.length - 1];\n  if (!top) return;'), 'redrawn behind',
    'freed without a new bar: shut again at the next key'],
  ['the page itself counts as what had the focus', swap('if (opener === document.body || opener === document.documentElement) opener = null;', ''), 'no opener',
    'nothing had the focus: the main content gets it'],
  ['every radio is a stop of its own', swap('return all.filter(n => kitLayerStop(n, all) === n);', 'return all;'), 'radios',
    'a group at the end: Tab goes from its checked radio round to the first control'],
  ['what is added beside an open layer is not noticed', swap('kitLayerWatch.observe(', '(() => {})('), 'added later',
    'an undo bar that comes while a dialog is open is shut at once'],
  ['focus outside the layer is not brought back', swap("document.addEventListener('focusin', kitLayerGuard, true);", ''), 'added later',
    'the focus taken by something outside comes back to where it was'],
  ['the watching goes on after the last layer', swap('if (kitLayerWatch) kitLayerWatch.disconnect();', ''), 'added later',
    'one addition is one look, no loop, and nothing is watched after the last layer'],
  ['the box is no boundary for Shift+Tab', swap('|| !all.some(', '|| false && !all.some('), 'the box itself',
    'Shift+Tab from the box goes to the last control'],
  ['a hidden control counts as a stop', swap(" && getComputedStyle(n).visibility === 'visible'", ''), 'hidden controls',
    'a hidden first field is passed over'],
  ['the dialog is no higher than a modal (110) and what is shut keeps its place', { 'ui/kit.css': swap('.kit-dlg-wrap { position: fixed; inset: 0; z-index: 115;', '.kit-dlg-wrap { position: fixed; inset: 0; z-index: 110;'), [FILE]: swap('kitLayerLower(hide);', '') }, 'a late modal',
    'a modal that comes under an open confirm lies under it'],
  ['what is shut keeps its place over the dialog', swap('kitLayerLower(hide);', ''), 'a late modal',
    'nothing the kit shuts is over the dialog: beside it, with a higher z-index'],
  ['the sign-in cover is shut like the rest', swap("c.id === 'hub-cover' || ", ''), 'a late modal',
    'the sign-in cover is over a dialog and takes the taps'],
  ['the old place is put back over the tool\'s own', swap('if (n.style[p] === set) ', ''), 'a late modal',
    'closed: a place the tool gave it meanwhile is kept'],
  ['what waited runs on under a dialog one of them opened', { 'ui/dialog.js': swap('while (kitDlgWait.length && !kitDlgCurrent)', 'for (let go = !kitDlgCurrent; go && kitDlgWait.length;)') }, 'after the dialog',
    'one of them opens a dialog: the rest wait for that one; none runs twice'],
  ['what waited does not wait for the caller\'s caller', { 'ui/dialog.js': swap('setTimeout(kitDlgWaited, 0)', 'queueMicrotask(kitDlgWaited)') }, 'after the dialog',
    'and after everyone who waits for that answer'],
  ['the toast stays at the bottom, over the sheet', swap("classList.toggle('kit-dlg-on'", "classList.toggle('zz'"), 'toast',
    'phone, a toast already up when the dialog opens: at the top, off the buttons'],
  ['a place the tool writes on the toast wins', { 'ui/kit.css': swap('bottom: auto !important;', 'bottom: auto;') }, 'toast',
    'a long one with a place written on it by the tool']
];

(async () => {
  const browser = await chromium.launch();
  const runGroup = async (name, edit) => {
    const o = await open(browser, edit);
    let crash = '';
    try { await GROUPS[name](o.page); } catch (e) { if (e !== STOP) crash = e.message.split('\n')[0]; }
    const errors = o.errors.slice();
    await o.ctx.close();
    if (quiet) return crash || errors.join();                // a changed copy: said apart from its failed check
    if (crash) check(name + ': did not run to the end', false, crash);
    check(name + ': no script errors', !errors.length, errors);
  };
  for (const name of Object.keys(GROUPS)) if (name.includes(ONLY)) await runGroup(name);
  if ('built pages'.includes(ONLY)) await tools(browser).catch(e => check('built pages: ran to the end', false, e.message));
  if ('built toasts'.includes(ONLY)) {
    const all = await toasts(browser).catch(e => ({ 'ran to the end': [e.message] }));
    for (const [name, wrong] of Object.entries(all)) check('toast over a confirm at 390 and 360, ' + name + ': at the top, inside the window, off the buttons, and back', !wrong.length, wrong);
    // a changed copy of a built page: the class goes on under another name, so the tool's own place for the toast holds
    const broken = await toasts(browser, 'crm', (h) => { if (!h.includes("'kit-dlg-on'")) throw new Error('no kit-dlg-on in the page'); return h.split("'kit-dlg-on'").join("'zz'"); }).catch(e => ({ crash: [], e: e.message }));
    check('changed copy, the CRM without the class: every view fails', Object.keys(broken).length === 4 && Object.values(broken).every(w => w.some(x => /already up/.test(x.what))), broken);
  }
  for (const [fault, edit, group, own] of BROKEN) {
    if (!group.includes(ONLY)) continue;
    quiet = [];
    let crash;
    try { crash = await runGroup(group, edit); } catch (e) { crash = e.message; }      // the edit does not find its place
    const got = quiet[0] || null; quiet = null;
    check('changed copy, ' + fault + ': fails "' + own + '" and nothing before it', got === own && !crash, { failed: got, crash });
  }
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(pass + ' passed, ' + (fail + 1) + ' failed'); process.exit(1); });
