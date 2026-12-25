/* ===========================================================================
   Suspended sales: what a sale is suspended as, the list, Resume and Cancel. The two buttons on the sale screen are
   sale.js's (suspendTool, suspendedTool).
   ========================================================================= */
Object.assign(RU, {
  "Suspended sales": "Отложенные продажи",
  "No sale is suspended.": "Отложенных продаж нет.",
  "Resume": "Продолжить",
  "Cancel it": "Отменить её",
  "Sale suspended as #{n}.": "Продажа отложена под №{n}.",
  "Suspended sale #{n}": "Отложенная продажа №{n}",
  "no seller yet": "продавец не выбран",
  "no client yet": "клиент не выбран",
  "Resume suspended sale #{n}?": "Продолжить отложенную продажу №{n}?",
  "The sale on screen will be cleared.": "Продажа на экране будет очищена.",
  "Cancel suspended sale #{n}?": "Отменить отложенную продажу №{n}?",
  "Its pieces are released and nothing of it is kept.": "Её изделия освобождаются, от неё ничего не остаётся.",
  "Cancel the suspended sale": "Отменить отложенную продажу",
  "Suspended sale #{n} cancelled.": "Отложенная продажа №{n} отменена.",
  "Suspended sale #{n} resumed.": "Отложенная продажа №{n} продолжена.",
  "Five sales are already suspended. Resume or cancel one of them first.":
    "Уже отложено пять продаж. Сначала продолжите или отмените одну из них.",
  "Up to five sales can be suspended. Every iPad sees them all.": "Можно отложить до пяти продаж. Их видно на каждом iPad.",
  "Suspended by {who}, {when}": "Отложил(а) {who}, {when}",
  "Client: {c}": "Клиент: {c}",
  "New client: {n}": "Новый клиент: {n}",
  "Total {x} so'm": "Итого {x} сум",
  "Suspended": "Отложенные",
  "The suspended sales could not be read.": "Отложенные продажи не удалось прочитать.",
  "Below is the list as it was last read.": "Ниже список, прочитанный раньше.",
  "It is not known whether the sale was suspended. Look in Suspended before you do it again.":
    "Неизвестно, отложена ли продажа. Посмотрите «Отложенные», прежде чем повторять.",
  "It is not known whether suspended sale #{n} was cancelled. Look in Suspended before you do it again.":
    "Неизвестно, отменена ли отложенная продажа №{n}. Посмотрите «Отложенные», прежде чем повторять.",
});

/* ========================================================= suspended sales
   Wave 4.2b: up to five suspended sales per mode (the database refuses a sixth: "Five sales are already suspended.
   …"), each holding only its own pieces (a piece of one cannot be put in another, or posted, until it is released).
   Every iPad sees them all: "Suspended (n)" lists who suspended each one and when, its pieces, total and client.
   Resume puts one back on the screen, keeping its draft_id, so posting it (or suspending it again) is that same
   sale; posting deletes only that one. Cancel asks first (the kit's confirm). Resume and suspend are not asked. */
