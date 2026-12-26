/* Delardi Task tracker — team.js
   Team: everybody's open tasks on this ribbon, by scope, with the filters: a column for each scope where the frame is wide enough and
   no task is open (css/team.css), else one list. A card dropped on another scope takes it. */
Object.assign(RU, {
  "Clear filters": "Сбросить фильтры", "No access any more": "Уже без доступа", "Search": "Поиск",
});
const NOBODY = "-";                // in the Owner filter: the tasks without an owner
// Who owns an open task here and is not among the people of this ribbon any more
const ownersGone = () => { const here = peopleOf(S.ribbon); return [...new Set(tasksHere().filter((t) => t.status !== "done" && t.owner && !here.includes(t.owner)).map((t) => t.owner))].sort((a, b) => a.localeCompare(b)); };
const ownerKnown = (n) => n === NOBODY || peopleOf(S.ribbon).includes(n) || ownersGone().includes(n);
const filtered = () => JSON.stringify(S.filters) !== JSON.stringify(noFilters());
const OPEN = STATUSES.slice(0, 3);
// The filters that are set, in words, for paper
function filtersSaid() {
  const f = S.filters, q = f.q.trim();
  return [f.owner && [tr("Owner"), f.owner === NOBODY ? tr("Nobody") : f.owner], f.status !== "open" && [tr("Status"), statusName(f.status)], f.high && [tr("Priority"), tr("High")], q && [tr("Search"), q]]
    .filter(Boolean).map((x) => x.join(": ")).join(" · ");
}
function renderTeam(main) {
  const f = S.filters;
  const sec = listScreen("screen-team", tr("Team"), [ribbonSwitch(), newTaskButton()]);
  main.append(sec);
  if (pending(sec)) return;
  const opt = ([v, text]) => el("option", { value: v, text });
  const sel = (id, label, value, kids, on) => {
    const box = el("select", { id, onchange: (e) => { on(e.target.value); filtersKeep(); renderAll(); } }, kids);
    box.value = value;
    return el("label", { class: "filter" }, el("span", { class: "lbl", text: label }), box);
  };
  const gone = ownersGone();
  if (f.owner && f.owner !== NOBODY && !gone.includes(f.owner) && !peopleOf(S.ribbon).includes(f.owner)) gone.push(f.owner);      // the last task has gone, the filter still says whose
  const owners = [["", tr("Everyone")], [NOBODY, tr("Nobody")]].concat(peopleOf(S.ribbon).map((n) => [n, n])).map(opt).concat(gone.length ? el("optgroup", { label: tr("No access any more") }, gone.map((n) => opt([n, n]))) : []);
  const q = el("input", { type: "search", id: "f-q", value: f.q, placeholder: tr("Search tasks"), "aria-label": tr("Search tasks"),
    oninput: (e) => { f.q = e.target.value; filtersKeep(); drawColumns(); } });
  sec.append(el("div", { class: "filters", role: "group", "aria-label": tr("Filters") },
    sel("f-owner", tr("Owner"), f.owner, owners, (v) => { f.owner = v; }),
    sel("f-status", tr("Status"), f.status, [["open", tr("Open")]].concat(OPEN.map(([v, l]) => [v, tr(l)])).map(opt), (v) => { f.status = v; }),
    sel("f-pri", tr("Priority"), f.high ? "high" : "", [["", tr("Any priority")], ["high", tr("High")]].map(opt), (v) => { f.high = v === "high"; }),
    el("label", { class: "filter grow" }, el("span", { class: "lbl", text: tr("Search") }), findBox(q))));
  const said = el("p", { class: "small", id: "filters-said" }), hint = el("p", { class: "small", id: "drag-hint", text: tr("Drag a card to another column to change its scope.") });
  const cols = el("div", { class: "cols", id: "cols", style: "--n:" + scopesOf(S.ribbon).length });
  sec.append(said, hint, cols);
  function clearFilters() { S.filters = noFilters(); filtersKeep(); renderAll(); $("#f-owner").focus({ preventScroll: true }); }
  // Drag and drop: a card dropped on another column takes that scope. The order inside a column stays by due date.
  let dragId = null;
  const clearMarks = () => { for (const n of cols.querySelectorAll(".is-over, .is-dragging")) n.classList.remove("is-over", "is-dragging"); };
  function moveTo(id, s) {
    const t = S.doc && S.doc.tasks.find((x) => x.task_id === id);
    if (!t || t.scope_id === s.scope_id) return;
    saveQuick(t, { scope_id: s.scope_id }, (x) => x.scope_id === s.scope_id, () => tr("Moved to {s}.", { s: scopeName(s.scope_id) }));
  }
  function drawColumns() {
    const needle = f.q.trim().toLowerCase(), some = filtered();
    const open = listed("team " + S.ribbon + JSON.stringify(f)).filter((t) => t.status !== "done");
    const list = open.filter((t) => (f.status === "open" || t.status === f.status) && (!f.owner || (f.owner === NOBODY ? !t.owner : t.owner === f.owner || t.helper === f.owner))
      && (!f.high || t.priority === "high") && (!needle || (t.title + " " + (t.notes || "") + " " + (t.owner || "")).toLowerCase().includes(needle))).sort(byDue);
    standing(list);
    said.textContent = filtersSaid();
    cols.innerHTML = "";
    cols.classList.toggle("is-filtered", some);
    for (const s of scopesOf(S.ribbon)) {
      const mine = list.filter((t) => t.scope_id === s.scope_id);
      const rows = mine.map((t) => {
        const li = taskRow(t, { scope: false });
        li.draggable = !held.has(t.task_id);
        li.addEventListener("dragstart", (e) => { dragId = t.task_id; li.classList.add("is-dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.title); });
        li.addEventListener("dragend", () => { dragId = null; clearMarks(); });
        return li;
      });
      const head = groupHead(LANG === "ru" ? s.name_ru : s.name_en, openOf(mine));
      head.classList.add("col-title");
      const col = el("div", { class: "col" + (mine.length ? "" : " is-empty"), "data-scope": s.slug }, head,
        mine.length ? el("ul", { class: "tasks" }, rows) : el("p", { class: "small none", text: "—" }));
      col.addEventListener("dragover", (e) => { if (dragId === null) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; col.classList.add("is-over"); });
      col.addEventListener("dragleave", (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove("is-over"); });
      col.addEventListener("drop", (e) => { if (dragId === null) return; e.preventDefault(); const id = dragId; dragId = null; clearMarks(); moveTo(id, s); });
      cols.append(col);
    }
    // nothing there: said once, without a row of empty scopes under it
    const none = $("#team-empty"); if (none) none.remove();
    cols.hidden = hint.hidden = !list.length;
    if (!list.length) cols.before(some && open.length ? emptyBox("team-empty", tr("Nothing matches these filters."), "", { label: tr("Clear filters"), run: clearFilters, id: "filters-clear" })
      : emptyBox("team-empty", tr("Nothing here. Enjoy it, or add a task.")));
  }
  drawColumns();
}
