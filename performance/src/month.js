/* ===========================================================================
   The month screen: headline, KPI table, clients, trend, bridge, what was left
   out, and every ticket of the month with how it was counted (and a way to
   correct it). Reads S.doc (perf_month). Charts are plain SVG in kit colours:
   one series, one axis, a table of the same figures under each.
   ========================================================================= */
Object.assign(RU, {
  "Net sales": "Чистые продажи",
  "Against plan": "К плану",
  "Against last year": "К прошлому году",
  "No plan typed in for this month.": "План на этот месяц не введён.",
  "Type it in": "Ввести",
  "plan {v}": "план {v}",
  "gap {v}": "отклонение {v}",
  "last year {v}": "прошлый год {v}",
  "No sales in the same month last year.": "В этом месяце прошлого года продаж не было.",
  "Key figures": "Основные показатели",
  "This month": "Этот месяц", "Last year": "Прошлый год", "Change": "Изменение", "Year to date": "С начала года", "Last year to date": "Прошлый год, с начала",
  "Gross sales": "Продажи до скидок", "Discount": "Скидка", "Tickets": "Чеки", "Units": "Изделия", "Units per ticket (UPT)": "Изделий в чеке (UPT)",
  "Average ticket (NSPT)": "Средний чек (NSPT)", "Average item": "Средняя цена изделия", "Tickets with 2+ items": "Чеки с 2+ изделиями",
  "Large tickets": "Крупные чеки", "Large tickets, value": "Крупные чеки, сумма", "Base book, tickets": "Базовые чеки", "Base book, average": "Базовые чеки, средний",
  "Clients": "Клиенты", "Visits": "Визиты", "of which by appointment": "из них по записи", "Conversion": "Конверсия",
  "A large ticket is {v} or more (USD 10,000 at {fx}).": "Крупный чек — от {v} (10 000 USD по курсу {fx}).",
  "Clients by lifecycle": "Клиенты по статусу",
  "New": "Новые", "Returning": "Постоянные", "Recaptured": "Возвращённые", "No record": "Без карточки",
  "Value": "Сумма", "Share": "Доля",
  "Returning: bought again within 250 days. Recaptured: after more than 250 days.": "Постоянные: повторная покупка в течение 250 дней. Возвращённые: спустя более 250 дней.",
  "13 months": "13 месяцев",
  "Net sales by month": "Чистые продажи по месяцам",
  "From last year": "От прошлого года", "From plan": "От плана",
  "Type planned tickets in Inputs to see the bridge from plan.": "Введите плановое число чеков во «Вводных», чтобы увидеть разбор от плана.",
  "Left out of the retail basis": "Не входит в розничную базу",
  "Nothing was left out this month.": "В этом месяце ничего не исключено.",
  "Tickets of the month": "Чеки месяца",
  "Date": "Дата", "Ticket": "Чек", "Client": "Клиент", "Seller": "Продавец", "Counted as": "Учтён как", "Lifecycle": "Статус клиента", "Net": "Сумма",
  "Correct": "Исправить", "Corrected by hand": "Исправлено вручную",
  "Retail": "Розница", "Founder": "Учредитель", "Trade": "Опт", "Staff": "Сотрудник", "Cost-price transfer": "По себестоимости", "Other": "Другое",
  "No tickets this month.": "В этом месяце чеков нет.",
  "Correct ticket {n}": "Исправить чек {n}",
  "As the rules say": "По правилам",
  "As on the ticket": "Как в чеке", "Earlier sellers": "Прежние продавцы", "Choose the seller from the list.": "Выберите продавца из списка.",
  "Client reference (leave empty for the ticket's own)": "Код клиента (пусто — как в чеке)",
  "Why": "Причина",
  "Save": "Сохранить",
  "Ticket {n} is corrected.": "Чек {n} исправлен.",
  "No ticket with that reference.": "Чека с таким кодом нет.",
  "No client with that reference.": "Клиента с таким кодом нет.",
  "{d} days since the last purchase": "{d} дн. с прошлой покупки",
  "large": "крупный",
  "refund": "возврат",
});

const BASIS_WORD = { retail: "Retail", founder: "Founder", trade: "Trade", staff: "Staff", cost_transfer: "Cost-price transfer", other: "Other" };
const LIFE_WORD = { new: "New", returning: "Returning", recaptured: "Recaptured", no_record: "No record" };
const basisWord = (b) => tr(BASIS_WORD[b] || b);

