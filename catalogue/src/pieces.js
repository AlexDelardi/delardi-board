/* ===========================================================================
   Reserved and Marketing (25 Dec 2026): the pieces of the colour on screen, one by one, and their labels.
   * On the design page staff see each piece in the house: its serial, its size, what it is, and when it is reserved or
     lent, until when, for whom and why. Client view has none of it: not on the page, not in memory (app.js dropReasons).
   * Who may ("Reserve and lend pieces" or "Manage stock", in Access) also gets the buttons: Reserve and Marketing on a
     piece in stock, Back in stock on one that is reserved or lent. The database decides again (cat_set_piece_state).
   * Who may make sales gets "Sell this" on a piece in stock (26 Dec 2026): it opens the Cash Registry with that piece on
     the sale (registry/src/sell.js). The till looks the piece up again and decides; nothing is posted here.
   * Damaged is set in Inventory. Nothing is released by itself: after its day a label stays and says so.
   "Marketing" is the database's booked_out, on the page "booked" (app.js STOCK_WORD).
   ========================================================================= */
Object.assign(RU, {
  "Pieces": "Изделия",
  "No serial number": "Без серийного номера",
  "Sell this": "Продать",
  "Sell this: {p}": "Продать: {p}",
  "Reserve": "В резерв",
  "Back in stock": "Вернуть в наличие",
  "Reserve {p}": "В резерв: {p}",
  "Marketing: {p}": "Маркетинг: {p}",
  "Back in stock: {p}": "Вернуть в наличие: {p}",
  "until {d}": "до {d}",
  "back {d}": "вернуть {d}",
  "was until {d}": "срок был до {d}",
  "For {who}": "Для: {who}",
  "Show all {n} pieces": "Показать все изделия: {n}",
  "Reserve a piece": "Поставить в резерв",
  "Lend to marketing": "Выдать в маркетинг",
  "Until when": "До какого дня",
  "Return date": "Когда вернут",
  "Client reference": "Номер клиента",
  "Who has it and why": "У кого и зачем",
  "Note": "Заметка",
  "Optional": "Необязательно",
  "After this day the piece stays reserved until somebody puts it back in stock.": "После этого дня изделие остаётся в резерве, пока его не вернут в наличие.",
  "The whole team can read this. Write the client's reference, not the name.": "Это видит вся команда. Указывайте номер клиента, а не имя.",
  "Save": "Сохранить",
  "Saving…": "Сохраняем…",
  "The label was not saved.": "Отметка не сохранена.",
  "No answer came: the label may or may not be saved.": "Ответа нет: отметка, возможно, сохранена, возможно, нет.",
  "Look at the piece before you try again.": "Посмотрите на изделие, прежде чем повторять.",
  "Reserved.": "В резерве.",
  "Lent to marketing.": "Выдано в маркетинг.",
  "The piece is back in stock.": "Изделие снова в наличии.",
  "Put this piece back in stock?": "Вернуть изделие в наличие?",
  "It can be sold again. The date, the client and the note are taken off.": "Его снова можно продать. Дата, клиент и заметка снимаются.",
  "That is not a date.": "Это не дата.",
  "The date is in the past.": "Эта дата уже прошла.",
  "Write who has it and why.": "Напишите, у кого изделие и зачем.",
  // what the service and the database refuse with
  "Your account cannot reserve or lend pieces.": "Вам не разрешено резервировать и выдавать изделия.",
  "That change is not made in the Catalogue.": "Это изменение делается не в каталоге.",
  "The piece was not found.": "Изделие не найдено.",
  "The piece has changed meanwhile. Look again.": "Изделие тем временем изменилось. Посмотрите ещё раз.",
  "The note can be at most 500 characters.": "Заметка: не больше 500 знаков.",
  "No client with that reference.": "Клиента с таким номером нет.",
});
const PIECES_SHOWN = 6, RESERVE_DAYS = 3;
const PIECE_KEY = { in_stock: "in", reserved: "reserved", booked_out: "booked", damaged: "damaged" };

