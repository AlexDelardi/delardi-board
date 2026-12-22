// Delardi UI kit: one controller for everything that opens over the page (kitLayer). No dependencies; inlined before
// dialog.js, which uses it. Functions only: nothing runs at load.
// kitLayer(el, opts) → { el, close(refocus = true, reason = 'page'), leave(reason) → Promise<boolean> }
//   el: the panel, sheet or dialog with its scrim, already drawn and in the page (anywhere in the body). The kit keeps the
//   keyboard; the look, the roles (role="dialog", aria-modal, a name) and the layout stay the tool's.
//   opts = { inside?: Element (the box the focus stays in; el when not given),
//            focus?: Element | selector (where focus goes; the first control when not given or not there),
//            scrim?: Element (a tap on it leaves, like Escape),
//            canClose?: fn(reason) → false | Promise (asked by Escape, the scrim and leave(): false, or a Promise of false
//              or a failed one, keeps the layer open; one that throws counts as false and is reported with console.error;
//              kitUnsavedAsk fits as it is),
//            onClose?: fn(reason), opener?: Element (what had the focus when not given; the page's body, which has it after a
//              tap on an iPad, counts as none),
//            fallback?: Element | selector | fn → either (where focus goes when the opener is gone),
//            remove?: false (the kit then leaves el in the page and the tool hides it, in onClose at the latest),
//            keep?: selector (parts of the page that stay usable beside the layer; the undo bar and the toasts when not given) }
// While it is open: focus is in it, Tab and Shift+Tab go round inside it, Escape leaves it, and everything beside it is
// inert and aria-hidden. Layers nest (a confirm over a panel): only the topmost gets the keys and only it is free; when it
// closes, the one under it is as it was. What is put into the page meanwhile (an undo bar by work that ends late) is shut
// too, and focus that lands outside comes back. What is shut never lies over the open layer, whatever its z-index: a tap
// goes through what is inert, so it would press a button nobody sees (kitLayerLower). Two things may lie over it: a toast
// (text only) and the sign-in's cover (#hub-cover), which is never shut and takes the taps. close() closes at once and never asks (after a save, on a lock); leave() asks
// first. reason: 'escape', 'scrim', 'page' or the tool's own word. An error thrown by onClose is reported with
// console.error; the layer is closed all the same.
// Afterwards focus goes back to the opener; when it cannot take it (the page was redrawn, the button is disabled), to the
// element that now has its id, else into the layer underneath, else to the fallback, else to the page's main content.
// A tool closes its layer; it does not just take the element out of the page (the page is freed then, but focus is lost and
// onClose is not called).
// kitLayerOpen() says whether anything is open here, the dialog too. A page drawn again behind an open layer is shut again
// by kitHeader (every tool's redraw calls it) and at the next key.
const KIT_LAYER_KEEP = '.kit-undo, .toast';
let kitLayers = [];                    // the open ones, the topmost last
const kitLayerHid = new Map();         // what the kit made inert: element → its aria-hidden before
const kitLayerLow = new Map();         // what the kit put lower or closed in itself: element → { zIndex, isolation }: [its own style before, what the kit wrote]
let kitLayerWatch = null;              // sees what is put in or taken out beside the open layer; connected only while one is open

function kitLayerFocusables(root) {
  const all = Array.from(root.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]'))
    .filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length > 0 && !n.closest('[inert]') && getComputedStyle(n).visibility === 'visible');
  return all.filter(n => kitLayerStop(n, all) === n);
}
// A group of radio buttons is one stop of Tab: its checked one, or the first when none is.
function kitLayerStop(n, all) {
  if (!n || n.type !== 'radio' || !n.name) return n;
  const group = all.filter(x => x.type === 'radio' && x.name === n.name && x.form === n.form);
  return group.find(x => x.checked) || group[0] || n;
}

function kitLayerOpen() { return kitLayers.some(l => l.el.isConnected); }

// What is shut stays under the open layer. hide: element → the z-index of the layer on that level of the page (null: none).
// Something placed as high or higher goes just under it; what has no place of its own is closed in itself (isolation), so
// that nothing inside it can rise above the layer. Put back when it is free again, unless the tool has changed it since.
function kitLayerLower(hide) {
  for (const [n, z] of hide) {
    if (z === null || n.matches('.toast')) continue;
    const cs = getComputedStyle(n), at = cs.position === 'static' ? NaN : parseInt(cs.zIndex, 10);
    if (at < z || (at !== at && cs.isolation === 'isolate')) continue;
    const low = kitLayerLow.get(n) || {}, p = at >= z ? 'zIndex' : 'isolation', set = at >= z ? String(z - 1) : 'isolate';
    low[p] = [low[p] && n.style[p] === low[p][1] ? low[p][0] : n.style[p], set];
    n.style[p] = set;
    kitLayerLow.set(n, low);
  }
}

