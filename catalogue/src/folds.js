/* ===========================================================================
   One card per design (24 Dec 2026). A design's references (its golds, carats, strap colours) come with a row as
   `fold: {fold_id, design_no, versions}`; a version is a colour of a reference with what tells it from its sisters:
   gold, carat (by_carat: the brand's versions differ in carat), grade, size, strap. Here: the card's line and price, the
   buttons on the design page, and opening a sister. Every version keeps its reference, its address, stock and price.
   The service says when it is on (capabilities.folds); off, no row has a fold and nothing here is drawn.
   ========================================================================= */
Object.assign(RU, {
  "Gold": "Золото",
  "Carat": "Карат",
  "Strap colour": "Цвет ремешка",
  "{n} golds": "Цветов золота: {n}",
  "{n} strap colours": "Цветов ремешка: {n}",
  "{n} sizes": "Размеров: {n}",
  "{a} to {b} ct": "{a}–{b} кт",
  "Carat not on file": "Вес не указан",
  "Carat on request": "Вес по запросу",
  "This version": "Этот вариант",
  "All versions": "Все варианты",
  "Taken from another version of this design": "Взято из другого варианта этой модели",
});
const foldsOn = () => !!(S.ref && S.ref.capabilities && S.ref.capabilities.folds);
const GOLD_ORDER = ["WG", "YG", "PG"];
const goldName = (g) => COLOUR_NAMES[g][LANG === "ru" ? 1 : 0];
const caratText = (n) => { const s = Number(n).toFixed(2); return Number(s) === Number(n) ? s : String(n); };

// The versions a person can choose: all but the sold-out ones, and always the one that is open. Null when there is no choice.
function versionsOf(m) {
  const all = (m && m.fold && m.fold.versions) || [];
  const shown = all.filter((v) => v.model_id === m.model_id || availOf(v) !== "out");
  return shown.length > 1 ? shown : null;
}
// What the versions differ in, in the order of the rows: {key, label, of(version) → a value, text(version)}.
function foldAxes(vs, m) {
  const differ = (f) => new Set(vs.map(f)).size > 1;
  const strapOf = strapWords(vs, m), sizes = differ((v) => v.size || ""), carats = vs.some((v) => v.by_carat);
  const axes = [
    { key: "gold", label: "Gold", of: (v) => v.gold || "", text: (v) => (v.gold ? goldName(v.gold) : "–") },
    carats ? { key: "carat", label: "Carat", of: (v) => [v.carat || "", v.grade || "", sizes ? v.size || "" : ""].join("|"),
      text: (v) => [v.carat ? withUnit("total_stone_carat", caratText(v.carat)) : tr(S.client ? "Carat on request" : "Carat not on file"), v.grade, sizes && v.size ? tr("size {s}", { s: v.size }) : null].filter(Boolean).join(", ") }
      : { key: "size", label: "Size", of: (v) => v.size || "", text: (v) => v.size || "–" },
    { key: "strap", label: "Strap colour", of: (v) => v.strap || "", text: strapOf },
  ].filter((a) => differ(a.of));
  // two versions with one label: a number after it tells them apart (two straps are both "white rubber")
  const sig = (v) => axes.map((a) => a.of(v)).join("|"), groups = new Map();
  for (const v of vs) groups.set(sig(v), [...(groups.get(sig(v)) || []), v]);
  if (groups.size < vs.length) {
    const nth = new Map([...groups.values()].filter((g) => g.length > 1).flatMap((g) => g.map((v, i) => [v, i + 1])));
    const last = axes.pop() || { key: "version", label: "Model", of: () => "", text: () => tr("Model") };
    axes.push({ ...last, of: (v) => last.of(v) + (nth.has(v) ? "#" + nth.get(v) : ""), text: (v) => last.text(v) + (nth.has(v) ? " " + nth.get(v) : "") });
  }
  return axes;
}
// A strap's colour without the words every strap of the design has: "black rubber" and "white rubber" are Black and White.
// A client's button never names the brand or a reference: such a text is "Colour 2" there.
function strapWords(vs, m) {
  const say = (v) => String((LANG === "ru" && v.strap_ru) || v.strap || "–");
  const lists = vs.map((v) => say(v).split(" "));
  let n = 0;
  while (lists.every((w) => w.length > n + 1 && w[w.length - 1 - n] === lists[0][lists[0].length - 1 - n])) n++;
  return (v) => { const w = say(v).split(" "); return forClient(say(v), m) ? cap(w.slice(0, w.length - n).join(" ")) : tr("Colour {n}", { n: vs.indexOf(v) + 1 }); };
}
const STATE_RANK = { in: 0, transit: 1, order: 2, out: 9 };
const stateRank = (v) => { const r = STATE_RANK[availOf(v)]; return r === undefined ? 3 : r; };
// The version a button opens: of those with its value, the one nearest to the version on screen: the same in every other
// respect, then the nearest carat, then what can be had.
function nearestVersion(vs, axes, axis, value, now) {
  const far = (v) => [axes.filter((a) => a !== axis && a.of(v) !== a.of(now)).length, Math.abs((v.carat || 0) - (now.carat || 0)), stateRank(v)];
  return vs.filter((v) => axis.of(v) === value).map((v) => [far(v), v])
    .sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])[0][1];
}
const versionOrder = (a, b) => (a.carat || 1e9) - (b.carat || 1e9) || String(a.grade || "").localeCompare(String(b.grade || "")) || String(a.size || "").localeCompare(String(b.size || ""), "en", { numeric: true });

