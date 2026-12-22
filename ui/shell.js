// Delardi UI kit: the one top bar and the one menu (kitHeader, kitMenuClose, kitNewsBody), and what stays pinned (kitPin).
// Needs ui/hub.js (kitHubCall, kitHubAllowed), ui/registry.js (kitTools, kitTool, kitToolName, kitToolHref),
// ui/layer.js (kitLayerClear), ui/dialog.js (kitDialog), ui/confirm.js (kitConfirmCancel), ui/undo.js (kitUndoClear) and ui/unsaved.js (kitUnsavedAsk)
// in the same page; inlined after them. Functions only: nothing runs at load.
// The build puts the wordmark in where __WORDMARK__ stands, as it does for the tool's own code; without it the bar
// shows the word DELARDI.
const KIT_WORDMARK = '__WORDMARK__';
const KIT_SHELL_TEXT = {
  en: { menu: 'Menu', tools: 'Tools', here: 'This tool', lang: 'Language', news: "What's new", help: 'Help', lock: 'Lock',
    close: 'Close the menu', noAccess: 'No access', nothing: 'Nothing new yet.', failed: 'Could not load. Try again later.',
    helpText: 'Questions and answers for this tool are being prepared.',
    helpHome: 'Questions and answers about the tools are being prepared.', home: 'All tools' },
  ru: { menu: 'Меню', tools: 'Инструменты', here: 'Этот инструмент', lang: 'Язык', news: 'Что нового', help: 'Помощь', lock: 'Заблокировать',
    close: 'Закрыть меню', noAccess: 'Нет доступа', nothing: 'Пока ничего нового.', failed: 'Не удалось загрузить. Попробуйте позже.',
    helpText: 'Вопросы и ответы по этому инструменту готовятся.',
    helpHome: 'Вопросы и ответы по инструментам готовятся.', home: 'Все инструменты' }
};
const KIT_MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ru: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
};

// The menu's state lives here, not in the tool: the tool may redraw its bar at any time (a language change, a timed
// refresh) and the open panel stays as it is. lastKey: the control last touched in the panel. A tap on a button in iPad
// Safari does not move focus to it, so document.activeElement alone does not say where the person was.
const kitShell = { open: false, opts: null, wrap: null, panel: null, burger: null, lastKey: null, onKey: null, dlg: null };

function kitShellT(lang) { return KIT_SHELL_TEXT[lang === 'ru' ? 'ru' : 'en']; }
function kitShellEl(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}
function kitShellPick(v, lang) {
  if (typeof v === 'string') return v;
  if (!v || typeof v !== 'object') return '';
  const l = lang === 'ru' ? 'ru' : 'en', o = l === 'ru' ? 'en' : 'ru';
  return typeof v[l] === 'string' && v[l] ? v[l] : (typeof v[o] === 'string' ? v[o] : '');
}

// A way out of the page (the wordmark, a tool, a section, a link among the switches): the menu closes first, then the
// unsaved question is asked (ui/unsaved.js: kitUnsavedAsk, when something typed is not saved), then beforeLeave(href)
// when the tool gives one (true goes, false stays). A modified click (a new tab) is left to the browser.
function kitShellLink(a, href, beforeLeave) {
  a.setAttribute('href', href);
  a.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const to = a.href;
    kitShellClose(true);
    kitShellGo(() => location.assign(to), typeof beforeLeave === 'function' ? () => beforeLeave(to) : null);
  });
  return a;
}
// Lock asks the same questions as a link; the tool's beforeLeave with no address.
function kitShellLock(o) {
  kitShellClose(true);
  kitShellGo(() => { if (typeof o.onLock === 'function') o.onLock(); }, typeof o.beforeLeave === 'function' ? () => o.beforeLeave() : null);
}
// The unsaved question first, then the tool's: a no from either stays. While an unsaved question is open (two fast
// taps, or one asked by another way out), a second way out is not asked again and does not go: the first one decides.
function kitShellGo(go, tool) {
  const lang = kitShell.opts && kitShell.opts.lang === 'ru' ? 'ru' : 'en';
  const open = typeof kitUnsavedAsking === 'function' ? kitUnsavedAsking() : null;
  const ask = typeof kitUnsavedAsk === 'function' ? kitUnsavedAsk(lang) : Promise.resolve(true);
  if (open && ask === open) return;
  ask.then(ok => {
    if (!ok) return false;
    if (!tool) return true;
    return Promise.resolve(tool()).then(yes => {
      if (!yes && typeof kitUnsavedStayed === 'function') kitUnsavedStayed();
      return yes;
    });
  }).then(yes => {
    if (!yes) return;
    if (typeof kitUnsavedLeaving === 'function') kitUnsavedLeaving();
    go();
  }, () => {});
}

