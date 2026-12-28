/* ===========================================================================
   The start screen, the ways in (brands, categories and their kinds, collections)
   and the list: its cards, title, count and filter pills. What the list asks the
   service for, and its address, are app.js; the filter panel is filters.js.
   ========================================================================= */
Object.assign(RU, {
  // a design the stock upload created (cat_models.is_new), until the catalogue owner marks its details complete
  "New, details incomplete": "Новая, данные не заполнены",
  "Could not load the new pieces.": "Не удалось загрузить новые изделия.",
  "Could not load the designs opened recently.": "Не удалось загрузить недавно открытые модели.",
  "Catalogue": "Каталог",
  "Nothing in stock here.": "Здесь сейчас ничего нет в наличии.",
  "See every model": "Показать все модели",
  "Find a piece": "Найти изделие",
  "Search by reference, serial, name, collection, stone, metal…": "Поиск по артикулу, серийному номеру, названию, коллекции, камню, металлу…",
  "Search by name, collection, stone, metal…": "Поиск по названию, коллекции, камню, металлу…",
  "Search": "Найти",
  "Search results": "Результаты поиска",
  "Search text": "Текст поиска",
  "{n} brands": "Брендов: {n}",
  "{n} collections": "Коллекций: {n}",
  "{n} categories": "Категорий: {n}",
  "All watches": "Все часы",
  "Opened recently": "Недавно открытые",
  "Clear": "Очистить",
  "New arrivals": "Новые поступления",
  "Everything in stock": "Всё в наличии",
  "{s} in stock · {t} models": "В наличии: {s} · моделей: {t}",
  "{s} in stock": "В наличии: {s}",
  "{n} to order": "{n} под заказ",
  "Search the list": "Поиск в списке",
  "{n} models": "Моделей: {n}",
  "Showing {a} of {n}": "Показано {a} из {n}",
  "Show more": "Показать ещё",
  "The catalogue list is being updated.": "Список каталога обновляется.",
  "Please try again in a few minutes, or tell the administrator.": "Попробуйте через несколько минут или сообщите администратору.",
  "Nothing matches.": "Ничего не найдено.",
  "Try fewer words, or take a filter off.": "Попробуйте меньше слов или снимите фильтр.",
  "Key details TBC": "Ключевые данные уточняются",
  "All brands": "Все бренды",
  "Brand": "Бренд",
  "{n} selected": "Выбрано: {n}",
  "Search: “{q}”": "Поиск: «{q}»",
  "price from {p}": "цена от {p}",
  "price to {p}": "цена до {p}",
});

