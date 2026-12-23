
/* ===========================================================================
   Configuration
   There is deliberately NO database key in this file. Every read and every
   write goes through the crm-api edge function, which needs a session token
   from the home page's sign-in — and only for someone who
   has been given CRM access, which is a separate right from the Weekly Board.
   Changing a record is a further right again. Until there is a session
   the page holds nothing but invented placeholder content.

   Phone numbers reach the page since v11 (22 Sept 2026) and are hidden with
   the amounts by the eye button. Sales people appear by name since v12
   (12 Oct 2026); a seller who has left is marked "(left)", and a seller the
   refresh has just met is "Sales rep N" until someone gives the name.
   ========================================================================= */
const API = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-api";
const SESSION_KEY = "crm_session";
const LANG_KEY = "delardi_lang";          // shared with the landing page
const PAGE = 50;

/* ---------------------------------------------------------------- language
   English is written in the code; Russian comes from this table, keyed by the
   English. Anything missing from the table simply shows in English. */
const RU = {
  // header, landing
  "CRM": "CRM", "Client records": "Клиентская база",
  "Language": "Язык",
  "Lock": "Заблокировать",
  "Locked.": "Заблокировано.",
  "can edit": "может редактировать",
  "view only": "только просмотр",
  // server messages
  "This account does not have access to the CRM.": "У этой учётной записи нет доступа к клиентской базе.",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "Your account can view client records but not change them.": "Ваша учётная запись может просматривать данные клиентов, но не изменять их.",
  "No record with that reference.": "Записи с таким номером нет.",
  "That is not a valid client reference.": "Это не номер клиента.",
  "This record was merged into another one and cannot be changed.": "Эта запись объединена с другой, изменить её нельзя.",
  "This record is deleted. Restore it before changing it.": "Запись удалена. Сначала восстановите её.",
  "Say how the value was confirmed.": "Укажите, как подтверждено значение.",
  "Choose where the value comes from.": "Выберите, откуда взять значение.",
  "Phone numbers cannot be typed in here.": "Номер телефона здесь вводить нельзя.",
  "There is no value to confirm.": "Нечего подтверждать.",
  "A name must be 2 to 120 characters.": "Имя должно быть от 2 до 120 символов.",
  "Gender must be F or M.": "Пол: Ж или М.",
  "A date of birth must be a real date, written YYYY-MM-DD.": "Дата рождения должна быть настоящей датой.",
  "That date of birth is outside the plausible range.": "Такая дата рождения невозможна.",
  "There is no number on file from that source.": "В этом источнике нет номера.",
  "Nothing on this record is held by one source only.": "В этой записи нет полей только из одного источника.",
  "The record is already in that state.": "Запись уже в этом состоянии.",
  "Give a short reason.": "Коротко укажите причину.",
  "Keep the reason under 300 characters.": "Причина — не длиннее 300 символов.",
  "Settle every field where the sources differ before marking the record checked.": "Сначала решите все поля, где источники расходятся.",
  "Choose a current sales rep or the shared list.": "Выберите действующего продавца или общий список.",
  "That is already the owner.": "Это уже ответственный.",
  "Keep the contact note under 300 characters.": "Заметка о контакте — не длиннее 300 символов.",
  "Keep \"referred by\" under 120 characters.": "Поле «По рекомендации» — не длиннее 120 символов.",
  "Nothing has changed.": "Ничего не изменилось.",
  "Write the note first.": "Сначала напишите заметку.",
  "Keep a note under 1,000 characters.": "Заметка — не длиннее 1000 символов.",
  "Choose two different records.": "Выберите две разные записи.",
  "This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.":
    "У клиента есть покупки, поэтому запись нельзя удалить. Объедините её с верной записью или отложите.",
  "This client has purchases, so the record cannot be deleted. Merge it into the right record.":
    "У клиента есть покупки, поэтому запись нельзя удалить. Объедините её с верной записью.",
  "Request failed ({n})": "Ошибка запроса ({n})",
  // tiles, progress
  "Needs a decision": "Нужно решение",
  "Needs confirming": "Нужно подтвердить",
  "Set aside": "Отложено",
  "Clean": "Совпадает",
  "Checked": "Проверено",
  "Deleted": "Удалено",
  "Merged": "Объединено",
  "Retail clients": "Розничные клиенты",
  "Owner has left": "Ответственный ушёл",
  "Shared (store)": "Общий список (бутик)",
  "{spend} · lapsed and dormant": "{spend} · ушедшие и спящие",
  "{spend} of retail spend": "{spend} розничных продаж",
  "Retail clients on the shared win-back list, worked by the whole team": "Розничные клиенты в общем списке на возврат — с ними работает вся команда",
  "Retail clients whose owner is no longer an assignable sales rep": "Розничные клиенты, чей ответственный больше не работает",
  "Click to filter the list": "Нажмите, чтобы отфильтровать список",
  "Click to clear this filter": "Нажмите, чтобы снять фильтр",
  // toolbar
  "Search": "Поиск",
  "Filters": "Фильтры",
  "Filters ({n})": "Фильтры ({n})",
  "Status": "Статус",
  "Any status": "Любой статус",
  "Owner": "Ответственный",
  "All owners": "Все ответственные",
  "Current sales reps": "Действующие продавцы",
  "{label} (left)": "{label} (ушёл)",
  "Records": "Записи",
  "All records": "Все записи",
  "All clients": "Все клиенты",
  "Prospects": "Потенциальные клиенты",
  "Related parties": "Связанные лица", "Record": "Запись", "Details": "Данные клиента", "Edit": "Изменить", "Merge": "Объединение",
  "Enter a value.": "Введите значение.", "Which number is the main one?": "Какой номер основной?",
  "A Telegram lead. If it is someone already in the file, merge it with their record; if it is not a client, delete it.": "Лид из Telegram. Если этот человек уже есть в базе — объедините записи; если это не клиент — удалите запись.", "kept out of the retail figures": "не входят в розничные показатели",
  "ABC": "ABC",
  "Any class": "Любой класс",
  "Lifecycle": "Жизненный цикл",
  "Any": "Любой",
  "Sort": "Сортировка",
  "Highest spend": "Больше всего покупок",
  "Lowest spend": "Меньше всего покупок",
  "Most recent purchase": "Последняя покупка — недавно",
  "Longest since purchase": "Последняя покупка — давно",
  "Reference": "Номер",
  "Recently changed": "Недавно изменённые",
  "Reset": "Сбросить",
  // list
  "Client": "Клиент",
  "Segment": "Сегмент",
  "Last purchase": "Последняя покупка",
  "Lifetime spend": "Сумма покупок",
  "Client records": "Записи клиентов",
  "Loading…": "Загрузка…",
  "Showing": "Показано",
  "of": "из",
  "No records match these filters.": "Нет записей по этим фильтрам.",
  "Clear filters": "Сбросить фильтры",
  "Clear all": "Сбросить всё",
  "Filters in force": "Включённые фильтры",
  "Try again": "Повторить",
  "← Previous": "← Назад",
  "Next →": "Далее →",
  "Page {n} of {m}": "Страница {n} из {m}",
  "Related": "Связанное лицо",
  "Prospect": "Потенциальный",
  "Do not contact": "Не беспокоить",
  "has left": "ушёл",
  "Class {c}": "Класс {c}",
  "Last {d}": "Последняя {d}",
  "Open {id}": "Открыть {id}",
  "Unnamed record": "Без имени",
  "{n} to confirm": "{n} подтвердить",
  "into {id}": "в {id}",
  "owner: {o}": "ответственный: {o}",
  "class {c}": "класс {c}",
  // card
  "Close": "Закрыть",
  "Could not open this record": "Не удалось открыть запись",
  "Loading the record…": "Загружаем запись…",
  "Related party": "Связанное лицо",
  "Review": "Проверка",
  "Set aside…": "Отложить…",
  "Delete…": "Удалить…",
  "Reopen": "Вернуть в работу",
  "Restore": "Восстановить",
  "Set aside by {by}, {d}": "Отложено: {by}, {d}",
  "Deleted by {by}, {d}": "Удалено: {by}, {d}",
  "Reason": "Причина",
  "Why is it set aside? E.g. client not reachable": "Почему откладываем? Например: не дозвонились",
  "Why delete it? E.g. test entry, not a client": "Почему удаляем? Например: тестовая запись",
  "Deleted records drop out of every list and figure. They can be restored.":
    "Удалённые записи пропадают из списков и цифр. Их можно восстановить.",
  "Cancel": "Отмена",
  "Save": "Сохранить",
  "Saving…": "Сохраняем…",
  "Saved.": "Сохранено.",
  "Saved: {id}.": "Сохранено: {id}.",
  "It was already saved.": "Уже было сохранено.",
  "Not saved for {id}: {why}": "Не сохранено для {id}: {why}",
  "the client's page was closed first.": "страницу клиента закрыли раньше.",
  "the form was closed first.": "форму закрыли раньше.",
  "Your earlier version was saved too.": "Ваш прежний вариант тоже сохранён.",
  "The same note is there already. Save yours too?": "Такая заметка уже есть. Сохранить и вашу?",
  "The same contact is there already. Save yours too?": "Такой контакт уже отмечен. Сохранить и ваш?",
  "Save both": "Сохранить оба", "Keep one": "Оставить один", "Nothing was added.": "Ничего не добавлено.",
  "Not saved yet: the record has changed meanwhile. Check it and save again.": "Ещё не сохранено: запись тем временем изменилась. Проверьте и сохраните ещё раз.",
  "Not saved yet: the earlier save has not answered. Your text is still here, save again in a moment.": "Ещё не сохранено: предыдущее сохранение пока без ответа. Текст на месте, сохраните ещё раз чуть позже.",
  "{what}: changed meanwhile, now “{value}”.": "{what}: тем временем изменено, сейчас «{value}».",
  "Yours replaces it when you save.": "При сохранении останется ваше.",
  "No answer for {id}: it may or may not be saved. Check the client's page.": "Нет ответа по {id}: возможно, сохранено, возможно, нет. Проверьте страницу клиента.",
  "This record was merged into {id}.": "Эта запись объединена с {id}.",
  "Open {id}": "Открыть {id}",
  // identity
  "Questionnaire": "Анкета",
  "Name": "Имя",
  "Phone": "Телефон",
  "Gender": "Пол",
  "Date of birth": "Дата рождения",
  "Female": "Женский",
  "Male": "Мужской",
  "No number on file": "Номера нет",
  "Match": "Совпадает",
  "One source only": "Только один источник",
  "Sources differ": "Источники расходятся",
  "Not on file": "Нет данных",
  "Confirmed by client": "Подтвердил клиент",
  "Confirmed by Delardi": "Подтвердил Delardi",
  "Entered by hand": "Введено вручную",
  "Accepted from one source": "Принято из одного источника",
  "Decide": "Решить",
  "Add": "Добавить",
  "Change": "Изменить",
  "From Colibri": "Из Colibri",
  "From the questionnaire": "Из анкеты",
  "Something else": "Другое",
  "dd.mm.yyyy": "дд.мм.гггг",
  "Date of birth, dd.mm.yyyy": "Дата рождения, дд.мм.гггг",
  "Enter the date as dd.mm.yyyy, for example 14.03.1988.": "Введите дату как дд.мм.гггг, например 14.03.1988.",
  "How do you know?": "Откуда известно?",
  "The client confirmed it": "Подтвердил клиент",
  "From our own records": "По нашим данным",
  "Choose a value.": "Выберите значение.",
  "Say how you know.": "Укажите, откуда известно.",
  "Back to the automatic comparison": "Вернуть автоматическое сравнение",
  "{by}, {d}": "{by}, {d}",
  // duplicates, merge
  "Possible duplicate": "Возможный дубликат",
  "Merge with another record…": "Объединить с другой записью…",
  "Reference of the other record": "Номер другой записи",
  "Look up": "Найти",
  "Merge two records": "Объединение записей",
  "Which record should stay?": "Какую запись оставить?",
  "This one ({id})": "Эту ({id})",
  "The other one ({id})": "Другую ({id})",
  "The kept record takes the other's purchases and fills its blanks from it. The other record is closed and points to the kept one. This cannot be undone here: if a merge was wrong, ask the administrator.":
    "Оставшаяся запись получит покупки другой и заполнит свои пустые поля. Вторая запись закроется и будет ссылаться на оставшуюся. Отменить здесь нельзя: если ошиблись, обратитесь к администратору.",
  "Merge {drop} into {keep}?": "Объединить {drop} в {keep}?",
  "Stays": "Остаётся",
  "Closes": "Закрывается",
  "Purchases move": "Покупки переходят",
  "Merge": "Объединить",
  "Merged. {id} now holds both records.": "Объединено. Теперь всё в {id}.",
  "Note (optional)": "Заметка (необязательно)",
  // commercial
  "Commercial": "Покупки и ответственный",
  "Purchases": "Покупки",
  "A prospect: completed the questionnaire but has no purchase on record in Colibri.":
    "Потенциальный клиент: заполнил анкету, но покупок в Colibri нет.",
  "Purchase occasions": "Визитов с покупкой",
  "Items bought": "Куплено изделий",
  "First purchase": "Первая покупка",
  "ABC class": "Класс ABC",
  "How assigned": "Как назначен",
  "Previous owner": "Прежний ответственный",
  "Sales people seen": "Продавцов у клиента",
  "Yes — kept out of retail figures": "Да — не входит в розничные цифры",
  "No": "Нет",
  "Yes": "Да",
  "Assigned": "Назначен",
  "Change owner": "Сменить ответственного",
  "New owner": "Новый ответственный",
  "Why? (optional)": "Почему? (необязательно)",
  "Balanced by spend": "Распределено по сумме покупок",
  "Lapsed or dormant — shared win-back list": "Ушедший или спящий — общий список на возврат",
  "Continuity — this rep has served the client before": "Преемственность — продавец уже работал с клиентом",
  "Manual": "Вручную",
  // contact
  "Contact": "Контакт",
  "Contact note": "Заметка о контакте",
  "Referred by": "По рекомендации",
  "Edit": "Изменить",
  "The client has asked not to be contacted": "Клиент просил его не беспокоить",
  "E.g. calls only after 18:00, prefers Telegram": "Например: звонить после 18:00, удобнее Telegram",
  "A client reference or a name": "Номер клиента или имя",
  // questionnaire
  "Not in the questionnaire. Everything above comes from Colibri alone.": "В анкете нет. Всё выше — только из Colibri.",
  "submitted {d}": "заполнена {d}",
  "Patronymic": "Отчество",
  "Email or handle": "Email или ник",
  "Preferred channel": "Удобный канал",
  "Marketing consent": "Согласие на рассылки",
  "Buying for": "Для кого покупает",
  "How they heard of us": "Откуда узнал о нас",
  "Would buy online": "Купил бы онлайн",
  "Brand preference": "Любимые бренды",
  "Duplicate form": "Повторная анкета",
  "Yes — submitted more than once": "Да — заполнена больше одного раза",
  "Not stated": "Не указано",
  "→ not mapped yet": "→ пока без соответствия",
  // purchases
  "Brand": "Бренд",
  "Lines": "Строк",
  "Net": "Сумма",
  "Return": "Возврат",
  "Full price": "Полная цена",
  "No description in Colibri": "Нет описания в Colibri",
  // notes
  "Notes and history": "Заметки и история",
  "Add a note": "Добавить заметку",
  "Add note": "Добавить",
  "E.g. called, will visit on Saturday": "Например: позвонили, придёт в субботу",
  "flagged at load": "отмечено при загрузке",
  "Name field carries a note": "В поле имени — заметка",
  "Owner assigned": "Назначен ответственный",
  "Marked as related party": "Отмечен как связанное лицо",
  "{field} confirmed": "{field}: подтверждено",
  "{field} handed back to the automatic comparison": "{field}: возвращено к автоматическому сравнению",
  "Accepted as held by one source": "Принято из одного источника",
  "Marked as checked.": "Отмечено как проверенная.",
  "Set aside.": "Отложено.",
  "Deleted.": "Удалено.",
  "Reopened.": "Возвращено в работу.",
  "Restored.": "Восстановлено.",
  "Do not contact: on": "Не беспокоить: включено",
  "Do not contact: off": "Не беспокоить: выключено",
  "Contact note changed": "Изменена заметка о контакте",
  "Referred by changed": "Изменено поле «По рекомендации»",
  "Note": "Заметка",
  "Not the same person as {id}": "Не тот же человек, что {id}",
  "Merged into {id}": "Объединено с {id}",
  "Merged {id} into this record": "{id} объединена с этой записью",
  "the client confirmed it": "подтвердил клиент",
  "from our own records": "по нашим данным",
  "from Colibri": "из Colibri",
  "from the questionnaire": "из анкеты",
  "typed in": "введено вручную",
  // lifecycle, segments, categories
  "Active": "Активный",
  "At risk": "В зоне риска",
  "Lapsed": "Ушедший",
  "Dormant": "Спящий",
  "Champion": "Чемпион",
  "Champions": "Чемпионы",
  "Loyal": "Лояльный",
  "Hibernating": "В спячке",
  "Lost": "Потерянный",
  "New client": "Новый клиент",
  "New": "Новый",
  "Promising": "Перспективный",
  "Need attention": "Требует внимания",
  "Potential loyalist": "Потенциально лояльный",
  "Can't lose": "Нельзя потерять",
};
// Counted nouns: English one/many; Russian one/few/many.
const PL = {
  record: { en: ["record", "records"], ru: ["запись", "записи", "записей"] },
  line:   { en: ["line", "lines"], ru: ["строка", "строки", "строк"] },
  field:  { en: ["field", "fields"], ru: ["поле", "поля", "полей"] },
};
function initialLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en" || v === "ru") return v;
  } catch (e) { /* storage blocked */ }
  return /^ru\b/i.test(navigator.language || "") ? "ru" : "en";
}
let LANG = initialLang();
const LOC = () => (LANG === "ru" ? "ru-RU" : "en-GB");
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
  if (S.cardId) renderDrawer();
}

