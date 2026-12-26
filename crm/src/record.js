/* ===========================================================================
   A client's page: opening and closing it, its head, tabs and foot, and what is on Details, in "Full record" and on
   History: the record's state, the fields, a merge, the owner, the contact preferences, the questionnaire, notes and events.
   The Overview is in overview.js, the purchases in purchases.js, the reservations in reservations.js, phones, contacts and personal data in personal.js. A
   save, and what a form needs for one, is in app.js; a phone shows the forms in a panel (sheet.js).
   ========================================================================= */
Object.assign(RU, {
  "E.g. client not reachable": "Например: не дозвонились",
  "E.g. test entry, not a client": "Например: тестовая запись",
  "Overview": "Обзор",
  "Added": "Добавлено",
  "History": "История",
  "Card sections": "Разделы записи",
  "At a glance": "Коротко",
  "Last visit": "Последний визит",
  "Birthday": "День рождения",
  "today": "сегодня",
  "tomorrow": "завтра",
  "in {n} days": "через {n} дн.",
  "not confirmed": "не подтверждён",
  "No notes yet.": "Заметок пока нет.",
  "A prospect: filled in the questionnaire, no purchase in Colibri yet.": "Потенциальный клиент: заполнил анкету, покупок в Colibri пока нет.",
  "Merge…": "Объединить…",
  "This page could not be read again. It may be out of date.": "Страницу не удалось обновить. Данные могут быть устаревшими.",
  "Back": "Назад",
  "{drop} will be closed and its purchases moved to {keep}. This cannot be undone here.":
    "{drop} будет закрыта, а её покупки перейдут в {keep}. Здесь это отменить нельзя.",
});
Object.assign(PL, {
  visit: { en: ["visit", "visits"], ru: ["визит", "визита", "визитов"] },
});

/* -------------------------------------------------------- the client's page */
// The client opens as a page of its own, full width on every size, at the client's number (#DLD-0003, #PRS-343; the
// other tools link ../crm/#<number>). The list stays drawn underneath, hidden, with its filters; its scroll is kept in
// S.listY and given back when the page closes. Back (the page's button and the browser's) is one step back in the
// history: to the list, or to the client before when one client was opened from another's page. A page opened by a
// link, a refresh or another tool has the list as the step before it (openFromHash).
// how: "push" adds a history step (back closes the card), "replace" swaps the
// card in the current step, "none" is the history itself moving.
async function openCard(id, how) {
  if (S.locked) return;
  // this card again (its own row in the iPad split view), with typing on it: it is already open; nothing to ask, nothing lost
  if (how !== "none" && id === S.cardId && editTyped()) return;
  // another client, with typing on this card: the question first; on Leave the form goes with its history step
  if (how !== "none" && S.cardId && id !== S.cardId && editTyped()) {
    if (!(await askLeave()) || S.locked) return;
    await dropTyping();
    if (S.locked || id === S.cardId) return;
  }
  const wait = closeOverList(how);
  if (wait) { await wait; if (S.locked) return; }
  const wasOpen = !!S.cardId;
  if (!wasOpen) { S.lastFocus = document.activeElement; S.listY = window.scrollY; }
  if (!S.cardTab) S.cardTab = defaultCardTab();
  const mode = how || (wasOpen ? "replace" : "push");
  const url = baseUrl() + "#" + id;
  if (mode === "push") pushOverlay("card", url);
  else if (mode === "replace" && location.hash !== "#" + id) { try { history.replaceState(history.state, "", url); } catch (e) { /* ignore */ } }
  S.cardId = id; S.card = null; S.cardError = null; S.edit = null; S.formError = null; S.purBrand = "";
  const visit = newVisit();
  renderDrawer();
  window.scrollTo(0, 0);                            // a page opens at its top
  try {
    await readCard();
    if (S.visit !== visit) return;
    addRecent(id);
  } catch (e) {
    if (S.visit !== visit) return;
    if (!S.card) S.cardError = e.message;
  }
  renderDrawer();
  // the page comes back where it was left for another tool's page (openFromHash)
  if (S.cardY && S.cardY.id === id && S.cardY.y > 0) window.scrollTo(0, S.cardY.y);
  S.cardY = null;
}
// then: runs once the history has stepped back over the page (a view chosen while the page was open).
function closeCard(fromHistory, then) {
  if (!S.cardId) { if (then) then(); return; }
  const closedId = S.cardId;
  S.cardId = null; S.card = null; S.cardError = null; S.edit = null; S.formError = null;
  newVisit();
  const d = $("#drawer");
  sheetWrap(false); S.drawn = null;
  d.classList.remove("open"); d.setAttribute("aria-hidden", "true");
  d.innerHTML = "";
  formLineOff(); toastPlace();
  if (fromHistory) { if (then) then(); }
  else if (!popOverlay("card", then)) {
    if (location.hash) { try { history.replaceState(history.state, "", baseUrl()); } catch (e) { /* ignore */ } }
    if (then) then();
  }
  syncCardPage();
  loadRecent();
  // The list may have been redrawn while the card was open (after a save), so
  // fall back to the row for this record, then to the list itself.
  let back = S.lastFocus && document.contains(S.lastFocus) ? S.lastFocus : null;
  if (!back && S.lastFocus && S.lastFocus.dataset && S.lastFocus.dataset.id) {
    back = document.querySelector('table.clients tr[data-id="' + S.lastFocus.dataset.id + '"]');
  }
  if (!back) back = document.querySelector('table.clients tr[data-id="' + closedId + '"]') || document.querySelector('[data-id="' + closedId + '"]');
  if (back) back.focus({ preventScroll: true });
  window.scrollTo(0, S.listY || 0);                 // the list where it was left
}
// Back (the page's button): one step back, as the browser's Back. With typing in a form, the question first.
function cardBack() {
  askThen(() => {
    if (!S.cardId) return;
    // opened from another tool's page: back to it (ui/back.js), over this page's own steps
    if (kitBackHere()) { kitBackGo(LANG); return; }
    // the client before, when this one was opened from another's page: decided on the last "card" step, so an empty
    // form open on this page (card, card, edit) is stepped back over with it
    if (S.ov.indexOf("card") !== S.ov.lastIndexOf("card")) { popOverlay("card", null, true); return; }
    closeCard();
  });
}
function bestName(c) {
  return c.name_confirmed || c.name_colibri || c.name_marketing || c.name_telegram || tr("Unnamed record");
}
function mappedValue(field, raw) {
  if (blank(raw)) return null;
  const m = ((S.ref && S.ref.value_mappings) || []).find((x) => x.field === field && x.raw_value === raw);
  return m || null;
}
const recordClosed = (c) => c.record_state === "merged" || c.record_state === "deleted" || c.record_state === "to_delete";
const editable = (c) => canEdit() && !recordClosed(c);
const mergedInto = (c) => (c.record_state === "merged" ? c.merged_into || null : null);
// While a client is open the page is theirs, full width on every size (the iPad's list-beside-card view went with the
// side sheet, 12 Dec 2026): the list under the bar is hidden, not taken away, so its filters and its place stay.
function syncCardPage() {
  document.body.classList.toggle("card-open", !!S.cardId);
  syncSticky();                                     // the page's tabs pin under the bar, whatever its height now
  document.querySelectorAll("table.clients tr.sel").forEach((r) => r.classList.remove("sel"));
  if (S.cardId) {
    const r = document.querySelector('table.clients tr[data-id="' + S.cardId + '"]');
    if (r) r.classList.add("sel");
  }
}

