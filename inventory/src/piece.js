/* ===========================================================================
   Stock — the piece page (#/piece/<id>, full width, as the Catalogue's design
   page) and the four state changes (spec 2026-11-16; Wave 3 slice 3: the page
   replaced the right-hand panel). renderPiecePage(main, id) is the route;
   showPiece(id) starts it and asks stock-api `piece`; closePiece() drops it
   and anything in it; pieceBack() is its Back. Changes (Reserve, Marketing,
   Damaged, Back in stock) go through an inline form, the kit's kitConfirm and
   `set_state`; the page then redraws from the answer. Every late answer checks
   S.locked and whether this piece is still the one on screen before it draws.
   S.pc = { id, d (the detail), err, notice, form: { state, v: {…}, err, busy }, state (its history entry's) }
   ========================================================================= */
Object.assign(RU, {
  "Back": "Назад",
  "This piece was not found.": "Изделие не найдено.",
  "since {d}": "с {d}",
  "Colour": "Цвет",
  "First seen": "Впервые в базе",
  "Hold": "Резерв и маркетинг",
  "Damage": "Повреждение",
  "Client": "Клиент",
  "Until": "До",
  "Reserve": "Резервировать",
  "Back in stock": "Вернуть в наличие",
  "Client reference": "Номер клиента",
  "Hold until": "Держать до",
  "Return date": "Дата возврата",
  "Who has it and why": "У кого и зачем",
  "What is wrong": "Что не так",
  "Save": "Сохранить",
  "History": "История",
  "Open reviews": "Открытые проверки",
  "Sales": "Продажи",
  "Raised {d}": "Выявлено {d}",
  "Ticket {n}": "Чек {n}",
  "Void": "Аннулирован",
  "Refund": "Возврат",
  "Who bought it": "Кто купил",
  "Sold once": "Продано 1 раз",
  "Sold {n} times": "Продано {n} раз",
  "this design, all colours": "эта модель, все цвета",
  "Names are shown to people with access to clients.": "Имена видны тем, у кого есть доступ к клиентам.",
  "This piece": "Это изделие",
  "Return": "Возврат",
  "Related party": "Связанное лицо",
  "Unknown client": "Клиент не указан",
  "size {s}": "размер {s}",
  "{n} pcs": "{n} шт.",
  "No recorded sales of this design yet.": "Продаж этой модели пока нет.",
  "Show all {n}": "Показать все {n}",
  "Show fewer": "Свернуть",
  "Till": "Касса",
  "Training": "Обучение",
  "Sale voided": "Продажа аннулирована",
  "Reserve {s}?": "Резервировать {s}?",
  "Lend {s} to marketing?": "Выдать {s} в маркетинг?",
  "Mark {s} as damaged?": "Отметить {s} как повреждённое?",
  "Return {s} to stock?": "Вернуть {s} в наличие?",
  "Reserved {s}.": "{s}: зарезервировано.",
  "{s} is with marketing.": "{s}: маркетинг.",
  "Marked {s} as damaged.": "{s}: отмечено как повреждённое.",
  "{s} is back in stock.": "{s}: снова в наличии.",
  "Client: {c}": "Клиент: {c}",
  "Until: {d}": "До: {d}",
  "The change was not saved.": "Изменение не сохранено.",
  "Could not open this piece.": "Не удалось открыть изделие.",
  "Missing from the stock export": "Нет в выгрузке остатков",
  "Serial number reused": "Повторное использование серийного номера",
  "Sale conflicts with stock": "Продажа противоречит остаткам",
  "Overdue in transit": "Задерживается в пути",
  "Dropped from incoming": "Выпало из поступлений",
  "First load": "Первичная загрузка",
  "White gold": "Белое золото",
  "Yellow gold": "Жёлтое золото",
  "Rose gold": "Розовое золото",
  "Platinum": "Платина",
  "Silver": "Серебро",
  "Steel": "Сталь",
  "Titanium": "Титан",
  "Ceramic": "Керамика",
  "Diamond": "Бриллиант",
  "Ruby": "Рубин",
  "Sapphire": "Сапфир",
  "Emerald": "Изумруд",
  "Pearl": "Жемчуг",
  // training: transfers between stores
  "Transfer": "Переместить",
  "Receive": "Принять",
  "Cancel transfer": "Отменить перемещение",
  "From": "Откуда",
  "To": "Куда",
  "Send to": "Отправить в",
  "Send": "Отправить",
  "Send {s} to {t}?": "Отправить {s} в «{t}»?",
  "Receive {s} in {t}?": "Принять {s} в «{t}»?",
  "Cancel the transfer of {s}?": "Отменить перемещение {s}?",
  "It goes back to stock in {t}.": "Изделие вернётся в наличие в «{t}».",
  "{s} is on its way to {t}.": "{s}: отправлено в «{t}».",
  "{s} is in stock in {t}.": "{s}: в наличии в «{t}».",
  "The transfer of {s} is cancelled.": "{s}: перемещение отменено.",
  // Arrived: a piece in transit is in the boutique (ops_arrive)
  "Serial number": "Серийный номер",
  "The piece came without its serial number. Enter the one on the piece.": "Изделие пришло без серийного номера. Введите номер, который на изделии.",
  "The piece is in the boutique: it moves to In stock.": "Изделие в бутике: оно переходит в «В наличии».",
  "Mark {s} as arrived?": "Отметить {s} как поступившее?",
  "{s} has arrived and is in stock.": "{s}: поступило, в наличии.",
  "Enter the serial number.": "Введите серийный номер.",
  "This serial number is already on another piece.": "Этот серийный номер уже есть у другого изделия.",
  // what the server says to a change of the piece
  "Write who has it and why.": "Напишите, у кого изделие и зачем.",
  "Write what is wrong.": "Напишите, что не так.",
  "No store with that code.": "Магазина с таким кодом нет.",
  "Only a piece that is in stock can be sent to another store.": "Отправить в другой магазин можно только изделие в наличии.",
  "The piece is already in that store.": "Изделие уже в этом магазине.",
  "This piece is not in transfer.": "Изделие не находится в перемещении.",
  "That change is not possible: the piece has moved meanwhile.": "Это изменение невозможно: статус изделия уже изменился.",
  "Choose the store to send it to.": "Выберите магазин назначения.",
  // why a review was raised (reviewNote)
  "Serial {a} is in the stock file, but it was sold on ticket {b}": "Серийный номер {a} есть в файле остатков, но продан по чеку {b}",
  "This serial was sold or marked Not received before": "Этот серийный номер уже был продан или отмечен «Не получено»",
  "It was sold at the till, but the piece already read “{a}”": "Изделие продано на кассе, но у него уже стояло «{a}»",
  "A refund was entered, but another piece already carries this serial": "Проведён возврат, но этот серийный номер уже у другого изделия",
  "sale": "продажа",
  "refund": "возврат",
  "Ticket {a} sold this piece; its date has moved from {b} to {c}": "Изделие продано по чеку {a}; дата чека изменилась с {b} на {c}",
  "Ticket {a}, line {b}, sold this piece, but it is missing from the sales file": "Изделие продано по чеку {a}, строка {b}, но в файле продаж этой строки нет",
  "Ticket {a}, line {b}, sold this piece, but the sales file now shows serial {c} ({d})": "Изделие продано по чеку {a}, строка {b}, но в файле продаж теперь серийный номер {c} ({d})",
});

