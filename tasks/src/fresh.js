/* Delardi Task tracker — fresh.js
   The one snapshot of the tasks, asked for at the start and again on a tab, on coming back to the page, by Refresh, and quietly
   every few minutes. While a new one is asked for the lists stay; when it does not come they stay too, and the reason is said
   ("As of" is always the time they were read). The open task follows: what others changed comes in where nothing was typed.
   After midnight in Tashkent the lists and the open task are drawn again, so that "Today" is today. */
Object.assign(RU, {
  "As of {t}": "На {t}", "Refresh": "Обновить", "Refreshing…": "Обновляем…", "The list below is from {t}.": "Список ниже загружен в {t}.",
});
const FRESH_MS = 4 * 60000;
let loadSeq = 0;                   // the latest request: an older answer is dropped
// silent: by the clock, not by the person: when it fails nothing is said.
async function loadTasks(silent) {
  const seq = ++loadSeq, over = () => seq !== loadSeq || S.locked;
  const rights = JSON.stringify(me());
  let came = false;
  S.askedAt = Date.now(); S.err = null; S.loading = !silent;
  if (!silent) renderAll();
  try {
    let d, n;
    do {
      if (saveNow && !askOpen) await saveNow;      // read after what is being saved, or the list would show it as it was; a question that stands open sends nothing
      if (over()) return;
      n = changes;
      d = await api("snapshot");
      if (over()) return;
    } while (n !== changes);
    S.doc = d; S.at = Date.now(); S.staleErr = null; came = true;
    heldStill();
    const saved = sstore(RIBBON_KEY);
    if (!ribbons().includes(S.ribbon)) S.ribbon = ribbons().includes(saved) ? saved : ribbons()[0] || null;
  } catch (e) {
    if (over()) return;
    if (!S.doc) S.err = e.say; else if (!silent) S.staleErr = e.say;
  }
  S.loading = false;
  renderAll();
  panelBare();
  if (came && rights !== JSON.stringify(me())) panelRights();
  taskFollow();
  leftLook(came);
  if (came) linesStill();
}
// The open task, read again when the list says it has moved, and when the list does not hold it (archived, finished long ago, or not for
// this person any more: only the service can tell which).
function taskFollow() {
  const p = S.panel, t = p && p.task, row = t && S.doc && S.doc.tasks.find((x) => x.task_id === t.task_id);
  if (t && !(row && !olderThan(t, row))) panelAgain(p);
}
// Asked for by the person: a tab, coming back, Refresh. The archive has a list of its own.
function askAgain() {
  if (S.locked || (!S.doc && !S.err)) return;      // the first one is still on its way
  loadTasks();
  if (route().name === "archive") loadArchive(true);
}
/* By the clock. The service counts every request as use of the session, so the page asks by itself only while somebody is there:
   it needs a touch, a key or the wheel since it last asked. An iPad left alone still ends its session in time. */
function byTheClock() {
  if (S.locked || !S.doc || document.visibilityState !== "visible") return;
  if (drawnDay !== todayStr()) renderAll();
  if (!S.loading && Date.now() - S.askedAt >= FRESH_MS && lastActive > S.askedAt) loadTasks(true);
}
setInterval(byTheClock, 30000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") askAgain(); });
// For the top of a screen: how old the lists are, with Refresh; and under it, why the last one brought nothing.
const freshBox = () => (S.doc ? el("span", { class: "fresh" }, el("span", { class: "small", id: "as-of", text: tr("As of {t}", { t: fmtTime(S.at) }) }),
  el("button", { type: "button", class: "btn subtle", id: "refresh", disabled: S.loading ? true : null, onclick: askAgain, text: tr(S.loading ? "Refreshing…" : "Refresh") })) : null);
const staleErr = () => (S.doc && S.staleErr ? errorBox("stale-err", said(S.staleErr) + " " + tr("The list below is from {t}.", { t: fmtTime(S.at) })) : null);
