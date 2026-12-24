/* ===========================================================================
   Stock — Import (#/import): the upload file for new arrivals.
   The file is Colibri's own upload template, columns A–AK untouched, with our
   columns added from AL (design 2026-11-17 stock enrichment, slice 3). The
   page reads the workbook in the browser (ui/xlsxread.js), sends the rows to
   stock-api `import` as a preview, shows what each row would do, and applies
   only on "Load". A file with any row in error cannot be loaded. Rows whose
   piece is not in stock yet wait and are applied when the piece appears.
   Only with the manage right.
   ========================================================================= */
Object.assign(RU, {
  "Upload file for new arrivals": "Файл загрузки для новых поступлений",
  "The Colibri upload template (columns A–AK, unchanged) with our columns added from AL. Unknown values: leave empty or write TBD.":
    "Шаблон загрузки Colibri (столбцы A–AK без изменений) с нашими столбцами начиная с AL. Неизвестные значения: оставьте пустыми или напишите TBD.",
  "Download the template": "Скачать шаблон",
  "Choose a file": "Выбрать файл",
  "Reading the file…": "Читаем файл…",
  "Checking…": "Проверяем…",
  "Could not read this file. It must be an .xlsx workbook.": "Не удалось прочитать файл. Нужна книга .xlsx.",
  "The file has no rows under the headings.": "В файле нет строк под заголовками.",
  "These Colibri headings are missing: {h}": "В файле нет заголовков Colibri: {h}",
  "Will update": "Будет обновлено",
  "No change": "Без изменений",
  "Waiting for the piece": "Ждут изделия",
  "Errors": "Ошибки",
  "Error": "Ошибка",
  "Row": "Строка",
  "Result": "Результат",
  "Load {n} rows": "Загрузить строк: {n}",
  "Load {r}?": "Загрузить {r}?",
  "Load": "Загрузить",
  "New designs": "Новые модели",
  "New brands": "Новые бренды",
  "New colours": "Новые цвета",
  "Marked to order": "Отмечено под заказ",
  "Taken off order": "Снято с заказа",
  "Waiting for their piece": "Ждут своего изделия",
  "Of which: {list}.": "Из них: {list}.",
  "The file was not checked.": "Файл не проверен.",
  "The file was not loaded.": "Файл не загружен.",
  "Not clear whether the file was loaded.": "Неясно, загрузился ли файл.",
  "If you choose the file again, the pieces already loaded show “No change”.": "Если выбрать файл снова, уже загруженные изделия будут отмечены «Без изменений».",
  // the service's refusals of a whole file, which it sends in English
  "Too large.": "Файл слишком большой.",
  "A row of the file has a cell that cannot be read.": "В одной из строк файла есть ячейка, которую не удалось прочитать.",
  "The file has more than 2 000 rows. Split it.": "В файле больше 2 000 строк. Разделите его на несколько.",
  "The file has more than 500 to-order rows. Split it.": "В файле больше 500 строк «Под заказ» и «Снят с заказа». Разделите его на несколько.",
  "Rows with errors: {n}. Stock has changed since the check: choose the file again.": "Строк с ошибками: {n}. Склад изменился после проверки: выберите файл снова.",
  "Row {n}: its design is no longer clear. Stock has changed since the check: choose the file again.": "Строка {n}: её модель теперь не определить. Склад изменился после проверки: выберите файл снова.",
  "Could not check the waiting rows.": "Не удалось проверить ожидающие строки.",
  "Could not remove the row.": "Не удалось удалить строку.",
  "Rows with errors: {n}": "Строк с ошибками: {n}",
  "Fix the rows with errors and upload the file again. Nothing is loaded while a row is in error.":
    "Исправьте строки с ошибками и загрузите файл снова. Пока есть ошибки, ничего не загружается.",
  "Nothing to load: every row is already on file.": "Загружать нечего: все строки уже в базе.",
  "Loaded: {u} updated, {p} waiting for their pieces.": "Загружено: обновлено {u}, ждут своих изделий {p}.",
  "Loaded: {c} added, {u} updated, {p} waiting for their pieces.": "Загружено: добавлено {c}, обновлено {u}, ждут своих изделий {p}.",
  "New piece": "Новое изделие",
  "New pieces": "Новые изделия",
  "Will be added to Stock.": "Будет добавлено на Склад.",
  "Retail price {p}.": "Розничная цена {p}.",
  "No retail price in the file.": "В файле нет розничной цены.",
  "Retail price {a} → {b}.": "Розничная цена {a} → {b}.",
  "Selling price in dollars: not a number.": "Цена продажи в долларах: не число.",
  "The Catalogue does not have this design yet. Fill in the category to create it; without one the row is kept and applied when the piece arrives from Colibri.":
    "Этой модели ещё нет в Каталоге. Заполните категорию, чтобы создать её; без категории строка сохранится и применится, когда изделие придёт из Colibri.",
  "The reference fits more than one design. The row is kept and applied when the piece arrives from Colibri.": "Артикул подходит к нескольким моделям. Строка сохранится и применится, когда изделие придёт из Colibri.",
  "The design has several colours and the row does not say which (colour code or colour name). The row is kept and applied when the piece arrives from Colibri.": "У модели несколько цветов, а в строке не указано какой (код или название цвета). Строка сохранится и применится, когда изделие придёт из Colibri.",
  "Not in stock yet. The row is kept and applied when the piece appears.": "Изделия ещё нет на складе. Строка сохранится и применится, когда изделие появится.",
  "Already on file.": "Уже в базе.",
  "{n} Colibri fields": "полей Colibri: {n}",
  "arrival document: new": "документ прихода: новый",
  "arrival document: filled in": "документ прихода: дополнен",
  "arrival document: linked": "документ прихода: привязан",
  "brand barcode": "штрихкод бренда",
  "item details": "данные изделия",
  "No brand.": "Нет бренда.",
  "No serial number.": "Нет серийного номера.",
  "No reference.": "Нет артикула.",
  "HS code must be 10 digits.": "Код ТН ВЭД должен состоять из 10 цифр.",
  "ИКПУ must be 17 digits.": "ИКПУ должен состоять из 17 цифр.",
  "{f}: not a date. Write it as 14.10.2026.": "{f}: это не дата. Пишите так: 14.10.2026.",
  "This serial number is in the file more than once.": "Этот серийный номер встречается в файле несколько раз.",
  "This serial number is on more than one piece in stock.": "Этот серийный номер есть у нескольких изделий на складе.",
  "This serial number is already on a piece with another reference ({r}).": "Этот серийный номер уже есть у изделия с другим артикулом ({r}).",
  "HS code differs from the one on file ({v}); kept.": "Код ТН ВЭД отличается от записанного ({v}); оставлен прежний.",
  "ИКПУ differs from the one on file ({v}); kept.": "ИКПУ отличается от записанного ({v}); оставлен прежний.",
  "{f} differs from the arrival document on file ({v}); kept.": "{f} отличается от записанного в документе прихода ({v}); оставлено прежнее.",
  "The piece has no catalogue model, so HS code and ИКПУ cannot be stored yet.": "У изделия нет модели в каталоге, поэтому код ТН ВЭД и ИКПУ пока не сохранить.",
  "{n} rows from earlier files are waiting for their pieces.": "Строк из прошлых файлов, которые ждут свои изделия: {n}.",
  "Check now": "Проверить",
  "Applied to {n} pieces.": "Применено к изделиям: {n}.",
  "Rows from earlier files waiting for their pieces: {n}": "Строк из прошлых файлов, которые ждут свои изделия: {n}",
  "A row waits until its piece is in Stock (it arrives from Colibri). Remove a row that was loaded by mistake.": "Строка ждёт, пока её изделие не появится на Складе (оно приходит из Colibri). Строку, загруженную по ошибке, можно удалить.",
  "Checked: none of the waiting pieces is in stock yet.": "Проверено: ни одного из ожидаемых изделий на складе пока нет.",
  "Applied to {n} pieces. Still waiting: {w}.": "Применено к изделиям: {n}. Ещё ждут: {w}.",
  "File": "Файл", "Loaded": "Загружено",
  "Remove the waiting row for {s}?": "Удалить ожидающую строку для {s}?",
  "The row from {f} will not be applied when the piece arrives. Nothing in stock changes.": "Строка из файла {f} не будет применена, когда изделие появится. На складе ничего не меняется.",
  "Removed the waiting row for {s}.": "Ожидающая строка для {s} удалена.",
  "Subcategory": "Подкатегория", "Metal purity": "Проба", "Metal weight, g": "Вес металла, г",
  "Certificate": "Сертификат", "Name (Uzbek)": "Наименование (узб)",
  // the status of a row, pieces in transit and new designs (stock upload statuses, release 1)
  "Will be added to Stock, in transit.": "Будет добавлено на Склад, в пути.",
  "No serial number yet: it gets a temporary number until it arrives.": "Серийного номера пока нет: до поступления у изделия будет временный номер.",
  "New design": "Новая модель",
  "New version": "Новая версия",
  "Please check": "Проверьте",
  "Joins the card of {a}.": "Войдёт в карточку {a}.",
  "The reference will be created in the Catalogue, marked new.": "Артикул будет создан в Каталоге с отметкой «новая».",
  "Looks like {a}, but {why}. It is loaded on a card of its own; the question waits in Review.": "Похоже на {a}, но {why}. Загрузится отдельной карточкой, вопрос будет ждать в «Проверке».",
  "New references: {n}": "Новые артикулы: {n}",
  "New references": "Новые артикулы",
  "Join a card: {n}": "Войдут в карточку: {n}",
  "To check in Review: {n}": "Проверить: {n}",
  "Which new references share a card could not be told now. The file can still be loaded.": "Сейчас не удалось определить, какие новые артикулы относятся к одной карточке. Файл можно загрузить.",
  "Which new references share a card could not be told now. They stand on cards of their own; the next Colibri load sorts them.": "Сейчас не удалось определить, какие новые артикулы относятся к одной карточке. Пока у них отдельные карточки; их распределит следующая загрузка Colibri.",
  "Answer in Review": "Ответить в «Проверке»",
  "The design will be created in the Catalogue, marked new.": "Модель будет создана в Каталоге с отметкой «новая».",
  "New brand: {b}. Check the spelling.": "Новый бренд: {b}. Проверьте написание.",
  "Arrived: the piece moves to In stock.": "Поступило: изделие переходит в «В наличии».",
  "In transit: {n}": "В пути: {n}",
  "New designs: {n}": "Новые модели: {n}",
  "New brands: {n}": "Новые бренды: {n}",
  "Arriving: {n}": "Поступают: {n}",
  "Shipping date": "Дата отгрузки",
  "Status: write «В наличии», «В пути», «Под заказ», «Снят с заказа» or leave it empty.": "Статус: напишите «В наличии», «В пути», «Под заказ», «Снят с заказа» или оставьте пустым.",
  "To order": "Под заказ", "Off order": "Снят с заказа", "Price on request": "Цена по запросу",
  "Order price {p}.": "Цена под заказ: {p}.",
  "Sizes to order: {s}": "Размеры под заказ: {s}",
  "To order: {n}": "Под заказ: {n}", "Off order: {n}": "Снято с заказа: {n}",
  "A to-order row is a design, not a piece: leave the serial number empty.": "Строка «Под заказ» — это модель, а не изделие: оставьте серийный номер пустым.",
  "A to-order row has no shipment.": "В строке «Под заказ» не бывает поставки.",
  "This design is not in the Catalogue, so there is nothing to take off order.": "Этой модели нет в Каталоге, поэтому снимать с заказа нечего.",
  "This colour is named by more than one to-order row in the file.": "Этот цвет указан в нескольких строках «Под заказ» файла.",
  "A piece in transit without a serial number needs its shipment (Поставка).": "Изделию в пути без серийного номера нужна поставка (Поставка).",
  "This is a temporary number, not a serial number. Leave the serial empty or enter the real one.":
    "Это временный номер, а не серийный. Оставьте серийный номер пустым или впишите настоящий.",
  "The Catalogue does not have this design yet. Fill in the category (Категория) to create it.": "Этой модели ещё нет в Каталоге. Заполните категорию (Категория), чтобы создать её.",
  "The category is not one the Catalogue knows (ring, necklace, earrings, bracelet, cufflinks, watch, strap, clasp).":
    "Каталог не знает такой категории (кольцо, колье, серьги, браслет, запонки, часы, ремешок, застёжка).",
  "This reference already exists under another spelling of the brand or reference. Check the row.":
    "Этот артикул уже есть в Каталоге с другим написанием бренда или артикула. Проверьте строку.",
  "This reference is already used by another design. Check the row.": "Этот артикул уже занят другой моделью. Проверьте строку.",
  "The Catalogue does not have this design. A row without a serial number cannot wait for Colibri: fill in the category (Категория) to create it.":
    "Этой модели нет в Каталоге. Строка без серийного номера не может ждать Colibri: заполните категорию (Категория), чтобы создать модель.",
  "The reference fits more than one design. A row without a serial number cannot wait for Colibri: check the brand and reference.":
    "Артикул подходит к нескольким моделям. Строка без серийного номера не может ждать Colibri: проверьте бренд и артикул.",
  "The design has several colours and the row does not say which (colour code or colour name). A row without a serial number cannot wait for Colibri.":
    "У модели несколько цветов, а в строке не указано какой (код или название цвета). Строка без серийного номера не может ждать Colibri.",
});

