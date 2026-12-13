// Delardi UI kit: unsaved typing asks (kitUnsaved, kitUnsavedAsk, kitUnsavedBack). Needs ui/confirm.js (kitConfirm);
// inlined after it and before shell.js, whose ways out ask through kitUnsavedAsk. Functions only: nothing runs at load.
// kitUnsaved(fn | null): the tool registers one function that returns true while something typed is not saved (null
//   switches it off). While it does, closing or reloading the tab shows the browser's own warning.
// kitUnsavedAsk(lang) → Promise<boolean>: true at once when nothing is unsaved; otherwise the question "Leave without
//   saving?" (Stay focused, Leave), and its answer. While it is open, a second call gets the same promise. Stay gives the
//   focus and the caret back to the last field that had the focus, when the way out had taken them (a tap in the bar or
//   in the menu).
// kitUnsavedBack({ lang: () => 'en'|'ru', onLeave }) → { off() }: the browser's Back asks the same question. While
//   something is unsaved the kit keeps one guard step in the history, at the same address (checked after any input,
//   change, click or key, so a change made by a button alone counts too); a Back off it is held (the
//   guard goes back at once) and asked: Stay leaves address and history as before, Leave calls onLeave() (the tool
//   drops the typing) and goes back past the guard, so one Back goes where it would have gone. Any further Back while a
//   question is open (this one or another way out's) is held the same way and adds nothing. A guard left over after a
//   save is passed by itself: a Back off it while nothing is unsaved goes on at once.
// After Leave the browser's warning stays quiet for that one way out only: until the page moves (hashchange, popstate,
// pageshow) or for a second, whichever comes first; then it warns again while something is unsaved. A lock the sign-in
// code starts itself (ui/hub.js: kitHubLeaving) never warns.
const KIT_UNSAVED_TEXT = {
  en: { title: 'Leave without saving?', body: 'What you typed is not saved.', stay: 'Stay', leave: 'Leave' },
  ru: { title: 'Закрыть без сохранения?', body: 'Введённое не сохранено.', stay: 'Остаться', leave: 'Закрыть' }
};
// fn: the tool's function; asking: the open question's promise; leaving: the person said Leave and the way out is under
// way (the browser's warning stays quiet), timer: its end; field: the last editable element that took focus.
const kitUnsavedState = { fn: null, hooked: false, asking: null, leaving: false, timer: null, field: null };

function kitUnsavedDirty() {
  const f = kitUnsavedState.fn;
  if (typeof f !== 'function') return false;
  try { return f() === true; } catch (e) { return false; }
}

function kitUnsavedEditable(n) {
  if (!n || n.nodeType !== 1) return false;
  if (n.tagName === 'TEXTAREA') return true;
  if (n.tagName === 'INPUT') return !/^(button|submit|reset|checkbox|radio|file|image|range|color|hidden)$/i.test(n.type);
  return !!n.isContentEditable;
}

function kitUnsavedHook() {
  const st = kitUnsavedState;
  if (st.hooked) return;
  st.hooked = true;
  // quiet too while the sign-in code takes the page away itself (Lock in another tab, the idle lock, a session the
  // server ended): ui/hub.js sets kitHubLeaving before it goes
  window.addEventListener('beforeunload', e => {
    if (st.leaving || (typeof kitHubLeaving !== 'undefined' && kitHubLeaving) || !kitUnsavedDirty()) return;
    e.preventDefault();
    e.returnValue = '';
  });
  document.addEventListener('focusin', e => { if (kitUnsavedEditable(e.target)) st.field = e.target; }, true);
  document.addEventListener('input', kitUnsavedStayed, true);
  window.addEventListener('hashchange', kitUnsavedStayed);
  window.addEventListener('popstate', kitUnsavedStayed);
  window.addEventListener('pageshow', kitUnsavedStayed);
}

// Leave was said and the way out goes now: the browser's warning keeps quiet for it alone.
function kitUnsavedLeaving() {
  const st = kitUnsavedState;
  if (!kitUnsavedDirty()) return;
  st.leaving = true;
  clearTimeout(st.timer);
  st.timer = setTimeout(kitUnsavedStayed, 1000);
}

// The question open now (its promise), or null.
function kitUnsavedAsking() {
  return kitUnsavedState.asking;
}

function kitUnsaved(fn) {
  kitUnsavedState.fn = typeof fn === 'function' ? fn : null;
  kitUnsavedStayed();
  if (kitUnsavedState.fn) kitUnsavedHook();
}

