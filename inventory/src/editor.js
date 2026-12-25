/* ===========================================================================
   Stock — Editor mode on the piece page (spec 2026-11-30, Stock editor mode).
   A login with the edit right (S.rights.edit) switches the mode on from the page header; S.editor is off at
   every page load and is never stored, and stays on while other pieces are opened. Two blocks appear under the
   facts: Status (stock-api `edit_state`) and Correct details (`edit_piece`, with the colours and designs from
   `edit_options`). Each answer is the fresh piece detail and the page is redrawn from it. The same pieces' manual
   corrections (d.changes, source "manual") join History. Never in training.
   A status change asks first (kitConfirm, Status was → becomes, the reason); so does a price changed by more than 30%.
   S.pc.ed = { busy,   // one request at a time: while edit_state or edit_piece is in flight both buttons are off
               confirming, // a question is open: a second press opens no second one
               st: { state ("" until one is chosen), v: {client, until, note}, bad: {until: partly typed}, err },
               fx: { v: {…inputs}, base: {…values the inputs started with}, bad: {date key: partly typed}, colour, colour0, design, err },
               opts, optsBusy, optsErr, q, designs, designsBusy, dcols: { model, list } | null (the colours of the design chosen) }
   ========================================================================= */
Object.assign(RU, {
  "Editor mode": "Режим редактора",
  "Editor mode. Changes are recorded under your name.": "Режим редактора. Изменения записываются на ваше имя.",
  "Status": "Статус",
  "New status": "Новый статус",
  "Change status": "Изменить статус",
  "Why the status is changed": "Почему меняется статус",
  "Write why the status is changed.": "Напишите, почему меняется статус.",
  "Status changed.": "Статус изменён.",
  "Correct details": "Исправить данные",
  "Save corrections": "Сохранить исправления",
  "Corrections saved.": "Исправления сохранены.",
  "Nothing to change.": "Нечего менять.",
  "The price must be a whole number of soums.": "Цена должна быть целым числом сумов.",
  "Move to another design": "Перенести на другую модель",
  "Find a design": "Найти модель",
  "Keep this design": "Оставить эту модель",
  "No design found.": "Модель не найдена.",
  "Keep as is": "Оставить как есть",
  "Choose the colour": "Выберите цвет",
  "Current colour": "Текущий цвет",
  "That is not a real date.": "Это не настоящая дата.",
  "Choose the colour.": "Выберите цвет.",
  "Could not load the colours and designs.": "Не удалось загрузить цвета и модели.",
  "Shipment": "Поставка",
  "Shipped on": "Дата отгрузки",
  "Photo added": "Фото добавлено",
  "Main photo changed": "Главное фото изменено",
  "Photo removed": "Фото удалено",
  "Choose…": "Выберите…",
  "Choose the status.": "Выберите статус.",
  "Change the status of {s}?": "Изменить статус {s}?",
  "Reason: {r}": "Причина: {r}",
  "Change the price by {pct}%?": "Изменить цену на {pct}%?",
  "Change the price": "Изменить цену",
  // the database's refusals of the editor (ops_edit_state, ops_edit_piece), shown as they come
  "Your account cannot edit stock records.": "Вашей учётной записи нельзя исправлять записи склада.",
  "A sale is made at the till.": "Продажа оформляется на кассе.",
  "A sold piece changes only through its ticket.": "Проданное изделие меняется только через его чек.",
  "The piece already has this status.": "У изделия уже этот статус.",
  "Unknown status.": "Неизвестный статус.",
  "That colour is not a colour of this design.": "Этого цвета нет у этой модели.",
  "Choose the design.": "Выберите модель.",
  "That design was not found.": "Модель не найдена.",
  "That design belongs to another brand.": "Эта модель другого бренда.",
  "A sold piece: only barcode, size and colour can be corrected.": "Проданное изделие: можно исправить только штрихкод, размер и цвет.",
  "Another piece already carries this serial.": "Этот серийный номер уже у другого изделия.",
});