/* ------------------------------------------------------------------- start */
function searchBox(initial) {
  const input = el("input", { type: "search", id: "q-start", value: initial || "", placeholder: tr(S.client ? "Search by name, collection, stone, metal…" : "Search by reference, serial, name, collection, stone, metal…"), "aria-label": tr("Find a piece"), autocomplete: "off", enterkeyhint: "search" });
  const form = el("form", { class: "bigsearch", role: "search", onsubmit: (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (S.client) S.clientQ.add(q);
    go(listHash({ q }));
  } }, [svg(ICON.search, "ico"), input, el("button", { class: "btn primary go", type: "submit", text: tr("Search") })]);
  return form;
}
function renderStartShell() {
  return el("div", { class: "hero" }, [el("h1", { text: tr("Find a piece") })]);
}
// Everything that can be ordered: the list on To order, for all brands. The brands with the most designs to order are
// named first. No card when nothing can be ordered. The number is the one the list opens on (cat_reference counts designs).
function orderEntry(brands) {
  const some = brands.filter((b) => b.to_order > 0).sort((a, b) => b.to_order - a.to_order);
  if (!some.length) return null;
  return el("a", { href: listHash({ availability: "order" }), class: "entry-order" }, [el("div", { class: "k", text: tr("To order") }),
    el("div", { class: "n", text: trN("{n} models", some.reduce((a, b) => a + b.to_order, 0)) }),
    el("div", { class: "c", text: some.slice(0, 4).map((b) => b.brand).join(" · ") + (some.length > 4 ? " …" : "") })]);
}
// A list of the start page that failed; Try again asks for both, where both did. To a client the reason, which may be the service's own words, is not said.
const startFailed = (title, box) => errorPanel(tr(title), S.client ? null : whyText(box.error), () => { dropFailed(); route(); });
function renderStart() {
  const ref = S.ref || {};
  const brands = ref.brands || [];
  const inStock = brands.reduce((a, b) => a + b.in_stock, 0);
  const collections = ref.collections || [];
  const entry = el("div", { class: "entry" }, [
    el("a", { href: "#/brands" }, [el("div", { class: "k", text: tr("Brands") }), el("div", { class: "n", text: trN("{n} brands", brands.filter(brandShown).length) }), el("div", { class: "c", text: brands.filter(brandShown).slice(0, 4).map((b) => b.brand).join(" · ") + (brands.filter(brandShown).length > 4 ? " …" : "") })]),
    el("a", { href: "#/categories" }, [el("div", { class: "k", text: tr("Category") }), el("div", { class: "n", text: tr("{n} categories", { n: Object.values(catCounts()).filter((c) => c.in_stock > 0).length }) }), el("div", { class: "c", text: CAT_ORDER.filter((c) => (catCounts()[c] || {}).in_stock > 0).map(catName).join(" · ") })]),
    el("a", { href: "#/collections" }, [el("div", { class: "k", text: tr("Collections") }), el("div", { class: "n", text: trN("{n} collections", collections.filter((c) => c.in_stock > 0).length) }), el("div", { class: "c", text: collections.filter((c) => c.in_stock).slice(0, 3).map((c) => c.collection).join(" · ") + " …" })]),
    orderEntry(brands),
    selectionEntry(),
  ]);
  const out = [
    el("div", { class: "hero" }, [el("h1", { text: tr("Find a piece") }),
      S.client ? null : el("p", { text: tr("{s} in stock · {t} models", { s: inStock, t: brands.reduce((a, b) => a + b.models, 0) }) }),
      reportsLink() ? el("p", {}, [reportsLink()]) : null]),
    searchBox(""),
    entry,
  ];
  // New arrivals are the head of the list; with the list off (filter_version 1) there is nothing to head
  if (v2on()) {
    out.push(el("div", { class: "section-h" }, [el("h2", { text: tr("New arrivals") }), el("a", { href: listHash({ availability: "boutique" }), text: tr("See all") })]));
    if (S.arrivals && S.arrivals.error) out.push(startFailed("Could not load the new pieces.", S.arrivals));
    else if (!S.arrivals || !S.arrivals.rows) out.push(el("div", { class: "cards" }, Array.from({ length: 4 }, () => el("div", { class: "skel" }))));
    else out.push(el("div", { class: "cards" }, S.arrivals.rows.map(card)));
  }
  if (S.recent && S.recent.error) out.push(startFailed("Could not load the designs opened recently.", S.recent));
  if (S.recent && S.recent.rows && forView(S.recent.rows).length) {
    out.push(el("div", { class: "section-h" }, [el("h2", { text: tr("Opened recently") }),
      el("button", { class: "linkbtn", type: "button", onclick: () => { store(RECENT_KEY, null); S.recent = null; render(); }, text: tr("Clear") })]));
    out.push(el("div", { class: "cards" }, forView(S.recent.rows).slice(0, 8).map(card)));
  }
  return out;
}

/* ------------------------------------------------------------------- tiles */
// v9 (26 Oct 2026): brand logos, one-colour navy PNGs in catalogue/brands/.
// 3 Dec 2026: Akillis, Franck Muller and Vhernier, made the same way from the brands' own vector logos.
const BRAND_LOGOS = ["Akillis", "Bulgari", "Chimento", "Chronoswiss", "Cyrus", "Dinh Van", "Fabio Collection", "Franck Muller", "Genius", "Gerald Charles",
  "Girard-Perregaux", "Hublot", "Leo Pizzo", "Messika", "Palmiero", "Stephen Webster", "Vhernier"];
