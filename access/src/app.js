/* ===========================================================================
   Delardi Access — the page. People, their rights and their passcodes, and who
   signs in to what. For the holder of the "manage access" right only.
   The page talks to access-api only; who may do what is decided there and in
   the database, and what it refuses is shown as it is said.
   Nothing is kept once the page is locked (the home page's sign-in takes over): everything is dropped, and
   a passcode that was shown is never kept in the page's state.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/access-api";
const SESSION_KEY = "access_session";     // sessionStorage: gone when the tab closes
const ACTIVE_KEY = "access_last_active";  // sessionStorage: last touch, for the idle lock
const LANG_KEY = "delardi_lang";          // shared with the landing page
const IDLE_MIN = 15;                      // touch devices only

/* ------------------------------------------------------------------ rights
   The switches, grouped by tool, in the order of the matrix. The keys are the database's; the words are the page's. */
const GROUPS = [
  ["crm", [
    ["can_view_crm", "See clients", "Open the CRM: client list, client cards, phone numbers."],
    ["can_edit_crm", "Edit clients", "Add and change clients, notes, contact log, owners."],
    ["can_view_all_cockpits", "See every rep's cockpit", "Choose whose cockpit to look at. Without it a person sees only their own."],
    ["can_export_crm", "Export to Excel", "Download the client list and birthday lists."],
    ["can_import_crm", "Colibri import", "Load the Colibri client and purchase files."]]],
  ["catalogue", [
    ["can_view_catalogue", "See the Catalogue", "Browse pieces and prices, build a selection."],
    ["can_manage_catalogue", "Manage the Catalogue", "Completeness sort, to-be-confirmed filter, error reports."],
    ["can_reserve_pieces", "Reserve and lend pieces", "Mark a piece Reserved or Marketing in the Catalogue, and put it back in stock."]]],
  ["registry", [
    ["can_view_sales", "See tickets", "Open the till and look up past tickets."],
    ["can_post_sales", "Sell", "Post a sale, suspend and resume."],
    ["can_void_sales", "Void a sale", "Cancel a posted ticket."],
    ["can_manage_till", "Manage the till", "Switch Training and Live, clear test sales."]]],
  ["inventory", [
    ["can_view_stock", "See stock", "Pieces list, piece card, review queue."],
    ["can_manage_stock", "Manage stock", "Reserve, lend to marketing, corrections, reviews, import."],
    ["can_edit_stock", "Edit stock records", "Editor mode on the piece sheet: status by hand, field corrections, photos."],
    ["can_view_cost", "See cost and margin", "Invoice price, landed cost, margin. Never for the floor."]]],
  ["performance", [
    ["can_view_performance", "See Performance", "Monthly figures, plan, incentive estimate."],
    ["can_edit_performance", "Edit Performance", "Change targets and mark tickets."],
    ["can_view_manager_kpis", "Managers' KPIs", "See and edit the managers' scorecards."],
    ["can_view_my_performance", "My performance", "See own target, sales and programmes."]]],
  ["tasks", [
    ["can_use_floor_tasks", "Shop floor tasks", "See and work the Shop floor ribbon."],
    ["can_use_backoffice_tasks", "Backoffice tasks", "See and work the Backoffice ribbon."],
    ["can_manage_tasks", "Assign and archive", "Give a task to someone else, archive tasks."],
    ["can_view_sensitive", "See sensitive topics", "Backoffice tasks marked sensitive."]]],
  ["access", [
    ["can_manage_access", "Manage access", "This tool: people, rights and passcodes."],
    ["can_view_logins", "See the login log", "Who signed in to what, in this tool."]]],
];
// Rights that open sensitive things: switching one asks first, naming the person and the right.
const GUARDED = new Set(["can_manage_access", "can_view_cost", "can_export_crm", "can_void_sales", "can_edit_performance", "can_view_manager_kpis", "can_view_my_performance"]);
// Rights that need "See Performance" and go off with it.
const NEEDS_PERF = ["can_edit_performance", "can_view_manager_kpis"];
const RIGHT_LABEL = Object.fromEntries(GROUPS.flatMap(([, rs]) => rs.map(([k, l]) => [k, l])));
// "Suggestions inbox" (can_view_email_suggestions) opens nothing since the Tasks inbox was removed, so it has no row
// here: not in the matrix, the lists or the counts, and it cannot be switched. The database and the service still know
// the key and the snapshot may still send it; rightKeys() lists only GROUPS, so it is passed over. Old history lines
// about it keep their words.
RIGHT_LABEL.can_view_email_suggestions = "Suggestions inbox";
const RIGHT_HINT = Object.fromEntries(GROUPS.flatMap(([, rs]) => rs.map(([k, , h]) => [k, h])));
const TOOL_ID = "access";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
// What a login row calls its tool: the registry's short name (an older label such as "sales" reads as its tool); the retired Board and the
// catch-all keep the words below; any other label is shown as it is.
const OLD_TOOL = { board: "Old Weekly Board", /* old login rows only: the tool is gone, its history stays */ other: "Other" };
const loginToolName = (t) => (kitTool(t) ? kitToolName(t, LANG, false) : Object.prototype.hasOwnProperty.call(OLD_TOOL, t) ? tr(OLD_TOOL[t]) : t);
// A rights group headed by a tool is headed by that tool's full name; any other group keeps its own words.
const groupName = (g) => (kitTool(g) ? kitToolName(g, LANG, true) : tr(g));

/* ---------------------------------------------------------------- language
   English is written in the code; Russian comes from this table, keyed by the
   English. Anything missing from the table simply shows in English. */