// the editable fields, in the order of the form
const ED_FIELD = { serial: "Serial number", barcode: "Barcode", size: "Size", price_uzs: "Price, so'm", shipment: "Shipment",
  shipped_on: "Shipped on", arrived_on: "Arrival date" };
// ops_piece_changes.field → words
const ED_CHANGE = { serial: "Serial", barcode: "Barcode", size: "Size", price: "Price", shipment: "Shipment",
  shipped_on: "Shipped on", arrived_on: "Arrival date", colour: "Colour", design: "Design" };
// the input id of each field key
const EDITOR_ID = { serial: "serial", barcode: "barcode", size: "size", price_uzs: "price", shipment: "shipment", shipped_on: "shipped", arrived_on: "arrived" };
const ED_STATES = ["in_transit", "in_stock", "reserved", "booked_out", "damaged", "not_received"];
const ED_SOLD_FIELDS = ["barcode", "size"];          // a sold piece: these and the colour only

// A date input answers "" while it is half typed (validity.badInput): that must never read as "clear the date".
const keepDate = (fx, k) => (ev) => { fx.v[k] = ev.target.value; fx.bad[k] = !!(ev.target.validity && ev.target.validity.badInput) || (ev.target.value !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(ev.target.value)); };
const canEdit = () => !!S.rights.edit && !S.training;
const editing = () => !!S.editor && canEdit();

/* ------------------------------------------------------------- the switch */
// Switching the mode off with something typed asks first (ui/unsaved.js); on Leave the typing goes with it.
function editorSwitch() {
  return el("button", { type: "button", class: "btn", id: "pc-editor-switch", "aria-pressed": S.editor ? "true" : "false",
    onclick: async () => {
      const pc = S.pc;
      if (S.editor && editorDirty()) {
        if (!(await kitUnsavedAsk(LANG)) || S.pc !== pc || !S.editor) return;
        if (pc) pc.ed = null;
      }
      S.editor = !S.editor; renderPiece();
    }, text: tr("Editor mode") });
}

/* ------------------------------------------------------------- unsaved typing */
// Typed and not submitted, by value: a status chosen or its client, date or note typed; a detail that differs from
// what the piece had (or a date half typed), another colour, another design. A good answer starts the block again.
function editorDirty() {
  const pc = S.pc;
  if (S.locked || !pc || !pc.d || !pc.ed || !editing()) return false;
  const st = pc.ed.st, fx = pc.ed.fx;
  if (pc.d.piece.state !== "sold" && (st.state || !blank(st.v.client) || !blank(st.v.until) || !blank(st.v.note) || st.bad.until)) return true;
  return Object.keys(fx.v).some((k) => fx.v[k] !== fx.base[k] || fx.bad[k]) || !!fx.design || fx.colour !== fx.colour0;
}
function editorBand() {
  return el("p", { class: "ed-band", id: "pc-editor-band", role: "status", text: tr("Editor mode. Changes are recorded under your name.") });
}

/* ------------------------------------------------------------- the state */
const dateOf = (x) => (blank(x) ? "" : String(x).slice(0, 10));
// what the inputs show for a piece, and what a save compares against
const edCurrent = (p) => ({ serial: p.serial_pending || blank(p.serial) ? "" : p.serial, barcode: p.barcode || "", size: p.size || "",
  price_uzs: p.price_uzs === null || p.price_uzs === undefined ? "" : String(p.price_uzs), shipment: p.shipment || "",
  shipped_on: dateOf(p.shipped_on), arrived_on: dateOf(p.arrived_on) });
