/* Delardi Access — notices.js
   Security notices written by the database, newest first. Each says its sentence in the page's language from its values (n.data:
   README, "Data of a notice"); one without values, or with others than its sentence needs, stands as it was stored. All of it is
   plain text and goes onto the page as text.
   A notice is marked read when it is opened; "Mark these as read" does the rest. */
Object.assign(RU, {
  "Device forgotten to make room": "Устройство забыто ради нового", "New device not remembered": "Новое устройство не запомнено",
  "Passcode looked up": "Просмотр кода доступа", "Administrator's passcode replaced": "Новый код администратора",
  "Signed in on a new device: {what}.": "Вход с нового устройства: {what}.", "Device forgotten: {what}.": "Устройство забыто: {what}.",
  "An old device was forgotten to make room for a new one: {what}.": "Старое устройство забыто, чтобы запомнить новое: {what}.",
  "A new device was not remembered: this person already has {count} remembered devices, all used by others too. Forget one in Devices.": "Новое устройство не запомнено: у этого сотрудника их уже {count}, и всеми пользуются и другие. Забудьте одно из них в разделе «Устройства».",
  "A new device ({label}) was not remembered: this person already has {count} remembered devices, all used by others too. Forget one in Devices.": "Новое устройство ({label}) не запомнено: у этого сотрудника их уже {count}, и всеми пользуются и другие. Забудьте одно из них в разделе «Устройства».",
  "{count} wrong passcodes on one remembered device (#{device}); that device is paused for 15 minutes.": "Неверных кодов с одного запомненного устройства (#{device}): {count}. Вход с него приостановлен на 15 минут.",
  "{count} wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes.": "Неверных кодов с устройств, появившихся у одного сотрудника за 24 часа: {count}. Вход с них приостановлен на 15 минут.",
  "{count} wrong passcodes from one address; that address is paused for 15 minutes.": "Неверных кодов с одного адреса: {count}. Вход с него приостановлен на 15 минут.",
  "{count} wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes.": "Неверных кодов с неизвестных адресов: {count}. Вход с неизвестных адресов приостановлен на 15 минут.",
  "Passcode looked up: {whose}, by {who}.": "Просмотрен код доступа: {whose}. Кто смотрел: {who}.",
  "New passcode for an administrator: {whose}, issued by {who}.": "Новый код доступа администратора: {whose}. Кто выдал: {who}.",
  "CRM export by {who}: {what}, {rows}, {phones}.": "Выгрузка CRM, {who}: {what}, {rows}, {phones}.",
  "client list": "список клиентов", "birthday list": "список дней рождения", "with phone numbers": "с телефонами", "without phone numbers": "без телефонов",
});
PL.rows = { en: ["row", "rows"], ru: ["строка", "строки", "строк"] };
// admin_recovery and signin_pause_cleared are written by hand during a recovery procedure, not by a function in this repository: keep them listed.
const NOTICE_KINDS = ["signin_pause_address", "signin_pause_outside", "signin_pause_device", "signin_pause_person", "new_device", "device_forgotten", "device_dropped", "device_full", "passcode_shown", "passcode_replaced", "admin_recovery", "signin_pause_cleared", "crm_export", "discount"];
const NOTICE_LABEL = {
  signin_pause_address: "Sign-in paused (one address)", signin_pause_outside: "Sign-in paused (unknown senders)", signin_pause_device: "Sign-in paused (one device)",
  signin_pause_person: "Sign-in paused (one person's new devices)", new_device: "New device", device_forgotten: "Device forgotten",
  device_dropped: "Device forgotten to make room", device_full: "New device not remembered",             // a ninth browser (ses_settle, wave 6)
  passcode_shown: "Passcode looked up", passcode_replaced: "Administrator's passcode replaced",           // acc_passcode, acc_set_passcode, wave 6
  admin_recovery: "Administrator recovery", signin_pause_cleared: "Pause cleared",
  crm_export: "CRM export",                      // a list downloaded from the CRM (crm_export_record, wave 3.4)
  discount: "Discount above 10%",                // a live till sale with a line above 10% (pos_post_sale, wave 4.2a)
};
const kindLabel = (k) => (blank(k) ? "—" : Object.prototype.hasOwnProperty.call(NOTICE_LABEL, k) ? tr(NOTICE_LABEL[k]) : String(k));
/* ---------------------------------------------------------- the sentences
   [the values it cannot do without, the sentence from them]; the English is the database's own (db/functions). */
