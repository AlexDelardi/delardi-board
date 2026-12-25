/* Delardi Access — card.js
   One person beside the list: the card, Add, switching on and off, handing over open tasks. Role, sales rep name and Sells are
   a form with a Save button; switching off and passcodes act at once, each after a question. A passcode on screen lives in the
   card's own nodes only, so the card is drawn again by renderPanel() alone, never by a reading (redraw.js). */
Object.assign(RU, {
  "{name} was added, but the answer was lost, so nobody has seen the passcode. Issue a new one.": "{name}: добавлен, но ответ потерян, и код доступа никто не видел. Выдайте новый код.",
  "It is not known whether {name} was added.": "Неизвестно, добавлен ли человек: {name}.",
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
// The snapshot was read again: what was not touched in the card follows it, what is typed stays. A card whose person stands
// differently is drawn again, unless a passcode is on show in it.
function panelFollow() {
  const P = S.panel, id = route().name === "people" ? route().id : null;
  if (!P) { if (id) panelFor(id); return; }
  if (!P.person) return;
  const p = personById(P.person.person_id), was = JSON.stringify(P.person);
  if (!p) return;
  P.person = p;
  if (P.busy) return;                              // the answer to its save decides
  const orig = JSON.parse(P.orig), now = formFor(p);
  for (const k of Object.keys(now)) if (P.form[k] === orig[k]) P.form[k] = now[k];
  P.orig = JSON.stringify(now);
  if (JSON.stringify(p) === was) return;
  if ($("#pass-shown") && $("#pass-shown").firstChild) P.paint(); else renderPanel();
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
  const box = $("#person-panel .switch-box");
  if (P.left && box && !$("#panel-handover")) box.append(handOverBtn());
}
const handOverBtn = () => el("button", { type: "button", class: "btn quiet", id: "panel-handover", disabled: S.panel && (S.panel.asking || S.panel.held) ? true : null, onclick: () => switchOff(true), text: tr("Hand over open tasks") });
// Close and Escape: what is typed is asked about, what is on its way is waited for.
function leavePanel() { if (S.panel) leaveThen(closePanel); }
function closePanel() {
  const id = S.panel && S.panel.person && S.panel.person.person_id;
  S.panel = null;
  putAddr(addr(route().name));
  const back = id ? $('#who-list li[data-id="' + CSS.escape(id) + '"] .person-open') : $("#add-person");
  if (back && back.getClientRects().length && (!document.activeElement || document.activeElement === document.body)) back.focus({ preventScroll: true });
}
// The card of the person the address names, in its place beside the list. The box in use keeps the focus and the caret.
function renderPanel() {
  const one = route().name === "people" ? $("#one") : null, P = S.panel;
  if (!one || S.locked) return;
  const place = focusTake(one), wasDrawing = drawing;
  drawing = true;
  one.replaceChildren(P ? panelBox(P) : nobody());
  if (place) { if (place.hold) place.hold.remove(); focusGive(one, place); }
  drawing = wasDrawing;
}
function panelBox(P) {
  const p = P.person, f = P.form, adding = !p, key = adding ? "add" : personKey(p.person_id), unsure = unsureAt(key);
  // held while what was pressed is on its way, and until it is known when the answer was lost
  const held = P.held = P.busy || !!S.saves[key], off = held ? true : null;
  const touch = () => { const b = $("#panel-save"); if (b) b.disabled = P.held || (!adding && !panelDirty()); };
  const field = (label, input, hint) => el("label", { class: "field" }, el("span", { class: "lbl", text: label }), input, hint ? el("span", { class: "small hint", text: hint }) : null);
  const role = el("input", { type: "text", id: "p-role", disabled: off, maxlength: "80", value: f.role, autocomplete: "off", oninput: (e) => { f.role = e.target.value; touch(); } });
  const rep = el("input", { type: "text", id: "p-rep", disabled: off, maxlength: "40", value: f.rep, autocomplete: "off", oninput: (e) => { f.rep = e.target.value; touch(); } });
  // "Sells": a tick in the look of a right (a row with On / Off), part of the form, saved with Save or Add
  const sellsTag = el("span", { class: "tag " + (f.sells ? "act" : "line"), text: tr(f.sells ? "On" : "Off") });
  const sells = el("button", { type: "button", class: "cell row sells-row", id: "p-sells", disabled: off, "aria-pressed": f.sells ? "true" : "false",
    onclick: () => { f.sells = !f.sells; P.paint(); touch(); } },
    el("span", { class: "row-l" }, el("span", { class: "row-name", text: tr("Sells") }), el("span", { class: "small row-what", text: tr("They are on the lists where a seller is chosen: the till, client owners, targets.") })),
    sellsTag);
  // the boxes as the form has them, where the card itself is not drawn again
  P.paint = () => { role.value = f.role; rep.value = f.rep; sells.setAttribute("aria-pressed", f.sells ? "true" : "false"); sellsTag.className = "tag " + (f.sells ? "act" : "line"); sellsTag.textContent = tr(f.sells ? "On" : "Off"); };
  const err = [el("p", { class: "form-err", id: "panel-err", role: "alert", hidden: P.err ? null : true, text: P.err || "" }), unsure ? unsureBox("snap", "panel-unsure") : null];
  let body;
  if (adding) {
    const name = el("input", { type: "text", id: "p-name", disabled: off, maxlength: "60", value: f.name, autocomplete: "off", oninput: (e) => { f.name = e.target.value; touch(); markInvalid(e.target, false); } });
    body = el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); addPerson(); } },
      field(tr("Name"), name, tr("The name cannot be changed later: it goes on this person's tickets, tasks and notes.")),
      field(tr("Role"), role),
      field(tr("Sales rep name in the CRM"), rep, tr("The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.")),
      sells,
      el("p", { class: "small", text: tr("A passcode is generated for them. They start without any right: give them their rights one by one in Rights.") }),
      err,
      el("div", { class: "form-foot" }, el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: off, text: tr(P.busy ? "Adding…" : "Add") })));
  } else {
    const mine = isMe(p);
    const pass = el("div", { class: "pass-box", id: "pass-box" },
      el("span", { class: "lbl", text: tr("Passcode") }),
      S.unseen[p.person_id] ? el("p", { class: "notice", role: "alert", id: "pass-unseen", text: tr("{name} was added, but the answer was lost, so nobody has seen the passcode. Issue a new one.", { name: p.name }) }) : null,
      el("p", { class: "small", id: "pass-state", text: p.passcode === "viewable" ? tr("Set {d}. It can be looked up here; each look is recorded.", { d: fmtDate(p.passcode_set_at) })
        : p.passcode === "none" ? tr("This person has no passcode. Issue one before switching them on.")
        : tr("This passcode was set before this tool and cannot be shown. A new one can be issued.") }),
      el("div", { id: "pass-shown" }),
      el("div", { class: "pass-act" },
        p.passcode === "viewable" ? el("button", { type: "button", class: "btn", id: "pass-show", onclick: showPasscode, text: tr("Show passcode") }) : null,
        el("button", { type: "button", class: "btn", id: "pass-new", onclick: newPasscode, disabled: S.passBusyFor[p.person_id] ? true : null, text: tr("New passcode") })));
    body = [
      el("div", { class: "person-meta panel-tags" },
        el("span", { class: "tag " + (p.active && !unsure ? "info" : "line"), id: "p-state", text: tr(unsure ? "Not known" : p.active ? "Active" : "Switched off") }),
        mine ? el("span", { class: "tag info", text: tr("This is you.") }) : null,
        p.test ? el("span", { class: "tag line", text: tr("Test login") }) : null,
        el("span", { class: "tag " + (p.passcode === "viewable" ? "info" : "line"), text: tr(passcodeTag(p)) }),
        el("span", { class: "meta-bit", text: p.last_login ? tr("Last sign-in {d}", { d: fmtDate(p.last_login) }) : tr("No sign-in on record") })),
      el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); savePerson(); } },
        field(tr("Role"), role),
        field(tr("Sales rep name in the CRM"), rep, tr("The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.")),
        sells,
        err,
        el("div", { class: "form-foot" },
          el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: held || !panelDirty() ? true : null, text: tr(P.saving ? "Saving…" : "Save") }),
          el("a", { class: "btn", id: "panel-rights", href: addr("rights", p.person_id), onclick: linkGo, text: tr("See rights") + " · " + tr("{n} of {m} rights", { n: rightsOn(p), m: rightKeys().length }) }))),
      pass,
      mine ? null : el("div", { class: "switch-box" },
        el("button", { type: "button", class: "btn" + (p.active ? " danger" : ""), id: "panel-switch", disabled: P.asking || held ? true : null, onclick: switchPerson, text: tr(p.active ? "Switch off" : "Switch on") }),
        !p.active && P.left ? handOverBtn() : null),
    ];
  }
  return el("section", { id: "person-panel", class: "frame one", "aria-labelledby": "panel-title" },
    el("div", { class: "phead" },
      el("h2", { class: "h2", id: "panel-title", text: adding ? tr("Add a person") : p.name }),
      el("button", { class: "btn quiet close", type: "button", id: "panel-close", "aria-label": tr("Close"), onclick: leavePanel, text: "×" })),
    body);
}
// Escape closes the card, unless something of the kit or a passcode lies over the page, or a box beside it is being used.
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.panel && !e.target.closest("#who-list") && !document.querySelector(".kit-confirm") && !$("#code-dialog") && !$("#pass-unknown") && !document.querySelector("#kit-menu")) leavePanel(); });
const sameText = (a, b) => String(a || "").trim() === String(b || "").trim();
const panelFree = (P) => { P.busy = P.saving = false; };
function panelFail(P, why) { panelFree(P); if (S.panel !== P) { toast(why, true); return; } P.err = why; renderPanel(); }
function savePerson() {
  const P = S.panel;
  if (!P || !P.person || P.busy || !panelDirty()) return;
  const id = P.person.person_id, want = Object.assign({}, P.form);
  P.busy = P.saving = true; P.err = null;
  const run = saveRun({ key: personKey(id), kind: "snap",
    send: () => api("save_person", { person: { person_id: id, role: want.role, rep: want.rep, sells: want.sells } }),
    stands: () => { const p = personById(id); return !!p && sameText(p.role, want.role) && sameText(p.rep, want.rep) && !!p.sells === want.sells; },
    took: (r) => {
      if (r) putPerson(r.person);
      const p = personById(id);
      panelFree(P);
      toast(r ? tr("Saved.") : tr("It was saved."));
      if (S.panel === P) { P.person = p; P.form = formFor(p); P.orig = JSON.stringify(P.form); renderPanel(); }
      renderAll();
      if (r) load("snap", true);
    },
    failed: (e, why) => panelFail(P, why),
    unsure: () => { panelFree(P); if (S.panel === P) renderPanel(); } });
  renderPanel();
  return run;
}
function addPerson() {
  const P = S.panel;
  if (!P || P.person || P.busy || S.saves.add) return;
  if (blank(P.form.name)) { P.err = tr("Give the person a name."); renderPanel(); markInvalid($("#p-name"), true); const n = $("#p-name"); if (n) n.focus(); return; }
  const person = { name: P.form.name, role: P.form.role, rep: P.form.rep, sells: P.form.sells }, name = person.name.trim();
  const before = new Set(allPeople().map((p) => p.person_id));      // who was there already is not the one added now
  const added = () => allPeople().find((p) => !before.has(p.person_id) && p.name.toLowerCase() === name.toLowerCase()) || null;
  P.busy = P.saving = true; P.err = null;
  const run = saveRun({ key: "add", kind: "snap",
    send: () => api("save_person", { person }),
    stands: () => !!added(),
    took: (r) => {
      if (r) putPerson(r.person);
      const p = r ? r.person : added(), code = r && typeof r.passcode === "string" ? r.passcode : "";
      panelFree(P);
      // nobody has seen the passcode: said here, and in their card until a new one is issued
      if (!code) S.unseen[p.person_id] = true;
      if (S.panel === P) { P.orig = JSON.stringify(P.form); if (code) closePanel(); else if (route().name === "people") putAddr(addr("people", p.person_id)); else S.panel = null; }
      if (code) toast(tr("{name} is added.", { name: p.name }));
      else toast(tr("{name} was added, but the answer was lost, so nobody has seen the passcode. Issue a new one.", { name: p.name }), true);
      renderAll();
      if (code) showCode(tr("Passcode for {name}", { name: p.name }), code);
      if (r) load("snap", true);
    },
    failed: (e, why) => panelFail(P, why),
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
  if (P.asking) return;
  flowLock(P, true);
  try { await switchOn(P, p); } finally { flowLock(P, false, "panel-switch"); }
}
async function switchOn(P, p) {
  const yes = await askOf(P, { title: tr("Switch {name} on?", { name: p.name }), body: tr("They can sign in again with their passcode and the rights they had."),
    changes: [{ label: tr("Access"), was: tr("switched off"), becomes: tr("switched on") }], ok: tr("Switch on"), lang: LANG });
  if (!yes || S.panel !== P || S.saves[personKey(p.person_id)]) return;
  await saveRun({ key: personKey(p.person_id), kind: "snap",
    send: () => api("save_person", { person: { person_id: p.person_id, active: true } }),
    stands: () => { const x = personById(p.person_id); return !!x && x.active; },
    took: (r) => switchSaid(P, r, tr("{name} is switched on.", { name: p.name })),
    failed: (e, why) => switchFail(why), unsure: () => { if (S.panel === P) renderPanel(); } });
}
// A person was switched on or off, or their tasks were handed over: said, and the card is closed.
function switchSaid(P, r, text) {
  if (r) putPerson(r.person);
  toast(savedSay(r, text));
  if (S.panel === P) { P.orig = JSON.stringify(P.form); closePanel(); }
  renderAll();
  if (r) load("snap", true);
}
function switchFail(why) { toast(why, true); renderPanel(); renderAll(); }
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
  for (const b of document.querySelectorAll("#panel-switch, #panel-handover")) b.disabled = on || P.held;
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
async function switchOffFlow(P, already) {
  const p = P.person;
  let t;
  try { t = await api("tasks_of", { person_id: p.person_id }); }
  catch (e) { toast(e.message, true); return; }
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
    body: tr(already ? "They are switched off, and these tasks are still in their name."
      : "They are signed out at once and cannot sign in. Their rights are kept, and their name stays on tickets, tasks and notes."),
    ok: tr(already ? "Hand over" : "Switch off"), danger: !already, lang: LANG,
  };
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
  if (S.panel !== P || S.locked || S.saves[personKey(p.person_id)]) return;
  const body = { person_id: p.person_id };
  if (take) body.take_id = take;
  await saveRun({ key: personKey(p.person_id), kind: "snap",
    send: () => api("switch_off", body),
    // a person who was off already: only their tasks can tell
    stands: async () => {
      if (!already) { const x = personById(p.person_id); return !!x && !x.active; }
      const t = await api("tasks_of", { person_id: p.person_id });
      return !Number(t.owns) && !Number(t.helps);
    },
    took: (r) => switchSaid(P, r, handOverSaid(p, already, take ? nameOf(take) : "", r || {})),
    failed: (e, why) => switchFail(why), unsure: () => { if (S.panel === P) renderPanel(); } });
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