function renderMonth(main) {
  const sec = el("section", { class: "screen", id: "screen-month" }), st = S.month ? need("monthDoc", S.month) : null;
  main.append(sec);
  sec.append(pageTop({ title: S.month ? monthName(S.month) : tr("Performance"), meta: S.month ? [periodWords(S.month), unitWords()] : null, tools: [monthPicker(), freshBox(st)] }), ...[freshErr(st)].filter(Boolean));
  if (monthPending(sec)) return;
  const d = S.doc, c = d.cur, ly = d.ly, fx = d.fx;
  const money = (v) => fmtMoney(v);

  /* headline */
  sec.append(headCards([
    headCard("hl-net", "Net sales", money(c.net), [fmtOther(c.net), pl(c.tickets, "ticket")]),
    d.plan ? headCard("hl-plan", "Against plan", fmtReached(c.net, d.plan.plan, d.plan.attainment), [tr("plan {v}", { v: money(d.plan.plan) }), tr("gap {v}", { v: signedMoney(num(d.plan.gap)) })])
      : headCard("hl-plan", "Against plan", "—", [tr("No plan typed in for this month."), el("a", { class: "small", href: "#/inputs/" + S.month, text: tr("Type it in") })]),
    num(ly.net) ? headCard("hl-ly", "Against last year", fmtChange(c.net, ly.net), [tr("last year {v}", { v: money(ly.net) }), fmtOther(ly.net)])
      : headCard("hl-ly", "Against last year", "—", [tr("No sales in the same month last year.")])]));

  /* key figures */
  const periods = [c, ly, null, d.ytd, d.ytd_ly];
  const row = (label, get, fmt, opts) => el("tr", { "data-k": label },
    el("th", { scope: "row", text: tr(label) }),
    periods.map((p, i) => {
      if (i === 2) return el("td", { class: "r", text: opts && opts.noChange ? "—" : fmtChange(get(c), get(ly)) });
      if (opts && opts.curOnly && i !== 0) return el("td", { class: "r", text: "—" });
      return el("td", { class: "r", text: fmt(get(p)) });
    }));
  const pct = (v) => fmtPct(v), n0 = (v) => fmtNum(v), n2 = (v) => fmtNum(v, 2), m0 = (v) => fmtAmt(v);
  sec.append(el("h2", { class: "sec-title", text: tr("Key figures") }),
    el("div", { class: "table-wrap" }, el("table", { class: "tbl kpi", id: "kpi" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }), ["This month", "Last year", "Change", "Year to date", "Last year to date"].map((h) => el("th", { scope: "col", class: "r", text: tr(h) })))),
      el("tbody", {},
        row("Net sales", (p) => p.net, m0), row("Gross sales", (p) => p.gross, m0), row("Discount", (p) => p.discount_pct, pct, { noChange: true }),
        row("Tickets", (p) => p.tickets, n0), row("Units", (p) => p.units, n0), row("Units per ticket (UPT)", (p) => p.upt, n2),
        row("Average ticket (NSPT)", (p) => p.atv, m0), row("Average item", (p) => p.asp, m0), row("Tickets with 2+ items", (p) => p.multi_item_share, pct, { noChange: true }),
        row("Large tickets", (p) => p.large.tickets, n0), row("Large tickets, value", (p) => p.large.net, m0),
        row("Base book, tickets", (p) => p.base.tickets, n0), row("Base book, average", (p) => p.base.avg, m0),
        row("Clients", (p) => p.clients, n0),
        row("Visits", () => d.funnel.visits, n0, { curOnly: true, noChange: true }),
        row("Conversion", () => d.funnel.conversion, pct, { curOnly: true, noChange: true })))),
    el("p", { class: "small", text: tr("A large ticket is {v} or more (USD 10,000 at {fx}).", { v: money(d.large_from_uzs), fx: fmtUZS(fx) })
      + (num(d.funnel.visits_appointment) !== null ? " " + tr("Visits") + ": " + tr("of which by appointment") + " " + d.funnel.visits_appointment + "." : "") }));

  /* clients */
  sec.append(el("h2", { class: "sec-title", text: tr("Clients by lifecycle") }),
    el("div", { class: "table-wrap" }, el("table", { class: "tbl", id: "life" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }), [tr("Tickets"), tr("Value"), tr("Share")].map((h) => el("th", { scope: "col", class: "r", text: h })))),
      el("tbody", {}, Object.keys(LIFE_WORD).map((k) => el("tr", { "data-k": k },
        el("th", { scope: "row", text: tr(LIFE_WORD[k]) }), el("td", { class: "r", text: fmtNum(c.lifecycle[k].tickets) }),
        el("td", { class: "r", text: fmtAmt(c.lifecycle[k].net) }),
        el("td", { class: "r", text: num(c.net) > 0 ? fmtPct(num(c.lifecycle[k].net) / num(c.net)) : "—" })))))),
    el("p", { class: "small", text: tr("Returning: bought again within 250 days. Recaptured: after more than 250 days.") }));

  /* thirteen months: the plan's column behind each, the running month an outline */
  const running = d.trend.some((t) => monthState(t.month) === "running") ? tr("{m} so far", { m: monthName(thisMonth()).split(" ")[0] }) : null;
  sec.append(barChart({ id: "trend-chart", title: tr("Net sales by month"), sub: (a, b) => monthName(a.key, true) + " – " + monthName(b.key, true), money: true,
    main: tr("Net sales"), plan: d.trend.some((t) => num(t.plan) !== null) ? tr("Plan") : null, open: running, most: 12, left: (n, all) => tr("Showing the last {n} of {all} months. Every month is in the table below.", { n, all }),
    rows: d.trend.map((t) => ({ key: String(t.month).slice(0, 7), label: monthName(t.month, true).split(" ")[0], name: monthName(t.month), v: num(t.net), plan: num(t.plan), open: monthState(t.month) === "running",
      more: [[tr("Tickets"), fmtNum(t.tickets)]] })) }),
    el("h2", { class: "sec-title", text: tr("13 months") }),
    el("div", { class: "table-wrap" }, el("table", { class: "tbl trend", id: "trend" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("Month") }),
        ["Net sales", "Plan", "Tickets", "NSPT", "UPT", "Discount", "Conversion"].map((h) => el("th", { scope: "col", class: "r", text: tr(h) })))),
      el("tbody", {}, d.trend.slice().reverse().map((t) => el("tr", {},
        el("th", { scope: "row", text: monthName(t.month, true) }), el("td", { class: "r", text: fmtAmt(t.net) }), el("td", { class: "r", text: fmtAmt(t.plan) }),
        el("td", { class: "r", text: fmtNum(t.tickets) }), el("td", { class: "r", text: fmtAmt(t.atv) }), el("td", { class: "r", text: fmtNum(t.upt, 2) }),
        el("td", { class: "r", text: fmtPct(t.discount_pct) }), el("td", { class: "r", text: fmtPct(t.conversion, 0) })))))));

  /* bridge */
  sec.append(pair(
    bridgeChart("bridge-ly", tr("From last year"), null, { from: tr("Last year"), b: d.bridge.ly, empty: tr("No sales in the same month last year.") }),
    bridgeChart("bridge-plan", tr("From plan"), null, { from: tr("Plan"), b: d.bridge.plan, empty: d.plan ? tr("Type planned tickets in Inputs to see the bridge from plan.") : tr("No plan typed in for this month.") })));

  /* left out */
  sec.append(el("h2", { class: "sec-title", text: tr("Left out of the retail basis") }),
    d.excluded.length ? el("div", { class: "table-wrap" }, el("table", { class: "tbl", id: "excluded" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }), el("th", { scope: "col", class: "r", text: tr("Tickets") }), el("th", { scope: "col", class: "r", text: tr("Value") }))),
      el("tbody", {}, d.excluded.map((x) => el("tr", {}, el("th", { scope: "row", text: basisWord(x.basis) }),
        el("td", { class: "r", text: fmtNum(x.tickets) }), el("td", { class: "r", text: fmtAmt(x.net) }))))))
      : el("p", { class: "small", id: "excluded-none", text: tr("Nothing was left out this month.") }),
    rulesLink("mo-rules"));                         // rules.js: the rules that leave a sale out or give it to another person

  /* tickets */
  sec.append(el("h2", { class: "sec-title", text: tr("Tickets of the month") }),
    d.tickets.length ? el("div", { class: "table-wrap" }, el("table", { class: "tbl tickets", id: "tickets" },
      el("thead", {}, el("tr", {}, ["Date", "Ticket", "Client", "Seller", "Counted as", "Lifecycle"].map((h) => el("th", { scope: "col", text: tr(h) })),
        el("th", { scope: "col", class: "r", text: tr("Net") }), S.canEdit ? el("th", { scope: "col" }, el("span", { class: "sr-only", text: tr("Correct") })) : null)),
      el("tbody", {}, d.tickets.map((t) => el("tr", { "data-id": t.ticket_id, class: t.basis === "retail" ? null : "off" },
        el("td", { class: "num", text: fmtDate(t.sold_at) }),
        el("td", {}, t.ticket_no, t.large ? el("span", { class: "tag info", text: tr("large") }) : null, num(t.net) < 0 ? el("span", { class: "tag line", text: tr("refund") }) : null),
        el("td", { text: blank(t.client) ? (blank(t.client_id) ? "—" : t.client_id) : t.client }),
        el("td", { text: blank(t.seller) ? "—" : t.seller }),
        el("td", {}, el("span", { class: "tag " + (t.basis === "retail" ? "act" : "done"), text: basisWord(t.basis) }),
          t.marked ? el("span", { class: "small mark-note", title: tr("Corrected by hand"), text: " ✎" }) : null),
        el("td", { title: num(t.days_since) !== null ? tr("{d} days since the last purchase", { d: t.days_since }) : null, text: t.lifecycle ? tr(LIFE_WORD[t.lifecycle]) : "—" }),
        el("td", { class: "r", text: fmtAmt(t.net) }),
        S.canEdit ? el("td", { class: "r" }, el("button", { type: "button", class: "btn tk-correct", id: "tk-correct-" + t.ticket_id, onclick: () => correctTicket(t), text: tr("Correct") })) : null)))))
      : el("p", { class: "small", id: "tickets-none", text: tr("No tickets this month.") }));
}

