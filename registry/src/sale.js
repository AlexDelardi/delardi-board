/* ===========================================================================
   The sale screen (spec §5.1)
   One line is one physical piece: no quantity, and the same piece cannot be
   on a sale twice. A scanner types into the search box and ends with Enter;
   Enter with exactly one piece that can be sold adds it straight away.
   ========================================================================= */
Object.assign(RU, {
  "Scan or type: barcode, serial, article, name…": "Сканируйте или введите: штрихкод, серийный номер, артикул, название…",
  "Find a piece": "Найти изделие",
  "Scan or find a piece": "Скан или поиск изделия",
  "Scan a barcode, or type at least two characters.": "Отсканируйте штрихкод или введите хотя бы два символа.",
  "Searching…": "Ищем…",
  "Nothing found for “{q}”.": "По запросу «{q}» ничего не найдено.",
  "Already in this sale.": "Уже в этой продаже.",
  "The scanned piece was not added: the sale on screen changed. Scan it again.":
    "Отсканированное изделие не добавлено: продажа на экране сменилась. Отсканируйте ещё раз.",
  "The piece was not added: the sale on screen changed. Enter it again.":
    "Изделие не добавлено: продажа на экране сменилась. Введите его ещё раз.",
  "The piece was not added: the sale was being suspended.": "Изделие не добавлено: продажа в этот момент откладывалась.",
  "Already in this sale": "Уже в этой продаже",
  "in suspended sale #{n}": "в отложенной продаже №{n}",
  "In stock": "В наличии",
  "In transit": "В пути",
  "Reserved": "В резерве",
  "Marketing": "Маркетинг",
  "Damaged": "Повреждено",
  "Sold": "Продано",
  "Piece": "Изделие",
  "Status": "Статус",
  "Price, so'm": "Цена, сум",
  "To pay": "К оплате",
  "Tap a piece to add it. Pieces that cannot be sold show why.": "Нажмите на изделие, чтобы добавить его. У изделий, которые нельзя продать, указана причина.",
  "Not received": "Не получено",
  "no price": "нет цены",
  "Seller": "Продавец",
  "Choose the seller…": "Выберите продавца…",
  "Seller…": "Продавец…",                          // the same where the field is narrow (sellerWords)
  "Seller: {s}": "Продавец: {s}",
  "As the sale": "Как у продажи",
  "As the sale: {s}": "Как у продажи: {s}",
  "Seller for this piece": "Продавец этого изделия",
  "Discount": "Скидка",
  "List price": "Цена по прайсу",
  "Summary": "Состав продажи",
  "Pieces": "Изделия",
  "Remove {s}": "Убрать {s}",
  "Same % for all lines": "Одинаковый % для всех строк",
  "{p}% for all lines": "{p}% для всех строк",
  "Write a number from 0 to 99.9999, at most four digits after the point.": "Напишите число от 0 до 99,9999, не больше четырёх знаков после запятой.",
  "Correct the discount of {s}.": "Исправьте скидку на {s}.",
  "Set total": "Задать итог",
  "Set the total": "Задать итог",
  "Prices add up to {p} so'm.": "Сумма цен: {p} сум.",
  "Total to pay, so'm": "Итого к оплате, сум",
  "Every line gets the same discount. The last line takes the rounding, so the total is exactly what you type.": "Все строки получают одинаковую скидку. Округление уходит в последнюю строку, поэтому итог точно совпадает с введённым.",
  "Apply": "Применить",
  "Type the total.": "Введите итоговую сумму.",
  "The total cannot be above the prices ({p}).": "Итог не может быть больше суммы цен ({p}).",
  "That total is too low for these prices.": "Этот итог слишком мал для таких цен.",
  "Gives every line {p}%": "Ставит {p}% во всех строках",
  "Type a discount on a line first.": "Сначала введите скидку в одной из строк.",
  "A discount can be at most 99.9999%.": "Скидка — не больше 99,9999%.",
  "Scan or find the first piece.": "Отсканируйте или найдите первое изделие.",
  "A sale can hold at most {n} pieces.": "В продаже может быть не больше {n} изделий.",
  "Total": "Итого",
  "Payment →": "Оплата →",
  "Every piece needs a price.": "У каждого изделия должна быть цена.",
  // wave 4.2a: the price from Inventory, the reason above 10%, the administrator above 40%
  "The price comes from Inventory and cannot be changed here.": "Цена берётся со Склада, здесь её изменить нельзя.",
  "This piece has no price in Inventory. It cannot be sold until it has one.": "У этого изделия нет цены на Складе. Его нельзя продать, пока цены нет.",
  "Why is the discount above 10%?": "Почему скидка больше 10%?",
  "A discount above 10% needs a reason. The administrator sees it.": "Для скидки больше 10% нужна причина. Её увидит администратор.",
  "Write why the discount is above 10%.": "Напишите, почему скидка больше 10%.",
  "A discount above 40% can be posted only by the administrator. You can still suspend this sale.":
    "Скидку больше 40% может провести только администратор. Эту продажу можно отложить.",
  "size {s}": "размер {s}",
  "so'm": "сум",
  // the buttons of the suspended sales (the list is drafts.js)
  "Suspended ({n})": "Отложенные ({n})",
  "Suspend": "Отложить",
  "Sets this sale aside; its pieces are held for it until it is resumed or cancelled.":
    "Откладывает продажу; изделия держатся за ней, пока её не продолжат или не отменят.",
  "Resumed suspended sale #{n}. Post it, or suspend it again.": "Продолжена отложенная продажа №{n}. Проведите её или снова отложите.",
});

