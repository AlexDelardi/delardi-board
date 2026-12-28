/* ===========================================================================
   Part 4 — the floor (24 Oct 2026)
   * Client view: one tap turns the screen to the client. On the design page the
     brand, the reference, stock counts, TBC and the marks, why a piece is held,
     the advisor's notes, "who bought it", the owner's block and "report an error"
     go; photos, prices (unless the eye hides them), specifications and the story stay.
   * Report an error: from any model page, a field and a sentence. It lands in
     cat_reports; the catalogue owner reviews them at #/reports.
   * The idle lock: on an iPad or a phone the page hands over to the home page's sign-in
     after 15 minutes without use, even if it was closed in between (every device after 30: ui/hub.js).
   * No connection: the page says so, keeps the session, and catches up when
     the connection is back.
   * The back button closes whatever panel is open before it leaves the page.
   ========================================================================= */
Object.assign(RU, {
  "Show to a client": "Показать клиенту",
  "Leave client view": "Выйти из режима клиента",
  "Leave": "Выйти",
  "Report an error": "Сообщить об ошибке",
  "What is wrong?": "Что не так?",
  "Which detail": "Какое поле",
  "Something else": "Другое",
  "The photo": "Фото",
  "The price": "Цена",
  "Stock or sizes": "Наличие или размеры",
  "Say what you saw, e.g. “the ring is 52, not 54” or “this is rose gold”.": "Опишите, что вы увидели, например: «размер 52, а не 54» или «это розовое золото».",
  "Send": "Отправить",
  "Sending…": "Отправляем…",
  "Thank you. The report is in.": "Спасибо. Замечание отправлено.",
  "Say what is wrong.": "Опишите, что не так.",
  "The report was not sent.": "Замечание не отправлено.",
  "Not saved yet: the earlier save has not answered. Try again in a moment.": "Ещё не сохранено: предыдущее сохранение пока без ответа. Попробуйте ещё раз чуть позже.",
  "No answer came: the report may or may not be in.": "Ответа нет: замечание, возможно, отправлено, возможно, нет.",
  "You can send it again.": "Можно отправить ещё раз.",
  "Cancel": "Отмена",
  "Error reports": "Замечания",
  "{n} open": "Открыто: {n}",
  "Open": "Открытые",
  "Fixed": "Исправлено",
  "Not an error": "Не ошибка",
  "Rejected": "Отклонённые",
  "Reopen": "Открыть снова",
  "No reports here.": "Замечаний нет.",
  "by {who}, {when}": "{who}, {when}",
  "closed by {who}": "закрыл(а): {who}",
  "Only the catalogue owner can see the reports.": "Замечания видит только владелец каталога.",
  "Locked after {n} minutes without use.": "Заблокировано после {n} минут бездействия.",
});
const IDLE_MIN = 15;
const IDLE_KEY = "cat_idle";
const CLIENT_KEY = "cat_client";

/* ---------------------------------------------------------- client view */
// Turned on from the menu on every page (app.js renderHeader) and from the row above the grid (clientViewButton). Out of
// client view only: in it the kit's bar has its own way out (onLeaveClient), and that is all that says it is on.
const clientOn = (cls) => el("button", { class: cls, type: "button", title: tr("Show to a client"), "aria-label": tr("Show to a client"), onclick: () => setClient(true) },
  [svg(ICON.person), el("span", { text: tr("Show to a client") })]);