S.drafts = null;                                   // the list as it was last read; null: never yet
S.draftsErr = null;                                // the last reading failed: why. The list is then the one before it, or none
let draftsSeq = 0;
// Reads them. Returns the list, or null when it could not be read: that never counts as "none".
async function loadDrafts() {
  const seq = ++draftsSeq;
  let list = [], err = null;
  if (S.rights.post && S.token) {
    try {
      list = (await api("drafts")).drafts;
      if (!Array.isArray(list)) throw new Error(tr("The answer could not be read."));
    } catch (e) { list = null; err = e.message; }
  }
  if (seq === draftsSeq) {                         // not one that was asked before a newer one
    if (list) S.drafts = list;
    S.draftsErr = err;
    refreshSuspended();
  }
  return list;
}
// The number only when it is known.
const suspendedText = () => (S.drafts && !S.draftsErr ? tr("Suspended ({n})", { n: S.drafts.length }) : tr("Suspended"));
function refreshSuspended() {
  const b = $("#suspended");
  if (b) b.textContent = suspendedText();
}
const LIMIT_RE = /^Five sales are already suspended|another sale is suspended/;   // the second: the database before 4.2b
// What a suspended sale is sent as: the sale on screen without payments; a held new client goes with it (wave 4.2b).
function suspendBody(s) {
  const sale = {
    seller: s.seller || null, fiscal_ref: blank(s.fiscal_ref) ? null : s.fiscal_ref.trim(), draft_id: s.draft_id || null,
    discount_reason: blank(s.discount_reason) ? null : s.discount_reason.trim(),
    lines: s.lines.map((l) => ({ piece_id: l.piece_id, price_uzs: l.price_uzs > 0 ? l.price_uzs : null, discount_pct: l.discount_pct || 0,
      net_uzs: l.price_uzs > 0 && l.net_uzs ? l.net_uzs : null, seller: l.seller || null })),
  };
  if (s.walk_in) sale.walk_in = true; else if (s.client_id) sale.client_id = s.client_id;
  else if (s.new_client && mayHoldNew()) sale.new_client = newClientBody(s.new_client);
  // A resumed sale whose new client was taken off the page (no client, no Walk-in, no form, nothing held) clears the
  // stored form; otherwise no new_client key, so a held form (s.held_new) stays as the database keeps it.
  else if (s.draft_id && !s.new_client && !s.held_new) sale.new_client = null;
  return sale;
}
// May this person hold a new client's form on a sale: sales-api's Clients edit right (rights.crm_edit). Without it the
// form of a resumed sale is not brought back and not sent (the database keeps it with the suspended sale).
const mayHoldNew = () => !!(S.rights && S.rights.crm_edit === true);
// The held form as the service takes it (the date as typed stays on the page only).
function newClientBody(nc) {
  const o = { name: nc.name, phone: nc.phone || null, gender: nc.gender || null, dob: nc.dob || null, owner: nc.owner || null,
    how_met: nc.how_met || null, note: nc.note || null };
  if (nc.force) o.force = true;
  return o;
}
let suspending = false;
async function suspendSale() {
  const s = S.sale;
  if (suspending || !s.lines.length) return;
  const sale = suspendBody(s);
  suspending = true;
  if (S.back) { S.back.suspending = true; saveBack(); }   // comeback.js: a reload before the answer finds out
  try {
    const r = await api("suspend", { sale, expect_mode: S.mode });
    S.sale = newSale(); S.lastPct = null;
    saveBack();                                    // comeback.js: its copy goes at once
    toast(tr("Sale suspended as #{n}.", { n: r.draft_id }));
    await loadDrafts();
    go("#/sale");
  } catch (e) {
    // refused: it is not suspended. No answer (the connection, the time limit, a reload), a failed server: not known, and the mark stays
    if (!notKnown(e) && S.back && S.back.suspending) { S.back.suspending = undefined; saveBack(); }
    if (LIMIT_RE.test(e.raw || "")) openDrafts(tr("Five sales are already suspended. Resume or cancel one of them first."));
    else if (notKnown(e)) {
      toast(notKnownText(e, tr("It is not known whether the sale was suspended. Look in Suspended before you do it again.")), true);
      loadDrafts();                                // the number on the button, as it is now
    } else if (e.status !== 401) toast(e.message, true);
  } finally { suspending = false; }
}
// The client of a suspended sale in words: the name (with the Clients right), the reference, the new client or Walk-in.
function draftClient(d) {
  if (d.walk_in) return walkInText();
  if (d.client_id) return d.client_name ? d.client_name + " · " + d.client_id : d.client_id;
  if (d.new_client && d.new_client.name) return tr("New client: {n}", { n: d.new_client.name });
  if (d.has_new_client) return tr("New client");
  return tr("no client yet");
}
const draftTotal = (d) => d.lines.reduce((t, l) => t + (lineNet(l) || 0), 0);
function draftSummary(d) {
  const stamp = isNaN(new Date(d.created_at)) ? "" : fmtDate(d.created_at) + " " + fmtTime(d.created_at);
  return [
    el("div", { class: "draft-t" }, el("h4", { text: tr("Suspended sale #{n}", { n: d.draft_id }) }),
      el("span", { class: "small draft-who", text: tr("Suspended by {who}, {when}", { who: who(d.created_by), when: stamp }) })),
    el("div", { class: "draft-m" },
      el("span", { class: "draft-client", text: tr("Client: {c}", { c: draftClient(d) }) }),
      el("span", { class: "draft-s", text: d.seller ? tr("Seller: {s}", { s: d.seller }) : tr("no seller yet") })),
    el("ul", { class: "draft-lines" }, d.lines.map((l) => el("li", {},
      el("span", { class: "draft-piece" }, el("span", { class: "item", text: l.model_name || l.brand || l.serial }),
        el("span", { class: "small", text: [l.model_name ? l.brand : null, l.model_name || l.brand ? l.serial : null].filter(Boolean).join(" · ") })),
      el("span", { class: "money", text: l.price_uzs ? fmtUZS(lineNet(l)) : tr("no price") })))),
    el("div", { class: "draft-sum" }, el("span", { class: "draft-n", text: pl(d.lines.length, "piece") }),
      el("b", { class: "draft-total money", text: tr("Total {x} so'm", { x: fmtUZS(draftTotal(d)) }) })),
  ];
}
function draftToSale(d) {
  const s = newSale();
  Object.assign(s, { draft_id: d.draft_id, client_id: d.client_id || null, client_name: d.client_name || null, walk_in: !!d.walk_in,
    seller: d.seller || "", discount_reason: d.discount_reason || "" });
  // wave 4.2b: the new client held with it, as a form only with the Clients edit right; without it the page only says a
  // new client is held (s.held_new) and never sends the form, so suspending again keeps it
  if (!s.client_id && !s.walk_in && (d.has_new_client || d.new_client) && !(mayHoldNew() && d.new_client && d.new_client.name)) {
    s.held_new = { name: (d.new_client && d.new_client.name) || null };
  } else if (!s.client_id && !s.walk_in && d.new_client && d.new_client.name) {
    const nc = d.new_client;
    s.new_client = { name: nc.name, phone: nc.phone || null, gender: nc.gender || null, dob: nc.dob || null,
      dobText: nc.dob ? nc.dob.split("-").reverse().join(".") : "", owner: nc.owner || null, how_met: nc.how_met || null,
      note: nc.note || null, force: nc.force === true ? true : undefined };
  }
  s.lines = d.lines.map((l) => ({
    piece_id: l.piece_id, serial: l.serial, barcode: null, brand: l.brand, article: null, collection: null, model_name: l.model_name,
    colour: null, size: null, metal_keys: [], stone_keys: [], list_price: l.price_uzs, price_uzs: l.price_uzs,
    discount_pct: Number(l.discount_pct) || 0, net_uzs: l.price_uzs && l.net_uzs ? Number(l.net_uzs) : null, image: l.image || null,
    seller: l.seller || null,
  }));
  return s;
}
async function resumeDraft(d, ask) {
  if (draftHeld(d.draft_id) || S.attempt) { toast(tr("Part of a sale with unknown status: check Tickets first."), true); return; }   // U1-1 point 6
  const s = S.sale;
  if (ask && s.lines.length && s.draft_id !== d.draft_id) {
    const yes = await kitConfirm({ title: tr("Resume suspended sale #{n}?", { n: d.draft_id }), body: tr("The sale on screen will be cleared."), ok: tr("Resume"), lang: LANG });
    if (!yes) return;
  }
  closeModal("drafts-panel");
  S.sale = draftToSale(d); S.lastPct = null;
  toast(tr("Suspended sale #{n} resumed.", { n: d.draft_id }));
  go("#/sale");
  if (S.sale.client_id && !S.sale.client_name && S.crm) {
    const id = S.sale.client_id;
    try { const c = await call("client", { id }); if (S.sale.client_id === id) { S.sale.client_name = cardName(c); renderAll(); } } catch (e) { /* the reference will do */ }
  }
}
async function cancelDraft(d) {
  if (draftHeld(d.draft_id)) { toast(tr("Part of a sale with unknown status: check Tickets first."), true); return false; }   // kept with the case
  const yes = await kitConfirm({ title: tr("Cancel suspended sale #{n}?", { n: d.draft_id }), body: tr("Its pieces are released and nothing of it is kept."),
    ok: tr("Cancel the suspended sale"), danger: true, lang: LANG });
  if (!yes) return false;
  try {
    await api("cancel_draft", { draft_id: d.draft_id });
    if (S.sale.draft_id === d.draft_id) { S.sale.draft_id = null; saveBack(); }
    toast(tr("Suspended sale #{n} cancelled.", { n: d.draft_id }));
  } catch (e) {
    if (notKnown(e)) toast(notKnownText(e, tr("It is not known whether suspended sale #{n} was cancelled. Look in Suspended before you do it again.", { n: d.draft_id })), true);
    else if (e.status !== 401) toast(e.message, true);
  }
  await loadDrafts();
  return true;
}
// The list of suspended sales, read fresh each time it opens. note: a message above the list (the limit reached).
let draftsNote = "";
function drawDrafts(loading) {
  const list = S.drafts || [], note = draftsNote, err = loading ? null : S.draftsErr;
  modal("drafts-panel", tr("Suspended sales"), el("div", { id: "drafts" },
    note ? el("p", { class: "notice drafts-note", id: "drafts-note", role: "alert", text: note }) : null,
    el("p", { class: "small drafts-hint", text: tr("Up to five sales can be suspended. Every iPad sees them all.") }),
    err ? errorPanel(tr("The suspended sales could not be read."), err, { id: "drafts-err", kids: [
      list.length ? el("p", { text: tr("Below is the list as it was last read.") }) : null,
      tryAgain("drafts-again", () => openDrafts(note))] }) : null,
    loading && !list.length ? el("p", { class: "small", text: tr("Loading…") })
      : list.length ? list.map((d) => el("div", { class: "draft", "data-draft": d.draft_id }, draftSummary(d),
        draftHeld(d.draft_id) ? el("p", { class: "small draft-held", text: tr("Part of a sale with unknown status: check Tickets first.") })
          : el("div", { class: "draft-act" },
            el("button", { type: "button", class: "btn primary draft-resume", id: "draft-resume-" + d.draft_id, onclick: () => resumeDraft(d, true) }, tr("Resume")),
            el("button", { type: "button", class: "btn draft-cancel", id: "draft-cancel-" + d.draft_id, onclick: async () => { if (await cancelDraft(d)) redrawDrafts(); } }, tr("Cancel it")))))
        : err ? null : el("p", { class: "small", text: tr("No sale is suspended.") })), null, "drafts");
}
// A fresh list is drawn only while the panel is open (one the person closed stays closed), and never under an open
// question: it waits until that is answered (ui/dialog.js: kitDlgAfter).
function freshDrafts() { if ($("#drafts-panel")) drawDrafts(false); }
function redrawDrafts() { kitDlgAfter(freshDrafts); }
async function openDrafts(note) {
  draftsNote = note || "";
  drawDrafts(true);
  await loadDrafts();
  redrawDrafts();
}