const whatDevice = (d) => (blank(d.name) && blank(d.label) ? "#" + d.device : (blank(d.name) ? d.label : d.name) + " (#" + d.device + ")");
const says = (need, sentence, more) => ({ need, say: (d) => tr(typeof sentence === "function" ? sentence(d) : sentence, { ...d, ...(more ? more(d) : {}) }) });
const NOTICE_SAYS = {
  new_device: says(["device"], "Signed in on a new device: {what}.", (d) => ({ what: whatDevice(d) })),
  device_forgotten: says(["device"], "Device forgotten: {what}.", (d) => ({ what: whatDevice(d) })),
  device_dropped: says(["device"], "An old device was forgotten to make room for a new one: {what}.", (d) => ({ what: whatDevice(d) })),
  device_full: says(["count"], (d) => (blank(d.label) ? "A new device was not remembered: this person already has {count} remembered devices, all used by others too. Forget one in Devices."
    : "A new device ({label}) was not remembered: this person already has {count} remembered devices, all used by others too. Forget one in Devices.")),
  signin_pause_device: says(["device", "count"], "{count} wrong passcodes on one remembered device (#{device}); that device is paused for 15 minutes."),
  signin_pause_person: says(["count"], "{count} wrong passcodes across the devices one person first signed in on in the last 24 hours; those devices are paused for 15 minutes."),
  signin_pause_address: says(["count"], "{count} wrong passcodes from one address; that address is paused for 15 minutes."),
  signin_pause_outside: says(["count"], "{count} wrong passcodes from unknown addresses; sign-in from unknown addresses is paused for 15 minutes."),
  passcode_shown: says(["who", "whose"], "Passcode looked up: {whose}, by {who}."),
  passcode_replaced: says(["who", "whose"], "New passcode for an administrator: {whose}, issued by {who}."),
  crm_export: says(["who", "list", "rows"], "CRM export by {who}: {what}, {rows}, {phones}.", (d) => ({ what: tr(d.list === "birthdays" ? "birthday list" : "client list"), rows: pl(Number(d.rows), "rows"), phones: tr(d.phones ? "with phone numbers" : "without phone numbers") })),
};
function noticeText(n) {
  const s = Object.prototype.hasOwnProperty.call(NOTICE_SAYS, n.kind) ? NOTICE_SAYS[n.kind] : null, d = n.data;
  return s && d && typeof d === "object" && s.need.every((k) => !blank(d[k])) ? s.say(d) : n.body;
}
/* ------------------------------------------------------------ the reading
   The newest 100, and 100 more with each "Show older" (S.notices.limit). A reading always starts at the top and goes on after the
   last one it has (before), so that nothing stands twice when new ones came meanwhile. until(rows): stop as soon as that is so.
   → { unread, rows, more: there are older ones, capped: the service from before, which gives the latest 200 and no more } */
