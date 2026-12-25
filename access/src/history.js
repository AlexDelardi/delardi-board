/* Delardi Access — history.js
   What was changed, by whom, for whom and when: under Rights (historyFrame) the lines of the person who stands there, or everybody's;
   in the card (historyBox) one person's. The snapshot brings the latest 200 lines; older ones are asked for (action "history"), 100
   at a time. The service from before wave 6 has no such action and sends no total (log_total): there is no "Show older" then. */
Object.assign(RU, {
  "Who": "Кто", "Whom": "Кому", "What": "Что", "This person": "Этот сотрудник", "History of {name}": "История: {name}", "Whose history": "Чья история",
  "The latest {n} of {m} changes.": "Последние изменения: {n} из {m}.", "Those among the latest {n} changes.": "Из последних изменений ({n}).", "Show all": "Показать все",
  "a right that is no longer used ({k})": "право, которого больше нет ({k})",
});
PL.changes = { en: ["change", "changes"], ru: ["изменение", "изменения", "изменений"] };
const CARD_LINES = 10;
function historyWhat(h) {
  const v = (x) => (blank(x) ? tr("empty") : x), onOff = tr(h.new_value === "true" ? "On" : "Off").toLowerCase();
  if (h.action === "right") return (RIGHT_LABEL[h.field] ? tr(RIGHT_LABEL[h.field]) : tr("a right that is no longer used ({k})", { k: String(h.field || "").replace(/^can_/, "").replace(/_/g, " ") })) + ": " + onOff;
  if (h.action === "profile" && h.field === "sells") return tr("Sells") + ": " + onOff;
  if (h.action === "profile") return tr(h.field === "rep" ? "Sales rep name" : "Role") + ": " + v(h.old_value) + " → " + v(h.new_value);
  if (h.action === "active") return tr(h.new_value === "true" ? "switched on" : "switched off");
  return { add: tr("added"), passcode: tr("new passcode"), passcode_view: tr("passcode looked up") }[h.action] || h.action;
}
function historyLine(h, short) {
  return el("li", { class: "h-line", "data-action": h.action, "data-id": h.log_id },
    el("span", { class: "h-who", text: h.actor }), short ? null : el("span", { class: "h-person", text: h.person }), el("span", { class: "h-what", text: historyWhat(h) }), el("span", { class: "h-when", text: when(h.at) }));
}
/* What is known of the history of one person, or of everybody (id null):
     rows   newest first: the snapshot's lines and the older ones that were asked for
     total  how many there are; null: not known yet (one person's, when the snapshot does not hold them all)
     more   the service has older ones
     st     what was asked for: { rows, total, top (the newest line counted in total), upto (the newest line there was), busy, err }
   It stands beside the snapshot in S.snap, so a lock takes it along. New changes come with every snapshot; when so many came
   meanwhile that lines may be missing between it and the older ones, those are let go. */