/* --------------------------------------------------------------- vocabulary */
// How each identity field compares across Colibri and the questionnaire.
const HUMAN_FLAGS = ["client", "delardi", "manual", "rule"];
// One status per record, as the API reports it.
const STATUS = {
  decision:  { label: "Needs a decision", glyph: "◆", tone: "serious" },
  confirm:   { label: "Needs confirming", shape: "half", tone: "warning" },
  clean:     { label: "Clean",            glyph: "✓", tone: "good" },
  checked:   { label: "Checked",          glyph: "✓", tone: "good" },
  set_aside: { label: "Set aside",        glyph: "‖", tone: "" },
  deleted:   { label: "Deleted",          glyph: "×", tone: "critical" },
  merged:    { label: "Merged",           glyph: "→", tone: "" },
  lead:      { label: "Telegram lead",    glyph: "✈", tone: "" },
};
const FIELD_LABEL = { name: "Name", phone: "Phone", gender: "Gender", dob: "Date of birth" };
const LIFECYCLES = ["Active", "At risk", "Lapsed", "Dormant"];
const SORTS = [
  ["spend", "Highest spend"], ["spend_asc", "Lowest spend"],
  ["recent", "Most recent purchase"], ["oldest", "Longest since purchase"],
  ["touched", "Recently changed"], ["id", "Reference"],
];
const TYPES = [
  ["", "All records"], ["retail", "Retail clients"], ["client", "All clients"],
  ["prospect", "Prospects"], ["related", "Related parties"],
];
const STATUS_OPTIONS = [
  // The clean-up statuses (to decide, to confirm, done, set aside) were retired on 24 Nov 2026. What is left says what
  // kind of record it is, where that matters.
  ["", "Any status"], ["lead", "Telegram leads"], ["merged", "Merged"], ["deleted", "Deleted"],
];
// The store's shared list. The API labels it "Shared (store)"; older responses
// said "Unassigned", so both are recognised.
const SHARED = "Shared (store)";
const isShared = (o) => o === SHARED || o === "Unassigned";
const ownerHasLeft = (o, active) => !blank(o) && !isShared(o) && !active;
// Questionnaire columns and the value-mapping field each one is translated by.
const MAPPED = {
  channel_raw: "contact_channel", purchase_for_raw: "purchase_for",
  awareness_source_raw: "awareness_source", online_interest_raw: "online_interest",
  brand_preference_raw: "brand_preference",
};
const READ_ACTIONS = ["reference", "stats", "clients", "client", "ping", "peek", "insights", "facets", "cockpit"];

/* ------------------------------------------------------------------- state */
const blankFilters = () => ({
  q: "", status: "", owner: "", type: "", abc_class: "", lifecycle_status: "", sort: "spend", offset: 0,
  drill: null,         // { label, params } when the list was opened from Insights
  quick: "",           // a shortcut chip: "bday" | "cannot" | "shared"
  dnc_out: false,      // leave out do-not-contact clients
  multi: { status: [], abc: [], segment: [], lifecycle: [], owner: [] },   // column checklists (listx.js)
  contact: "",         // not contacted in 30 / 60 / 90 days
});
const S = {
  locked: true, session: null,
  ref: null, stats: null,
  rows: [], total: 0, loading: false, error: null,
  f: blankFilters(),
  filtersOpen: false,
  card: null, cardId: null, cardError: null, lastFocus: null,
  edit: null,          // the one inline form open on the card, if any
  busy: false,         // a write is in flight
  formError: null, formAt: null, formNew: false, formStill: null,      // what is wrong in the open form, the field it is about, whether it was just said, and whether it still applies (placeError)
  view: "clients",     // "clients" | "cockpit" | "insights"
  ins: null, insBasis: "retail", insLoading: false, insError: null,
};
const canEdit = () => !!(S.session && S.session.can_edit && S.ref && S.ref.can_edit);

/* ----------------------------------------------------------------- helpers */
const $ = (sel, root) => (root || document).querySelector(sel);
function el(tag, props = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") { if (v) n.className = v; }
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of [].concat(kids)) {
    if (kid === null || kid === undefined || kid === false) continue;
    n.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid);
  }
  return n;
}
const blank = (v) => v === null || v === undefined || String(v).trim() === "";
const sentence = (t) => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;

function fmtUZS(n) {
  if (n === null || n === undefined || n === "") return "—";
  if (S.discreet) return "•••";
  const x = Number(n), a = Math.abs(x);
  const num = (v, d) => v.toLocaleString(LOC(), { minimumFractionDigits: d, maximumFractionDigits: d });
  if (a >= 1e9) return num(x / 1e9, 2) + (LANG === "ru" ? " млрд" : "bn");
  if (a >= 1e6) return num(x / 1e6, 1) + (LANG === "ru" ? " млн" : "m");
  return x.toLocaleString(LOC());
}
const fullUZS = (n) => (n === null || n === undefined || S.discreet) ? "" : Number(n).toLocaleString(LOC()) + " UZS";
function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(String(iso).length === 10 ? iso + "T00:00:00Z" : iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric" }) + ", " +
    d.toLocaleTimeString(LOC(), { hour: "2-digit", minute: "2-digit" });
}
const fmtGender = (g) => g === "M" ? tr("Male") : g === "F" ? tr("Female") : (blank(g) ? "—" : g);
const trv = (v) => blank(v) ? "—" : tr(String(v));   // data values that may have a translation
// Owners, sales reps and whoever made a change: labels translate, names don't.
const who = (v) => {
  if (blank(v)) return v;
  const m = /^Sales rep (\d+)$/.exec(String(v));
  if (m) return LANG === "ru" ? "Продавец " + m[1] : String(v);
  return tr(String(v));
};

function chip(def, text, extraClass) {
  const mark = def.shape
    ? el("span", { class: "shape " + def.shape, "aria-hidden": "true" })
    : el("span", { class: "glyph", "aria-hidden": "true", text: def.glyph });
  return el("span", { class: "chip" + (extraClass ? " " + extraClass : ""), "data-tone": def.tone || null }, [
    mark, text || tr(def.label),
  ]);
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  toastPlace();
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2600);
}
// What was refused or failed, said where no form is there to say it: it stays until it is closed (or the page locks).
// More than one stand under each other, each with its own ×; the same line is not there twice. At the foot, above a phone's
// bar and a form's buttons, so that Back stays free; the passing message goes above them.
function toastStay(msg) {
  let host = $("#toast-stay");
  if (!host) {
    host = el("div", { id: "toast-stay", class: "toast show", role: "alert" });
    document.body.appendChild(host);
  }
  const old = [...host.children].find((n) => n.firstChild.textContent === msg);
  if (old) old.remove();                             // said again: read out again, still one line
  const line = el("div", {}, [el("p", { text: msg }),
    el("button", { type: "button", "aria-label": tr("Close"), text: "×", onclick: () => toastStayOff(line) })]);
  host.appendChild(line);
  host.scrollTop = host.scrollHeight;                // the newest is the one in sight
  toastPlace();
  return line;
}
function toastStayOff(line) {
  const host = $("#toast-stay");
  line.remove();
  if (host && !host.children.length) host.remove();
  toastPlace();
}
// The passing message goes above them, and so does a phone's form (--stay, template.html).
function toastPlace() {
  const host = $("#toast-stay"), up = host ? Math.round(window.innerHeight - host.getBoundingClientRect().top + 8) + "px" : "";
  $("#toast").style.bottom = up;
  document.documentElement.style.setProperty("--stay", up || "0px");
}
// The line that says for a form what it cannot show just now (S.formLine, act) goes when the form is in sight again or closed.
function formLineOff() {
  const x = S.formLine;
  if (x && (x.edit !== S.edit || ($("#drawer form.editor") && !kitUnsavedAsking()))) { S.formLine = null; toastStayOff(x.line); }
}
function store(key, val) {
  try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); }
  catch (e) { return null; }
}

