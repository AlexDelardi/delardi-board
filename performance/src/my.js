/* ===========================================================================
   "My performance": one person's own month, for the floor. Phone first.
   The service decides whose figures come back (the person signed in); this page
   never sends a name. It asks for one document (action my → perf_my) and shows
   only what is in it: the person's target, what is sold and what is to go, the
   next commission step, the store as a percentage, the programmes and the days
   left. A holder of the edit right also gets "View as": the same tab as one of
   the salespeople sees it, marked as a preview.
   Refreshed every time the tab is opened, when the page comes back into sight after a while, and by the Refresh button.
   ========================================================================= */
Object.assign(RU, {
  "View as": "Смотреть как", "Myself": "Я",
  "Preview": "Предпросмотр", "This is what {name} sees.": "Так эту вкладку видит {name}.",
  "To go": "Осталось продать", "Target reached": "План выполнен",
  "Sold so far": "Продано", "Personal target": "Личный план",
  "{p} of the target done": "Выполнено {p} плана",
  "{v} more reaches {p} of your target: the next commission step.": "Ещё {v}, и будет {p} плана: следующая ступень комиссии.",
  "You are on the top commission step.": "Вы на верхней ступени комиссии.",
  "Store: {p} of target": "Магазин: {p} от плана",
  "{days} left in the month": "До конца месяца: {days}", "Last day of the month": "Последний день месяца", "This month has ended.": "Этот месяц закончился.",
  "Motivation programmes": "Программы мотивации",
  "{n} of {max}": "{n} из {max}",
  "Maximum per person: {v}": "Максимум на человека: {v}",
  "It appears here once the month's targets are set.": "Он появится здесь, когда планы на месяц будут заданы.",
  "You are not in the motivation programmes this month.": "В этом месяце вы не участвуете в программах мотивации.",
  "{name} is not in the motivation programmes this month.": "В этом месяце {name} не участвует в программах мотивации.",
  "No target is set for you this month.": "На этот месяц план для вас не задан.",
  "No target is set for {name} this month.": "На этот месяц план не задан: {name}.",
  "Choose a person under View as to see their tab.": "Выберите сотрудника в списке «Смотреть как», чтобы увидеть его вкладку.",
  "An estimate from the tickets. Final figures after the month is checked.": "Оценка по чекам. Цифры станут итоговыми после проверки месяца.",
  "This account does not have access to My performance.": "У этой учётной записи нет доступа к разделу «Мои результаты».",
  "This account cannot look at another person's figures.": "Эта учётная запись не может смотреть результаты другого сотрудника.",
});

/* S.my: { month: "YYYY-MM" | null (the current month), as: person_id | "", doc, docAs (whose), at (when it was read), err, busy,
   people (the list for "View as"), months (the months of the person on screen) }.
   A newer request wins: an answer for a month or a person no longer chosen is dropped. */
let mySeq = 0;
function myState() {
  if (!S.my) S.my = { month: null, as: "", doc: null, docAs: "", at: 0, err: null, busy: false, people: [], months: [] };
  return S.my;
}
const myDocMonth = (d) => String(d.month).slice(0, 7);
// Are the figures at hand those of the month and the person chosen? If not they are not shown, not even while the others are on their way.
const myFits = (st) => !!st.doc && st.docAs === st.as && myDocMonth(st.doc) === (st.month || String(st.doc.this_month).slice(0, 7));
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
    st.doc = d; st.docAs = st.as; st.at = Date.now();
    st.people = Array.isArray(d.view_as) ? d.view_as : [];
    st.months = (d.months || []).map((m) => String(m).slice(0, 7));
    // a month from before the first one on file (the person's own, or the store's where it is known): the running one, and the address says so
    if (st.month && st.month < st.months.concat(thisMonth(), S.span ? S.span.first : []).sort()[0]) { st.month = null; st.doc = null; if (S.screen === "my") addressPut(); myLoad(); return; }
  } catch (e) {
    if (seq !== mySeq || S.locked) return;
    // the person chosen under "View as" is no longer on the list, or the right to preview is gone: back to one's own tab
    if (st.as && (e.status === 403 || e.status === 409)) { st.as = ""; st.doc = null; st.months = []; }
    st.err = e.raw || e.message;
  }
  st.busy = false;
  redrawFor(["my"]);
}
// The tab was opened: the figures are asked for again.
function myOpen() { myLoad(); }
function mySetMonth(m) { const st = myState(); if (st.busy && st.month === m) return; st.month = m; addressPut(true); myLoad(); }
function mySetAs(id) { const st = myState(); st.as = id || ""; st.month = null; st.doc = null; st.months = []; addressPut(); myLoad(); }
// A phone taken out of the pocket again: old figures are asked for again, as on the other tabs (docs.js).
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !S.locked && S.ready && S.screen === "my" && S.my && S.my.doc && !S.my.busy && Date.now() - S.my.at >= DOC_AGE) myLoad();
});

