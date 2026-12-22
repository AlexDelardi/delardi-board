/* ===========================================================================
   The selection (24 Nov 2026)
   A short list of pieces put together for one client: tick them on the cards
   or on a model page, then open the selection to show them side by side, hand
   them over as a sheet (a PDF file to share or save, made in pdf.js; printing
   on a desk computer), copy them as a message, or pass the list to a colleague
   as a link.

   What it shows is what a client may see: the piece, its material, stones,
   size and price. No stock counts, no serial numbers, no TBC marks.

   On the device it keeps model and colour references only, like "opened
   recently": never a name, a price or anything about the client. The "prepared
   for" line on the sheet is typed at the moment of printing and kept nowhere.
   ========================================================================= */
Object.assign(RU, {
  "Selection": "Подборка",
  "Your selection": "Ваша подборка",
  "{n} pieces": "Изделий: {n}",
  "Nothing chosen yet": "Пока ничего не выбрано",
  "Add to selection": "Добавить в подборку",
  "In the selection": "В подборке",
  "Remove from selection": "Убрать из подборки",
  "Added to the selection.": "Добавлено в подборку.",
  "Removed from the selection.": "Убрано из подборки.",
  "The selection is full ({n} pieces). Take one out first.": "Подборка заполнена ({n}). Сначала уберите одно изделие.",
  "The selection is empty.": "Подборка пуста.",
  "Tick pieces on the cards or on a model page, and they gather here: to show side by side, to share as a PDF, or to send as a message.":
    "Отмечайте изделия на карточках или на странице модели — они соберутся здесь: показать рядом, поделиться в PDF, отправить сообщением.",
  "Browse the catalogue": "Открыть каталог",
  "Total": "Итого",
  "Total, from": "Итого, от",
  "Remove": "Убрать",
  "Clear the selection": "Очистить подборку",
  "Selection cleared.": "Подборка очищена.",
  "PDF for the client": "PDF для клиента",
  "Copy as a message": "Скопировать сообщением",
  "Copy the link": "Скопировать ссылку",
  "Copied. Paste it into Telegram or WhatsApp.": "Скопировано. Вставьте в Telegram или WhatsApp.",
  "Link copied. It opens for anyone with a catalogue passcode.": "Ссылка скопирована. Она откроется у всех, у кого есть код доступа к каталогу.",
  "Could not copy. Select the text and copy it by hand.": "Не удалось скопировать. Выделите текст и скопируйте вручную.",
  "A colleague's selection": "Подборка коллеги",
  "This list came by link. Yours is untouched.": "Этот список открыт по ссылке. Ваша подборка не изменилась.",
  "Keep as my selection": "Сделать моей подборкой",
  "Back to my selection": "К моей подборке",
  "The sheet": "Лист для клиента",
  "Prepared for": "Для кого",
  "Client's name (optional, not kept)": "Имя клиента (необязательно, не сохраняется)",
  "Delardi client": "Клиент Delardi",
  "Left empty, the sheet says “{d}”.": "Если оставить пустым, на листе будет «{d}».",
  "Show prices": "Показывать цены",
  "Discount, %": "Скидка, %",
  "none": "нет",
  "Discount": "Скидка",
  "On all pieces, %": "На все изделия, %",
  "Discount on {t}, %": "Скидка на {t}, %",
  "Discount {p}%": "Скидка {p}%",
  "With the discount": "Со скидкой",
  "With the discount, from": "Со скидкой, от",
  "Prices and the discount are indicative only and are confirmed at the boutique.": "Цены и скидка указаны ориентировочно и подтверждаются в бутике.",
  "Prices are indicative only and are confirmed at the boutique.": "Цены указаны ориентировочно и подтверждаются в бутике.",
  "Preparing…": "Готовим…",
  "Share PDF": "Поделиться PDF",
  "Save PDF": "Сохранить PDF",
  "Print": "Печать",
  "The PDF can be sent straight to Telegram or saved to Files.": "PDF можно сразу отправить в Telegram или сохранить в „Файлы“.",
  "The PDF is saved to your downloads.": "PDF сохранится в загрузках.",
  "Could not prepare the PDF.": "Не удалось подготовить PDF.",
  "Sharing did not work here. The PDF is saved to your downloads.": "Поделиться не удалось. PDF сохранён в загрузках.",
  "A selection for you": "Подборка для вас",
  "Prepared by {who}": "Подготовил(а): {who}",
  "Prices in UZS, VAT included, as on {date}. Pieces are single items and may be sold in the meantime.":
    "Цены в сумах, с НДС, на {date}. Изделия в единственном экземпляре и могут быть проданы.",
  "Size": "Размер",
  "Sizes": "Размеры",
  "Price on request": "Цена по запросу",
  "{p} (recommended price)": "{p} (рекомендованная цена)",
  "Sizes to order": "Размеры под заказ",
  "Items marked To order are made to order and are not in the boutique.": "Изделия с пометкой «Под заказ» изготавливаются под заказ, их нет в бутике.",
  "This piece is no longer in the catalogue.": "Этого изделия больше нет в каталоге.",
  "Watches & jewellery, Tashkent": "Часы и украшения, Ташкент",
  "{n} mm": "{n} мм",
});
const CART_KEY = "cat_cart";            // [{ m: model reference, v: colour reference or null }], nothing else
const CART_MAX = 24;
const BOUTIQUE = { name: "Delardi Boutique", address: ["Bukhara 26, Tashkent", "ул. Бухара, 26, Ташкент"], web: "delardi.uz", telegram: "@Delardi_Boutique" };
const WORDMARK_NAVY = "__WORDMARK_NAVY__";
const BAG = ["M5.5 8.5h13l1 11.5h-15z", "M9 8.5V7a3 3 0 0 1 6 0v1.5"];

