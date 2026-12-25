/* Delardi Access — rights.js
   Who may do what: the list of people (people.js) and beside it the rights of one person, in groups, and the history of changes
   under both. A tap saves at once; a right that is being saved cannot be tapped again, and one whose answer was lost is shown as
   not known. Somebody switched off stands here with the rights they will have again. */
Object.assign(RU, {
  "Rights of {name}": "Права: {name}", "Tap a right to switch it on or off. It takes effect at once.": "Нажмите на право, чтобы включить или выключить его. Изменение действует сразу.",
  'Needs "{right}".': "Нужно право «{right}».", 'Waits for "{right}".': "Ждёт ответа по праву «{right}».", 'It goes with "{right}", and that is not known.': "Зависит от права «{right}», а о нём ничего не известно.",
  '"{right}"': "«{right}»", "and": "и",
  "{name} is switched off. These rights come back when the person is switched on.": "{name}: отключён. Эти права вернутся, когда человека включат.",
});
const rightKey = (p, key) => "right|" + p.person_id + "|" + key;
/* Rights that go with another one: switched off with it, and not to be had without it (acc_set_right in the database).
   What is on its way, or not known, of one of them holds the others: the question before "off" names what goes too, and that can
   only be said of what is known. */
const GOES_WITH = { can_view_performance: NEEDS_PERF, can_manage_stock: ["can_edit_stock"] };
const NEEDS = Object.fromEntries(Object.entries(GOES_WITH).flatMap(([k, ks]) => ks.map((x) => [x, k])));
const goesWith = (p, key) => (GOES_WITH[key] || []).filter((k) => p.rights[k]);
// Not known: its own answer was lost, or that of the right it needs, which may have taken it along.
const rightUnsure = (p, key) => unsureAt(rightKey(p, key)) || (!!NEEDS[key] && unsureAt(rightKey(p, NEEDS[key])));
// The right this one waits for, or none
const waitsFor = (p, key) => [NEEDS[key]].concat(GOES_WITH[key] || []).find((k) => k && S.saves[rightKey(p, k)]) || null;
const rightName = (key) => tr(RIGHT_LABEL[key]);
// "A", or "A" and "B"
const named = (keys) => keys.map((k) => tr('"{right}"', { right: rightName(k) })).join(" " + tr("and") + " ");
async function setRight(id, key, on) {
  const p = personById(id), held = () => S.locked || !personById(id) || S.saves[rightKey(p, key)] || waitsFor(p, key);
  if (!p || held()) return;
  const also = on ? [] : goesWith(p, key), vars = { name: p.name, right: rightName(key) };
  if (also.length) {
    // what needs this right goes off with it (guarded rights): say so and ask first
    Object.assign(vars, { also: rightName(also[0]), also2: also[1] ? rightName(also[1]) : "" });
    const two = also.length > 1;
    const yes = await kitConfirm({ title: tr(two ? 'Take "{right}" from {name}? "{also}" and "{also2}" go too.' : 'Take "{right}" from {name}? "{also}" goes too.', vars),
      body: tr(two ? '"{also}" and "{also2}" need "{right}".' : '"{also}" needs "{right}".', vars),
      changes: [key].concat(also).map((k) => ({ label: rightName(k), was: tr("On"), becomes: tr("Off") })),
      ok: tr(two ? "Take all three away" : "Take both away"), danger: true, lang: LANG });
    if (!yes) return;
  } else if (GUARDED.has(key)) {
    // A sensitive right is asked about first. Cancel changes nothing: the switch shows what the data says, as before.
    const yes = await kitConfirm({ title: on ? tr('Give {name} the right "{right}"?', vars) : tr('Take the right "{right}" from {name}?', vars),
      body: tr(RIGHT_HINT[key]), changes: [{ label: vars.right, was: tr(on ? "Off" : "On"), becomes: tr(on ? "On" : "Off") }],
      ok: tr(on ? "Give the right" : "Take the right away"), danger: !on, lang: LANG });
    if (!yes) return;
  }
  if (held()) return;
  // a reading that came while the question stood there: it already is so, or something else would go too
  const now = personById(id);
  if (!!now.rights[key] === on) return;
  if (!on && goesWith(now, key).join() !== also.join()) return setRight(id, key, on);
  const said = tr(on ? "{name}: {right} is on." : "{name}: {right} is off.", vars);
  const done = saveRun({ key: rightKey(p, key), kind: "snap",
    send: () => api("set_right", { person_id: id, right: key, on }),
    stands: () => { const x = personById(id); return !!x && !!x.rights[key] === on; },
    took: (r) => { if (r) putPerson(r); toast(savedSay(r, said)); renderAll(); if (r) load("snap", true); },
    failed: (e, why) => { toast(why, true); renderAll(); load("snap", true); },
    unsure: renderAll });
  renderAll();
  await done;
}
function rightRow(p, key) {
  const on = !!p.rights[key], own = key === "can_manage_access" && isMe(p) && on, wait = waitsFor(p, key), needs = !on && NEEDS[key] && !p.rights[NEEDS[key]] ? NEEDS[key] : null;
  const label = p.name + ": " + rightName(key);
  const words = (why) => el("span", { class: "row-l" }, el("span", { class: "row-name", text: rightName(key) }), el("span", { class: "small row-what", text: tr(RIGHT_HINT[key]) }), why ? el("span", { class: "small row-what row-why", text: why }) : null);
  // neither on nor off: the answer was lost and the reading after it did not come
  if (rightUnsure(p, key)) {
    const mine = unsureAt(rightKey(p, key));
    return el("div", { class: "cell row unsure", role: "group", "aria-label": label + ": " + tr("Not known"), "data-person": p.person_id, "data-right": key },
      words(mine ? tr("No answer came. It is not known whether this was saved.") : tr('It goes with "{right}", and that is not known.', { right: rightName(NEEDS[key]) })),
      el("span", { class: "row-end" }, el("span", { class: "tag line" }, "?\u00a0", tr("Not known")), mine ? againBtn("snap") : null));
  }
  const why = own ? tr("You cannot remove your own access to this tool.") : wait ? tr('Waits for "{right}".', { right: rightName(wait) }) : needs ? tr('Needs "{right}".', { right: rightName(needs) }) : null;
  return el("button", { type: "button", class: "cell row", "aria-pressed": on ? "true" : "false", "aria-label": label, "data-person": p.person_id, "data-right": key, title: why || label,
    disabled: why || S.saves[rightKey(p, key)] ? true : null, onclick: () => setRight(p.person_id, key, !on) },
    words(why), el("span", { class: "tag " + (on ? "act" : "line"), text: tr(on ? "On" : "Off") }));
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
function renderRights() {
  const sec = screenBox("rights", tr("Rights"), "snap");
  if (pending(sec, "snap", "doc")) return sec;
  const p = personById(route().id), hist = S.doc.history || [];
  return put(sec, el("p", { class: "small", id: "rights-hint", text: tr("Tap a right to switch it on or off. It takes effect at once.") }),
    el("div", { class: "with-one" }, whoList(route().id), el("div", { id: "one" }, p ? rightsBox(p) : nobody())),
    el("section", { class: "frame", id: "rights-history" }, el("div", { class: "phead" }, el("h2", { class: "h2", text: tr("History") }), hist.length ? el("span", { class: "small", text: tr("The latest {n} changes.", { n: hist.length }) }) : null),
      hist.length ? el("ul", { class: "history", id: "history" }, hist.map(historyLine)) : el("p", { class: "small", id: "history-empty", text: tr("No changes yet.") })));
}