const clientMenuButton = () => clientOn("kit-hbtn");
const clientViewButton = () => (S.client ? null : clientOn("btn client-on"));
// Client view holds the browser's Back (clientHold): it must not take the client out of the catalogue to the home page,
// another tool or the menu. Turning it on adds one step to the history, a guard, at the same address (a panel's own
// step, if one is open, becomes the guard); a Back that lands on a step from before client view puts a guard back.
// Steps taken inside client view are marked as its own, so Back still walks through them. Leaving at once takes the
// guard back off; after steps inside client view it stays as one more step at the same address, which Back passes.
function setClient(on) {
  const was = !!S.client;
  pieceUnask();
  if (on && !was) { searchNow(); S.clientQ = new Set(); }   // what staff typed is searched for, and not shown to the client
  S.client = !!on;
  store(CLIENT_KEY, S.client ? "1" : null);
  if (S.model) S.model.sisters = null;   // the versions looked at before, with or without the reasons
  if (S.client) { heldBoxes().forEach(dropReasons); S.reports = null; askDrop(); }
  if (S.client && !was) {
    hideToast();   // a staff error waiting to be closed is not for the client
    S.histDepth = 0;   // the model page's Back button must not step back past the guard
    try {
      if (S.layerPushed) { S.layerPushed = false; history.replaceState({ catClient: 1, guard: 1 }, "", addrHere()); }
      else history.pushState({ catClient: 1, guard: 1 }, "", addrHere());
    } catch (e) { /* ignore */ }
  }
  const onGuard = !S.client && was && !S.layerPushed && history.state && history.state.guard;
  closeAllLayers();
  if (S.client && parseHash().view === "reports") route(); else render();   // the owner's reports give way to the start page
  if (onGuard) { try { history.back(); } catch (e) { /* ignore */ } } else keepAddress();
  if (!S.client && was) { heldReasons(); if (S.ask.on === null) askStatus(); }
}
// Everything the page keeps that may say why a piece is held.
const heldBoxes = () => [S.list, S.recent, S.arrivals, S.model, S.cartData, S.sheetF];
// Client view left: what was read, or cleared, in it has no reasons. They are asked for again, for the designs that are held;
// until they come, and if they do not, the word is "Held".
async function heldReasons() {
  if (!heldOn()) return;
  const has = (m) => !!m && (isHeld(m) || (m.colours || []).some(isHeld) || ((m.fold && m.fold.versions) || []).some(isHeld));
  const inData = (d) => !!d && (has(d.model) || (d.variants || []).some(isHeld) || (d.linked || []).some(has));
  await askAgain(has, inData, piecesOn());   // the design on screen has its pieces again, held or not
}
// Asks again for what the page keeps: the cards `has` says yes to, and the designs (the one on screen, the selection's)
// `inData` says yes to; the page is drawn again when the answers are in.
async function askAgain(has, inData, shown) {
  if (S.locked) return;
  const sess = S.session, still = () => S.session === sess && !S.locked && !S.client;
  const rows = [S.list, S.recent, S.arrivals].flatMap((b) => (b && b.rows) || []).filter(has);
  const ids = [...new Set(rows.map((m) => m.model_id))];
  const asks = [];
  for (let i = 0; i < ids.length; i += CARD_IDS_MAX) {
    const part = ids.slice(i, i + CARD_IDS_MAX);
    asks.push(call("list", { ids: part, limit: part.length, sort: "reference" }).then((d) => {
      if (!still()) return;
      for (const f of d.rows || []) for (const m of rows) if (m.model_id === f.model_id) Object.assign(m, f);
    }));
  }
  const again = (box, id) => asks.push(call("model", { model_id: id }).then((d) => { if (still() && (!box.id || box.id === id)) box.data = d; }));   // the design page may show another version by now
  if (S.model && S.model.data && (shown || inData(S.model.data))) again(S.model, S.model.id);
  for (const [id, box] of Object.entries(S.cartData)) if (box && inData(box.data)) again(box, id);
  if (!asks.length) return;
  await Promise.allSettled(asks);
  if (still()) cartRedraw();
}
// A step of the history is client view's own when it was made in it.
// n: how many steps it is from the first; clientMark(1) is the next one.
const clientMark = (step) => (S.client && (!S.locked || startPage()) ? { catClient: 1, n: ((history.state && history.state.n) || 0) + (step || 0) } : null);
function clientHold() {
  if (!S.client || (S.locked && !startPage()) || (history.state && history.state.catClient)) return;
  try { history.pushState({ catClient: 1, guard: 1 }, "", addrHere()); } catch (e) { /* ignore */ }
}

