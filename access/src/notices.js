/* Delardi Access — notices.js
   The security notices. */
/* ----------------------------------------------------------------- notices
   Security notices written by the database, newest first. The text is plain text and goes onto the page as text.
   A notice is marked read when it is opened; "Mark these as read" does the rest. */
// admin_recovery and signin_pause_cleared are written by hand during a recovery procedure, not by a function in this repository: keep them listed.
const NOTICE_KINDS = ["signin_pause_address", "signin_pause_outside", "signin_pause_device", "signin_pause_person", "new_device", "device_forgotten", "admin_recovery", "signin_pause_cleared", "crm_export", "discount"];
const NOTICE_LABEL = {
  signin_pause_address: "Sign-in paused (one address)", signin_pause_outside: "Sign-in paused (unknown senders)", signin_pause_device: "Sign-in paused (one device)",
  signin_pause_person: "Sign-in paused (one person's new devices)", new_device: "New device", device_forgotten: "Device forgotten", admin_recovery: "Administrator recovery", signin_pause_cleared: "Pause cleared",
  crm_export: "CRM export",                      // a list downloaded from the CRM (crm_export_record, wave 3.4)
  discount: "Discount above 10%",                // a live till sale with a line above 10% (pos_post_sale, wave 4.2a)
};
const NOTICE_PAGE = 100, NOTICE_MAX = 200;       // rows asked for, and the most the database gives
async function loadNotices(kind, quiet, limit) {
  const old = S.notices;
  const st = S.notices = { kind: kind === undefined ? (old ? old.kind : "") : kind, limit: limit || (old && kind === undefined ? old.limit : NOTICE_PAGE), data: old && old.data ? old.data : null, err: null, marking: false };
  if (!quiet && route().name === "notices") renderAll();
  try { const r = await api("notices", { kind: st.kind || null, limit: st.limit }); if (S.notices !== st) return; st.data = r; }
  catch (e) { if (S.notices !== st) return; st.err = e.message; }
  if (!S.locked && route().name === "notices") renderAll();
}
async function readNotices(ids) {
  try { await api("notices_read", { ids }); }
  catch (e) { toast(e.message, true); }
  if (!S.locked) loadNotices(undefined, true);
}
function openNotice(n) {
  if (n.read) return;
  n.read = true;                                  // shown read at once; the list is read again afterwards
  if (S.notices && S.notices.data) S.notices.data.unread = Math.max(0, (S.notices.data.unread || 0) - 1);
  renderAll();
  readNotices([n.id]);
}
// Marks the unread notices that are on the screen (the kind filter respected), never ones the person has not seen.
function markListed() {
  const st = S.notices;
  if (!st || !st.data || st.marking) return;
  const rows = st.data.rows.filter((r) => !r.read);
  if (!rows.length) return;
  st.marking = true;
  rows.forEach((r) => { r.read = true; });
  st.data.unread = Math.max(0, (st.data.unread || 0) - rows.length);
  renderAll();
  readNotices(rows.map((r) => r.id));
}
const kindLabel = (k) => (blank(k) ? "—" : Object.prototype.hasOwnProperty.call(NOTICE_LABEL, k) ? tr(NOTICE_LABEL[k]) : String(k));
function noticeRow(n) {
  const meta = [n.person ? el("span", { class: "meta-bit", text: n.person }) : null, !blank(n.ip) ? el("span", { class: "meta-bit num", text: tr("Address {ip}", { ip: n.ip }) }) : null];
  return el("li", { class: "person" + (n.read ? " is-off" : " is-unread"), "data-id": String(n.id) },
    el("button", { type: "button", class: "person-open", onclick: () => openNotice(n) },
      el("span", { class: "person-meta" },
        n.read ? null : el("span", { class: "tag act", text: tr("Unread") }),
        el("span", { class: "tag line", text: kindLabel(n.kind) }),
        el("span", { class: "meta-bit num", text: when(n.created_at) })),
      el("span", { class: "item person-name", text: n.body }),
      meta.some(Boolean) ? el("span", { class: "person-meta" }, meta) : null));
}
function renderNotices(main) {
  const sec = el("section", { class: "screen", id: "screen-notices" }, screenHead(tr("Notices")));
  main.append(sec);
  if (pending(sec)) return;
  if (!S.notices) { loadNotices("", false, NOTICE_PAGE); return; }
  const st = S.notices, d = st.data;
  const all = el("button", { type: "button", class: "btn", id: "notices-all", disabled: d && d.rows.some((r) => !r.read) && !st.marking ? null : true, onclick: markListed, text: tr("Mark these as read") });
  sec.querySelector(".screen-head").append(el("div", { class: "aside" }, d ? el("span", { class: "meta-bit", id: "notices-unread", text: tr("Unread: {n}", { n: d.unread }) }) : null, all));
  sec.append(el("div", { class: "filters" }, el("label", { class: "filter" }, el("span", { class: "lbl", text: tr("Kind") }),
    el("select", { id: "n-kind", onchange: (e) => loadNotices(e.target.value, false, NOTICE_PAGE) },
      [el("option", { value: "", text: tr("All kinds") })].concat(NOTICE_KINDS.map((k) => el("option", { value: k, selected: st.kind === k ? true : null, text: kindLabel(k) })),
        st.kind && !NOTICE_KINDS.includes(st.kind) ? [el("option", { value: st.kind, selected: true, text: String(st.kind) })] : [])))));
  if (st.err) { sec.append(el("p", { class: "notice", role: "alert", id: "notices-err" }, st.err + " ", el("button", { type: "button", class: "btn", onclick: () => loadNotices(), text: tr("Try again") }))); return; }
  if (!d) { sec.append(el("p", { class: "small", role: "status", text: tr("Loading…") })); return; }
  if (!d.rows.length) { sec.append(el("p", { class: "notice", id: "notices-empty", text: tr("No notices.") })); return; }
  sec.append(el("ul", { class: "people", id: "notices" }, d.rows.map(noticeRow)));
  // as many rows as were asked for: there may be older ones
  if (d.rows.length >= st.limit) {
    const atMax = st.limit >= NOTICE_MAX;
    sec.append(el("p", { class: "small", id: "notices-more-note", text: atMax ? tr("Showing the latest {n}. Older notices are not shown.", { n: st.limit }) : tr("Showing the latest {n}.", { n: st.limit }) }),
      atMax ? null : el("button", { type: "button", class: "btn", id: "notices-older", onclick: () => loadNotices(undefined, true, NOTICE_MAX), text: tr("Show older") }));
  }
}