const RU = {
  "Access": "Доступ", "People": "Люди", "Rights": "Права", "Logins": "Входы",
  "Passcode": "Код доступа", "Locked.": "Заблокировано.",
  "This account does not have access to the Access tool.": "У этой учётной записи нет доступа к управлению доступом.",
  "This account does not have access to the login log.": "У этой учётной записи нет доступа к журналу входов.",
  "That session is not valid. Enter your passcode again.": "Сессия недействительна. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сессия истекла. Введите код доступа ещё раз.",
  "Something went wrong on the server.": "На сервере что-то пошло не так.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.", "No connection. Check the Wi-Fi and try again.": "Нет соединения. Проверьте Wi-Fi и попробуйте ещё раз.",
  "Request failed ({n})": "Запрос не выполнен ({n})", "Try again": "Повторить", "Loading…": "Загружаю…",
  "Cancel": "Отмена", "Close": "Закрыть", "Save": "Сохранить", "Saving…": "Сохраняю…", "Saved.": "Сохранено.", "Copy": "Копировать", "Copied.": "Скопировано.",
  // people
  "+ Add a person": "+ Добавить человека", "Switched off": "Отключены", "Switched off ({n})": "Отключены ({n})", "Active": "Активен", "Test login": "Тестовый вход",
  "No role": "Роль не указана", "Sales rep: {r}": "Продавец: {r}", "Last sign-in {d}": "Последний вход {d}", "No sign-in on record": "Входов не записано",
  "Passcode can be looked up": "Код можно посмотреть", "Passcode set earlier": "Код задан ранее", "No passcode": "Нет кода",
  "Name": "Имя", "Role": "Роль", "Sales rep name": "Имя продавца", "Sales rep name in the CRM": "Имя продавца в CRM",
  "The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.": "Имя, под которым человек значится продавцом и ответственным за клиентов в CRM. Оставьте пустым, если он не продавец.",
  // Sells (wave 5 slice 5.3b): the one list of sellers
  "Sells": "Продаёт", "They are on the lists where a seller is chosen: the till, client owners, targets.": "Человек есть в списках, где выбирают продавца: касса, ответственные за клиентов, планы.",
  "Someone else already has that sales rep name.": "Такое имя продавца уже есть у кого-то другого.",
  "That sales rep name is the store's. A seller needs a name of their own.": "Это имя магазина. Продавцу нужно своё имя.",
  "Start with the rights of": "Взять права как у", "Nobody: no rights": "Ни у кого: без прав",
  "Add a person": "Добавить человека", "Add": "Добавить", "Adding…": "Добавляю…", "A passcode is generated for them.": "Код доступа будет создан автоматически.",
  "The name cannot be changed later: it goes on this person's tickets, tasks and notes.": "Имя нельзя будет изменить: оно остаётся на чеках, задачах и заметках этого человека.",
  "Give the person a name.": "Укажите имя.", "There is already a person with that name.": "Человек с таким именем уже есть.",
  "A name cannot be changed: it is on this person's tickets, tasks and notes. Switch the person off and add a new one.": "Имя изменить нельзя: оно стоит на чеках, задачах и заметках этого человека. Отключите его и добавьте нового.",
  "That person was not found.": "Человек не найден.",
  "Switch off": "Отключить", "Switch on": "Включить", "Switch {name} off?": "Отключить: {name}?", "Switch {name} on?": "Включить: {name}?",
  "They are signed out at once and cannot sign in. Their rights are kept, and their name stays on tickets, tasks and notes.": "Человек сразу выйдет из системы и не сможет войти. Права сохраняются, имя остаётся на чеках, задачах и заметках.",
  "They can sign in again with their passcode and the rights they had.": "Человек снова сможет входить со своим кодом и прежними правами.",
  "{name} is switched off.": "{name}: отключён.", "{name} is switched on.": "{name}: включён.", "You cannot switch yourself off.": "Себя отключить нельзя.",
  // open tasks on switch-off
  "Who takes their open tasks?": "Кому передать открытые задачи?", "Leave unassigned": "Оставить без ответственного",
  "Open tasks ({n})": "Открытые задачи ({n})", "unassigned": "без ответственного", "Helper on {t}": "Помощник в {t}", "removed": "снят",
  "{taker} cannot see {n} of them; those are left unassigned.": "{taker} не видит {n} из них: такие останутся без ответственного.",
  "Hand over open tasks": "Передать открытые задачи", "Hand over {name}'s open tasks?": "Передать открытые задачи: {name}?", "Hand over": "Передать",
  "They are switched off, and these tasks are still in their name.": "Человек отключён, а эти задачи всё ещё числятся за ним.",
  "{name} is no longer a helper on {t}.": "{name} больше не помощник в {t}.", "{name} has no open tasks left.": "{name}: открытых задач не осталось.",
  "A person cannot take their own tasks. Choose someone else.": "Человек не может принять собственные задачи. Выберите другого.",
  "The person to take the tasks was not found.": "Человек, которому передаются задачи, не найден.",
  "That person is switched off and cannot take tasks. Choose someone else.": "Этот человек отключён и не может принять задачи. Выберите другого.",
  "That person does not use the task tracker. Choose someone else.": "Этот человек не работает с задачами. Выберите другого.",
  "This is you.": "Это вы.", "{n} of {m} rights": "Прав: {n} из {m}", "See rights": "Права",
  // passcodes
  "This passcode was set before this tool and cannot be shown. A new one can be issued.": "Этот код задан до появления инструмента, показать его нельзя. Можно выдать новый.",
  "Set {d}. It can be looked up here; each look is recorded.": "Задан {d}. Его можно посмотреть здесь; каждый просмотр записывается.",
  "Show passcode": "Показать код", "New passcode": "Новый код", "Hide": "Скрыть",
  "A new passcode for {name}?": "Новый код для: {name}?", "The current passcode stops working at once and they are signed out everywhere.": "Текущий код сразу перестанет работать, человек выйдет из системы везде.",
  "Issue it": "Выдать",
  "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box.": "Ваш текущий код сразу перестанет работать, и вы выйдете из системы везде. Запишите новый код, прежде чем закрыть следующее окно.",
  "I have noted it. Back to sign-in": "Код записан. Вернуться ко входу",
  "The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps.": "Код мог уже смениться. Ваш прежний код может больше не работать. Если не получается войти, воспользуйтесь шагами восстановления администратора.",
  "The change may have gone through. Look at their card before you issue another.": "Код мог уже смениться. Проверьте карточку, прежде чем выдавать новый код.", "Passcode for {name}": "Код доступа: {name}", "New passcode for {name}": "Новый код доступа: {name}",
  "Give it to them now. You can look it up again on their card.": "Передайте его сейчас. Позже код можно посмотреть в карточке человека.",
  "This is your own passcode, and you are signed out now. Note it before you close this: you will need it to sign in again.": "Это ваш собственный код доступа, и вы уже вышли из системы. Запишите его до закрытия окна: он понадобится для входа.",
  "{name} is added.": "{name}: добавлен.",
  "Passcodes cannot be issued or shown yet: the passcode key is not set up.": "Коды пока нельзя выдавать и показывать: ключ для кодов не настроен.",
  "This passcode was set earlier and cannot be shown. Issue a new one.": "Этот код задан ранее, показать его нельзя. Выдайте новый.",
  "This passcode can no longer be shown. Issue a new one.": "Этот код больше нельзя показать. Выдайте новый.",
  "This person has no passcode. Issue one before switching them on.": "У этого человека нет кода. Выдайте код, прежде чем включать его.",
  "Issue a passcode first.": "Сначала выдайте код.",
  "That passcode is already in use. Generate another.": "Такой код уже используется. Создайте другой.",
  "This is the last administrator. Give the right to someone else first.": "Это последний администратор. Сначала передайте право другому.",
  // rights
  "Person": "Человек", "Right": "Право", "Tool": "Инструмент", "On": "Вкл", "Off": "Выкл",
  "Tap a cell to switch a right on or off. It takes effect at once.": "Нажмите на ячейку, чтобы включить или выключить право. Изменение действует сразу.",
  "{name}: {right} is on.": "{name}: «{right}» включено.", "{name}: {right} is off.": "{name}: «{right}» выключено.",
  "You cannot remove your own access to this tool. Ask for it to be done for you.": "Нельзя убрать собственный доступ к этому инструменту. Попросите сделать это за вас.",
  "You cannot remove your own access to this tool.": "Собственный доступ к этому инструменту убрать нельзя.",
  "That is not a right this tool manages.": "Этим правом инструмент не управляет.",
  "History": "История", "No changes yet.": "Изменений пока нет.", "The latest {n} changes.": "Последние изменения: {n}.",
  "added": "добавлен", "switched on": "включён", "switched off": "отключён", "new passcode": "новый код", "passcode looked up": "просмотр кода", "empty": "пусто",
  // rights and tools
  "Clients": "Клиенты", "Catalogue": "Каталог", "Sales": "Продажи", "Stock": "Склад", "Performance": "Показатели", "Tasks": "Задачи", "Old Weekly Board": "Старая доска", "Other": "Другое",
  "See clients": "Видеть клиентов", "Edit clients": "Изменять клиентов", "See every rep's cockpit": "Видеть кабинеты всех продавцов", "Export to Excel": "Выгрузка в Excel", "Colibri import": "Импорт из Colibri",
  "See the Catalogue": "Видеть каталог", "Manage the Catalogue": "Управлять каталогом", "Reserve and lend pieces": "Резервировать и выдавать изделия", "See tickets": "Видеть чеки", "Sell": "Продавать", "Void a sale": "Отменять продажу",
  "Edit Performance": "Редактировать показатели", "Manage the till": "Управлять кассой", "See stock": "Видеть склад", "Manage stock": "Управлять складом", "Edit stock records": "Редактировать записи склада", 'Needs "Manage stock".': "Нужно право «Управлять складом».",
  '"Edit stock records" needs "Manage stock".': "Для права «Редактировать записи склада» нужно право «Управлять складом».", "See cost and margin": "Видеть себестоимость и маржу",
  "See Performance": "Видеть показатели", "Shop floor tasks": "Задачи бутика", "Backoffice tasks": "Задачи бэк-офиса", "Assign and archive": "Назначать и архивировать",
  "See sensitive topics": "Видеть закрытые темы", "Suggestions inbox": "Входящие предложения", "Manage access": "Управлять доступом", "See the login log": "Видеть журнал входов",
  "Open the CRM: client list, client cards, phone numbers.": "CRM: список клиентов, карточки, телефоны.",
  "Add and change clients, notes, contact log, owners.": "Добавлять и изменять клиентов, заметки, контакты, ответственных.",
  "Choose whose cockpit to look at. Without it a person sees only their own.": "Выбирать, чей кабинет смотреть. Без этого права виден только свой.",
  "Download the client list and birthday lists.": "Скачивать список клиентов и списки дней рождения.",
  "Load the Colibri client and purchase files.": "Загружать файлы клиентов и покупок из Colibri.",
  "Browse pieces and prices, build a selection.": "Смотреть изделия и цены, собирать подборку.",
  "Completeness sort, to-be-confirmed filter, error reports.": "Сортировка по полноте, фильтр «уточняется», сообщения об ошибках.",
  "Mark a piece Reserved or Marketing in the Catalogue, and put it back in stock.": "Ставить изделию в каталоге «В резерве» или «Маркетинг» и возвращать в наличие.",
  "Open the till and look up past tickets.": "Открывать кассу и искать прошлые чеки.",
  "Post a sale, suspend and resume.": "Проводить продажу, откладывать и возобновлять.",
  "Cancel a posted ticket.": "Отменять проведённый чек.",
  "Change targets and mark tickets.": "Менять цели и отмечать чеки.",
  "Managers' KPIs": "KPI руководителей", "See and edit the managers' scorecards.": "Видеть и менять карточки KPI руководителей.",
  "My performance": "Мои результаты", "See own target, sales and programmes.": "Видеть свой план, продажи и программы.",
  "Switch Training and Live, clear test sales.": "Переключать обучение и боевой режим, очищать тестовые продажи.",
  "Pieces list, piece card, review queue.": "Список изделий, карточка изделия, очередь проверок.",
  "Reserve, lend to marketing, corrections, reviews, import.": "Резерв, выдача в маркетинг, исправления, проверки, импорт.",
  "Editor mode on the piece sheet: status by hand, field corrections, photos.": "Режим редактора на карточке изделия: статус вручную, исправление полей, фото.",
  "Invoice price, landed cost, margin. Never for the floor.": "Цена по инвойсу, себестоимость, маржа. Не для торгового зала.",
  "Monthly figures, plan, incentive estimate.": "Месячные цифры, план, оценка мотивации.",
  "See and work the Shop floor ribbon.": "Видеть и вести задачи бутика.",
  "See and work the Backoffice ribbon.": "Видеть и вести задачи бэк-офиса.",
  "Give a task to someone else, archive tasks.": "Передавать задачу другому, убирать в архив.",
  "Backoffice tasks marked sensitive.": "Задачи бэк-офиса с отметкой «закрытая».",
  "This tool: people, rights and passcodes.": "Этот инструмент: люди, права и коды.",
  "Who signed in to what, in this tool.": "Кто и куда входил — в этом инструменте.",
  // guarded rights
  'Give {name} the right "{right}"?': "Дать: {name} — право «{right}»?", 'Take the right "{right}" from {name}?': "Забрать право «{right}»: {name}?",
  "Give the right": "Дать право", "Take the right away": "Забрать право",
  "Give the right to see Performance first.": "Сначала дайте право видеть показатели.",
  'Take "{right}" from {name}? "{also}" goes too.': "Забрать право «{right}»: {name}? Право «{also}» уйдёт тоже.",
  '"{also}" needs "{right}".': "Право «{also}» требует права «{right}».", "Take both away": "Забрать оба",
  'Take "{right}" from {name}? "{also}" and "{also2}" go too.': "Забрать право «{right}»: {name}? Права «{also}» и «{also2}» уйдут тоже.",
  '"{also}" and "{also2}" need "{right}".': "Права «{also}» и «{also2}» требуют права «{right}».", "Take all three away": "Забрать все три",
  // devices
  "Devices": "Устройства", "What the browser says": "Что сообщает браузер", "First signed in by": "Первый вход сделал", "First seen": "Впервые замечено", "Last used": "Последнее использование",
  "Forget": "Забыть", "Edit": "Изменить", "Not named": "Без названия", "Name this device": "Название устройства", "Forget {name}?": "Забыть: {name}?", "The number the notices use": "Номер, который указывают уведомления",
  "Its next sign-in will count as a new device.": "Следующий вход с него будет считаться новым устройством.",
  "No remembered devices yet. A device appears here after its next sign-in.": "Запомненных устройств пока нет. Устройство появится здесь после следующего входа.",
  "The browsers that signed in here are remembered for 90 days. Give one a name you will recognise.": "Браузеры, с которых входили, запоминаются на 90 дней. Дайте устройству название, по которому его легко узнать.",
  "That device is not on the list.": "Этого устройства нет в списке.", "{name} is forgotten.": "{name}: забыто.", "Device renamed.": "Название сохранено.", "this device": "это устройство",
  // notices
  "Notices": "Уведомления", "All kinds": "Все виды", "Kind": "Вид", "Unread: {n}": "Непрочитанных: {n}", "Unread": "Не прочитано", "Mark these as read": "Отметить эти как прочитанные", "Show older": "Показать более старые",
  "Showing the latest {n}.": "Показаны последние: {n}.", "Showing the latest {n}. Older notices are not shown.": "Показаны последние: {n}. Более старые уведомления не показаны.", "No notices.": "Уведомлений нет.",
  "Sign-in paused (one address)": "Вход приостановлен (один адрес)", "Sign-in paused (unknown senders)": "Вход приостановлен (неизвестные отправители)", "Sign-in paused (one device)": "Вход приостановлен (одно устройство)",
  "Sign-in paused (one person's new devices)": "Вход приостановлен (новые устройства одного человека)",
  "New device": "Новое устройство", "Device forgotten": "Устройство забыто", "Administrator recovery": "Восстановление администратора", "Pause cleared": "Пауза снята",
  "CRM export": "Выгрузка CRM",
  "Discount above 10%": "Скидка больше 10%",
  "Address {ip}": "Адрес {ip}",
  // logins
  "Last {n} days": "Последние {n} дней", "Period": "Период", "Sign-ins by person and tool": "Входы по людям и инструментам", "Last sign-in": "Последний вход", "Total": "Всего",
  "Latest sign-ins": "Последние входы", "When": "Когда", "No sign-ins in this period.": "За этот период входов нет.",
  "The log starts on {d}. Test logins are left out.": "Журнал ведётся с {d}. Тестовые входы не учитываются.",
  "A dash means no sign-in; a grey cell means the person has no right to that tool.": "Прочерк — входов не было; серая ячейка — у человека нет права на этот инструмент.",
  "never": "ни разу",
};
const PL = {
  right: { en: ["right", "rights"], ru: ["право", "права", "прав"] },
  // open tasks handed over on switch-off: "3 tasks moved to" + the taker; ", 2 left unassigned"; "2 tasks left unassigned"; "Helper on 2 tasks"
  moved: { en: ["task moved to", "tasks moved to"], ru: ["задача передана:", "задачи переданы:", "задач передано:"] },
  left: { en: ["left unassigned", "left unassigned"], ru: ["осталась без ответственного", "остались без ответственного", "осталось без ответственного"] },
  tasksLeft: { en: ["task left unassigned", "tasks left unassigned"], ru: ["задача осталась без ответственного", "задачи остались без ответственного", "задач осталось без ответственного"] },
  onTasks: { en: ["task", "tasks"], ru: ["задаче", "задачах", "задачах"] },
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
  doc: null, err: null,              // the snapshot: me, rights, people, history, passcode_key
  panel: null,                       // { person (null: adding), form, busy, err, dirty }
  who: null,                         // the Rights screen on a narrow screen: whose rights are listed
  busy: {},                          // "person|right" → true while that switch is being saved
  passBusyFor: {},                   // person_id → a mark while a new passcode for them is being asked or issued (page-wide: a
                                     // card closed and opened again still has New passcode off)
  logins: null,                      // { days, data, err } once asked for
  devices: null,                     // { rows, err, busy, editing } once asked for
  notices: null,                     // { kind, data, err, busy } once asked for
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
    // people already loaded, or an open panel, readable behind an error message.
    if (res.status === 401 || res.status === 403) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error || "";            // the server's sentence as sent, before any translation
    throw err;
  }
  return data;
}