/* ----------------------------------------------------- panels and history */
// The panels over the page (the filters, the client's sheet, an error report): one at a time, in #layer, from the right,
// on the kit's controller (ui/layer.js). It keeps the keyboard inside, shuts the page behind, closes on Escape and on a
// tap beside the panel, and gives the focus back; Lock closes a panel through it (kitMenuClose), without asking.
//   box: the panel, drawn (role, name); o = { focus?, opener (a selector: the page may be drawn again), closed() (the panel's own state goes),
//   holds?() (true while closing it would lose something typed: it is asked first, once) }
// S.panel.leave(reason) is every button that closes: it asks. S.panel.close(refocus, "page") closes at once.
function openPanel(box, o) {
  const scrim = el("div", { class: "panel-scrim" }), wrap = el("div", { class: "panel-wrap" }, [scrim, box]);
  $("#layer").replaceChildren(wrap);
  layerOpened();
  S.panel = kitLayer(wrap, {
    inside: box, scrim, focus: o.focus, opener: $(o.opener), fallback: o.opener,
    canClose: () => !o.holds || !o.holds() || kitUnsavedAsk(LANG),
    // "page": the history is already where it should be, or is taken there by whoever closes the panel
    onClose: (reason) => { S.panel = null; o.closed(); if (reason !== "page") layerClosed(); },
  });
  S.panel.holds = o.holds || (() => false);
}
const leavePanel = () => { if (S.panel) S.panel.leave("close"); };
// Opening a panel adds one step to the history, so the iPad's back gesture
// closes the panel instead of leaving the page.
function layerOpened() {
  // a sheet's foot buttons sit where the undo bar does: an Undo still on offer ends when a sheet opens
  kitUndoClear();
  if (!S.layerPushed) layerStep();
}
function layerStep() {
  S.layerAt = location.href;
  // a panel's step carries the way back to another tool's page (ui/back.js), so a page drawn again under it keeps its Back
  try { history.pushState(kitBackState({ catLayer: 1, ...clientMark() }, kitBackHere(), 1), "", addrHere()); S.layerPushed = true; } catch (e) { /* ignore */ }
}
// With an address (the filters applied) the panel's step becomes the new page's; the answer is that page, drawn.
function layerClosed(navHash) {
  if (S.layerPushed) {
    S.layerPushed = false;
    if (navHash) { try { history.replaceState(clientMark(1), "", shownHash(navHash)); } catch (e) { /* ignore */ } return route(); }
    history.back();
  } else if (navHash) go(navHash);
}
// The open panel goes at once, and with it a question it was asking. Its step in the history is the caller's.
function closeAllLayers(refocus) {
  crmClients.close();   // Find client stands over a panel
  if (!S.panel) return;
  if (kitUnsavedAsking()) kitConfirmCancel();
  if (S.panel) S.panel.close(!!refocus, "page");
}
// The pinned bar's height (on an iPad it also covers the strip at the top of the screen); what sticks below it follows.
function syncSticky() {
  const h = document.querySelector("#app > .top");
  if (h) document.documentElement.style.setProperty("--top-h", h.offsetHeight + "px");
}
window.addEventListener("resize", syncSticky);
window.addEventListener("popstate", () => {
  if (S.layerPushed) {
    S.layerPushed = false;
    // Back would lose what is typed in the panel: its step is put back and the question asked (once: a Back while it is
    // open is held the same way). A Back over more steps than the panel's has left the page: nothing to hold.
    // Find client over the panel: Back closes that, and the panel stays
    if (crmClients.isOpen() && location.href === S.layerAt) { layerStep(); crmClients.back(); return; }
    if (S.panel && S.panel.holds() && location.href === S.layerAt) { layerStep(); S.panel.leave("back"); return; }
    closeAllLayers(true); return;
  }
  clientHold();                             // else our own history.back(), or an ordinary step back
  // a step at the same address draws nothing (no hashchange): the Back button follows the step the page is now on
  // (client view left: its guard goes, and the way back to another tool's page is there again)
  // (after the hashchange of a step to another address, which draws the page itself)
  setTimeout(() => { if (!S.locked && !!document.querySelector(".mp-back.xt") !== !!xtBack()) render(); }, 0);
});

