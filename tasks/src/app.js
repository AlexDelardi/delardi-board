/* ===========================================================================
   Delardi task tracker — the page. Two ribbons (Shop floor, Backoffice), each
   with its scopes; My tasks, Team, Done, and for a manager the Archive.
   The page talks to tasks-api only; who may do what is decided there and in
   the database, and what it refuses is shown as it is said.
   Nothing is kept once the page is locked: tasks are dropped, and the home page's sign-in takes over.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/tasks-api";
const SESSION_KEY = "tasks_session";      // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "tasks_last_active";   // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const RIBBON_KEY = "tasks_ribbon";        // sessionStorage: the ribbon on screen
const IDLE_MIN = 15;                      // touch devices only

/* ---------------------------------------------------------------- language
   English is written in the code; Russian comes from this table, keyed by the
   English. Anything missing from the table simply shows in English. */
const RU = {
  "Tasks": "Задачи", "Task tracker": "Задачи",
  "Locked.": "Заблокировано.",
  "This account does not have access to the task tracker.": "У этой учётной записи нет доступа к задачам.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "Something went wrong on the server.": "Ошибка на сервере.",
  "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.",
  "Request failed ({n})": "Ошибка запроса ({n})",
  "Cancel": "Отмена", "Close": "Закрыть", "Try again": "Повторить", "Save": "Сохранить", "Saving…": "Сохраняю…",
  "Loading the tasks…": "Загружаю задачи…",
  // ribbons, tabs
  "Shop floor": "Бутик", "Backoffice": "Бэк-офис", "Ribbon": "Раздел",
  "My tasks": "Мои задачи", "Team": "Команда", "Done": "Готово",
  "New task": "Новая задача",
  // groups
  "Overdue": "Просрочено", "Today": "Сегодня", "This week": "На этой неделе", "Later": "Позже", "No date": "Без срока",
  "Nothing here. Enjoy it, or add a task.": "Здесь пусто. Можно добавить задачу.",
  "Nothing matches these filters.": "По этим фильтрам ничего нет.",
  "No finished tasks in the last 60 days.": "За последние 60 дней завершённых задач нет.",
  "Finished tasks stay here for 60 days.": "Завершённые задачи остаются здесь 60 дней.",
  // task fields
  "Title": "Название", "Scope": "Направление", "Owner": "Ответственный", "With": "Вместе с", "Due": "Срок", "Priority": "Приоритет",
  "Status": "Статус", "Notes": "Заметки", "Checklist": "Чек-лист", "Comments": "Комментарии", "History": "История", "Clients": "Клиенты", "Piece": "Изделие",
  "Normal": "Обычный", "High": "Высокий", "High priority": "Высокий приоритет",
  "To do": "К выполнению", "In progress": "В работе", "Waiting": "Ожидание",
  "Nobody": "Никто", "Anyone helping (optional)": "Кто помогает (необязательно)",
  "Catalogue reference (optional)": "Артикул из каталога (необязательно)",
  "Open in the Catalogue": "Открыть в каталоге",
  "Sensitive: seen only by those with that right": "Конфиденциально: видно только тем, у кого есть это право",
  "Sensitive": "Конфиденциально",
  "What needs doing?": "Что нужно сделать?",
  "Add a step": "Добавить шаг", "Add": "Добавить", "Remove": "Убрать", "Remove the step": "Убрать шаг",
  "Add a comment": "Добавить комментарий", "Write a comment…": "Напишите комментарий…", "Send": "Отправить",
  "No comments yet.": "Комментариев пока нет.",
  "Find a client by name or reference": "Найти клиента по имени или номеру",
  "Client attached": "Клиент прикреплён", "{n} clients attached": "Клиентов прикреплено: {n}",
  "Client names are shown to people with CRM access.": "Имена клиентов видны тем, у кого есть доступ к CRM.",
  "No client found.": "Клиент не найден.",
  "Remove the client": "Убрать клиента", "Open the client's card": "Открыть карточку клиента",
  "Add the task": "Добавить задачу", "Save changes": "Сохранить изменения", "Saved.": "Сохранено.", "Task added.": "Задача добавлена.",
  "Mark done": "Готово", "Reopen": "Вернуть в работу", "Done.": "Готово.", "Reopened.": "Возвращено в работу.",
  "Archive": "В архив", "Archive this task?": "Убрать задачу в архив?",
  "It leaves every list. It is kept, and a manager can restore it.": "Она исчезнет из всех списков, но сохранится: руководитель может её вернуть.",
  "Archived.": "Убрано в архив.",
  "Drag a card to another column to change its scope.": "Перетащите карточку в другой столбец, чтобы сменить направление.", "Moved to {s}.": "Перенесено: {s}.",
  "Give the task a title.": "Укажите название задачи.",
  "From the Weekly Board.": "Перенесено с еженедельной доски.",
  "Added by {who}, {when}": "Добавил(а) {who}, {when}",
  "Only a manager can give a task to someone else.": "Передать задачу другому может только руководитель.",
  "Only a manager can archive a task.": "Убрать задачу в архив может только руководитель.",
  "That task was not found.": "Задача не найдена.",
  "This task is archived. Restore it to change it.": "Задача в архиве. Верните её, чтобы изменить.", "This task is archived.": "Задача в архиве.",
  "Tagging a client needs CRM access.": "Чтобы прикрепить клиента, нужен доступ к CRM.",
  "That person does not use this part of the tracker.": "Этот человек не работает с этим разделом.",
  "Write the comment first.": "Сначала напишите комментарий.",
  "Comment not sent yet": "Комментарий ещё не отправлен", "Changes made while saving are not saved yet": "Изменения, сделанные во время сохранения, ещё не сохранены", "Sending…": "Отправка…", "Step not added yet": "Шаг ещё не добавлен",
  "This account cannot add tasks there.": "Эта учётная запись не может добавлять сюда задачи.",
  "A task stays on its ribbon: choose one of its scopes.": "Задача остаётся в своём разделе: выберите одно из его направлений.",
  // filters
  "Everyone": "Все", "Open": "Открытые", "Any priority": "Любой приоритет", "Search tasks": "Поиск по задачам", "Filters": "Фильтры",
  "{done} of {all}": "{done} из {all}",
  "due {d}": "срок {d}", "today": "сегодня", "tomorrow": "завтра", "yesterday": "вчера",
  "done {d}": "готово {d}",
  // the archive (the section's name is a noun, the button's a verb: see trc)
  "Archive | section": "Архив",
  "Loading the archive…": "Загружаю архив…",
  "Nothing is archived.": "В архиве пусто.",
  "Showing the latest {n} of {total}.": "Показаны последние {n} из {total}.",
  "Archived by {who}, {when}": "Отправлено в архив: {who}, {when}", "Archived": "В архиве",
  "Unassigned": "Без ответственного",
  "Restore": "Вернуть", "Restored.": "Задача возвращена.",
  "Only a manager can see the archive.": "Архив виден только руководителю.",
  // history words
  "created": "создано", "changed": "изменено", "archived": "в архив", "restored": "возвращено", "carried_over": "перенесено с доски", "suggestion_accepted": "принято предложение",
};
const PL = {
  task: { en: ["task", "tasks"], ru: ["задача", "задачи", "задач"] },
  comment: { en: ["comment", "comments"], ru: ["комментарий", "комментария", "комментариев"] },
};
function initialLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en" || v === "ru") return v;
  } catch (e) { /* storage blocked */ }
  return /^ru\b/i.test(navigator.language || "") ? "ru" : "en";
}
let LANG = initialLang();
function tr(s, vars) {
  let out = (LANG === "ru" && Object.prototype.hasOwnProperty.call(RU, s)) ? RU[s] : s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return out;
}
// The same English word with two Russian ones: "Archive" the button (a verb) and "Archive" the section (a noun).
// The table holds the second under "word | context"; English shows the word alone.
function trc(s, ctx) {
  const k = s + " | " + ctx;
  return LANG === "ru" && Object.prototype.hasOwnProperty.call(RU, k) ? RU[k] : tr(s);
}
function pl(n, key) {
  const f = PL[key][LANG];
  if (LANG === "ru") {
    const a = Math.abs(n) % 10, b = Math.abs(n) % 100;
    const i = a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2;
    return n + " " + f[i];
  }
  return n + " " + (n === 1 ? f[0] : f[1]);
}
function setLang(l) {
  LANG = l;
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* ignore */ }
  document.documentElement.lang = l;
  renderAll();
  if (S.panel) renderPanel();
  if (S.locked) renderGate();
}

