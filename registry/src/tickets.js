/* ===========================================================================
   Tickets (spec §5.5): the list, one ticket, its receipt, and void
   Colibri tickets are read-only here. A sale from this till (delardi, or
   training while the till is in training) can show its receipt, and can be
   voided by a login with the void right — with a reason, after a confirm.
   Voiding here does not touch the fiscal receipt: Era is separate, so the
   page says so.
   ========================================================================= */
Object.assign(RU, {
  "Search: ticket no., client, serial, article, brand": "Поиск: № чека, клиент, серийный номер, артикул, бренд",
  "Search: ticket no., serial, article, brand": "Поиск: № чека, серийный номер, артикул, бренд",
  "Search tickets": "Поиск чеков",
  "From": "С",
  "To": "По",
  "All sellers": "Все продавцы",
  "All sources": "Все источники",
  "This till": "Эта касса",
  "Test sales (training)": "Тестовые продажи (обучение)",
  "Any status": "Любой статус",
  "Posted": "Проведён",
  "Void": "Аннулирован",
  "VOIDED": "АННУЛИРОВАН",
  "Source": "Источник",
  "Status": "Статус",
  "Loading tickets…": "Загружаем чеки…",
  "No ticket matches.": "Чеков не найдено.",
  "Change the dates or the filters.": "Измените даты или фильтры.",
  "Clear filters": "Сбросить фильтры",
  "Sunday": "Воскресенье", "Monday": "Понедельник", "Tuesday": "Вторник", "Wednesday": "Среда", "Thursday": "Четверг", "Friday": "Пятница", "Saturday": "Суббота",
  "{n} void": "аннулировано: {n}",
  "net {x} so'm": "сумма: {x} сум",
  "Date": "Дата",
  "Ticket": "Чек",
  "Items": "Изделия",
  "Net": "Сумма",
  "← Newer": "← Новее",
  "Older →": "Старше →",
  "Page {p} of {n}": "Стр. {p} из {n}",
  "Test sales are listed apart: nothing in them is real.": "Тестовые продажи показаны отдельно: в них нет ничего настоящего.",
  "← Tickets": "← Чеки",
  "Colibri": "Colibri",
  "Training": "Обучение",
  "From Colibri — read-only.": "Из Colibri — только просмотр.",
  "Entered by": "Провёл(а)",
  "Era receipt no.": "Номер чека Era",
  "Discount reason": "Причина скидки",
  "Colibri receipt no.": "Номер чека Colibri",
  "Till ticket no.": "Номер чека кассы",
  "Colibri export": "Выгрузка Colibri",
  "Same pieces and total as in Colibri": "Те же изделия и сумма, что в Colibri",
  "Differs from Colibri": "Расходится с Colibri",
  "Colibri {n}": "Colibri {n}",
  "Till {n}": "Касса {n}",
  "Void reason": "Причина аннулирования",
  "Note": "Заметка",
  "← New sale": "← Новая продажа",
  "Voided by": "Аннулировал(а)",
  "Refund": "Возврат",
  "Payments": "Оплата",
  "About the ticket": "О чеке",
  "Receipt": "Чек",
  "Hide the receipt": "Скрыть чек",
  "Why is this sale being voided?": "Почему продажа аннулируется?",
  "Void this sale": "Аннулировать",
  "Write the reason for the void.": "Напишите причину аннулирования.",
  "Void {no}?": "Аннулировать {no}?",
  "Its pieces go back in stock and the client's purchase is taken off the CRM record.":
    "Изделия вернутся в наличие, а покупка будет убрана из карточки клиента.",
  "A test sale: nothing real changes.": "Тестовая продажа: ничего настоящего не меняется.",
  "Reason: {r}": "Причина: {r}",
  "Back in stock": "Возврат в наличие",
  "{no} voided.": "{no} аннулирован.",
  "Cancel the fiscal receipt in Era as well.": "Отмените также фискальный чек в Era.",
  "No ticket with that reference.": "Чека с таким номером нет.",
  "seller": "продавец",
  "The ticket could not be read.": "Чек не удалось прочитать.",
  "The ticket was changed after you opened it.": "Чек изменили после того, как вы его открыли.",
  "It is not known whether the ticket was voided. Look at it in Tickets before you do it again.":
    "Неизвестно, аннулирован ли чек. Посмотрите его в «Чеках», прежде чем повторять.",
  // the same, said when the ticket is not on screen any more
  "It is not known whether ticket {no} was voided. Look at it in Tickets before you do it again.":
    "Неизвестно, аннулирован ли чек {no}. Посмотрите его в «Чеках», прежде чем повторять.",
  "The void of {no} was refused: {why}": "Аннулирование чека {no} отклонено: {why}",
  "The ticket could not be read again, so this page may be out of date.": "Прочитать чек снова не удалось, поэтому данные на странице могли устареть.",
});
PL.ticket = { en: ["ticket", "tickets"], ru: ["чек", "чека", "чеков"] };
// "Void" is the state in RU ("Аннулирован": the list's filter, the comparison), so the button that voids has its own word.
const voidVerb = () => (LANG === "ru" ? "Аннулировать" : "Void");
const SOURCE_LABEL = { colibri: "Colibri", delardi: "This till", training: "Training" };
const ours = (t) => t.source === "delardi" || t.source === "training";
const tkToday = (back) => new Date(Date.now() + 5 * 3600e3 - (back || 0) * 86400e3).toISOString().slice(0, 10);   // Tashkent

