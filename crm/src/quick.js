/* ===========================================================================
   Finding a client: the shortcuts under the search (birthdays this week, cannot lose, shared list, do-not-contact left out)
   and the clients opened lately on this device.
   ========================================================================= */
Object.assign(RU, {
  "Shortcuts": "Быстрый выбор",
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
  host.innerHTML = "";
  if (S.locked) return;
  const qchip = (label, pressed, onclick) => el("button", { type: "button", class: "qchip", "aria-pressed": pressed ? "true" : "false", onclick, text: label });
  host.append(el("div", { class: "qchips", role: "group", "aria-label": tr("Shortcuts") }, [
    ...(S.ref && S.ref.my_rep ? [["mine", "My clients"]] : []).concat(QUICK)
      .map(([k, label]) => qchip(tr(label), S.f.quick === k, () => setFilter({ quick: S.f.quick === k ? "" : k }))),
    qchip(tr("Do-not-contact left out"), S.f.dnc_out, () => setFilter({ dnc_out: !S.f.dnc_out })),
  ]));
  // v14: on a phone the recently opened clients are a row of their own — it is
  // the fastest way back to a card with one thumb. On a desktop the search box
  // is right there, so they live inside it instead of taking a whole band.
  const rows = S.recentRows || [];
  if (!S.f.q && rows.length && isPhone()) {
    host.append(el("div", { class: "recent" }, [
      el("span", { class: "recent-l", text: tr("Recently opened") }),
      el("div", { class: "recent-list" }, rows.map((r) => el("button", { type: "button", class: "rchip" + (r.client_id === S.cardId ? " sel" : ""),
        onclick: () => openCard(r.client_id) }, [
        el("span", { class: "rn", text: blank(r.display_name) ? tr("Unnamed record") : r.display_name }),
        el("span", { class: "ri", text: r.client_id })]))),
    ]));
  }
  renderRecentDrop();
}

/* ------------------------------------------------------------ opened lately */
// The same list, under the search box, while it is focused and empty.
function renderRecentDrop() {
  const field = document.querySelector(".toolbar .field.search");
  if (!field) return;
  const old = field.querySelector(".recent-drop");
  if (old) old.remove();
  const rows = S.recentRows || [];
  if (isPhone() || !S.searchOpen || S.f.q || !rows.length) return;
  field.appendChild(el("div", { class: "recent-drop", role: "listbox", "aria-label": tr("Recently opened") }, [
    el("div", { class: "rd-l", text: tr("Recently opened") }),
    ...rows.map((r) => el("button", { type: "button", class: "rd-row" + (r.client_id === S.cardId ? " sel" : ""), role: "option",
      onmousedown: (ev) => { ev.preventDefault(); },
      onclick: () => { S.searchOpen = false; renderRecentDrop(); openCard(r.client_id); } }, [
      el("span", { class: "rn", text: blank(r.display_name) ? tr("Unnamed record") : r.display_name }),
      el("span", { class: "ri", text: r.client_id })])),
  ]));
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