// The page beside the topmost layer inert and hidden from screen readers, the rest as it was. What was already inert is
// left alone. Counted afresh whenever a layer opens or closes, in whatever order they do, when something is put in or taken
// out beside the layer, when a bar is drawn (kitHeader) and at every key, because a tool's redraw may have freed or
// replaced what was shut. Only the lists of children on the layer's own path are watched, never attributes: what is
// changed here does not call it again.
function kitLayerCover() {
  kitLayers = kitLayers.filter(l => l.el.isConnected);
  const top = kitLayers[kitLayers.length - 1], hide = new Map(), path = [];
  // on a phone the toast goes to the top while a dialog is open (ui/kit.css). A class, not :has(): Safari knows that from 15.4
  document.documentElement.classList.toggle('kit-dlg-on', kitLayers.some(l => l.dialog));
  if (top) {
    let z = null;
    for (let n = top.el; n !== document.body && n.parentElement; n = n.parentElement) {
      path.push(n.parentElement);
      const own = parseInt(getComputedStyle(n).zIndex, 10);
      if (own === own) z = own;
      for (const c of Array.from(n.parentElement.children)) {
        if (c === n || c.id === 'hub-cover' || c.tagName === 'SCRIPT' || c.tagName === 'STYLE' || c.tagName === 'TEMPLATE' || (top.keep && c.matches(top.keep))) continue;
        hide.set(c, z);
      }
    }
  }
  for (const [n, was] of Array.from(kitLayerHid)) {
    if (hide.has(n)) continue;
    n.inert = false;
    if (was === null) n.removeAttribute('aria-hidden'); else n.setAttribute('aria-hidden', was);
    kitLayerHid.delete(n);
  }
  for (const [n, low] of Array.from(kitLayerLow)) {
    if (hide.has(n)) continue;
    for (const [p, [was, set]] of Object.entries(low)) if (n.style[p] === set) n.style[p] = was;
    kitLayerLow.delete(n);
  }
  kitLayerLower(hide);
  for (const n of hide.keys()) {
    // what it was before is noted once: a redraw may have freed the element since, and that is not how it was
    if (!kitLayerHid.has(n)) {
      if (n.inert) continue;
      kitLayerHid.set(n, n.getAttribute('aria-hidden'));
    }
    n.inert = true;
    n.setAttribute('aria-hidden', 'true');
  }
  if (kitLayerWatch) kitLayerWatch.disconnect();
  if (top) {
    if (!kitLayerWatch) kitLayerWatch = new MutationObserver(() => { kitLayerCover(); });
    for (const n of path) kitLayerWatch.observe(n, { childList: true });
    document.addEventListener('keydown', kitLayerKey, true);
    document.addEventListener('focusin', kitLayerGuard, true);
  } else {
    document.removeEventListener('keydown', kitLayerKey, true);
    document.removeEventListener('focusin', kitLayerGuard, true);
  }
  return top || null;
}

// Focus that lands outside the topmost layer and what stays usable beside it (a script's focus(), something just put in)
// goes back to where it was, or into the layer. Looked at once the script that moved it is done: one that borrows the
// focus for a moment (a copy to the clipboard) is left to finish.
function kitLayerGuard(e) {
  const from = e.relatedTarget;
  queueMicrotask(() => {
    const top = kitLayers[kitLayers.length - 1], at = document.activeElement;
    if (!top || !top.el.isConnected || !at || at === document.body || top.el.contains(at) || (top.keep && at.closest(top.keep))) return;
    kitLayerCover();
    if (from && top.el.contains(from)) from.focus();
    if (!top.el.contains(document.activeElement)) (kitLayerFocusables(top.inside)[0] || top.inside).focus();
  });
}

// One listener for all layers: a key that closes the topmost must not reach the one under it.
function kitLayerKey(e) {
  const top = kitLayerCover();
  if (!top) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); top.leave('escape'); return; }
  if (e.key !== 'Tab') return;
  let all = kitLayerFocusables(top.inside);
  // what stays usable beside the layer (the undo bar) is part of the round, in the page's order
  if (all.length && top.keep) {
    for (const k of document.querySelectorAll(top.keep)) if (!top.el.contains(k)) all = all.concat(kitLayerFocusables(k));
    all.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }
  if (!all.length) { e.preventDefault(); top.inside.focus(); return; }
  const now = document.activeElement, at = all.indexOf(kitLayerStop(now, all)), last = all.length - 1;
  let edge = at === (e.shiftKey ? 0 : last);
  // the focus on something that is no stop (the box itself, a heading, a text): an edge when no stop lies that way
  if (at < 0) edge = !top.inside.contains(now) || !all.some(n => now.compareDocumentPosition(n) & (e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING));
  if (edge) { e.preventDefault(); all[e.shiftKey ? last : 0].focus(); }
}