/* ---------------------------------------------------- its tabs and its foot */
const CARD_TABS = [["overview", "Overview"], ["purchases", "Purchases"], ["reservations", "Reservations"], ["cleanup", "Details"], ["history", "History"]];   // "cleanup" keeps its key: remembered tabs still open
function defaultCardTab() {
  const t = pref("crm_card_tab");
  if (CARD_TABS.some((x) => x[0] === t)) return t;
  return "overview";
}
// A tab closes the form open on the card (the note's aside): with typing in it, the question first.
function setCardTab(t, focus) {
  if (S.cardTab === t) return;
  if (editTyped() && S.edit.kind !== "note") {
    askLeave().then((ok) => { if (ok && !S.locked && S.cardId) setCardTabNow(t, focus); });
    return;
  }
  setCardTabNow(t, focus);
}
function setCardTabNow(t, focus) {
  if (S.cardTab === t) return;
  if (S.edit && S.edit.kind !== "note") { S.edit = null; S.formError = null; popOverlay("edit"); }
  S.cardTab = t; S.purBrand = "";
  pref("crm_card_tab", t);
  renderDrawer();
  cardToTabs();
  if (focus !== false) { const tab = $('#drawer .card-tab[data-tab="' + t + '"]'); if (tab) tab.focus({ preventScroll: true }); }
}
// A service from before the reservations gives none: no tab, and the Overview for whoever would open on it.
const cardTabsOf = (data) => CARD_TABS.filter((x) => x[0] !== "reservations" || reservedOf(data));
function cardTabs(data) {
  const tabs = cardTabsOf(data);
  const c = data && data.client;
  const lines = data ? (data.transactions || []).length : 0;
  const said = (k, label) => tr(k === "reservations" && isPhone() ? "Reserved" : label);      // a phone has room for the shorter word
  return el("div", { class: "kit-tabs card-tabs", role: "tablist", "aria-label": tr("Card sections") }, tabs.map(([k, label]) => {
    const on = S.cardTab === k;
    const badge = (k === "purchases" ? lines : k === "reservations" ? reservedNow(data).length : 0) || null;
    return el("button", { type: "button", role: "tab", class: "kit-tab card-tab", "data-tab": k, "aria-selected": on ? "true" : "false", "aria-current": on ? "page" : null,
      tabindex: on ? "0" : "-1", "aria-controls": "card-panel",
      onclick: () => setCardTab(k),
      onkeydown: (e) => {
        const i = tabs.findIndex((x) => x[0] === k);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length][0];
          setCardTab(n);
        }
      } }, [el("span", { class: "tl", "data-bold": said(k, label), text: said(k, label) }), badge ? el("span", { class: "badge" + (k === "cleanup" ? " todo" : ""), text: String(badge) }) : null]);
  }));
}
// Another tab: the page goes back up to its tabs, if it was scrolled past them.
function cardToTabs() {
  const tabs = $("#drawer .card-tabs");
  if (!tabs) return;
  const head = $("#drawer .drawer-head"), y = window.scrollY + head.getBoundingClientRect().bottom - (parseFloat(getComputedStyle(tabs).top) || 0);
  if (window.scrollY > y) window.scrollTo(0, Math.max(0, y));
}
function addNoteFromFoot() {
  // on the Overview the note opens in "Notes and contacts"; from any other tab, on History (startEditNow; not
  // remembered: only a tab the person picks is)
  startEdit({ kind: "note", note: "" }, () => {
    if (S.cardTab === "history") cardToTabs();
    const t = $("#note-text");
    if (t) { if (S.cardTab === "overview" && t.scrollIntoView) t.closest("form").scrollIntoView({ block: "nearest" }); t.focus({ preventScroll: true }); }
  });
}
function eyebrowText(c) {
  return S.cardId + (c ? " · " + (c.record_type === "prospect" ? tr("Prospect") : tr("Client")) : "");
}
// A phone's bar at the bottom: Call, Telegram and Log contact; on a merged record the way to the one that is kept. From 721 px they are in the page's head (overview.js,
// headActions), and there is no bar.
function cardFoot(data) {
  if (S.edit || !isPhone()) return null;            // one action at a time: an open form hides the foot
  const c = data.client, p = headPhone(data), kids = (p && mayReachOut(c) ? contactLinks(p, false).slice(0, 2) : []).concat(contactBtn(c) || keptBtn(c) || []);
  return kids.length ? el("div", { class: "drawer-foot" }, kids) : null;
}

/* -------------------------------------------------------------- at a glance */
// (the Overview itself is in overview.js)
function nextBirthday(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!m || !d) return null;
  const now = todayIso(), today = Date.parse(now + "T00:00:00Z");
  let yr = Number(now.slice(0, 4));
  const at = (yy) => { const leap = (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0; return Date.UTC(yy, m - 1, m === 2 && d === 29 && !leap ? 28 : d); };
  let t = at(yr);
  if (t < today) t = at(++yr);
  return Math.round((t - today) / 86400000);
}

