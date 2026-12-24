/* ===========================================================================
   The selection (24 Nov 2026)
   A short list of pieces put together for one client: tick them on the cards
   or on a model page, then open the selection to show them side by side, hand
   them over as a sheet (a PDF file to share or save, made in pdf.js; printing
   on a desk computer), copy them as a message, or pass the list to a colleague
   as a link.

   What it shows is what a client may see: the piece, its material, stones,
   size and price. No stock counts, no serial numbers, no TBC marks. In client
   view the page itself also leaves out the brand, the reference and "Sold out"
   (guideline v4, section 3); the sheet and the message keep the brand and the
   reference, whoever makes them.

   On the device it keeps model and colour references only, like "opened
   recently": never a name, a price or anything about the client. The "prepared
   for" line on the sheet is typed at the moment of printing and kept nowhere.
   ========================================================================= */
Object.assign(RU, {
  "Could not load this piece.": "Не удалось загрузить это изделие.",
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
  "PDF with photos and prices": "PDF с фото и ценами",
  "Copy the link": "Скопировать ссылку",
  "Copied. Paste it into Telegram or WhatsApp.": "Скопировано. Вставьте в Telegram или WhatsApp.",
  "Link copied. It opens for anyone with a catalogue passcode.": "Ссылка скопирована. Она откроется у всех, у кого есть код доступа к каталогу.",
  "Could not copy. Select the text and copy it by hand.": "Не удалось скопировать. Выделите текст и скопируйте вручную.",
  "A colleague's selection": "Подборка коллеги",
  "This list came by link. Yours is untouched.": "Этот список открыт по ссылке. Ваша подборка не изменилась.",
  "Keep as my selection": "Сделать моей подборкой",
  "Back to my selection": "К моей подборке",
  "Prepared for": "Для кого",
  "Delardi client": "Клиент Delardi",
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
  "A selection for you": "Подборка для вас",
  "Prepared by {who}": "Подготовил(а): {who}",
  "Prices in so'm, VAT included, as on {date}. Pieces are single items and may be sold in the meantime.":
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
// A design's card stands for all its versions: marked when any of them is in the selection, and a press takes them out.
function cartCardButton(m) {
  const ids = m.fold ? m.fold.versions.map((v) => v.model_id) : [m.model_id], on = ids.some(cartHasModel);
  return el("button", {
    class: "pick" + (on ? " on" : ""), type: "button", "aria-pressed": on ? "true" : "false",
    title: tr(on ? "Remove from selection" : "Add to selection"), "aria-label": tr(on ? "Remove from selection" : "Add to selection") + ": " + cardName(m),
    onclick: () => {
      if (on) { S.cart = S.cart.filter((x) => !ids.includes(x.m)); ids.forEach((id) => dropDiscounts(id)); cartSave(); toast(tr("Removed from the selection.")); }
      else cartToggle(m.model_id, null);
      const y = window.scrollY; render(); window.scrollTo(0, y);
    },
  }, [svg("M6 3.5h12v17l-6-4.5-6 4.5z")]);   // a bookmark, filled when picked (css/grid.css .pick)
}
// On a model page: the colour on screen.
function cartPageButton(m, v) {
  const on = cartIndex(m.model_id, v.variant_id) >= 0;
  return el("button", { class: "btn pick-page" + (on ? " on" : ""), type: "button", "aria-pressed": on ? "true" : "false",
    onclick: () => { cartToggle(m.model_id, v.variant_id); render(); } },
    [svg(on ? ["M5 12.5l4.5 4.5L19 7.5"] : BAG), tr(on ? "In the selection" : "Add to selection")]);
}
// In the menu (app.js renderHeader): the way to the selection, with how many pieces are in it.
function selectionMenuLink() {
  const n = S.cart.length;
  return el("a", { class: "kit-hbtn sel-btn", href: "#/selection", title: tr("Selection"), "aria-label": tr("Selection") + (n ? ": " + trN("{n} pieces", n) : "") },
    [svg(BAG), el("span", { text: tr("Selection") }), n ? el("span", { class: "sel-badge", text: String(n) }) : null]);
}
function selectionEntry() {
  const n = S.cart.length;
  return el("a", { href: "#/selection", class: "entry-sel" }, [el("div", { class: "k", text: tr("Selection") }),
    el("div", { class: "n", text: n ? trN("{n} pieces", n) : tr("Nothing chosen yet") }),
    el("div", { class: "c", text: S.client ? tr("PDF with photos and prices") : tr("PDF for the client") + " · " + tr("Copy as a message") })]);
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
    variants,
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
// The same line as the page shows it. In client view a name loses the brand and the reference, and a text that carries them
// is left out (model.js forClient, nameShown). The sheet and the message are made from selLine itself, not from this.
function selShown(L) {
  if (!S.client) return L;
  const may = (t) => forClient(t, L.m, L.variants);
  return { ...L, state: stateShown(L.v), title: nameShown(L.title, L.m, L.variants), kind: [may(L.m.collection), typeName(L.m.retail_category)].filter(Boolean).join(" · "), material: may(L.material), stones: may(L.stones), size: may(L.size) };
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
    el("h1", { class: "page", text: shared && !S.client ? tr("A colleague's selection") : tr("Your selection") })];
  if (!items.length) {
    return [...head, el("div", { class: "empty sel-empty" }, [el("div", { class: "serif", text: tr("The selection is empty.") }),
      S.client ? null : el("div", { text: tr("Tick pieces on the cards or on a model page, and they gather here: to show side by side, to share as a PDF, or to send as a message.") }),
      el("p", {}, [el("a", { class: "btn primary", href: listHash({ availability: "boutique" }), text: tr("Browse the catalogue") })])])];
  }
  loadSelection(items);
  const lines = items.map(selLine);
  const ready = lines.every((L) => !L.loading);
  const showPrices = !S.hide;
  const tot = selTotal(lines);
  // the way to the design: a link for staff; in client view a button, because the address is the reference
  const opens = (cls, L, kids, label) => (S.client ? el("button", { class: cls, type: "button", "aria-label": label || null, onclick: () => go(L.href) }, kids) : el("a", { class: cls, href: L.href, "aria-label": label || null }, kids));
  const row = (line, i) => {
    const L = line.loading || line.error ? line : selShown(line);
    if (L.loading) return el("div", { class: "sel-row" }, [el("div", { class: "skel" })]);
    const remove = shared ? null : el("button", { class: "btn quiet sel-remove", type: "button", "aria-label": tr("Remove") + (L.title ? ": " + L.title : ""),
      onclick: () => cartRemoveAt(cartIndex(L.it.m, L.it.v)) }, [tr("Remove")]);
    if (L.error) return el("div", { class: "sel-row gone" }, [el("div", { class: "sel-ph" }, []),
      el("div", { class: "sel-main" }, [S.client ? null : el("div", { class: "ref", text: tr("Ref.") + " " + (L.it.v || L.it.m) }), el("div", { class: "sel-note", text: L.error })]),
      el("div", { class: "sel-side" }, [L.again ? el("button", { class: "btn sel-again", type: "button", onclick: selRetry }, [tr("Try again")]) : null, remove])]);
    const spec = (label, value) => (value ? el("div", { class: "sel-spec" }, [el("dt", { text: label }), el("dd", { text: value })]) : null);
    return el("div", { class: "sel-row" + (L.state === "out" ? " out" : "") }, [
      opens("sel-ph" + (L.photo ? " photo" : ""), L, [L.photo ? el("img", { src: L.photo, alt: "", loading: "lazy",
        // a photo that does not come reads as a missing one
        onerror: (e) => { const box = e.target.parentNode; if (box) { box.classList.remove("photo"); box.textContent = tr("Photo coming soon"); } } }) : tr("Photo coming soon")], L.title),
      el("div", { class: "sel-main" }, [
        S.client ? null : el("div", { class: "sel-meta" }, [el("span", { class: "brandname", text: L.brand }), " · ", el("span", { class: "ref", text: tr("Ref.") + " " + L.ref })]),
        opens("nm", L, [L.title]),
        el("div", { class: "mat", text: L.kind }),
        el("dl", { class: "sel-specs" }, [spec(tr("Material"), L.material), spec(tr("Stones"), L.stones), spec(L.sizeLabel, L.size)]),
      ]),
      el("div", { class: "sel-side" }, [
        el("div", { class: "sel-price", "data-i": String(i) }, selPriceKids(L, showPrices)),
        stockWord(L.state),
        el("div", { class: "sel-ctl" }, [showPrices && !S.client && L.lo != null ? el("label", { class: "sel-disc" }, [el("span", { text: tr("Discount, %") }),
          el("input", { type: "text", inputmode: "decimal", maxlength: "5", autocomplete: "off", placeholder: "0", "aria-label": tr("Discount on {t}, %", { t: L.title }),
            value: discOf(L) ? String(discOf(L)) : "",
            oninput: (e) => { const d = parseDisc(e.target.value); if (d) S.cartDisc[discKey(L.it)] = d; else delete S.cartDisc[discKey(L.it)]; selFigures(lines, showPrices); } })]) : null, remove]),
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
  const total = el("section", { class: "frame sel-total" }, [
    el("h2", { class: "h2", text: trN("{n} pieces", items.length) }),
    allBox,
    el("div", { class: "sel-sums", id: "sel-sums" }, selSums(lines, showPrices)),
  ]);
  const act = (label, icon, onclick, cls) => el("button", { class: "btn " + (cls || ""), type: "button", disabled: ready ? null : "disabled", onclick }, [icon ? svg(icon) : null, label]);
  const actions = el("div", { class: "sel-actions" }, [
    act(tr("PDF for the client"), ["M7 8V4h10v4", "M7 17H5v-7h14v7h-2", "M8 14h8v6H8z"], () => openSheetOptions(lines), "primary"),
    act(tr("Copy as a message"), ["M4 5h16v11H9l-5 4z"], () => copyText(selMessage(lines, showPrices), tr("Copied. Paste it into Telegram or WhatsApp."))),
    // the link opens with a passcode, and what follows it is the staff's: none of it is for the client's eyes
    S.client ? null : act(tr("Copy the link"), ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
      () => copyText(location.href.split("#")[0] + selectionHash(items), tr("Link copied. It opens for anyone with a catalogue passcode."))),
    S.client ? null : el("button", { class: "btn", type: "button", onclick: () => setClient(true) }, [svg(ICON.person), tr("Show to a client")]),
    S.client ? null : shared ? el("button", { class: "btn", type: "button", onclick: () => {
        // it becomes one's own list, at list prices: discounts typed on either list do not carry over
        // (and a piece taken out of the old list a moment ago has no place in this one: its Undo ends)
        kitUndoClear();
        S.cart = items.map((x) => ({ m: x.m, v: x.v })); S.cartDisc = {}; cartSave(); go("#/selection");
      } }, [tr("Keep as my selection")])
      : el("button", { class: "linkbtn", type: "button", onclick: cartClear }, [tr("Clear the selection")]),
  ]);
  const note = shared && !S.client ? el("p", { class: "page-sub" }, [tr("This list came by link. Yours is untouched."), " ", el("a", { class: "sel-back", href: "#/selection", text: tr("Back to my selection") })]) : null;
  const body = el("div", { class: "sel-body" });
  body._parts = { actions, total, list: el("div", { class: "frame sel-list", id: "sel-list" }, lines.map(row)) };
  selPlace(body);
  return [...head, note, body];
}
// From 1024 px the list stands beside one frame with the total and the buttons; narrower, the buttons come first, then the
// list, then the total. The parts stand in the page in the order they are seen, so the keyboard goes through them so too.
const SEL_WIDE = window.matchMedia("(min-width: 1024px)");
function selPlace(body) {
  const { actions, list, total } = body._parts;
  // only the buttons change place: a discount being typed keeps its field, its cursor and the focus; so does a button that had it
  const act = document.activeElement, had = actions.contains(act);
  if (SEL_WIDE.matches) { placeKids(body, [list, total]); total.append(actions); } else placeKids(body, [actions, list, total]);
  if (had && document.activeElement !== act) act.focus({ preventScroll: true });
}
SEL_WIDE.addEventListener("change", () => { const b = $(".sel-body"); if (b && b._parts) selPlace(b); });

// A line's price: as it is, or the list price struck through, the percentage and what is left.
function selPriceKids(L, showPrices) {
  if (!showPrices) return [el("div", { class: "price", text: "•••" })];
  const d = discOf(L);
  if (!d) return [el("div", { class: "price", text: oneLine(selPrice(L, true)) })];
  return [el("div", { class: "was" }, [el("s", { text: oneLine(selPrice(L, true)) }), el("span", { class: "pct", text: "−" + pctText(d) })]), el("div", { class: "price", text: oneLine(selNetPrice(L)) })];
}
function selSums(lines, showPrices) {
  const tot = selTotal(lines);
  if (!tot.n) return [];
  const line = (cls, label, value, id) => el("div", { class: "sum-line " + cls }, [el("span", { class: "lbl", text: label }), el("span", { class: "sum", id: id || null, text: showPrices ? oneLine(value) : "•••" })]);
  if (!tot.off || !showPrices) return [line("net", tr(tot.from ? "Total, from" : "Total"), fmtAmt(tot.sum), "sel-sum")];
  return [line("gross", tr(tot.from ? "Total, from" : "Total"), fmtAmt(tot.sum), "sel-gross"), line("off", tr("Discount"), "− " + fmtAmt(tot.off), "sel-off"),
    line("net", tr(tot.from ? "With the discount, from" : "With the discount"), fmtAmt(tot.net), "sel-sum")];
}
// A discount is typed into a box that must keep the cursor, so the figures are redrawn in place, not the page.
function selFigures(lines, showPrices) {
  for (const [i, L] of lines.entries()) {
    if (L.loading || L.error) continue;
    const host = $('#sel-list .sel-price[data-i="' + i + '"]');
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
  toast(okay ? done : tr("Could not copy. Select the text and copy it by hand."), !okay);
}

/* ------------------------------------------------------ the printed sheet */
// Every picture on the sheet loaded and decoded, or given up on: a photo that will not come within a few seconds
// (or at all) must not hold the sheet back, and gives way to the words the page uses for a missing photo.
function sheetPictures(limit = 6000) {
  const decoded = (img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve());
  const loaded = (img) => (img.complete ? decoded(img) : new Promise((done) => {
    img.addEventListener("load", () => decoded(img).then(done), { once: true });
    img.addEventListener("error", done, { once: true });
  }));
  const one = async (img) => {
    await loaded(img);
    if (!img.naturalWidth && img.closest(".ps-ph")) { img.closest(".ps-ph").replaceWith(sheetNoPhoto()); return; }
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
const sheetNoPhoto = () => el("div", { class: "ps-ph none", text: tr("Photo coming soon") });
// The sheet put away. While there is one, <html> says so and it prints alone (css/selection.css): a class, so that an older Safari prints it alone too.
function printClear() { const host = $("#print"); if (host) host.innerHTML = ""; document.documentElement.classList.remove("sheet-on"); }
function buildPrintSheet(lines, opts) {
  const host = $("#print");
  host.innerHTML = "";
  document.documentElement.classList.add("sheet-on");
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
      L.photoBig || L.photo ? el("div", { class: "ps-ph" }, [el("img", { src: L.photoBig || L.photo, alt: "", loading: "eager", decoding: "sync" })]) : sheetNoPhoto(),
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
        opts.prices ? el("span", { text: tr("Prices in so'm, VAT included, as on {date}. Pieces are single items and may be sold in the meantime.", { date: today() }) }) : null,
        good.some((L) => L.state === "order") ? el("span", { class: "ps-order-note", text: tr("Items marked To order are made to order and are not in the boutique.") }) : null,
      ]),
    ]),
  ].filter(Boolean));
}
S.cart = cartLoad();
