/* Delardi Access — people.js
   The list of people. */
const noKeyNote = () => (S.doc && S.doc.passcode_key === false
  ? el("p", { class: "notice", id: "no-key", role: "note", text: tr("Passcodes cannot be issued or shown yet: the passcode key is not set up.") }) : null);

/* ------------------------------------------------------------------ people */
// What a card says of the passcode: one that can be looked up, one set before this tool, or none at all (a person
// made without one, such as a former seller: a passcode is issued before they can be switched on).
const passcodeTag = (p) => (p.passcode === "viewable" ? "Passcode can be looked up" : p.passcode === "none" ? "No passcode" : "Passcode set earlier");
function personCard(p) {
  const meta = [
    el("span", { class: "meta-bit", text: p.role || tr("No role") }),
    p.rep ? el("span", { class: "meta-bit", text: tr("Sales rep: {r}", { r: p.rep }) }) : null,
    el("span", { class: "meta-bit", text: p.last_login ? tr("Last sign-in {d}", { d: fmtDate(p.last_login) }) : tr("No sign-in on record") }),
    el("span", { class: "meta-bit", text: tr("{n} of {m} rights", { n: rightsOn(p), m: rightKeys().length }) }),
  ];
  const tags = [
    isMe(p) ? el("span", { class: "tag info", text: tr("This is you.") }) : null,
    p.test ? el("span", { class: "tag line", text: tr("Test login") }) : null,
    !p.active ? el("span", { class: "tag line", text: tr("Switched off") }) : null,
    el("span", { class: "tag " + (p.passcode === "viewable" ? "info" : "line"), text: tr(passcodeTag(p)) }),
  ];
  return el("li", { class: "person" + (p.active ? "" : " is-off"), "data-id": p.person_id },
    el("button", { type: "button", class: "person-open", "aria-label": p.name, onclick: () => openPerson(p.person_id) },
      el("span", { class: "item person-name", text: p.name }),
      el("span", { class: "person-meta" }, meta),
      el("span", { class: "person-meta" }, tags)));
}
function renderPeople(main) {
  const sec = el("section", { class: "screen", id: "screen-people" },
    screenHead(tr("People"), S.doc ? el("button", { type: "button", class: "btn primary", id: "add-person", onclick: () => openPerson(null), text: tr("+ Add a person") }) : null));
  main.append(sec);
  if (pending(sec)) return;
  put(sec, noKeyNote(), el("ul", { class: "people", id: "people-on" }, activePeople().map(personCard)));
  const off = offPeople();
  if (off.length) sec.append(el("details", { class: "off-box", id: "people-off" }, el("summary", { text: tr("Switched off ({n})", { n: off.length }) }), el("ul", { class: "people" }, off.map(personCard))));
}