/* ------------------------------------------------------- report an error */
function reportButton() {
  if (S.client || !S.model || !S.model.data) return null;
  return el("button", { class: "btn report-btn", id: "report-btn", type: "button", onclick: openReport }, [svg(["M4 21V4h13l-2 4 2 4H4"]), tr("Report an error")]);
}
// What is typed is not lost without a question (Escape, a tap beside the panel, Close, Cancel, Back); a lock asks nothing.
const reportTyped = () => !!(S.report && S.report.message.trim());
kitUnsaved(() => reportTyped() || pieceTyped() || crmClients.typed());   // the tool has one say: a label's form too (pieces.js), and a new client's
function openReport() {
  const { model: m, variants } = S.model.data, v = colourShown(variants, parseHash().params.get("v"));
  // the design and the colour the report is about are the ones on the screen now
  const R = S.report = { field: "", message: "", sending: false, blank: false, error: null, model: m, variant: v, many: variants.length > 1 };
  R.form = el("form", { class: "panel sheet report", role: "dialog", "aria-modal": "true", novalidate: "novalidate", onsubmit: (e) => { e.preventDefault(); sendReport(R); } });
  renderReport();
  openPanel(R.form, { focus: "#rep-msg", opener: "#report-btn", closed: () => { S.report = null; }, holds: reportTyped });
}
function reportFields() {
  const keys = ["collection", "model_name", "gender"];
  for (const e of S.model.data.expected || []) if (ATTR[e.key] && ATTR[e.key].l && !keys.includes(e.key)) keys.push(e.key);
  return [["", tr("Something else")], ["price", tr("The price")], ["stock", tr("Stock or sizes")], ["photo", tr("The photo")], ...keys.map((k) => [k, tr(ATTR[k].l)])];
}
async function sendReport(R) {
  if (R.sending) return;
  if (!R.message.trim()) { R.blank = true; R.error = null; syncReport(R); $("#rep-msg").focus(); return; }
  R.sending = true; R.error = null; syncReport(R);
  let failed = null;
  try { await call("report_create", { model_id: R.model.model_id, variant_id: R.variant ? R.variant.variant_id : null, field_key: R.field || null, message: R.message.trim() }); }
  catch (e) { failed = saveFailed(e, "The report was not sent.", ["No answer came: the report may or may not be in.", "You can send it again."]); }
  R.sending = false;
  if (S.locked) return;
  const say = (text, isErr) => { if (!S.client) toast(text, isErr); };
  if (failed) {
    // the panel was left while the report was on its way: nobody is there to read its line
    if (S.report !== R) { say(failedWords(failed), true); return; }
    R.error = failed; syncReport(R); return;
  }
  if (S.ref && S.session && S.session.can_manage) S.ref.open_reports = (S.ref.open_reports || 0) + 1;
  if (S.report === R) { kitConfirmCancel(); S.panel.close(true, "sent"); }   // sent: a question about leaving it is over
  say(tr("Thank you. The report is in."));
}
// Drawn once, and again only in another language: a page drawn again behind the panel leaves the focus and the cursor alone.
function renderReport() {
  const R = S.report;
  if (!R) return;
  if (R.lang === LANG) { syncReport(R); return; }
  R.lang = LANG;
  const m = R.model, select = el("select", { id: "rep-field", onchange: (e) => { R.field = e.target.value; } },
    reportFields().map(([k, label]) => el("option", { value: k, selected: R.field === k ? "selected" : null, text: label })));
  const text = el("textarea", { id: "rep-msg", rows: "5", maxlength: "1000", "aria-describedby": "rep-err", placeholder: tr("Say what you saw, e.g. “the ring is 52, not 54” or “this is rose gold”."),
    oninput: (e) => { R.message = e.target.value; if (R.blank && R.message.trim()) { R.blank = false; syncReport(R); } } });
  text.value = R.message;
  const err = el("p", { class: "err", id: "rep-err", role: "alert" }), fail = el("div"), send = el("button", { class: "btn primary", type: "submit" });
  R.els = { select, text, err, fail, send };
  R.form.setAttribute("aria-label", tr("Report an error"));
  R.form.replaceChildren(panelHead(tr("Report an error")),
    el("div", { class: "scroll" }, [
      el("p", { class: "page-sub", text: [m.brand, (R.many ? R.variant.variant_id : m.article)].join(" · ") }),
      el("div", { class: "grp" }, [el("label", { class: "lbl", for: "rep-field", text: tr("Which detail") }), select]),
      el("div", { class: "grp" }, [el("label", { class: "lbl", for: "rep-msg", text: tr("What is wrong?") }), text, err]),
      fail,
    ]),
    el("footer", {}, [el("button", { class: "btn", type: "button", onclick: leavePanel, text: tr("Cancel") }), send]));
  R.said = undefined;                              // the panel of a report that did not go is drawn again too
  syncReport(R);
}
// The panel as things stand: a line under the field when nothing was said, the error panel when the report did not go.
// The button is not disabled while it sends (it would drop the focus): a second press does nothing.
function syncReport(R) {
  const { select, text, err, fail, send } = R.els;
  select.disabled = text.readOnly = R.sending;
  if (R.blank) text.setAttribute("aria-invalid", "true"); else text.removeAttribute("aria-invalid");
  const line = R.blank ? tr("Say what is wrong.") : "";
  if (err.textContent !== line) err.textContent = line;
  if (R.said !== R.error) { R.said = R.error; fail.replaceChildren(...(R.error ? [errorPanel(tr(R.error.title), tr(...R.error.text))] : [])); if (R.error) fail.scrollIntoView({ block: "nearest" }); }
  send.textContent = tr(R.sending ? "Sending…" : "Send");
  if (R.sending) send.setAttribute("aria-disabled", "true"); else send.removeAttribute("aria-disabled");
}
// A panel's title and its way out.
const panelHead = (title) => el("header", {}, [el("h2", { text: title }), el("button", { class: "btn", type: "button", onclick: leavePanel, text: tr("Close") })]);