const NOTICE_PAGE = 100, NOTICE_MAX = 200;       // rows more with each step, and the most the service gives at once
async function readNoticePages(ask, until) {
  const rows = [], seen = new Set(), want = until ? Infinity : S.notices.limit;
  for (;;) {
    const last = rows[rows.length - 1], limit = Math.min(NOTICE_MAX, want - rows.length);
    const page = await api("notices", { ...ask, limit, ...(last ? { before: last.id } : {}) }), fresh = page.rows.filter((n) => !seen.has(n.id));
    fresh.forEach((n) => { seen.add(n.id); rows.push(n); });
    const full = page.rows.length >= limit, capped = full && !("data" in page.rows[0]) && rows.length >= NOTICE_MAX;
    if (!full || capped || !fresh.length || rows.length >= want || (until && until(rows))) return { unread: page.unread, rows, more: full && !!fresh.length, capped };
  }
}
async function showOlder() {
  const st = S.notices;
  const n = st.data ? st.data.rows.length : 0;
  st.limit += NOTICE_PAGE;
  await load("notices");
  const next = S.notices === st && !st.err && route().name === "notices" && focusLost() && document.querySelectorAll("#notices .ntc-open")[n];
  if (next && !$("#notices-older")) next.focus({ preventScroll: true });          // the last ones: the keyboard goes on at the first of them
  if (S.notices === st && st.err) { st.limit = Math.max(NOTICE_PAGE, st.limit - NOTICE_PAGE); toast(refused(tr("Notices"), st.err), true); }
}
/* ---------------------------------------------------------------- read
   Notices on their way to be marked read are shown read; when neither the answer nor the reading after it came, they are not known. */