/* ----------------------------------------------------------------- dialogs
   modal(id, title, body, foot): a sheet over the page (not inside #app, so a
   redraw of the page leaves it open). A yes / no question is the kit's kitConfirm()
   (ui/confirm.js). fixed: the sheet has no × and a tap on the scrim does nothing (it closes only by its own button). */
function modal(id, title, body, foot, cls, fixed) {
  const old = document.getElementById(id);
  if (old) old.remove();
  const close = () => { const h = document.getElementById(id); if (h) h.remove(); };
  const host = el("div", { id, class: "modal-wrap" + (cls ? " " + cls : "") },
    el("div", { class: "modal-scrim", onclick: fixed ? null : close, onmousedown: fixed ? (e) => e.preventDefault() : null }),   // fixed: a tap leaves focus where it is
    el("section", { class: "modal" + (cls ? " " + cls : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": id + "-title" },
      el("div", { class: "modal-head" },
        el("h3", { id: id + "-title", text: title }),
        fixed ? null : el("button", { class: "btn subtle close", type: "button", id: id + "-close", "aria-label": tr("Close"), onclick: close, text: "×" })),
      el("div", { class: "modal-body" }, body),
      foot ? el("div", { class: "modal-foot" }, foot) : null));
  document.body.appendChild(host);
  return { host, close };
}

/* ---------------------------------------------------------------- the data
   One snapshot holds people, rights and history. A change answers with the person as they now stand, who is put back
   into the snapshot; the history is re-read after a change so the list under the matrix stays true. */
const me = () => (S.doc && S.doc.me) || {};
const allPeople = () => (S.doc && S.doc.people) || [];
const activePeople = () => allPeople().filter((p) => p.active && !p.test);
const offPeople = () => allPeople().filter((p) => !p.active || p.test);
const rightKeys = () => GROUPS.flatMap(([, rs]) => rs.map(([k]) => k)).filter((k) => !S.doc || S.doc.rights.includes(k));
const isMe = (p) => p && p.person_id === me().person_id;
// Who may take a person's open tasks: active people with a Tasks right on either ribbon, not the person themself, in
// the order of the People list (the database checks the same; test logins are not offered).
const usesTasks = (p) => !!(p.rights && (p.rights.can_use_floor_tasks || p.rights.can_use_backoffice_tasks));
const takersFor = (p) => activePeople().filter((x) => x.person_id !== p.person_id && usesTasks(x));
const rightsOn = (p) => rightKeys().filter((k) => p.rights[k]).length;

let loadSeq = 0;
async function loadDoc(quiet) {
  const seq = ++loadSeq;
  if (!quiet) { S.err = null; renderAll(); }
  try {
    const d = await api("snapshot");
    if (seq !== loadSeq || S.locked) return;
    S.doc = d; S.err = null;
  } catch (e) {
    if (seq !== loadSeq || S.locked) return;
    if (!quiet) S.err = e.message;
  }
  // an open panel is not redrawn (a passcode may be on show in it); it only keeps its person current
  if (S.panel && S.panel.person) { const p = allPeople().find((x) => x.person_id === S.panel.person.person_id); if (p) S.panel.person = p; }
  renderAll();
}
function putPerson(p) {
  if (!S.doc || !p) return;
  const i = S.doc.people.findIndex((x) => x.person_id === p.person_id);
  if (i >= 0) S.doc.people[i] = p; else S.doc.people.push(p);
}
// parent.append() writes null and arrays as text; this skips the former and flattens the latter.
function put(parent, ...kids) {
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined && k !== false) parent.append(k);
  return parent;
}
function screenHead(title, aside) {
  return el("div", { class: "screen-head" }, el("h1", { class: "title", text: title }), aside ? el("div", { class: "aside" }, aside) : null);
}
// What a screen shows while the data is loading or could not be loaded. → true when it should stop there.
function pending(sec) {
  if (S.err) {
    sec.append(el("p", { class: "notice", role: "alert", id: "doc-err" }, S.err + " ", el("button", { type: "button", class: "btn", onclick: () => loadDoc(), text: tr("Try again") })));
    return true;
  }
  if (!S.doc) { sec.append(el("p", { class: "small", role: "status", id: "doc-loading", text: tr("Loading…") })); return true; }
  return false;
}
const noKeyNote = () => (S.doc && S.doc.passcode_key === false
  ? el("p", { class: "notice", id: "no-key", role: "note", text: tr("Passcodes cannot be issued or shown yet: the passcode key is not set up.") }) : null);

/* ------------------------------------------------------------------ people */
// What a card says of the passcode: one that can be looked up, one set before this tool, or none at all (a person
// made without one, such as a former seller: a passcode is issued before they can be switched on).
const passcodeTag = (p) => (p.passcode === "viewable" ? "Passcode can be looked up" : p.passcode === "none" ? "No passcode" : "Passcode set earlier");
function personCard(p) {
  const meta = [
    el("span", { class: "meta-bit", text: p.role || tr("No role") }),
    p.rep ? el("span", { class: "meta-bit", text: tr("Sales rep: {r}", { r: p.rep }) }) : null,
    el("span", { class: "meta-bit", text: p.last_login ? tr("Last sign-in {d}", { d: fmtDate(p.last_login) }) : tr("No sign-in on record") }),
    el("span", { class: "meta-bit", text: tr("{n} of {m} rights", { n: rightsOn(p), m: rightKeys().length }) }),
  ];
  const tags = [
    isMe(p) ? el("span", { class: "tag info", text: tr("This is you.") }) : null,
    p.test ? el("span", { class: "tag line", text: tr("Test login") }) : null,
    !p.active ? el("span", { class: "tag line", text: tr("Switched off") }) : null,
    el("span", { class: "tag " + (p.passcode === "viewable" ? "info" : "line"), text: tr(passcodeTag(p)) }),
  ];
  return el("li", { class: "person" + (p.active ? "" : " is-off"), "data-id": p.person_id },
    el("button", { type: "button", class: "person-open", "aria-label": p.name, onclick: () => openPerson(p.person_id) },
      el("span", { class: "item person-name", text: p.name }),
      el("span", { class: "person-meta" }, meta),
      el("span", { class: "person-meta" }, tags)));
}
function renderPeople(main) {
  const sec = el("section", { class: "screen", id: "screen-people" },
    screenHead(tr("People"), S.doc ? el("button", { type: "button", class: "btn primary", id: "add-person", onclick: () => openPerson(null), text: tr("+ Add a person") }) : null));
  main.append(sec);
  if (pending(sec)) return;
  put(sec, noKeyNote(), el("ul", { class: "people", id: "people-on" }, activePeople().map(personCard)));
  const off = offPeople();
  if (off.length) sec.append(el("details", { class: "off-box", id: "people-off" }, el("summary", { text: tr("Switched off ({n})", { n: off.length }) }), el("ul", { class: "people" }, off.map(personCard))));
}

/* ------------------------------------------------------------ person panel
   One panel to add a person and to change one. Role and sales rep name are a form with a Save button; switching off
   and passcodes act at once, each after a question. A passcode on screen lives in the panel's own nodes only. */
async function openPerson(id) {
  if (S.panel && !(await kitUnsavedAsk(LANG))) return;
  if (id) {
    const p = allPeople().find((x) => x.person_id === id);
    if (!p) return;
    S.panel = { person: p, form: { role: p.role || "", rep: p.rep || "", sells: !!p.sells }, busy: false, err: null, dirty: false };
  } else {
    S.panel = { person: null, form: { name: "", role: "", rep: "", sells: false, copy_from: "" }, busy: false, err: null, dirty: false };
  }
  S.panel.orig = JSON.stringify(S.panel.form);
  renderPanel();
  askLeftTasks(S.panel);
}
// A person who is switched off may still have open tasks in their name (switched off before the hand-over existed, or a
// save in the tracker that crossed the switch-off). Asked when their panel opens; the answer adds a quiet button. A
// failed question adds nothing. The panel is not redrawn for it (a passcode may be on show).
async function askLeftTasks(P) {
  const p = P && P.person;
  if (!p || p.active || isMe(p)) return;
  let t;
  try { t = await api("tasks_of", { person_id: p.person_id }); } catch (e) { return; }
  if (S.panel !== P || S.locked || !P.person || P.person.active) return;
  P.left = (Number(t.owns) || 0) + (Number(t.helps) || 0) > 0;
  const box = $("#person-panel .switch-box");
  if (P.left && box && !$("#panel-handover")) box.append(handOverBtn());
}
const handOverBtn = () => el("button", { type: "button", class: "btn quiet", id: "panel-handover", disabled: S.panel && S.panel.asking ? true : null, onclick: () => switchOff(true), text: tr("Hand over open tasks") });
// Typed and not saved (ui/unsaved.js asks before every way out while it is): the person form differs from what was
// loaded, or a device name being typed differs from the saved one.
function panelDirty() {
  const P = S.panel;
  return !S.locked && !!P && JSON.stringify(P.form) !== P.orig;
}
function deviceDirty() {
  const st = S.devices;
  return !S.locked && !!st && st.editing !== null && !!st.edit && st.edit.dirty();
}
const typingDirty = () => panelDirty() || deviceDirty();
// Leave was said: the typing is dropped (the panel closes, the device name goes back).
function dropTyping() {
  if (panelDirty()) closePanel();
  if (deviceDirty()) S.devices.edit.drop();
}
// Close, Escape and the scrim: the unsaved question first.
async function leavePanel() {
  if (!S.panel || !(await kitUnsavedAsk(LANG))) return;
  closePanel();
}
// A link inside the tool (a tab, See rights): the unsaved question first; on Leave the typing is dropped. A new tab is
// left alone.
function linkGo(e, then) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const href = e.currentTarget.getAttribute("href");
  kitUnsavedAsk(LANG).then((ok) => { if (!ok) return; dropTyping(); if (then) then(); location.hash = href; });
}
function closePanel() {
  S.panel = null;
  const h = $("#person-panel"); if (h) h.remove();
}
function codeBox(code, id) {
  const out = el("output", { class: "code", id, text: code });
  return el("div", { class: "code-row" }, out,
    el("button", { type: "button", class: "btn", id: id + "-copy", text: tr("Copy"), onclick: async () => {
      try { await navigator.clipboard.writeText(code); toast(tr("Copied.")); }
      catch (e) { const r = document.createRange(); r.selectNodeContents(out); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    } }));
}
function renderPanel() {
  const old = $("#person-panel");
  if (old) old.remove();
  const P = S.panel;
  if (!P || S.locked) return;
  const p = P.person, f = P.form, adding = !p;
  const touch = () => { P.dirty = true; const b = $("#panel-save"); if (b) b.disabled = false; };
  const field = (label, input, hint) => el("label", { class: "field" }, el("span", { class: "lbl", text: label }), input, hint ? el("span", { class: "small hint", text: hint }) : null);
  const role = el("input", { type: "text", id: "p-role", maxlength: "80", value: f.role, autocomplete: "off", oninput: (e) => { f.role = e.target.value; touch(); } });
  const rep = el("input", { type: "text", id: "p-rep", maxlength: "40", value: f.rep, autocomplete: "off", oninput: (e) => { f.rep = e.target.value; touch(); } });
  // "Sells": a tick in the look of a right (a row with On / Off), part of the form, saved with Save or Add
  const sellsTag = el("span", { class: "tag " + (f.sells ? "act" : "line"), text: tr(f.sells ? "On" : "Off") });
  const sells = el("button", { type: "button", class: "cell row sells-row", id: "p-sells", "aria-pressed": f.sells ? "true" : "false",
    onclick: (e) => { f.sells = !f.sells; touch(); e.currentTarget.setAttribute("aria-pressed", f.sells ? "true" : "false"); sellsTag.className = "tag " + (f.sells ? "act" : "line"); sellsTag.textContent = tr(f.sells ? "On" : "Off"); } },
    el("span", { class: "row-l" }, el("span", { class: "row-name", text: tr("Sells") }), el("span", { class: "small row-what", text: tr("They are on the lists where a seller is chosen: the till, client owners, targets.") })),
    sellsTag);
  const err = el("p", { class: "form-err", id: "panel-err", role: "alert", hidden: P.err ? null : true, text: P.err || "" });
  let body;
  if (adding) {
    const name = el("input", { type: "text", id: "p-name", maxlength: "60", value: f.name, autocomplete: "off", oninput: (e) => { f.name = e.target.value; touch(); markInvalid(e.target, false); } });
    const copy = el("select", { id: "p-copy", onchange: (e) => { f.copy_from = e.target.value; touch(); } },
      [el("option", { value: "", text: tr("Nobody: no rights") })].concat(activePeople().map((x) => el("option", { value: x.person_id, selected: f.copy_from === x.person_id ? true : null, text: x.name }))));
    body = el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); addPerson(); } },
      field(tr("Name"), name, tr("The name cannot be changed later: it goes on this person's tickets, tasks and notes.")),
      field(tr("Role"), role),
      field(tr("Sales rep name in the CRM"), rep, tr("The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.")),
      sells,
      field(tr("Start with the rights of"), copy),
      el("p", { class: "small", text: tr("A passcode is generated for them.") }),
      err,
      el("div", { class: "form-foot" }, el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: P.busy ? true : null, text: tr(P.busy ? "Adding…" : "Add") })));
  } else {
    const mine = isMe(p);
    const pass = el("div", { class: "pass-box", id: "pass-box" },
      el("span", { class: "lbl", text: tr("Passcode") }),
      el("p", { class: "small", id: "pass-state", text: p.passcode === "viewable" ? tr("Set {d}. It can be looked up here; each look is recorded.", { d: fmtDate(p.passcode_set_at) })
        : p.passcode === "none" ? tr("This person has no passcode. Issue one before switching them on.")
        : tr("This passcode was set before this tool and cannot be shown. A new one can be issued.") }),
      el("div", { id: "pass-shown" }),
      el("div", { class: "pass-act" },
        p.passcode === "viewable" ? el("button", { type: "button", class: "btn", id: "pass-show", onclick: showPasscode, text: tr("Show passcode") }) : null,
        el("button", { type: "button", class: "btn", id: "pass-new", onclick: newPasscode, disabled: S.passBusyFor[p.person_id] ? true : null, text: tr("New passcode") })));
    body = [
      el("div", { class: "person-meta panel-tags" },
        el("span", { class: "tag " + (p.active ? "info" : "line"), id: "p-state", text: tr(p.active ? "Active" : "Switched off") }),
        mine ? el("span", { class: "tag info", text: tr("This is you.") }) : null,
        p.test ? el("span", { class: "tag line", text: tr("Test login") }) : null,
        el("span", { class: "meta-bit", text: p.last_login ? tr("Last sign-in {d}", { d: fmtDate(p.last_login) }) : tr("No sign-in on record") })),
      el("form", { class: "person-form", id: "person-form", novalidate: true, onsubmit: (ev) => { ev.preventDefault(); savePerson(); } },
        field(tr("Role"), role),
        field(tr("Sales rep name in the CRM"), rep, tr("The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.")),
        sells,
        err,
        el("div", { class: "form-foot" },
          el("button", { type: "submit", class: "btn primary", id: "panel-save", disabled: P.busy || !P.dirty ? true : null, text: tr(P.busy ? "Saving…" : "Save") }),
          el("a", { class: "btn", id: "panel-rights", href: "#/rights", onclick: (e) => linkGo(e, () => { S.who = p.person_id; closePanel(); }), text: tr("See rights") + " · " + tr("{n} of {m} rights", { n: rightsOn(p), m: rightKeys().length }) }))),
      pass,
      mine ? null : el("div", { class: "switch-box" },
        el("button", { type: "button", class: "btn" + (p.active ? " danger" : ""), id: "panel-switch", disabled: P.asking ? true : null, onclick: switchPerson, text: tr(p.active ? "Switch off" : "Switch on") }),
        !p.active && P.left ? handOverBtn() : null),
    ];
  }
  const host = el("div", { id: "person-panel", class: "panel-wrap" },
    el("div", { class: "panel-scrim", onclick: leavePanel }),
    el("section", { class: "panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "panel-title" },
      el("div", { class: "panel-head" },
        el("h2", { class: "h2", id: "panel-title", text: adding ? tr("Add a person") : p.name }),
        el("button", { class: "btn subtle close", type: "button", id: "panel-close", "aria-label": tr("Close"), onclick: leavePanel, text: "×" })),
      body));
  document.body.appendChild(host);
  if (adding && !touchDevice()) setTimeout(() => { const n = $("#p-name"); if (n && !n.value) n.focus(); }, 30);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && S.panel && !document.querySelector(".kit-confirm") && !$("#code-dialog") && !$("#pass-unknown") && !document.querySelector("#kit-menu")) leavePanel(); });