/* -------------------------------------------------------------------- state */
const S = {
  token: null, name: null, expires_at: null,
  locked: true,
  doc: null, err: null,              // the snapshot: me, scopes, people, tasks
  ribbon: null,                      // "floor" or "backoffice"
  filters: { owner: "", status: "open", high: false, q: "" },   // the Team screen's
  panel: null,                       // { task (as loaded, or null for a new one), form, busy, err, dirty, found, searching,
                                     //   comment, step (typed, not yet sent or added), sending (the comment text on its way), told (Save said what is pending, per field: { comment, step }), said (those lines were announced),
                                     //   heard, heardAt (how many Send answers landed, and the last one's updated_at: a Save answer older than one keeps its comments) }
  archive: null,                     // { list, total, err } once asked for (managers only); archived tasks are not in the snapshot
};

/* ----------------------------------------------------------------- helpers */
function $(sel, root) { return (root || document).querySelector(sel); }
// el(tag, attrs, ...children): children may be strings, nodes or arrays of them.
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") { if (v) n.className = v; }
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else if (k === "html") n.innerHTML = v;        // fixed markup from this file only, never data
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  const add = (kid) => {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(add); return; }
    n.appendChild(typeof kid === "string" || typeof kid === "number" ? document.createTextNode(String(kid)) : kid);
  };
  kids.forEach(add);
  return n;
}
function blank(v) { return v === null || v === undefined || String(v).trim() === ""; }
function markInvalid(input, bad) {
  if (!input) return;
  if (bad) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
}
// Dates on screens: "16 Nov 2026" / "16 ноя 2026", always the boutique's day (Tashkent).
// Month names come from fixed lists, not from Intl, whose Russian short months carry a dot.
const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"],
};
const TZ = "Asia/Tashkent";
function tashkentDay(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const parts = {};
  for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d)) parts[p.type] = p.value;
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
}
function fmtDate(iso) {
  if (blank(iso)) return "—";
  const t = tashkentDay(iso);
  if (!t) return "—";
  return t.d + " " + MONTHS[LANG === "ru" ? "ru" : "en"][t.m - 1] + " " + t.y;
}
function fmtDateNum(iso) {
  const t = blank(iso) ? null : tashkentDay(iso);
  if (!t) return "—";
  return String(t.d).padStart(2, "0") + "." + String(t.m).padStart(2, "0") + "." + t.y;
}
// "14:05" in Tashkent time, so it agrees with fmtDate around midnight
function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
function toast(msg, isErr) {
  const t = $("#toast");
  t.textContent = msg;
  t.title = msg;   // cut to one line over an open panel's heading on a narrow screen: the whole text stays here
  t.classList.toggle("err", !!isErr);
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 4200);
}
function sstore(key, val) {
  try {
    if (val === undefined) return sessionStorage.getItem(key);
    if (val === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, String(val));
  } catch (e) { /* storage blocked: the session lives in memory only */ }
  return null;
}
const touchDevice = () => window.matchMedia("(pointer: coarse)").matches;

/* --------------------------------------------------------------------- api */
// 20 s; window.__API_TIMEOUT_MS is a test-only override that can only shorten it.
function apiLimit() {
  const ms = Number(window.__API_TIMEOUT_MS);
  return ms > 0 && ms < 20000 ? ms : 20000;
}

async function api(action, body) {
  const payload = Object.assign({ action }, body || {});
  if (S.token) payload.token = S.token;
  // A request that hangs is cut after 20 s (window.__API_TIMEOUT_MS: test-only override),
  // so a busy panel can always be released.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), apiLimit());
  let res, data = {};
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctl.signal });
    // the timer stays on while the body is read
    try { data = await res.json(); } catch (e) { if (ctl.signal.aborted) throw e; /* empty body */ }
  } catch (e) {
    const err = new Error(ctl.signal.aborted ? tr("The server did not answer. Try again.") : tr("No connection. Check the Wi-Fi and try again."));
    err.status = 0;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // A lost session locks the page, and so does lost access (403): a right taken away mid-session must not leave the
    // tasks already loaded, or an open panel, readable behind an error message.
    if (res.status === 401 || res.status === 403) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error || "";            // the server's sentence as sent, before any translation
    throw err;
  }
  return data;
}

/* --------------------------------------------------------------- the tasks
   One snapshot holds everything the lists show. A change answers with the task as it now stands, which is put
   back into the snapshot; the lists are then redrawn from it. */
const me = () => (S.doc && S.doc.me) || {};
const scopesOf = (ribbon) => ((S.doc && S.doc.scopes) || []).filter((s) => s.ribbon === ribbon);
const scopeName = (id) => { const s = ((S.doc && S.doc.scopes) || []).find((x) => x.scope_id === id); return s ? (LANG === "ru" ? s.name_ru : s.name_en) : ""; };
const peopleOf = (ribbon) => ((S.doc && S.doc.people) || []).filter((p) => p[ribbon]).map((p) => p.name);
const ribbons = () => ["floor", "backoffice"].filter((r) => me()[r]);
const RIBBON_NAME = { floor: "Shop floor", backoffice: "Backoffice" };
const STATUSES = [["todo", "To do"], ["in_progress", "In progress"], ["waiting", "Waiting"], ["done", "Done"]];
const statusName = (s) => tr((STATUSES.find((x) => x[0] === s) || ["", s])[1]);
const tasksHere = () => ((S.doc && S.doc.tasks) || []).filter((t) => t.ribbon === S.ribbon);

let loadSeq = 0;
async function loadTasks() {
  const seq = ++loadSeq;
  S.err = null;
  renderAll();
  try {
    const d = await api("snapshot");
    if (seq !== loadSeq || S.locked) return;
    S.doc = d;
    const saved = sstore(RIBBON_KEY);
    S.ribbon = ribbons().includes(saved) ? saved : ribbons()[0] || null;
  } catch (e) {
    if (seq !== loadSeq || S.locked) return;
    S.err = e.message;
  }
  renderAll();
}
function setRibbon(r) {
  if (!ribbons().includes(r) || r === S.ribbon) return;
  S.ribbon = r; sstore(RIBBON_KEY, r);
  S.filters.owner = "";
  renderAll();
}
// A task as the server now has it goes back into the snapshot (or leaves it, when archived).
function putTask(t) {
  if (!S.doc || !t) return;
  const list = S.doc.tasks, i = list.findIndex((x) => x.task_id === t.task_id);
  const lean = Object.assign({}, t); delete lean.comment_list; delete lean.history;
  if (t.archived) { if (i >= 0) list.splice(i, 1); }
  else if (i >= 0) list[i] = lean; else list.push(lean);
}