/* --------------------------------------------------------------------- api */
// The cockpit is served by its own small function, crm-cockpit, beside crm-api: same session, same rules.
const API_COCKPIT = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-cockpit";
async function call(action, payload = {}) {
  const body = { action, ...payload };
  if (S.session) body.token = S.session.token;
  let res;
  try {
    res = await fetch(action === "cockpit" ? API_COCKPIT : API, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch (e) {
    // No answer at all: the connection, not the request. Said once, on the banner.
    netDown();
    throw new Error(tr("No connection. Check the Wi-Fi or mobile data and try again."));
  }
  netUp();
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty body */ }
  if (!res.ok) {
    // A failed session locks the page. A refused write does not: the person
    // is still signed in and can keep reading.
    const sessionGone = res.status === 401 || (res.status === 403 && READ_ACTIONS.includes(action));
    if (sessionGone) lockDown();
    const err = new Error(data.error ? tr(data.error) : tr("Request failed ({n})", { n: res.status }));
    err.status = res.status;
    err.raw = data.error;                          // the sentence as the service sent it (addclient.js)
    throw err;
  }
  return data;
}

function listParams() {
  const f = S.f, p = { sort: f.sort, limit: PAGE, offset: f.offset };
  if (f.q) p.q = f.q;
  if (f.status) p.status = f.status;
  if (f.abc_class) p.abc_class = f.abc_class;
  if (f.lifecycle_status) p.lifecycle_status = f.lifecycle_status;
  if (f.owner === "__orphaned") p.owner_status = "orphaned";
  else if (f.owner === "__assignable") p.owner_status = "assignable";
  else if (f.owner === "__unassigned") p.owner_status = "unassigned";
  else if (f.owner) p.client_owner = f.owner;
  if (f.type === "retail") { p.record_type = "client"; p.related = "exclude"; }
  else if (f.type === "client") p.record_type = "client";
  else if (f.type === "prospect") p.record_type = "prospect";
  else if (f.type === "related") p.related = "only";
  quickParams(f, p);
  listParamsX(f, p);
  if (f.drill && f.drill.params) Object.assign(p, f.drill.params);
  return p;
}

async function loadAll() {
  const [ref, stats, list] = await Promise.all([
    call("reference"), call("stats"), call("clients", listParams()),
  ]);
  S.ref = ref; S.stats = stats;
  const rows = myClientsDefault() ? await call("clients", listParams()) : list;
  S.rows = rows.rows || []; S.total = rows.total || 0; S.error = null;
  loadRecent();
}

let listSeq = 0;
async function loadList() {
  const seq = ++listSeq, session = S.session;
  S.loading = true; renderListHost();
  try {
    const list = await call("clients", listParams());
    if (seq !== listSeq || S.locked || S.session !== session) return;          // a newer request has superseded this one
    S.rows = list.rows || []; S.total = list.total || 0; S.error = null;
  } catch (e) {
    if (seq !== listSeq || S.locked || S.session !== session) return;
    S.error = e.message;
  }
  S.loading = false;
  renderListHost();
  renderScoreboard();
}
// After a write: the counts and the list move, quietly, behind the open card.
async function refreshBehind() {
  const session = S.session;
  if (S.locked) return;
  try {
    const [ref, stats] = await Promise.all([call("reference"), call("stats")]);
    if (S.locked || S.session !== session) return;   // locked meanwhile: these answers belong to the session that left
    S.ref = ref; S.stats = stats;
    renderScoreboard(); renderProgress();
  } catch (e) { /* the list reload below reports trouble */ }
  if (S.locked || S.session !== session) return;
  if (S.view === "insights") loadInsights(); else S.ins = null;
  if (S.view === "cockpit") loadCockpit(); else S.ck = null;
  loadList();
}
function setFilter(patch) {
  patch = multiPatch(patch);
  Object.assign(S.f, patch, { offset: "offset" in patch ? patch.offset : 0 });
  renderToolbarValues();
  loadList();
}

/* ------------------------------------------------------------ placeholder */
// The blurred layer shown while the page is locked. Invented, not redacted: there is
// no real row in the DOM to un-blur, read from the network tab, or lift.
function skeleton() {
  const rows = [];
  const st = ["decision", "confirm", "clean", "confirm", "decision", "checked", "confirm", "clean"];
  for (let i = 0; i < 14; i++) {
    rows.push({
      client_id: "DLD-····", display_name: "—————— ————", record_type: "client", in_colibri: true, in_marketing: i % 3 !== 0,
      review_status: st[i % st.length], conflict_fields: i % 2, gap_fields: 1 + (i % 3),
      abc_class: ["A", "B", "C"][i % 3], rfm_segment: "———", lifecycle_status: "———",
      client_owner: "———", owner_active: true, last_purchase_at: null, lifetime_spend_uzs: null,
      related_party: false, do_not_contact: false,
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ header */
// In the CRM's own menu on a phone (floor.js renderNav).
function langSwitch() {
  return el("div", { class: "lang", role: "group", "aria-label": tr("Language") }, ["en", "ru"].map((l) =>
    el("button", { type: "button", lang: l, "aria-pressed": LANG === l ? "true" : "false",
      onclick: () => { if (LANG !== l) setLang(l); }, text: l.toUpperCase() })));
}
// The kit's top bar and menu (ui/shell.js kitHeader): the discreet-amounts button is the tool's own switch, "can edit" /
// "view only" the note under the person in the menu, the views (the tabs under the bar) the menu's sections.
const TOOL_ID = "crm";
const toolName = (full) => kitToolName(TOOL_ID, LANG, full);
function renderHeader() {
  const on = !!(S.session && !S.locked);
  return kitHeader({ tool: TOOL_ID, lang: LANG, person: on ? S.session.name : null,
    personNote: on ? tr(canEdit() ? "can edit" : "view only") : null,
    sections: on ? viewList().map(({ href, label, current }) => ({ href, label, current })) : [],
    switches: () => (on ? [discreetBtn("kit-hbtn")] : []),
    onLang: (l) => { if (LANG !== l) setLang(l); }, onLock: lockNow, beforeLeave: viewInPlace });
}

/* -------------------------------------------------------------- scoreboard */
function tile(opts) {
  const kids = [
    el("div", { class: "label" }, [
      opts.tone ? el("span", { class: "tone", "aria-hidden": "true",
        style: "background: var(--" + opts.tone + ")" }) : el("span", { class: "tone blank", "aria-hidden": "true" }),
      opts.label,
    ]),
    el("div", { class: "val", text: opts.val }),
    el("div", { class: "sub", text: opts.sub, title: opts.subTitle || opts.sub }),
  ];
  if (!opts.onclick) return el("div", { class: "stat" }, kids);
  return el("button", { class: "stat", type: "button", "aria-pressed": opts.pressed ? "true" : "false",
    title: opts.pressed ? tr("Click to clear this filter") : tr("Click to filter the list"), onclick: opts.onclick }, kids);
}
// Fifth tile. Normally the shared list (lapsed and dormant clients the whole
// team works). If a sales rep leaves and their clients have not been moved yet,
// it becomes "Owner has left" so the gap cannot sit unnoticed.
const OWNER_TILE_KEYS = ["__orphaned", "__unassigned"];
function ownerTile(st, f, locked) {
  const orphaned = !locked && st.orphaned && st.orphaned.clients > 0;
  const key = orphaned ? "__orphaned" : "__unassigned";
  const pressed = f.owner === key && f.type === "retail";
  const onclick = locked ? null : () => setFilter(pressed ? { owner: "", type: "" } : { owner: key, type: "retail" });
  if (orphaned) {
    return tile({ label: tr("Owner has left"), tone: "critical",
      val: String(st.orphaned.clients),
      sub: tr("{spend} of retail spend", { spend: fmtUZS(st.orphaned.spend) }),
      subTitle: fullUZS(st.orphaned.spend) + " — " + tr("Retail clients whose owner is no longer an assignable sales rep"),
      pressed, onclick });
  }
  const shared = (!locked && st.by_owner && (st.by_owner[SHARED] || st.by_owner.Unassigned)) || null;
  return tile({ label: tr(SHARED),
    val: locked ? "—" : String(shared ? shared.clients : 0),
    sub: locked ? "——" : tr("{spend} · lapsed and dormant", { spend: fmtUZS(shared ? shared.spend : 0) }),
    subTitle: locked ? "" : fullUZS(shared ? shared.spend : 0) + " — " + tr("Retail clients on the shared win-back list, worked by the whole team"),
    pressed, onclick });
}
// v14: three tiles do the day's work — what needs deciding, what needs
// confirming, what is done. The other three are reference, not a task, and
// fold away behind a toggle that each device remembers.
function renderScoreboard() {
  const host = $("#scoreboard");
  if (!host) return;
  host.innerHTML = "";
  host.classList.remove("more-open");
  const st = S.stats, f = S.f;
  const locked = S.locked || !st;
  // Reference figures only. The clean-up counts (to decide, to confirm, done, set aside) were retired on 24 Nov 2026:
  // the CRM is the client record now, not a list of records to work through.
  const retailOn = f.type === "retail" && !OWNER_TILE_KEYS.includes(f.owner);
  host.append(
    tile({ label: tr("Retail clients"),
      val: locked ? "—" : String(st.clients),
      sub: locked ? "——" : tr("{spend} lifetime spend", { spend: fmtUZS(st.total_spend) }),
      subTitle: locked ? "" : fullUZS(st.total_spend),
      pressed: retailOn,
      onclick: locked ? null : () => setFilter({ type: retailOn ? "" : "retail", owner: OWNER_TILE_KEYS.includes(f.owner) ? "" : f.owner }) }),
    ownerTile(st, f, locked),
    tile({ label: tr("Related parties"),
      val: locked ? "—" : String(st.related_party ? st.related_party.clients : 0),
      sub: locked ? "——" : tr("kept out of the retail figures") }),
  );
}
// The clean-up progress bar was retired with the clean-up; the host stays empty.
function renderProgress() {
  const host = $("#progress");
  if (!host) return;
  host.innerHTML = "";
  host.hidden = true;
}


/* ---------------------------------------------------------------- toolbar */
function ownerOptions() {
  const opts = [["", tr("All owners")], ["__assignable", tr("Current sales reps")], ["__unassigned", tr(SHARED)], ["__orphaned", tr("Owner has left")]];
  const reps = (S.ref && S.ref.sales_reps) || [];
  const active = reps.filter((r) => r.active && !isShared(r.label));
  const former = reps.filter((r) => !r.active);
  for (const r of active) opts.push([r.label, who(r.label)]);
  for (const r of former) opts.push([r.label, tr("{label} (left)", { label: who(r.label) })]);
  return opts;
}
function selectField(label, key, options) {
  const s = el("select", { "data-key": key, "aria-label": label,
    onchange: (e) => setFilter({ [key]: e.target.value }) },
    options.map(([v, t]) => el("option", { value: v, text: t })));
  s.value = selectValue(key);
  return el("label", { class: "field" }, [el("span", { text: label }), s]);
}
const FILTER_KEYS = ["status", "owner", "type", "abc_class", "lifecycle_status"];
let searchTimer = null;
function renderToolbar() {
  if (isPhone()) return renderSearchPhone();
  const q = el("input", { type: "search", placeholder: tr("Name, reference or phone"), value: S.f.q,
    "aria-label": tr("Search by name, client reference or phone number"),
    onfocus: () => { S.searchOpen = true; renderRecentDrop(); },
    onblur: () => { setTimeout(() => { S.searchOpen = false; renderRecentDrop(); }, 120); },
    onkeydown: (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();                       // the panel's handler stays out of it
      if (S.searchOpen && $(".recent-drop")) { S.searchOpen = false; renderRecentDrop(); }
      else e.target.blur();
    },
    oninput: (e) => { clearTimeout(searchTimer); const v = e.target.value.trim(); searchTimer = setTimeout(() => setFilter({ q: v }), 280); } });
  const tx = (list) => list.map(([v, t]) => [v, tr(t)]);
  // v14: one row — search, what is switched on, and the two actions. Everything
  // else opens on request. ABC and Lifecycle have gone from here altogether:
  // their column headings already hold the same checklist, and the bar was
  // carrying nine controls on the chance one of them was wanted.
  return el("div", { class: "toolbar" + (S.filtersOpen ? " open" : ""), id: "toolbar" }, [
    el("label", { class: "field search" }, [el("span", { class: "sr-only", text: tr("Search") }), q]),
    el("button", { class: "btn filters-toggle", type: "button", "aria-expanded": S.filtersOpen ? "true" : "false",
      "aria-controls": "filters", onclick: () => toggleFilters(), text: filtersLabel() }),
    el("div", { class: "fpills", id: "fpills", role: "group", "aria-label": tr("Filters in force") }),
    canAdd() || canExport() ? el("div", { class: "add-field" }, [addClientButton(), exportButton()]) : null,
    el("div", { class: "filters", id: "filters" }, [
      selectField(tr("Status"), "status", withMulti("status", tx(STATUS_OPTIONS))),
      selectField(tr("Owner"), "owner", withMulti("owner", ownerOptions())),
      selectField(tr("Records"), "type", tx(TYPES)),
      segmentField(),
      selectField(tr("Not contacted"), "contact", tx(CONTACT_FILTER)),
      selectField(tr("Sort"), "sort", sortOptions()),
      el("div", { class: "field reset" }, [el("span", { "aria-hidden": "true", text: " " }),
        el("button", { class: "btn subtle", type: "button", onclick: resetFilters, text: tr("Reset") })]),
    ]),
  ]);
}
const filtersLabel = () => { const n = activeFilterCount(); return n ? tr("Filters ({n})", { n }) : tr("Filters"); };
function toggleFilters(open) {
  S.filtersOpen = typeof open === "boolean" ? open : !S.filtersOpen;
  const bar = $("#toolbar");
  if (bar) bar.classList.toggle("open", S.filtersOpen);
  const btn = $(".filters-toggle");
  if (btn) btn.setAttribute("aria-expanded", S.filtersOpen ? "true" : "false");
  if (S.filtersOpen) { const first = $("#filters select"); if (first) first.focus(); }
  syncSticky();
}
// Each filter in force, as a pill that can take itself off. That is the point
// of folding the bar: the screen says what is on, not what is available.
function renderPills() {
  const host = $("#fpills");
  if (!host) return;
  host.innerHTML = "";
  for (const p of activeFilterPills()) {
    host.appendChild(el("span", { class: "fpill" }, [
      el("b", { text: p.label }), el("span", { class: "fpv", text: p.value }),
      el("button", { type: "button", class: "x", title: tr("Remove this filter"),
        "aria-label": tr("Remove this filter") + ": " + p.label + " " + p.value,
        onclick: p.clear, text: "×" }),
    ]));
  }
  if (host.children.length > 1) {
    host.appendChild(el("button", { type: "button", class: "linkish clear-all", onclick: resetFilters, text: tr("Clear all") }));
  }
}
// The pinned header's height changes (the tiles fold, the language switches),
// so the sticky offsets are measured rather than guessed.
function syncSticky() {
  const r = document.documentElement.style;
  const top = $(".top"), bar = $("#toolbar");
  r.setProperty("--top-h", (top ? Math.round(top.getBoundingClientRect().height) : 0) + "px");
  r.setProperty("--bar-h", (bar && !isPhone() ? Math.round(bar.getBoundingClientRect().height) : 0) + "px");
}
window.addEventListener("resize", () => { clearTimeout(syncSticky.t); syncSticky.t = setTimeout(syncSticky, 120); });

function renderToolbarValues() {
  refreshSelects();
  const btn = $(".filters-toggle");
  if (btn) btn.textContent = filtersLabel();
  renderPills();
  renderScoreboard();
  renderQuick();
  syncSticky();
}
function resetFilters() {
  S.f = blankFilters();
  const q = $("#toolbar input[type=search]");
  if (q) q.value = "";
  const fq = $("#find-q");
  if (fq) fq.value = "";
  renderToolbarValues();
  loadList();
}

/* ------------------------------------------------------------------- list */
function sourceLine(r) {
  if (r.added_by_hand) return tr("Added by the team") + (blank(r.how_met) ? "" : " · " + tr(r.how_met));
  const tg = sourceLineTg(r);
  if (tg) return tg;
  return "";                                      // where a record first came from no longer matters on the list
}
function statusChip(r) {
  const key = r.review_status || (r.queue_class === "conflict" ? "decision" : r.queue_class === "gap" ? "confirm" : "clean");
  // only a lead, a merged record and a deleted one carry a mark; an ordinary client record carries none
  if (!["lead", "merged", "deleted"].includes(key)) return el("span", { class: "muted", "aria-hidden": "true", text: "—" });
  const def = STATUS[key];
  let text = tr(def.label);
  if (key === "merged" && r.merged_into) text = tr("Merged") + " " + tr("into {id}", { id: r.merged_into });
  return chip(def, text);
}
function ownerCell(r) {
  if (blank(r.client_owner)) return el("span", { class: "muted", text: "—" });
  const kids = [el("span", { text: who(r.client_owner) })];
  if (ownerHasLeft(r.client_owner, r.owner_active)) kids.push(el("span", { class: "left-mark", text: tr("has left") }));
  return el("span", {}, kids);
}
const dncChip = () => chip({ glyph: "⊘", tone: "critical" }, tr("Do not contact"), "dnc");
function renderRow(r) {
  const open = () => openCard(r.client_id);
  const name = blank(r.display_name) ? tr("Unnamed record") : r.display_name;
  return el("tr", { tabindex: S.locked ? null : "0", "data-id": r.client_id, "aria-label": tr("Open {id}", { id: r.client_id }) + " — " + name,
    class: [r.review_status === "deleted" || r.review_status === "merged" ? "closed" : "", r.client_id === S.cardId ? "sel" : ""].join(" ").trim() || null,
    onclick: open, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } }, [
    // v14: the name leads; the reference, where the record came from and any
    // marks share one line under it instead of taking two.
    el("td", { class: "col-ref" }, [
      el("div", { class: "nm", text: name }),
      el("div", { class: "ref" }, [
        el("span", { class: "id", text: r.client_id }),
        el("span", { class: "src", text: sourceLine(r) }),
        r.related_party ? chip({ glyph: "◇", tone: "" }, tr("Related"), "dashed") : null,
        r.record_type === "prospect" ? chip({ glyph: "○", tone: "" }, tr("Prospect")) : null,
        r.do_not_contact ? dncChip() : null,
        ...foldedBits(r),
      ]),
    ]),
    el("td", { class: "col-review" }, [statusChip(r)]),
    el("td", { class: "col-abc" }, [r.abc_class ? el("span", { class: "abc", "data-c": r.abc_class, text: r.abc_class }) : el("span", { class: "muted", text: "—" })]),
    el("td", { class: "col-seg", text: trv(r.rfm_segment) }),
    el("td", { class: "col-life", text: trv(r.lifecycle_status) }),
    el("td", { class: "col-owner" }, [ownerCell(r)]),
    el("td", { class: "col-last num", text: fmtDate(r.last_purchase_at) }),
    contactCell(r),
    el("td", { class: "col-spend num", title: fullUZS(r.lifetime_spend_uzs), text: fmtUZS(r.lifetime_spend_uzs) }),
    el("td", { class: "col-meta" }, [
      r.abc_class ? el("span", { text: tr("Class {c}", { c: r.abc_class }) }) : null,
      r.lifecycle_status ? el("span", { text: tr(r.lifecycle_status) }) : null,
      !blank(r.client_owner) ? el("span", {}, [ownerCell(r)]) : null,
      r.last_purchase_at ? el("span", { text: tr("Last {d}", { d: fmtDate(r.last_purchase_at) }) }) : null,
      r.last_contact_on ? el("span", { class: "m-contact", text: tr("Contacted {d}", { d: fmtDate(r.last_contact_on) }) }) : null,
    ]),
  ]);
}
function renderListHost() {
  const host = $("#list-host");
  if (!host) return;
  const headFocus = headFocusKey();
  host.innerHTML = "";
  host.setAttribute("aria-busy", S.loading ? "true" : "false");

  const from = S.total ? S.f.offset + 1 : 0, to = Math.min(S.f.offset + PAGE, S.total);
  host.appendChild(el("div", { class: "listbar", role: "status", "aria-live": "polite" }, S.locked ? [] : [
    el("span", {}, [S.loading ? tr("Loading…") + " " : "", tr("Showing") + " ", el("b", { text: from + "–" + to }), " " + tr("of") + " ", el("b", { text: String(S.total) })]),
    // v14: on a desktop the filter bar's pills say all of this, so the line
    // here keeps to the count. The phone has no pills and still needs it.
    isPhone() ? el("span", { class: "scope", text: describeFilters() }) : null,
    isPhone() && S.f.drill && S.f.drill.label ? el("span", { class: "drill" }, [
      el("span", { class: "muted", text: tr("From insights") + ":" }), el("b", { text: S.f.drill.label }),
      el("button", { type: "button", class: "x", "aria-label": tr("Remove this filter") + ": " + S.f.drill.label, title: tr("Remove this filter"),
        onclick: () => { S.f.drill = null; S.f.offset = 0; renderToolbarValues(); loadList(); }, text: "×" }),
    ]) : null,
    $("#counts-host") ? countsToggle() : null,
  ]));

  const panel = el("div", { class: "panel" });
  if (S.error && !S.locked) {
    panel.appendChild(el("div", { class: "err-box" }, [
      el("p", { text: S.error }),
      el("button", { class: "btn", type: "button", onclick: loadList, text: tr("Try again") }),
    ]));
  } else if (!S.rows.length && !S.locked) {
    panel.appendChild(el("div", { class: "empty" }, [
      el("p", { text: tr("No records match these filters.") }),
      el("button", { class: "btn", type: "button", onclick: resetFilters, text: tr("Clear filters") }),
    ]));
  } else {
    const table = el("table", { class: "clients" + (S.loading ? " loading-list" : "") }, [
      el("caption", { class: "sr-only", text: tr("Client records") }),
      el("thead", {}, [listHeader()]),
      el("tbody", {}, S.rows.map(renderRow)),
    ]);
    panel.appendChild(table);
    if (!S.locked && S.total > PAGE) {
      panel.appendChild(el("div", { class: "pager" }, [
        el("button", { class: "btn sm", type: "button", disabled: S.f.offset === 0 ? true : null,
          onclick: () => setFilter({ offset: Math.max(0, S.f.offset - PAGE) }), text: tr("← Previous") }),
        el("span", { text: tr("Page {n} of {m}", { n: Math.floor(S.f.offset / PAGE) + 1, m: Math.ceil(S.total / PAGE) }) }),
        el("button", { class: "btn sm", type: "button", disabled: S.f.offset + PAGE >= S.total ? true : null,
          onclick: () => setFilter({ offset: S.f.offset + PAGE }), text: tr("Next →") }),
      ]));
    }
  }
  host.appendChild(panel);
  restoreHeadFocus(headFocus);
}
function describeFilters() {
  const f = S.f, parts = [];
  if (f.status) parts.push(tr((STATUS_OPTIONS.find((o) => o[0] === f.status) || ["", f.status])[1]).toLowerCase());
  if (f.type) parts.push(tr((TYPES.find((t) => t[0] === f.type) || ["", ""])[1]).toLowerCase());
  if (f.owner) parts.push(tr("owner: {o}", { o: ((ownerOptions().find((o) => o[0] === f.owner) || ["", f.owner])[1]).toLowerCase() }));
  if (f.abc_class) parts.push(tr("class {c}", { c: f.abc_class }));
  if (f.lifecycle_status) parts.push(tr(f.lifecycle_status).toLowerCase());
  parts.push(...describeFiltersX());
  if (f.quick && QUICK_SCOPE[f.quick]) parts.push(tr(QUICK_SCOPE[f.quick]));
  if (f.dnc_out) parts.push(tr("do-not-contact left out"));
  if (f.q) parts.push("“" + f.q + "”");
  return parts.length ? "· " + parts.join(" · ") : "";
}

/* ------------------------------------------------------------- client page */
// The client opens as a page of its own, full width on every size, at the client's number (#DLD-0003, #PRS-343; the
// other tools link ../crm/#<number>). The list stays drawn underneath, hidden, with its filters; its scroll is kept in
// S.listY and given back when the page closes. Back (the page's button and the browser's) is one step back in the
// history: to the list, or to the client before when one client was opened from another's page. A page opened by a
// link, a refresh or another tool has the list as the step before it (openFromHash).
// how: "push" adds a history step (back closes the card), "replace" swaps the
// card in the current step, "none" is the history itself moving.
async function openCard(id, how) {
  if (S.locked) return;
  // this card again (its own row in the iPad split view), with typing on it: it is already open; nothing to ask, nothing lost
  if (how !== "none" && id === S.cardId && editTyped()) return;
  // another client, with typing on this card: the question first; on Leave the form goes with its history step
  if (how !== "none" && S.cardId && id !== S.cardId && editTyped()) {
    if (!(await askLeave()) || S.locked) return;
    await dropTyping();
    if (S.locked || id === S.cardId) return;
  }
  const wasOpen = !!S.cardId;
  if (!wasOpen) { S.lastFocus = document.activeElement; S.listY = window.scrollY; }
  if (!S.cardTab) S.cardTab = defaultCardTab();
  const mode = how || (wasOpen ? "replace" : "push");
  const url = baseUrl() + "#" + id;
  if (mode === "push") pushOverlay("card", url);
  else if (mode === "replace" && location.hash !== "#" + id) { try { history.replaceState(history.state, "", url); } catch (e) { /* ignore */ } }
  S.cardId = id; S.card = null; S.cardError = null; S.edit = null; S.formError = null; S.purBrand = "";
  const visit = newVisit();
  renderDrawer();
  window.scrollTo(0, 0);                            // a page opens at its top
  try {
    await readCard();
    if (S.visit !== visit) return;
    addRecent(id);
  } catch (e) {
    if (S.visit !== visit) return;
    if (!S.card) S.cardError = e.message;
  }
  renderDrawer();
  // the page comes back where it was left for another tool's page (openFromHash)
  if (S.cardY && S.cardY.id === id && S.cardY.y > 0) window.scrollTo(0, S.cardY.y);
  S.cardY = null;
}
// Each opening of a client's page has its number (S.visit): an answer that belongs to an earlier one is never drawn,
// and a save still under way for the client that was left switches nothing off on the next page.
Object.assign(S, { visit: 0, cardSeq: 0, cardStale: false, unsure: {} });
function newVisit() { S.busy = false; S.cardStale = false; S.unsure = {}; return ++S.visit; }
// The open client, read again. Reads are numbered as they are asked, and S.cardSeq is the number of what is on screen (a
// save's answer takes the next one): a read asked before that is older, and is dropped, as is one that lands during a
// save, unless that save still waits and has sent nothing (edit.waits). True: it brought something to the open form
// (takeFresh). A save without an answer (S.unsure) is settled by a read asked after it only when it had no words: a second
// call the same day is a second call, the same words typed again are the same note.
let cardAsk = 0;
async function readCard() {
  const id = S.cardId, visit = S.visit, n = ++cardAsk;
  const data = whole(await call("client", { id }));
  if (S.locked || S.visit !== visit || S.cardId !== id || n < S.cardSeq) return false;
  if (S.busy && !(S.edit && S.edit.waits)) { S.cardStale = true; return false; }      // asked again after the save (act)
  S.cardSeq = n; S.card = data; S.cardError = null;
  if (!S.edit) for (const [k, u] of Object.entries(S.unsure)) if (n > u.seq && u.sent.some((p) => blank(p.note))) delete S.unsure[k];
  return takeFresh(data);
}
// The same behind the page as it stands: drawn at once, or, with a form open, when the form closes or holds something
// newer now. During a save it waits.
async function refreshCard() {
  if (S.busy) { S.cardStale = true; return; }
  try { const seq = S.cardSeq, moved = await readCard(); if (moved || (!S.edit && S.cardSeq > seq)) renderDrawer(); } catch (e) { /* the banner says why */ }
}
// The client read before a write: 15 seconds, then it counts as not answered.
const readFirst = async (id) => whole(await inTime(call("client", { id }), 15000));
// An answer about a client that broke off on its way is no answer.
function whole(data, part = "client") {
  if (!data || !data[part]) throw new Error(tr("No connection. Check the Wi-Fi or mobile data and try again."));
  return data;
}
// then: runs once the history has stepped back over the page (a view chosen while the page was open).
function closeCard(fromHistory, then) {
  if (!S.cardId) { if (then) then(); return; }
  const closedId = S.cardId;
  S.cardId = null; S.card = null; S.cardError = null; S.edit = null; S.formError = null;
  newVisit();
  const d = $("#drawer");
  d.classList.remove("open"); d.setAttribute("aria-hidden", "true");
  d.innerHTML = "";
  formLineOff(); toastPlace();
  if (fromHistory) { if (then) then(); }
  else if (!popOverlay("card", then)) {
    if (location.hash) { try { history.replaceState(history.state, "", baseUrl()); } catch (e) { /* ignore */ } }
    if (then) then();
  }
  syncCardPage();
  loadRecent();
  // The list may have been redrawn while the card was open (after a save), so
  // fall back to the row for this record, then to the list itself.
  let back = S.lastFocus && document.contains(S.lastFocus) ? S.lastFocus : null;
  if (!back && S.lastFocus && S.lastFocus.dataset && S.lastFocus.dataset.id) {
    back = document.querySelector('table.clients tr[data-id="' + S.lastFocus.dataset.id + '"]');
  }
  if (!back) back = document.querySelector('table.clients tr[data-id="' + closedId + '"]') || document.querySelector('[data-id="' + closedId + '"]');
  if (back) back.focus({ preventScroll: true });
  window.scrollTo(0, S.listY || 0);                 // the list where it was left
}
// Back (the page's button): one step back, as the browser's Back. With typing in a form, the question first.
function cardBack() {
  askThen(() => {
    if (!S.cardId) return;
    // opened from another tool's page: back to it (ui/back.js), over this page's own steps
    if (kitBackHere()) { kitBackGo(LANG); return; }
    // the client before, when this one was opened from another's page: decided on the last "card" step, so an empty
    // form open on this page (card, card, edit) is stepped back over with it
    if (S.ov.indexOf("card") !== S.ov.lastIndexOf("card")) { popOverlay("card", null, true); return; }
    closeCard();
  });
}
function bestName(c) {
  return c.name_confirmed || c.name_colibri || c.name_marketing || c.name_telegram || tr("Unnamed record");
}
function mappedValue(field, raw) {
  if (blank(raw)) return null;
  const m = ((S.ref && S.ref.value_mappings) || []).find((x) => x.field === field && x.raw_value === raw);
  return m || null;
}
const recordClosed = (c) => c.record_state === "merged" || c.record_state === "deleted" || c.record_state === "to_delete";
const editable = (c) => canEdit() && !recordClosed(c);

/* ---- writes: one at a time, the card redraws from the server's answer ---- */
// Writes that no form on the page belongs to: a form open beside them stays as it is.
const FORMLESS = ["contact_remove", "date_remove", "missed_status", "telegram_reject", "telegram_link"];
// No answer, or the server failed on the way: it may have been saved all the same.
const lostAnswer = (e) => !e.status || e.status >= 500;
const notSaved = (id, e) => (lostAnswer(e) && !e.unsent ? tr("No answer for {id}: it may or may not be saved. Check the client's page.", { id })
  : tr("Not saved for {id}: {why}", { id, why: e.message }));
const unsent = (msg) => Object.assign(new Error(msg), { unsent: true });
// The writes under way, by client, and the number of the newest read each may have outrun: what was read up to then may
// lack what they saved. References and numbers only.
const underWay = new Map(), outrun = new Map();
function sendWrite(id, action, payload) {
  const done = call(action, { id, ...payload }).then((data) => { outrun.set(id, cardAsk); return whole(data); })
    .catch((e) => { if (lostAnswer(e)) outrun.set(id, cardAsk); throw e; });
  const all = Promise.allSettled([underWay.get(id), done]).then(() => { if (underWay.get(id) === all) underWay.delete(id); });
  underWay.set(id, all);
  return done;
}
const inTime = (p, ms) => Promise.race([p, new Promise((done) => setTimeout(done, ms))]);
// payload: what the person had on screen when they pressed Save. A form that opened with what is on record (edit.opened)
// first waits for its own reading of the client and for an earlier save; when that brings something new, Save stops.
async function act(action, payload, okMsg) {
  if (S.busy || !S.cardId) return;
  const id = S.cardId, visit = S.visit, session = S.session;
  const edit = FORMLESS.includes(action) || payload.state === "open" ? null : S.edit;
  const open = () => !!edit && S.visit === visit && S.edit === edit && !edit.dropped;      // its form is still there
  const gone = () => S.locked || S.session !== session;
  const left = () => unsent(tr(S.visit === visit ? "the form was closed first." : "the client's page was closed first."));
  // the same save before this one had no answer (S.unsure), or what the page knew before this first try
  const twice = SAVED_ALREADY[action], again = twice && S.unsure[action];
  const had = again || (twice && { ids: new Set(twice.list(S.card).map((x) => x.id)), sure: !!edit && S.cardSeq > edit.asked, sent: [] });
  let data = null, err = null, msg = okMsg || tr("Saved."), sent = false, earlier = false;
  S.busy = true;
  if (edit) { edit.saving = true; edit.caret = caretNow(); }
  if (edit || !S.edit) S.formError = null;           // the message of a form open beside it stays too
  const beside = edit ? null : caretNow() || caretNow(kitUnsavedState.field);     // where the person was typing in it
  renderDrawer();
  if (beside) putCaret(beside);
  try {
    if (again) {                                     // look first whether it is there after all
      const now = await readFirst(id);
      if (gone()) return;
      const hit = savedAlready(action, now, payload, had);
      if (hit && hit.sure) { data = now; msg = tr("It was already saved."); }
      else {
        if (!open()) throw left();
        if (hit) {
          const both = await askBoth(edit, action, hit.entry);
          if (gone()) return;
          if (!open()) throw left();
          if (both) had.ids.add(hit.entry.id); else { data = now; msg = tr("Nothing was added."); }
        }
        earlier = !data && had.sent.some((p) => { const x = savedAlready(action, now, p, had); return x && x.sure; });
      }
    } else if (edit && edit.opened) {
      Object.assign(edit, { waits: true, clash: false });
      await Promise.all([inTime(edit.reading, 5000), inTime(underWay.get(id), 15000)]);
      edit.waits = false;
      if (gone()) return;
      if (!open()) throw left();
      if (!edit.clash && underWay.has(id)) throw unsent(tr("Not saved yet: the earlier save has not answered. Your text is still here, save again in a moment."));
      if (!edit.clash && S.cardSeq <= (outrun.has(id) ? outrun.get(id) : -1)) {
        const n = ++cardAsk, now = await readFirst(id);
        if (gone()) return;
        if (!open()) throw left();
        S.card = now; S.cardSeq = n; takeFresh(now);
      }
      if (!edit.clash && edit.lost && isStored(edit)) { data = S.card; msg = tr("It was already saved."); }
      if (edit.clash) throw unsent(tr("Not saved yet: the record has changed meanwhile. Check it and save again."));
    }
    if (!data) {
      if (edit && edit.opened) edit.sent = Object.fromEntries(Object.keys(edit.opened).map((k) => [k, copyOf(held(edit, k))]));
      sent = true;
      data = await sendWrite(id, action, payload);
    }
  } catch (e) { err = e; }
  if (edit) edit.saving = false;
  if (edit && sent) edit.lost = !!err && lostAnswer(err);
  if (gone()) return;                                // locked meanwhile: nothing of the client comes back
  const lost = !!err && lostAnswer(err) && !err.unsent;
  const early = earlier && !err ? tr("Your earlier version was saved too.") : "";
  // The client was left meanwhile: the page the person is on stays as it is, and a line says what became of the save.
  if (S.visit !== visit) {
    if (err) toastStay(notSaved(id, err));
    else { toast(action === "merge" ? msg : tr("Saved: {id}.", { id })); refreshBehind(); }
    if (early) toastStay(id + ": " + early);
    if (S.cardId && [id, payload.keep, payload.drop].includes(S.cardId)) refreshCard();    // its page is open again
    return;
  }
  S.busy = false;
  const asking = edit && S.edit === edit ? kitUnsavedAsking() : null;      // "Leave without saving?" is open over the form
  if (err) {
    if (twice && lost && sent) S.unsure[action] = { ...had, sent: had.sent.concat(payload), seq: cardAsk };
    // in its form; Restore on Details, beside its button; anything else in a line that stays
    if (open() || (action === "set_state" && !S.edit && S.cardTab === "cleanup")) Object.assign(S, { formError: err.message, formAt: refusedAt(edit, err), formNew: true, formStill: null });
    else toastStay(notSaved(id, err));
  } else {
    S.card = data; S.cardSeq = ++cardAsk;
    if (twice) delete S.unsure[action];
    // After a merge the card is the kept record: its address changes once the
    // form's history step is gone.
    const newId = data.client.client_id !== id ? data.client.client_id : null;
    if (newId) S.cardId = newId;
    const fixUrl = () => { if (newId) { try { history.replaceState(history.state, "", baseUrl() + "#" + newId); } catch (e) { /* ignore */ } } };
    if (open()) { if (asking) kitConfirmCancel(); popOverlay("edit", fixUrl); S.edit = null; } else { fixUrl(); takeFresh(data); }
    toast(msg);
    if (early) toastStay(early);
    refreshBehind();
  }
  renderDrawer();
  if (err && open()) {
    // its form is not on the tab that is shown, or a question covers it: said in a line as well
    if (asking || !$("#drawer form.editor")) S.formLine = { edit, line: toastStay(notSaved(id, err)) };
    if (asking) asking.then((go) => {                 // Stay: the message is in sight, the cursor goes to what is wrong
      if (go || !open() || !$("#drawer form.editor")) return;
      if (!S.formAt) edit.caret = null;
      renderDrawer();
    });
  }
  const h = $("#drawer-title");
  if (h && !S.edit) h.focus({ preventScroll: true });
  if (S.cardStale) { S.cardStale = false; const reading = refreshCard(); if (S.edit) S.edit.reading = reading; }
}
// Is it on the record after all? Only what is new since the first try (u.ids: what the page knew before it), with the same
// words; a contact also of the same day, kind and hand. An older identical one is never taken for it, nor an active
// colleague's. It is surely this one when what the page knew was read after the form was opened (u.sure: by the server's
// own order, no clock) and it has words or is known to be the person's. Else the person is asked (entry): a login that is
// switched off as a seller goes by a name the page cannot know.
const savedText = (v, max) => String(v || "").trim().slice(0, max);
const isMe = (name) => !blank(name) && [S.session && S.session.name, S.ref && S.ref.my_rep].includes(name);
const isColleague = (name) => !isMe(name) && ((S.ref && S.ref.sales_reps) || []).some((r) => r.label === name && r.active);
const SAVED_ALREADY = {
  add_note: { list: (d) => ((d && d.events) || []).filter((e) => e.action === "note"), by: (x) => x.actor,
    same: (x, p) => savedText(x.note) === savedText(p.note, 1000) },
  contact_add: { list: (d) => (d && d.contacts) || [], by: (x) => x.logged_by,
    same: (x, p) => String(x.contacted_on).slice(0, 10) === p.on && x.channel === p.channel
      && (p.by === "me" ? isMe(x.by) || x.by === x.logged_by : x.by === p.by) && savedText(x.note) === savedText(p.note, 500) },
};
function savedAlready(action, d, p, u) {
  const how = SAVED_ALREADY[action];
  const found = how.list(d).filter((x) => !u.ids.has(x.id) && how.same(x, p) && !isColleague(how.by(x)));
  const mine = found.find((x) => u.sure && (!blank(p.note) || isMe(how.by(x))));
  return mine ? { sure: true, entry: mine } : found.length ? { sure: false, entry: found[0] } : null;
}
// true: save this one as well; false: the one on the record is enough.
async function askBoth(edit, action, x) {
  edit.asks = true;                                  // Back waits for the answer (floor.js, holdBack)
  const yes = await kitConfirm({ title: tr(action === "add_note" ? "The same note is there already. Save yours too?" : "The same contact is there already. Save yours too?"),
    body: action === "add_note" ? tr("{by}, {d}", { by: who(x.actor) || "—", d: fmtDateTime(x.at) })
      : tr("{d} · {how} · {by}", { d: fmtDate(x.contacted_on), how: channelLabel(x.channel), by: who(x.logged_by) || "—" }),
    ok: tr("Save both"), cancel: tr("Keep one"), lang: LANG });
  edit.asks = false;
  return yes;
}

/* ---- a form that opens with what is on record, and newer data under it ---- */
// What such a form opens with, by its own keys: the groups of Personal data (personal.js), the contact preferences, the
// owner (was), one field of the Details; for the phone the number in use (main) and the one of each source.
// edit.opened keeps it; a field that still holds it is untouched.
const contactValues = (c) => ({ dnc: !!c.do_not_contact, note: c.contact_note || "", ref: c.referred_by || "" });
const LOADED = {
  contact: (e, d) => contactValues(d.client),
  owner: (e, d) => ({ was: d.client.client_owner }),
  field: (e, { client: c }) => (e.field === "phone" ? { main: c.phone_confirmed, colibri: colibriPhones(c)[0], marketing: c.phone_marketing, telegram: c.phone_telegram }
    : e.field === "dob" ? { text: isoToDmy(rawValue(c, "dob")) } : { value: rawValue(c, e.field) }),
};
// What the form would put in place of it.
const held = (e, k) => (k === "was" ? e.owner : k === "main" ? (e.source === "value" ? e.value : e[e.source]) : e[k]);
const sameValue = (k, a, b) => {
  const key = (v) => (k === "main" ? (phoneParts(v) || {}).digits : Array.isArray(v) ? chosen(v) : typeof v === "boolean" ? String(v) : k === "wrist" && !blank(v) ? String(Number(typedText(v).replace(",", "."))) : typedText(v));
  return key(a) === key(b);
};
// A save without an answer was stored after all: the record holds what was sent, and so does the form. Not for one field of
// the Details: how its value is known does not show in the value.
const isStored = (e) => (e.kind === "field" ? EDIT_KEY.field(e) === e.orig
  : Object.keys(e.sent).every((k) => sameValue(k, held(e, k), e.sent[k]) && sameValue(k, held(e, k), e.opened[k])));
const copyOf = (v) => (Array.isArray(v) ? v.slice() : v);
// Newer data came under the open form: a field nobody touched takes the new value, one that was changed keeps what was
// typed, and the form names each with what is on the record now (underNote; edit.clash stops a Save under way, act),
// unless that is what the form holds or the person's own earlier try. How a value is known was said of the one before.
// A form about the record as a whole closes when the record was merged or deleted elsewhere: it has no place any more
// (not while the menu or another form lies over it: its history step is not the last one then).
// True: the form holds something else now.
function takeFresh(d) {
  const e = S.edit;
  if (e && recordClosed(d.client) && ["park", "delete", "lookup", "merge"].includes(e.kind) && S.ov[S.ov.length - 1] === "edit") { kitConfirmCancel(); cancelEdit(); return false; }
  if (!e || !e.opened) return false;
  const now = LOADED[e.kind](e, d), moved = Object.keys(now).filter((k) => !sameValue(k, e.opened[k], now[k]));
  if (!moved.length) return false;
  e.under = (e.under || []).filter((x) => !moved.includes(x.k));
  for (const k of moved) {
    const mine = held(e, k), touched = !sameValue(k, mine, e.opened[k]);
    if (!touched) e[k] = copyOf(now[k]);
    if (!touched || !(sameValue(k, mine, now[k]) || (e.sent && sameValue(k, e.sent[k], now[k])))) { e.clash = true; e.basis = ""; e.under.push({ k, v: now[k] }); }
    e.opened[k] = copyOf(now[k]);
  }
  if (e.field === "dob") e.value = dmyToIso(e.text) || "";
  if (e.field === "phone" && e.source !== "value" && blank(e[e.source])) e.source = "";
  e.orig = EDIT_KEY[e.kind]({ ...e.first, ...e.opened });
  return true;
}
const UNDER = {
  contact: (e, k, v) => [{ dnc: "Do not contact", note: "Contact note", ref: "Referred by" }[k], k === "dnc" ? tr(v ? "Yes" : "No") : v],
  owner: (e, k, v) => ["Owner", who(v)],
  field: (e, k, v) => [PHONE_SRC[k] || FIELD_LABEL[e.field], e.field === "gender" ? fmtGender(v) : e.field === "phone" ? fmtPhone(v) : v],
};
function underNote(e) {
  if (!e || !(e.under || []).length) return null;
  return el("div", { class: "form-under", role: "status" }, e.under.map(({ k, v }) => {
    const [what, value] = UNDER[e.kind](e, k, v), text = blank(value) ? "—" : String(value);
    return el("p", { text: tr("{what}: changed meanwhile, now “{value}”.", { what: sentence(tr(what)), value: text.length > 300 ? text.slice(0, 300) + "…" : text })
      + (sameValue(k, held(e, k), v) || (k === "was" && blank(e.owner)) ? "" : " " + tr("Yours replaces it when you save.")) });
  }));
}

/* ---- the cursor on the client's page, over a redraw and a save ---- */
function caretNow(a = document.activeElement, within = "#drawer form.editor") {
  if (!a || !(a.id || a.name) || !a.closest || !a.closest(within)) return null;
  const at = { sel: a.id ? "#" + a.id : '[name="' + a.name + '"][value="' + a.value + '"]', s: null, e: null, y: a.scrollTop };
  try { at.s = a.selectionStart; at.e = a.selectionEnd; } catch (x) { /* a field without a caret */ }
  return at;
}
function putCaret(at) {
  const n = at && $("#drawer " + at.sel);
  if (!n || n.disabled) return null;
  n.focus({ preventScroll: true });
  if (at.s !== null) { try { n.setSelectionRange(at.s, at.e); } catch (x) { /* a field without a caret */ } }
  n.scrollTop = at.y;
  return document.activeElement === n ? n : null;
}
// Which card tab each form lives on.
const EDIT_TAB = { field: "cleanup", park: "cleanup", delete: "cleanup", merge: "cleanup", lookup: "cleanup",
  owner: "overview", contact: "overview", note: "history" };
// Another form on the same card while one with typing is open: the question first. Stay keeps that form; Leave puts the
// new one in its place, in the same history step.
// then: once the new form is open.
function startEdit(edit, then) {
  const go = () => { startEditNow(edit); if (then) then(); };
  if (!editTyped()) { go(); return; }
  askLeave().then((ok) => { if (ok && !S.locked && S.cardId) go(); });
}
function startEditNow(edit) {
  if (!S.edit && S.cardId) pushOverlay("edit");
  S.edit = edit; S.formError = null; edit.asked = cardAsk;
  if (LOADED[edit.kind]) { Object.assign(edit, LOADED[edit.kind](edit, S.card)); edit.first = { ...edit }; edit.opened = LOADED[edit.kind](edit, S.card); }
  if (EDIT_KEY[edit.kind]) edit.orig = EDIT_KEY[edit.kind](edit);      // what it opened with: a change from it is unsaved typing (floor.js)
  // a note opens where the person is, on the Overview or on History; every other form has one tab
  const home = edit.kind === "note" && S.cardTab === "overview" ? "overview" : EDIT_TAB[edit.kind];
  if (home && S.cardTab !== home) S.cardTab = home;
  renderDrawer();
  const first = $("#drawer .editor input:not([type=radio]), #drawer .editor textarea, #drawer .editor select, #drawer .editor input[type=radio]");
  if (first) first.focus();
  // the client as it is now: a colleague's newer mark is not undone (act waits for it), and a save without an answer can be
  // told from an older identical one
  edit.reading = refreshCard();
}
// The form's own Cancel is the stated discard: it never asks (Guideline v4, G12).
function cancelEdit() { S.edit = null; S.formError = null; popOverlay("edit"); renderDrawer(); }
// Closing the form by Close, Escape or the panel's scrim: with typing in it, the question first.
function closeEditAsk() { askThen(() => { if (S.edit) cancelEdit(); }); }
// What is wrong in a form. It is drawn above the buttons; one that is about a field is then moved under it (placeError).
function formError() {
  if (S.formStill && !S.formStill()) S.formError = null;
  return S.formError ? el("p", { class: "form-err", role: "alert", text: S.formError }) : null;
}
// The form again with what is wrong. at: the id of the field it is about, or the name of its group of choices.
// still: whether it is still so, when that hangs on a choice elsewhere in the form.
function formFail(msg, at, still) {
  Object.assign(S, { formError: msg, formAt: at || null, formNew: true, formStill: still || null });
  if (S.edit) S.edit.caret = null;                   // where the cursor was belongs to an earlier Save
  renderDrawer();
}
// Which field of the open form a refusal of the service's (as it sent it) is about; null: about none, or no answer at all.
const REFUSED_AT = {
  field: [[/^Say how the value/, "fe-basis"], [/^A name must|^Gender must|date of birth|phone number|no value to|no number on file|where the value/, (e) => (e.field === "phone" && e.source !== "value" ? "fe-src" : "fe-other")]],
  park: [[/\breason\b/, "state-reason"]], delete: [[/\breason\b/, "state-reason"]], merge: [[/\breason\b/, "merge-reason"]],
  lookup: [[/./, "lookup-ref"]], note: [[/\bnote\b/, "note-text"]],
  owner: [[/\breason\b/, "owner-reason"], [/already the owner|sales rep/, "owner-new"]],
  contact: [[/contact note/, "contact-note"], [/referred by/, "referred-by"]],
};
function refusedAt(e, err) {
  if (!e || !err.raw || lostAnswer(err)) return null;
  const hit = (REFUSED_AT[e.kind] || []).find(([re]) => re.test(err.raw));
  return hit ? (typeof hit[1] === "function" ? hit[1](e) : hit[1]) : null;
}
// Called at the end of each drawing: the message goes under its field, which is marked for a screen reader; said just now,
// it brings the cursor there (to itself, when it is about no field) and into sight, but not from under a question: then
// after Stay (act). Typing in the field puts it away, and so does a choice elsewhere by which it no longer applies.
function placeError(d) {
  const fresh = S.formNew && !kitUnsavedAsking(), p = d.querySelector("form.editor .form-err");
  if (!kitUnsavedAsking()) S.formNew = false;
  if (!p) return;
  const form = p.closest("form"), at = S.formAt;
  const n = at ? form.querySelector("#" + at + ', [name="' + at + '"]') : null;
  const group = n && (n.tagName === "FIELDSET" || n.type === "radio" || n.type === "checkbox") ? n.closest("fieldset") : null, f = group || n;
  let to = p;
  if (f) {
    to = group ? group.querySelector("input:checked, [aria-pressed=true]") || group.querySelector("input, button") : n;
    p.id = "form-err"; p.removeAttribute("role");    // read with its field
    if (group) group.append(p); else (n.closest(".when-row, .opt.other") || n).after(p);
    if (to.type === "radio") group.setAttribute("role", "radiogroup");
    f.setAttribute("aria-invalid", "true");
    for (const x of new Set([f, to])) x.setAttribute("aria-describedby", p.id);
    const right = () => {
      S.formError = null; p.remove(); f.removeAttribute("aria-invalid");
      for (const x of [f, to]) x.removeAttribute("aria-describedby");
    };
    f.addEventListener("input", right);
    if (group) group.addEventListener("click", (ev) => { if (ev.target.closest("button, input")) right(); }, true);
    for (const t of ["click", "change"]) form.addEventListener(t, () => { if (p.isConnected && (n.disabled || (S.formStill && !S.formStill()))) right(); });
  } else p.tabIndex = -1;
  if (!fresh) return;
  // about no field: the cursor goes back where it was when Save was pressed, else to the message
  const at0 = S.edit && S.edit.caret, was = at0 && (!f || form.querySelector(at0.sel) === to) ? putCaret(at0) : null;
  if (was) to = was; else to.focus({ preventScroll: true });
  const hidden = (x) => { const r = x.getBoundingClientRect(), t = document.elementFromPoint(r.left + 8, r.top + r.height / 2); return !t || !(x.contains(t) || t.contains(x)); };
  if (form.closest(".sheet") || hidden(p) || hidden(to)) p.scrollIntoView({ block: "center" });
}
function formButtons(saveLabel) {
  const out = document.createDocumentFragment(), under = underNote(S.edit);
  if (under) out.append(under);
  out.append(el("div", { class: "form-actions" }, [
    el("button", { class: "btn primary", type: "submit", disabled: S.busy ? true : null,
      text: S.busy ? tr("Saving…") : saveLabel }),
    el("button", { class: "btn subtle", type: "button", onclick: cancelEdit, disabled: S.busy ? true : null, text: tr("Cancel") }),
  ]));
  return out;
}
function radio(name, value, checked, label, onpick, extra) {
  return el("label", { class: "opt" }, [
    el("input", { type: "radio", name, value, checked: checked ? true : null, onchange: () => onpick(value) }),
    el("span", {}, [label, extra || null]),
  ]);
}

/* ------------------------------------------------------------ card: status */
function sectionReview(data) {
  const c = data.client, q = data.queue || {};
  const kids = [];
  if (c.record_state === "merged") {
    kids.push(el("div", { class: "banner" }, [
      el("span", { text: tr("This record was merged into {id}.", { id: c.merged_into }) + " " }),
      el("a", { href: "#" + c.merged_into, text: tr("Open {id}", { id: c.merged_into }) }),
    ]));
    return el("section", { class: "drawer-section review" }, kids);
  }
  if (c.record_state === "deleted" || c.record_state === "to_delete") {
    kids.push(el("div", { class: "banner critical" }, [
      el("b", { text: tr("Deleted by {by}, {d}", { by: who(c.state_by) || "—", d: fmtDate(c.state_at) }) }),
      c.state_reason ? el("span", { text: " — " + c.state_reason }) : null,
    ]));
    if (canEdit()) kids.push(el("div", { class: "actions" }, [
      el("button", { class: "btn", type: "button", disabled: S.busy ? true : null,
        onclick: () => act("set_state", { state: "open" }, tr("Restored.")), text: tr("Restore") })]));
    kids.push(formError());
    return el("section", { class: "drawer-section review" }, kids);
  }
  // A live record. The clean-up steps (accept one source, mark as checked, set aside) were retired on 24 Nov 2026;
  // what is left is the one thing that changes the record as a whole: deleting it.
  kids.push(el("div", { class: "review-head" }, [el("h3", { text: tr("Record") })]));
  if (q.review_status === "lead") kids.push(el("p", { class: "summary-line", text:
    tr("A Telegram lead. If it is someone already in the file, merge it with their record; if it is not a client, delete it.") }));
  // Set aside: said so, with the reason, to everyone; Restore (below) takes it back for those who can edit.
  if (c.record_state === "parked") {
    kids.push(el("div", { class: "banner" }, [
      el("b", { text: tr("Set aside by {by}, {d}", { by: who(c.state_by) || "—", d: fmtDate(c.state_at) }) }),
      c.state_reason ? el("span", { text: " — " + c.state_reason }) : null,
    ]));
  }
  if (!canEdit()) {
    kids.push(el("p", { class: "readonly-note", text: tr("Your account can view client records but not change them.") }));
    return el("section", { class: "drawer-section review" }, kids);
  }
  // A record with purchases cannot be deleted (the database refuses it, 3.4-3): the page does not offer it, says why,
  // and points to the merge below or to setting it aside (only the merge once it is already set aside).
  const bought = (data.transactions || []).length > 0;
  const btns = [];
  if (c.record_state === "parked") btns.push(el("button", { class: "btn", type: "button", "data-act": "restore", disabled: S.busy ? true : null,
    onclick: () => act("set_state", { state: "open" }, tr("Restored.")), text: tr("Restore") }));
  if (bought) {
    kids.push(el("p", { class: "summary-line no-delete", text: c.record_state === "parked"
      ? tr("This client has purchases, so the record cannot be deleted. Merge it into the right record.")
      : tr("This client has purchases, so the record cannot be deleted. Merge it into the right record, or set it aside.") }));
    if (c.record_state !== "parked") btns.push(el("button", { class: "btn subtle", type: "button", "data-act": "set-aside", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "park", reason: "" }), text: tr("Set aside…") }));
  } else {
    btns.push(el("button", { class: "btn subtle", type: "button", "data-act": "delete", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "delete", reason: "" }), text: tr("Delete…") }));
  }
  kids.push(el("div", { class: "actions" }, btns));
  if (S.edit && (S.edit.kind === "delete" || S.edit.kind === "park")) {
    if (!sheetMode()) kids.push(stateForm(c));      // on a phone it opens as a panel instead
  } else if (!S.edit) {
    kids.push(formError());
  }
  return el("section", { class: "drawer-section review" }, kids);
}
// Set aside or delete, with a reason.
function stateForm(c) {
  const del = S.edit.kind === "delete";
  const input = el("input", { type: "text", id: "state-reason", maxlength: "300", value: S.edit.reason,
    placeholder: tr(del ? "Why delete it? E.g. test entry, not a client" : "Why is it set aside? E.g. client not reachable"),
    oninput: (e) => { S.edit.reason = e.target.value; } });
  return el("form", { class: "editor", onsubmit: (e) => { e.preventDefault();
    act("set_state", { state: del ? "deleted" : "parked", reason: S.edit.reason }, tr(del ? "Deleted." : "Set aside.")); } }, [
    el("label", { for: "state-reason", class: "lbl", text: tr("Reason") }), input,
    del ? el("p", { class: "hint", text: tr("Deleted records drop out of every list and figure. They can be restored.") }) : null,
    formError(),
    formButtons(tr(del ? "Delete…" : "Set aside…").replace("…", "")),
  ]);
}

