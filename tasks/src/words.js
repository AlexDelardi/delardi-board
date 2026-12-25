/* Delardi Task tracker — words.js
   The language: English is written in the code; Russian comes from this table, keyed by the English. Anything missing from
   the table simply shows in English. */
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
  "Cancel": "Отмена", "Close": "Закрыть", "Try again": "Повторить", "Save": "Сохранить", "Saving…": "Сохраняем…",
  "Loading the tasks…": "Загружаем задачи…", "Loading the task…": "Загружаем задачу…",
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
  "Nobody": "Никто", "Anyone helping (optional)": "Кто помогает",
  "Catalogue reference (optional)": "Артикул из каталога (необязательно)",
  "Open in the Catalogue": "Открыть в каталоге",
  "Sensitive: seen only by those with that right": "Конфиденциально: видно только тем, у кого есть это право",
  "Sensitive": "Конфиденциально",
  "What needs doing?": "Что нужно сделать?",
  "Add a step": "Добавить шаг", "Add": "Добавить", "Remove": "Убрать", "Remove the step": "Убрать шаг",
  "Add a comment": "Добавить комментарий", "Write a comment…": "Напишите комментарий…", "Send": "Отправить",
  "No comments yet.": "Комментариев пока нет.",
  "Find a client by name or reference": "Имя или номер клиента",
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
  // the rest of what the service can refuse with (qa/words.js reads the list from the database functions and tasks-api)
  "Choose a scope for the task.": "Выберите направление задачи.", "Priority is normal or high.": "Приоритет может быть обычным или высоким.", "That is not a status.": "Такого статуса нет.",
  "This account cannot mark a task sensitive.": "Эта учётная запись не может помечать задачи как конфиденциальные.",
  "That person cannot see sensitive tasks. Choose another person.": "Этот человек не видит конфиденциальные задачи. Выберите другого.",
  'The person under "With" cannot see sensitive tasks. Choose another person.': "Человек в поле «Вместе с» не видит конфиденциальные задачи. Выберите другого.",
  "A task takes up to 30 clients.": "К задаче можно прикрепить не больше 30 клиентов.", "That client was not found.": "Клиент не найден.",
  "A checklist takes up to 40 steps.": "В чек-листе может быть не больше 40 шагов.", "That is not a valid checklist step.": "Такого шага в чек-листе нет.",
  "The due date must be a date.": "Срок должен быть датой.", "A comment can be at most 4,000 characters.": "Комментарий может быть не длиннее 4000 знаков.",
  "That is not a valid task reference.": "Такой задачи нет.", "Open the tools from the Delardi tools page.": "Откройте инструмент со страницы инструментов Delardi.",
  "clients must be a list.": "Страница отправила неверный список клиентов.", "checklist must be a list.": "Страница отправила неверный чек-лист.", "task must be an object.": "Страница отправила неверный запрос: задача.",
  "checklist step must be an object.": "Страница отправила неверный запрос: шаг чек-листа.", "on must be true or false.": "Страница отправила неверный запрос: в архив или обратно.", "Unknown action: {a}": "Сервис не знает такого действия: {a}",
  "Use POST.": "Страница отправила неверный запрос.", "Body must be a JSON object.": "Страница отправила неверный запрос.", "Body must be JSON.": "Страница отправила неверный запрос.",
  // a lock takes what is typed with it
  "The page was locked before what you typed was saved. Look at the task and type again what is missing.": "Страница заблокировалась раньше, чем сохранилось введённое. Проверьте задачу и введите недостающее ещё раз.",
  // filters
  "Everyone": "Все", "Open": "Открытые", "Any priority": "Любой приоритет", "Search tasks": "Поиск по задачам", "Filters": "Фильтры",
  "{done} of {all}": "{done} из {all}",
  "due {d}": "срок {d}", "today": "сегодня", "tomorrow": "завтра", "yesterday": "вчера",
  "done {d}": "готово {d}",
  // the archive (the section's name is a noun, the button's a verb: see trc)
  "Archive | section": "Архив",
  "Loading the archive…": "Загружаем архив…",
  "Nothing is archived.": "В архиве пусто.",
  "Showing the latest {n} of {total}.": "Показаны последние {n} из {total}.",
  "Archived by {who}, {when}": "Отправлено в архив: {who}, {when}", "Archived": "В архиве",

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