function panelFail(P, e) { if (S.panel !== P) return; P.busy = false; P.err = e.message; renderPanel(); }
async function savePerson() {
  const P = S.panel;
  if (!P || !P.person || P.busy) return;
  P.busy = true; P.err = null; renderPanel();
  try {
    const r = await api("save_person", { person: { person_id: P.person.person_id, role: P.form.role, rep: P.form.rep, sells: P.form.sells } });
    putPerson(r.person);
    toast(tr("Saved."));
    if (S.panel === P) { P.busy = false; P.dirty = false; P.person = r.person; P.form = { role: r.person.role || "", rep: r.person.rep || "", sells: !!r.person.sells }; P.orig = JSON.stringify(P.form); renderPanel(); }
    loadDoc(true);
  } catch (e) { panelFail(P, e); }
}
async function addPerson() {
  const P = S.panel;
  if (!P || P.person || P.busy) return;
  if (blank(P.form.name)) { P.err = tr("Give the person a name."); renderPanel(); markInvalid($("#p-name"), true); const n = $("#p-name"); if (n) n.focus(); return; }
  P.busy = true; P.err = null; renderPanel();
  try {
    const person = { name: P.form.name, role: P.form.role, rep: P.form.rep, sells: P.form.sells };
    if (P.form.copy_from) person.copy_from = P.form.copy_from;
    const tok = S.token;
    const r = await api("save_person", { person });
    if (gone(tok)) return;                         // locked while the answer was on its way: the passcode is not shown
    putPerson(r.person);
    if (S.panel === P) closePanel();
    toast(tr("{name} is added.", { name: r.person.name }));
    renderAll();
    showCode(tr("Passcode for {name}", { name: r.person.name }), r.passcode);
    loadDoc(true);
  } catch (e) { panelFail(P, e); }
}
// Switching on asks and saves through save_person. Switching off always goes through switchOff (the switch_off action).
async function switchPerson() {
  const P = S.panel;
  if (!P || !P.person) return;
  const p = P.person;
  if (p.active) return switchOff(false);
  if (P.asking) return;
  flowLock(P, true);
  try { await switchOn(P, p); } finally { flowLock(P, false, "panel-switch"); }
}
async function switchOn(P, p) {
  const yes = await kitConfirm({ title: tr("Switch {name} on?", { name: p.name }), body: tr("They can sign in again with their passcode and the rights they had."),
    changes: [{ label: tr("Access"), was: tr("switched off"), becomes: tr("switched on") }], ok: tr("Switch on"), lang: LANG });
  if (!yes || S.panel !== P) return;
  try {
    const r = await api("save_person", { person: { person_id: p.person_id, active: true } });
    putPerson(r.person);
    toast(tr("{name} is switched on.", { name: p.name }));
    if (S.panel === P) closePanel();
    renderAll();
    loadDoc(true);
  } catch (e) { toast(e.message, true); }
}
// Switch a person off, or (already: they are off) hand over what is still in their name. First the counts of their open
// tasks. None: the plain question. Tasks they own: the question also asks who takes them (a required pick; "Leave
// unassigned" is one of the answers), and says what the taker cannot see. Tasks they only help on need no taker: the
// question lists that the helper is removed. Then one switch_off call does it all.
const NO_TAKER = "none";
// "Switch off" / "Switch on" and "Hand over open tasks" are disabled from the click until the whole flow has ended (the
// counts, the question, the call), so a second tap during a slow answer starts nothing; a redrawn panel keeps them
// disabled (P.asking). Cancel and an error enable them again, and the button that was pressed gets the focus back when
// the closing question could not give it to a disabled button.
function flowLock(P, on, id) {
  P.asking = on;
  if (S.panel !== P) return;
  for (const b of document.querySelectorAll("#panel-switch, #panel-handover")) b.disabled = on;
  if (on || !id) return;
  const b = $("#" + id), a = document.activeElement;
  if (b && (!a || a === document.body || a === $("main, [role=main]"))) b.focus({ preventScroll: true });
}
async function switchOff(already) {
  const P = S.panel;
  if (!P || !P.person || P.asking) return;
  flowLock(P, true);
  try { await switchOffFlow(P, already); } finally { flowLock(P, false, already ? "panel-handover" : "panel-switch"); }
}
async function switchOffFlow(P, already) {
  const p = P.person;
  let t;
  try { t = await api("tasks_of", { person_id: p.person_id }); }
  catch (e) { toast(e.message, true); return; }
  if (S.panel !== P || S.locked) return;
  const owns = Number(t.owns) || 0, helps = Number(t.helps) || 0;
  if (already && !owns && !helps) {                // handed over meanwhile: nothing to ask
    P.left = false;
    const b = $("#panel-handover"); if (b) b.remove();
    toast(tr("{name} has no open tasks left.", { name: p.name }));
    return;
  }
  const takers = takersFor(p);
  const nameOf = (v) => (v === NO_TAKER ? tr("unassigned") : (takers.find((x) => x.person_id === v) || {}).name || "");
  const rows = (v) => [
    already ? null : { label: tr("Access"), was: tr("switched on"), becomes: tr("switched off") },
    owns ? (v ? { label: tr("Open tasks ({n})", { n: owns }), was: p.name, becomes: nameOf(v) } : { label: tr("Open tasks ({n})", { n: owns }), becomes: p.name }) : null,
    helps ? { label: tr("Helper on {t}", { t: pl(helps, "onTasks") }), becomes: tr("removed") } : null,
  ].filter(Boolean);
  const ask = {
    title: tr(already ? "Hand over {name}'s open tasks?" : "Switch {name} off?", { name: p.name }),
    body: tr(already ? "They are switched off, and these tasks are still in their name."
      : "They are signed out at once and cannot sign in. Their rights are kept, and their name stays on tickets, tasks and notes."),
    ok: tr(already ? "Hand over" : "Switch off"), danger: !already, lang: LANG,
  };
  let take = null;
  if (owns) {
    const v = await kitConfirm(Object.assign(ask, { changes: rows,
      choice: { label: tr("Who takes their open tasks?"),
        options: takers.map((x) => ({ value: x.person_id, label: x.name })).concat([{ value: NO_TAKER, label: tr("Leave unassigned") }]),
        // what the chosen person cannot see stays unassigned: said before anything happens. A failed question says nothing.
        onChange: async (v) => {
          if (!v || v === NO_TAKER) return "";
          try {
            const c = await api("tasks_of", { person_id: p.person_id, take_id: v });
            return Number(c.cannot_see) > 0 ? tr("{taker} cannot see {n} of them; those are left unassigned.", { taker: nameOf(v), n: Number(c.cannot_see) }) : "";
          } catch (e) { return ""; }
        } } }));
    if (v === false) return;                       // false alone is Cancel (see ui/confirm.js)
    take = v === NO_TAKER ? null : v;
  } else if (!(await kitConfirm(Object.assign(ask, { changes: rows("") })))) return;
  if (S.panel !== P || S.locked) return;
  try {
    const body = { person_id: p.person_id };
    if (take) body.take_id = take;
    const r = await api("switch_off", body);
    putPerson(r.person);
    toast(handOverSaid(p, already, take ? nameOf(take) : "", r));
    if (S.panel === P) closePanel();
    renderAll();
    loadDoc(true);
  } catch (e) { toast(e.message, true); }
}
// "{name} is switched off. 3 tasks moved to {taker}, 2 left unassigned." With no taker: "… 5 tasks left unassigned."
// For a person who was already off the first sentence is left out. A count of 0 is never said ("0 tasks moved to"):
// with nothing moved only the rest is said, and with nothing to say at all, "{name} has no open tasks left."
function handOverSaid(p, already, taker, r) {
  const moved = Number(r.moved) || 0, left = Number(r.unassigned) || 0, cleared = Number(r.helper_cleared) || 0;
  const said = already ? [] : [tr("{name} is switched off.", { name: p.name })];
  if (taker && moved) said.push(pl(moved, "moved") + " " + taker + (left ? ", " + pl(left, "left") : "") + ".");
  else if (left) said.push(pl(left, "tasksLeft") + ".");
  else if (already && cleared) said.push(tr("{name} is no longer a helper on {t}.", { name: p.name, t: pl(cleared, "onTasks") }));
  if (!said.length) said.push(tr("{name} has no open tasks left.", { name: p.name }));
  return said.join(" ");
}
// A passcode on screen: in a dialog of its own, built from the value and dropped with the dialog.
// own: the passcode is the reader's own, and issuing it ended their session. The page stays as it is while they read
// it and asks the server for nothing. The box has no ×; the scrim and Escape do nothing; focus starts on its one button
// and stays in the box. The button ("I have noted it. Back to sign-in") hands over to the home page's sign-in. The idle
// lock, a lock in another tab and the shared idle check (dropAll) still take the box away, and the code with it.
function showCode(title, code, own) {
  const note = own ? "This is your own passcode, and you are signed out now. Note it before you close this: you will need it to sign in again."
    : "Give it to them now. You can look it up again on their card.";
  const ok = el("button", { type: "button", class: "btn primary", id: "code-ok", onclick: () => { const h = $("#code-dialog"); if (h) h.remove(); }, text: tr(own ? "I have noted it. Back to sign-in" : "Close") });
  // whatever of the kit is open (Help, the menu, a question) goes: this box must be read and closed now. It goes before the
  // box is put in, so that the kit frees the page first and the page is shut again below, not freed under the box.
  if (own) kitMenuClose();
  const { host } = modal("code-dialog", title, [codeBox(code, "code-out"), el("p", { class: "small", id: "code-note", text: tr(note) })], [ok], "confirm", own);
  if (!own) return;
  host.dataset.own = "1";
  // everything else on the page is out of reach (as ui/dialog.js does): inert and hidden from screen readers; what was
  // already so is left as it was. #app is always taken, and given back only if no kit dialog is open and the page is not locked.
  const app = $("#app"), changed = [];
  for (const n of [...document.body.children]) {
    if (n === host || n === app || ["SCRIPT", "STYLE", "TEMPLATE"].includes(n.tagName) || n.inert) continue;
    changed.push([n, n.getAttribute("aria-hidden")]);
    n.inert = true; n.setAttribute("aria-hidden", "true");
  }
  app.inert = true; app.setAttribute("aria-hidden", "true");
  // Tab and Shift+Tab go round the box's own buttons; Escape is swallowed here, before the page's own Escape handlers
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return; }
    if (e.key !== "Tab") return;
    const f = [...host.querySelectorAll("button:not([disabled])")];
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  });
  const keepIn = (e) => { if (host.isConnected && !host.contains(e.target)) ok.focus(); };
  document.addEventListener("focusin", keepIn);
  ok.focus();
  ownTouched();
  const seen = new MutationObserver(() => {
    if (host.isConnected) return;
    seen.disconnect();
    document.removeEventListener("focusin", keepIn);
    for (const [n, was] of changed) { n.inert = false; if (was === null) n.removeAttribute("aria-hidden"); else n.setAttribute("aria-hidden", was); }
    if (!kitDlgOpen() && !S.locked) { app.inert = false; app.setAttribute("aria-hidden", "false"); }
    if (!S.locked) lockDown("passcode");
  });
  seen.observe(document.body, { childList: true });
}
// Whether one's own new passcode is on show (its session is over).
const ownCodeOpen = () => !!document.querySelector('#code-dialog[data-own="1"]');
// While it is: the shared "the server heard from this session" time is kept fresh, so no "still here" call goes out for a
// session that is over (its 401 would send the page to the sign-in and take the code away before it was noted).
function ownTouched() { if (ownCodeOpen() && typeof kitHubTouched === "function") kitHubTouched(); }
// True when the page was locked, or signed in afresh, since the token was read: an answer to a request sent before that
// belongs to a session that is over.
const gone = (tok) => S.locked || S.token !== tok;
async function showPasscode() {
  const P = S.panel;
  if (!P || !P.person) return;
  const box = $("#pass-shown"), btn = $("#pass-show");
  if (box.firstChild) { box.innerHTML = ""; btn.textContent = tr("Show passcode"); return; }
  btn.disabled = true;
  try {
    const tok = S.token;
    const r = await api("show_passcode", { person_id: P.person.person_id });
    if (gone(tok) || S.panel !== P || !$("#pass-shown")) return;
    $("#pass-shown").append(codeBox(r.passcode, "pass-out"));
    $("#pass-show").textContent = tr("Hide");
    loadDoc(true);
  } catch (e) { toast(e.message, true); }
  const b = $("#pass-show"); if (b) b.disabled = false;
}
// New passcode is off from the press until the whole flow has ended (the question, the call), for that person on the
// whole page: closing the card and opening it again does not free it. An answer that is lost (no connection, no answer
// in time) or cannot be read is said, never asked again by itself: the change may have gone through. For one's own
// passcode a server error (5xx, or anything but a 4xx refusal) is taken the same way: the old one may no longer work.
function passBusy(id, mark) {
  if (mark) S.passBusyFor[id] = mark;
  else if (S.passBusyFor[id]) delete S.passBusyFor[id];
  const P = S.panel, b = P && P.person && P.person.person_id === id ? $("#pass-new") : null;
  if (b) b.disabled = !!mark;
}
async function newPasscode() {
  const P = S.panel;
  if (!P || !P.person || S.passBusyFor[P.person.person_id]) return;
  const p = P.person, own = isMe(p), id = p.person_id, mark = {};
  passBusy(id, mark);
  // freed on every way out, unless the page let go of it meanwhile (a lock) and a new press holds it now
  const free = () => { if (S.passBusyFor[id] === mark) passBusy(id, null); };
  try {
    const yes = await kitConfirm({ title: tr("A new passcode for {name}?", { name: p.name }),
      body: tr(own ? "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box."
        : "The current passcode stops working at once and they are signed out everywhere."), ok: tr("Issue it"), lang: LANG });
    if (!yes || S.panel !== P) return;
    const tok = S.token;
    let r;
    try {
      r = await api("new_passcode", { person_id: id });
    } catch (e) {
      if (gone(tok)) return;                       // locked, or signed in afresh: nothing is said to the session that follows
      free();
      if (e.status === 0 || (own && !(e.status >= 400 && e.status < 500))) return passUnsure(p, own, e.message);
      toast(e.message, true);
      return;
    }
    if (gone(tok)) return;                         // locked while the answer was on its way: the passcode is not shown
    free();
    if (!r || !r.person || typeof r.passcode !== "string" || !r.passcode) return passUnsure(p, own);
    putPerson(r.person);
    const Q = S.panel;                             // the card open now, if it is theirs (it may have been closed and opened again)
    if (Q && Q.person && Q.person.person_id === id) { Q.person = r.person; renderPanel(); }
    renderAll();
    showCode(tr("New passcode for {name}", { name: p.name }), r.passcode, own);
    if (!own) loadDoc(true);                       // their own session ended with the old passcode: nothing more to ask
  } finally { free(); }
}
// The answer to a new passcode was lost or could not be read. One's own: a box that says so and stays until it is
// closed (the session may be over, so nothing is asked of the server). Someone else's: the error, and their card is read again.
function passUnsure(p, own, msg) {
  if (!own) {
    const may = tr("The change may have gone through. Look at their card before you issue another.");
    toast(msg ? msg + " " + may : may, true);      // a lost answer: the connection first, then what it means
    loadDoc(true);
    return;
  }
  const ok = el("button", { type: "button", class: "btn primary", id: "pass-unknown-ok", onclick: () => { const h = $("#pass-unknown"); if (h) h.remove(); }, text: tr("Close") });
  modal("pass-unknown", tr("New passcode for {name}", { name: p.name }),
    [el("p", { id: "pass-unknown-note", role: "alert", text: tr("The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps.") })], [ok], "confirm");
  kitDlgAfter(() => { if (ok.isConnected) ok.focus(); });   // under an open dialog of the kit it takes the focus when that closes
}