// Material and stone words, as the catalogue shows them (catalogue/src/model.js).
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
const STATE_WORDS = { in_stock: "In stock", in_transit: "In transit", reserved: "Reserved", booked_out: "Marketing",
  damaged: "Damaged", sold: "Sold", not_received: "Not received" };
function keyName(dict, k) {
  if (dict[k]) return dict[k][LANG === "ru" ? 1 : 0];
  const w = String(k).replace(/_/g, " ");
  return w.charAt(0).toUpperCase() + w.slice(1);
}
// "Move Uno Pavé Ring" rather than "Move Uno Move Uno Pavé Ring".
function pieceName(p) {
  const c = (p.collection || "").trim(), m = (p.model_name || "").trim();
  if (m && c && m.toLowerCase().includes(c.toLowerCase())) return m;
  return [c, m].filter(Boolean).join(" ") || p.article || "";
}
// The short spec line: metals, size, stones — joined with ", ". On a line of the sale the size stands in the line above it.
const pieceSize = (p) => (blank(p.size) ? null : tr("size {s}", { s: p.size }));
function pieceSpec(p, noSize) {
  return [
    ...(p.metal_keys || []).map((k) => keyName(METAL_NAMES, k)),
    noSize ? null : pieceSize(p),
    ...(p.stone_keys || []).map((k) => keyName(STONE_NAMES, k)),
  ].filter(Boolean).join(", ");
}
// The small photo of a design, or an empty frame when it has none (or the picture does not load).
function thumb(image) {
  const box = el("span", { class: "thumb" + (image ? "" : " none"), "aria-hidden": "true" });
  if (image) box.append(el("img", { src: PHOTO_BASE + image, alt: "", loading: "lazy", decoding: "async",
    onerror: (ev) => { ev.target.remove(); box.classList.add("none"); } }));
  return box;
}
/* "Set total": bring the sale to a typed total with the same discount on every line.
   The discount is the share to four decimals; each line is its price less that, rounded; what is left
   (a few so'm of rounding) goes to the last line, or to the lines before it when the last cannot take it.
   A line that took rounding carries its exact total (net_uzs) and the discount closest to it.
   Returns [{discount_pct, net_uzs}] in line order, or {error}. */
function spreadTotal(prices, total) {
  if (!prices.length || prices.some((x) => !(x > 0))) return { error: "price" };
  if (!(total > 0)) return { error: "empty" };
  const sum = prices.reduce((a, b) => a + b, 0);
  if (total > sum) return { error: "high", sum };
  const share = (num, den) => { const n = BigInt(num) * 2000000n + BigInt(den); return Number(n / (BigInt(den) * 2n)); };   // rounded millionths
  const m = share(sum - total, sum);
  if (m > 999999) return { error: "low" };
  const out = prices.map((price) => ({ price, discount_pct: m / 10000, net_uzs: null, net: lineNet({ price_uzs: price, discount_pct: m / 10000 }) }));
  let left = total - out.reduce((a, l) => a + l.net, 0);
  for (let i = out.length - 1; i >= 0 && left !== 0; i--) {
    const l = out[i], net = Math.min(l.price, Math.max(1, l.net + left));
    left -= net - l.net;
    if (net !== l.net) {
      const lm = share(l.price - net, l.price);
      if (lm > 999999) return { error: "low" };
      Object.assign(l, { net, net_uzs: net, discount_pct: lm / 10000 });
    }
  }
  if (left !== 0) return { error: "low" };
  return out.map((l) => ({ discount_pct: l.discount_pct, net_uzs: l.net_uzs }));
}
// The open Set the total sheet: dirty() while the amount typed differs from the one it opened with; drop() closes it.
let setTotalSheet = null;
const setTotalDirty = () => !S.locked && !!setTotalSheet && setTotalSheet.dirty();
function openSetTotal() {
  const s = S.sale;
  if (s.lines.some((l) => !(l.price_uzs > 0))) { toast(tr("This piece has no price in Inventory. It cannot be sold until it has one."), true); return; }
  const sum = s.lines.reduce((a, l) => a + l.price_uzs, 0);
  const input = el("input", { type: "text", id: "set-total-in", inputmode: "numeric", autocomplete: "off", "aria-label": tr("Total to pay, so'm"),
    value: fmtUZS(saleTotal()), onkeydown: (ev) => { if (ev.key === "Enter") { ev.preventDefault(); apply(); } } });
  const msg = el("p", { class: "field-err", id: "set-total-err", role: "alert", hidden: true });
  const fail = (t) => { msg.textContent = t; msg.hidden = false; markInvalid(input, true); };
  const apply = () => {
    const r = readAmount(input.value);
    if (r.invalid || r.value === null) { fail(tr("Type the total.")); return; }
    const res = spreadTotal(s.lines.map((l) => l.price_uzs), r.value);
    if (res.error) {
      fail(res.error === "high" ? tr("The total cannot be above the prices ({p}).", { p: fmtUZS(sum) })
        : res.error === "low" ? tr("That total is too low for these prices.") : tr("Type the total."));
      return;
    }
    s.lines.forEach((l, i) => { l.discount_pct = res[i].discount_pct; l.net_uzs = res[i].net_uzs; l.discBad = null; });
    S.lastPct = res[0].discount_pct;
    m.close();
    renderAll();
  };
  const m = modal("set-total-box", tr("Set the total"), [
    el("p", { text: tr("Prices add up to {p} so'm.", { p: fmtUZS(sum) }) }),
    el("label", { class: "field" }, el("span", { text: tr("Total to pay, so'm") }), input),
    msg,
    el("p", { class: "hint", text: tr("Every line gets the same discount. The last line takes the rounding, so the total is exactly what you type.") }),
  ], [
    el("button", { type: "button", class: "btn primary", id: "set-total-ok", onclick: apply }, tr("Apply")),
    el("button", { type: "button", class: "btn", onclick: () => m.close() }, tr("Cancel")),
  ], "confirm", () => kitUnsavedAsk(LANG));
  const amount = (v) => String(v).replace(/\s/g, ""), was = amount(input.value);
  setTotalSheet = { dirty: () => m.host.isConnected && amount(input.value) !== was, drop: () => m.close() };
  setTimeout(() => { input.focus(); input.select(); }, 30);
}
function pctText(n) {
  if (!n) return "";
  return String(Number(Number(n).toFixed(4)));
}
// Typed text → a discount the database can hold: 0 … 99.9999, at most four decimals,
// one decimal separator (dot or comma). Anything else is invalid and not taken.
function parsePct(s) {
  const t = String(s === null || s === undefined ? "" : s).trim();
  if (!t) return { pct: 0, capped: false, invalid: false };
  if (!/^(\d+([.,]\d{0,4})?|[.,]\d{1,4})$/.test(t)) return { pct: null, capped: false, invalid: true };
  const n = parseFloat(t.replace(",", "."));
  if (!isFinite(n) || n <= 0) return { pct: 0, capped: false, invalid: false };
  if (n > MAX_DISCOUNT) return { pct: MAX_DISCOUNT, capped: true, invalid: false };
  return { pct: Math.round(n * 10000) / 10000, capped: false, invalid: false };
}
const inSale = (p) => S.sale.lines.some((l) => l.piece_id === p.piece_id);
const stateWords = (p) => inSale(p) ? tr("Already in this sale")
  : p.held ? tr("in suspended sale #{n}", { n: p.held.draft_id })
  : tr(STATE_WORDS[p.state] || p.state);

