/* Delardi Access — devices.js
   The browsers remembered from earlier sign-ins: a table that turns into a block for each in a narrow frame (css/devices.css).
   A name is changed in the row itself: Edit opens a field with Save and Cancel beside it. Enter saves, Escape cancels; leaving the
   field does neither, and what is typed stays until it is saved or dropped: another row's Edit, Forget, "Refresh" and every way out
   ask first (deviceDirty, saving.js). An empty name goes back to what the browser says. What is typed is in S.devices (editing: which
   row, typed: the text), so that the list may be read and drawn again under it; while it is saved the field is held.
   Names and labels are written by people and browsers, so they only ever go onto the page as text. */
Object.assign(RU, {
  "{name}: the new name is not saved.": "{name}: новое название не сохранено.", "{name}: the new name, {want}, is not saved.": "{name}: новое название, {want}, не сохранено.",
  "This device": "Это устройство", "the device": "устройство",
  "You are using it now. Its next sign-in will count as a new device.": "Вы сейчас работаете с него. Следующий вход с него будет считаться новым устройством.",
});
const deviceTitle = (d) => (blank(d.name) ? d.label : d.name) || tr("the device");
const deviceNamed = (d) => deviceTitle(d) + " (#" + d.id + ")";      // the number is the one the notices use ("… remembered device (#12) …")
const deviceKey = (d) => "device|" + d.id;
const deviceById = (id) => (S.devices.data || []).find((x) => x.id === id) || null;
const deviceName = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 40).trim();      // what the service makes of a name (dev_rename)
/* ------------------------------------------------------------- this device
   Which of them this browser is. Its marker (kept by the home page's sign-in) goes to the service when Devices opens, and a number
   comes back; the marker goes nowhere else. No marker, the service from before, an error: no row is marked, and nothing is said.
   An error is tried again with the next reading of the list. */
