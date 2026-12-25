/* ===========================================================================
   Part 3 — the model page (24 Oct 2026)
   One page per model (article) with a colour switch. The top answers the
   floor's first questions without scrolling on an iPad: name, price, stock and
   sizes, and the crucial facts. Below: the advisor's notes, the specifications
   section by section, the description, matching pieces, and — for the
   catalogue owner — what the data rests on.

   Missing values read "TBC". A value that is not yet confirmed has the word TBC
   after it, one where the brand's own page and Colibri disagree the word Check;
   a tap on the word says why.
   Facts that do not depend on the colour (stones, setting, case, story…) are
   carried over from a sibling colour when this colour has none of its own —
   the research was usually done on one colour of a model.

   In client view (S.client) the page says no brand, reference, number of pieces,
   mark or reason, in its text, its links or its titles: forClient below, and no
   link that carries a reference (the colours and the matching pieces are buttons).
   ========================================================================= */
Object.assign(RU, {
  "Details complete": "Данные заполнены",
  "Marked complete: {m}.": "Отмечено как заполненное: {m}.",
  "Who bought it": "Кто купил",
  "Sold once": "Продано 1 раз",
  "Sold {n} times": "Продано {n} раз",
  "all colours": "все цвета",
  "Names are shown to people with access to clients.": "Имена видны тем, у кого есть доступ к клиентам.",
  "{n} pcs": "{n} шт.",
  "Unknown client": "Клиент не указан",
  "Related party": "Связанное лицо",
  "This colour": "Этот цвет",
  "Return": "Возврат",
  "Ticket {n}": "Чек {n}",
  "No recorded sales yet.": "Продаж пока нет.",
  "Show fewer": "Свернуть",
  "Show all {n}": "Показать все {n}",
  "to order": "под заказ",
  "Sizes to order: {s}": "Размеры под заказ: {s}",
  "Chosen when ordering": "Выбирается при заказе",
  "Can also be ordered": "Также можно заказать",
  "sizes {s}": "размеры {s}",
  "Shipped {date}": "Отправлено {date}",
  "Price when it arrives": "Цена после поступления",
  "Model name and number": "Модель и артикул",
  "Brand": "Бренд",
  "Collection": "Коллекция",
  "Style": "Вид",
  "Gender": "Пол",
  "Metal": "Металл",
  "Metal colour": "Цвет металла",
  "Fineness": "Проба",
  "Metal weight": "Вес металла",
  "Total weight": "Общий вес",
  "Finish": "Отделка",
  "Stones": "Камни",
  "Centre stone": "Центральный камень",
  "Cut": "Огранка",
  "Centre stone weight": "Вес центрального камня",
  "Colour / clarity": "Цвет / чистота",
  "Number of stones": "Количество камней",
  "Total carat weight": "Общий вес камней",
  "Natural or lab-grown": "Природные или выращенные",
  "Certificate": "Сертификат",
  "Setting": "Закрепка",
  "Ring size": "Размер кольца",
  "Resizable": "Можно изменить размер",
  "Length": "Длина",
  "Adjustable length": "Регулируемая длина",
  "Dimensions": "Размеры",
  "Fastening": "Замок серёг",
  "Clasp": "Застёжка",
  "Case": "Корпус",
  "Bezel": "Безель",
  "Gem-set": "Камни на корпусе",
  "Case diameter": "Диаметр корпуса",
  "Thickness": "Толщина",
  "Lug width": "Ширина между ушками",
  "Case shape": "Форма корпуса",
  "Crystal": "Стекло",
  "Case back": "Задняя крышка",
  "Water resistance": "Водонепроницаемость",
  "Movement": "Механизм",
  "Calibre": "Калибр",
  "Power reserve": "Запас хода",
  "Complications": "Функции",
  "Dial": "Циферблат",
  "Luminous": "Люминесценция",
  "Strap / bracelet": "Ремешок / браслет",
  "Quick-change strap": "Быстрая смена ремешка",
  "Extra strap included": "Дополнительный ремешок",
  "Model": "Модель",
  "Size and fit": "Размер и посадка",
  "Dial and strap": "Циферблат и ремешок",
  "Specifications": "Характеристики",
  "For the advisor": "Для консультанта",
  "The story": "История",
  "Signature line of the brand": "Знаковая линия бренда",
  "Wear as a set": "Носить в комплекте",
  "Can be stacked with other pieces": "Можно сочетать с другими изделиями",
  "Pairs with": "Сочетается с",
  "Occasion": "Повод",
  "Good to know": "Полезно знать",
  "Description": "Описание",
  "Matching pieces": "Парные изделия",
  "Same collection": "Из той же коллекции",
  "Not yet confirmed": "Ещё не подтверждено",
  "Check": "Проверить",
  "The brand's page and Colibri differ — check the piece": "Данные бренда и Colibri расходятся — проверьте изделие",
  "Taken from another colour of this model": "Взято из другого цвета этой модели",
  "{a} of {b} details on file": "Заполнено: {a} из {b}",
  "Data and sources": "Данные и источники",
  "Only you see this block.": "Этот блок видите только вы.",
  "Confidence": "Достоверность",
  "Checked against": "Сверено с",
  "Name on the receipt": "Наименование в чеке",
  "Notes": "Заметки",
  "Colibri and the source differ": "Colibri и источник расходятся",
  "Colibri only": "Только Colibri",
  "high": "высокая", "medium": "средняя", "low": "низкая",
  "Not found online": "В интернете не найдено",
  "{n} piece": "{n} шт.", "{n} pieces": "{n} шт.",
  "size {s}": "размер {s}",
  "Sizes": "Размеры",
  "No stones": "Без камней",
  "Case size, mm": "Размер корпуса, мм",
  "Arrived": "Поступление",
  "Open reports": "Открытые замечания",
  "Photos": "Фото",
  "Breadcrumbs": "Навигационная цепочка",
  "Photo {n}": "Фото {n}",
  "Photo of another colour": "Фото другого цвета",
});