// The state in words, never a box (guideline v4, "Stock state"; the same words and icons as Inventory): a lock before
// Reserved, a truck before In transit, and what cannot be sold because of its condition in the alert colour.
const STATE_ICON = {
  reserved: '<svg viewBox="0 0 20 20"><path d="M4 9h12v8H4zM7 9V6.5a3 3 0 0 1 6 0V9"/></svg>',
  in_transit: '<svg viewBox="0 0 20 20"><path d="M2 5h10v9H2zM12 8h3.5L18 11v3h-6"/><circle cx="5.5" cy="15" r="1.6"/><circle cx="14.5" cy="15" r="1.6"/></svg>',
};
function stateMark(p) {
  const own = !inSale(p) && !p.held, icon = own && STATE_ICON[p.state];
  return el("span", { class: "state" + (icon ? " held" : own && (p.state === "damaged" || p.state === "not_received") ? " bad" : "") },
    icon ? el("span", { class: "state-ic", "aria-hidden": "true", html: icon }) : null, el("span", { text: stateWords(p) }));
}

/* ------------------------------------------------------------------ search */
let searchTimer = null, searchSeq = 0;
// left (optional): says whether the seller has left the sale meanwhile; then the answer, or that none came, changes and says nothing.
async function runSearch(q, left) {
  const seq = ++searchSeq;
  S.search.busy = true;
  try {
    const r = await api("search", { q });
    if (seq !== searchSeq) return null;          // a newer search has started
    if (left && left()) { S.search = { q: "", pieces: null, open: false, busy: false }; return null; }
    S.search = { q, pieces: r.pieces || [], open: true, busy: false };
    renderSugg();
    return S.search.pieces;
  } catch (e) {
    if (seq === searchSeq) { S.search.busy = false; if (e.status !== 401 && !(left && left())) toast(e.message, true); }
    return null;
  }
}
function onSearchInput(ev) {
  const q = ev.target.value.trim();
  clearTimeout(searchTimer);
  if (q.length < 2) { searchSeq++; S.search = { q: "", pieces: null, open: false, busy: false }; renderSugg(); return; }
  searchTimer = setTimeout(() => runSearch(q), 250);
}
async function onSearchKey(ev) {
  if (ev.key === "Escape") { closeSugg(); return; }
  if (ev.key !== "Enter") return;
  ev.preventDefault();
  clearTimeout(searchTimer);
  const q = ev.target.value.trim();
  if (!q) return;
  if (await enterCode(q, "key") === "already") ev.target.select();
}
/* A whole code: typed or scanned into the box and Enter (how "key"), or read by the camera (how "camera", scan.js).
   → "added" | "already" (on this sale) | "list" (open to pick from) | "none" (nothing found) | "failed" (no answer)
   | "left" (camera only: the till was locked, or another screen opened, before the answer came; nothing is added or said)
   | "changed" (the sale on screen was replaced before the answer came; nothing is added, and the till says so).
   While a suspend of the sale is on its way addPiece adds nothing and says so: "list" too, but no list is open then.
   The camera never gives the box the focus, so that no keyboard opens on an iPad; the till says what was added. It always
   asks afresh: the tap on Scan closed the list of the code before, and the same code must open it again. */
