/* Delardi Performance — address.js
   #/month/2031-10  #/year/2031  #/brands/2031-10 (or /2031)  #/incentive/2031-10  #/inputs/2031-11  #/managers/2031-10
   #/my  #/my/2031-09  #/rules
   The address says the screen and the period on it. An address without a period (a tab, an old link) opens the period in use
   and is completed on the spot; choosing another period is a step of its own, so Back returns to the one before.
   #/rules ("Whose sale it is") has no tab: it is reached from the foot of Inputs, and Inputs stays the tab in use.
   A person sees only the screens their rights open (S.tabs): with "My performance" alone there is one screen, and every
   other address falls back to it. The service refuses the rest whatever the page does. */
Object.assign(RU, {
  "{m} has not begun yet. This is {n}.": "{m} ещё не начался. Показан {n}.",
  "There are no sales on file for {m}. This is {n}.": "За {m} продаж в базе нет. Показан {n}.",
});
const ROUTES = {
  my: (main) => renderMy(main),                    // my.js
  month: (main) => renderMonth(main),              // month.js
  incentive: (main) => renderIncentive(main),      // incentive.js
  inputs: (main) => renderInputs(main),            // inputs.js
  year: (main) => renderYear(main),                // year.js
  brands: (main) => renderBrands(main),            // brands.js
  managers: (main) => renderManagers(main),        // managers.js
  rules: (main) => renderRules(main),              // rules.js
};
const routeOpen = (name) => (name === "my" ? S.tabs.my : name === "managers" ? S.tabs.managers : S.tabs.view);
function route() {
  const m = /^#\/([a-z]+)(?:\/(\d{4}(?:-(?:0[1-9]|1[0-2]))?)(?![\d-]))?/.exec(location.hash || "");
  if (m && ROUTES[m[1]] && routeOpen(m[1])) return { name: m[1], period: m[2] || null };
  return { name: S.tabs.view ? "month" : "my", period: null };
}
// The address of what is on the screen.
function addressNow() {
  const p = S.screen === "month" || S.screen === "incentive" ? S.month : S.screen === "year" ? S.year : S.screen === "brands" ? (S.brandMode === "year" ? S.year : S.month)
    : S.screen === "inputs" ? S.inMonth : S.screen === "managers" ? mgrState().month : S.screen === "my" ? myState().month : null;
  return "#/" + S.screen + (p ? "/" + p : "");
}
// step: another period was chosen, so Back comes back here; otherwise the address is only put right.
function addressPut(step) {
  const a = addressNow();
  if (a === location.hash) return;
  try { if (step) history.pushState(null, "", a); else history.replaceState(history.state, "", a); } catch (e) { /* the address stays as it is */ }
}
const monthIn = (m, first, last) => !!m && m.length === 7 && m >= first && m <= last;
/* An address can ask for a month or a year that is not in the list (an old link, a period to come): the one in use stays, and a
   line says so (elsewhere) until another is chosen or the screen is left. */