// Attribute keys: label, unit, and whether the value depends on the colour.
const ATTR = {
  subcategory: { l: "Style" }, gender: { l: "Gender" }, collection: { l: "Collection" }, model_name: { l: "Model" },
  metal: { l: "Metal" }, metal_colour: { l: "Metal colour", colour: true }, fineness: { l: "Fineness" },
  metal_weight_g: { l: "Metal weight", u: "g", colour: true }, total_weight_g: { l: "Total weight", u: "g", colour: true },
  finish: { l: "Finish" }, stones: { l: "Stones" }, centre_stone_type: { l: "Centre stone" }, centre_stone_cut: { l: "Cut" },
  centre_stone_carat: { l: "Centre stone weight", u: "ct" }, centre_stone_colour_clarity: { l: "Colour / clarity" },
  stone_count: { l: "Number of stones" }, total_stone_carat: { l: "Total carat weight", u: "ct" },
  natural_or_lab: { l: "Natural or lab-grown" }, certificate: { l: "Certificate" }, setting: { l: "Setting" },
  ring_size: { l: "Ring size", colour: true }, resizable: { l: "Resizable" }, chain_or_bracelet_length_cm: { l: "Length", u: "cm" },
  adjustable_length: { l: "Adjustable length" }, dimensions: { l: "Dimensions" }, earring_fastening: { l: "Fastening" },
  clasp_type: { l: "Clasp" },
  case_material: { l: "Case" }, bezel_material: { l: "Bezel" }, gem_set: { l: "Gem-set" }, case_diameter_mm: { l: "Case diameter", u: "mm" },
  case_thickness_mm: { l: "Thickness", u: "mm" }, lug_width_mm: { l: "Lug width", u: "mm" }, case_shape: { l: "Case shape" },
  crystal: { l: "Crystal" }, case_back: { l: "Case back" }, water_resistance_m: { l: "Water resistance", u: "m" },
  movement_type: { l: "Movement" }, calibre: { l: "Calibre" }, power_reserve_h: { l: "Power reserve", u: "h" },
  complications: { l: "Complications" }, dial_colour_finish: { l: "Dial" }, luminous: { l: "Luminous" },
  strap_material_colour: { l: "Strap / bracelet" }, clasp: { l: "Clasp" }, quick_change_strap: { l: "Quick-change strap" },
  extra_strap_included: { l: "Extra strap included" },
  // never inherited: written for one colour
  name_en: { colour: true }, name_ru: { colour: true }, receipt_name: { colour: true }, description_en: { colour: true },
};
const UNITS = { g: ["g", "г"], ct: ["ct", "кт"], cm: ["cm", "см"], mm: ["mm", "мм"], m: ["m", "м"], h: ["h", "ч"] };
const SECTIONS = [["identity", "Model"], ["metal", "Metal"], ["stones", "Stones"], ["size", "Size and fit"],
  ["watch_case", "Case"], ["movement", "Movement"], ["dial_strap", "Dial and strap"]];
const SPEC_SKIP = new Set(["name_en", "name_ru", "receipt_name", "extra", "motif_story_en", "motif_story_ru", "brand_icon", "stackable", "matching_pieces", "occasion"]);
// v13 (4 Nov 2026): spec rows that only apply to some kinds of jewellery. When a
// piece is not one of these kinds and the value is empty, the row is dropped
// rather than shown as "TBC" (a ring has no clasp, earrings have no ring size).
// A value that is present is always shown, whatever the kind.
const SPEC_ONLY_FOR = {
  ring_size: ["ring"], resizable: ["ring"],
  chain_or_bracelet_length_cm: ["necklace", "bracelet"], adjustable_length: ["necklace", "bracelet"],
  earring_fastening: ["earrings"], clasp_type: ["necklace", "bracelet"],
};
// The words the database reads as "no stones" (cat_rebuild_facets_v2). Any other text names a stone, also one the filters do not know (tourmaline).
const STONELESS = new Set(["", "none", "no stones", "without stones", "без камней", "нет камней"]);
const namesStone = (text) => !STONELESS.has(String(text || "").trim().toLowerCase());
// 25 Dec 2026: facts that exist only once a piece is made. A colour shown as "to order" leaves their empty rows out;
// a value on file (the brand's standard) is shown.
const ONCE_MADE = new Set(["certificate", "ring_size", "total_weight_g", "centre_stone_colour_clarity"]);
// Short enumerated values read in Russian; free text stays as written (the RU pass comes later).
const VALUE_RU = {
  yes: "да", no: "нет", women: "женское", men: "мужское", unisex: "унисекс", automatic: "автоматический", quartz: "кварцевый",
  manual: "механический с ручным заводом", white: "белый", yellow: "жёлтый", rose: "розовый", "two-tone": "двухцветный", black: "чёрный",
  gold: "золото", silver: "серебро", steel: "сталь", "stainless steel": "нержавеющая сталь", titanium: "титан", platinum: "платина",
  natural: "природные", "lab-grown": "выращенные", polished: "полированная", satin: "сатинированная", diamonds: "бриллианты", diamond: "бриллиант",
  brilliant: "круглая бриллиантовая", round: "круглая", tonneau: "тонно", cushion: "подушка", square: "квадратная", rectangular: "прямоугольная",
  sapphire: "сапфировое", "sapphire display": "прозрачная (сапфир)", solid: "глухая", date: "дата", chronograph: "хронограф",
  "small seconds": "малая секундная стрелка", skeleton: "скелетон", gmt: "GMT", "moon phase": "фаза Луны", retrograde: "ретроградная индикация",
  everyday: "на каждый день", evening: "вечер", gift: "подарок", engagement: "помолвка", wedding: "свадьба", statement: "акцент",
  solitaire: "солитер", band: "кольцо-бэнд (дорожка)", eternity: "дорожка по кругу", cocktail: "коктейльное", signet: "печатка", stackable: "наборное",
  pendant: "подвеска", choker: "чокер", chain: "цепь", tennis: "теннисный", collier: "колье", studs: "пусеты", hoops: "кольца", drops: "подвесные",
  "ear cuff": "каффа", climbers: "клаймберы", bangle: "жёсткий", cuff: "кафф", cord: "на шнурке", dress: "классические", sport: "спортивные",
  complication: "с усложнениями", post: "штифт", "lever-back": "английский замок", "clip-on": "клипсы", hook: "крючок", "hinged hoop": "конго",
  lobster: "карабин", "spring ring": "пружинное кольцо", box: "коробочка", slider: "слайдер", toggle: "тогл", hidden: "скрытый",
  "pin buckle": "пряжка", folding: "раскладывающаяся", deployant: "раскладывающаяся", butterfly: "бабочка", prong: "крапан", bezel: "глухая",
  "pavé": "паве", channel: "рельсовая", invisible: "невидимая", bead: "корнеровая", gypsy: "цыганская",
};
const METAL_NAMES = {
  white_gold: ["White gold", "Белое золото"], yellow_gold: ["Yellow gold", "Жёлтое золото"], rose_gold: ["Rose gold", "Розовое золото"],
  gold: ["Gold", "Золото"], platinum: ["Platinum", "Платина"], silver: ["Silver", "Серебро"], steel: ["Steel", "Сталь"], titanium: ["Titanium", "Титан"],
  ceramic: ["Ceramic", "Керамика"], carbon: ["Carbon", "Карбон"], aluminium: ["Aluminium", "Алюминий"], rubber: ["Rubber", "Каучук"], leather: ["Leather", "Кожа"],
};
const STONE_NAMES = {
  diamond: ["Diamonds", "Бриллианты"], lab_diamond: ["Lab-grown diamonds", "Выращенные бриллианты"], sapphire: ["Sapphires", "Сапфиры"],
  emerald: ["Emeralds", "Изумруды"], ruby: ["Rubies", "Рубины"], rubellite: ["Rubellite", "Рубеллит"], tsavorite: ["Tsavorite", "Цаворит"],
  tanzanite: ["Tanzanite", "Танзанит"], topaz: ["Topaz", "Топаз"], amethyst: ["Amethyst", "Аметист"], pearl: ["Pearls", "Жемчуг"],
  mother_of_pearl: ["Mother-of-pearl", "Перламутр"], opal: ["Opals", "Опалы"], turquoise: ["Turquoise", "Бирюза"], malachite: ["Malachite", "Малахит"],
  lapis: ["Lapis lazuli", "Лазурит"], onyx: ["Onyx", "Оникс"], agate: ["Agate", "Агат"], crystal: ["Crystal", "Кристалл"],
};
const MOVEMENT_NAMES = { automatic: ["Automatic", "Автоматический"], quartz: ["Quartz", "Кварцевый"], manual: ["Hand-wound", "Ручной завод"] };
const nm = (dict, k) => (dict[k] ? dict[k][LANG === "ru" ? 1 : 0] : k);
const COLOUR_OF_CODE = { WG: "white", YG: "yellow", PG: "rose", RG: "rose" };

