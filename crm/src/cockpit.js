/* ===========================================================================
   The cockpit (24 Nov 2026)
   A sales rep's own cabinet beside the list of all clients: the dates coming up
   for her clients, who to contact (never approached, or not for 230 days),
   purchases still to follow up, what clients asked for and did not get, and her
   clients by value. One document from crm-api `cockpit`, computed in the
   database. A login that is a rep sees its own; a login that is not a rep
   chooses whose to look at. Every row opens the client's card.
   ========================================================================= */
Object.assign(RU, {
  "My clients": "Мои клиенты", "Cockpit": "Кабинет",
  "{rep} · my clients": "{rep} · мои клиенты", "{rep} · clients": "{rep} · клиенты",
  "Choose a sales rep": "Выберите продавца", "Sales rep": "Продавец",
  "Choose a sales rep to see their dates, who to contact and follow-ups.": "Выберите продавца, чтобы увидеть даты, кому написать и что довести до конца.",
  "Loading the cockpit…": "Загружаем кабинет…", "Could not load the cockpit.": "Не удалось загрузить кабинет.",
  "To contact": "Связаться", "{a} never approached · {b} not for {d} days": "{a} без контакта · {b} более {d} дн.",
  "Dates, next 30 days": "Даты, ближайшие 30 дней", "birthdays and important dates": "дни рождения и важные даты",
  "Contacted, last 30 days": "Контакты за 30 дней", "{pct} of my clients": "{pct} моих клиентов", "{pct} of the clients": "{pct} клиентов",
  "Dates coming up": "Ближайшие даты", "From a week back to 30 days ahead. A client whose date has just passed can still be congratulated. Do not contact those marked so.": "От недели назад до 30 дней вперёд. Если дата уже прошла, клиента ещё можно поздравить. Не связывайтесь с теми, у кого отметка «Не беспокоить».",
  "No dates in the next 30 days.": "В ближайшие 30 дней дат нет.",
  "What": "Событие",
  "Birthday · turns {n}": "День рождения · исполняется {n}", "Anniversary": "Годовщина", "Partner's birthday": "День рождения партнёра",
  "Child's birthday": "День рождения ребёнка", "Date": "Дата", "{what} · {n}": "{what} · {n}",
  "do not contact": "не беспокоить",
  "yesterday": "вчера", "{n} ago": "{n} назад",
  "Who to contact": "Кому написать или позвонить", "Never approached, or not for {d} days or more. Highest lifetime spend first; do-not-contact left out.": "Ни разу не связывались или не связывались {d} дней и больше. Сначала самые ценные; «не беспокоить» не показаны.",
  "Showing the first {n} of {total}.": "Показаны первые {n} из {total}.",
  "Everyone has been approached in the last {d} days.": "Со всеми связывались за последние {d} дней.",
  "Why": "Почему",
  "never approached": "ни разу не связывались", "not approached for {n}": "не связывались {n}",
  "Purchases to follow up": "Покупки: довести до конца", "Bought in the last 75 days and not approached since. Two days: a thank-you. Two weeks: a check-in. Two months: the next idea.": "Купили за последние 75 дней, и с тех пор с ними не связывались. Через два дня — благодарность. Через две недели — узнать, всё ли нравится. Через два месяца — новая идея.",
  "No purchases waiting for a follow-up.": "Покупок, ожидающих контакта, нет.",
  "Step": "Шаг", "Bought": "Покупка", "Thank-you": "Благодарность", "Check-in": "Узнать впечатления", "Next idea": "Новая идея",
  "What clients asked for": "О чём спрашивали клиенты", "Open requests from the chats: asked for something that was not there.": "Открытые запросы из чатов: спрашивали то, чего не было.",
  "Asked": "Спросили", "Request": "Запрос",
  "My clients by value": "Мои клиенты по ценности", "Clients by value": "Клиенты по ценности", "The first {n}, highest lifetime spend first.": "Первые {n}, сначала самые ценные.",
  "Open all {n} in the list": "Открыть все {n} в списке", "Last contact": "Последний контакт", "No clients are attached yet.": "Клиенты пока не закреплены.",
  "The cockpit is for sales reps and their managers. This login has no clients of its own.": "Кабинет предназначен для продавцов и их руководителей. За этим логином клиенты не закреплены.", "Amount": "Сумма",
});
PL.year = PL.year || { en: ["year", "years"], ru: ["год", "года", "лет"] };