// ops_piece_events.reason → words
const REASON_WORDS = {
  initial_load: ["First load", "Первичная загрузка"], arrived: ["Arrived", "Поступило"], shipped: ["Shipped", "Отгружено"], sold: ["Sold", "Продано"],
  refunded: ["Refunded", "Возврат"], reserved: ["Reserved", "В резерве"], released: ["Released", "Снят резерв"], reservation_changed: ["Reservation changed", "Резерв изменён"],
  booked_out: ["Marketing", "Маркетинг"], returned_from_loan: ["Returned", "Возвращено"], damaged: ["Damaged", "Повреждено"],
  repaired: ["Repaired", "Отремонтировано"], review_resolved: ["Review resolved", "Проверка закрыта"],
  serial_reused: ["Serial reused", "Повторное использование серийного номера"],
  transfer_sent: ["Sent to another store", "Отправлено в другой магазин"], transfer_received: ["Received", "Принято"],
  transfer_cancelled: ["Transfer cancelled", "Перемещение отменено"], training_set: ["Training set", "Учебный набор"],
};
// the one table of review-kind words (review.js uses it too)
const REVIEW_KIND = { missing_from_export: "Missing from the stock export", serial_reused: "Serial number reused", ticket_conflict: "Sale conflicts with stock",
  overdue_in_transit: "Overdue in transit", dropped_from_incoming: "Dropped from incoming" };
/* What the load or the till wrote when it raised a review: a sentence in English with its own names and numbers. It is
   shown in the language of the page; the sentences are those of ops_sync_pieces, ops_load_tickets and
   ops_apply_ticket_line (db/functions). Anything else, a colleague's own note above all, is shown as it was written. */
const REVIEW_SAID = [
  [/^serial (.+) is in the stock load but was sold on (.+)$/, "Serial {a} is in the stock file, but it was sold on ticket {b}"],
  [/^serial was sold or not received before$/, "This serial was sold or marked Not received before"],
  [/^sale line [\da-f-]+ on a piece that is (\w+)$/, "It was sold at the till, but the piece already read “{a}”", { a: stateWord }],   // (the line's number is the database's own)
  [/^refund line [\da-f-]+ but the serial is live as another piece$/, "A refund was entered, but another piece already carries this serial"],
  [/^ticket (.+) date moved from ([\d-]+) to ([\d-]+) after it sold this piece$/, "Ticket {a} sold this piece; its date has moved from {b} to {c}", { b: fmtDate, c: fmtDate }],
  [/^ticket (.+) line (\d+) sold this piece but is missing from the sales export$/, "Ticket {a}, line {b}, sold this piece, but it is missing from the sales file"],
  [/^ticket (.+) line (\d+) sold this piece but the sales export now shows serial (.+) \((\w+)\)$/, "Ticket {a}, line {b}, sold this piece, but the sales file now shows serial {c} ({d})", { c: (x) => (x === "none" ? "—" : x), d: (x) => (x === "refund" ? tr("refund") : x === "sale" ? tr("sale") : x) }],
];
function reviewNote(note) {
  const text = String(note).trim();
  for (const [said, words, as = {}] of REVIEW_SAID) {
    const m = said.exec(text);
    if (m) return tr(words, Object.fromEntries(["a", "b", "c", "d"].map((k, i) => [k, as[k] ? as[k](m[i + 1]) : m[i + 1]])));
  }
  return note;
}
const SOURCE_WORD = { colibri: "Colibri", delardi: "Till", training: "Training" };