/* ---------------------------------------------------------- card: identity */
// On a phone the status column folds under the field name, so rows that span
// the table span three columns, not four.
function fieldValues(c, field) {
  if (field === "name") return [c.name_colibri, c.name_marketing];
  if (field === "gender") return [c.gender_colibri ? fmtGender(c.gender_colibri) : "", c.gender_marketing ? fmtGender(c.gender_marketing) : ""];
  if (field === "dob") return [c.dob_colibri ? fmtDate(c.dob_colibri) : "", c.dob_marketing ? fmtDate(c.dob_marketing) : ""];
  return ["", ""];
}
function confirmedValue(c, field) {
  if (field === "name") return c.name_confirmed;
  if (field === "gender") return c.gender_confirmed ? fmtGender(c.gender_confirmed) : "";
  if (field === "dob") return c.dob_confirmed ? fmtDate(c.dob_confirmed) : "";
  if (field === "phone") return fmtPhone(c.phone_confirmed);
  return "";
}
// What a field holds: the value someone settled, else what sales (Colibri) has, else what the questionnaire gave.
function shownValue(c, field) {
  if (field === "phone") return confirmedValue(c, "phone") || fmtPhone(c.phone_colibri || c.phone_marketing || c.phone_telegram);
  const [a, b] = fieldValues(c, field);
  return confirmedValue(c, field) || a || b || "";
}
function rawValue(c, field) {
  if (field === "name") return c.name_confirmed || c.name_colibri || c.name_marketing || "";
  if (field === "gender") return c.gender_confirmed || c.gender_colibri || c.gender_marketing || "";
  if (field === "dob") return String(c.dob_confirmed || c.dob_colibri || c.dob_marketing || "").slice(0, 10);
  return "";
}
function fieldAction(c, field, flag) {
  if (!editable(c)) return null;
  if (S.edit && S.edit.kind === "field" && S.edit.field === field) return null;
  const has = !blank(shownValue(c, field));
  const preset = field === "phone" ? (flag === "gap" || flag === "none" ? phonePreset(c, flag) : "") : "value";
  return el("button", { class: "btn sm subtle", type: "button", disabled: S.busy ? true : null, "data-field": field,
    onclick: () => startEdit({ kind: "field", field, source: preset, value: field === "phone" ? "" : rawValue(c, field), basis: "" }), text: tr(has ? "Edit" : "Add") });
}
// dd.mm.yyyy on screen, ISO to the server.
function maskDmy(v) {
  const d = String(v || "").replace(/\D/g, "").slice(0, 8);
  return d.slice(0, 2) + (d.length > 2 ? "." + d.slice(2, 4) : "") + (d.length > 4 ? "." + d.slice(4) : "");
}
function dmyToIso(t) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(t || ""));
  if (!m) return null;
  const [dd, mm, yy] = [+m[1], +m[2], +m[3]];
  const x = new Date(Date.UTC(yy, mm - 1, dd));
  if (x.getUTCFullYear() !== yy || x.getUTCMonth() !== mm - 1 || x.getUTCDate() !== dd) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}