/* ------------------------------------------------------------------ rights
   Wide screens: the matrix, people across and rights down. Narrow ones: one person at a time, their rights as a list.
   A tap saves at once; a switch that is being saved cannot be tapped again. */
const NARROW_MQ = window.matchMedia("(max-width: 899px)");
NARROW_MQ.addEventListener("change", () => { if (!S.locked && route().name === "rights") renderAll(); });
async function setRight(p, key, on) {
  const id = p.person_id + "|" + key;
  if (S.busy[id]) return;
  const also = key === "can_view_performance" && !on ? NEEDS_PERF.filter((k) => p.rights[k]) : [];
  if (also.length) {
    // "Edit Performance" and "Managers' KPIs" need "See Performance" and go off with it (guarded rights): say so and ask first.
    const vars = { name: p.name, right: tr(RIGHT_LABEL.can_view_performance), also: tr(RIGHT_LABEL[also[0]]), also2: also[1] ? tr(RIGHT_LABEL[also[1]]) : "" };
    const two = also.length > 1;
    const yes = await kitConfirm({ title: tr(two ? 'Take "{right}" from {name}? "{also}" and "{also2}" go too.' : 'Take "{right}" from {name}? "{also}" goes too.', vars),
      body: tr(two ? '"{also}" and "{also2}" need "{right}".' : '"{also}" needs "{right}".', vars),
      changes: [{ label: vars.right, was: tr("On"), becomes: tr("Off") }].concat(also.map((k) => ({ label: tr(RIGHT_LABEL[k]), was: tr("On"), becomes: tr("Off") }))),
      ok: tr(two ? "Take all three away" : "Take both away"), danger: true, lang: LANG });
    if (!yes || S.locked || S.busy[id]) return;
  } else if (GUARDED.has(key)) {
    // A sensitive right is asked about first. Cancel changes nothing: the switch shows what the data says, as before.
    const vars = { name: p.name, right: tr(RIGHT_LABEL[key]) };
    const yes = await kitConfirm({ title: on ? tr('Give {name} the right "{right}"?', vars) : tr('Take the right "{right}" from {name}?', vars),
      body: tr(RIGHT_HINT[key]), changes: [{ label: vars.right, was: tr(on ? "Off" : "On"), becomes: tr(on ? "On" : "Off") }],
      ok: tr(on ? "Give the right" : "Take the right away"), danger: !on, lang: LANG });
    if (!yes || S.locked || S.busy[id]) return;
  }
  S.busy[id] = true;
  drawRights();
  try {
    putPerson(await api("set_right", { person_id: p.person_id, right: key, on }));
    toast(tr(on ? "{name}: {right} is on." : "{name}: {right} is off.", { name: p.name, right: tr(RIGHT_LABEL[key]) }));
  } catch (e) { toast(e.message, true); }
  delete S.busy[id];
  if (S.locked) return;
  drawRights();
  loadDoc(true);
}
function rightCell(p, key, wide) {
  const on = !!p.rights[key], lockedOn = key === "can_manage_access" && isMe(p) && on;
  // "Edit stock records" needs "Manage stock": the box is off-limits while that one is off
  const needsManage = key === "can_edit_stock" && !p.rights.can_manage_stock;
  const label = p.name + ": " + tr(RIGHT_LABEL[key]);
  const b = el("button", { type: "button", class: "cell" + (wide ? "" : " row"), "aria-pressed": on ? "true" : "false", "aria-label": label, "data-person": p.person_id, "data-right": key,
    title: lockedOn ? tr("You cannot remove your own access to this tool.") : needsManage ? tr('Needs "Manage stock".') : label,
    disabled: lockedOn || needsManage || S.busy[p.person_id + "|" + key] ? true : null, onclick: () => setRight(p, key, !on) },
    wide ? el("span", { class: "tick", "aria-hidden": "true", text: on ? "✓" : "" })
      : [el("span", { class: "row-l" }, el("span", { class: "row-name", text: tr(RIGHT_LABEL[key]) }), el("span", { class: "small row-what", text: needsManage ? tr('Needs "Manage stock".') : tr(GROUPS.flatMap(([, rs]) => rs).find((r) => r[0] === key)[2]) })),
         el("span", { class: "tag " + (on ? "act" : "line"), text: tr(on ? "On" : "Off") })]);
  return b;
}
function drawRights() {
  const host = $("#rights-host");
  if (!host || !S.doc) return;
  const keep = host.querySelector(".table-wrap") ? host.querySelector(".table-wrap").scrollLeft : 0;
  const focus = document.activeElement && document.activeElement.dataset ? [document.activeElement.dataset.person, document.activeElement.dataset.right] : null;
  host.innerHTML = "";
  const people = activePeople(), keys = rightKeys();
  if (!NARROW_MQ.matches) {
    const head = el("tr", {}, el("th", { scope: "col", class: "r-right", text: tr("Right") }), people.map((p) => el("th", { scope: "col", class: "r-person" }, el("span", { text: p.name }))));
    const rows = [];
    for (const [g, rs] of GROUPS) {
      const mine = rs.filter(([k]) => keys.includes(k));
      if (!mine.length) continue;
      rows.push(el("tr", { class: "r-group" }, el("th", { scope: "colgroup", colspan: String(people.length + 1), text: groupName(g) })));
      for (const [k, l, what] of mine) rows.push(el("tr", { "data-right": k }, el("th", { scope: "row", class: "r-right" }, el("span", { class: "r-name", text: tr(l) }), el("span", { class: "small r-what", text: tr(what) })),
        people.map((p) => el("td", {}, rightCell(p, k, true)))));
    }
    const wrap = el("div", { class: "table-wrap", id: "matrix-wrap", tabindex: "0", role: "region", "aria-label": tr("Rights") }, el("table", { class: "tbl matrix", id: "matrix" }, el("thead", {}, head), el("tbody", {}, rows)));
    host.append(wrap);
    wrap.scrollLeft = keep;
  } else {
    if (!people.some((p) => p.person_id === S.who)) S.who = (people[0] || {}).person_id || null;
    const p = people.find((x) => x.person_id === S.who);
    host.append(el("label", { class: "field who" }, el("span", { class: "lbl", text: tr("Person") }),
      el("select", { id: "who", onchange: (e) => { S.who = e.target.value; drawRights(); const w = $("#who"); if (w) w.focus(); } }, people.map((x) => el("option", { value: x.person_id, selected: x.person_id === S.who ? true : null, text: x.name + (x.role ? " · " + x.role : "") })))));
    if (p) for (const [g, rs] of GROUPS) {
      const mine = rs.filter(([k]) => keys.includes(k));
      if (!mine.length) continue;
      host.append(el("h2", { class: "sec-title", text: groupName(g) }), el("div", { class: "rows", "data-group": g }, mine.map(([k]) => rightCell(p, k, false))));
    }
  }
  if (focus && focus[0]) { const n = host.querySelector('[data-person="' + focus[0] + '"][data-right="' + focus[1] + '"]'); if (n && !n.disabled) n.focus({ preventScroll: true }); }
}
function historyLine(h) {
  const v = (x) => (blank(x) ? tr("empty") : x);
  let what;
  if (h.action === "right") what = tr(RIGHT_LABEL[h.field] || h.field) + ": " + tr(h.new_value === "true" ? "On" : "Off").toLowerCase();
  else if (h.action === "profile" && h.field === "sells") what = tr("Sells") + ": " + tr(h.new_value === "true" ? "On" : "Off").toLowerCase();
  else if (h.action === "profile") what = tr(h.field === "rep" ? "Sales rep name" : "Role") + ": " + v(h.old_value) + " → " + v(h.new_value);
  else if (h.action === "active") what = tr(h.new_value === "true" ? "switched on" : "switched off");
  else if (h.action === "add") what = tr("added");
  else if (h.action === "passcode") what = tr("new passcode");
  else if (h.action === "passcode_view") what = tr("passcode looked up");
  else what = h.action;
  return el("li", { class: "h-line", "data-action": h.action },
    el("span", { class: "h-when num", text: fmtDate(h.at) + ", " + fmtTime(h.at) }), el("span", { class: "h-who", text: h.actor }), el("span", { class: "h-person", text: h.person }), el("span", { class: "h-what", text: what }));
}
function renderRights(main) {
  const sec = el("section", { class: "screen wide", id: "screen-rights" }, screenHead(tr("Rights")));
  main.append(sec);
  if (pending(sec)) return;
  const hist = S.doc.history || [];
  put(sec, el("p", { class: "small", id: "rights-hint", text: tr("Tap a cell to switch a right on or off. It takes effect at once.") }),
    el("div", { id: "rights-host" }),
    el("h2", { class: "sec-title", text: tr("History") }),
    hist.length ? [el("p", { class: "small", text: tr("The latest {n} changes.", { n: hist.length }) }), el("ul", { class: "history", id: "history" }, hist.map(historyLine))]
      : el("p", { class: "small", id: "history-empty", text: tr("No changes yet.") }));
  drawRights();
}

