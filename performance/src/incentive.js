/* ===========================================================================
   The incentive estimate: the scheme in force applied to each seller's retail
   sales of the month (perf_incentive). An estimate for checking the payout
   sheet, not the payout itself: programme counts are worked out from tickets
   where the rule allows. A holder of the edit right can type a count over the
   tickets and what was paid, per person, here (save_payout): the month's plan
   save never touches them. A person not eligible for the programmes this month
   earns nothing on them; their counts stay on screen, greyed.
   ========================================================================= */
Object.assign(RU, {
  "Incentive estimate": "Оценка мотивации",
  "No incentive scheme is on file for this month.": "Для этого месяца схема мотивации не заведена.",
  "Scheme": "Схема", "in force from {m}": "действует с {m}",
  "Store": "Магазин", "Attainment": "Выполнение", "Guardrail factor": "Коэффициент магазина",
  "Sales": "Продажи", "Rate": "Ставка", "Commission": "Комиссия", "Programmes": "Программы", "Total": "Итого", "Paid": "Выплачено", "Difference": "Разница",
  "no plan": "нет плана", "no commission": "без комиссии",
  "Programme": "Программа", "Counted": "Засчитано", "From tickets": "По чекам", "Cap": "Лимит", "Pays": "Выплата", "Amount": "Сумма",
  "typed in": "введено вручную",
  "Programmes are capped at {v} per person.": "Программы ограничены суммой {v} на человека.",
  "Cost of the scheme: {p} of retail sales.": "Стоимость схемы: {p} от розничных продаж.",
  "An estimate from the tickets. Check each programme count before paying.": "Оценка по чекам. Перед выплатой проверьте количество по каждой программе.",
  "All sellers": "Все продавцы",
  "Not eligible for programmes this month": "В этом месяце не участвует в программах",
  "Leave a count empty to use the tickets.": "Оставьте количество пустым, чтобы считать по чекам.",
  "Counted: {p}": "Засчитано: {p}", "Counted for {p}": "Засчитано по программе «{p}»",
  "{n} (from tickets)": "{n} (по чекам)", "{n} (typed in)": "{n} (введено вручную)",
  "Save the payout": "Сохранить выплату", "Save the payout for {name}?": "Сохранить выплату для {name}?",
  "The incentive estimate follows at once.": "Оценка мотивации пересчитается сразу.",
  "Nothing has changed.": "Ничего не изменилось.",
  "Not in this month's target split, so counts and Paid cannot be typed. Add them on Inputs first.": "Нет в распределении плана за этот месяц, поэтому количество и выплату ввести нельзя. Сначала добавьте сотрудника на экране «Вводные».",
  "That person is not in this month's target split. Add them on the Inputs screen first.": "Этого сотрудника нет в распределении плана за этот месяц. Сначала добавьте его на экране «Вводные».",
  "A count is a whole number up to 9999.": "Количество — целое число до 9999.",
});

/* -------------------------------------------- counts and "Paid", per person
   S.pay holds what is typed for the month on screen: { month, rows: { seller: { counts: { key: text }, paid: text, busy, err } } }.
   A count left empty means "use the tickets". */
