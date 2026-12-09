// Delardi UI kit: the one dialog. No dependencies. Inlined beside shell.js (which uses it).
// kitDialog(opts) → { el, close(refocus = true) }  (close(false): closed by the page, focus is left where it is)
//   opts = { title, body: Node, actions?: [{ label, primary?, danger?, cancel?, onClick }], focus?: 'cancel',
//            onClose?: fn(reason), lang: 'en'|'ru' }
// Centred, 480 px; a full-width sheet from the bottom at 720 px and under. Focus goes in (to the primary action, or with
// focus: 'cancel' to the action marked cancel) and stays in; Escape and a tap on the scrim close it; focus then returns
// to what had it; when the page was redrawn behind the dialog and that element is gone, to the element that now has its
// id, or else to the page's main content (kitDlgRefocus). The rest of the page is inert and aria-hidden while it is open. One at a time: opening a second closes the first (its onClose is called) and the second
// returns focus to what had it before the first. An action closes the dialog after its onClick, unless onClick returns
// false. With no actions given there is one primary "Close"; an empty list gives none. onClose(reason) says how it closed:
// 'action' (a button), 'escape', 'scrim', or 'page' (the page closed it: close(), or a second dialog replacing it).
// An error thrown by onClose is reported with console.error; the dialog is closed all the same.
let kitDlgCurrent = null;
let kitDlgCount = 0;
// Whether a dialog is open: a tool that redraws its page while one is (a timed refresh, a language change) leaves the
// page's inert and aria-hidden as the dialog set them.
function kitDlgOpen() { return !!kitDlgCurrent; }

// Focus after the dialog: back to what had it. A page that was redrawn while the dialog was open has thrown that element
// away: then the element that now carries its id gets the focus (the same button, drawn again), or else the page's main
// content (<main> or role=main; given tabindex=-1 when it cannot take focus), so the focus is never left on nothing.
function kitDlgRefocus(node, id) {
  if (!node || typeof node.focus !== 'function') return;
  if (node.isConnected) { node.focus(); return; }
  const same = id ? document.getElementById(id) : null;
  if (same && typeof same.focus === 'function') {
    same.focus();
    if (document.activeElement === same) return;
  }
  const main = document.querySelector('main, [role="main"]');
  if (!main || main.closest('[inert]')) return;
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
}

function kitDialog(opts) {
  const o = opts || {};
  const ru = o.lang === 'ru';
  let returnTo = document.activeElement;
  let returnId = returnTo && returnTo.id ? returnTo.id : '';
  if (kitDlgCurrent) { returnTo = kitDlgCurrent.returnTo; returnId = kitDlgCurrent.returnId; kitDlgCurrent.close(false, 'page'); }
  const wrap = document.createElement('div');
  wrap.className = 'kit-dlg-wrap';
  const scrim = document.createElement('div');
  scrim.className = 'kit-dlg-scrim';
  const box = document.createElement('div');
  box.className = 'kit-dlg';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.tabIndex = -1;
  const title = document.createElement('h2');
  title.className = 'kit-dlg-title';
  title.id = 'kit-dlg-title-' + (++kitDlgCount);
  title.textContent = o.title || '';
  box.setAttribute('aria-labelledby', title.id);
  const body = document.createElement('div');
  body.className = 'kit-dlg-body';
  if (o.body) body.appendChild(o.body);
  box.appendChild(title);
  box.appendChild(body);
  const list = Array.isArray(o.actions) ? o.actions : [{ label: ru ? 'Закрыть' : 'Close', primary: true }];
  let first = null, cancel = null;
  if (list.length) {
    const row = document.createElement('div');
    row.className = 'kit-dlg-actions';
    for (const a of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : '');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        const r = typeof a.onClick === 'function' ? a.onClick() : undefined;
        if (r !== false) close(true, 'action');
      });
      if (a.primary && !first) first = b;
      if (a.cancel && !cancel) cancel = b;
      row.appendChild(b);
    }
    if (o.focus === 'cancel' && cancel) first = cancel;
    if (!first) first = row.firstChild;
    box.appendChild(row);
  }
  wrap.appendChild(scrim);
  wrap.appendChild(box);
  scrim.addEventListener('click', () => close(true, 'scrim'));

  // the page behind: inert and hidden from screen readers; what was already so is left as it was
  const changed = [];
  function hideRest() {
    for (const n of Array.from(document.body.children)) {
      if (n === wrap || n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.tagName === 'TEMPLATE' || n.inert) continue;
      changed.push([n, n.getAttribute('aria-hidden')]);
      n.inert = true;
      n.setAttribute('aria-hidden', 'true');
    }
  }
  function focusables() {
    return Array.from(box.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'))
      .filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length > 0);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true, 'escape'); return; }
    if (e.key !== 'Tab') return;
    const all = focusables();
    if (!all.length) { e.preventDefault(); box.focus(); return; }
    const a = all[0], z = all[all.length - 1], inside = box.contains(document.activeElement);
    if (e.shiftKey && (document.activeElement === a || !inside)) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && (document.activeElement === z || !inside)) { e.preventDefault(); a.focus(); }
  }
  let done = false;
  function close(refocus, reason) {
    if (done) return;
    done = true;
    document.removeEventListener('keydown', onKey, true);
    if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    for (const [n, was] of changed) {
      n.inert = false;
      if (was === null) n.removeAttribute('aria-hidden'); else n.setAttribute('aria-hidden', was);
    }
    if (kitDlgCurrent === me) kitDlgCurrent = null;
    if (typeof o.onClose === 'function') { try { o.onClose(reason || 'page'); } catch (err) { console.error('kitDialog: onClose failed', err); } }
    if (refocus) {
      kitDlgRefocus(returnTo, returnId);
      // The usual case: the confirmed action itself draws the page again a moment later, and the opener that just took
      // focus is thrown away with it. Looked at once more after the tool's own code has run: only if focus was lost
      // to the page (nothing chosen on purpose since) does it go to the opener's successor or the main content.
      setTimeout(() => {
        if (kitDlgCurrent) return;
        const at = document.activeElement;
        if (at && at !== document.body && at.isConnected) return;
        if (returnTo && !returnTo.isConnected) kitDlgRefocus(returnTo, returnId);
      }, 0);
    }
  }
  const me = { returnTo: returnTo, returnId: returnId, close: close };
  kitDlgCurrent = me;
  document.body.appendChild(wrap);
  hideRest();
  document.addEventListener('keydown', onKey, true);
  (first || box).focus();
  return { el: wrap, close: (refocus) => close(refocus !== false, 'page') };
}
