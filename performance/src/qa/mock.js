// A stand-in for perf-api, for the page checks in qa/test.js. handle(body) -> [status, json] with the statuses and
// sentences of performance/src/api/README.md. Invented figures only (the scenario of db/tests/perf_t1_performance.sql).
// The arithmetic here is the least the page needs to redraw after a save or a correction; the real figures are the
// database's (perf_month) and are tested there.
// demo: sees and edits. boss: sees, edits, has "My performance" and the managers' right. viewer: sees only. viewmy: sees and has
// "My performance", cannot edit. ann, bee: "My performance" alone, each tied to a person of the split. plain: "My performance"
// alone and not a seller (no Sells tick in Access).
const PASSCODES = { demo: { name: "Demo Director", perf: true, edit: true }, boss: { name: "Boss Zz", perf: true, edit: true, my: true, managers: true }, viewer: { name: "Viewer Zz", perf: true, edit: false },
  viewmy: { name: "Viewer My Zz", perf: true, edit: false, my: true }, floor: { name: "Floor Seller", perf: false, edit: false },
  ann: { name: "Zz Person Ann", my: true, person: "20000000-0000-4000-8000-00000000000a" }, bee: { name: "Zz Person Bee", my: true, person: "20000000-0000-4000-8000-00000000000b" },
  plain: { name: "Zz Plain", my: true } };
const delay = {};
let sessions, calls, failNext, inputs, marks, expired, people, mgrCards, mgrNextId, rules;
let big = null;           // the big ticket bonus: off, as in the scheme of the scenario; a test switches it on (setBig)
let oldService = false;   // ping answers as the service from before the target split did: no `tabs`
// The people who can be given a target (perf_sellers): the switched-on sellers (the Sells tick in Access): person, name,
// label, and seller (since 5.3b the label; the rows are tied to the person).
const PEOPLE = [{ person_id: "20000000-0000-4000-8000-00000000000a", name: "Zz Person Ann", label: "Zz Ann", seller: "Zz Ann" },
  { person_id: "20000000-0000-4000-8000-00000000000b", name: "Zz Person Bee", label: "Zz Bee", seller: "Zz Bee" },
  { person_id: "20000000-0000-4000-8000-00000000000c", name: "Zz Person Cee", label: "Zz Cee", seller: "Zz Cee" }];

// A seller who has left: a former seller (Sells, switched off) seen on tickets of the last 24 months (perf_earlier_sellers),
// by label, not on the people list.
const EARLIER_NAMES = ["Zz Dee Left"];
// perf_earlier_sellers: the former sellers seen on the tickets, by label, in alphabetical order (here: the ticket names
// that are not a person of the list today)
const earlierSellers = () => [...new Set(EARLIER_NAMES.concat(TICKETS.map((t) => t.own_seller)))].filter((n) => !people.some((p) => p.seller === n))
  .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)).map((n) => ({ seller: n, name: n }));

const PERIOD = (net, gross, tickets, units, large, largeNet, life) => ({
  net, gross, net_usd: Math.round(net / 12000 * 100) / 100, discount_pct: gross > 0 ? Math.round((gross - net) / gross * 10000) / 10000 : null,
  tickets, units, upt: tickets ? Math.round(units / tickets * 100) / 100 : null, atv: tickets ? Math.round(net / tickets) : null,
  asp: units ? Math.round(net / units) : null, multi_item_share: tickets ? 0.25 : null,
  large: { tickets: large, net: largeNet }, base: { tickets: tickets - large, net: net - largeNet, avg: tickets - large ? Math.round((net - largeNet) / (tickets - large)) : null },
  clients: Math.max(0, tickets - 1), lifecycle: life, excluded: { tickets: 0, net: 0 },
});
const LIFE0 = { new: { tickets: 0, net: 0 }, returning: { tickets: 0, net: 0 }, recaptured: { tickets: 0, net: 0 }, no_record: { tickets: 0, net: 0 } };
const TICKETS = [
  { ticket_id: "10000000-0000-4000-8000-000000000001", ticket_no: "PF-A1", sold_at: "2031-10-02", source: "colibri", seller: "Zz Bee", own_seller: "Zz Ann", client_id: "DLD-9101", client: "Zztest One", note: "card; zzsold bee", basis: "retail", net: 50000000, units: 2, large: false, lifecycle: "recaptured", days_since: 630 },
  { ticket_id: "10000000-0000-4000-8000-000000000002", ticket_no: "PF-A2", sold_at: "2031-10-10", source: "colibri", seller: "Zz Ann", own_seller: "Zz Ann", client_id: "DLD-9102", client: "Zztest Two", note: null, basis: "retail", net: 130000000, units: 1, large: true, lifecycle: "returning", days_since: 131 },
  { ticket_id: "10000000-0000-4000-8000-000000000003", ticket_no: "PF-A3", sold_at: "2031-10-12", source: "delardi", seller: "Zz Ann", own_seller: "Zz Ann", client_id: "DLD-9104", client: "Zztest Four", note: null, basis: "retail", net: 24000000, units: 1, large: false, lifecycle: "new", days_since: null },
  { ticket_id: "10000000-0000-4000-8000-000000000004", ticket_no: "PF-A4", sold_at: "2031-10-15", source: "colibri", seller: "Zz Ann", own_seller: "Zz Ann", client_id: "DLD-9103", client: "Zztest Founder", note: null, basis: "founder", net: 5000000, units: 1, large: false, lifecycle: null, days_since: null },
  { ticket_id: "10000000-0000-4000-8000-000000000005", ticket_no: "PF-A5", sold_at: "2031-10-16", source: "colibri", seller: "Zz Ann", own_seller: "Zz Ann", client_id: "DLD-9104", client: "Zztest Four", note: "zzstaff discount", basis: "staff", net: 8000000, units: 1, large: false, lifecycle: null, days_since: null },
  { ticket_id: "10000000-0000-4000-8000-000000000006", ticket_no: "PF-A6", sold_at: "2031-10-20", source: "colibri", seller: "Zz Ann", own_seller: "Zz Ann", client_id: null, client: null, note: null, basis: "retail", net: 16000000, units: 1, large: false, lifecycle: "no_record", days_since: null },
  { ticket_id: "10000000-0000-4000-8000-000000000007", ticket_no: "PF-A7", sold_at: "2031-10-25", source: "colibri", seller: "Zz Ann", own_seller: "Zz Ann", client_id: "DLD-9102", client: "Zztest Two", note: null, basis: "retail", net: -10000000, units: -1, large: false, lifecycle: null, days_since: null },
];
const RULES = { bands: [{ from: 0.85, rate: 0.004 }, { from: 1.05, rate: 0.007 }, { from: 1.25, rate: 0.012 }],
  guardrail: [{ from: 1.02, factor: 1 }, { from: 0.92, factor: 0.96 }, { from: 0.82, factor: 0.91 }, { from: 0, factor: 0.83 }], person_cap: 1100000,
  programmes: [{ key: "two_piece", label: "Two-piece ticket", label_ru: "Чек из двух изделий", pays: 270000, max: 2, rule: { kind: "multi_item" } },
    { key: "focus", label: "Watch focus", label_ru: "Фокус на часы", pays: 640000, max: 3, rule: { kind: "category", category: "watch", exclude_brands: ["Zz Skip"] } },
    { key: "recaptured", label: "Client recaptured", label_ru: "Возвращённый клиент", pays: 430000, max: 2, rule: { kind: "lifecycle", value: "recaptured" } },
    { key: "newc", label: "New client", label_ru: "Новый клиент", pays: 220000, max: 2, rule: { kind: "lifecycle", value: "new" } }] };
