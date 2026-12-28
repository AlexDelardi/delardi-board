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
  "The amounts above are as last saved.": "Суммы выше взяты из последнего сохранения.",
  "With the counts typed: programmes {a}, whole estimate {b}.": "С введённым количеством: программы {a}, вся оценка {b}.",
  "The tickets have changed since:": "С тех пор изменились чеки:", "After saving:": "После сохранения:", "Paid minus the estimate": "Выплачено минус оценка",
  "Nothing has changed.": "Ничего не изменилось.",
  "Not in this month's target split, so counts and Paid cannot be typed. Add them on Inputs first.": "Нет в распределении плана за этот месяц, поэтому количество и выплату ввести нельзя. Сначала добавьте сотрудника на экране «Вводные».",
  "That person is not in this month's target split. Add them on the Inputs screen first.": "Этого сотрудника нет в распределении плана за этот месяц. Сначала добавьте его на экране «Вводные».",
  "A count is a whole number up to 9999.": "Количество: целое число до 9999.",
  "Sellers": "Продавцы", "No seller on the ticket": "Продавец в чеке не указан",
  "Some tickets carry no seller: their sales are in the total and in nobody's commission. They can be corrected on the Month screen.":
    "В некоторых чеках не указан продавец: их сумма входит в итог, но комиссию с неё никто не получает. Исправить это можно на экране «Месяц».",
  "The total difference shows once everyone in the target split is paid.": "Общая разница появится, когда выплаты внесены всем, кто есть в распределении плана.",
  "{names} is not in this month's target split: {v} of programmes is in the total and cannot be marked as paid here.": "{names}: нет в распределении плана за этот месяц. Сумма программ {v} входит в итог, но отметить её как выплаченную здесь нельзя.",
  "{names} are not in this month's target split: {v} of programmes is in the total and cannot be marked as paid here.": "{names}: нет в распределении плана за этот месяц. Сумма программ {v} входит в итог, но отметить её как выплаченную здесь нельзя.",
  "before the cap {v}": "до ограничения {v}",
  "Nobody has a sale or a target this month yet.": "В этом месяце пока ни у кого нет продаж и плана.",
  "Big ticket bonus": "Бонус за чек", "Receipt": "Чек", "Receipt {no}, {date}": "Чек {no}, {date}", "Receipt amount: {v}": "Сумма чека: {v}",
  "{rate} of the whole receipt for every receipt above {usd} ({uzs}). On top of commission and outside the programme cap.": "{rate} от всей суммы чека за каждый чек свыше {usd} ({uzs}). Сверх комиссии и вне лимита программ.",
  "No receipt above {usd} this month.": "В этом месяце нет чеков свыше {usd}.",
  "{names} is not in this month's target split: {v} of programmes and big ticket bonus is in the total and cannot be marked as paid here.": "{names}: нет в распределении плана за этот месяц. Сумма программ и бонуса за чек {v} входит в итог, но отметить её как выплаченную здесь нельзя.",
  "{names} are not in this month's target split: {v} of programmes and big ticket bonus is in the total and cannot be marked as paid here.": "{names}: нет в распределении плана за этот месяц. Сумма программ и бонуса за чек {v} входит в итог, но отметить её как выплаченную здесь нельзя.",
});

/* ---------------------------------------------------- the big ticket bonus
   A share of the whole receipt for a receipt above a threshold, where the month's scheme has the rule. The database works it out
   (sellers[].big_ticket); here it is only shown, on this screen, on My performance and on Inputs. A rule the database cannot read
   counts as none there (perf_incentive), so here too. */
const bigRule = (rules) => { const b = rules && rules.big_ticket, ok = (v) => typeof v === "number" && v > 0; return b && ok(b.over_usd) && ok(b.rate) && b.rate <= 1 ? b : null; };
const bigSum = (s) => num(s.big_ticket && s.big_ticket.amount) || 0;
const bigTitle = () => el("h3", { class: "in-sub", text: tr("Big ticket bonus") });
// a receipt's day stands whole: it goes over to the next line as one
const bigReceipt = (t) => tr("Receipt {no}, {date}", { no: t.ticket_no, date: fmtDate(t.sold_at).replace(/ /g, NBSP) });
// The rule in words, and the line for nobody's receipt above it. The threshold is a dollar figure at the internal rate, on either view.
const bigWords = (b) => el("p", { class: "note" }, figures(tr("{rate} of the whole receipt for every receipt above {usd} ({uzs}). On top of commission and outside the programme cap.",
  { rate: fmtNum(b.rate * 100, 4).replace(/[.,]?0+$/, "") + "%", usd: fmtUSD(b.over_usd * USD_RATE), uzs: soms(b.over_usd * USD_RATE) })));