/* ------------------------------------------------------------- card: status */
function sectionReview(data) {
  const c = data.client, q = data.queue || {};
  const kids = [];
  if (c.record_state === "merged") {
    kids.push(el("div", { class: "banner" }, [
      el("span", { text: tr("This record was merged into {id}.", { id: c.merged_into }) + " " }),
      el("a", { href: "#" + c.merged_into, text: tr("Open {id}", { id: c.merged_into }) }),
    ]));
    return cardBlock("review", tr("Record"), null, kids);
  }
  if (c.record_state === "deleted" || c.record_state === "to_delete") {
    kids.push(el("div", { class: "banner deleted" }, [
      el("b", { text: tr("Deleted by {by}, {d}", { by: who(c.state_by) || "—", d: fmtDate(c.state_at) }) }),
      c.state_reason ? el("span", { text: ". " + c.state_reason }) : null,
    ]));
    if (canEdit()) kids.push(el("div", { class: "actions" }, [
      el("button", { class: "btn", type: "button", disabled: S.busy ? true : null,
        onclick: () => act("set_state", { state: "open" }, tr("Restored.")), text: tr("Restore") })]));
    kids.push(formError());
    return cardBlock("review", tr("Record"), null, kids);
  }
  // A live record. The clean-up steps (accept one source, mark as checked, set aside) were retired on 24 Nov 2026;
  // what is left is the one thing that changes the record as a whole: deleting it.
  if (q.review_status === "lead") kids.push(el("p", { class: "summary-line", text:
    tr("A Telegram lead. If it is someone already in the file, merge it with their record; if it is not a client, delete it.") }));
  // Set aside: said so, with the reason, to everyone; Restore (below) takes it back for those who can edit.
  if (c.record_state === "parked") {
    kids.push(el("div", { class: "banner" }, [
      el("b", { text: tr("Set aside by {by}, {d}", { by: who(c.state_by) || "—", d: fmtDate(c.state_at) }) }),
      c.state_reason ? el("span", { text: ". " + c.state_reason }) : null,
    ]));
  }
  if (!canEdit()) {
    kids.push(el("p", { class: "readonly-note", text: tr("Your account can view client records but not change them.") }));
    return cardBlock("review", tr("Record"), null, kids);
  }
  // A record with purchases cannot be deleted (the database refuses it, 3.4-3): the page does not offer it, says why,
  // and points to the merge below or to setting it aside (only the merge once it is already set aside).
  // Nor one with a piece reserved for it now.
  const bought = (data.transactions || []).length > 0, held = !bought && reservedNow(data).length > 0;
  const btns = [];
  if (c.record_state === "parked") btns.push(el("button", { class: "btn", type: "button", "data-act": "restore", disabled: S.busy ? true : null,
    onclick: () => act("set_state", { state: "open" }, tr("Restored.")), text: tr("Restore") }));
  if (bought || held) {
    kids.push(el("p", { class: "summary-line no-delete", text: held ? tr("A piece is reserved for this client, so the record cannot be deleted. Put the piece back in stock first.")
      : c.record_state === "parked"
      ? tr("This client has purchases, so the record cannot be deleted. Merge it into the right record.")
      : tr("This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.") }));
    if (c.record_state !== "parked") btns.push(el("button", { class: "btn", type: "button", "data-act": "set-aside", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "park", reason: "" }), text: tr("Set aside…") }));
  } else {
    btns.push(el("button", { class: "btn", type: "button", "data-act": "delete", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "delete", reason: "" }), text: tr("Delete…") }));
  }
  kids.push(el("div", { class: "actions" }, btns));
  if (S.edit && (S.edit.kind === "delete" || S.edit.kind === "park")) {
    if (!sheetMode()) kids.push(stateForm(c));      // on a phone it opens as a panel instead
  } else if (!S.edit) {
    kids.push(formError());
  }
  return cardBlock("review", tr("Record"), null, kids);
}
// Set aside or delete, with a reason.
function stateForm(c) {
  const del = S.edit.kind === "delete";
  const input = el("input", { type: "text", id: "state-reason", maxlength: "300", value: S.edit.reason,
    placeholder: tr(del ? "E.g. test entry, not a client" : "E.g. client not reachable"),
    oninput: (e) => { S.edit.reason = e.target.value; } });
  return el("form", { class: "editor", onsubmit: (e) => { e.preventDefault();
    act("set_state", { state: del ? "deleted" : "parked", reason: S.edit.reason }, tr(del ? "Deleted." : "Set aside.")); } }, [
    el("label", { for: "state-reason", class: "lbl", text: tr("Reason") }), input,
    del ? el("p", { class: "hint", text: tr("Deleted records drop out of every list and figure. They can be restored.") }) : null,
    formError(),
    formButtons(tr(del ? "Delete…" : "Set aside…").replace("…", "")),
  ]);
}

