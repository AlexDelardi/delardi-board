/* Delardi Access — words.js
   The rights with their words, the two languages, the tools' names in a login row, dates and times. */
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
    ["can_reserve_pieces", "Reserve and lend pieces", "Mark a piece Reserved or Marketing in the Catalogue, and put it back in stock."],
    ["can_ask_assistant", "Ask the assistant", "Ask Claude about pieces in the Catalogue. Questions are kept 90 days."]]],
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
    ["can_use_floor_tasks", "Shop floor tasks", "View and work on Shop floor tasks."],
    ["can_use_backoffice_tasks", "Backoffice tasks", "View and work on Backoffice tasks."],
    ["can_manage_tasks", "Assign and archive", "Give a task to someone else, archive tasks."],
    ["can_view_sensitive", "See sensitive tasks", "Backoffice tasks marked sensitive."]]],
  ["labels", [
    ["can_print_tags", "Print tags", "Open Labels and print tags for pieces in store."]]],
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
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "Something went wrong on the server.": "Ошибка на сервере.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.", "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "Request failed ({n})": "Запрос не выполнен ({n})", "Try again": "Повторить", "Loading…": "Загружаем…",
  "Cancel": "Отмена", "Close": "Закрыть", "Save": "Сохранить", "Saving…": "Сохраняем…", "Saved.": "Сохранено.", "Copy": "Копировать", "Copied.": "Скопировано.",
  "As of {t}": "На {t}", "Refresh": "Обновить", "Refreshing…": "Обновляем…", "What stands below is from {t}.": "Ниже данные на {t}.",
  "Loading… What stands below is still the choice before.": "Загружаем… Ниже пока то, что было выбрано раньше.",
  // people
  "+ Add a person": "+ Добавить сотрудника", "Switched off": "Отключены", "Active": "Активен", "Test login": "Тестовый вход",
  "No role": "Роль не указана", "Last sign-in {d}": "Последний вход {d}", "No sign-in on record": "Входов не записано",
  "Passcode can be looked up": "Код можно посмотреть", "Passcode set earlier": "Код задан ранее", "No passcode": "Нет кода",
  "Name": "Имя", "Role": "Роль", "Sales rep name": "Имя продавца", "Sales rep name in the CRM": "Имя продавца в CRM",
  "The name this person has as a sales rep and client owner in the CRM. Leave empty if they are not a rep.": "Имя, под которым сотрудник значится продавцом и ответственным за клиентов в CRM. Оставьте пустым, если он не продавец.",
  // Sells (wave 5 slice 5.3b): the one list of sellers
  "Sells": "Продаёт", "They are on the lists where a seller is chosen: the till, client owners, targets.": "Сотрудник есть в списках, где выбирают продавца: касса, ответственные за клиентов, планы.",
  "Someone else already has that sales rep name.": "Такое имя продавца уже есть у кого-то другого.",
  "That sales rep name is the store's. A seller needs a name of their own.": "Это имя магазина. Продавцу нужно своё имя.",
  "Add a person": "Добавить сотрудника", "Add": "Добавить", "Adding…": "Добавляем…", "A passcode is generated for them. They start without any right: give them their rights one by one in Rights.": "Код доступа будет создан автоматически. Сначала прав нет никаких: выдайте их по одному в разделе «Права».",
  "The name cannot be changed later: it goes on this person's tickets, tasks and notes.": "Имя нельзя будет изменить: оно остаётся на чеках, задачах и заметках этого сотрудника.",
  "Give the person a name.": "Укажите имя.", "There is already a person with that name.": "Сотрудник с таким именем уже есть.",
  "A name cannot be changed: it is on this person's tickets, tasks and notes. Switch the person off and add a new one.": "Имя изменить нельзя: оно стоит на чеках, задачах и заметках этого сотрудника. Отключите его и добавьте нового.",
  "That person was not found.": "Сотрудник не найден.",
  "Somebody else has changed this person. Look at it again.": "Карточку этого сотрудника уже изменил кто-то другой. Проверьте её ещё раз.",
  "Rights are given one by one. Add the person without them.": "Права выдаются по одному. Добавьте сотрудника без них.",
  "That name is too long.": "Слишком длинное имя.", "That role is too long.": "Слишком длинная роль.", "That sales rep name is too long.": "Слишком длинное имя продавца.",
  "Use Switch off.": "Для этого есть кнопка «Отключить».",
  "Switch off": "Отключить", "Switch on": "Включить", "Switch {name} off?": "Отключить: {name}?", "Switch {name} on?": "Включить: {name}?",
  "They are signed out at once and cannot sign in. Their rights are kept, and their name stays on tickets, tasks and notes.": "Сотрудник сразу выйдет из системы и не сможет войти. Права сохраняются, имя остаётся на чеках, задачах и заметках.",
  "They can sign in again with their passcode and the rights they had.": "Сотрудник снова сможет входить со своим кодом и прежними правами.",
  "{name} is switched off.": "{name}: отключён.", "{name} is switched on.": "{name}: включён.", "You cannot switch yourself off.": "Себя отключить нельзя.",
  // open tasks on switch-off
  "Who takes their open tasks?": "Кому передать открытые задачи?", "Leave unassigned": "Оставить без ответственного",
  "Open tasks ({n})": "Открытые задачи ({n})", "unassigned": "без ответственного", "Helper on {t}": "Помощник в {t}", "removed": "снят",
  "{taker} cannot see {n} of them; those are left unassigned.": "{taker} не видит {n} из них: такие останутся без ответственного.",
  "Hand over open tasks": "Передать открытые задачи", "Hand over {name}'s open tasks?": "Передать открытые задачи: {name}?", "Hand over": "Передать",
  "They are switched off, and these tasks are still in their name.": "Сотрудник отключён, а эти задачи всё ещё числятся за ним.",
  "{name} is no longer a helper on {t}.": "{name} больше не помощник в {t}.", "{name} has no open tasks left.": "{name}: открытых задач не осталось.",
  "A person cannot take their own tasks. Choose someone else.": "Сотрудник не может принять собственные задачи. Выберите другого.",
  "The person to take the tasks was not found.": "Сотрудник, которому передаются задачи, не найден.",
  "That person is switched off and cannot take tasks. Choose someone else.": "Этот сотрудник отключён и не может принять задачи. Выберите другого.",
  "That person does not use the task tracker. Choose someone else.": "Этот сотрудник не работает с задачами. Выберите другого.",
  "This is you": "Это вы", "{n} of {m} rights": "Прав: {n} из {m}", "See rights": "Права",
  // passcodes
  "This passcode was set before this tool and cannot be shown. A new one can be issued.": "Этот код задан до появления инструмента, показать его нельзя. Можно выдать новый.",
  "Show passcode": "Показать код", "New passcode": "Новый код", "Hide": "Скрыть",
  "A new passcode for {name}?": "Новый код для: {name}?", "The current passcode stops working at once and they are signed out everywhere.": "Текущий код сразу перестанет работать, сотрудник выйдет из системы везде.",
  "Issue it": "Выдать",
  "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box.": "Ваш текущий код сразу перестанет работать, и вы выйдете из системы везде. Запишите новый код, прежде чем закрыть следующее окно.",
  "I have noted it. Back to sign-in": "Код записан. Вернуться ко входу", "I have noted it": "Код записан",
  "The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps.": "Код мог уже смениться. Ваш прежний код может больше не работать. Если не получается войти, воспользуйтесь шагами восстановления администратора.",
  "The change may have gone through. Look at their card before you issue another.": "Код мог уже смениться. Проверьте карточку, прежде чем выдавать новый код.", "Passcode for {name}": "Код доступа: {name}", "New passcode for {name}": "Новый код доступа: {name}",
  "Give it to them now. You can look it up again on their card.": "Передайте его сейчас. Позже код можно посмотреть в карточке сотрудника.",
  "This is your own passcode, and you are signed out now. Note it before you close this: you will need it to sign in again.": "Это ваш собственный код доступа, и вы уже вышли из системы. Запишите его до закрытия окна: он понадобится для входа.",
  "{name} is added.": "{name}: добавлен.",
  "Passcodes cannot be issued or shown yet: the passcode key is not set up.": "Коды пока нельзя выдавать и показывать: ключ для кодов не настроен.",
  "This passcode was set earlier and cannot be shown. Issue a new one.": "Этот код задан ранее, показать его нельзя. Выдайте новый.",
  "This passcode can no longer be shown. Issue a new one.": "Этот код больше нельзя показать. Выдайте новый.",
  "This person has no passcode. Issue one before switching them on.": "У этого сотрудника нет кода. Выдайте код, прежде чем включать его.",
  "Issue a passcode first.": "Сначала выдайте код.",
  "An administrator's passcode cannot be shown. Issue a new one.": "Код администратора показать нельзя. Выдайте новый.",
  "That passcode is already in use. Generate another.": "Такой код уже используется. Создайте другой.",
  "This is the last administrator. Give the right to someone else first.": "Это последний администратор. Сначала передайте право другому.",
  // rights
  "Person": "Сотрудник", "Right": "Право", "Tool": "Инструмент", "On": "Вкл", "Off": "Выкл",
  "{name}: {right} is on.": "{name}: «{right}» включено.", "{name}: {right} is off.": "{name}: «{right}» выключено.",
  "You cannot remove your own access to this tool. Ask for it to be done for you.": "Нельзя убрать собственный доступ к этому инструменту. Попросите сделать это за вас.",
  "You cannot remove your own access to this tool.": "Собственный доступ к этому инструменту убрать нельзя.",
  "That is not a right this tool manages.": "Этим правом инструмент не управляет.",
  "That right is not in use.": "Это право не используется.",
  "That is not a valid device marker.": "Метка этого устройства неверна.", "A device name can have at most 200 characters.": "Имя устройства: не больше 200 знаков.",
  "History": "История", "No changes yet.": "Изменений пока нет.", "The latest {n} changes.": "Последние изменения: {n}.",
  "added": "добавлен", "switched on": "включён", "switched off": "отключён", "new passcode": "новый код", "passcode looked up": "просмотр кода", "empty": "пусто",
  // rights and tools
  "Clients": "Клиенты", "Catalogue": "Каталог", "Sales": "Продажи", "Stock": "Склад", "Performance": "Показатели", "Tasks": "Задачи", "Old Weekly Board": "Старая доска", "Other": "Другое",
  "See clients": "Видеть клиентов", "Edit clients": "Изменять клиентов", "See every rep's cockpit": "Видеть кабинеты всех продавцов", "Export to Excel": "Выгрузка в Excel", "Colibri import": "Импорт из Colibri",
  "See the Catalogue": "Видеть каталог", "Manage the Catalogue": "Управлять каталогом", "Reserve and lend pieces": "Резервировать и выдавать изделия", "Ask the assistant": "Спросить ассистента", "See tickets": "Видеть чеки", "Sell": "Продавать", "Void a sale": "Отменять продажу",
  "Edit Performance": "Редактировать показатели", "Manage the till": "Управлять кассой", "See stock": "Видеть склад", "Manage stock": "Управлять складом", "Edit stock records": "Редактировать записи склада", 'Needs "Manage stock".': "Нужно право «Управлять складом».",
  '"Edit stock records" needs "Manage stock".': "Для права «Редактировать записи склада» нужно право «Управлять складом».", "See cost and margin": "Видеть себестоимость и маржу",
  "See Performance": "Видеть показатели", "Shop floor tasks": "Задачи бутика", "Backoffice tasks": "Задачи бэк-офиса", "Assign and archive": "Назначать и архивировать",
  "See sensitive tasks": "Видеть конфиденциальные задачи", "Suggestions inbox": "Входящие предложения", "Print tags": "Печать бирок", "Manage access": "Управлять доступом", "See the login log": "Видеть журнал входов",
  "Open the CRM: client list, client cards, phone numbers.": "CRM: список клиентов, карточки, телефоны.",
  "Add and change clients, notes, contact log, owners.": "Добавлять и изменять клиентов, заметки, контакты, ответственных.",
  "Choose whose cockpit to look at. Without it a person sees only their own.": "Выбирать, чей кабинет смотреть. Без этого права виден только свой.",
  "Download the client list and birthday lists.": "Скачивать список клиентов и списки дней рождения.",
  "Load the Colibri client and purchase files.": "Загружать файлы клиентов и покупок из Colibri.",
  "Browse pieces and prices, build a selection.": "Смотреть изделия и цены, собирать подборку.",
  "Completeness sort, to-be-confirmed filter, error reports.": "Сортировка по полноте, фильтр «уточняется», сообщения об ошибках.",
  "Mark a piece Reserved or Marketing in the Catalogue, and put it back in stock.": "Ставить изделию в каталоге «В резерве» или «Маркетинг» и возвращать в наличие.",
  "Ask Claude about pieces in the Catalogue. Questions are kept 90 days.": "Задавать вопросы Claude об изделиях в Каталоге. Вопросы хранятся 90 дней.",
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
  "View and work on Shop floor tasks.": "Видеть и вести задачи бутика.",
  "View and work on Backoffice tasks.": "Видеть и вести задачи бэк-офиса.",
  "Give a task to someone else, archive tasks.": "Передавать задачу другому, убирать в архив.",
  "Backoffice tasks marked sensitive.": "Задачи бэк-офиса с отметкой «Конфиденциально».",
  "Open Labels and print tags for pieces in store.": "Открывать «Бирки» и печатать бирки для изделий в магазине.",
  "This tool: people, rights and passcodes.": "Этот инструмент: люди, права и коды.",
  "Who signed in to what, in this tool.": "Кто и куда входил, в этом инструменте.",
  // guarded rights
  'Give {name} the right "{right}"?': "Дать право «{right}»: {name}?", 'Take the right "{right}" from {name}?': "Забрать право «{right}»: {name}?",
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
  "Notices": "Уведомления", "All kinds": "Все виды", "Kind": "Вид", "Unread: {n}": "Непрочитанных: {n}", "Unread, all kinds: {n}": "Непрочитанных, все виды: {n}", "No notices of this kind.": "Уведомлений этого вида нет.", "Unread": "Не прочитано", "Mark these as read": "Отметить эти как прочитанные", "Show older": "Показать более старые",
  "Showing the latest {n}.": "Показаны последние: {n}.", "Showing the latest {n}. Older notices are not shown.": "Показаны последние: {n}. Более старые уведомления не показаны.", "No notices.": "Уведомлений нет.",
  "Sign-in paused (one address)": "Вход приостановлен (один адрес)", "Sign-in paused (unknown senders)": "Вход приостановлен (неизвестные отправители)", "Sign-in paused (one device)": "Вход приостановлен (одно устройство)",
  "Sign-in paused (one person's new devices)": "Вход приостановлен (новые устройства одного сотрудника)",
  "New device": "Новое устройство", "Device forgotten": "Устройство забыто", "Administrator recovery": "Восстановление администратора", "Pause cleared": "Пауза снята",
  "CRM export": "Выгрузка CRM",
  "Discount above 10%": "Скидка больше 10%",
  "Address {ip}": "Адрес {ip}",
  // logins
  "Last {n} days": "Последние {n} дней", "Period": "Период", "Sign-ins by person and tool": "Входы по людям и инструментам", "Last sign-in": "Последний вход", "Total": "Всего",
  "Latest sign-ins": "Последние входы", "When": "Когда", "No sign-ins in this period.": "За этот период входов нет.",
  "The log starts on {d}. Test logins are left out.": "Журнал ведётся с {d}. Тестовые входы не учитываются.",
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
  renderPanel();
  if (S.locked) renderGate();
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
// "14:05" in Tashkent time, so it agrees with fmtDate around midnight
function fmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
const when = (iso) => (blank(iso) ? "—" : fmtDate(iso) + ", " + fmtTime(iso));