const myMoney = soms;
// A step of the commission: "85%", "112.5%".
const myPct = (v) => fmtPct(v, Math.round(Number(v) * 1000) % 10 ? 1 : 0);
// A sentence that ends with a name ("Zz Dilnoza A.") ends with one full stop. managers.js and rules.js use it too.
const oneStop = (text) => text.replace(/\.\.$/, ".");

function renderMy(main) {
  const st = myState(), d = myFits(st) ? st.doc : null;
  const sec = el("section", { class: "screen my", id: "my-screen" });
  main.append(sec);
  // nothing asked for yet (the tab was reached without the address changing): ask once this drawing is done
  if (!st.doc && !st.busy && !st.err) { st.busy = true; queueMicrotask(myLoad); }

  // the name, the month (only the months this person worked), how old the figures are, Refresh
  const chosen = st.people.find((p) => p.person_id === st.as), cur = d ? myDocMonth(d) : st.month || thisMonth();
  const msel = el("select", { id: "my-month", "aria-label": tr("Month"), onchange: () => mySetMonth(msel.value) },
    [...new Set(st.months.concat(cur))].sort().reverse().map((m) => el("option", { value: m, selected: m === cur ? true : null, text: monthName(m) })));
  sec.append(pageTop({ id: "my-name", title: d ? d.name : chosen ? chosen.name : S.name || "", tools: [el("div", { class: "month-picker one" }, msel),
    d ? el("div", { class: "fresh" }, el("span", { class: "small", id: "my-at", text: tr("Figures at {t}", { t: fmtTime(new Date(st.at).toISOString()) }) }),
      el("button", { type: "button", class: "btn quiet", id: "my-refresh", disabled: st.busy ? true : null, onclick: myLoad, text: tr(st.busy ? "Refreshing…" : "Refresh") })) : null] }));

  // "View as": only when the service sent the list (a holder of the edit right); it stays while a person loads
  if (st.people.length) {
    const sel = el("select", { id: "my-as", onchange: () => mySetAs(sel.value) },
      el("option", { value: "", selected: !st.as ? true : null, text: tr("Myself") }),
      st.people.map((p) => el("option", { value: p.person_id, selected: st.as === p.person_id ? true : null, text: p.name })));
    sec.append(el("div", { class: "my-as" + (st.as ? " on" : "") },
      el("label", { class: "field", for: "my-as" }, el("span", { class: "lbl", text: tr("View as") }), sel),
      st.as ? el("p", { class: "my-preview", id: "my-preview" }, el("span", { class: "tag act", text: tr("Preview") }), " ", oneStop(tr("This is what {name} sees.", { name: d ? d.name : chosen ? chosen.name : "" }))) : null));
  }

  if (!d) {
    sec.append(st.err ? errorBox("my-err", tr(st.err), myLoad, "my-retry") : loadingBox("my-loading", tr("Loading…")));
    return;
  }
  const old = freshErr(st);                        // a Refresh that brought nothing: the figures stay, with their time
  if (old) sec.append(old);

  if (d.state !== "ok") {
    sec.append(el("section", { class: "empty frame", id: "my-empty" },
      el("p", { class: "h2", id: "my-none", text: oneStop(d.preview ? tr("No target is set for {name} this month.", { name: d.name }) : tr("No target is set for you this month.")) }),
      d.month_over ? null : el("p", { text: tr("It appears here once the month's targets are set.") }),
      st.people.length && !d.preview ? el("p", { id: "my-hint", text: tr("Choose a person under View as to see their tab.") }) : null));
    return;
  }

  // to go, large and first, and the bar toward the personal target; sold and target; then one plain line each: the next
  // commission step, the store, the days left. The dollars are the page's own (USD_RATE), whatever rate the service used.
  const att = num(d.target_uzs) > 0 ? num(d.sold_uzs) / num(d.target_uzs) : num(d.attainment) || 0, done = fmtReached(d.sold_uzs, d.target_uzs, d.attainment), reached = Number(d.to_go_uzs) <= 0, fill = Math.max(0, Math.min(att, 1)) * 100;
  const row = (id, label, value) => el("div", { class: "my-row", id }, el("span", { class: "my-row-l", text: tr(label) }),
    el("span", { class: "my-val" }, el("span", { class: "num nb", text: myMoney(value) }), el("span", { class: "small num nb", text: fmtUSD(value) })));
  const line = (id, text) => el("p", { class: "my-line", id }, figures(text));
  const toGo = frame(null, null, [
    el("h2", { class: "lbl", text: tr("To go") }),
    reached ? el("p", { class: "my-big", id: "my-togo", text: tr("Target reached") })
      : el("p", { class: "my-big num", id: "my-togo" }, el("span", { class: "nb", text: fmtUZS(d.to_go_uzs) }), " ", el("span", { class: "my-unit", text: tr("so'm") })),
    reached ? null : el("p", { class: "my-usd num", id: "my-togo-usd", text: fmtUSD(d.to_go_uzs) }),
    el("div", { class: "my-bar", id: "my-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.floor(fill)),
      "aria-label": tr("{p} of the target done", { p: done }) }, el("div", { class: "my-fill", style: "width:" + fill.toFixed(1) + "%" })),
    el("p", { class: "my-done num", id: "my-done", text: tr("{p} of the target done", { p: done }) }),
    el("div", { class: "my-rows" }, row("my-sold", "Sold so far", d.sold_uzs), row("my-target", "Personal target", d.target_uzs)),
    el("div", { class: "my-lines" },
      d.commission_applies && d.commission ? line("my-next", num(d.commission.next_at) === null ? tr("You are on the top commission step.")
        : tr("{v} more reaches {p} of your target: the next commission step.", { v: myMoney(d.commission.to_next_uzs), p: myPct(d.commission.next_at) })) : null,
      d.store && num(d.store.attainment) !== null ? line("my-store", tr("Store: {p} of target", { p: fmtReached(null, null, d.store.attainment) })) : null,
      line("my-days", d.month_over ? tr("This month has ended.") : Number(d.days_left) === 0 ? tr("Last day of the month")
        : tr("{days} left in the month", { days: pl(Number(d.days_left), "day") }))),
  ], "my-hero");

  // the programmes: counted of the cap, and what each has earned
  const prog = (attrs, name, amount) => el("div", attrs, el("span", { class: "my-prog-l" }, name), el("span", { class: "num nb my-prog-amt", text: myMoney(amount) }));
  const big = d.big_ticket;                        // only where the month's scheme has the rule and the person is eligible (incentive.js, the big ticket bonus)
  const progs = frame(tr("Motivation programmes"), null, [
    ...(d.eligible ? [
      el("div", { class: "my-progs", id: "my-progs" },
        (d.programmes || []).map((p) => prog({ class: "my-prog", "data-key": p.key }, [el("span", { class: "my-prog-name", text: LANG === "ru" && p.label_ru ? p.label_ru : p.label }), " ",
          el("span", { class: "my-prog-n num nb", text: tr("{n} of {max}", { n: Math.min(Number(p.count), Number(p.max)), max: p.max }) })], p.amount)),
        prog({ class: "my-prog total", id: "my-total" }, tr("Total"), d.programmes_total)),
      num(d.person_cap) !== null ? el("p", { class: "note", id: "my-cap" }, figures(tr("Maximum per person: {v}", { v: myMoney(d.person_cap) }))) : null]
      : [el("p", { class: "notice", id: "my-noelig", text: d.preview ? tr("{name} is not in the motivation programmes this month.", { name: d.name }) : tr("You are not in the motivation programmes this month.") })]),
    big ? el("div", { id: "my-big" }, bigTitle(), bigWords(big), big.tickets.length ? el("div", { class: "my-progs" },
      big.tickets.map((t) => prog({ class: "my-prog" }, [el("span", { text: bigReceipt(t) }), " ", el("span", { class: "my-prog-n num" }, figures(tr("Receipt amount: {v}", { v: myMoney(t.net) })))], t.amount)),
      big.tickets.length > 1 ? prog({ class: "my-prog total" }, tr("Total"), big.amount) : null) : bigNone(big)) : null,
    el("p", { class: "note my-foot", id: "my-foot", text: tr("An estimate from the tickets. Final figures after the month is checked.") })], "my-programmes");
  sec.append(pair(toGo, progs, true));
}