/* ----------------------------------------------------------- card: identity */
// How each identity field compares across Colibri and the questionnaire.
const HUMAN_FLAGS = ["client", "delardi", "manual", "rule"];
// On a phone the status column folds under the field name, so rows that span
// the table span three columns, not four.
function fieldValues(c, field) {
  if (field === "name") return [c.name_colibri, c.name_marketing];
  if (field === "gender") return [c.gender_colibri ? fmtGender(c.gender_colibri) : "", c.gender_marketing ? fmtGender(c.gender_marketing) : ""];
  if (field === "dob") return [c.dob_colibri ? fmtDate(c.dob_colibri) : "", c.dob_marketing ? fmtDate(c.dob_marketing) : ""];
  return ["", ""];
}
function confirmedValue(c, field) {
  if (field === "name") return c.name_confirmed;
  if (field === "gender") return c.gender_confirmed ? fmtGender(c.gender_confirmed) : "";
  if (field === "dob") return c.dob_confirmed ? fmtDate(c.dob_confirmed) : "";
  if (field === "phone") return fmtPhone(c.phone_confirmed);
  return "";
}
// What a field holds: the value someone settled, else what sales (Colibri) has, else what the questionnaire gave.
function shownValue(c, field) {
  if (field === "phone") return confirmedValue(c, "phone") || fmtPhone(c.phone_colibri || c.phone_marketing || c.phone_telegram);
  const [a, b] = fieldValues(c, field);
  return confirmedValue(c, field) || a || b || "";
}
function rawValue(c, field) {
  if (field === "name") return c.name_confirmed || c.name_colibri || c.name_marketing || "";
  if (field === "gender") return c.gender_confirmed || c.gender_colibri || c.gender_marketing || "";
  if (field === "dob") return String(c.dob_confirmed || c.dob_colibri || c.dob_marketing || "").slice(0, 10);
  return "";
}
function fieldAction(c, field, flag) {
  if (!editable(c)) return null;
  if (S.edit && S.edit.kind === "field" && S.edit.field === field) return null;
  const has = !blank(shownValue(c, field));
  const preset = field === "phone" ? (flag === "gap" || flag === "none" ? phonePreset(c, flag) : "") : "value";
  return el("button", { class: "btn quiet", type: "button", disabled: S.busy ? true : null, "data-field": field,
    onclick: () => startEdit({ kind: "field", field, source: preset, value: field === "phone" ? "" : rawValue(c, field), basis: "" }), text: tr(has ? "Edit" : "Add") });
}
function fieldForm(c, field, flag, meta) {
  const e = S.edit;
  const opts = [];
  const pick = (v) => { e.source = v; const other = $("#fe-other"); if (other) other.disabled = v !== "value"; };
  if (field === "phone") {
    opts.push(...phoneOptions(c, e, pick));
  } else {
    // one value, typed or corrected in place; where it first came from is not asked any more
    e.source = "value";
    let other;
    if (field === "gender") {
      other = el("select", { id: "fe-other", "aria-label": tr(FIELD_LABEL[field]), onchange: (ev) => { e.value = ev.target.value; } }, [
        el("option", { value: "", text: "—" }), el("option", { value: "F", text: tr("Female") }), el("option", { value: "M", text: tr("Male") })]);
      other.value = e.value || "";
    } else if (field === "dob") {
      // Typed as dd.mm.yyyy whatever the browser's language: a native date box
      // shows mm/dd/yyyy on an English browser, and opens a year-by-year wheel.
      other = el("input", { id: "fe-other", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "10",
        placeholder: tr("dd.mm.yyyy"), "aria-label": tr("Date of birth, dd.mm.yyyy"),
        value: e.text != null ? e.text : isoToDmy(e.value),
        oninput: (ev) => { const t = maskDmy(ev.target.value); if (t !== ev.target.value) ev.target.value = t;
          e.text = t; e.value = dmyToIso(t) || ""; } });
    } else {
      other = el("input", { id: "fe-other", type: "text", maxlength: "120", value: e.value || "", "aria-label": tr(FIELD_LABEL[field]),
        oninput: (ev) => { e.value = ev.target.value; } });
    }
    opts.push(el("div", { class: "opt other" }, [other]));
  }
  const bases = [
    radio("fe-basis", "client", e.basis === "client", tr("The client confirmed it"), (v) => { e.basis = v; }),
    radio("fe-basis", "delardi", e.basis === "delardi", tr("From our own records"), (v) => { e.basis = v; }),
  ];
  const submit = (ev) => {
    ev.preventDefault();
    if (field === "dob" && e.source === "value" && !blank(e.text) && !e.value) { formFail(tr("Enter the date as dd.mm.yyyy, for example 14.03.1988."), "fe-other"); return; }
    if (field === "name" && !/\p{L}[^]*\p{L}/u.test(String(e.value || ""))) { formFail(tr(ADD_NAME), "fe-other"); return; }      // the rule and the words of Add client (addclient.js)
    if (!e.source || (e.source === "value" && blank(e.value))) { formFail(tr(field === "phone" ? "Choose a value." : "Enter a value."), field === "phone" ? "fe-src" : "fe-other"); return; }
    if (field === "phone" && phoneTypedError(e)) { formFail(phoneTypedError(e), "fe-other"); return; }
    if (!e.basis) { formFail(tr("Say how you know."), "fe-basis"); return; }
    act("resolve_field", { field, source: e.source, value: e.source === "value" ? e.value : null, basis: e.basis }, tr("Saved."));
  };
  return el("form", { class: "editor", onsubmit: submit }, [
    el("fieldset", {}, [el("legend", { text: tr(field === "phone" ? "Which number is the main one?" : FIELD_LABEL[field]) }), ...opts]),
    el("fieldset", {}, [el("legend", { text: tr("How do you know?") }), ...bases]),
    formError(),
    formButtons(tr("Save")),
  ]);
}
function metaLine(meta) {
  if (!meta) return null;
  return el("span", { class: "by", text: tr("{by}, {d}", { by: who(meta.by) || "—", d: fmtDate(meta.at) }) });
}
// The client's details: one value for each field, edited in place. The side-by-side comparison of Colibri and the
// questionnaire was retired on 24 Nov 2026; both sources stay in the record and its history.
function sectionCompare(data) {
  const c = data.client, meta = data.field_meta || {};
  const rows = [];
  for (const field of ["name", "phone", "gender", "dob"]) {
    const flag = c[field + "_flag"] || "none", v = shownValue(c, field);
    rows.push(el("tr", { "data-row": field }, [
      el("th", { scope: "row", class: "f", text: tr(FIELD_LABEL[field]) }),
      el("td", { class: "v" }, [el("div", { class: field === "name" ? "item" : null, text: blank(v) ? "—" : v }),
        HUMAN_FLAGS.includes(flag) && meta[field] ? metaLine(meta[field]) : null]),
      el("td", { class: "st" }, [fieldAction(c, field, flag)])]));
    if (S.edit && S.edit.kind === "field" && S.edit.field === field && !sheetMode()) {
      rows.push(el("tr", { class: "editor-row" }, [el("td", { colspan: "3" }, [fieldForm(c, field, flag, meta[field])])]));
    }
  }
  return cardBlock("details-sec", tr("Details"), null, [el("table", { class: "tbl compare details" }, [el("tbody", {}, rows)])]);
}