// v10 (26 Oct 2026): an attribute's own Russian (from cat_text_ru) wins over the short-word dictionary.
const ruA = (a) => (a && LANG === "ru" && a.ru ? a.ru : ruValue(a && a.value));
function ruValue(v) {
  if (LANG !== "ru" || !v) return v;
  const whole = VALUE_RU[String(v).toLowerCase().trim()];
  if (whole) return whole;
  // A list of short words ("date, chronograph") reads item by item; anything else stays as written.
  const parts = String(v).split(/\s*,\s*/);
  if (parts.length > 1 && parts.every((p) => VALUE_RU[p.toLowerCase()])) return parts.map((p) => VALUE_RU[p.toLowerCase()]).join(", ");
  return v;
}
function withUnit(key, v) {
  const u = ATTR[key] && ATTR[key].u;
  if (!u || !/^[\d.,\s×x]+$/.test(String(v))) return v;
  return v + " " + UNITS[u][LANG === "ru" ? 1 : 0];
}

/* The attribute set for one colour: its own values, then the colour-free values
   of its sibling colours, then what follows from the colour code itself. */
// `model` is the model the colours belong to: the model page passes its own, the selection each line's.
function attrsFor(variants, v, model) {
  const out = {};
  for (const [k, a] of Object.entries(v.attributes || {})) out[k] = { ...a };
  const others = variants.filter((x) => x !== v).sort((a, b) => Object.keys(b.attributes || {}).length - Object.keys(a.attributes || {}).length);
  for (const o of others) {
    for (const [k, a] of Object.entries(o.attributes || {})) {
      if (out[k] || (ATTR[k] && ATTR[k].colour)) continue;
      out[k] = { ...a, inherited: true };
    }
  }
  const c = COLOUR_OF_CODE[(v.colour_code || "").toUpperCase()];
  if (c && (!out.metal_colour || out.metal_colour.inherited)) out.metal_colour = { value: c, flag: "colibri_only" };
  const sizes = [...new Set((v.pieces || []).map((p) => p.size).filter(Boolean))];
  if (sizes.length && !out.ring_size && variants[0] && model && model.retail_category === "ring") out.ring_size = { value: sizes.join(", "), flag: "colibri_only" };
  return out;
}
function mark(a) {
  if (!a || S.client || !["conflict", "unconfirmed"].includes(a.flag)) return null;
  const conflict = a.flag === "conflict";
  const word = tr(conflict ? "Check" : "TBC"), why = tr(conflict ? "The brand's page and Colibri differ — check the piece" : "Not yet confirmed");
  return el("button", { type: "button", class: "unv" + (conflict ? " conflict" : ""), title: why, "aria-label": word + ": " + why, onclick: () => toast(why), text: word });
}
function valueNode(key, a) {
  if (!a || a.value === null || a.value === undefined || a.value === "") return S.client ? null : el("span", { class: "tbc", text: tr("TBC") });
  return el("span", { class: "val" + (a.inherited && !S.client ? " inh" : ""), title: a.inherited && !S.client ? tr(a.version ? "Taken from another version of this design" : "Taken from another colour of this model") : null }, [withUnit(key, cap(ruA(a))), mark(a)]);
}

/* What a client may read. A text that names the brand, a reference of the design or Colibri is not shown at all (null);
   a design's name only loses that part of it. For staff both leave the text as it is.
   The brand and the reference are found however they are written: in any case, with or without accents, their parts
   joined by a space, any hyphen, a dot, a slash or nothing, the brand also in Russian letters. Only as words of their
   own ("Ingenius" is not Genius). No look-behind in the patterns: an older Safari would not open the page. */
// The house brands in Russian letters, as a load or a colleague may write them; the first is what the brand's name begins with.
const BRAND_SPELT = [["Messika", "Мессика"], ["Fabio", "Fabio", "Фабио", "Фабио Коллекшн"], ["Palmiero", "Пальмиеро"], ["Stephen Webster", "Стивен Вебстер"], ["Chimento", "Кименто"],
  ["Bulgari", "Bvlgari", "Булгари", "Бвлгари"], ["Hublot", "Хублот", "Убло"], ["Chronoswiss", "Хроносвисс"], ["Cyrus", "Сайрус", "Кирус"], ["Dinh Van", "Динь Ван", "Дин Ван"], ["Gerald Charles", "Джеральд Чарльз", "Жеральд Шарль"],
  ["Genius", "Джениус"], ["Leo Pizzo", "Лео Пиццо"], ["Akillis", "Акиллис"], ["Vhernier", "Верньер"], ["Franck Muller", "Франк Мюллер"], ["Girard-Perregaux", "Жирар-Перрего"]];
const AN = "\\p{L}\\p{N}", GAP = "[^" + AN + "]{0,3}";   // a letter or a digit; what may stand between two parts of a name
// A text in small letters without its accents, and for each of its characters the place in the text it came from.
function folded(t) {
  let s = "", i = 0;
  const at = [];
  for (const ch of String(t)) {
    for (const c of ch.normalize("NFD").toLowerCase()) if (!/[\p{M}\p{Cf}]/u.test(c)) { s += c; for (let k = 0; k < c.length; k++) at.push(i); }
    i += ch.length;
  }
  at.push(i);
  return { s, at };
}
const partsOf = (w) => folded(w).s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// A Russian spelling in any case: Мессика, Мессики; Вебстер, Вебстера.
const inCases = (w) => (/[бвгджзклмнпрстфхцчшщ]$/.test(w) ? w + "(?:а|у|ом|ем|е|ы|и)?" : /[а-я]а$/.test(w) ? w.slice(0, -1) + "(?:а|и|ы|е|у|ои)" : w);
const refsOf = (m, variants) => [...new Set([m.article, m.model_id, ...(variants || []).map((x) => x.variant_id),
  ...(m.fold ? [m.fold.design_no, ...m.fold.versions.flatMap((x) => [x.article, x.model_id, x.variant_id])] : [])].filter(Boolean).map(String))];
