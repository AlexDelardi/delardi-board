// Delardi UI kit: one controller for everything that opens over the page (kitLayer). No dependencies; inlined before
// dialog.js, which uses it. Functions only: nothing runs at load.
// kitLayer(el, opts) → { el, close(refocus = true, reason = 'page'), leave(reason) → Promise<boolean> }
//   el: the panel, sheet or dialog with its scrim, already drawn and in the page (anywhere in the body). The kit keeps the
//   keyboard; the look, the roles (role="dialog", aria-modal, a name) and the layout stay the tool's.
//   opts = { inside?: Element (the box the focus stays in; el when not given),
//            focus?: Element | selector (where focus goes; the first control when not given or not there),
//            scrim?: Element (a tap on it leaves, like Escape),
//            canClose?: fn(reason) → false | Promise (asked by Escape, the scrim and leave(): false, or a Promise of false
//              or a failed one, keeps the layer open; kitUnsavedAsk fits as it is),
//            onClose?: fn(reason), opener?: Element (what had the focus when not given),
//            fallback?: Element | selector | fn → either (where focus goes when the opener is gone),
//            remove?: false (the kit then leaves el in the page and the tool hides it, in onClose at the latest),
//            keep?: selector (parts of the page that stay usable beside the layer; the undo bar and the toasts when not given) }
// While it is open: focus is in it, Tab and Shift+Tab go round inside it, Escape leaves it, and everything beside it is
// inert and aria-hidden. Layers nest (a confirm over a panel): only the topmost gets the keys and only it is free; when it
// closes, the one under it is as it was. close() closes at once and never asks (after a save, on a lock); leave() asks
// first. reason: 'escape', 'scrim', 'page' or the tool's own word. An error thrown by onClose is reported with
// console.error; the layer is closed all the same.
// Afterwards focus goes back to the opener; when it cannot take it (the page was redrawn, the button is disabled), to the
// element that now has its id, else into the layer underneath, else to the fallback, else to the page's main content.
// A tool closes its layer; it does not just take the element out of the page (the rest stays inert until the next key).
const KIT_LAYER_KEEP = '.kit-undo, .toast';
let kitLayers = [];                    // the open ones, the topmost last
const kitLayerHid = new Map();         // what the kit made inert: element → its aria-hidden before

function kitLayerFocusables(root) {
  return Array.from(root.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]'))
    .filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length > 0 && !n.closest('[inert]'));
}

// The page beside the topmost layer inert and hidden from screen readers, the rest as it was. What was already inert is
// left alone. Counted afresh whenever a layer opens or closes, in whatever order they do.
function kitLayerCover() {
  kitLayers = kitLayers.filter(l => l.el.isConnected);
  const top = kitLayers[kitLayers.length - 1], hide = new Set();
  if (top) {
    for (let n = top.el; n !== document.body && n.parentElement; n = n.parentElement) {
      for (const c of Array.from(n.parentElement.children)) {
        if (c === n || c.tagName === 'SCRIPT' || c.tagName === 'STYLE' || c.tagName === 'TEMPLATE' || (top.keep && c.matches(top.keep))) continue;
        hide.add(c);
      }
    }
  }
  for (const [n, was] of Array.from(kitLayerHid)) {
    if (hide.has(n)) continue;
    n.inert = false;
    if (was === null) n.removeAttribute('aria-hidden'); else n.setAttribute('aria-hidden', was);
    kitLayerHid.delete(n);
  }
  for (const n of hide) {
    if (n.inert) continue;
    kitLayerHid.set(n, n.getAttribute('aria-hidden'));
    n.inert = true;
    n.setAttribute('aria-hidden', 'true');
  }
  if (top) document.addEventListener('keydown', kitLayerKey, true);
  else document.removeEventListener('keydown', kitLayerKey, true);
  return top || null;
}

// One listener for all layers: a key that closes the topmost must not reach the one under it.
function kitLayerKey(e) {
  let top = kitLayers[kitLayers.length - 1];
  if (!top || !top.el.isConnected) top = kitLayerCover();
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
  const at = document.activeElement, a = all[0], z = all[all.length - 1], inside = top.inside.contains(at) || all.indexOf(at) >= 0;
  if (e.shiftKey && (at === a || !inside)) { e.preventDefault(); z.focus(); }
  else if (!e.shiftKey && (at === z || !inside)) { e.preventDefault(); a.focus(); }
}

function kitLayerRefocus(node, id, fallback) {
  if (!node || typeof node.focus !== 'function') return;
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
  const opener = o.opener || document.activeElement, openerId = opener && opener.id ? opener.id : '';
  const me = { el: el, inside: o.inside || el, keep: o.keep === undefined ? KIT_LAYER_KEEP : o.keep, dialog: !!o.dialog, leave: leave, close: close };
  let done = false, asking = null;
  function leave(reason) {
    if (done) return Promise.resolve(true);
    if (asking) return asking;
    const ok = typeof o.canClose === 'function' ? o.canClose(reason) : true;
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
      if (opener && !opener.isConnected) kitLayerRefocus(opener, openerId, o.fallback);
    }, 0);
  }
  if (o.scrim) o.scrim.addEventListener('click', () => { leave('scrim'); });
  kitLayers.push(me);
  kitLayerCover();
  if (!me.inside.hasAttribute('tabindex')) me.inside.tabIndex = -1;
  const first = typeof o.focus === 'string' ? el.querySelector(o.focus) : o.focus;
  if (first && first.isConnected) first.focus();
  if (!first || document.activeElement !== first) (kitLayerFocusables(me.inside)[0] || me.inside).focus();
  return { el: el, leave: reason => leave(reason || 'page'), close: (refocus, reason) => close(refocus !== false, reason) };
}

// Lock and a change of person (kitMenuClose calls it): every open panel goes, without asking. The kit's own dialogs are
// not touched here: the confirm and the menu's dialogs are closed by their own rules.
function kitLayerClear() {
  for (const l of kitLayers.slice().reverse()) if (!l.dialog) l.close(false, 'page');
}