const newStatus = () => ({ state: "", v: { client: "", until: "", note: "" }, bad: {}, err: null });
const newFields = (p) => ({ v: edCurrent(p), base: edCurrent(p), bad: {}, colour: p.variant_id || "", colour0: p.variant_id || "", design: "", err: null });
function edState(pc) {
  if (!pc.ed) {
    const p = pc.d.piece;
    pc.ed = { busy: false, st: newStatus(), fx: newFields(p), opts: null, optsBusy: false, optsErr: null, q: "", designs: null, designsBusy: false, dcols: null };
  }
  return pc.ed;
}

async function loadEditOptions(pc) {
  const ed = pc.ed;
  ed.optsBusy = true;
  try {
    const o = await api("edit_options", { piece_id: pc.d.piece.piece_id });
    if (!stillHere(pc) || pc.ed !== ed) return;
    ed.opts = o; ed.optsBusy = false;
  } catch (e) {
    if (!stillHere(pc) || pc.ed !== ed) return;
    ed.optsBusy = false; ed.optsErr = tr("Could not load the colours and designs.") + " " + e.message;
  }
  renderPiece();
}
async function searchDesigns(pc) {
  const ed = pc.ed;
  if (ed.designsBusy) return;
  ed.designsBusy = true;
  try {
    const o = await api("edit_options", { piece_id: pc.d.piece.piece_id, q: ed.q.trim() });
    if (!stillHere(pc) || pc.ed !== ed) return;
    ed.designs = o.designs || [];
    ed.fx.design = ""; ed.fx.colour = ed.fx.colour0; ed.dcols = null;
  } catch (e) {
    if (!stillHere(pc) || pc.ed !== ed) return;
    ed.fx.err = e.message;
  }
  ed.designsBusy = false;
  renderPiece();
}

// A design was chosen: its colours replace the colour select; a single colour is chosen at once.
async function chooseDesign(pc, model) {
  const ed = pc.ed, fx = ed.fx;
  fx.design = model; fx.err = null; ed.dcols = null;
  fx.colour = model ? "" : fx.colour0;
  renderPiece();
  if (!model) return;
  try {
    const o = await api("edit_options", { piece_id: pc.d.piece.piece_id, model_id: model });
    if (!stillHere(pc) || pc.ed !== ed || fx.design !== model) return;
    const list = o.design_colours || [];
    ed.dcols = { model, list };
    if (list.length === 1) fx.colour = list[0].variant_id;
  } catch (e) {
    if (!stillHere(pc) || pc.ed !== ed || fx.design !== model) return;
    fx.err = e.message;
  }
  renderPiece();
}

// both blocks, or nothing when the page is not ready
function editorBlocks(pc, d, p) {
  const ed = edState(pc);
  if (!ed.opts && !ed.optsBusy && !ed.optsErr) loadEditOptions(pc);
  return [p.state === "sold" ? null : statusBlock(pc, ed, p), fieldsBlock(pc, ed, p)];
}
// A refusal of the server, in the page's words when it has them (the database's sentence goes through tr()).
const edRefusal = (e) => tr(arriveError(e.raw || e.message));
// After a 409 the piece is asked again, so a stale page is replaced; the refusal stays in its block. Inputs nobody
// touched follow the fresh piece, what was typed is kept and now compared with the fresh values.
function edReload(pc, ed) {
  refreshList();
  loadPiece(pc.id).then(() => {
    if (!stillHere(pc) || pc.ed !== ed || !pc.d) return;
    const p = pc.d.piece, fx = ed.fx, now = edCurrent(p);
    for (const k of Object.keys(now)) { if (fx.v[k] === fx.base[k]) fx.v[k] = now[k]; fx.base[k] = now[k]; }
    if (!fx.design && fx.colour === fx.colour0) fx.colour = p.variant_id || "";
    fx.colour0 = p.variant_id || "";
    if (p.state === "sold" && ed.st.err) pc.notice = ed.st.err;     // the Status block is gone: the refusal stays in view
    renderPiece();
  });
}
const errLine = (id, msg) => el("p", { class: "form-err", id, role: "alert", hidden: msg ? null : true, text: msg || "" });

