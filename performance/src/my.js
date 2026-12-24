/* ===========================================================================
   "My performance": one person's own month, for the floor. Phone first.
   The service decides whose figures come back (the person signed in); this page
   never sends a name. It asks for one document (action my → perf_my) and shows
   only what is in it: the person's target, what is sold and what is to go, the
   next commission step, the store as a percentage, the programmes and the days
   left. A holder of the edit right also gets "View as": the same tab as one of
   the salespeople sees it, marked as a preview.
   Refreshed every time the tab is opened, and by the Refresh button.
   ========================================================================= */
Object.assign(RU, {
  "View as": "Смотреть как", "Myself": "Я",
  "Preview": "Предпросмотр", "This is what {name} sees.": "Так эту вкладку видит {name}.",
  "Loading…": "Загрузка…",
  "To go": "Осталось продать", "Target reached": "План выполнен",
  "Sold so far": "Продано", "Personal target": "Личный план", "Done": "Выполнено",
  "{p} of the target done": "Выполнено {p} плана",
  "{v} more reaches {p} of your target: the next commission step.": "Ещё {v} — и будет {p} плана: следующая ступень комиссии.",
  "You are on the top commission step.": "Вы на верхней ступени комиссии.",
  "Store: {p} of target": "Магазин: {p} от плана",
  "{days} left in the month": "До конца месяца: {days}", "Last day of the month": "Последний день месяца", "This month has ended.": "Этот месяц закончился.",
  "Motivation programmes": "Программы мотивации",
  "{n} of {max}": "{n} из {max}",
  "Maximum per person: {v}": "Максимум на человека: {v}",
  "You are not in the motivation programmes this month.": "В этом месяце вы не участвуете в программах мотивации.",
  "{name} is not in the motivation programmes this month.": "В этом месяце {name} не участвует в программах мотивации.",
  "No target is set for you this month.": "На этот месяц план для вас не задан.",
  "No target is set for {name} this month.": "На этот месяц план не задан: {name}.",
  "Choose a person under View as to see their tab.": "Выберите сотрудника в списке «Смотреть как», чтобы увидеть его вкладку.",
  "An estimate from the tickets. Final figures after the month is checked.": "Оценка по чекам. Итоговые цифры — после проверки месяца.",
  "This account does not have access to My performance.": "У этой учётной записи нет доступа к разделу «Мои результаты».",
  "This account cannot look at another person's figures.": "Эта учётная запись не может смотреть результаты другого сотрудника.",
});

/* S.my: { month: "YYYY-MM" | null (the current month), as: person_id | "", doc, err, busy }.
   A newer request wins: an answer for a month or a person no longer chosen is dropped. */
let mySeq = 0;
function myState() {
  if (!S.my) S.my = { month: null, as: "", doc: null, err: null, busy: false };
  return S.my;
}
async function myLoad() {
  if (S.locked || !S.tabs.my) return;
  const st = myState(), seq = ++mySeq;
  st.busy = true; st.err = null;
  redrawFor(["my"]);
  try {
    const body = {};
    if (st.month) body.month = st.month;
    if (st.as) body.as = st.as;
    const d = await api("my", body);
    if (seq !== mySeq || S.locked) return;
    st.doc = d;
  } catch (e) {
    if (seq !== mySeq || S.locked) return;
    // the person chosen under "View as" is no longer on the list, or the right to preview is gone: back to one's own tab
    if (st.as && (e.status === 403 || e.status === 409)) { st.as = ""; st.doc = null; }
    st.err = e.raw || e.message;
  }
  st.busy = false;
  redrawFor(["my"]);
}
// The tab was opened: the figures are asked for again.
function myOpen() { myLoad(); }
function mySetMonth(m) { const st = myState(); if (st.busy && st.month === m) return; st.month = m; addressPut(true); myLoad(); }
function mySetAs(id) { const st = myState(); st.as = id || ""; st.month = null; st.doc = null; addressPut(); myLoad(); }

const myMoney = (n) => fmtUZS(n) + " " + tr("so'm");
const myUsd = (n) => "$" + fmtUZS(n);
const myPct = (v) => fmtPct(v, 0);