// Colibri's upload template, A–AK, exactly as Colibri names and orders them.
const UPLOAD_COLIBRI = ["Бренд", "Линия продукции", "Артикул", "Серийный номер", "Наименование товара (рус)", "Наименование товара (англ)",
  "Состав", "Материал", "Наименование цвета", "Код цвета", "Размер", "Наименование коллекции", "Страна", "Цена оригинального инвойса",
  "Инв. цена, долл", "Коэф-т 1", "Рек. цена, долл", "Коэф-т 2", "Цена продажи, долл", "Штрих Код", "Кол-во (док)", "Пол", "НДС", "СФ номер",
  "СФ дата", "Бух-код", "ЧП", "Цена в СФ", "Отправлять в ККМ", "Полное наименование", "Наименование для чека", "Диаметр", "Механизм", "Камни",
  "Вес, каратность и качество камней", "Описание", "Путь для сайта"];
// Our columns, from AL: heading in the file → key the API takes. New columns go at the end, so a file made before keeps its letters. The file is a Russian document, so its headings are Russian.
const UPLOAD_OURS = [["Код ТН ВЭД", "hs_code"], ["ИКПУ", "ikpu"], ["Поставщик", "supplier"], ["Договор", "contract"],
  ["Инвойс поставщика №", "invoice_no"], ["Дата инвойса", "invoice_date"], ["Валюта инвойса", "currency"], ["Дата прихода", "arrival_date"],
  ["ГТД №", "customs_decl"], ["Штрихкод бренда", "brand_barcode"], ["Категория", "category"], ["Подкатегория", "subcategory"],
  ["Металл", "metal"], ["Проба", "metal_purity"], ["Вес металла, г", "metal_weight_g"], ["Камни (ключи)", "stones"],
  ["Сертификат №", "certificate_no"], ["Наименование (узб)", "name_uz"], ["Магазин", "store"],
  // the status of the row (empty: in stock), and what a piece in transit and a new design need
  ["Статус", "status"], ["Поставка", "shipment"], ["Дата отгрузки", "shipped_on"], ["Название модели", "model_name"], ["Коллекция", "collection"]];