function staffPatterns(m, variants) {
  const out = [], brand = partsOf(m.brand || "").join(" ");
  const names = [...(brand ? [brand] : []), "colibri", ...BRAND_SPELT.filter(([b]) => (brand + " ").startsWith(partsOf(b).join(" ") + " ")).flatMap((x) => x.slice(1))];
  for (const w of names) out.push(new RegExp("(^|[^" + AN + "])(" + partsOf(w).map(inCases).join(GAP) + "(?:['’ʼ`´]s?)?)(?![" + AN + "])", "gu"));
  const refs = new Set();
  for (const r of refsOf(m, variants)) {
    if (r.length > 3) refs.add(r);
    for (const p of partsOf(r)) if (p.length > 4 && /\p{N}/u.test(p)) refs.add(p);   // "81010" says 81010-11
  }
  for (const r of refs) {
    const parts = partsOf(r), all = parts.join("");
    if (!all) continue;
    // its characters, with a gap where its parts meet or a letter meets a digit, and in a long one a single sign anywhere
    let p = "", n = 0;
    const joins = new Set(parts.map((x) => (n += x.length)));
    [...all].forEach((c, i) => {
      const next = all[i + 1];
      p += c + (next === undefined ? "" : joins.has(i + 1) || /\p{N}/u.test(c) !== /\p{N}/u.test(next) ? GAP : all.length > 5 ? "[^" + AN + "]?" : "");
    });
    const side = (c) => (/\p{N}/u.test(c) ? "\\p{N}" : AN);   // beside a digit a letter may stand: "REF81010", "81010A"
    const re = new RegExp("(^|[^" + side(all[0]) + "])(" + p + ")(?![" + side(all[all.length - 1]) + "])", "gu");
    re.ref = true;
    out.push(re);
  }
  return out;
}
// Where the staff's words stand in a text: [from, to] pairs, each with what belongs to it and would be left as a scrap
// (the rest of a longer reference, "ref." or "by" before it).
function staffSpans(t, m, variants) {
  const { s, at } = folded(t), found = [];
  for (const re of staffPatterns(m, variants)) {
    for (let hit; (hit = re.exec(s));) {
      let from = hit.index + hit[1].length, to = from + hit[2].length;
      if (re.ref) {
        from -= (s.slice(0, from).match(/[\p{L}\p{N}]{1,4}$/u) || [""])[0].length;
        to += s.slice(to).match(/^[\p{L}\p{N}]*(?:[-\u2010-\u2015\u2212._/]+(?:\p{L}*\p{N}[\p{L}\p{N}]*|\p{L}{1,3}(?![\p{L}\p{N}])))*/u)[0].length;
      }
      for (let lead; (lead = s.slice(0, from).match(/(?:^|[^\p{L}\p{N}])((?:by|from|ref|reference|art|article|от|арт|артикул|no|№)[\s.:№#]*)$/u));) from -= lead[1].length;
      found.push([at[from], at[to]]);
      re.lastIndex = Math.max(to, hit.index + 1);
    }
  }
  found.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b] of found) { const last = out[out.length - 1]; if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]); }
  return out;
}
const forClient = (t, m, variants) => (S.client && t && staffSpans(t, m, variants).length ? null : t);
function nameShown(t, m, variants) {
  if (!S.client || !t) return t;
  const text = String(t), own = partsOf(text).join(""), kind = () => typeName(m.retail_category) || catName(m.category);
  if (refsOf(m, variants).some((r) => partsOf(r).join("") === own)) return kind();   // the reference itself, however short
  const spans = staffSpans(text, m, variants);
  if (!spans.length) return t;
  let left = "", i = 0;
  for (const [a, b] of spans) { left += text.slice(i, a) + " "; i = b; }
  left = (left + text.slice(i)).replace(/[([{«“"]\s*[)\]}»”"]/g, " ").replace(/\s+/g, " ").replace(/([·,/|\u2010-\u2015-])(?: ?[·,/|\u2010-\u2015-])+/g, "$1").replace(/ ,/g, ",").replace(/^[\s·,;:./|\u2010-\u2015-]+|[\s·,;:/|\u2010-\u2015-]+$/g, "");
  return /\p{L}/u.test(left) ? left : kind();
}

/* ---------------------------------------------------------------- the page */
const BACK_ARROW = ["M10 19l-7-7 7-7", "M3 12h18"];
// The one way back, above the page: "Catalogue" returns to the list exactly as it was (its filters and its place), or opens
// a list that fits when the page was opened by a link. Opened from another tool's page (a client's purchase in the CRM, a
// piece in the Inventory), it returns there and says so (ui/back.js); with no way back left it is the normal one.
function backLink(fallbackHash) {
  const toList = () => goBack(fallbackHash);
  return xtBack()
    ? el("button", { class: "mp-back xt", type: "button", onclick: () => { kitBackGo(LANG).then((went) => { if (!went && !kitBackHere()) toList(); }); } }, [svg(BACK_ARROW), kitBackLabel(LANG)])
    : el("button", { class: "mp-back", type: "button", onclick: toList }, [svg(BACK_ARROW), tr("Catalogue")]);
}
function renderModel() {
  const M = S.model;
  if (!M || (!M.data && !M.error)) return [el("div", { class: "mp-skel" }, [el("div", { class: "skel" }), el("div", { class: "skel" })])];
  if (M.error) return [backLink("#/"), M.gone ? el("div", { class: "empty" }, [el("div", { class: "serif", text: M.error })]) : loadFailed(M.error)];
  const { model: m, variants, expected, linked, reports } = M.data;
  if (!variants.length) return [backLink("#/"), el("div", { class: "empty", text: S.client ? tr("On request") : tr("TBC") })];
  const v = colourShown(variants, parseHash().params.get("v"));
  const A = attrsFor(variants, v, m);
  // from another version of the design: only what the service lends (collection, style, setting)
  for (const [k, a] of Object.entries(M.data.borrow || {})) if (!A[k]) A[k] = { ...a, inherited: true, version: true };
  const may = (t) => forClient(t, m, variants);
  const modelName = (A.model_name && A.model_name.value) || m.model_name;
  if (S.client) for (const k of Object.keys(A)) if (may(A[k].value) === null || may(A[k].ru) === null) delete A[k];
  const collection = may(m.collection);
  const val = (k) => (A[k] && A[k].value) || null;

  const title = nameShown(modelName || m.collection || typeName(m.retail_category) || catName(m.category), m, variants);
  const sub = [collection && !String(title).toLowerCase().includes(String(collection).toLowerCase()) ? collection : null, typeName(m.retail_category)].filter(Boolean).join(" · ");
  const pieces = v.pieces || [];
  const sizes = [...new Set(pieces.map((p) => p.size).filter(Boolean))];

  // ---- the price: until a colour is chosen, "from" the lowest when the prices differ among the colours that stand as the
  // one shown does (in stock beside in stock, to order beside to order); the colour chosen shows its own. A colour shown
  // without a price keeps its own words, or none: another colour's price is not its price
  const stands = (x) => { const a = stateShown(x); return ["in", "transit", "order", "out"].includes(a) ? a : "held"; };
  const chosen = parseHash().params.get("v") === v.variant_id;
  const priced = chosen ? [v] : variants.filter((x) => stands(x) === stands(v));
  const pricesOf = (x) => {
    if (stands(v) === "order") return [x.order_price_uzs];
    const own = (x.pieces || []).map((p) => p.price_uzs).filter(Boolean);
    return own.length ? own : [x.price_uzs];
  };
  const prices = pricesOf(v).some(Boolean) ? priced.flatMap(pricesOf).filter(Boolean) : [];
  const lo = prices.length ? Math.min(...prices) : null, hi = prices.length ? Math.max(...prices) : null;
  const price = stands(v) === "order" ? orderPriceLine(lo, hi) : priceLine({ price_min_uzs: lo, price_max_uzs: hi })
    || ((v.transit || []).length && !v.in_stock ? tr("Price when it arrives") : "");

  // ---- colour switch
  const colourName = (x) => {
    const code = (x.colour_code || "").toUpperCase();
    if (COLOUR_NAMES[code]) return COLOUR_NAMES[code][LANG === "ru" ? 1 : 0];
    const own = (LANG === "ru" && x.colour_name_ru) || x.colour_name_en;
    // a client reads no code and no reference: a colour without a name that can be shown has its number
    return S.client ? may(own) || tr("Colour {n}", { n: variants.indexOf(x) + 1 }) : own || x.colour_code || x.variant_id;
  };
  const versions = versionRows(m, v);
  const switcher = versions || (variants.length > 1 ? el("div", { class: "mp-colours", role: "group", "aria-label": tr("Colours") }, variants.map((x) => {
    const code = (x.colour_code || "").toUpperCase(), state = stateShown(x);
    const word = state === "in" ? null : el("span", { class: "cnt", text: tr(STOCK_WORD[state]).toLowerCase() });
    return el("button", { type: "button", class: "chip mp-colour" + (state === "out" ? " out" : ""), "aria-pressed": x === v ? "true" : "false",
      onclick: () => {
        try { history.replaceState(history.state, "", shownHash("#/model/" + encodeURIComponent(m.model_id) + "?v=" + encodeURIComponent(x.variant_id))); } catch (err) { /* ignore */ }
        render();
        const on = $(".mp-colour[aria-pressed=true]"); if (on) on.focus({ preventScroll: true });   // the page was drawn again: a keyboard stays where it was
      },
    }, [el("span", { class: "dot " + (COLOUR_NAMES[code] ? code : "other") }), el("span", { text: colourName(x) }), word]);
  })) : null);

  // ---- the crucial facts
  const material = (() => {
    if (m.category === "jewellery") {
      const colour = val("metal_colour"), metal = val("metal"), fine = val("fineness");
      if (!metal && !colour) return may(m.material) ? { value: m.material, flag: "colibri_only" } : null;
      const metalWord = metal && colour && /gold|золот/i.test(metal) ? nm(METAL_NAMES, colour + "_gold") : [colour ? ruValue(colour) : null, metal ? ruValue(metal) : null].filter(Boolean).join(" ");
      return { value: [metalWord, fine].filter(Boolean).join(", "), flag: worst([A.metal, A.metal_colour, A.fineness]) };
    }
    return A.case_material || A.strap_material_colour || (may(m.material) ? { value: m.material, flag: "colibri_only" } : null);
  })();
  const stones = (() => {
    const s = A.stones; const ct = A.total_stone_carat;
    if (!s && !ct) return null;
    const words = s ? ruA(s) : null;
    return { value: [words, ct ? withUnit("total_stone_carat", ct.value) : null].filter(Boolean).join(", "), flag: worst([s, ct]), inherited: (s && s.inherited) || (ct && ct.inherited) };
  })();
  // v13: a piece with no stones (the app's convention is an empty stone_keys —
  // the same as the "no stones" filter) reads one "No stones" line instead of a
  // column of empty stone rows. Watches and accessories have no stones block.
  const noStones = m.category === "jewellery" && (m.stone_keys || []).length === 0 && !namesStone(A.stones && A.stones.value);
  const orderedOnly = availOf(v) === "order";
  const sizeFact = (() => {
    if (m.retail_category === "ring") return sizes.length ? { value: sizes.join(", "), flag: "colibri_only" } : A.ring_size || (orderedOnly ? { value: tr("Chosen when ordering") } : null);
    if (m.category === "watch") return A.case_diameter_mm ? { ...A.case_diameter_mm, value: withUnit("case_diameter_mm", A.case_diameter_mm.value) } : null;
    if (A.chain_or_bracelet_length_cm) return { ...A.chain_or_bracelet_length_cm, value: withUnit("chain_or_bracelet_length_cm", A.chain_or_bracelet_length_cm.value) };
    return A.dimensions || null;
  })();
  const sizeLabel = m.retail_category === "ring" ? tr("Ring size") : m.category === "watch" ? tr("Case diameter") : A.chain_or_bracelet_length_cm ? tr("Length") : tr("Dimensions");
  // a fact with nothing in it reads TBC; the client's page leaves it out
  const fact = (label, a, links) => {
    const linked = links && links.length;
    if (S.client && !linked && !(a && a.value)) return null;
    return el("div", { class: "fact" + (linked ? " linked" : "") }, [el("dt", { text: label }), el("dd", {}, linked ? factLinks(links, a) : [valueNode("", a)])]);
  };
  // v7 (25 Oct 2026): the facts open the list of everything that shares them.
  const colourMetal = COLOUR_OF_CODE[(v.colour_code || "").toUpperCase()];
  const metalKeys = colourMetal ? [colourMetal + "_gold"]
    : (m.metal_keys || []).filter((k) => m.category === "accessory" || !["rubber", "leather"].includes(k));
  const gKey = A.gender && GENDERS[String(A.gender.value).toLowerCase()] ? String(A.gender.value).toLowerCase() : m.gender;
  const collectionVal = A.collection || (collection ? { value: collection, flag: "colibri_only" } : null);
  const facts = el("dl", { class: "facts" }, [
    S.client ? null : fact(tr("Brand"), null, [{ text: m.brand, href: listHash({ brands: [m.brand] }) }]),
    fact(tr("Collection"), collectionVal, m.collection && !S.client ? [{ text: collectionVal ? collectionVal.value : m.collection, href: listHash({ brands: [m.brand], collections: [m.collection] }) }] : null),
    fact(tr("Category"), null, [{ text: catName(m.category), href: listHash({ category: m.category }) }, { text: typeName(m.retail_category), href: listHash({ types: [m.retail_category] }) }].filter((x, i, all) => !i || x.text !== all[0].text)),
    S.client ? null : fact(tr("Model name and number"), { value: [modelName, v.variant_id].filter(Boolean).join(" · ") }),
    fact(tr("Material"), material, material && metalKeys.length ? [{ text: material.value, href: listHash({ category: m.category, metals: metalKeys }) }] : null),
    m.category === "watch"
      ? fact(tr("Movement"), A.movement_type ? { ...A.movement_type, value: ruValue(A.movement_type.value) } : null,
          m.movement ? [{ text: ruValue(A.movement_type ? A.movement_type.value : m.movement), href: listHash({ category: "watch", movements: [m.movement] }) }] : null)
      : m.category !== "accessory"
        ? fact(tr("Stones"), noStones ? { value: tr("No stones") } : stones, (!noStones && stones && (m.stone_keys || []).length)
            ? [...m.stone_keys.map((k) => ({ text: nm(STONE_NAMES, k), href: listHash({ category: m.category, stones: [k] }) })),
               ...(A.total_stone_carat ? [{ text: withUnit("total_stone_carat", A.total_stone_carat.value) }] : [])] : null)
        : null,
    m.category !== "accessory" ? fact(sizeLabel, sizeFact) : null,
    fact(tr("Gender"), A.gender ? { ...A.gender, value: ruValue(A.gender.value) } : null,
      gKey ? [{ text: cap(ruValue(A.gender ? A.gender.value : gKey)), href: listHash({ category: m.category, genders: [gKey] }) }] : null),
  ]);

  // v8 (26 Oct 2026): pieces shipped by the brand, not in Colibri yet.
  const transit = v.transit || [];
  const tSizes = [...new Set(transit.map((p) => p.size).filter(Boolean))];
  const shipped = [...new Set(transit.map((p) => p.shipped_on).filter(Boolean))].map((d) => d.split("-").reverse().join("."));
  const transitLine = transit.length && !S.client
    ? el("span", { class: "mp-transit", text: [tr("{n} in transit", { n: transit.length }), tSizes.length && !v.in_stock ? tr("Sizes") + ": " + tSizes.join(", ") : null,
        shipped.length ? tr("Shipped {date}", { date: shipped.join(", ") }) : null].filter(Boolean).join(" · ") }) : null;
  // v19 (30 Nov 2026): a colour marked "to order" with no piece says To order; one with pieces keeps today's view and adds a line.
  const avail = availOf(v);
  const toOrder = avail === "order";
  const orderSizes = v.to_order && v.order_sizes ? String(v.order_sizes) : null;
  // F6 (2 Dec 2026): whenever a colour of the design is marked and the colour shown has pieces; naming the marked
  // colours when another than the one shown can be ordered
  const marked = variants.filter((x) => x.to_order);
  const orderLine = marked.length && (avail === "in" || avail === "transit")
    ? el("span", { class: "mp-order", text: tr("Can also be ordered") + (marked.length === 1 && marked[0] === v
        ? (orderSizes ? ": " + tr("sizes {s}", { s: orderSizes }) : "")
        : ": " + marked.map((x) => colourName(x) + (x.order_sizes ? ", " + tr("sizes {s}", { s: String(x.order_sizes) }) : "")).join("; ")) })
    : null;
  // Held (22 Dec 2026): how many pieces, and which is which when there is more than one reason. In client view the word only,
  // and the same one for a sold-out colour (app.js stateShown).
  const rest = heldState(v) || stateShown(v);
  const why = rest === "out" || S.client ? [] : HELD_COUNTS.filter(([k]) => v[k] > 0);
  const heldLine = !why.length ? null : el("span", { text: why.length > 1 ? why.map(([k, st]) => tr(STOCK_WORD[st]) + ": " + v[k]).join(" · ")
    : tr(v[why[0][0]] === 1 ? "{n} piece" : "{n} pieces", { n: v[why[0][0]] }) });
  const stock = v.in_stock
    ? el("div", { class: "mp-stock" }, [stockWord("in"),
        S.client ? null : el("span", { text: tr(pieces.length === 1 ? "{n} piece" : "{n} pieces", { n: pieces.length || v.qty_stock }) }),
        sizes.length ? el("span", { text: tr("Sizes") + ": " + sizes.join(", ") }) : null, transitLine, orderLine])
    : transit.length
    ? el("div", { class: "mp-stock" }, [stockWord("transit"), transitLine, orderLine])
    : toOrder
    ? el("div", { class: "mp-stock" }, [stockWord("order"),
        orderSizes ? el("span", { class: "mp-order", text: tr("Sizes to order: {s}", { s: orderSizes }) }) : null])
    : el("div", { class: "mp-stock" }, [stockWord(rest), heldLine,
        v.arrival_years && v.arrival_years.length && !S.client ? el("span", { text: tr("Arrived") + ": " + v.arrival_years.join(", ") }) : null]);

  const pick = cartPageButton(m, v), report = reportButton();
  pick.classList.add("primary");
  if (report) report.classList.add("quiet");
  const top = el("section", { class: "mp-top" }, [
    gallery(M.data.photos || [], v, title),
    el("div", { class: "mp-info" }, [
      newBlock(m),
      S.client ? null : el("div", { class: "brandname", text: m.brand }),
      el("h1", { class: "mp-title", text: title }),
      el("div", { class: "mp-sub" }, [sub, S.client ? null : el("span", { class: "ref", text: " · " + tr("Ref.") + " " + v.variant_id })]),
      switcher,
      price ? el("div", { class: "mp-price" + (v.in_stock || toOrder ? "" : " out"), text: price }) : null,
      stock,
      piecesBlock(M.data, v),
      facts,
      el("div", { class: "mp-actions" }, [pick, report]),
    ]),
  ]);

  // ---- for the advisor
  const story = LANG === "ru" ? (A.motif_story_ru || A.motif_story_en) : (A.motif_story_en || A.motif_story_ru);
  const advisorRows = [];
  if (story) advisorRows.push(el("p", { class: "story" }, [story.value, mark(story)]));
  const yes = (a) => a && String(a.value).toLowerCase().startsWith("yes");
  const tags = [];
  if (yes(A.brand_icon)) tags.push(tr("Signature line of the brand"));
  if (yes(A.stackable)) tags.push(tr("Can be stacked with other pieces"));
  if (tags.length) advisorRows.push(el("div", { class: "chiprow" }, tags.map((t) => el("span", { class: "chip static", text: t }))));
  const adv = (label, a) => (a ? el("div", { class: "adv" }, [el("div", { class: "lbl", text: label }), el("div", {}, [ruA(a), mark(a)])]) : null);
  if (!S.client) advisorRows.push(adv(tr("Occasion"), A.occasion), adv(tr("Pairs with"), A.matching_pieces), adv(tr("Good to know"), A.extra));
  const advisor = advisorRows.filter(Boolean).length ? el("section", { class: "frame advisor" }, [el("h2", { class: "h2", text: tr(S.client ? "The story" : "For the advisor") }), ...advisorRows]) : null;

  // ---- specifications, section by section
  const exp = (expected || []).filter((e) => !SPEC_SKIP.has(e.key));
  const extraKeys = Object.keys(A).filter((k) => ATTR[k] && ATTR[k].l && !SPEC_SKIP.has(k) && !exp.some((e) => e.key === k));
  // v13: a row for a spec that doesn't apply to this kind of piece is dropped
  // when empty (kept when it has a value).
  const filled = (k) => !!(A[k] && A[k].value);
  const rcOK = (k) => (!SPEC_ONLY_FOR[k] || SPEC_ONLY_FOR[k].includes(m.retail_category)) && !(orderedOnly && ONCE_MADE.has(k) && !filled(k));
  const specSections = SECTIONS.map(([sec, label]) => {
    // v13: a stoneless piece shows one "No stones" line in place of the block.
    if (sec === "stones" && noStones) {
      return el("div", { class: "spec-sec" }, [el("h3", { text: tr(label) }),
        el("dl", {}, [el("div", { class: "spec" }, [el("dt", { text: tr("Stones") }), el("dd", {}, [el("span", { class: "val", text: tr("No stones") })])])])]);
    }
    const keys = exp.filter((e) => e.section === sec).map((e) => e.key);
    if (sec === "identity") keys.push(...extraKeys.filter((k) => ["subcategory", "gender", "collection", "model_name"].includes(k) && !keys.includes(k)));
    const rows = keys.map((k) => {
      const a = A[k];
      const empty = !a || a.value === null || a.value === undefined || a.value === "";
      if (empty && !rcOK(k)) return null;   // not applicable to this kind of piece
      const node = valueNode(k, a);
      if (!node) return null;
      return el("div", { class: "spec" }, [el("dt", { text: tr(ATTR[k] ? ATTR[k].l : k) }), el("dd", {}, [node])]);
    }).filter(Boolean);
    return rows.length ? el("div", { class: "spec-sec" }, [el("h3", { text: tr(label) }), el("dl", {}, rows)]) : null;
  }).filter(Boolean);
  // The counter reflects what the page actually shows: applicable keys only, and
  // "No stones" counts as one filled detail.
  const applExp = exp.filter((e) => rcOK(e.key) && !(noStones && e.section === "stones"));
  const have = applExp.filter((e) => filled(e.key)).length + (noStones ? 1 : 0);
  const total = applExp.length + (noStones ? 1 : 0);
  const specs = !specSections.length ? null : el("section", { class: "frame specs" }, [
    el("div", { class: "phead" }, [el("h2", { class: "h2", text: tr("Specifications") }), S.client ? null : el("span", { class: "muted", text: tr("{a} of {b} details on file", { a: have, b: total }) })]),
    el("div", { class: "spec-grid" }, specSections),
  ]);

  // ---- description: our own words in English, Colibri's text in Russian
  const descEn = A.description_en ? A.description_en.value : v.description_en;
  const desc = may(LANG === "ru" ? (v.description_ru || descEn) : (descEn || v.description_ru));
  const description = desc ? el("section", { class: "frame" }, [el("h2", { class: "h2", text: tr("Description") }), el("p", { class: "desc", text: desc })]) : null;

  // ---- matching pieces
  const same = onePerDesign((linked || []).filter((x) => (!S.client || availOf(x) !== "out") && !(m.fold && x.fold && x.fold.fold_id === m.fold.fold_id)), true).slice(0, 8);
  const match = same.length ? [el("div", { class: "section-h rel-h" }, [el("h2", { text: tr("Matching pieces") }), el("span", { class: "muted", text: tr("Same collection") })]),
    el("div", { class: "rels" }, same.map(relCard))] : [];

  // ---- the owner's block
  let owner = null;
  if (S.session && S.session.can_manage && !S.client) {
    const rows = [];
    const row = (k, node) => rows.push(el("div", { class: "spec" }, [el("dt", { text: k }), el("dd", {}, [node])]));
    row(tr("Confidence"), el("span", { text: v.found_online ? tr(v.confidence || "low") : tr("Not found online") }));
    if (v.sources && v.sources.length) row(tr("Checked against"), el("span", {}, v.sources.map((u, i) => el("a", { href: u, target: "_blank", rel: "noopener noreferrer", text: (i ? ", " : "") + hostOf(u) }))));
    if (A.receipt_name) row(tr("Name on the receipt"), el("span", { text: A.receipt_name.value }));
    if (v.conflicts) row(tr("Colibri and the source differ"), el("span", { text: v.conflicts }));
    if (v.notes) row(tr("Notes"), el("span", { text: v.notes }));
    if (reports && reports.length) row(tr("Open reports"), el("span", { text: String(reports.length) }));
    owner = el("details", { class: "frame owner" }, [el("summary", {}, [el("h2", { class: "h2", text: tr("Data and sources") }), el("span", { class: "muted", text: tr("Only you see this block.") })]), el("dl", {}, rows)]);
  }

  // opened by a link, or client view just turned on: the brand's list; for a client the list of the same kind, whose title names no brand
  const back = backLink(listHash(S.client ? { types: [m.retail_category] } : { brands: [m.brand] }));
  const cols = [[advisor, description].filter(Boolean), [specs].filter(Boolean)].filter((c) => c.length);
  return [back, top, cols.length ? el("div", { class: "mp-body" + (cols.length < 2 ? " one" : "") }, cols.map((c) => el("div", { class: "col" }, c))) : null,
    buyersBlock(M.data, variants, v), ...match, owner].filter(Boolean);
}
// A matching piece: its photo, name and price. What else there is to say about it is one tap away.
function relCard(x) {
  const hash = "#/model/" + encodeURIComponent(x.model_id);
  const inside = [photoBox({ ...x, article: null }), el("span", { class: "nm", text: S.client ? cardName(x) : modelTitle({ ...x, article: null }) }),
    el("span", { class: "pr", text: cardPrice(x) })];
  if (!S.client) return el("a", { class: "rel", href: hash }, inside);
  const img = $("img", inside[0]); if (img) img.alt = "";   // the name stands under it
  return el("button", { class: "rel", type: "button", onclick: () => go(hash) }, inside);
}
/* v6 (25 Oct 2026): the gallery. The colour on screen shows its own photos and
   the model's general ones; a colour with none borrows another colour's, marked. */
function gallery(photos, v, title) {
  let shown = photos.filter((p) => p.variant_id === v.variant_id || !p.variant_id);
  let borrowed = false;
  if (!shown.length && photos.length) { shown = photos; borrowed = true; }
  if (!shown.length) return el("div", { class: "mp-photo" }, [el("span", { text: tr("Photo coming soon") })]);
  // One photo at a time in a fixed frame (guideline G14: nothing scrolls sideways): the small photos, a swipe or the arrow keys change it.
  const many = shown.length > 1;
  const strip = el("div", { class: "g-strip", role: "group", tabindex: many ? "0" : null, "aria-label": tr("Photos") },
    shown.map((p, i) => el("img", { class: i ? null : "on", src: photoUrl(p.path_full), alt: title + (many ? " — " + (i + 1) : ""), loading: i ? "lazy" : "eager", decoding: "async", width: p.width || null, height: p.height || null })));
  const dots = many ? el("div", { class: "g-thumbs", role: "group", "aria-label": tr("Photos") }, shown.map((p, i) =>
    el("button", { type: "button", class: "g-thumb", "aria-label": tr("Photo {n}", { n: i + 1 }), "aria-current": i === 0 ? "true" : null,
      onclick: () => show(i) }, [el("img", { src: photoUrl(p.path_thumb), alt: "", loading: "lazy" })]))) : null;
  let at = 0;
  const show = (i) => {
    if (!many || i < 0 || i >= shown.length) return;
    at = i;
    [...strip.children].forEach((x, j) => x.classList.toggle("on", j === i));
    [...dots.children].forEach((b, j) => (j === i ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  };
  strip.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); show(at + step); }
  });
  const zoomed = () => !!window.visualViewport && window.visualViewport.scale > 1.01;
  let from = null;
  strip.addEventListener("touchstart", (e) => { from = e.touches.length === 1 && !zoomed() ? e.touches[0] : null; }, { passive: true });   // two fingers: a zoom; on a zoomed page one finger moves it
  strip.addEventListener("touchcancel", () => { from = null; }, { passive: true });
  strip.addEventListener("touchend", (e) => {
    const to = e.changedTouches[0], dx = from ? to.clientX - from.clientX : 0, dy = from ? to.clientY - from.clientY : 0;
    from = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) show(at + (dx < 0 ? 1 : -1));
  }, { passive: true });
  return el("div", { class: "mp-gallery" }, [strip, dots, borrowed && !S.client ? el("div", { class: "g-note", text: tr("Photo of another colour") }) : null]);
}
function factLinks(links, a) {
  const out = [];
  links.forEach((l, i) => {
    if (i) out.push(", ");
    out.push(l.href ? el("a", { class: "fact-link", href: l.href, text: cap(l.text) }) : el("span", { text: l.text }));
  });
  const mk = a && typeof a === "object" ? mark(a) : null;
  return [el("span", { class: "val" + (a && a.inherited && !S.client ? " inh" : "") }, [...out, mk])];
}
function worst(list) {
  const fl = list.filter(Boolean).map((a) => a.flag);
  if (fl.includes("conflict")) return "conflict";
  if (fl.includes("unconfirmed")) return "unconfirmed";
  return fl.includes("confirmed") ? "confirmed" : "colibri_only";
}
function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return u; } }

