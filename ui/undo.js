// Delardi UI kit: the undo bar (kitUndo, kitUndoClear). No dependencies; inlined after ui/confirm.js, before shell.js
// (whose kitMenuClose ends it). Functions only: nothing runs at load.
// kitUndo({ text, undo, seconds?, done?, lang }) → { el, clear() }
//   The action is already done when the bar shows. text: what was done (text only, never markup); undo(): the tool's
//   reverse, a function that may return a Promise; seconds: the clock, 15 (another value for tests only); done: what the
//   bar says once undone (default Undone. / Отменено.).
//   One bar at a time, at the end of document.body, fixed at the bottom above the page's own bars fixed there (measured
//   when it shows and again with every tick of its clock, so a bar that comes late or grows is not covered), role=status
//   and aria-live=polite (the running seconds are hidden from screen readers). The bar goes into the page with its line
//   of text still empty and the text follows a moment later (KIT_UNDO_SAY_MS): a screen reader announces a change inside
//   a live region it already knows, and often says nothing of a region that arrives already filled. Undo is a real button: it disables itself
//   and calls undo() once; on success the bar says `done` for 3 seconds, on a rejection the error's message (or Could not
//   undo. / Не удалось отменить.) for 6 seconds. A second kitUndo replaces the bar and never calls the first's undo().
//   The bar goes, and its chance with it, at the end of the clock, on kitUndoClear(), on kitMenuClose() (lock) and on
//   pagehide; a late tap on its button does nothing.
const KIT_UNDO_TEXT = {
  en: { undo: 'Undo', done: 'Undone.', failed: 'Could not undo.', s: ' s' },
  ru: { undo: 'Отменить', done: 'Отменено.', failed: 'Не удалось отменить.', s: ' с' }
};
const KIT_UNDO_SAID_MS = { done: 3000, failed: 6000 };
const KIT_UNDO_SAY_MS = 100;
let kitUndoCur = null;
let kitUndoHooked = false;

// The height the page's own bars take at the bottom of the window (fixed or sticky, touching its bottom edge, in its
// lower half), so the undo bar sits above them. The foot of an open side panel (.panel-wrap, under the undo bar) counts
// like a bar of the page: its buttons stay free. The layers above the undo bar (dialogs), the kit's menu and the tools'
// toasts do not count.
function kitUndoLift() {
  const vh = window.innerHeight;
  let lift = 0;
  for (const n of document.body.querySelectorAll('*')) {
    const s = getComputedStyle(n);
    if (s.position !== 'fixed' && s.position !== 'sticky') continue;
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    if (n.closest('.kit-undo, .kit-dlg-wrap, .kit-shell-menu, .modal-wrap, .toast')) continue;
    const r = n.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < vh - 2 || r.top < vh / 2) continue;
    lift = Math.max(lift, vh - r.top);
  }
  return Math.ceil(lift);
}

function kitUndo(opts) {
  const o = opts || {};
  const t = KIT_UNDO_TEXT[o.lang === 'ru' ? 'ru' : 'en'];
  kitUndoClear();
  if (!kitUndoHooked) {
    kitUndoHooked = true;
    window.addEventListener('pagehide', () => kitUndoClear());
  }
  const total = typeof o.seconds === 'number' && o.seconds > 0 ? o.seconds : 15;
  const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const bar = el('div', 'kit-undo');
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');
  bar.lang = o.lang === 'ru' ? 'ru' : 'en';
  const rule = el('div', 'kit-undo-rule');
  rule.setAttribute('aria-hidden', 'true');
  const text = o.text === undefined || o.text === null ? '' : String(o.text);
  const msg = el('div', 'kit-undo-text');
  const secs = el('span', 'kit-undo-secs');
  secs.setAttribute('aria-hidden', 'true');
  const btn = el('button', 'kit-undo-btn', t.undo);
  btn.type = 'button';
  bar.appendChild(rule);
  bar.appendChild(msg);
  bar.appendChild(secs);
  bar.appendChild(btn);

  const end = Date.now() + total * 1000;
  let state = 'running', ticker = null, hideT = null, sayT = null, lifted = -1;
  const me = { el: bar, clear: clear };
  function place() {
    const lift = kitUndoLift();
    if (lift === lifted) return;
    lifted = lift;
    bar.style.bottom = lift ? (lift + 8) + 'px' : '';
  }
  function tick() {
    const left = end - Date.now();
    if (left <= 0) { clear(); return; }
    place();   // a bar of the page that came late, went or changed its height
    const s = Math.ceil(left / 1000) + t.s;
    if (secs.textContent !== s) secs.textContent = s;
    rule.style.transform = 'scaleX(' + Math.max(0, Math.min(1, left / (total * 1000))).toFixed(4) + ')';
  }
  function stop() {
    if (ticker) clearInterval(ticker);
    ticker = null;
  }
  // after Undo: the bar says how it went, without the button and the clock, then goes
  function say(text, ms) {
    if (kitUndoCur !== me || state !== 'undoing') return;
    state = 'said';
    bar.classList.add('kit-undo-said');
    // the button goes, and focus with it if it was there: it is handed to the main content rather than lost
    const held = document.activeElement === btn;
    for (const n of [rule, secs, btn]) if (n.parentNode) n.parentNode.removeChild(n);
    if (held) {
      const main = document.querySelector('main, [role="main"]');
      if (main && !main.closest('[inert]')) {
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
        main.focus({ preventScroll: true });
      }
    }
    msg.textContent = text;
    hideT = setTimeout(clear, ms);
  }
  function clear() {
    if (state === 'gone') return;
    state = 'gone';
    stop();
    if (hideT) clearTimeout(hideT);
    if (sayT) clearTimeout(sayT);
    window.removeEventListener('resize', place);
    if (bar.parentNode) bar.parentNode.removeChild(bar);
    if (kitUndoCur === me) kitUndoCur = null;
  }
  btn.addEventListener('click', () => {
    if (state !== 'running' || kitUndoCur !== me || Date.now() >= end) return;
    state = 'undoing';
    btn.disabled = true;
    stop();
    let p;
    try { p = Promise.resolve(typeof o.undo === 'function' ? o.undo() : undefined); } catch (e) { p = Promise.reject(e); }
    p.then(
      () => say(typeof o.done === 'string' && o.done ? o.done : t.done, KIT_UNDO_SAID_MS.done),
      e => say(e && typeof e.message === 'string' && e.message ? e.message : t.failed, KIT_UNDO_SAID_MS.failed));
  });

  kitUndoCur = me;
  document.body.appendChild(bar);
  // the text comes after the (empty) live region is in the page, so that it is announced; after Undo, say() has the word
  sayT = setTimeout(() => { sayT = null; if (state === 'running' || state === 'undoing') msg.textContent = text; }, KIT_UNDO_SAY_MS);
  tick();
  window.addEventListener('resize', place);
  ticker = setInterval(tick, 200);
  return me;
}

// Ends the chance to undo: the bar goes at once (lock, sign-out, the page going away; kitMenuClose calls it).
function kitUndoClear() {
  if (kitUndoCur) kitUndoCur.clear();
}
