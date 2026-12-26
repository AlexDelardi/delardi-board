/* Delardi Performance — tickets.js
   The tickets of the month, last on the Month screen: each with how it was counted, and Correct for a person who may edit; and
   the box that corrects one. The service answers with the month counted again (docs.js takeDoc). */
Object.assign(RU, {
  "Tickets of the month": "Чеки месяца",
  "Date": "Дата", "Ticket": "Чек", "Client": "Клиент", "Seller": "Продавец", "Counted as": "Учтён как", "Lifecycle": "Статус клиента", "Net": "Сумма",
  "Correct": "Исправить", "Corrected by hand": "Исправлено вручную", "Corrected by hand: {t}": "Исправлено вручную: {t}",
  "No tickets this month.": "В этом месяце чеков нет.",
  "after {d}": "через {d}",
  "large": "крупный", "refund": "возврат",
  "Correct ticket {n}": "Исправить чек {n}",
  "As the rules say": "По правилам",
  "As on the ticket": "Как в чеке", "Earlier sellers": "Прежние продавцы", "Choose the seller from the list.": "Выберите продавца из списка.",
  "Client reference (leave empty for the ticket's own)": "Номер клиента (пусто, если как в чеке)",
  "The client's number in the CRM, for example DLD-0123. It stands beside the name in the client list.": "Номер клиента в CRM, например DLD-0123. Он указан рядом с именем в списке клиентов.",
  "Why": "Причина",
  "Save counts this ticket by the rules again. The reason goes with the correction.": "«Сохранить» снова учтёт этот чек по правилам. Причина уйдёт вместе с исправлением.",
  "A reason is kept only with a correction. Choose what to correct, or empty the reason: Save then counts the ticket by the rules again.": "Причина хранится только вместе с исправлением. Выберите, что исправить, или очистите причину: тогда «Сохранить» снова учтёт чек по правилам.",
  "Save": "Сохранить",
  "Choose what to correct: how the ticket is counted, its seller or its client. A reason alone changes nothing.": "Выберите, что исправить: как учтён чек, его продавца или клиента. Одна причина ничего не меняет.",
  "Ticket {n} is corrected.": "Чек {n} исправлен.",
  "Ticket {n} is counted by the rules again.": "Чек {n} снова учтён по правилам.",
  "No ticket with that reference.": "Чека с таким кодом нет.",
  "No client with that reference.": "Клиента с таким кодом нет.",
});

// A ticket has one client, so in Russian its status stands in the singular (the plural is in "Clients by lifecycle", month.js).
const LIFE_ONE_RU = { new: "Новый", returning: "Постоянный", recaptured: "Возвращённый", no_record: "Без карточки" };
const lifeOne = (k) => (LANG === "ru" ? LIFE_ONE_RU[k] : LIFE_WORD[k]);

function ticketsFrame(d) {
  const cols = ["Date", "Ticket", "Client", "Seller", "Counted as", "Lifecycle"].map((h) => ({ label: tr(h) })).concat({ label: tr("Net"), r: true }, S.canEdit ? { label: tr("Correct"), r: true, sr: true } : []);
  const row = (t) => {
    const why = t.marked && t.mark && !blank(t.mark.note) ? tr("Corrected by hand: {t}", { t: t.mark.note }) : t.marked ? tr("Corrected by hand") : null;
    return { attrs: { "data-id": t.ticket_id, class: t.basis === "retail" ? null : "off" }, cells: [
      fmtDate(t.sold_at),
      { cls: "tk-no", kids: [t.ticket_no, " ", t.large ? chip(tr("large"), "info") : null, num(t.net) < 0 ? chip(tr("refund"), "line") : null] },
      { cls: "tk-client", kids: blank(t.client) ? (blank(t.client_id) ? "—" : t.client_id) : el("span", { class: "item", text: t.client }) },
      { cls: "tk-seller", text: blank(t.seller) ? "—" : t.seller },
      { cls: "tk-basis", kids: [chip(basisWord(t.basis), t.basis === "retail" ? "act" : "done"), " ", why ? el("span", { class: "small mark-note", text: why }) : null] },
      { cls: "tk-life" + (t.lifecycle ? "" : " none"), kids: t.lifecycle ? [lifeOne(t.lifecycle), " ", num(t.days_since) !== null ? el("span", { class: "small tk-since", text: tr("after {d}", { d: pl(num(t.days_since), "day") }) }) : null] : "—" },
      { text: fmtAmt(t.net), cls: "tk-sum" }].concat(S.canEdit ? { cls: "act", kids: el("button", { type: "button", class: "btn tk-correct", id: "tk-correct-" + t.ticket_id, onclick: () => correctTicket(t), text: tr("Correct") }) } : []) };
  };
  return frame(tr("Tickets of the month"), d.tickets.length ? unitWords() : null, d.tickets.length ? kitTable({ cls: "tickets", fold: 883, paper: true, id: "tickets", caption: tr("Tickets of the month"), cols, rows: d.tickets.map(row),
    more: TK_FOLD })
    : el("p", { class: "note", id: "tickets-none", text: tr("No tickets this month.") }), null, "mo-tickets");
}