// EN / RU: two joined buttons, the current one filled. keyed: inside the menu, where each button has a key.
function kitShellLangSwitch(o, lang, keyed) {
  const t = kitShellT(lang);
  const g = kitShellEl('span', 'kit-lang');
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', t.lang);
  for (const l of ['en', 'ru']) {
    const b = kitShellEl('button', 'kit-hbtn', l.toUpperCase());
    b.type = 'button';
    b.lang = l;
    b.setAttribute('aria-pressed', l === lang ? 'true' : 'false');
    if (keyed) b.setAttribute('data-kit-key', 'lang:' + l);
    b.addEventListener('click', () => { if (l !== lang && typeof o.onLang === 'function') o.onLang(l); });
    g.appendChild(b);
  }
  return g;
}

function kitShellWordmark(alt) {
  if (KIT_WORDMARK.indexOf('__') === 0) {
    const s = kitShellEl('span', 'kit-brand-word', 'Delardi');
    s.setAttribute('aria-label', alt);
    return s;
  }
  const img = document.createElement('img');
  img.src = KIT_WORDMARK;
  img.alt = alt;
  return img;
}

// ---- what stays while the page scrolls (guideline v4, section 4) ----
// The page puts the bar and its tab row in one .kit-top (ui/kit.css: sticky as a whole). To 599 px the bar always scrolls
// away and the tabs stay; from 600 px both stay, unless the bar and the tabs take 20% of the window's height or more: then
// the class kit-bar-goes on <html> lets the bar go too. kitPin measures and decides. It runs after every kitHeader (a
// microtask later, when the tool has put its header in, and before anything is drawn), when the block changes size (a tab
// row that takes a second line, a band) and when the window is resized or turned. The class and the measures sit on <html>, so a
// header built again finds them there. A page without a .kit-top is left alone.
// A band under the tabs (Training) does not count towards the 20% (the rule is about the bar and the tabs), but it is part
// of what is pinned, so it does count for the room kept free above a focused control (--kit-pin-h).
const kitPins = { on: false, queued: false, seen: null, top: null, w: 0, h: 0, timer: 0, zoomed: false, held: false, pointer: false, down: false, y: null };
function kitPinSoon() {
  if (kitPins.queued) return;
  kitPins.queued = true;
  queueMicrotask(() => { kitPins.queued = false; kitPin(); });
}
// The window's height for the rule. An on-screen keyboard must not count as a lower window. An iPad only shrinks the visual
// viewport, which is not read here; where innerHeight itself shrinks, a lower height at the same width is taken from a
// resize only, and on a touch screen not while a field has the focus (that is the keyboard). A greater height or another width
// is always taken. A page zoomed in with two fingers keeps the last height.
// What was not taken then is measured once more when it is over: half a second after the focus left the field or the zoom
// ended (kitPinLater, one timer). Until then a lower height waits, so the bar does not jump while the keyboard closes; each
// resize in that time starts the half second again, and the full height coming back ends the wait.
function kitPinLater() {
  clearTimeout(kitPins.timer);
  kitPins.timer = setTimeout(() => { kitPins.timer = 0; kitPin(true); }, 500);
}
const kitPinField = n => !!n && navigator.maxTouchPoints > 0 && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
function kitPinHeight(resized) {
  const w = document.documentElement.clientWidth, h = window.innerHeight, vv = window.visualViewport;
  const typing = kitPinField(document.activeElement);
  const zoomed = !!vv && vv.scale > 1.01;
  if (resized && kitPins.timer && !zoomed && w === kitPins.w) {
    if (h < kitPins.h) kitPinLater();
    else { clearTimeout(kitPins.timer); kitPins.timer = 0; }
  }
  // a field that a redraw took away sends no focusout: the lower height is looked at again all the same
  if (!resized && !kitPins.timer && !typing && !zoomed && navigator.maxTouchPoints > 0 && w === kitPins.w && h < kitPins.h) kitPinLater();
  if (!kitPins.h || (!zoomed && (w !== kitPins.w || h >= kitPins.h || (resized && !typing && !kitPins.timer)))) { kitPins.w = w; kitPins.h = h; }
  return kitPins.h;
}
// A bar that has scrolled away comes back while it holds the keyboard focus (Shift+Tab from the tabs, back from the menu):
// a focused control is always in view. The class kit-bar-held on <html> only moves the sticking point, so the page stays
// where it was; the focus gone from the bar, it goes again. A tap or a click that puts the focus there does not bring it.
// It stays while the menu or a dialog is open, which gives the focus back to the bar, and while a button of the mouse is
// down: a press on the bar or the tabs must land on what was under it. Only the main button counts, and a press whose end
// is never told (the context menu, a release outside the window, a gesture the browser took over) ends with the next sign
// of that: a key, the context menu, pointercancel, the window losing the focus.
function kitPinHeld(on) {
  kitPins.held = on;
  document.documentElement.classList.toggle('kit-bar-held', on);
  if (!on) kitPin();                               // what is pinned is measured again
  else if (kitPins.y !== null) window.scrollTo({ left: window.scrollX, top: kitPins.y, behavior: 'instant' });
}
function kitPinHold() {
  const bar = kitPins.top && kitPins.top.querySelector('.kit-head');
  const inBar = !!bar && bar.contains(document.activeElement);
  if (inBar && !kitPins.pointer && !kitPins.held) kitPinHeld(true);
  if (inBar || !kitPins.held) return;
  if (kitPins.down) return;
  if (kitShell.open || (typeof kitLayerOpen === 'function' && kitLayerOpen())) return;
  kitPinHeld(false);
}
// Whether it may go is asked a moment later: a redraw or a closing menu takes the focus away and gives it back.
function kitPinHoldSoon() { if (kitPins.held) setTimeout(kitPinHold, 0); }
function kitPinHoldOn() {
  const on = (name, f) => document.addEventListener(name, f, true);
  const up = () => { kitPins.down = false; kitPinHoldSoon(); };
  on('keydown', e => {
    // a modifier on its own (Ctrl held for a click, a screenshot) is not the keyboard moving through the page
    if (e.key === 'Control' || e.key === 'Shift' || e.key === 'Alt' || e.key === 'Meta') return;
    kitPins.pointer = kitPins.down = false;
    kitPinHold();
    // Tab: the browser scrolls to the control before it says that the focus moved, so the place is noted for that moment
    if (e.key === 'Tab') { kitPins.y = window.scrollY; setTimeout(() => { kitPins.y = null; }, 0); }
  });
  on('pointerdown', e => { kitPins.pointer = true; if (e.button === 0) kitPins.down = true; });
  for (const name of ['pointerup', 'pointercancel', 'contextmenu']) on(name, up);
  window.addEventListener('blur', e => { if (e.target === window) up(); });
  on('focusin', e => { if (e.target.closest && e.target.closest('.kit-head')) kitPinHold(); else kitPinHoldSoon(); });
  on('focusout', kitPinHoldSoon);
}
function kitPin(ev) {
  const root = document.documentElement, top = document.querySelector('.kit-top');
  if (!top && !kitPins.top) return;                // a page without the block
  const bar = top && top.querySelector('.kit-head'), tabs = top && top.querySelector('.kit-tabs');
  if (kitPins.top !== top) {                       // a header built again: the old one is let go
    if (kitPins.seen) kitPins.seen.disconnect();
    kitPins.top = top;
    if (top && window.ResizeObserver) {
      if (!kitPins.seen) kitPins.seen = new ResizeObserver(() => kitPin());
      kitPins.seen.observe(top);
    }
  }
  if (!top) {                                      // it was there and is gone (the page is locked)
    root.classList.remove('kit-bar-goes');
    ['--kit-bar-h', '--kit-pin-h'].forEach(p => root.style.removeProperty(p));
  }
  kitPinHoldSoon();
  if (!bar || !tabs) return;
  if (!kitPins.on) {
    kitPins.on = true;
    window.addEventListener('resize', kitPin);
    kitPinHoldOn();
    window.addEventListener('focusout', e => { if (kitPinField(e.target)) kitPinLater(); });
    const vv = window.visualViewport;
    if (vv) vv.addEventListener('resize', () => {
      const was = kitPins.zoomed;
      kitPins.zoomed = vv.scale > 1.01;
      if (was && !kitPins.zoomed) kitPinLater();
    });
  }
  const set = (name, v) => { if (root.style.getPropertyValue(name) !== v) root.style.setProperty(name, v); };
  const winH = kitPinHeight(!!ev), barH = bar.getBoundingClientRect().height, tabsH = tabs.getBoundingClientRect().height;
  if (!barH) return;                               // not drawn (a hidden page, print)
  root.classList.toggle('kit-bar-goes', (barH + tabsH) / winH >= 0.2);
  set('--kit-bar-h', barH + 'px');
  if (kitPins.held) return;                        // measured when the bar has gone again
  // what stays pinned, and 8 px of air: the block without the part its sticking point leaves above the window
  set('--kit-pin-h', Math.round(top.getBoundingClientRect().height + Math.min(0, parseFloat(getComputedStyle(top).top) || 0) + 8) + 'px');
}

