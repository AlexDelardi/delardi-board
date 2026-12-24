/* ===========================================================================
   Finding a client: the shortcuts under the search (birthdays this week, cannot lose, shared list, do-not-contact left out)
   and the clients opened lately on this device.
   ========================================================================= */
Object.assign(RU, {
  "Quick lists": "Быстрые списки",
  "Birthdays this week": "Дни рождения на неделе",
  "Cannot lose": "Нельзя потерять",
  "Shared list": "Общий список",
  "Do-not-contact left out": "Без «не беспокоить»",
  "Recently opened": "Недавно открытые",
  "birthdays in the next 7 days": "дни рождения в ближайшие 7 дней",
  "cannot lose": "нельзя потерять",
  "shared list": "общий список",
  "do-not-contact left out": "без «не беспокоить»",
});

/* ---------------------------------------------------------------- shortcuts */
const QUICK = [["bday", "Birthdays this week"], ["cannot", "Cannot lose"], ["shared", "Shared list"],
  ["missed", "Missed requests"], ["leads", "Telegram leads"], ["hand", "Added by the team"]];
const QUICK_SCOPE = { mine: "my clients", hand: "added by the team", bday: "birthdays in the next 7 days", cannot: "cannot lose", shared: "shared list",
  missed: "missed requests", leads: "telegram leads" };
function quickParams(f, p) {
  if (f.quick === "hand") p.added = "only";
  else if (f.quick === "mine" && S.ref && S.ref.my_rep) { p.client_owner = S.ref.my_rep; delete p.owner_status; }
  else if (f.quick === "bday") p.birthday_within = 7;
  else if (f.quick === "missed") p.missed = "any";
  else if (f.quick === "leads") p.status = "lead";
  else if (f.quick === "cannot") p.rfm_segment = "Cannot lose";
  else if (f.quick === "shared") { p.owner_status = "unassigned"; delete p.client_owner; }
  if (f.dnc_out) p.do_not_contact = "exclude";
  return p;
}
function renderQuick() {
  const host = $("#quick-host");
  if (!host) return;
  const held = host.contains(document.activeElement) && document.activeElement.textContent;
  host.innerHTML = "";
  if (S.locked) return;
  const qchip = (label, pressed, onclick) => el("button", { type: "button", class: "qchip", "aria-pressed": pressed ? "true" : "false", onclick, text: label });
  const lists = (S.ref && S.ref.my_rep ? [["mine", "My clients"]] : []).concat(QUICK), no = tr("Do-not-contact left out");
  const chips = el("div", { class: "qchips", role: "group", "aria-label": tr("Quick lists") }, [
    ...lists.map(([k, label]) => qchip(tr(label), S.f.quick === k, () => setFilter({ quick: S.f.quick === k ? "" : k }))),
    qchip(no, S.f.dnc_out, () => setFilter({ dnc_out: !S.f.dnc_out })),
  ]);
  if (isPhone()) {
    // One line until it is asked for, so that the first client is in sight; it says which list is on.
    const on = lists.filter(([k]) => S.f.quick === k).map(([, label]) => tr(label)).concat(S.f.dnc_out ? no : []);
    const box = folded(tr("Quick lists") + (on.length ? ": " + on.join(", ") : ""), chips, S.quickOpen);
    box.addEventListener("toggle", () => { S.quickOpen = box.open; });
    host.append(box);
  } else host.append(chips);
  const again = held && [...host.querySelectorAll(".qchip, summary")].find((n) => n.textContent === held);
  if (again) again.focus({ preventScroll: true });
  renderRecentDrop();
}

