/* Delardi Labels — words.js
   The language: English is written in the code; Russian comes from this table, keyed by the English. Anything missing from
   the table simply shows in English. And how a day is written. (The words on a tag are Russian whatever the page's
   language: tagwords.js.) */
const RU = {
  "Tags": "Бирки",
  "Locked.": "Заблокировано.",
  "This account does not have access to Labels.": "У этой учётной записи нет доступа к «Биркам».",
  "That session is not valid. Enter your passcode again.": "Сеанс недействителен. Введите код доступа ещё раз.",
  "Your session has expired. Enter your passcode again.": "Сеанс истёк. Введите код доступа ещё раз.",
  "Something went wrong on the server.": "Ошибка на сервере.",
  "No connection. Check the Wi-Fi and try again.": "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.",
  "The server did not answer. Try again.": "Сервер не ответил. Попробуйте ещё раз.",
  "Request failed ({n})": "Запрос не выполнен ({n})",
  "Try again": "Повторить", "Loading…": "Загружаем…",
  "Could not open Labels.": "Не удалось открыть «Бирки».",
  "Could not load the list.": "Не удалось загрузить список.",
  // what to show
  "Filters": "Фильтры", "Show": "Показать",
  "No tag yet": "Без бирки", "Price changed": "Цена изменилась", "All in store": "Все в магазине",
  "Brand": "Бренд", "All brands": "Все бренды",
  "Arrival": "Поступление", "All arrivals": "Все поступления", "No arrival date": "Без даты поступления", "no date": "без даты",
  "{n} without a tag": "{n} без бирки",
  "Search": "Поиск", "Serial, article, code or barcode": "Серийный №, артикул, код или штрихкод",
  // the list
  "All shown": "Все показанные", "Choose {x}": "Выбрать: {x}",
  "Article": "Артикул", "Serial": "Серийный №", "Name": "Название", "Price, so'm": "Цена, сум", "Arrived": "Поступило", "State": "Статус", "Tag": "Бирка",
  "so'm": "сум", "No price yet": "Цены нет",
  "In stock": "В наличии", "Reserved": "В резерве", "Marketing": "Маркетинг", "Damaged": "Повреждено",
  "Printed": "Напечатана",
  "Showing the first {n} of {total}. Choose a brand or an arrival, or search.": "Показаны первые {n} из {total}. Выберите бренд или поступление либо воспользуйтесь поиском.",
  "No pieces found.": "Изделия не найдены.",
  // what is chosen, and the layout
  "Chosen": "Выбрано", "Nothing chosen": "Ничего не выбрано", "{n} chosen": "Выбрано: {n}", "Clear": "Сбросить",
  "Preview and print": "Просмотр и печать", "Preview": "Просмотр",
  "Layout": "Макет",
  // the preview and the print
  "Back": "Назад", "Print": "Печать",
  "Choose the printer \"{p}\" in the print window. Printing is done on the PC with the tag printer.": "В окне печати выберите принтер «{p}». Печать выполняется на компьютере с принтером бирок.",
  "Notes": "Замечания", "No tag to print.": "Печатать нечего.",
  "Too many tags": "Слишком много бирок", "A print takes up to 500 tags. {n} are chosen.": "За один раз печатается до 500 бирок. Выбрано: {n}.",
  // what the drawing notes of a tag (tagdraw.js), and of a piece that is not drawn
  "No word for the material \"{m}\".": "Нет слова для материала «{m}».",
  "No price on file.": "Цена не указана.",
  "Too long for the tag, cut short: \"{t}\".": "Не помещается на бирке, сокращено: «{t}».",
  "Not a valid tag code, left out.": "Код бирки неверный, бирка пропущена.",
  "No longer in store, left out.": "Изделия больше нет в магазине, бирка пропущена.",
  "Could not read the pieces. Try again.": "Не удалось прочитать данные изделий. Попробуйте ещё раз.",
  // the question after a print, and the record
  "Did the tags print?": "Бирки напечатались?", "Only what you confirm is recorded.": "Записывается только то, что вы подтвердите.",
  "Yes, all {n}": "Да, все {n}", "Yes": "Да", "Not all": "Не все", "No": "Нет",
  "Which tags printed?": "Какие бирки напечатались?", "Untick the tags that did not print.": "Снимите отметку с бирок, которые не напечатались.",
  "Record the ticked ones": "Записать отмеченные", "Recording…": "Записываем…", "{n} recorded.": "Записано: {n}.",
  // a record that did not go through, and one that was refused because a piece is no longer on file as it was drawn
  "The record is not confirmed": "Запись не подтверждена", "Try again. The same print is never recorded twice.": "Попробуйте ещё раз. Одна печать не записывается дважды.",
  "Leave unrecorded": "Оставить без записи", "These tags may not be recorded. Check the list.": "Возможно, эти бирки не записаны. Проверьте список.",
  "Some tags cannot be recorded": "Некоторые бирки нельзя записать", "These tags cannot be recorded": "Эти бирки нельзя записать",
  "No longer on file with this code.": "В базе больше нет с этим кодом.",
  "The ticked tags can still be recorded, there is no need to print them again.": "Отмеченные бирки можно записать, печатать их заново не нужно.",
  // a print that was not confirmed before the page locked, said at the next start: one tag, or several
  "A print of {n} was not confirmed before the page locked, so it is not on record. If the tag came out, this piece still reads \"{state}\".": "Печать ({n}) не была подтверждена до блокировки страницы, поэтому она не записана. Если бирка напечаталась, у этого изделия по-прежнему указано «{state}».",
  "A print of {n} was not confirmed before the page locked, so it is not on record. If the tags came out, these pieces still read \"{state}\".": "Печать ({n}) не была подтверждена до блокировки страницы, поэтому она не записана. Если бирки напечатались, у этих изделий по-прежнему указано «{state}».",
  // the rest of what the service can refuse with (qa/words.js reads the list from the database functions and labels-api)
  "That is not a tag layout.": "Такого макета бирки нет.",
  "A batch takes 1 to 500 tags.": "За один раз записывается от 1 до 500 бирок.",
  "A read takes 1 to 500 pieces.": "За один раз читается до 500 изделий.",
  "A tag code is 12 digits.": "Код бирки состоит из 12 цифр.",
  "A piece in this batch is not on file with that code. Load the list again.": "Одного из изделий нет в базе с таким кодом. Загрузите список заново.",
  "That is not a valid batch reference.": "Страница отправила неверный запрос: номер печати.",
  "That is not a valid piece reference.": "Страница отправила неверный запрос: номер изделия.",
  "A piece must be an object.": "Страница отправила неверный запрос: изделие.",
  "Each piece needs price_uzs: a whole number from 0, or null when it has no price.": "Страница отправила неверный запрос: цена изделия.",
  "filter must be an object.": "Страница отправила неверный запрос: фильтр.",
  "which must be no_tag, price_changed or all.": "Страница отправила неверный запрос: что показать.",
  "brand must be text of at most 120 characters.": "Страница отправила неверный запрос: бренд.",
  "arrival must be text of at most 120 characters.": "Страница отправила неверный запрос: поступление.",
  "q must be text of at most 80 characters.": "Страница отправила неверный запрос: поиск.",
  "Open the tools from the Delardi tools page.": "Откройте инструмент со страницы инструментов Delardi.",
  "Unknown action: {a}": "Сервис не знает такого действия: {a}",
  "Use POST.": "Страница отправила неверный запрос.", "Body must be a JSON object.": "Страница отправила неверный запрос.", "Body must be JSON.": "Страница отправила неверный запрос.",
};
const PL = {
  piece: { en: ["piece", "pieces"], ru: ["изделие", "изделия", "изделий"] },
  tag: { en: ["tag", "tags"], ru: ["бирка", "бирки", "бирок"] },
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
  if (S.locked) renderGate();
}

/* Dates on screen: "24 Dec 2026" / «24 дек 2026», always the boutique's day (Tashkent), whatever the device says.
   Month names come from fixed lists, not from Intl, whose Russian short months carry a dot. */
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