const logoSlug = (b) => b.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const brandLogo = (b) => (BRAND_LOGOS.includes(b) ? "brands/" + logoSlug(b) + ".png" : null);
// A way in: the name and how much is behind it (the numbers for staff). A brand's tile shows its logo above the name, or
// the name in the logo's place when there is none; every other tile is the word alone.
function tile(href, name, meta, opts = {}) {
  const word = () => el("div", { class: "name", text: name }), count = S.client ? null : el("div", { class: "meta" }, meta.split(" · ").flatMap((x, i) => [i ? " · " : null, el("span", { text: x })]));
  if (!opts.brand) return el("a", { class: "tile plain" + (opts.cls ? " " + opts.cls : ""), href }, [word(), count]);
  const logo = brandLogo(name);
  return el("a", { class: "tile" + (logo ? " has-logo" : ""), href }, [
    el("div", { class: "art" }, [logo ? el("img", { class: "logo", src: logo, alt: "", loading: "lazy" }) : word()]),
    logo || count ? el("div", { class: "body" }, [logo ? word() : null, count]) : null,
  ]);
}
const stockMeta = (s, t) => trN("{s} in stock · {t} models", t, { s, t });
// A tile is a way in to what is on the floor: a brand, kind or collection with nothing in stock has none.
// Its sold-out models are still found by search, and in a list set to "All".
function tilesOrNone(tiles) {
  return tiles.length ? el("div", { class: "tiles" }, tiles) : el("div", { class: "empty" }, [el("div", { class: "serif", text: tr("Nothing in stock here.") }), el("p", {}, [el("a", { class: "btn", href: listHash({ availability: "all" }), text: tr("See every model") })])]);
}
// A brand is a way in as soon as the floor can talk about it (owner, 3 Dec 2026): it has pieces in the boutique, pieces
// on their way, or designs that can be ordered. A new brand whose first order is still travelling gets its tile, so the
// team can learn it before the goods arrive. in_transit and to_order count designs, as in_stock does (cat_reference).
const brandShown = (b) => b.in_stock > 0 || b.in_transit > 0 || b.to_order > 0;
function brandMeta(b) {
  const parts = [tr("{s} in stock", { s: b.in_stock })];
  if (b.in_transit > 0) parts.push(tr("{n} in transit", { n: b.in_transit }));
  if (b.to_order > 0) parts.push(tr("{n} to order", { n: b.to_order }));
  parts.push(trN("{n} models", b.models));
  return parts.join(" · ");
}
// The tile opens the brand's list where there is something to see: the boutique's default, or, for a brand with nothing
// in the boutique yet, its pieces in transit (else its designs to order) instead of an empty "In stock" list.
function brandHref(b) {
  if (b.in_stock > 0) return listHash({ brands: [b.brand] });
  return listHash({ brands: [b.brand], availability: b.in_transit > 0 ? "transit" : "order" });
}
function renderBrands() {
  const brands = (S.ref && S.ref.brands) || [];
  return [...pageHead(tr("Brands"), null),
    tilesOrNone(brands.filter(brandShown).map((b) => tile(brandHref(b), b.brand, brandMeta(b), { brand: true })))];
}
function catCounts() {
  const by = {};
  for (const c of (S.ref && S.ref.categories) || []) {
    const k = c.category; by[k] = by[k] || { models: 0, in_stock: 0 };
    by[k].models += c.models; by[k].in_stock += c.in_stock;
  }
  return by;
}
// The retail categories that exist within a category (ring, necklace…), in order.
function catTypes(c) {
  const cats = (S.ref && S.ref.categories) || [];
  return TYPE_ORDER.filter((t) => cats.some((x) => x.category === c && x.retail_category === t));
}
// Watches are one kind of piece, so they split by movement instead (v13). The
// movement facet is global, but movement is only set on watches, so it is the
// watch split. Shown in a fixed order, only those actually present.
const MOVE_ORDER = ["automatic", "quartz", "manual"];
function watchMoves() {
  const mv = (S.ref && S.ref.movements) || [];
  return MOVE_ORDER.map((k) => mv.find((x) => x.key === k)).filter(Boolean);
}
// A category opens a sub-page when it has more than one kind of piece, or — for
// watches — more than one movement to split by.
function catOpensSub(c) {
  return catTypes(c).length > 1 || (c === "watch" && watchMoves().length >= 2);
}
function renderCategories() {
  const by = catCounts();
  const href = (c) => (catOpensSub(c) ? "#/cat/" + encodeURIComponent(c) : listHash({ category: c }));
  return [...pageHead(tr("Category"), null),
    tilesOrNone(CAT_ORDER.filter((c) => by[c] && by[c].in_stock > 0).map((c) => tile(href(c), catName(c), stockMeta(by[c].in_stock, by[c].models), { cls: "cat" })))];
}
// A category's sub-page: a tile per kind of piece (Rings, Necklaces…) — or, for
// watches, a tile per movement (Automatic / Quartz / Hand-wound) with an "All
// watches" tile first so the ones with no movement on file stay reachable.
function renderCatSub(cat) {
  if (!CATS[cat]) return renderCategories();
  const head = [...pageHead(catName(cat), null, [{ text: tr("Category"), href: "#/categories" }])];
  if (cat === "watch") {
    const by = catCounts().watch || { models: 0, in_stock: 0 };
    const tiles = (by.in_stock > 0 ? [tile(listHash({ category: "watch" }), tr("All watches"), stockMeta(by.in_stock, by.models), { cls: "cat" })] : [])
      .concat(watchMoves().filter((x) => x.in_stock > 0).map((x) => tile(listHash({ category: "watch", movements: [x.key] }),
        nm(MOVEMENT_NAMES, x.key), stockMeta(x.in_stock, x.models), { cls: "cat" })));
    return [...head, tilesOrNone(tiles)];
  }
  const cats = (S.ref && S.ref.categories) || [];
  const rows = TYPE_ORDER.map((t) => cats.find((x) => x.category === cat && x.retail_category === t)).filter((x) => x && x.in_stock > 0);
  return [...head, tilesOrNone(rows.map((x) => tile(listHash({ category: cat, types: [x.retail_category] }),
    typeName(x.retail_category, true), stockMeta(x.in_stock, x.models), { cls: "cat" })))];
}
function renderCollections(brandSel) {
  const all = ((S.ref && S.ref.collections) || []).filter((c) => c.in_stock > 0);
  const brands = [...new Set(all.map((c) => c.brand))];
  const chips = el("div", { class: "chiprow" }, [
    el("a", { class: "chip", href: "#/collections", "aria-pressed": brandSel ? "false" : "true", text: tr("All brands") }),
    ...brands.map((b) => el("a", { class: "chip", href: "#/collections?brand=" + encodeURIComponent(b), "aria-pressed": brandSel === b ? "true" : "false" },
      [b, S.client ? null : el("span", { class: "cnt", text: String(all.filter((c) => c.brand === b).length) })])),
  ]);
  const out = [...pageHead(tr("Collections"), null), chips];
  for (const b of brands) {
    if (brandSel && b !== brandSel) continue;
    const rows = all.filter((c) => c.brand === b).sort((x, y) => x.collection.localeCompare(y.collection));
    out.push(el("h2", { class: "group-h" }, [b, S.client ? null : el("span", { class: "c", text: trN("{n} collections", rows.length) })]));
    out.push(el("div", { class: "tiles" }, rows.map((c) => tile(listHash({ brands: [b], collections: [c.collection] }), c.collection, stockMeta(c.in_stock, c.models)))));
  }
  return out;
}