const bigNone = (b) => el("p", { class: "big-none" }, figures(tr("No receipt above {usd} this month.", { usd: fmtUSD(b.over_usd * USD_RATE) })));

/* ---------------------------------------------------- months inside a line
   Russian writes a month with a small letter inside a sentence ("за октябрь 2031") and bends it after "с" ("с октября 2031"). */
const incMonth = (m) => (LANG === "ru" ? monthName(m).toLowerCase() : monthName(m));
const incMonthFrom = (m) => (LANG === "ru" ? monthName(m).toLowerCase().replace(/^\S+/, (w) => (w.endsWith("т") ? w + "а" : w.slice(0, -1) + "я")) : monthName(m));

/* ------------------------------------------------------- a box for a figure
   figureBox(attrs, value, put, left): a figure stands at the right with its thousands apart, on file and while it is typed; the
   cursor stays behind the digit it was behind. Anything but digits and spaces stays as typed until the box is left; then
   the box shows the figure as it will be read (readAmount), and what cannot be read stays to be corrected.
   put(text): what is typed; left(): the box was left. Used for the inputs and for "Paid". */
function figureBox(attrs, value, put, left) {
  let was = value;
  const n = el("input", Object.assign({ type: "text", inputmode: "numeric", autocomplete: "off", value }, attrs, { class: "figure" + (attrs.class ? " " + attrs.class : "") }));
  n.addEventListener("input", (e) => {
    if (!e.isComposing) figureSpaces(n, was, e.inputType);
    was = n.value;
    put(n.value);
  });
  n.addEventListener("blur", () => {
    const r = readAmount(n.value), t = r.value === null ? n.value : boxUZS(r.value);
    if (t !== n.value) { n.value = was = t; put(t); }
    if (left) left();
  });
  return n;
}
function figureSpaces(n, was, how) {
  const text = n.value, bare = (t) => t.replace(/\s/g, "");
  if (!/^[\d\s]*$/.test(text)) return;
  let d = bare(text), at = bare(text.slice(0, n.selectionStart)).length;
  // only a space was deleted: the digit beyond it goes, or the key would do nothing
  if (text.length < was.length && d === bare(was)) {
    if (how === "deleteContentBackward" && at) { d = d.slice(0, at - 1) + d.slice(at); at--; }
    if (how === "deleteContentForward") d = d.slice(0, at) + d.slice(at + 1);
  }
  const out = d.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  if (out === text) return;
  n.value = out;
  if (document.activeElement !== n) return;        // Safari would bring the focus along with the cursor
  let k = 0;
  for (let left = at; left > 0; k++) if (out[k] !== " ") left--;
  n.setSelectionRange(k, k);
}

/* -------------------------------------------- counts and "Paid", per person
   S.pay holds what is typed for the month on screen: { month, rows: { seller: { counts: { key: text }, paid: text, busy, err, both, kept } } }.
   A count left empty means "use the tickets". both: what somebody else has typed too, another way (a programme's key, "paid").
   kept: what only somebody else has typed (keptMark; held: the programme or the sum as it was), "eligible" from the inputs, and
   "auto:" with a programme's key where the tickets make another count by now. */