/* ------------------------------------------------------------ card: a merge */
function mergeForm(c, other) {
  const e = S.edit;
  if (!e.keep) e.keep = e.keepWas = Number(other.lifetime_spend_uzs || 0) > Number(c.lifetime_spend_uzs || 0) ? "other" : "this";
  const keepId = e.keep === "this" ? c.client_id : other.client_id;
  const dropId = e.keep === "this" ? other.client_id : c.client_id;
  const reason = el("input", { type: "text", id: "merge-reason", maxlength: "300", value: e.reason || "",
    oninput: (ev) => { e.reason = ev.target.value; } });
  const pick = (v) => { e.keep = v; renderDrawer(); };
  // A merge cannot be undone from the page: the kit's confirm names what stays, what closes and where the purchases go
  // (guideline v4, section 7). Its verb button is the muted red, as for anything that cannot be taken back.
  const ask = async () => {
    if (S.busy || e.asking) return;
    e.asking = true;
    const ok = await kitConfirm({ title: tr("Merge {drop} into {keep}?", { keep: keepId, drop: dropId }),
      body: tr("{drop} will be closed and its purchases moved to {keep}. This cannot be undone here.", { keep: keepId, drop: dropId }),
      changes: [{ label: tr("Stays"), becomes: keepId }, { label: tr("Closes"), becomes: dropId }, { label: tr("Purchases move"), was: dropId, becomes: keepId }],
      ok: tr("Merge"), cancel: tr("Cancel"), danger: true, lang: LANG });
    e.asking = false;
    if (!ok || S.locked || S.edit !== e) return;
    act("merge", { keep: keepId, drop: dropId, reason: e.reason }, tr("Merged. {id} now holds both records.", { id: keepId }));
  };
  return el("form", { class: "editor merge", onsubmit: (ev) => { ev.preventDefault(); ask(); } }, [
    sheetMode() ? null : el("h4", { text: tr("Merge two records") }),
    el("fieldset", {}, [el("legend", { text: tr("Which record should stay?") }),
      radio("merge-keep", "this", e.keep === "this", tr("This one ({id})", { id: c.client_id }), pick,
        el("span", { class: "muted", text: " · " + fmtSum(c.lifetime_spend_uzs) })),
      radio("merge-keep", "other", e.keep === "other", tr("The other one ({id})", { id: other.client_id }), pick,
        el("span", { class: "muted", text: " · " + (other.display_name || "") + " · " + fmtSum(other.lifetime_spend_uzs) })),
    ]),
    el("label", { for: "merge-reason", class: "lbl", text: tr("Note (optional)") }), reason,
    el("p", { class: "hint", text: tr("The kept record takes the other's purchases and fills its blanks from it. The other record is closed and points to the kept one. This cannot be undone here: if a merge was wrong, ask the administrator.") }),
    formError(),
    formButtons(tr("Merge…")),
  ]);
}
function dupCard(d) {
  return el("div", { class: "dup-card" }, [
    el("div", {}, [el("a", { href: "#" + d.client_id, text: d.client_id }), " · ", el("b", { text: d.display_name || tr("Unnamed record") })]),
    el("div", { class: "muted", text: [fmtSum(d.lifetime_spend_uzs), d.last_purchase_at ? tr("Last {d}", { d: fmtDate(d.last_purchase_at) }) : null,
      d.client_owner ? who(d.client_owner) : null].filter(Boolean).join(" · ") }),
  ]);
}
// Merging two records is a deliberate step for a real duplicate. The queue of suggested duplicates ("same phone
// number") was retired on 24 Nov 2026.
function sectionDuplicates(data) {
  const c = data.client;
  if (!editable(c)) return null;
  const kids = [], e = S.edit;
  if (e && e.kind === "lookup") {
    if (!sheetMode()) kids.push(lookupForm(c, e));
  } else if (e && e.kind === "merge") {
    if (!sheetMode()) kids.push(el("div", { class: "dup" }, [dupCard(e.peek), mergeForm(c, e.peek)]));
  } else {
    kids.push(el("button", { class: "btn", type: "button", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "lookup", ref: "" }), text: tr("Merge with another record…") }));
  }
  return cardBlock("dups", tr("Merge"), null, kids);
}
function lookupForm(c, e) {
  const input = el("input", { type: "text", id: "lookup-ref", placeholder: "DLD-0000", value: e.ref || "", maxlength: "8",
    autocapitalize: "characters", autocomplete: "off",
    oninput: (ev) => { e.ref = ev.target.value.toUpperCase().trim(); } });
  return el("form", { class: "editor", onsubmit: async (ev) => {
    ev.preventDefault();
    const ref = e.ref, visit = S.visit;
    if (e.looking === ref) return;                   // a second Enter while it is looked up
    e.looking = ref; S.formError = null;
    let r = null, err = null;
    try {
      r = whole(await call("peek", { id: ref }), "record");
      if (r.record.client_id === c.client_id) throw Object.assign(new Error(tr("Choose two different records.")), { status: 409, raw: "Choose two different records." });
    } catch (x) { err = x; }
    // cancelled, another client open, or another reference asked for: this answer is for nobody
    if (S.locked || S.visit !== visit || S.edit !== e || e.looking !== ref) return;
    e.looking = null;
    if (e.ref !== ref) return;                       // typed on meanwhile: the next Look up asks for that one
    if (err) { formFail(err.message, refusedAt(e, err)); return; }
    if (kitUnsavedAsking()) kitConfirmCancel();      // "Leave without saving?" was asked of the reference, and it is found now
    S.edit = { kind: "merge", back: e.back, other: r.record.client_id, peek: r.record, keep: "", reason: "", looked: true };
    renderDrawer();
  } }, [
    el("label", { for: "lookup-ref", class: "lbl", text: tr("Reference of the other record") }), input,
    formError(), formButtons(tr("Look up")),
  ]);
}

/* --------------------------------------------------------- card: commercial */
function kv(label, value, extra) {
  return el("div", {}, [el("dt", { text: label }), el("dd", {}, [blank(value) ? "—" : String(value), extra || null])]);
}
function reasonText(r) {
  const s = String(r || "").replace(/^rule:\s*/, "").replace(/^manual:?\s*/, "");
  const known = { "balanced by spend": "Balanced by spend", "lapsed or dormant — shared win-back list": "Lapsed or dormant, shared win-back list",
    "continuity — this rep has served the client before": "Continuity. This rep has served the client before" };
  if (known[s.toLowerCase()]) return tr(known[s.toLowerCase()]);
  if (/^manual/.test(String(r || ""))) return tr("Manual") + (s ? ": " + s : "");
  return sentence(s);
}
function ownerEditor(c) {
  const e = S.edit;
  const reps = ((S.ref && S.ref.sales_reps) || []).filter((r) => r.active);
  const sel = el("select", { id: "owner-new", onchange: (ev) => { e.owner = ev.target.value; } },
    [el("option", { value: "", text: "—" })].concat(reps.map((r) => el("option", { value: r.label, text: who(r.label) }))));
  sel.value = e.owner || "";
  const reason = el("input", { type: "text", id: "owner-reason", maxlength: "300", value: e.reason || "",
    oninput: (ev) => { e.reason = ev.target.value; } });
  return el("form", { class: "editor", onsubmit: (ev) => { ev.preventDefault();
    if (!e.owner) { formFail(tr("Choose a current sales rep or the shared list."), "owner-new"); return; }
    act("assign_owner", { owner: e.owner, reason: e.reason }, tr("Saved.")); } }, [
    pair([el("label", { for: "owner-new", class: "lbl", text: tr("New owner") }), sel],
      [el("label", { for: "owner-reason", class: "lbl", text: tr("Why? (optional)") }), reason]),
    formError(), formButtons(tr("Save")),
  ]);
}
function sectionCommercial(c) {
  const ownerKids = [];
  if (c.record_type === "prospect") {
    ownerKids.push(el("p", { class: "muted", text: c.in_telegram && !c.in_marketing && !c.in_colibri
      ? tr("A Telegram lead: no purchase on record in Colibri.")
      : tr("A prospect: completed the questionnaire but has no purchase on record in Colibri.") }));
  }
  const owner = blank(c.client_owner) ? "—" : who(c.client_owner) + (ownerHasLeft(c.client_owner, c.owner_active) ? " (" + tr("has left") + ")" : "");
  const repActive = (label) => ((S.ref && S.ref.sales_reps) || []).some((r) => r.label === label && r.active);
  const previous = !blank(c.historic_owner) && c.historic_owner !== c.client_owner
    ? who(c.historic_owner) + (ownerHasLeft(c.historic_owner, repActive(c.historic_owner)) ? " (" + tr("has left") + ")" : "") : "";
  const how = blank(c.assigned_owner) ? "" : [
    blank(c.assignment_reason) ? tr("Assigned") : reasonText(c.assignment_reason),
    [who(c.assigned_by), c.assigned_at ? fmtDate(c.assigned_at) : ""].filter(Boolean).join(", "),
  ].filter(Boolean).join(" · ");
  const editingOwner = S.edit && S.edit.kind === "owner";
  const changeBtn = editable(c) && !editingOwner
    ? el("button", { class: "linkish inline-btn", type: "button", disabled: S.busy ? true : null,
        onclick: () => startEdit({ kind: "owner", owner: "", reason: "" }), text: tr("Change owner") }) : null;
  const purchases = c.record_type === "prospect" ? [] : [
    el("div", {}, [el("dt", { text: tr("Lifetime spend") }), el("dd", { text: fmtSum(c.lifetime_spend_uzs) })]),
    kv(tr("Purchase occasions"), c.purchase_occasions),
    kv(tr("Items bought"), c.items_bought),
    kv(tr("First purchase"), fmtDate(c.first_purchase_at)),
    kv(tr("Last purchase"), fmtDate(c.last_purchase_at)),
    kv(tr("ABC class"), c.abc_class),
    kv(tr("Segment"), trv(c.rfm_segment)),
    kv(tr("Lifecycle"), trv(c.lifecycle_status)),
  ];
  return el("section", { class: "part" }, [
    el("h4", { class: "ov-sub", text: tr(c.record_type === "prospect" ? "Purchases" : "Commercial") }),
    ...ownerKids,
    el("dl", { class: "kv" }, [
      ...purchases,
      kv(tr("Owner"), owner, changeBtn),
      how ? kv(tr("How assigned"), how) : null,
      previous ? kv(tr("Previous owner"), previous) : null,
      c.record_type === "prospect" ? null : kv(tr("Sales people seen"), c.advisors_seen),
      kv(tr("Related party"), c.related_party ? tr("Yes, kept out of retail figures") : tr("No")),
    ]),
    editingOwner && !sheetMode() ? ownerEditor(c) : null,
  ]);
}