/* ------------------------------------------------------------------ logins */
async function loadLogins(days) {
  S.logins = { days, data: S.logins && S.logins.data ? S.logins.data : null, err: null, busy: true };
  const st = S.logins;
  if (route().name === "logins") renderAll();
  try { const d = await api("logins", { days }); if (S.logins !== st) return; st.data = d; }
  catch (e) { if (S.logins !== st) return; st.err = e.message; }
  st.busy = false;
  if (!S.locked && route().name === "logins") renderAll();
}
function renderLogins(main) {
  const sec = el("section", { class: "screen wide", id: "screen-logins" }, screenHead(tr("Logins")));
  main.append(sec);
  if (pending(sec)) return;
  if (!me().logins) { location.hash = "#/people"; return; }
  if (!S.logins) { loadLogins(30); return; }
  const st = S.logins;
  sec.append(el("div", { class: "filters" }, el("label", { class: "filter" }, el("span", { class: "lbl", text: tr("Period") }),
    el("select", { id: "l-days", onchange: (e) => loadLogins(Number(e.target.value)) }, [7, 30, 90].map((n) => el("option", { value: String(n), selected: n === st.days ? true : null, text: tr("Last {n} days", { n }) }))))));
  if (st.err) { sec.append(el("p", { class: "notice", role: "alert", id: "logins-err" }, st.err + " ", el("button", { type: "button", class: "btn", onclick: () => loadLogins(st.days), text: tr("Try again") }))); return; }
  if (!st.data) { sec.append(el("p", { class: "small", role: "status", text: tr("Loading…") })); return; }
  const d = st.data, tools = d.tools || [];
  const people = (d.people || []).filter((p) => p.active || p.logins_n > 0);
  put(sec, el("h2", { class: "sec-title", text: tr("Sign-ins by person and tool") }),
    el("div", { class: "table-wrap" }, el("table", { class: "tbl usage", id: "usage" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("Person") }), el("th", { scope: "col", text: tr("Last sign-in") }), tools.map((t) => el("th", { scope: "col", class: "r", text: loginToolName(t) })), el("th", { scope: "col", class: "r", text: tr("Total") }))),
      el("tbody", {}, people.map((p) => el("tr", { "data-who": p.name }, el("th", { scope: "row", text: p.name }),
        el("td", { class: "num" }, p.last_at ? fmtDate(p.last_at) + (p.last_tool ? " · " + loginToolName(p.last_tool) : "") : tr("never")),
        tools.map((t) => { const c = (p.tools || {})[t] || {}; return el("td", { class: "r num" + (c.allowed ? "" : " no-right"), "data-tool": t, text: c.logins ? String(c.logins) : "—" }); }),
        el("td", { class: "r num b", text: String(p.logins_n || 0) })))))),
    el("p", { class: "small", text: tr("A dash means no sign-in; a grey cell means the person has no right to that tool.") + " " + (d.since ? tr("The log starts on {d}. Test logins are left out.", { d: fmtDate(d.since) }) : "") }),
    el("h2", { class: "sec-title", text: tr("Latest sign-ins") }),
    (d.recent || []).length ? el("div", { class: "table-wrap" }, el("table", { class: "tbl", id: "recent" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: tr("When") }), el("th", { scope: "col", text: tr("Person") }), el("th", { scope: "col", text: tr("Tool") }))),
      el("tbody", {}, d.recent.map((r) => el("tr", {}, el("td", { class: "num", text: fmtDate(r.at) + ", " + fmtTime(r.at) }), el("td", { text: r.who }), el("td", { text: loginToolName(r.tool) }))))))
      : el("p", { class: "small", id: "recent-empty", text: tr("No sign-ins in this period.") }));
}