function payOf(s) {
  const counts = {};
  s.programmes.forEach((p) => { counts[p.key] = p.overridden ? String(p.count) : ""; });
  return { counts, paid: boxUZS(s.paid), busy: false, err: null, both: new Set(), kept: new Map() };
}
function payRow(s) {
  if (!S.pay || S.pay.month !== S.month) S.pay = { month: S.month, rows: {} };
  if (!S.pay.rows[s.seller]) S.pay.rows[s.seller] = payOf(s);
  return S.pay.rows[s.seller];
}
// New figures for the month: a box with nothing typed in it follows the file, what is typed stays.
function payKeep(was, now) {
  if (!S.pay || !was.incentive || was.month !== now.month) return;
  const bare = (t) => String(t).replace(/\s/g, ""), same = (a, b) => bare(a) === bare(b);
  for (const s of was.incentive.sellers) {
    const r = S.pay.rows[s.seller], old = payOf(s), on = now.incentive && now.incentive.sellers.find((x) => x.seller === s.seller), to = on && payOf(on);
    if (!r) continue;
    if (!r.busy && !r.err && payKey(r) === payKey(old)) { delete S.pay.rows[s.seller]; continue; }
    if (!to) continue;
    // → what the box holds from now on; typed by both, another way each, it is remembered for the question of Save
    const box = (k, mine, before, there, held) => { keptMark(r.kept, k, bare(mine), bare(before), bare(there), held); if (same(mine, before) || same(mine, there)) { r.both.delete(k); return there; } if (!same(before, there)) r.both.add(k); return mine; };
    r.paid = box("paid", r.paid, old.paid, to.paid, s.paid);
    for (const k of Object.keys(to.counts)) if (k in r.counts) to.counts[k] = box(k, r.counts[k], old.counts[k], to.counts[k], s.programmes.find((p) => p.key === k));
    r.counts = to.counts;
    const stood = (k, a, b) => keptMark(r.kept, k, a, a, b, a);
    stood("eligible", s.eligible !== false, on.eligible !== false);
    on.programmes.forEach((p) => { const o = s.programmes.find((x) => x.key === p.key); if (o) stood("auto:" + p.key, o.auto, p.auto); });
  }
}
const payKey = (r) => JSON.stringify([Object.keys(r.counts).sort().map((k) => [k, String(r.counts[k]).trim()]), String(r.paid).replace(/\s/g, "")]);
// Something typed on this screen is not saved yet (the unsaved-typing guard asks before every way out).
const payDirty = () => payTyped().length > 0;
// The rows typed in and not on their way: [seller, row]
function payTyped() {
  if (!S.pay || !S.canEdit || !S.doc || !S.doc.incentive || S.pay.month !== S.month || S.screen !== "incentive") return [];
  return S.doc.incentive.sellers.map((s) => [s.seller, S.pay.rows[s.seller], s]).filter(([, r, s]) => r && !r.saving && payKey(r) !== payKey(payOf(s)));
}
// A count in words, typed (v) or from the tickets (null), and whose it is.
const countWords = (v, auto) => (v === null ? tr("{n} (from tickets)", { n: fmtNum(auto) }) : tr("{n} (typed in)", { n: fmtNum(v) }));
const countLabel = (p) => tr("Counted: {p}", { p: (LANG === "ru" && p.label_ru) || p.label || p.key });
const countTyped = (p) => (p.overridden ? Number(p.count) : null);
const badCount = (raw) => raw !== "" && !/^\d{1,4}$/.test(raw);
/* What the counts in the boxes of r make of the estimate of s, as the service works it out (perf_incentive): each programme up to its
   limit, together up to the person's cap, nothing for who is not eligible, the commission, and the big ticket bonus as sent. null while a count cannot be read. */
