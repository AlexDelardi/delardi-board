/* ===========================================================================
   Floor and tablet, part two (Phase 5, steps 4–6)
   - Step 4, clean-up on a phone: every form on the card opens as a panel
     from the bottom with Save and Cancel pinned; merge, delete and "merge with
     another record" take the whole screen. (Walking the list from the card
     and "Mark checked" were retired on 12 Dec 2026.)
   - Step 5, Insights and Data on a phone: tables of four columns or more
     become one small card per row (label beside value); nothing scrolls
     sideways; the refresh review keeps Apply and Discard in reach.
   - Step 6, on the home screen: an app icon and full-screen launch (the
     manifest lives next to the page), an idle lock on phones and iPads, and a
     plain "no connection" notice instead of old data. Nothing is kept on the
     device for offline use.
   ========================================================================= */
Object.assign(RU, {
  "{field} — {action}": "{field} — {action}",
  "decide": "решить",
  "confirm": "подтвердить",
  "add": "добавить",
  "change": "изменить",
  "Set {id} aside": "Отложить {id}",
  "Delete {id}?": "Удалить {id}?",
  "Merge with another record": "Объединить с другой записью",
  "Merge…": "Объединить…",
  "Back": "Назад",
  "{drop} will be closed and its purchases moved to {keep}. This cannot be undone here.":
    "{drop} будет закрыта, а её покупки перейдут в {keep}. Здесь это отменить нельзя.",
  // step 5
  "Decide the names above first.": "Сначала решите по именам выше.",
  // step 6
  "No connection — what you see may be out of date.": "Нет связи — данные могут быть устаревшими.",
  "No connection. Check the Wi-Fi or mobile data and try again.": "Нет связи. Проверьте Wi-Fi или мобильный интернет и попробуйте ещё раз.",
  "Connection is back.": "Связь восстановлена.",
  "Locked after {n} minutes without use.": "Заблокировано: {n} минут без действий.",
});

/* ===================================================== step 4: the clean-up */
// Forms that open as a bottom panel on a phone, and those that take the screen.
const SHEET_KINDS = ["field", "park", "delete", "merge", "lookup", "owner", "contact", "note"];
const FULL_KINDS = ["delete", "merge", "lookup"];
function sheetMode() { return !!(S.edit && SHEET_KINDS.includes(S.edit.kind) && isPhone()); }