// kitHeader(opts) → header.kit-head. See ui/README.md ("The top bar and the menu").
function kitHeader(opts) {
  const o = opts || {};
  const lang = o.lang === 'ru' ? 'ru' : 'en', t = kitShellT(lang);
  const mode = o.mode === 'signedout' || o.mode === 'client' ? o.mode : 'normal';
  const head = kitShellEl('header', 'kit-head kit-bar' + (mode === 'client' ? ' kit-client' : ''));
  const part = (n, name) => { n.setAttribute('data-part', name); head.appendChild(n); return n; };
  kitPinSoon();
  // the page was drawn again: under an open panel or dialog it is shut again, once the tool has put everything in
  if (typeof kitLayerOpen === 'function' && kitLayerOpen()) queueMicrotask(kitLayerCover);

  let brand;
  if (mode !== 'normal') {   // client view and signed out: a plain image, no link
    brand = kitShellEl('span', 'kit-brand');
    brand.appendChild(kitShellWordmark('Delardi'));
  } else {
    brand = kitShellEl('a', 'kit-brand');
    brand.appendChild(kitShellWordmark('Delardi — ' + t.home));
    kitShellLink(brand, o.tool ? '../' : './', o.beforeLeave);
  }
  part(brand, 'brand');
  part(kitShellEl('span', 'kit-rule'), 'rule').setAttribute('aria-hidden', 'true');
  const full = o.tool ? kitToolName(o.tool, lang, true) : kitShellPick(o.title, lang);
  const short = o.tool ? kitToolName(o.tool, lang) : full;
  // titleHref (normal mode only): the name is a link to the tool's own start; the client and signed-out bars have none
  const title = part(kitShellEl(mode === 'normal' && o.titleHref ? 'a' : 'span', 'kit-tool'), 'title');
  // a way out like the others: the unsaved question is asked first
  if (mode === 'normal' && o.titleHref) kitShellLink(title, o.titleHref, o.beforeLeave);
  title.appendChild(kitShellEl('span', 'kit-tool-full', full));
  title.appendChild(kitShellEl('span', 'kit-tool-short', short));
  title.title = full;
  head.appendChild(kitShellEl('span', 'kit-spacer'));

  if (mode === 'signedout' || mode === 'client') {
    part(kitShellLangSwitch(o, lang, false), 'lang');
    if (mode === 'client') {
      // the full label from 600 px; on a phone the short one (leaveClientShort) when given, so the way out reads in full.
      // Its name is the full label either way.
      const label = o.leaveClientLabel || '', short = o.leaveClientShort || '';
      const leave = kitShellEl('button', 'kit-hbtn kit-leave' + (short ? ' kit-leave-has-short' : ''));
      leave.type = 'button';
      leave.appendChild(kitShellEl('span', 'kit-leave-text', label));
      if (short) leave.appendChild(kitShellEl('span', 'kit-leave-short', short));
      if (label) leave.setAttribute('aria-label', label);
      leave.title = label;
      leave.addEventListener('click', () => { if (typeof o.onLeaveClient === 'function') o.onLeaveClient(); });
      part(leave, 'leave');
    }
    kitShell.opts = o;
    kitShell.burger = null;
    if (kitShell.open) kitShellClose(false);
    return head;
  }

  const sw = typeof o.switches === 'function' ? o.switches() : null;
  if (sw && sw.length) {
    const box = kitShellEl('span', 'kit-sw');
    sw.forEach(n => { if (n) box.appendChild(n); });
    // a link among them is a way out, as in the menu
    Array.from(box.querySelectorAll('a[href]')).forEach(a => kitShellLink(a, a.getAttribute('href'), o.beforeLeave));
    part(box, 'switches');
  }
  if (o.person) {
    const who = kitShellEl('span', 'kit-staff', o.person);
    who.title = o.person;
    part(who, 'person');
  }
  const lock = kitShellEl('button', 'kit-hbtn kit-lock', t.lock);
  lock.type = 'button';
  lock.addEventListener('click', () => kitShellLock(kitShell.opts || o));
  part(lock, 'lock');
  const burger = kitShellEl('button', 'kit-hbtn kit-burger');
  burger.type = 'button';
  burger.setAttribute('aria-label', t.menu);
  burger.setAttribute('aria-controls', 'kit-menu');
  burger.setAttribute('aria-expanded', kitShell.open ? 'true' : 'false');
  const bars = kitShellEl('span', 'menu-bars');
  bars.setAttribute('aria-hidden', 'true');
  burger.appendChild(bars);
  burger.addEventListener('click', () => { if (kitShell.open) kitShellClose(true); else kitShellOpen(); });
  part(burger, 'burger');

  // the old bar's burger had focus (the menu was just closed): the new one takes it once the tool has put it in the page
  const had = kitShell.burger && kitShell.burger !== burger && document.activeElement === kitShell.burger;
  if (had) queueMicrotask(() => { if (burger.isConnected && (!document.activeElement || document.activeElement === document.body)) burger.focus({ preventScroll: true }); });
  kitShell.opts = o;
  kitShell.burger = burger;
  if (kitShell.open) kitShellFill();
  return head;
}