/* A block, in lines (the two empty boxes of the row, ::before and ::after, break them). On an iPad two: the number, how it was
   counted, the date and the sum; then the client, the seller, the status and the button. On a phone four: the number, how it
   was counted and the sum; the client; the seller and the status; the date and the button. The reason of a correction has a
   line of its own. */
const TK_FOLD = [["tr", "display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; padding: 8px 12px;"], ["tr::after", "content: ''; order: 5; flex: 1 0 100%;"], ["td", "display: block; min-width: 0;"], ["td::before", "display: block;"],
  [":is(td.tk-no, td.tk-sum, td.tk-basis)::before", "display: none;"], ["td.tk-no", "order: 1; font: 400 17px/1.35 var(--serif);"], ["td.tk-no .tag", "display: inline-flex; margin: 0 0 0 8px;"], ["td.tk-basis", "display: contents;"],
  ["td.tk-basis .tag", "order: 2;"], ["td .tag", "max-width: 100%; box-sizing: border-box; padding: 4px 6px; font-size: 11px; line-height: 1.2; letter-spacing: .04em; white-space: normal;"],
  ['th[scope="row"]', "order: 3; font: 400 13px/1.45 var(--sans); color: var(--slate);"], ["td.tk-sum", "order: 4; margin-left: auto; font-size: 15px;"], ["td.tk-client", "order: 6; flex: 1.4 1 0; align-self: flex-start;"], [":is(td.tk-seller, td.tk-life)", "order: 7; flex: 1 1 0; align-self: flex-start;"],
  ["td.act", "order: 9; flex: none;"], [".mark-note", "order: 10; flex: 1 0 100%;"]].map(([q, css]) => ".tbl.tickets " + q + " { " + css + " }").join("\n")
  + "\n@container kit-frame (max-width: 559px) {\n" + [["tr::before", "content: ''; order: 8; flex: 1 0 100%;"], ["td.tk-client", "flex: 1 0 100%;"], [":is(td.tk-seller, td.tk-life)", "flex: 0 1 auto;"], ["td.tk-life::before, .tbl.tickets td.tk-life.none", "display: none;"],
    [":is(td.tk-client, td.tk-seller)::before", 'content: attr(data-label) " "; display: inline; font: 13px/1.45 var(--sans); letter-spacing: 0; text-transform: none;'], [".tk-since", "display: inline;"], ['th[scope="row"]', "order: 9; flex: 1 1 0;"], [".mark-note", "order: 7;"]]
    .map(([q, css]) => ".tbl.tickets " + q + " { " + css + " }").join("\n") + "\n}";