const CK_KINDS = { birthday: "Birthday", anniversary: "Anniversary", partner_birthday: "Partner's birthday", child_birthday: "Child's birthday", other: "Date" };
const CK_STAGES = { two_days: "Thank-you", two_weeks: "Check-in", two_months: "Next idea" };
let ckSeq = 0;
// Locking drops whatever is still on its way: the next person must never be shown the last one's cockpit.
function ckForget() { ckSeq++; S.ck = null; }
async function loadCockpit(rep) {
  const seq = ++ckSeq;
  S.ck = { loading: true, rep: rep || (S.ck && S.ck.rep) || null, doc: S.ck && S.ck.doc && !rep ? S.ck.doc : null };
  renderCockpit();
  try {
    const d = await call("cockpit", S.ck.rep ? { rep: S.ck.rep } : {});
    if (seq !== ckSeq) return;
    let mine = null;
    if (d.rep) mine = await call("clients", { record_type: "client", client_owner: d.rep, order_by: "spend", dir: "desc", limit: 25, offset: 0 });
    if (seq !== ckSeq || S.locked) return;        // locked meanwhile: this answer belongs to the session that left
    S.ck = { loading: false, rep: d.rep, doc: d, mine, error: null };
  } catch (e) {
    if (seq !== ckSeq || S.locked) return;
    S.ck = { loading: false, rep: S.ck && S.ck.rep, doc: null, error: e.message };
  }
  renderCockpit();
}
function ckRel(n) {
  return n === 0 ? tr("today") : n === 1 ? tr("tomorrow") : n === -1 ? tr("yesterday") : n > 0 ? tr("in {n}", { n: pl(n, "day") }) : tr("{n} ago", { n: pl(-n, "day") });
}
const ckName = (r) => blank(r.name || r.display_name) ? tr("Unnamed record") : (r.name || r.display_name);
// One table whose rows open the client's card; the client leads the row, and the block it becomes in a frame of px or less.
// heads: the other columns; right: the first of them that is a figure.
function ckTable(id, px, title, heads, rows, cells, right) {
  const t = kitTable(id, px, [tr("Client"), ...heads].map((label, i) => ({ label, r: i >= right })), rows.map((r) => ({ id: r.client_id, open: () => openCard(r.client_id),
    name: tr("Open {id}", { id: r.client_id }) + " — " + ckName(r), cells: cells(r) })), title);
  t.id = id;
  return t;
}
const ckWho = (r, extra) => whoCell(ckName(r), r.client_id, extra);
// Said beside the client in the dates, the requests and the clients by value; the database leaves such a client out of the lists that ask for a contact.
const ckDnc = (r) => (r.do_not_contact ? " · " + tr("do not contact") : null);
const ckDay = (iso) => el("span", { class: "day", text: fmtDate(iso) });
const ckCount = (n, unit) => pl(n, unit).replace(" ", "\u00a0");   // «716 дней» stays on one line
const ckNone = (id, text) => el("p", { class: "empty-line", id, text });
function ckDates(d) {
  const what = (r) => {
    if (r.kind === "birthday") return r.years ? tr("Birthday · turns {n}", { n: r.years }) : tr("Birthday");
    const base = blank(r.label) ? tr(CK_KINDS[r.kind] || "Date") : r.label;
    return r.years ? tr("{what} · {n}", { what: base, n: ckCount(r.years, "year") }) : base;
  };
  const rows = d.dates || [];
  return card(tr("Dates coming up"), tr("From a week back to 30 days ahead. A client whose date has just passed can still be congratulated. Do not contact those marked so."), [
    rows.length ? ckTable("ck-dates", 420, tr("Dates coming up"), [tr("When"), tr("What")], rows, (r) => [
      ckWho(r, [ckDnc(r), r.confirmed === false ? " · " + tr("date to confirm") : null]),
      nearCell(fmtNear(r.on), ckRel(r.in_days), r.in_days <= 7), what(r)], 9)
      : ckNone("ck-dates", tr("No dates in the next 30 days.")),
  ], "ck-card");
}
function ckContact(d) {
  const rows = d.to_contact || [], total = num(d.to_contact_total);
  return card(tr("Who to contact"), tr("Never approached, or not for {d} days or more. Highest lifetime spend first; do-not-contact left out.", { d: d.days }), [
    rows.length ? ckTable("ck-contact", 580, tr("Who to contact"), [tr("Why"), tr("Last purchase"), tr("Lifetime spend")], rows, (r) => [
      ckWho(r, r.record_type === "prospect" ? [" · " + tr("Prospect")] : null),
      r.reason === "never" ? tr("never approached") : tr("not approached for {n}", { n: ckCount(num(r.days_since), "day") }),
      r.last_purchase_at ? fmtDate(r.last_purchase_at) : "—",
      el("span", { title: fmtSum(r.spend), text: num(r.spend) ? fmtShort(r.spend) : "—" })], 3)
      : ckNone("ck-contact", tr("Everyone has been approached in the last {d} days.", { d: d.days })),
    total > rows.length ? el("p", { class: "note ck-more", text: tr("Showing the first {n} of {total}.", { n: rows.length, total }) }) : null,
  ], "ck-card");
}
function ckFollow(d) {
  const rows = d.follow_ups || [];
  return card(tr("Purchases to follow up"), tr("Bought in the last 75 days and not approached since. Two days: a thank-you. Two weeks: a check-in. Two months: the next idea."), [
    rows.length ? ckTable("ck-follow", 540, tr("Purchases to follow up"), [tr("Step"), tr("Bought"), tr("Amount")], rows, (r) => [
      ckWho(r), nearCell(tr(CK_STAGES[r.stage] || "Check-in"), ckRel(-num(r.days_since))), ckDay(r.sold_at), el("span", { title: fmtSum(r.net), text: fmtShort(r.net) })], 3)
      : ckNone("ck-follow", tr("No purchases waiting for a follow-up.")),
  ], "ck-card");
}
function ckMissed(d) {
  const rows = d.missed || [];
  if (!rows.length) return null;
  return card(tr("What clients asked for"), tr("Open requests from the chats: asked for something that was not there."), [
    ckTable("ck-missed", 520, tr("What clients asked for"), [tr("Asked"), tr("Request")], rows, (r) => [
      ckWho(r, [ckDnc(r)]), ckDay(r.asked_at), el("div", {}, [blank(r.brand) ? null : el("div", { text: r.brand }), el("div", { class: blank(r.brand) ? null : "small", text: blank(r.excerpt) ? "—" : r.excerpt })])], 9),
  ], "ck-card");
}
function ckClients(d, own) {
  const m = S.ck.mine || { rows: [], total: 0 };
  const all = () => drill({ owner: d.rep }, "", "client");
  return card(tr(own ? "My clients by value" : "Clients by value"), m.rows.length ? tr("The first {n}, highest lifetime spend first.", { n: m.rows.length }) : null, [
    m.rows.length ? ckTable("ck-clients", 560, tr("Clients by value"), [tr("Last purchase"), tr("Last contact"), tr("Lifetime spend")], m.rows, (r) => [
      ckWho(r, [ckDnc(r)]), r.last_purchase_at ? fmtDate(r.last_purchase_at) : "—", r.last_contact_on ? fmtDate(r.last_contact_on) : "—",
      el("span", { title: fmtSum(r.lifetime_spend_uzs), text: fmtShort(r.lifetime_spend_uzs) })], 3)
      : ckNone("ck-clients", tr("No clients are attached yet.")),
    el("button", { class: "btn card-act", type: "button", id: "ck-clients-all", onclick: all, text: tr("Open all {n} in the list", { n: num(m.total) }) }),
  ], "ck-card ck-wide");
}
function ckKpis(d, own) {
  const s = d.summary || {}, n = num(s.clients);
  const jump = (id) => () => { const t = $("#" + id); if (t) { t.scrollIntoView({ behavior: "smooth", block: "center" }); } };
  const wrap = (id, t) => { t.id = id; return t; };
  return figures([
    wrap("ck-kpi-clients", tile({ label: tr(own ? "My clients" : "Clients"), val: String(n), sub: tr("{spend} lifetime spend", { spend: fmtShort(s.spend) }), subTitle: fmtSum(s.spend), onclick: jump("ck-clients") })),
    wrap("ck-kpi-contact", tile({ label: tr("To contact"), val: String(num(s.never_contacted) + num(s.overdue)),
      sub: tr("{a} never approached · {b} not for {d} days", { a: num(s.never_contacted), b: num(s.overdue), d: d.days }), onclick: jump("ck-contact") })),
    wrap("ck-kpi-dates", tile({ label: tr("Dates, next 30 days"), val: String(num(s.dates_next_30)), sub: tr("birthdays and important dates"), onclick: jump("ck-dates") })),
    wrap("ck-kpi-touched", tile({ label: tr("Contacted, last 30 days"), val: String(num(s.contacted_30d)),
      sub: tr(own ? "{pct} of my clients" : "{pct} of the clients", { pct: pctOf(num(s.contacted_30d), n) }) })),
  ], "ins-kpis", "ck-kpis");
}
function ckPicker(d) {
  const reps = (d && d.reps) || [];
  return el("label", { class: "ck-pick" }, [el("span", { class: "lbl", text: tr("Sales rep") }),
    el("select", { id: "ck-rep", "aria-label": tr("Sales rep"), onchange: (e) => { if (e.target.value) loadCockpit(e.target.value); } },
      [el("option", { value: "", text: tr("Choose a sales rep") })].concat(reps.map((r) => el("option", { value: r, selected: S.ck && S.ck.rep === r ? true : null, text: who(r) })))) ]);
}
function renderCockpit() {
  const host = $("#cockpit-host");
  if (!host) return;
  host.innerHTML = "";
  const tab = $('.kit-tab[data-view="cockpit"]');
  if (tab) tab.textContent = tr(cockpitWord());      // it follows whose cockpit is on screen
  const k = S.ck || {}, d = k.doc;
  // own: the cockpit on screen is this login's own. pick: this login may choose whose to look at (an older answer
  // without the flag meant "anyone who is not a rep").
  const pick = d ? (d.can_pick !== undefined ? !!d.can_pick : !d.own) : false;
  const own = !!(d && d.rep && d.own && d.rep === d.own);
  if (k.error) {
    host.append(viewHead(tr("Cockpit")), viewFailed(tr("Could not load the cockpit."), k.error, () => loadCockpit()));
    return;
  }
  if (!d) { host.append(viewHead(tr("Cockpit")), stateBox("loading", tr("Loading the cockpit…"))); return; }
  const head = viewHead(d.rep ? tr(own ? "{rep} · my clients" : "{rep} · clients", { rep: who(d.rep) }) : tr("Cockpit"), "ck-title", pick ? ckPicker(d) : null);
  if (!d.rep) {
    host.append(head, frame(null, null, [el("p", { class: "lede", id: "ck-none", text: tr(pick ? "Choose a sales rep to see their dates, who to contact and follow-ups."
      : "The cockpit is for sales reps and their managers. This login has no clients of its own.") })]));
    return;
  }
  host.setAttribute("aria-busy", k.loading ? "true" : "false");
  host.append(head, ckKpis(d, own), el("div", { class: "ck-grid" }, [ckDates(d), ckContact(d), ckFollow(d), ckMissed(d), ckClients(d, own)]));
}
