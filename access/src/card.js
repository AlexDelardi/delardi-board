/* Delardi Access — card.js
   One person: the card, Add, switching on and off, handing over open tasks. */
/* ------------------------------------------------------------ person panel
   One panel to add a person and to change one. Role and sales rep name are a form with a Save button; switching off
   and passcodes act at once, each after a question. A passcode on screen lives in the panel's own nodes only. */
async function openPerson(id) {
  if (S.panel && !(await kitUnsavedAsk(LANG))) return;
  if (id) {
    const p = allPeople().find((x) => x.person_id === id);
    if (!p) return;
    S.panel = { person: p, form: { role: p.role || "", rep: p.rep || "", sells: !!p.sells }, busy: false, err: null, dirty: false };
  } else {
    S.panel = { person: null, form: { name: "", role: "", rep: "", sells: false, copy_from: "" }, busy: false, err: null, dirty: false };
  }
  S.panel.orig = JSON.stringify(S.panel.form);
  renderPanel();
  askLeftTasks(S.panel);
}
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
const handOverBtn = () => el("button", { type: "button", class: "btn quiet", id: "panel-handover", disabled: S.panel && S.panel.asking ? true : null, onclick: () => switchOff(true), text: tr("Hand over open tasks") });
// Close, Escape and the scrim: the unsaved question first.
async function leavePanel() {
  if (!S.panel || !(await kitUnsavedAsk(LANG))) return;
  closePanel();
}
function closePanel() {
  S.panel = null;
  const h = $("#person-panel"); if (h) h.remove();
}
function renderPanel() {
  const old = $("#person-panel");
  if (old) old.remove();
  const P = S.panel;
  if (!P || S.locked) return;
  const p = P.person, f = P.form, adding = !p;
  const touch = () => { P.dirty = true; const b = $("#panel-save"); if (b) b.disabled = false; };
  const field = (label, input, hint) => el("label", { class: "field" }, el("span", { class: "lbl", text: label }), input, hint ? el("span", { class: "small hint", text: hint }) : null);
  const role = el("input", { type: "text", id: "p-role", maxlength: "80", value: f.role, autocomplete: "off", oninput: (e) => { f.role = e.target.value; touch(); } });
  const rep = el("input", { type: "text", id: "p-rep", maxlength: "40", value: f.rep, autocomplete: "off", oninput: (e) => { f.rep = e.target.value; touch(); } });
  // "Sells": a tick in the look of a right (a row with On / Off), part of the form, saved with Save or Add
  const sellsTag = el("span", { class: "tag " + (f.sells ? "act" : "line"), text: tr(f.sells ? "On" : "Off") });
  const sells = el("button", { type: "button", class: "cell row sells-row", id: "p-sells", "aria-pressed": f.sells ? "true" : "false",
    onclick: (e) => { f.sells = !f.sells; touch(); e.currentTarget.setAttribute("aria-pressed", f.sells ? "true" : "false"); sellsTag.className = "tag " + (f.sells ? "act" : "line"); sellsTag.textContent = tr(f.sells ? "On" : "Off"); } },
    el("span", { class: "row-l" }, el("span", { class: "row-name", text: tr("Sells") }), el("span", { class: "small row-what", text: tr("They are on the lists where a seller is chosen: the till, client owners, targets.") })),
    sellsTag);
  const err = el("p", { class: "form-err", id: "panel-err", role: "alert", hidden: P.err ? null : true, text: P.err || "" });
  let body;
  if (adding) {
    const name = el("input", { type: "text", id: "p-name", maxlength: "60", value: f.name, autocomplete: "off", oninput: (e) => { f.name = e.target.value; touch(); markInvalid(e.target, false); } });
    const copy = el("select", { id: "p-copy", onchange: (e) => { f.copy_from = e.target.value; touch(); } },
      [el("option", { value: "", text: tr("Nobody: no rights") })].concat(activePeople().map((x) => el("option", { value: x.person_id, selected: f.copy_from === x.person_id ? true : null, text: x.name }))));
    body = el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); addPerson(); } },
      field(tr("Name"), name, tr("The name cannot be changed later: it goes on this person's tickets, tasks and notes.")),
      field(tr("Role"), role),
      field(tr("Sales rep name in the CRM"), rep, tr("The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.")),
      sells,
      field(tr("Start with the rights of"), copy),
      el("p", { class: "small", text: tr("A passcode is generated for them.") }),
      err,
      el("div", { class: "form-foot" }, el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: P.busy ? true : null, text: tr(P.busy ? "Adding…" : "Add") })));
  } else {
    const mine = isMe(p);
    const pass = el("div", { class: "pass-box", id: "pass-box" },
      el("span", { class: "lbl", text: tr("Passcode") }),
      el("p", { class: "small", id: "pass-state", text: p.passcode === "viewable" ? tr("Set {d}. It can be looked up here; each look is recorded.", { d: fmtDate(p.passcode_set_at) })
        : p.passcode === "none" ? tr("This person has no passcode. Issue one before switching them on.")
        : tr("This passcode was set before this tool and cannot be shown. A new one can be issued.") }),
      el("div", { id: "pass-shown" }),
      el("div", { class: "pass-act" },
        p.passcode === "viewable" ? el("button", { type: "button", class: "btn", id: "pass-show", onclick: showPasscode, text: tr("Show passcode") }) : null,
        el("button", { type: "button", class: "btn", id: "pass-new", onclick: newPasscode, disabled: S.passBusyFor[p.person_id] ? true : null, text: tr("New passcode") })));
    body = [
      el("div", { class: "person-meta panel-tags" },
        el("span", { class: "tag " + (p.active ? "info" : "line"), id: "p-state", text: tr(p.active ? "Active" : "Switched off") }),
        mine ? el("span", { class: "tag info", text: tr("This is you.") }) : null,
        p.test ? el("span", { class: "tag line", text: tr("Test login") }) : null,
        el("span", { class: "meta-bit", text: p.last_login ? tr("Last sign-in {d}", { d: fmtDate(p.last_login) }) : tr("No sign-in on record") })),
      el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); savePerson(); } },
        field(tr("Role"), role),
        field(tr("Sales rep name in the CRM"), rep, tr("The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.")),
        sells,
        err,
        el("div", { class: "form-foot" },
          el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: P.busy || !P.dirty ? true : null, text: tr(P.busy ? "Saving…" : "Save") }),
          el("a", { class: "btn", id: "panel-rights", href: "#/rights", onclick: (e) => linkGo(e, () => { S.who = p.person_id; closePanel(); }), text: tr("See rights") + " · " + tr("{n} of {m} rights", { n: rightsOn(p), m: rightKeys().length }) }))),
      pass,
      mine ? null : el("div", { class: "switch-box" },
        el("button", { type: "button", class: "btn" + (p.active ? " danger" : ""), id: "panel-switch", disabled: P.asking ? true : null, onclick: switchPerson, text: tr(p.active ? "Switch off" : "Switch on") }),
        !p.active && P.left ? handOverBtn() : null),
    ];
  }
  const host = el("div", { id: "person-panel", class: "panel-wrap" },
    el("div", { class: "panel-scrim", onclick: leavePanel }),
    el("section", { class: "panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "panel-title" },
      el("div", { class: "panel-head" },
        el("h2", { class: "h2", id: "panel-title", text: adding ? tr("Add a person") : p.name }),
        el("button", { class: "btn subtle close", type: "button", id: "panel-close", "aria-label": tr("Close"), onclick: leavePanel, text: "×" })),
      body));
  document.body.appendChild(host);
  if (adding && !touchDevice()) setTimeout(() => { const n = $("#p-name"); if (n && !n.value) n.focus(); }, 30);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.panel && !document.querySelector(".kit-confirm") && !$("#code-dialog") && !$("#pass-unknown") && !document.querySelector("#kit-menu")) leavePanel(); });