async function enterCode(q, how) {
  const camera = how === "camera", box = $("#q"), sale = S.sale;      // another sale on screen is another object
  if (camera) { clearTimeout(searchTimer); if (box) box.value = q; }
  const pieces = (!camera && S.search.q === q && S.search.pieces && !S.search.busy) ? S.search.pieces : await runSearch(q, () => (camera && leftSale()) || S.sale !== sale);
  if (camera && leftSale()) return "left";
  if (S.sale !== sale) {                           // the piece was scanned or typed for the sale before: it never joins the next client's
    const now = $("#q");                           // the screen was drawn afresh
    if (now && now.value.trim() === q) now.value = "";
    toast(tr(camera ? "The scanned piece was not added: the sale on screen changed. Scan it again." : "The piece was not added: the sale on screen changed. Enter it again."), true);
    return "changed";
  }
  if (!pieces) return "failed";
  // Spec §5.1: Enter adds only when exactly one sellable piece matches (as the
  // API reports it, whatever is already on the sale). Several sellable pieces
  // on one barcode always open the list, so the seller taps the serial — a
  // second scan never silently picks the other copy.
  const sellable = pieces.filter((p) => p.sellable);
  if (sellable.length === 1) {
    const p = sellable[0];
    if (inSale(p)) { toast(tr("Already in this sale.")); closeSugg(); if (camera && box) box.value = ""; return "already"; }
    if (!addPiece(p, !camera)) return "list";      // said: the sale is full (the list stays), or is being suspended
    if (!camera) return "added";
    const again = $("#scan-btn");                  // the screen was drawn afresh: the focus goes to the new button, no keyboard opens
    if (again) again.focus({ preventScroll: true });
    toast(tr("Added: {what}", { what: [p.brand, [p.model_name, p.collection, p.article].find((x) => !blank(x)), p.serial].filter((x) => !blank(x)).join(" · ") }));
    return "added";
  }
  return pieces.length ? "list" : "none";          // the list stays open to pick from, or says that nothing was found
}
const leftSale = () => S.locked || !onSale();     // sell.js: "Sell this" shows the sale too, while its piece is looked up
function closeSugg() {
  S.search.open = false;
  renderSugg();
}
// true only when a line was added.
function addPiece(p, fromScan) {
  if (suspending) {                                // drafts.js: what is suspended was sent at the tap, a piece added now would be on no sale
    searchSeq++;
    S.search = { q: "", pieces: null, open: false, busy: false };
    renderSugg();
    const q = $("#q"); if (q) q.value = "";
    toast(tr("The piece was not added: the sale was being suspended."), true);
    return false;
  }
  if (inSale(p)) { toast(tr("Already in this sale.")); return false; }
  if (S.sale.lines.length >= MAX_LINES) { toast(tr("A sale can hold at most {n} pieces.", { n: MAX_LINES }), true); return false; }
  if (!S.sale.lines.length) {
    // emptied since: a number of the other mode stays with the suspended sale there (drafts.js), this is a new one
    if (S.sale.draft_id && S.sale.draft_mode && S.sale.draft_mode !== S.mode) letDraftGo(S.sale, S.mode);
    S.sale.made_in = S.mode;                                     // pay.js otherModeOk
    S.sale.made_by = S.name;                                     // sell.js: whose sale it is
  }
  S.sale.lines.push({
    piece_id: p.piece_id, serial: p.serial, barcode: p.barcode, brand: p.brand, article: p.article,
    collection: p.collection, model_name: p.model_name, colour: p.colour, size: p.size,
    metal_keys: p.metal_keys || [], stone_keys: p.stone_keys || [],
    list_price: p.price_uzs, price_uzs: p.price_uzs, discount_pct: 0, net_uzs: null, image: p.image || null, seller: null,
  });
  searchSeq++;
  S.search = { q: "", pieces: null, open: false, busy: false };
  renderAll();
  // After a scan the box is ready for the next one; after a tap, no keyboard pops up.
  if (fromScan) { const q = $("#q"); if (q) q.focus(); }
  return true;
}
function renderSugg() {
  const box = $("#sugg");
  if (!box) return;
  box.innerHTML = "";
  const s = S.search;
  box.hidden = !(s.open && s.pieces);
  if (box.hidden) return;
  if (!s.pieces.length) { box.append(el("div", { class: "sg-note", text: tr("Nothing found for “{q}”.", { q: s.q }) })); return; }
  box.append(el("div", { class: "sg-head", "aria-hidden": "true" },
    el("span", { text: tr("Piece") }), el("span", { text: tr("Status") }), el("span", { class: "r", text: tr("Price, so'm") })));
  for (const p of s.pieces) {
    const ok = p.sellable && !inSale(p);
    const kids = [
      el("span", { class: "sg-n" }, thumb(p.image), el("span", { class: "sg-tx" },
        el("span", { class: "sg-t" }, p.brand || "", el("span", { class: "dot", "aria-hidden": "true", text: " · " }), pieceName(p)),
        el("span", { class: "sg-s" }, [pieceSpec(p), p.serial].filter(Boolean).join(" · ")))),
      el("span", { class: "sg-st" }, stateMark(p)),
      el("span", { class: "sg-p money", text: p.price_uzs === null || p.price_uzs === undefined ? (ok ? tr("no price") : "") : fmtUZS(p.price_uzs) }),
    ];
    box.append(ok
      ? el("button", { type: "button", class: "sg", onclick: () => addPiece(p, false) }, kids)
      : el("div", { class: "sg off", "aria-disabled": "true" }, kids));
  }
  box.append(el("div", { class: "sg-note", text: tr("Tap a piece to add it. Pieces that cannot be sold show why.") }));
}
document.addEventListener("pointerdown", (ev) => {
  if (S.search.open && !ev.target.closest(".search")) closeSugg();
}, true);