const cleanItem = (x) => (x && typeof x.m === "string" && x.m.length <= 80 ? { m: x.m, v: typeof x.v === "string" && x.v.length <= 80 ? x.v : null } : null);
function cartLoad() {
  try { const a = JSON.parse(store(CART_KEY) || "[]"); return Array.isArray(a) ? a.map(cleanItem).filter(Boolean).slice(0, CART_MAX) : []; }
  catch (e) { return []; }
}
function cartSave() { store(CART_KEY, S.cart.length ? JSON.stringify(S.cart) : null); }
const cartIndex = (m, v) => S.cart.findIndex((x) => x.m === m && (x.v || null) === (v || null));
// A card stands for the whole model; a model page for the colour on screen.
const cartHasModel = (m) => S.cart.some((x) => x.m === m);
function cartToggle(m, v) {
  const i = cartIndex(m, v);
  if (i >= 0) { S.cart.splice(i, 1); dropDiscounts(m, v); cartSave(); toast(tr("Removed from the selection.")); return false; }
  if (S.cart.length >= CART_MAX) { toast(tr("The selection is full ({n} pieces). Take one out first.", { n: CART_MAX })); return false; }
  S.cart.push({ m, v: v || null }); cartSave(); toast(tr("Added to the selection."));
  return true;
}

/* ----------------------------------------------- taking out, with an Undo */
// "Remove" on a line and "Clear the selection" happen at once and show the kit's undo bar (ui/undo.js) for 15 seconds
// instead of asking first. Undo puts back what was there: the same piece at the same place with its discount, or every
// line of a cleared list. The reverse reads the selection as it is at that moment, so it holds after the page was
// redrawn, on another page of the Catalogue and after other changes: a piece that is already back is not added twice,
// the place is kept within the list's length, and the list never goes over CART_MAX.
// The ticks on the cards and on a model page are plain switches (tap again to put the piece back): no bar for them.
function cartRedraw() {
  if (S.locked) return;
  const y = window.scrollY; render(); window.scrollTo(0, y);
}
function cartRemoveAt(i) {
  const it = S.cart[i];
  if (!it) return;
  const k = discKey(it), disc = S.cartDisc[k];
  delete S.cartDisc[k]; S.cart.splice(i, 1); cartSave();
  kitUndo({ text: tr("Removed from the selection."), lang: LANG, undo: () => {
    if (cartIndex(it.m, it.v) < 0) {
      if (S.cart.length >= CART_MAX) throw new Error(tr("The selection is full ({n} pieces). Take one out first.", { n: CART_MAX }));
      S.cart.splice(Math.min(i, S.cart.length), 0, { m: it.m, v: it.v || null });
      if (disc) S.cartDisc[k] = disc;
      cartSave();
    }
    cartRedraw();
  } });
  render();
}
function cartClear() {
  const was = S.cart.map((x) => ({ m: x.m, v: x.v || null })), disc = Object.assign({}, S.cartDisc);
  S.cart = []; S.cartDisc = {}; cartSave();
  kitUndo({ text: tr("Selection cleared."), lang: LANG, undo: () => {
    // the old lines first, in their order; then what was added since, as far as the list has room
    const since = S.cart.filter((x) => !was.some((o) => o.m === x.m && o.v === (x.v || null)));
    // a discount comes back with its line; a line put back by hand since then keeps what it has now
    for (const o of was) if (cartIndex(o.m, o.v) < 0 && disc[discKey(o)]) S.cartDisc[discKey(o)] = disc[discKey(o)];
    for (const k of Object.keys(disc)) if (k.startsWith("link|") && !(k in S.cartDisc)) S.cartDisc[k] = disc[k];
    const all = was.map((o) => ({ m: o.m, v: o.v })).concat(since);
    // a list that would run over its limit loses the newest additions, and their discounts with them
    for (const x of all.slice(CART_MAX)) delete S.cartDisc[discKey(x)];
    S.cart = all.slice(0, CART_MAX);
    cartSave();
    cartRedraw();
  } });
  render();
}

/* ------------------------------------------------------------ the buttons */
// On a card: ticks the model in or out. A model already in with a chosen colour counts as in.
function cartCardButton(m) {
  const on = cartHasModel(m.model_id);
  return el("button", {
    class: "pick" + (on ? " on" : ""), type: "button", "aria-pressed": on ? "true" : "false",
    title: tr(on ? "Remove from selection" : "Add to selection"), "aria-label": tr(on ? "Remove from selection" : "Add to selection") + ": " + modelTitle(m),
    onclick: () => {
      if (on) { S.cart = S.cart.filter((x) => x.m !== m.model_id); dropDiscounts(m.model_id); cartSave(); toast(tr("Removed from the selection.")); }
      else cartToggle(m.model_id, null);
      const y = window.scrollY; render(); window.scrollTo(0, y);
    },
  }, [svg(on ? ["M5 12.5l4.5 4.5L19 7.5"] : ["M12 5v14", "M5 12h14"])]);
}
// On a model page: the colour on screen.
function cartPageButton(m, v) {
  const on = cartIndex(m.model_id, v.variant_id) >= 0;
  return el("button", { class: "btn pick-page" + (on ? " on" : ""), type: "button", "aria-pressed": on ? "true" : "false",
    onclick: () => { cartToggle(m.model_id, v.variant_id); render(); } },
    [svg(on ? ["M5 12.5l4.5 4.5L19 7.5"] : BAG), tr(on ? "In the selection" : "Add to selection")]);
}
function selectionHeaderButton() {
  const n = S.cart.length;
  return el("a", { class: "kit-hbtn sel-btn", href: "#/selection", title: tr("Selection"), "aria-label": tr("Selection") + (n ? ": " + tr("{n} pieces", { n }) : "") },
    [svg(BAG), el("span", { class: "sw-lbl", text: tr("Selection") }), n ? el("span", { class: "sel-badge", text: String(n) }) : null]);
}
function selectionEntry() {
  const n = S.cart.length;
  return el("a", { href: "#/selection", class: "entry-sel" }, [el("div", { class: "k", text: tr("Selection") }),
    el("div", { class: "n", text: n ? tr("{n} pieces", { n }) : tr("Nothing chosen yet") }),
    el("div", { class: "c", text: tr("PDF for the client") + " · " + tr("Copy as a message") })]);
}