/* ----------------------------------------------------------- one ticket */
// The open Correct ticket sheet: dirty() while a field differs from what it opened with, text() what is in the fields;
// drop() closes it unsaved. Cancel leaves at once, but while a save runs it waits for the answer, as Escape does.
let tkSheet = null;
function correctTicket(t) {
  // the form opens with the correction already on the ticket, so saving one field does not wipe the others
  const k = t.mark || {};
  const basis = el("select", { id: "tk-basis" }, el("option", { value: "", text: tr("As the rules say") }),
    Object.keys(BASIS_WORD).map((b) => el("option", { value: b, selected: k.basis === b ? true : null, text: basisWord(b) })));
  // the seller is chosen from the people who can be given a target (the name their tickets carry is what is stored),
  // then, in a group of their own, the earlier sellers: names on the tickets of the last 24 months that are no longer a
  // person of the list (perf_earlier_sellers), by the name the tickets carry. A name saved before the list was used
  // stays there, as it was typed.
  const names = [], earlier = [], known = (v) => names.some((x) => x.value === v) || earlier.some((x) => x.value === v);
  for (const p of (S.doc && S.doc.inputs && S.doc.inputs.people) || []) if (!blank(p.seller) && !known(p.seller)) names.push({ value: p.seller, label: p.label || p.seller });
  for (const x of (S.doc && S.doc.earlier_sellers) || []) if (!blank(x.seller) && !known(x.seller)) earlier.push({ value: x.seller, label: x.name || x.seller });
  if (!blank(k.seller) && !known(k.seller)) names.unshift({ value: k.seller, label: k.seller });
  const opt = (x) => el("option", { value: x.value, selected: k.seller === x.value ? true : null, text: x.label });
  const seller = el("select", { id: "tk-seller" }, el("option", { value: "", text: tr("As on the ticket") }), names.map(opt),
    earlier.length ? el("optgroup", { id: "tk-earlier", label: tr("Earlier sellers") }, earlier.map(opt)) : null);
  const client = el("input", { type: "text", id: "tk-client", maxlength: "20", autocomplete: "off", spellcheck: "false", placeholder: "DLD-…", "aria-describedby": "tk-client-help", value: k.client_id || "" });
  const note = el("input", { type: "text", id: "tk-note", maxlength: "300", autocomplete: "off", value: k.note || "" });
  const err = el("p", { class: "form-err", id: "tk-err", role: "alert", tabindex: "-1", hidden: true });
  const goes = el("p", { class: "note", id: "tk-back", role: "status", hidden: true });      // what Save does with a corrected ticket and nothing chosen
  const save = el("button", { type: "submit", class: "btn primary", id: "tk-save", text: tr("Save") });
  const month = S.month;
  const field = (id, label, input, help) => el("label", { class: "field", for: id }, el("span", { class: "lbl", text: tr(label) }), input, help ? el("span", { class: "small", id: id + "-help", text: tr(help) }) : null);
  const st = { busy: false, saving: false, err: null };                      // saving.js saveRun
  const boxes = () => { [basis, seller, client, note, save].forEach((n) => { n.disabled = st.busy; }); save.textContent = tr(st.busy ? "Saving…" : "Save");
    err.textContent = st.err ? tr(st.err) : ""; err.hidden = !st.err;
    goes.hidden = !(t.marked && nothing() && !missing()); goes.textContent = goes.hidden ? "" : tr("Save counts this ticket by the rules again. The reason goes with the correction."); };
  const nothing = () => !basis.value && !seller.value && !client.value.trim();
  // a reason is kept with a correction only: with nothing chosen on a ticket never corrected there is nothing to save, and on a
  // corrected one a reason typed just now would be lost
  const missing = () => (!nothing() ? null : !t.marked ? "Choose what to correct: how the ticket is counted, its seller or its client. A reason alone changes nothing."
    : note.value.trim() && note.value.trim() !== (k.note || "").trim() ? "A reason is kept only with a correction. Choose what to correct, or empty the reason: Save then counts the ticket by the rules again." : null);
  const form = el("form", { id: "tk-form", oninput: (ev) => { markInvalid(ev.target, false); if (st.missing && !missing()) { st.missing = false; st.err = null; } boxes(); }, onsubmit: (ev) => {
    ev.preventDefault();
    if (missing()) { st.missing = true; st.err = missing(); boxes(); basis.focus(); return; }
    const back = nothing();                                                  // all three taken away: the ticket goes back to the rules
    const mark = { basis: basis.value || null, seller: seller.value || null, client_id: client.value.trim() || null, note: note.value.trim() || null };
    const onFile = (d) => (d.tickets || []).find((x) => x.ticket_id === t.ticket_id), said = (x) => String(x || "").trim().toLowerCase();
    const look = monthLook(month, (d) => { const x = onFile(d), on = (x && x.mark) || {}; return !!x && (back ? !x.marked : !!x.marked && ["basis", "seller", "client_id", "note"].every((q) => said(on[q]) === said(mark[q]))); });
    saveRun(st, { action: "mark_ticket", body: { month, ticket_id: t.ticket_id, mark }, start: boxes,
      look: Object.assign({}, look, { put: (d) => { look.put(d); t = (d && onFile(d)) || t; renderAll(); } }),
      took: (d) => { takeDoc(month, d); renderAll(); m.close(); toast(tr(back ? "Ticket {n} is counted by the rules again." : "Ticket {n} is corrected.", { n: t.ticket_no })); },
      failed: (e) => { boxes(); if (e.raw === NO_EDIT) save.remove();          // no right any more: nothing left to press
        markInvalid(e.raw === "No client with that reference." ? client : e.raw === "Choose the seller from the list." ? seller : null, true); focusWhy(err); } });
  } }, field("tk-basis", "Counted as", basis), field("tk-seller", "Seller", seller),
    field("tk-client", "Client reference (leave empty for the ticket's own)", client, "The client's number in the CRM, for example DLD-0123. It stands beside the name in the client list."), field("tk-note", "Why", note), goes, err);
  const text = () => JSON.stringify([basis.value, seller.value, client.value, note.value]);
  const was = text();
  const m = sheet({ id: "tk-dialog", title: tr("Correct ticket {n}", { n: t.ticket_no }), body: form, canClose: () => mayLeave(), foot: [
    el("button", { type: "button", class: "btn", id: "tk-cancel", onclick: () => { if (st.saving) m.leave(); else m.close(); }, text: tr("Cancel") }), save] });
  save.setAttribute("form", "tk-form");
  tkSheet = { dirty: () => m.host.isConnected && !st.saving && text() !== was, text, drop: () => { if (m.host.isConnected) m.close(); } };
}