/* -------------------------------------------------------------------- list */
kitFold("tk-list", 900);           // up to 900 px of room each ticket is a block (ui/fold.js); its places are in css/tickets.css
S.tk = null;
// A ticket number of the usual length stays on one line; a longer one (a Colibri number may have 40 characters) may break.
const shortNo = (no) => (String(no || "").length <= 14 ? " short" : " long");
// A till sale has two numbers once it carries its Colibri receipt's: the one it goes by, and this, the other one.
function otherNo(r) {
  if (!r.colibri_no) return null;
  const text = shownNo(r) === r.colibri_no ? tr("Till {n}", { n: r.ticket_no }) : tr("Colibri {n}", { n: r.colibri_no });
  return el("span", { class: "tk-no2 small" + shortNo(shownNo(r) === r.colibri_no ? r.ticket_no : r.colibri_no), text });
}
const tkFirst = () => ({ q: "", from: tkToday(29), to: tkToday(0), seller: "", source: "", status: "" });   // the last 30 days, everything else open
function tkState() {
  if (!S.tk) S.tk = { f: tkFirst(), page: 1, data: null, err: null, seq: 0 };
  // test sales are offered only while the till is in training
  if (S.tk.f.source === "training" && S.mode !== "training") { S.tk.f.source = ""; S.tk.page = 1; }
  return S.tk;
}
function tkFilters() {
  const f = S.tk.f, out = { page: S.tk.page };
  if (!blank(f.q)) out.q = f.q.trim();
  if (f.from) out.from = f.from;
  if (f.to) out.to = f.to;
  if (f.seller) out.seller = f.seller;
  if (f.source === "training") out.training = true; else if (f.source) out.source = f.source;
  if (f.status) out.status = f.status;
  return out;
}
async function loadTickets() {
  const tk = S.tk, seq = ++tk.seq;
  const filters = tkFilters();
  tk.busy = true; tk.err = null; renderTkList();
  try {
    const r = await api("tickets", { filters });
    if (seq !== tk.seq) return;
    tk.data = r; tk.test = !!filters.training;     // whether the list on screen is of test sales; the filter may be ahead of it
  } catch (e) {
    if (seq !== tk.seq) return;
    tk.err = e.message; tk.data = null;            // the list before it answered another question
  }
  tk.busy = false;
  renderTkList();
}
function tkSet(patch) { Object.assign(S.tk.f, patch); S.tk.page = 1; loadTickets(); }
let tkTimer = null;
// Back to the filters as they are at first, in the fields too (they are not drawn again with the list).
function tkClear() {
  const f = tkFirst();
  clearTimeout(tkTimer);
  for (const key of Object.keys(f)) { const n = $("#tk-" + key); if (n) n.value = f[key]; }
  S.tk.data = null;                                // the answer to the filters before
  tkSet(f);
  tkDays();
}
// "Friday, 20 Nov 2026" under From and To: the browser writes the date in the box its own way (11/20/2026 on an American device).
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dayWords = (s) => /^20\d\d-\d\d-\d\d$/.test(s || "") ? tr(DAY_NAMES[new Date(s + "T00:00:00Z").getUTCDay()]) + ", " + fmtDate(s) : "";
function tkDays() {
  for (const key of ["from", "to"]) { const n = $("#tk-" + key + "-day"); if (n) { n.textContent = dayWords(S.tk.f[key]); n.hidden = !n.textContent; } }
}
function renderTickets(main) {
  if (!S.rights.view) { main.append(el("div", { class: "notice", text: tr("Your account cannot look up sales.") })); return; }
  const tk = tkState(), f = tk.f;
  const opt = (v, t, cur) => el("option", { value: v, text: t, selected: v === cur ? true : null });
  const sel = (id, label, cur, opts, key) => {
    const s = el("select", { id, "aria-label": label, onchange: (ev) => tkSet({ [key]: ev.target.value }) }, opts);
    s.value = cur;
    return s;
  };
  const q = el("input", { type: "search", id: "tk-q", value: f.q, autocomplete: "off", spellcheck: "false",
    placeholder: tr(S.rights.crm ? "Search: ticket no., client, serial, article, brand" : "Search: ticket no., serial, article, brand"), "aria-label": tr("Search tickets"),
    oninput: (ev) => { f.q = ev.target.value; clearTimeout(tkTimer); tkTimer = setTimeout(() => tkSet({}), 400); },
    onkeydown: (ev) => { if (ev.key === "Enter") { ev.preventDefault(); clearTimeout(tkTimer); tkSet({ q: ev.target.value }); } } });
  const date = (id, label, key) => el("div", { class: "tk-date-f" }, el("label", { for: id, text: tr(label) }),
    el("input", { type: "date", id, value: f[key], "aria-describedby": id + "-day", onchange: (ev) => { tkSet({ [key]: ev.target.value }); tkDays(); } }),
    el("p", { class: "tk-day", id: id + "-day", hidden: true }));
  main.append(screenBox("screen-tickets", true,
    el("div", { class: "screen-head" }, el("h1", { class: "title", text: tr("Tickets") })),
    checkBand(),                                   // U1-1: the sale with unknown status being checked, and Back to it
    frame(null, { class: "tk-frame" }, el("div", { class: "tk-filters" },
      el("div", { class: "tk-q" }, searchBox(q)),
      date("tk-from", "From", "from"), date("tk-to", "To", "to"),
      sel("tk-seller", tr("Seller"), f.seller, [opt("", tr("All sellers"), f.seller), ...((S.ref && S.ref.sellers) || []).map((x) => opt(x, sellerName(x), f.seller))], "seller"),
      sel("tk-source", tr("Source"), f.source, [opt("", tr("All sources")), opt("colibri", tr("Colibri")), opt("delardi", tr("This till")),
        S.mode === "training" ? opt("training", tr("Test sales (training)")) : null].filter(Boolean), "source"),
      sel("tk-status", tr("Status"), f.status, [opt("", tr("Any status")), opt("posted", tr("Posted")), opt("void", tr("Void"))], "status")),
    el("div", { id: "tk-body" }))));
  tkDays();
  renderTkList();
  loadTickets();
}
// The state of a ticket (its row, or the ticket itself): a tag only for what stands out (void, a test sale, a difference
// from Colibri); "Posted" is plain text.
// What the database wrote when it compared the ticket with the Colibri export (db/functions/pos_check_colibri.sql, in
// English): in the language on screen, each sum kept on one line.
function colibriNote(note) {
  const text = LANG !== "ru" ? note : note.replace(/(^|; )(pieces|total): till (.*?), Colibri (?=\S)/g, (m, at, what, ours) =>
    at + (what === "total" ? "сумма" : "изделия") + ": касса " + ours + ", Colibri ").replace(/(касса|Colibri) none(?=[,;]|$)/g, "$1 нет");
  return text.replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0");
}
function tkStatus(t) {
  return [t.status === "void" ? el("span", { class: "tag alert", text: tr("VOIDED") })
    : t.source === "training" ? el("span", { class: "tag info", text: tr("Training") }) : el("span", { class: "tk-posted", text: tr("Posted") }),
    t.colibri_check === "differs" ? el("span", { class: "tag alert tk-diff", text: tr("Differs from Colibri") }) : null].filter(Boolean);
}
// Colibri tickets carry a date only (stored as midnight UTC), so their "time" would be a fake 05:00.
const tkWhen = (iso, source) => source === "colibri" ? fmtDate(iso) : fmtStamp(iso);
// Drawn again after every answer: the button or the ticket that had the keyboard focus gets it back.
function renderTkList() {
  const box = $("#tk-body");
  if (box && S.tk) drawInside(box, () => box.replaceChildren(...tkListParts(S.tk)));
}
function tkListParts(tk) {
  const d = tk.data;
  if (tk.err) return [errorPanel(tr("The list of tickets could not be read."), tk.err, { id: "tk-err", kids: tryAgain("tk-again", loadTickets) })];
  if (!d) return [el("p", { class: "loading", text: tr("Loading tickets…") })];
  const pages = Math.max(1, Math.ceil(d.count / (d.page_size || 50)));
  const sumParts = [el("b", { text: pl(d.count, "ticket") })];
  if (d.void_count) sumParts.push(" · ", el("span", { text: tr("{n} void", { n: d.void_count }) }));
  sumParts.push(" · ", el("span", { class: "money", text: tr("net {x} so'm", { x: fmtUZS(d.net_total) }) }));
  if (tk.busy) sumParts.push(" · ", el("span", { class: "small", text: tr("Searching…") }));
  // what was asked for, in words: on paper only, where the fields are not printed
  const f = tk.f, asked = [(f.from ? fmtDate(f.from) : "…") + " – " + (f.to ? fmtDate(f.to) : "…"), blank(f.q) ? null : "«" + f.q.trim() + "»", sellerName(f.seller),
    f.source ? tr(f.source === "training" ? "Test sales (training)" : SOURCE_LABEL[f.source]) : null, f.status ? tr(f.status === "void" ? "Void" : "Posted") : null];
  const out = [tk.test ? el("p", { class: "tk-train-note", text: tr("Test sales are listed apart: nothing in them is real.") }) : null,
    el("p", { class: "tk-asked", text: asked.filter((x) => !blank(x)).join(" · ") }), el("div", { class: "tk-sum", id: "tk-sum", "aria-live": "polite" }, ...sumParts)].filter(Boolean);
  if (!d.rows.length) {
    const first = tkFirst(), other = Object.keys(first).some((k) => String(f[k] || "").trim() !== first[k]);
    return out.concat(el("div", { class: "tk-pad tk-none", id: "tk-none" }, el("p", { class: "h2", text: tr("No ticket matches.") }), el("p", { text: tr("Change the dates or the filters.") }),
      other ? el("button", { type: "button", class: "btn", id: "tk-clear", onclick: tkClear }, tr("Clear filters")) : null));
  }
  const cols = [["Ticket", "tk-numcell"], ["Date", "tk-date"], ["Items", "tk-items"], ["Client", "tk-client"], ["Seller", "tk-seller"],
    ["Source", "tk-src"], ["Status", "tk-st"], ["Net", "tk-net r"]];
  const name = (text) => el("span", { class: "item", text });
  const td = (i, ...kids) => el("td", { class: cols[i][1], "data-label": tr(cols[i][0]) }, kids);
  out.push(el("div", { class: "tk-scroll" }, el("table", { class: "tbl tk-list", id: "tk-list", "aria-label": tr("Tickets") },
    el("thead", {}, el("tr", {}, cols.map(([h, c]) => el("th", { scope: "col", class: "tk-h " + c, text: tr(h) })))),
    el("tbody", {}, d.rows.map((r) => {
      const href = "#/ticket/" + encodeURIComponent(r.ticket_id);
      return el("tr", { class: "tk-row" + (r.status === "void" ? " is-void" : ""), onclick: (ev) => { if (!ev.target.closest("a")) location.hash = href; } },
        el("th", { scope: "row", class: "tk-numcell" }, el("a", { class: "tk-no" + shortNo(shownNo(r)), href, "data-id": r.ticket_id, text: shownNo(r) }), otherNo(r)),
        td(1, el("span", { text: fmtDate(r.sold_at) + (r.source === "colibri" ? "" : ",") }), r.source === "colibri" ? null : [" ", el("span", { text: fmtTime(r.sold_at) })]),
        td(2, r.items ? name(r.items) : "—"),
        td(3, r.client_name ? name(r.client_name) : (r.walk_in ? walkInText() : r.client_id || "—")),
        td(4, sellerName(r.seller) || "—"),
        td(5, tr(SOURCE_LABEL[r.source] || r.source)),
        td(6, el("div", { class: "tk-tags" }, tkStatus(r))),
        td(7, el("span", { class: "money", text: fmtUZS(r.net) })));
    })))));
  if (pages > 1) {
    const pg = (p) => { tk.page = p; loadTickets(); };
    out.push(el("div", { class: "tk-pager" },
      el("button", { type: "button", class: "btn", id: "tk-newer", disabled: tk.page <= 1 ? true : null, onclick: () => pg(tk.page - 1) }, tr("← Newer")),
      el("span", { class: "small", text: tr("Page {p} of {n}", { p: tk.page, n: pages }) }),
      el("button", { type: "button", class: "btn", id: "tk-older", disabled: tk.page >= pages ? true : null, onclick: () => pg(tk.page + 1) }, tr("Older →"))));
  }
  return out;
}