/* ---------------------------------------------------------------- the data */
// The items on screen: a list that came by link, or this device's own.
function linkItems(params) {
  return params.getAll("p").map((s) => { const i = String(s).indexOf("~"); return cleanItem(i < 0 ? { m: s } : { m: s.slice(0, i), v: s.slice(i + 1) || null }); }).filter(Boolean).slice(0, CART_MAX)
    .map((x) => ({ ...x, link: true }));
}
function selectionHash(items) {
  const p = new URLSearchParams();
  for (const x of items) p.append("p", x.v ? x.m + "~" + x.v : x.m);
  const s = p.toString();
  return "#/selection" + (s ? "?" + s : "");
}
S.cartData = {};       // model reference → the `model` answer, or { error }
async function loadSelection(items) {
  const need = [...new Set(items.map((x) => x.m))].filter((id) => !S.cartData[id]);
  if (!need.length) return;
  for (const id of need) S.cartData[id] = { loading: true };
  await Promise.all(need.map(async (id) => {
    try { S.cartData[id] = { data: await call("model", { model_id: id }) }; }
    // a piece that is gone stays gone; anything else (no Wi-Fi, a server hiccup) may be tried again
    catch (e) { S.cartData[id] = e.status === 404 ? { error: tr("This piece is no longer in the catalogue.") } : { error: e.message || tr("Could not load this piece."), again: true }; }
  }));
  if (parseHash().view === "selection") render();
}
function selRetry() {
  for (const [id, d] of Object.entries(S.cartData)) if (d && d.again) delete S.cartData[id];
  if (parseHash().view === "selection" && !S.locked) render();
}
window.addEventListener("online", selRetry);
// Everything a line of the selection says, worked out once for the page, the sheet and the message.
function selLine(it) {
  const D = S.cartData[it.m];
  if (!D || D.loading) return { it, loading: true };
  if (D.error || !D.data || !D.data.variants || !D.data.variants.length) return { it, error: (D && D.error) || tr("This piece is no longer in the catalogue."), again: !!D.again };
  const { model: m, variants, photos } = D.data;
  const v = colourShown(variants, it.v);
  const A = attrsFor(variants, v, m);
  const code = (v.colour_code || "").toUpperCase();
  const pieces = v.pieces || [];
  const state = availOf(v);
  // a design to order is priced by its order price, or not at all
  const amounts = state === "order" ? [v.order_price_uzs].filter(Boolean)
    : (it.v ? pieces : variants.flatMap((x) => (x.in_stock ? x.pieces || [] : []))).map((p) => p.price_uzs).filter(Boolean);
  if (!amounts.length && state !== "order" && v.price_uzs) amounts.push(v.price_uzs);
  const lo = amounts.length ? Math.min(...amounts) : null, hi = amounts.length ? Math.max(...amounts) : null;
  const gold = COLOUR_OF_CODE[code];
  const stones = m.category === "jewellery" ? ((m.stone_keys || []).length ? m.stone_keys.map((k) => nm(STONE_NAMES, k)).join(", ") : tr("No stones")) : null;
  const carat = A.total_stone_carat && (m.stone_keys || []).length ? withUnit("total_stone_carat", A.total_stone_carat.value) : null;
  const sizes = [...new Set(pieces.map((p) => p.size).filter(Boolean))];
  // a design to order: its sizes to order (the upload's free text) stand where the sizes of pieces would be
  const orderSizes = state === "order" && m.category !== "watch" && v.order_sizes ? String(v.order_sizes) : null;
  const shown = (photos || []).filter((p) => p.variant_id === v.variant_id || !p.variant_id);
  const photo = shown[0] || (photos || [])[0] || null;
  return {
    it, m, v,
    brand: m.brand,
    title: (A.model_name && A.model_name.value) || modelTitle(m),
    kind: [m.collection, typeName(m.retail_category)].filter(Boolean).join(" · "),
    ref: it.v ? v.variant_id : m.article,
    material: gold && it.v ? nm(METAL_NAMES, gold + "_gold") : cardMaterial(m),
    stones: [stones, carat].filter(Boolean).join(", ") || null,
    size: m.category === "watch" ? (A.case_diameter_mm ? tr("{n} mm", { n: A.case_diameter_mm.value }) : null) : orderSizes || (sizes.length ? sizes.join(", ") : null),
    sizeLabel: m.category === "watch" ? tr("Case diameter") : orderSizes ? tr("Sizes to order") : tr(sizes.length > 1 ? "Sizes" : "Size"),
    lo, hi,
    state,
    photo: photo ? photoUrl(photo.path_thumb || photo.path_full) : null,
    photoBig: photo ? photoUrl(photo.path_full || photo.path_thumb) : null,
    href: "#/model/" + encodeURIComponent(m.model_id) + (it.v ? "?v=" + encodeURIComponent(it.v) : ""),
  };
}
// A discount per piece, typed on the selection. In memory only: gone at a lock, never on the device, never in a link.
S.cartDisc = {};
// A list that came by link keeps its discounts apart from one's own: the same piece may be in both.
const discKey = (it) => (it.link ? "link|" : "") + it.m + "~" + (it.v || "");
// A piece taken out, by whichever button, leaves no discount behind to come back with it.
function dropDiscounts(m, v) {
  for (const k of Object.keys(S.cartDisc)) {
    if (k.startsWith("link|")) continue;
    if (v === undefined ? k.startsWith(m + "~") : k === m + "~" + (v || "")) delete S.cartDisc[k];
  }
}
const parseDisc = (v) => { const n = Number(String(v == null ? "" : v).replace("%", "").replace(",", ".").trim()); return Number.isFinite(n) && n > 0 && n < 100 ? Math.round(n * 10) / 10 : 0; };
const discOf = (L) => (L && L.it && L.lo != null ? S.cartDisc[discKey(L.it)] || 0 : 0);
const netOf = (L) => (L.lo == null ? null : L.lo - Math.round(L.lo * discOf(L) / 100));
const pctText = (d) => String(d).replace(".", LANG === "ru" ? "," : ".") + "%";
// the price of an item to order is a recommended price (owner, 3 Dec 2026): on screen, on the sheet and in the message
const recOf = (L, t) => (L.state === "order" ? tr("{p} (recommended price)", { p: t }) : t);
const selNetPrice = (L) => (L.lo == null ? tr("Price on request") : recOf(L, L.lo === L.hi ? fmtAmt(netOf(L)) : tr("from {p}", { p: fmtAmt(netOf(L)) })));
const selPrice = (L, show) => (!show ? null : L.lo == null ? tr("Price on request") : recOf(L, L.lo === L.hi ? fmtAmt(L.lo) : tr("from {p}", { p: fmtAmt(L.lo) })));
function selTotal(lines) {
  const priced = lines.filter((L) => L.lo != null);
  const sum = priced.reduce((a, L) => a + L.lo, 0), net = priced.reduce((a, L) => a + netOf(L), 0);
  return { sum, net, off: sum - net, from: priced.some((L) => L.lo !== L.hi) || priced.length < lines.filter((L) => !L.error && !L.loading).length, n: priced.length };
}
// The mark beside the reference on the sheet and in the message. Both go to the client, whoever makes them: a held piece
// is "On request" there too, never the reason.
const sheetMark = (L) => (L.state === "order" ? tr("To order") : ["in", "transit", "out"].includes(L.state) ? null : tr("On request"));
const today = () => new Date().toLocaleDateString(LOC(), { day: "numeric", month: "long", year: "numeric" });

