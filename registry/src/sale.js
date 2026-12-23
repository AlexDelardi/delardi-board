/* ===========================================================================
   The sale screen (spec §5.1)
   One line is one physical piece: no quantity, and the same piece cannot be
   on a sale twice. A scanner types into the search box and ends with Enter;
   Enter with exactly one piece that can be sold adds it straight away.
   ========================================================================= */
Object.assign(RU, {
  "Scan or type: barcode, serial, article, name…": "Сканируйте или введите: штрихкод, серийный номер, артикул, название…",
  "Find a piece": "Найти изделие",
  "Scan a barcode, or type at least two characters.": "Отсканируйте штрихкод или введите хотя бы два символа.",
  "Searching…": "Ищем…",
  "Nothing found for “{q}”.": "По запросу «{q}» ничего не найдено.",
  "Already in this sale.": "Уже в этой продаже.",
  "Already in this sale": "Уже в этой продаже",
  "in suspended sale #{n}": "в отложенной продаже №{n}",
  "In stock": "В наличии",
  "In transit": "В пути",
  "Reserved": "Зарезервировано",
  "Booked out": "Выдано",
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
  "seller": "продавец",
  "Seller: {s}": "Продавец: {s}",
  "Same as the sale": "Как у продажи",
  "Seller for this piece": "Продавец этого изделия",
  "Price": "Цена",
  "Discount": "Скидка",
  "list {p}": "по прайсу {p}",
  "Remove {s}": "Убрать {s}",
  "Same % for all lines": "Одинаковый % для всех строк",
  "Set total": "Задать итог",
  "Set the total": "Задать итоговую сумму",
  "Prices add up to {p} so'm.": "Сумма цен: {p} сум.",
  "Total to pay, so'm": "Итого к оплате, сум",
  "Every line gets the same discount. The last line takes the rounding, so the total is exactly what you type.": "Все строки получают одинаковую скидку. Округление уходит в последнюю строку, поэтому итог точно совпадает с введённым.",
  "Apply": "Применить",
  "Type the total.": "Введите итоговую сумму.",
  "The total cannot be above the prices ({p}).": "Итог не может быть больше суммы цен ({p}).",
  "That total is too low for these prices.": "Этот итог слишком мал для таких цен.",
  "Every piece needs a price first.": "Сначала укажите цену каждого изделия.",
  "No photo": "Нет фото",
  "Gives every line {p}%": "Ставит {p}% во всех строках",
  "Type a discount on a line first.": "Сначала введите скидку в одной из строк.",
  "A discount can be at most 99.9999%.": "Скидка — не больше 99,9999%.",
  "Scan or find the first piece.": "Отсканируйте или найдите первое изделие.",
  "A sale can hold at most {n} pieces.": "В продаже может быть не больше {n} изделий.",
  "Total": "Итого",
  "Payment →": "К оплате →",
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
  // suspended sales
  "Suspended ({n})": "Отложенные ({n})",
  "Suspend": "Отложить",
  "Sets this sale aside; its pieces are held for it until it is resumed or cancelled.":
    "Откладывает продажу; изделия держатся за ней, пока её не продолжат или не отменят.",
  "Suspended sales": "Отложенные продажи",
  "No sale is suspended.": "Отложенных продаж нет.",
  "Resume": "Продолжить",
  "Cancel it": "Отменить её",
  "Sale suspended as #{n}.": "Продажа отложена под №{n}.",
  "Suspended sale #{n}": "Отложенная продажа №{n}",
  "{who}, {when}": "{who}, {when}",
  "no seller yet": "продавец не выбран",
  "no client yet": "клиент не выбран",
  "Resume suspended sale #{n}?": "Продолжить отложенную продажу №{n}?",
  "The sale on screen will be cleared.": "Продажа на экране будет очищена.",
  "Cancel suspended sale #{n}?": "Отменить отложенную продажу №{n}?",
  "Its pieces are released and nothing of it is kept.": "Её изделия освобождаются, от неё ничего не остаётся.",
  "Cancel the suspended sale": "Отменить отложенную продажу",
  "Keep it": "Оставить",
  "Suspended sale #{n} cancelled.": "Отложенная продажа №{n} отменена.",
  "Suspended sale #{n} resumed.": "Отложенная продажа №{n} продолжена.",
  // wave 4.2b: up to five suspended sales, on every iPad
  "Five sales are already suspended. Resume or cancel one of them first.":
    "Уже отложено пять продаж. Сначала продолжите или отмените одну из них.",
  "Up to five sales can be suspended. Every iPad sees them all.": "Можно отложить до пяти продаж. Их видно на каждом iPad.",
  "Suspended by {who}, {when}": "Отложил(а) {who}, {when}",
  "Client: {c}": "Клиент: {c}",
  "New client: {n}": "Новый клиент: {n}",
  "Total {x} so'm": "Итого {x} сум",
  "Show the pieces": "Показать изделия",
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
const STATE_WORDS = { in_stock: "In stock", in_transit: "In transit", reserved: "Reserved", booked_out: "Booked out",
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
// The short spec line: metals, size, stones — joined with ", ".
function pieceSpec(p) {
  return [
    ...(p.metal_keys || []).map((k) => keyName(METAL_NAMES, k)),
    blank(p.size) ? null : tr("size {s}", { s: p.size }),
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
  if (s.lines.some((l) => !(l.price_uzs > 0))) { toast(tr("This piece has no price in Inventory. It cannot be sold until it has one.")); return; }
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
  setTotalSheet = { dirty: () => m.host.isConnected && amount(input.value) !== was, drop: () => m.close(), leave: () => m.leave() };
  setTimeout(() => { input.focus(); input.select(); }, 30);
}
// Escape closes the Set the total sheet like its Close (asking first when the amount was changed), but not while a
// question is open over it or the menu is.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !setTotalSheet || !setTotalSheet.leave || !document.getElementById("set-total-box")) return;
  if (document.querySelector(".kit-confirm") || document.querySelector("#kit-menu")) return;
  e.preventDefault();
  setTotalSheet.leave();
});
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

// The state as a kit tag: In stock navy, Suspended sale card, Sold alert, anything else mist.
function stateTag(p) {
  if (inSale(p)) return el("span", { class: "tag done", text: stateWords(p) });
  if (p.held) return el("span", { class: "tag info", text: stateWords(p) });
  if (p.state === "in_stock") return el("span", { class: "tag act", text: tr("In stock") });
  if (p.state === "sold") return el("span", { class: "tag alert", text: tr("Sold") });
  return el("span", { class: "tag done", text: stateWords(p) });
}

/* ------------------------------------------------------------------ search */
let searchTimer = null, searchSeq = 0;
async function runSearch(q) {
  const seq = ++searchSeq;
  S.search.busy = true;
  try {
    const r = await api("search", { q });
    if (seq !== searchSeq) return null;          // a newer search has started
    S.search = { q, pieces: r.pieces || [], open: true, busy: false };
    renderSugg();
    return S.search.pieces;
  } catch (e) {
    if (seq === searchSeq) { S.search.busy = false; if (e.status !== 401) toast(e.message); }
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
  const pieces = (S.search.q === q && S.search.pieces && !S.search.busy) ? S.search.pieces : await runSearch(q);
  if (!pieces) return;
  // Spec §5.1: Enter adds only when exactly one sellable piece matches (as the
  // API reports it, whatever is already on the sale). Several sellable pieces
  // on one barcode always open the list, so the seller taps the serial — a
  // second scan never silently picks the other copy.
  const sellable = pieces.filter((p) => p.sellable);
  if (sellable.length === 1) {
    if (!inSale(sellable[0])) { addPiece(sellable[0], true); return; }
    toast(tr("Already in this sale."));
    ev.target.select();
    closeSugg();
    return;
  }
  // otherwise the list stays open to pick from (or says nothing was found)
}
function closeSugg() {
  S.search.open = false;
  renderSugg();
}
function addPiece(p, fromScan) {
  if (inSale(p)) { toast(tr("Already in this sale.")); return; }
  if (S.sale.lines.length >= MAX_LINES) { toast(tr("A sale can hold at most {n} pieces.", { n: MAX_LINES })); return; }
  S.sale.lines.push({
    piece_id: p.piece_id, serial: p.serial, barcode: p.barcode, brand: p.brand, article: p.article,
    collection: p.collection, model_name: p.model_name, colour: p.colour, size: p.size,
    metal_keys: p.metal_keys || [], stone_keys: p.stone_keys || [],
    list_price: p.price_uzs, price_uzs: p.price_uzs, discount_pct: 0, net_uzs: null, image: p.image || null, seller: null, sellerOpen: false,
  });
  searchSeq++;
  S.search = { q: "", pieces: null, open: false, busy: false };
  renderAll();
  // After a scan the box is ready for the next one; after a tap, no keyboard pops up.
  if (fromScan) { const q = $("#q"); if (q) q.focus(); }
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
      el("span", { class: "sg-st" }, stateTag(p)),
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
function sellerOptions(current, emptyLabel) {
  const list = (S.ref && S.ref.sellers) || [];
  const opts = [el("option", { value: "", text: emptyLabel })];
  for (const s of list) opts.push(el("option", { value: s, text: s, selected: s === current ? true : null }));
  if (current && !list.includes(current)) opts.push(el("option", { value: current, text: current, selected: true }));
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
function refreshNumbers() {
  S.sale.lines.forEach((l, i) => {
    const n = document.querySelector(`[data-net="${i}"]`);
    if (n) n.lastChild.textContent = fmtUZS(lineNet(l));
  });
  const t = $("#total");
  if (t) t.firstChild.textContent = fmtUZS(saleTotal());
  // the reason box and the 40% message follow the discounts as they are typed (no redraw: the focus stays)
  const rb = $("#reason-box"), came = !!rb && rb.hidden && needsReason();
  if (rb) rb.hidden = !needsReason();
  const m40 = $("#over40");
  if (m40) m40.hidden = !over40Blocked();
  const b = $("#to-pay");
  if (b) b.disabled = !saleReady();
  const w = $("#sale-why");
  if (w) w.textContent = saleBlocker() || "";
  if (came) reasonInSight();
}
/* The reason box stands at the top of the foot, so the bar pinned to the bottom of the window (from 600 px) cannot cover
   it. When it appears it is brought into view without touching the focus. From 600 px the bar has just grown: the page
   moves only when the discount field being typed in would be behind it. On a phone, where the foot scrolls with the sale,
   the page moves to the box when the field being typed in stays in sight too; else only once the typing there is over.
   reasonFor: the sale it was shown for, so that drawing the screen again moves nothing. */
let reasonFor = null;
function reasonInSight() {
  const foot = $("#screen-sale .foot");
  if (!foot) return;
  reasonFor = S.sale;
  if (getComputedStyle(foot).position === "sticky") {
    const field = document.activeElement;
    if (field && field.closest("#lines .line")) pageUpTo(field, foot.getBoundingClientRect().top);
  } else setTimeout(() => {
    const field = document.activeElement && document.activeElement.closest("#lines .line") ? document.activeElement : null;
    const toBox = () => {
      const rb = $("#reason-box"), vv = window.visualViewport;      // the window above a phone's keyboard
      if (!rb || rb.hidden) return;
      const end = vv ? vv.offsetTop + vv.height : window.innerHeight, now = document.activeElement;
      if (now && now === field && rb.getBoundingClientRect().bottom - field.getBoundingClientRect().top > end - headEnd() - 16) return;
      pageUpTo(rb, end);
    };
    toBox();
    // typing over and no other field taken: the tap that ended it is done before the page moves
    if (field) field.addEventListener("blur", () => setTimeout(() => { if (!/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) toBox(); }, 250), { once: true });
  }, 0);
}
const headEnd = () => { const h = $("#app > .top"); return Math.max(0, h ? h.getBoundingClientRect().bottom : 0); };
// Moves the page up until n ends above `end`, but never so far that n's top goes behind the pinned head.
function pageUpTo(n, end) {
  const r = n.getBoundingClientRect(), top = headEnd();
  if (r.bottom > end - 8) window.scrollBy(0, Math.min(r.bottom - end + 8, r.top - top - 8));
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
  if (s.lines.some((l) => l.discBad)) return null;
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
  const price = el("div", { class: "l-price-v money" + (noPrice ? " no-price" : ""), "data-price": i,
    title: tr("The price comes from Inventory and cannot be changed here."),
    text: noPrice ? tr("no price") : fmtUZS(l.price_uzs) });
  const takePct = (input) => {
    const r = parsePct(input.value);
    l.discBad = r.invalid ? input.value : null;
    l.net_uzs = null;
    markInvalid(input, r.invalid);
    if (!r.invalid) { l.discount_pct = r.pct; S.lastPct = r.pct; }
    return r;
  };
  const disc = el("input", { type: "text", class: "l-disc", inputmode: "decimal", autocomplete: "off", placeholder: "0",
    value: l.discBad ? l.discBad : pctText(l.discount_pct), "aria-label": tr("Discount") + " " + l.serial,
    "aria-invalid": l.discBad ? "true" : null,
    oninput: (ev) => { takePct(ev.target); refreshNumbers(); },
    onchange: (ev) => {
      const r = takePct(ev.target);
      if (r.capped) toast(tr("A discount can be at most 99.9999%."));
      if (!r.invalid) ev.target.value = pctText(r.pct);
      refreshNumbers();
    } });
  const sellerBox = el("span", { class: "l-seller-box" });
  if (l.sellerOpen) {
    const pick = el("select", { class: "l-seller-pick", "aria-label": tr("Seller for this piece"),
      onchange: (ev) => { l.seller = ev.target.value || null; l.sellerOpen = false; renderAll(); } },
    sellerOptions(l.seller, tr("Same as the sale")));
    pick.value = l.seller || "";
    sellerBox.append(pick);
  } else {
    sellerBox.append(el("button", { type: "button", class: "linkish l-seller",
      onclick: () => { l.sellerOpen = true; renderAll(); } }, l.seller ? tr("Seller: {s}", { s: l.seller }) : tr("seller")));
  }
  return el("li", { class: "line" },
    el("div", { class: "l-info" }, thumb(l.image), el("div", { class: "l-tx" },
      el("div", { class: "l-title" }, l.brand || "", el("span", { class: "dot", "aria-hidden": "true", text: "·" }), pieceName(l)),
      el("div", { class: "l-spec", text: pieceSpec(l) }),
      el("div", { class: "l-meta" }, el("span", { class: "l-serial", text: l.serial }), sellerBox))),
    el("div", { class: "l-cell l-price" }, el("span", { text: tr("Price") }), price),
    el("label", { class: "l-cell l-disc pct" }, el("span", { text: tr("Discount") }), disc),
    el("div", { class: "l-net", "data-net": i }, el("span", { class: "eq", text: "=" }), fmtUZS(lineNet(l))),
    el("button", { type: "button", class: "btn subtle l-x", "aria-label": tr("Remove {s}", { s: l.serial }), title: tr("Remove {s}", { s: l.serial }),
      onclick: () => { S.sale.lines.splice(i, 1); renderAll(); } }, "✕"));
}

/* ------------------------------------------------------------------ screen */
function renderSale(main) {
  if (S.attempt) { go("#/review"); return; }       // a sale sent with its outcome unknown: no new sale until it is resolved (U1-1)
  if (!S.rights.post) {
    // U1-1: a manager who does not sell still sees the open cases and can check or close them
    main.append(...[caseBand(), lostLine(), el("div", { class: "notice", text: tr("Your account cannot make sales.") })].filter(Boolean));
    return;
  }
  const s = S.sale;
  const q = el("input", { type: "search", id: "q", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
    enterkeyhint: "search", placeholder: tr("Scan or type: barcode, serial, article, name…"), "aria-label": tr("Find a piece"),
    oninput: onSearchInput, onkeydown: onSearchKey });
  const sugg = el("div", { class: "sugg", id: "sugg", hidden: true });
  const linesHead = s.lines.length ? el("div", { class: "lines-head", "aria-hidden": "true" },
    el("span", { text: tr("Piece") }), el("span", { class: "r", text: tr("Price, so'm") }), el("span", { class: "r", text: tr("Discount") }),
    el("span", { class: "r", text: tr("To pay") }), el("span")) : null;
  const lines = el("ol", { class: "lines", id: "lines" },
    s.lines.length ? s.lines.map(renderLine) : el("li", { class: "empty", text: tr("Scan or find the first piece.") }));
  const foot = el("div", { class: "foot" }, s.lines.length ? reasonBox() : null);
  renderClientSlot(foot);
  foot.append(
    el("div", { class: "total" },
      el("div", { class: "t-l", text: tr("Total") }),
      el("div", { class: "keynum", id: "total" }, fmtUZS(saleTotal()), el("small", { text: tr("so'm") }))),
    el("span", { class: "why", id: "sale-why", "aria-live": "polite", text: saleBlocker() || "" }),
    el("button", { type: "button", class: "btn primary big", id: "to-pay", disabled: saleReady() ? null : true,
      onclick: () => go("#/pay") }, tr("Payment →")));
  main.append(el("section", { class: "sheet", id: "screen-sale" },
    caseBand(),                                    // U1-1: handed-off sales with unknown status (Manage the till)
    lostLine(),                                    // U1-1: a kept sale that could not be read at boot
    el("div", { class: "sale-head" }, el("h1", { class: "title", text: tr("New sale") }),
      el("div", { class: "aside" }, sellerSelect(), suspendTools())),
    s.draft_id ? el("p", { class: "resumed", text: tr("Resumed suspended sale #{n}. Post it, or suspend it again.", { n: s.draft_id }) }) : null,
    el("div", { class: "search" },
      el("span", { class: "glass", "aria-hidden": "true", html: '<svg width="18" height="18" viewBox="0 0 18 18"><circle cx="7.5" cy="7.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"></circle><path d="M11.6 11.6 16 16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path></svg>' }),
      q, sugg),
    linesHead,
    lines,
    s.lines.length ? el("div", { class: "lines-tools" },
      s.lines.length > 1 ? el("button", { type: "button", class: "btn", id: "same-pct",
        title: S.lastPct ? tr("Gives every line {p}%", { p: pctText(S.lastPct) }) : tr("Type a discount on a line first."),
        onclick: () => {
          if (S.lastPct === null) { toast(tr("Type a discount on a line first.")); return; }
          s.lines.forEach((l) => { l.discount_pct = S.lastPct; l.net_uzs = null; l.discBad = null; });
          renderAll();
        } }, tr("Same % for all lines")) : null,
      el("button", { type: "button", class: "btn", id: "set-total", onclick: openSetTotal }, tr("Set total"))) : null,
    s.lines.length ? over40Note(true) : null,
    foot));
  renderSugg();
  if (reasonFor !== s && reasonMissing()) reasonInSight();   // it appeared with this drawing (Same %, Set total, Resume)
}

/* ========================================================= suspended sales
   Wave 4.2b: up to five suspended sales per mode (the database refuses a sixth: "Five sales are already suspended.
   …"), each holding only its own pieces (a piece of one cannot be put in another, or posted, until it is released).
   Every iPad sees them all: "Suspended (n)" lists who suspended each one and when, its pieces, total and client.
   Resume puts one back on the screen, keeping its draft_id, so posting it (or suspending it again) is that same
   sale; posting deletes only that one. Cancel asks first (the kit's confirm). Resume and suspend are not asked. */
S.drafts = null;
async function loadDrafts() {
  if (!S.rights.post || !S.token) { S.drafts = []; refreshSuspended(); return S.drafts; }
  try {
    const r = await api("drafts");
    S.drafts = r.drafts || [];
  } catch (e) { if (S.drafts === null) S.drafts = []; }
  refreshSuspended();
  return S.drafts;
}
function refreshSuspended() {
  const b = $("#suspended");
  if (b) b.textContent = tr("Suspended ({n})", { n: (S.drafts || []).length });
}
function suspendTools() {
  return [
    el("button", { type: "button", class: "btn", id: "suspended", onclick: () => openDrafts() }, tr("Suspended ({n})", { n: (S.drafts || []).length })),
    el("button", { type: "button", class: "btn", id: "suspend", disabled: S.sale.lines.length ? null : true,
      title: tr("Sets this sale aside; its pieces are held for it until it is resumed or cancelled."), onclick: suspendSale }, tr("Suspend")),
  ];
}
const LIMIT_RE = /^Five sales are already suspended|another sale is suspended/;   // the second: the database before 4.2b
// What a suspended sale is sent as: the sale on screen without payments; a held new client goes with it (wave 4.2b).
function suspendBody(s) {
  const sale = {
    seller: s.seller || null, fiscal_ref: blank(s.fiscal_ref) ? null : s.fiscal_ref.trim(), draft_id: s.draft_id || null,
    discount_reason: blank(s.discount_reason) ? null : s.discount_reason.trim(),
    lines: s.lines.map((l) => ({ piece_id: l.piece_id, price_uzs: l.price_uzs > 0 ? l.price_uzs : null, discount_pct: l.discount_pct || 0,
      net_uzs: l.price_uzs > 0 && l.net_uzs ? l.net_uzs : null, seller: l.seller || null })),
  };
  if (s.walk_in) sale.walk_in = true; else if (s.client_id) sale.client_id = s.client_id;
  else if (s.new_client && mayHoldNew()) sale.new_client = newClientBody(s.new_client);
  // A resumed sale whose new client was taken off the page (no client, no Walk-in, no form, nothing held) clears the
  // stored form; otherwise no new_client key, so a held form (s.held_new) stays as the database keeps it.
  else if (s.draft_id && !s.new_client && !s.held_new) sale.new_client = null;
  return sale;
}
// May this person hold a new client's form on a sale: sales-api's Clients edit right (rights.crm_edit). Without it the
// form of a resumed sale is not brought back and not sent (the database keeps it with the suspended sale).
const mayHoldNew = () => !!(S.rights && S.rights.crm_edit === true);
// The held form as the service takes it (the date as typed stays on the page only).
function newClientBody(nc) {
  const o = { name: nc.name, phone: nc.phone || null, gender: nc.gender || null, dob: nc.dob || null, owner: nc.owner || null,
    how_met: nc.how_met || null, note: nc.note || null };
  if (nc.force) o.force = true;
  return o;
}
let suspending = false;
async function suspendSale() {
  const s = S.sale;
  if (suspending || !s.lines.length) return;
  const sale = suspendBody(s);
  suspending = true;
  try {
    const r = await api("suspend", { sale, expect_mode: S.mode });
    S.sale = newSale(); S.lastPct = null;
    toast(tr("Sale suspended as #{n}.", { n: r.draft_id }));
    await loadDrafts();
    go("#/sale");
  } catch (e) {
    if (LIMIT_RE.test(e.raw || "")) openDrafts(tr("Five sales are already suspended. Resume or cancel one of them first."));
    else if (e.status !== 401) toast(e.message);
  } finally { suspending = false; }
}
// The client of a suspended sale in words: the name (with the Clients right), the reference, the new client or Walk-in.
function draftClient(d) {
  if (d.walk_in) return walkInText();
  if (d.client_id) return d.client_name ? d.client_name + " · " + d.client_id : d.client_id;
  if (d.new_client && d.new_client.name) return tr("New client: {n}", { n: d.new_client.name });
  if (d.has_new_client) return tr("New client");
  return tr("no client yet");
}
const draftTotal = (d) => d.lines.reduce((t, l) => t + (lineNet(l) || 0), 0);
function draftSummary(d) {
  const stamp = isNaN(new Date(d.created_at)) ? "" : fmtDate(d.created_at) + " " + fmtTime(d.created_at);
  return [
    el("div", { class: "draft-t" }, el("b", { text: tr("Suspended sale #{n}", { n: d.draft_id }) }),
      el("span", { class: "small draft-who", text: " · " + tr("Suspended by {who}, {when}", { who: who(d.created_by), when: stamp }) })),
    el("div", { class: "draft-m" },
      el("span", { class: "draft-client", text: tr("Client: {c}", { c: draftClient(d) }) }),
      el("span", { class: "draft-n", text: pl(d.lines.length, "piece") }),
      el("b", { class: "draft-total money", text: tr("Total {x} so'm", { x: fmtUZS(draftTotal(d)) }) })),
    el("ul", { class: "draft-lines" }, d.lines.map((l) => el("li", {},
      el("span", {}, [l.brand, l.model_name].filter(Boolean).join(" · ") + " · " + l.serial),
      el("span", { class: "money", text: l.price_uzs ? fmtUZS(lineNet(l)) : tr("no price") })))),
    el("div", { class: "draft-s small", text: d.seller ? tr("Seller: {s}", { s: d.seller }) : tr("no seller yet") }),
  ];
}
function draftToSale(d) {
  const s = newSale();
  Object.assign(s, { draft_id: d.draft_id, client_id: d.client_id || null, client_name: d.client_name || null, walk_in: !!d.walk_in,
    seller: d.seller || "", discount_reason: d.discount_reason || "" });
  // wave 4.2b: the new client held with it, as a form only with the Clients edit right; without it the page only says a
  // new client is held (s.held_new) and never sends the form, so suspending again keeps it
  if (!s.client_id && !s.walk_in && (d.has_new_client || d.new_client) && !(mayHoldNew() && d.new_client && d.new_client.name)) {
    s.held_new = { name: (d.new_client && d.new_client.name) || null };
  } else if (!s.client_id && !s.walk_in && d.new_client && d.new_client.name) {
    const nc = d.new_client;
    s.new_client = { name: nc.name, phone: nc.phone || null, gender: nc.gender || null, dob: nc.dob || null,
      dobText: nc.dob ? nc.dob.split("-").reverse().join(".") : "", owner: nc.owner || null, how_met: nc.how_met || null,
      note: nc.note || null, force: nc.force === true ? true : undefined };
  }
  s.lines = d.lines.map((l) => ({
    piece_id: l.piece_id, serial: l.serial, barcode: null, brand: l.brand, article: null, collection: null, model_name: l.model_name,
    colour: null, size: null, metal_keys: [], stone_keys: [], list_price: l.price_uzs, price_uzs: l.price_uzs,
    discount_pct: Number(l.discount_pct) || 0, net_uzs: l.price_uzs && l.net_uzs ? Number(l.net_uzs) : null, image: l.image || null,
    seller: l.seller || null, sellerOpen: false,
  }));
  return s;
}
async function resumeDraft(d, ask) {
  if (draftHeld(d.draft_id) || S.attempt) { toast(tr("Part of a sale with unknown status: check Tickets first.")); return; }   // U1-1 point 6
  const s = S.sale;
  if (ask && s.lines.length && s.draft_id !== d.draft_id) {
    const yes = await kitConfirm({ title: tr("Resume suspended sale #{n}?", { n: d.draft_id }), body: tr("The sale on screen will be cleared."), ok: tr("Resume"), lang: LANG });
    if (!yes) return;
  }
  const h = document.getElementById("drafts-panel");
  if (h) h.remove();
  S.sale = draftToSale(d); S.lastPct = null;
  toast(tr("Suspended sale #{n} resumed.", { n: d.draft_id }));
  go("#/sale");
  if (S.sale.client_id && !S.sale.client_name && S.crm) {
    const id = S.sale.client_id;
    try { const c = await call("client", { id }); if (S.sale.client_id === id) { S.sale.client_name = cardName(c); renderAll(); } } catch (e) { /* the reference will do */ }
  }
}
async function cancelDraft(d) {
  if (draftHeld(d.draft_id)) { toast(tr("Part of a sale with unknown status: check Tickets first.")); return false; }   // kept with the case
  const yes = await kitConfirm({ title: tr("Cancel suspended sale #{n}?", { n: d.draft_id }), body: tr("Its pieces are released and nothing of it is kept."),
    ok: tr("Cancel the suspended sale"), danger: true, lang: LANG });
  if (!yes) return false;
  try {
    await api("cancel_draft", { draft_id: d.draft_id });
    if (S.sale.draft_id === d.draft_id) S.sale.draft_id = null;
    toast(tr("Suspended sale #{n} cancelled.", { n: d.draft_id }));
  } catch (e) { if (e.status !== 401) toast(e.message); }
  await loadDrafts();
  return true;
}
// The list of suspended sales, read fresh each time it opens. note: a message above the list (the limit reached).
let draftsNote = "";
function drawDrafts(loading) {
  const list = S.drafts || [], note = draftsNote;
  modal("drafts-panel", tr("Suspended sales"), el("div", { id: "drafts" },
    note ? el("p", { class: "notice drafts-note", id: "drafts-note", role: "alert", text: note }) : null,
    el("p", { class: "small drafts-hint", text: tr("Up to five sales can be suspended. Every iPad sees them all.") }),
    loading && !list.length ? el("p", { class: "small", text: tr("Loading…") })
      : list.length ? list.map((d) => el("div", { class: "draft", "data-draft": d.draft_id }, draftSummary(d),
        draftHeld(d.draft_id) ? el("p", { class: "small draft-held", text: tr("Part of a sale with unknown status: check Tickets first.") })
          : el("div", { class: "draft-act" },
            el("button", { type: "button", class: "btn primary draft-resume", id: "draft-resume-" + d.draft_id, onclick: () => resumeDraft(d, true) }, tr("Resume")),
            el("button", { type: "button", class: "btn draft-cancel", id: "draft-cancel-" + d.draft_id, onclick: async () => { if (await cancelDraft(d)) redrawDrafts(); } }, tr("Cancel it")))))
        : el("p", { class: "small", text: tr("No sale is suspended.") })), null, "drafts");
}
// A fresh list is drawn only while the panel is open (one the person closed stays closed), and never under an open
// question: it waits until that is answered (ui/dialog.js: kitDlgAfter).
function freshDrafts() { if ($("#drafts-panel")) drawDrafts(false); }
function redrawDrafts() { kitDlgAfter(freshDrafts); }
async function openDrafts(note) {
  draftsNote = note || "";
  drawDrafts(true);
  await loadDrafts();
  redrawDrafts();
}
