/* Delardi Access — devices.js
   The browsers remembered from earlier sign-ins. A name is typed in the row itself (click, Enter or leaving the field
   saves, Escape cancels, an empty name goes back to what the browser says). What is typed is in S.devices (editing: which row,
   typed: the text), so that the list may be read and drawn again under it. Names and labels are written by people and
   browsers, so they only ever go onto the page as text. */
const deviceTitle = (d) => (blank(d.name) ? d.label : d.name) || tr("this device");
const deviceKey = (d) => "device|" + d.id;
const deviceById = (id) => (S.devices.data || []).find((x) => x.id === id) || null;
const deviceName = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 40).trim();      // what the service makes of a name (dev_rename)
// A rename shows at once, as the change on its way that it is; refused, the name on file stands there again.
function renameDevice(d, name) {
  const want = deviceName(name);
  return saveRun({ key: deviceKey(d), kind: "devices", name: want,
    send: () => api("device_rename", { id: d.id, name }),
    stands: () => { const x = deviceById(d.id); return !!x && (x.name || "") === want; },
    took: (r) => { const x = deviceById(d.id); if (x) x.name = want || null; toast(savedSay(r, tr("Device renamed."))); renderAll(); if (r) load("devices", true); },
    failed: (e, why) => { toast(why, true); renderAll(); load("devices", true); },
    unsure: renderAll });
}
async function forgetDevice(d) {
  const t = deviceTitle(d);
  // the number is the one the pause notices use ("… remembered device (#12) …")
  const yes = await kitConfirm({ title: tr("Forget {name}?", { name: t + " (#" + d.id + ")" }), body: tr("Its next sign-in will count as a new device."), ok: tr("Forget"), danger: true, lang: LANG });
  if (!yes || S.locked) return;
  const done = saveRun({ key: deviceKey(d), kind: "devices",
    send: () => api("device_forget", { id: d.id }),
    stands: () => !deviceById(d.id),
    took: (r) => { if (S.devices.data) S.devices.data = S.devices.data.filter((x) => x.id !== d.id); toast(savedSay(r, tr("{name} is forgotten.", { name: t }))); renderAll(); if (r) load("devices", true); },
    failed: (e, why) => { toast(why, true); renderAll(); load("devices", true); },
    unsure: renderAll });
  renderAll();
  await done;
}
function nameCell(d) {
  const st = S.devices, save = S.saves[deviceKey(d)], off = save ? true : null;
  if (st.editing === d.id) {
    const finish = (keep) => {
      if (st.editing !== d.id) return;
      const v = st.typed;
      st.editing = null;
      if (keep && v.trim() !== (d.name || "")) renameDevice(d, v);
      renderAll();
    };
    return el("input", { type: "text", class: "dev-input", id: "dev-input", maxlength: "40", value: st.typed, autocomplete: "off", "aria-label": tr("Name this device"),
      oninput: (e) => { st.typed = e.target.value; },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); } },
      // the unsaved question taking the focus is not leaving the field: its answer decides
      onblur: () => { if (!document.querySelector(".kit-dlg-wrap")) finish(true); } });
  }
  if (save && save.unsure) return el("span", { class: "dev-namebox unsure" }, el("span", { class: "tag line" }, "?\u00a0", tr("Not known")), againBtn("devices"));
  const start = () => { st.editing = d.id; st.typed = d.name || ""; renderAll(); const i = $("#dev-input"); if (i) { i.focus(); i.select(); } };
  const name = save && save.o.name !== undefined ? save.o.name : d.name;
  return el("span", { class: "dev-namebox" },
    el("button", { type: "button", class: "btn subtle dev-name", disabled: off, onclick: start, text: blank(name) ? tr("Not named") : name }),
    el("button", { type: "button", class: "btn subtle dev-edit", disabled: off, onclick: start, "aria-label": tr("Edit") + ": " + deviceTitle(d), text: tr("Edit") }));
}
function renderDevices() {
  const st = S.devices, sec = screenBox("devices", tr("Devices"), "devices");
  if (pending(sec, S.doc ? "devices" : "snap", S.doc ? "devices" : "doc")) return sec;
  sec.append(el("p", { class: "small", text: tr("The browsers that signed in here are remembered for 90 days. Give one a name you will recognise.") }));
  if (!st.data.length) return put(sec, el("p", { class: "frame", id: "devices-empty", text: tr("No remembered devices yet. A device appears here after its next sign-in.") }));
  const dash = (v) => (blank(v) ? "—" : v);
  return put(sec, el("div", { class: "frame" }, el("div", { class: "table-wrap" }, el("table", { class: "tbl", id: "devices" },
    el("thead", {}, el("tr", {}, ["Name", "What the browser says", "First signed in by", "People", "First seen", "Last used"].map((h) => el("th", { scope: "col", text: tr(h) })), el("th", { scope: "col", "aria-label": tr("Forget") }))),
    el("tbody", {}, st.data.map((d) => el("tr", { "data-id": String(d.id) },
      el("td", {}, el("span", { class: "dev-first" }, el("span", { class: "dev-num", title: tr("The number the notices use"), text: "#" + d.id }), nameCell(d))),
      el("td", { text: dash(d.label) }),
      el("td", { text: dash(d.created_by) }),
      el("td", { text: (d.people || []).length ? d.people.join(", ") : "—" }),
      el("td", { class: "num", text: when(d.first_seen_at) }),
      el("td", { class: "num", text: when(d.last_used_at) }),
      el("td", {}, el("button", { type: "button", class: "btn dev-forget", disabled: S.saves[deviceKey(d)] ? true : null, "aria-label": tr("Forget") + ": " + deviceTitle(d), onclick: () => forgetDevice(d), text: tr("Forget") })))))))));
}