const isMine = (d) => !!S.devices.mine && S.devices.mine === d.id;
async function askMine() {
  const st = S.devices, token = S.token, marker = kitHubGet("delardi_device") || "";
  if (st.mine !== undefined || st.mineBusy || st.mineAt === st.at || !/^[0-9a-f]{64}$/i.test(marker)) return;
  st.mineBusy = true; st.mineAt = st.at;
  let id;
  try { id = Number((await api("this_device", { marker })).id) || null; } catch (e) { if (e.status === 400) id = null; }
  if (gone(token) || S.devices !== st) return;
  st.mineBusy = false; st.mine = id;
  if (id && route().name === "devices") renderAll();
}
/* --------------------------------------------------------------- the name */
// May what is typed in a row go? The kit's question, when there is something. → a promise of true / false
async function nameMayGo() {
  if (!deviceDirty()) return true;
  if (!(await kitUnsavedAsk(LANG)) || S.locked) return false;
  dropTyping();
  return true;
}
// The keyboard goes on at the row's Edit, unless the person is somewhere else by now.
function toEdit(id) {
  const b = $('#devices tr[data-id="' + id + '"] .dev-edit');
  if (b && !b.disabled && focusLost()) b.focus({ preventScroll: true });
}
async function editName(d) {
  const st = S.devices;
  if (S.saves[deviceKey(d)] || st.editing === d.id) return;
  if (deviceDirty() && !(await nameMayGo())) return;                 // nothing typed: no waiting, or an iPad keeps its keyboard down
  const x = deviceById(d.id);
  if (!x || S.saves[deviceKey(d)]) return;
  st.editing = d.id; st.typed = x.name || ""; st.editErr = null;
  renderAll();
  const i = $("#dev-input");
  if (i) { i.focus(); i.select(); }
}
function dropName(d) {
  if (S.devices.editing !== d.id) return;
  S.devices.editing = null;
  renderAll(); toEdit(d.id);
}
function saveName(d) {
  const st = S.devices, x = deviceById(d.id) || d;
  if (st.editing !== d.id) return;
  if (deviceName(st.typed) === (x.name || "")) { dropName(d); return; }
  st.editing = null;
  renameDevice(x, st.typed);
  renderAll();
}
// Saved, the new name stands there. Refused or not on file: the field is open again with what was typed, and the reason under it;
// from another screen, or when another row is open by then, it is said in a message, with the name that was typed.
const notNamed = (d, want) => (want ? tr("{name}: the new name, {want}, is not saved.", { name: deviceNamed(d), want }) : tr("{name}: the new name is not saved.", { name: deviceNamed(d) }));
function renameDevice(d, name) {
  const want = deviceName(name), done = () => { renderAll(); toEdit(d.id); load("devices", true); };
  const again = (why) => {
    const st = S.devices, row = route().name === "devices" && deviceById(d.id) && (st.editing === null || st.editing === d.id);
    if (!row) { toast(notNamed(deviceById(d.id) || d, want) + " " + why, true); renderAll(); return; }
    st.editing = d.id; st.typed = name; st.editErr = why;
    renderAll();
    const i = $("#dev-input"); if (i && focusLost()) i.focus({ preventScroll: true });
  };
  return saveRun({ key: deviceKey(d), kind: "devices", typed: name,
    send: () => api("device_rename", { id: d.id, name }),
    stands: () => { const x = deviceById(d.id); return !!x && (x.name || "") === want; },
    took: (r) => { const x = deviceById(d.id); if (x) x.name = want || null; toast(savedSay(r, tr("Device renamed."))); if (r) done(); else { renderAll(); toEdit(d.id); } },
    failed: async (e, why) => {
      const st = S.devices;
      again(why);
      await load("devices", true);                 // the row itself may be gone by now, and the reason with it
      if (S.devices !== st || st.editing !== d.id || !st.data || deviceById(d.id)) return;
      st.editing = null; toast(notNamed(d, want) + " " + why, true);
    },
    unsure: () => { renderAll(); const b = $('#devices tr[data-id="' + d.id + '"] .again'); if (b && focusLost()) b.focus({ preventScroll: true }); } });
}
async function forgetDevice(d) {
  if (!(await nameMayGo())) return;
  const t = deviceTitle(d);
  const yes = await kitConfirm({ title: tr("Forget {name}?", { name: deviceNamed(d) }), body: tr(isMine(d) ? "You are using it now. Its next sign-in will count as a new device." : "Its next sign-in will count as a new device."),
    ok: tr("Forget"), danger: true, lang: LANG });
  if (!yes || S.locked) return;
  if (S.devices.editing === d.id) S.devices.editing = null;
  let after = null;
  const done = saveRun({ key: deviceKey(d), kind: "devices",
    send: () => api("device_forget", { id: d.id }),
    stands: () => !deviceById(d.id),
    took: (r) => {
      const all = S.devices.data || [], next = all[all.findIndex((x) => x.id === d.id) + 1];
      S.devices.data = all.filter((x) => x.id !== d.id);
      toast(savedSay(r, tr("{name} is forgotten.", { name: t }))); renderAll();
      after = (next || S.devices.data[S.devices.data.length - 1] || {}).id;
      if (r) load("devices", true); },
    failed: (e, why) => { toast(refused(t, why), true); renderAll(); load("devices", true); },
    unsure: renderAll });
  renderAll();
  await done;
  if (after && route().name === "devices" && !S.locked) toEdit(after);          // its row is gone: the keyboard goes on at the next one
}
/* -------------------------------------------------------------- the table */
function nameCell(d) {
  const st = S.devices, save = S.saves[deviceKey(d)], held = !!save && !save.unsure && save.o.typed !== undefined, open = st.editing === d.id;
  const num = el("span", { class: "dev-num", title: tr("The number the notices use"), text: "#" + d.id });
  const here = isMine(d) ? el("span", { class: "dev-here" }, el("span", { class: "tag info", text: tr("This device") })) : null;
  if (open || held) {
    return el("div", { class: "dev-first is-open", onkeydown: (e) => { if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); dropName(d); } } },
      num, el("span", { class: "dev-form" }, el("input", { type: "text", class: "dev-input", id: open ? "dev-input" : null, maxlength: "40", value: open ? st.typed : save.o.typed, disabled: held ? true : null, autocomplete: "off", "aria-label": tr("Name this device"),
        "aria-invalid": open && st.editErr ? "true" : null, "aria-describedby": open && st.editErr ? "dev-err" : null, oninput: (e) => { st.typed = e.target.value; },
        onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); saveName(d); } } }),
      el("span", { class: "dev-do" },
        el("button", { type: "button", class: "btn primary dev-save", disabled: held ? true : null, onclick: () => saveName(d), text: tr(held ? "Saving…" : "Save") }),
        el("button", { type: "button", class: "btn dev-cancel", disabled: held ? true : null, onclick: () => dropName(d), text: tr("Cancel") }))), open && st.editErr ? el("p", { class: "form-err dev-err", id: "dev-err", role: "alert", text: st.editErr }) : null, here);
  }
  // not known: whose row it is, what it was to be named, and that nobody can tell yet
  if (save && save.unsure) return el("div", { class: "dev-first is-open" }, num, el("span", { class: "dev-was", text: deviceTitle(d) + (save.o.typed === undefined ? "" : " → " + (deviceName(save.o.typed) || tr("Not named"))) }),
    el("span", { class: "tag line" }, "?\u00a0", tr("Not known")), againBtn("devices"), el("span", { class: "small dev-say", text: tr("No answer came. It is not known whether this was saved.") }), here);
  return el("div", { class: "dev-first" },
    el("div", { class: "dev-names" }, el("div", { class: "dev-line" }, num,
      el("span", { class: "dev-name" + (blank(d.name) ? " none" : ""), onclick: () => editName(d), text: blank(d.name) ? tr("Not named") : d.name })), here),
    el("button", { type: "button", class: "btn dev-edit", disabled: save ? true : null, onclick: () => editName(d), "aria-label": tr("Edit") + ": " + deviceNamed(d), text: tr("Edit") }));
}
// A date and its time: each stays whole, the time may stand under the date.
const whenCell = (iso) => (blank(iso) ? "—" : el("span", {}, el("span", { class: "num", text: fmtDate(iso) + "," }), " ", el("span", { class: "num", text: fmtTime(iso) })));
function renderDevices() {
  const st = S.devices, sec = screenBox("devices", tr("Devices"), "devices");
  // "Refresh" asks as a way out does; the reading itself would leave the field alone
  sec.addEventListener("click", (e) => { if (e.target.id === "refresh" && deviceDirty()) { e.stopPropagation(); nameMayGo().then((ok) => { if (ok) askAgain(); }); } }, true);
  if (S.doc) queueMicrotask(askMine);
  if (pending(sec, S.doc ? "devices" : "snap", S.doc ? "devices" : "doc")) return sec;
  sec.append(el("p", { class: "small", text: tr("The browsers that signed in here are remembered for 90 days. Give one a name you will recognise.") }));
  if (!st.data.length) return put(sec, el("p", { class: "frame", id: "devices-empty", text: tr("No remembered devices yet. A device appears here after its next sign-in.") }));
  const cols = ["Name", "What the browser says", "First signed in by", "People", "First seen", "Last used"].map((h, i) => (!i && LANG === "ru" ? "Название" : tr(h))), dash = (v) => (blank(v) ? "—" : v);
  const cell = (i, ...kids) => el("td", { "data-label": cols[i] }, kids);
  return put(sec, el("div", { class: "frame" }, el("table", { class: "tbl devices", id: "devices" },
    el("thead", {}, el("tr", {}, cols.map((h) => el("th", { scope: "col", text: h })), el("th", { scope: "col", class: "act" }, el("span", { class: "sr-only", text: tr("Forget") })))),
    el("tbody", {}, st.data.map((d) => el("tr", { "data-id": String(d.id) },
      el("th", { scope: "row" }, nameCell(d)),
      cell(1, dash(d.label)), cell(2, dash(d.created_by)), cell(3, (d.people || []).length ? d.people.join(", ") : "—"),
      cell(4, whenCell(d.first_seen_at)), cell(5, whenCell(d.last_used_at)),
      el("td", { class: "act" }, el("button", { type: "button", class: "btn dev-forget", disabled: S.saves[deviceKey(d)] ? true : null, "aria-label": tr("Forget") + ": " + deviceNamed(d), onclick: () => forgetDevice(d), text: tr("Forget") }))))))));
}