const AUTO = { "Zz Ann": { two_piece: 0, focus: 0, recaptured: 0, newc: 1 }, "Zz Bee": { two_piece: 1, focus: 1, recaptured: 1, newc: 0 } };
const blankInputs = () => ({ plan_uzs: null, plan_tickets: null, plan_large_tickets: null, plan_large_uzs: null, visits: null, visits_appointment: null, fx: null, note: null,
  updated_by: null, updated_at: null, sellers: [] });

// "Whose sale it is" (perf_rules): the rules that leave a sale out of retail or give it to another person. The tickets of the
// scenario take their basis and seller from them, as perf_tickets does: a hand correction first, a client rule before a
// note rule, then the oldest rule.
const CLIENT_NAMES = { "DLD-9101": "Zztest One", "DLD-9102": "Zztest Two", "DLD-9103": "Zztest Founder", "DLD-9104": "Zztest Four" };
const hasWords = (t, r) => !!t.note && t.note.toLowerCase().includes(r.pattern.toLowerCase());
function basisRuleOf(t, k) {
  const client = k && k.client_id ? k.client_id : t.client_id;
  return rules.basis.filter((r) => (r.kind === "client" ? r.pattern === client : hasWords(t, r))).sort((a, b) => (a.kind === b.kind ? a.id - b.id : a.kind === "client" ? -1 : 1))[0] || null;
}
const sellerRuleOf = (t) => rules.seller.filter((r) => hasWords(t, r)).sort((a, b) => a.id - b.id)[0] || null;
function rulesDoc(s) {
  const nb = {}, ns = {};
  TICKETS.forEach((t) => { const k = marks[t.ticket_id] || {};
    if (!k.basis) { const r = basisRuleOf(t, k); if (r) nb[r.id] = (nb[r.id] || 0) + 1; }
    if (!k.seller) { const r = sellerRuleOf(t); if (r) ns[r.id] = (ns[r.id] || 0) + 1; } });
  // every mock ticket is of October 2031: a rule that decides one reaches one month, paid when a payout of it is typed
  const paid = ((inputs["2031-10"] || {}).sellers || []).some((x) => x.paid_uzs !== null && x.paid_uzs !== undefined), pm = (n) => (n && paid ? 1 : 0);
  return { since: "2030-10-17", can_edit: s.perf && s.edit, people: people.map((p) => Object.assign({}, p)), marks: Object.keys(marks).length, marks_recent: Object.keys(marks).length,
    basis: rules.basis.slice().sort((a, b) => (a.kind === b.kind ? a.id - b.id : a.kind === "client" ? -1 : 1)).map((r) => ({ id: r.id, kind: r.kind, pattern: r.pattern, basis: r.basis, note: r.note,
      client_name: r.kind === "client" ? CLIENT_NAMES[r.pattern] || null : null, added_by: r.added_by, added_at: r.added_at, tickets: nb[r.id] || 0, tickets_all: nb[r.id] || 0, paid_months: pm(nb[r.id]) })),
    seller: rules.seller.map((r) => { const p = people.find((x) => x.seller === r.seller);
      return { id: r.id, pattern: r.pattern, seller: r.seller, seller_name: p ? p.label : r.seller, on_list: !!p, added_by: r.added_by, added_at: r.added_at, tickets: ns[r.id] || 0, tickets_all: ns[r.id] || 0, paid_months: pm(ns[r.id]) }; }) };
}
function reset() {
  sessions = new Map(); calls = []; failNext = null; marks = {}; expired = false; oldService = false; big = null; mgrStores = [{ store_id: 1, name: "Zz Boutique" }];
  rules = { nextId: 10,
    basis: [{ id: 1, kind: "client", pattern: "DLD-9103", basis: "founder", note: null, added_by: null, added_at: null },
      { id: 2, kind: "note", pattern: "zzstaff", basis: "staff", note: "Zz staff price", added_by: "Demo Director", added_at: "2031-09-14T06:00:00Z" }],
    seller: [{ id: 1, pattern: "zzsold bee", seller: "Zz Bee", added_by: null, added_at: null },
      { id: 2, pattern: "zzsold old", seller: "Zz Old Hand", added_by: null, added_at: null }] };
  for (const k of Object.keys(delay)) delete delay[k];
  inputs = { "2031-10": Object.assign(blankInputs(), { plan_uzs: 200000000, plan_tickets: 5, plan_large_tickets: 1, plan_large_uzs: 100000000, visits: 16, visits_appointment: 4,
    note: "first plan", updated_by: "Demo Director", updated_at: "2031-11-01T06:00:00Z",
    sellers: [{ seller: "Zz Ann", person_id: PEOPLE[0].person_id, share_pct: 75, plan_uzs: 150000000, commission: true, eligible: true, programme_counts: {}, paid_uzs: 1400000 },
      { seller: "Zz Bee", person_id: PEOPLE[1].person_id, share_pct: 25, plan_uzs: 50000000, commission: false, eligible: true, programme_counts: {}, paid_uzs: null }] }) };
  people = PEOPLE.map((p) => Object.assign({}, p));
  // the managers' scorecards as stored (perf_manager_cards and their lines): invented people, amounts and thresholds
  mgrNextId = 40;
  mgrCards = [
    { card_id: 31, person_id: MGR_PEOPLE[0].person_id, month: "2031-10", currency: "USD", bonus: 1000, start_date: "2031-10-12", end_date: null, stores: [1], note: null, paid: 300,
      lines: [{ kind: "store_target", label: null, label_ru: null, weight_pct: 40, config: { steps: [{ from_pct: 80, pays_pct: 50 }, { from_pct: 100, pays_pct: 100 }] } },
        { kind: "discount", label: null, label_ru: null, weight_pct: 25, config: { max_pct: 6.5 } },
        { kind: "recaptured", label: "Zz clients back", label_ru: "Зз клиенты вернулись", weight_pct: 20, config: { target: 2, from: "2031-10-12", to: null } },
        { kind: "manual", label: "Zz visits", label_ru: null, weight_pct: 15, config: { target: 3, actual_manual: null } }] },
    { card_id: 32, person_id: MGR_PEOPLE[1].person_id, month: "2031-10", currency: "USD", bonus: null, start_date: null, end_date: null, stores: [1], note: null, paid: null, lines: [] },
    { card_id: 21, person_id: MGR_PEOPLE[0].person_id, month: "2031-09", currency: "EUR", bonus: 600, start_date: "2031-09-10", end_date: null, stores: [1], note: "Zz first month", paid: 430,
      lines: [{ kind: "store_target", label: "Zz store goal", label_ru: null, weight_pct: 70, config: { steps: [{ from_pct: 75, pays_pct: 50 }, { from_pct: 95, pays_pct: 100 }] } },
        { kind: "manual", label: "Zz visits", label_ru: "Зз визиты", weight_pct: 30, config: { target: 3, actual_manual: 4 } }] }];
}
// The managers' scorecards (perf_managers), with the least arithmetic the page needs: the real rules are the database's
// (db/tests/perf_t5_managers.sql). What the tickets give per month is fixed here.
const NO_MGR = "This account does not have access to the managers' KPIs.";
const MGR_PEOPLE = [{ person_id: "30000000-0000-4000-8000-00000000000d", name: "Zz Manager Dee" }, { person_id: "30000000-0000-4000-8000-00000000000e", name: "Boss Zz" },
  { person_id: "30000000-0000-4000-8000-00000000000f", name: "Zz Manager Eff" }];