/* ---------------------------------------------------------------- the page */
function renderSelection() {
  const r = parseHash();
  const fromLink = linkItems(r.params);
  const shared = fromLink.length > 0;
  const items = shared ? fromLink : S.cart;
  const head = [crumbs([{ text: tr("Home"), href: "#/" }, { text: tr("Selection") }]),
    el("h1", { class: "page", text: shared ? tr("A colleague's selection") : tr("Your selection") })];
  if (!items.length) {
    return [...head, el("div", { class: "empty sel-empty" }, [el("div", { class: "serif", text: tr("The selection is empty.") }),
      el("div", { text: tr("Tick pieces on the cards or on a model page, and they gather here: to show side by side, to share as a PDF, or to send as a message.") }),
      el("p", {}, [el("a", { class: "btn primary", href: listHash({ availability: "boutique" }), text: tr("Browse the catalogue") })])])];
  }
  loadSelection(items);
  const lines = items.map(selLine);
  const ready = lines.every((L) => !L.loading);
  const showPrices = !S.hide;
  const tot = selTotal(lines);
  const row = (L) => {
    if (L.loading) return el("div", { class: "sel-row" }, [el("div", { class: "skel" })]);
    const remove = shared ? null : el("button", { class: "btn sm sel-remove", type: "button", "aria-label": tr("Remove") + (L.title ? ": " + L.title : ""),
      onclick: () => cartRemoveAt(cartIndex(L.it.m, L.it.v)) }, [tr("Remove")]);
    if (L.error) return el("div", { class: "sel-row gone" }, [el("div", { class: "sel-ph" }, [el("img", { src: mono(), alt: "" })]),
      el("div", { class: "sel-main" }, [el("div", { class: "ref", text: tr("Ref.") + " " + (L.it.v || L.it.m) }), el("div", { class: "sel-note", text: L.error })]),
      el("div", { class: "sel-side" }, [L.again ? el("button", { class: "btn sm sel-again", type: "button", onclick: selRetry }, [tr("Try again")]) : null, remove])]);
    const spec = (label, value) => (value ? el("div", { class: "sel-spec" }, [el("dt", { text: label }), el("dd", { text: value })]) : null);
    return el("div", { class: "sel-row" + (L.state === "out" ? " out" : "") }, [
      el("a", { class: "sel-ph" + (L.photo ? " photo" : ""), href: L.href, "aria-label": L.title }, [el("img", { src: L.photo || mono(), alt: L.photo ? L.title : "", loading: "lazy" })]),
      el("div", { class: "sel-main" }, [
        el("div", { class: "brandname", text: L.brand }),
        el("a", { class: "nm", href: L.href, text: L.title }),
        el("div", { class: "mat", text: L.kind }),
        el("div", { class: "ref", text: tr("Ref.") + " " + L.ref }),
        el("dl", { class: "sel-specs" }, [spec(tr("Material"), L.material), spec(tr("Stones"), L.stones), spec(L.sizeLabel, L.size)]),
      ]),
      el("div", { class: "sel-side" }, [
        el("div", { class: "sel-price", "data-k": discKey(L.it) }, selPriceKids(L, showPrices)),
        showPrices && !S.client && L.lo != null ? el("label", { class: "sel-disc" }, [el("span", { text: tr("Discount, %") }),
          el("input", { type: "text", inputmode: "decimal", maxlength: "5", autocomplete: "off", placeholder: "0", "aria-label": tr("Discount on {t}, %", { t: L.title }),
            value: discOf(L) ? String(discOf(L)) : "",
            oninput: (e) => { const d = parseDisc(e.target.value); if (d) S.cartDisc[discKey(L.it)] = d; else delete S.cartDisc[discKey(L.it)]; selFigures(lines, showPrices); } })]) : null,
        el("span", { class: "stock " + L.state, text: tr(STOCK_WORD[L.state]) }),
        remove,
      ]),
    ]);
  };
  // The discount boxes are the rep's: not for a client's eyes, and not while the eye hides the prices.
  const canDisc = showPrices && !S.client && tot.n > 0;
  const allBox = canDisc && tot.n > 1 ? el("label", { class: "sel-disc all" }, [el("span", { text: tr("On all pieces, %") }),
    el("input", { type: "text", id: "sel-disc-all", inputmode: "decimal", maxlength: "5", autocomplete: "off", placeholder: "0",
      oninput: (e) => {
        const d = parseDisc(e.target.value);
        for (const L of lines) if (!L.loading && !L.error && L.lo != null) { if (d) S.cartDisc[discKey(L.it)] = d; else delete S.cartDisc[discKey(L.it)]; }
        document.querySelectorAll("#sel-list .sel-disc input").forEach((inp) => { inp.value = d ? String(d) : ""; });
        selFigures(lines, showPrices);
      } })]) : null;
  const total = el("div", { class: "sel-total" }, [
    el("span", { class: "count-line", style: "margin:0", text: tr("{n} pieces", { n: items.length }) }),
    allBox,
    el("span", { class: "spacer" }),
    el("div", { class: "sel-sums", id: "sel-sums" }, selSums(lines, showPrices)),
  ]);
  const act = (label, icon, onclick, cls) => el("button", { class: "btn " + (cls || ""), type: "button", disabled: ready ? null : "disabled", onclick }, [icon ? svg(icon) : null, label]);
  const actions = el("div", { class: "sel-actions" }, [
    act(tr("PDF for the client"), ["M7 8V4h10v4", "M7 17H5v-7h14v7h-2", "M8 14h8v6H8z"], () => openSheetOptions(lines), "primary"),
    act(tr("Copy as a message"), ["M4 5h16v11H9l-5 4z"], () => copyText(selMessage(lines, showPrices), tr("Copied. Paste it into Telegram or WhatsApp."))),
    act(tr("Copy the link"), ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
      () => copyText(location.href.split("#")[0] + selectionHash(items), tr("Link copied. It opens for anyone with a catalogue passcode."))),
    S.client ? null : el("button", { class: "btn", type: "button", onclick: () => setClient(true) }, [svg(["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"]), tr("Show to a client")]),
    el("span", { class: "spacer" }),
    shared ? el("button", { class: "btn", type: "button", onclick: () => {
        // it becomes one's own list, at list prices: discounts typed on either list do not carry over
        // (and a piece taken out of the old list a moment ago has no place in this one: its Undo ends)
        kitUndoClear();
        S.cart = items.map((x) => ({ m: x.m, v: x.v })); S.cartDisc = {}; cartSave(); go("#/selection");
      } }, [tr("Keep as my selection")])
      : el("button", { class: "linkbtn", type: "button", onclick: cartClear }, [tr("Clear the selection")]),
  ]);
  const note = shared ? el("p", { class: "page-sub" }, [tr("This list came by link. Yours is untouched."), " ", el("a", { href: "#/selection", text: tr("Back to my selection") })]) : null;
  return [...head, note, actions, el("div", { class: "sel-list", id: "sel-list" }, lines.map(row)), total];
}

