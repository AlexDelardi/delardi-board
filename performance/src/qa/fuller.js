// Fuller invented data over qa/mock.js, for the pictures (qa/shots.js) and the states of qa/states.js. The stand-in has 7
// tickets and 4 brands; a full month has 41 and 17, and a page looks different with them. rich(m, opts) wraps m.handle: the
// answers for month, year, brands and my are filled up, everything that is saved still goes to the stand-in.
// opts: neg (a negative month, brand and lifecycle row), reached (a person past the target), noelig (a person outside the
// programmes), scale (every sum times this), few (keep the stand-in's own data), big (the scheme pays
// the big ticket bonus: true with receipts of eleven digits, "plain" with receipts of an ordinary month).
"use strict";
const SELL = ["Zz Dilnoza A.", "Zz Маргарита К.", "Zz Kamola R.", "Zz Aleksandra T.", "Zz Jasur M.", "Zz Sherzod B."];
const pid = (i) => "20000000-0000-4000-8000-0000000000" + (0x10 + i).toString(16);
const BR = [["Zz Aurelia Milano", 251.0, 198.0, 7], ["Zz Kestrel London", 182.5, 110.4, 6], ["Zz Halden Genève", 146.4, 220.0, 3], ["Zz Orsetti", 101.2, 48.3, 5], ["Zz Vela Roma", 82.3, 30.1, 3], ["Zz Brisa", 69, 0, 3],
  ["Zz Maison Valcourt & Fils", 48, 61.2, 2], ["Zz Sorrel & Pike", 31.4, 0, 1], ["Zz Lindqvist", 26.3, 90, 1], ["Zz Montclair", 24.1, 34.9, 1], ["Zz Ferrante Gioielli", 19.8, 12, 2], ["Zz Tidewater", 14.7, 0, 1], ["Zz Oberon", 9.2, 71.3, 1], ["Zz Castellane", 6.5, 0, 1],
  ["Zz Ardent", 0, 65.5, 0], ["Zz Nocturne", 0, 0, 0], ["Zz Ilva", 0, 0, 0]];