// Required HEADINGS: the serial number's heading stays required (old files have it), though a row in transit may leave its cell empty.
const UPLOAD_REQUIRED = ["Бренд", "Артикул", "Серийный номер"];
const DETAIL_LABEL = { category: "Category", subcategory: "Subcategory", metal: "Metal", metal_purity: "Metal purity", metal_weight_g: "Metal weight, g",
  stones: "Stones", certificate_no: "Certificate", name_uz: "Name (Uzbek)", store: "Store" };
const headKey = (h) => String(h === null || h === undefined ? "" : h).replace(/\s+/g, " ").trim().toLowerCase();

function downloadTemplate() {
  const cols = UPLOAD_COLIBRI.concat(UPLOAD_OURS.map((c) => c[0])).map((title, i) => ({ title, key: "c" + i }));
  const blob = kitXlsx("Лист1", cols, []);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "Delardi_upload_template_v1.xlsx"; a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
}

// "14.10.2026", "14/10/2026" or "2026-10-14" → "2026-10-14"; anything else goes through as typed, for the server to refuse.
function uploadDate(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
  return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : s;
}
// rows[][] of the sheet → { rows: [{row, colibri, extra}], missing: [required headings not found] }
function uploadRows(sheet) {
  const head = (sheet[0] || []).map(headKey);
  const at = (h) => head.indexOf(headKey(h));
  const missing = UPLOAD_REQUIRED.filter((h) => at(h) < 0);
  const cell = (r, i) => (i < 0 || r[i] === null || r[i] === undefined ? null : (typeof r[i] === "string" ? r[i].trim() : r[i]));
  const rows = [];
  for (let i = 1; i < sheet.length; i++) {
    const r = sheet[i] || [];
    if (!r.some((v) => v !== null && v !== undefined && String(v).trim() !== "")) continue;
    const colibri = {}, extra = {};
    for (const h of UPLOAD_COLIBRI) { const v = cell(r, at(h)); if (v !== null && v !== "") colibri[h] = v; }
    for (const [h, key] of UPLOAD_OURS) {
      let v = cell(r, at(h));
      if (v === null || v === "") continue;
      if (key === "invoice_date" || key === "arrival_date" || key === "shipped_on") v = uploadDate(v);
      extra[key] = String(v);
    }
    rows.push({ row: i + 1, colibri, extra });
  }
  return { rows, missing };
}

/* ------------------------------------------------------------------ screen */
// Three tables that turn into blocks when their frame has no room for them (ui/fold.js); the places are in css/import.css.
kitFold("imp", 600);                // the rows of a file
kitFold("imp-wait", 640);           // the rows that wait
kitFold("imp-cols", 640);           // the guide's columns
// The piece of a row of the file: brand and reference in the serif over the serial as the file has it.
const importPieceName = (r) => [r.brand, r.article].filter((x) => !blank(x)).join(" · ") || "—";
// A price in a sentence: with its unit, and never broken over two lines.
const importMoney = (n) => fmtMoney(n).replace(/ /g, "\u00a0");
const importSerial = (r) => el("span", { class: "serial" }, blank(r.serial) ? tr("Serial") + ": —" : r.serial);
Object.assign(RU, {
  "How to fill the file": "Как заполнить файл",
  "Download the template and fill one row for each piece. Do not rename, move or delete the headings in row 1.": "Скачайте шаблон и заполните по одной строке на каждое изделие. Не переименовывайте, не переставляйте и не удаляйте заголовки в строке 1.",
  "Every row needs three cells: {h}. The serial number must be the one on the piece, and must not repeat within a brand. Only a piece in transit and a to-order row may leave it empty.": "В каждой строке обязательны три ячейки: {h}. Серийный номер — тот, что на изделии; внутри одного бренда он не должен повторяться. Пустым его могут оставить только изделие в пути и строка «Под заказ».",
  "Columns A–AK are Colibri's own: fill them exactly as you do for Colibri today. Columns {a}–{b} are ours: the table below says what goes in each.": "Столбцы A–AK — это шаблон Colibri: заполняйте их так же, как сейчас для Colibri. Столбцы {a}–{b} — наши: что в них писать, сказано в таблице ниже.",
  "Load the pieces into Colibri as usual. Here, a row for a new piece adds it to Stock when its design is already in the Catalogue, or when the row has a category to create the design; without a category, a piece of a new design appears once it is in Colibri, and its row waits for it until then. If Colibri refuses the file because of our columns, load a copy without columns {a}–{b} into Colibri.": "Загрузите изделия в Colibri как обычно. Здесь строка нового изделия добавит его на Склад, если его модель уже есть в Каталоге или в строке есть категория для создания модели; без категории изделие новой модели появится после загрузки в Colibri, а его строка до тех пор ждёт. Если Colibri не примет файл из-за наших столбцов, загрузите в Colibri копию без столбцов {a}–{b}.",
  "Choose the file here. You first see every row and what it will change; nothing is saved until you press Load.": "Выберите файл здесь. Сначала вы увидите каждую строку и что она изменит; ничего не сохраняется, пока вы не нажмёте «Загрузить».",
  "Unknown value: leave the cell empty or write TBD. An empty cell changes nothing.": "Значение неизвестно: оставьте ячейку пустой или напишите TBD. Пустая ячейка ничего не меняет.",
  "If any row has an error, nothing is loaded from the file. Correct the rows marked as errors and choose the file again.": "Если хотя бы в одной строке ошибка, из файла не загружается ничего. Исправьте строки, отмеченные как ошибки, и выберите файл снова.",
  "Supplier, contract, invoice, dates, customs declaration, HS code and ИКПУ never overwrite a value already on file: they fill empty fields only, and a different value is shown as a warning.": "Поставщик, договор, инвойс, даты, ГТД, код ТН ВЭД и ИКПУ не заменяют уже записанное значение: заполняются только пустые поля, а расхождение показывается как предупреждение.",
  "From Colibri's columns we also read four things. {price} ({pc}) sets the shelf price: the dollar price × 12 500, in so'm; on a piece already in Stock it replaces the price, and an empty cell leaves it as it is. {cc} ({ccc}) or {cn} ({cnc}) picks the colour when a piece is created. {size} ({sc}) and {bar} ({bc}) are taken when a piece is created.": "Из столбцов Colibri мы также берём четыре значения. {price} ({pc}) задаёт цену на полке: цена в долларах × 12 500, в сумах; у изделия, которое уже есть на Складе, цена заменяется, пустая ячейка её не меняет. {cc} ({ccc}) или {cn} ({cnc}) определяет цвет при создании изделия. {size} ({sc}) и {bar} ({bc}) берутся при создании изделия.",
  "Pieces with the same supplier and invoice number go on one arrival document. HS code and ИКПУ are saved for the reference, so they apply to all its pieces.": "Изделия с одним поставщиком и номером инвойса попадают в один документ прихода. Код ТН ВЭД и ИКПУ сохраняются для артикула и действуют для всех его изделий.",
  "Column": "Столбец", "Heading in the file": "Заголовок в файле", "What to write": "Что писать", "Example": "Пример",
  "Customs commodity code (ТН ВЭД): 10 digits, no spaces or dots.": "Код ТН ВЭД: 10 цифр, без пробелов и точек.",
  "Tax catalogue code (ИКПУ): 17 digits.": "Код ИКПУ: 17 цифр.",
  "Legal name of the company that issued the invoice.": "Юридическое название компании, выставившей инвойс.",
  "Contract number and date, as written in the contract.": "Номер и дата договора, как в самом договоре.",
  "Number of the supplier's invoice.": "Номер инвойса поставщика.",
  "Invoice date: a date cell, or text as DD.MM.YYYY.": "Дата инвойса: ячейка с датой или текст в виде ДД.ММ.ГГГГ.",
  "Currency of the invoice, three letters.": "Валюта инвойса, три буквы.",
  "The date the pieces arrived at the boutique: a date cell, or text as DD.MM.YYYY.": "Дата прихода изделий в бутик: ячейка с датой или текст в виде ДД.ММ.ГГГГ.",
  "Customs declaration (ГТД) number.": "Номер таможенной декларации (ГТД).",
  "The barcode printed by the brand on its own tag, if there is one. Not the Colibri barcode: that one is column T.": "Штрихкод с бирки самого бренда, если он есть. Не штрихкод Colibri: тот в столбце T.",
  "Type of piece: ring, necklace, earrings, bracelet, cufflinks, watch, strap or clasp, in English or Russian. A new design cannot be created without it.": "Вид изделия: кольцо, колье, серьги, браслет, запонки, часы, ремешок или застёжка, по-русски или по-английски. Без него новую модель не создать.",
  "Empty or «В наличии»: the piece is in the boutique. «В пути»: it is on its way. «Под заказ»: the design can be ordered (a design, not a piece). «Снят с заказа»: the design is taken off order.": "Пусто или «В наличии»: изделие в бутике. «В пути»: изделие в дороге. «Под заказ»: модель можно заказать (модель, а не изделие). «Снят с заказа»: модель снята с заказа.",
  "The shipment the piece travels in, as the brand names it. Needed for a piece in transit without a serial number.": "Поставка, в которой едет изделие, как её называет бренд. Нужна изделию в пути без серийного номера.",
  "The date the brand shipped the piece: a date cell, or text as DD.MM.YYYY.": "Дата отгрузки брендом: ячейка с датой или текст в виде ДД.ММ.ГГГГ.",
  "Name of the design, for a design the Catalogue does not have yet.": "Название модели — для модели, которой ещё нет в Каталоге.",
  "Collection of the design, for a design the Catalogue does not have yet.": "Коллекция модели — для модели, которой ещё нет в Каталоге.",
  "Status ({s}): leave it empty or write «В наличии» for a piece in the boutique, «В пути» for a piece on its way, «Под заказ» to make a design orderable in the Catalogue, «Снят с заказа» to take it off order.": "Статус ({s}): оставьте пустым или напишите «В наличии» для изделия в бутике, «В пути» — для изделия в дороге, «Под заказ» — чтобы модель можно было заказать в Каталоге, «Снят с заказа» — чтобы снять её с заказа.",
  "A file may carry at most 500 to-order rows («Под заказ» and «Снят с заказа»): split a longer list into several files.": "В одном файле — не больше 500 строк «Под заказ» и «Снят с заказа»: длинный список разделите на несколько файлов.",
  "A to-order row («Под заказ») is a design, not a piece: no serial number, no shipment. The price ({price}) is optional; without it the design shows {pr}. The size ({size}) lists the sizes that can be ordered.": "Строка «Под заказ» — это модель, а не изделие: без серийного номера и без поставки. Цена ({price}) необязательна; без неё у модели будет «{pr}». В размере ({size}) перечислите размеры, которые можно заказать.",
  "A piece in transit may have no serial number yet: then the row needs its shipment ({sh}), and the piece gets a temporary number until it arrives and its serial is entered.": "У изделия в пути может ещё не быть серийного номера: тогда в строке нужна поставка ({sh}), а изделие получает временный номер, пока не поступит и не будет введён его серийный номер.",
  "A design the Catalogue does not have is created from the row and marked new. It needs the category ({c}); the model name ({m}) and collection ({k}) are taken when given. Designs created by to-order rows are not marked new.": "Модель, которой нет в Каталоге, создаётся из строки с отметкой «новая». Для этого нужна категория ({c}); название модели ({m}) и коллекция ({k}) берутся, если указаны. Модели, созданные строками «Под заказ», не отмечаются как новые.",
  "The design will be created in the Catalogue, not marked new.": "Модель будет создана в Каталоге, без отметки «новая».",
  "Loaded.": "Загружено.",
  "Narrower type, if it helps.": "Более узкий вид, если это полезно.",
  "Metal and its colour.": "Металл и его цвет.",
  "Fineness of the metal.": "Проба металла.",
  "Metal weight in grams: a number.": "Вес металла в граммах: число.",
  "Stones, separated by commas.": "Камни, через запятую.",
  "Certificate number, if the piece has one.": "Номер сертификата, если он есть.",
  "Name of the piece in Uzbek.": "Наименование изделия на узбекском.",
  "The store that receives the piece.": "Магазин, который получает изделие.",
});