// A line's price: as it is, or the list price struck through, the percentage and what is left.
function selPriceKids(L, showPrices) {
  if (!showPrices) return [el("div", { class: "price", text: "•••" })];
  const d = discOf(L);
  if (!d) return [el("div", { class: "price", text: selPrice(L, true) })];
  return [el("div", { class: "was" }, [el("s", { text: selPrice(L, true) }), el("span", { class: "pct", text: "−" + pctText(d) })]), el("div", { class: "price", text: selNetPrice(L) })];
}
function selSums(lines, showPrices) {
  const tot = selTotal(lines);
  if (!tot.n) return [];
  const line = (cls, label, value, id) => el("div", { class: "sum-line " + cls }, [el("span", { class: "lbl", text: label }), el("span", { class: "sum", id: id || null, text: showPrices ? value : "•••" })]);
  if (!tot.off || !showPrices) return [line("net", tr(tot.from ? "Total, from" : "Total"), fmtAmt(tot.sum), "sel-sum")];
  return [line("gross", tr(tot.from ? "Total, from" : "Total"), fmtAmt(tot.sum), "sel-gross"), line("off", tr("Discount"), "− " + fmtAmt(tot.off), "sel-off"),
    line("net", tr(tot.from ? "With the discount, from" : "With the discount"), fmtAmt(tot.net), "sel-sum")];
}
// A discount is typed into a box that must keep the cursor, so the figures are redrawn in place, not the page.
function selFigures(lines, showPrices) {
  for (const L of lines) {
    if (L.loading || L.error) continue;
    const host = [...document.querySelectorAll("#sel-list .sel-price")].find((n) => n.getAttribute("data-k") === discKey(L.it));
    if (host) host.replaceChildren(...selPriceKids(L, showPrices));
  }
  const sums = $("#sel-sums"); if (sums) sums.replaceChildren(...selSums(lines, showPrices));
}