/* ------------------------------------------------------------ card: contact */
function sectionContact(c) {
  const e = S.edit && S.edit.kind === "contact" ? S.edit : null;
  const kids = [el("h4", { class: "ov-sub" }, [tr("Contact"),
    editable(c) && !e ? el("button", { class: "linkish aside-btn", type: "button", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "contact", ...contactValues(c) }), text: tr("Edit") }) : null])];
  if (!e || sheetMode()) {
    kids.push(el("dl", { class: "kv" }, [
      kv(tr("Do not contact"), c.do_not_contact ? tr("Yes") : tr("No")),
      kv(tr("Contact note"), c.contact_note),
      kv(tr("Referred by"), c.referred_by),
    ]));
    return el("section", { class: "part contact-sec" }, kids);
  }
  kids.push(contactForm(c, e));
  return el("section", { class: "part contact-sec" }, kids);
}
function contactForm(c, e) {
  return el("form", { class: "editor", onsubmit: (ev) => { ev.preventDefault();
    act("set_contact", { do_not_contact: e.dnc, contact_note: e.note, referred_by: e.ref }, tr("Saved.")); } }, [
    el("label", { class: "opt check" }, [
      el("input", { type: "checkbox", id: "dnc", checked: e.dnc ? true : null, onchange: (ev) => { e.dnc = ev.target.checked; } }),
      el("span", { text: tr("The client has asked not to be contacted") })]),
    pair([el("label", { for: "contact-note", class: "lbl", text: tr("Contact note") }),
      el("input", { type: "text", id: "contact-note", maxlength: "300", value: e.note, placeholder: tr("E.g. calls only after 18:00, prefers Telegram"),
        oninput: (ev) => { e.note = ev.target.value; } })],
    [el("label", { for: "referred-by", class: "lbl", text: tr("Referred by") }),
      el("input", { type: "text", id: "referred-by", maxlength: "120", value: e.ref, placeholder: tr("A client reference or a name"),
        oninput: (ev) => { e.ref = ev.target.value; } })], "long-first"),
    formError(), formButtons(tr("Save")),
  ]);
}

/* ------------------------------------------------------ card: questionnaire */
// Questionnaire columns and the value-mapping field each one is translated by.
const MAPPED = {
  channel_raw: "contact_channel", purchase_for_raw: "purchase_for",
  awareness_source_raw: "awareness_source", online_interest_raw: "online_interest",
  brand_preference_raw: "brand_preference",
};
function sectionQuestionnaire(c) {
  if (c.added_by_hand) {
    return el("section", { class: "part" }, [
      el("h4", { class: "ov-sub", text: tr("Added to the file by hand") }),
      el("dl", { class: "kv" }, [
        kv(tr("How we met"), blank(c.how_met) ? "" : tr(c.how_met)),
        kv(tr("Added"), c.assigned_by ? tr("Added by {by}, {d}", { by: who(c.assigned_by), d: fmtDate(c.created_at) })
          : tr("Added by the team, {d}", { d: fmtDate(c.created_at) })),
      ]),
      el("p", { class: "note", text: tr("Not in the questionnaire. This record was added by the team at the counter.") }),
    ]);
  }
  if (!c.in_marketing) {
    return el("section", { class: "part" }, [
      el("h4", { class: "ov-sub", text: tr("Questionnaire") }),
      el("p", { class: "muted", text: tr(c.in_colibri ? "Not in the questionnaire. Everything above comes from Colibri alone." : "Not in the questionnaire.") }),
    ]);
  }
  const mappedKV = (label, col) => {
    const raw = c[col];
    if (blank(raw)) return kv(label, "");
    const m = mappedValue(MAPPED[col], raw);
    return kv(label, raw, m ? el("span", { class: "mapped", text: "→ " + m.db_value }) : null);
  };
  const channel = mappedValue("contact_channel", c.channel_raw);
  const consent = channel && !blank(channel.extra) ? tr(channel.extra) : (blank(c.channel_raw) ? "" : tr("Not stated"));
  return el("section", { class: "part" }, [
    el("h4", { class: "ov-sub" }, [tr("Questionnaire"), el("span", { class: "aside", text: tr("submitted {d}", { d: fmtDateTime(c.form_submitted_at) }) })]),
    el("dl", { class: "kv" }, [
      kv(tr("Patronymic"), c.patronymic),
      kv(tr("Email or handle"), c.email),
      mappedKV(tr("Preferred channel"), "channel_raw"),
      kv(tr("Marketing consent"), consent),
      mappedKV(tr("Buying for"), "purchase_for_raw"),
      mappedKV(tr("How they heard of us"), "awareness_source_raw"),
      mappedKV(tr("Would buy online"), "online_interest_raw"),
      mappedKV(tr("Brand preference"), "brand_preference_raw"),
      kv(tr("Duplicate form"), c.form_duplicate ? tr("Yes, submitted more than once") : tr("No")),
    ]),
  ]);
}