const MGR_FACTS = { "2031-10": { net: 210000000, discount: 5.25, recaptured: 1, new: 1 }, "2031-09": { net: 90000000, plan: 120000000, discount: 7.1, recaptured: 2, new: 0 } };
const daysIn = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
function mgrCardOut(c) {
  const f = MGR_FACTS[c.month] || {}, plan = f.plan || ((inputs[c.month] || {}).plan_uzs) || null, dim = daysIn(c.month), last = c.month + "-" + String(dim).padStart(2, "0");
  const from = c.start_date || c.month + "-01", to = c.end_date || last, days = Number(to.slice(8)) - Number(from.slice(8)) + 1;
  let sub = 0;
  const lines = c.lines.map((l, i) => {
    const k = l.config, share = c.bonus * l.weight_pct / 100;
    const o = { pos: i + 1, kind: l.kind, label: l.label, label_ru: l.label_ru, weight_pct: l.weight_pct, config: JSON.parse(JSON.stringify(k)), share: Math.round(share) };
    let pay = 0;
    if (l.kind === "store_target") {
      const att = plan && f.net !== undefined ? f.net / plan : null;
      const n = att === null ? -1 : k.steps.reduce((a, b, j) => (b.from_pct / 100 <= att ? j : a), -1), step = n < 0 ? null : Object.assign({ n: n + 1 }, k.steps[n]);
      if (step) pay = share * step.pays_pct / 100;
      Object.assign(o, { actual: f.net === undefined ? 0 : f.net, target: plan, attainment: att === null ? null : Math.floor(att * 10000) / 10000, result: att === null ? "no_target" : step ? "step" : "not", step, stores_counted: plan ? [1] : [] });
    } else if (l.kind === "discount") {
      const d = f.discount === undefined ? null : f.discount, res = d === null ? "no_data" : d <= k.max_pct ? "met" : "not";
      if (res === "met") pay = share;
      Object.assign(o, { actual: d, target: k.max_pct, attainment: null, result: res });
    } else if (l.kind === "manual") {
      const n = k.actual_manual, res = n === null || n === undefined ? "pending" : n >= k.target ? "met" : "not";
      if (res === "met") pay = share;
      Object.assign(o, { actual: n === undefined ? null : n, target: k.target, attainment: n === null || n === undefined ? null : Math.round(n / k.target * 10000) / 10000, result: res });
    } else {
      const n = f[l.kind === "recaptured" ? "recaptured" : "new"] || 0, res = n >= k.target ? "met" : "not";
      if (res === "met") pay = share;
      Object.assign(o, { actual: n, target: k.target, attainment: Math.round(n / k.target * 10000) / 10000, result: res, from: k.from || c.month + "-01", to: k.to || last });
    }
    pay = Math.round(pay); sub += pay; o.payout = pay;
    return o;
  });
  const total = Math.round(sub * days / dim);
  return { card_id: c.card_id, person_id: c.person_id, name: (MGR_PEOPLE.find((p) => p.person_id === c.person_id) || {}).name, month: c.month + "-01", currency: c.currency,
    start_date: c.start_date, end_date: c.end_date, stores: c.stores.slice(), note: c.note, bonus: c.bonus, updated_by: "Boss Zz", updated_at: "2031-10-02T06:00:00Z",
    placeholder: !lines.length, lines, subtotal: sub, proration: { from, to, days, days_in_month: dim, factor: Math.round(days / dim * 10000) / 10000 },
    total, max_total: c.bonus === null ? null : Math.round(c.bonus * days / dim), paid: c.paid, difference: c.paid === null ? null : c.paid - total };
}
function mgrDoc(ym) {
  return { month: ym + "-01", this_month: "2031-10-01", month_over: ym < "2031-10",
    people: MGR_PEOPLE.map((p) => Object.assign({}, p)).sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1), stores: mgrStores.map((x) => Object.assign({}, x)),
    cards: mgrCards.filter((c) => c.month === ym).map(mgrCardOut).sort((a, b) => a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1) };
}
let mgrStores = [{ store_id: 1, name: "Zz Boutique" }];
// A month saved before the split by share: typed targets, no share, no person. One of its names is not on the list.
function seedLegacy(ym) {
  inputs[ym] = Object.assign(blankInputs(), { plan_uzs: 100000000, visits: 8, updated_by: "Demo Director", updated_at: "2031-10-01T06:00:00Z",
    sellers: [{ seller: "Zz Ann", person_id: null, share_pct: null, plan_uzs: 60000000, commission: true, eligible: true, programme_counts: {}, paid_uzs: null },
      { seller: "Zz Old Hand", person_id: null, share_pct: null, plan_uzs: 40000000, commission: false, eligible: true, programme_counts: {}, paid_uzs: null }] });
}
const prevOf = (ym) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 2, 1)); return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
const derived = (s, plan) => (s.share_pct !== null && s.share_pct !== undefined ? s.share_pct : plan > 0 && s.plan_uzs !== null ? Math.round(s.plan_uzs / plan * 10000) / 100 : null);
// inputs as perf_month gives them: the split's rows with name and share (worked out for a row with a typed target), the
// people who can be chosen, and last month's split.
function inputsOut(ym) {
  const inp = inputs[ym] || blankInputs(), out = JSON.parse(JSON.stringify(inp)), prev = inputs[prevOf(ym)];
  out.sellers = inp.sellers.map((s) => ({ seller: s.seller, name: (people.find((p) => p.person_id === s.person_id) || {}).label || s.seller, person_id: s.person_id || null,
    share_pct: derived(s, inp.plan_uzs), share_derived: s.share_pct === null || s.share_pct === undefined, plan_uzs: s.plan_uzs, commission: s.commission !== false, eligible: s.eligible !== false,
    programme_counts: Object.assign({}, s.programme_counts || {}), paid_uzs: s.paid_uzs === undefined ? null : s.paid_uzs }));
  out.people = people.map((p) => Object.assign({}, p));
  out.prev_sellers = prev ? prev.sellers.map((s) => { const pid = s.person_id || (people.find((p) => p.seller === s.seller) || {}).person_id || null;
    return { seller: s.seller, person_id: pid, on_list: !!pid && people.some((p) => p.person_id === pid), share_pct: derived(s, prev.plan_uzs), commission: s.commission !== false, eligible: s.eligible !== false }; }) : [];
  return out;
}
// plan × share, the last row taking the rounding (perf_save_month)
function spread(rows, plan) {
  let left = plan;
  rows.forEach((r, k) => { r.plan_uzs = k < rows.length - 1 ? Math.round(plan * Math.round(r.share_pct * 100) / 10000) : left; left -= r.plan_uzs; });
}
class Fail { constructor(status, message) { this.status = status; this.message = message; } }
const fail = (s, m) => { throw new Fail(s, m); };
// A session for a passcode's person, as the home page's sign-in would have made it: the tests start the page from one.
function signIn(pass, at) {
  const u = PASSCODES[pass];
  const token = "tok-" + Math.random().toString(16).slice(2).padEnd(28, "0");
  sessions.set(token, { name: u.name, perf: !!u.perf, edit: !!u.edit, my: !!u.my, managers: !!u.managers, person: u.person || null });
  return { token, name: u.name, expires_at: new Date((at ? new Date(at).getTime() : Date.now()) + 8 * 3600000).toISOString() };
}
function session(token) {
  if (typeof token !== "string" || token.length < 20) fail(401, "Enter your passcode to open Performance.");
  const s = sessions.get(token);
  if (!s) fail(401, "That session is not valid. Enter your passcode again.");
  if (expired) fail(401, "Your session has expired. Enter your passcode again.");
  return s;
}
// Every action but ping and my needs the right to see Performance; "My performance" alone does not give it.
function needView(s) { if (!s.perf) fail(403, "This account does not have access to Performance."); }
// "My performance" (perf_my): one person's own month, picked from the session; `as` only for a holder of the edit right.
// The current month here is October 2031 (the scenario); the person also "worked" June 2031, a month with no target.
const MY_THIS = "2031-10";
function myDoc(s, body) {
  if (!s.my) fail(403, "This account does not have access to My performance.");
  const hasAs = body.as !== undefined && body.as !== null && body.as !== "";
  if (hasAs && !(s.perf && s.edit)) fail(403, "This account cannot look at another person's figures.");
  if (hasAs && !people.some((p) => p.person_id === body.as)) fail(409, "That person is not on the list of salespeople.");
  const ym = body.month === undefined || body.month === null || body.month === "" ? MY_THIS : monthIn(body.month);
  const who = people.find((p) => p.person_id === (hasAs ? body.as : s.person)) || null;
  const doc = { month: ym + "-01", this_month: MY_THIS + "-01", months: who ? [MY_THIS + "-01", "2031-06-01"] : [MY_THIS + "-01"], name: who ? who.label : s.name, preview: hasAs,
    estimate: true, month_over: ym < MY_THIS, days_left: ym < MY_THIS ? 0 : ym > MY_THIS ? 30 : 12, state: "no_target" };
  if (s.perf && s.edit) doc.view_as = people.map((p) => ({ person_id: p.person_id, name: p.label }));
  const m = monthDoc(ym), r = who && m.incentive ? m.incentive.sellers.find((x) => x.seller === who.seller) : null;
  if (!r || !(r.plan > 0)) return doc;
  const fx = m.fx, next = r.commission_applies ? RULES.bands.filter((b) => b.from > r.net / r.plan).sort((a, b) => a.from - b.from)[0] || null : null;
  return Object.assign(doc, { state: "ok", target_uzs: r.plan, sold_uzs: r.net, to_go_uzs: Math.max(r.plan - r.net, 0), attainment: r.attainment, fx,
    target_usd: Math.round(r.plan / fx), sold_usd: Math.round(r.net / fx), to_go_usd: Math.round(Math.max(r.plan - r.net, 0) / fx),
    commission_applies: r.commission_applies,
    commission: r.commission_applies ? { rate: r.rate, next_at: next ? next.from : null, next_rate: next ? next.rate : null, to_next_uzs: next ? Math.max(Math.ceil(next.from * r.plan - r.net), 0) : null } : null,
    store: { attainment: m.incentive.store.attainment, guardrail: m.incentive.store.guardrail }, eligible: r.eligible,
    programmes: r.eligible ? r.programmes.map((p) => ({ key: p.key, label: p.label, label_ru: p.label_ru, count: p.count, paid_count: p.paid_count, max: p.max, pays: p.pays, amount: p.amount })) : [],
    programmes_total: r.programmes_total, person_cap: RULES.person_cap },
    r.eligible && r.big_ticket ? { big_ticket: Object.assign({}, r.big_ticket, big) } : {});
}
// The two actions that change something need the edit right, read afresh from the session's person, before anything else.
function needEdit(s) { if (!s.edit) fail(403, "This account cannot edit Performance."); }
function monthIn(v) {
  const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(String(v || ""));
  if (!m) fail(400, "month must be YYYY-MM.");
  return m[1] + "-" + m[2];
}
function monthDoc(ym) {
  const inp = inputs[ym] || blankInputs(), fx = inp.fx || 12000, isOct = ym === "2031-10";
  const tickets = isOct ? TICKETS.map((t) => {
    const k = marks[t.ticket_id], br = basisRuleOf(t, k), sr = sellerRuleOf(t);
    const basis = k && k.basis ? k.basis : br ? br.basis : "retail";
    return Object.assign({}, t, { own_seller: undefined, basis, basis_by: k && k.basis ? "mark" : "rule", seller: k && k.seller ? k.seller : sr ? sr.seller : t.own_seller,
      client_id: k && k.client_id ? k.client_id : t.client_id, lifecycle: basis === "retail" ? (t.lifecycle || (t.net > 0 ? "no_record" : null)) : null,
      marked: !!k, mark: k ? { basis: k.basis || null, seller: k.seller || null, client_id: k.client_id || null, note: k.note || null } : null });
  }) : [];
  const retail = tickets.filter((t) => t.basis === "retail"), sale = retail.filter((t) => t.net > 0);
  const net = retail.reduce((a, t) => a + t.net, 0), large = sale.filter((t) => t.net >= 10000 * fx);
  const life = JSON.parse(JSON.stringify(LIFE0));
  sale.forEach((t) => { life[t.lifecycle || "no_record"].tickets++; life[t.lifecycle || "no_record"].net += t.net; });
  const cur = PERIOD(net, net + (isOct ? 5000000 : 0), sale.length, retail.reduce((a, t) => a + t.units, 0), large.length, large.reduce((a, t) => a + t.net, 0), life);
  cur.net_usd = Math.round(net / fx * 100) / 100;
  const off = tickets.filter((t) => t.basis !== "retail");
  cur.excluded = { tickets: off.length, net: off.reduce((a, t) => a + t.net, 0) };
  const ly = isOct ? PERIOD(190000000, 190000000, 2, 2, 1, 150000000, LIFE0) : PERIOD(0, 0, 0, 0, 0, 0, LIFE0);
  const bridge = (t0, net0, label) => (t0 > 0 ? { from: net0, to: net, tickets: Math.round((sale.length - t0) * net0 / t0), mix: label === "ly" ? -110000000 : 15000000,
    size: net - net0 - Math.round((sale.length - t0) * net0 / t0) - (label === "ly" ? -110000000 : 15000000) } : null);
  const trend = [];
  for (let i = 12; i >= 0; i--) {
    const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 - i, 1)), m = d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
    const n = m === ym ? net : m === "2030-10" ? 190000000 : m === "2031-06" ? 20000000 : m === "2031-10" ? 210000000 : 0;
    const tk = m === ym ? sale.length : m === "2030-10" ? 2 : m === "2031-06" ? 1 : m === "2031-10" ? 4 : 0, im = inputs[m] || {};
    trend.push({ month: m + "-01", net: n, net_usd: Math.round(n / 12000 * 100) / 100, tickets: tk, atv: tk ? Math.round(n / tk) : null, upt: tk ? 1 : null, discount_pct: n ? 0.0233 : null,
      plan: im.plan_uzs ?? null, visits: im.visits || null, conversion: im.visits ? Math.round(tk / im.visits * 10000) / 10000 : null });
  }
  let incentive = null;
  if (ym >= "2031-10") {
    const storeAtt = inp.plan_uzs ? net / inp.plan_uzs : null;
    const guard = storeAtt === null ? 1 : (RULES.guardrail.filter((g) => storeAtt >= g.from).sort((a, b) => b.from - a.from)[0] || { factor: 1 }).factor;
    const names = [...new Set(retail.map((t) => t.seller).concat(inp.sellers.map((s) => s.seller)))];
    const sellers = names.map((name) => {
      const sm = inp.sellers.find((s) => s.seller === name) || {}, sNet = retail.filter((t) => t.seller === name).reduce((a, t) => a + t.net, 0);
      const att = sm.plan_uzs ? sNet / sm.plan_uzs : null, applies = sm.commission !== false, eligible = sm.eligible !== false;
      const rate = applies && att !== null ? (RULES.bands.filter((b) => att >= b.from).sort((a, b) => b.from - a.from)[0] || { rate: 0 }).rate : 0;
      const programmes = RULES.programmes.map((p) => {
        const auto = (AUTO[name] || {})[p.key] || 0, over = (sm.programme_counts || {})[p.key], count = over === undefined ? auto : over;
        const paidCount = eligible ? Math.min(count, p.max) : 0;
        return { key: p.key, label: p.label, label_ru: p.label_ru, pays: p.pays, max: p.max, auto, count, overridden: over !== undefined, paid_count: paidCount, amount: paidCount * p.pays };
      });
      const before = programmes.reduce((a, p) => a + p.amount, 0), commission = Math.round(Math.max(sNet, 0) * rate * guard);
      // a share of the whole of every retail receipt above the threshold, for whoever is eligible; two receipts are never added
      const over = (big && eligible ? sale : []).filter((t) => t.seller === name && t.net > big.over_usd * 12000).map((t) => ({ ticket_no: t.ticket_no, sold_at: t.sold_at, net: t.net, amount: Math.round(t.net * big.rate) }));
      const bonus = over.reduce((a, t) => a + t.amount, 0);
      return Object.assign({ seller: name, net: sNet, tickets: retail.filter((t) => t.seller === name && t.net > 0).length, plan: sm.plan_uzs === undefined ? null : sm.plan_uzs,
        attainment: att === null ? null : Math.round(att * 10000) / 10000, commission_applies: applies, rate, guardrail: guard, commission, programmes,
        programmes_before_cap: before, programmes_total: Math.min(before, RULES.person_cap), total: commission + Math.min(before, RULES.person_cap) + bonus, paid: sm.paid_uzs === undefined ? null : sm.paid_uzs,
        eligible, in_split: sm.seller !== undefined, person_id: sm.person_id || null, share_pct: sm.share_pct === undefined ? null : sm.share_pct }, big ? { big_ticket: { tickets: over, amount: bonus } } : {});
    }).sort((a, b) => b.net - a.net);
    const tc = sellers.reduce((a, s) => a + s.commission, 0), tp = sellers.reduce((a, s) => a + s.programmes_total, 0), tb = big ? sellers.reduce((a, s) => a + s.big_ticket.amount, 0) : 0;
    const paid = inp.sellers.some((s) => s.paid_uzs !== null && s.paid_uzs !== undefined) ? inp.sellers.reduce((a, s) => a + (s.paid_uzs || 0), 0) : null;
    incentive = { scheme: { name: "Zz scheme", valid_from: "2031-10-01", rules: big ? Object.assign({}, RULES, { big_ticket: big }) : RULES }, store: { net, plan: inp.plan_uzs, attainment: storeAtt === null ? null : Math.round(storeAtt * 10000) / 10000, guardrail: guard },
      sellers, total: Object.assign({ commission: tc, programmes: tp, total: tc + tp + tb, pct_of_sales: net > 0 ? Math.round((tc + tp + tb) / net * 10000) / 10000 : null, paid }, big ? { big_ticket: tb } : {}) };
  }
  const by = {};
  off.forEach((t) => { by[t.basis] = by[t.basis] || { basis: t.basis, tickets: 0, net: 0 }; by[t.basis].tickets++; by[t.basis].net += t.net; });
  return { month: ym + "-01", store_id: 1, fx, large_from_uzs: 10000 * fx, inputs: inputsOut(ym), cur, ly,
    ytd: PERIOD(net + (isOct ? 20000000 : 0), net + 25000000, sale.length + (isOct ? 1 : 0), 5, large.length, 130000000, LIFE0), ytd_ly: PERIOD(200000000, 200000000, 3, 3, 1, 150000000, LIFE0),
    plan: inp.plan_uzs ? { plan: inp.plan_uzs, attainment: Math.round(net / inp.plan_uzs * 10000) / 10000, gap: net - inp.plan_uzs } : null,
    funnel: { visits: inp.visits, visits_appointment: inp.visits_appointment, conversion: inp.visits ? Math.round(sale.length / inp.visits * 10000) / 10000 : null },
    trend, bridge: { ly: bridge(ly.tickets, ly.net, "ly"), plan: inp.plan_uzs && inp.plan_tickets ? bridge(inp.plan_tickets, inp.plan_uzs, "plan") : null },
    excluded: Object.values(by).sort((a, b) => (a.basis < b.basis ? -1 : 1)), tickets, incentive, earlier_sellers: earlierSellers() };
}
// The year: 2031 has June (20m) and October (the scenario); 2030 has October (190m).
function yearDoc(y) {
  const months = [];
  let net = 0, tickets = 0, lyNet = 0, lyTk = 0, planTd = 0, planNet = 0, anyPlan = false;
  const through = y === 2031 ? 10 : y === 2030 ? 10 : 12;
  for (let i = 1; i <= 12; i++) {
    const ym = y + "-" + String(i).padStart(2, "0"), d = monthDoc(ym), prev = (y - 1) + "-" + String(i).padStart(2, "0");
    const june = ym === "2031-06", n = june ? 20000000 : d.cur.net, tk = june ? 1 : d.cur.tickets;
    const ln = prev === "2030-10" ? 190000000 : prev === "2031-06" ? 20000000 : 0, lt = prev === "2030-10" ? 2 : prev === "2031-06" ? 1 : 0;
    const im = inputs[ym] || {}, inP = i <= through;
    months.push({ month: ym + "-01", in_period: inP, net: n, tickets: tk, units: tk, atv: tk ? Math.round(n / tk) : null, upt: tk ? 1 : null, discount_pct: n ? 0.0233 : null,
      large_net: june ? 0 : d.cur.large.net, large_tickets: june ? 0 : d.cur.large.tickets, base_net: june ? n : d.cur.base.net,
      ly_net: ln, ly_tickets: lt, ly_atv: lt ? Math.round(ln / lt) : null, plan: im.plan_uzs ?? null, visits: im.visits || null, conversion: im.visits ? Math.round(tk / im.visits * 10000) / 10000 : null });
    // as perf_year.sql: a plan typed as 0 is sent as 0, and its month counts among those with a plan
    if (inP) { net += n; tickets += tk; lyNet += ln; lyTk += lt; if ((im.plan_uzs ?? null) !== null) { planTd += im.plan_uzs; planNet += n; anyPlan = true; } }
  }
  const P = (n, t) => Object.assign(PERIOD(n, n, t, t, 0, 0, LIFE0), { large: { tickets: n >= 130000000 ? 1 : 0, net: n >= 130000000 ? 130000000 : 0 } });
  const tkPart = lyTk ? Math.round((tickets - lyTk) * lyNet / lyTk) : 0;
  return { year: y, store_id: 1, through: y + "-" + String(through).padStart(2, "0") + "-01", complete: through === 12, months, cur: P(net, tickets), ly: P(lyNet, lyTk), ly_full: P(lyNet, lyTk),
    plan: { to_date: anyPlan ? planTd : null, full: anyPlan ? planTd : null, net_planned_months: anyPlan ? planNet : null, attainment: planTd > 0 ? Math.round(planNet / planTd * 10000) / 10000 : null },
    bridge: { ly: lyTk ? { from: lyNet, to: net, tickets: tkPart, mix: 0, size: net - lyNet - tkPart } : null } };
}
// Brands: October 2031 (or the year 2031) has three brands sold; arrivals are loaded for 2030 and 2031.
function brandsDoc(body) {
  const isYear = typeof body.year === "number", ym = isYear ? null : monthIn(body.month), y = isYear ? body.year : Number(ym.slice(0, 4));
  const on = isYear ? y === 2031 : ym === "2031-10", net = on ? monthDoc("2031-10").cur.net : 0;
  const B = (brand, n, ly, units, stock, value, arr) => ({ brand, net: n, share: net ? Math.round(n / net * 10000) / 10000 : null, discount_pct: n ? 0.02 : null, units, tickets: units,
    asp: units ? Math.round(n / units) : null, ly_net: ly, ly_units: ly ? 1 : 0, stock_units: stock, stock_value: value,
    arr_units: arr ? arr[0] : null, arr_rrp_usd: arr ? arr[1] : null, arr_sold_units: arr ? arr[2] : null, arr_left_units: arr ? arr[3] : null });
  // arrivals fall in October 2031 (and in 2030 for the year view): a month other than those has none
  const a31 = isYear ? y === 2031 : ym === "2031-10", a30 = isYear && y === 2030;
  const brands = on ? [B("Zz Other", net - 60000000, 0, 3, 4, 96000000, a31 ? [6, 48000, 2, 4] : null), B("Zz Brand", 40000000, 190000000, 1, 10, 240000000, a31 ? [12, 120000, 2, 10] : null),
    B("Zz Focus", 20000000, 0, 1, 2, 60000000, null), B("Zz Sleeping House", 0, 0, 0, 5, 300000000, null)]
    : [B("Zz Brand", 0, 0, 0, 10, 240000000, a30 ? [3, 30000, 3, 0] : a31 ? [12, 120000, 2, 10] : null), B("Zz Other", 0, 0, 0, 4, 96000000, a31 ? [6, 48000, 2, 4] : null),
      B("Zz Focus", 0, 0, 0, 2, 60000000, null), B("Zz Sleeping House", 0, 0, 0, 5, 300000000, null)];
  const au = brands.reduce((s2, b) => s2 + (b.arr_units || 0), 0), av = brands.reduce((s2, b) => s2 + (b.arr_rrp_usd || 0), 0);
  return { from: isYear ? y + "-01-01" : ym + "-01", to: "x", through: isYear ? (y === 2031 ? "2031-10-01" : y + "-12-01") : ym + "-01",
    total: { net, units: on ? 5 : 0, ly_net: on ? 190000000 : 0, stock_units: 21, stock_value: 696000000, incoming_units: 2, arr_units: au, arr_rrp_usd: av },
    brands, arrival_years: [{ year: 2030, units: 3, rrp_usd: 30000, sold_units: 3, left_units: 0 }, { year: 2031, units: 18, rrp_usd: 168000, sold_units: 4, left_units: 14 }],
    arrival_months: Array.from({ length: 12 }, (_, i) => { const m = y + "-" + String(i + 1).padStart(2, "0"), hit = m === "2031-10" ? [18, 168000, 4, 14] : m === "2030-05" ? [3, 30000, 3, 0] : [0, 0, 0, 0];
      return { month: m + "-01", units: hit[0], rrp_usd: hit[1], sold_units: hit[2], left_units: hit[3] }; }),
    on_hand_by_arrival: { unknown: 3, years: [{ year: 2030, units: 4 }, { year: 2031, units: 14 }] } };
}
const count = (v, f, max) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > max) fail(400, `${f} must be a whole number, zero or more.`);
  return v;
};
function handle(body) {
  calls.push(JSON.parse(JSON.stringify(body)));
  try {
    const action = body.action;
    if (failNext && failNext === action) { failNext = null; return [500, { error: "Something went wrong on the server." }]; }
    if (action === "health") return [200, { ok: true }];
    const s = session(body.token);
    if (action === "ping") {
      if (!s.perf && !s.my) fail(403, "This account does not have access to Performance.");
      if (oldService) return [200, { ok: true, name: s.name, can_edit: s.perf && s.edit }];
      return [200, { ok: true, name: s.name, can_edit: s.perf && s.edit, tabs: { view: s.perf, edit: s.perf && s.edit, my: s.my, managers: s.perf && s.managers } }];
    }
    if (action === "my") return [200, myDoc(s, body)];
    // the managers' scorecards: their own right, whatever else the person holds
    if (action === "managers" || action === "save_manager_card" || action === "delete_manager_card") {
      if (!(s.perf && s.managers)) fail(403, NO_MGR);
      if (action === "managers") return [200, mgrDoc(body.month ? monthIn(body.month) : "2031-10")];
      if (action === "delete_manager_card") {
        const c = mgrCards.find((x) => x.card_id === body.card_id);
        if (!c) fail(409, "That card was not found. Open the month again.");
        mgrCards = mgrCards.filter((x) => x !== c);
        return [200, mgrDoc(c.month)];
      }
      const c = body.card;
      if (!c || typeof c !== "object" || Array.isArray(c) || !Array.isArray(c.lines)) fail(400, "card must be an object.");
      const ym = monthIn(c.month), old = mgrCards.find((x) => x.month === ym && x.person_id === c.person_id);
      if (!MGR_PEOPLE.some((p) => p.person_id === c.person_id)) fail(409, "That person was not found.");
      if (c.card_id !== undefined && c.card_id !== null) { if (!old || old.card_id !== c.card_id) fail(409, "This card has changed since the page was opened. Open the month again."); }
      else if (old) fail(409, "This person already has a card for this month.");
      if (c.lines.length > 8) fail(400, "A card can have at most 8 lines.");
      let wsum = 0;
      const lines = c.lines.map((l, i) => {
        const k = l.config || {}, base = { kind: l.kind, label: l.label || null, label_ru: l.label_ru || null, weight_pct: l.weight_pct };
        if (typeof l.weight_pct !== "number" || l.weight_pct <= 0) fail(409, `Line ${i + 1}: give the line a weight above 0%.`);
        wsum += Math.round(l.weight_pct * 100);
        if (l.kind === "store_target") {
          if (!Array.isArray(k.steps) || !k.steps.length) fail(409, `Line ${i + 1}: add at least one step.`);
          k.steps.forEach((b, j) => { if (typeof b.from_pct !== "number" || typeof b.pays_pct !== "number") fail(400, "A step's % of the plan must be a number, zero or more.");
            if (j && b.from_pct <= k.steps[j - 1].from_pct) fail(409, `Line ${i + 1}: the steps must go up, each starting higher than the one before.`); });
          return Object.assign(base, { config: { steps: k.steps.map((b) => ({ from_pct: b.from_pct, pays_pct: b.pays_pct })) } });
        }
        if (l.kind === "discount") return Object.assign(base, { config: { max_pct: k.max_pct } });
        if (l.kind === "manual") {
          if (!l.label) fail(409, `Line ${i + 1}: give the manual KPI a name.`);
          return Object.assign(base, { config: { target: k.target, actual_manual: k.actual_manual === undefined ? null : k.actual_manual } });
        }
        if (l.kind !== "recaptured" && l.kind !== "new_clients") fail(400, "Choose a rule for each line.");
        return Object.assign(base, { config: { target: k.target, from: k.from || null, to: k.to || null } });
      });
      if (lines.length && wsum !== 10000) fail(409, `The weights must add up to 100%. Now they add up to ${wsum / 100}%.`);
      const bonus = count(c.bonus, "The bonus", 1e12);
      if (lines.length && bonus === null) fail(409, "Type the bonus: the full amount if every KPI is met.");
      const row = { card_id: old ? old.card_id : mgrNextId++, person_id: c.person_id, month: ym, currency: c.currency || "USD", start_date: c.start_date || null, end_date: c.end_date || null,
        stores: c.stores || [1], note: c.note || null, bonus, paid: count(c.paid, "The paid amount", 1e12), lines };
      mgrCards = mgrCards.filter((x) => x !== old).concat(row);
      return [200, mgrDoc(ym)];
    }
    needView(s);
    if (action === "span") return [200, { first: "2030-10-01", last: "2031-10-01" }];
    if (action === "month") return [200, monthDoc(monthIn(body.month))];
    if (action === "year") {
      if (typeof body.year !== "number") fail(400, "year must be a year, as a number.");
      return [200, yearDoc(body.year)];
    }
    if (action === "brands") return [200, brandsDoc(body)];
    if (action === "save_month") {
      needEdit(s);
      const ym = monthIn(body.month), i = body.inputs;
      if (!i || typeof i !== "object" || Array.isArray(i)) fail(400, "inputs must be an object.");
      const n = { plan_uzs: count(i.plan_uzs, "plan_uzs", 1e15), plan_tickets: count(i.plan_tickets, "plan_tickets", 1e5), plan_large_tickets: count(i.plan_large_tickets, "plan_large_tickets", 1e5),
        plan_large_uzs: count(i.plan_large_uzs, "plan_large_uzs", 1e15), visits: count(i.visits, "visits", 1e6), visits_appointment: count(i.visits_appointment, "visits_appointment", 1e6) };
      if (i.fx !== null && i.fx !== undefined && (typeof i.fx !== "number" || !(i.fx > 0))) fail(400, "fx must be a number above zero.");
      if ((n.plan_large_tickets || 0) > (n.plan_tickets || 0)) fail(409, "Planned large tickets cannot be more than planned tickets.");
      if ((n.plan_large_uzs || 0) > (n.plan_uzs || 0)) fail(409, "The planned value of large tickets cannot be more than the plan.");
      if ((n.visits_appointment || 0) > (n.visits || 0)) fail(409, "Appointments cannot be more than visits.");
      // the split (wave 4.1): rows of {person_id, share_pct, commission, eligible}; left out, the rows on file stay
      const old = (inputs[ym] || blankInputs()).sellers;
      let rows = old.map((x) => Object.assign({}, x));
      if (i.sellers !== undefined && i.sellers !== null) {
        if (!Array.isArray(i.sellers)) fail(400, "sellers must be a list.");
        const sent = i.sellers.map((x) => {
          if (!x || typeof x !== "object" || !/^[0-9a-f-]{36}$/i.test(String(x.person_id || ""))) fail(400, "That is not a valid person reference.");
          if (typeof x.share_pct !== "number" || !(x.share_pct > 0) || x.share_pct > 100 || Math.round(x.share_pct * 100) / 100 !== x.share_pct) fail(400, "A share must be a number above 0 and up to 100, with at most two decimals.");
          return x;
        });
        if (sent.length && !(n.plan_uzs > 0)) fail(409, "Set the store target before splitting it between people.");
        rows = sent.map((x) => {
          const was = old.find((o) => o.person_id === x.person_id), p = people.find((q) => q.person_id === x.person_id);
          if (!was && !p) fail(409, "That person is not on the list of salespeople.");
          const seller = was ? was.seller : p.seller, kept = old.find((o) => o.seller === seller) || {};
          return { seller, person_id: x.person_id, share_pct: x.share_pct, plan_uzs: null, commission: x.commission !== false, eligible: x.eligible !== false,
            programme_counts: Object.assign({}, kept.programme_counts || {}), paid_uzs: kept.paid_uzs === undefined ? null : kept.paid_uzs };
        });
        if (new Set(rows.map((r) => r.seller)).size !== rows.length) fail(409, "A person can be in the split only once.");
        if (rows.length && rows.reduce((a, r) => a + Math.round(r.share_pct * 100), 0) !== 10000) fail(409, "Shares must add up to 100%.");
        if (old.some((o) => !rows.some((r) => r.seller === o.seller) && ((o.paid_uzs !== null && o.paid_uzs !== undefined) || Object.keys(o.programme_counts || {}).length)))
          fail(409, "A person with programme counts or a paid amount saved for this month cannot leave the split. Clear them on the Incentive screen first.");
        spread(rows, n.plan_uzs);
      } else if (rows.some((r) => r.share_pct !== null && r.share_pct !== undefined)) {
        if (!(n.plan_uzs > 0)) fail(409, "The store target cannot be cleared while it is split between people.");
        spread(rows, n.plan_uzs);
      }
      inputs[ym] = Object.assign(n, { fx: i.fx || null, note: (i.note || "").trim() || null, updated_by: s.name, updated_at: new Date().toISOString(), sellers: rows });
      return [200, monthDoc(ym)];
    }
    // one person's programme counts typed over the tickets, and "Paid" (perf_save_payout)
    if (action === "save_payout") {
      needEdit(s);
      const ym = monthIn(body.month), row = ((inputs[ym] || {}).sellers || []).find((x) => x.seller === String(body.seller || "").trim());
      if (!String(body.seller || "").trim()) fail(400, "Say whose payout it is.");
      // a part that is not sent is left as it is on file (api/index.ts save_payout, perf_save_payout); null clears "Paid"
      const paid = count(body.paid_uzs, "paid_uzs", 1e15), counts = {};
      for (const [k, v] of Object.entries(body.programme_counts || {})) { if (v === null || v === undefined || v === "") continue; counts[k] = count(v, "A programme count", 9999); }
      if (!row) fail(409, "That person is not in this month's target split. Add them on the Inputs screen first.");
      if (body.programme_counts !== undefined) row.programme_counts = counts;
      if (body.paid_uzs !== undefined) row.paid_uzs = paid;
      return [200, monthDoc(ym)];
    }
    if (action === "mark_ticket") {
      needEdit(s);
      const ym = monthIn(body.month), t = TICKETS.find((x) => x.ticket_id === body.ticket_id), m = body.mark || {};
      if (!t) fail(409, "No ticket with that reference.");
      if (m.basis && !["retail", "founder", "trade", "staff", "cost_transfer", "other"].includes(m.basis)) fail(409, "That is not a basis.");
      if (m.client_id && !/^DLD-91\d\d$/i.test(m.client_id)) fail(409, "No client with that reference.");
      // the seller is a known name: a person of the list, a name a ticket carries (an earlier seller too), or the one
      // already on this correction
      if (m.seller && !people.some((p) => p.seller === m.seller) && !TICKETS.some((x) => x.own_seller === m.seller) && !EARLIER_NAMES.includes(m.seller)
        && !(marks[t.ticket_id] && marks[t.ticket_id].seller === m.seller)) fail(409, "Choose the seller from the list.");
      if (!m.basis && !m.seller && !m.client_id) delete marks[t.ticket_id];
      else marks[t.ticket_id] = { basis: m.basis || null, seller: m.seller || null, client_id: m.client_id ? m.client_id.toUpperCase() : null, note: m.note || null };
      return [200, monthDoc(ym)];
    }
    // "Whose sale it is": read with See Performance; adding and removing need the edit right (perf_rule_add, perf_rule_remove)
    if (action === "rules") return [200, rulesDoc(s)];
    if (action === "rule_add") {
      needEdit(s);
      const r = body.rule;
      if (!r || typeof r !== "object" || Array.isArray(r) || !["client", "note", "seller"].includes(r.kind)) fail(400, "Choose what kind of rule it is.");
      let pattern = String(r.pattern || "").trim();
      if (r.kind === "client") {
        pattern = pattern.toUpperCase();
        if (!pattern) fail(409, "Type the client's reference.");
        if (!CLIENT_NAMES[pattern]) fail(409, "No client with that reference.");
      } else {
        if (pattern.length < 3) fail(409, "The words must be at least 3 characters long.");
        if (/[%_\\]/.test(pattern)) fail(409, "The words cannot contain %, _ or \\.");
      }
      if (r.kind === "seller") {
        if (!/^[0-9a-f-]{36}$/i.test(String(r.person_id || ""))) fail(400, "That is not a valid person reference.");
        const p = people.find((x) => x.person_id === String(r.person_id).toLowerCase());
        if (!p) fail(409, "Choose the person from the list.");
        if (rules.seller.some((x) => x.pattern.toLowerCase() === pattern.toLowerCase())) fail(409, "There is already a rule for that.");
        rules.seller.push({ id: rules.nextId++, pattern, seller: p.seller, added_by: s.name, added_at: "2031-10-17T06:00:00Z" });
      } else {
        if (!["founder", "trade", "staff", "cost_transfer", "other"].includes(r.basis)) fail(409, "Choose why the sale is left out of retail.");
        if (rules.basis.some((x) => x.kind === r.kind && x.pattern.toLowerCase() === pattern.toLowerCase())) fail(409, "There is already a rule for that.");
        rules.basis.push({ id: rules.nextId++, kind: r.kind, pattern, basis: r.basis, note: (r.note || "").trim() || null, added_by: s.name, added_at: "2031-10-17T06:00:00Z" });
      }
      return [200, rulesDoc(s)];
    }
    if (action === "rule_remove") {
      needEdit(s);
      if (!["basis", "seller"].includes(body.list)) fail(400, "Choose what kind of rule it is.");
      if (typeof body.id !== "number") fail(400, "That is not a valid rule reference.");
      if (!rules[body.list].some((x) => x.id === body.id)) fail(409, "That rule was not found. Open the list again.");
      rules[body.list] = rules[body.list].filter((x) => x.id !== body.id);
      return [200, rulesDoc(s)];
    }
    fail(400, `Unknown action: ${action}`);
  } catch (e) {
    if (e instanceof Fail) return [e.status, { error: e.message }];
    throw e;
  }
}
reset();
module.exports = { handle, signIn, reset, delay, get calls() { return calls; }, get failNext() { return failNext; }, set failNext(v) { failNext = v; },
  get inputs() { return inputs; }, get marks() { return marks; }, get rules() { return rules; }, expire() { expired = true; }, seedLegacy, PEOPLE,
  // the scheme pays the big ticket bonus (invented: 2% of a receipt above 7 000 USD, unless a test says otherwise) until the next reset
  setBig(rule) { big = Object.assign({ over_usd: 7000, rate: 0.02 }, rule); },
  // a person leaves the list of salespeople (switched off in Access, or their rep entry closed)
  dropPerson(id) { people = people.filter((p) => p.person_id !== id); },
  // the service from before the target split answers (the page was merged before the service was deployed), or the new one again
  set oldService(v) { oldService = !!v; },
  // the edit right taken away from everyone signed in, while a page is open
  revokeEdit() { for (const v of sessions.values()) v.edit = false; },
  // "My performance" taken away from everyone signed in, while a page is open
  revokeMy() { for (const v of sessions.values()) v.my = false; },
  // the managers' right taken away from everyone signed in, while a page is open
  revokeManagers() { for (const v of sessions.values()) v.managers = false; },
  get mgrCards() { return mgrCards; }, MGR_PEOPLE,
  // a second store, so the form shows which stores a card is measured on
  addStore() { mgrStores = mgrStores.concat({ store_id: 2, name: "Zz Second Store" }); },
  // "See Performance" taken away from everyone signed in (edit and the managers' right go with it)
  revokeView() { for (const v of sessions.values()) { v.perf = false; v.edit = false; v.managers = false; } } };
