// Delardi UI kit: the one confirm (kitConfirm) and its list of what changes (kitChanges). Needs ui/dialog.js (kitDialog)
// in the same page; inlined after it. Functions only: nothing runs at load.
// kitConfirm({ title, body?, changes?, ok, cancel?, danger?, lang }) → Promise<boolean>
//   body: a string, a Node, or a list of both (strings become plain lines); changes: [{ label, was?, becomes }].
//   ok: the verb on the confirming button, required (a confirm never says "Yes" or "OK"); called without it, it throws.
//   Resolves true only from the confirming button; false from Cancel, Escape, the scrim, a second dialog replacing it, and
//   kitMenuClose() (lock). Focus starts on Cancel, so Enter cancels. The confirming button (btn primary, or btn danger)
//   and the scrim ignore a click for the first 300 ms, so a double tap on the button that opened it does nothing.
let kitConfirmCur = null;
const KIT_CONFIRM_GUARD_MS = 300;

// The changes as a list: one row per change, the label in small capitals, then "was → becomes"; without was, only the
// new value. Text only, never markup.
function kitChanges(rows) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const str = v => (v === undefined || v === null ? '' : String(v));
  const list = el('dl', 'kit-changes');
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r !== 'object') continue;
    const row = el('div', 'kit-change');
    row.appendChild(el('dt', 'kit-change-lbl', str(r.label)));
    const val = el('dd', 'kit-change-val');
    if (str(r.was) !== '') {
      val.appendChild(el('span', 'kit-change-was', str(r.was)));
      val.appendChild(el('span', 'kit-change-arrow', '→'));
    }
    val.appendChild(el('span', 'kit-change-new', str(r.becomes)));
    row.appendChild(val);
    list.appendChild(row);
  }
  return list;
}

function kitConfirm(opts) {
  const o = opts || {};
  if (typeof o.ok !== 'string' || !o.ok.trim()) throw new Error('kitConfirm: ok (the verb on the confirming button) is required');
  const ru = o.lang === 'ru';
  return new Promise(resolve => {
    const body = document.createDocumentFragment();
    const parts = o.body === undefined || o.body === null ? [] : (Array.isArray(o.body) ? o.body : [o.body]);
    for (const p of parts) {
      if (p instanceof Node) { body.appendChild(p); continue; }
      if (p === undefined || p === null || String(p) === '') continue;
      const line = document.createElement('p');
      line.className = 'kit-calm';
      line.textContent = String(p);
      body.appendChild(line);
    }
    if (Array.isArray(o.changes) && o.changes.length) body.appendChild(kitChanges(o.changes));
    const me = { d: null };
    let yes = false;
    const opened = performance.now();
    me.d = kitDialog({
      title: o.title, body: body, lang: o.lang, focus: 'cancel',
      actions: [
        { label: o.cancel || (ru ? 'Отмена' : 'Cancel'), cancel: true },
        { label: o.ok, primary: !o.danger, danger: !!o.danger, onClick: () => { yes = true; } }
      ],
      onClose: reason => {
        if (kitConfirmCur === me) kitConfirmCur = null;
        resolve(yes && reason === 'action');
      }
    });
    kitConfirmCur = me;
    const wrap = me.d.el, btns = wrap.querySelectorAll('.kit-dlg-actions button');
    const okBtn = btns[btns.length - 1];
    btns[0].setAttribute('data-kit-cancel', '');
    okBtn.setAttribute('data-kit-ok', '');
    wrap.querySelector('.kit-dlg').classList.add('kit-confirm');
    // the guard: in the first 300 ms a click on the confirming button or the scrim goes nowhere
    wrap.addEventListener('click', e => {
      if (performance.now() - opened >= KIT_CONFIRM_GUARD_MS) return;
      const t = e.target;
      if (t === okBtn || okBtn.contains(t) || (t.classList && t.classList.contains('kit-dlg-scrim'))) { e.stopPropagation(); e.preventDefault(); }
    }, true);
  });
}

// Lock and a change of person: an open confirm goes as Cancel (false).
function kitConfirmCancel() {
  const c = kitConfirmCur;
  if (c && c.d) c.d.close(false);
}