/* ------------------------------------------------------------------- dates */
// The boutique's day, as "YYYY-MM-DD".
function todayStr() { const t = tashkentDay(new Date().toISOString()); return t.y + "-" + String(t.m).padStart(2, "0") + "-" + String(t.d).padStart(2, "0"); }
function addDays(s, n) { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// "24 Nov" for a date this year, "24 Nov 2027" otherwise; today, tomorrow and yesterday by name.
function dayLabel(s) {
  if (blank(s)) return "";
  const t = todayStr();
  if (s === t) return tr("today");
  if (s === addDays(t, 1)) return tr("tomorrow");
  if (s === addDays(t, -1)) return tr("yesterday");
  const m = MONTHS[LANG === "ru" ? "ru" : "en"][Number(s.slice(5, 7)) - 1];
  return Number(s.slice(8, 10)) + " " + m + (s.slice(0, 4) === t.slice(0, 4) ? "" : " " + s.slice(0, 4));
}
// Which group of "My tasks" a due date falls in.
function dueGroup(s) {
  if (blank(s)) return "none";
  const t = todayStr();
  return s < t ? "overdue" : s === t ? "today" : s <= addDays(t, 7) ? "week" : "later";
}

/* --------------------------------------------------------------- task rows */
function clientChips(t) {
  const cs = t.clients || [];
  if (!cs.length) return null;
  if (!me().crm || cs.every((c) => !c.name)) return el("span", { class: "tag info client-tag", text: cs.length === 1 ? tr("Client attached") : tr("{n} clients attached", { n: cs.length }) });
  return cs.map((c) => el("span", { class: "tag info client-tag", text: c.name || c.client_id }));
}
function taskRow(t, opts) {
  const o = opts || {};
  const done = t.status === "done";
  const g = done ? null : dueGroup(t.due_on);
  const steps = t.checklist || [], ticked = steps.filter((c) => c.done).length;
  const meta = [
    o.scope === false ? null : el("span", { class: "tag line", text: scopeName(t.scope_id) }),
    t.priority === "high" && !done ? el("span", { class: "tag act", text: tr("High") }) : null,
    done ? null : t.status !== "todo" ? el("span", { class: "tag info", text: statusName(t.status) }) : null,
    t.sensitive ? el("span", { class: "tag alert", text: tr("Sensitive") }) : null,
    done ? el("span", { class: "meta-bit", text: tr("done {d}", { d: fmtDate(t.done_at) }) })
      : t.due_on ? el("span", { class: "meta-bit due" + (g === "overdue" ? " late" : ""), text: tr("due {d}", { d: dayLabel(t.due_on) }) }) : null,
    o.owner === false ? null : el("span", { class: "meta-bit who", text: (t.owner || tr("Nobody")) + (t.helper ? " + " + t.helper : "") }),
    steps.length ? el("span", { class: "meta-bit", text: tr("{done} of {all}", { done: ticked, all: steps.length }) + " ✓" }) : null,
    t.comments ? el("span", { class: "meta-bit", text: pl(t.comments, "comment") }) : null,
    clientChips(t),
  ];
  const quick = el("button", { type: "button", class: "btn quick", "data-id": t.task_id,
    onclick: (ev) => { ev.stopPropagation(); quickStatus(t, done ? "todo" : "done"); }, text: tr(done ? "Reopen" : "Mark done") });
  const open = el("button", { type: "button", class: "task-open", "aria-label": t.title, onclick: () => openTask(t.task_id) },
    el("span", { class: "item task-title", text: t.title }),
    el("span", { class: "task-meta" }, meta));
  return el("li", { class: "task" + (done ? " is-done" : "") + (g === "overdue" ? " is-late" : "") + (t.priority === "high" && !done ? " is-high" : ""), "data-id": t.task_id }, open, quick);
}
async function quickStatus(t, status) {
  try {
    putTask(await api("save", { task: { task_id: t.task_id, status } }));
    toast(tr(status === "done" ? "Done." : "Reopened."));
  } catch (e) { toast(e.message, true); }
  if (!S.locked) renderAll();
}
const byDue = (a, b) => (a.due_on || "9999").localeCompare(b.due_on || "9999") || (a.priority === "high" ? 0 : 1) - (b.priority === "high" ? 0 : 1) || a.created_at.localeCompare(b.created_at);
function newTaskButton() {
  return el("button", { type: "button", class: "btn primary", id: "new-task", onclick: () => openTask(null), text: "+ " + tr("New task") });
}
function screenHead(title, aside) {
  return el("div", { class: "screen-head" }, el("h1", { class: "title", text: title }), el("div", { class: "aside" }, aside));
}

/* ----------------------------------------------------------------- screens */
function renderMy(main) {
  const sec = el("section", { class: "screen", id: "screen-my" }, screenHead(tr("My tasks"), newTaskButton()));
  main.append(sec);
  if (pending(sec)) return;
  const mine = tasksHere().filter((t) => t.status !== "done" && (t.owner === S.name || t.helper === S.name)).sort(byDue);
  if (!mine.length) { sec.append(el("p", { class: "notice", id: "my-empty", text: tr("Nothing here. Enjoy it, or add a task.") })); return; }
  for (const [key, label] of [["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["later", "Later"], ["none", "No date"]]) {
    const list = mine.filter((t) => dueGroup(t.due_on) === key);
    if (!list.length) continue;
    sec.append(el("h2", { class: "sec-title" + (key === "overdue" ? " late" : ""), "data-group": key }, tr(label), el("span", { class: "count", text: String(list.length) })),
      el("ul", { class: "tasks", "data-group": key }, list.map((t) => taskRow(t, { owner: t.owner !== S.name }))));
  }
}
function renderTeam(main) {
  const f = S.filters;
  const sec = el("section", { class: "screen wide", id: "screen-team" }, screenHead(tr("Team"), newTaskButton()));
  main.append(sec);
  if (pending(sec)) return;
  const sel = (id, label, value, options, on) => el("label", { class: "filter" }, el("span", { class: "lbl", text: label }),
    el("select", { id, onchange: (e) => { on(e.target.value); renderAll(); const n = $("#" + id); if (n) n.focus(); } }, options.map(([v, text]) => el("option", { value: v, selected: v === value ? true : null, text }))));
  const q = el("input", { type: "search", id: "f-q", value: f.q, placeholder: tr("Search tasks"), "aria-label": tr("Search tasks"),
    oninput: (e) => { f.q = e.target.value; drawColumns(); } });
  sec.append(el("div", { class: "filters", role: "group", "aria-label": tr("Filters") },
    sel("f-owner", tr("Owner"), f.owner, [["", tr("Everyone")]].concat(peopleOf(S.ribbon).map((n) => [n, n])), (v) => { f.owner = v; }),
    sel("f-status", tr("Status"), f.status, [["open", tr("Open")]].concat(STATUSES.slice(0, 3).map(([v, l]) => [v, tr(l)])), (v) => { f.status = v; }),
    sel("f-pri", tr("Priority"), f.high ? "high" : "", [["", tr("Any priority")], ["high", tr("High")]], (v) => { f.high = v === "high"; }),
    el("label", { class: "filter grow" }, el("span", { class: "lbl", text: tr("Search tasks") }), q)));
  const cols = el("div", { class: "cols", id: "cols", style: "--n:" + scopesOf(S.ribbon).length });
  sec.append(el("p", { class: "small", id: "drag-hint", text: tr("Drag a card to another column to change its scope.") }), cols);
  // Drag and drop: a card dropped on another column takes that scope. The order inside a column stays by due date.
  let dragId = null;
  const clearMarks = () => { for (const n of cols.querySelectorAll(".is-over, .is-dragging")) n.classList.remove("is-over", "is-dragging"); };
  async function moveTo(id, s) {
    const t = S.doc && S.doc.tasks.find((x) => x.task_id === id);
    if (!t || t.scope_id === s.scope_id) return;
    try {
      putTask(await api("save", { task: { task_id: id, scope_id: s.scope_id } }));
      toast(tr("Moved to {s}.", { s: LANG === "ru" ? s.name_ru : s.name_en }));
    } catch (e) { toast(e.message, true); }
    if (!S.locked && cols.isConnected) drawColumns();
  }
  function drawColumns() {
    const needle = f.q.trim().toLowerCase();
    const list = tasksHere().filter((t) => t.status !== "done" && (f.status === "open" || t.status === f.status) && (!f.owner || t.owner === f.owner || t.helper === f.owner)
      && (!f.high || t.priority === "high") && (!needle || (t.title + " " + (t.notes || "") + " " + (t.owner || "")).toLowerCase().includes(needle))).sort(byDue);
    cols.innerHTML = "";
    for (const s of scopesOf(S.ribbon)) {
      const mine = list.filter((t) => t.scope_id === s.scope_id);
      const rows = mine.map((t) => {
        const li = taskRow(t, { scope: false });
        li.draggable = true;
        li.addEventListener("dragstart", (e) => { dragId = t.task_id; li.classList.add("is-dragging"); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.title); });
        li.addEventListener("dragend", () => { dragId = null; clearMarks(); });
        return li;
      });
      const col = el("div", { class: "col", "data-scope": s.slug },
        el("h2", { class: "col-title" }, LANG === "ru" ? s.name_ru : s.name_en, el("span", { class: "count", text: String(mine.length) })),
        mine.length ? el("ul", { class: "tasks" }, rows) : el("p", { class: "small empty", text: "—" }));
      col.addEventListener("dragover", (e) => { if (dragId === null) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; col.classList.add("is-over"); });
      col.addEventListener("dragleave", (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove("is-over"); });
      col.addEventListener("drop", (e) => { if (dragId === null) return; e.preventDefault(); const id = dragId; dragId = null; clearMarks(); moveTo(id, s); });
      cols.append(col);
    }
    const none = $("#team-empty"); if (none) none.remove();
    if (!list.length) cols.before(el("p", { class: "notice", id: "team-empty", text: tr(tasksHere().some((t) => t.status !== "done") ? "Nothing matches these filters." : "Nothing here. Enjoy it, or add a task.") }));
  }
  drawColumns();
}
function renderDone(main) {
  const sec = el("section", { class: "screen", id: "screen-done" }, screenHead(tr("Done"), null));
  main.append(sec);
  if (pending(sec)) return;
  const list = tasksHere().filter((t) => t.status === "done").sort((a, b) => String(b.done_at).localeCompare(String(a.done_at)));
  sec.append(el("p", { class: "small", text: tr("Finished tasks stay here for 60 days.") }));
  if (!list.length) { sec.append(el("p", { class: "notice", id: "done-empty", text: tr("No finished tasks in the last 60 days.") })); return; }
  sec.append(el("ul", { class: "tasks" }, list.map((t) => taskRow(t))));
}
// What a screen shows while the tasks are loading or could not be loaded. → true when it should stop there.
function pending(sec) {
  if (S.err) {
    sec.append(el("p", { class: "notice", role: "alert", id: "doc-err" }, S.err + " ", el("button", { type: "button", class: "btn", onclick: loadTasks, text: tr("Try again") })));
    return true;
  }
  if (!S.doc) { sec.append(el("p", { class: "small", role: "status", id: "doc-loading", text: tr("Loading the tasks…") })); return true; }
  return false;
}

/* ----------------------------------------------------------------- archive
   Managers only. Archived tasks are not in the snapshot: the list is asked for each time the section is opened, both
   ribbons in one list, the newest archive first (at most 200, with the total). Restore needs no confirm: it loses
   nothing, and Archive puts the task straight back. */
const restoring = new Set();          // task ids with a Restore on its way: a second tap does nothing
// Tasks restored here, with when each restore landed. A list asked for before that moment may still hold the task (the
// answers can come back in either order), so it is left out of such a list; a list asked for later is believed.
const restored = new Map();
let archiveAsk = 0;                    // the latest request for the list: an older answer is dropped
// quiet: the list on the screen stays while a fresh one is fetched (after a restore from a list longer than what is shown).
async function loadArchive(quiet) {
  const ask = ++archiveAsk, started = performance.now();
  if (!quiet || !S.archive) S.archive = { list: null, total: 0, err: null };
  const st = S.archive;
  try {
    const r = await api("archived");
    if (S.archive !== st || ask !== archiveAsk) return;
    const all = r.tasks || [], list = all.filter((t) => !(restored.get(t.task_id) > started));
    for (const [id, at] of restored) if (at <= started) restored.delete(id);
    st.list = list; st.total = Math.max((Number(r.total) || 0) - (all.length - list.length), list.length); st.err = null;
  } catch (e) {
    if (S.archive !== st || ask !== archiveAsk) return;
    if (!quiet || !st.list) st.err = e.message;          // a quiet refetch that fails leaves the list as it is
    else return;
  }
  if (S.locked || route().name !== "archive") return;
  // A quiet refetch redraws under the reader: focus goes back to the same button of the same row (or the heading).
  const a = quiet ? document.activeElement : null, row = a && a.closest ? a.closest("#archive-list .task") : null;
  const sel = row ? `#archive-list .task[data-id="${row.getAttribute("data-id")}"] ${a.classList.contains("restore") ? ".restore" : ".task-open"}` : (a && a.matches && a.matches("#screen-archive h1.title") ? "#screen-archive h1.title" : null);
  renderAll();
  const n = sel ? $(sel) : null;
  if (n) n.focus();
}
// After a row has left the list: the Restore of the row now in its place, else of the last row, else the heading.
function focusArchive(i) {
  const btns = document.querySelectorAll("#screen-archive .restore");
  const n = btns[Math.min(i, btns.length - 1)] || $("#screen-archive h1.title");
  if (n) n.focus();
}
async function restoreTask(id, btn) {
  if (restoring.has(id)) return;
  restoring.add(id);
  if (btn) btn.disabled = true;
  let r = null, failed = null;
  try { r = await api("archive", { task_id: id, on: false }); }
  catch (e) { failed = e; }
  restoring.delete(id);
  if (S.locked) return;
  if (failed) {
    toast(failed.message, true);
    if (btn && btn.isConnected) { btn.disabled = false; btn.focus(); }
    else if (route().name === "archive") renderAll();
    return;
  }
  restored.set(id, performance.now());
  // Back in the live lists, unless it is a task finished more than 60 days ago: the lists would not hold it either.
  if (!(r.status === "done" && r.done_at && Date.now() - new Date(r.done_at).getTime() > 60 * 86400000)) putTask(r);
  const st = S.archive, i = st && st.list ? st.list.findIndex((x) => x.task_id === id) : -1;
  const more = !!(st && st.list && st.total > st.list.length);          // the archive holds more than is shown
  if (i >= 0) { st.list.splice(i, 1); st.total = Math.max(st.total - 1, st.list.length); }
  toast(tr("Restored."));
  if (S.panel && (S.panel.id === id || (S.panel.task && S.panel.task.task_id === id))) { S.panel = null; const w = $("#task-panel"); if (w) w.remove(); }
  renderAll();
  if (route().name === "archive") {
    focusArchive(Math.max(i, 0));
    if (more) loadArchive(true);                   // a hidden task takes the freed place, and the line says what is true
  } else if (!S.panel) {
    // Restored from the panel over a live list: focus to the task's row there, else to the section's heading.
    let n = null;
    for (const li of document.querySelectorAll("main .task")) if (li.getAttribute("data-id") === id) { n = li.querySelector(".task-open"); break; }
    if (!n) { n = $("main h1.title"); if (n) n.setAttribute("tabindex", "-1"); }
    if (n) n.focus();
  }
}
function archiveRow(t) {
  const owner = t.owner || tr("Unassigned"), dated = !!(t.archived_by && t.archived_at);
  // The date keeps to one line ("9 Dec 2026" never breaks after the 9): the words around it are the translation's.
  const parts = dated ? tr("Archived by {who}, {when}", { who: t.archived_by, when: "\u0001" }).split("\u0001") : [tr("Archived")];
  const when = dated ? fmtDate(t.archived_at) : "";
  const meta = [
    el("span", { class: "tag line", text: tr(RIBBON_NAME[t.ribbon] || "") + " · " + scopeName(t.scope_id) }),
    t.sensitive ? el("span", { class: "tag alert", text: tr("Sensitive") }) : null,
    el("span", { class: "meta-bit who", text: owner }),
    dated ? el("span", { class: "meta-bit arch" }, parts[0], el("span", { class: "when", text: when }), parts[1] || "") : el("span", { class: "meta-bit arch", text: parts[0] }),
  ];
  const open = el("button", { type: "button", class: "task-open", "aria-label": [t.title, owner, parts.join(when)].join(", "), onclick: () => openTask(t.task_id) },
    el("span", { class: "item task-title", text: t.title }),
    el("span", { class: "task-meta" }, meta));
  const restore = el("button", { type: "button", class: "btn quick restore", "data-id": t.task_id, "aria-label": tr("Restore") + ": " + t.title, disabled: restoring.has(t.task_id) ? true : null,
    onclick: (ev) => { ev.stopPropagation(); restoreTask(t.task_id, ev.currentTarget); }, text: tr("Restore") });
  return el("li", { class: "task is-archived", "data-id": t.task_id }, open, restore);
}
function renderArchive(main) {
  const sec = el("section", { class: "screen", id: "screen-archive" }, screenHead(trc("Archive", "section"), null));
  sec.querySelector("h1.title").setAttribute("tabindex", "-1");
  main.append(sec);
  if (pending(sec)) return;
  if (!me().manage) { location.replace("#/my"); return; }          // the address typed by hand: back to My tasks
  if (!S.archive) loadArchive();
  const st = S.archive;
  if (st.err) { sec.append(el("p", { class: "notice", role: "alert", id: "archive-err" }, st.err + " ", el("button", { type: "button", class: "btn", onclick: () => { S.archive = null; renderAll(); }, text: tr("Try again") }))); return; }
  if (!st.list) { sec.append(el("p", { class: "small", role: "status", id: "archive-loading", text: tr("Loading the archive…") })); return; }
  if (!st.list.length) { sec.append(el("p", { class: "notice", id: "archive-empty", text: tr("Nothing is archived.") })); return; }
  if (st.total > st.list.length) sec.append(el("p", { class: "small", id: "archive-cap", text: tr("Showing the latest {n} of {total}.", { n: st.list.length, total: st.total }) }));
  sec.append(el("ul", { class: "tasks", id: "archive-list" }, st.list.map(archiveRow)));
}

/* -------------------------------------------------------------- task panel
   One panel to add a task and to change one. The fields are a form with a Save button; a tick on a saved step and a
   comment go at once. Leaving with unsaved changes asks first. */
function blankForm() {
  return { title: "", scope_id: (scopesOf(S.ribbon)[0] || {}).scope_id, owner: S.name, helper: "", due_on: "", priority: "normal", status: "todo", notes: "", piece_ref: "",
    sensitive: false, clients: [], checklist: [] };
}
function formOf(t) {
  return { title: t.title, scope_id: t.scope_id, owner: t.owner || "", helper: t.helper || "", due_on: t.due_on || "", priority: t.priority, status: t.status, notes: t.notes || "",
    piece_ref: t.piece_ref || "", sensitive: !!t.sensitive, clients: (t.clients || []).map((c) => ({ client_id: c.client_id, name: c.name })),
    checklist: (t.checklist || []).map((c) => ({ item_id: c.item_id, body: c.body, done: c.done })) };
}
// What the form holds, to tell a change from what was loaded: a saved step's tick goes at once, so it is left out.
function formKey(f) {
  return JSON.stringify(Object.assign({}, f, { checklist: f.checklist.map((c) => [c.item_id, c.body, c.item_id ? null : c.done]) }));
}
// A panel's state. The comment box and the "Add a step" field live here, in memory only, so a redraw puts them back.
function newPanel(o) {
  return Object.assign({ task: null, form: null, busy: false, err: null, dirty: false, found: null, comment: "", step: "", sending: null, sentAt: null, told: { comment: false, step: false, form: false }, said: true, heard: 0, heardAt: "" }, o);
}
// Text in the comment box or the "Add a step" field: not sent, not added.
const pendingComment = (p) => !!p && !blank(p.comment);
const pendingStep = (p) => !!p && !blank(p.step);
// Typed and not saved: the form differs from what was loaded, or a comment or a step is still pending
// (ui/unsaved.js asks before every way out while it does).
function panelDirty() {
  const p = S.panel;
  return !S.locked && !!p && ((!!p.form && formKey(p.form) !== p.orig) || pendingComment(p) || pendingStep(p));
}
// Leave was said: the typing is dropped with the panel.
function dropTyping() {
  if (panelDirty()) closePanel(true);
}
// A link from a task's panel to another tool's page (the client's page in the CRM, the Catalogue): the page it opens
// offers "Back to task" (ui/back.js), and Back opens this task again (boot: kitBackReturned). Typing in the panel asks first.
const xtLink = (a) => kitBackLink(a, { from: TOOL_ID, thing: "task", lang: () => LANG, keep: () => (S.panel && S.panel.id ? { task: String(S.panel.id) } : null) });
async function openTask(id) {
  if (S.panel && !(await kitUnsavedAsk(LANG))) return;
  if (!id) { const form = blankForm(); S.panel = newPanel({ form, orig: formKey(form) }); renderPanel(); return; }
  S.panel = newPanel({ busy: true, id });
  renderPanel();
  const p = S.panel;
  try { const t = await api("task", { task_id: id }); if (S.panel !== p) return; p.task = t; p.form = formOf(t); p.orig = formKey(p.form); }
  catch (e) { if (S.panel !== p) return; p.err = e.message; }
  p.busy = false;
  renderPanel();
}
async function closePanel(force) {
  if (!S.panel) return;
  if (!force && !(await kitUnsavedAsk(LANG))) return;
  if (!S.panel) return;
  S.panel = null;
  const w = $("#task-panel"); if (w) w.remove();
  if (!S.locked) renderAll();
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.panel && !document.querySelector(".kit-confirm") && !document.querySelector("#kit-menu")) { e.preventDefault(); closePanel(); } });
function renderPanel() {
  const old = $("#task-panel");
  const scroll = old ? (old.querySelector(".panel") || {}).scrollTop || 0 : 0;
  // A field being typed in keeps the focus and the caret through the redraw (a tick or a Send answered meanwhile).
  const a = document.activeElement;
  const keep = old && a && old.contains(a) && a.id && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /^(text|search|date)$/.test(a.type)))
    ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  if (old) old.remove();
  const p = S.panel;
  if (!p || S.locked) return;
  const t = p.task, f = p.form, isNew = !t && !p.id;
  // "not sent yet" / "not added yet": said after a Save with that text pending, until that text is sent, added or cleared;
  // announced (role=status) on the first drawing after that Save only, not again on every redraw
  if (!pendingComment(p)) p.told.comment = false;
  if (!pendingStep(p)) p.told.step = false;
  const say = p.said ? null : "status";
  p.said = true;
  const ro = !!(t && t.archived);                  // an archived task is read, not changed: Restore first
  const ribbon = t ? t.ribbon : S.ribbon;
  const body = el("section", { class: "panel", role: "dialog", "aria-modal": "true", "aria-label": isNew ? tr("New task") : (t ? t.title : tr("Tasks")) });
  const wrap = el("div", { class: "panel-wrap", id: "task-panel" }, el("div", { class: "panel-scrim", onclick: () => closePanel() }), body);
  const head = el("div", { class: "panel-head" }, el("h2", { class: "h2", text: isNew ? tr("New task") : tr(RIBBON_NAME[ribbon] || "Tasks") }),
    el("button", { type: "button", class: "btn subtle close", id: "panel-close", "aria-label": tr("Close"), onclick: () => closePanel(), text: "×" }));
  body.append(head);
  document.body.appendChild(wrap);
  if (p.busy && !f) { body.append(el("p", { class: "small", role: "status", text: tr("Loading the tasks…") })); return; }
  if (!f) { body.append(el("p", { class: "notice", role: "alert", id: "panel-err", text: p.err || "" })); return; }
  const touch = () => { p.dirty = true; const b = $("#panel-save"); if (b) b.disabled = false; };
  const field = (label, control, cls) => el("label", { class: "field" + (cls ? " " + cls : "") }, el("span", { class: "lbl", text: label }), control);
  const title = el("input", { type: "text", id: "t-title", maxlength: "200", value: f.title, placeholder: tr("What needs doing?"), oninput: (e) => { f.title = e.target.value; touch(); } });
  const scope = el("select", { id: "t-scope", onchange: (e) => { f.scope_id = Number(e.target.value); touch(); } },
    scopesOf(ribbon).map((s) => el("option", { value: String(s.scope_id), selected: s.scope_id === f.scope_id ? true : null, text: LANG === "ru" ? s.name_ru : s.name_en })));
  // Without the manage right a person may hold the task or hand it to nobody else: the list is the owner as it is, and themselves.
  const names = peopleOf(ribbon);
  const ownerOptions = me().manage ? names.slice() : [S.name];
  if (f.owner && !ownerOptions.includes(f.owner)) ownerOptions.unshift(f.owner);
  const owner = el("select", { id: "t-owner", onchange: (e) => { f.owner = e.target.value; touch(); } },
    (me().manage ? [el("option", { value: "", selected: !f.owner ? true : null, text: tr("Nobody") })] : []).concat(
      ownerOptions.map((n) => el("option", { value: n, selected: n === f.owner ? true : null, text: n }))));
  const helper = el("input", { type: "text", id: "t-helper", maxlength: "80", value: f.helper, placeholder: tr("Anyone helping (optional)"), oninput: (e) => { f.helper = e.target.value; touch(); } });
  const due = el("input", { type: "date", id: "t-due", value: f.due_on, oninput: (e) => { f.due_on = e.target.value; touch(); } });
  const seg = (id, label, value, options, on) => el("div", { class: "field" }, el("span", { class: "lbl", id: id + "-l", text: label }),
    el("div", { class: "seg", id, role: "group", "aria-labelledby": id + "-l" }, options.map(([v, text]) =>
      el("button", { type: "button", class: "btn", "data-v": v, "aria-pressed": v === value ? "true" : "false", onclick: () => { on(v); touch(); renderPanel(); }, text }))));
  const notes = el("textarea", { id: "t-notes", rows: "4", maxlength: "8000", oninput: (e) => { f.notes = e.target.value; touch(); } }); notes.value = f.notes;
  const piece = el("input", { type: "text", id: "t-piece", maxlength: "80", value: f.piece_ref, placeholder: tr("Catalogue reference (optional)"), oninput: (e) => { f.piece_ref = e.target.value; touch(); } });
  const pieceLink = t && t.piece_ref ? xtLink(el("a", { class: "small link", id: "t-piece-link", href: "../catalogue/#/list?q=" + encodeURIComponent(t.piece_ref), text: tr("Open in the Catalogue") })) : null;

  // checklist: a saved step ticks at once; steps added or removed here go with Save
  const stepRow = (c, i) => {
    const box = el("input", { type: "checkbox", checked: c.done ? true : null, "aria-label": c.body,
      onchange: async (e) => {
        c.done = e.target.checked;
        if (c.item_id && t) {
          try { const r = await api("tick", { item_id: c.item_id, done: c.done }); putTask(r); t.checklist = r.checklist; }
          catch (err) { c.done = !c.done; toast(err.message, true); }
          if (S.panel === p) renderPanel();
        } else touch();
      } });
    return el("li", { class: "step" + (c.done ? " ticked" : "") }, el("label", { class: "step-l" }, box, el("span", { text: c.body })),
      ro ? null : el("button", { type: "button", class: "btn subtle step-x", "aria-label": tr("Remove the step") + ": " + c.body, onclick: () => { f.checklist.splice(i, 1); touch(); renderPanel(); }, text: "×" }));
  };
  const stepIn = el("input", { type: "text", id: "t-step", maxlength: "300", value: p.step, placeholder: tr("Add a step"), "aria-label": tr("Add a step"),
    oninput: (e) => { p.step = e.target.value; if (!pendingStep(p)) { p.told.step = false; const n = $("#t-step-pending"); if (n) n.remove(); } } });
  const addStep = () => { const v = p.step.trim(); if (!v) return; f.checklist.push({ item_id: null, body: v, done: false }); p.step = ""; touch(); renderPanel(); const n = $("#t-step"); if (n) n.focus(); };
  stepIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addStep(); } });
  const checklist = el("div", { class: "field", id: "t-checklist" }, el("span", { class: "lbl", text: tr("Checklist") }),
    f.checklist.length ? el("ul", { class: "steps" }, f.checklist.map(stepRow)) : null,
    ro ? null : el("div", { class: "add-row" }, stepIn, el("button", { type: "button", class: "btn", id: "t-step-add", onclick: addStep, text: tr("Add") })),
    !ro && p.told.step ? el("p", { class: "small", role: say, id: "t-step-pending", text: tr("Step not added yet") }) : null);

  // clients: names and the search only with CRM access
  let clients;
  if (me().crm) {
    const res = el("ul", { class: "found", id: "t-found" });
    const drawFound = () => {
      res.innerHTML = "";
      if (!p.found) return;
      if (!p.found.length) { res.append(el("li", { class: "small", text: tr("No client found.") })); return; }
      for (const c of p.found.filter((x) => !f.clients.some((y) => y.client_id === x.client_id))) {
        res.append(el("li", {}, el("button", { type: "button", class: "btn found-pick", onclick: () => { f.clients.push({ client_id: c.client_id, name: c.name }); p.found = null; touch(); renderPanel(); } },
          el("span", { text: c.name || c.client_id }), el("span", { class: "small", text: c.client_id }))));
      }
    };
    let seq = 0;
    const find = el("input", { type: "search", id: "t-client-q", placeholder: tr("Find a client by name or reference"), "aria-label": tr("Find a client by name or reference"), autocomplete: "off",
      oninput: (e) => {
        const q = e.target.value.trim(), mine = ++seq;
        if (q.length < 2) { p.found = null; drawFound(); return; }
        setTimeout(async () => {
          if (mine !== seq || S.panel !== p) return;
          try { const r = await api("client_search", { q }); if (mine === seq && S.panel === p) { p.found = r.clients || []; drawFound(); } }
          catch (err) { if (mine === seq) toast(err.message, true); }
        }, 250);
      } });
    clients = el("div", { class: "field", id: "t-clients" }, el("span", { class: "lbl", text: tr("Clients") }),
      f.clients.length ? el("ul", { class: "chips" }, f.clients.map((c, i) => el("li", { class: "chip" },
        c.client_id ? xtLink(el("a", { href: "../crm/#" + encodeURIComponent(c.client_id), title: tr("Open the client's card"), text: c.name || c.client_id })) : el("span", { text: tr("Client attached") }),
        ro ? null : el("button", { type: "button", class: "btn subtle chip-x", "aria-label": tr("Remove the client") + ": " + (c.name || c.client_id), onclick: () => { f.clients.splice(i, 1); touch(); renderPanel(); }, text: "×" })))) : null,
      ro ? null : find, ro ? null : res);
    drawFound();
  } else {
    const n = f.clients.length;
    clients = n ? el("div", { class: "field", id: "t-clients" }, el("span", { class: "lbl", text: tr("Clients") }),
      el("p", { class: "small" }, el("span", { class: "tag info client-tag", text: n === 1 ? tr("Client attached") : tr("{n} clients attached", { n }) }), " ", tr("Client names are shown to people with CRM access."))) : null;
  }
  const sensitive = ribbon === "backoffice" && me().sensitive ? el("label", { class: "check" },
    el("input", { type: "checkbox", id: "t-sensitive", checked: f.sensitive ? true : null, onchange: (e) => { f.sensitive = e.target.checked; touch(); } }), el("span", { text: tr("Sensitive: seen only by those with that right") })) : null;

  const err = el("p", { class: "form-err", role: "alert", id: "panel-err", hidden: p.err ? null : true, text: p.err || "" });
  const save = el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: p.busy || (!isNew && !p.dirty) ? true : null, text: p.busy ? tr("Saving…") : tr(isNew ? "Add the task" : "Save changes") });
  const archive = t && me().manage ? el("button", { type: "button", class: "btn quiet", id: "panel-archive", onclick: archiveTask, text: tr("Archive") }) : null;
  const fields = [
    field(tr("Title"), title),
    el("div", { class: "two" }, field(tr("Scope"), scope), field(tr("Owner"), owner)),
    el("div", { class: "two" }, field(tr("Due"), due), field(tr("With"), helper)),
    seg("t-status", tr("Status"), f.status, STATUSES.map(([v, l]) => [v, tr(l)]), (v) => { f.status = v; }),
    seg("t-priority", tr("Priority"), f.priority, [["normal", tr("Normal")], ["high", tr("High")]], (v) => { f.priority = v; }),
    field(tr("Notes"), notes),
    checklist,
    clients,
    el("div", { class: "field" }, el("label", { class: "lbl", for: "t-piece", text: tr("Piece") }), piece, pieceLink),
    sensitive];
  // Archived: the same fields inside a disabled group, nothing to save, and Restore above them.
  const form = ro
    ? el("form", { class: "task-form", id: "task-form", novalidate: true, onsubmit: (e) => e.preventDefault() }, el("fieldset", { class: "ro", disabled: true }, fields))
    : el("form", { class: "task-form", id: "task-form", novalidate: true, onsubmit: (e) => { e.preventDefault(); saveTask(); } }, fields, err, el("div", { class: "form-foot" }, save, archive),
      // Save stayed open because the form changed while it ran: that typing is not saved yet
      p.told.form && p.dirty && !p.busy ? el("p", { class: "small", role: say, id: "t-save-pending", text: tr("Changes made while saving are not saved yet") }) : null);
  // Restore is a manager's: anyone else (an archived task opened from a list not yet refreshed) just reads that it is archived.
  if (ro) body.append(el("div", { class: "notice archived-note", id: "panel-archived" }, el("span", { text: tr(me().manage ? "This task is archived. Restore it to change it." : "This task is archived.") }),
    me().manage ? el("button", { type: "button", class: "btn primary", id: "panel-restore", disabled: restoring.has(t.task_id) ? true : null, onclick: (e) => restoreTask(t.task_id, e.currentTarget), text: tr("Restore") }) : null));
  body.append(form);

  if (t) {
    if (t.from_board) body.append(el("p", { class: "small from-board", text: tr("From the Weekly Board.") }));
    // While a comment is on its way, each edit moves its place in the box (p.sentAt) or, when it falls inside it, drops it.
    let pre = null;
    const cIn = el("textarea", { id: "t-comment", rows: "2", maxlength: "4000", placeholder: tr("Write a comment…"), "aria-label": tr("Add a comment"),
      oninput: (e) => {
        const was = p.comment, now = e.target.value;
        if (p.sentAt) p.sentAt = shiftSpan(p.sentAt, editSpan(was, now, pre, e.inputType), now.length - was.length);
        pre = null;
        p.comment = now; if (!pendingComment(p)) { p.told.comment = false; const n = $("#t-comment-pending"); if (n) n.remove(); } } });
    cIn.value = p.comment;
    cIn.addEventListener("beforeinput", (e) => { pre = { v: e.target.value, a: e.target.selectionStart, b: e.target.selectionEnd }; });
    const send = el("button", { type: "button", class: "btn", id: "t-comment-send", disabled: p.sending !== null ? true : null, text: tr("Send"), onclick: () => sendComment(p) });
    body.append(el("div", { class: "comments", id: "t-comments" }, el("h3", { class: "lbl", text: tr("Comments") }),
      (t.comment_list || []).length ? el("ul", { class: "comment-list" }, t.comment_list.map((c) => el("li", { class: "comment" },
        el("div", { class: "small" }, el("b", { text: c.author }), " · " + fmtDate(c.at) + ", " + fmtTime(c.at)), el("p", { text: c.body })))) : el("p", { class: "small", text: tr("No comments yet.") }),
      ro ? null : el("div", { class: "add-row top" }, cIn, send),
      // the text on its way is not "not sent": it is being sent
      !ro && p.told.comment ? el("p", { class: "small", role: say, id: "t-comment-pending", text: tr(p.sending !== null && p.comment === p.sending ? "Sending…" : "Comment not sent yet") }) : null));
    body.append(el("details", { class: "history", id: "t-history" }, el("summary", { text: tr("History") }),
      el("p", { class: "small", text: tr("Added by {who}, {when}", { who: t.created_by, when: fmtDate(t.created_at) }) }),
      el("ul", {}, (t.history || []).map((h) => el("li", { class: "small", text: fmtDate(h.at) + ", " + fmtTime(h.at) + " · " + h.actor + " · " + tr(h.action)
        + (h.what && h.what.changed ? ": " + h.what.changed.filter((x) => x !== "created").join(", ") : "") })))));
  }
  if (keep) {
    const n = document.getElementById(keep.id);
    if (n && wrap.contains(n) && !n.disabled) {
      n.focus({ preventScroll: true });
      if (keep.s !== null && keep.s !== undefined) { try { n.setSelectionRange(keep.s, keep.e); } catch (e) { /* no caret */ } }
    }
  }
  body.scrollTop = scroll;
  if (isNew && !p.dirty && !touchDevice()) setTimeout(() => { const n = $("#t-title"); if (n) n.focus(); }, 30);
}
// Where an edit fell in the comment box: [x, y) of the text before it, replaced by what is there now. Taken from the
// selection before the edit when that fits (a letter typed, a delete, a paste over a selection), else from the longest
// common start and end (a change made by script, an undo, an IME commit, an autocorrect): then the third value is true,
// as text added at an edge of the sent text may as well belong on its other side.
function editSpan(was, now, pre, kind) {
  const d = now.length - was.length;
  const fits = (x, y) => x >= 0 && y <= was.length && x <= y && y - x + d >= 0 && was.slice(0, x) === now.slice(0, x) && was.slice(y) === now.slice(now.length - (was.length - y));
  if (pre && pre.v === was && pre.a !== null && pre.a !== undefined) {
    let x = pre.a, y = pre.b;
    if (x === y && d < 0) { if (/Backward/.test(kind || "")) x = y + d; else y = x - d; }
    if (fits(x, y)) return [x, y, false];
  }
  let x = 0; while (x < was.length && x < now.length && was[x] === now[x]) x++;
  let k = 0; while (k < was.length - x && k < now.length - x && was[was.length - 1 - k] === now[now.length - 1 - k]) k++;
  return [x, was.length - k, true];
}
// The place of the text on its way after an edit: moved by an edit wholly in front of it (typing at its very start counts),
// kept by one wholly after it (typing at its very end counts), lost (null) when the edit touches it. An edit only guessed
// from the text (span[2]) that touches an edge of it is lost too: the box is then kept exactly as it is.
function shiftSpan(r, span, d) {
  const guess = !!span[2];
  if (guess ? span[1] < r.s : span[1] <= r.s) return { s: r.s + d, e: r.e + d };
  if (guess ? span[0] > r.e : span[0] >= r.e) return r;
  return null;
}
// Send: the comment goes at once, by itself. The text on its way is marked (a redraw keeps Send off) and its place in the
// box is followed through every edit (p.sentAt), and only that text leaves the box when it lands: what was typed
// meanwhile stays. If the sent text itself was edited or replaced meanwhile, the box is kept exactly as it is. A failed
// Send keeps everything. An answer that lands after the panel was closed, another task opened or the page locked changes
// nothing on screen.
async function sendComment(p) {
  const t = p.task;
  if (!t || p.sending !== null || S.panel !== p) return;
  if (blank(p.comment)) { const n = $("#t-comment"); if (n) n.focus(); return; }
  const sent = p.comment, token = S.token;
  p.sending = sent; p.sentAt = { s: 0, e: sent.length };
  const b = $("#t-comment-send"); if (b) b.disabled = true;
  let r;
  try { r = await api("comment", { task_id: t.task_id, body: sent }); }
  catch (e) {
    p.sending = null; p.sentAt = null;
    if (S.panel !== p || S.locked) return;
    toast(e.message, true);
    const n = $("#t-comment-send"); if (n) n.disabled = false;
    return;
  }
  p.sending = null;
  const span = p.sentAt; p.sentAt = null;
  if (S.locked || S.token !== token) return;
  // The answer may be older than what a Save or an Archive answered meanwhile (it is the task as it stood when the comment
  // was written): then only its comments are taken. A task no longer in the list (archived meanwhile) is not brought back.
  const row = S.doc ? S.doc.tasks.find((x) => x.task_id === r.task_id) : null;
  const newer = (x) => !!x && String(x.updated_at || "") > String(r.updated_at || "");
  if (row && !newer(row)) putTask(r);
  else if (row) row.comments = r.comments;
  if (S.panel !== p) return;
  p.task = newer(p.task) ? Object.assign({}, p.task, { comment_list: r.comment_list, history: r.history, comments: r.comments }) : Object.assign({}, p.task, r);
  p.heard++; p.heardAt = String(r.updated_at || "");   // a Save on its way meanwhile keeps these comments
  // Only the text that was sent leaves the box, from where it now stands (with the blank that followed it, when it stood at
  // the start or after a blank: "x" + sent + " y" leaves "x y"). If the sent
  // part itself was edited or replaced meanwhile the box is kept exactly as it is.
  const now = p.comment;
  let at = -1, cut = 0;
  if (span && now.slice(span.s, span.e) === sent) at = span.s;
  if (at >= 0) {
    const rest = now.slice(at + sent.length);
    cut = sent.length + (at === 0 || /\s/.test(now[at - 1]) ? rest.length - rest.replace(/^\s+/, "").length : 0);
    p.comment = now.slice(0, at) + now.slice(at + cut);
  }
  const a = document.activeElement, here = a && a.id === "t-comment", s0 = here ? a.selectionStart : 0, e0 = here ? a.selectionEnd : 0;
  const move = (x) => (at < 0 || x <= at ? x : Math.max(at, x - cut));
  renderPanel();
  if (here) { const n = $("#t-comment"); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(move(s0), move(e0)); } catch (e) { /* no caret */ } } }
}
// Save saves the task, never a comment. With a comment or a step still pending, or the form changed while Save ran, the
// panel stays open on the task as saved (a new task takes its id and its steps' ids, so a second Save changes it and makes
// no other): the saved task is the clean baseline, what was typed meanwhile stays in the form, and the lines say what is pending.
async function saveTask() {
  const p = S.panel;
  if (!p || p.busy) return;
  const f = p.form, t = p.task;
  if (!f.title.trim()) { p.err = tr("Give the task a title."); renderPanel(); const n = $("#t-title"); if (n) { markInvalid(n, true); n.focus(); } return; }
  const out = { title: f.title, scope_id: f.scope_id, owner: f.owner, helper: f.helper, due_on: f.due_on, priority: f.priority, status: f.status, notes: f.notes, piece_ref: f.piece_ref,
    checklist: f.checklist.map((c) => ({ item_id: c.item_id, body: c.body, done: c.done })) };
  if (t) out.task_id = t.task_id;
  if (me().crm) out.clients = f.clients.map((c) => c.client_id).filter(Boolean);
  if ((t ? t.ribbon : S.ribbon) === "backoffice" && me().sensitive) out.sensitive = f.sensitive;
  p.busy = true; p.err = null;
  const sentKey = formKey(f), heard = p.heard;
  renderPanel();
  try {
    let r = await api("save", { task: out });
    if (S.panel !== p) return;
    // A comment sent while Save ran may have landed first: Save's answer is then older on comments (it is the task as it
    // stood when Save arrived), so the panel's comments, their count and the history stay, and the list row keeps that count.
    if (p.heard !== heard && p.task && (String(r.updated_at || "") < p.heardAt || (r.comments || 0) < (p.task.comments || 0)))
      r = Object.assign({}, r, { comments: p.task.comments, comment_list: p.task.comment_list, history: p.task.history });
    putTask(r);
    toast(tr(t ? "Saved." : "Task added."));
    // Typing in the form while Save ran keeps the panel open too: that typing is not saved yet.
    if (!pendingComment(p) && !pendingStep(p) && formKey(p.form) === sentKey) {
      S.panel = null;
      const w = $("#task-panel"); if (w) w.remove();
      renderAll();
      return;
    }
    // Stay open: what the server now holds is the clean baseline.
    p.task = Object.assign({}, p.task || {}, r);
    p.id = r.task_id;
    const saved = formOf(p.task);
    if (formKey(p.form) === sentKey) p.form = saved;
    else {
      // typed into the form while Save ran: that typing stays; new steps take the ids the server gave them
      const free = saved.checklist.filter((c) => !p.form.checklist.some((x) => x.item_id === c.item_id));
      for (const c of p.form.checklist) if (!c.item_id) { const i = free.findIndex((x) => x.body === c.body.trim()); if (i >= 0) { c.item_id = free[i].item_id; free.splice(i, 1); } }
    }
    p.orig = formKey(saved);
    p.dirty = formKey(p.form) !== p.orig;
    p.busy = false; p.told = { comment: pendingComment(p), step: pendingStep(p), form: formKey(p.form) !== sentKey }; p.said = false;
    renderAll();
    renderPanel();
    const n = $(pendingStep(p) ? "#t-step" : "#t-comment");
    const act = document.activeElement;
    if (n && !(act && act.closest && act.closest("#task-panel input, #task-panel textarea, #task-panel select"))) n.focus({ preventScroll: true });
  } catch (e) {
    if (S.panel !== p) return;
    p.busy = false; p.err = e.message;
    renderPanel();
  }
}
async function archiveTask() {
  const p = S.panel;
  if (!p || !p.task) return;
  // typing not yet saved, sent or added: the unsaved question first, then the archive's own
  if (panelDirty() && !(await kitUnsavedAsk(LANG))) return;
  if (S.panel !== p) return;
  if (!(await kitConfirm({ title: tr("Archive this task?"), body: tr("It leaves every list. It is kept, and a manager can restore it."), ok: tr("Archive"), lang: LANG }))) return;
  try { const r = await api("archive", { task_id: p.task.task_id, on: true }); restored.delete(r.task_id); putTask(r); toast(tr("Archived.")); closePanel(true); }
  catch (e) { toast(e.message, true); }
}