/* ----------------------------------------------------------- the message */
function selMessage(lines, showPrices) {
  const good = lines.filter((L) => !L.error && !L.loading);
  const out = ["Delardi · " + tr("A selection for you") + " · " + today(), ""];
  good.forEach((L, i) => {
    out.push((i + 1) + ". " + L.brand + " · " + L.title);
    out.push("   " + [L.kind, L.material, L.stones, L.size ? L.sizeLabel + " " + L.size : null].filter(Boolean).join(" · "));
    out.push("   " + tr("Ref.") + " " + L.ref + (sheetMark(L) ? " · " + sheetMark(L) : "") + (showPrices ? " · " + selPrice(L, true) + (discOf(L) ? " − " + pctText(discOf(L)) + " = " + selNetPrice(L) : "") : ""));
  });
  const tot = selTotal(good);
  if (showPrices && tot.n && (tot.n > 1 || tot.off)) out.push("", tr(tot.from ? "Total, from" : "Total") + ": " + fmtAmt(tot.sum));
  if (showPrices && tot.off) out.push(tr("Discount") + ": − " + fmtAmt(tot.off), tr(tot.from ? "With the discount, from" : "With the discount") + ": " + fmtAmt(tot.net));
  if (showPrices && tot.n) out.push("", tr(tot.off ? "Prices and the discount are indicative only and are confirmed at the boutique." : "Prices are indicative only and are confirmed at the boutique."));
  if (good.some((L) => L.state === "order")) { if (!(showPrices && tot.n)) out.push(""); out.push(tr("Items marked To order are made to order and are not in the boutique.")); }
  out.push("", BOUTIQUE.name + " · " + BOUTIQUE.address[LANG === "ru" ? 1 : 0], BOUTIQUE.web + " · Telegram " + BOUTIQUE.telegram);
  if (S.session && S.session.name) out.push(S.session.name);
  return out.join("\n");
}
async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); return; } catch (e) { /* older Safari, or no permission: the old way */ }
  const ta = el("textarea", { class: "sr-only", readonly: "readonly" }); ta.value = text; document.body.appendChild(ta);
  ta.select();
  let okay = false; try { okay = document.execCommand("copy"); } catch (e) { okay = false; }
  ta.remove();
  toast(okay ? done : tr("Could not copy. Select the text and copy it by hand."));
}