function payEstimate(inc, s, r) {
  const cap = num(inc.scheme.rules.person_cap), most = (n, max) => (num(max) === null ? n : Math.min(n, num(max)));
  let sum = 0;
  for (const p of s.programmes) {
    const raw = String(r.counts[p.key]).trim();
    if (badCount(raw)) return null;
    if (s.eligible !== false) sum += most(raw === "" ? num(p.auto) : Number(raw), p.max) * num(p.pays);
  }
  return { programmes: most(sum, cap), total: num(s.commission) + most(sum, cap) + bigSum(s) };
}
// What a payout changes on the figures of s: rows for the question, the part to send, and the boxes that cannot be read.
function payChanges(s, r) {
  const bad = [], counts = {}, changes = [], part = {};
  for (const p of s.programmes) {
    const raw = String(r.counts[p.key]).trim(), now = raw === "" ? null : Number(raw), was = countTyped(p);
    if (badCount(raw)) { bad.push('.inc-count[data-key="' + p.key + '"]'); continue; }
    if (now !== null) counts[p.key] = now;
    if (was !== now) changes.push({ key: p.key, label: countLabel(p), was: countWords(was, p.auto), becomes: countWords(now, p.auto) });
  }
  const paid = readAmount(r.paid), unread = bad.length;
  if (paid.invalid) bad.push(".inc-paid");
  // only the part that has changed is sent, the counts or "Paid": the service leaves the other as it is on file
  if (changes.length) part.programme_counts = counts;
  // the amounts carry their unit (soms): the question is read on its own, away from the labelled box
  if (!paid.invalid && num(s.paid) !== paid.value) { part.paid_uzs = paid.value; changes.push({ key: "paid", label: tr("Paid"), was: soms(num(s.paid)), becomes: soms(paid.value) }); }
  return { bad, uncounted: unread > 0 && !paid.invalid, changes, part };
}
// For the question, there and now: what only somebody else has typed and this save keeps, and the counts the tickets have changed.
function payKept(s, r) {
  return [...r.kept].filter(([k]) => !k.startsWith("auto:")).map(([k, { held }]) => {
    if (k === "paid") return { label: tr("Paid"), was: soms(held), becomes: soms(s.paid) };
    if (k === "eligible") return { label: tr("Eligible for programmes: {name}", { name: s.seller }), was: tr(held ? "yes" : "no"), becomes: tr(held ? "no" : "yes") };
    const p = s.programmes.find((x) => x.key === k);
    return p && held ? { label: countLabel(p), was: countWords(countTyped(held), held.auto), becomes: countWords(countTyped(p), p.auto) } : null;
  }).filter(Boolean);
}
function payTickets(s, r) {
  const rows = s.programmes.filter((p) => r.kept.has("auto:" + p.key) && !r.kept.has(p.key) && s.eligible !== false && !p.overridden && String(r.counts[p.key]).trim() === "")
    .map((p) => ({ label: countLabel(p), was: fmtNum(r.kept.get("auto:" + p.key).held), becomes: fmtNum(p.auto) }));
  return rows.length ? el("div", { class: "since kept" }, sinceLine(tr("The tickets have changed since:")), kitChanges(rows)) : null;
}
// What comes out of the save: the estimate, as it stood on the screen (was: the person's figures then) and with the counts typed, the
// commission and the big ticket bonus in it when they are others by now, and what is paid over or under it.
function payAfter(inc, s, r, was) {
  const total = payEstimate(inc, s, r).total, paid = readAmount(r.paid).value, over = paid - total;
  const moved = [["Commission", num(was.commission), num(s.commission)], ["Big ticket bonus", bigSum(was), bigSum(s)]].filter(([, a, b]) => a !== b);
  return el("div", { class: "inc-after" }, el("p", { class: "kit-calm", text: tr("After saving:") }), kitChanges(moved.map(([label, a, b]) => ({ label: tr(label), was: soms(a), becomes: soms(b) }))
    .concat({ label: tr("Incentive estimate"), was: num(was.total) === total ? "" : soms(was.total), becomes: soms(total) })
    .concat(paid === null ? [] : [{ label: tr("Paid minus the estimate"), becomes: (over > 0 ? "+" : over < 0 ? "−" : "") + soms(Math.abs(over)) }])));
}
async function savePayout(seller) {
  const find = (d) => (d && d.incentive ? d.incentive.sellers.find((x) => x.seller === seller) : null), s = find(S.doc), r = s && S.pay ? S.pay.rows[seller] : null;
  if (!s || !r || r.busy || S.locked || !S.canEdit) return;
  const home = '.inc-person[data-seller="' + CSS.escape(seller) + '"] ', first = payChanges(s, r), month = S.month;
  if (first.bad.length) {
    const boxes = first.bad.map((q) => document.querySelector(home + q)).filter(Boolean);
    setWhy(r, first.uncounted ? "A count is a whole number up to 9999." : "Check the figures marked.", boxes);
    if (boxes.length) boxes[0].focus();
    return;
  }
  if (!first.changes.length) { setWhy(r); renderAll(); toast(tr("Nothing has changed.")); return; }
  const mine = () => S.canEdit && S.month === month && !!S.pay && S.pay.rows[seller] === r;
  let part = {};
  const stands = (d) => { const x = find(d), counts = part.programme_counts;
    return !!x && (!("paid_uzs" in part) || num(x.paid) === part.paid_uzs) && (!counts || x.programmes.every((p) => (p.key in counts ? p.overridden && num(p.count) === counts[p.key] : !p.overridden))); };
  saveRun(r, { action: "save_payout", month, look: monthLook(month, stands), meet: async (d) => {
    // The counts go together, so the month is read before the question: a count somebody else has typed for another programme
    // meanwhile stays (payKeep), and one typed by both is named.
    if (!mine()) return false;
    const on = find(d);
    if (!on || on.in_split === false) {            // the new figures have no form for the person: the old ones stay, with what is typed
      markOld("monthDoc"); r.err = "That person is not in this month's target split. Add them on the Inputs screen first.";
      renderAll(); focusWhy(document.querySelector(home + ".inc-err"));
      return false;
    }
    takeDoc(month, d);
    const now = payChanges(on, r);
    if (!now.changes.length) delete S.pay.rows[seller];
    drawAt(home + ".inc-save");
    if (!now.changes.length) { toast(tr("This is already on file. Nothing was sent.")); return null; }
    part = now.part;
    // money: the kit's confirm lists what changes before anything is sent
    const theirs = now.changes.filter((c) => r.both.has(c.key)), rest = now.changes.filter((c) => !theirs.includes(c)), since = sinceBox(theirs);
    const yes = await kitConfirm({ title: tr("Save the payout for {name}?", { name: seller }), body: [since, rest.length ? ownLine(since, theirs) : null, rest.length ? el("div", { class: "in-changes" }, kitChanges(rest)) : null, payAfter(d.incentive, on, r, s), keptBox(payKept(on, r), null, since), payTickets(on, r)],
      ok: tr("Save"), lang: LANG });
    return yes && mine() ? Object.assign({ month, seller }, part) : false;
  },
    took: (d) => {
      if (S.pay && S.pay.rows[seller] === r) delete S.pay.rows[seller];      // built again from the answer; what is typed for the others stays
      takeDoc(month, d);
      drawAt(home + ".inc-save");
      toast(tr("Saved."));
    }, failed: (e) => { refused(e); if (e.status !== 403) focusWhy(document.querySelector(home + ".inc-err")); } });
}