function payOf(s) {
  const counts = {};
  s.programmes.forEach((p) => { counts[p.key] = p.overridden ? String(p.count) : ""; });
  return { counts, paid: num(s.paid) === null ? "" : String(Math.round(num(s.paid))), busy: false, err: null };
}
function payRow(s) {
  if (!S.pay || S.pay.month !== S.month) S.pay = { month: S.month, rows: {} };
  if (!S.pay.rows[s.seller]) S.pay.rows[s.seller] = payOf(s);
  return S.pay.rows[s.seller];
}
// New figures for the month: a person's boxes with nothing typed in them follow the file, what is typed stays.
function payKeep(was, now) {
  if (!S.pay || !was.incentive || was.month !== now.month) return;
  for (const s of was.incentive.sellers) { const r = S.pay.rows[s.seller]; if (r && !r.busy && !r.err && payKey(r) === payKey(payOf(s))) delete S.pay.rows[s.seller]; }
}
const payKey = (r) => JSON.stringify([Object.keys(r.counts).sort().map((k) => [k, String(r.counts[k]).trim()]), String(r.paid).replace(/\s/g, "")]);
// Something typed on this screen is not saved yet (the unsaved-typing guard asks before every way out).
function payDirty() {
  if (!S.pay || !S.canEdit || !S.doc || !S.doc.incentive || S.pay.month !== S.month || S.screen !== "incentive") return false;
  return S.doc.incentive.sellers.some((s) => S.pay.rows[s.seller] && !S.pay.rows[s.seller].saving && payKey(S.pay.rows[s.seller]) !== payKey(payOf(s)));
}
async function savePayout(seller) {
  const s = S.doc && S.doc.incentive ? S.doc.incentive.sellers.find((x) => x.seller === seller) : null, r = s && S.pay ? S.pay.rows[seller] : null;
  if (!s || !r || r.busy || S.locked || !S.canEdit) return;
  const ru = LANG === "ru";
  // the screen is drawn again with the message, so the boxes at fault are marked after that
  const fail = (msg, sels) => { r.err = msg; renderAll();                 // msg in English: drawn in the page's language
    const again = document.querySelector('.inc-person[data-seller="' + CSS.escape(seller) + '"]');
    sels.forEach((q, k) => { const n = again && again.querySelector(q); markInvalid(n, true); if (n && !k) n.focus(); }); };
  const bad = [];
  const counts = {}, changes = [];
  for (const p of s.programmes) {
    const raw = String(r.counts[p.key]).trim();
    const ok = raw === "" || /^\d{1,4}$/.test(raw);
    if (!ok) { bad.push('.inc-count[data-key="' + p.key + '"]'); continue; }
    if (raw !== "") counts[p.key] = Number(raw);
    const was = p.overridden ? Number(p.count) : null, now = raw === "" ? null : Number(raw);
    if (was !== now) changes.push({ label: tr("Counted: {p}", { p: (ru && p.label_ru) || p.label || p.key }),
      was: was === null ? tr("{n} (from tickets)", { n: fmtNum(p.auto) }) : tr("{n} (typed in)", { n: fmtNum(was) }),
      becomes: now === null ? tr("{n} (from tickets)", { n: fmtNum(p.auto) }) : tr("{n} (typed in)", { n: fmtNum(now) }) });
  }
  const paid = readAmount(r.paid);
  if (bad.length) { fail("A count is a whole number up to 9999.", bad.concat(paid.invalid ? [".inc-paid"] : [])); return; }
  if (paid.invalid) { fail("Check the figures marked.", [".inc-paid"]); return; }
  // the amounts carry their unit: the question is read on its own, away from the labelled box
  const soms = (v) => (v === null ? "—" : fmtUZS(v) + " " + tr("so'm"));
  if (num(s.paid) !== paid.value) changes.push({ label: tr("Paid"), was: soms(num(s.paid)), becomes: soms(paid.value) });
  if (!changes.length) { r.err = null; renderAll(); toast(tr("Nothing has changed.")); return; }
  // money: the kit's confirm lists what changes before anything is sent
  const month = S.month;
  const yes = await kitConfirm({ title: tr("Save the payout for {name}?", { name: seller }), body: tr("The incentive estimate follows at once."), changes, ok: tr("Save"), lang: LANG });
  if (!yes || S.locked || !S.canEdit || S.month !== month || !S.pay || S.pay.rows[seller] !== r || r.busy) return;
  saveRun(r, { action: "save_payout", body: { month, seller, programme_counts: counts, paid_uzs: paid.value },
    took: (d) => {
      if (S.pay && S.pay.rows[seller] === r) delete S.pay.rows[seller];      // built again from the answer; what is typed for the others stays
      takeDoc(month, d);
      renderAll();
      toast(tr("Saved."));
    } });
}