/* ----------------------------------------------------------- one ticket */
// The open Correct ticket sheet: dirty() while a field differs from what it opened with; drop() closes it unsaved.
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
  const client = el("input", { type: "text", id: "tk-client", maxlength: "20", autocomplete: "off", spellcheck: "false", placeholder: "DLD-…", value: k.client_id || "" });
  const note = el("input", { type: "text", id: "tk-note", maxlength: "300", autocomplete: "off", value: k.note || "" });
  const err = el("p", { class: "form-err", id: "tk-err", role: "alert", hidden: true });
  const save = el("button", { type: "submit", class: "btn primary", id: "tk-save", text: tr("Save") });
  const month = S.month;
  const field = (id, label, input) => el("label", { class: "field", for: id }, el("span", { class: "lbl", text: tr(label) }), input);
  const st = { busy: false, saving: false, err: null };                      // saving.js saveRun
  const boxes = () => { [basis, seller, client, note, save].forEach((n) => { n.disabled = st.busy; }); save.textContent = tr(st.busy ? "Saving…" : "Save");
    err.textContent = st.err ? tr(st.err) : ""; err.hidden = !st.err; };
  const form = el("form", { id: "tk-form", onsubmit: (ev) => {
    ev.preventDefault();
    saveRun(st, { action: "mark_ticket", body: { month, ticket_id: t.ticket_id, mark: { basis: basis.value || null, seller: seller.value || null, client_id: client.value.trim() || null, note: note.value.trim() || null } },
      start: boxes,
      took: (d) => { takeDoc(month, d); renderAll(); m.close(); toast(tr("Ticket {n} is corrected.", { n: t.ticket_no })); },
      failed: (e) => { boxes(); if (e.raw === NO_EDIT) save.remove(); else save.focus(); } });          // no right any more: nothing left to press
  } }, field("tk-basis", "Counted as", basis), field("tk-seller", "Seller", seller),
    field("tk-client", "Client reference (leave empty for the ticket's own)", client), field("tk-note", "Why", note), err);
  const start = () => JSON.stringify([basis.value, seller.value, client.value, note.value]);
  const was = start();
  const m = sheet({ id: "tk-dialog", title: tr("Correct ticket {n}", { n: t.ticket_no }), body: form, canClose: mayLeave, foot: [
    el("button", { type: "button", class: "btn", id: "tk-cancel", onclick: () => m.close(), text: tr("Cancel") }), save] });
  save.setAttribute("form", "tk-form");
  tkSheet = { dirty: () => m.host.isConnected && !st.saving && start() !== was, drop: () => m.close() };
}