/* ------------------------------------------------------------------ routes
   #/my (default)  #/team  #/done  #/archive (managers) */
const ROUTES = { my: renderMy, team: renderTeam, done: renderDone, archive: renderArchive };
function route() {
  const m = /^#\/([a-z]+)/.exec(location.hash || "");
  return { name: m && ROUTES[m[1]] ? m[1] : "my" };
}
// The archive is asked for afresh each time its section is opened.
window.addEventListener("hashchange", () => { if (route().name === "archive") S.archive = null; if (!S.locked) renderAll(); });

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader); the tabs sit under it, and the menu repeats them as this tool's
// sections. On a phone the tabs stay on one row that swipes and the ribbon switch moves under them.
const PHONE_MQ = window.matchMedia("(max-width: 599px)");
const isPhone = () => PHONE_MQ.matches;
const TOOL_ID = "tasks";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
PHONE_MQ.addEventListener("change", () => { if (!S.locked) renderAll(); });
function ribbonSwitch() {
  const rs = ribbons();
  if (rs.length < 2) return null;
  return el("div", { class: "seg ribbon-switch", id: "ribbon-switch", role: "group", "aria-label": tr("Ribbon") }, rs.map((r) =>
    el("button", { type: "button", class: "btn", "data-ribbon": r, "aria-pressed": S.ribbon === r ? "true" : "false", onclick: () => setRibbon(r), text: tr(RIBBON_NAME[r]) })));
}
// A tab is a way out of the form: the unsaved question first; on Leave the typing is dropped. A new tab is left alone.
function tabGo(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const href = e.currentTarget.getAttribute("href");
  kitUnsavedAsk(LANG).then((ok) => { if (!ok) return; dropTyping(); location.hash = href; });
}
function renderHeader() {
  const r = route().name, phone = isPhone();
  const mineOpen = S.doc ? tasksHere().filter((t) => t.status !== "done" && (t.owner === S.name || t.helper === S.name)).length : 0;
  const tabs = [["my", tr("My tasks"), mineOpen, true], ["team", tr("Team"), 0, true], ["done", tr("Done"), 0, true],
    ["archive", trc("Archive", "section"), 0, !!me().manage]]
    .filter((t) => t[3]).map(([name, label, n]) => ({ name, href: "#/" + name, label, count: n, current: r === name }));
  const sw = r === "archive" ? null : ribbonSwitch();   // the archive is one list for both ribbons
  const nav = el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
    tabs.map((t) => el("a", { class: "kit-tab", href: t.href, id: "tab-" + t.name, "aria-current": t.current ? "page" : null, onclick: tabGo }, t.label, t.count ? el("span", { class: "count", text: String(t.count) }) : null)),
    phone ? null : [el("span", { class: "kit-spacer" }), sw]);
  const top = el("div", { class: "top" + (phone ? " phone" : "") },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs.map(({ href, label, current }) => ({ href, label, current })),
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: () => { dropTyping(); return true; } }),
    nav);
  const bar = phone && sw ? el("div", { class: "period-bar", id: "ribbon-bar" }, sw) : null;
  if (phone) requestAnimationFrame(() => { const a = nav.querySelector('[aria-current="page"]'); if (a) nav.scrollLeft = Math.max(0, a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2); });
  return [top, bar].filter(Boolean);
}

