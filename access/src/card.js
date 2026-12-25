/* Delardi Access — card.js
   One person beside the list: the card, Add, switching on and off, handing over open tasks. Role, sales rep name and Sells are
   a form with a Save button; switching off and passcodes act at once, each after a question. A passcode on screen lives in the
   card's own nodes only, so the card is drawn again by renderPanel() alone, never by a reading (redraw.js). */
Object.assign(RU, {
  "{name} was added, but the answer was lost, so nobody has seen the passcode. Issue a new one.": "{name}: добавлен, но ответ потерян, и код доступа никто не видел. Выдайте новый код.",
  "It is not known whether {name} was added.": "Неизвестно, добавлен ли сотрудник: {name}.",
  "What you typed in the card is not saved and will be dropped.": "То, что вы ввели в карточке, не сохранено и пропадёт.",
  "Nothing was switched: what you saved just before did not go through, or it is not known. Look at the card first.": "Ничего не переключено: предыдущее сохранение не прошло, или о нём ничего не известно. Сначала проверьте карточку.",
  "Switching on {name}": "Включение: {name}", "Switching off {name}": "Отключение: {name}", "Open tasks of {name}": "Открытые задачи: {name}", "Details of {name}": "Данные: {name}",
  "Details": "Данные", "Rights: {n} of {m}": "Права: {n} из {m}", "Give rights": "Выдать права", "No right yet: every tool is closed to them.": "Прав пока нет: все инструменты закрыты.",
  "They are signed out at once and cannot sign in. Their rights are kept, nothing is deleted.": "Сотрудник сразу выйдет из системы и не сможет войти. Права сохраняются, ничего не удаляется.",
  "Issue a passcode first: without one they cannot sign in.": "Сначала выдайте код: без него войти нельзя.",
  "{who} added them.": "Кто добавил: {who}.",
  "There is a person with that name now. It is not known whether you added them or somebody else did. Look at their card.": "Сотрудник с таким именем теперь есть. Неизвестно, добавили его вы или кто-то другой. Посмотрите карточку.",
  "Somebody else has changed the same thing meanwhile. Choose what is to stand.": "Тем временем кто-то другой изменил то же самое. Выберите, что оставить.",
  "On file now": "Сейчас записано", "You typed": "Вы ввели", "Keep what I typed": "Оставить моё", "Take what is on file": "Взять записанное",
});
const personKey = (id) => "person|" + id;
const formFor = (p) => (p ? { role: p.role || "", rep: p.rep || "", sells: !!p.sells } : { name: "", role: "", rep: "", sells: false });
function openPerson(id) { goWho(id || "new", "people"); }
// A question about the person on the card. It is about them alone: when their card goes (Back, another person, an answer that closes
// it), the question goes as Cancel, so that its yes can never fall on somebody else, nor on nothing.
let askedOf = null;
async function askOf(P, question) {
  askedOf = P;
  try { return await kitConfirm(question); } finally { if (askedOf === P) askedOf = null; }
}
function askOver() { if (askedOf && S.panel !== askedOf) kitConfirmCancel(); }
// The address names a person, Add ("new"), or nobody: the card that belongs to it. An id nobody has opens nothing.
function panelFor(id) {
  const P = S.panel, have = P ? (P.person ? P.person.person_id : "new") : null;
  if (P && have === id) return;
  S.panel = null;
  if (!id || !S.doc) { renderPanel(); return; }
  const person = id === "new" ? null : personById(id);
  if (id === "new" || person) {
    S.panel = { person, form: formFor(person), busy: false, err: null };      // left: open tasks in the name of somebody switched off; asking: a question is open
    S.panel.orig = JSON.stringify(S.panel.form);
  }
  renderPanel();
  if (S.panel) askLeftTasks(S.panel);
}
/* Two administrators, one person. P.orig holds each box as it was when its typing began: that is what goes to the service as "was",
   and no reading moves it. What was not typed in follows the file; so does a box whose value on file has become what was typed. */