/* ------------------------------------------------------------- Status */
function statusBlock(pc, ed, p) {
  const f = ed.st;
  if (f.state === p.state) f.state = "";                // the piece moved meanwhile (a reload after a refusal)
  const hold = f.state === "reserved" || f.state === "booked_out";
  const note = el("textarea", { id: "pe-note", maxlength: "500", value: f.v.note, "aria-required": "true",
    oninput: (ev) => { f.v.note = ev.target.value; markInvalid(ev.target, false); } });
  if (f.err && blank(f.v.note)) note.setAttribute("aria-invalid", "true");
  return el("form", { class: "pc-form", id: "pc-edit-state", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); submitEditState(); } },
    el("h2", { class: "h2", text: tr("Status") }),
    pfField("pe-state", "New status", el("select", { id: "pe-state", onchange: (ev) => { f.state = ev.target.value; f.err = null; renderPiece(); const n = $("#pe-state"); if (n && !touchDevice()) n.focus(); } },
      [el("option", { value: "", selected: f.state ? null : true, text: tr("Choose…") })]
        .concat(ED_STATES.filter((s) => s !== p.state).map((s) => el("option", { value: s, selected: s === f.state ? true : null, text: stateWord(s) }))))),
    hold ? holdFields(f, "pe", f.state, true) : null,
    pfField("pe-note", "Why the status is changed", note),
    errLine("pe-state-err", f.err),
    el("div", { class: "pc-form-foot" },
      el("button", { type: "submit", class: "btn primary", id: "pe-state-submit", disabled: ed.busy ? true : null, text: tr("Change status") })));
}
async function submitEditState() {
  const pc = S.pc;
  if (!pc || !pc.d || !editing() || !pc.ed || pc.ed.busy || pc.ed.confirming) return;
  const ed = pc.ed, f = ed.st, p = pc.d.piece;
  const note = f.v.note.trim();
  const hold = f.state === "reserved" || f.state === "booked_out";
  if (!f.state || (hold && f.bad.until)) {
    f.err = tr(!f.state ? "Choose the status." : "That is not a real date.");
    renderPiece();
    const n = $(!f.state ? "#pe-state" : "#pe-until");
    if (n) n.focus();
    return;
  }
  if (!note) {
    f.err = tr("Write why the status is changed.");
    renderPiece();
    const n = $("#pe-note");
    if (n) n.focus();
    return;
  }
  f.err = null;
  // a status change asks first, like the action buttons (piece.js): the status as it is → as it will be, and the reason
  const body = [];
  if (hold && f.v.client.trim()) body.push(tr("Client: {c}", { c: f.v.client.trim() }));
  if (hold && f.v.until) body.push(tr("Until: {d}", { d: fmtDate(f.v.until) }));
  body.push(tr("Reason: {r}", { r: note }));
  ed.confirming = true;
  const ok = await kitConfirm({ title: tr("Change the status of {s}?", { s: p.serial }), body,
    changes: [{ label: tr("Status"), was: stateWord(p.state), becomes: stateWord(f.state) }], ok: tr("Change status"), cancel: tr("Cancel"), lang: LANG });
  ed.confirming = false;
  if (!ok || !stillHere(pc) || pc.ed !== ed || ed.st !== f || ed.busy || !editing() || pc.d.piece !== p) return;
  ed.busy = true;
  renderPiece();
  const req = { piece_id: p.piece_id, state: f.state, note };
  if (hold && f.v.client.trim()) req.client_id = f.v.client.trim();
  if (hold && f.v.until) req.until = f.v.until;
  try {
    const d = await api("edit_state", req);
    if (S.locked) return;
    refreshList();
    toast(tr("Status changed."));
    if (stillHere(pc)) {
      // the status block starts again; the details block keeps what was typed (and its error), but an input
      // nobody touched follows the piece (a move to In stock may have set the arrival date)
      pc.d = d; pc.form = null; pc.notice = null; pc.err = null;
      ed.busy = false; ed.st = newStatus();
      const now = edCurrent(d.piece);
      for (const k of Object.keys(now)) if (ed.fx.v[k] === ed.fx.base[k]) ed.fx.v[k] = ed.fx.base[k] = now[k];
      renderPiece();
    }
  } catch (e) {
    if (S.locked) return;
    if (!stillHere(pc)) { toast(edRefusal(e), true); return; }
    ed.busy = false; f.err = edRefusal(e);
    renderPiece();
    if (e.status === 409) edReload(pc, ed);
  }
}