/* ------------------------------------------------------------ the card */
// "0.10 to 2.00 ct, 3 golds"
function foldLine(m) {
  const vs = versionsOf(m);
  if (!vs) return null;
  const n = (f) => new Set(vs.map(f).filter(Boolean)).size, cts = vs.map((v) => Number(v.carat)).filter(Boolean), out = [];
  if (cts.length && Math.min(...cts) < Math.max(...cts)) out.push(tr("{a} to {b} ct", { a: caratText(Math.min(...cts)), b: caratText(Math.max(...cts)) }));
  if (n((v) => v.gold) > 1) out.push(tr("{n} golds", { n: n((v) => v.gold) }));
  if (n((v) => v.strap) > 1) out.push(tr("{n} strap colours", { n: n((v) => v.strap) }));
  if (!cts.length && n((v) => v.size) > 1) out.push(tr("{n} sizes", { n: n((v) => v.size) }));
  return out.length ? out.join(", ") : null;
}
// The price on a card: from the lowest among the versions that stand as the one on the card does (in stock beside in stock)
// and that the list's filters let through (m.matched).
function cardPrice(m) {
  const vs = versionsOf(m), state = availOf(m);
  const same = vs ? vs.filter((v) => availOf(v) === state && (!m.matched || m.matched.includes(v.model_id))) : [];
  const lo = same.map((v) => v.price_min_uzs).filter(Boolean), hi = same.map((v) => v.price_max_uzs).filter(Boolean);
  if (!lo.length) return state === "order" ? orderPriceLine(m.order_price_min_uzs, m.order_price_max_uzs) : priceLine(m);
  // "from", too, when the version the card opens has another price than the lowest, or none
  const own = same.find((v) => v.model_id === m.model_id), min = Math.min(...lo), max = own && own.price_min_uzs === min ? Math.max(...lo, ...hi) : Infinity;
  return state === "order" ? orderPriceLine(min, max) : priceLine({ price_min_uzs: min, price_max_uzs: max });
}
// The number on a card, for staff: the design's; the version's own when the person searched, or when there is no choice.
const cardRef = (m) => (versionsOf(m) && !(S.list && S.list.f && S.list.f.q) ? m.fold.design_no : m.article);
// Rows that are versions of one design, once each, in the place of the first: the first of them, or (best) the one that can best be had.
function onePerDesign(rows, best) {
  const by = new Map();
  for (const m of rows) { const k = m.fold ? m.fold.fold_id : m, had = by.get(k); if (!had || (best && stateRank(m) < stateRank(had))) by.set(k, m); }
  return [...by.values()];
}

