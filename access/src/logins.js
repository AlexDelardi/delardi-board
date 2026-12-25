/* Delardi Access — logins.js
   Who signed in to what. For the holder of the login log right. */
function renderLogins() {
  const st = S.logins, sec = screenBox("logins", tr("Logins"), "logins", el("label", { class: "filter" }, el("span", { class: "lbl", text: tr("Period") }),
    el("select", { id: "l-days", onchange: (e) => { S.logins.days = Number(e.target.value); load("logins"); } }, [7, 30, 90].map((n) => el("option", { value: String(n), selected: n === st.days ? true : null, text: tr("Last {n} days", { n }) })))));
  if (pending(sec, S.doc ? "logins" : "snap", S.doc ? "logins" : "doc")) return sec;
  const d = st.data, tools = d.tools || [];
  const people = (d.people || []).filter((p) => p.active || p.logins_n > 0);
  return put(sec, oldNote("logins"), el("div", { class: "figures" + (isOld("logins") ? " is-old" : "") },
    el("section", { class: "frame" }, el("h2", { class: "h2", text: tr("Sign-ins by person and tool") }),
      el("div", { class: "table-wrap" }, el("table", { class: "tbl usage", id: "usage" },
        el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("Person") }), el("th", { scope: "col", text: tr("Last sign-in") }), tools.map((t) => el("th", { scope: "col", class: "r", text: loginToolName(t) })), el("th", { scope: "col", class: "r", text: tr("Total") }))),
        el("tbody", {}, people.map((p) => el("tr", { "data-who": p.name }, el("th", { scope: "row", text: p.name }),
          el("td", { class: "num" }, p.last_at ? fmtDate(p.last_at) + (p.last_tool ? " · " + loginToolName(p.last_tool) : "") : tr("never")),
          tools.map((t) => { const c = (p.tools || {})[t] || {}; return el("td", { class: "r num" + (c.allowed ? "" : " no-right nr"), "data-tool": t, text: c.logins ? String(c.logins) : "—" }); }),
          el("td", { class: "r num b", text: String(p.logins_n || 0) })))))),
      el("p", { class: "small", text: tr("A dash means no sign-in; a grey cell means the person has no right to that tool.") + " " + (d.since ? tr("The log starts on {d}. Test logins are left out.", { d: fmtDate(d.since) }) : "") })),
    el("section", { class: "frame" }, el("h2", { class: "h2", text: tr("Latest sign-ins") }),
      (d.recent || []).length ? el("div", { class: "table-wrap" }, el("table", { class: "tbl", id: "recent" },
        el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("When") }), el("th", { scope: "col", text: tr("Person") }), el("th", { scope: "col", text: tr("Tool") }))),
        el("tbody", {}, d.recent.map((r) => el("tr", {}, el("td", { class: "num", text: fmtDate(r.at) + ", " + fmtTime(r.at) }), el("td", { text: r.who }), el("td", { text: loginToolName(r.tool) }))))))
        : el("p", { class: "small", id: "recent-empty", text: tr("No sign-ins in this period.") }))));
}
