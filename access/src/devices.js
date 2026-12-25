/* Delardi Access — devices.js
   The remembered browsers. */
/* ----------------------------------------------------------------- devices
   The browsers remembered from earlier sign-ins. A name is typed in the row itself (click, Enter or leaving the field
   saves, Escape cancels, an empty name goes back to what the browser says). Names and labels are written by people and
   browsers, so they only ever go onto the page as text. */
const deviceTitle = (d) => (blank(d.name) ? d.label : d.name) || tr("this device");
async function loadDevices(quiet) {
  const old = S.devices;
  const st = S.devices = { rows: old && old.rows ? old.rows : null, err: null, editing: quiet && old ? old.editing : null };
  if (!quiet && route().name === "devices") renderAll();
  try { const r = await api("devices"); if (S.devices !== st) return; st.rows = Array.isArray(r) ? r : []; }
  catch (e) { if (S.devices !== st) return; st.err = e.message; }
  // while a name is being typed in another row the screen is left alone, so nothing typed is lost
  if (!S.locked && route().name === "devices" && st.editing === null) renderAll();
}
// A rename shows at once; if the service refuses, the old name comes back with the message.
async function renameDevice(d, name) {
  const st = S.devices, old = d.name;
  d.name = name.replace(/\s+/g, " ").trim().slice(0, 40).trim() || null;
  try {
    await api("device_rename", { id: d.id, name });
    toast(tr("Device renamed."));
  } catch (e) { d.name = old; toast(e.message, true); }
  if (S.locked || S.devices !== st) return;
  if (st.editing === null) { renderAll(); loadDevices(true); }
}
async function forgetDevice(d) {
  const t = deviceTitle(d);
  // the number is the one the pause notices use ("… remembered device (#12) …")
  const yes = await kitConfirm({ title: tr("Forget {name}?", { name: t + " (#" + d.id + ")" }), body: tr("Its next sign-in will count as a new device."), ok: tr("Forget"), danger: true, lang: LANG });
  if (!yes || S.locked) return;
  const st = S.devices;
  try {
    await api("device_forget", { id: d.id });
    toast(tr("{name} is forgotten.", { name: t }));
    if (S.devices === st && st.rows) st.rows = st.rows.filter((x) => x !== d);
  } catch (e) { toast(e.message, true); }
  if (S.locked || S.devices !== st) return;
  if (st.editing === null) { renderAll(); loadDevices(true); }
}
function nameCell(d) {
  const st = S.devices;
  if (st.editing === d.id) {
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      const v = input.value;
      st.editing = null; st.edit = null;
      if (save && v.trim() !== (d.name || "")) { renameDevice(d, v); renderAll(); } else renderAll();
    };
    const input = el("input", { type: "text", class: "dev-input", maxlength: "40", value: d.name || "", autocomplete: "off", "aria-label": tr("Name this device"),
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); } },
      // the unsaved question taking the focus is not leaving the field: its answer decides
      onblur: () => { if (!document.querySelector(".kit-dlg-wrap")) finish(true); } });
    st.edit = { dirty: () => input.isConnected && input.value.trim() !== (d.name || ""), drop: () => finish(false) };
    setTimeout(() => { if (input.isConnected) { input.focus(); input.select(); } }, 0);
    return input;
  }
  const start = () => { st.editing = d.id; renderAll(); };
  return el("span", { class: "dev-namebox" },
    el("button", { type: "button", class: "btn subtle dev-name", onclick: start, text: blank(d.name) ? tr("Not named") : d.name }),
    el("button", { type: "button", class: "btn subtle dev-edit", onclick: start, "aria-label": tr("Edit") + ": " + deviceTitle(d), text: tr("Edit") }));
}
function renderDevices(main) {
  const sec = el("section", { class: "screen wide", id: "screen-devices" }, screenHead(tr("Devices")));
  main.append(sec);
  if (pending(sec)) return;
  if (!S.devices) { loadDevices(); return; }
  const st = S.devices;
  if (st.err) { sec.append(el("p", { class: "notice", role: "alert", id: "devices-err" }, st.err + " ", el("button", { type: "button", class: "btn", onclick: () => loadDevices(), text: tr("Try again") }))); return; }
  if (!st.rows) { sec.append(el("p", { class: "small", role: "status", text: tr("Loading…") })); return; }
  sec.append(el("p", { class: "small", text: tr("The browsers that signed in here are remembered for 90 days. Give one a name you will recognise.") }));
  if (!st.rows.length) { sec.append(el("p", { class: "notice", id: "devices-empty", text: tr("No remembered devices yet. A device appears here after its next sign-in.") })); return; }
  const dash = (v) => (blank(v) ? "—" : v);
  sec.append(el("div", { class: "table-wrap" }, el("table", { class: "tbl", id: "devices" },
    el("thead", {}, el("tr", {}, ["Name", "What the browser says", "First signed in by", "People", "First seen", "Last used"].map((h) => el("th", { scope: "col", text: tr(h) })), el("th", { scope: "col", "aria-label": tr("Forget") }))),
    el("tbody", {}, st.rows.map((d) => el("tr", { "data-id": String(d.id) },
      el("td", {}, el("span", { class: "dev-first" }, el("span", { class: "dev-num", title: tr("The number the notices use"), text: "#" + d.id }), nameCell(d))),
      el("td", { text: dash(d.label) }),
      el("td", { text: dash(d.created_by) }),
      el("td", { text: (d.people || []).length ? d.people.join(", ") : "—" }),
      el("td", { class: "num", text: when(d.first_seen_at) }),
      el("td", { class: "num", text: when(d.last_used_at) }),
      el("td", {}, el("button", { type: "button", class: "btn dev-forget", "aria-label": tr("Forget") + ": " + deviceTitle(d), onclick: () => forgetDevice(d), text: tr("Forget") }))))))));
}