function sheetTitle(c) {
  const e = S.edit;
  if (e.kind === "field") {
    const flag = c[e.field + "_flag"] || "none";
    const action = flag === "conflict" ? "decide" : flag === "gap" ? "confirm" : flag === "none" ? "add" : "change";
    return tr("{field} — {action}", { field: tr(FIELD_LABEL[e.field]), action: tr(action) });
  }
  if (e.kind === "park") return tr("Set {id} aside", { id: c.client_id });
  if (e.kind === "delete") return tr("Delete {id}?", { id: c.client_id });
  if (e.kind === "merge") return tr("Merge two records");
  if (e.kind === "lookup") return tr("Merge with another record");
  if (e.kind === "owner") return tr("Change owner");
  if (e.kind === "contact") return tr("Contact");
  if (PERSONAL_KINDS.includes(e.kind)) return personalSheetTitle();
  return tr("Add a note");
}
// The record the panel is about, in one line, for the full-screen steps.
function sheetContext(c) {
  return el("p", { class: "sheet-ctx" }, [el("b", { text: bestName(c) }), " · " + c.client_id + " · " + fmtUZS(c.lifetime_spend_uzs)]);
}
function renderSheet(data) {
  const c = data.client, e = S.edit;
  const full = FULL_KINDS.includes(e.kind);
  let body;
  if (e.kind === "field") body = [fieldForm(c, e.field, c[e.field + "_flag"] || "none", (data.field_meta || {})[e.field])];
  else if (e.kind === "park" || e.kind === "delete") body = [sheetContext(c), stateForm(c)];
  else if (e.kind === "merge") body = [sheetContext(c), el("div", { class: "dup" }, [dupCard(e.peek), mergeForm(c, e.peek)])];
  else if (e.kind === "lookup") body = [sheetContext(c), lookupForm(c, e)];
  else if (e.kind === "owner") body = [ownerEditor(c)];
  else if (e.kind === "contact") body = [contactForm(c, e)];
  else if (PERSONAL_KINDS.includes(e.kind)) body = personalSheetBody(data);
  else body = [noteForm(e)];
  return [
    el("div", { class: "sheet-scrim", onclick: () => { if (!S.busy) closeEditAsk(); } }),
    el("section", { class: "sheet" + (full ? " full" : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": "sheet-title",
      "data-kind": e.kind }, [
      el("div", { class: "sheet-head" }, [
        el("h3", { id: "sheet-title", text: sheetTitle(c) }),
        el("button", { class: "btn subtle close", type: "button", "aria-label": tr("Close"), disabled: S.busy ? true : null,
          onclick: closeEditAsk, text: "×" }),
      ]),
      el("div", { class: "sheet-body" }, body),
    ]),
  ];
}

function eyebrowText(c) {
  return S.cardId + (c ? " · " + (c.record_type === "prospect" ? tr("Prospect") : tr("Client")) : "");
}
function cardFoot(data) {
  const c = data.client;
  if (S.edit) return null;                          // one action at a time: an open form hides the foot
  const canNote = editable(c) || (canEdit() && c.record_state !== "merged");
  if (!canNote) return null;
  return el("div", { class: "drawer-foot" }, [
    editable(c) ? el("button", { class: "btn log-contact", type: "button", disabled: S.busy ? true : null, onclick: logContactFromFoot }, [
      el("span", { "aria-hidden": "true", text: "+" }), tr("Log contact")]) : null,
    el("button", { class: "btn primary add-note", type: "button", disabled: S.busy ? true : null, onclick: addNoteFromFoot }, [
      el("span", { "aria-hidden": "true", text: "+" }), tr("Add note")]),
  ]);
}

// iPhone keyboards cover a fixed panel rather than resizing the page, so the
// panel is lifted by the keyboard's height. (Android resizes the page itself:
// see interactive-widget in the viewport tag.)
(function keyboardLift() {
  const vv = window.visualViewport;
  if (!vv) return;
  const set = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty("--kb", kb + "px");
  };
  vv.addEventListener("resize", set); vv.addEventListener("scroll", set);
})();

/* ========================================= step 5: Insights and Data, phone */
// A table of four columns or more becomes, on a phone, one small card per row:
// the row's name on top, each figure labelled underneath. The page builds the
// same table for every screen; this only adds the labels and the roles (a
// table laid out as blocks loses its table semantics otherwise). Two- and
// three-column tables stay tables: they fit.
function stackTables(root) {
  if (!root) return;
  root.querySelectorAll(".tbl-scroll > table").forEach((t) => {
    // The heat grid is a matrix, and the priority lists have their own phone layout.
    if (t.classList.contains("heatgrid") || t.classList.contains("plays") || t.classList.contains("stack")) return;
    const head = t.tHead && t.tHead.rows[0];
    if (!head || head.cells.length < 4) return;
    const labels = [...head.cells].map((c) => c.textContent.trim());
    // The row's name: the client in the birthday list, the first column elsewhere.
    const titleCol = t.classList.contains("bdays") ? 1 : 0;
    t.classList.add("stack");
    t.parentElement.classList.add("stacked");
    t.setAttribute("role", "table");
    t.querySelectorAll("thead, tbody, tfoot").forEach((g) => g.setAttribute("role", "rowgroup"));
    [...t.rows].forEach((r) => {
      r.setAttribute("role", "row");
      const inHead = r.parentElement.tagName === "THEAD";
      [...r.cells].forEach((c, i) => {
        if (inHead) { c.setAttribute("role", "columnheader"); return; }
        c.setAttribute("role", c.tagName === "TH" ? "rowheader" : "cell");
        if (i === titleCol) c.classList.add("st-title");
        else c.dataset.label = labels[i] || "";
      });
    });
  });
}