/* ------------------------------------------------------------ opened lately */
// The same at every width: under the search box while it is in use and empty. It opens over the page (kitLayer), with the
// focus left in the box; a press beside it closes it and does what was pressed.
function recentOpen() {
  if (S.searchOpen || S.recentShut || S.f.q || S.locked || !(S.recentRows || []).length) return;
  S.searchOpen = true;
  renderRecentDrop();
}
function recentClose(refocus) {
  if (!S.searchOpen) return;
  S.searchOpen = false; S.recentShut = true;        // the box takes the focus back without opening it again
  const l = S.recentLayer;
  S.recentLayer = null;
  if (l) l.close(refocus !== false);
  document.querySelectorAll(".recent-drop, .recent-scrim").forEach((n) => n.remove());
  setTimeout(() => { S.recentShut = false; }, 0);
}
// The page is drawn anew (a phone turned, another language): the search in use keeps its words, its cursor and what was open
// under it. searchHeld before the drawing, searchBack after it.
function searchHeld() {
  const n = $("#toolbar input[type=search]"), open = !!S.searchOpen;
  const held = n && (open || n === document.activeElement) ? { open, text: n.value, s: n.selectionStart, e: n.selectionEnd } : null;
  recentClose(false);
  return held;
}
function searchBack(held) {
  const n = held && !S.locked && $("#toolbar input[type=search]");
  if (!n || (!held.open && kitLayerOpen())) return;
  n.value = held.text;
  n.focus({ preventScroll: true });
  n.setSelectionRange(held.s, held.e);
  S.recentShut = false;
  if (held.open) recentOpen();
}
// A client's page opens (a link, an address, Forward): what lay open over the list goes first, or the page would be shut
// under it. Steps of the history that go with it have to be gone before the page's own is added: a promise then, else null.
function closeOverList(how) {
  recentClose(false);
  closeFacet(true, true);
  closeFilters(false, true);
  const i = S.ov.findIndex((x) => x === "filters" || x === "facet");
  if (i < 0) return null;
  if (how === "none") { S.ov.length = i; return null; }
  return new Promise((done) => popOverlay(S.ov[i], done));
}
function renderRecentDrop() {
  const field = document.querySelector(".toolbar .field.search");
  if (!field) return;
  field.querySelectorAll(".recent-drop, .recent-scrim").forEach((n) => n.remove());
  const rows = S.recentRows || [];
  if (S.f.q || !rows.length) recentClose(false);
  if (!S.searchOpen) return;
  const scrim = el("div", { class: "recent-scrim" });
  field.append(scrim, el("div", { class: "recent-drop", role: "group", "aria-label": tr("Recently opened") }, [
    el("div", { class: "rd-l", text: tr("Recently opened") }),
    ...rows.map((r) => el("button", { type: "button", class: "rd-row" + (r.client_id === S.cardId ? " sel" : ""),
      onclick: (e) => { e.preventDefault(); recentClose(false); openCard(r.client_id); } }, [
      el("span", { class: "rn", text: blank(r.display_name) ? tr("Unnamed record") : r.display_name }),
      el("span", { class: "ri", text: r.client_id })])),
  ]));
  scrim.addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation();
    recentClose(false);
    const n = document.elementFromPoint(e.clientX, e.clientY), at = n && n.closest("a, button, input, select, summary, [tabindex]");
    if (!at) return;
    at.focus({ preventScroll: true }); at.click();
  });
  if (!S.recentLayer) S.recentLayer = kitLayer(field, { focus: "input", remove: false, canClose: () => { recentClose(); return false; }, onClose: () => { if (S.recentLayer) { S.recentLayer = null; recentClose(false); } } });
}
// The recently opened clients are kept on this device as references only;
// their names come from the server each time.
async function loadRecent() {
  const session = S.session;
  if (!session || !S.recent.length) { S.recentRows = []; renderQuick(); return; }
  try {
    const r = await call("clients", { ids: S.recent, status: "all", limit: 8, sort: "id" });
    if (S.session !== session) return;               // locked meanwhile
    const by = {};
    for (const x of r.rows || []) by[x.client_id] = x;
    S.recentRows = S.recent.map((id) => by[id]).filter(Boolean);
  } catch (e) { S.recentRows = []; }
  renderQuick();
}
function addRecent(id) {
  S.recent = [id].concat(S.recent.filter((x) => x !== id)).slice(0, 8);
  pref("crm_recent", JSON.stringify(S.recent));
}
