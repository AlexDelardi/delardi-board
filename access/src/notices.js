/* Delardi Access — notices.js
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
// Notices on their way to be marked read are shown read; when neither the answer nor the reading after it came, they are not known.
const readSave = (n) => S.saves["read|" + n.id] || (S.saves["read|all"] && S.saves["read|all"].o.ids.includes(n.id) ? S.saves["read|all"] : null);
const isUnread = (n) => !n.read && !readSave(n);
function readNotices(key, ids) {
  const done = saveRun({ key: "read|" + key, kind: "notices", ids,
    send: () => api("notices_read", { ids }),
    stands: () => (S.notices.data ? S.notices.data.rows.filter((n) => ids.includes(n.id)) : []).every((n) => n.read),
    took: (r) => { if (S.notices.data) { const rows = S.notices.data.rows.filter((n) => ids.includes(n.id) && !n.read); rows.forEach((n) => { n.read = true; }); S.notices.data.unread = Math.max(0, (S.notices.data.unread || 0) - rows.length); }
      if (!r) toast(savedSay(null, "")); renderAll(); if (r) load("notices", true); },
    failed: (e, why) => { toast(why, true); renderAll(); load("notices", true); },
    unsure: renderAll });
  renderAll();
  return done;
}
function openNotice(n) { if (isUnread(n)) readNotices(String(n.id), [n.id]); }
// Marks the unread notices that are on the screen (the kind filter respected), never ones the person has not seen.
function markListed() {
  const ids = S.notices.data ? S.notices.data.rows.filter(isUnread).map((n) => n.id) : [];
  if (ids.length) readNotices("all", ids);
}
const kindLabel = (k) => (blank(k) ? "—" : Object.prototype.hasOwnProperty.call(NOTICE_LABEL, k) ? tr(NOTICE_LABEL[k]) : String(k));
function noticeRow(n) {
  const meta = [n.person ? el("span", { class: "meta-bit", text: n.person }) : null, !blank(n.ip) ? el("span", { class: "meta-bit num", text: tr("Address {ip}", { ip: n.ip }) }) : null];
  const save = n.read ? null : readSave(n), unsure = !!save && save.unsure, unread = isUnread(n);
  return el("li", { class: "person" + (unread ? " is-unread" : unsure ? "" : " is-off"), "data-id": String(n.id) },
    el("button", { type: "button", class: "person-open", onclick: () => openNotice(n) },
      el("span", { class: "person-meta" },
        unread ? el("span", { class: "tag act", text: tr("Unread") }) : unsure ? el("span", { class: "tag line unsure" }, "?\u00a0", tr("Not known")) : null,
        el("span", { class: "tag line", text: kindLabel(n.kind) }),
        el("span", { class: "meta-bit num", text: when(n.created_at) })),
      el("span", { class: "item person-name", text: n.body }),
      meta.some(Boolean) ? el("span", { class: "person-meta" }, meta) : null));
}
function renderNotices() {
  const st = S.notices, d = st.data, waiting = d ? d.rows.filter((n) => !n.read && readSave(n)).length : 0;
  const sec = screenBox("notices", tr("Notices"), "notices", [
    d ? el("span", { class: "meta-bit", id: "notices-unread", text: tr("Unread: {n}", { n: Math.max(0, d.unread - waiting) }) }) : null,
    el("button", { type: "button", class: "btn", id: "notices-all", disabled: d && d.rows.some(isUnread) && !S.saves["read|all"] ? null : true, onclick: markListed, text: tr("Mark these as read") })]);
  if (!S.doc) { pending(sec, "snap", "doc"); return sec; }
  sec.append(el("div", { class: "filters" }, el("label", { class: "filter" }, el("span", { class: "lbl", text: tr("Kind") }),
    el("select", { id: "n-kind", onchange: (e) => { st.kind = e.target.value; st.limit = NOTICE_PAGE; load("notices"); } },
      [el("option", { value: "", text: tr("All kinds") })].concat(NOTICE_KINDS.map((k) => el("option", { value: k, selected: st.kind === k ? true : null, text: kindLabel(k) })),
        st.kind && !NOTICE_KINDS.includes(st.kind) ? [el("option", { value: st.kind, selected: true, text: String(st.kind) })] : [])))));
  if (pending(sec, "notices", "notices")) return sec;
  if (d.rows.some((n) => !n.read && readSave(n) && readSave(n).unsure)) sec.append(unsureBox("notices", "notices-unsure"));
  put(sec, oldNote("notices"));
  if (!d.rows.length) return put(sec, el("p", { class: "frame", id: "notices-empty", text: tr("No notices.") }));
  sec.append(el("div", { class: "frame" + (isOld("notices") ? " is-old" : "") }, el("ul", { class: "people", id: "notices" }, d.rows.map(noticeRow))));
  // as many rows as were asked for: there may be older ones
  if (d.rows.length >= st.limit) {
    const atMax = st.limit >= NOTICE_MAX;
    put(sec, el("p", { class: "small", id: "notices-more-note", text: atMax ? tr("Showing the latest {n}. Older notices are not shown.", { n: st.limit }) : tr("Showing the latest {n}.", { n: st.limit }) }),
      atMax ? null : el("button", { type: "button", class: "btn", id: "notices-older", onclick: () => { st.limit = NOTICE_MAX; load("notices"); }, text: tr("Show older") }));
  }
  return sec;
}
