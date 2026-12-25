/* Delardi Access — rights.js
   Who may do what: the list of people (people.js) and beside it the rights of one person, in groups, and the history of changes
   under both. A tap saves at once; a right that is being saved cannot be tapped again, and one whose answer was lost is shown as
   not known. Somebody switched off stands here with the rights they will have again. */
Object.assign(RU, {
  "Rights of {name}": "Права: {name}", "Tap a right to switch it on or off. It takes effect at once.": "Нажмите на право, чтобы включить или выключить его. Изменение действует сразу.",
  "{name} is switched off. These rights come back when the person is switched on.": "{name}: отключён. Эти права вернутся, когда человека включат.",
});
const rightKey = (p, key) => "right|" + p.person_id + "|" + key;
async function setRight(p, key, on) {
  const id = rightKey(p, key);
  if (S.saves[id]) return;
  const also = key === "can_view_performance" && !on ? NEEDS_PERF.filter((k) => p.rights[k]) : [];
  if (also.length) {
    // "Edit Performance" and "Managers' KPIs" need "See Performance" and go off with it (guarded rights): say so and ask first.
    const vars = { name: p.name, right: tr(RIGHT_LABEL.can_view_performance), also: tr(RIGHT_LABEL[also[0]]), also2: also[1] ? tr(RIGHT_LABEL[also[1]]) : "" };
    const two = also.length > 1;
    const yes = await kitConfirm({ title: tr(two ? 'Take "{right}" from {name}? "{also}" and "{also2}" go too.' : 'Take "{right}" from {name}? "{also}" goes too.', vars),
      body: tr(two ? '"{also}" and "{also2}" need "{right}".' : '"{also}" needs "{right}".', vars),
      changes: [{ label: vars.right, was: tr("On"), becomes: tr("Off") }].concat(also.map((k) => ({ label: tr(RIGHT_LABEL[k]), was: tr("On"), becomes: tr("Off") }))),
      ok: tr(two ? "Take all three away" : "Take both away"), danger: true, lang: LANG });
    if (!yes || S.locked || S.saves[id]) return;
  } else if (GUARDED.has(key)) {
    // A sensitive right is asked about first. Cancel changes nothing: the switch shows what the data says, as before.
    const vars = { name: p.name, right: tr(RIGHT_LABEL[key]) };
    const yes = await kitConfirm({ title: on ? tr('Give {name} the right "{right}"?', vars) : tr('Take the right "{right}" from {name}?', vars),
      body: tr(RIGHT_HINT[key]), changes: [{ label: vars.right, was: tr(on ? "Off" : "On"), becomes: tr(on ? "On" : "Off") }],
      ok: tr(on ? "Give the right" : "Take the right away"), danger: !on, lang: LANG });
    if (!yes || S.locked || S.saves[id]) return;
  }
  const said = tr(on ? "{name}: {right} is on." : "{name}: {right} is off.", { name: p.name, right: tr(RIGHT_LABEL[key]) });
  const done = saveRun({ key: id, kind: "snap",
    send: () => api("set_right", { person_id: p.person_id, right: key, on }),
    stands: () => { const x = personById(p.person_id); return !!x && !!x.rights[key] === on; },
    took: (r) => { if (r) putPerson(r); toast(savedSay(r, said)); renderAll(); if (r) load("snap", true); },
    failed: (e, why) => { toast(why, true); renderAll(); load("snap", true); },
    unsure: renderAll });
  renderAll();
  await done;
}
function rightRow(p, key) {
  const on = !!p.rights[key], lockedOn = key === "can_manage_access" && isMe(p) && on, id = rightKey(p, key);
  // "Edit stock records" needs "Manage stock": the box is off-limits while that one is off
  const needsManage = key === "can_edit_stock" && !p.rights.can_manage_stock;
  const label = p.name + ": " + tr(RIGHT_LABEL[key]);
  const words = (what) => el("span", { class: "row-l" }, el("span", { class: "row-name", text: tr(RIGHT_LABEL[key]) }), el("span", { class: "small row-what", text: what }));
  // neither on nor off: the answer was lost and the reading after it did not come
  if (unsureAt(id)) return el("div", { class: "cell row unsure", role: "group", "aria-label": label + ": " + tr("Not known"), "data-person": p.person_id, "data-right": key },
    words(tr("No answer came. It is not known whether this was saved.")), el("span", { class: "row-end" }, el("span", { class: "tag line" }, "?\u00a0", tr("Not known")), againBtn("snap")));
  return el("button", { type: "button", class: "cell row", "aria-pressed": on ? "true" : "false", "aria-label": label, "data-person": p.person_id, "data-right": key,
    title: lockedOn ? tr("You cannot remove your own access to this tool.") : needsManage ? tr('Needs "Manage stock".') : label,
    disabled: lockedOn || needsManage || S.saves[id] ? true : null, onclick: () => setRight(p, key, !on) },
    words(needsManage ? tr('Needs "Manage stock".') : tr(RIGHT_HINT[key])), el("span", { class: "tag " + (on ? "act" : "line"), text: tr(on ? "On" : "Off") }));
}
function rightsBox(p) {
  const keys = rightKeys();
  return el("div", { class: "frame", id: "rights-host" },
    el("div", { class: "phead" }, el("h2", { class: "h2", id: "rights-of", text: tr("Rights of {name}", { name: p.name }) }), el("span", { class: "small", id: "rights-n", text: tr("{n} of {m} rights", { n: rightsOn(p), m: keys.length }) })),
    p.active ? null : el("p", { class: "notice", id: "rights-off", text: tr("{name} is switched off. These rights come back when the person is switched on.", { name: p.name }) }),
    GROUPS.map(([g, rs]) => {
      const mine = rs.filter(([k]) => keys.includes(k));
      return mine.length ? el("section", { class: "r-group", "data-group": g }, el("h3", { class: "group-head", text: groupName(g) }), el("div", { class: "rows" }, mine.map(([k]) => rightRow(p, k)))) : null;
    }));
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
function renderRights() {
  const sec = screenBox("rights", tr("Rights"), "snap");
  if (pending(sec, "snap", "doc")) return sec;
  const p = personById(route().id), hist = S.doc.history || [];
  return put(sec, el("p", { class: "small", id: "rights-hint", text: tr("Tap a right to switch it on or off. It takes effect at once.") }),
    el("div", { class: "with-one" }, whoList(route().id), el("div", { id: "one" }, p ? rightsBox(p) : nobody())),
    el("section", { class: "frame", id: "rights-history" }, el("div", { class: "phead" }, el("h2", { class: "h2", text: tr("History") }), hist.length ? el("span", { class: "small", text: tr("The latest {n} changes.", { n: hist.length }) }) : null),
      hist.length ? el("ul", { class: "history", id: "history" }, hist.map(historyLine)) : el("p", { class: "small", id: "history-empty", text: tr("No changes yet.") })));
}
