/* ===========================================================================
   Adding a client by hand (API v12)
   Alex, 12 Oct 2026: the team must be able to put a person on file at the
   counter. The form asks only for what someone can say in a few seconds —
   name, number, who owns them, how we met — and then opens the card, where
   sizes, preferences, the address and important dates already have their own
   editors.
   - The number is checked while it is typed: if it is already on file the form
     says whose record it is and offers to open it instead of making a second.
   - The server checks again, by number and by name, and refuses unless the
     page says plainly that this is a different person.
   - What is wrong stands under its own field, and the cursor goes into the
     first one. The name needs two letters of any script («Ян», "Li"), as in
     the database (crm_client_add).
   - A record added here is a prospect with a PRS reference until a first
     purchase is recorded. (The clean-up that used to follow was retired on
     24 Nov 2026.)
   ========================================================================= */
Object.assign(RU, {
  "Add a client": "Добавить клиента",
  "Add client": "Добавить",
  "New client": "Новый клиент",
  "Added by the team": "Добавлен командой",
  "Added by the team: a prospect until Colibri brings a purchase.": "Добавлен командой: потенциальный клиент, пока Colibri не покажет покупку.",
  "added by the team": "добавлены командой",
  "typed in by the team": "введено командой",
  "Surname, name, patronymic": "Фамилия, имя, отчество",
  "No answer: the new client may or may not be saved. Search for them before adding them again.": "Нет ответа: новый клиент, возможно, сохранён, возможно, нет. Поищите его, прежде чем добавлять снова.",
  "Phone number": "Номер телефона",
  "Who they are": "Кто это",
  "How we met": "Как познакомились",
  "Walk-in": "Пришёл(ла) в бутик",
  "Referral": "По рекомендации",
  "Instagram": "Instagram",
  "Event": "Мероприятие",
  "E.g. looking for a gift": "Например: ищет подарок",
  "Keep the name under 120 characters.": "Имя — не длиннее 120 символов.",
  "Gender must be M or F.": "Пол — М или Ж.",
  "Keep how you met under 80 characters.": "«Как познакомились» — не длиннее 80 символов.",
  "That is not a date.": "Это не дата.",
  "Write at least two letters of the name.": "Напишите имя: не меньше двух букв.",
  "Give the date of birth as YYYY-MM-DD.": "Дата рождения — в формате ГГГГ-ММ-ДД.",
  "Already on file": "Уже есть в базе",
  "Checking…": "Проверяем…",
  "Open {id}": "Открыть {id}",
  "This is a different person, add anyway": "Это другой человек, всё равно добавить",
  "Client added. Fill in the rest on the card.": "Клиент добавлен. Остальное заполните в его записи.",
  "A new record is a prospect until a first purchase is recorded. You can fill in the rest on the client card.":
    "Новая запись — потенциальный клиент, пока не появится первая покупка. Остальное можно заполнить в его записи.",
  "Added by the team, {d}": "Добавлено командой, {d}",
  "Added by {by}, {d}": "Добавил(а) {by}, {d}",
  "Not in the questionnaire. This record was added by the team at the counter.":
    "Анкеты нет. Эту запись команда добавила вручную.",
  "Added to the file by hand": "Запись добавлена вручную",
});

/* ------------------------------------------------------------- the choices */
const HOW_MET = [["Walk-in", "Walk-in"], ["Referral", "Referral"], ["Instagram", "Instagram"],
  ["Telegram", "Telegram"], ["Event", "Event"], ["Other", "Other"]];
// addErr: what went wrong with the form as a whole; addBad: { field: what is wrong in it }, in English.
Object.assign(S, { add: null, addBusy: false, addErr: null, addBad: {}, addDup: null, addLook: 0 });
const canAdd = () => canEdit();