/* -------------------------------------------------------------------- gate
   The tool has no passcode of its own: a locked page hands over to the home page's sign-in (kitHubGate). */
function renderGate() {
  if (!S.locked) return;
  if (kitHubGate(TOOL_ID)) return;                // signing in is the home page's job (ui/hub.js)
}
// Drop the token and hand over to the home page's sign-in. No task stays in memory or on screen.
function lockDown() {
  S.token = null;
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true;
  loadSeq++;
  S.doc = null; S.err = null; S.panel = null; S.archive = null; restored.clear();
  S.filters = { owner: "", status: "open", high: false, q: "" };
  kitMenuClose();
  document.querySelectorAll(".panel-wrap").forEach((n) => n.remove());
  $("#app").innerHTML = "";
  renderGate();
}
// The person pressed Lock: the hand-over to the home page carries no place (the idle lock and a 401 keep it).
function lockNow() { kitHubNoPlace(); lockDown(); toast(tr("Locked.")); }

/* --------------------------------------------------------------- idle lock
   Touch devices only: an iPad left on the counter for 15 minutes is sent to
   the home page's sign-in; the page is left, so the filters on screen are not kept. */
let lastActive = Date.now(), lastSaved = 0;
function markActive() {
  lastActive = Date.now();
  if (!S.locked && lastActive - lastSaved > 20000) { lastSaved = lastActive; sstore(ACTIVE_KEY, lastActive); }
}
function activeNow() { lastActive = lastSaved = Date.now(); sstore(ACTIVE_KEY, lastActive); }
["pointerdown", "keydown", "touchstart", "wheel", "input"].forEach((ev) =>
  window.addEventListener(ev, markActive, { passive: true, capture: true }));
