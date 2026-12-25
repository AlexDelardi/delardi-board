/* Delardi Access — people.js
   The list of people that People and Rights share, and the screen People: the list and beside it one person (card.js).
   From 720 px the list with search and groups; below, a picker above the person. One layout by width only (css/people.css). */
Object.assign(RU, {
  "Find a person": "Найти сотрудника", "Nobody by that name.": "Никого с таким именем нет.", "Choose a person": "Выберите сотрудника", "Test logins": "Тестовые входы", "does not have it": "этого права нет", "Show in the list": "Показать в списке",
  "switched off, test login": "отключён, тестовый вход", "switched on, test login": "включён, тестовый вход",
});
const groupLabel = (label) => (label === "Active people" ? (LANG === "ru" ? "Активные" : "Active") : tr(label));      // "Active" alone is said of one person
const noKeyNote = () => (S.doc && S.doc.passcode_key === false
  ? el("p", { class: "notice", id: "no-key", role: "note", text: tr("Passcodes cannot be issued or shown yet: the passcode key is not set up.") }) : null);
// What is said of the passcode: one that can be looked up, one set before this tool, or none at all (a person
// made without one, such as a former seller: a passcode is issued before they can be switched on).
const passcodeTag = (p) => (p.passcode === "viewable" ? (mayLook(p) ? "Passcode can be looked up" : "Passcode set") : p.passcode === "none" ? "No passcode" : "Passcode set earlier");
// Test logins are a group of their own, switched on or not: one that is on says so.
const WHO_GROUPS = [["on", "Active people", (p) => p.active && !p.test], ["off", "Switched off", (p) => !p.active && !p.test], ["test", "Test logins", (p) => p.test]];
// Where a person stands, in the same words in the list and in the picker; nothing for the ordinary case.
// Under its group's head a test login needs only "switched off" (short).
const whoState = (p, short) => (unsureOf("person|" + p.person_id, "active") ? tr("Not known") : p.test ? tr(short ? (p.active ? "switched on" : "switched off") : p.active ? "switched on, test login" : "switched off, test login") : p.active ? "" : tr("switched off"));

function whoRow(p, id) {
  const state = whoState(p), said = whoState(p, true), chosen = p.person_id === id;
  return el("li", { class: "person" + (p.active ? "" : " is-off") + (chosen ? " is-chosen" : ""), "data-id": p.person_id },
    el("button", { type: "button", class: "person-open", "aria-label": p.name + (state ? ", " + state : ""), "aria-current": chosen ? "true" : null, onclick: (e) => goWho(p.person_id, null, e.detail === 0) },
      el("span", { class: "person-l" }, el("span", { class: "person-name", text: p.name }), el("span", { class: "small", text: p.role || tr("No role") }),
        isMe(p) || p.passcode === "none" ? el("span", { class: "person-meta" }, isMe(p) ? el("span", { class: "tag info", text: tr("This is you") }) : null, p.passcode === "none" ? el("span", { class: "tag line", text: tr("No passcode") }) : null) : null),
      el("span", { class: "small person-end" }, state ? el("span", { class: "person-state", text: said }) : null,
        el("span", { class: "num", title: tr("{n} of {m} rights", { n: rightsOn(p), m: rightKeys().length }), "aria-label": tr("{n} of {m} rights", { n: rightsOn(p), m: rightKeys().length }), text: rightsOn(p) + " / " + rightKeys().length }))));
}
const GLASS = '<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5 17 17"/></svg>';
let whoQ = "";                     // what is typed in the search; it stays from screen to screen
function whoGroups(id, { only, none } = {}) {
  const q = whoQ.trim().toLowerCase(), hit = (p) => !q || [p.name, p.role, p.rep].some((x) => String(x || "").toLowerCase().includes(q));
  const groups = WHO_GROUPS.map(([key, label, has]) => {
    const list = allPeople().filter((p) => has(p) && (!only || only(p)) && hit(p));
    return list.length ? el("section", { id: "people-" + key }, el("h2", { class: "group-head" }, groupLabel(label), el("span", { class: "count", text: String(list.length) })), el("ul", { class: "people" }, list.map((p) => whoRow(p, id)))) : null;
  }).filter(Boolean);
  return groups.length ? groups : [el("p", { class: "small", id: "people-none", role: "status", text: none && !q && only ? none : tr("Nobody by that name.") })];
}
/* The list and the picker, for the screen that stands there; id: who is chosen. more: over, something above both; only, who is listed
   at all (none: what to say when that is nobody). Somebody chosen who is not among them stays named in the picker. */