/* -------------------------------------------------------------- the sheet */
// A small panel first: who it is for and whether prices show. Nothing typed here is kept.
// The sheet leaves as a PDF file (pdf.js). The file is made as soon as the panel opens and again when an option
// changes, because the share sheet only opens from a call made straight from the tap: at the tap the file must exist.
function openSheetOptions(lines) {
  kitUndoClear();   // the sheet is made of the list as it is now: an Undo still on offer would change the list behind it
  S.selSheet = { who: "", prices: !S.hide, lines, busy: false, file: null, pdfText: null, pdfPages: 0, pdfPhotos: 0, failed: false, job: null, timer: null, pics: new Map(), urls: [] };
  // known before the first file is ready, for the line that says where the PDF goes; asked again of the real file
  try { S.selSheet.share = sheetCanShare(new File([""], "Delardi_Selection.pdf", { type: "application/pdf" })); } catch (e) { S.selSheet.share = false; }
  layerOpened();
  renderSheetOptions();
  sheetPrepare(S.selSheet);
}
// The sheet is emptied when the panel closes, not on "afterprint": an iPad reports the print as over before it has drawn the preview.
function closeSheetOptions() { sheetDrop(S.selSheet); S.selSheet = null; $("#layer").innerHTML = ""; $("#print").innerHTML = ""; layerClosed(); }
function sheetCanShare(file) {
  try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { return false; }
}
// Delardi_Selection_<who>_<dd.mm.yyyy>.pdf. Of the name only letters (Cyrillic too), digits, "-" and "_" stay, a space
// becomes "_", 40 characters at most: a name that every phone and messenger takes. No name typed, no name in it.
function sheetFileName(who) {
  const d = new Date(), two = (n) => String(n).padStart(2, "0");
  const safe = [...String(who || "").trim().replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_-]/gu, "")].slice(0, 40).join("");
  return "Delardi_Selection_" + (safe ? safe + "_" : "") + two(d.getDate()) + "." + two(d.getMonth() + 1) + "." + d.getFullYear() + ".pdf";
}
// The file on hand no longer says what the panel says: it is let go and the button waits. A making still under way is
// stopped, and its answer is not taken even if it comes (o.job tells whose turn it is).
function sheetStale(o) {
  if (o.job) o.job.abort();
  o.job = null; o.file = null; o.pdfText = null; o.failed = false;
  clearTimeout(o.timer);
  sheetButton(o);
}
function sheetPrepare(o) {
  sheetStale(o);
  const job = o.job = new AbortController();
  const who = o.who.trim();
  pdfSheet(o.lines, { who, prices: o.prices }, { signal: job.signal, pics: o.pics }).then((made) => {
    if (S.selSheet !== o || o.job !== job) return;
    o.file = new File([made.blob], sheetFileName(who), { type: "application/pdf" });
    o.pdfText = made.text; o.pdfPages = made.pages; o.pdfPhotos = made.photos;
    o.share = sheetCanShare(o.file);
    sheetButton(o);
  }).catch(() => {
    if (S.selSheet !== o || o.job !== job) return;
    o.failed = true; sheetButton(o);
    toast(tr("Could not prepare the PDF."));
  });
}
// The main button and the line under the options, as things stand: waiting, ready to share or to save, or to try again.
function sheetButton(o) {
  const btn = $("#sheet-go"), hint = $("#sheet-hint");
  if (!btn || S.selSheet !== o) return;
  btn.disabled = !o.file && !o.failed;
  btn.setAttribute("aria-busy", !o.file && !o.failed ? "true" : "false");
  btn.textContent = o.failed ? tr("Try again") : !o.file ? tr("Preparing…") : tr(o.share ? "Share PDF" : "Save PDF");
  if (hint) hint.textContent = tr(o.share ? "The PDF can be sent straight to Telegram or saved to Files." : "The PDF is saved to your downloads.");
}
// Into the downloads, through a link to the file held in memory. The address is given back when the panel closes
// (or a minute on): at once would be too soon for a browser still reading the file.
function sheetSave(o) {
  const url = URL.createObjectURL(o.file);
  o.urls.push(url);
  const a = el("a", { href: url, download: o.file.name, class: "sr-only" });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => { URL.revokeObjectURL(url); o.urls = o.urls.filter((u) => u !== url); }, 60000);
}
// The tap on the main button. Nothing is awaited before navigator.share: Safari opens the share sheet only then.
function sheetHand(o) {
  if (o.failed) { sheetPrepare(o); return; }
  if (!o.file) return;
  if (!o.share) { sheetSave(o); return; }
  // one share sheet at a time: a second tap before it shows would be refused by the browser and read as a failure
  if (o.sharing) return;
  const file = o.file;
  let asked;
  o.sharing = true;
  try { asked = navigator.share({ files: [file], title: "Delardi · " + tr("A selection for you") }); } catch (e) { asked = Promise.reject(e); }
  Promise.resolve(asked).then(() => { o.sharing = false; }, (e) => {
    o.sharing = false;
    // the person closed the share sheet, or one is already open: nothing went wrong
    if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;
    if (S.selSheet !== o || o.file !== file) return;
    sheetSave(o);
    toast(tr("Sharing did not work here. The PDF is saved to your downloads."));
  });
}
// The panel is going: whatever is being made stops, and what was held for it is given back.
function sheetDrop(o) {
  if (!o) return;
  if (o.job) o.job.abort();
  o.job = null; o.file = null;
  clearTimeout(o.timer);
  for (const u of o.urls) URL.revokeObjectURL(u);
  o.urls = [];
  for (const pic of o.pics.values()) if (pic && pic.close) pic.close();
  o.pics.clear();
}
function renderSheetOptions() {
  const o = S.selSheet; const layer = $("#layer");
  layer.innerHTML = "";
  if (!o) return;
  // a change makes the file on hand out of date at once; the new one is made when the typing pauses
  const who = el("input", { type: "text", id: "sheet-who", maxlength: "80", autocomplete: "off", value: o.who, placeholder: tr("Client's name (optional, not kept)"), oninput: (e) => {
    const was = o.who.trim(); o.who = e.target.value;
    if (o.who.trim() === was) return;
    sheetStale(o); o.timer = setTimeout(() => sheetPrepare(o), 400);
  } });
  // Printing stays for a desk computer (a mouse): there the print window works, and it is what the sheet always did.
  const desk = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  const panel = el("div", { class: "sheet sel-sheet", role: "dialog", "aria-modal": "true", "aria-label": tr("The sheet") }, [
    el("header", {}, [el("h2", { text: tr("The sheet") }), el("button", { class: "btn", type: "button", onclick: closeSheetOptions, text: tr("Close") })]),
    el("div", { class: "scroll" }, [
      el("div", { class: "grp" }, [el("label", { class: "lbl", for: "sheet-who", text: tr("Prepared for") }), who,
        el("p", { class: "sel-hint", id: "sheet-who-hint", text: tr("Left empty, the sheet says “{d}”.", { d: tr("Delardi client") }) })]),
      el("div", { class: "grp" }, [el("label", { class: "check" }, [el("input", { type: "checkbox", id: "sheet-prices", checked: o.prices ? "checked" : null, onchange: (e) => { o.prices = e.target.checked; sheetPrepare(o); } }), tr("Show prices")])]),
      el("p", { class: "sel-hint", id: "sheet-hint", "aria-live": "polite" }),
    ]),
    el("footer", {}, [
      el("button", { class: "btn", type: "button", onclick: closeSheetOptions, text: tr("Cancel") }),
      desk ? el("button", { class: "btn", id: "sheet-print", type: "button", onclick: async (e) => {
        // The print window takes the page as it is at that instant, and a picture just put on the sheet has not arrived yet:
        // the sheet is built, its pictures are waited for, and only then does it go to print.
        const btn = e.currentTarget; if (btn.disabled) return;
        // what the sheet says is fixed here: the name and the prices switch are held until it has gone to print
        const held = [...document.querySelectorAll(".sel-sheet input")];
        held.forEach((i) => { i.disabled = true; });
        btn.disabled = true; btn.textContent = tr("Preparing…");
        buildPrintSheet(o.lines, { who: o.who.trim(), prices: o.prices });
        await sheetPictures();
        held.forEach((i) => { i.disabled = false; });
        btn.disabled = false; btn.textContent = tr("Print");
        if (S.selSheet === o) window.print();
      }, text: tr("Print") }) : null,
      el("button", { class: "btn primary", id: "sheet-go", type: "button", disabled: "disabled", onclick: () => sheetHand(o), text: tr("Preparing…") }),
    ]),
  ]);
  layer.append(el("div", { class: "sheet-scrim", onclick: closeSheetOptions }), panel);
  sheetButton(o);
  setTimeout(() => who.focus(), 60);
}
// Every picture on the sheet loaded and decoded, or given up on: a photo that will not come within a few seconds
// (or at all) must not hold the sheet back, and gives way to the monogram.
function sheetPictures(limit = 6000) {
  const decoded = (img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve());
  const loaded = (img) => (img.complete ? decoded(img) : new Promise((done) => {
    img.addEventListener("load", () => decoded(img).then(done), { once: true });
    img.addEventListener("error", done, { once: true });
  }));
  // a photo that did not come gives way to the monogram, and the monogram is waited for in its turn
  const one = async (img) => {
    await loaded(img);
    if (!img.naturalWidth && !img.classList.contains("mono")) { img.className = "mono"; img.src = MONO_NAVY; await loaded(img); }
    // a brand logo is sized by its shape, so a long one-line name does not tower over a stacked mark
    if (img.naturalWidth && img.parentNode && img.parentNode.classList.contains("ps-logos")) {
      const box = logoBox(img.naturalWidth / img.naturalHeight);
      img.style.height = box.h + "pt"; img.style.width = box.w + "pt";
    }
  };
  const all = Promise.all([...document.querySelectorAll("#print img")].map(one));
  return Promise.race([all, new Promise((done) => setTimeout(done, limit))]);
}
// The sheet itself sits in #print: hidden on screen, the only thing on paper.
// The printed size of a brand logo, in points, from its width-to-height ratio: every logo covers about the same area
// (768 pt², a 48 × 16 pt mark), its height kept between 9 and 20 pt. At one fixed height a long one-line name
// came out three to nine times wider than a stacked mark.
function logoBox(ratio) {
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 3;
  const h = Math.min(20, Math.max(9, Math.sqrt(768 / r)));
  return { h: Math.round(h * 10) / 10, w: Math.round(h * r * 10) / 10 };
}
function buildPrintSheet(lines, opts) {
  const host = $("#print");
  host.innerHTML = "";
  const good = lines.filter((L) => !L.error && !L.loading);
  const brands = [...new Set(good.map((L) => L.brand))];
  const logos = brands.map((b) => (brandLogo(b) ? el("img", { src: brandLogo(b), alt: b, loading: "eager", decoding: "sync" }) : el("span", { text: b })));
  const tot = selTotal(good);
  const disc = opts.prices && tot.off > 0;
  const off = tot.off;
  // a part the sheet leaves out (no prices, no discount) is null: append() would print it as the word "null"
  host.append(...[
    el("header", { class: "ps-head" }, [
      el("img", { class: "ps-mark", src: WORDMARK_NAVY, alt: "Delardi", loading: "eager", decoding: "sync" }),
      el("div", { class: "ps-where" }, [el("div", { text: BOUTIQUE.name }), el("div", { text: BOUTIQUE.address[LANG === "ru" ? 1 : 0] }), el("div", { text: BOUTIQUE.web + " · Telegram " + BOUTIQUE.telegram })]),
    ]),
    el("div", { class: "ps-title" }, [
      el("h1", { text: tr("A selection for you") }),
      // with no name typed the line still reads, with a default
      el("div", { class: "ps-meta" }, [el("span", { class: "ps-who", text: tr("Prepared for") + ": " + (opts.who || tr("Delardi client")) }), el("span", { text: today() })]),
    ]),
    el("div", { class: "ps-items" }, good.map((L, i) => el("div", { class: "ps-item" }, [
      el("div", { class: "ps-ph" }, [L.photoBig || L.photo ? el("img", { src: L.photoBig || L.photo, alt: "", loading: "eager", decoding: "sync" }) : el("img", { class: "mono", src: MONO_NAVY, alt: "" })]),
      el("div", { class: "ps-main" }, [
        el("div", { class: "ps-brand", text: L.brand }),
        el("div", { class: "ps-name", text: L.title }),
        el("div", { class: "ps-kind", text: L.kind }),
        el("div", { class: "ps-specs", text: [L.material, L.stones, L.size ? L.sizeLabel + " " + L.size : null].filter(Boolean).join(" · ") }),
        el("div", { class: "ps-ref" }, [tr("Ref.") + " " + L.ref, sheetMark(L) ? el("span", { class: "ps-order", text: sheetMark(L) }) : null]),
      ]),
      el("div", { class: "ps-side" }, [el("div", { class: "ps-no", text: String(i + 1) }), opts.prices ? el("div", { class: "ps-prices" }, [
        discOf(L) ? el("div", { class: "ps-was" }, [el("s", { text: selPrice(L, true) }), el("span", { text: " −" + pctText(discOf(L)) })]) : null,
        el("div", { class: "ps-price", text: discOf(L) ? selNetPrice(L) : selPrice(L, true) })]) : null]),
    ]))),
    // with a discount the total always shows, then the discount and what is left, even for a single piece
    opts.prices && tot.n && (tot.n > 1 || disc) ? el("div", { class: "ps-total" + (disc ? " before" : "") }, [el("span", { text: tr(tot.from ? "Total, from" : "Total") }), el("b", { text: fmtAmt(tot.sum) })]) : null,
    opts.prices && tot.n && disc ? el("div", { class: "ps-total ps-disc" }, [el("span", { text: tr("Discount") }), el("span", { class: "ps-off", text: "− " + fmtAmt(off) })]) : null,
    opts.prices && tot.n && disc ? el("div", { class: "ps-total ps-net" }, [el("span", { text: tr(tot.from ? "With the discount, from" : "With the discount") }), el("b", { text: fmtAmt(tot.net) })]) : null,
    el("footer", { class: "ps-foot" }, [
      logos.length ? el("div", { class: "ps-logos" }, logos) : null,
      el("div", { class: "ps-small" }, [
        S.session && S.session.name ? el("span", { class: "ps-by", text: tr("Prepared by {who}", { who: S.session.name }) }) : null,
        opts.prices ? el("span", { class: "ps-indicative", text: tr(disc ? "Prices and the discount are indicative only and are confirmed at the boutique." : "Prices are indicative only and are confirmed at the boutique.") }) : null,
        opts.prices ? el("span", { text: tr("Prices in UZS, VAT included, as on {date}. Pieces are single items and may be sold in the meantime.", { date: today() }) }) : null,
        good.some((L) => L.state === "order") ? el("span", { class: "ps-order-note", text: tr("Items marked To order are made to order and are not in the boutique.") }) : null,
      ]),
    ]),
  ].filter(Boolean));
}
S.cart = cartLoad();