// The boutique's day (Tashkent, five hours ahead all year), n days on, as the date fields and the database write it.
const dayFrom = (n) => new Date(Date.now() + (5 + 24 * n) * 3600e3).toISOString().slice(0, 10);
// "28 Dec 2026", from a day alone: no time zone moves it. The months are written out: the browser's Russian ones have a dot.
const PIECE_MONTHS = { en: "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), ru: "янв фев мар апр мая июн июл авг сен окт ноя дек".split(" ") };
const dayText = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return d + " " + PIECE_MONTHS[LANG === "ru" ? "ru" : "en"][m - 1] + " " + y; };
const pieceName = (p) => p.serial || tr("No serial number");
const pieceLine = (p) => [pieceName(p), p.size ? tr("Size {s}", { s: p.size }) : null].filter(Boolean).join(" · ");
// "until 28 Dec 2026"; past its day: "was until 28 Dec 2026"
const pieceDay = (p) => (!p.until ? null : tr(p.until < dayFrom(0) ? "was until {d}" : p.state === "booked_out" ? "back {d}" : "until {d}", { d: dayText(p.until) }));

// Only the serial is in the address, after the "#".
const sellLink = (p) => xtLink(el("a", { class: "btn", href: kitToolHref("registry", "#/sell/" + encodeURIComponent(p.serial)), "aria-label": tr("Sell this: {p}", { p: pieceName(p) }), text: tr("Sell this") }));

/* ---------------------------------------------------- on the design page */
function piecesBlock(d, v) {
  const all = v.piece_states;
  if (S.client || !Array.isArray(all) || !all.length) return null;
  // the labelled ones first: they are what a colleague looks for
  const sorted = [...all.filter((p) => p.state !== "in_stock"), ...all.filter((p) => p.state === "in_stock")];
  const open = S.piecesAll === v.variant_id, shown = open || sorted.length <= PIECES_SHOWN ? sorted : sorted.slice(0, PIECES_SHOWN);
  const button = (p, label, name, act) => el("button", { class: "btn", type: "button", "aria-label": tr(name, { p: pieceName(p) }), onclick: act, text: tr(label) });
  const acts = (p) => {
    const sell = p.state === "in_stock" && d.can_sell && p.serial ? sellLink(p) : null, may = d.can_reserve && p.state !== "damaged";
    const own = !may ? [] : p.state === "in_stock"
      ? [button(p, "Reserve", "Reserve {p}", () => openPiece(p, "reserved")), button(p, "Marketing", "Marketing: {p}", () => openPiece(p, "booked_out"))]
      : [button(p, "Back in stock", "Back in stock: {p}", () => pieceBack(p))];
    return sell || own.length ? el("div", { class: "p-act" }, [sell, ...own]) : null;
  };
  const row = (p) => {
    const day = pieceDay(p), who = p.client_name || p.client;
    return el("li", { class: "piece", "data-piece": p.piece_id }, [
      el("div", { class: "p-main" }, [
        el("div", { class: "p-name", text: pieceLine(p) }),
        el("div", { class: "p-state" }, [stockWord(PIECE_KEY[p.state]), day ? el("span", { class: "p-day", text: day }) : null]),
        who ? el("div", { class: "p-note", text: tr("For {who}", { who }) }) : null,
        p.note ? el("div", { class: "p-note", text: p.note }) : null,
      ]),
      acts(p),
    ]);
  };
  return el("section", { class: "mp-pieces", "aria-label": tr("Pieces") }, [
    el("div", { class: "lbl", text: tr("Pieces") }),
    el("ul", { class: "piece-list" }, shown.map(row)),
    shown.length < sorted.length ? el("button", { class: "btn quiet", id: "pieces-all", type: "button", text: tr("Show all {n} pieces", { n: sorted.length }),
      onclick: () => { S.piecesAll = v.variant_id; render(); const next = document.querySelectorAll(".piece")[PIECES_SHOWN], b = next && $("a, button", next); if (b) b.focus({ preventScroll: true }); } }) : null,
  ]);
}
// The page is drawn again after a change: a keyboard stays on the piece it was on.
function pieceFocus() {
  const n = document.activeElement, li = n && n.closest && n.closest(".piece");
  if (!li) return null;
  const id = li.dataset.piece, was = n.tagName === "A" ? "a, button" : "button";
  return () => {
    if (S.locked || document.activeElement !== document.body) return;
    const to = [...document.querySelectorAll(".piece")].find((x) => x.dataset.piece === id), b = to && $(was, to);
    if (b) b.focus({ preventScroll: true });
  };
}

