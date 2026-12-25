/* Delardi Access — rights.js
   Who may do what: the list of people (people.js), above it "Who has this right?", beside it the rights of one person, in groups,
   and the history of changes (history.js) under both. A tap saves at once; a right that is being saved cannot be tapped again, and
   one whose answer was lost is shown as not known. Somebody switched off stands here with the rights they will have again. */
Object.assign(RU, {
  "Rights of {name}": "Права: {name}", "Tap a right to switch it on or off. It takes effect at once.": "Нажмите на право, чтобы включить или выключить его. Изменение действует сразу.",
  '{name}, "{right}"': "{name}, «{right}»",
  "asks before it changes": "спрашивает, прежде чем изменить",
  'Needs "{right}".': "Нужно право «{right}».", 'Waits for "{right}".': "Ждёт ответа по праву «{right}».", 'It goes with "{right}", and that is not known.': "Зависит от права «{right}», а о нём ничего не известно.",
  '"{also}" goes off with it.': "Вместе с ним выключается «{also}».", '"{also}" and "{also2}" go off with it.': "Вместе с ним выключаются «{also}» и «{also2}».",
  'Needs "{right}" and goes off with it.': "Требует права «{right}» и выключается вместе с ним.",
  '"See tickets" is off: this person can sell, but cannot look up past tickets.': "Право «Видеть чеки» выключено: сотрудник может продавать, но не может искать прошлые чеки.",
  "{name} is switched off. These rights come back when the person is switched on.": "{name}: отключён. Эти права вернутся, когда сотрудника включат.",
  "Who has this right?": "У кого есть это право?", "Everybody": "Все", "Nobody has this right.": "Этого права нет ни у кого.", "{n} of them switched off": "из них отключено: {n}", "not known: {n}": "неизвестно: {n}",
});
PL.haveIt = { en: ["person has it", "people have it"], ru: ["сотрудник с этим правом", "сотрудника с этим правом", "сотрудников с этим правом"] };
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
// "A" goes off with it; "A" and "B" go off with it
const goesSaid = (keys) => tr(keys.length > 1 ? '"{also}" and "{also2}" go off with it.' : '"{also}" goes off with it.', { also: rightName(keys[0]), also2: keys[1] ? rightName(keys[1]) : "" });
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
    failed: (e, why) => { toast(refused(tr('{name}, "{right}"', vars), why), true); renderAll(); load("snap", true); },
    unsure: renderAll });
  renderAll();
  await done;
  // after a question the keyboard goes on at the right it was about
  const n = $('.cell[data-person="' + id + '"][data-right="' + key + '"]');
  if (n && !n.disabled && !S.locked && focusLost()) n.focus({ preventScroll: true });
}
// fixed markup, never data: the tick in the box, the lock of a right that asks first
const TICK = '<svg viewBox="0 0 16 16" width="16" height="16" focusable="false"><path d="M2.5 8.5l3.7 3.7 7.3-8.2" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
const LOCK = '<svg viewBox="0 0 20 20" width="16" height="16" focusable="false"><rect x="4" y="9" width="12" height="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const lockMark = () => el("span", { class: "r-lock", "aria-hidden": "true", html: LOCK });
/* A right: its name (a lock when it asks first), what it allows, what goes with it, and a box with a tick when it is on. What cannot
   be pressed has a dashed box and says why, so that it is not taken for "off". */