function kitShellOpen() {
  if (kitShell.open || !kitShell.opts) return;
  const wrap = kitShellEl('div', 'kit-shell-menu');
  wrap.id = 'kit-menu';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  const scrim = kitShellEl('div', 'kit-shell-scrim');
  scrim.addEventListener('click', () => kitShellClose(true));
  const panel = kitShellEl('div', 'kit-shell-panel');
  // remember the control touched last, before its own handler runs (it may redraw the bar, and so the panel). On the
  // click only: a touch that starts a scroll on a row is not a choice.
  panel.addEventListener('click', e => {
    const c = e.target && e.target.closest ? e.target.closest('[data-kit-key]') : null;
    if (c && panel.contains(c)) kitShell.lastKey = c.getAttribute('data-kit-key');
  }, true);
  wrap.appendChild(scrim);
  wrap.appendChild(panel);
  kitShell.wrap = wrap;
  kitShell.panel = panel;
  kitShell.open = true;
  kitShell.lastKey = null;
  document.body.appendChild(wrap);
  kitShellFill();
  const close = panel.querySelector('[data-kit-key="close"]');
  if (close) close.focus();
  kitShell.onKey = e => {
    if (!kitShell.open || document.querySelector('.kit-dlg-wrap')) return;
    if (e.key === 'Escape') { e.preventDefault(); kitShellClose(true); return; }
    if (e.key !== 'Tab') return;
    const all = Array.from(panel.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'))
      .filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length > 0);
    if (!all.length) { e.preventDefault(); return; }
    const a = all[0], z = all[all.length - 1], inside = panel.contains(document.activeElement);
    if (e.shiftKey && (document.activeElement === a || !inside)) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && (document.activeElement === z || !inside)) { e.preventDefault(); a.focus(); }
  };
  document.addEventListener('keydown', kitShell.onKey);
  if (kitShell.burger) kitShell.burger.setAttribute('aria-expanded', 'true');
}