/* ------------------------------------------------------------------- lines */
// The store's shared list is a seller too: its name in the language on screen, the value as the server knows it.
const sellerName = (s) => (isShared(s) ? tr(SHARED) : s);
// The same where a field has no room for it: in Russian the store's list without "(бутик)".
const sellerShort = (s) => (isShared(s) && LANG === "ru" ? "Общий список" : sellerName(s));
function sellerOptions(current, emptyLabel, name = sellerName) {
  const list = (S.ref && S.ref.sellers) || [];
  const opts = [el("option", { value: "", text: emptyLabel })];
  for (const s of list) opts.push(el("option", { value: s, text: name(s), selected: s === current ? true : null }));
  if (current && !list.includes(current)) opts.push(el("option", { value: current, text: name(current), selected: true }));
  return opts;
}
// The sale's seller: chosen once per sale, starts empty.
function sellerSelect() {
  const sel = el("select", { id: "seller", class: S.sale.seller ? "" : "unset",
    onchange: (ev) => { S.sale.seller = ev.target.value; renderAll(); } },
  sellerOptions(S.sale.seller, tr("Choose the seller…")));
  sel.value = S.sale.seller || "";
  return el("label", { class: "field-stack" }, el("span", { class: "lbl", text: tr("Seller") }), sel);
}
// Where the row of the search is narrow the field beside it gives way (220 to 160 px, css/sale.css): the short words then,
// under the label "Seller". At its full width the long ones. Called by placeSale, so an iPad turned gets them too.
function sellerWords() {
  const sel = $("#seller"), tight = sel.offsetWidth < 220;
  for (const o of sel.options) o.textContent = !o.value ? tr(tight ? "Seller…" : "Choose the seller…") : (tight ? sellerShort : sellerName)(o.value);
}
/* The hint in the empty search box: the longest of three that it has room for, measured in the box's own letters (those of
   an iPad are not those of a computer). Called by placeSale, as sellerWords is. The box keeps no room for its clear sign
   while it is empty (css/sale.css), so its room is all that stands between its paddings. */
function searchHint() {
  const q = $("#q"), cs = getComputedStyle(q), px = (k) => parseFloat(cs[k]) || 0;
  const room = q.getBoundingClientRect().width - px("borderLeftWidth") - px("borderRightWidth") - px("paddingLeft") - px("paddingRight");
  const pen = document.createElement("canvas").getContext("2d");
  pen.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const words = ["Scan or type: barcode, serial, article, name…", "Scan or find a piece", "Find a piece"].map((k) => tr(k));
  q.placeholder = words.find((t) => pen.measureText(t).width <= room) || words[2];
}
// The figures of the summary: what the pieces cost by the price list, and what the discounts take off.
const listTotal = () => S.sale.lines.reduce((t, l) => t + (l.price_uzs > 0 ? l.price_uzs : 0), 0);
// The button says which discount it gives: the last one typed that could be read.
const samePctText = () => (S.lastPct === null ? tr("Same % for all lines") : tr("{p}% for all lines", { p: pctText(S.lastPct) || "0" }));
const samePctTitle = () => (S.lastPct === null ? tr("Type a discount on a line first.") : tr("Gives every line {p}%", { p: pctText(S.lastPct) || "0" }));
const discountTotal = () => { const d = listTotal() - saleTotal(); return d > 0 ? "\u2212" + fmtUZS(d) : "0"; };
function refreshNumbers() {
  S.sale.lines.forEach((l, i) => {
    const n = document.querySelector(`[data-net="${i}"]`), was = document.querySelector(`[data-list="${i}"]`);
    if (n && l.price_uzs > 0) n.textContent = fmtUZS(lineNet(l));
    if (was) was.hidden = !listShown(l);
  });
  const t = $("#total");
  if (t) t.firstChild.textContent = fmtUZS(saleTotal());
  const d = $("#sum-disc");
  if (d) d.textContent = discountTotal();
  const same = $("#same-pct");
  if (same) { same.textContent = samePctText(); same.title = samePctTitle(); }
  // the reason box and the 40% message follow the discounts as they are typed (no redraw: the focus stays)
  const rb = $("#reason-box"), m40 = $("#over40");
  const came = (!!rb && rb.hidden && needsReason()) || (!!m40 && m40.hidden && over40Blocked());
  if (rb) rb.hidden = !needsReason();
  if (m40) m40.hidden = !over40Blocked();
  const b = $("#to-pay");
  if (b) b.disabled = !saleReady();
  const w = $("#sale-why");
  if (w) w.textContent = saleBlocker() || "";
  if (came) asksInSight();
}

/* ------------------------------------------------- where the parts stand (guideline v4: two frames from 900 px)
   From 900 px the right frame holds the client, the summary, what the discounts ask for (#sale-asks: the 40% message, the
   reason box), why Payment waits, and the foot (total, Suspend, Payment). It is pinned under the head on a long sale; one
   taller than the window is pinned by its end (css/sale.css, --side-h), and its foot never leaves the window.
   To 899 px the foot is the bar at the bottom of the window; what the discounts ask for stands right under the lines,
   and why Payment waits just above the bar. The same nodes move when the width passes 900 px (an iPad is turned). */