// The last field that had the focus, when the way out took it away (a click on a link or button, or the menu, moves focus
// there; a tap in iPad Safari leaves it on the body): Stay gives it back, with its caret.
function kitUnsavedField() {
  const a = document.activeElement, f = kitUnsavedState.field;
  if (kitUnsavedEditable(a)) return null;
  if (!kitUnsavedEditable(f) || !f.isConnected) return null;
  let s = null, e = null;
  try { s = f.selectionStart; e = f.selectionEnd; } catch (err) { /* a field with no caret */ }
  return { f, s, e };
}

function kitUnsavedAsk(lang) {
  const st = kitUnsavedState;
  if (st.asking) return st.asking;
  if (!kitUnsavedDirty()) return Promise.resolve(true);
  const t = KIT_UNSAVED_TEXT[lang === 'ru' ? 'ru' : 'en'];
  const back = kitUnsavedField();
  const p = kitConfirm({ title: t.title, body: t.body, ok: t.leave, cancel: t.stay, lang: lang }).then(go => {
    if (st.asking === p) st.asking = null;
    if (go) { kitUnsavedLeaving(); return true; }
    const f = back && back.f;
    if (f && f.isConnected && !f.disabled && f.getClientRects().length) {
      f.focus({ preventScroll: true });
      if (back.s !== null && typeof f.setSelectionRange === 'function') { try { f.setSelectionRange(back.s, back.e); } catch (err) { /* no caret */ } }
    }
    return false;
  });
  st.asking = p;
  return p;
}

// The way out after Leave is over, or was refused (the tool's own beforeLeave said no): the browser's warning is on again
// while something is unsaved.
function kitUnsavedStayed() {
  const st = kitUnsavedState;
  st.leaving = false;
  clearTimeout(st.timer);
  st.timer = null;
}

function kitUnsavedBack(opts) {
  const o = opts || {};
  const lang = () => ((typeof o.lang === 'function' ? o.lang() : o.lang) === 'ru' ? 'ru' : 'en');
  const isGuard = s => !!(s && typeof s === 'object' && s.kitUnsavedGuard);
  // on: switched on; onGuard: the page is on the guard step, whose address is guardHref; held: a Back is being asked
  let on = true, onGuard = isGuard(history.state), guardHref = onGuard ? location.href : null, held = false;
  function guard() {
    // the way back to another tool's page (ui/back.js) is carried one step further, so the page's Back still finds it
    const st = typeof kitBackState === 'function' ? kitBackState({ kitUnsavedGuard: 1 }, kitBackHere(), 1) : { kitUnsavedGuard: 1 };
    try { history.pushState(st, '', location.href); } catch (e) { return false; }
    onGuard = true;
    guardHref = location.href;
    return true;
  }
  function arm() {
    if (!on || held || !kitUnsavedDirty()) return;
    if (isGuard(history.state)) { onGuard = true; guardHref = location.href; return; }
    guard();
  }
  // after any input, change, click or key (the tool's own handler has run by then), whatever made the typing unsaved
  const later = () => { setTimeout(arm, 0); };
  const EVENTS = ['input', 'change', 'click', 'keyup'];
  function onPop(e) {
    if (!on) return;
    // arrived on a guard step (Forward, or Back onto an older one)
    if (isGuard(e.state)) { onGuard = true; guardHref = location.href; return; }
    const offGuard = onGuard && location.href === guardHref;
    onGuard = false;
    if (!offGuard) return;
    // a Back off the guard: the page is now on the step below it, at the same address. While a question is open (this
    // one's or another way out's) the Back is only held: the guard goes back, and the open question decides.
    if (held || kitUnsavedState.asking) { guard(); return; }
    if (!kitUnsavedDirty()) { try { history.back(); } catch (err) { /* nothing before */ } return; }
    held = true;
    const steps = guard() ? -2 : -1;
    kitUnsavedAsk(lang()).then(go => {
      held = false;
      if (!on) return;
      if (!go) { arm(); return; }
      kitUnsavedLeaving();
      if (typeof o.onLeave === 'function') { try { o.onLeave(); } catch (err) { /* the tool's own business */ } }
      try { history.go(steps); } catch (err) { /* nothing before */ }
    });
  }
  window.addEventListener('popstate', onPop);
  for (const t of EVENTS) document.addEventListener(t, later, true);
  later();
  return {
    off() {
      on = false;
      window.removeEventListener('popstate', onPop);
      for (const t of EVENTS) document.removeEventListener(t, later, true);
    }
  };
}