const readSaves = () => Object.entries(S.saves).filter(([k]) => k.startsWith("read|")).map(([, save]) => save);
const readSave = (n) => readSaves().find((save) => save.o.ids.includes(n.id)) || null;
const isUnread = (n) => !n.read && !readSave(n);
// These notices as they are on file now. Another kind may have been chosen since, so they need not be among the rows that stand there:
// then they are looked up where they stood. Not to be found (the service from before gives 200): not known.
async function noticesOnFile(ids, kind) {
  const among = (rows) => rows.filter((n) => ids.includes(n.id)), here = among(S.notices.data ? S.notices.data.rows : []);
  if (here.length === ids.length) return here;
  const found = await readNoticePages({ kind }, (rows) => among(rows).length === ids.length);
  if (among(found.rows).length < ids.length) throw new Error("not found");
  return among(found.rows);
}
// What the service has answered is on file: read here at once, whatever becomes of the rest or of the reading after it.
function nowRead(ids, changed) {
  const d = S.notices.data, those = new Set(ids);
  if (!d) return;
  d.rows.forEach((n) => { if (those.has(n.id)) n.read = true; });
  d.unread = Math.max(0, (d.unread || 0) - changed);
}
// The service takes five hundred at once. One part that is refused stops the rest: what went before it is on file.
const READ_MAX = 500;
async function sendRead(ids) {
  const token = S.token;
  let changed = 0;
  for (let i = 0; i < ids.length && !gone(token); i += READ_MAX) {
    const part = ids.slice(i, i + READ_MAX), r = await api("notices_read", { ids: part });
    changed += r.changed; changes++;               // a list asked for before this is asked for again (data.js)
    if (!gone(token)) nowRead(part, r.changed);
  }
  return { changed };
}
function readNotices(key, ids) {
  const kind = S.notices.data && S.notices.of ? JSON.parse(S.notices.of).kind : null;            // the kind the rows on the screen are of
  const done = saveRun({ key: "read|" + key, kind: "notices", ids,
    send: () => sendRead(ids),
    stands: async () => (await noticesOnFile(ids, kind)).every((n) => n.read),
    took: (r) => { nowRead(ids, 0); if (!r) toast(savedSay(null, "")); renderAll(); if (r) load("notices", true); },
    failed: (e, why) => { toast(refused(tr("Notices"), why), true); renderAll(); load("notices", true); },
    unsure: renderAll });
  renderAll();
  return done;
}
function openNotice(n) { if (isUnread(n)) readNotices(String(n.id), [n.id]); }
// Marks the unread notices that are on the screen (the kind filter respected), never ones the person has not seen.
function markListed() {
  if (isOld("notices")) return;                    // another kind is chosen and not there yet: these are not "these" any more
  const ids = S.notices.data ? S.notices.data.rows.filter(isUnread).map((n) => n.id) : [];
  if (ids.length) readNotices("all", ids);
}
/* ----------------------------------------------------------- the screen */
function noticeRow(n) {
  const meta = [n.person ? el("span", { text: n.person }) : null, !blank(n.ip) ? el("span", { class: "ntc-ip", text: tr("Address {ip}", { ip: n.ip }) }) : null];
  const save = n.read ? null : readSave(n), unsure = !!save && save.unsure, unread = isUnread(n);
  return el("li", { class: "ntc" + (unread ? " is-unread" : ""), "data-id": String(n.id) },
    el("button", { type: "button", class: "person-open ntc-open", onclick: () => openNotice(n) },
      el("span", { class: "ntc-meta" },
        unread ? el("span", { class: "tag act", text: tr("Unread") }) : unsure ? el("span", { class: "tag line unsure" }, "?\u00a0", tr("Not known")) : null,
        el("span", { class: "lbl ntc-kind", text: kindLabel(n.kind) }),
        el("span", { class: "num", text: when(n.created_at) })),
      el("span", { class: "ntc-body", text: noticeText(n) }),
      meta.some(Boolean) ? el("span", { class: "ntc-meta" }, meta) : null));
}
function renderNotices() {
  const st = S.notices, d = st.data, shown = !!S.doc && !!d && !(st.err && isOld("notices"));            // a list stands there, not an error
  const going = shown ? new Set(readSaves().flatMap((save) => save.o.ids)) : null;
  if (going) d.rows.forEach((n) => { if (n.read) going.delete(n.id); });
  const kinds = NOTICE_KINDS.concat(st.kind && !NOTICE_KINDS.includes(st.kind) ? [st.kind] : []);
  const sec = screenBox("notices", tr("Notices"), "notices", [
    shown ? el("span", { class: "meta-bit", id: "notices-unread", text: tr(st.kind ? "Unread, all kinds: {n}" : "Unread: {n}", { n: Math.max(0, d.unread - going.size) }) }) : null,
    S.doc ? el("label", { class: "filter" }, el("span", { class: "lbl", text: tr("Kind") }),
      el("select", { id: "n-kind", onchange: (e) => { st.kind = e.target.value; st.limit = NOTICE_PAGE; load("notices"); } },
        el("option", { value: "", text: tr("All kinds") }), kinds.map((k) => el("option", { value: k, selected: st.kind === k ? true : null, text: kindLabel(k) })))) : null,
    el("button", { type: "button", class: "btn", id: "notices-all", disabled: shown && !isOld("notices") && d.rows.some(isUnread) && !S.saves["read|all"] ? null : true, onclick: markListed, text: tr("Mark these as read") })]);
  if (!S.doc) { pending(sec, "snap", "doc"); return sec; }
  if (pending(sec, "notices", "notices")) return sec;
  if (readSaves().some((save) => save.unsure)) sec.append(unsureBox("notices", "notices-unsure"));
  put(sec, oldNote("notices"));
  if (!d.rows.length) return put(sec, el("p", { class: "frame", id: "notices-empty", text: tr(st.kind ? "No notices of this kind." : "No notices.") }));
  sec.append(el("div", { class: "frame ntc-frame" + (isOld("notices") ? " is-old" : "") }, el("ul", { class: "ntc-list", id: "notices" }, d.rows.map(noticeRow))));
  if (d.more) put(sec, el("p", { class: "small", id: "notices-more-note", text: tr(d.capped ? "Showing the latest {n}. Older notices are not shown." : "Showing the latest {n}.", { n: d.rows.length }) }),
    d.capped ? null : el("button", { type: "button", class: "btn", id: "notices-older", disabled: st.busy ? true : null, onclick: showOlder, text: tr(st.busy ? "Loading…" : "Show older") }));
  return sec;
}