const saleWide = window.matchMedia("(min-width: 900px)");
function placeSale() {
  const page = $("#screen-sale");
  if (!page) return;
  const wide = saleWide.matches, side = $("#sale-side"), foot = $("#sale-foot"), asks = $("#sale-asks"), why = $("#sale-why");
  if (page.dataset.cols !== (wide ? "2" : "1")) {   // only when it changes: a node put in again loses the focus and closes a keyboard
    const at = document.activeElement, held = at && (foot.contains(at) || asks.contains(at));
    if (wide) { side.append(asks, foot); foot.insertBefore(why, $("#suspend")); }
    else { $("#sale-lines").append(asks); $("#sale-body").append(why); page.append(foot); }
    page.dataset.cols = wide ? "2" : "1";
    if (held) at.focus({ preventScroll: true });
  }
  searchHint();
  sellerWords();
  sideHeight();
}
const sideHeight = () => { const n = $("#sale-side"); if (n) n.style.setProperty("--side-h", n.offsetHeight + "px"); };
const sideWatch = "ResizeObserver" in window ? new ResizeObserver(sideHeight) : null;
window.addEventListener("resize", placeSale);
/* The bar never covers the field being typed in: while a touch screen's keyboard is open it is not pinned (class typing)
   and scrolls with the sale. Its place in the page stays the same, so nothing moves. kitPins.h is the window's height
   without the keyboard (ui/shell.js kitPinHeight). A scanner or a keyboard of its own opens nothing, so the bar stays. */
function saleTyping() {
  const page = $("#screen-sale");
  if (!page) return;
  const at = document.activeElement, vv = window.visualViewport, h = vv ? Math.min(window.innerHeight, vv.height * vv.scale) : window.innerHeight;
  page.classList.toggle("typing", kitPinField(at) && at.tagName !== "SELECT" && h < kitPins.h - 120);
}
["resize", "focusin", "focusout"].forEach((ev) => window.addEventListener(ev, saleTyping));
if (window.visualViewport) window.visualViewport.addEventListener("resize", saleTyping);
/* When the reason box or the 40% message appears it is brought into view, and the focus is not touched. The page moves
   only as far as the field being typed in stays in sight. Where both do not fit (a long sale in one column) the page
   stays, and goes to the box once the typing there is over.
   reasonFor: the sale it was shown for, so that drawing the screen again moves nothing; empty again once no reason is needed. */
let reasonFor = null;
function asksInSight() {
  reasonFor = S.sale;
  const at = document.activeElement, field = at && at.closest("#lines .line") ? at : null;
  sideHeight();
  const bring = () => {
    const wide = saleWide.matches, box = $(wide ? "#sale-side" : "#sale-asks"), top = headEnd();
    if (!box || !$("#sale-asks").offsetHeight) return;
    const r = box.getBoundingClientRect(), need = r.bottom - saleEnd(wide) + 8;
    if (need <= 0) return;
    const typed = field && document.activeElement === field ? field.getBoundingClientRect().top - top - 8 : Infinity;
    if (!wide && need > typed) return;
    window.scrollBy(0, Math.max(0, Math.min(need, typed, wide ? Infinity : r.top - top - 8)));
  };
  if (saleWide.matches) bring(); else setTimeout(bring, 0);
  // typing over and no other field taken: the tap that ended it is done before the page moves
  if (field) field.addEventListener("blur", () => setTimeout(() => { if (!/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) bring(); }, 250), { once: true });
}
const headEnd = () => { const h = $("#app > .top"); return Math.max(0, h ? h.getBoundingClientRect().bottom : 0); };
// Where what can be seen of the page ends: above a phone's keyboard, and above the bar while it is pinned.
function saleEnd(wide) {
  const vv = window.visualViewport, end = vv ? vv.offsetTop + vv.height : window.innerHeight, foot = $("#sale-foot");
  return !wide && foot && getComputedStyle(foot).position === "sticky" ? Math.min(end, foot.getBoundingClientRect().top) : end;
}
/* Wave 4.2a. The price is the piece's Inventory price (the search's price_uzs), never typed: the database refuses any
   other. Above 10% (any line) the sale needs one reason; above 40% only a person with "Manage the till" (S.rights.manage)
   may post it. Anyone may still suspend, resume and edit such a sale. */