function isoToDmy(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}
function fieldForm(c, field, flag, meta) {
  const e = S.edit;
  const opts = [];
  const pick = (v) => { e.source = v; const other = $("#fe-other"); if (other) other.disabled = v !== "value"; };
  if (field === "phone") {
    opts.push(...phoneOptions(c, e, pick));
  } else {
    // one value, typed or corrected in place; where it first came from is not asked any more
    e.source = "value";
    let other;
    if (field === "gender") {
      other = el("select", { id: "fe-other", "aria-label": tr(FIELD_LABEL[field]), onchange: (ev) => { e.value = ev.target.value; } }, [
        el("option", { value: "", text: "—" }), el("option", { value: "F", text: tr("Female") }), el("option", { value: "M", text: tr("Male") })]);
      other.value = e.value || "";
    } else if (field === "dob") {
      // Typed as dd.mm.yyyy whatever the browser's language: a native date box
      // shows mm/dd/yyyy on an English browser, and opens a year-by-year wheel.
      other = el("input", { id: "fe-other", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "10",
        placeholder: tr("dd.mm.yyyy"), "aria-label": tr("Date of birth, dd.mm.yyyy"),
        value: e.text != null ? e.text : isoToDmy(e.value),
        oninput: (ev) => { const t = maskDmy(ev.target.value); if (t !== ev.target.value) ev.target.value = t;
          e.text = t; e.value = dmyToIso(t) || ""; } });
    } else {
      other = el("input", { id: "fe-other", type: "text", maxlength: "120", value: e.value || "", "aria-label": tr(FIELD_LABEL[field]),
        oninput: (ev) => { e.value = ev.target.value; } });
    }
    opts.push(el("div", { class: "opt other" }, [other]));
  }
  const bases = [
    radio("fe-basis", "client", e.basis === "client", tr("The client confirmed it"), (v) => { e.basis = v; }),
    radio("fe-basis", "delardi", e.basis === "delardi", tr("From our own records"), (v) => { e.basis = v; }),
  ];
  const submit = (ev) => {
    ev.preventDefault();
    if (field === "dob" && e.source === "value" && !blank(e.text) && !e.value) { formFail(tr("Enter the date as dd.mm.yyyy, for example 14.03.1988."), "fe-other"); return; }
    if (field === "name" && !/\p{L}[^]*\p{L}/u.test(String(e.value || ""))) { formFail(tr(ADD_NAME), "fe-other"); return; }      // the rule and the words of Add client (addclient.js)
    if (!e.source || (e.source === "value" && blank(e.value))) { formFail(tr(field === "phone" ? "Choose a value." : "Enter a value."), field === "phone" ? "fe-src" : "fe-other"); return; }
    if (field === "phone" && phoneTypedError(e)) { formFail(phoneTypedError(e), "fe-other"); return; }
    if (!e.basis) { formFail(tr("Say how you know."), "fe-basis"); return; }
    act("resolve_field", { field, source: e.source, value: e.source === "value" ? e.value : null, basis: e.basis }, tr("Saved."));
  };
  return el("form", { class: "editor", onsubmit: submit }, [
    el("fieldset", {}, [el("legend", { text: tr(field === "phone" ? "Which number is the main one?" : FIELD_LABEL[field]) }), ...opts]),
    el("fieldset", {}, [el("legend", { text: tr("How do you know?") }), ...bases]),
    formError(),
    formButtons(tr("Save")),
  ]);
}
function metaLine(meta) {
  if (!meta) return null;
  return el("span", { class: "by", text: tr("{by}, {d}", { by: who(meta.by) || "—", d: fmtDate(meta.at) }) });
}
// The client's details: one value for each field, edited in place. The side-by-side comparison of Colibri and the
// questionnaire was retired on 24 Nov 2026; both sources stay in the record and its history.
function sectionCompare(data) {
  const c = data.client, meta = data.field_meta || {};
  const rows = [];
  for (const field of ["name", "phone", "gender", "dob"]) {
    const flag = c[field + "_flag"] || "none", v = shownValue(c, field);
    rows.push(el("tr", { "data-row": field }, [
      el("th", { scope: "row", class: "f", text: tr(FIELD_LABEL[field]) }),
      el("td", { class: "v" }, [blank(v) ? el("span", { class: "muted", text: "—" }) : el("b", { text: v }),
        HUMAN_FLAGS.includes(flag) && meta[field] ? el("div", { class: "muted" }, [metaLine(meta[field])]) : null]),
      el("td", { class: "st" }, [fieldAction(c, field, flag)])]));
    if (S.edit && S.edit.kind === "field" && S.edit.field === field && !sheetMode()) {
      rows.push(el("tr", { class: "editor-row" }, [el("td", { colspan: "3" }, [fieldForm(c, field, flag, meta[field])])]));
    }
  }
  return el("section", { class: "drawer-section" }, [
    el("h3", { text: tr("Details") }),
    el("table", { class: "compare details" }, [el("tbody", {}, rows)]),
  ]);
}