function followFile(P) {
  const seen = JSON.parse(P.orig), now = formFor(P.person);
  for (const k of Object.keys(now)) if (P.form[k] === seen[k] || P.form[k] === now[k]) P.form[k] = seen[k] = now[k];
  P.orig = JSON.stringify(seen);
}
const typedIn = (P) => { const seen = JSON.parse(P.orig); return Object.keys(seen).filter((k) => P.form[k] !== seen[k]); };
// The boxes somebody else has changed since their typing began: both values are shown, and Save waits for the choice.
function clashOf(P) {
  if (!P.person) return [];
  const seen = JSON.parse(P.orig), now = formFor(P.person);
  return typedIn(P).filter((k) => !sameText(now[k], seen[k]) && !sameText(now[k], P.form[k]));
}
function clashBox(P) {
  const list = clashOf(P), now = P.person && formFor(P.person), say = (v) => (typeof v === "boolean" ? tr(v ? "On" : "Off") : blank(v) ? tr("empty") : v);
  if (!list.length || P.held) return null;
  const settle = (mine) => {
    const seen = JSON.parse(P.orig);
    for (const k of list) { seen[k] = now[k]; if (!mine) P.form[k] = now[k]; }
    P.orig = JSON.stringify(seen); P.err = null;
    renderPanel();
  };
  return el("div", { class: "clash", id: "panel-clash", role: "group", "aria-labelledby": "clash-say" },
    el("p", { id: "clash-say", text: tr("Somebody else has changed the same thing meanwhile. Choose what is to stand.") }),
    list.map((k) => el("dl", { class: "clash-row" }, el("div", { class: "lbl", text: tr({ role: "Role", rep: "Sales rep name in the CRM", sells: "Sells" }[k]) }),
      el("div", {}, el("dt", { text: tr("On file now") }), " ", el("dd", { text: say(now[k]) })), " ", el("div", {}, el("dt", { text: tr("You typed") }), " ", el("dd", { text: say(P.form[k]) })))),
    el("div", { class: "part-act" }, el("button", { type: "button", class: "btn", id: "clash-mine", onclick: () => settle(true), text: tr("Keep what I typed") }),
      el("button", { type: "button", class: "btn", id: "clash-file", onclick: () => settle(false), text: tr("Take what is on file") })));
}
// The snapshot was read again: what was not touched in the card follows it, what is typed stays. A card whose person stands
// differently is drawn again; a passcode on show in it stays (renderPanel).
function panelFollow() {
  const P = S.panel, id = route().name === "people" ? route().id : null;
  if (!P) { if (id) panelFor(id); return; }
  if (!P.person) return;
  const p = personById(P.person.person_id), was = JSON.stringify(P.person);
  if (!p) return;
  P.person = p;
  if (P.busy) return;                              // the answer to its save decides
  followFile(P);
  if (JSON.stringify(p) !== was) renderPanel(); else historyFollow();      // history.js: its lines may be new all the same
}
// What holds the card has changed (saving.js): a change of this person is on its way, not known, or answered.
function cardHeld() { const P = S.panel; if (P && P.held !== (P.busy || !!S.saves[P.person ? personKey(P.person.person_id) : "add"])) renderPanel(); }
// A person who is switched off may still have open tasks in their name (switched off before the hand-over existed, or a
// save in the tracker that crossed the switch-off). Asked when their panel opens; the answer adds a quiet button. A
// failed question adds nothing. The panel is not redrawn for it (a passcode may be on show).
async function askLeftTasks(P) {
  const p = P && P.person;
  if (!p || p.active || isMe(p)) return;
  let t;
  try { t = await api("tasks_of", { person_id: p.person_id }); } catch (e) { return; }
  if (S.panel !== P || S.locked || !P.person || P.person.active) return;
  P.left = (Number(t.owns) || 0) + (Number(t.helps) || 0) > 0;
  const box = $("#switch-box .part-act");
  if (P.left && box && !$("#panel-handover")) box.append(handOverBtn());
}
const handOverBtn = () => el("button", { type: "button", class: "btn quiet", id: "panel-handover", disabled: S.panel && (S.panel.asking || S.panel.held) ? true : null, onclick: () => switchOff(true), text: tr("Hand over open tasks") });
// Close and Escape: what is typed is asked about, what is on its way is waited for.
function leavePanel() { if (S.panel) leaveThen(closePanel); }
function closePanel() {
  const id = S.panel && S.panel.person && S.panel.person.person_id;
  S.panel = null;
  putAddr(addr(route().name));
  focusCard(id ? '#who-list li[data-id="' + CSS.escape(id) + '"] .person-open' : "#add-person");
  const a = document.activeElement;
  if (a && a.matches(".person-open")) a.scrollIntoView({ block: "nearest", behavior: "instant" });       // far down the list: in sight again
}
// The focus is never left on nothing: after a change it goes to the control named here, else to the card's heading, the chosen row, Add.
const focusLost = () => { const a = document.activeElement; return !a || a === document.body || a.localName === "main"; };
function focusCard(sel) {
  if (S.locked || !focusLost()) return;
  for (const s of [sel, "#panel-title", "#who-list [aria-current]", "#who", "#add-person"]) {
    const n = s && $(s);
    if (n && !n.disabled && n.getClientRects().length) { n.focus({ preventScroll: true }); return; }
  }
}
// The card of the person the address names, in its place beside the list. The box in use keeps the focus and the caret; a control that is
// held meanwhile (Save, while it saves) has it back when it is free, and until then the heading has it.
let panelDrawn = null, panelWants = null;
function renderPanel() {
  const one = route().name === "people" ? $("#one") : null, P = S.panel;
  if (!one || S.locked) return;
  const onTitle = document.activeElement && document.activeElement.id === "panel-title";
  const place = focusTake(one), wasDrawing = drawing, shown = codeKept(P);        // codes.js: a passcode on show stays with its card
  if (panelDrawn !== P) panelWants = null;
  const back = !place || panelDrawn !== P ? null : onTitle ? panelWants : place;
  panelDrawn = P;
  drawing = true;
  one.replaceChildren(P ? panelBox(P) : nobody());
  codeBack(shown);
  if (place && place.hold) place.hold.remove();
  if (place && P) { if (back && focusGive(one, back)) panelWants = null; else { panelWants = back; focusCard(); } }
  drawing = wasDrawing;
  rowSight();                                      // people.js
}
// a group of the card: its name on a tinted line, and what it holds
const part = (cls, id, name, ...kids) => el("section", { class: "part " + cls, id, "aria-labelledby": id + "-h" }, el("h3", { class: "part-head", id: id + "-h", text: name }), el("div", { class: "part-body" }, kids));
function panelBox(P) {
  const p = P.person, f = P.form, adding = !p, key = adding ? "add" : personKey(p.person_id), unsure = unsureAt(key);
  // held while what was pressed is on its way, and until it is known when the answer was lost
  const held = P.held = P.busy || !!S.saves[key], off = held ? true : null;
  const clash = el("div", { id: "clash-host" }, clashBox(P)), foot = el("div", { class: "part-act form-foot" });
  // Save waits for something typed, and for the choice in a clash; Cancel is there while something is typed
  const touch = () => {
    const typed = !adding && panelDirty(), save = $("#panel-save"), cancel = $("#panel-cancel");
    if (save) save.disabled = P.held || (!adding && (!typed || clashOf(P).length > 0));
    if (typed && !cancel) foot.append(cancelBtn()); else if (!typed && cancel) cancel.remove();
    if (clash.firstChild || clashOf(P).length) clash.replaceChildren(clashBox(P) || "");
  };
  const cancelBtn = () => el("button", { type: "button", class: "btn quiet", id: "panel-cancel", onclick: () => { dropTyping(); }, text: tr("Cancel") });
  const field = (label, input, hint) => el("label", { class: "field" }, el("span", { class: "lbl", text: label }), input, hint ? el("span", { class: "small hint", text: hint }) : null);
  const role = field(tr("Role"), el("input", { type: "text", id: "p-role", disabled: off, maxlength: "80", value: f.role, autocomplete: "off", oninput: (e) => { f.role = e.target.value; touch(); } }));
  const rep = field(tr("Sales rep name in the CRM"), el("input", { type: "text", id: "p-rep", disabled: off, maxlength: "40", value: f.rep, autocomplete: "off", oninput: (e) => { f.rep = e.target.value; touch(); } }),
    tr("The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep."));
  // "Sells": a tick box, part of the form, saved with Save or Add
  const word = el("span", { class: "small tick-word", text: tr(f.sells ? "On" : "Off") });
  const sells = el("button", { type: "button", class: "tick", id: "p-sells", disabled: off, "aria-pressed": f.sells ? "true" : "false",
    onclick: () => { f.sells = !f.sells; sells.setAttribute("aria-pressed", f.sells ? "true" : "false"); word.textContent = tr(f.sells ? "On" : "Off"); touch(); } },
    el("span", { class: "tick-l" }, el("span", { class: "row-name", text: tr("Sells") }), el("span", { class: "small", text: tr("They are on the lists where a seller is chosen: the till, client owners, targets.") })),
    el("span", { class: "tick-r" }, word, el("span", { class: "tick-box", "aria-hidden": "true", html: '<svg viewBox="0 0 20 20" width="16" height="16"><path d="m4 10.5 4 4 8-9" fill="none" stroke="currentColor" stroke-width="2"/></svg>' })));
  const err = [el("p", { class: "form-err" + (P.err === tr(CHANGED) && clashOf(P).length ? " sr-only" : ""), id: "panel-err", role: "alert", hidden: P.err ? null : true, text: P.err || "" }), unsure && (adding || unsureOf(key, "form")) ? unsureBox("snap", "panel-unsure") : null];
  let body;
  if (adding) {
    const name = el("input", { type: "text", id: "p-name", disabled: off, maxlength: "60", value: f.name, autocomplete: "off", oninput: (e) => { f.name = e.target.value; touch(); markInvalid(e.target, false); } });
    foot.append(el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: off, text: tr(P.busy ? "Adding…" : "Add") }));
    body = el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); addPerson(); } },
      part("part-form", "part-form", tr("Details"),
        field(tr("Name"), name, tr("The name cannot be changed later: it goes on this person's tickets, tasks and notes.")),
        el("div", { class: "fields" }, role, rep), sells,
        el("p", { class: "notice", id: "add-note", text: tr("A passcode is generated for them. They start without any right: give them their rights one by one in Rights.") }),
        err, foot));
  } else {
    const mine = isMe(p), lostState = unsureOf(key, "active"), rights = { n: rightsOn(p), m: rightKeys().length }, none = p.active && !rights.n, first = !p.active && p.passcode === "none";
    foot.append(el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: held || !panelDirty() || clashOf(P).length ? true : null, text: tr(P.saving ? "Saving…" : "Save") }));
    if (!held && panelDirty()) foot.append(cancelBtn());
    const past = historyBox(p.person_id);          // history.js: this person's own lines, a group like the others; nothing while it has none to show
    body = [
      el("div", { class: "person-top" },
        el("div", { class: "person-meta panel-tags" },
          el("span", { class: "tag " + (p.active && !lostState ? "info" : "line"), id: "p-state", text: lostState ? tr("Not known") : p.active ? tr("Active") : LANG === "ru" ? "Отключён" : "Switched off" }),       // the group's word is for several
          mine ? el("span", { class: "tag info", text: tr("This is you") }) : null,
          p.test ? el("span", { class: "tag line", text: tr("Test login") }) : null,
          el("span", { class: "tag " + (p.passcode === "viewable" ? "info" : "line"), text: tr(passcodeTag(p)) }),
          el("span", { class: "meta-bit", text: p.last_login ? tr("Last sign-in {d}", { d: fmtDate(p.last_login) }) : tr("No sign-in on record") })),
        el("div", { class: "person-rights" }, none ? el("span", { class: "small", id: "no-rights", text: tr("No right yet: every tool is closed to them.") }) : null,
          el("a", { class: "btn" + (none ? " primary" : ""), id: "panel-rights", href: addr("rights", p.person_id), onclick: linkGo, text: tr(none ? "Give rights" : "Rights: {n} of {m}", rights) }))),
      el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); savePerson(); } },
        part("part-form", "part-form", tr("Details"), el("div", { class: "fields" }, role, rep), sells, err, clash, foot)),
      part("pass-box", "pass-box", tr("Passcode"),
        unseenOf(p) ? el("p", { class: "notice", role: "alert", id: "pass-unseen", text: unseenSay(p) }) : null,
        el("p", { class: "small", id: "pass-state", text: passSay(p) }),
        el("div", { id: "pass-shown" }),
        el("div", { class: "part-act" },
          mayLook(p) ? el("button", { type: "button", class: "btn", id: "pass-show", onclick: showPasscode, text: tr("Show passcode") }) : null,
          el("button", { type: "button", class: "btn", id: "pass-new", onclick: newPasscode, disabled: S.passBusyFor[p.person_id] ? true : null, text: tr("New passcode") }))),
      mine ? null : part("switch-box", "switch-box", tr(p.active ? "Switch off" : "Switch on"),
        unsure && !unsureOf(key, "form") ? unsureBox("snap", "panel-unsure") : null,
        el("p", { class: "small", id: first ? "switch-first" : "switch-say", text: tr(first ? "Issue a passcode first: without one they cannot sign in." : p.active ? "They are signed out at once and cannot sign in. Their rights are kept, nothing is deleted."
          : "They can sign in again with their passcode and the rights they had.") }),
        el("div", { class: "part-act" },
          // without a passcode there is nothing to switch on: the service would refuse it, so nothing is asked
          el("button", { type: "button", class: "btn", id: "panel-switch", "aria-describedby": first ? "switch-first" : "switch-say", disabled: P.asking || held || first ? true : null, onclick: switchPerson, text: tr(p.active ? "Switch off" : "Switch on") }),
          !p.active && P.left ? handOverBtn() : null)),
      past,
    ];
  }
  return el("section", { id: "person-panel", class: "frame one", "aria-labelledby": "panel-title" },
    el("div", { class: "phead" },
      el("h2", { class: "h2", id: "panel-title", tabindex: "-1", text: adding ? tr("Add a person") : p.name }), adding ? null : rowBack(),
      el("button", { class: "btn quiet close", type: "button", id: "panel-close", "aria-label": tr("Close"), onclick: leavePanel, text: "×" })),
    body);
}
// Escape closes the card, unless something of the kit or a passcode lies over the page, or a box beside it is being used.
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.panel && !e.target.closest("#who-list") && !document.querySelector(".kit-confirm") && !$("#code-dialog") && !$("#pass-unknown") && !document.querySelector("#kit-menu")) leavePanel(); });
const sameText = (a, b) => String(a || "").trim() === String(b || "").trim();
const CHANGED = "Somebody else has changed this person. Look at it again.";      // the service's sentence, as sent
const panelFree = (P) => { P.busy = P.saving = false; };
function panelFail(P, why) { panelFree(P); if (S.panel !== P) { toast(refused(P.person ? tr("Details of {name}", { name: P.person.name }) : P.form.name.trim(), why), true); return; } P.err = why; if (P.person) followFile(P); renderPanel(); }
function savePerson() {
  const P = S.panel;
  if (!P || !P.person || P.busy || !panelDirty() || clashOf(P).length) return;
  const id = P.person.person_id, want = Object.assign({}, P.form), typed = typedIn(P), seen = JSON.parse(P.orig);
  // only what was changed goes, with what the form had seen: the service refuses when somebody else has changed the same meanwhile
  const person = { person_id: id, was: { role: seen.role || null, rep: seen.rep || null, sells: seen.sells } };
  for (const k of typed) person[k] = want[k];
  P.busy = P.saving = true; P.err = null;
  const run = saveRun({ key: personKey(id), about: "form", kind: "snap",
    send: () => api("save_person", { person }),
    stands: () => { const p = personById(id), now = p && formFor(p); return !!p && typed.every((k) => (k === "sells" ? now[k] === want[k] : sameText(now[k], want[k]))); },
    took: (r) => {
      if (r) putPerson(r.person);
      const p = personById(id);
      panelFree(P);
      toast(r ? tr("Saved.") : tr("It was saved."));
      if (S.panel === P) { P.person = p; P.form = formFor(p); P.orig = JSON.stringify(P.form); panelWants = null; renderPanel(); }
      renderAll();
      if (r) load("snap", true);
    },
    failed: (e, why) => { panelFail(P, why); if (e.raw === CHANGED) load("snap", true); },        // read again: the card shows both
    unsure: () => { panelFree(P); if (S.panel === P) renderPanel(); } });
  renderPanel();
  return run;
}
function addPerson() {
  const P = S.panel;
  if (!P || P.person || P.busy || S.saves.add) return;
  if (blank(P.form.name)) { P.err = tr("Give the person a name."); renderPanel(); markInvalid($("#p-name"), true); const n = $("#p-name"); if (n) n.focus(); return; }
  const person = { name: P.form.name, role: P.form.role, rep: P.form.rep, sells: P.form.sells }, name = person.name.trim();
  /* The answer was lost: is somebody of that name the one added now? Not when they were on the list before; not when the history says
     that somebody else added them since (the lost answer was the refusal then); and without a word in the history nobody knows. */
  const before = new Set(allPeople().map((p) => p.person_id)), seen = Math.max(0, ...S.doc.history.map((h) => Number(h.log_id) || 0));
  const named = () => allPeople().find((p) => sameText(p.name.toLowerCase(), name.toLowerCase())) || null;
  const adder = (p) => (S.doc.history.find((h) => h.action === "add" && h.person_id === p.person_id && Number(h.log_id) > seen) || {}).actor || null;
  const added = () => { const p = named(); return p && !before.has(p.person_id) && adder(p) === me().name ? p : null; };
  const taken = (why) => {
    const p = named(), who = p && adder(p);
    if (!p) return why;
    if (!who && !before.has(p.person_id)) return tr("There is a person with that name now. It is not known whether you added them or somebody else did. Look at their card.");
    return tr("There is already a person with that name.") + (who ? " " + tr("{who} added them.", { who }) : "");
  };
  P.busy = P.saving = true; P.err = null;
  const run = saveRun({ key: "add", kind: "snap",
    send: () => api("save_person", { person }),
    stands: () => !!added(),
    took: (r) => {
      if (r) putPerson(r.person);
      const p = r ? r.person : added(), code = r && typeof r.passcode === "string" ? r.passcode : "";
      panelFree(P);
      // nobody has seen the passcode: said here, and in their card until a new one is issued
      if (!code) unseenIs(p, "added");
      if (S.panel === P) { P.orig = JSON.stringify(P.form); if (route().name === "people") putAddr(addr("people", p.person_id)); else S.panel = null; }
      if (!code) toast(tr("{name} was added, but the answer was lost, so nobody has seen the passcode. Issue a new one.", { name: p.name }), true);
      renderAll();
      if (code) showCode(tr("Passcode for {name}", { name: p.name }), code, false, p);      // it says that they are added: a message would lie over its buttons
      if (r) load("snap", true);
    },
    failed: (e, why) => panelFail(P, mayBeSaved(e) ? taken(why) : why),
    unsure: () => { panelFree(P); if (S.panel === P) { P.err = tr("It is not known whether {name} was added.", { name }); renderPanel(); } } });
  renderPanel();
  return run;
}
// Switching on asks and saves through save_person. Switching off always goes through switchOff (the switch_off action).
async function switchPerson() {
  const P = S.panel;
  if (!P || !P.person) return;
  const p = P.person;
  if (p.active) return switchOff(false);
  if (P.asking || p.passcode === "none") return;
  flowLock(P, true);
  try { await switchOn(P, p); } finally { flowLock(P, false, "panel-switch"); }
}
async function switchOn(P, p) {
  const was = cardWas(P);
  const yes = await askOf(P, { title: tr("Switch {name} on?", { name: p.name }), body: [tr("They can sign in again with their passcode and the rights they had.")].concat(typedGoes()),
    changes: [{ label: tr("Access"), was: tr("switched off"), becomes: tr("switched on") }], ok: tr("Switch on"), lang: LANG });
  if (!yes || !(await cardFree(P, was))) return;
  await saveRun({ key: personKey(p.person_id), about: "active", kind: "snap",
    send: () => api("save_person", { person: { person_id: p.person_id, active: true } }),
    stands: () => { const x = personById(p.person_id); return !!x && x.active; },
    took: (r) => switchSaid(P, r, tr("{name} is switched on.", { name: p.name })),
    failed: (e, why) => switchFail(tr("Switching on {name}", { name: p.name }), why), unsure: () => { if (S.panel === P) renderPanel(); } });
}
// A person was switched on or off, or their tasks were handed over: said, and the card is closed.
function switchSaid(P, r, text) {
  if (r) putPerson(r.person);
  toast(savedSay(r, text));
  if (S.panel === P) { P.orig = JSON.stringify(P.form); closePanel(); }
  renderAll();
  if (r) load("snap", true);
}
// The card closes after it, and what is typed in it goes: said in the question.
const typedGoes = () => (panelDirty() ? [tr("What you typed in the card is not saved and will be dropped.")] : []);
// After a yes: a save of this person that is still on its way is waited for. Not known, or refused (also while the question stood; was: how
// it was before the question): nothing is switched, and that is said.
const cardKey = (P) => (P.person ? personKey(P.person.person_id) : "");
const cardWas = (P) => ({ fails: saveFails, held: !!S.saves[cardKey(P)] });
async function cardFree(P, was) {
  const key = cardKey(P);
  if (S.saves[key]) await queue;
  if (S.panel !== P || S.locked) return false;
  if (!S.saves[key] && (!was.held || saveFails === was.fails)) return true;
  toast(refused(P.person.name, tr("Nothing was switched: what you saved just before did not go through, or it is not known. Look at the card first.")), true);
  return false;
}
function switchFail(what, why) { toast(refused(what, why), true); renderPanel(); renderAll(); }
// Switch a person off, or (already: they are off) hand over what is still in their name. First the counts of their open
// tasks. None: the plain question. Tasks they own: the question also asks who takes them (a required pick; "Leave
// unassigned" is one of the answers), and says what the taker cannot see. Tasks they only help on need no taker: the
// question lists that the helper is removed. Then one switch_off call does it all.
const NO_TAKER = "none";
// "Switch off" / "Switch on" and "Hand over open tasks" are disabled from the click until the whole flow has ended (the
// counts, the question, the call), so a second tap during a slow answer starts nothing; a redrawn panel keeps them
// disabled (P.asking). Cancel and an error enable them again, and the button that was pressed gets the focus back when
// the closing question could not give it to a disabled button.
function flowLock(P, on, id) {
  P.asking = on;
  if (S.panel !== P) return;
  for (const b of document.querySelectorAll("#panel-switch, #panel-handover")) b.disabled = on || P.held || (b.id === "panel-switch" && !P.person.active && P.person.passcode === "none");
  if (on || !id) return;
  const b = $("#" + id), a = document.activeElement;
  if (b && (!a || a === document.body || a === $("main, [role=main]"))) b.focus({ preventScroll: true });
}
async function switchOff(already) {
  const P = S.panel;
  if (!P || !P.person || P.asking) return;
  flowLock(P, true);
  try { await switchOffFlow(P, already); } finally { flowLock(P, false, already ? "panel-handover" : "panel-switch"); }
}
// What becomes of the browsers that are remembered under their name; a service from before does not say, then neither does the page.
Object.assign(PL, {
  kept: { en: ["browser stays remembered, a colleague uses it too.", "browsers stay remembered, colleagues use them too."], ru: ["браузер останется в списке: им пользуется и коллега.", "браузера останутся в списке: ими пользуются и коллеги.", "браузеров останутся в списке: ими пользуются и коллеги."] },
  forgotten: { en: ["browser is forgotten; the next sign-in on it counts as new.", "browsers are forgotten; the next sign-in on them counts as new."], ru: ["браузер будет забыт: следующий вход на нём считается новым.", "браузера будут забыты: следующий вход на них считается новым.", "браузеров будут забыты: следующий вход на них считается новым."] },
});
const browsersSaid = (t) => [[t.devices_kept, "kept"], [t.devices_gone, "forgotten"]].filter(([n]) => Number(n) > 0).map(([n, key]) => pl(Number(n), key));
async function switchOffFlow(P, already) {
  const p = P.person, what = tr(already ? "Open tasks of {name}" : "Switching off {name}", { name: p.name });
  let t;
  try { t = await api("tasks_of", { person_id: p.person_id }); }
  catch (e) { toast(refused(what, e.message), true); return; }
  if (S.panel !== P || S.locked) return;
  const owns = Number(t.owns) || 0, helps = Number(t.helps) || 0;
  if (already && !owns && !helps) {                // handed over meanwhile: nothing to ask
    P.left = false;
    const b = $("#panel-handover"); if (b) b.remove();
    toast(tr("{name} has no open tasks left.", { name: p.name }));
    return;
  }
  const takers = takersFor(p);
  const nameOf = (v) => (v === NO_TAKER ? tr("unassigned") : (takers.find((x) => x.person_id === v) || {}).name || "");
  const rows = (v) => [
    already ? null : { label: tr("Access"), was: tr("switched on"), becomes: tr("switched off") },
    owns ? (v ? { label: tr("Open tasks ({n})", { n: owns }), was: p.name, becomes: nameOf(v) } : { label: tr("Open tasks ({n})", { n: owns }), becomes: p.name }) : null,
    helps ? { label: tr("Helper on {t}", { t: pl(helps, "onTasks") }), becomes: tr("removed") } : null,
  ].filter(Boolean);
  const ask = {
    title: tr(already ? "Hand over {name}'s open tasks?" : "Switch {name} off?", { name: p.name }),
    body: [tr(already ? "They are switched off, and these tasks are still in their name."
      : "They are signed out at once and cannot sign in. Their rights are kept, and their name stays on tickets, tasks and notes.")].concat(already ? [] : browsersSaid(t), typedGoes()),
    ok: tr(already ? "Hand over" : "Switch off"), danger: !already, lang: LANG,
  };
  const was = cardWas(P);
  let take = null;
  if (owns) {
    const v = await askOf(P, Object.assign(ask, { changes: rows,
      choice: { label: tr("Who takes their open tasks?"),
        options: takers.map((x) => ({ value: x.person_id, label: x.name })).concat([{ value: NO_TAKER, label: tr("Leave unassigned") }]),
        // what the chosen person cannot see stays unassigned: said before anything happens. A failed question says nothing.
        onChange: async (v) => {
          if (!v || v === NO_TAKER) return "";
          try {
            const c = await api("tasks_of", { person_id: p.person_id, take_id: v });
            return Number(c.cannot_see) > 0 ? tr("{taker} cannot see {n} of them; those are left unassigned.", { taker: nameOf(v), n: Number(c.cannot_see) }) : "";
          } catch (e) { return ""; }
        } } }));
    if (v === false) return;                       // false alone is Cancel (see ui/confirm.js)
    take = v === NO_TAKER ? null : v;
  } else if (!(await askOf(P, Object.assign(ask, { changes: rows("") })))) return;
  if (!(await cardFree(P, was))) return;
  const body = { person_id: p.person_id };
  if (take) body.take_id = take;
  await saveRun({ key: personKey(p.person_id), about: already ? "tasks" : "active", kind: "snap",
    send: () => api("switch_off", body),
    // a person who was off already: only their tasks can tell
    stands: async () => {
      if (!already) { const x = personById(p.person_id); return !!x && !x.active; }
      const t = await api("tasks_of", { person_id: p.person_id });
      return !Number(t.owns) && !Number(t.helps);
    },
    took: (r) => switchSaid(P, r, handOverSaid(p, already, take ? nameOf(take) : "", r || {})),
    failed: (e, why) => switchFail(what, why), unsure: () => { if (S.panel === P) renderPanel(); } });
}
// "{name} is switched off. 3 tasks moved to {taker}, 2 left unassigned." With no taker: "… 5 tasks left unassigned."
// For a person who was already off the first sentence is left out. A count of 0 is never said ("0 tasks moved to"):
// with nothing moved only the rest is said, and with nothing to say at all, "{name} has no open tasks left."
function handOverSaid(p, already, taker, r) {
  const moved = Number(r.moved) || 0, left = Number(r.unassigned) || 0, cleared = Number(r.helper_cleared) || 0;
  const said = already ? [] : [tr("{name} is switched off.", { name: p.name })];
  if (taker && moved) said.push(pl(moved, "moved") + " " + taker + (left ? ", " + pl(left, "left") : "") + ".");
  else if (left) said.push(pl(left, "tasksLeft") + ".");
  else if (already && cleared) said.push(tr("{name} is no longer a helper on {t}.", { name: p.name, t: pl(cleared, "onTasks") }));
  if (!said.length) said.push(tr("{name} has no open tasks left.", { name: p.name }));
  return said.join(" ");
}