// The store's sales that are in no seller's row: tickets with no seller on them.
const incNobody = (inc) => Math.round(num(inc.store.net) - inc.sellers.reduce((a, s) => a + num(s.net), 0));
// Who is owed something and can be paid has been paid. "Paid" is typed for people of the month's split only: somebody outside it
// may have earned something on the programmes, but nobody waits for that; it stays in the total and in the difference, and a line says so.
const incAllPaid = (inc) => num(inc.total.paid) !== null && inc.sellers.every((s) => s.in_split === false || num(s.paid) !== null || !num(s.total));

// One line per seller, the sales with no seller, the total.
function incSellers(inc) {
  const cap = num(inc.scheme.rules.person_cap), none = incNobody(inc), paid = incAllPaid(inc), out = inc.sellers.filter((s) => s.in_split === false && num(s.total));
  // the big ticket bonus has its column, between Programmes and Total, only where the scheme has the rule
  const big = !!bigRule(inc.scheme.rules), cols = ["Seller", "Sales", "Plan", "Attainment", "Rate", "Commission", "Programmes"].concat(big ? "Big ticket bonus" : [], "Total", "Paid", "Difference"), part = (v) => (big ? [v] : []);
  const rest = (cells) => cells.concat(Array(cols.length - cells.length).fill(""));
  const line = (words) => el("p", { class: "note" }, figures(words));
  const notes = [
    line([num(inc.total.pct_of_sales) === null ? "" : tr("Cost of the scheme: {p} of retail sales.", { p: fmtPct(inc.total.pct_of_sales, 2) }),
      cap === null ? "" : tr("Programmes are capped at {v} per person.", { v: fmtMoney(cap) }),
      num(inc.total.paid) === null || paid ? "" : tr("The total difference shows once everyone in the target split is paid.")].filter(Boolean).join(" ")),
    out.length ? line(tr(out.some(bigSum) ? (out.length > 1 ? "{names} are not in this month's target split: {v} of programmes and big ticket bonus is in the total and cannot be marked as paid here."
      : "{names} is not in this month's target split: {v} of programmes and big ticket bonus is in the total and cannot be marked as paid here.")
      : out.length > 1 ? "{names} are not in this month's target split: {v} of programmes is in the total and cannot be marked as paid here."
      : "{names} is not in this month's target split: {v} of programmes is in the total and cannot be marked as paid here.", { names: out.map((s) => s.seller).join(", "), v: fmtMoney(out.reduce((a, s) => a + num(s.total), 0)) })) : null,
    roundedNote(inc.sellers.map((s) => [[s.commission, s.programmes_total, ...part(bigSum(s))], s.total]).concat([[[inc.total.commission, inc.total.programmes, ...part(inc.total.big_ticket)], inc.total.total], [inc.sellers.map((s) => s.net).concat(none ? [none] : []), inc.store.net]],
      ["commission", "programmes_total", "total"].map((k) => [inc.sellers.map((s) => s[k]), inc.total[k === "programmes_total" ? "programmes" : k]]), part([inc.sellers.map(bigSum), inc.total.big_ticket]), inc.sellers.map((s) => [[s.total, num(s.paid) === null ? null : s.paid - s.total], s.paid]))),
    none ? line(tr("Some tickets carry no seller: their sales are in the total and in nobody's commission. They can be corrected on the Month screen.")) : null];
  if (!inc.sellers.length && !none) return frame(tr("Sellers"), null, el("p", { class: "note", id: "inc-empty", text: tr("Nobody has a sale or a target this month yet.") }), "inc-all");
  const t = kitTable({ cls: "inc-sellers", id: "inc-sellers", caption: tr("Sellers"), fold: big ? 1173 : 1080, more: big ? INC_FOLD_BIG : INC_FOLD, paper: true,
    cols: cols.map((h, i) => ({ label: tr(h), r: i > 0 })),
    rows: inc.sellers.map((s) => ({ attrs: { "data-seller": s.seller }, cells: [s.seller, fmtAmt(s.net), num(s.plan) === null ? { text: tr("no plan"), cls: "words" } : fmtAmt(s.plan), fmtReached(s.net, s.plan, s.attainment),
      s.commission_applies ? fmtPct(s.rate, 2) : { text: tr("no commission"), cls: "words" }, fmtAmt(s.commission), fmtAmt(s.programmes_total), ...part(fmtAmt(bigSum(s))), fmtAmt(s.total), fmtAmt(s.paid), num(s.paid) === null ? "—" : signed(num(s.paid) - num(s.total))] }))
      .concat(none ? [{ attrs: { id: "inc-nobody" }, cells: rest([tr("No seller on the ticket"), fmtAmt(none)]) }] : []),
    foot: { attrs: { id: "inc-total" }, cells: [tr("All sellers"), fmtAmt(inc.store.net), "", "", "", fmtAmt(inc.total.commission), fmtAmt(inc.total.programmes), ...part(fmtAmt(inc.total.big_ticket)), fmtAmt(inc.total.total), fmtAmt(inc.total.paid),
      paid ? signed(num(inc.total.paid) - num(inc.total.total)) : "—"] } });
  if (big) t.classList.add("eleven");
  return frame(tr("Sellers"), null, [t, notes], "inc-all");
}
// Folded on an iPad: nine figures, ten with the big ticket bonus, in two lines of five, and the totals stand under their own columns. On a phone two
// figures side by side, on the narrowest too.
const incTwo = (cls, level) => "@container kit-frame (max-width: 440px) { .tbl." + cls + " tr { grid-template-columns: repeat(2, minmax(0, 1fr));" + (level ? " align-items: end;" : "") + " } }";
const INC_FOLD = "@container kit-frame (min-width: 696px) {\n.tbl.inc-sellers tr { grid-template-columns: repeat(5, minmax(0, 1fr)); }\n.tbl.inc-sellers tr:not(#inc-nobody) td:empty { display: flex; visibility: hidden; }\n}\n" + incTwo("inc-sellers");
// Eleven columns need more room, so they fold earlier: up there the narrower cells of the open table (incentive.css) are taken back. The name
// of the bonus takes two lines on an iPad: the figures of a line stand level all the same.
const INC_FOLD_BIG = INC_FOLD + "\n.tbl.inc-sellers tr { align-items: end; }\n.tbl.inc-sellers tr > :is(:first-child, :last-child) { padding-left: 0; padding-right: 0; }\n.tbl.inc-sellers td { font-size: 15px; }";
// One person's big ticket bonus: the rule, a line per receipt, their sum from two on.
function incBig(s, rule) {
  const list = s.big_ticket.tickets;
  return el("div", { class: "inc-big" }, bigTitle(), bigWords(rule), list.length ? kitTable({ cls: "inc-bigs", caption: s.seller + " · " + tr("Big ticket bonus"), fold: 400, more: incTwo("inc-bigs"),
    cols: ["Receipt", "Sales", "Big ticket bonus"].map((h, i) => ({ label: tr(h), r: i > 0 })), rows: list.map((t) => [bigReceipt(t), fmtAmt(t.net), fmtAmt(t.amount)]),
    foot: list.length > 1 ? [tr("Total"), "", fmtAmt(bigSum(s))] : null }) : bigNone(rule), roundedNote([[list.map((t) => t.amount), bigSum(s)]]));
}
// One person: the programmes with what is counted, the big ticket bonus, and "Paid". Counts and "Paid" are typed for a person in the month's split;
// a person not eligible has nothing to count, but a count typed earlier keeps its box so it can be emptied (the split
// refuses to drop a person with typed counts).
function incPerson(s) {
  const inSplit = s.in_split !== false, eligible = s.eligible !== false, edit = S.canEdit && inSplit, r = edit ? payRow(s) : null, ru = LANG === "ru";
  // who is not eligible is told so by the notice: no rule and no receipts
  const rule = eligible && s.big_ticket ? bigRule(S.doc.incentive.scheme.rules) : null;
  if (!s.programmes.length && !edit && !(rule && s.big_ticket.tickets.length)) return null;
  const off = r && r.busy ? true : null, kids = [];
  // the amounts are the service's, from what is on file: beside a count typed since, a line says so, with what the typed ones make
  const typed = edit ? el("p", { class: "note inc-typed", "aria-live": "polite" }) : null, tell = () => {
    const on = payOf(s).counts, est = payEstimate(S.doc.incentive, s, r);
    typed.hidden = Object.keys(on).every((k) => String(r.counts[k]).trim() === on[k]);
    typed.replaceChildren(...(typed.hidden ? [] : figures([tr("The amounts above are as last saved."), est && tr("With the counts typed: programmes {a}, whole estimate {b}.", { a: fmtMoney(est.programmes), b: fmtMoney(est.total) })].filter(Boolean).join(" ")).filter(Boolean)));
  };
  if (!eligible) kids.push(el("p", { class: "notice inc-note inc-not-eligible", text: tr("Not eligible for programmes this month") }));
  if (s.programmes.length) {
    const counted = (p, name) => (edit && (eligible || p.overridden)
      ? boxFor(el("input", { type: "text", inputmode: "numeric", class: "inc-count", "data-key": p.key, maxlength: "4", autocomplete: "off", "aria-label": tr("Counted for {p}", { p: name }), placeholder: fmtNum(p.auto),
        value: r.counts[p.key], disabled: off, oninput: (e) => { r.counts[p.key] = e.target.value; tell(); } }), r, p.key)
      : el("span", {}, fmtNum(p.count), p.overridden ? el("span", { class: "small", text: " (" + tr("typed in") + ")" }) : null));
    const t = kitTable({ cls: "inc-prog", caption: s.seller + " · " + tr("Programmes"), fold: 540, more: ".tbl.inc-prog tfoot td { grid-column: 1 / -1; }\n.tbl.inc-prog .inc-count { margin-top: 4px; }\n" + incTwo("inc-prog"),
      cols: ["Programme", "From tickets", "Counted", "Cap", "Pays", "Amount"].map((h, i) => ({ label: tr(h), r: i > 0 })),
      rows: s.programmes.map((p) => { const name = (ru && p.label_ru) || p.label || p.key; return { attrs: { "data-key": p.key }, cells: [name, fmtNum(p.auto), counted(p, name), fmtNum(p.max), fmtAmt(p.pays), fmtAmt(p.amount)] }; }),
      foot: [tr("Total"), "", "", "", "", [el("span", { text: fmtAmt(s.programmes_total) }), num(s.programmes_before_cap) > num(s.programmes_total) ? el("span", { class: "small inc-before", text: " " + tr("before the cap {v}", { v: fmtAmt(s.programmes_before_cap) }) }) : null]] });
    // the total has the whole line: "before the cap" must not widen the column of amounts
    const last = t.tFoot.rows[0]; while (last.cells.length > 2) last.cells[1].remove(); last.cells[1].colSpan = 5;
    t.setAttribute("data-seller", s.seller);
    if (!eligible) t.classList.add("inc-off");
    kids.push(t, roundedNote([[s.programmes.map((p) => p.amount), num(s.programmes_before_cap) > num(s.programmes_total) ? s.programmes_before_cap : s.programmes_total]]), typed);
    if (typed) tell();
  }
  if (rule) kids.push(incBig(s, rule));
  if (edit) {
    const id = "inc-paid-" + (s.person_id || encodeURIComponent(s.seller));      // the person's, not the place in the list: new figures may change the order
    kids.push(el("form", { class: "inc-pay", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); savePayout(s.seller); } },
      el("label", { class: "field", for: id }, el("span", { class: "lbl", text: tr("Paid, so'm") }), boxFor(figureBox({ id, class: "inc-paid", disabled: off }, r.paid, (v) => { r.paid = v; }), r, "paid")),
      el("button", { type: "submit", class: "btn primary inc-save", disabled: off, "aria-label": tr("Save the payout") + ": " + s.seller, text: tr(r.reading ? "Checking…" : off ? "Saving…" : "Save the payout") })),
    el("p", { class: "form-err inc-err", role: "alert", tabindex: "-1", hidden: r.err ? null : true, text: said(r.err) }));
  } else if (S.canEdit) kids.push(el("p", { class: "note inc-outside", text: tr("Not in this month's target split, so counts and Paid cannot be typed. Add them on Inputs first.") }));
  const box = frame(s.seller + (rule && !s.programmes.length ? "" : " · " + tr("Programmes")), null, kids, "inc-person");
  box.setAttribute("data-seller", s.seller);
  return edit ? whyIn(box, r) : box;
}