function kitLayerRefocus(node, id, fallback) {
  const take = n => { if (!n || typeof n.focus !== 'function' || !n.isConnected) return false; n.focus(); return document.activeElement === n; };
  if (take(node)) return;
  if (id && take(document.getElementById(id))) return;
  const under = kitLayers[kitLayers.length - 1];
  if (under) { if (!take(kitLayerFocusables(under.inside)[0])) take(under.inside); return; }
  let f = typeof fallback === 'function' ? fallback() : fallback;
  if (typeof f === 'string') f = document.querySelector(f);
  if (take(f)) return;
  // the main content (<main> or role=main; given tabindex=-1 when it cannot take focus): never left on nothing
  const main = document.querySelector('main, [role="main"]');
  if (!main || main.closest('[inert]')) return;
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
}

function kitLayer(el, opts) {
  const o = opts || {};
  let opener = o.opener || document.activeElement;
  if (opener === document.body || opener === document.documentElement) opener = null;
  const openerId = opener && opener.id ? opener.id : '';
  const me = { el: el, inside: o.inside || el, keep: o.keep === undefined ? KIT_LAYER_KEEP : o.keep, dialog: !!o.dialog, leave: leave, close: close };
  let done = false, asking = null;
  function leave(reason) {
    if (done) return Promise.resolve(true);
    if (asking) return asking;
    let ok = true;
    if (typeof o.canClose === 'function') { try { ok = o.canClose(reason); } catch (err) { ok = false; console.error('kitLayer: canClose failed', err); } }
    if (!ok || typeof ok.then !== 'function') {
      if (ok !== false) close(true, reason);
      return Promise.resolve(done);
    }
    asking = ok.then(yes => yes !== false, () => false).then(yes => { asking = null; if (yes) close(true, reason); return done; });
    return asking;
  }
  function close(refocus, reason) {
    if (done) return;
    done = true;
    kitLayers = kitLayers.filter(l => l !== me);
    if (o.remove !== false && el.parentNode) el.parentNode.removeChild(el);
    const under = kitLayerCover();
    if (typeof o.onClose === 'function') { try { o.onClose(reason || 'page'); } catch (err) { console.error('kitLayer: onClose failed', err); } }
    const same = () => (kitLayers[kitLayers.length - 1] || null) === under;     // nothing was opened or closed since
    if (refocus === false || !same()) return;
    kitLayerRefocus(opener, openerId, o.fallback);
    // The usual case: the confirmed action itself draws the page again a moment later, and the opener that just took
    // focus is thrown away with it. Looked at once more after the tool's own code has run: only if focus was lost
    // to the page (nothing chosen on purpose since) does it go to the opener's successor or the main content.
    setTimeout(() => {
      if (!same()) return;
      const at = document.activeElement;
      if (at && at !== document.body && at.isConnected) return;
      if (!opener || !opener.isConnected) kitLayerRefocus(opener, openerId, o.fallback);
    }, 0);
  }
  if (o.scrim) o.scrim.addEventListener('click', () => { leave('scrim'); });
  kitLayers.push(me);
  kitLayerCover();
  if (!me.inside.hasAttribute('tabindex')) me.inside.tabIndex = -1;
  const first = typeof o.focus === 'string' ? el.querySelector(o.focus) : o.focus;
  if (first && first.isConnected) first.focus();
  // a blur or change handler of the field being left ran just now: it may have closed this layer or opened another over it
  const mine = !done && kitLayers[kitLayers.length - 1] === me;
  if (mine && (!first || document.activeElement !== first)) (kitLayerFocusables(me.inside)[0] || me.inside).focus();
  return { el: el, leave: reason => leave(reason || 'page'), close: (refocus, reason) => close(refocus !== false, reason) };
}

// Lock and a change of person (kitMenuClose calls it): every open panel goes, without asking. The kit's own dialogs are
// not touched here: the confirm and the menu's dialogs are closed by their own rules.
function kitLayerClear() {
  for (const l of kitLayers.slice().reverse()) if (!l.dialog) l.close(false, 'page');
}