// Closes the menu if it is open. refocus: focus goes back to the burger (a choice, Escape, a tap beside it).
function kitShellClose(refocus) {
  if (!kitShell.open) return;
  kitShell.open = false;
  if (kitShell.onKey) document.removeEventListener('keydown', kitShell.onKey);
  kitShell.onKey = null;
  if (kitShell.wrap && kitShell.wrap.parentNode) kitShell.wrap.parentNode.removeChild(kitShell.wrap);
  kitShell.wrap = null;
  kitShell.panel = null;
  kitShell.lastKey = null;
  const b = kitShell.burger;
  if (b) {
    b.setAttribute('aria-expanded', 'false');
    // the page stays where it is: the bar comes to the focus (kitPinHold), and after a tap it is in reach as it was
    if (refocus && b.isConnected) b.focus({ preventScroll: !!kitPins.top });
  }
  kitPinHoldSoon();
}

// A tool calls this on lock: the menu closes and leaves the page, and so do the dialogs opened from it, a confirm and the
// undo bar.
function kitMenuClose() {
  kitShellClose(false);
  // "What's new" and Help, opened from the menu, show what this person may see: on lock or a change of person they go too.
  const d = kitShell.dlg;
  kitShell.dlg = null;
  if (d && d.el.isConnected) d.close(false);
  // an open confirm (ui/confirm.js, when the page has it) goes as Cancel
  if (typeof kitConfirmCancel === 'function') kitConfirmCancel();
  // the tool's own panels that are open on kitLayer (ui/layer.js) go without asking
  if (typeof kitLayerClear === 'function') kitLayerClear();
  // the chance to undo ends with the session (ui/undo.js)
  if (typeof kitUndoClear === 'function') kitUndoClear();
}