function histOf(id) {
  const snap = (S.doc && S.doc.history) || [], mine = id ? snap.filter((h) => h.person_id === id) : snap, log = S.doc && S.doc.log_total;
  if (!isCount(log)) return { rows: mine, total: null, more: false, old: true, st: null };
  const asked = S.snap.hist || (S.snap.hist = {}), key = id || "";
  if (asked[key] && snap.length && asked[key].rows.length && Math.min(...snap.map((h) => h.log_id)) > asked[key].upto) delete asked[key];
  const st = asked[key] || null, have = new Set(mine.map((h) => h.log_id));
  const rows = st ? mine.concat(st.rows.filter((h) => !have.has(h.log_id))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.log_id - a.log_id) : mine;
  const total = !id ? Math.max(Number(log), rows.length) : st && isCount(st.total) ? st.total + rows.filter((h) => h.log_id > st.top).length : log <= snap.length ? rows.length : null;
  return { rows, total, more: total === null || rows.length < total, old: false, st };
}
// Older lines; of one person whose total is not known, the first hundred.
async function histLoad(id) {
  const slot = S.snap, token = S.token, { rows, total, st: was } = histOf(id), first = !!id && total === null;
  if (was && was.busy) return;
  const st = slot.hist[id || ""] = Object.assign(was || { rows: [], total: null, top: 0, upto: 0 }, { busy: true, err: null });
  const newest = Math.max(0, ...S.doc.history.map((h) => h.log_id));
  const a = document.activeElement, older = !!a && a.classList.contains("h-older");
  histDraw();
  try {
    const r = await api("history", Object.assign(id ? { person_id: id } : {}, !first && rows.length ? { before: rows[rows.length - 1].log_id } : {}));
    if (gone(token) || slot.hist[id || ""] !== st) return;
    const got = new Set(r.rows.map((h) => h.log_id)), top = Math.max(newest, ...r.rows.map((h) => h.log_id));
    st.rows = rows.concat(st.rows).filter((h) => !got.has(h.log_id) && got.add(h.log_id)).concat(r.rows);
    st.upto = Math.max(st.upto, top);
    if (first) { st.total = Number(r.total); st.top = r.rows.length ? Math.max(...r.rows.map((h) => h.log_id)) : top; }
  } catch (e) {
    if (gone(token)) return;
    st.err = e.message;
  }
  st.busy = false;
  histDraw();
  // the last ones have come and "Show older" is gone: the keyboard goes on at the first of them
  const next = older && focusLost() && document.querySelectorAll(".history > li")[rows.length];
  if (next) { next.tabIndex = -1; next.focus({ preventScroll: true }); }
}
// Only what shows the history is drawn: Rights, and the box in a card (a passcode may be on show beside it).
function histDraw() {
  if (route().name === "rights") renderAll();
  historyFollow();
}
// For the card: its box says what is known now. To be called when a reading came and the card itself is not drawn again.
function historyFollow() { document.querySelectorAll(".h-one").forEach((n) => n.paint()); }
// The lines with their head, and under them why older ones did not come and "Show older". shown: how many of them, none for all
function historyList(id, h, listId, short, shown) {
  const rows = shown ? h.rows.slice(0, shown) : h.rows, st = h.st || {};
  return [
    rows.length ? el("div", { class: "h-table" + (short ? " short" : "") },
      el("div", { class: "h-head", "aria-hidden": "true" }, ["Who", short ? null : "Whom", "What", "When"].filter(Boolean).map((t) => el("span", { text: tr(t) }))),
      el("ul", { class: "history", id: listId }, rows.map((x) => historyLine(x, short)))) : h.total === null && !h.old ? null : el("p", { class: "small", id: listId + "-empty", text: tr("No changes yet.") }),
    st.err ? el("p", { class: "notice", role: "alert", id: listId + "-err", text: st.err }) : null,
    h.more && !shown ? el("button", { type: "button", class: "btn h-older", id: listId + "-older", disabled: st.busy ? true : null, onclick: () => histLoad(id), text: tr(st.busy ? "Loading…" : st.err ? "Try again" : "Show older") }) : null,
  ];
}
const histCount = (h, id) => (h.old ? (h.rows.length || id ? tr(id ? "Those among the latest {n} changes." : "The latest {n} changes.", { n: S.doc.history.length }) : null)
  : h.total === null ? null : h.rows.length < h.total ? tr("The latest {n} of {m} changes.", { n: h.rows.length, m: h.total }) : h.total ? pl(h.total, "changes") : null);
// One person's lines are not all in the snapshot: asked for once, when they are first drawn.
const histAsk = (id, h) => { if (id && h.total === null && !h.old && !h.st) queueMicrotask(() => { if (!S.locked && S.doc && !histOf(id).st) histLoad(id); }); };
// Under Rights: the history of what one is looking at. A person: theirs, until "Everybody" is pressed; another person: theirs again.
function historyFrame(p) {
  const all = !p || S.snap.histAll === p.person_id, id = all ? null : p.person_id, h = histOf(id);
  const pick = (key, label, on, to) => el("button", { type: "button", class: "btn", id: key, "aria-pressed": on ? "true" : "false", onclick: () => { S.snap.histAll = to; renderAll(); }, text: tr(label) });
  histAsk(id, h);
  return el("section", { class: "frame", id: "rights-history", "aria-labelledby": "history-title" },
    el("div", { class: "phead" }, el("h2", { class: "h2", id: "history-title", text: id ? tr("History of {name}", { name: p.name }) : tr("History") }), el("span", { class: "small", id: "history-n", text: histCount(h, id) || "" })),
    p ? el("div", { class: "h-pick", role: "group", "aria-label": tr("Whose history") }, pick("history-one", "This person", !all, null), pick("history-all", "Everybody", all, p.person_id)) : null,
    historyList(id, h, "history"));
}
/* The history of one person, for their card (card.js): the ten newest lines, "Show all" the rest; null while there is nothing to show. */
function historyBox(personId) {
  if (!S.doc || !personById(personId)) return null;
  const first = histOf(personId);
  if (!first.rows.length && !first.more) return null;
  const box = el("section", { class: "part h-one", "aria-label": tr("History") });
  box.paint = () => {
    if (!S.doc) return;
    const h = histOf(personId), open = S.snap.histOpen === personId, less = !open && (h.rows.length > CARD_LINES || h.more);
    if (h.rows.length < CARD_LINES) histAsk(personId, h);
    const had = box.contains(document.activeElement) ? document.activeElement.id : "";
    box.replaceChildren();
    put(box, el("div", { class: "part-head h-one-head" }, el("h3", { text: tr("History") }), el("span", { class: "small", text: less ? "" : histCount(h, personId) || "" })),
      historyList(personId, h, "card-history", true, less ? CARD_LINES : 0),
      less && h.rows.length ? el("button", { type: "button", class: "btn h-older", id: "card-history-all", onclick: () => { S.snap.histOpen = personId; if (h.total === null && !h.st) histLoad(personId); else box.paint(); },
        text: tr("Show all") + (h.total === null ? "" : " (" + h.total + ")") }) : null);
    const back = had && (box.querySelector("#" + had) || box.querySelector(".h-older"));
    if (back) back.focus({ preventScroll: true });
  };
  box.paint();
  return box;
}