function renderIncentive(main) {
  const sec = el("section", { class: "screen", id: "screen-incentive" }), st = S.month ? need("monthDoc", S.month) : null;
  main.append(sec);
  sec.append(pageTop({ title: tr("Incentive estimate") + (S.month ? " · " + incMonth(S.month) : ""), meta: S.month ? [periodWords(S.month), unitWords()] : null, tools: [monthPicker(), freshBox(st)] }), ...[freshErr(st)].filter(Boolean));
  if (monthPending(sec)) return;
  const inc = S.doc.incentive;
  if (!inc) { sec.append(emptyBox(tr("No incentive scheme is on file for this month."), null, null, "inc-none")); return; }
  sec.append(el("p", { class: "note inc-scheme", id: "inc-scheme", text: tr("Scheme") + ": " + inc.scheme.name + ", " + tr("in force from {m}", { m: incMonthFrom(inc.scheme.valid_from) }) + ". "
    + tr("An estimate from the tickets. Check each programme count before paying.") }));
  const store = headCards([headCard("inc-net", "Store", fmtMoney(inc.store.net)), headCard("inc-plan", "Plan", planOf(inc.store.plan) === null ? "—" : fmtMoney(inc.store.plan)),
    headCard("inc-att", "Attainment", fmtReached(inc.store.net, inc.store.plan, inc.store.attainment)), headCard("inc-guard", "Guardrail factor", "×" + fmtNum(inc.store.guardrail, 2))]);
  store.id = "inc-store"; store.classList.add("inc-heads");
  sec.append(store, incSellers(inc));
  if (S.canEdit && inc.sellers.some((s) => s.in_split !== false && s.eligible !== false && s.programmes.length)) sec.append(el("p", { class: "note", id: "inc-how", text: tr("Leave a count empty to use the tickets.") }));
  const people = inc.sellers.map(incPerson).filter(Boolean);
  if (people.length) sec.append(el("div", { class: "inc-people" }, people));
}