/* ----------------------------------------------------- the design page */
const LIST_FROM = 9;   // so many values and more: a list to choose from, not buttons
function versionRows(m, v) {
  const vs = versionsOf(m);
  if (!vs) return null;
  const axes = foldAxes(vs, m), now = vs.find((x) => x.variant_id === v.variant_id) || vs.find((x) => x.model_id === m.model_id);
  const rows = axes.map((axis) => {
    const order = axis.key === "gold" ? (a, b) => GOLD_ORDER.indexOf(a.gold) - GOLD_ORDER.indexOf(b.gold) : axis.key === "strap" ? (a, b) => axis.text(a).localeCompare(axis.text(b), LANG) : versionOrder;
    const values = [...new Set([...vs].sort(order).map(axis.of))];
    const items = values.map((value) => {
      const to = axis.of(now) === value ? now : nearestVersion(vs, axes, axis, value, now), state = stateShown(to), gold = axes.find((a) => a.key === "gold");
      const note = [gold && gold !== axis && to.gold !== now.gold ? gold.text(to).toLowerCase() : null, state === "in" ? null : tr(STOCK_WORD[state]).toLowerCase()].filter(Boolean).join(", ");
      return { to, on: to === now, text: axis.text(to), note, state };
    });
    const id = "fold-" + axis.key, label = tr(axis.label);
    if (items.length >= LIST_FROM) {
      const pick = el("select", { id, onchange: (e) => openVersion(items[e.target.value].to, id) },
        items.map((x, i) => el("option", { value: String(i), selected: x.on ? "selected" : null, text: x.text + (x.note ? " · " + x.note : "") })));
      return el("div", { class: "mp-axis" }, [el("label", { class: "lbl", for: id, text: label }), pick]);
    }
    return el("div", { class: "mp-axis", id, role: "group", "aria-label": label }, [el("div", { class: "lbl", text: label }),
      el("div", { class: "mp-colours" }, items.map((x) => el("button", { type: "button", class: "chip mp-colour" + (x.state === "out" ? " out" : ""), "aria-pressed": x.on ? "true" : "false", onclick: () => { if (!x.on) openVersion(x.to, id); } },
        [axis.key === "gold" ? el("span", { class: "dot " + (x.to.gold || "other") }) : null, el("span", { text: x.text }), x.note ? el("span", { class: "cnt", text: x.note }) : null])))]);
  });
  return el("div", { class: "mp-versions" }, rows);
}
// Opens a sister in place: the page stays as it is until the answer is there, then the sister stands at its own address,
// with the focus on the button that was pressed. A press after it wins over an answer still on its way.
async function openVersion(to, from) {
  const M = S.model, sess = S.session, seq = S.versionSeq = (S.versionSeq || 0) + 1;
  const here = () => S.model === M && S.versionSeq === seq && S.session === sess && !S.locked && parseHash().view === "model";
  const box = $(".mp-versions"); if (box) box.setAttribute("aria-busy", "true");
  const keep = (id, x) => { (M.sisters = M.sisters || {})[id] = x; };   // client view turned on or off throws them away
  keep(M.id, M.data);
  let d = M.sisters[to.model_id];
  const client = !!S.client;
  try { if (!d) d = await call("model", { model_id: to.model_id }); }
  catch (e) { if (here()) { toast(e.message, true); render(); focusVersion(from); } return; }
  if (!here()) return;
  if (client !== !!S.client) return render();   // client view turned on or off meanwhile: this answer is the other view's
  keep(to.model_id, d);
  if (S.panel) return render();   // a panel (an error report) was opened over the version on screen: it stays the one shown
  M.id = to.model_id; M.data = d;
  try { history.replaceState(history.state, "", shownHash("#/model/" + encodeURIComponent(to.model_id) + "?v=" + encodeURIComponent(to.variant_id))); } catch (e) { /* ignore */ }
  rememberModel(to.model_id);
  const y = window.scrollY;
  render(); window.scrollTo(0, y);
  focusVersion(from);
}
function focusVersion(id) {
  const n = document.getElementById(id), to = n && (n.tagName === "SELECT" ? n : $("[aria-pressed=true]", n));
  if (to) to.focus({ preventScroll: true });
}