const REASON_ABOVE = 10, ADMIN_ABOVE = 40, MAX_REASON = 500;
const maxPct = (sale) => (sale || S.sale).lines.reduce((m, l) => Math.max(m, Number(l.discount_pct) || 0), 0);
const needsReason = (sale) => maxPct(sale) > REASON_ABOVE;
const reasonMissing = (sale) => needsReason(sale) && blank((sale || S.sale).discount_reason);
const over40Blocked = (sale) => maxPct(sale) > ADMIN_ABOVE && !S.rights.manage;
// Why the sale cannot go on to payment yet, in words (the first reason only).
function saleBlocker() {
  const s = S.sale;
  if (!s.lines.length) return null;
  if (s.lines.some((l) => !(l.price_uzs > 0))) return tr("This piece has no price in Inventory. It cannot be sold until it has one.");
  const bad = s.lines.find((l) => l.discBad);
  if (bad) return tr("Correct the discount of {s}.", { s: bad.serial });
  if (reasonMissing()) return tr("Write why the discount is above 10%.");
  return null;
}
const saleReady = () => S.sale.lines.length > 0 && S.sale.lines.every((l) => l.price_uzs > 0 && !l.discBad) && !reasonMissing();
// The reason box: one per sale, shown while a line is above 10%. Typing redraws nothing, so the focus stays.
function reasonBox() {
  const s = S.sale;
  const area = el("textarea", { id: "discount-reason", rows: "2", maxlength: String(MAX_REASON), autocomplete: "off",
    "aria-describedby": "reason-hint", "aria-required": "true",
    oninput: (ev) => { s.discount_reason = ev.target.value; refreshNumbers(); } });
  area.value = s.discount_reason || "";
  return el("div", { class: "reason-box", id: "reason-box", hidden: needsReason() ? null : true },
    el("label", { class: "lbl", for: "discount-reason", text: tr("Why is the discount above 10%?") }),
    area,
    el("p", { class: "hint", id: "reason-hint", text: tr("A discount above 10% needs a reason. The administrator sees it.") }));
}
// The plain message for a person without "Manage the till" when a line is above 40%. The sale screen keeps it (hidden)
// to show while a discount is typed; the payment and the review draw it only when it applies (live: true).
function over40Note(live) {
  if (!live && !over40Blocked()) return null;
  return el("p", { class: "notice over40", id: "over40", role: "note", hidden: over40Blocked() ? null : true,
    text: tr("A discount above 40% can be posted only by the administrator. You can still suspend this sale.") });
}
function renderLine(l, i) {
  // the price is Inventory's and is shown, not typed (wave 4.2a); a discount text that is not accepted stays on
  // screen, marked, and holds the sale back (l.discBad)
  const noPrice = !(l.price_uzs > 0);
  const fixed = tr("The price comes from Inventory and cannot be changed here.");
  const wrong = el("p", { class: "field-err l-err", id: "disc-err-" + i, hidden: l.discBad ? null : true, text: tr("Write a number from 0 to 99.9999, at most four digits after the point.") });
  const takePct = (input) => {
    const r = parsePct(input.value);
    l.discBad = r.invalid ? input.value : null;
    l.net_uzs = null;
    markInvalid(input, r.invalid);
    if (r.invalid) input.setAttribute("aria-describedby", wrong.id); else input.removeAttribute("aria-describedby");
    wrong.hidden = !r.invalid;
    if (!r.invalid) { l.discount_pct = r.pct; S.lastPct = r.pct; }
    return r;
  };
  const disc = el("input", { type: "text", class: "l-disc", inputmode: "decimal", autocomplete: "off", placeholder: "0",
    value: l.discBad ? l.discBad : pctText(l.discount_pct), "aria-label": tr("Discount") + " " + l.serial,
    "aria-invalid": l.discBad ? "true" : null, "aria-describedby": l.discBad ? wrong.id : null,
    oninput: (ev) => { takePct(ev.target); refreshNumbers(); },
    onchange: (ev) => {
      const r = takePct(ev.target);
      if (r.capped) toast(tr("A discount can be at most 99.9999%."));
      if (!r.invalid) ev.target.value = pctText(r.pct);
      refreshNumbers();
    } });
  const name = pieceName(l) || l.brand || l.serial;
  const facts = [l.brand, l.article, l.serial, pieceSize(l)].filter((x) => !blank(x) && x !== name).map((x) => x.replace(/ /g, "\u00a0"));
  const x = tr("Remove {s}", { s: l.serial });
  return el("li", { class: "line" },
    thumb(l.image),
    el("div", { class: "l-info" },
      el("div", { class: "l-title", text: name }),
      el("div", { class: "l-meta" }, facts.map((f, k) => [k ? "\u00a0· " : null, f === l.serial ? el("span", { class: "l-serial", text: f }) : f])),
      el("div", { class: "l-spec", text: pieceSpec(l, true) })),
    el("div", { class: "l-net" + (noPrice ? " no-price" : ""), title: fixed },
      el("span", { class: "money", "data-net": i, text: noPrice ? tr("no price") : fmtUZS(lineNet(l)) }), noPrice ? null : " " + tr("so'm")),
    el("div", { class: "l-list", "data-list": i, hidden: listShown(l) ? null : true, title: fixed },
      el("span", { class: "lbl", text: tr("List price") }),
      el("s", {}, el("span", { class: "l-price-v money", text: noPrice ? tr("no price") : fmtUZS(l.price_uzs) }), " " + tr("so'm"))),
    el("div", { class: "l-ctl" },
      lineSeller(l),
      el("label", { class: "l-pct" }, el("span", { class: "lbl", text: tr("Discount") }), el("span", { class: "pct" }, disc))),
    wrong,
    el("button", { type: "button", class: "btn subtle l-x", "aria-label": x, title: x,
      onclick: () => { S.sale.lines.splice(i, 1); renderAll(); } }, "✕"));
}
// The list price stands beside what is paid only when a discount makes them differ.
const listShown = (l) => l.price_uzs > 0 && lineNet(l) !== l.price_uzs;
/* The seller of one piece. As long as nobody is chosen here it shows the sale's seller and l.seller stays empty, so a
   change of the sale's seller follows; the first choice of the list goes back to that. */
function lineSeller(l) {
  const sel = el("select", { class: "l-seller-pick", "aria-label": tr("Seller for this piece") + " " + l.serial,
    onchange: () => { l.seller = sel.value || null; draw(); } });
  const draw = () => {
    const s = S.sale.seller, opts = sellerOptions(l.seller, l.seller && s ? tr("As the sale: {s}", { s: sellerName(s) }) : sellerShort(s) || tr("As the sale"), sellerShort);
    sel.replaceChildren(...opts.filter((o) => !o.value || o.value !== s || o.value === l.seller));
    sel.value = l.seller || "";
  };
  draw();
  return el("label", { class: "l-seller" }, el("span", { class: "lbl", text: tr("Seller") }), sel);
}