function whoList(id, more = {}) {
  const box = el("div", { id: "who-groups" }, whoGroups(id, more)), one = personById(id), only = more.only || (() => true);
  const search = el("input", { type: "search", id: "who-q", value: whoQ, autocomplete: "off", placeholder: tr("Find a person"), "aria-label": tr("Find a person"),
    oninput: (e) => { whoQ = e.target.value; box.replaceChildren(...whoGroups(id, more)); rowSight(); } });
  const known = !!one;
  const pick = el("select", { id: "who", onchange: (e) => { const v = e.target.value; e.target.value = known ? id : ""; if (v) goWho(v); } },
    known ? null : el("option", { value: "", selected: true, text: tr("Choose a person") }),
    known && !only(one) ? el("option", { value: id, selected: true, text: one.name + " · " + tr("does not have it") }) : null,
    WHO_GROUPS.map(([, label, has]) => { const list = allPeople().filter((p) => has(p) && only(p)); return list.length ? el("optgroup", { label: groupLabel(label) }, list.map((p) => el("option", { value: p.person_id, selected: p.person_id === id ? true : null, text: [p.name, whoState(p, true), p.role].filter(Boolean).join(" · ") }))) : null; }));
  return el("div", { id: "who-list" }, more.over, el("div", { class: "frame who-frame" }, el("div", { class: "phead" }, el("h2", { class: "h2", text: tr("People") }), el("span", { class: "count num", text: String(allPeople().filter(only).length) })), el("div", { class: "find" }, el("span", { "aria-hidden": "true", html: GLASS }), search), box), el("label", { class: "field who-pick" }, el("span", { class: "lbl", text: tr("Person") }), pick));
}
// Nobody is chosen, or an id nobody has: said so. Never somebody else instead.
const nobody = () => el("div", { class: "frame empty", id: "one-none" }, el("p", { class: "h2", text: tr("Choose a person") }));
// The person is in sight when chosen far down the list.
function oneInSight() {
  const one = $("#one"), pinned = document.querySelector(".kit-top");
  if (!one) return;
  const top = one.getBoundingClientRect().top, edge = pinned ? Math.max(0, pinned.getBoundingClientRect().bottom) : 0;
  if (top < edge) window.scrollBy({ top: top - edge - 12, behavior: "instant" });
}
/* The other way round: somebody chosen far down a long list has their card in sight and their row far below. The way back to the row
   stands in the head of what is theirs for as long as the row is out of sight; its place is kept, so that nothing moves. */
const chosenRow = () => $("#who-list .is-chosen .person-open");
const rowBack = () => el("button", { type: "button", class: "btn quiet to-row", "aria-label": tr("Show in the list"), title: tr("Show in the list"), onclick: () => {
  const row = chosenRow();
  if (row) { row.scrollIntoView({ block: "center", behavior: "instant" }); row.focus({ preventScroll: true }); }
} }, el("span", { class: "to-row-words", text: tr("Show in the list") }), el("span", { class: "to-row-sign", text: "↑" }));       // the sign alone beside a name on a narrow card (css/people.css)
function rowSight() {
  const btn = $(".to-row"), row = btn && chosenRow(), r = row && row.getBoundingClientRect(), pinned = document.querySelector(".kit-top");
  if (btn) btn.classList.toggle("is-needed", !!r && r.height > 0 && (r.top >= window.innerHeight || r.bottom <= (pinned ? pinned.getBoundingClientRect().bottom : 0)));
}
["scroll", "resize"].forEach((ev) => window.addEventListener(ev, rowSight, { passive: true }));

function renderPeople() {
  const sec = screenBox("people", tr("People"), "snap", S.doc ? el("button", { type: "button", class: "btn primary", id: "add-person", onclick: (e) => goWho("new", null, e.detail === 0), text: tr("+ Add a person") }) : null);
  if (pending(sec, "snap", "doc")) return sec;
  return put(sec, noKeyNote(), el("div", { class: "with-one" }, whoList(route().id), el("div", { id: "one" })));
}
