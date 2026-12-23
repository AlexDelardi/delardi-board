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
  "{n} void": "аннулировано: {n}",
  "net {x} so'm": "нетто {x} сум",
  "Date": "Дата",
  "Ticket": "Чек",
  "Items": "Изделия",
  "Net": "Нетто",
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
});
PL.ticket = { en: ["ticket", "tickets"], ru: ["чек", "чека", "чеков"] };
// "Void" is the state in RU ("Аннулирован": the list's filter, the comparison), so the button that voids has its own word.
const voidVerb = () => (LANG === "ru" ? "Аннулировать" : "Void");
const SOURCE_LABEL = { colibri: "Colibri", delardi: "This till", training: "Training" };
const ours = (t) => t.source === "delardi" || t.source === "training";
const tkToday = (back) => new Date(Date.now() + 5 * 3600e3 - (back || 0) * 86400e3).toISOString().slice(0, 10);   // Tashkent

/* -------------------------------------------------------------------- list */
S.tk = null;
// A till sale has two numbers once it carries its Colibri receipt's: the one it goes by, and this, the other one.
function otherNo(r) {
  if (!r.colibri_no) return null;
  const text = shownNo(r) === r.colibri_no ? tr("Till {n}", { n: r.ticket_no }) : tr("Colibri {n}", { n: r.colibri_no });
  return el("span", { class: "tk-no2 small", text });
}
function tkState() {
  if (!S.tk) S.tk = { f: { q: "", from: tkToday(29), to: tkToday(0), seller: "", source: "", status: "" }, page: 1, data: null, err: null, seq: 0 };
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
  tk.busy = true; renderTkList();
  try {
    const r = await api("tickets", { filters: tkFilters() });
    if (seq !== tk.seq) return;
    tk.data = r; tk.err = null;
  } catch (e) {
    if (seq !== tk.seq) return;
    tk.err = e.message;
  }
  tk.busy = false;
  renderTkList();
}
function tkSet(patch) { Object.assign(S.tk.f, patch); S.tk.page = 1; loadTickets(); }
let tkTimer = null;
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
  const date = (id, label, key) => el("label", { class: "tk-date-f" }, el("span", { text: tr(label) }),
    el("input", { type: "date", id, value: f[key], onchange: (ev) => tkSet({ [key]: ev.target.value }) }));
  main.append(el("section", { class: "sheet wide", id: "screen-tickets" },
    el("div", { class: "sheet-head" }, el("h1", { text: tr("Tickets") })),
    checkBand(),                                   // U1-1: the sale with unknown status being checked, and Back to it
    el("div", { class: "tk-filters" },
      el("div", { class: "tk-q" }, q),
      date("tk-from", "From", "from"), date("tk-to", "To", "to"),
      sel("tk-seller", tr("Seller"), f.seller, [opt("", tr("All sellers"), f.seller), ...((S.ref && S.ref.sellers) || []).map((x) => opt(x, x, f.seller))], "seller"),
      sel("tk-source", tr("Source"), f.source, [opt("", tr("All sources")), opt("colibri", tr("Colibri")), opt("delardi", tr("This till")),
        S.mode === "training" ? opt("training", tr("Test sales (training)")) : null].filter(Boolean), "source"),
      sel("tk-status", tr("Status"), f.status, [opt("", tr("Any status")), opt("posted", tr("Posted")), opt("void", tr("Void"))], "status")),
    f.source === "training" ? el("p", { class: "tk-train-note", text: tr("Test sales are listed apart: nothing in them is real.") }) : null,
    el("div", { id: "tk-body" })));
  renderTkList();
  loadTickets();
}
// Status tag: void alert, a test sale card-filled, otherwise navy (the till's "Posted" is the mockup's "Sold").
function tkStatus(status, source) {
  if (status === "void") return el("span", { class: "tag alert", text: tr("VOIDED") });
  if (source === "training") return el("span", { class: "tag info", text: tr("Training") });
  return el("span", { class: "tag act", text: tr("Posted") });
}
// Colibri tickets carry a date only (stored as midnight UTC), so their "time" would be a fake 05:00.
const tkWhen = (iso, source) => source === "colibri" ? fmtDate(iso) : fmtDate(iso) + " " + fmtTime(iso);
function renderTkList() {
  const box = $("#tk-body");
  if (!box || !S.tk) return;
  const tk = S.tk, d = tk.data;
  box.innerHTML = "";
  if (tk.err) { box.append(el("p", { class: "form-err tk-pad", role: "alert", text: tk.err })); return; }
  if (!d) { box.append(el("p", { class: "loading", text: tr("Loading tickets…") })); return; }
  const pages = Math.max(1, Math.ceil(d.count / (d.page_size || 50)));
  const sumParts = [el("b", { text: pl(d.count, "ticket") })];
  if (d.void_count) sumParts.push(" · ", el("span", { text: tr("{n} void", { n: d.void_count }) }));
  sumParts.push(" · ", el("span", { class: "money", text: tr("net {x} so'm", { x: fmtUZS(d.net_total) }) }));
  if (tk.busy) sumParts.push(" · ", el("span", { class: "small", text: tr("Searching…") }));
  box.append(el("div", { class: "tk-sum", id: "tk-sum", "aria-live": "polite" }, ...sumParts));
  if (!d.rows.length) { box.append(el("p", { class: "small tk-pad", text: tr("No ticket matches.") })); return; }
  const cols = [["Ticket", "tk-numcell"], ["Date", "tk-date"], ["Items", "tk-items"], ["Client", "tk-client"], ["Seller", "tk-seller"],
    ["Source", "tk-src"], ["Status", "tk-st"], ["Net", "tk-net r"]];
  box.append(el("div", { class: "tk-scroll" }, el("table", { class: "tbl tk-list", id: "tk-list", "aria-label": tr("Tickets") },
    el("thead", {}, el("tr", {}, cols.map(([h, c]) => el("th", { scope: "col", class: "tk-h " + c, text: tr(h) })))),
    el("tbody", {}, d.rows.map((r) => {
      const href = "#/ticket/" + encodeURIComponent(r.ticket_id);
      return el("tr", { class: "tk-row" + (r.status === "void" ? " is-void" : ""), onclick: (ev) => { if (!ev.target.closest("a")) location.hash = href; } },
        el("td", { class: "tk-numcell" }, el("a", { class: "tk-no", href, text: shownNo(r) }), otherNo(r),
          r.colibri_check === "differs" ? el("span", { class: "tag alert tk-diff", text: tr("Differs from Colibri") }) : null),
        el("td", { class: "tk-date" }, el("span", { text: fmtDate(r.sold_at) }), r.source === "colibri" ? null : [" ", el("span", { text: fmtTime(r.sold_at) })]),
        el("td", { class: "tk-items", text: r.items || "—" }),
        el("td", { class: "tk-client", text: r.client_name || (r.walk_in ? walkInText() : r.client_id || "—") }),
        el("td", { class: "tk-seller", text: r.seller || "—" }),
        el("td", { class: "tk-src", text: tr(SOURCE_LABEL[r.source] || r.source) }),
        el("td", { class: "tk-st" }, tkStatus(r.status, r.source)),
        el("td", { class: "tk-net r money", text: fmtUZS(r.net) }));
    })))));
  if (pages > 1) {
    const pg = (p) => { tk.page = p; loadTickets(); };
    box.append(el("div", { class: "tk-pager" },
      el("button", { type: "button", class: "btn", disabled: tk.page <= 1 ? true : null, onclick: () => pg(tk.page - 1) }, tr("← Newer")),
      el("span", { class: "small", text: tr("Page {p} of {n}", { p: tk.page, n: pages }) }),
      el("button", { type: "button", class: "btn", disabled: tk.page >= pages ? true : null, onclick: () => pg(tk.page + 1) }, tr("Older →"))));
  }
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
  return kitBackLink(el("a", { class: "tk-client-link", href, title: tr("Opens the client's card in the Client Instrument") }, text),
    { from: TOOL_ID, thing: "ticket", lang: () => LANG, before: beforeLeave });
}
async function renderTicket(main, id) {
  // wave 4.2b (backlog 17): the post right alone opens a ticket too (the CRM's "Ticket" button points here)
  if (!S.rights.view && !S.rights.post) { main.append(el("div", { class: "notice", text: tr("Your account cannot look up sales.") })); return; }
  const wrap = el("section", { class: "sheet", id: "screen-ticket" }, el("p", { class: "loading", text: tr("Loading…") }));
  main.append(wrap);
  S.rcLang = null;                                // a reprint starts in the screen language
  let doc;
  try { doc = await api("ticket", { ticket_id: id, lang: rcLangFor(id) }); }
  catch (e) {
    if (!wrap.isConnected) return;
    wrap.innerHTML = "";
    wrap.append(el("div", { class: "sheet-head" }, el("h1", { text: tr("Ticket") }),
      el("div", { class: "aside" }, ticketBack())),
      el("p", { class: "form-err tk-pad", role: "alert", text: e.status === 404 ? tr("No ticket with that reference.") : e.message }));
    return;
  }
  if (!wrap.isConnected) return;
  wrap.innerHTML = "";                            // the "Loading…" line goes
  drawTicket(wrap, doc, { receipt: false, voidOpen: false, reason: "", err: null, compare: false });
}
function drawTicket(wrap, doc, ui) {
  const t = doc.ticket, lines = doc.lines || [], pays = doc.payments || [];
  const mine = ours(t), voided = t.status === "void";
  const canVoid = mine && !voided && S.rights.void;
  const total = docTotal(lines);
  const redraw = () => { wrap.innerHTML = ""; drawTicket(wrap, doc, ui); };
  const kv = (k, v) => blank(v) ? null : el("div", { class: "kv" }, el("dt", { text: tr(k) }), el("dd", {}, v));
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
        el("div", { class: "tl-meta" }, [l.serial_raw, l.article, l.size ? tr("size {s}", { s: l.size }) : null, l.seller ? tr("Seller: {s}", { s: l.seller }) : null]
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
  if (canVoid && !ui.voidOpen) actions.push(el("button", { type: "button", class: "btn danger", id: "void",
    onclick: () => { ui.voidOpen = true; ui.err = null; redraw(); const r = $("#void-reason"); if (r) r.focus(); } }, voidVerb()));
  const submitVoid = async () => {
    const reason = ui.reason.trim();
    if (!reason) { ui.err = tr("Write the reason for the void."); redraw(); return; }
    // the list of what changes: the ticket and its total as on the page, and (not for a test sale) the pieces back in stock
    const changes = [{ label: tr("Ticket"), becomes: shownNo(t) }, { label: tr("Total"), becomes: fmtUZS(total) + " " + tr("so'm") }];
    if (t.source !== "training") changes.push({ label: tr("Back in stock"), becomes: pl(lines.filter((l) => l.kind !== "refund").length, "piece") });
    const yes = await kitConfirm({ title: tr("Void {no}?", { no: shownNo(t) }),
      body: [tr(t.source === "training" ? "A test sale: nothing real changes." : "Its pieces go back in stock and the client's purchase is taken off the CRM record."),
        tr("Reason: {r}", { r: reason })],
      changes, ok: tr("Void this sale"), danger: true, lang: LANG });
    if (!yes) return;
    try {
      await api("void", { ticket_id: t.ticket_id, reason });
      toast(tr("{no} voided.", { no: shownNo(t) }));
      const fresh = await api("ticket", { ticket_id: t.ticket_id, lang: rcLangFor(t.ticket_id) });
      if (!wrap.isConnected) return;
      Object.assign(doc, fresh);
      ui.voidOpen = false; ui.err = null;
      redraw();
    } catch (e) {
      if (e.status === 401) return;
      ui.err = e.message; redraw();
    }
  };
  // Node.append would print a null as "null": the optional parts go through filter(Boolean)
  wrap.append(...[
    el("div", { class: "sheet-head" },
      el("h1", { text: shownNo(t) }),
      el("span", { class: "tk-status" }, tkStatus(t.status, t.source)),
      el("div", { class: "aside" }, ticketBack())),
    t.source === "training" ? el("p", { class: "tk-train-note", text: tr("Test sales are listed apart: nothing in them is real.") }) : null,
    el("dl", { class: "tk-meta" },
      kv("Date", tkWhen(t.sold_at, t.source)),
      kv("Source", tr(SOURCE_LABEL[t.source] || t.source)),
      kv("Seller", t.seller),
      kv("Client", ticketClient(t, client)),
      kv("Entered by", t.entered_by ? who(t.entered_by) : null),
      t.source === "delardi" || t.source === "training" ? kv("Till ticket no.", t.ticket_no) : null,
      kv("Colibri receipt no.", t.colibri_no),
      kv("Era receipt no.", t.fiscal_ref),
      kv("Discount reason", t.discount_reason),        // typed for a discount above 10% (wave 4.2a); not on the receipt
      S.rights.crm ? kv("Note", t.note) : null,         // wave 4.2b: a note can name a client: Clients right only (the service leaves it out too)
      t.colibri_check ? kv("Colibri export", t.colibri_check === "matched" ? tr("Same pieces and total as in Colibri")
        : tr("Differs from Colibri") + (t.colibri_note ? ": " + t.colibri_note : "")) : null,
      voided ? kv("Void reason", t.void_reason) : null,
      voided ? kv("Voided by", [t.voided_by ? who(t.voided_by) : null, t.voided_at ? tkWhen(t.voided_at) : null].filter(Boolean).join(", ")) : null),
    !mine ? el("p", { class: "ro-note", text: tr("From Colibri — read-only.") }) : null,
    voided && mine ? el("p", { class: "notice era-reminder", id: "era-reminder", role: "note", text: tr("Cancel the fiscal receipt in Era as well.") }) : null,
    el("ol", { class: "tl-lines" }, lines.map(lineRow)),
    el("div", { class: "tl-foot" },
      el("div", { class: "tl-pays" }, el("h5", { text: tr("Payments") }),
        pays.length ? pays.map((p) => el("div", { class: "tl-pay" }, el("span", { text: payText(p) }), el("span", { class: "money", text: fmtUZS(p.amount) })))
          : el("p", { class: "small", text: "—" })),
      el("div", { class: "total" }, el("div", { class: "t-l", text: tr("Total") }),
        el("div", { class: "keynum" }, fmtUZS(total), el("small", { text: tr("so'm") })))),
    ui.voidOpen ? el("form", { class: "void-form", id: "void-form", onsubmit: (ev) => { ev.preventDefault(); submitVoid(); } },
      el("label", { for: "void-reason", class: "lbl", text: tr("Why is this sale being voided?") }),
      el("textarea", { id: "void-reason", rows: "3", maxlength: "500", value: ui.reason, oninput: (ev) => { ui.reason = ev.target.value; if (ui.err && ui.reason.trim()) { ui.err = null; const x = $("#void-form .form-err"); if (x) x.remove(); } } }),
      ui.err ? el("p", { class: "form-err", role: "alert", text: ui.err }) : null,
      el("p", { class: "small", text: tr("Cancel the fiscal receipt in Era as well.") }),
      el("div", { class: "form-actions" },
        el("button", { type: "submit", class: "btn danger", id: "void-go" }, tr("Void this sale")),
        el("button", { type: "button", class: "btn subtle", onclick: () => { ui.voidOpen = false; ui.err = null; redraw(); } }, tr("Cancel")))) : null,
    actions.length ? el("div", { class: "tk-actions" }, actions) : null,
    subj && ui.compare ? compareTable(subj, doc) : null,
    ui.receipt && t.receipt_text ? el("div", { class: "tk-receipt" },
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