/* The guide: what to fill and how. Closed until someone opens it; a chosen file closes it again.
   One row per column of ours, in file order: [what to write, an example]. Examples are invented. */
const GUIDE_COLS = {
  hs_code: ["Customs commodity code (ТН ВЭД): 10 digits, no spaces or dots.", "7113190000"],
  ikpu: ["Tax catalogue code (ИКПУ): 17 digits.", "07113001001000000"],
  supplier: ["Legal name of the company that issued the invoice.", "Example Gioielli S.p.A."],
  contract: ["Contract number and date, as written in the contract.", "№ 12 от 01.03.2026"],
  invoice_no: ["Number of the supplier's invoice.", "INV-2026-0456"],
  invoice_date: ["Invoice date: a date cell, or text as DD.MM.YYYY.", "14.10.2026"],
  currency: ["Currency of the invoice, three letters.", "EUR"],
  arrival_date: ["The date the pieces arrived at the boutique: a date cell, or text as DD.MM.YYYY.", "02.11.2026"],
  customs_decl: ["Customs declaration (ГТД) number.", "26001/02.11.2026/0001234"],
  brand_barcode: ["The barcode printed by the brand on its own tag, if there is one. Not the Colibri barcode: that one is column T.", "8050000123456"],
  category: ["Type of piece: ring, necklace, earrings, bracelet, cufflinks, watch, strap or clasp, in English or Russian. A new design cannot be created without it.", "Ring"],
  subcategory: ["Narrower type, if it helps.", "Engagement ring"],
  metal: ["Metal and its colour.", "White gold"],
  metal_purity: ["Fineness of the metal.", "750"],
  metal_weight_g: ["Metal weight in grams: a number.", "4.35"],
  stones: ["Stones, separated by commas.", "diamond, sapphire"],
  certificate_no: ["Certificate number, if the piece has one.", "GIA 1234567890"],
  name_uz: ["Name of the piece in Uzbek.", "Oq oltin uzuk"],
  store: ["The store that receives the piece.", "Tashkent"],
  status: ["Empty or «В наличии»: the piece is in the boutique. «В пути»: it is on its way. «Под заказ»: the design can be ordered (a design, not a piece). «Снят с заказа»: the design is taken off order.", "Под заказ"],
  shipment: ["The shipment the piece travels in, as the brand names it. Needed for a piece in transit without a serial number.", "ZZ-SHIP-0001"],
  shipped_on: ["The date the brand shipped the piece: a date cell, or text as DD.MM.YYYY.", "20.11.2026"],
  model_name: ["Name of the design, for a design the Catalogue does not have yet.", "Orbit ring"],
  collection: ["Collection of the design, for a design the Catalogue does not have yet.", "Orbit"],
};
// 0 → A, 25 → Z, 26 → AA: the letter of a column of the file
function colLetter(i) { let s = ""; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; }
const colOf = (heading) => colLetter(UPLOAD_COLIBRI.indexOf(heading));
function importGuide(im) {
  const open = im.guide === true;
  const first = colLetter(UPLOAD_COLIBRI.length), last = colLetter(UPLOAD_COLIBRI.length + UPLOAD_OURS.length - 1);
  const li = (text) => el("li", { text });
  return el("details", { class: "frame imp-guide", id: "imp-guide", open: open ? true : null,
      ontoggle: (e) => { if (e.target.open !== open) im.guide = e.target.open; } },
    el("summary", null, el("span", { class: "h2", text: tr("How to fill the file") })),
    el("ol", { id: "imp-guide-steps" },
      li(tr("Download the template and fill one row for each piece. Do not rename, move or delete the headings in row 1.")),
      li(tr("Every row needs three cells: {h}. The serial number must be the one on the piece, and must not repeat within a brand. Only a piece in transit and a to-order row may leave it empty.", { h: UPLOAD_REQUIRED.join(", ") })),
      li(tr("Columns A–AK are Colibri's own: fill them exactly as you do for Colibri today. Columns {a}–{b} are ours: the table below says what goes in each.", { a: first, b: last })),
      li(tr("Load the pieces into Colibri as usual. Here, a row for a new piece adds it to Stock when its design is already in the Catalogue, or when the row has a category to create the design; without a category, a piece of a new design appears once it is in Colibri, and its row waits for it until then. If Colibri refuses the file because of our columns, load a copy without columns {a}–{b} into Colibri.", { a: first, b: last })),
      li(tr("Choose the file here. You first see every row and what it will change; nothing is saved until you press Load."))),
    el("ul", { id: "imp-guide-rules" },
      li(tr("Unknown value: leave the cell empty or write TBD. An empty cell changes nothing.")),
      li(tr("Status ({s}): leave it empty or write «В наличии» for a piece in the boutique, «В пути» for a piece on its way, «Под заказ» to make a design orderable in the Catalogue, «Снят с заказа» to take it off order.", { s: "Статус" })),
      li(tr("A to-order row («Под заказ») is a design, not a piece: no serial number, no shipment. The price ({price}) is optional; without it the design shows {pr}. The size ({size}) lists the sizes that can be ordered.", { price: "Цена продажи, долл", size: "Размер", pr: tr("Price on request") })),
      li(tr("A file may carry at most 500 to-order rows («Под заказ» and «Снят с заказа»): split a longer list into several files.")),
      li(tr("A piece in transit may have no serial number yet: then the row needs its shipment ({sh}), and the piece gets a temporary number until it arrives and its serial is entered.", { sh: "Поставка" })),
      li(tr("A design the Catalogue does not have is created from the row and marked new. It needs the category ({c}); the model name ({m}) and collection ({k}) are taken when given. Designs created by to-order rows are not marked new.", { c: "Категория", m: "Название модели", k: "Коллекция" })),
      li(tr("If any row has an error, nothing is loaded from the file. Correct the rows marked as errors and choose the file again.")),
      li(tr("Supplier, contract, invoice, dates, customs declaration, HS code and ИКПУ never overwrite a value already on file: they fill empty fields only, and a different value is shown as a warning.")),
      li(tr("Pieces with the same supplier and invoice number go on one arrival document. HS code and ИКПУ are saved for the reference, so they apply to all its pieces.")),
      li(tr("From Colibri's columns we also read four things. {price} ({pc}) sets the shelf price: the dollar price × 12 500, in so'm; on a piece already in Stock it replaces the price, and an empty cell leaves it as it is. {cc} ({ccc}) or {cn} ({cnc}) picks the colour when a piece is created. {size} ({sc}) and {bar} ({bc}) are taken when a piece is created.", {
        price: "Цена продажи, долл", pc: colOf("Цена продажи, долл"), cc: "Код цвета", ccc: colOf("Код цвета"), cn: "Наименование цвета", cnc: colOf("Наименование цвета"),
        size: "Размер", sc: colOf("Размер"), bar: "Штрих Код", bc: colOf("Штрих Код") }))),
    el("table", { class: "tbl imp-cols", id: "imp-guide-cols" },
      el("thead", null, el("tr", null, el("th", { scope: "col", text: tr("Column") }), el("th", { scope: "col", text: tr("Heading in the file") }),
        el("th", { scope: "col", text: tr("What to write") }), el("th", { scope: "col", text: tr("Example") }))),
      el("tbody", null, UPLOAD_OURS.map(([h, key], i) => el("tr", null,
        el("td", { class: "ic-col", "data-label": tr("Column"), text: colLetter(UPLOAD_COLIBRI.length + i) }), el("th", { scope: "row", text: h }),
        el("td", { class: "ic-what", "data-label": tr("What to write"), text: tr(GUIDE_COLS[key][0]) }), el("td", { class: "ic-ex", "data-label": tr("Example"), text: GUIDE_COLS[key][1] }))))));
}