let askedFor = null;
const askFor = () => { const m = /^#\/(month|year)\/(\d{4}(?:-(?:0\d|1[0-2]))?)$/.exec(location.hash); askedFor = m && (m[1] === "year") === (m[2].length === 4) ? { screen: m[1], period: m[2], here: null } : null; };
askFor();
window.addEventListener("popstate", askFor);         // comes before the hashchange that arrive() answers by putting the address right
function elsewhere(id) {
  const year = S.screen === "year", here = String(year ? S.year : S.month), a = askedFor, first = year ? String(firstYear()) : S.span.first, last = year ? String(lastYear()) : lastMonth();
  if (a && (a.screen !== S.screen || (a.period >= first && a.period <= last) || (a.here && a.here !== here))) askedFor = null;
  if (!askedFor) return null;
  a.here = here;
  const ahead = a.period > first, low = (p) => (LANG === "ru" ? monthName(p).toLowerCase() : monthName(p)), name = (p) => (year ? (LANG === "ru" ? p + " год" : p) : low(p));
  return el("p", { class: "notice", role: "status", id, text: tr(ahead ? "{m} has not begun yet. This is {n}." : "There are no sales on file for {m}. This is {n}.", { m: ahead && !year ? monthName(a.period) : name(a.period), n: name(here) }) });
}
// The period an address names becomes the screen's own, when there is one to open.
function takePeriod(name, p) {
  if (name === "my") { myState().month = monthIn(p, S.span ? S.span.first : "2000-01", thisMonth()) ? p : null; return; }
  if (name === "managers") { const st = mgrState(), r = mgrRange(); if (monthIn(p, r.first, r.last) && p !== st.month) { st.month = p; st.doc = null; } return; }
  if (!S.span || !p) return;
  if (name === "inputs") { if (monthIn(p, S.span.first, inputsLast())) inChoose(p); return; }
  if ((name === "year" || name === "brands") && p.length === 4 && Number(p) >= firstYear() && Number(p) <= lastYear()) { S.year = Number(p); sstore(YEAR_KEY, p); if (name === "brands") brandModePut("year"); }
  if (name !== "year" && name !== "rules" && monthIn(p, S.span.first, lastMonth())) { S.month = p; sstore(MONTH_KEY, p); if (name === "brands") brandModePut("month"); }
}
// The address says where to go: at the start, after a tab, a link, Back and Forward.
function arrive() {
  const r = route();
  if (tkSheet) tkSheet.drop();                     // Back under the open Correct ticket box: it belongs to the month that goes
  S.screen = r.name;
  S.form = null; S.pay = null; S.ruleForm = null; if (S.mgr) S.mgr.form = null;
  takePeriod(r.name, r.period);
  if (S.month && !S.monthDoc) need("monthDoc", S.month);      // at the start: asked for whatever the screen, Inputs and Incentive start from it
  if (r.name === "inputs") inDecide();
  if (r.name === "my") myOpen(); else if (r.name === "managers") mgrOpen(); else freshen(r.name);
  addressPut();
  renderAll();
}
window.addEventListener("hashchange", () => {
  if (S.locked || !S.ready) return;
  if (!typingDirty() && !saveNow) { arrive(); return; }
  // an address typed by hand, or Back while a save runs: the form's own address goes back at once, and the way out is
  // taken again once it may be
  const to = location.hash;
  try { history.pushState(null, "", addressNow()); } catch (e) { /* the address stays as it is */ }
  leaveThen(() => { if (location.hash === to) arrive(); else location.hash = to; });
});

/* ------------------------------------------------- the period on the screen
   With something typed, or a save on its way, the list shows the month on screen until the way is free. */
function periodGo(go) {
  if (typingDirty() || saveNow) { leaveThen(go); return true; }
  return false;
}
function setMonth(m) {
  if (S.locked || !S.span || m === S.month || !monthIn(m, S.span.first, lastMonth())) return;
  if (periodGo(() => setMonth(m))) return;
  S.month = m; S.pay = null; sstore(MONTH_KEY, m);
  addressPut(true);
  renderAll();
}
function setYear(y) {
  if (S.locked || !S.span || y === S.year || y < firstYear() || y > lastYear()) return;
  S.year = y; sstore(YEAR_KEY, String(y));
  addressPut(true);
  renderAll();
}
function setInMonth(m) {
  if (S.locked || !S.span || m === S.inMonth || !monthIn(m, S.span.first, inputsLast())) return;
  if (periodGo(() => setInMonth(m))) return;
  inChoose(m); S.form = null;
  addressPut(true);
  renderAll();
}
// ‹ the list ›: one for every screen. first and last: where the arrows end.
function periodPicker(id, o) {
  const at = o.list.indexOf(o.value), step = (d) => () => o.set(o.list[at + d]);
  const sel = el("select", { id: id + "-select", "aria-label": tr(o.year ? "Year" : "Month"), onchange: () => { const v = o.year ? Number(sel.value) : sel.value; sel.value = o.value; o.set(v); } },
    o.list.map((v) => el("option", { value: v, selected: v === o.value ? true : null, text: o.text ? o.text(v) : String(v) })));
  return el("div", { class: "month-picker" },
    el("button", { type: "button", class: "btn", id: id + "-prev", "aria-label": tr(o.year ? "Previous year" : "Previous month"), disabled: at < 0 || at >= o.list.length - 1 ? true : null, onclick: step(1), text: "‹" }),
    sel,
    el("button", { type: "button", class: "btn", id: id + "-next", "aria-label": tr(o.year ? "Next year" : "Next month"), disabled: at <= 0 ? true : null, onclick: step(-1), text: "›" }));
}
const monthPicker = () => (S.span && S.month ? periodPicker("month", { value: S.month, list: monthsDown(S.span.first, lastMonth()), set: setMonth, text: (m) => monthName(m) }) : null);
const inMonthPicker = () => (S.span && S.inMonth ? periodPicker("in-month", { value: S.inMonth, list: monthsDown(S.span.first, inputsLast()), set: setInMonth, text: (m) => monthName(m) }) : null);
function yearPicker() {
  if (!S.span) return null;
  const ys = []; for (let y = lastYear(); y >= firstYear(); y--) ys.push(y);
  return periodPicker("year", { year: true, value: S.year, list: ys, set: setYear });
}