// The panel's content, built afresh from the latest kitHeader options. Called on open and on every kitHeader call
// while open: the panel element stays, so does its scroll position, and focus goes back to the same control (the one
// with focus, else the one touched last).
function kitShellFill() {
  const panel = kitShell.panel, o = kitShell.opts;
  if (!panel || !o) return;
  const lang = o.lang === 'ru' ? 'ru' : 'en', t = kitShellT(lang);
  const act = document.activeElement;
  const hadFocus = !!(act && panel.contains(act));
  const keyOf = hadFocus ? act.getAttribute('data-kit-key') : null;
  const key = keyOf || kitShell.lastKey;
  const top = panel.scrollTop;
  kitShell.wrap.setAttribute('aria-label', t.menu);
  if (kitShell.wrap.lang !== lang) kitShell.wrap.lang = lang;

  const parts = [];
  const sec = (name, label) => {
    const s = kitShellEl('div', 'kit-p-sec');
    s.setAttribute('data-part', name);
    if (label) s.appendChild(kitShellEl('div', 'kit-p-lbl', label));
    parts.push(s);
    return s;
  };
  const row = (tag, text, k) => {
    const n = kitShellEl(tag, 'kit-p-row', text);
    if (tag === 'button') n.type = 'button';
    if (k) n.setAttribute('data-kit-key', k);
    return n;
  };

  // 1. the person, and the tool's note
  const head = kitShellEl('div', 'kit-p-head');
  head.setAttribute('data-part', 'person');
  const who = kitShellEl('div', 'kit-p-id');
  who.appendChild(kitShellEl('div', 'kit-p-who', o.person || t.menu));
  if (o.personNote) who.appendChild(kitShellEl('div', 'kit-p-note', o.personNote));
  head.appendChild(who);
  const close = kitShellEl('button', 'kit-hbtn kit-p-close', '\u00D7');
  close.type = 'button';
  close.setAttribute('aria-label', t.close);
  close.setAttribute('data-kit-key', 'close');
  close.addEventListener('click', () => kitShellClose(true));
  head.appendChild(close);
  parts.push(head);

  // 2. the tools, from the registry
  const tools = sec('tools', t.tools);
  const ul = kitShellEl('ul', 'kit-p-list');
  const here = o.tool ? kitTool(o.tool) : null;
  for (const tl of kitTools()) {
    const isHere = !!here && here.id === tl.id;
    const allowed = typeof kitHubAllowed !== 'function' || kitHubAllowed(tl.id);
    if (!isHere && !allowed && tl.no_right === 'hide') continue;
    // a tool's page is one folder down from the home page (tool null), and beside the tool's own
    const href = kitToolHref(tl.id, '', o.tool ? undefined : '');
    const name = kitToolName(tl.id, lang);
    const li = document.createElement('li');
    let item;
    if (isHere) {
      item = kitShellEl('span', 'kit-p-item', name);
      item.setAttribute('aria-current', 'page');
    } else if (!allowed || !href) {
      item = kitShellEl('span', 'kit-p-item', name);
      item.setAttribute('aria-disabled', 'true');
      item.title = t.noAccess;
      const sr = kitShellEl('span', 'sr-only', ' — ' + t.noAccess);
      item.appendChild(sr);
    } else {
      item = kitShellEl('a', 'kit-p-item', name);
      item.setAttribute('data-kit-key', 'tool:' + tl.id);
      kitShellLink(item, href, o.beforeLeave);
    }
    li.appendChild(item);
    ul.appendChild(li);
  }
  tools.appendChild(ul);

  // 3. this tool's sections (the same links as its tabs)
  const sections = Array.isArray(o.sections) ? o.sections.filter(s => s && s.href) : [];
  if (sections.length) {
    const s = sec('sections', t.here);
    const list = kitShellEl('ul', 'kit-p-list');
    sections.forEach((x, i) => {
      const li = document.createElement('li');
      const a = kitShellEl('a', 'kit-p-item', x.label);
      a.setAttribute('data-kit-key', 'sec:' + i);
      if (x.current) a.setAttribute('aria-current', 'page');
      kitShellLink(a, x.href, o.beforeLeave);
      li.appendChild(a);
      list.appendChild(li);
    });
    s.appendChild(list);
  }

  // 4. the tool's own switches (shown in the menu on a phone only, where the bar has no room for them)
  const sw = typeof o.switches === 'function' ? o.switches() : null;
  if (sw && sw.length) {
    const s = sec('switches', null);
    s.classList.add('kit-p-sw');
    sw.forEach(n => { if (n) s.appendChild(n); });
    Array.from(s.querySelectorAll('a[href], button, input, select, textarea')).forEach((n, i) => {
      if (!n.hasAttribute('data-kit-key')) n.setAttribute('data-kit-key', 'sw:' + i);
    });
    // a link among them is a way out like a section: the menu closes as it goes
    Array.from(s.querySelectorAll('a[href]')).forEach(a => kitShellLink(a, a.getAttribute('href'), o.beforeLeave));
  }

  // 4b. the switches that belong in the menu at every size (guideline v4, G15), each under its own heading
  const groups = typeof o.menuSwitches === 'function' ? o.menuSwitches() : null;
  (Array.isArray(groups) ? groups : []).forEach((g, gi) => {
    const nodes = g && Array.isArray(g.nodes) ? g.nodes.filter(Boolean) : [];
    if (!nodes.length) return;
    const s = sec('switches', g.label);
    const set = kitShellEl('span', 'kit-lang kit-p-lang');
    set.setAttribute('role', 'group');
    if (g.label) set.setAttribute('aria-label', g.label);
    nodes.forEach((n, i) => {
      if (!n.hasAttribute('data-kit-key')) n.setAttribute('data-kit-key', 'msw:' + gi + ':' + i);
      set.appendChild(n);
    });
    // a link among them is a way out like the rest
    Array.from(set.querySelectorAll('a[href]')).forEach(a => kitShellLink(a, a.getAttribute('href'), o.beforeLeave));
    s.appendChild(set);
  });

  // 5. language
  const ls = sec('lang', t.lang);
  const lsw = kitShellLangSwitch(o, lang, true);
  lsw.classList.add('kit-p-lang');
  ls.appendChild(lsw);

  // 6, 7. What's new, Help
  const rows = kitShellEl('div', 'kit-p-sec kit-p-rows');
  const news = row('button', t.news, 'news');
  news.setAttribute('data-part', 'news');
  news.addEventListener('click', () => { kitShellClose(true); kitShell.dlg = kitShellNews(lang); });
  const help = row('button', t.help, 'help');
  help.setAttribute('data-part', 'help');
  help.addEventListener('click', () => {
    kitShellClose(true);
    // the home page (no tool) speaks of the tools, a tool of itself
    kitShell.dlg = kitDialog({ title: t.help, body: kitShellEl('p', 'kit-calm', o.tool ? t.helpText : t.helpHome), lang: lang });
  });
  rows.appendChild(news);
  rows.appendChild(help);
  parts.push(rows);

  // 8. Lock
  const ll = kitShellEl('div', 'kit-p-sec kit-p-end');
  const lock = kitShellEl('button', 'kit-hbtn kit-p-lock', t.lock);
  lock.type = 'button';
  lock.setAttribute('data-part', 'lock');
  lock.setAttribute('data-kit-key', 'lock');
  lock.addEventListener('click', () => kitShellLock(o));
  ll.appendChild(lock);
  parts.push(ll);

  panel.replaceChildren.apply(panel, parts);
  panel.scrollTop = top;
  if (key) {
    const n = panel.querySelector('[data-kit-key="' + key.replace(/["\\]/g, '') + '"]');
    if (n && n.getClientRects().length) n.focus({ preventScroll: true });
    else if (hadFocus) close.focus({ preventScroll: true });
  }
  panel.scrollTop = top;
}

// "16 Nov 2026" / "16 ноя 2026" on the device's own calendar; '' for a value that is not a date.
function kitShellDate(v, lang) {
  const d = new Date(v);
  if (!v || isNaN(d.getTime())) return '';
  return d.getDate() + ' ' + KIT_MONTHS[lang === 'ru' ? 'ru' : 'en'][d.getMonth()] + ' ' + d.getFullYear();
}

// The announcements as a list, newest first: title, date, text with its line breaks; text only, never markup.
// items: [{ id, published_at, title: { en, ru }, body: { en, ru } }]. With nothing to show, one calm line.
function kitNewsBody(items, lang) {
  const t = kitShellT(lang);
  const list = (Array.isArray(items) ? items : []).filter(n => n && typeof n === 'object')
    .map(n => ({ at: new Date(n.published_at).getTime(), raw: n.published_at, head: kitShellPick(n.title, lang), text: kitShellPick(n.body, lang) }))
    .filter(n => n.head.trim() || n.text.trim());
  list.sort((a, b) => (isNaN(b.at) ? -Infinity : b.at) - (isNaN(a.at) ? -Infinity : a.at));
  if (!list.length) return kitShellEl('p', 'kit-calm', t.nothing);
  const box = kitShellEl('div', 'kit-news');
  for (const n of list) {
    const it = kitShellEl('article', 'kit-news-item');
    it.appendChild(kitShellEl('h3', 'kit-news-title', n.head));
    const date = kitShellDate(n.raw, lang);
    if (date) it.appendChild(kitShellEl('p', 'kit-news-date', date));
    if (n.text) it.appendChild(kitShellEl('p', 'kit-news-text', n.text));
    box.appendChild(it);
  }
  return box;
}

// "What's new": the dialog opens at once; the list from hub-api fills it. A refusal (an older service that does not
// know "news"), no answer, or an empty list each give one calm line.
function kitShellNews(lang) {
  const t = kitShellT(lang);
  const body = kitShellEl('div', 'kit-news-wrap');
  body.setAttribute('aria-busy', 'true');
  const d = kitDialog({ title: t.news, body: body, lang: lang });
  const tokenNow = () => { try { const s = JSON.parse(localStorage.getItem('delardi_session') || 'null'); return s && s.token ? s.token : null; } catch (e) { return null; } };
  const token = tokenNow();
  // An answer for a session that has since ended or changed hands is not shown: the dialog closes instead.
  const show = n => {
    if (!d.el.isConnected) return;
    if (tokenNow() !== token) { d.close(false); return; }
    body.replaceChildren(n); body.removeAttribute('aria-busy');
  };
  const failed = () => show(kitShellEl('p', 'kit-calm', t.failed));
  let call;
  try { call = Promise.resolve(kitHubCall('news', { token: token })); } catch (e) { call = Promise.reject(e); }
  call.then(r => {
    if (r && r.status === 200 && r.data && Array.isArray(r.data.news)) show(kitNewsBody(r.data.news, lang));
    else failed();
  }, failed);
  return d;
}