function renderImport(main) {
  const im = S.imp || (S.imp = { busy: null, err: null, file: null, rows: null, res: null, done: null, waiting: null });
  const sec = el("section", { class: "screen", id: "screen-import" },
    el("div", { class: "screen-head" }, el("h1", { class: "title", text: tr("Upload file for new arrivals") }),
      el("div", { class: "aside" },
        el("button", { type: "button", class: "btn", id: "imp-template", onclick: downloadTemplate, text: tr("Download the template") }),
        // the file box lies unseen over its label, as large as the button: the keyboard reaches it, and the label wears its ring
        el("span", { class: "imp-pick" },
          el("input", { type: "file", id: "imp-file", accept: ".xlsx", onchange: (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) importFile(f); } }),
          el("label", { class: "btn primary", id: "imp-pick-label", for: "imp-file", text: tr("Choose a file") })))),
    el("p", { class: "small", id: "imp-help", text: tr("The Colibri upload template (columns A–AK, unchanged) with our columns added from AL. Unknown values: leave empty or write TBD.") }));
  if (im.busy) sec.append(el("p", { class: "small", id: "imp-busy", role: "status", text: tr(im.busy) }));
  if (im.err) sec.append(errorPanel(tr(im.errHead), im.err, null, { id: "imp-err" }));
  if (im.done) sec.append(el("p", { class: "notice", role: "status", id: "imp-done", text: im.done }));
  if (im.done && im.toCheck) sec.append(el("p", {}, el("button", { type: "button", class: "btn", id: "imp-to-review", onclick: () => go("#/review"), text: tr("Answer in Review") })));
  if (im.waiting > 0 && !im.res) {
    const rows = im.waitingRows || [];
    sec.append(el("section", { class: "frame imp-waiting", id: "imp-waiting", "aria-labelledby": "imp-waiting-h" },
      el("div", { class: "phead" }, el("h2", { class: "h2", id: "imp-waiting-h", text: tr("Rows from earlier files waiting for their pieces: {n}", { n: im.waiting }) }),
        el("button", { type: "button", class: "btn", id: "imp-check", onclick: importCheckPending, text: tr("Check now") })),
      el("p", { class: "small", text: tr("A row waits until its piece is in Stock (it arrives from Colibri). Remove a row that was loaded by mistake.") }),
      rows.length ? el("table", { class: "tbl imp-wait", id: "imp-waiting-rows" },
        el("thead", null, el("tr", null, ["Piece", "File", "Loaded"].map((h) => el("th", { scope: "col", text: tr(h) })), el("th", { scope: "col" }, el("span", { class: "sr-only", text: tr("Remove") })))),
        el("tbody", null, rows.map((r) => el("tr", null,
          el("th", { scope: "row" }, el("span", { class: "item", text: importPieceName(r) }), el("span", { class: "small" }, importSerial(r))),
          el("td", { class: "iw-file", "data-label": tr("File"), text: blank(r.file_name) ? "—" : r.file_name }),
          el("td", { class: "iw-when", "data-label": tr("Loaded") }, el("span", null, el("span", { class: "num", text: fmtDate(r.created_at) }), blank(r.actor) ? null : " · " + r.actor)),
          el("td", { class: "act" }, el("button", { type: "button", class: "btn imp-remove", onclick: () => importRemoveWaiting(r), text: tr("Remove"),
            "aria-label": tr("Remove") + ": " + [importPieceName(r), r.serial].filter((x) => !blank(x)).join(" · ") })))))) : null));
  }
  sec.append(importGuide(im));
  if (im.res) sec.append(importPreview(im));
  main.append(sec);
}
// The page is drawn anew at every step: the control that had the focus gets it back, and one of this screen that is gone
// or cannot be used now hands it to Choose a file, so the keyboard never starts again from the top.
function importRedraw() {
  if (route().name !== "import" || S.locked) return;
  const a = document.activeElement, id = a && a.id, here = !!(a && a.closest("#screen-import"));
  renderAll();
  if (!id && !here) return;
  const same = id ? document.getElementById(id) : null, n = same && !same.disabled ? same : here ? $("#imp-file") : null;
  if (n) n.focus({ preventScroll: true });
}
// The page is drawn anew after something a person started (a file, Load, Check now, Remove): what came of it is brought under
// the pinned row when it is not on the screen, whole; of a checked file, its name and its counts.
function importSay() {
  importRedraw();
  if (route().name !== "import" || S.locked) return;
  const n = $("#imp-err") || $("#imp-busy") || $("#imp-done") || $("#imp-preview"), top = $("#app > .top");
  if (!n || !top) return;
  const end = n.id === "imp-preview" ? $("#imp-summary") : n;
  if (n.getBoundingClientRect().top < top.getBoundingClientRect().bottom || end.getBoundingClientRect().bottom > window.innerHeight) n.scrollIntoView({ block: "start" });
}
// What a load that failed says. The service refused it (4xx) with its own sentence: nothing was loaded. A fault (500 and
// above), no answer, or one that is not the service's (a gateway that gave up waiting): the load may have gone through.
function importLoadFailed(e) {
  if (e.status >= 400 && e.status < 500 && !blank(e.raw)) {
    const rows = /^The file has (\d+) row\(s\) with errors\./.exec(e.raw), design = /^Row (\d+): the design the preview found/.exec(e.raw);
    return { errHead: "The file was not loaded.", err: rows ? tr("Rows with errors: {n}. Stock has changed since the check: choose the file again.", { n: rows[1] })
      : design ? tr("Row {n}: its design is no longer clear. Stock has changed since the check: choose the file again.", { n: design[1] }) : e.message };
  }
  const why = e.status === undefined ? tr("The server did not answer. Try again.") : e.message;
  return { errHead: "Not clear whether the file was loaded.", err: why + (/[.!?…]$/.test(why) ? " " : ". ")
    + tr("If you choose the file again, the pieces already loaded show “No change”.") };
}