// "Who bought it": every recorded client purchase of this design, all colours, newest first.
// Names, prices and tickets come only to people allowed to see clients (the API strips them
// for everyone else and sends a count). Hidden in client view.
const BUYERS_SHOWN = 5;
function buyersBlock(d, variants, v) {
  if (S.client) return null;
  if (!Array.isArray(d.buyers)) {
    const n = Number(d.buyers_count) || 0;
    const more = Number(d.fold_buyers_count) || 0;   // the other versions'
    if (!n && !more) return null;
    return el("section", { class: "frame buyers", "aria-label": tr("Who bought it") }, [
      el("div", { class: "section-h" }, [el("h2", { text: tr("Who bought it") }), el("span", { class: "muted", text: [n ? tr(n === 1 ? "Sold once" : "Sold {n} times", { n }) : tr("No recorded sales yet."), more ? tr("All versions") + ": " + (n + more) : null].filter(Boolean).join(" · ") })]),
      el("p", { class: "muted", text: tr("Names are shown to people with access to clients.") })]);
  }
  // this version's sales first; those of every version when asked
  const others = Array.isArray(d.fold_buyers) ? d.fold_buyers : [], wide = !!others.length && S.buyersFold === d.model.fold.fold_id;
  const all = wide ? [...d.buyers, ...others].sort((a, b) => String(b.sold_at || "").localeCompare(String(a.sold_at || ""))) : d.buyers;
  const which = !others.length ? null : el("div", { class: "seg", id: "buyers-which", role: "group", "aria-label": tr("Who bought it") }, [[false, "This version"], [true, "All versions"]].map(([on, label]) =>
    el("button", { type: "button", "aria-pressed": wide === on ? "true" : "false", text: tr(label) + (on ? " (" + (d.buyers.length + others.length) + ")" : " (" + d.buyers.length + ")"),
      onclick: () => { S.buyersFold = on ? d.model.fold.fold_id : null; render(); focusVersion("buyers-which"); } })));
  const axes = wide ? foldAxes(d.model.fold.versions, d.model) : [];
  const colourOf = (id) => {
    const x = variants.find((y) => y.variant_id === id);
    if (!x) { const o = wide && d.model.fold.versions.find((y) => y.variant_id === id); return o ? axes.map((a) => a.text(o)).join(", ") : null; }
    return (LANG === "ru" && x.colour_name_ru) || x.colour_name_en || x.colour_code || null;
  };
  const many = wide || variants.length > 1;
  const date = (s) => s ? new Date(s + (String(s).length === 10 ? "T00:00:00" : "")).toLocaleDateString(LOC(), { day: "numeric", month: "short", year: "numeric" }) : "—";
  const line = (b) => {
    const here = many && b.variant_id && b.variant_id === v.variant_id;
    const bits = [many ? colourOf(b.variant_id) : null, b.size ? tr("size {s}", { s: b.size }) : null, b.serial, b.seller].filter(Boolean);
    const n = Math.abs(Number(b.qty) || 1);
    const qty = n > 1 ? tr("{n} pcs", { n }) + " · " : "";
    const price = fmtUZS(b.net_uzs);
    return el("li", { class: "buyer" + (here ? " here" : "") + (b.refund ? " refund" : "") }, [
      el("div", { class: "b-main" }, [
        el("span", { class: "b-date", text: date(b.sold_at) }),
        b.client_id ? xtLink(el("a", { class: "b-client", href: "../crm/#" + encodeURIComponent(b.client_id), text: b.client_name || b.client_id })) : el("span", { class: "b-client", text: b.client_name || tr("Unknown client") }),
        b.related_party ? el("span", { class: "tag info b-rel", text: tr("Related party") }) : null,
        b.refund ? el("span", { class: "tag info b-ret", text: tr("Return") }) : null,
        here ? el("span", { class: "tag info", text: tr(wide ? "This version" : "This colour") }) : null,
      ]),
      bits.length ? el("div", { class: "b-meta muted", text: bits.join(" · ") }) : null,
      el("div", { class: "b-side" }, [
        price ? el("span", { class: "b-price", text: qty + price }) : (qty ? el("span", { text: qty }) : null),
        b.ticket_id ? xtLink(el("a", { class: "b-ticket", href: kitToolHref("registry", "#/ticket/" + encodeURIComponent(b.ticket_id)), text: tr("Ticket {n}", { n: b.ticket_no || "" }).trim() })) : null,
      ]),
    ]);
  };
  const open = S.buyersAll === d.model.model_id;
  const shown = open ? all : all.slice(0, BUYERS_SHOWN);
  // Returns stay in the list but are not sales.
  const pcs = all.filter((b) => !b.refund).reduce((n, b) => n + (Number(b.qty) || 1), 0);
  return el("section", { class: "frame buyers", "aria-label": tr("Who bought it") }, [
    el("div", { class: "section-h" }, [el("h2", { text: tr("Who bought it") }),
      el("span", { class: "muted", text: pcs ? tr(pcs === 1 ? "Sold once" : "Sold {n} times", { n: pcs }) + (wide ? " · " + tr("All versions").toLowerCase() : many ? " · " + tr("all colours") : "") : "" })]),
    which,
    all.length ? el("ul", { class: "buyer-list" }, shown.map(line)) : el("p", { class: "muted", text: tr("No recorded sales yet.") }),
    all.length > BUYERS_SHOWN ? el("button", { class: "linkbtn", type: "button",
      onclick: () => { S.buyersAll = open ? null : d.model.model_id; render(); },
      text: open ? tr("Show fewer") : tr("Show all {n}", { n: all.length }) }) : null,
  ]);
}

// The design page: the mark, and for the catalogue owner the button that takes it off (catalogue-api clear_new).
function newBlock(m) {
  const mk = newMark(m);
  if (!mk) return null;
  return el("div", { class: "mp-new" }, [mk,
    canManage() ? el("button", { type: "button", class: "btn", id: "clear-new", onclick: (e) => clearNew(m, e.currentTarget), text: tr("Details complete") }) : null]);
}
async function clearNew(m, btn) {
  if (btn) btn.disabled = true;
  try {
    await call("clear_new", { model_id: m.model_id });
  } catch (e) {
    if (btn) btn.disabled = false;
    staffToast(e.message, true);
    return;
  }
  // every copy of the model the page holds loses the mark
  const off = (x) => { if (x && x.model_id === m.model_id) x.is_new = false; };
  off(m);
  if (S.model && S.model.data) off(S.model.data.model);
  for (const box of [S.list, S.recent, S.arrivals]) if (box && Array.isArray(box.rows)) box.rows.forEach(off);
  staffToast(tr("Marked complete: {m}.", { m: m.article || m.model_id }));
  render();
}