function openAddClient() {
  if (!canAdd() || S.add) return;
  const mine = S.ref && S.ref.my_rep;
  S.add = { name: "", phone: "", gender: "", dobText: "", dob: "", owner: mine || SHARED, ownerWas: mine || SHARED, how: "", note: "", force: false };
  S.addErr = null; S.addBad = {};
  addLookupOff();
  pushOverlay("add");
  renderAddClient();
  const f = $("#add-name");
  if (f) f.focus();
}
// Close, Escape, the scrim and a record on file: with anything filled in, the question first (Cancel drops it as before).
function closeAddAsk(then) { askThen(() => closeAddClient(false, then)); }
function closeAddClient(fromHistory, then) {
  if (!S.add) { if (then) then(); return; }
  S.add = null; S.addErr = null; S.addBad = {}; S.addBusy = false;
  addLookupOff();
  const host = $("#addwrap");
  if (host) host.remove();
  if (!fromHistory) popOverlay("add", then); else if (then) then();
}
// The number is looked up while it is typed: four digits are enough.
async function addLookup() {
  const e = S.add;
  if (!e) return;
  const digits = String(e.phone || "").replace(/\D/g, "");
  const seq = ++S.addLook;
  if (digits.length < 7) { S.addDup = null; renderAddClient(); return; }
  S.addDup = { loading: true, rows: [] };
  renderAddClient();
  try {
    const r = await call("clients", { q: digits, status: "all", limit: 3 });
    if (seq !== S.addLook || !S.add) return;
    S.addDup = { loading: false, rows: r.rows || [] };
  } catch (x) {
    if (seq !== S.addLook) return;
    S.addDup = null;
  }
  renderAddClient();
}
let addTimer = null;
// A look-up still waiting or on its way belongs to the form it was typed in: the next form starts without it.
function addLookupOff() { clearTimeout(addTimer); ++S.addLook; S.addDup = null; }
function addOwnerOptions() {
  const mine = S.ref && S.ref.my_rep;
  const reps = ((S.ref && S.ref.sales_reps) || []).filter((r) => r.active && !isShared(r.label));
  const out = [];
  if (mine) out.push([mine, tr("Me ({name})", { name: who(mine) })]);
  for (const r of reps) if (r.label !== mine) out.push([r.label, who(r.label)]);
  out.push([SHARED, tr(SHARED)]);
  return out;
}
/* ------------------------------------------------------ what is wrong, and where */
const NO_ANSWER = "No answer: the new client may or may not be saved. Search for them before adding them again.";
const ADD_NAME = "Write at least two letters of the name.";
const ADD_FIELDS = ["name", "phone", "dob", "owner"];     // in the form's order; each one's control is #add-<field>
// What the form itself sees is wrong: { field: sentence }, empty when it may be sent.
function addCheck() {
  const e = S.add, bad = {};
  if (!/\p{L}[^]*\p{L}/u.test(String(e.name || ""))) bad.name = ADD_NAME;
  if (!blank(e.phone) && String(e.phone).replace(/\D/g, "").length < 7) bad.phone = "Enter the phone number, for example +998 90 123 45 67.";
  if (!blank(e.dobText) && !e.dob) bad.dob = "Enter the date as dd.mm.yyyy, for example 14.03.1988.";
  return bad;
}
// A refusal of the server's (as it sent it) that is about one field: { field: sentence }, or null when it is about none.
const ADD_SERVER = { name: /^(Write the client's|Keep the) name/, phone: /phone number/, dob: /not a date|date of birth/, owner: /current sales rep or/ };
function addServerBad(raw) {
  const f = ADD_FIELDS.find((x) => ADD_SERVER[x].test(raw || ""));
  return f ? { [f]: /^Write/.test(raw) ? ADD_NAME : raw } : null;
}
// The form again with what is wrong: the cursor in the first field that is (nothing typed is touched), or on the message
// when it is about no field, and that place in sight.
function addShowBad(bad, err) {
  S.addBad = bad || {}; S.addErr = err || null;
  renderAddClient();
  const field = ADD_FIELDS.find((f) => S.addBad[f]);
  const n = $(field ? "#add-" + field : "#add-err");
  if (!n) return;
  n.focus({ preventScroll: true });
  if (field) n.scrollIntoView({ block: "center" });
  else { const box = n.closest(".addbox"); box.scrollTop = box.scrollHeight; }      // the message and the buttons that answer it are the form's end
}
// Typing puts a field right: its message goes at once, without the form being drawn again under the cursor.
function addTidy(field) {
  if (!S.addBad[field] || addCheck()[field]) return;
  delete S.addBad[field];
  const n = $("#add-" + field);
  n.nextElementSibling.remove();
  n.removeAttribute("aria-invalid");
  n.removeAttribute("aria-describedby");
}
// A field and, under it, what is wrong in it.
function addField(field, n) {
  const id = "add-" + field;
  n.id = id;
  if (!S.addBad[field]) return [n];
  n.setAttribute("aria-invalid", "true");
  n.setAttribute("aria-describedby", id + "-err");
  return [n, el("p", { class: "form-err", id: id + "-err", text: tr(S.addBad[field]) })];
}

async function addSubmit(force) {
  const e = S.add;                                   // the CRM's own: the till holds the client with the sale (registry/src/client.js)
  if (!e || S.addBusy) return;
  const bad = addCheck();
  if (Object.keys(bad).length) { addShowBad(bad); return; }
  const session = S.session;
  S.addBusy = true; S.addErr = null; S.addBad = {};
  renderAddClient();
  try {
    const data = await call("client_add", {
      name: e.name.trim(), phone: e.phone, gender: e.gender || null, dob: e.dob || null,
      owner: e.owner, how_met: e.how, note: e.note, force: force === true,
    });
    const id = data.client && data.client.client_id;
    if (S.locked || S.session !== session) return;
    if (!id) throw new Error(tr(NO_ANSWER));         // an answer that broke off on its way is no answer
    // The form was left while the save was on its way: the page the person is on stays, and a line says what it became.
    if (S.add !== e) { toast(tr("Saved: {id}.", { id })); refreshBehind(); return; }
    if (kitUnsavedAsking()) kitConfirmCancel();      // "Leave without saving?" is open over it: nothing is unsaved now
    S.addBusy = false;
    // The form is a history step of its own, so the card waits until the
    // address has moved back — otherwise the step back closes it again.
    closeAddClient(false, () => {
      // The record opens where the rest gets filled in, not on the clean-up.
      if (id) { S.cardTab = "overview"; openCard(id); }
      refreshBehind();
    });
    toast(tr("Client added. Fill in the rest on the card."));
  } catch (x) {
    if (S.locked || S.session !== session) return;
    // The server says which records already hold this number or name.
    const refs = String(x.message || "").match(/\b(?:DLD|PRS)-\d{3,4}\b/g), why = refs ? tr("Already on file") + ": " + refs.join(", ") : x.message;
    // left, or the request was cut, and no answer came: the server may have saved it all the same
    const lost = !refs && !x.unsent && (!x.status || x.status >= 500);
    if (S.add !== e) { toastStay(lost ? tr(NO_ANSWER) : tr("Add a client") + ": " + why); return; }
    S.addBusy = false;
    S.add.onFile = refs && refs.length ? refs : null;
    const about = refs ? null : addServerBad(x.raw);
    addShowBad(about, about ? null : x.slow ? tr(NO_ANSWER) : why);
  }
}
function renderAddClient() {
  if (!S.add) return;
  let host = $("#addwrap");
  if (!host) {
    host = el("div", { id: "addwrap", class: "addwrap" });
    document.body.appendChild(host);
  }
  const e = S.add;
  const at = document.activeElement;
  const held = at !== host && host.contains(at);
  const keep = !held ? null : at.id ? "#" + CSS.escape(at.id) : at.type === "radio" ? `[name="${at.name}"][value="${at.value}"]` : at.dataset.open ? `[data-open="${at.dataset.open}"]` : null;
  const pos = keep && at.tagName === "INPUT" ? at.selectionStart : null;
  const was = host.querySelector(".addbox"), down = was ? was.scrollTop : 0;
  host.innerHTML = "";
  const owner = el("select", { onchange: (ev) => { e.owner = ev.target.value; addTidy("owner"); } },
    addOwnerOptions().map(([v, t]) => el("option", { value: v, text: t })));
  owner.value = e.owner;
  const dup = [];
  if (S.addDup && S.addDup.loading) dup.push(el("p", { class: "hint", text: tr("Checking…") }));
  else if (S.addDup && S.addDup.rows.length) {
    dup.push(el("div", { class: "add-dup" }, [
      el("b", { text: tr("Already on file") + ": " }),
      ...S.addDup.rows.map((r) => el("button", { type: "button", class: "linkish", "data-open": r.client_id,
        onclick: () => { const id = r.client_id; closeAddAsk(() => openCard(id)); },
        text: r.client_id + " · " + (blank(r.display_name) ? tr("Unnamed record") : r.display_name) })),
    ]));
  }
  const box = el("section", { class: "addbox", role: "dialog", "aria-modal": "true", "aria-labelledby": "add-title" }, [
    el("div", { class: "sheet-head" }, [
      el("h3", { id: "add-title", text: tr("Add a client") }),
      el("button", { class: "btn subtle close", type: "button", "aria-label": tr("Close"), disabled: S.addBusy ? true : null,
        id: "add-close", onclick: () => closeAddAsk(), text: "×" }),
    ]),
    el("form", { class: "editor add-form", onsubmit: (ev) => { ev.preventDefault(); addSubmit(false); } }, [
      el("label", { for: "add-name", class: "lbl", text: tr("Name") }),
      ...addField("name", el("input", { type: "text", maxlength: "120", value: e.name, autocomplete: "off",
        placeholder: tr("Surname, name, patronymic"),
        oninput: (ev) => { e.name = ev.target.value; addTidy("name"); } })),
      el("label", { for: "add-phone", class: "lbl", text: tr("Phone number") }),
      ...addField("phone", el("input", { type: "tel", inputmode: "tel", maxlength: "24", value: e.phone, autocomplete: "off",
        placeholder: "+998 90 123 45 67",
        oninput: (ev) => { e.phone = ev.target.value; addTidy("phone"); clearTimeout(addTimer); addTimer = setTimeout(addLookup, 450); } })),
      ...dup,
      el("fieldset", { class: "opt-grid" }, [el("legend", { text: tr("Who they are") }),
        radio("add-g", "F", e.gender === "F", tr("Female"), (v) => { e.gender = v; }),
        radio("add-g", "M", e.gender === "M", tr("Male"), (v) => { e.gender = v; })]),
      el("label", { for: "add-dob", class: "lbl", text: tr("Date of birth") }),
      ...addField("dob", el("input", { type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "10",
        placeholder: tr("dd.mm.yyyy"), value: e.dobText,
        oninput: (ev) => { const t = maskDmy(ev.target.value); if (t !== ev.target.value) ev.target.value = t;
          e.dobText = t; e.dob = dmyToIso(t) || ""; addTidy("dob"); } })),
      el("label", { for: "add-owner", class: "lbl", text: tr("Owner") }), ...addField("owner", owner),
      el("fieldset", { class: "opt-grid" }, [el("legend", { text: tr("How we met") }),
        ...HOW_MET.map(([v, l]) => radio("add-how", v, e.how === v, tr(l), (x) => { e.how = x; }))]),
      el("label", { for: "add-note", class: "lbl", text: tr("Note (optional)") }),
      el("input", { type: "text", id: "add-note", maxlength: "500", value: e.note,
        placeholder: tr("E.g. looking for a gift"),
        oninput: (ev) => { e.note = ev.target.value; } }),
      el("p", { class: "hint", text: tr("A new record is a prospect until a first purchase is recorded. You can fill in the rest on the client card.") }),
      S.addErr ? el("p", { class: "form-err", id: "add-err", role: "alert", tabindex: "-1", text: S.addErr }) : null,
      e.onFile ? el("div", { class: "actions" }, [
        ...e.onFile.map((id) => el("button", { type: "button", class: "btn sm subtle", "data-open": id,
          onclick: () => closeAddAsk(() => openCard(id)), text: tr("Open {id}", { id }) })),
        el("button", { type: "button", class: "btn sm", "data-act": "add-force", disabled: S.addBusy ? true : null,
          onclick: () => addSubmit(true), text: tr("This is a different person, add anyway") }),
      ]) : null,
      el("div", { class: "form-actions" }, [
        el("button", { class: "btn primary", id: "add-ok", type: "submit", disabled: S.addBusy ? true : null,
          text: S.addBusy ? tr("Saving…") : tr("Add client") }),
        el("button", { class: "btn subtle", id: "add-cancel", type: "button", disabled: S.addBusy ? true : null,
          onclick: () => closeAddClient(), text: tr("Cancel") }),
      ]),
    ]),
  ]);
  host.append(el("div", { class: "add-scrim", onclick: () => { if (!S.addBusy) closeAddAsk(); } }), box);
  box.scrollTop = down;
  const again = keep && host.querySelector(keep);
  if (again) { again.focus({ preventScroll: true }); if (pos !== null) { try { again.setSelectionRange(pos, pos); } catch (x) { /* ignore */ } } }
  if (held && !box.contains(document.activeElement)) { box.tabIndex = -1; box.focus({ preventScroll: true }); }      // the control is gone or shut
}

function addClientButton() {
  if (!canAdd()) return null;
  return el("button", { class: "btn primary add-client", type: "button", "data-act": "add-client",
    "aria-label": tr("Add a client"), title: tr("Add a client"), onclick: openAddClient },
    [el("span", { "aria-hidden": "true", text: "+ " }), tr("Add a client")]);
}