/* --------------------------------------------------- card: notes and events */
function eventText(e) {
  const tg = tgEventText(e) || personalEventText(e);
  if (tg) return tg;
  const f = e.field && FIELD_LABEL[e.field] ? tr(FIELD_LABEL[e.field]) : e.field;
  switch (e.action) {
    case "field_resolved": {
      const [basis, source] = String(e.note || "").split(":");
      const how = [basis === "client" ? tr("the client confirmed it") : basis === "delardi" ? tr("from our own records") : "",
        source === "colibri" ? tr("from Colibri") : source === "marketing" ? tr("from the questionnaire") : source === "telegram" ? tr("from Telegram")
          : source === "value" ? tr("typed in") : ""]
        .filter(Boolean).join(", ");
      const val = e.field === "gender" ? fmtGender(e.new_value) : e.field === "dob" ? fmtDate(e.new_value)
        : e.field === "phone" ? (phoneParts(e.new_value) ? fmtPhone(e.new_value) : "") : e.new_value;
      return [el("b", { text: tr("{field} confirmed", { field: f }) + (val ? ": " : ". ") }), val ? "“" + val + "”. " : "", how ? sentence(how) + "." : ""];
    }
    case "field_reset": return [el("b", { text: tr("{field} handed back to the automatic comparison", { field: f }) + "." })];
    case "single_source_accepted":
      return [el("b", { text: tr("Accepted as held by one source") + ": " }),
        String(e.new_value || "").split(",").filter(Boolean).map((x) => tr(FIELD_LABEL[x] || x)).join(", ") + "."];
    case "state_changed": {
      const m = { confirmed: "Marked as checked.", parked: "Set aside.", deleted: "Deleted.",
        open: e.old_value === "deleted" ? "Restored." : "Reopened." };
      return [el("b", { text: tr(m[e.new_value] || e.new_value) + (e.note ? " " : "") }), e.note || ""];
    }
    case "owner_assigned":
      return [el("b", { text: tr("Owner assigned") + ". " }),
        (e.old_value || e.new_value) ? el("span", { class: "move", text: (who(e.old_value) || "—") + " → " + (who(e.new_value) || "—") + ". " }) : null,
        e.note || ""];
    case "do_not_contact_set":
      return [el("b", { text: tr(e.new_value === "true" ? "Do not contact: on" : "Do not contact: off") + (e.note ? ". " : ".") }), e.note || ""];
    case "contact_note_set": return [el("b", { text: tr("Contact note changed") + (e.new_value ? ": " : ".") }), e.new_value || ""];
    case "referred_by_set": return [el("b", { text: tr("Referred by changed") + (e.new_value ? ": " : ".") }), e.new_value || ""];
    case "note": return [el("b", { text: tr("Note") + ". " }), e.note || ""];
    case "created_by_hand":
      return [el("b", { text: tr("Added to the file by hand") + ". " }),
        e.note ? tr("How we met") + ": " + tr(e.note) + "." : ""];
    case "duplicate_cleared": return [el("b", { text: tr("Not the same person as {id}", { id: e.new_value }) + "." })];
    case "merged_into": return [el("b", { text: tr("Merged into {id}", { id: e.new_value }) + ". " }), e.note && !/^Same person as/.test(e.note) ? e.note : ""];
    case "merged_from": return [el("b", { text: tr("Merged {id} into this record", { id: e.new_value }) + ". " }), e.note || ""];
    case "duplicate_suspect": return [el("b", { text: tr("Possible duplicate") + ". " }), e.note || ""];
    case "name_carries_note": return [el("b", { text: tr("Name field carries a note") + ". " }), e.note || ""];
    case "related_party_set": return [el("b", { text: tr("Marked as related party") + ". " }), e.note || ""];
    case "class_changed": {
      const k = e.field === "abc_class" ? "ABC class {a} → {b}" : e.field === "lifecycle_status" ? "Lifecycle {a} → {b}" : "Segment {a} → {b}";
      return [el("b", { text: tr(k, { a: trv(e.old_value), b: trv(e.new_value) }) + ". " }),
        /^Retail re-cut/.test(e.note || "") ? tr("Retail re-cut: ABC is now calculated without the related parties.") : ""];
    }
    // Phase 4: the monthly Colibri refresh.
    case "created_by_import": return [el("b", { text: tr("Created by the Colibri refresh") + ". " }), refreshPeriod(e.note)];
    case "purchases_imported":
      return [el("b", { text: tr("Purchase lines added by the Colibri refresh: {n}", { n: e.new_value || "—" }) + ". " }), refreshPeriod(e.note)];
    case "became_client": return [el("b", { text: tr("First purchase in Colibri: now a client") + ". " }), refreshPeriod(e.note)];
    case "colibri_changed": {
      if (e.field === "phone") return [el("b", { text: tr("Phone number changed in Colibri") + ". " }),
        phoneParts(e.old_value) || phoneParts(e.new_value) ? el("span", { class: "move", text: (fmtPhone(e.old_value) || "—") + " → " + (fmtPhone(e.new_value) || "—") + ". " }) : null,
        refreshPeriod(e.note)];
      const v = (x) => e.field === "gender" ? fmtGender(x) : e.field === "dob" ? fmtDate(x) : (blank(x) ? "—" : x);
      return [el("b", { text: tr("{field} changed in Colibri", { field: e.field === "patronymic" ? tr("Patronymic") : f }) + ": " }),
        el("span", { class: "move", text: v(e.old_value) + " → " + v(e.new_value) + ". " }), refreshPeriod(e.note)];
    }
    case "import_undone": return [el("b", { text: tr("A Colibri refresh was undone; this record is back as it was") + "." })];
    default: return [el("b", { text: e.action + ". " }), e.note || ""];
  }
}
// "Colibri refresh, 01.01.2026–02.09.2026." → the period, in the page's language.
function refreshPeriod(note) {
  const m = /(\d\d)\.(\d\d)\.(\d{4})–(\d\d)\.(\d\d)\.(\d{4})/.exec(String(note || ""));
  if (!m) return "";
  return tr("Exports for {a} – {b}.", { a: fmtDate(m[3] + "-" + m[2] + "-" + m[1]), b: fmtDate(m[6] + "-" + m[5] + "-" + m[4]) });
}
function sectionEvents(data) {
  const c = data.client, e = S.edit && S.edit.kind === "note" ? S.edit : null;
  const ev = (data.events || []).filter((x) => x.client_id);
  const by = (x) => (x.actor === "system" ? tr(x.action === "class_changed" ? "automatic recalculation" : TG_SYSTEM_ACTIONS.includes(x.action) ? "from the Telegram chats" : "flagged at load") : who(x.actor));
  return cardBlock("history", tr("Notes and history"), null, [
    e && !sheetMode() && (canNoteOn(c) || e.merged) ? noteForm(e) : null,
    ev.length ? el("ul", { class: "events" }, ev.map((x) => el("li", {}, [
      el("div", { class: "when" }, [el("span", { text: fmtDateTime(x.at) }), el("span", { text: by(x) })]), el("div", { class: "what" }, eventText(x).filter(Boolean))])))
      : e ? null : el("p", { class: "muted", text: tr("No notes yet.") }),
  ]);
}
// e.merged: the record was merged into this one while the form was open (takeFresh, app.js). Nothing can be saved here any
// more; what was typed stays, to be taken along.
function noteForm(e) {
  return el("form", { class: "editor", onsubmit: (x) => { x.preventDefault(); act("add_note", { note: e.note }, tr("Saved.")); } }, [
    el("label", { for: "note-text", class: "lbl", text: tr("Add a note") }),
    el("textarea", { id: "note-text", rows: "4", maxlength: "1000", placeholder: tr("E.g. called, will visit on Saturday"), value: e.note || "",
      oninput: (x) => { e.note = x.target.value; } }, []),
    formError(),
    e.merged ? el("div", { class: "form-under", role: "status" }, [el("p", {}, [tr(MERGED_NOTE, { id: e.merged }) + " ", el("a", { class: "form-way", href: "#" + e.merged, text: tr("Open {id}", { id: e.merged }) })])]) : null,
    formButtons(tr("Add note"), !!e.merged),
  ]);
}