/* ------------------------------------------------------------- Correct details */
function fieldsBlock(pc, ed, p) {
  const fx = ed.fx, o = ed.opts;
  const sold = p.state === "sold";
  const text = (k, extra, under) => pfField("pe-" + EDITOR_ID[k], ED_FIELD[k],
    el("input", Object.assign({ type: "text", id: "pe-" + EDITOR_ID[k], maxlength: "200", autocomplete: "off", spellcheck: "false", value: fx.v[k],
      oninput: (ev) => { fx.v[k] = ev.target.value; } }, extra)), false, under);
  const date = (k) => dateField("pe-" + EDITOR_ID[k], ED_FIELD[k], fx.v[k], keepDate(fx, k), fx.bad[k]);
  const arrival = !sold && !p.arrival_doc;                   // else the arrival date is the arrival document's
  // what is kept, compared and sent is the figure without its spaces
  const price = pfField("pe-price", ED_FIELD.price_uzs, figureBox({ id: "pe-price", maxlength: "200" }, fx.v.price_uzs, (t) => { fx.v.price_uzs = figureBare(t); }));
  // the colours of the chosen design once they are here, else those of the piece's own design
  const wait = (!o && !ed.optsErr) || (fx.design && !(ed.dcols && ed.dcols.model === fx.design));
  const colours = fx.design ? (ed.dcols ? ed.dcols.list : []) : (o && o.colours) || [];
  // the first option stands for what is shown when it is not one of the colours: the piece's own colour (sent as
  // nothing), nothing at all, or "choose" for a new design with several colours
  const lead = fx.design ? (colours.length === 1 ? null : el("option", { value: "", text: tr("Choose the colour") }))
    : !fx.colour0 ? el("option", { value: "", text: tr("Keep as is") })
    : colours.some((c) => c.variant_id === fx.colour0) ? null
    : el("option", { value: fx.colour0, selected: fx.colour === fx.colour0 ? true : null, text: blank(p.colour) ? tr("Current colour") : p.colour });
  const colour = el("select", { id: "pe-colour", disabled: wait ? true : null, onchange: (ev) => { fx.colour = ev.target.value; } },
    wait ? [el("option", { value: "", text: tr("Loading…") })]
      : [lead].concat(colours.map((c) =>
        el("option", { value: c.variant_id, selected: c.variant_id === fx.colour ? true : null, text: tr(c.colour_name_en || c.colour_code || c.variant_id) }))));
  const designs = ed.designs || [];
  return el("form", { class: "pc-form", id: "pc-edit-fields", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); submitEditFields(); } },
    el("h2", { class: "h2", text: tr("Correct details") }),
    sold ? null : text("serial", { placeholder: p.serial_pending && !blank(p.serial) ? p.serial : null }),
    text("barcode"), text("size"),
    sold ? null : [price, text("shipment", null, dateRoom()), date("shipped_on"), arrival ? date("arrived_on") : null],
    pfField("pe-colour", "Colour", colour, false, arrival ? dateRoom() : null),
    ed.optsErr ? el("div", { class: "pc-opts-err" }, el("p", { class: "form-err", role: "alert", text: ed.optsErr }),
      el("button", { type: "button", class: "btn", id: "pe-opts-retry", onclick: () => { ed.optsErr = null; ed.opts = null; renderPiece(); }, text: tr("Try again") })) : null,
    sold ? null : el("div", { class: "pc-design" },
      el("span", { class: "lbl", text: tr("Move to another design") }),
      el("div", { class: "pc-design-find" },
        el("div", { class: "ctl-q" }, listIcon("search"), el("input", { type: "search", id: "pe-design-q", maxlength: "80", autocomplete: "off", spellcheck: "false", value: ed.q, "aria-label": tr("Find a design"), placeholder: tr("Find a design"),
          oninput: (ev) => { ed.q = ev.target.value; },
          onkeydown: (ev) => { if (ev.key === "Enter") { ev.preventDefault(); searchDesigns(pc); } } })),
        el("button", { type: "button", class: "btn", id: "pe-design-go", disabled: ed.designsBusy ? true : null, onclick: () => searchDesigns(pc), text: tr("Search") })),
      ed.designs ? (designs.length
        ? el("select", { id: "pe-design", "aria-label": tr("Move to another design"), onchange: (ev) => chooseDesign(pc, ev.target.value) },
          [el("option", { value: "", text: tr("Keep this design") })].concat(designs.map((x) => el("option", { value: x.model_id, selected: x.model_id === fx.design ? true : null,
            text: [x.article, x.model_name].filter((t) => !blank(t)).join(" · ") }))))
        : el("p", { class: "small", id: "pe-design-none", text: tr("No design found.") })) : null),
    errLine("pe-fields-err", fx.err),
    el("div", { class: "pc-form-foot" },
      el("button", { type: "submit", class: "btn primary", id: "pe-fields-submit", disabled: ed.busy ? true : null, text: tr("Save corrections") })));
}
// Only the fields whose value differs from the piece's go to the server (it refuses a forbidden field on a sold
// piece even when unchanged). An emptied input clears the field; a serial cannot be emptied.
function changedFields(pc, ed, p) {
  const fx = ed.fx, out = {};
  for (const k of p.state === "sold" ? ED_SOLD_FIELDS : Object.keys(ED_FIELD)) {
    if (k === "arrived_on" && p.arrival_doc) continue;       // the arrival date comes from the arrival document: not shown, not sent
    let v = String(fx.v[k]).trim();
    if (k === "price_uzs") v = v.replace(/[\s  ]/g, "");
    if ((k === "shipped_on" || k === "arrived_on") && fx.bad[k]) return { err: tr("That is not a real date.") };
    if (v === fx.base[k] || (k === "serial" && !v)) continue;
    if (k === "price_uzs" && v && !/^\d+$/.test(v)) return { err: tr("The price must be a whole number of soums.") };
    out[k] = v === "" ? null : k === "price_uzs" ? Number(v) : v;
  }
  if (p.state !== "sold" && fx.design) {
    if (!fx.colour) return { err: tr("Choose the colour.") };
    out.model_id = fx.design; out.variant_id = fx.colour;       // the two together
  } else if (fx.colour && fx.colour !== fx.colour0) out.variant_id = fx.colour;
  return { fields: out };
}
// A hand price change of more than 30% either way (|new / old − 1| > 0.30, an old price above 0) → the signed, rounded
// percentage ("+45", "−35"); else null. Counted in whole numbers, so exactly 30% is not "more". When the whole number would
// read 30 (30.1% to 30.49%), one decimal, rounded up so it never reads 30: "+30.1" (a decimal comma in Russian, "+30,1").
function bigPriceChange(old, now) {
  if (typeof now !== "number" || !(Number(old) > 0)) return null;
  const o = Number(old), d = Math.abs(now - o);
  if (d * 10 <= o * 3) return null;
  const sign = now > o ? "+" : "\u2212";
  const pct = Math.round(d / o * 100);
  if (pct > 30) return sign + pct;
  const tenths = Math.ceil(d * 1000 / o);                    // > 300, as d * 10 > o * 3
  return sign + Math.floor(tenths / 10) + (LANG === "ru" ? "," : ".") + (tenths % 10);
}
async function submitEditFields() {
  const pc = S.pc;
  if (!pc || !pc.d || !editing() || !pc.ed || pc.ed.busy || pc.ed.confirming) return;
  const ed = pc.ed, fx = ed.fx, p = pc.d.piece;
  const r = changedFields(pc, ed, p);
  if (r.err || !Object.keys(r.fields).length) {
    fx.err = r.err || tr("Nothing to change.");
    renderPiece();
    return;
  }
  fx.err = null;
  const big = bigPriceChange(p.price_uzs, r.fields.price_uzs);
  if (big) {
    // a price moved by more than 30% asks first (a slip of a zero); Cancel keeps what was typed
    ed.confirming = true;
    const ok = await kitConfirm({ title: tr("Change the price by {pct}%?", { pct: big }),
      changes: [{ label: tr("Price"), was: fmtMoney(p.price_uzs), becomes: fmtMoney(r.fields.price_uzs) }], ok: tr("Change the price"), cancel: tr("Cancel"), lang: LANG });
    ed.confirming = false;
    if (!ok || !stillHere(pc) || pc.ed !== ed || ed.fx !== fx || ed.busy || !editing() || pc.d.piece !== p) return;
  }
  ed.busy = true;
  renderPiece();
  try {
    const d = await api("edit_piece", { piece_id: p.piece_id, fields: r.fields });
    if (S.locked) return;
    refreshList();
    toast(tr("Corrections saved."));
    if (stillHere(pc)) {
      // the details block starts again from the answer (its colours and designs are asked again); the status block is kept
      const st = ed.st;
      pc.d = d; pc.ed = null; pc.form = null; pc.notice = null; pc.err = null;
      edState(pc).st = st;
      renderPiece();
    }
  } catch (e) {
    if (S.locked) return;
    if (!stillHere(pc)) { toast(edRefusal(e), true); return; }
    ed.busy = false; fx.err = edRefusal(e);
    renderPiece();
    if (e.status === 409) edReload(pc, ed);
  }
}