function rightRow(p, key) {
  const on = !!p.rights[key], id = rightKey(p, key), own = key === "can_manage_access" && isMe(p) && on, unsure = rightUnsure(p, key), wait = waitsFor(p, key);
  const needs = !on && NEEDS[key] && !p.rights[NEEDS[key]] ? NEEDS[key] : null, label = p.name + ": " + rightName(key);
  const why = unsure ? (unsureAt(id) ? tr("No answer came. It is not known whether this was saved.") : tr('It goes with "{right}", and that is not known.', { right: rightName(NEEDS[key]) }))
    : own ? tr("You cannot remove your own access to this tool.") : wait ? tr('Waits for "{right}".', { right: rightName(wait) }) : needs ? tr('Needs "{right}".', { right: rightName(needs) }) : null;
  const goes = GOES_WITH[key] ? goesSaid(GOES_WITH[key]) : NEEDS[key] && !why ? tr('Needs "{right}" and goes off with it.', { right: rightName(NEEDS[key]) }) : null;
  const alone = key === "can_post_sales" && on && !unsure && !p.rights.can_view_sales && !S.saves[rightKey(p, "can_view_sales")];       // a hint only, nothing is held
  const words = el("span", { class: "row-l" }, el("span", { class: "row-name" }, rightName(key), GUARDED.has(key) ? lockMark() : null),
    el("span", { class: "small row-what", id: "what-" + key }, tr(RIGHT_HINT[key]), goes ? el("span", { class: "row-goes", text: " " + goes }) : null,
      why ? el("span", { class: "row-why", text: why }) : null, alone ? el("span", { class: "row-why row-alone", text: tr('"See tickets" is off: this person can sell, but cannot look up past tickets.') }) : null));
  const same = { "aria-label": label + (unsure ? ": " + tr("Not known") : ""), "aria-describedby": "what-" + key + (GUARDED.has(key) ? " rights-lock" : ""), "data-person": p.person_id, "data-right": key };
  // neither on nor off: the answer was lost and the reading after it did not come
  if (unsure) return el("div", { class: "cell row unsure", role: "group", ...same }, words, el("span", { class: "row-end" }, el("span", { class: "tag line" }, "?\u00a0", tr("Not known")), unsureAt(id) ? againBtn("snap") : null));
  return el("button", { type: "button", class: "cell row" + (own || needs ? " locked" : wait || S.saves[id] ? " held" : ""), "aria-pressed": on ? "true" : "false", ...same, title: why || label,
    disabled: why || S.saves[id] ? true : null, onclick: () => setRight(p.person_id, key, !on) }, words, el("span", { class: "r-box", "aria-hidden": "true", html: TICK }));
}
// The groups stand in two columns from 1100 px (css/rights.css), always the same ones in each: nothing jumps from one to the other.
const RIGHT_COLS = [GROUPS.slice(0, 3), GROUPS.slice(3)];
function rightsBox(p) {
  const keys = rightKeys();
  const group = ([g, rs]) => {
    const mine = rs.filter(([k]) => keys.includes(k));
    return mine.length ? el("section", { class: "r-group", "data-group": g }, el("h3", { class: "group-head", text: groupName(g) }), el("div", { class: "rows" }, mine.map(([k]) => rightRow(p, k)))) : null;
  };
  return el("div", { class: "frame", id: "rights-host" },
    el("div", { class: "phead" }, el("h2", { class: "h2", id: "rights-of", text: tr("Rights of {name}", { name: p.name }) }), rowBack(), el("span", { class: "small", id: "rights-n", text: tr("{n} of {m} rights", { n: rightsOn(p), m: keys.length }) })),
    el("p", { class: "small", id: "rights-date", text: [p.role, tr("As of {t}", { t: when(S.snap.at) })].filter(Boolean).join(" · ") }),          // on paper only
    p.active ? null : el("p", { class: "notice", id: "rights-off", text: tr("{name} is switched off. These rights come back when the person is switched on.", { name: p.name }) }),
    el("p", { class: "small r-key" }, el("span", { id: "rights-hint", text: tr("Tap a right to switch it on or off. It takes effect at once.") }), el("span", { id: "rights-lock" }, lockMark(), tr("asks before it changes"))),
    el("div", { class: "r-cols" }, RIGHT_COLS.map((gs, i) => el("div", { class: "r-col", "data-group": "col" + i }, gs.map(group)))));
}
/* "Who has this right?": chosen above the list, which then holds only who has it (and whose answer is not known). It stays while one
   goes from person to person; it lives in the tab's memory with what was read, and goes with it when the page is locked. */
const hasKey = () => (rightKeys().includes(S.snap.has) ? S.snap.has : "");
const mayHave = (p, key) => !!p.rights[key] || rightUnsure(p, key);
function hasBox(key) {
  const all = key ? allPeople().filter((p) => mayHave(p, key)) : [], unsure = all.filter((p) => rightUnsure(p, key)).length, have = all.length - unsure, off = all.filter((p) => !p.active && !rightUnsure(p, key)).length;
  const said = [have ? pl(have, "haveIt") : null, off ? tr("{n} of them switched off", { n: off }) : null, unsure ? tr("not known: {n}", { n: unsure }) : null].filter(Boolean).join(", ");
  return el("div", { class: "frame", id: "who-has" }, el("label", { class: "field" }, el("span", { class: "lbl", text: tr("Who has this right?") }),
    el("select", { id: "who-right", onchange: (e) => { S.snap.has = e.target.value; renderAll(); } },
      el("option", { value: "", selected: key ? null : true, text: tr("Everybody") }),
      GROUPS.map(([g, rs]) => { const mine = rs.filter(([k]) => rightKeys().includes(k)); return mine.length ? el("optgroup", { label: groupName(g) }, mine.map(([k]) => el("option", { value: k, selected: k === key ? true : null, text: rightName(k) }))) : null; }))),
    key ? el("p", { class: "small" + (all.length ? "" : " none"), id: "who-has-n", role: "status", text: all.length ? said : tr("Nobody has this right.") }) : null);
}
function renderRights() {
  const sec = screenBox("rights", tr("Rights"), "snap");
  if (pending(sec, "snap", "doc")) return sec;
  const p = personById(route().id), key = hasKey();
  return put(sec, el("div", { class: "with-one" }, whoList(route().id, { over: hasBox(key), only: key ? (x) => mayHave(x, key) : null, none: tr("Nobody has this right.") }), el("div", { id: "one" }, p ? rightsBox(p) : nobody())),
    historyFrame(p));
}