/* ------------------------------------------------------------- one ticket */
// The ticket's way out. Opened from another tool's page (a client's purchase in the CRM, a piece in the Inventory, a
// model in the Catalogue): Back returns there and says so (ui/back.js). Otherwise, and once the person has moved on
// inside the till, the list of tickets.
// A person with the post right alone (no ticket list) goes back to the sale instead (wave 4.2b).
function ticketBack() {
  const home = S.rights.view ? "#/tickets" : "#/sale";
  if (!kitBackHere()) return el("a", { class: "btn", href: home, text: tr(S.rights.view ? "← Tickets" : "← New sale") });
  return el("button", { type: "button", class: "btn", id: "tk-back", onclick: () => { kitBackGo(LANG).then((went) => { if (!went && !kitBackHere()) go(home); }); } },
    "← " + kitBackLabel(LANG));
}
// The client of a ticket, as a link to the client's page in the CRM for a person who may open it; that page's Back
// returns to the ticket.
function ticketClient(t, text) {
  if (blank(text) || blank(t.client_id) || !S.rights.crm || typeof kitHubAllowed !== "function" || !kitHubAllowed("crm")) return text;
  const href = kitToolHref("crm", "#" + encodeURIComponent(t.client_id));
  if (!href) return text;
  return kitBackLink(el("a", { class: "tk-client-link", href, title: tr("Opens the client's card in the CRM") }, text),
    { from: TOOL_ID, thing: "ticket", lang: () => LANG, before: beforeLeave });
}
async function renderTicket(main, id) {
  // wave 4.2b (backlog 17): the post right alone opens a ticket too (the CRM's "Ticket" button points here)
  if (!S.rights.view && !S.rights.post) { main.append(el("div", { class: "notice", text: tr("Your account cannot look up sales.") })); return; }
  const wrap = screenBox("screen-ticket", false);
  main.append(wrap);
  S.rcLang = null;                                // a reprint starts in the screen language
  await readTicket(wrap, id);
}
// Not read: why, and Try again (not for a number that does not exist).
function ticketNotRead(wrap, id, e) {
  if (!wrap.isConnected) return;
  drawInside(wrap, () => wrap.replaceChildren(
    el("div", { class: "screen-head" }, el("h1", { class: "title", text: tr("Ticket") }), el("div", { class: "aside" }, ticketBack())),
    e.status === 404 ? frame(null, null, el("p", { class: "form-err tk-pad", role: "alert", text: tr("No ticket with that reference.") }))
      : errorPanel(tr("The ticket could not be read."), e.message, { id: "ticket-err", kids: tryAgain("ticket-again", () => readTicket(wrap, id)) })));
}
// One ticket. An answer without it (an empty body) is no answer: never drawn, and never put over the one on the page.
async function askTicket(id) {
  const doc = await api("ticket", { ticket_id: id, lang: rcLangFor(id) });
  if (!doc || !doc.ticket) throw new Error(tr("The answer could not be read."));
  return doc;
}
async function readTicket(wrap, id) {
  drawInside(wrap, () => wrap.replaceChildren(frame(null, null, el("p", { class: "loading", text: tr("Loading…") }))));
  let doc;
  try { doc = await askTicket(id); }
  catch (e) { ticketNotRead(wrap, id, e); return; }
  if (!wrap.isConnected) return;
  drawInside(wrap, () => drawTicket(wrap, doc, { receipt: false, voidOpen: false, reason: "", err: null, bad: false, note: null, compare: false }));
}
// ui: what is open and typed on the ticket. err stands over the button of the void form; bad: it is about the reason itself, so
// its field is marked; note stands over the whole ticket.
function drawTicket(wrap, doc, ui) {
  const t = doc.ticket, lines = doc.lines || [], pays = doc.payments || [];
  const mine = ours(t), voided = t.status === "void";
  const canVoid = mine && !voided && S.rights.void;
  const total = docTotal(lines);
  const redraw = () => drawInside(wrap, () => drawTicket(wrap, doc, ui));   // the button pressed keeps the keyboard focus
  const kv = (k, v, long) => blank(v) ? null : el("div", { class: "kv" + (long ? " long" : "") }, el("dt", { text: tr(k) }), el("dd", {}, v));
  // a training sale with a new client is a Walk-in that keeps the typed name (client_raw, Clients right only; wave 4.2b)
  const client = doc.client_name ? doc.client_name + (t.client_id ? " · " + t.client_id : "")
    : t.walk_in ? walkInText() + (t.source === "training" && !blank(t.client_raw) ? " · " + t.client_raw : "") : (t.client_id || t.client_raw || null);
  const lineRow = (l) => {
    const refund = l.kind === "refund";
    const sign = (n) => (n === null || n === undefined || n === "") ? null : (refund ? -Math.abs(Number(n)) : Number(n));
    return el("li", { class: "tl-row" + (refund ? " refund" : "") },
      el("div", { class: "tl-info" },
        el("div", { class: "tl-title" }, [l.brand_raw, l.item_name].filter(Boolean).join(" · ") || l.article || "—",
          refund ? el("span", { class: "tag line", text: tr("Refund") }) : null),
        el("div", { class: "tl-meta" }, [l.serial_raw, l.article, l.size ? tr("size {s}", { s: l.size }) : null, l.seller ? tr("Seller: {s}", { s: sellerName(l.seller) }) : null]
          .filter(Boolean).join(" · "))),
      el("div", { class: "tl-price money" }, fmtUZS(sign(l.price_current)),
        Number(l.discount_pct) ? el("small", { text: " −" + pctText(l.discount_pct) + "%" }) : null),
      el("div", { class: "tl-net money", text: fmtUZS(sign(l.net)) }));
  };
  const payText = payLabel;                       // a Visa card is stored as method "visa" (UX-03 F3)
  const actions = [];
  if (mine && t.receipt_text) actions.push(el("button", { type: "button", class: "btn", id: "show-receipt", "aria-expanded": ui.receipt ? "true" : "false",
    onclick: () => { ui.receipt = !ui.receipt; redraw(); } }, tr(ui.receipt ? "Hide the receipt" : "Receipt")));
  // U1-1: while a sale with unknown status is being checked, any ticket can be laid beside it
  const subj = checkingSubject();
  if (subj) actions.push(el("button", { type: "button", class: "btn", id: "compare", "aria-expanded": ui.compare ? "true" : "false",
    onclick: () => { ui.compare = !ui.compare; redraw(); } }, tr(ui.compare ? "Hide the comparison" : "Compare with this sale")));
  // UX-03 screenshot a: from a ticket opened while checking, straight back to the sale being checked
  if (subj) actions.push(el("button", { type: "button", class: "btn", id: "tk-back-sale", onclick: () => backToSubject(subj) }, tr("Back to the sale")));
  // the muted red is for the last button of the question (kitConfirm) only
  const to = (sel) => { const n = $(sel, wrap); if (n) n.focus(); };
  if (canVoid && !ui.voidOpen) actions.push(el("button", { type: "button", class: "btn", id: "void",
    onclick: () => { ui.voidOpen = true; ui.err = null; ui.bad = false; redraw(); to("#void-reason"); } }, voidVerb()));
  const submitVoid = async () => {
    const reason = ui.reason.trim();
    if (!reason) { ui.err = tr("Write the reason for the void."); ui.bad = true; redraw(); to("#void-reason"); return; }
    // the list of what changes: the ticket and its total as on the page, and (not for a test sale) the pieces back in stock
    const changes = [{ label: tr("Ticket"), becomes: shownNo(t) }, { label: tr("Total"), becomes: fmtUZS(total) + " " + tr("so'm") }];
    if (t.source !== "training") changes.push({ label: tr("Back in stock"), becomes: pl(lines.filter((l) => l.kind !== "refund").length, "piece") });
    const yes = await kitConfirm({ title: tr("Void {no}?", { no: shownNo(t) }),
      body: [tr(t.source === "training" ? "A test sale: nothing real changes." : "Its pieces go back in stock and the client's purchase is taken off the CRM record."),
        tr("Reason: {r}", { r: reason })],
      changes, ok: tr("Void this sale"), danger: true, lang: LANG });
    if (!yes) return;
    if (ui.err) { ui.err = null; ui.bad = false; redraw(); }     // of the time before
    const about = "void " + t.ticket_id;
    try { await api("void", { ticket_id: t.ticket_id, reason }); }
    catch (e) {
      if (e.status === 401) return;
      let said = e.message;
      if (e.status === 409 && wrap.isConnected) {  // it is not what this page shows (voided on another till): read again
        const now = await askTicket(t.ticket_id).catch(() => null);
        if (now) Object.assign(doc, now);
        else said += (/[.!?]$/.test(said) ? " " : ". ") + tr("The ticket could not be read again, so this page may be out of date.");
        if (now && now.ticket.status === "void") { ui.voidOpen = false; ui.note = e.message; }
      }
      if (!wrap.isConnected) {                     // the person is somewhere else by now: a notice, with the ticket's number
        const no = shownNo(t);
        if (!S.locked) toast(notKnown(e) ? notKnownText(e, tr("It is not known whether ticket {no} was voided. Look at it in Tickets before you do it again.", { no }))
          : tr("The void of {no} was refused: {why}", { no, why: e.message }), true, about);
        return;
      }
      if (!ui.note) ui.err = notKnown(e) ? notKnownText(e, tr("It is not known whether the ticket was voided. Look at it in Tickets before you do it again.")) : said;
      redraw();
      return;
    }
    toast(tr("{no} voided.", { no: shownNo(t) }), false, about);
    let now;
    try { now = await askTicket(t.ticket_id); }
    catch (e) { if (e.status !== 401) ticketNotRead(wrap, t.ticket_id, e); return; }     // it is void: never shown as posted again
    if (!wrap.isConnected) return;
    Object.assign(doc, now);
    ui.voidOpen = false; ui.err = null;
    redraw();
  };
  const status = tkStatus(t);
  const facts = el("dl", { class: "tk-meta" },
    kv("Date", tkWhen(t.sold_at, t.source)),
    kv("Source", tr(SOURCE_LABEL[t.source] || t.source)),
    kv("Seller", sellerName(t.seller)),
    kv("Entered by", t.entered_by ? who(t.entered_by) : null),
    kv("Client", ticketClient(t, client), true),
    t.source === "delardi" || t.source === "training" ? kv("Till ticket no.", t.ticket_no) : null,
    kv("Colibri receipt no.", t.colibri_no),
    kv("Era receipt no.", t.fiscal_ref),
    kv("Discount reason", t.discount_reason, true),        // typed for a discount above 10% (wave 4.2a); not on the receipt
    S.rights.crm ? kv("Note", t.note, true) : null,         // wave 4.2b: a note can name a client: Clients right only (the service leaves it out too)
    t.colibri_check ? kv("Colibri export", t.colibri_check === "matched" ? tr("Same pieces and total as in Colibri")
      : tr("Differs from Colibri") + (t.colibri_note ? ": " + colibriNote(t.colibri_note) : ""), true) : null,
    voided ? kv("Void reason", t.void_reason, true) : null,
    voided ? kv("Voided by", [t.voided_by ? who(t.voided_by) : null, t.voided_at ? tkWhen(t.voided_at) : null].filter(Boolean).join(", "), true) : null);
  const voidForm = !ui.voidOpen ? null : el("form", { class: "void-form", id: "void-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); submitVoid(); } },
    el("label", { for: "void-reason", class: "lbl", text: tr("Why is this sale being voided?") }),
    el("textarea", { id: "void-reason", rows: "3", maxlength: "500", value: ui.reason, "aria-invalid": ui.bad ? "true" : null, "aria-describedby": ui.err ? "void-err" : null,
      oninput: (ev) => { ui.reason = ev.target.value; if (ui.bad && ui.reason.trim()) { ui.err = null; ui.bad = false; const x = $("#void-err"); if (x) x.remove(); ev.target.removeAttribute("aria-invalid"); ev.target.removeAttribute("aria-describedby"); } } }),
    ui.err ? el("p", { class: "form-err", id: "void-err", role: "alert", text: ui.err }) : null,
    el("p", { class: "small", text: tr("Cancel the fiscal receipt in Era as well.") }),
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn primary", id: "void-go" }, tr("Void this sale")),
      el("button", { type: "button", class: "btn subtle", id: "void-cancel", onclick: () => { ui.voidOpen = false; ui.err = null; ui.bad = false; redraw(); to("#void"); } }, tr("Cancel"))));
  // what was sold and paid, and beside it (from 900 px) the facts and what can be done; the receipt and the comparison
  // are frames of their own under both. replaceChildren would print a null as "null": filter(Boolean)
  wrap.replaceChildren(...[
    el("div", { class: "screen-head" },
      el("h1", { class: "title", text: shownNo(t) }),
      el("span", { class: "tk-status" }, status),
      el("div", { class: "aside" }, ticketBack())),
    ui.note ? errorPanel(tr("The ticket was changed after you opened it."), ui.note, { id: "ticket-changed" }) : null,
    t.source === "training" ? el("p", { class: "tk-train-note", text: tr("Test sales are listed apart: nothing in them is real.") }) : null,
    voided && mine ? el("p", { class: "notice era-reminder", id: "era-reminder", role: "note", text: tr("Cancel the fiscal receipt in Era as well.") }) : null,
    el("div", { class: "tk-two" },
      frame(tr("Items"), { class: "tk-sold" },
        el("ol", { class: "tl-lines" }, lines.map(lineRow)),
        el("div", { class: "tl-pays" }, el("h3", { class: "lbl", text: tr("Payments") }),
          pays.length ? pays.map((p) => el("div", { class: "tl-pay" }, el("span", { text: payText(p) }), el("span", { class: "money", text: fmtUZS(p.amount) })))
            : el("p", { class: "small", text: "—" })),
        el("div", { class: "total" }, el("div", { class: "t-l", text: tr("Total") }),
          el("div", { class: "keynum" }, fmtUZS(total), el("small", { text: tr("so'm") })))),
      frame(tr("About the ticket"), { class: "tk-facts" }, facts,
        mine ? null : el("p", { class: "ro-note", text: tr("From Colibri — read-only.") }),
        voidForm,
        actions.length ? el("div", { class: "tk-actions" }, actions) : null)),
    subj && ui.compare ? compareTable(subj, doc) : null,
    ui.receipt && t.receipt_text ? el("section", { class: "frame tk-receipt", "aria-label": tr("Receipt") },
      el("article", { class: "receipt", "aria-label": shownNo(t) },
        el("div", { class: "rc-mast" }, el("img", { src: LOGO_WORDMARK, alt: "Delardi" })),
        el("div", { class: "rc-body" }, receiptLines(t.receipt_text), el("img", { class: "rc-mono", src: LOGO_MONO, alt: "" }))),
      el("div", { class: "receipt-actions" },
        rcLangSwitch(t.ticket_id, async (code) => {
          try {
            const fresh = await api("ticket", { ticket_id: t.ticket_id, lang: code });
            if (!wrap.isConnected) return;
            Object.assign(doc, fresh); redraw();
          } catch (e) { if (e.status !== 401) toast(e.message, true); }
        }),
        el("button", { type: "button", class: "btn", onclick: () => window.print() }, tr("Print")))) : null,
  ].filter(Boolean));
}