function renderMy(main) {
  const st = myState(), d = st.doc;
  const sec = el("section", { class: "screen my", id: "my-screen" });
  main.append(sec);
  // nothing asked for yet (the tab was reached without the address changing): ask once this drawing is done
  if (!d && !st.busy && !st.err) { st.busy = true; queueMicrotask(myLoad); }

  // "View as": only when the service sent the list (a holder of the edit right)
  const people = d && Array.isArray(d.view_as) ? d.view_as : null;
  if (people && people.length) {
    const sel = el("select", { id: "my-as", onchange: () => mySetAs(sel.value) },
      el("option", { value: "", selected: !st.as ? true : null, text: tr("Myself") }),
      people.map((p) => el("option", { value: p.person_id, selected: st.as === p.person_id ? true : null, text: p.name })));
    sec.append(el("div", { class: "my-as" + (d.preview ? " on" : "") },
      el("label", { class: "field", for: "my-as" }, el("span", { class: "lbl", text: tr("View as") }), sel),
      d.preview ? el("p", { class: "my-preview", id: "my-preview" }, el("span", { class: "tag act", text: tr("Preview") }), " ", tr("This is what {name} sees.", { name: d.name })) : null));
  }

  if (st.err) {
    sec.append(el("p", { class: "notice", role: "alert", id: "my-err" }, tr(st.err) + " ",
      el("button", { type: "button", class: "btn", id: "my-retry", onclick: myLoad, text: tr("Try again") })));
    if (!d) return;
  }
  if (!d) { sec.append(el("p", { class: "small", role: "status", id: "my-loading", text: tr("Loading…") })); return; }

  // the name, the month (only the months this person worked) and Refresh
  const cur = String(d.month).slice(0, 7);
  const months = [...new Set((d.months || []).map((m) => String(m).slice(0, 7)).concat(cur))].sort().reverse();
  const msel = el("select", { id: "my-month", "aria-label": tr("Month"), onchange: () => mySetMonth(msel.value) },
    months.map((m) => el("option", { value: m, selected: m === cur ? true : null, text: monthName(m) })));
  sec.append(el("h1", { class: "title my-name", id: "my-name", text: d.name }),
    el("div", { class: "my-bar-top" }, msel,
      el("button", { type: "button", class: "btn", id: "my-refresh", disabled: st.busy ? true : null, onclick: myLoad, text: tr(st.busy ? "Refreshing…" : "Refresh") })));

  if (d.state !== "ok") {
    sec.append(el("p", { class: "notice", id: "my-none", text: d.preview ? tr("No target is set for {name} this month.", { name: d.name }) : tr("No target is set for you this month.") }));
    // the hint only when there is one: the DOM's own append writes a null out as the word "null"
    if (people && people.length && !d.preview) sec.append(el("p", { class: "small", id: "my-hint", text: tr("Choose a person under View as to see their tab.") }));
    return;
  }

  // to go, and the bar toward the personal target
  const att = num(d.attainment) || 0, done = fmtReached(d.sold_uzs, d.target_uzs, d.attainment), reached = Number(d.to_go_uzs) <= 0, fill = Math.max(0, Math.min(att, 1)) * 100;
  sec.append(el("div", { class: "my-hero" },
    el("span", { class: "lbl", text: tr("To go") }),
    reached ? el("span", { class: "my-big", id: "my-togo", text: tr("Target reached") })
      : el("span", { class: "my-big num", id: "my-togo" }, fmtUZS(d.to_go_uzs), " ", el("span", { class: "my-unit", text: tr("so'm") })),
    reached ? null : el("span", { class: "small num", id: "my-togo-usd", text: myUsd(d.to_go_usd) }),
    el("div", { class: "my-bar", id: "my-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(fill)),
      "aria-label": tr("{p} of the target done", { p: done }) }, el("div", { class: "my-fill", style: "width:" + fill.toFixed(1) + "%" })),
    el("span", { class: "my-done num", id: "my-done", text: tr("{p} of the target done", { p: done }) })));
  const row = (id, label, value, sub) => el("div", { class: "my-row", id }, el("span", { class: "lbl", text: tr(label) }),
    el("span", { class: "my-val" }, el("span", { class: "num", text: value }), sub ? el("span", { class: "small num", text: sub }) : null));
  sec.append(el("div", { class: "my-rows" },
    row("my-sold", "Sold so far", myMoney(d.sold_uzs), myUsd(d.sold_usd)),
    row("my-target", "Personal target", myMoney(d.target_uzs), myUsd(d.target_usd))));

  // the next commission step, the store and the days left: one plain line each
  const lines = [];
  if (d.commission_applies && d.commission) {
    lines.push(el("p", { class: "my-line", id: "my-next", text: num(d.commission.next_at) === null ? tr("You are on the top commission step.")
      : tr("{v} more reaches {p} of your target: the next commission step.", { v: myMoney(d.commission.to_next_uzs), p: myPct(d.commission.next_at) }) }));
  }
  if (d.store && num(d.store.attainment) !== null) lines.push(el("p", { class: "my-line", id: "my-store", text: tr("Store: {p} of target", { p: fmtReached(null, null, d.store.attainment) }) }));
  lines.push(el("p", { class: "my-line", id: "my-days", text: d.month_over ? tr("This month has ended.") : Number(d.days_left) === 0 ? tr("Last day of the month")
    : tr("{days} left in the month", { days: pl(Number(d.days_left), "day") }) }));
  sec.append(el("div", { class: "my-lines" }, lines));

  // the programmes: counted of the cap, and what it has earned
  sec.append(el("h2", { class: "sec-title", text: tr("Motivation programmes") }));
  if (!d.eligible) {
    sec.append(el("p", { class: "notice", id: "my-noelig", text: d.preview ? tr("{name} is not in the motivation programmes this month.", { name: d.name }) : tr("You are not in the motivation programmes this month.") }));
  } else {
    sec.append(el("div", { class: "my-progs", id: "my-progs" },
      (d.programmes || []).map((p) => el("div", { class: "my-prog", "data-key": p.key },
        el("span", { class: "my-prog-l" }, el("span", { class: "my-prog-name", text: LANG === "ru" && p.label_ru ? p.label_ru : p.label }), " ",
          el("span", { class: "my-prog-n num", text: tr("{n} of {max}", { n: Math.min(Number(p.count), Number(p.max)), max: p.max }) })),
        el("span", { class: "num my-prog-amt", text: myMoney(p.amount) }))),
      el("div", { class: "my-prog total", id: "my-total" }, el("span", { class: "my-prog-l", text: tr("Total") }), el("span", { class: "num my-prog-amt", text: myMoney(d.programmes_total) }))),
      num(d.person_cap) !== null ? el("p", { class: "small", id: "my-cap", text: tr("Maximum per person: {v}", { v: myMoney(d.person_cap) }) }) : null);
  }
  sec.append(el("p", { class: "small my-foot", id: "my-foot", text: tr("An estimate from the tickets. Final figures after the month is checked.") }));
}