/* ----------------------------------------------------------------- devices
   The browsers remembered from earlier sign-ins. A name is typed in the row itself (click, Enter or leaving the field
   saves, Escape cancels, an empty name goes back to what the browser says). Names and labels are written by people and
   browsers, so they only ever go onto the page as text. */
const deviceTitle = (d) => (blank(d.name) ? d.label : d.name) || tr("this device");
async function loadDevices(quiet) {
  const old = S.devices;
  const st = S.devices = { rows: old && old.rows ? old.rows : null, err: null, editing: quiet && old ? old.editing : null };
  if (!quiet && route().name === "devices") renderAll();
  try { const r = await api("devices"); if (S.devices !== st) return; st.rows = Array.isArray(r) ? r : []; }
  catch (e) { if (S.devices !== st) return; st.err = e.message; }
  // while a name is being typed in another row the screen is left alone, so nothing typed is lost
  if (!S.locked && route().name === "devices" && st.editing === null) renderAll();
}
// A rename shows at once; if the service refuses, the old name comes back with the message.
async function renameDevice(d, name) {
  const st = S.devices, old = d.name;
  d.name = name.replace(/\s+/g, " ").trim().slice(0, 40).trim() || null;
  try {
    await api("device_rename", { id: d.id, name });
    toast(tr("Device renamed."));
  } catch (e) { d.name = old; toast(e.message, true); }
  if (S.locked || S.devices !== st) return;
  if (st.editing === null) { renderAll(); loadDevices(true); }
}
async function forgetDevice(d) {
  const t = deviceTitle(d);
  // the number is the one the pause notices use ("… remembered device (#12) …")
  const yes = await kitConfirm({ title: tr("Forget {name}?", { name: t + " (#" + d.id + ")" }), body: tr("Its next sign-in will count as a new device."), ok: tr("Forget"), danger: true, lang: LANG });
  if (!yes || S.locked) return;
  const st = S.devices;
  try {
    await api("device_forget", { id: d.id });
    toast(tr("{name} is forgotten.", { name: t }));
    if (S.devices === st && st.rows) st.rows = st.rows.filter((x) => x !== d);
  } catch (e) { toast(e.message, true); }
  if (S.locked || S.devices !== st) return;
  if (st.editing === null) { renderAll(); loadDevices(true); }
}
function nameCell(d) {
  const st = S.devices;
  if (st.editing === d.id) {
    let done = false;
    const finish = (save) => {
      if (done) return; done = true;
      const v = input.value;
      st.editing = null; st.edit = null;
      if (save && v.trim() !== (d.name || "")) { renameDevice(d, v); renderAll(); } else renderAll();
    };
    const input = el("input", { type: "text", class: "dev-input", maxlength: "40", value: d.name || "", autocomplete: "off", "aria-label": tr("Name this device"),
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); } },
      // the unsaved question taking the focus is not leaving the field: its answer decides
      onblur: () => { if (!document.querySelector(".kit-dlg-wrap")) finish(true); } });
    st.edit = { dirty: () => input.isConnected && input.value.trim() !== (d.name || ""), drop: () => finish(false) };
    setTimeout(() => { if (input.isConnected) { input.focus(); input.select(); } }, 0);
    return input;
  }
  const start = () => { st.editing = d.id; renderAll(); };
  return el("span", { class: "dev-namebox" },
    el("button", { type: "button", class: "btn subtle dev-name", onclick: start, text: blank(d.name) ? tr("Not named") : d.name }),
    el("button", { type: "button", class: "btn subtle dev-edit", onclick: start, "aria-label": tr("Edit") + ": " + deviceTitle(d), text: tr("Edit") }));
}
const when = (iso) => (blank(iso) ? "—" : fmtDate(iso) + ", " + fmtTime(iso));
function renderDevices(main) {
  const sec = el("section", { class: "screen wide", id: "screen-devices" }, screenHead(tr("Devices")));
  main.append(sec);
  if (pending(sec)) return;
  if (!S.devices) { loadDevices(); return; }
  const st = S.devices;
  if (st.err) { sec.append(el("p", { class: "notice", role: "alert", id: "devices-err" }, st.err + " ", el("button", { type: "button", class: "btn", onclick: () => loadDevices(), text: tr("Try again") }))); return; }
  if (!st.rows) { sec.append(el("p", { class: "small", role: "status", text: tr("Loading…") })); return; }
  sec.append(el("p", { class: "small", text: tr("The browsers that signed in here are remembered for 90 days. Give one a name you will recognise.") }));
  if (!st.rows.length) { sec.append(el("p", { class: "notice", id: "devices-empty", text: tr("No remembered devices yet. A device appears here after its next sign-in.") })); return; }
  const dash = (v) => (blank(v) ? "—" : v);
  sec.append(el("div", { class: "table-wrap" }, el("table", { class: "tbl", id: "devices" },
    el("thead", {}, el("tr", {}, ["Name", "What the browser says", "First signed in by", "People", "First seen", "Last used"].map((h) => el("th", { scope: "col", text: tr(h) })), el("th", { scope: "col", "aria-label": tr("Forget") }))),
    el("tbody", {}, st.rows.map((d) => el("tr", { "data-id": String(d.id) },
      el("td", {}, el("span", { class: "dev-first" }, el("span", { class: "dev-num", title: tr("The number the notices use"), text: "#" + d.id }), nameCell(d))),
      el("td", { text: dash(d.label) }),
      el("td", { text: dash(d.created_by) }),
      el("td", { text: (d.people || []).length ? d.people.join(", ") : "—" }),
      el("td", { class: "num", text: when(d.first_seen_at) }),
      el("td", { class: "num", text: when(d.last_used_at) }),
      el("td", {}, el("button", { type: "button", class: "btn dev-forget", "aria-label": tr("Forget") + ": " + deviceTitle(d), onclick: () => forgetDevice(d), text: tr("Forget") }))))))));
}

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