// A file of 2 000 rows takes the service longer than any other call: a page that gives up early says nothing true.
const IMPORT_WAIT = { limit: 90000 };
async function importFile(file) {
  const im = S.imp;
  // each selection gets a number: an answer for an earlier file is dropped, and so is one that arrives after a lock
  const seq = im.seq = (im.seq || 0) + 1;
  const current = () => S.imp === im && im.seq === seq && !S.locked;
  Object.assign(im, { busy: "Reading the file…", err: null, res: null, rows: null, done: null, toCheck: 0, file: file.name, guide: null });
  importSay();
  try {
    let sheet;
    try { sheet = await kitXlsxRead(await file.arrayBuffer()); }
    catch (e) { throw new Error(tr("Could not read this file. It must be an .xlsx workbook.")); }
    if (!current()) return;
    const parsed = uploadRows(sheet);
    if (parsed.missing.length) throw new Error(tr("These Colibri headings are missing: {h}", { h: parsed.missing.join(", ") }));
    if (!parsed.rows.length) throw new Error(tr("The file has no rows under the headings."));
    im.busy = "Checking…"; importSay();
    const res = await api("import", { file_name: file.name, rows: parsed.rows, apply: false }, IMPORT_WAIT);
    if (!current()) return;
    Object.assign(im, { busy: null, rows: parsed.rows, res });
  } catch (e) {
    if (!current()) return;
    Object.assign(im, { busy: null, err: e.message, errHead: "The file was not checked.", res: null, rows: null });
  }
  importSay();
}
// What a load does, from the preview's counts: "Will update" first (the summary card's words), then one row per other count
// above 0, in this order (stk_import's summary keys). On the server a row that arrives or is repriced is also counted in
// `update`, so those two are not rows of their own but a quiet line under it: "Of which: 3 arrive, 2 change price."
const IMPORT_CONFIRM = [["update", "Will update"], ["create", "New pieces"], ["new_designs", "New designs"], ["new_colours", "New colours"],
  ["new_brands", "New brands"], ["to_order", "Marked to order"], ["off_order", "Taken off order"], ["pending", "Waiting for their piece"]];
