/* ===========================================================================
   The Reservations tab on a client's page: the pieces of the boutique reserved for this client now, and earlier ones
   with how each ended. A piece is reserved in the Catalogue (or in Inventory); nothing is changed here.
   One document from crm-api, `reservations` on the card: { now: [...], before: [...] } (crm_client_reservations).
   ========================================================================= */
Object.assign(RU, {
  "Reservations": "Резервы",
  "Reserved now": "В резерве сейчас",
  "Before": "Ранее",
  "Until": "До",
  "no date": "без срока",
  "its day has passed": "срок прошёл",
  "Reserved": "В резерве",
  "Reserved by": "Кто поставил",
  "Note": "Заметка",
  "How it ended": "Чем закончилось",
  "Bought, {d}": "Куплено, {d}",
  "Sold, {d}": "Продано, {d}",
  "Put back in stock, {d}": "Возвращено в наличие, {d}",
  "No longer for this client, {d}": "Больше не для этого клиента, {d}",
  "Ended, {d}": "Завершено, {d}",
  "Size {n}": "Размер {n}",
  "Nothing is reserved for this client.": "Для этого клиента ничего не зарезервировано.",
  "Nothing is reserved for this client. A piece is reserved on its page in the Catalogue.": "Для этого клиента ничего не зарезервировано. Изделие ставят в резерв на его странице в каталоге.",
  "A piece is reserved for this client, so the record cannot be deleted. Put the piece back in stock first.":
    "Для клиента зарезервировано изделие, поэтому запись нельзя удалить. Сначала верните изделие в наличие.",
  "Reservations ending": "Резервы заканчиваются",
  "Pieces reserved for these clients whose day is today or has passed. Each stays reserved until it is put back in stock in the Catalogue.":
    "Изделия в резерве для этих клиентов, срок которых сегодня или уже прошёл. Они остаются в резерве, пока их не вернут в наличие в каталоге.",
});
Object.assign(PL, {
  piece: { en: ["piece", "pieces"], ru: ["изделие", "изделия", "изделий"] },
  reservation: { en: ["reservation", "reservations"], ru: ["резерв", "резерва", "резервов"] },
});

// null: the service does not give them yet; there is no tab then.
const reservedOf = (data) => (data && data.reservations) || null;
const reservedNow = (data) => { const r = reservedOf(data); return (r && r.now) || []; };
const RES_ENDED = { bought: "Bought, {d}", sold: "Sold, {d}", released: "Put back in stock, {d}", changed: "No longer for this client, {d}", other: "Ended, {d}" };

const daysTo = (iso) => Math.round((Date.parse(String(iso).slice(0, 10) + "T00:00:00Z") - Date.parse(todayIso() + "T00:00:00Z")) / 86400000);
// "12 – 15 Nov 2026", "28 Oct – 3 Nov 2026", or the one day.
function daySpan(from, to) {
  const a = boutiqueDay(from), b = boutiqueDay(to);
  if (a === b) return fmtDate(b);
  const [y, m, d] = a.split("-").map(Number);
  return (a.slice(0, 7) === b.slice(0, 7) ? String(d) : dayText(d, m, a.slice(0, 4) === b.slice(0, 4) ? null : y)) + " – " + fmtDate(b);
}
// The piece: its picture, its name in the Catalogue, then the brand, the stock number and the size.
const reservedName = (l) => pieceName({ ...l, item: blank(l.item) ? l.article || l.serial : l.item });
const reservedMeta = (l) => [l.serial, blank(l.size) ? null : tr("Size {n}", { n: l.size })].filter((x) => !blank(x)).join(" · ");
const reservedPiece = (l) => el("div", { class: "piece" }, [pieceThumb(l), el("div", {}, [
  el("div", { class: "item", text: reservedName(l) }),
  el("div", { class: "l1" }, [blank(l.brand) ? null : el("b", { text: brandLabel(l.brand) }), (blank(l.brand) || !reservedMeta(l) ? "" : " · ") + reservedMeta(l)])])]);
function untilCell(iso) {
  if (!iso) return el("span", { class: "muted", text: tr("no date") });
  const n = daysTo(iso);
  return nearCell(fmtDate(iso), n < 0 ? tr("its day has passed") : ckRel(n), n <= 0);
}
// The purchases' own table (class "lines"), which turns into blocks in the same frame.
function reservedTable(cols, rows, title) {
  const t = kitTable("lines", 740, cols, rows, title);
  t.querySelectorAll("td:last-child").forEach((n) => n.classList.add("act"));
  return t;
}
const reservedLinks = (l) => { const acts = [catalogueLink(l), ticketLink(l)].filter(Boolean); return acts.length ? el("div", { class: "line-acts" }, acts) : null; };

function sectionReservations(data) {
  const r = reservedOf(data) || {}, now = r.now || [], before = r.before || [];
  const price = tr("Price") + ", " + SUM_UNIT();
  return [
    cardBlock("reserved-now", tr("Reserved now"), now.length ? pl(now.length, "piece") : null, [now.length
      ? reservedTable([{ label: tr("Piece") }, { label: tr("Until") }, { label: tr("Reserved by") }, { label: tr("Note") }, { label: price, r: true }, { label: tr("Links") }],
        now.map((l) => [reservedPiece(l), untilCell(l.until), [blank(l.by) ? null : who(l.by), l.since ? fmtDate(l.since) : null].filter(Boolean).join(", ") || null,
          blank(l.note) ? null : el("span", { class: "res-note", text: l.note }), l.price_uzs ? fmtSum(l.price_uzs, false) : null, reservedLinks(l)]), tr("Reserved now"))
      : el("p", { class: "muted", text: tr(before.length ? "Nothing is reserved for this client." : "Nothing is reserved for this client. A piece is reserved on its page in the Catalogue.") })]),
    before.length ? cardBlock("reserved-before", tr("Before"), pl(before.length, "reservation"), [
      reservedTable([{ label: tr("Piece") }, { label: tr("Reserved") }, { label: tr("Reserved by") }, { label: tr("How it ended") }, { label: tr("Links") }],
        before.map((l) => [reservedPiece(l), daySpan(l.since, l.to), blank(l.by) ? null : who(l.by),
          tr(RES_ENDED[l.ended] || RES_ENDED.other, { d: fmtDate(l.ended === "bought" && l.sold_at ? l.sold_at : l.to) }), reservedLinks(l)]), tr("Before"))]) : null,
  ].filter(Boolean);
}

/* -------------------------------------------------------------- the cockpit */
// Pieces reserved for this rep's own clients whose day is today or gone. No card where there are none.
function ckReservations(d) {
  const rows = d.reservations || [];
  if (!rows.length) return null;
  return card(tr("Reservations ending"), tr("Pieces reserved for these clients whose day is today or has passed. Each stays reserved until it is put back in stock in the Catalogue."), [
    ckTable("ck-reservations", 480, tr("Reservations ending"), [tr("Until"), tr("Piece")], rows, (r) => [
      ckWho(r), nearCell(fmtNear(r.until), ckRel(num(r.in_days)), true),
      el("div", {}, [el("div", { text: reservedName(r) }), el("div", { class: "small", text: [r.brand ? brandLabel(r.brand) : null, reservedMeta(r)].filter(Boolean).join(" · ") })])], 9,
      (r) => { S.cardTab = "reservations"; openCard(r.client_id); }),
  ], "ck-card");
}