/* --------------------------------------------------------- drawing the page */
// The client could not be read again (S.cardOld, app.js): what stands here is from before. While there is no line the band
// says it, and this is hidden (list.css).
function cardOldLine() {
  if (!S.cardOld) return null;
  return el("div", { class: "figures-old card-old" }, [el("span", { role: "status", text: tr("This page could not be read again. It may be out of date.") }), " ",
    el("button", { type: "button", class: "btn sm", onclick: (e) => { const b = e.currentTarget; if (b.getAttribute("aria-disabled")) return; b.setAttribute("aria-disabled", "true"); b.textContent = tr("Loading…"); refreshCard(); }, text: tr("Try again") })]);
}
function renderDrawer() {
  const d = $("#drawer");
  if (!S.cardId) return;
  if (!S.cardTab || (S.card && !cardTabsOf(S.card).some((x) => x[0] === S.cardTab))) S.cardTab = S.cardTab ? "overview" : defaultCardTab();
  // the page scrolls with the window: a redraw of the same tab keeps the place
  const keepScroll = d.dataset.tab === S.cardTab && d.dataset.id === S.cardId ? window.scrollY : null;
  // the same page and form drawn again: the cursor stays, and a phone's panel stays scrolled
  const same = S.edit === S.drawn && d.dataset.id === S.cardId, caret = same ? caretNow(document.activeElement, "#drawer") : null;
  // the focus on a button (a form closed, then the client read again behind it): it stays on that button too
  const on = document.activeElement, held = same && !caret && !on.id && d.contains(on) && on.closest("button, a") ? standIn(on) : null;
  const panel = same && d.querySelector(".sheet-body"), down = panel ? panel.scrollTop : 0;
  const shut = S.drawn && !S.edit && d.dataset.id === S.cardId ? S.drawn : null, wrap = sheetWrap(!!(S.card && sheetMode()));
  S.drawn = S.edit;
  d.style.minHeight = d.offsetHeight + "px";        // no jump while it is redrawn
  for (const n of [...d.childNodes]) if (n !== wrap) n.remove();      // a phone's panel stays where it is, open (sheet.js)
  const back = el("button", { class: "btn quiet card-back", type: "button", id: "card-back", onclick: cardBack },
    [el("span", { "aria-hidden": "true", text: "←" }), kitBackHere() ? kitBackLabel(LANG) : tr("Back")]);
  const data = S.card, c = data && data.client, state = data ? headState(data) : null;
  const head = el("div", { class: "drawer-head" }, [
    el("div", { class: "head-bar" + (kitBackHere() ? " xt" : "") }, [back, el("div", { class: "eyebrow", text: eyebrowText(c) })]),
    el("div", { class: "head-id" }, [
      el("h2", { id: "drawer-title", tabindex: "-1", text: c ? bestName(c) : (S.cardError ? tr("Could not open this record") : tr("Loading…")) }),
      state ? el("div", { class: "chips" }, [state]) : null]),
    data ? headFigures(data) : null,
    data ? headActions(data) : null,
  ]);
  const body = el("div", { class: "drawer-body" + (S.busy ? " busy" : ""), id: "card-panel", role: data ? "tabpanel" : null });
  let foot = null;
  if (S.cardError) body.append(frame(null, null, [stateBox("error", S.cardError, { label: tr("Try again"), run: () => openCard(S.cardId, "replace") })]));
  else if (!data) body.append(frame(null, null, [stateBox("loading", tr("Loading the record…"))]));
  else {
    const t = S.cardTab, band = dncBand(c);
    body.append(...[cardOldLine(), band].filter(Boolean));      // on every tab, whatever else the record is
    if (t === "overview") body.append(...sectionOverview(data));        // overview.js
    else if (t === "purchases") body.append(...sectionPurchasesFloor(data), ...[sectionMissed(data)].filter(Boolean));
    else if (t === "reservations") body.append(...sectionReservations(data));      // reservations.js
    else if (t === "cleanup") {
      // what the record is comes first when that is the news (closed, set aside), else after the details
      const rec = sectionReview(data), news = c.record_state === "parked" || recordClosed(c), side = [news ? null : rec, sectionDuplicates(data)].filter(Boolean);
      body.append(...[news ? rec : null, sectionTgSuggest(data),
        el("div", { class: "det" + (side.length ? "" : " one") }, [sectionCompare(data), side.length ? el("div", {}, side) : null])].filter(Boolean));
    } else body.append(sectionEvents(data));
    foot = cardFoot(data);
  }
  const parts = [head, data ? cardTabs(data) : null, body, foot].filter(Boolean);
  if (wrap) wrap.before(...parts); else d.append(...parts);
  if (wrap) fillSheet(wrap, data);                  // a phone's forms open as a panel from the bottom
  d.dataset.tab = S.cardTab; d.dataset.id = S.cardId;
  d.classList.add("open"); d.setAttribute("aria-hidden", "false");
  d.setAttribute("aria-busy", S.busy ? "true" : "false");
  syncCardPage();
  d.style.minHeight = "";
  if (keepScroll !== null) window.scrollTo(0, keepScroll);
  // while it is being saved the form takes no typing; its own buttons say so
  const form = S.edit && S.edit.saving && d.querySelector("form.editor");
  if (form) for (const n of form.children) if (!n.classList.contains("form-actions")) n.inert = true;
  const sheet = d.querySelector(".sheet");
  if (sheet && down) sheet.querySelector(".sheet-body").scrollTop = down;
  if (caret) putCaret(caret);
  formLineOff(); toastPlace();
  placeError(d);
  if (sheet) { if (!sheet.contains(document.activeElement)) { const f = sheet.querySelector("input:not([type=radio]):not([disabled]), textarea, select, input[type=radio]") || sheet.querySelector(".close"); if (f) f.focus(); } }
  else if (!d.contains(document.activeElement) && !(document.activeElement && document.activeElement.closest && document.activeElement.closest(".kit-head, #kit-menu"))) {
    // a form just closed: the button that opened it; a page just opened, or no such button any more: the title
    const h = (shut && shut.back && shut.back()) || (held && held()) || $("#drawer-title");
    if (h) h.focus({ preventScroll: true });
  }
}