/* ----------------------------------------------- what is asked for a label */
// Half a date reads as none, and the browser says nothing of it while it is typed: the field itself is asked.
const halfDate = (P) => { const v = P.els && P.els.until.validity; return !!v && v.badInput; };
const pieceTyped = () => !!(S.piece && !S.piece.sending && !S.piece.done && (S.piece.until !== S.piece.until0 || halfDate(S.piece) || S.piece.client.trim() || S.piece.note.trim()));
function openPiece(p, state) {
  const until0 = state === "reserved" ? dayFrom(RESERVE_DAYS) : "";
  const P = S.piece = { p, state, until: until0, until0, client: "", note: "", sending: false, done: false, wrong: null, error: null, design: S.model.id };
  P.form = el("form", { class: "panel sheet piece-form", role: "dialog", "aria-modal": "true", novalidate: "novalidate", onsubmit: (e) => { e.preventDefault(); savePiece(P); } });
  renderPieceForm();
  openPanel(P.form, { focus: state === "reserved" ? "#pc-until" : "#pc-note", opener: '.piece[data-piece="' + p.piece_id + '"] button', closed: () => { S.piece = null; }, holds: pieceTyped });
}
// What is wrong before anything is sent: [the field, the words].
function pieceWrong(P) {
  if (halfDate(P)) return ["until", "That is not a date."];
  if (P.until && P.until < dayFrom(0)) return ["until", "The date is in the past."];
  if (P.state === "booked_out" && !P.note.trim()) return ["note", "Write who has it and why."];
  return null;
}
async function savePiece(P) {
  if (P.sending) return;
  P.wrong = pieceWrong(P); P.error = null;
  if (P.wrong) { syncPiece(P); P.els[P.wrong[0]].focus(); return; }
  P.sending = true; syncPiece(P);
  const failed = await setPiece(P.design, { piece_id: P.p.piece_id, from: P.p.state, since: P.p.since, state: P.state, until: P.until || null, client: P.state === "reserved" ? P.client.trim() || null : null, note: P.note.trim() || null }, () => { P.done = true; });
  P.sending = false;
  if (S.locked) return;
  if (failed) {
    if (S.piece !== P) { staffToast(failedWords(failed), true); return; }   // the panel was left meanwhile
    P.error = failed; syncPiece(P); return;
  }
  if (S.piece === P) { kitConfirmCancel(); S.panel.close(true, "sent"); }
  staffToast(tr(P.state === "reserved" ? "Reserved." : "Lent to marketing."));
}
const pieceBusy = new Set();   // the pieces whose answer is on its way
// The question is about the page it was asked on: another page, or client view, takes it away.
let pieceAsking = false;
const pieceUnask = () => { if (pieceAsking) kitConfirmCancel(); };
async function pieceBack(p) {
  if (pieceBusy.has(p.piece_id)) return;
  const design = S.model.id;
  pieceAsking = true;
  const yes = await kitConfirm({ title: tr("Put this piece back in stock?"), lang: LANG, ok: tr("Back in stock"),
    body: [pieceLine(p), [tr(STOCK_WORD[PIECE_KEY[p.state]]), pieceDay(p)].filter(Boolean).join(", "), tr("It can be sold again. The date, the client and the note are taken off.")] });
  pieceAsking = false;
  if (!yes || S.locked || S.client || pieceBusy.has(p.piece_id)) return;
  pieceBusy.add(p.piece_id);
  const failed = await setPiece(design, { piece_id: p.piece_id, from: p.state, since: p.since, state: "in_stock" });
  pieceBusy.delete(p.piece_id);
  if (S.locked) return;
  staffToast(failed ? failedWords(failed) : tr("The piece is back in stock."), !!failed);
}
// Sends one change, then asks again for the design and for the cards that show it, also when it was refused: the piece may
// not be what the page says. Answers with the words of a refusal (saveFailed), or null.
async function setPiece(design, change, saved) {
  const sess = S.session;
  let failed = null;
  try { await call("set_piece_state", change); if (saved) saved(); } catch (e) { failed = saveFailed(e, "The label was not saved.", ["No answer came: the label may or may not be saved.", "Look at the piece before you try again."]); }
  if (S.locked || S.client || S.session !== sess) return failed;   // client view asks for everything when it is left
  const it = (m) => !!m && (m.model_id === design || ((m.fold && m.fold.versions) || []).some((x) => x.model_id === design));
  if (S.model) S.model.sisters = null;
  await askAgain(it, (d) => !!d && (it(d.model) || (d.linked || []).some(it)));
  return failed;
}
// Drawn once, and again only in another language, as the error report is (floor.js renderReport).
function renderPieceForm() {
  const P = S.piece;
  if (!P) return;
  if (P.lang === LANG) { syncPiece(P); return; }
  P.lang = LANG;
  const reserve = P.state === "reserved", title = tr(reserve ? "Reserve a piece" : "Lend to marketing");
  const typed = (key) => (e) => { P[key] = e.target.value; if (P.wrong && P.wrong[0] === key) { P.wrong = null; syncPiece(P); } };
  const until = el("input", { type: "date", id: "pc-until", min: dayFrom(0), "aria-describedby": "pc-until-err", oninput: typed("until"), onchange: typed("until") });
  const client = reserve ? el("input", { type: "text", id: "pc-client", maxlength: "20", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "DLD-…", oninput: typed("client") }) : null;
  const note = el("textarea", { id: "pc-note", rows: "3", maxlength: "500", "aria-required": reserve ? null : "true", "aria-describedby": "pc-note-err pc-note-hint", oninput: typed("note") });
  until.value = P.until; note.value = P.note; if (client) client.value = P.client;
  const err = (id) => el("p", { class: "err", id, role: "alert" });
  const untilErr = err("pc-until-err"), noteErr = err("pc-note-err"), fail = el("div"), send = el("button", { class: "btn primary", type: "submit" });
  const label = (id, text, optional) => el("label", { class: "lbl", for: id, text: tr(text) + (optional ? " · " + tr("Optional") : "") });
  P.els = { until, client, note, untilErr, noteErr, fail, send };
  const when = el("div", { class: "grp" }, [label("pc-until", reserve ? "Until when" : "Return date", true), until, untilErr,
    reserve ? el("p", { class: "hint", text: tr("After this day the piece stays reserved until somebody puts it back in stock.") }) : null]);
  const why = el("div", { class: "grp" }, [label("pc-note", reserve ? "Note" : "Who has it and why", reserve), note, noteErr,
    el("p", { class: "hint", id: "pc-note-hint", text: tr("The whole team can read this. Write the client's reference, not the name.") })]);
  P.form.setAttribute("aria-label", title);
  P.form.replaceChildren(panelHead(title),
    el("div", { class: "scroll" }, [el("p", { class: "page-sub", text: pieceLine(P.p) }),
      ...(reserve ? [when, el("div", { class: "grp" }, [label("pc-client", "Client reference", true), client]), why] : [why, when]), fail]),
    el("footer", {}, [el("button", { class: "btn", type: "button", onclick: leavePanel, text: tr("Cancel") }), send]));
  P.said = undefined;
  syncPiece(P);
}
function syncPiece(P) {
  const { until, client, note, untilErr, noteErr, fail, send } = P.els;
  for (const n of [until, client, note]) if (n) n.readOnly = P.sending;
  for (const [key, n, line] of [["until", until, untilErr], ["note", note, noteErr]]) {
    const bad = !!P.wrong && P.wrong[0] === key, text = bad ? tr(P.wrong[1]) : "";
    if (bad) n.setAttribute("aria-invalid", "true"); else n.removeAttribute("aria-invalid");
    if (line.textContent !== text) line.textContent = text;
  }
  if (P.said !== P.error) { P.said = P.error; fail.replaceChildren(...(P.error ? [errorPanel(tr(P.error.title), tr(...P.error.text))] : [])); if (P.error) fail.scrollIntoView({ block: "nearest" }); }
  send.textContent = tr(P.sending ? "Saving…" : P.state === "reserved" ? "Reserve" : "Save");   // never disabled: it would drop the focus
  if (P.sending) send.setAttribute("aria-disabled", "true"); else send.removeAttribute("aria-disabled");
}