/* ------------------------------------ the two buttons of the suspended sales (drafts.js opens, sends and reads them) */
const suspendedTool = () => el("button", { type: "button", class: "btn", id: "suspended", onclick: () => openDrafts() }, suspendedText());
const suspendTool = () => el("button", { type: "button", class: "btn quiet", id: "suspend", disabled: S.sale.lines.length ? null : true,
  title: tr("Sets this sale aside; its pieces are held for it until it is resumed or cancelled."), onclick: suspendSale }, tr("Suspend"));

/* ------------------------------------------------------------------ screen */
function renderSale(main) {
  if (S.attempt) { go("#/review"); return; }       // a sale sent with its outcome unknown: no new sale until it is resolved (U1-1)
  if (!S.rights.post) {
    // U1-1: a manager who does not sell still sees the open cases and can check or close them
    main.append(...[caseBand(), lostLine(), el("div", { class: "notice", text: tr("Your account cannot make sales.") })].filter(Boolean));
    return;
  }
  const s = S.sale;
  const n = s.lines.length;
  const q = el("input", { type: "search", id: "q", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
    enterkeyhint: "search", "aria-label": tr("Find a piece"), oninput: onSearchInput, onkeydown: onSearchKey });
  const samePct = n > 1 ? el("button", { type: "button", class: "btn quiet", id: "same-pct", title: samePctTitle(),
    onclick: () => {
      // a discount that cannot be read is corrected first: it is never replaced by an earlier one (VIS-21 F2)
      const bad = s.lines.findIndex((l) => l.discBad);
      if (bad >= 0) { const f = document.querySelectorAll("#lines .l-disc")[bad]; f.focus(); f.select(); return; }
      if (S.lastPct === null) { toast(tr("Type a discount on a line first.")); return; }
      s.lines.forEach((l) => { l.discount_pct = S.lastPct; l.net_uzs = null; l.discBad = null; });
      reasonFor = null;                            // a reason still missing is brought into view again
      renderAll();
    } }, samePctText()) : null;
  const lines = frame(null, { id: "sale-lines", class: "sale-lines" },
    el("div", { class: "sale-find" },
      el("div", { class: "search" }, searchBox(q), el("div", { class: "sugg", id: "sugg", hidden: true })),
      scanButton(),                                // scan.js
      sellerSelect()),
    el("ol", { class: "lines", id: "lines" }, n ? s.lines.map(renderLine)
      : el("li", { class: "empty" }, el("p", { class: "h2", text: tr("Scan or find the first piece.") }), el("p", { text: tr("Scan a barcode, or type at least two characters.") }))),
    samePct ? el("div", { class: "lines-tools" }, samePct) : null);
  const row = (k, id, v, tool) => el("div", {}, el("dt", {}, tr(k), tool), el("dd", { id, text: v }));
  const side = frame(tr("Client"), { id: "sale-side", class: "sale-side" });
  renderClientSlot(side, true);
  if (n) side.append(el("h2", { class: "h2", text: tr("Summary") }), el("dl", { class: "sale-sums" },
    row("Pieces", "sum-n", String(n)), row("List price", "sum-list", fmtUZS(listTotal())),
    row("Discount", "sum-disc", discountTotal(), el("button", { type: "button", class: "btn quiet", id: "set-total", onclick: openSetTotal }, tr("Set total")))));
  const page = screenBox("screen-sale", true,
    el("div", { id: "sale-body" },
      caseBand(),                                  // U1-1: handed-off sales with unknown status (Manage the till)
      lostLine(),                                  // U1-1: a kept sale that could not be read at boot
      sellBack(), sellWaits(),                     // sell.js: back to the design in the Catalogue; its piece is being looked up
      el("div", { class: "screen-head sale-head" }, el("h1", { class: "title", text: tr("New sale") }), el("div", { class: "aside" }, suspendedTool()),
        s.draft_id ? el("p", { class: "resumed", text: tr("Resumed suspended sale #{n}. Post it, or suspend it again.", { n: s.draft_id }) }) : null),
      el("div", { class: "sale-cols" }, lines, side)),
    // these three find their places in placeSale
    el("div", { class: "sale-asks", id: "sale-asks" }, n ? [over40Note(true), reasonBox()] : null),
    el("p", { class: "why", id: "sale-why", "aria-live": "polite", text: saleBlocker() || "" }),
    el("div", { class: "foot", id: "sale-foot" },
      el("div", { class: "sale-total" }, el("span", { class: "h2", text: tr("Total") }),
        el("span", { class: "keynum", id: "total" }, fmtUZS(saleTotal()), el("small", { text: " " + tr("so'm") }))),
      suspendTool(),
      el("button", { type: "button", class: "btn primary big", id: "to-pay", disabled: saleReady() ? null : true, onclick: () => go("#/pay") }, tr("Payment →"))));
  main.append(page);
  placeSale();
  if (sideWatch) { sideWatch.disconnect(); sideWatch.observe(side); }
  saleTyping();
  renderSugg();
  if (!needsReason()) reasonFor = null;
  else if (reasonFor !== s && reasonMissing()) asksInSight();   // it appeared with this drawing (Same %, Set total, Resume)
}