/* =========================================== step 6: home screen, idle lock */
// Idle lock on phones and iPads (Alex, 22 Sept: 15 minutes, passcode again;
// the session itself stays at 8 hours). Time in the background counts as
// idle: a phone put down on the counter locks. The moment of last use is kept
// on the device so that an app closed and reopened later asks again too; it
// is a time, nothing about any client. The desktop is unchanged.
const IDLE_MIN = 15;
const IDLE_KEY = "crm_last_active";
const idleApplies = () => isTouch();
let lastActive = Date.now(), lastSaved = 0;
function markActive() {
  lastActive = Date.now();
  if (!S.locked && lastActive - lastSaved > 20000) { lastSaved = lastActive; pref(IDLE_KEY, String(lastActive)); }
}
function activeNow() { lastActive = lastSaved = Date.now(); pref(IDLE_KEY, String(lastActive)); }
["pointerdown", "keydown", "touchstart", "wheel", "input"].forEach((ev) =>
  window.addEventListener(ev, markActive, { passive: true, capture: true }));
function idleLock() {
  pref(IDLE_KEY, null);
  lockDown(tr("Locked after {n} minutes without use.", { n: IDLE_MIN }));
}
function idleCheck() {
  if (S.locked || !S.session || !idleApplies()) return;
  if (Date.now() - lastActive >= IDLE_MIN * 60000) idleLock();
}
setInterval(idleCheck, 30000);
// Called by boot before a stored session is used.
function idleExpiredOnOpen() {
  if (!idleApplies()) return false;
  const t = Number(pref(IDLE_KEY) || 0);
  return !!t && Date.now() - t >= IDLE_MIN * 60000;
}

// Back from the background: lock if it was long enough; otherwise, after five
// minutes away, refresh quietly so what is on screen is current.
let hiddenAt = null;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { hiddenAt = Date.now(); if (!S.locked) pref(IDLE_KEY, String(lastActive)); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0;
  hiddenAt = null;
  idleCheck();
  if (!S.locked && away >= 5 * 60000) quietRefresh();
});
window.addEventListener("pageshow", (e) => { if (e.persisted) idleCheck(); });

// Everything the screen shows, fetched again; the open card too unless a form
// is open on it.
async function quietRefresh() {
  if (S.locked || !S.session) return;
  refreshBehind();
  if (S.cardId && !S.edit && !S.busy) {
    const id = S.cardId;
    try { const data = await call("client", { id }); if (S.cardId === id && !S.edit) { S.card = data; renderDrawer(); } } catch (e) { /* the banner says why */ }
  }
}

// No connection: the page says so, rather than passing old figures off as
// current. Nothing is cached for offline use; when the connection is back the
// screen reloads what it shows.
Object.assign(S, { offline: false });
function renderNet() {
  let n = $("#net");
  if (!n) { n = el("div", { id: "net", class: "net-banner", role: "status", "aria-live": "polite" }); document.body.prepend(n); }
  n.textContent = S.offline ? tr("No connection — what you see may be out of date.") : "";
  document.body.classList.toggle("offline", S.offline);
}
function netDown() { if (!S.offline) { S.offline = true; renderNet(); } }
function netUp() {
  if (!S.offline) return;
  S.offline = false; renderNet();
  toast(tr("Connection is back."));
  if (S.locked && S.session) { if (!S.booting) resumeSession(); return; }
  quietRefresh();
}
window.addEventListener("offline", netDown);
window.addEventListener("online", netUp);
// A session kept on the device while the connection was down at start.
async function resumeSession() {
  try { await loadAll(); S.locked = false; activeNow(); renderAll(); openFromHash(); }
  catch (e) { if (e.status) { S.session = null; store(SESSION_KEY, ""); renderAll(); } }
}
if (navigator.onLine === false) S.offline = true;

// Registered with the page for the home screen: the manifest and icons live in
// app/ next to this file (see README). No service worker: nothing is stored
// for offline use.