/* ------------------------------------------------------------------ routes
   #/people (default)  #/rights  #/devices  #/notices  #/logins */
const ROUTES = { people: renderPeople, rights: renderRights, devices: renderDevices, notices: renderNotices, logins: renderLogins };
function route() {
  const m = /^#\/([a-z]+)/.exec(location.hash || "");
  return { name: m && ROUTES[m[1]] ? m[1] : "people" };
}
// Devices and Notices are read again every time their tab is entered; an answer to an earlier visit is ignored.
window.addEventListener("hashchange", () => {
  if (S.locked) return;
  const n = route().name;
  if (n === "devices") S.devices = null;
  if (n === "notices") S.notices = null;
  renderAll();
});

/* ------------------------------------------------------------------ header */
// The kit's top bar and menu (ui/shell.js kitHeader); the tabs sit under it, and the menu repeats them as this tool's
// sections. What stays pinned is the kit's rule (.kit-top in ui/kit.css, kitPin in ui/shell.js).
function renderHeader() {
  const r = route().name;
  const tabs = [["people", "People", true], ["rights", "Rights", true], ["devices", "Devices", true], ["notices", "Notices", true], ["logins", "Logins", me().logins]]
    .filter((t) => t[2]).map(([name, label]) => ({ name, href: "#/" + name, label: tr(label), current: r === name }));
  const nav = el("nav", { class: "kit-tabs", "aria-label": toolName(true) },
    tabs.map((t) => el("a", { class: "kit-tab", href: t.href, id: "tab-" + t.name, "aria-current": t.current ? "page" : null, onclick: (e) => linkGo(e), text: t.label })));
  return el("div", { class: "top kit-top" },
    kitHeader({ tool: TOOL_ID, lang: LANG, person: S.token ? S.name : null, sections: tabs.map(({ href, label, current }) => ({ href, label, current })),
      onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: () => { dropTyping(); return true; } }),
    nav);
}

/* -------------------------------------------------------------------- gate */
function renderGate(why) {
  if (!S.locked) return;
  if (kitHubGate(TOOL_ID, why)) return;                // signing in is the home page's job (ui/hub.js)
}
// Drop the token and hand over to the home page's sign-in. Nobody's details, and no passcode, stay in memory or on screen.
function lockDown(why) {
  dropAll();
  renderGate(why);
}
// The page lets go of everything: the token, the data, every open box (a passcode on show with it). lockDown hands over
// after it; the single sign-in calls it on its own (leaving) before it sends the page to the home page itself.
function dropAll() {
  S.token = null;
  sstore(SESSION_KEY, null);
  sstore(ACTIVE_KEY, null);
  S.locked = true;
  loadSeq++;
  S.doc = null; S.err = null; S.panel = null; S.logins = null; S.devices = null; S.notices = null; S.who = null; S.busy = {}; S.passBusyFor = {};
  kitMenuClose();
  document.querySelectorAll(".modal-wrap, .panel-wrap").forEach((n) => n.remove());
  $("#app").innerHTML = "";
}
// The person pressed Lock: the hand-over to the home page carries no place (the idle lock and a 401 keep it).
function lockNow() { kitHubNoPlace(); lockDown(); toast(tr("Locked.")); }

/* --------------------------------------------------------------- idle lock
   Touch devices only: an iPad left on the counter for 15 minutes asks for the
   passcode again. */
let lastActive = Date.now(), lastSaved = 0;
function markActive() {
  lastActive = Date.now();
  ownTouched();
  if (!S.locked && lastActive - lastSaved > 20000) { lastSaved = lastActive; sstore(ACTIVE_KEY, lastActive); }
}
function activeNow() { lastActive = lastSaved = Date.now(); sstore(ACTIVE_KEY, lastActive); }
["pointerdown", "keydown", "touchstart", "wheel", "input", "scroll"].forEach((ev) =>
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
  const y = window.scrollY, mx = $("#matrix-wrap") ? $("#matrix-wrap").scrollLeft : 0;
  app.innerHTML = "";
  if (!kitDlgOpen() && !ownCodeOpen()) { app.setAttribute("aria-hidden", "false"); app.inert = false; }   // an open kit dialog, or one's own new passcode, keeps the page inert
  const main = el("main", { id: "main" });
  app.append(renderHeader(), main);
  ROUTES[r.name](main);
  const sec = main.querySelector(".screen"), mark = sec && typeof seasonMarkEl === "function" ? seasonMarkEl("flake") : null;
  if (mark) { sec.classList.add("in-season"); sec.prepend(mark); }
  window.scrollTo(0, y);
  if (mx && $("#matrix-wrap")) $("#matrix-wrap").scrollLeft = mx;
}
function restoreSession() {
  // leaving: another tab locked or signed in afresh, or the shared idle check ended the session: nothing stays behind
  kitHubAdopt(TOOL_ID, SESSION_KEY, { idleKey: ACTIVE_KEY, active: activeNow, leaving: () => { if (!S.locked) dropAll(); } });          // the home page's sign-in, taken as this tool's own (ui/hub.js)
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
  document.documentElement.lang = LANG;
  kitUnsaved(typingDirty);
  kitUnsavedBack({ lang: () => LANG, onLeave: dropTyping });
  if (restoreSession()) {
    S.locked = false; activeNow();
    await loadDoc();                               // a session that is no longer good locks the page from inside api()
    if (!S.locked && S.doc && S.doc.me) S.name = S.doc.me.name;
  }
  if (S.locked) $("#app").innerHTML = "";
  renderAll();
  renderGate();
})();