/* ------------------------------------------------------------- History */
const hasManualChanges = (d) => (d.changes || []).some((c) => c.source === "manual");
function changeValue(field, v, label) {
  if (blank(v)) return "—";
  if (!blank(label)) return label;                     // the colour code or the article, from the server
  if (field === "price") return fmtMoney(Number(v));
  if (field === "shipped_on" || field === "arrived_on") return fmtDate(v);
  return String(v);
}
// a photo action reads as words, with no "old → new"
const photoChange = (c) => c.new_value === "main" ? "Main photo changed" : c.old_value === "removed" ? "Photo removed" : "Photo added";
function changeItem(c) {
  return el("li", { class: "pc-ev pc-change" },
    el("span", { class: "ev-when num", text: fmtDate(c.at) + ", " + fmtTime(c.at) }),
    el("span", { class: "ev-move", text: c.field === "photo" ? tr(photoChange(c))
      : tr(ED_CHANGE[c.field] || humanKey(c.field)) + ": " + changeValue(c.field, c.old_value, c.old_label) + " → " + changeValue(c.field, c.new_value, c.new_label) }),
    blank(c.actor) ? null : el("span", { class: "ev-actor small", text: c.actor }));
}
// state events and manual corrections, newest first (an event before a correction at the same moment)
function historyNodes(d) {
  const all = (d.events || []).map((e) => ({ at: e.at, node: historyItem(e) }))
    .concat((d.changes || []).filter((c) => c.source === "manual").map((c) => ({ at: c.at, node: changeItem(c) })));
  return all.map((x, i) => ({ t: Date.parse(x.at) || 0, i, node: x.node })).sort((a, b) => b.t - a.t || a.i - b.i).map((x) => x.node);
}
