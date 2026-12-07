// Delardi UI kit: unsaved typing asks (kitUnsaved, kitUnsavedAsk, kitUnsavedBack). Needs ui/confirm.js (kitConfirm);
// inlined after it and before shell.js, whose ways out ask through kitUnsavedAsk. Functions only: nothing runs at load.
// kitUnsaved(fn | null): the tool registers one function that returns true while something typed is not saved (null
//   switches it off). While it does, closing or reloading the tab shows the browser's own warning.
// kitUnsavedAsk(lang) → Promise<boolean>: true at once when nothing is unsaved; otherwise the question "Leave without
//   saving?" (Stay focused, Leave), and its answer. While it is open, a second call gets the same promise. Stay gives the
//   focus and the caret back to the field typed in last, when the way out had taken them.
// kitUnsavedBack({ lang: () => 'en'|'ru', onLeave }) → { off() }: the browser's Back asks the same question. While
//   something is unsaved the kit keeps one guard step in the history, at the same address; a Back off it is held and
//   asked: Stay puts the guard back (address and history as before), Leave calls onLeave() (the tool drops the typing)
//   and goes back once more, so one Back goes where it would have gone. A guard left over after a save is passed by
//   itself: a Back off it while nothing is unsaved goes on at once.
const KIT_UNSAVED_TEXT = {
  en: { title: 'Leave without saving?', body: 'What you typed is not saved.', stay: 'Stay', leave: 'Leave' },
  ru: { title: 'Закрыть без сохранения?', body: 'Введённое не сохранено.', stay: 'Остаться', leave: 'Закрыть' }
};
// fn: the tool's function; asking: the open question's promise; leaving: the person said Leave (the browser's warning
// stays quiet until they type again or the tool refuses the way out); cur, prev: the last two elements that took focus.
const kitUnsavedState = { fn: null, hooked: false, asking: null, leaving: false, cur: null, prev: null };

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
  window.addEventListener('beforeunload', e => {
    if (st.leaving || !kitUnsavedDirty()) return;
    e.preventDefault();
    e.returnValue = '';
  });
  document.addEventListener('focusin', e => {
    if (e.target === st.cur) return;
    st.prev = st.cur;
    st.cur = e.target;
  }, true);
  document.addEventListener('input', () => { st.leaving = false; }, true);
}

function kitUnsaved(fn) {
  kitUnsavedState.fn = typeof fn === 'function' ? fn : null;
  kitUnsavedState.leaving = false;
  if (kitUnsavedState.fn) kitUnsavedHook();
}

// The field typed in last, when the way out took the focus from it (a click on a link or button moves focus there; a tap
// in iPad Safari leaves it on the body): Stay gives it back, with its caret.
function kitUnsavedField() {
  const st = kitUnsavedState, a = document.activeElement;
  if (kitUnsavedEditable(a)) return null;
  const f = a && a !== document.body && a === st.cur ? st.prev : st.cur;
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
    if (go) { st.leaving = true; return true; }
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

// A way out of the kit's bar was refused after Leave (the tool's own beforeLeave said no): the typing is still there,
// so the browser's warning is on again.
function kitUnsavedStayed() {
  kitUnsavedState.leaving = false;
}

function kitUnsavedBack(opts) {
  const o = opts || {};
  const lang = () => ((typeof o.lang === 'function' ? o.lang() : o.lang) === 'ru' ? 'ru' : 'en');
  const isGuard = s => !!(s && typeof s === 'object' && s.kitUnsavedGuard);
  // on: switched on; onGuard: the page is on the guard step, whose address is guardHref; held: a Back is being asked
  let on = true, onGuard = isGuard(history.state), guardHref = onGuard ? location.href : null, held = false;
  function arm() {
    if (!on || held || !kitUnsavedDirty()) return;
    if (isGuard(history.state)) { onGuard = true; guardHref = location.href; return; }
    try { history.pushState({ kitUnsavedGuard: 1 }, '', location.href); onGuard = true; guardHref = location.href; } catch (e) { /* no history */ }
  }
  const later = () => { setTimeout(arm, 0); };
  function onPop(e) {
    if (!on) return;
    // arrived on a guard step (Forward, or Back onto an older one)
    if (isGuard(e.state)) { onGuard = true; guardHref = location.href; return; }
    const offGuard = onGuard && location.href === guardHref;
    onGuard = false;
    if (!offGuard || held) return;
    // a Back off the guard: the page is now on the step below it, at the same address
    if (!kitUnsavedDirty()) { try { history.back(); } catch (err) { /* nothing before */ } return; }
    held = true;
    kitUnsavedAsk(lang()).then(go => {
      held = false;
      if (!on) return;
      if (!go) { arm(); return; }
      kitUnsavedState.leaving = true;
      if (typeof o.onLeave === 'function') { try { o.onLeave(); } catch (err) { /* the tool's own business */ } }
      try { history.back(); } catch (err) { /* nothing before */ }
    });
  }
  window.addEventListener('popstate', onPop);
  document.addEventListener('input', later, true);
  document.addEventListener('change', later, true);
  later();
  return {
    off() {
      on = false;
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('input', later, true);
      document.removeEventListener('change', later, true);
    }
  };
}