function panelFail(P, e) { if (S.panel !== P) return; P.busy = false; P.err = e.message; renderPanel(); }
async function savePerson() {
  const P = S.panel;
  if (!P || !P.person || P.busy) return;
  P.busy = true; P.err = null; renderPanel();
  try {
    const r = await api("save_person", { person: { person_id: P.person.person_id, role: P.form.role, rep: P.form.rep, sells: P.form.sells } });
    putPerson(r.person);
    toast(tr("Saved."));
    if (S.panel === P) { P.busy = false; P.dirty = false; P.person = r.person; P.form = { role: r.person.role || "", rep: r.person.rep || "", sells: !!r.person.sells }; P.orig = JSON.stringify(P.form); renderPanel(); }
    loadDoc(true);
  } catch (e) { panelFail(P, e); }
}
async function addPerson() {
  const P = S.panel;
  if (!P || P.person || P.busy) return;
  if (blank(P.form.name)) { P.err = tr("Give the person a name."); renderPanel(); markInvalid($("#p-name"), true); const n = $("#p-name"); if (n) n.focus(); return; }
  P.busy = true; P.err = null; renderPanel();
  try {
    const person = { name: P.form.name, role: P.form.role, rep: P.form.rep, sells: P.form.sells };
    if (P.form.copy_from) person.copy_from = P.form.copy_from;
    const tok = S.token;
    const r = await api("save_person", { person });
    if (gone(tok)) return;                         // locked while the answer was on its way: the passcode is not shown
    putPerson(r.person);
    if (S.panel === P) closePanel();
    toast(tr("{name} is added.", { name: r.person.name }));
    renderAll();
    showCode(tr("Passcode for {name}", { name: r.person.name }), r.passcode);
    loadDoc(true);
  } catch (e) { panelFail(P, e); }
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
  const yes = await kitConfirm({ title: tr("Switch {name} on?", { name: p.name }), body: tr("They can sign in again with their passcode and the rights they had."),
    changes: [{ label: tr("Access"), was: tr("switched off"), becomes: tr("switched on") }], ok: tr("Switch on"), lang: LANG });
  if (!yes || S.panel !== P) return;
  try {
    const r = await api("save_person", { person: { person_id: p.person_id, active: true } });
    putPerson(r.person);
    toast(tr("{name} is switched on.", { name: p.name }));
    if (S.panel === P) closePanel();
    renderAll();
    loadDoc(true);
  } catch (e) { toast(e.message, true); }
}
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
  for (const b of document.querySelectorAll("#panel-switch, #panel-handover")) b.disabled = on;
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
    const v = await kitConfirm(Object.assign(ask, { changes: rows,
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
  } else if (!(await kitConfirm(Object.assign(ask, { changes: rows("") })))) return;
  if (S.panel !== P || S.locked) return;
  try {
    const body = { person_id: p.person_id };
    if (take) body.take_id = take;
    const r = await api("switch_off", body);
    putPerson(r.person);
    toast(handOverSaid(p, already, take ? nameOf(take) : "", r));
    if (S.panel === P) closePanel();
    renderAll();
    loadDoc(true);
  } catch (e) { toast(e.message, true); }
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
