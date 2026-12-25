/* Delardi Access — rights.js
   Who may do what, and the history of changes. */
/* ------------------------------------------------------------------ rights
   Wide screens: the matrix, people across and rights down. Narrow ones: one person at a time, their rights as a list.
   A tap saves at once; a switch that is being saved cannot be tapped again. */
const NARROW_MQ = window.matchMedia("(max-width: 899px)");
NARROW_MQ.addEventListener("change", () => { if (!S.locked && route().name === "rights") renderAll(); });
async function setRight(p, key, on) {
  const id = p.person_id + "|" + key;
  if (S.busy[id]) return;
  const also = key === "can_view_performance" && !on ? NEEDS_PERF.filter((k) => p.rights[k]) : [];
  if (also.length) {
    // "Edit Performance" and "Managers' KPIs" need "See Performance" and go off with it (guarded rights): say so and ask first.
    const vars = { name: p.name, right: tr(RIGHT_LABEL.can_view_performance), also: tr(RIGHT_LABEL[also[0]]), also2: also[1] ? tr(RIGHT_LABEL[also[1]]) : "" };
    const two = also.length > 1;
    const yes = await kitConfirm({ title: tr(two ? 'Take "{right}" from {name}? "{also}" and "{also2}" go too.' : 'Take "{right}" from {name}? "{also}" goes too.', vars),
      body: tr(two ? '"{also}" and "{also2}" need "{right}".' : '"{also}" needs "{right}".', vars),
      changes: [{ label: vars.right, was: tr("On"), becomes: tr("Off") }].concat(also.map((k) => ({ label: tr(RIGHT_LABEL[k]), was: tr("On"), becomes: tr("Off") }))),
      ok: tr(two ? "Take all three away" : "Take both away"), danger: true, lang: LANG });
    if (!yes || S.locked || S.busy[id]) return;
  } else if (GUARDED.has(key)) {
    // A sensitive right is asked about first. Cancel changes nothing: the switch shows what the data says, as before.
    const vars = { name: p.name, right: tr(RIGHT_LABEL[key]) };
    const yes = await kitConfirm({ title: on ? tr('Give {name} the right "{right}"?', vars) : tr('Take the right "{right}" from {name}?', vars),
      body: tr(RIGHT_HINT[key]), changes: [{ label: vars.right, was: tr(on ? "Off" : "On"), becomes: tr(on ? "On" : "Off") }],
      ok: tr(on ? "Give the right" : "Take the right away"), danger: !on, lang: LANG });
    if (!yes || S.locked || S.busy[id]) return;
  }
  S.busy[id] = true;
  drawRights();
  try {
    putPerson(await api("set_right", { person_id: p.person_id, right: key, on }));
    toast(tr(on ? "{name}: {right} is on." : "{name}: {right} is off.", { name: p.name, right: tr(RIGHT_LABEL[key]) }));
  } catch (e) { toast(e.message, true); }
  delete S.busy[id];
  if (S.locked) return;
  drawRights();
  loadDoc(true);
}
function rightCell(p, key, wide) {
  const on = !!p.rights[key], lockedOn = key === "can_manage_access" && isMe(p) && on;
  // "Edit stock records" needs "Manage stock": the box is off-limits while that one is off
  const needsManage = key === "can_edit_stock" && !p.rights.can_manage_stock;
  const label = p.name + ": " + tr(RIGHT_LABEL[key]);
  const b = el("button", { type: "button", class: "cell" + (wide ? "" : " row"), "aria-pressed": on ? "true" : "false", "aria-label": label, "data-person": p.person_id, "data-right": key,
    title: lockedOn ? tr("You cannot remove your own access to this tool.") : needsManage ? tr('Needs "Manage stock".') : label,
    disabled: lockedOn || needsManage || S.busy[p.person_id + "|" + key] ? true : null, onclick: () => setRight(p, key, !on) },
    wide ? el("span", { class: "tick", "aria-hidden": "true", text: on ? "✓" : "" })
      : [el("span", { class: "row-l" }, el("span", { class: "row-name", text: tr(RIGHT_LABEL[key]) }), el("span", { class: "small row-what", text: needsManage ? tr('Needs "Manage stock".') : tr(GROUPS.flatMap(([, rs]) => rs).find((r) => r[0] === key)[2]) })),
         el("span", { class: "tag " + (on ? "act" : "line"), text: tr(on ? "On" : "Off") })]);
  return b;
}
function drawRights() {
  const host = $("#rights-host");
  if (!host || !S.doc) return;
  const keep = host.querySelector(".table-wrap") ? host.querySelector(".table-wrap").scrollLeft : 0;
  const focus = document.activeElement && document.activeElement.dataset ? [document.activeElement.dataset.person, document.activeElement.dataset.right] : null;
  host.innerHTML = "";
  const people = activePeople(), keys = rightKeys();
  if (!NARROW_MQ.matches) {
    const head = el("tr", {}, el("th", { scope: "col", class: "r-right", text: tr("Right") }), people.map((p) => el("th", { scope: "col", class: "r-person" }, el("span", { text: p.name }))));
    const rows = [];
    for (const [g, rs] of GROUPS) {
      const mine = rs.filter(([k]) => keys.includes(k));
      if (!mine.length) continue;
      rows.push(el("tr", { class: "r-group" }, el("th", { scope: "colgroup", colspan: String(people.length + 1), text: groupName(g) })));
      for (const [k, l, what] of mine) rows.push(el("tr", { "data-right": k }, el("th", { scope: "row", class: "r-right" }, el("span", { class: "r-name", text: tr(l) }), el("span", { class: "small r-what", text: tr(what) })),
        people.map((p) => el("td", {}, rightCell(p, k, true)))));
    }
    const wrap = el("div", { class: "table-wrap", id: "matrix-wrap", tabindex: "0", role: "region", "aria-label": tr("Rights") }, el("table", { class: "tbl matrix", id: "matrix" }, el("thead", {}, head), el("tbody", {}, rows)));
    host.append(wrap);
    wrap.scrollLeft = keep;
  } else {
    if (!people.some((p) => p.person_id === S.who)) S.who = (people[0] || {}).person_id || null;
    const p = people.find((x) => x.person_id === S.who);
    host.append(el("label", { class: "field who" }, el("span", { class: "lbl", text: tr("Person") }),
      el("select", { id: "who", onchange: (e) => { S.who = e.target.value; drawRights(); const w = $("#who"); if (w) w.focus(); } }, people.map((x) => el("option", { value: x.person_id, selected: x.person_id === S.who ? true : null, text: x.name + (x.role ? " · " + x.role : "") })))));
    if (p) for (const [g, rs] of GROUPS) {
      const mine = rs.filter(([k]) => keys.includes(k));
      if (!mine.length) continue;
      host.append(el("h2", { class: "sec-title", text: groupName(g) }), el("div", { class: "rows", "data-group": g }, mine.map(([k]) => rightCell(p, k, false))));
    }
  }
  if (focus && focus[0]) { const n = host.querySelector('[data-person="' + focus[0] + '"][data-right="' + focus[1] + '"]'); if (n && !n.disabled) n.focus({ preventScroll: true }); }
}
function historyLine(h) {
  const v = (x) => (blank(x) ? tr("empty") : x);
  let what;
  if (h.action === "right") what = tr(RIGHT_LABEL[h.field] || h.field) + ": " + tr(h.new_value === "true" ? "On" : "Off").toLowerCase();
  else if (h.action === "profile" && h.field === "sells") what = tr("Sells") + ": " + tr(h.new_value === "true" ? "On" : "Off").toLowerCase();
  else if (h.action === "profile") what = tr(h.field === "rep" ? "Sales rep name" : "Role") + ": " + v(h.old_value) + " → " + v(h.new_value);
  else if (h.action === "active") what = tr(h.new_value === "true" ? "switched on" : "switched off");
  else if (h.action === "add") what = tr("added");
  else if (h.action === "passcode") what = tr("new passcode");
  else if (h.action === "passcode_view") what = tr("passcode looked up");
  else what = h.action;
  return el("li", { class: "h-line", "data-action": h.action },
    el("span", { class: "h-when num", text: fmtDate(h.at) + ", " + fmtTime(h.at) }), el("span", { class: "h-who", text: h.actor }), el("span", { class: "h-person", text: h.person }), el("span", { class: "h-what", text: what }));
}
function renderRights(main) {
  const sec = el("section", { class: "screen wide", id: "screen-rights" }, screenHead(tr("Rights")));
  main.append(sec);
  if (pending(sec)) return;
  const hist = S.doc.history || [];
  put(sec, el("p", { class: "small", id: "rights-hint", text: tr("Tap a cell to switch a right on or off. It takes effect at once.") }),
    el("div", { id: "rights-host" }),
    el("h2", { class: "sec-title", text: tr("History") }),
    hist.length ? [el("p", { class: "small", text: tr("The latest {n} changes.", { n: hist.length }) }), el("ul", { class: "history", id: "history" }, hist.map(historyLine))]
      : el("p", { class: "small", id: "history-empty", text: tr("No changes yet.") }));
  drawRights();
}
