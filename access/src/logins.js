/* Delardi Access — logins.js
   Who signed in to what. For the holder of the login log right. A matrix of people against tools (hatched: no right to the tool; a
   dash: the right, but no sign-in), and the latest sign-ins under it, beside it from 1800 px. In a narrow frame both turn into blocks
   (css/logins.css). Every figure is of the chosen period. */
Object.assign(RU, {
  "From {a} to {b}: the last {n} days.": "С {a} по {b}: последние {n} дней.", "No right": "Нет права",
  "No right to that tool": "Нет права на этот инструмент", "Has the right, no sign-in in the period": "Право есть, входов за период не было",
});
// The first day of the period and the moment it begins (midnight in Tashkent, UTC+5); null when the answer does not say its days.
function loginsFrom(d) {
  const day = Date.parse(d.today + "T00:00:00Z") - (Number(d.days) - 1) * 86400e3;
  return Number.isFinite(day) ? { day: new Date(day).toISOString(), at: day - 5 * 3600e3 } : null;
}
function loginCell(p, t) {
  const c = (p.tools || {})[t] || {}, n = c.logins ? String(c.logins) : "";
  return el("td", { class: "r" + (c.allowed ? "" : " nr"), "data-tool": t, "data-label": loginToolName(t) },
    c.allowed ? n || "—" : [n, el("span", { class: "w", "aria-hidden": "true", text: tr("No right") }), el("span", { class: "sr-only", text: tr("No right") })]);
}
function renderLogins() {
  const st = S.logins, sec = screenBox("logins", tr("Logins"), "logins", el("label", { class: "filter" }, el("span", { class: "lbl", text: tr("Period") }),
    el("select", { id: "l-days", onchange: (e) => { S.logins.days = Number(e.target.value); load("logins"); } }, [7, 30, 90].map((n) => el("option", { value: String(n), selected: n === st.days ? true : null, text: tr("Last {n} days", { n }) })))));
  if (pending(sec, S.doc ? "logins" : "snap", S.doc ? "logins" : "doc")) return sec;
  const d = st.data, tools = d.tools || [], from = loginsFrom(d);
  const people = (d.people || []).filter((p) => p.active || p.logins_n > 0);
  // the service from before gave the latest hundred of all time
  const recent = (d.recent || []).filter((r) => !from || Date.parse(r.at) >= from.at);
  const col = (h, cls) => el("th", { scope: "col", class: cls || null, text: h }), cell = (h, cls, text) => el("td", { class: cls || null, "data-label": h, text });
  const H = { who: tr("Person"), last: tr("Last sign-in"), all: tr("Total"), at: tr("When"), tool: tr("Tool") };
  return put(sec, from ? el("p", { class: "small", id: "logins-period", text: tr("From {a} to {b}: the last {n} days.", { a: fmtDate(from.day), b: fmtDate(d.today), n: d.days }) }) : null,
    oldNote("logins"), el("div", { class: "logins-two" + (isOld("logins") ? " is-old" : "") },
      el("section", { class: "frame" }, el("h2", { class: "h2", text: tr("Sign-ins by person and tool") }),
        el("table", { class: "tbl tbl-matrix usage", id: "usage" },
          el("thead", {}, el("tr", {}, col(H.who), col(H.last), tools.map((t) => col(loginToolName(t), "r")), col(H.all, "r"))),
          el("tbody", {}, people.map((p) => el("tr", { "data-who": p.name }, el("th", { scope: "row", text: p.name }),
            cell(H.last, "lst", p.last_at ? fmtDate(p.last_at) + (p.last_tool ? " · " + loginToolName(p.last_tool) : "") : tr("never")),
            tools.map((t) => loginCell(p, t)), cell(H.all, "r b", String(p.logins_n || 0)))))),
        el("p", { class: "tbl-key" }, el("span", {}, el("span", { class: "nr" }), tr("No right to that tool")), el("span", {}, "— ", tr("Has the right, no sign-in in the period"))),
        d.since ? el("p", { class: "small", text: tr("The log starts on {d}. Test logins are left out.", { d: fmtDate(d.since) }) }) : null),
      el("section", { class: "frame" }, el("h2", { class: "h2", text: tr("Latest sign-ins") }),
        recent.length ? el("table", { class: "tbl recent", id: "recent" },
          el("thead", {}, el("tr", {}, col(H.at), col(H.who), col(H.tool))),
          el("tbody", {}, recent.map((r) => el("tr", {}, el("th", { scope: "row", class: "num", text: when(r.at) }), cell(H.who, "", r.who), cell(H.tool, "", loginToolName(r.tool))))))
          : el("p", { class: "small", id: "recent-empty", text: tr("No sign-ins in this period.") }))));
}