/* -------------------------------------------------------- card: duplicates */
function mergeForm(c, other) {
  const e = S.edit;
  if (!e.keep) e.keep = e.keepWas = Number(other.lifetime_spend_uzs || 0) > Number(c.lifetime_spend_uzs || 0) ? "other" : "this";
  const keepId = e.keep === "this" ? c.client_id : other.client_id;
  const dropId = e.keep === "this" ? other.client_id : c.client_id;
  const reason = el("input", { type: "text", id: "merge-reason", maxlength: "300", value: e.reason || "",
    oninput: (ev) => { e.reason = ev.target.value; } });
  const pick = (v) => { e.keep = v; renderDrawer(); };
  // A merge cannot be undone from the page: the kit's confirm names what stays, what closes and where the purchases go
  // (Guideline v3, section 7). Its verb button is the muted red, as for anything that cannot be taken back.
  const ask = async () => {
    if (S.busy || e.asking) return;
    e.asking = true;
    const ok = await kitConfirm({ title: tr("Merge {drop} into {keep}?", { keep: keepId, drop: dropId }),
      body: tr("{drop} will be closed and its purchases moved to {keep}. This cannot be undone here.", { keep: keepId, drop: dropId }),
      changes: [{ label: tr("Stays"), becomes: keepId }, { label: tr("Closes"), becomes: dropId }, { label: tr("Purchases move"), was: dropId, becomes: keepId }],
      ok: tr("Merge"), cancel: tr("Cancel"), danger: true, lang: LANG });
    e.asking = false;
    if (!ok || S.locked || S.edit !== e) return;
    act("merge", { keep: keepId, drop: dropId, reason: e.reason }, tr("Merged. {id} now holds both records.", { id: keepId }));
  };
  return el("form", { class: "editor merge", onsubmit: (ev) => { ev.preventDefault(); ask(); } }, [
    sheetMode() ? null : el("h4", { text: tr("Merge two records") }),
    el("fieldset", {}, [el("legend", { text: tr("Which record should stay?") }),
      radio("merge-keep", "this", e.keep === "this", tr("This one ({id})", { id: c.client_id }), pick,
        el("span", { class: "muted", text: " · " + fmtUZS(c.lifetime_spend_uzs) })),
      radio("merge-keep", "other", e.keep === "other", tr("The other one ({id})", { id: other.client_id }), pick,
        el("span", { class: "muted", text: " · " + (other.display_name || "") + " · " + fmtUZS(other.lifetime_spend_uzs) })),
    ]),
    el("label", { for: "merge-reason", class: "lbl", text: tr("Note (optional)") }), reason,
    el("p", { class: "hint", text: tr("The kept record takes the other's purchases and fills its blanks from it. The other record is closed and points to the kept one. This cannot be undone here: if a merge was wrong, ask the administrator.") }),
    formError(),
    formButtons(tr("Merge…")),
  ]);
}
function dupCard(d) {
  return el("div", { class: "dup-card" }, [
    el("div", {}, [el("a", { href: "#" + d.client_id, text: d.client_id }), " · ", el("b", { text: d.display_name || tr("Unnamed record") })]),
    el("div", { class: "muted", text: [fmtUZS(d.lifetime_spend_uzs), d.last_purchase_at ? tr("Last {d}", { d: fmtDate(d.last_purchase_at) }) : null,
      d.client_owner ? who(d.client_owner) : null].filter(Boolean).join(" · ") }),
  ]);
}
// Merging two records is a deliberate step for a real duplicate. The queue of suggested duplicates ("same phone
// number") was retired on 24 Nov 2026.
function sectionDuplicates(data) {
  const c = data.client;
  if (!editable(c)) return null;
  const kids = [el("h3", { text: tr("Merge") })];
  const e = S.edit;
  if (e && e.kind === "lookup") {
    if (!sheetMode()) kids.push(lookupForm(c, e));
  } else if (e && e.kind === "merge") {
    if (!sheetMode()) kids.push(el("div", { class: "dup" }, [dupCard(e.peek), mergeForm(c, e.peek)]));
  } else {
    kids.push(el("button", { class: "btn sm subtle", type: "button", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "lookup", ref: "" }), text: tr("Merge with another record…") }));
  }
  return el("section", { class: "drawer-section dups" }, kids);
}