/* -------------------------------------------------------------------- list */
// In a list of the reserved, lent or damaged a card says that word, though another piece of the design is in stock; it falls
// silent when the label has just been taken off its last piece.
function labelAsked(m) {
  const want = !S.client && parseHash().view === "list" && S.list && S.list.f && LABELS.includes(S.list.f.availability) ? S.list.f.availability : null;
  if (!want) return null;
  const [count, state] = HELD_COUNTS.find(([, st]) => st === (want === "marketing" ? "booked" : want));
  return [m, ...((m.fold && m.fold.versions) || [])].some((x) => x[count] > 0) ? state : null;
}
function card(m) {
  // v8 (26 Oct 2026): a model shipped by the brand but not in Colibri yet is "in transit", not sold out.
  const avail = stateShown(m);
  const out = avail === "out";
  const asked = labelAsked(m);
  const vs = versionsOf(m), golds = vs ? GOLD_ORDER.filter((g) => vs.some((v) => v.gold === g)) : [];
  const dots = golds.length > 1 ? el("div", { class: "dots", "aria-label": tr("Colours") }, golds.map((g) => el("span", { class: "dot " + g, title: goldName(g) })))
    : (m.colours && m.colours.length > 1) ? el("div", { class: "dots", "aria-label": tr("Colours") }, m.colours.map((c, i) => {
    const code = (c.colour_code || "").toUpperCase();
    const name = COLOUR_NAMES[code] ? COLOUR_NAMES[code][LANG === "ru" ? 1 : 0] : S.client ? tr("Colour {n}", { n: i + 1 }) : (c.colour_code || "");
    return el("span", { class: "dot " + (COLOUR_NAMES[code] ? code : "other") + (stateShown(c) === "out" ? " out" : ""), title: name });
  })) : null;
  const tbc = !S.client && m.missing_crucial && m.missing_crucial.length;
  // brand, reference, what is still to complete: staff only. The word for stock only where it is not simply in stock.
  // for a client a button, not a link: a link's address carries the reference
  // found by its label: it opens on the colour that has the piece (the filter's own answer)
  const at = asked && S.list.pref && S.list.pref[m.model_id];
  const hash = "#/model/" + encodeURIComponent(m.model_id) + (at ? "?v=" + encodeURIComponent(at) : ""), cls = "card" + (out ? " out" : "");
  const link = el(S.client ? "button" : "a", S.client ? { class: cls, type: "button", onclick: () => go(hash) } : { class: cls, href: hash }, [
    photoBox(m),
    el("div", { class: "b" }, [
      S.client ? null : el("div", { class: "cmeta" }, [el("span", { class: "brandname", text: m.brand }), " · ", el("span", { class: "ref", text: cardRef(m) })]),
      el("div", { class: "nm", text: cardName(m) }),
      foldLine(m) ? el("div", { class: "versions", text: foldLine(m) }) : null,
      newMark(m),
      tbc ? el("div", { class: "flagmark", title: tr("Key details TBC"), text: tr("TBC") }) : null,
      dots,
      el("div", { class: "row" }, [
        avail === "order"
          ? el("span", { class: "price", "data-order-price": "1", text: cardPrice(m) })
          : cardPrice(m) ? el("span", { class: "price", text: cardPrice(m) }) : null,
        asked || avail !== "in" ? stockWord(asked || avail) : null,
      ]),
    ]),
  ]);
  link.of = m.model_id;   // whose card it is, for listFocus: not in the page's text or attributes
  // the pick button is a neighbour of the link, not inside it: a button within a link is neither valid nor reachable by keyboard
  return el("div", { class: "card-wrap" }, [link, cartCardButton(m)]);
}
// The name on a card, in its photo's words and its bookmark's. Where a design has neither a name nor a kind of its own, staff read
// its reference and a client its category; a client's name says no brand and no reference (model.js nameShown).
const cardName = (m) => (S.client ? nameShown(modelTitle({ ...m, article: null }) || "", m, m.colours) || catName(m.category) : modelTitle(m));
// A design the stock upload created is marked until its details are complete. Not in client view.
function newMark(m) {
  return m && m.is_new && !S.client ? el("span", { class: "tag info newmark", text: tr("New, details incomplete") }) : null;
}
// One short material for a card: the metals found for the model, else what Colibri says.
function cardMaterial(m) {
  const keys = (m.metal_keys || []).filter((k) => m.category === "accessory" || !["rubber", "leather"].includes(k));
  if (keys.length) return keys.slice(0, 2).map((k, i) => (i ? nm(METAL_NAMES, k).toLowerCase() : nm(METAL_NAMES, k))).join(", ");
  return cap(m.material);
}
function photoBox(m) {
  const url = photoUrl(m.image_key);
  if (!url) return el("div", { class: "ph none" }, [el("span", { text: tr("Photo coming soon") })]);
  return el("div", { class: "ph photo" }, [el("img", { src: url, alt: cardName(m), loading: "lazy", decoding: "async" })]);
}
// In client view a sold-out design is not shown (guideline v4): what we have, expect, can order or hold is. Only a list of
// everything ("All") holds sold-out designs. The service counts them with the rest, so the page asks for their number and
// takes it off the total, and reads on until a page of designs that can be shown is there.
const forView = (rows) => (S.client ? rows.filter((m) => availOf(m) !== "out") : rows);
const hidesSold = (L) => !!S.client && !foldsOn() && L.f.availability === "all";   // with folds the service leaves them out (offered)
// What is still to load is counted in designs asked for (the ids), not in cards drawn: a design that left the Catalogue
// after the filter was built has no card, and is taken off the total rather than promised. In client view's list of everything
// a sold-out one of those is in the number of sold-out designs already (L.soldGone, app.js v2List): it is taken off once.
function listCount(L) {
  const asked = L.ids.length, shown = forView(L.rows).length;
  if (asked >= L.total) return { shown, total: shown };
  if (!hidesSold(L)) return { shown, total: L.total - (asked - shown) };
  if (L.sold === undefined) return { shown, total: null };   // the number of sold-out designs is not in yet
  return { shown, total: Math.max(shown, L.total - L.sold - (asked - L.rows.length - (L.soldGone || 0))) };
}
async function loadMore(L, limit) {
  const at = L.ids.length;
  const d = await v2List(L.f, at, limit);
  if (L.ids.length !== at) return;   // the same part came by another request
  L.ids = L.ids.concat(d.ids); L.rows = L.rows.concat(d.rows); L.total = d.total; L.pref = Object.assign(L.pref || {}, d.pref); L.soldGone = (L.soldGone || 0) + d.soldGone;
  if (!d.ids.length) L.total = L.ids.length;   // the server has no more: nothing is promised
}
// Client view's list of everything: the number of sold-out designs, then designs until `want` of them can be shown.
const V2_LIMIT_MAX = 200;   // the most ids the filtered list gives in one answer
async function fillForClient(L, want) {
  if (L.filling) return;
  L.filling = true; L.fillError = null;
  const here = () => S.list === L && S.client && !S.locked;
  try {
    if (L.sold === undefined) L.sold = (await call("list", v2Req({ ...L.f, availability: "out" }, { limit: 1, offset: 0 }))).total || 0;
    for (let limit = PAGE; here(); limit = V2_LIMIT_MAX) {
      const c = listCount(L);
      if (c.shown >= Math.min(want, c.total)) break;
      await loadMore(L, limit);
    }
  } catch (e) { if (want > PAGE) { if (here()) toast(e.message, true); } else L.fillError = e; }
  L.filling = false;
  if (here() && parseHash().view === "list") redrawList();
}
// Draws the list again under the person's hands: the place on the page stays, and the focus (render, listFocus).
function redrawList() { const y = window.scrollY; render(); window.scrollTo(0, y); }
// A list drawn again (its answer came, the number of designs, Show more) gives the focus back to the control that had it, and the
// cursor in the search field. Only if it was still there: a field the person has left does not take the focus back. Show more, when
// it has brought the last designs and is gone, passes the focus to the first of them. app.js render asks before it draws, and calls the answer after.
function listFocus() {
  const n = document.activeElement, main = $("#main");
  if (!n || !main || !main.contains(n) || !$(".listbar", main)) return null;
  const key = (x) => { const w = x.closest(".card-wrap"); return x.id ? "#" + x.id : w ? $(".card", w).of + x.className : x.tagName + (x.getAttribute("aria-label") || x.textContent); };
  const was = key(n), at = n.id === "q-list" ? [n.selectionStart, n.selectionEnd] : null, cards = n.id === "show-more" ? $(".cards", main).children.length : -1;
  return () => {
    const now = $("#main");
    if (S.locked || document.activeElement !== document.body || !$(".listbar", now)) return;
    const to = [...now.querySelectorAll("a[href], button, input")].find((x) => key(x) === was) || (cards < 0 ? null : now.querySelectorAll(".cards .card")[cards]);
    if (!to) return;
    to.focus({ preventScroll: true });
    if (at) { try { to.setSelectionRange(...at); } catch (err) { /* ignore */ } }
  };
}
// The search typed above the grid, applied: 380 ms after the last key, or at once when something else needs it (the filter panel, client view).
function searchNow() {
  const mine = renderList._q;
  clearTimeout(renderList._t); renderList._q = null;
  if (!mine || parseHash().view !== "list" || S.locked || !S.list) return;
  if (S.client) S.clientQ.add(mine.text.trim());
  renderList._raw = mine.text.trim() ? mine.text : "";   // a space at its end stays in the field: a next word may follow
  try { history.replaceState(history.state, "", listHash({ ...S.list.f, q: mine.text.trim() })); } catch (err) { /* ignore */ }
  route();   // draws the page at once, and again when the answer is there
}
// In client view a search made before it may be a reference: it stays on, and only what was typed in client view is shown.
S.clientQ = new Set();
const saysQ = (q) => !S.client || S.clientQ.has(q);
// The row above the grid (guideline v4, "Catalogue scope row"). The keyboard goes through it as the eye does, so its parts
// stand in the page in the order they are seen: on a phone the title and Filters, then the search, then the rest; wider,
// the title, the search and the rest. Turning the device moves the parts and keeps what is typed and the cursor.
const PHONE = window.matchMedia("(max-width: 599px)");
const CHEVRON = ["M6 9.5l6 6 6-6"];
function placeScope(bar) {
  const p = bar._parts, phone = PHONE.matches;
  placeKids(p.end, [p.ask, p.client].filter(Boolean));   // Ask and client view keep together where the row breaks
  placeKids(p.tools, [p.seg, ...p.keys, phone ? null : p.filters, p.picked, p.end.firstChild ? p.end : null].filter(Boolean));
  placeKids(bar, phone ? [p.title, p.filters, p.search, p.tools] : [p.title, p.search, p.tools]);
}
PHONE.addEventListener("change", () => { const bar = $(".listbar"); if (bar && bar._parts) placeScope(bar); });
function renderList() {
  const L = S.list || { f: emptyV2(), rows: null, ids: [], total: 0 };
  // Client view turned on or off over a list: a staff member's Sold out (or Held) is not the client's list, so the same
  // address may now name another one.
  if (!L.off && L.client !== !!S.client) {
    const was = L.client; L.client = !!S.client;
    const now = filtersFromV2(parseHash().params);
    if (was !== undefined && L.key !== JSON.stringify(v2Req(now))) { L.f = now; L.rows = null; setTimeout(route, 0); }
  }
  // The server's filter engine is off (filter_version 1): no list, and a plain word on what to do.
  if (L.off) {
    return [crumbs([{ text: tr("Home"), href: "#/" }, { text: tr("Catalogue") }]), el("h1", { class: "page", text: tr("Catalogue") }),
      el("div", { class: "empty", id: "list-off", role: "status" }, [el("div", { class: "serif", text: tr("The catalogue list is being updated.") }),
        el("div", { text: tr("Please try again in a few minutes, or tell the administrator.") })])];
  }
  const f = L.f;
  const title = listTitleV2(f);
  const set = (patch) => {
    // a stock choice is the person's: it goes in the address and holds for the session
    if ("availability" in patch) { patch = { ...patch, availSet: true }; chooseAvail(patch.availability); }
    S.list.keepScroll = true; go(listHash({ ...f, ...patch }));
  };
  // Search in place: the address follows without filling the history. What is typed while an answer is on its way stays.
  const typing = renderList._q, raw = renderList._raw, asked = saysQ(f.q) ? f.q : "";
  const q = el("input", { type: "search", value: typing ? typing.text : raw && raw.trim() === asked ? raw : asked, placeholder: tr("Search the list"), "aria-label": tr("Search the list"), autocomplete: "off", enterkeyhint: "search",
    oninput: (e) => {
      clearTimeout(renderList._t);
      renderList._q = { text: e.target.value };
      renderList._t = setTimeout(searchNow, 380);
    } });
  q.id = "q-list";
  const n = activeFilterCountV2(f);
  const seg = el("div", { class: "seg", role: "group", "aria-label": tr("Stock") }, [["boutique", "In stock"], ["all", "All"]].map(([k, label]) =>
    el("button", { type: "button", "aria-pressed": f.availability === k ? "true" : "false", onclick: () => set({ availability: k }), text: tr(label) })));
  const shortcut = (group, label) => el("button", { class: "scope-key", id: "scope-" + group, type: "button", "aria-haspopup": "dialog", onclick: () => openFilters(group) }, [tr(label), svg(CHEVRON)]);
  const bar = el("div", { class: "listbar" });
  bar._parts = {
    title: el("h1", { class: "page", text: title.replace(" · ", "\u00a0· ") }),   // a line never starts with the dot
    search: el("div", { class: "search" }, [svg(ICON.search), q]),
    filters: el("button", { class: "btn scope-filters", id: "scope-filters", type: "button", "aria-haspopup": "dialog", onclick: () => openFilters() }, [svg(ICON.filter), tr("Filters"), n ? el("span", { class: "badge", text: String(n) }) : null]),
    tools: el("div", { class: "scope-tools" }), seg,
    keys: [shortcut("brand", "Brand"), shortcut("category", "Category")],
    picked: S.cart.length ? el("a", { class: "scope-sel", href: "#/selection", text: tr("{n} selected", { n: S.cart.length }) }) : null,
    end: el("div", { class: "scope-end" }), ask: askButton(), client: clientViewButton(),
  };
  placeScope(bar);
  const pills = el("div", { class: "pills" }, pillsForV2(f, set));
  const out = [
    xtBackButton(),
    // staff go to the start by the bar's name and the menu; the client's bar has no way there
    S.client ? crumbs([{ text: tr("Home"), href: "#/" }, { text: title }]) : null,
    bar,
  ];
  if (L.error) { out.push(loadFailed(L.error)); return out; }
  const c = L.rows ? listCount(L) : { shown: 0, total: null }, fillError = hidesSold(L) && L.fillError;
  // client view: the sold-out designs' number, and enough designs to fill the first page
  if (L.rows && hidesSold(L) && !fillError && (c.total === null || c.shown < Math.min(PAGE, c.total))) setTimeout(() => { if (S.list === L && hidesSold(L)) fillForClient(L, PAGE); }, 0);
  out.push(el("div", { class: "count-line" }, [el("span", { text: c.total === null ? "…" : trN("{n} models", c.total) }),
    // the order the list is in, when it is not the usual one
    f.sort === "newest" ? null : el("span", { class: "sorted", text: tr(SORTS.find(([k]) => k === f.sort)[1]).replace(": ", ", ") }), pills]));
  if (fillError) out.push(errorPanel(tr("Could not load this page."), whyText(fillError), () => { L.fillError = null; render(); }));
  if (!L.rows || (!c.shown && c.total !== 0 && !fillError)) { out.push(el("div", { class: "cards" }, Array.from({ length: 8 }, () => el("div", { class: "skel" })))); return out; }
  if (!c.shown && fillError) return out;
  if (!c.shown) {
    out.push(el("div", { class: "empty" }, [el("div", { class: "serif", text: tr("Nothing matches.") }), el("div", { text: tr("Try fewer words, or take a filter off.") }),
      n || f.q ? el("p", {}, [el("a", { class: "btn", href: listHash({ availability: f.availability, availSet: f.availSet }), text: tr("Clear filters") })]) : null]));
    return out;
  }
  out.push(el("div", { class: "cards" }, forView(L.rows).map(card)));
  if (c.total !== null && c.shown < c.total) {
    // not disabled while it asks (it would drop the focus): a second press does nothing
    const more = el("button", { class: "btn", id: "show-more", type: "button", onclick: async () => {
      if (more.getAttribute("aria-disabled")) return;
      more.setAttribute("aria-disabled", "true"); more.textContent = "…";
      if (hidesSold(L)) { fillForClient(L, c.shown + PAGE); return; }
      try { await loadMore(L, PAGE); } catch (e) { if (!S.locked) toast(e.message, true); }
      if (S.list === L && parseHash().view === "list") redrawList();
    } }, [tr("Show more")]);
    out.push(el("div", { class: "more" }, [el("span", { class: "count-line", text: tr("Showing {a} of {n}", { a: c.shown, n: c.total }) }), more]));
  }
  return out;
}
function activeFilterCountV2(o) {
  return o.brands.length + (o.category ? 1 : 0) + o.types.length + o.collections.length + o.genders.length +
    (o.availability !== "all" ? 1 : 0) + o.materials.length + (o.stone_presence ? 1 : 0) + o.stone_types.length +
    o.movements.length + o.case_diameters_mm.length + (o.case_unspecified ? 1 : 0) + o.sizes.length +
    (o.price_min_uzs ? 1 : 0) + (o.price_max_uzs ? 1 : 0) + (o.incomplete ? 1 : 0);
}
function listTitleV2(o) {
  if (o.collections.length === 1) return o.collections[0].collection;
  if (o.brands.length === 1 && !o.types.length && !o.category) return o.brands[0];
  if (o.types.length === 1) return (o.brands.length === 1 ? o.brands[0] + " · " : "") + typeName(o.types[0], true);
  if (o.category) return (o.brands.length === 1 ? o.brands[0] + " · " : "") + catName(o.category);
  if (o.q) return S.client ? tr("Search results") : tr("Search: “{q}”", { q: o.q });
  if (o.availability === "boutique") return tr("Everything in stock");
  if (o.availability === "transit") return tr("In transit");
  if (o.availability === "order") return tr("To order");
  if (LABELS.includes(o.availability)) return availName(o.availability);
  if (o.availability === "held") return tr(S.client ? "On request" : "Held");
  return tr("Catalogue");
}
function pillsForV2(o, set) {
  const p = [];
  const pill = (label, patch) => p.push(el("button", { class: "chip", type: "button", "aria-pressed": "true", onclick: () => set(patch) }, [label, el("span", { class: "x", "aria-hidden": "true", text: "×" })]));
  o.brands.forEach((b) => pill(b, { brands: o.brands.filter((x) => x !== b), collections: o.collections.filter((c) => c.brand !== b) }));
  if (o.category) pill(catName(o.category), { category: null });
  o.types.forEach((t) => pill(typeName(t, true), { types: o.types.filter((x) => x !== t) }));
  o.collections.forEach((c) => pill(c.collection, { collections: o.collections.filter((x) => !(x.brand === c.brand && x.collection === c.collection)) }));
  o.genders.forEach((g) => pill(tr(GENDERS[g]), { genders: o.genders.filter((x) => x !== g) }));
  if (o.availability !== "all") pill(availName(o.availability), { availability: "all" });
  if (o.stone_presence) pill(nmL(PRESENCE_NAMES, o.stone_presence), { stone_presence: null });
  o.materials.forEach((x) => pill(nm(METAL_NAMES, x), { materials: o.materials.filter((y) => y !== x) }));
  o.stone_types.forEach((x) => pill(nm(STONE_NAMES, x), { stone_types: o.stone_types.filter((y) => y !== x) }));
  o.movements.forEach((x) => pill(nm(MOVEMENT_NAMES, x), { movements: o.movements.filter((y) => y !== x) }));
  o.case_diameters_mm.forEach((n) => pill(n + " " + (LANG === "ru" ? "мм" : "mm"), { case_diameters_mm: o.case_diameters_mm.filter((y) => y !== n) }));
  if (o.case_unspecified) pill(tr("Case size, mm") + ": " + tr("Unspecified"), { case_unspecified: false });
  o.sizes.forEach((s) => pill(tr("Size {s}", { s: sizeLabel(s) }), { sizes: o.sizes.filter((y) => y !== s) }));
  if (o.price_min_uzs) pill(tr("price from {p}", { p: oneLine(fmtAmt(o.price_min_uzs)) }), { price_min_uzs: null });
  if (o.price_max_uzs) pill(tr("price to {p}", { p: oneLine(fmtAmt(o.price_max_uzs)) }), { price_max_uzs: null });
  if (o.incomplete) pill(tr("Key details TBC"), { incomplete: false });
  if (o.q) pill(!saysQ(o.q) ? tr("Search text") : LANG === "ru" ? "«" + o.q + "»" : "“" + o.q + "”", { q: "" });
  return p;
}