function humanKey(key) {
  const s = String(key || "").replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function reasonWord(r) {
  const v = /^void: ?(.*)$/s.exec(String(r || ""));       // pos_void_ticket writes "void: <reason>"
  if (v) return tr("Sale voided") + (blank(v[1]) ? "" : " — " + v[1]);
  const w = REASON_WORDS[r];
  return w ? w[LANG === "ru" ? 1 : 0] : (blank(r) ? "" : humanKey(r));
}
const keyWords = (keys) => (keys || []).map((k) => tr(humanKey(k))).join(", ");
const ticketHref = (id) => kitToolHref("registry", "#/ticket/" + encodeURIComponent(id));
// A link from the piece's page to another tool's page (a ticket in the Cash Registry, a client in the CRM): the page it
// opens offers "Back to piece" (ui/back.js). Editor mode with something typed asks first, as every way out does.
const xtLink = (a) => kitBackLink(a, { from: TOOL_ID, thing: "piece", lang: () => LANG });

/* ------------------------------------------------------------ open, close */
let pcSeq = 0;
const PIECE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The route #/piece/<id>: the same piece stays as it is (a redraw for the language, the header); another one starts afresh.
function renderPiecePage(main, id) {
  main.append(el("section", { class: "screen piece-page", id: "piece-page" }));
  if (S.pc && S.pc.id === id) renderPiece(); else showPiece(id);
}
function showPiece(id) {
  if (S.locked) return;
  // where it was opened from lives in this page's own history entry (openPiece); none: a link, a refresh, a typed address
  const st = history.state && history.state.pcFrom ? { pcFrom: history.state.pcFrom } : null;
  S.pc = { id, d: null, err: null, notice: null, form: null, tab: "overview", more: null, ed: null, focusHead: true, state: st };
  S.pieceFrom = st ? { id, hash: st.pcFrom.hash, y: st.pcFrom.y } : null;
  // an address that cannot name a piece is not asked for
  if (!PIECE_ID_RE.test(String(id || ""))) { S.pc.missing = true; renderPiece(); return; }
  renderPiece();
  loadPiece(id);
}
function closePiece() {
  pcSeq++;
  S.pc = null;
  const h = $("#piece-page");
  if (h) h.innerHTML = "";
}
// Back (the button): to where the piece was opened from, one step back in the browser's history so the screen comes back
// as it was (openPiece wrote it into this page's own history entry; showPiece read it into S.pieceFrom); a page opened
// from a link, a refresh or a typed address goes to the list. Ignored while a change is being confirmed or sent; Editor
// mode with something typed asks first. The browser's Back asks through kitUnsavedBack (app.js boot).
async function pieceBack() {
  const pc = S.pc, f = pc && pc.form;
  if (f && (f.busy || f.confirming)) return;
  if (!(await kitUnsavedAsk(LANG)) || S.pc !== pc || S.locked) return;
  const id = pc ? pc.id : route().arg;
  if (editorDirty()) closePiece();                             // Leave: the typing goes (a guard step the kit left is passed by itself)
  if (S.pieceFrom && S.pieceFrom.id === id) { try { history.back(); return; } catch (e) { /* nothing before */ } }   // the entry before is the opener
  go("#/pieces");
}
function stillHere(pc) { return !S.locked && S.pc === pc; }

// Ask for the piece (first open, or again after a refusal). A form stays on screen only while the
// new state still allows it.
async function loadPiece(id) {
  const pc = S.pc;
  const seq = ++pcSeq;
  try {
    const d = await api(act("piece"), { piece_id: id });
    if (!stillHere(pc) || seq !== pcSeq) return;
    pc.d = d; pc.err = null;
    if (pc.form && !formsFor(d.piece.state).includes(pc.form.state)) pc.form = null;   // it moved meanwhile: the notice says why
    else pc.notice = null;
  } catch (e) {
    if (!stillHere(pc) || seq !== pcSeq) return;
    if (e.status === 404 || e.status === 400) pc.missing = true;   // no such piece (or not one of this mode's): "not found"
    else pc.err = e.message;
  }
  renderPiece();
}
function refreshList() {
  if (typeof loadList === "function" && $("#rows")) loadList();
}

/* -------------------------------------------------------------- the draw */
const ACTIONS = { in_stock: ["reserved", "booked_out", "damaged"], reserved: ["in_stock"], booked_out: ["in_stock"], damaged: ["in_stock"] };
// Training adds the transfer: send a piece in stock to the other store, then receive it there or call it back.
const TRAIN_ACTIONS = Object.assign({}, ACTIONS, { in_stock: ACTIONS.in_stock.concat("transfer"), in_transfer: ["receive", "cancel_transfer"] });
const actionsFor = (state) => (S.training ? TRAIN_ACTIONS : ACTIONS)[state] || [];
// Arrived (stock-api `arrive`) is offered apart from the state changes: real pieces only, never in training.
const canArrive = (p) => !S.training && !!S.rights.manage && p.state === "in_transit";
const formsFor = (state) => actionsFor(state).concat(!S.training && state === "in_transit" ? ["arrive"] : []);
// The database's two refusals of a serial, in words; anything else is shown as it comes.
const ARRIVE_ERR = { "serial needed": "Enter the serial number.", "serial already on file": "This serial number is already on another piece." };
const arriveError = (msg) => (ARRIVE_ERR[msg] ? tr(ARRIVE_ERR[msg]) : msg);
// A piece uploaded in transit without its serial carries a temporary number (T-000123) until it arrives.
const serialShown = (p) => (p.serial_pending ? tr("No serial yet") + (blank(p.serial) ? "" : " · " + p.serial) : p.serial);
const ACTION_LABEL = { reserved: "Reserve", booked_out: "Marketing", damaged: "Damaged", in_stock: "Back in stock",
  transfer: "Transfer", receive: "Receive", cancel_transfer: "Cancel transfer" };
const TRANSFER_ACTS = ["transfer", "receive", "cancel_transfer"];
// the stores a piece can be sent to: every training store but its own
const otherStores = (p) => ((S.facets && S.facets.stores) || []).filter((x) => x.code !== p.store_code);

function fact(label, value) {
  return el("div", { class: "pc-fact" }, el("dt", { class: "lbl", text: tr(label) }), el("dd", { text: blank(value) ? "—" : value }));
}
// Arrived, as the list says it (list.js, arrivedCell; an upright iPad's list has no such column): the date of the arrival
// document, else the year the design last arrived, said to be an estimate, with what that means under it.
function arrivedFact(p) {
  if (!hasArrived(p) || p.arrived || !p.arrived_year) return fact("Arrived", hasArrived(p) && p.arrived ? fmtDate(p.arrived) : null);
  const f = fact("Arrived", "≈ " + p.arrived_year + ", " + tr("estimated"));
  f.lastChild.append(el("span", { class: "small pc-est", text: tr("Estimated: the year this design last arrived. This piece has no arrival document.") }));
  return f;
}
function heldBy(d) {
  const p = d.piece;
  if (!blank(d.client_name)) return d.client_name;
  return blank(p.hold_client_id) ? null : p.hold_client_id;
}
function holdBlock(d) {
  const p = d.piece;
  if (p.state === "damaged") {
    return el("section", { class: "pc-sec", id: "pc-hold" }, el("h2", { class: "h2", text: tr("Damage") }),
      el("dl", { class: "pc-facts one" }, fact("Note", p.state_note)));
  }
  if (p.state === "in_transfer") {
    return el("section", { class: "pc-sec", id: "pc-hold" }, el("h2", { class: "h2", text: tr("Transfer") }),
      el("dl", { class: "pc-facts one" }, fact("From", p.store), fact("To", p.to_store),
        blank(p.state_note) ? null : fact("Note", p.state_note)));
  }
  if (p.state !== "reserved" && p.state !== "booked_out") return null;
  const who = heldBy(d);
  return el("section", { class: "pc-sec", id: "pc-hold" }, el("h2", { class: "h2", text: tr("Hold") }),
    el("dl", { class: "pc-facts one" },
      fact("Client", who),
      blank(p.hold_until) ? null : fact("Until", fmtDate(p.hold_until)),
      blank(p.state_note) ? null : fact("Note", p.state_note)));
}

function historyItem(e) {
  const to = stateWord(e.to_state);
  const move = blank(e.from_state) ? to : stateWord(e.from_state) + " → " + to;
  return el("li", { class: "pc-ev" },
    el("span", { class: "ev-when num", text: fmtDate(e.at) + ", " + fmtTime(e.at) }),
    el("span", { class: "ev-move", text: move }),
    blank(e.reason) ? null : el("span", { class: "ev-reason small", text: reasonWord(e.reason) }),
    /^transfer_/.test(e.reason || "") && !blank(e.from_store) && !blank(e.to_store)
      ? el("span", { class: "ev-stores small", text: e.from_store + " → " + e.to_store }) : null,
    blank(e.actor) ? null : el("span", { class: "ev-actor small", text: e.actor }),
    blank(e.note) ? null : el("span", { class: "ev-note", text: e.note }),
    !blank(e.ticket_no) && !blank(e.ticket_id)
      ? xtLink(el("a", { class: "ev-ticket", href: ticketHref(e.ticket_id), text: tr("Ticket {n}", { n: e.ticket_no }) })) : null);
}
function saleItem(s) {
  return el("li", { class: "pc-sale" },
    !blank(s.ticket_id) ? xtLink(el("a", { class: "ev-ticket", href: ticketHref(s.ticket_id), text: blank(s.ticket_no) ? "—" : s.ticket_no }))
      : el("span", { text: blank(s.ticket_no) ? "—" : s.ticket_no }),
    el("span", { class: "num", text: fmtDate(s.sold_at) }),
    // refund lines are stored with a positive net (ops_ticket_lines.kind = 'refund'): show them as money going back
    el("span", { class: "num", text: (s.kind === "refund" && Number(s.net) > 0 ? "−" : "") + fmtMoney(s.net) }),
    el("span", { class: "small", text: tr(SOURCE_WORD[s.source] || humanKey(s.source)) }),
    s.kind === "refund" ? el("span", { class: "tag info", text: tr("Refund") }) : null,
    s.status === "void" ? el("span", { class: "tag done", text: tr("Void") }) : null);
}

// Who bought it: every recorded client purchase of this piece's design (all colours), newest first, as in the
// Catalogue. The API sends the list only to people with the CRM view right; everyone else gets the count.
const BUYERS_SHOWN = 5;
function buyersBlock(pc, d, p) {
  const head = (extra) => el("div", { class: "pc-buyers-h" }, el("h2", { class: "h2", text: tr("Who bought it") }), extra);
  if (!Array.isArray(d.buyers)) {
    const n = Number(d.buyers_count) || 0;
    if (!n) return null;
    return el("section", { class: "pc-sec", id: "pc-buyers" },
      head(el("span", { class: "small", text: tr(n === 1 ? "Sold once" : "Sold {n} times", { n }) + " · " + tr("this design, all colours") })),
      el("p", { class: "small", text: tr("Names are shown to people with access to clients.") }));
  }
  const all = d.buyers;
  const pcs = all.filter((b) => !b.refund).reduce((n, b) => n + (Number(b.qty) || 1), 0);
  const open = pc.buyersAll === true;
  const line = (b) => {
    const mine = !blank(b.serial) && !blank(p.serial) && String(b.serial).trim().toUpperCase() === String(p.serial).trim().toUpperCase();
    const n = Math.abs(Number(b.qty) || 1);
    const meta = [blank(b.size) ? null : tr("size {s}", { s: b.size }), blank(b.serial) ? null : b.serial, blank(b.seller) ? null : b.seller].filter(Boolean).join(" · ");
    return el("li", { class: "pc-buyer" + (mine ? " mine" : "") + (b.refund ? " refund" : "") },
      el("span", { class: "num", text: fmtDate(b.sold_at) }),
      b.client_id ? xtLink(el("a", { class: "b-client", href: "../crm/#" + encodeURIComponent(b.client_id), text: blank(b.client_name) ? b.client_id : b.client_name }))
        : el("span", { class: "b-client", text: blank(b.client_name) ? tr("Unknown client") : b.client_name }),
      b.refund ? el("span", { class: "tag info", text: tr("Return") }) : null,
      b.related_party ? el("span", { class: "tag", text: tr("Related party") }) : null,
      mine ? el("span", { class: "tag done", text: tr("This piece") }) : null,
      meta ? el("span", { class: "small", text: meta }) : null,
      el("span", { class: "num", text: (n > 1 ? tr("{n} pcs", { n }) + " · " : "") + fmtMoney(b.net_uzs) }),
      !blank(b.ticket_id) ? xtLink(el("a", { class: "ev-ticket", href: ticketHref(b.ticket_id), text: tr("Ticket {n}", { n: blank(b.ticket_no) ? "" : b.ticket_no }).trim() })) : null);
  };
  return el("section", { class: "pc-sec", id: "pc-buyers" },
    head(el("span", { class: "small", text: pcs ? tr(pcs === 1 ? "Sold once" : "Sold {n} times", { n: pcs }) + " · " + tr("this design, all colours") : "" })),
    all.length ? el("ul", { class: "pc-list", id: "pc-buyer-list" }, (open ? all : all.slice(0, BUYERS_SHOWN)).map(line))
      : el("p", { class: "small", text: tr("No recorded sales of this design yet.") }),
    all.length > BUYERS_SHOWN ? el("button", { type: "button", class: "btn quiet", id: "pc-buyers-more",
      onclick: () => { pc.buyersAll = !open; renderPiece(); },
      text: open ? tr("Show fewer") : tr("Show all {n}", { n: all.length }) }) : null);
}

function renderPiece() {
  const pc = S.pc;
  if (!pc || S.locked) return;
  const host = $("#piece-page");
  if (!host) return;                                         // the page is not on screen
  const a = document.activeElement;
  const headHeld = !!a && a.tagName === "H1" && host.contains(a);
  const atBody = !a || a === document.body;
  const keepId = !headHeld && a && host.contains(a) && a.id ? a.id : null;   // the person moved on (Back, the Editor switch): it stays there
  host.innerHTML = "";
  const d = pc.missing ? null : pc.d;
  const p = d && d.piece;
  // the piece's own title is #pc-title; the heading while it loads, fails or is not found is #pc-heading
  const head = (text, id) => el("h1", { class: "title", id: id || "pc-heading", tabindex: "-1", text });
  const body = [];
  let cols = null;
  if (pc.missing) {
    body.push(head(tr("This piece was not found.")));
  } else if (pc.err) {
    body.push(head(tr("Piece")), errorPanel(tr("Could not open this piece."), pc.err, () => showPiece(pc.id)));
  } else if (!d) {
    body.push(head(tr("Piece")), el("p", { class: "small", text: tr("Loading…") }));
  } else {
    // the design's name; without one the brand leads, then the serial. Brand and reference stand small under it
    const title = [p.model_name, p.brand, p.serial].find((x) => !blank(x)) || "—";
    const sub = [p.brand, p.article].filter((x) => !blank(x) && x !== title).join(" · ");
    body.push(el("div", { class: "pc-name" }, head(title, "pc-title"), sub ? el("p", { class: "small", id: "pc-sub", text: sub }) : null),
      el("div", { class: "pc-state" }, stateTag(p.state), el("span", { class: "since small", text: tr("since {d}", { d: fmtDate(p.state_since) }) })));
    if (pc.notice) body.push(errorPanel(tr("The change was not saved."), pc.notice, null, { id: "pc-notice" }));
    if (editing()) body.push(editorBand());                    // editor.js
    if (!S.training) body.push(pieceTabs(pc));        // a training piece has no Colibri record, origin or cost
    if (!S.training && pc.tab && pc.tab !== "overview") body.push(...moreBody(pc));
    else {
    // two columns from 1024 px: the piece and what can be done with it, then what happened to it
    const main = [], side = [];
    main.push(photoStrip(pc, d, p));                           // photos.js: the photos for every viewer (not in Editor mode, not in training)
    main.push(el("dl", { class: "pc-facts", id: "pc-facts" },
      fact("Serial", serialShown(p)), fact("Barcode", p.barcode), fact("Reference", p.article), fact("Collection", p.collection),
      fact("Colour", p.colour), fact("Size", p.size), fact("Category", categoryWord(p.category)),
      fact("Metal", keyWords(d.model && d.model.metal_keys)), fact("Stones", keyWords(d.model && d.model.stone_keys)),
      fact("Price", blank(p.price_uzs) ? tr("No price yet") : fmtMoney(p.price_uzs)),
      S.training ? fact("Store", p.store) : [arrivedFact(p), fact("First seen", fmtDate(p.first_seen_at))]));
    main.push(holdBlock(d));
    if (S.rights.manage && actionsFor(p.state).length) {
      if (pc.form) main.push(formBlock(pc, p));
      else main.push(el("div", { class: "pc-actions", id: "pc-actions", role: "group" },
        actionsFor(p.state).map((a) => el("button", { type: "button", class: "btn" + (a === "in_stock" || a === "cancel_transfer" ? "" : " act"), "data-act": a,
          onclick: () => openForm(a), text: tr(ACTION_LABEL[a]) }))));
    }
    if (canArrive(p)) {
      if (pc.form && pc.form.state === "arrive") main.push(arriveBlock(pc, p));
      else main.push(el("div", { class: "pc-actions", id: "pc-arrive", role: "group" },
        el("button", { type: "button", class: "btn act", "data-act": "arrive", onclick: () => openForm("arrive"), text: tr("Arrived") })));
    }
    if (editing()) main.push(...editorBlocks(pc, d, p), photosBlock(pc, d, p));       // editor.js: Status by hand, Correct details; photos.js: Photos
    side.push(el("section", { class: "pc-sec", id: hasManualChanges(d) ? "pc-changes" : null }, el("h2", { class: "h2", text: tr("History") }),
      el("ul", { class: "pc-list", id: "pc-history" }, historyNodes(d))));
    const open = (d.reviews || []).filter((r) => r.status === "open");
    if (open.length) {
      side.push(el("section", { class: "pc-sec" }, el("h2", { class: "h2", text: tr("Open reviews") }),
        el("ul", { class: "pc-list", id: "pc-reviews" }, open.map((r) => el("li", { class: "pc-ev" },
          el("span", { text: tr(REVIEW_KIND[r.kind] || humanKey(r.kind)) }),
          el("span", { class: "small", text: tr("Raised {d}", { d: fmtDate(r.raised_at) }) }),
          !blank(r.note) ? el("span", { class: "small rv-note", text: reviewNote(r.note) }) : null)))));
    }
    if ((d.sales || []).length) {
      side.push(el("section", { class: "pc-sec" }, el("h2", { class: "h2", text: tr("Sales") }),
        el("ul", { class: "pc-list", id: "pc-sales" }, d.sales.map(saleItem))));
    }
    if (!S.training) { const b = buyersBlock(pc, d, p); if (b) side.push(b); }
    cols = el("div", { class: "pc-cols" },
      el("div", { class: "frame pc-col pc-main" }, main.filter(Boolean)), el("div", { class: "frame pc-col pc-side" }, side));
    }
  }
  host.append(
    el("div", { class: "pc-head" },
      el("button", { type: "button", class: "btn pc-back", id: "piece-back", onclick: pieceBack },
        el("span", { "aria-hidden": "true", text: "←" }), tr("Back")),
      el("span", { id: "pc-label", class: "lbl", text: p ? tr("Piece") + (p.serial ? " " + p.serial : "") : "" }),
      !pc.missing && canEdit() ? editorSwitch() : null),     // editor.js
    el("div", { class: "pc-body" }, body, cols));
  // on opening, the heading takes the focus (again once the piece has come, since the draw replaced it) unless the person
  // has moved the focus meanwhile; a redraw (the photos, a tab's answer) keeps it where it was
  if ((pc.focusHead && atBody) || headHeld) {
    const h = host.querySelector("h1");
    if (h) h.focus({ preventScroll: true });
  } else if (keepId) {
    const n = host.querySelector("#" + (window.CSS && CSS.escape ? CSS.escape(keepId) : keepId));
    if (n) n.focus({ preventScroll: true });
  }
  if (d || pc.err || pc.missing) pc.focusHead = false;
}

/* --------------------------------------------------------------- the form */
function openForm(state) {
  const pc = S.pc;
  if (!pc || !pc.d) return;
  const stores = state === "transfer" ? otherStores(pc.d.piece) : [];
  pc.form = { state, v: { client: "", until: "", note: "", store: stores.length ? stores[0].code : "", serial: "" }, err: null, busy: false };
  renderPiece();
  const f = $("#pf-client") || $("#pf-store") || $("#pf-serial") || $("#pf-note") || $("#pf-submit");
  if (f && !touchDevice()) f.focus();
}
// A labelled form control, and the client and until-date fields of a hold (f.v.client, f.v.until). The Reserve and
// Marketing form and the editor's Status block both use them; `pre` is the id prefix (pf-…, pe-…).
// under: a line under the control, beside the label and not in it, so that it is no part of the control's name.
const pfField = (id, label, control, optional, under) => {
  const l = el("label", { class: under ? null : "pf-field", for: id }, el("span", { class: "lbl", text: tr(label) + (optional ? " · " + tr("Optional") : "") }), control);
  return under ? el("div", { class: "pf-field" }, l, under) : l;
};
// A date, and under its box the same date in words: the browser writes it in the box its own way (11/20/2026 on an American
// device). keep: what the box holds goes there; bad: it was half typed.
function dateField(id, label, value, keep, bad, optional) {
  const words = el("p", { class: "small date-words", id: id + "-words", text: dayWords(value) });
  const on = (ev) => { keep(ev); words.textContent = dayWords(ev.target.value); };
  return pfField(id, label, el("input", { type: "date", id, value, "aria-invalid": bad ? "true" : null, "aria-describedby": id + "-words", oninput: on, onchange: on }), optional, words);
}
// The same room under the field that shares a row with a date, so that the two boxes stand level.
const dateRoom = () => el("p", { class: "small date-words", "aria-hidden": "true" });
function holdFields(f, pre, st, withClient) {
  const keep = (key) => (ev) => { f.v[key] = ev.target.value; };
  return [
    withClient ? pfField(pre + "-client", "Client reference",
      el("input", { type: "text", id: pre + "-client", maxlength: "20", autocomplete: "off", spellcheck: "false", placeholder: "DLD-…", value: f.v.client, oninput: keep("client") }), true,
      f.bad ? null : dateRoom()) : null,           // in the editor's Status block the client stands beside the status, not beside the date
    // the editor's Status block (f.bad) refuses a half-typed date instead of sending none (keepDate, editor.js)
    dateField(pre + "-until", st === "booked_out" ? "Return date" : "Hold until", f.v.until, f.bad ? keepDate(f, "until") : keep("until"), f.bad && f.bad.until, true)];
}
function formBlock(pc, p) {
  const f = pc.form, st = f.state;
  const hold = st === "reserved" || st === "booked_out";
  const noteReq = st === "booked_out" || st === "damaged";
  const keep = (key) => (ev) => { f.v[key] = ev.target.value; if (key === "note") markInvalid(ev.target, false); };
  const field = pfField;
  const noteLabel = st === "booked_out" ? "Who has it and why" : st === "damaged" ? "What is wrong" : "Note";
  const form = el("form", { class: "pc-form", id: "pc-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); submitForm(); } },
    el("h2", { class: "h2", text: tr(ACTION_LABEL[st]) }),
    st === "transfer" ? field("pf-store", "Send to",
      el("select", { id: "pf-store", onchange: keep("store") }, otherStores(p).map((x) =>
        el("option", { value: x.code, selected: x.code === f.v.store ? true : null, text: x.name })))) : null,
    hold ? holdFields(f, "pf", st, st === "reserved") : null,
    field("pf-note", noteLabel,
      el("textarea", { id: "pf-note", maxlength: "500", value: f.v.note, oninput: keep("note"), "aria-required": noteReq ? "true" : null }), !noteReq),
    el("p", { class: "form-err", id: "pf-err", role: "alert", hidden: f.err ? null : true, text: f.err || "" }),
    el("div", { class: "pc-form-foot" },
      el("button", { type: "submit", class: "btn primary", id: "pf-submit", disabled: f.busy ? true : null,
        text: tr(st === "transfer" ? "Send" : st === "receive" ? "Receive" : st === "cancel_transfer" ? "Cancel transfer" : "Save") }),
      el("button", { type: "button", class: "btn", id: "pf-cancel", disabled: f.busy ? true : null, onclick: () => { pc.form = null; renderPiece(); }, text: tr("Cancel") })));
  if (f.err && noteReq && blank(f.v.note)) form.querySelector("#pf-note").setAttribute("aria-invalid", "true");
  return form;
}

// Arrived: the serial is asked only when the piece has none yet (a temporary number).
function arriveBlock(pc, p) {
  const f = pc.form;
  const form = el("form", { class: "pc-form", id: "pc-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); submitForm(); } },
    el("h2", { class: "h2", text: tr("Arrived") }),
    p.serial_pending
      ? el("label", { class: "pf-field", for: "pf-serial" }, el("span", { class: "lbl", text: tr("Serial number") }),
          el("input", { type: "text", id: "pf-serial", maxlength: "80", autocomplete: "off", spellcheck: "false", value: f.v.serial, "aria-required": "true",
            "aria-describedby": "pf-serial-help", oninput: (ev) => { f.v.serial = ev.target.value; markInvalid(ev.target, false); } }))
      : null,
    el("p", { class: "small", id: "pf-serial-help", text: tr(p.serial_pending ? "The piece came without its serial number. Enter the one on the piece." : "The piece is in the boutique: it moves to In stock.") }),
    el("p", { class: "form-err", id: "pf-err", role: "alert", hidden: f.err ? null : true, text: f.err || "" }),
    el("div", { class: "pc-form-foot" },
      el("button", { type: "submit", class: "btn primary", id: "pf-submit", disabled: f.busy ? true : null, text: tr("Save") }),
      el("button", { type: "button", class: "btn", id: "pf-cancel", disabled: f.busy ? true : null, onclick: () => { pc.form = null; renderPiece(); }, text: tr("Cancel") })));
  if (f.err && p.serial_pending && f.serialBad) form.querySelector("#pf-serial").setAttribute("aria-invalid", "true");
  return form;
}
async function submitArrive() {
  const pc = S.pc, f = pc.form, p = pc.d.piece;
  if (S.training) return;                                 // never on a training piece
  const serial = p.serial_pending ? f.v.serial.trim() : "";
  if (p.serial_pending && !serial) {
    f.err = tr("Enter the serial number."); f.serialBad = true;
    renderPiece();
    const n = $("#pf-serial");
    if (n) n.focus();
    return;
  }
  f.err = null; f.serialBad = false;
  const shown = serial || p.serial;
  f.confirming = true;
  const ok = await kitConfirm({ title: tr("Mark {s} as arrived?", { s: shown }), changes: stateChanges(shown, p.state, "in_stock"), ok: tr("Arrived"), cancel: tr("Cancel"), lang: LANG });
  f.confirming = false;
  if (!ok || !stillHere(pc) || pc.form !== f || S.training) return;
  f.busy = true;
  renderPiece();
  const req = { piece_id: p.piece_id };
  if (serial) req.serial = serial;
  try {
    const d = await api("arrive", req);
    if (S.locked || S.training) return;
    refreshList();
    toast(tr("{s} has arrived and is in stock.", { s: shown }));
    if (stillHere(pc)) { pc.d = d; pc.form = null; pc.notice = null; pc.err = null; renderPiece(); }
  } catch (e) {
    if (S.locked || S.training) return;
    if (!stillHere(pc)) { toast(arriveError(e.message), true); refreshList(); return; }
    f.busy = false; f.err = arriveError(e.message);
    if (ARRIVE_ERR[e.message]) f.serialBad = true;             // the serial: the form stays for another one
    else if (e.status === 409) { pc.notice = e.message; loadPiece(pc.id); refreshList(); }   // it may have arrived meanwhile
    renderPiece();
    const n = $("#pf-serial");
    if (n && f.serialBad) n.focus();
  }
}

// The confirm's list of what changes: the serial, then the status as it is → as it will be (and the store, on a receive).
function stateChanges(serial, was, becomes, more) {
  return [{ label: tr("Serial number"), becomes: serial }, { label: tr("Status"), was: stateWord(was), becomes: stateWord(becomes) }].concat(more || []);
}
const CONFIRM_TITLE = { reserved: "Reserve {s}?", booked_out: "Lend {s} to marketing?", damaged: "Mark {s} as damaged?", in_stock: "Return {s} to stock?" };
const DONE_TOAST = { reserved: "Reserved {s}.", booked_out: "{s} is with marketing.", damaged: "Marked {s} as damaged.", in_stock: "{s} is back in stock." };

// Training only: send, receive or call back a transfer. Same steps as submitForm: confirm, send, redraw from the answer.
async function submitTransfer() {
  const pc = S.pc, f = pc.form, st = f.state, p = pc.d.piece;
  const note = f.v.note.trim();
  const dest = st === "transfer" ? otherStores(p).find((x) => x.code === f.v.store) : null;
  if (st === "transfer" && !dest) { f.err = tr("Choose the store to send it to."); renderPiece(); return; }
  f.err = null;
  const title = st === "transfer" ? tr("Send {s} to {t}?", { s: p.serial, t: dest.name })
    : st === "receive" ? tr("Receive {s} in {t}?", { s: p.serial, t: p.to_store }) : tr("Cancel the transfer of {s}?", { s: p.serial });
  const body = [];
  if (st === "cancel_transfer") body.push(tr("It goes back to stock in {t}.", { t: p.store }));
  if (note) body.push(note);
  const changes = stateChanges(p.serial, p.state, st === "transfer" ? "in_transfer" : "in_stock",
    st === "receive" ? [{ label: tr("Store"), was: p.store, becomes: p.to_store }] : null);
  f.confirming = true;
  const ok = await kitConfirm({ title, body, changes, ok: tr(ACTION_LABEL[st]), cancel: tr("Cancel"), lang: LANG });
  f.confirming = false;
  if (!ok || !stillHere(pc) || pc.form !== f || !S.training) return;
  f.busy = true;
  renderPiece();
  const req = { piece_id: p.piece_id };
  if (note) req.note = note;
  if (st === "transfer") req.to_store = dest.code;
  try {
    const d = await api(st === "transfer" ? "train_send" : st === "receive" ? "train_receive" : "train_cancel", req);
    if (S.locked || !S.training) return;
    refreshList();
    toast(st === "transfer" ? tr("{s} is on its way to {t}.", { s: p.serial, t: dest.name })
      : st === "receive" ? tr("{s} is in stock in {t}.", { s: p.serial, t: d.piece.store }) : tr("The transfer of {s} is cancelled.", { s: p.serial }));
    if (stillHere(pc)) { pc.d = d; pc.form = null; pc.notice = null; pc.err = null; renderPiece(); }
  } catch (e) {
    if (S.locked || !S.training) return;
    if (!stillHere(pc)) { toast(e.message, true); refreshList(); return; }
    f.busy = false; f.err = e.message;
    if (e.status === 409) { pc.notice = e.message; loadPiece(pc.id); refreshList(); }   // it may have been received or called back meanwhile
    renderPiece();
  }
}

async function submitForm() {
  const pc = S.pc;
  if (!pc || !pc.form || pc.form.busy || pc.form.confirming || S.locked) return;
  if (TRANSFER_ACTS.includes(pc.form.state)) return submitTransfer();
  if (pc.form.state === "arrive") return submitArrive();
  const f = pc.form, st = f.state, p = pc.d.piece;
  const training = S.training;
  const note = f.v.note.trim();
  const hold = st === "reserved" || st === "booked_out";
  if (blank(note) && (st === "booked_out" || st === "damaged")) {
    f.err = tr(st === "booked_out" ? "Write who has it and why." : "Write what is wrong.");
    renderPiece();
    const n = $("#pf-note");
    if (n) n.focus();
    return;
  }
  f.err = null;
  const client = st === "reserved" ? f.v.client.trim() : "";
  const body = [];
  if (client) body.push(tr("Client: {c}", { c: client }));
  if (hold && f.v.until) body.push(tr("Until: {d}", { d: fmtDate(f.v.until) }));
  if (note) body.push(note);
  f.confirming = true;
  const ok = await kitConfirm({ title: tr(CONFIRM_TITLE[st], { s: p.serial }), body, changes: stateChanges(p.serial, p.state, st), ok: tr(ACTION_LABEL[st]), cancel: tr("Cancel"), lang: LANG });
  f.confirming = false;
  if (!ok || !stillHere(pc) || pc.form !== f || training !== S.training) return;
  f.busy = true;
  renderPiece();
  const req = { piece_id: p.piece_id, state: st };
  if (note) req.note = note;
  if (client) req.client_id = client;
  if (hold && f.v.until) req.until = f.v.until;
  try {
    const d = await api(training ? "train_set_state" : "set_state", req);   // the mode the form was opened in, never the other one
    if (S.locked || training !== S.training) return; // locked or switched meanwhile: nothing is drawn
    refreshList();                                   // the change happened, whether or not the page still shows the piece
    toast(tr(DONE_TOAST[st], { s: p.serial }));
    if (stillHere(pc)) {
      pc.d = d; pc.form = null; pc.notice = null; pc.err = null;
      renderPiece();
    }
  } catch (e) {
    if (S.locked || training !== S.training) return;
    if (!stillHere(pc)) { toast(e.message, true); refreshList(); return; }
    f.busy = false; f.err = e.message;
    if (e.status === 409) { pc.notice = e.message; loadPiece(pc.id); refreshList(); }   // it may have moved meanwhile (sold, …)
    renderPiece();
    const er = $("#pf-err");
    if (er && !er.hidden) er.scrollIntoView({ block: "nearest" });
  }
}