function lookupForm(c, e) {
  const input = el("input", { type: "text", id: "lookup-ref", placeholder: "DLD-0000", value: e.ref || "", maxlength: "8",
    autocapitalize: "characters", autocomplete: "off",
    oninput: (ev) => { e.ref = ev.target.value.toUpperCase().trim(); } });
  return el("form", { class: "editor", onsubmit: async (ev) => {
    ev.preventDefault();
    const ref = e.ref, visit = S.visit;
    if (e.looking === ref) return;                   // a second Enter while it is looked up
    e.looking = ref; S.formError = null;
    let r = null, err = null;
    try {
      r = whole(await call("peek", { id: ref }), "record");
      if (r.record.client_id === c.client_id) throw Object.assign(new Error(tr("Choose two different records.")), { status: 409, raw: "Choose two different records." });
    } catch (x) { err = x; }
    // cancelled, another client open, or another reference asked for: this answer is for nobody
    if (S.locked || S.visit !== visit || S.edit !== e || e.looking !== ref) return;
    e.looking = null;
    if (e.ref !== ref) return;                       // typed on meanwhile: the next Look up asks for that one
    if (err) { formFail(err.message, refusedAt(e, err)); return; }
    S.edit = { kind: "merge", other: r.record.client_id, peek: r.record, keep: "", reason: "", looked: true };
    renderDrawer();
  } }, [
    el("label", { for: "lookup-ref", class: "lbl", text: tr("Reference of the other record") }), input,
    formError(), formButtons(tr("Look up")),
  ]);
}

/* -------------------------------------------------------- card: commercial */
function kv(label, value, extra) {
  return el("div", {}, [el("dt", { text: label }), el("dd", {}, [blank(value) ? "—" : String(value), extra || null])]);
}
function reasonText(r) {
  const s = String(r || "").replace(/^rule:\s*/, "").replace(/^manual:?\s*/, "");
  const known = { "balanced by spend": "Balanced by spend", "lapsed or dormant — shared win-back list": "Lapsed or dormant — shared win-back list",
    "continuity — this rep has served the client before": "Continuity — this rep has served the client before" };
  if (known[s.toLowerCase()]) return tr(known[s.toLowerCase()]);
  if (/^manual/.test(String(r || ""))) return tr("Manual") + (s ? ": " + s : "");
  return sentence(s);
}
function ownerEditor(c) {
  const e = S.edit;
  const reps = ((S.ref && S.ref.sales_reps) || []).filter((r) => r.active);
  const sel = el("select", { id: "owner-new", onchange: (ev) => { e.owner = ev.target.value; } },
    [el("option", { value: "", text: "—" })].concat(reps.map((r) => el("option", { value: r.label, text: who(r.label) }))));
  sel.value = e.owner || "";
  const reason = el("input", { type: "text", id: "owner-reason", maxlength: "300", value: e.reason || "",
    oninput: (ev) => { e.reason = ev.target.value; } });
  return el("form", { class: "editor", onsubmit: (ev) => { ev.preventDefault();
    if (!e.owner) { formFail(tr("Choose a current sales rep or the shared list."), "owner-new"); return; }
    act("assign_owner", { owner: e.owner, reason: e.reason }, tr("Saved.")); } }, [
    el("label", { for: "owner-new", class: "lbl", text: tr("New owner") }), sel,
    el("label", { for: "owner-reason", class: "lbl", text: tr("Why? (optional)") }), reason,
    formError(), formButtons(tr("Save")),
  ]);
}
function sectionCommercial(c) {
  const ownerKids = [];
  if (c.record_type === "prospect") {
    ownerKids.push(el("p", { class: "muted", text: c.in_telegram && !c.in_marketing && !c.in_colibri
      ? tr("A Telegram lead: no purchase on record in Colibri.")
      : tr("A prospect: completed the questionnaire but has no purchase on record in Colibri.") }));
  }
  const owner = blank(c.client_owner) ? "—" : who(c.client_owner) + (ownerHasLeft(c.client_owner, c.owner_active) ? " (" + tr("has left") + ")" : "");
  const repActive = (label) => ((S.ref && S.ref.sales_reps) || []).some((r) => r.label === label && r.active);
  const previous = !blank(c.historic_owner) && c.historic_owner !== c.client_owner
    ? who(c.historic_owner) + (ownerHasLeft(c.historic_owner, repActive(c.historic_owner)) ? " (" + tr("has left") + ")" : "") : "";
  const how = blank(c.assigned_owner) ? "" : [
    blank(c.assignment_reason) ? tr("Assigned") : reasonText(c.assignment_reason),
    [who(c.assigned_by), c.assigned_at ? fmtDate(c.assigned_at) : ""].filter(Boolean).join(", "),
  ].filter(Boolean).join(" · ");
  const editingOwner = S.edit && S.edit.kind === "owner";
  const changeBtn = editable(c) && !editingOwner
    ? el("button", { class: "btn sm subtle inline-btn", type: "button", disabled: S.busy ? true : null,
        onclick: () => startEdit({ kind: "owner", owner: "", reason: "" }), text: tr("Change owner") }) : null;
  const purchases = c.record_type === "prospect" ? [] : [
    el("div", {}, [el("dt", { text: tr("Lifetime spend") }), el("dd", { title: fullUZS(c.lifetime_spend_uzs), text: fmtUZS(c.lifetime_spend_uzs) + " UZS" })]),
    kv(tr("Purchase occasions"), c.purchase_occasions),
    kv(tr("Items bought"), c.items_bought),
    kv(tr("First purchase"), fmtDate(c.first_purchase_at)),
    kv(tr("Last purchase"), fmtDate(c.last_purchase_at)),
    kv(tr("ABC class"), c.abc_class),
    kv(tr("Segment"), trv(c.rfm_segment)),
    kv(tr("Lifecycle"), trv(c.lifecycle_status)),
  ];
  return el("section", { class: "drawer-section" }, [
    el("h3", { text: tr(c.record_type === "prospect" ? "Purchases" : "Commercial") }),
    ...ownerKids,
    el("dl", { class: "kv" }, [
      ...purchases,
      kv(tr("Owner"), owner, changeBtn),
      how ? kv(tr("How assigned"), how) : null,
      previous ? kv(tr("Previous owner"), previous) : null,
      c.record_type === "prospect" ? null : kv(tr("Sales people seen"), c.advisors_seen),
      kv(tr("Related party"), c.related_party ? tr("Yes — kept out of retail figures") : tr("No")),
    ]),
    editingOwner && !sheetMode() ? ownerEditor(c) : null,
  ]);
}

/* ----------------------------------------------------------- card: contact */
function sectionContact(c) {
  const e = S.edit && S.edit.kind === "contact" ? S.edit : null;
  const kids = [el("h3", {}, [tr("Contact"),
    editable(c) && !e ? el("button", { class: "btn sm subtle aside-btn", type: "button", disabled: S.busy ? true : null,
      onclick: () => startEdit({ kind: "contact", ...contactValues(c) }), text: tr("Edit") }) : null])];
  if (!e || sheetMode()) {
    kids.push(el("dl", { class: "kv" }, [
      kv(tr("Do not contact"), c.do_not_contact ? tr("Yes") : tr("No"), c.do_not_contact ? dncChip() : null),
      kv(tr("Contact note"), c.contact_note),
      kv(tr("Referred by"), c.referred_by),
    ]));
    return el("section", { class: "drawer-section contact-sec" }, kids);
  }
  kids.push(contactForm(c, e));
  return el("section", { class: "drawer-section contact-sec" }, kids);
}
function contactForm(c, e) {
  return el("form", { class: "editor", onsubmit: (ev) => { ev.preventDefault();
    act("set_contact", { do_not_contact: e.dnc, contact_note: e.note, referred_by: e.ref }, tr("Saved.")); } }, [
    el("label", { class: "opt check" }, [
      el("input", { type: "checkbox", id: "dnc", checked: e.dnc ? true : null, onchange: (ev) => { e.dnc = ev.target.checked; } }),
      el("span", { text: tr("The client has asked not to be contacted") })]),
    el("label", { for: "contact-note", class: "lbl", text: tr("Contact note") }),
    el("input", { type: "text", id: "contact-note", maxlength: "300", value: e.note, placeholder: tr("E.g. calls only after 18:00, prefers Telegram"),
      oninput: (ev) => { e.note = ev.target.value; } }),
    el("label", { for: "referred-by", class: "lbl", text: tr("Referred by") }),
    el("input", { type: "text", id: "referred-by", maxlength: "120", value: e.ref, placeholder: tr("A client reference or a name"),
      oninput: (ev) => { e.ref = ev.target.value; } }),
    formError(), formButtons(tr("Save")),
  ]);
}

/* ----------------------------------------------------- card: questionnaire */
function sectionQuestionnaire(c) {
  if (c.added_by_hand) {
    return el("section", { class: "drawer-section" }, [
      el("h3", { text: tr("Added to the file by hand") }),
      el("dl", { class: "kv" }, [
        kv(tr("How we met"), blank(c.how_met) ? "" : tr(c.how_met)),
        kv(tr("Added"), c.assigned_by ? tr("Added by {by}, {d}", { by: who(c.assigned_by), d: fmtDate(c.created_at) })
          : tr("Added by the team, {d}", { d: fmtDate(c.created_at) })),
      ]),
      el("p", { class: "note", text: tr("Not in the questionnaire. This record was added by the team at the counter.") }),
    ]);
  }
  if (!c.in_marketing) {
    return el("section", { class: "drawer-section" }, [
      el("h3", { text: tr("Questionnaire") }),
      el("p", { class: "muted", text: tr(c.in_colibri ? "Not in the questionnaire. Everything above comes from Colibri alone." : "Not in the questionnaire.") }),
    ]);
  }
  const mappedKV = (label, col) => {
    const raw = c[col];
    if (blank(raw)) return kv(label, "");
    const m = mappedValue(MAPPED[col], raw);
    const tag = m ? "→ " + m.db_value : tr("→ not mapped yet");
    return kv(label, raw, el("span", { class: "mapped", text: tag }));
  };
  const channel = mappedValue("contact_channel", c.channel_raw);
  const consent = channel && !blank(channel.extra) ? tr(channel.extra) : (blank(c.channel_raw) ? "" : tr("Not stated"));
  return el("section", { class: "drawer-section" }, [
    el("h3", {}, [tr("Questionnaire"), el("span", { class: "aside", text: tr("submitted {d}", { d: fmtDateTime(c.form_submitted_at) }) })]),
    el("dl", { class: "kv" }, [
      kv(tr("Patronymic"), c.patronymic),
      kv(tr("Email or handle"), c.email),
      mappedKV(tr("Preferred channel"), "channel_raw"),
      kv(tr("Marketing consent"), consent),
      mappedKV(tr("Buying for"), "purchase_for_raw"),
      mappedKV(tr("How they heard of us"), "awareness_source_raw"),
      mappedKV(tr("Would buy online"), "online_interest_raw"),
      mappedKV(tr("Brand preference"), "brand_preference_raw"),
      kv(tr("Duplicate form"), c.form_duplicate ? tr("Yes — submitted more than once") : tr("No")),
    ]),
  ]);
}

/* --------------------------------------------------------- card: purchases */
// See sectionPurchasesFloor() in the floor module: brands and categories, and
// a brand filter on the lines.

/* ------------------------------------------------------------- card: notes */
function eventText(e) {
  const tg = tgEventText(e) || personalEventText(e);
  if (tg) return tg;
  const f = e.field && FIELD_LABEL[e.field] ? tr(FIELD_LABEL[e.field]) : e.field;
  switch (e.action) {
    case "field_resolved": {
      const [basis, source] = String(e.note || "").split(":");
      const how = [basis === "client" ? tr("the client confirmed it") : basis === "delardi" ? tr("from our own records") : "",
        source === "colibri" ? tr("from Colibri") : source === "marketing" ? tr("from the questionnaire") : source === "telegram" ? tr("from Telegram")
          : source === "value" ? tr("typed in") : ""]
        .filter(Boolean).join(", ");
      const val = e.field === "gender" ? fmtGender(e.new_value) : e.field === "dob" ? fmtDate(e.new_value)
        : e.field === "phone" ? (phoneParts(e.new_value) ? fmtPhone(e.new_value) : "") : e.new_value;
      return [el("b", { text: tr("{field} confirmed", { field: f }) + (val ? ": " : ". ") }), val ? "“" + val + "”. " : "", how ? sentence(how) + "." : ""];
    }
    case "field_reset": return [el("b", { text: tr("{field} handed back to the automatic comparison", { field: f }) + "." })];
    case "single_source_accepted":
      return [el("b", { text: tr("Accepted as held by one source") + ": " }),
        String(e.new_value || "").split(",").filter(Boolean).map((x) => tr(FIELD_LABEL[x] || x)).join(", ") + "."];
    case "state_changed": {
      const m = { confirmed: "Marked as checked.", parked: "Set aside.", deleted: "Deleted.",
        open: e.old_value === "deleted" ? "Restored." : "Reopened." };
      return [el("b", { text: tr(m[e.new_value] || e.new_value) + (e.note ? " " : "") }), e.note || ""];
    }
    case "owner_assigned":
      return [el("b", { text: tr("Owner assigned") + ". " }),
        (e.old_value || e.new_value) ? el("span", { class: "move", text: (who(e.old_value) || "—") + " → " + (who(e.new_value) || "—") + ". " }) : null,
        e.note || ""];
    case "do_not_contact_set":
      return [el("b", { text: tr(e.new_value === "true" ? "Do not contact: on" : "Do not contact: off") + (e.note ? ". " : ".") }), e.note || ""];
    case "contact_note_set": return [el("b", { text: tr("Contact note changed") + (e.new_value ? ": " : ".") }), e.new_value || ""];
    case "referred_by_set": return [el("b", { text: tr("Referred by changed") + (e.new_value ? ": " : ".") }), e.new_value || ""];
    case "note": return [el("b", { text: tr("Note") + ". " }), e.note || ""];
    case "created_by_hand":
      return [el("b", { text: tr("Added to the file by hand") + ". " }),
        e.note ? tr("How we met") + ": " + tr(e.note) + "." : ""];
    case "duplicate_cleared": return [el("b", { text: tr("Not the same person as {id}", { id: e.new_value }) + "." })];
    case "merged_into": return [el("b", { text: tr("Merged into {id}", { id: e.new_value }) + ". " }), e.note && !/^Same person as/.test(e.note) ? e.note : ""];
    case "merged_from": return [el("b", { text: tr("Merged {id} into this record", { id: e.new_value }) + ". " }), e.note || ""];
    case "duplicate_suspect": return [el("b", { text: tr("Possible duplicate") + ". " }), e.note || ""];
    case "name_carries_note": return [el("b", { text: tr("Name field carries a note") + ". " }), e.note || ""];
    case "related_party_set": return [el("b", { text: tr("Marked as related party") + ". " }), e.note || ""];
    case "class_changed": {
      const k = e.field === "abc_class" ? "ABC class {a} → {b}" : e.field === "lifecycle_status" ? "Lifecycle {a} → {b}" : "Segment {a} → {b}";
      return [el("b", { text: tr(k, { a: trv(e.old_value), b: trv(e.new_value) }) + ". " }),
        /^Retail re-cut/.test(e.note || "") ? tr("Retail re-cut: ABC is now calculated without the related parties.") : ""];
    }
    // Phase 4: the monthly Colibri refresh.
    case "created_by_import": return [el("b", { text: tr("Created by the Colibri refresh") + ". " }), refreshPeriod(e.note)];
    case "purchases_imported":
      return [el("b", { text: tr("Purchase lines added by the Colibri refresh: {n}", { n: e.new_value || "—" }) + ". " }), refreshPeriod(e.note)];
    case "became_client": return [el("b", { text: tr("First purchase in Colibri: now a client") + ". " }), refreshPeriod(e.note)];
    case "colibri_changed": {
      if (e.field === "phone") return [el("b", { text: tr("Phone number changed in Colibri") + ". " }),
        phoneParts(e.old_value) || phoneParts(e.new_value) ? el("span", { class: "move", text: (fmtPhone(e.old_value) || "—") + " → " + (fmtPhone(e.new_value) || "—") + ". " }) : null,
        refreshPeriod(e.note)];
      const v = (x) => e.field === "gender" ? fmtGender(x) : e.field === "dob" ? fmtDate(x) : (blank(x) ? "—" : x);
      return [el("b", { text: tr("{field} changed in Colibri", { field: e.field === "patronymic" ? tr("Patronymic") : f }) + ": " }),
        el("span", { class: "move", text: v(e.old_value) + " → " + v(e.new_value) + ". " }), refreshPeriod(e.note)];
    }
    case "import_undone": return [el("b", { text: tr("A Colibri refresh was undone; this record is back as it was") + "." })];
    default: return [el("b", { text: e.action + ". " }), e.note || ""];
  }
}
// "Colibri refresh, 01.01.2026–02.09.2026." → the period, in the page's language.
function refreshPeriod(note) {
  const m = /(\d\d)\.(\d\d)\.(\d{4})–(\d\d)\.(\d\d)\.(\d{4})/.exec(String(note || ""));
  if (!m) return "";
  return tr("Exports for {a} – {b}.", { a: fmtDate(m[3] + "-" + m[2] + "-" + m[1]), b: fmtDate(m[6] + "-" + m[5] + "-" + m[4]) });
}
function sectionEvents(data) {
  const c = data.client;
  const ev = (data.events || []).filter((e) => e.client_id);
  const e = S.edit && S.edit.kind === "note" ? S.edit : null;
  const kids = [el("h3", { text: tr("Notes and history") })];
  if (editable(c) || (canEdit() && c.record_state !== "merged")) {
    if (e && !sheetMode()) kids.push(noteForm(e));
  }
  if (ev.length) {
    kids.push(el("ul", { class: "events" }, ev.map((x) => el("li", {}, [
      el("span", { class: "when", text: fmtDateTime(x.at) + " · " + (x.actor === "system" ? tr(x.action === "class_changed" ? "automatic recalculation" : TG_SYSTEM_ACTIONS.includes(x.action) ? "from the Telegram chats" : "flagged at load") : who(x.actor)) }),
      ...eventText(x),
    ]))));
  }
  if (kids.length === 1) return null;
  return el("section", { class: "drawer-section" }, kids);
}