/* ----------------------------------------------------- the owner's review */
async function loadReports(status) {
  if (S.client) { S.reports = null; return; }
  S.reports = { status, rows: null };
  render();
  try { const d = await call("reports_list", { status }); if (S.reports && S.reports.status === status) S.reports.rows = d.rows; }
  catch (e) { if (S.reports) S.reports.error = e; }
  render();
}
const closing = new Set();   // the reports whose answer is on its way
// One answer to a report at a time: a second tap, on its button or the neighbour, does nothing until the first is in. The
// service takes whatever comes last, without asking what the report was. So an answer is not cut at the limit (apiLimit, 20
// seconds): the buttons are free again, with the words of any request without an answer, and it stays under way six times
// as long. The next answer to that report waits for it, 15 seconds and no longer: an old one never lands on a newer one.
const CLOSE_TIMES = 6, closeSent = new Map();        // by report: { status, over (it has ended), saved, end }
let closeSaid = {};                                  // what was said last about an answer that failed: { key, text }
const waitFor = (p, ms) => Promise.race([p, new Promise((done) => setTimeout(done, ms))]);
async function answerReport(id, status, from) {
  const key = String(id), sess = S.session, gone = () => S.locked || S.session !== sess;
  if (closing.has(key)) return;
  closing.add(key); markClosing();
  const before = closeSent.get(key);
  const counted = (was) => { if (S.ref && was !== status) S.ref.open_reports = Math.max(0, (S.ref.open_reports || 0) + (status === "open" ? 1 : was === "open" ? -1 : 0)); };
  const send = () => new Promise((ok, no) => {
    const w = { status };
    const timer = setTimeout(() => { w.cut = true; no(failure([NO_ANSWER], { status: 0, slow: true })); }, apiLimit());
    const ended = (e) => {
      Object.assign(w, { over: true, saved: !e }); clearTimeout(timer);
      if (closeSent.get(key) === w) closeSent.delete(key);
      if (!w.cut) { if (e) no(e); else ok(); return; }
      if (gone() || (e && (!e.status || e.status >= 500))) return;               // still not known whether it is in
      if (closeSaid.key === key && $("#toast").textContent === closeSaid.text) hideToast();
      if (e) { staffToast(e.message, true); return; }
      counted(from);
      if (!closing.has(key)) reportsAgain();         // else the next answer, which waits for this one, does it
    };
    w.end = call("report_close", { id, status }, CLOSE_TIMES).then(() => ended(null), ended);
    closeSent.set(key, w);
  });
  let failed = null;
  try {
    if (before) {
      await waitFor(before.end, apiLimit() * 0.75);
      if (gone()) return;
      if (!before.over) throw failure(["Not saved yet: the earlier save has not answered. Try again in a moment."]);
      if (before.saved) from = before.status;
    }
    if (from !== status) { await send(); if (!gone()) counted(from); }
  } catch (e) { failed = e; } finally { closing.delete(key); }
  if (gone()) return;
  if (!failed || (before && before.saved)) reportsAgain(); else markClosing();
  if (failed) { closeSaid = { key, text: failed.message }; staffToast(failed.message, true); }
}
// The reports as they are now: on their page at once, else when it is opened. The start page shows how many are open.
function reportsAgain() {
  if (S.reports && parseHash().view === "reports") { loadReports(S.reports.status); return; }
  S.reports = null;
  if (parseHash().view === "start" && !S.client) render();
}
function markClosing() {
  for (const b of document.querySelectorAll(".rep-actions .btn")) { if (closing.has(b.closest(".rep").dataset.id)) b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled"); }
}
function renderReports() {
  const R = S.reports || { status: "open", rows: null };
  const tabs = el("div", { class: "seg", role: "group", "aria-label": tr("Error reports") }, [["open", "Open"], ["fixed", "Fixed"], ["rejected", "Rejected"]].map(([k, l]) =>
    el("a", { class: "segbtn", href: "#/reports?status=" + k, "aria-pressed": R.status === k ? "true" : "false", text: tr(l) })));
  const out = [...pageHead(tr("Error reports"), null), tabs];
  if (R.error) { out.push(errorPanel(tr("Could not load this page."), whyText(R.error), () => loadReports(R.status))); return out; }
  if (!R.rows) { out.push(el("div", { class: "skel", style: "height:160px;margin-top:16px" })); return out; }
  if (!R.rows.length) { out.push(el("div", { class: "empty" }, [el("div", { class: "serif", text: tr("No reports here.") })])); return out; }
  // one frame per report: the design, what the report is about, the words, who and when, and what the owner can do with it
  out.push(el("div", { class: "reports" }, R.rows.map((r) => {
    const m = r.model || {};
    const field = r.field_key ? (ATTR[r.field_key] && ATTR[r.field_key].l ? tr(ATTR[r.field_key].l) : { price: tr("The price"), stock: tr("Stock or sizes"), photo: tr("The photo") }[r.field_key] || r.field_key) : tr("Something else");
    const when = fmtDateTime(r.created_at);
    return el("article", { class: "frame rep", "data-id": String(r.id) }, [
      el("div", { class: "rep-h" }, [
        el("a", { href: "#/model/" + encodeURIComponent(r.model_id) + (r.variant_id ? "?v=" + encodeURIComponent(r.variant_id) : ""), class: "rep-model" },
          [el("span", { class: "nm", text: m.model_name || m.collection || r.model_id }), el("span", { class: "ref", text: [m.brand, r.variant_id || r.model_id].filter(Boolean).join(" · ") })]),
      ]),
      el("p", { class: "lbl", text: field }),
      el("p", { class: "rep-msg", text: r.message }),
      el("div", { class: "rep-f" }, [
        el("span", { class: "rep-by", text: tr("by {who}, {when}", { who: r.reported_by, when }) + (r.closed_by ? " · " + tr("closed by {who}", { who: r.closed_by }) : "") }),
        R.status === "open"
          ? el("span", { class: "rep-actions" }, [el("button", { class: "btn", type: "button", onclick: () => answerReport(r.id, "rejected", "open"), text: tr("Not an error") }),
              el("button", { class: "btn primary", type: "button", onclick: () => answerReport(r.id, "fixed", "open"), text: tr("Fixed") })])
          : el("span", { class: "rep-actions" }, [el("button", { class: "btn", type: "button", onclick: () => answerReport(r.id, "open", R.status), text: tr("Reopen") })]),
      ]),
    ]);
  })));
  return out;
}
function reportsLink() {
  const ref = S.ref;
  if (!ref || !ref.can_manage || S.client) return null;
  return el("a", { class: "chip reports-link", href: "#/reports" }, [tr("Error reports"), el("span", { class: "cnt", text: tr("{n} open", { n: ref.open_reports || 0 }) })]);
}

/* -------------------------------------------------------------- idle lock */
const idleApplies = () => window.matchMedia("(pointer: coarse)").matches;
let idleWritten = 0;
function activeNow() {
  if (S.locked || !idleApplies()) return;
  const now = Date.now();
  S.lastActive = now;
  if (now - idleWritten > 15000) { idleWritten = now; store(IDLE_KEY, String(now)); }
}
function idleExpired() {
  if (!idleApplies()) return false;
  const last = Math.max(S.lastActive || 0, Number(store(IDLE_KEY)) || 0);
  return last > 0 && Date.now() - last > IDLE_MIN * 60000;
}
function checkIdle() {
  if (S.locked || !idleApplies()) return;
  if (idleExpired()) { store(IDLE_KEY, null); lockDown(tr("Locked after {n} minutes without use.", { n: IDLE_MIN })); }
}
for (const ev of ["pointerdown", "keydown", "touchstart", "scroll"]) window.addEventListener(ev, activeNow, { passive: true });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkIdle(); });
setInterval(checkIdle, 20000);

/* ---------------------------------------------------------- no connection */
// The page could not open without a line: it opens by itself when the line is back (app.js start).
window.addEventListener("online", () => { if (S.startErr && S.offline) start(); });
// A list or a design page that did not load: what the service said, and the same thing asked again.
const loadFailed = (e) => errorPanel(tr("Could not load this page."), whyText(e), () => { S.list = null; S.model = null; route(); });