Object.assign(PL, {
  arrive: { en: ["arrives", "arrive"], ru: ["поступает", "поступают", "поступают"] },
  reprice: { en: ["changes price", "change price"], ru: ["меняет цену", "меняют цену", "меняют цену"] },
});
const importConfirmRows = (s) => IMPORT_CONFIRM.filter(([k]) => Number(s && s[k]) > 0).map(([k, label]) => ({ label: tr(k === "new_designs" && (s.joins || s.to_check) ? "New references" : label), becomes: String(Number(s[k])) }));
function importOfWhich(s) {
  const a = Number(s && s.arrived) || 0, r = Number(s && s.repriced) || 0;
  const parts = [a > 0 ? pl(a, "arrive") : null, r > 0 ? pl(r, "reprice") : null].filter(Boolean);
  return parts.length ? tr("Of which: {list}.", { list: parts.join(", ") }) : null;
}
// The Load question's body and changes: with an "of which" line, the Will update row and the line go in the body (a list
// of their own, then the quiet line under it), so the line sits under the row it breaks down; the other rows follow.
function importConfirmParts(s, file) {
  const rows = importConfirmRows(s), of = importOfWhich(s), head = tr("File: {f}", { f: file });
  if (!of || !rows.length || !(Number(s.update) > 0)) return { body: of ? [head, of] : head, changes: rows };
  const line = el("p", { class: "kit-calm imp-of-which", text: of });
  return { body: [head, kitChanges([rows[0]]), line], changes: rows.slice(1) };
}
// The rows a load takes: the Load button's count and the question's title both use it.
const importToLoad = (s) => s.update + s.pending + (s.create || 0) + (s.to_order || 0) + (s.off_order || 0);
async function importApply() {
  const im = S.imp;
  if (!im || !im.rows || !im.res || im.busy || im.confirming) return;
  const seq = im.seq, s = im.res.summary;
  const n = importToLoad(s);
  // a load is not taken back: it asks first, with the counts the preview shows; Cancel leaves the preview as it is
  im.confirming = true;
  const parts = importConfirmParts(s, im.file);
  const ok = await kitConfirm({ title: tr("Load {r}?", { r: pl(n, "row") }), body: parts.body,
    changes: parts.changes, ok: tr("Load"), cancel: tr("Cancel"), lang: LANG });
  im.confirming = false;
  // the person went Back to the list while the question was open: nothing is loaded
  if (!ok || route().name !== "import" || S.imp !== im || im.seq !== seq || !im.rows || im.busy || S.locked) return;
  im.busy = "Loading…"; im.err = null; importSay();
  try {
    const res = await api("import", { file_name: im.file, rows: im.rows, apply: true }, IMPORT_WAIT);
    if (S.imp !== im || im.seq !== seq) return;
    const more = importSummaryLine(res.summary);
    Object.assign(im, { busy: null, res: null, rows: null, waiting: res.waiting,
      // a file of to-order rows only: no "0 updated, 0 waiting", just what it did
      done: (res.summary.create ? tr("Loaded: {c} added, {u} updated, {p} waiting for their pieces.", { c: res.summary.create, u: res.summary.update, p: res.summary.pending })
        : res.summary.update || res.summary.pending ? tr("Loaded: {u} updated, {p} waiting for their pieces.", { u: res.summary.update, p: res.summary.pending })
        : tr("Loaded.")) + (more ? " " + more + "." : "")
        + (res.summary.design_failed ? " " + tr("Which new references share a card could not be told now. They stand on cards of their own; the next Colibri load sorts them.") : ""),
      toCheck: res.summary.to_check || 0 });
    if (res.summary.to_check) loadSame();          // the tab counts the new questions
    if (res.summary.create || res.summary.repriced) { if (typeof loadList === "function") loadList(); if (typeof loadFacets === "function") loadFacets(); }
    if (res.waiting > 0) importRefreshWaiting();   // which rows wait, for the list under the message
  } catch (e) {
    if (S.imp !== im || im.seq !== seq) return;
    Object.assign(im, { busy: null }, importLoadFailed(e));
  }
  importSay();
}
async function importCheckPending() {
  const im = S.imp;
  try {
    const r = await api("import_pending", {});
    if (S.imp !== im || S.locked) return;
    im.waiting = r.waiting; im.waitingRows = r.rows || []; im.err = null;
    im.toCheck = 0; im.done = !r.applied ? tr("Checked: none of the waiting pieces is in stock yet.")
      : r.waiting ? tr("Applied to {n} pieces. Still waiting: {w}.", { n: r.applied, w: r.waiting }) : tr("Applied to {n} pieces.", { n: r.applied });
  } catch (e) { if (S.imp !== im || S.locked) return; im.err = e.message; im.errHead = "Could not check the waiting rows."; }
  importSay();
}
// A row loaded by mistake (a test row, a wrong serial) never finds its piece: it can be taken off the waiting list.
async function importRemoveWaiting(row) {
  const im = S.imp;
  const ok = await kitConfirm({ title: tr("Remove the waiting row for {s}?", { s: [row.brand, row.serial].filter((x) => !blank(x)).join(" ") }),
    body: tr("The row from {f} will not be applied when the piece arrives. Nothing in stock changes.", { f: row.file_name || "—" }), ok: tr("Remove"), cancel: tr("Cancel"), lang: LANG });
  if (!ok || S.imp !== im || S.locked) return;
  try {
    const r = await api("import_remove", { brand_key: row.brand_key, serial_key: row.serial_key });
    if (S.imp !== im || S.locked) return;
    im.waiting = r.waiting; im.waitingRows = r.rows || []; im.err = null;
    im.toCheck = 0; im.done = tr("Removed the waiting row for {s}.", { s: [row.brand, row.serial].filter((x) => !blank(x)).join(" ") });
  } catch (e) { if (S.imp !== im || S.locked) return; im.err = e.message; im.errHead = "Could not remove the row."; }
  importSay();
}
// After a load the list of waiting rows is asked again (the load answers with their number only).
async function importRefreshWaiting() {
  const im = S.imp;
  try { const r = await api("import_pending", { check_only: true }); if (S.imp !== im || S.locked) return; im.waiting = r.waiting; im.waitingRows = r.rows || []; importRedraw(); }
  catch (e) { /* the number is already shown */ }
}
// The count of waiting rows, asked once when the screen is first opened.
async function importLoadWaiting() {
  if (!S.rights.manage || (S.imp && S.imp.waiting !== null)) return;
  S.imp = S.imp || { busy: null, err: null, file: null, rows: null, res: null, done: null, waiting: null };
  S.imp.waiting = 0;
  const im = S.imp;
  try { const r = await api("import_pending", { check_only: true }); if (S.imp !== im || S.locked) return; im.waiting = r.waiting; im.waitingRows = r.rows || []; importRedraw(); } catch (e) { /* the screen works without it */ }
}

const IMPORT_ERR = {
  no_brand: () => tr("No brand."), no_serial: () => tr("No serial number."), no_article: () => tr("No reference."),
  bad_hs: () => tr("HS code must be 10 digits."), bad_ikpu: () => tr("ИКПУ must be 17 digits."),
  bad_price: () => tr("Selling price in dollars: not a number."),
  bad_date: (e) => tr("{f}: not a date. Write it as 14.10.2026.", { f: tr(e.field === "invoice_date" ? "Invoice date" : e.field === "shipped_on" ? "Shipping date" : "Arrival date") }),
  serial_repeated: () => tr("This serial number is in the file more than once."),
  serial_ambiguous: () => tr("This serial number is on more than one piece in stock."),
  serial_other_reference: (e) => tr("This serial number is already on a piece with another reference ({r}).", { r: e.on_file }),
  // the status of the row, and a row without a serial (in transit), which cannot wait for Colibri
  bad_status: () => tr("Status: write «В наличии», «В пути», «Под заказ», «Снят с заказа» or leave it empty."),
  order_has_serial: () => tr("A to-order row is a design, not a piece: leave the serial number empty."),
  order_has_shipment: () => tr("A to-order row has no shipment."),
  order_not_found: () => tr("This design is not in the Catalogue, so there is nothing to take off order."),
  order_repeated: () => tr("This colour is named by more than one to-order row in the file."),
  no_shipment: () => tr("A piece in transit without a serial number needs its shipment (Поставка)."),
  temp_serial: () => tr("This is a temporary number, not a serial number. Leave the serial empty or enter the real one."),
  design_needs_category: () => tr("The Catalogue does not have this design yet. Fill in the category (Категория) to create it."),
  bad_category: () => tr("The category is not one the Catalogue knows (ring, necklace, earrings, bracelet, cufflinks, watch, strap, clasp)."),
  design_exists: () => tr("This reference already exists under another spelling of the brand or reference. Check the row."),
  design_id_taken: () => tr("This reference is already used by another design. Check the row."),
  no_design: () => tr("The Catalogue does not have this design. A row without a serial number cannot wait for Colibri: fill in the category (Категория) to create it."),
  design_unclear: () => tr("The reference fits more than one design. A row without a serial number cannot wait for Colibri: check the brand and reference."),
  colour_unclear: () => tr("The design has several colours and the row does not say which (colour code or colour name). A row without a serial number cannot wait for Colibri."),
};
// Why a row with a serial waits (its piece is applied when it arrives from Colibri), in English; tr() at the draw.
const IMPORT_PENDING = {
  no_design: "The Catalogue does not have this design yet. Fill in the category to create it; without one the row is kept and applied when the piece arrives from Colibri.",
  design_unclear: "The reference fits more than one design. The row is kept and applied when the piece arrives from Colibri.",
  colour_unclear: "The design has several colours and the row does not say which (colour code or colour name). The row is kept and applied when the piece arrives from Colibri.",
  bad_category: "The category is not one the Catalogue knows (ring, necklace, earrings, bracelet, cufflinks, watch, strap, clasp).",
  design_exists: "This reference already exists under another spelling of the brand or reference. Check the row.",
  design_id_taken: "This reference is already used by another design. Check the row.",
};
// The file's pieces in transit, new designs and brands, and arrivals: one line. Keys the server leaves out are 0.
function importSummaryLine(s) {
  const n = (k) => Number(s && s[k]) || 0;
  return [n("in_transit") ? tr("In transit: {n}", { n: n("in_transit") }) : null, n("new_designs") ? tr(n("joins") || n("to_check") ? "New references: {n}" : "New designs: {n}", { n: n("new_designs") }) : null,
    n("new_brands") ? tr("New brands: {n}", { n: n("new_brands") }) : null, n("arrived") ? tr("Arriving: {n}", { n: n("arrived") }) : null,
    n("to_order") ? tr("To order: {n}", { n: n("to_order") }) : null, n("off_order") ? tr("Off order: {n}", { n: n("off_order") }) : null,
    n("joins") ? tr("Join a card: {n}", { n: n("joins") }) : null, n("to_check") ? tr("To check in Review: {n}", { n: n("to_check") }) : null].filter(Boolean).join(" · ");
}
const RECEIPT_FIELD = { supplier: "Supplier", contract: "Contract", invoice_no: "Supplier invoice", invoice_date: "Invoice date", currency: "Currency",
  arrival_date: "Arrival date", customs_decl: "Customs declaration" };