const NET = [1180.4, 620.3, 540.1, 700.8, 760.2, 680, 590.6, 610, 820.7, 870.9, 940.2, 1010.3, 1012.4], PLAN = [null, 700, 650, 750, 750, 700, 650, 650, 800, 850, 900, 950, 1300], TK = [41, 24, 21, 27, 29, 26, 22, 23, 31, 33, 35, 38, 36];
const M = (x) => Math.round(x * 1e6), r4 = (x) => Math.round(x * 1e4) / 1e4;
const addM = (ym, n) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
function period(net, tk, un, large, ln, neg) {
  const g = Math.round(net * 1.048), L = (t, n) => ({ tickets: t, net: Math.round(net * n) }), bt = tk - large;
  return { net, gross: g, net_usd: Math.round(net / 12000), discount_pct: r4((g - net) / g), tickets: tk, units: un, upt: Math.round(un / tk * 100) / 100, atv: Math.round(net / tk), asp: Math.round(net / un), multi_item_share: .2222,
    large: { tickets: large, net: ln }, base: { tickets: bt, net: net - ln, avg: Math.round((net - ln) / bt) }, clients: tk - 3,
    lifecycle: { new: L(Math.round(tk * .3), .22), returning: L(Math.round(tk * .45), .58), recaptured: neg ? { tickets: 1, net: -12500000 } : L(Math.round(tk * .15), .15), no_record: L(Math.round(tk * .1), .05) }, excluded: { tickets: 0, net: 0 } };
}
function rich(m, o) {
  o = o || {}; const k = o.scale || 1, orig = m.handle.bind(m), RULES = { bands: [{ from: .6, rate: .01 }, { from: 1, rate: .015 }, { from: 1.2, rate: .02 }], guardrail: [{ from: 0, factor: .5 }, { from: .6, factor: 1 }], person_cap: 3000000,
    programmes: [{ key: "a", label: "Repeat client sale", label_ru: "Продажа постоянному клиенту", pays: 250000, max: 5, rule: { kind: "lifecycle", value: "recaptured" } }, { key: "b", label: "New client in CRM", label_ru: "Новый клиент в CRM", pays: 100000, max: 5, rule: { kind: "lifecycle", value: "new" } },
      { key: "c", label: "Set of two or more pieces", label_ru: "Комплект из двух и более изделий", pays: 150000, max: 3, rule: { kind: "multi_item" } }, { key: "d", label: "Watch focus", label_ru: "Фокус на часы", pays: 640000, max: 3, rule: { kind: "category", category: "watch", exclude_brands: ["Zz Halden Genève", "Zz Maison Valcourt & Fils"] } }] };
  // the big ticket bonus: two receipts for the second person (the one of My performance), one for the first and the third, none for the others
  const BIG = { over_usd: 7000, rate: 0.02 }, bigOf = (i) => { const t = [[148.6], [112.5, 96.4], [88.2]][i] || [], f = o.big === true ? 664 : k;
    const tickets = t.map((x, j) => ({ ticket_no: "D-0" + (12341 + 6 * i + j), sold_at: NOW + "-" + (11 + 4 * j + i), net: M(x * f), amount: Math.round(M(x * f) * BIG.rate) })); return { tickets, amount: tickets.reduce((a, x) => a + x.amount, 0) }; };
  if (o.big) RULES.big_ticket = BIG;
  const people = SELL.map((s, i) => ({ person_id: pid(i), name: s, label: s, seller: s })), share = [28, 22, 18, 14, 10, 8], NOW = "2031-10";
  const nets = NET.map((x, i) => M(x * k) * (o.neg && i === 7 ? -0.06 : 1)).map(Math.round);
  function month(d, ym) {
    const T = nets[12], P = M(1300 * k), cur = period(T, 36, 47, 5, Math.round(T * .52), o.neg), ly = period(M(941.7 * k), 31, 39, 4, M(410 * k));
    const trend = nets.map((n, i) => ({ month: addM(ym, i - 12) + "-01", net: n, net_usd: 0, tickets: TK[i], atv: Math.round(n / TK[i]), upt: 1.17, discount_pct: .0463, plan: PLAN[i] === null ? null : M(PLAN[i] * k), visits: 140, conversion: r4(TK[i] / 140) }));
    const names = ["Zztest Karimova Dilorom Abdullayevna", "Zztest One", "Zztest Абдурахманова Севара", "Zztest Founder", null, "Zztest Lee"], lf = ["new", "returning", "recaptured", "no_record"], bs = ["retail", "retail", "retail", "retail", "retail", "founder", "retail", "retail", "staff", "retail", "retail", "cost_transfer"];
    const tickets = Array.from({ length: 41 }, (_, i) => { const b = bs[i % 12], net = i === 7 ? -31500000 : i % 9 === 4 ? 148600000 : 4300000 + (i * 7919 % 43) * 700000; return { ticket_id: "10000000-0000-4000-8000-0000000001" + String(i).padStart(2, "0"), ticket_no: i % 5 ? "D-0" + (12340 + i) : "00000" + (8812 + i), sold_at: ym + "-" + String(1 + (i >> 1)).padStart(2, "0"), source: "delardi", seller: SELL[i % 6], client_id: names[i % 6] ? "DLD-91" + String(i).padStart(2, "0") : i % 2 ? null : "DLD-9155", client: names[i % 6], note: null, basis: b, basis_by: "rule", net, units: 1, large: net > 120000000, lifecycle: b === "retail" ? lf[i % 4] : null, days_since: i % 4 === 1 ? 88 : null, marked: i === 3, mark: i === 3 ? { basis: "retail", seller: null, client_id: null, note: "Zz" } : null }; });
    const split = [.3, .21, .19, .13, .09, .08], sellers = SELL.map((s, i) => { const net = Math.round(T * split[i]), plan = i === 5 ? null : Math.round(P * share[i] / 100), att = plan ? r4(net / plan) : null, rate = att === null || i === 4 ? 0 : (RULES.bands.filter((b) => att >= b.from).pop() || { rate: 0 }).rate, elig = i !== 4;
      const pr = RULES.programmes.map((p, j) => { const auto = Math.max(0, 4 - i + j % 2), over = i === 0 && j === 1, count = over ? 3 : auto, pc = elig ? Math.min(count, p.max) : 0; return { key: p.key, label: p.label, label_ru: p.label_ru, pays: p.pays, max: p.max, auto, count, overridden: over, paid_count: pc, amount: pc * p.pays }; }), bf = pr.reduce((a, p) => a + p.amount, 0), pt = Math.min(bf, 3000000), com = Math.round(net * rate);
      return { seller: s, net, tickets: 6, plan, attainment: att, commission_applies: i !== 4, rate, guardrail: 1, commission: com, programmes: pr, programmes_before_cap: bf, programmes_total: pt, total: com + pt + (o.big ? bigOf(i).amount : 0), paid: i === 0 ? com + pt - 250000 : null, ...(o.big ? { big_ticket: bigOf(i) } : {}), eligible: elig, in_split: i !== 5, person_id: pid(i), share_pct: share[i] }; });
    const sum = (f) => sellers.reduce((a, s) => a + f(s), 0), com = sum((s) => s.commission), pg = sum((s) => s.programmes_total), bg = o.big ? sum((s) => s.big_ticket.amount) : 0;
    const rows = SELL.slice(0, 5).map((s, i) => ({ seller: s, name: s, person_id: pid(i), share_pct: [32, 24, 18, 14, 12][i], share_derived: false, plan_uzs: Math.round(P * [32, 24, 18, 14, 12][i] / 100), commission: i !== 4, eligible: i !== 4, programme_counts: {}, paid_uzs: null }));
    const br = (f) => ({ from: f, to: T, tickets: M(152.2 * k), mix: M(-61.4 * k), size: T - f - M(152.2 * k) - M(-61.4 * k) });
    return Object.assign(d, { cur, ly, ytd: period(nets.slice(3).reduce((a, b) => a + b, 0), 300, 361, 38, M(4010 * k)), ytd_ly: period(M(8121.7 * k), 279, 322, 31, M(3310 * k)), plan: { plan: P, attainment: r4(T / P), gap: T - P }, funnel: { visits: 140, visits_appointment: 25, conversion: .2571 }, trend,
      bridge: { ly: br(M(941.7 * k)), plan: br(P) }, excluded: [{ basis: "founder", tickets: 3, net: 61200000 }, { basis: "staff", tickets: 3, net: 18400000 }, { basis: "cost_transfer", tickets: 2, net: 240100000 }], tickets,
      incentive: { scheme: { name: "Zz floor scheme v2", valid_from: "2031-09-01", rules: RULES }, store: { net: T, plan: P, attainment: r4(T / P), guardrail: 1 }, sellers, total: { commission: com, programmes: pg, total: com + pg + bg, pct_of_sales: r4((com + pg + bg) / T), paid: sellers[0].paid, ...(o.big ? { big_ticket: bg } : {}) } },
      inputs: Object.assign({}, d.inputs, { plan_uzs: P, plan_tickets: 45, plan_large_tickets: 8, plan_large_uzs: M(560 * k), visits: 140, visits_appointment: 25, note: "Two private evenings planned", updated_by: "Demo Director", updated_at: "2031-10-02T05:14:00Z", people, sellers: rows, prev_sellers: rows }) });
  }
  function year(d, y) {
    const n = nets.slice(3), L = [560, 500, 640, 700, 650, 560, 600, 760, 800, 941.7, 960, 1180];
    let a = 0, b = 0, pl = 0;
    d.months.forEach((x, i) => { const on = i < 10, v = on ? n[i] : 0; Object.assign(x, { in_period: on, net: v, tickets: on ? TK[i + 3] : 0, units: on ? TK[i + 3] + 5 : 0, atv: on ? Math.round(v / TK[i + 3]) : null, upt: on ? 1.17 : null, discount_pct: on ? .0463 : null, large_net: on ? Math.round(v * .4) : 0, large_tickets: 2, ly_net: M(L[i] * k), ly_tickets: 20 + i, ly_atv: Math.round(M(L[i] * k) / (20 + i)), plan: i < 10 ? M(PLAN[i + 3] * k) : M(1100 * k), visits: 140, conversion: on ? r4(TK[i + 3] / 140) : null });
      if (on) { a += v; b += M(L[i] * k); pl += M(PLAN[i + 3] * k); } });
    return Object.assign(d, { cur: period(a, 300, 361, 38, Math.round(a * .4)), ly: period(b, 279, 322, 31, Math.round(b * .4)), ly_full: period(b + M(2140 * k), 330, 380, 40, 1), plan: { to_date: pl, full: pl + M(2200 * k), net_planned_months: a, attainment: r4(a / pl) }, bridge: { ly: { from: b, to: a, tickets: M(611 * k), mix: M(-295 * k), size: a - b - M(611 * k) - M(-295 * k) } } });
  }
  function brands(d, isY) {
    const f = isY ? 9 : 1, t = BR.reduce((s, b) => s + b[1], 0), rows = BR.map((b, i) => { const n = M(b[1] * k * f) * (o.neg && i === 13 ? -1 : 1), u = b[3] * f; return { brand: b[0], net: n, share: r4(b[1] / t), discount_pct: b[1] ? .042 : null, units: u, tickets: u, asp: u ? Math.round(n / u) : null, ly_net: M(b[2] * k * f), ly_units: 1, stock_units: 60 - 3 * i, stock_value: M((3120 - 170 * i) * k), arr_units: i < 8 ? 24 - 2 * i : null, arr_rrp_usd: i < 8 ? 238400 - 21000 * i : null, arr_sold_units: i < 8 ? 6 - (i >> 1) : null, arr_left_units: i < 8 ? 18 - 2 * i + (i >> 1) : null }; });
    const S = (q) => rows.reduce((s, r) => s + (r[q] || 0), 0);
    return Object.assign(d, { total: { net: S("net"), units: S("units"), ly_net: S("ly_net"), stock_units: S("stock_units"), stock_value: S("stock_value"), incoming_units: 12, arr_units: S("arr_units"), arr_rrp_usd: S("arr_rrp_usd") }, brands: rows,
      arrival_years: [["2022", 120, 112], ["2023", 96, 82], ["2024", 140, 107], ["2025", 171, 110], ["2030", 174, 75], ["2031", 162, 48]].map((y) => ({ year: +y[0], units: y[1], rrp_usd: y[1] * 9000, sold_units: y[2], left_units: y[1] - y[2] })), arrival_months: d.arrival_months.map((x, i) => (i < 10 ? { month: x.month, units: 8 + i * 5 % 17, rrp_usd: 90000, sold_units: 3 + i % 6, left_units: 4 } : x)),
      on_hand_by_arrival: { unknown: 13, years: [[2024, 33], [2025, 61], [2030, 99], [2031, 114]].map((y) => ({ year: y[0], units: y[1] })) } });
  }
  function my(d) {
    if (d.view_as) d.view_as = people.map((p) => ({ person_id: p.person_id, name: p.label }));
    if (d.state !== "ok" && !d.preview && d.view_as) return d;
    const tg = M(364 * k), so = o.reached ? M(401.2 * k) : M(251.9 * k);
    return Object.assign(d, { name: SELL[1], state: "ok", target_uzs: tg, sold_uzs: so, to_go_uzs: Math.max(0, tg - so), attainment: r4(so / tg), target_usd: Math.round(tg / 12000), sold_usd: Math.round(so / 12000), to_go_usd: Math.round(Math.max(0, tg - so) / 12000), commission_applies: true, commission: { rate: .01, next_at: o.reached ? null : 1, next_rate: .015, to_next_uzs: o.reached ? null : tg - so }, store: { attainment: .7788, guardrail: 1 }, eligible: !o.noelig,
      programmes: RULES.programmes.map((p, i) => ({ key: p.key, label: p.label, label_ru: p.label_ru, count: 4 - i, max: p.max, pays: p.pays, amount: Math.min(4 - i, p.max) * p.pays })), programmes_total: 2590000, person_cap: 3000000 }, o.big && !o.noelig ? { big_ticket: { ...bigOf(1), ...BIG } } : {});
  }
  m.handle = (body) => {
    const viewAs = body.action === "my" && body.as; if (viewAs) body = Object.assign({}, body, { as: "20000000-0000-4000-8000-00000000000b" });
    const [s, d] = orig(body); if (s !== 200 || o.few) return [s, d];
    if (body.action === "month" && String(body.month).startsWith(NOW)) return [s, month(d, NOW)];
    if (body.action === "year" && body.year === 2031) return [s, year(d, 2031)];
    if (body.action === "brands" && (body.year === 2031 || String(body.month).startsWith(NOW))) return [s, brands(d, !!body.year)];
    if (body.action === "my") return [s, my(d)];
    return [s, d];
  };
}
module.exports = { rich };