function noteForm(e) {
  return el("form", { class: "editor", onsubmit: (x) => { x.preventDefault(); act("add_note", { note: e.note }, tr("Saved.")); } }, [
    el("label", { for: "note-text", class: "lbl", text: tr("Add a note") }),
    el("textarea", { id: "note-text", rows: "4", maxlength: "1000", placeholder: tr("E.g. called, will visit on Saturday"), value: e.note || "",
      oninput: (x) => { e.note = x.target.value; } }, []),
    formError(), formButtons(tr("Add note")),
  ]);
}

function renderDrawer() {
  const d = $("#drawer");
  if (!S.cardId) return;
  if (!S.cardTab) S.cardTab = defaultCardTab();
  // the page scrolls with the window: a redraw of the same tab keeps the place
  const keepScroll = d.dataset.tab === S.cardTab && d.dataset.id === S.cardId ? window.scrollY : null;
  // the same page and form drawn again: the cursor stays, and a phone's panel stays scrolled
  const same = S.edit === S.drawn && d.dataset.id === S.cardId, caret = same ? caretNow(document.activeElement, "#drawer") : null;
  const panel = same && d.querySelector(".sheet-body"), down = panel ? panel.scrollTop : 0;
  S.drawn = S.edit;
  d.style.minHeight = d.offsetHeight + "px";        // no jump while it is redrawn
  d.innerHTML = "";
  const back = el("button", { class: "btn card-back", type: "button", id: "card-back", onclick: cardBack },
    [el("span", { "aria-hidden": "true", text: "←" }), kitBackHere() ? kitBackLabel(LANG) : tr("Back")]);
  const data = S.card, c = data && data.client;
  const q = data && data.queue;
  // the head is one band: Back and the number with the actions, then the name and its chips beside the figures
  const acts = data ? headActions(data) : null;
  const head = el("div", { class: "drawer-head" }, [
    el("div", { class: "head-bar" + (kitBackHere() ? " xt" : "") }, [back,
      el("div", { class: "eyebrow", text: eyebrowText(c) }),
      isPhone() ? null : acts,
      el("div", { class: "head-btns" }, [discreetBtn("btn subtle icon-btn in-card")])]),
    el("div", { class: "head-main" }, [
      el("div", { class: "head-id" }, [
        el("h2", { id: "drawer-title", tabindex: "-1", text: c ? bestName(c) : (S.cardError ? tr("Could not open this record") : tr("Loading…")) }),
        c ? el("div", { class: "chips" }, [
          q && ["lead", "merged", "deleted"].includes(q.review_status) ? statusChip(q) : null,
          c.abc_class ? chip({ glyph: "▪", tone: "" }, tr("Class {c}", { c: c.abc_class })) : null,
          c.lifecycle_status ? chip({ glyph: "•", tone: "" }, tr(c.lifecycle_status)) : null,
          c.related_party ? chip({ glyph: "◇", tone: "" }, tr("Related party"), "dashed") : null,
          c.do_not_contact ? dncChip() : null,
        ]) : null,
      ]),
      data ? headFigures(data) : null,
    ]),
    isPhone() ? acts : null,
  ]);
  const body = el("div", { class: "drawer-body" + (S.busy ? " busy" : ""), id: "card-panel", role: data ? "tabpanel" : null });
  let foot = null;
  if (S.cardError) body.append(el("p", { class: "err-box", text: S.cardError }),
    el("div", { class: "actions", style: "justify-content: center" }, [el("button", { class: "btn", type: "button", onclick: () => openCard(S.cardId, "replace"), text: tr("Try again") })]));
  else if (!data) body.appendChild(el("div", { class: "drawer-loading", text: tr("Loading the record…") }));
  else {
    const t = S.cardTab;
    if (t === "overview") {
      body.append(...sectionOverview(data));        // overview.js
    } else if (t === "purchases") {
      body.append(sectionPurchasesFloor(data));
      const ms = sectionMissed(data); if (ms) body.append(ms);
    } else if (t === "cleanup") {
      body.append(sectionReview(data));
      const sg = sectionTgSuggest(data); if (sg) body.append(sg);
      body.append(sectionCompare(data));
      const dups = sectionDuplicates(data); if (dups) body.appendChild(dups);
    } else {
      const e = sectionEvents(data);
      body.appendChild(e || el("section", { class: "drawer-section" }, [el("h3", { text: tr("Notes and history") }),
        el("p", { class: "muted", text: tr("No notes yet.") })]));
    }
    foot = cardFoot(data);                          // a phone's bar: Log contact and Add note
  }
  d.append(head);
  if (data) d.append(cardTabs(data));
  d.append(body);
  if (foot) d.append(foot);
  if (data && sheetMode()) d.append(...renderSheet(data));   // a phone's forms open as a panel from the bottom
  d.dataset.tab = S.cardTab; d.dataset.id = S.cardId;
  d.classList.add("open"); d.setAttribute("aria-hidden", "false");
  d.setAttribute("aria-busy", S.busy ? "true" : "false");
  syncCardPage();
  d.style.minHeight = "";
  if (keepScroll !== null) window.scrollTo(0, keepScroll);
  // while it is being saved the form takes no typing; its own buttons say so
  const form = S.edit && S.edit.saving && d.querySelector("form.editor");
  if (form) for (const n of form.children) if (!n.classList.contains("form-actions")) n.inert = true;
  const sheet = d.querySelector(".sheet");
  if (sheet && down) sheet.querySelector(".sheet-body").scrollTop = down;
  if (caret) putCaret(caret);
  formLineOff(); toastPlace();
  placeError(d);
  if (sheet) { if (!sheet.contains(document.activeElement)) { const f = sheet.querySelector("input:not([type=radio]):not([disabled]), textarea, select, input[type=radio], .close"); if (f) f.focus(); } }
  else if (!d.contains(document.activeElement) && !(document.activeElement && document.activeElement.closest && document.activeElement.closest("header.kit-head, .top"))) {
    const h = $("#drawer-title"); if (h) h.focus({ preventScroll: true });   // a page just opened: its title has the focus
  }
}
// Escape closes a form open on the client's page (the page itself is left by Back). Keyboard focus stays inside a
// phone's panel while one is open.
document.addEventListener("keydown", (e) => {
  if (document.querySelector("#kit-menu") || kitDlgOpen()) return;   // the kit's menu or a question is open over it: its keys are its own
  if (e.key === "Escape" && S.navOpen) { e.preventDefault(); closeNav(); return; }
  if (e.key === "Escape" && S.cardId && S.edit && !S.busy) { e.preventDefault(); closeEditAsk(); return; }
  if (e.key !== "Tab" || !S.cardId) return;
  const d = $("#drawer .sheet");
  if (!d) return;
  const focusables = [...d.querySelectorAll("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
    .filter((n) => !n.disabled && n.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0], last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (!d.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
});

/* -------------------------------------------------------------------- gate */
// Only when locked: this function runs on every redraw, and the home page must not be handed an open page. The tool has
// no passcode of its own: signing in is the home page's job (ui/hub.js).
function renderGate() { if (S.locked) kitHubGate(TOOL_ID); }
function lockDown() {
  ++listSeq; S.loading = false; // invalidate reads issued before this lock
  ++insSeq; S.insLoading = false;
  const stay = $("#toast-stay");
  if (stay) { stay.remove(); toastPlace(); }
  if (S.add) closeAddClient(true);
  if (S.exp) { S.exp.busy = false; closeExport(true); }      // a file being made is not saved after it (export.js)
  S.session = null;
  store(SESSION_KEY, "");
  pref(IDLE_KEY, null);
  S.locked = true;
  S.ref = null; S.stats = null; S.rows = skeleton(); S.total = 0;
  S.ins = null; S.insError = null; ckForget();
  S.recentRows = null;
  kitMenuClose();
  if (S.navOpen) closeNav(true);
  if (S.cardId) closeCard(true);
  S.ov = [];
  // The address is cleared where the page stays on screen. When the page is handed to the home page's sign-in it is
  // kept, so the home page can bring the person back to the open card (ui/hub.js passes it as `at`).
  if (location.hash && !kitHubOn()) { try { history.replaceState(null, "", baseUrl()); } catch (e) { /* ignore */ } }
  renderAll();
}
// The person pressed Lock: the open card's address is cleared here, and the hand-over to the home page carries no place
// (the idle lock and a 401 keep it, so the home page can bring the person back to the card).
function lockNow() {
  kitHubNoPlace();
  if (location.hash) { try { history.replaceState(null, "", baseUrl()); } catch (e) { /* ignore */ } }
  lockDown(); toast(tr("Locked."));
}

/* -------------------------------------------------------------------- init */
function renderAll() {
  if (S.add) renderAddClient();                    // the add form follows the language
  if (S.exp) renderExport();                       // and so does the download dialog
  const app = $("#app");
  document.documentElement.lang = LANG;
  document.title = "Delardi " + toolName(true);
  app.innerHTML = "";
  app.className = S.locked ? "gated" : "";
  if (S.locked || !kitDlgOpen()) app.setAttribute("aria-hidden", S.locked ? "true" : "false");   // an open kit dialog keeps it hidden
  const phone = isPhone();
  // The kit's bar on every size; under it the views as tabs, except on a phone, where they live in the menus.
  const header = (extra) => el("div", { class: "top" }, [renderHeader(), phone ? null : renderViews(), ...(extra || [])]);
  if (S.view === "insights" && !S.locked) {
    app.append(header(), el("main", {}, [el("div", { class: "ins", id: "ins-host" })]));
    renderInsights();
    if (!S.ins && !S.insLoading) loadInsights();
  } else if (S.view === "cockpit" && !S.locked) {
    app.append(header(), el("main", {}, [el("div", { class: "ins ck", id: "cockpit-host" })]));
    renderCockpit();
    if (!S.ck) loadCockpit();
  } else if (phone) {
    app.append(
      header(),
      el("main", {}, [
        renderToolbar(),
        el("div", { class: "quick", id: "quick-host" }),
        el("div", { class: "counts", id: "counts-host" }),
        el("div", { class: "list-wrap", id: "list-host" }),
      ]),
    );
    renderQuick();
    renderCounts();
    renderListHost();
  } else if (isTouch()) {
    // iPad: the counts scroll with the page, so the pinned header stays small.
    app.append(
      header(),
      el("main", {}, [el("div", { class: "scoreboard in-main", id: "scoreboard" }), el("div", { class: "progress", id: "progress" }), renderToolbar(),
        el("div", { class: "quick", id: "quick-host" }), el("div", { class: "list-wrap", id: "list-host" })]),
    );
    renderScoreboard();
    renderProgress();
    renderQuick();
    renderPills();
    renderListHost();
    syncSticky();
  } else {
    app.append(
      header([el("div", { class: "scoreboard", id: "scoreboard" })]),
      el("main", {}, [el("div", { class: "progress", id: "progress" }), renderToolbar(),
        el("div", { class: "quick", id: "quick-host" }), el("div", { class: "list-wrap", id: "list-host" })]),
    );
    renderScoreboard();
    renderProgress();
    renderQuick();
    renderPills();
    renderListHost();
    syncSticky();
  }
  if (S.navOpen) renderNav();
  syncCardPage();
  renderGate();
}
function restoreSession() {
  kitHubAdopt(TOOL_ID, SESSION_KEY, { local: true, idleKey: IDLE_KEY, active: activeNow });   // the home page's sign-in, taken as this tool's own (ui/hub.js)
  try {
    const raw = store(SESSION_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s && s.token && new Date(s.expires_at).getTime() > Date.now()) S.session = s;
  } catch (e) { /* ignore */ }
}

(async function boot() {
  kitBackHere();   // ui/back.js: opened from another tool's page? Read before anything changes the address or the history
  S.cameBack = kitBackReturned();   // Back from a page of another tool that a client's page opened (openFromHash)
  document.documentElement.lang = LANG;
  kitUnsaved(typingDirty);                          // ui/unsaved.js: the browser warns on close; every way out asks
  S.view = viewFromUrl();
  restoreSession();
  // A phone or iPad left unused past the idle lock goes back to the home page's sign-in,
  // even if the page was closed in between.
  if (S.session && idleExpiredOnOpen()) { S.session = null; store(SESSION_KEY, ""); pref(IDLE_KEY, null); }
  if (S.session) {
    S.booting = true;
    try { await loadAll(); S.locked = false; }
    catch (e) {
      // Refused: sign in again. No connection: keep the session and try again when it is back.
      if (e.status || !S.offline) { S.session = null; store(SESSION_KEY, ""); }
    }
    S.booting = false;
  }
  if (S.locked) S.rows = skeleton();
  renderAll();
  renderNet();
  if (!S.locked) activeNow();
  openFromHash();
  noteHere();
})();