const IMPORT_WARN = {
  hs_differs: (w) => tr("HS code differs from the one on file ({v}); kept.", { v: w.on_file }),
  ikpu_differs: (w) => tr("ИКПУ differs from the one on file ({v}); kept.", { v: w.on_file }),
  receipt_differs: (w) => tr("{f} differs from the arrival document on file ({v}); kept.", { f: tr(RECEIPT_FIELD[w.field] || w.field), v: w.on_file }),
  no_model: () => tr("The piece has no catalogue model, so HS code and ИКПУ cannot be stored yet."),
};
function importChangeWords(c) {
  const out = [];
  if (c.colibri_new + c.colibri_changed > 0) out.push(tr("{n} Colibri fields", { n: c.colibri_new + c.colibri_changed }));
  if (c.receipt === "new") out.push(tr("arrival document: new"));
  if (c.receipt === "fill") out.push(tr("arrival document: filled in"));
  if (c.receipt === "link") out.push(tr("arrival document: linked"));
  if (c.brand_code) out.push(tr("brand barcode"));
  if (c.hs_code) out.push(tr("HS code"));
  if (c.ikpu) out.push("ИКПУ");
  if (c.details > 0) out.push(tr("item details"));
  return out.join("\u00a0· ");
}
// What the folding rule said about the row's design (stk_import, `design`): the card it joins, or the question it becomes.
function importDesignSay(r) {
  const d = r.design;
  if (!d || !(d.with || []).length || d.result === "new") return null;
  const a = d.with[0].article + (d.with.length > 1 ? " +" + (d.with.length - 1) : "");
  return d.result === "joins" ? tr("Joins the card of {a}.", { a })
    : tr("Looks like {a}, but {why}. It is loaded on a card of its own; the question waits in Review.", { a, why: sameWhy(d.reasons) });
}
const importDesignTag = (r) => { const d = (r.design || {}).result;
  return (r.new_design || (d && d !== "new")) ? el("span", { class: "tag info imp-new-design", text: tr(d === "joins" ? "New version" : d === "check" ? "Please check" : "New design") }) : null; };
function importPreview(im) {
  const s = im.res.summary;
  const card = (id, label, n, cls) => el("div", { class: "imp-card" + (cls ? " " + cls : ""), id: "imp-n-" + id },
    el("span", { class: "lbl", text: tr(label) }), el("span", { class: "tc-n keynum", text: String(n) }));
  const nCreate = s.create || 0, toLoad = importToLoad(s);
  const rowText = (r) => {
    if (r.status === "error") return (r.errors || []).map((e) => (IMPORT_ERR[e.code] ? IMPORT_ERR[e.code](e) : e.code));
    const warn = (r.warnings || []).map((w) => (IMPORT_WARN[w.code] ? IMPORT_WARN[w.code](w) : w.code));
    if (r.status === "order") return [blank(r.order_price_uzs) ? tr("Price on request") : tr("Order price {p}.", { p: importMoney(r.order_price_uzs) }),
      blank(r.order_sizes) ? null : tr("Sizes to order: {s}", { s: r.order_sizes }),
      r.new_design ? tr("The design will be created in the Catalogue, not marked new.") : null, importDesignSay(r),
      r.new_brand ? tr("New brand: {b}. Check the spelling.", { b: r.brand }) : null];
    if (r.status === "order_off") return [];
    if (r.status === "pending") return [tr(IMPORT_PENDING[r.reason] || "Not in stock yet. The row is kept and applied when the piece appears.")];
    if (r.status === "create") return [tr(r.state === "in_transit" ? "Will be added to Stock, in transit." : "Will be added to Stock."),
      r.serial_pending ? tr("No serial number yet: it gets a temporary number until it arrives.") : null,
      r.new_design ? tr((r.design || {}).result === "joins" ? "The reference will be created in the Catalogue, marked new." : "The design will be created in the Catalogue, marked new.") : null, importDesignSay(r),
      r.new_brand ? tr("New brand: {b}. Check the spelling.", { b: r.brand }) : null,
      blank(r.price_uzs) ? tr("No retail price in the file.") : tr("Retail price {p}.", { p: importMoney(r.price_uzs) })];
    const priced = r.price ? [tr("Retail price {a} → {b}.", { a: blank(r.price.old) ? "—" : fmtUZS(r.price.old).replace(/ /g, "\u00a0"), b: importMoney(r.price.new) })] : [];
    if (r.status === "same") return [tr("Already on file.")].concat(warn);
    return (r.arrives ? [tr("Arrived: the piece moves to In stock.")] : []).concat(priced, [importChangeWords(r.changes)], warn);
  };
  const STATUS = { create: ["New piece", "info"], update: ["Will update", "info"], same: ["No change", "done"], pending: ["Waiting for the piece", "line"], order: ["To order", "info"], order_off: ["Off order", "line"], error: ["Error", "alert"] };
  const piece = (r) => { const inside = [el("span", { class: "item", text: importPieceName(r) }), " ", el("span", { class: "small" }, importSerial(r))];
    return r.piece_id ? el("button", { type: "button", class: "imp-piece", "data-piece": r.piece_id, onclick: () => openPiece(r.piece_id) }, inside) : el("span", { class: "imp-piece" }, inside); };
  return el("section", { class: "frame", id: "imp-preview", "aria-labelledby": "imp-file-name" },
    el("h2", { class: "h2", id: "imp-file-name", text: tr("File: {f}", { f: im.file }) }),
    el("div", { class: "imp-summary", id: "imp-summary" }, nCreate ? card("create", "New pieces", nCreate) : null, card("update", "Will update", s.update), card("same", "No change", s.same),
      card("pending", "Waiting for the piece", s.pending), card("error", "Errors", s.error, s.error ? "bad" : "")),
    importSummaryLine(s) ? el("p", { class: "small", id: "imp-summary-line", text: importSummaryLine(s) }) : null,
    s.design_failed ? el("p", { class: "small", id: "imp-unsorted", text: tr("Which new references share a card could not be told now. The file can still be loaded.") }) : null,
    s.error ? errorPanel(tr("Rows with errors: {n}", { n: s.error }), tr("Fix the rows with errors and upload the file again. Nothing is loaded while a row is in error."), null, { id: "imp-blocked" })
      : toLoad === 0 ? el("p", { class: "notice", id: "imp-nothing", text: tr("Nothing to load: every row is already on file.") })
      : el("div", { class: "imp-actions" }, el("button", { type: "button", class: "btn primary", id: "imp-apply", disabled: im.busy ? true : null, onclick: importApply,
          text: tr("Load {n} rows", { n: toLoad }) })),
    el("table", { class: "tbl imp", id: "imp-rows" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", class: "imp-n", text: tr("Row") }), el("th", { scope: "col", class: "imp-p", text: tr("Piece") }), el("th", { scope: "col", text: tr("Result") }))),
      el("tbody", {}, im.res.rows.map((r) => el("tr", { class: "imp-" + r.status, "data-row": r.row },
        el("td", { class: "imp-n num", "data-label": tr("Row"), text: String(r.row) }),
        el("th", { scope: "row", class: "imp-p" }, piece(r)),
        el("td", { class: "imp-res" }, el("span", { class: "tag " + STATUS[r.status][1], text: tr(STATUS[r.status][0]) }),
          (r.status === "create" || r.status === "order") && importDesignTag(r) ? [" ", importDesignTag(r)] : null,
          rowText(r).filter(Boolean).map((t) => el("span", { class: "imp-msg", text: t }))))))));
}
