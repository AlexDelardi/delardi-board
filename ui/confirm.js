// Delardi UI kit: the one confirm (kitConfirm) and its list of what changes (kitChanges). Needs ui/dialog.js (kitDialog)
// in the same page; inlined after it. Functions only: nothing runs at load.
// kitConfirm({ title, body?, changes?, ok, cancel?, danger?, choice?, lang }) → Promise<boolean> (with choice: the chosen value, true, or false)
//   body: a string, a Node, or a list of both (strings become plain lines); changes: [{ label, was?, becomes }].
//   ok: the verb on the confirming button, required (a confirm never says "Yes" or "OK"); called without it, it throws.
//   Resolves true only from the confirming button; false from Cancel, Escape, the scrim, a second dialog replacing it, and
//   kitMenuClose() (lock). Focus starts on Cancel, so Enter cancels. The confirming button (btn primary, or btn danger)
//   and the scrim ignore a click for the first 300 ms, so a double tap on the button that opened it does nothing.
// With choice: { label, options: [{ value, label }], placeholder?, required?, onChange? } the confirm also asks a question
//   with a pick list (a native select under its label, above the changes). Nothing is chosen at first (the first entry is
//   the placeholder, "Choose…" / «Выберите…», value ''), and while nothing is chosen the confirming button is disabled
//   (required: false leaves it enabled). Focus then starts on the pick list, not on Cancel. The promise resolves to the
//   chosen value (a string; option values must not be empty) from the confirming button, and to false as before.
//   With required: false and nothing chosen the confirming button resolves true (never ''), so false always and only
//   means cancel: a caller of a confirm with choice must test the answer with === false, not for falsiness.
//   changes may then be a function (value) → rows: the list is drawn again after every choice ('' while none).
//   onChange(value) is called after every choice; it may return a line of text, or a Promise of one, shown quietly
//   under the changes (nothing or '' clears it; an answer that arrives after a later choice is dropped).
//   Without choice nothing changes: the same nodes, the same focus, a boolean.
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
    const ch = o.choice && typeof o.choice === 'object' && Array.isArray(o.choice.options) ? o.choice : null;
    let sel = null, note = null, list = null;
    if (ch) {
      const field = document.createElement('label');
      field.className = 'kit-choice';
      const lbl = document.createElement('span');
      lbl.className = 'kit-choice-lbl';
      lbl.textContent = ch.label === undefined || ch.label === null ? '' : String(ch.label);
      sel = document.createElement('select');
      sel.className = 'kit-choice-sel';
      const opt = (value, text) => { const n = document.createElement('option'); n.value = value; n.textContent = text; return n; };
      sel.appendChild(opt('', ch.placeholder || (ru ? 'Выберите…' : 'Choose…')));
      for (const x of ch.options) {
        if (!x || typeof x !== 'object' || x.value === undefined || x.value === null || String(x.value) === '') continue;
        sel.appendChild(opt(String(x.value), x.label === undefined || x.label === null ? String(x.value) : String(x.label)));
      }
      sel.value = '';
      if (ch.required !== false) sel.required = true;
      field.appendChild(lbl);
      field.appendChild(sel);
      body.appendChild(field);
    }
    const rowsOf = v => (ch && typeof o.changes === 'function' ? o.changes(v) : o.changes);
    const first = rowsOf('');
    if (ch && typeof o.changes === 'function') { list = kitChanges(first); body.appendChild(list); }
    else if (Array.isArray(first) && first.length) body.appendChild(kitChanges(first));
    if (ch && typeof ch.onChange === 'function') {
      note = document.createElement('p');
      note.className = 'kit-calm kit-confirm-note';
      note.setAttribute('role', 'status');
      note.hidden = true;
      body.appendChild(note);
    }
    const me = { d: null, off: false };
    let yes = false;
    const opened = performance.now();
    kitConfirmCur = me;                                   // before the dialog opens: it may be closed, or replaced, while it does
    me.d = kitDialog({
      title: o.title, body: body, lang: o.lang, focus: 'cancel',
      actions: [
        { label: o.cancel || (ru ? 'Отмена' : 'Cancel'), cancel: true },
        { label: o.ok, primary: !o.danger, danger: !!o.danger, onClick: () => { yes = true; } }
      ],
      onClose: reason => {
        if (kitConfirmCur === me) kitConfirmCur = null;
        const ok = yes && reason === 'action';
        resolve(ok && sel ? (sel.value === '' ? true : sel.value) : ok);      // '' would read as cancel: nothing chosen is true
      }
    });
    if (me.off) me.d.close(false);
    const wrap = me.d.el, btns = wrap.querySelectorAll('.kit-dlg-actions button');
    const okBtn = btns[btns.length - 1];
    btns[0].setAttribute('data-kit-cancel', '');
    okBtn.setAttribute('data-kit-ok', '');
    wrap.querySelector('.kit-dlg').classList.add('kit-confirm');
    if (sel) {
      // the pick list: the confirming button waits for a choice; the changes and the quiet line follow each choice
      const need = ch.required !== false;
      let asked = 0;
      const say = (n, text) => {
        if (n !== asked || !note) return;
        const t = text === undefined || text === null ? '' : String(text);
        note.textContent = t;
        note.hidden = t === '';
      };
      okBtn.disabled = need;
      sel.addEventListener('change', () => {
        const v = sel.value, n = ++asked;
        okBtn.disabled = need && v === '';
        if (list) { const next = kitChanges(rowsOf(v)); list.replaceWith(next); list = next; }
        if (!note) return;
        say(n, '');
        let r;
        try { r = ch.onChange(v); } catch (err) { console.error('kitConfirm: onChange failed', err); return; }
        if (r && typeof r.then === 'function') {
          // the confirming button waits for the line too: what the choice changes is on screen before the yes
          okBtn.disabled = true;
          const done = t => { if (n !== asked) return; say(n, t); okBtn.disabled = need && sel.value === ''; };
          r.then(done, () => done(''));
        } else say(n, r);
      });
      sel.focus();
    }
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
  if (!c) return;
  if (c.d) c.d.close(false); else c.off = true;            // still opening: closed as soon as it is open
}
