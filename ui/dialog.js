// Delardi UI kit: the one dialog. Needs ui/layer.js (kitLayer: the focus, the keys, the page behind); inlined after it and
// before shell.js, which uses the dialog.
// kitDialog(opts) → { el, close(refocus = true) }  (close(false): closed by the page, focus is left where it is)
//   opts = { title, body: Node, actions?: [{ label, primary?, danger?, cancel?, onClick }], focus?: 'cancel',
//            onClose?: fn(reason), lang: 'en'|'ru' }
// Centred, 480 px; a full-width sheet from the bottom at 720 px and under. Focus goes in (to the primary action, or with
// focus: 'cancel' to the action marked cancel) and stays in; Escape and a tap on the scrim close it; focus then returns
// to what had it; when the page was redrawn behind the dialog and that element is gone, to the element that now has its
// id, or else to the page's main content (kitLayerRefocus). The rest of the page is inert and aria-hidden while it is open.
// One at a time: opening a second closes the first (its onClose is called) and the second returns focus to what had it before the first. An action closes the dialog after its onClick, unless onClick returns
// false. With no actions given there is one primary "Close"; an empty list gives none. onClose(reason) says how it closed:
// 'action' (a button), 'escape', 'scrim', or 'page' (the page closed it: close(), or a second dialog replacing it).
// An error thrown by onClose is reported with console.error; the dialog is closed all the same.
// kitDlgAfter(fn): what a tool must not draw under an open dialog (a list under a confirm, redrawn by a late answer) waits
// until no dialog is open: fn is called once then; at once when none is open. It is called on a timer of its own, so all the
// code that awaits the dialog's answer has it first and has done what it does at once (not what it asks of a server); when
// that code, or one of the waiting calls, opens another dialog, what has not been called yet waits for that one too.
let kitDlgCurrent = null;
let kitDlgWait = [];
let kitDlgCount = 0;
// Whether a dialog is open: a tool that redraws its page while one is (a timed refresh, a language change) leaves the
// page's inert and aria-hidden as the dialog set them.
function kitDlgOpen() { return !!kitDlgCurrent; }

function kitDlgAfter(fn) {
  if (!kitDlgCurrent) { kitDlgWait = kitDlgWait.filter(f => f !== fn); fn(); return; }
  if (!kitDlgWait.includes(fn)) kitDlgWait.push(fn);
}
function kitDlgWaited() {
  // looked at before each: another dialog may have opened since, or by the call before; the rest is still waiting then
  while (kitDlgWait.length && !kitDlgCurrent) {
    const fn = kitDlgWait.shift();
    try { fn(); } catch (err) { console.error('kitDlgAfter: the call failed', err); }
  }
}

function kitDialog(opts) {
  const o = opts || {};
  const ru = o.lang === 'ru';
  let opener = document.activeElement;
  if (kitDlgCurrent) { opener = kitDlgCurrent.opener; kitDlgCurrent.close(false, 'page'); }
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
        if (r !== false) shut(true, 'action');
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
  document.body.appendChild(wrap);
  // Asked to close while it is still opening (the focus moves in at once, and a blur or change handler of the field being
  // left may close the dialog or open another): held, and done as soon as kitLayer has answered.
  let layer = null, early = null;
  const shut = (refocus, reason) => { if (layer) layer.close(refocus, reason); else if (!early) early = [refocus, reason]; };
  const me = { opener: opener, close: shut };
  kitDlgCurrent = me;
  // over the undo bar and the toasts: nothing beside the dialog stays usable (keep: '')
  layer = kitLayer(wrap, {
    inside: box, scrim: scrim, focus: first || box, opener: opener, keep: '', dialog: true,
    onClose: reason => {
      if (kitDlgCurrent === me) kitDlgCurrent = null;
      if (typeof o.onClose === 'function') { try { o.onClose(reason); } catch (err) { console.error('kitDialog: onClose failed', err); } }
      if (kitDlgWait.length) setTimeout(kitDlgWaited, 0);
    }
  });
  if (early) layer.close(early[0], early[1]);
  return { el: wrap, close: refocus => shut(refocus, 'page') };
}