function idleCheck() {
  if (S.locked || !S.token || !touchDevice()) return;
  if (Date.now() - lastActive >= IDLE_MIN * 60000) lockDown();
}
setInterval(idleCheck, 30000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { if (!S.locked) sstore(ACTIVE_KEY, lastActive); return; }
  idleCheck();
});
window.addEventListener("pageshow", (e) => { if (e.persisted) idleCheck(); });

/* -------------------------------------------------------------------- init */
function renderAll() {
  const app = $("#app");
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  if (S.locked) return;                            // nothing behind the gate
  const r = route();
  const y = window.scrollY;
  app.innerHTML = "";
  if (!kitDlgOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }   // an open kit dialog keeps the page inert
  const main = el("main", { id: "main" });
  app.append(...renderHeader(), main);
  ROUTES[r.name](main);
  const sec = main.querySelector(".screen"), mark = sec && typeof seasonMarkEl === "function" ? seasonMarkEl("flake") : null;
  if (mark) { sec.classList.add("in-season"); sec.prepend(mark); }
  window.scrollTo(0, y);
}
function restoreSession() {
  kitHubAdopt(TOOL_ID, SESSION_KEY, { idleKey: ACTIVE_KEY, active: activeNow });          // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const s = JSON.parse(sstore(SESSION_KEY) || "null");
    if (!s || !s.token || new Date(s.expires_at).getTime() <= Date.now()) return false;
    const last = Number(sstore(ACTIVE_KEY) || 0);
    if (touchDevice() && last && Date.now() - last >= IDLE_MIN * 60000) { sstore(SESSION_KEY, null); return false; }
    S.token = s.token; S.name = s.name; S.expires_at = s.expires_at;
    return true;
  } catch (e) { return false; }
}

(async function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  const cameBack = kitBackReturned();   // Back from a page of another tool that a task's link opened: that task opens again
  document.documentElement.lang = LANG;
  kitUnsaved(panelDirty);
  kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping });
  if (restoreSession()) {
    S.locked = false; activeNow();
    await loadTasks();                             // a session that is no longer good locks the page from inside api()
    if (!S.locked && S.doc && S.doc.me) S.name = S.doc.me.name;
  }
  if (S.locked) $("#app").innerHTML = "";
  renderAll();
  renderGate();
  if (!S.locked && cameBack && typeof cameBack.task === "string" && /^[0-9a-zA-Z-]{1,64}$/.test(cameBack.task)) openTask(cameBack.task);
})();