function renderIncentive(main) {
  const sec = el("section", { class: "screen", id: "screen-incentive" }, el("h1", { class: "title", text: tr("Incentive estimate") + (S.month ? " · " + monthName(S.month) : "") }));
  main.append(sec);
  if (monthPending(sec)) return;
  sec.append(...freshLine(S.monthDoc).filter(Boolean));
  const inc = S.doc.incentive;
  if (!inc) { sec.append(el("p", { class: "notice", id: "inc-none", text: tr("No incentive scheme is on file for this month.") })); return; }
  const ru = LANG === "ru";
  sec.append(el("p", { class: "small", id: "inc-scheme", text: tr("Scheme") + ": " + inc.scheme.name + ", " + tr("in force from {m}", { m: monthName(inc.scheme.valid_from) }) + ". "
    + tr("An estimate from the tickets. Check each programme count before paying.") }));
  const fact = (label, value) => el("div", { class: "fact" }, el("span", { class: "lbl", text: tr(label) }), el("span", { class: "num", text: value }));
  sec.append(el("div", { class: "facts", id: "inc-store" },
    fact("Store", fmtMoney(inc.store.net)), fact("Plan", num(inc.store.plan) !== null ? fmtMoney(inc.store.plan) : "—"),
    fact("Attainment", fmtReached(inc.store.net, inc.store.plan, inc.store.attainment)), fact("Guardrail factor", "×" + fmtNum(inc.store.guardrail, 2))));

  /* one line per seller, then the detail of each */
  const diff = (s) => (num(s.paid) === null ? "—" : signed(num(s.paid) - num(s.total)));
  sec.append(el("div", { class: "table-wrap" }, el("table", { class: "tbl inc", id: "inc-sellers" },
    el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("Seller") }),
      ["Sales", "Plan", "Attainment", "Rate", "Commission", "Programmes", "Total", "Paid", "Difference"].map((h) => el("th", { scope: "col", class: "r", text: tr(h) })))),
    el("tbody", {}, inc.sellers.map((s) => el("tr", { "data-seller": s.seller },
      el("th", { scope: "row", text: s.seller }), el("td", { class: "r", text: fmtAmt(s.net) }),
      el("td", { class: "r", text: num(s.plan) === null ? tr("no plan") : fmtAmt(s.plan) }), el("td", { class: "r", text: fmtReached(s.net, s.plan, s.attainment) }),
      el("td", { class: "r", text: s.commission_applies ? fmtPct(s.rate, 2) : tr("no commission") }), el("td", { class: "r", text: fmtAmt(s.commission) }),
      el("td", { class: "r", text: fmtAmt(s.programmes_total) }), el("td", { class: "r", text: fmtAmt(s.total) }),
      el("td", { class: "r", text: fmtAmt(s.paid) }), el("td", { class: "r", text: diff(s) })))),
    el("tfoot", {}, el("tr", { id: "inc-total" }, el("th", { scope: "row", text: tr("All sellers") }), el("td", { class: "r", text: fmtAmt(inc.store.net) }),
      el("td", {}), el("td", {}), el("td", {}), el("td", { class: "r", text: fmtAmt(inc.total.commission) }), el("td", { class: "r", text: fmtAmt(inc.total.programmes) }),
      el("td", { class: "r", text: fmtAmt(inc.total.total) }), el("td", { class: "r", text: fmtAmt(inc.total.paid) }),
      el("td", { class: "r", text: num(inc.total.paid) === null ? "—" : signed(num(inc.total.paid) - num(inc.total.total)) }))))),
    el("p", { class: "small", text: tr("Cost of the scheme: {p} of retail sales.", { p: fmtPct(inc.total.pct_of_sales, 2) })
      + (num(inc.scheme.rules.person_cap) !== null ? " " + tr("Programmes are capped at {v} per person.", { v: fmtMoney(inc.scheme.rules.person_cap) }) : "") }));

  // each cell carries its column's name, so in portrait a seller's line can be shown as a list of named figures
  const heads = [...sec.querySelectorAll("#inc-sellers thead th")].map((h) => h.textContent);
  sec.querySelectorAll("#inc-sellers tbody tr, #inc-sellers tfoot tr").forEach((r) => [...r.children].forEach((c, k) => { if (k) c.setAttribute("data-label", heads[k]); }));

  if (S.canEdit && inc.sellers.some((s) => s.in_split !== false && s.eligible !== false && s.programmes.length)) sec.append(el("p", { class: "small", id: "inc-how", text: tr("Leave a count empty to use the tickets.") }));
  for (const s of inc.sellers) {
    // counts and "Paid" are typed for a person in the month's split; a person not eligible has nothing to count,
    // but a count typed earlier keeps its box so it can be emptied (the split refuses to drop a person with typed counts)
    const inSplit = s.in_split !== false, eligible = s.eligible !== false, edit = S.canEdit && inSplit, r = edit ? payRow(s) : null;
    if (!s.programmes.length && !edit) continue;
    const box = el("div", { class: "inc-person", "data-seller": s.seller }, el("h2", { class: "sec-title", text: s.seller + " · " + tr("Programmes") }));
    if (!eligible) box.append(el("p", { class: "notice inc-note inc-not-eligible", text: tr("Not eligible for programmes this month") }));
    if (s.programmes.length) box.append(
      el("div", { class: "table-wrap" }, el("table", { class: "tbl inc-prog" + (eligible ? "" : " inc-off"), "data-seller": s.seller },
        el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("Programme") }),
          ["From tickets", "Counted", "Cap", "Pays", "Amount"].map((h) => el("th", { scope: "col", class: "r", text: tr(h) })))),
        el("tbody", {}, s.programmes.map((p) => { const name = (ru && p.label_ru) || p.label || p.key;
          return el("tr", { "data-key": p.key },
            el("th", { scope: "row", text: name }), el("td", { class: "r", "data-label": tr("From tickets"), text: fmtNum(p.auto) }),
            edit && (eligible || p.overridden)          // a count typed before the person was made not eligible can still be cleared
              ? el("td", { class: "r", "data-label": tr("Counted") }, el("input", { type: "text", inputmode: "numeric", class: "inc-count", "data-key": p.key, maxlength: "4", autocomplete: "off",
                "aria-label": tr("Counted for {p}", { p: name }), placeholder: fmtNum(p.auto), value: r.counts[p.key], disabled: r.busy ? true : null, oninput: (e) => { r.counts[p.key] = e.target.value; markInvalid(e.target, false); } }))
              : el("td", { class: "r", "data-label": tr("Counted") }, el("span", {}, fmtNum(p.count), p.overridden ? el("span", { class: "small", text: " (" + tr("typed in") + ")" }) : null)),
            el("td", { class: "r", "data-label": tr("Cap"), text: fmtNum(p.max) }), el("td", { class: "r", "data-label": tr("Pays"), text: fmtAmt(p.pays) }), el("td", { class: "r", "data-label": tr("Amount"), text: fmtAmt(p.amount) })); })),
        el("tfoot", {}, el("tr", {}, el("th", { scope: "row", text: tr("Total") }), el("td", {}), el("td", {}), el("td", {}), el("td", {}),
          el("td", { class: "r", text: fmtAmt(s.programmes_total) + (num(s.programmes_before_cap) > num(s.programmes_total) ? " (" + fmtAmt(s.programmes_before_cap) + ")" : "") }))))));
    if (edit) {
      const id = "inc-paid-" + inc.sellers.indexOf(s);
      box.append(el("form", { class: "inc-pay", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); savePayout(s.seller); } },
        el("label", { class: "field", for: id }, el("span", { class: "lbl", text: tr("Paid, so'm") }),
          el("input", { type: "text", inputmode: "numeric", id, class: "inc-paid", autocomplete: "off", value: r.paid, disabled: r.busy ? true : null, oninput: (e) => { r.paid = e.target.value; markInvalid(e.target, false); } })),
        el("button", { type: "submit", class: "btn primary inc-save", disabled: r.busy ? true : null, "aria-label": tr("Save the payout") + ": " + s.seller, text: r.busy ? tr("Saving…") : tr("Save the payout") })),
        el("p", { class: "form-err inc-err", role: "alert", hidden: r.err ? null : true, text: r.err ? tr(r.err) : "" }));
    } else if (S.canEdit && !inSplit) {
      box.append(el("p", { class: "small inc-outside", text: tr("Not in this month's target split, so counts and Paid cannot be typed. Add them on Inputs first.") }));
    }
    sec.append(box);
  }
}
