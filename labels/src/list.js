/* Delardi Labels — list.js
   The screen: the layout, what to show (three buttons, a brand, an arrival, a search), the pieces found, and under the page
   the line of what is chosen. A piece is a row of a table from 1200 px and a block of lines below (css/list.css).
   Whatever comes from the data (a brand, an article, a serial, a name) is set as text. */

// What to show: the filter's value, its words, and its count in the start's counts.
const WHICH = [["no_tag", "No tag yet", "no_tag"], ["price_changed", "Price changed", "price_changed"], ["all", "All in store", "in_store"]];
// The columns after the tick box: the cell's class, the heading, right-aligned
const COLS = [["c-brand", "Brand"], ["c-article", "Article"], ["c-serial", "Serial"], ["c-name", "Name"], ["c-price", "Price, so'm", true], ["c-arrived", "Arrived"], ["c-state", "State"], ["c-tag", "Tag"]];
// The states a piece in store can have. A state is a word, never a box (guideline v4, "Stock state", as in Inventory): plain
// ones in slate, Reserved with a lock before the word, Damaged in the alert colour.
const STATE_WORDS = { in_stock: "In stock", reserved: "Reserved", booked_out: "Marketing", damaged: "Damaged" };
const LOCK_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 9h12v8H4zM7 9V6.5a3 3 0 0 1 6 0V9"/></svg>';
function stateTag(state) {
  const held = state === "reserved";
  return el("span", { class: "state" + (held ? " held" : state === "damaged" ? " bad" : ""), "data-state": state },
    held ? el("span", { class: "state-ic", html: LOCK_ICON }) : null, el("span", { text: STATE_WORDS[state] ? tr(STATE_WORDS[state]) : String(state || "—") }));
}
// The tag's state, in the kit's chip: none yet; printed, with the day of the newest print; printed at another price.
function tagState(p) {
  if (p.tag === "price_changed") return chip(tr("Price changed"), "act");
  if (p.tag === "ok") return [chip(tr("Printed"), "done"), " ", el("span", { class: "when", text: p.last ? fmtDate(p.last.at) : "" })];
  return chip(tr("No tag yet"), "line");
}

/* ----------------------------------------------------------------- arrivals */
// An arrival as it is said: the brand and the day, and in its list how many pieces and how many of them without a tag.
const arrivalSaid = (a) => a.brand + ", " + (a.arrived ? fmtDate(a.arrived) : tr("no date"));
const arrivalLine = (a) => arrivalSaid(a) + " · " + pl(a.n, "piece") + ", " + tr("{n} without a tag", { n: a.no_tag });
// The arrival a key names. One that the start does not list (its last piece has left the store) is read from the key itself.
function arrivalOf(key) {
  const at = key.lastIndexOf("|");
  return S.start.arrivals.find((a) => a.key === key) || { key, brand: key.slice(0, at), arrived: key.slice(at + 1) || null, gone: true };
}
const option = (value, text) => el("option", { value, text });
// The brands in store; one that is chosen and no longer listed stays, so the box says what is filtered.
function drawBrands() {
  const box = $("#brand"), names = S.start.brands.map((b) => b.brand);
  if (S.filter.brand && !names.includes(S.filter.brand)) names.push(S.filter.brand);
  box.innerHTML = "";
  box.append(option("", tr("All brands")), ...names.map((n) => option(n, n)));
  box.value = S.filter.brand;
}
// The arrivals, newest first as the start gives them: of the chosen brand, or of all. Those without a date stand at the end
// under "No arrival date".
function drawArrivals() {
  const box = $("#arrival"), f = S.filter;
  const mine = S.start.arrivals.filter((a) => !f.brand || a.brand === f.brand);
  if (f.arrival && !mine.some((a) => a.key === f.arrival)) mine.push(arrivalOf(f.arrival));
  const one = (a) => option(a.key, a.gone ? arrivalSaid(a) : arrivalLine(a)), dated = mine.filter((a) => a.arrived), none = mine.filter((a) => !a.arrived);
  box.innerHTML = "";
  box.append(option("", tr("All arrivals")), ...dated.map(one));
  if (none.length) box.append(el("optgroup", { label: tr("No arrival date") }, none.map(one)));
  box.value = f.arrival;
}

/* ------------------------------------------------------------------ filters */
function setWhich(w) {
  S.filter.which = w;
  for (const b of document.querySelectorAll("#which button")) b.setAttribute("aria-pressed", b.getAttribute("data-which") === w ? "true" : "false");
  loadList();
}
// A brand leaves its own arrivals to choose from; an arrival of another brand is taken off.
function setBrand(brand) {
  const f = S.filter;
  f.brand = brand;
  if (brand && f.arrival && arrivalOf(f.arrival).brand !== brand) f.arrival = "";
  drawArrivals();
  loadList();
}
function setArrival(key) { S.filter.arrival = key; loadList(); }
// The search asks 300 ms after the last key; Enter asks at once (a scanner ends a code with it).
function searchSoon() {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { qTimer = null; loadList(); }, 300);
}
// The filter in words, for the line that says nothing was found.
function filterSaid() {
  const f = S.filter, q = sentQ(f.q);
  return [tr(WHICH.find((w) => w[0] === f.which)[1]), f.brand && tr("Brand") + ": " + f.brand, f.arrival && tr("Arrival") + ": " + arrivalSaid(arrivalOf(f.arrival)), q && tr("Search") + ": " + q]
    .filter(Boolean).join(" · ");
}

/* ------------------------------------------------------------------- layout */
function drawLayout() {
  const box = $("#layout");
  if (!box) return;
  const held = box.contains(document.activeElement);
  box.innerHTML = "";
  box.append(...LAYOUTS.map((l) => el("button", { type: "button", class: "btn", "data-layout": l.id, "aria-pressed": S.layout === l.id ? "true" : "false", onclick: () => setLayout(l.id), text: l.name[LANG === "ru" ? "ru" : "en"] })));
  if (held) $('#layout [aria-pressed="true"]').focus({ preventScroll: true });
}

/* ------------------------------------------------------------------- screen */
function renderScreen(main) {
  const mark = typeof seasonMarkEl === "function" ? seasonMarkEl("flake") : null, ready = !!S.start && !S.err;
  const sec = el("section", { class: "screen frame", id: "screen-labels" },
    el("div", { class: "page-head" },
      el("div", { class: "page-name" }, el("h1", { class: "title", text: tr("Tags") }), mark),
      ready ? el("div", { class: "page-tools" }, el("span", { class: "lbl", text: tr("Layout") }), el("div", { class: "seg", id: "layout", role: "group", "aria-label": tr("Layout") })) : null));
  main.append(sec);
  if (S.err) { sec.append(errorBox("start-err", tr("Could not open Labels."), S.err.say(), () => loadStart())); return; }
  if (!S.start) { sec.append(el("p", { class: "loading", role: "status", "aria-busy": "true", id: "start-loading", text: tr("Loading…") })); return; }
  const f = S.filter, counts = S.start.counts;
  const q = el("input", { type: "search", id: "q", maxlength: "80", value: f.q, placeholder: tr("Serial, article, code or barcode"), autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "search",
    oninput: (e) => { f.q = e.target.value; searchSoon(); }, onkeydown: (e) => { if (e.key === "Enter" && qTimer) loadList(); } });
  sec.append(
    el("div", { class: "filters", role: "group", "aria-label": tr("Filters") },
      el("div", { class: "filter which" }, el("span", { class: "lbl", id: "which-lbl", text: tr("Show") }),
        el("div", { class: "seg", id: "which", role: "group", "aria-labelledby": "which-lbl" }, WHICH.map(([w, label, n]) =>
          el("button", { type: "button", class: "btn", "data-which": w, "aria-pressed": f.which === w ? "true" : "false", onclick: () => setWhich(w) }, tr(label), " ", el("span", { class: "count", text: String(Number(counts[n]) || 0) }))))),
      el("label", { class: "filter" }, el("span", { class: "lbl", text: tr("Brand") }), el("select", { id: "brand", onchange: (e) => setBrand(e.target.value) })),
      el("label", { class: "filter arrival" }, el("span", { class: "lbl", text: tr("Arrival") }), el("select", { id: "arrival", onchange: (e) => setArrival(e.target.value) })),
      el("label", { class: "filter grow" }, el("span", { class: "lbl", text: tr("Search") }), findBox(q))),
    el("div", { id: "found-line", role: "status" }),
    el("table", { class: "tbl pieces", id: "pieces" },
      el("thead", {}, el("tr", {},
        el("th", { scope: "col", class: "c-pick" }, el("label", { class: "pick" },
          el("input", { type: "checkbox", id: "pick-all", "aria-label": tr("All shown"), onchange: (e) => pickAll(e.target.checked) }), el("span", { class: "pick-word", "aria-hidden": "true", text: tr("All shown") }))),
        COLS.map(([cls, label, right]) => el("th", { scope: "col", class: cls + (right ? " r" : ""), text: tr(label) })))),
      el("tbody")));
  // the line of what is chosen: after main, at the bottom of the window (css/base.css); its button opens the preview (printing.js)
  main.after(el("div", { id: "pick-bar", role: "group", "aria-label": tr("Chosen") },
    el("p", { id: "chosen-count", "aria-live": "polite" }),
    el("button", { type: "button", class: "btn", id: "chosen-clear", onclick: clearChosen, text: tr("Clear") }),
    el("button", { type: "button", class: "btn primary", id: "to-print", onclick: openPreview }, el("span", { class: "full" }), el("span", { class: "short" }))));       // its words: drawChosen
  drawLayout();
  drawBrands();
  drawArrivals();
  drawList();
}

/* --------------------------------------------------------------------- rows */
const dash = (v) => (blank(v) ? "—" : String(v));
// A brand, an article or a serial stays on one line of its column; only one longer than most (max characters) is cut where
// it must be, so the name beside it keeps its room (css/list.css).
const cell = (cls, v, max) => el("td", { class: cls + (!blank(v) && String(v).length > max ? " long" : ""), text: dash(v) });
function pieceRow(p) {
  const box = el("input", { type: "checkbox", "aria-label": tr("Choose {x}", { x: [p.brand, p.article, p.serial].filter((v) => !blank(v)).join(", ") }), onchange: (e) => pick(p, e.target.checked) });
  box.checked = S.chosen.has(p.piece_id);
  const priced = !blank(p.price_uzs);
  // where a piece is a block of lines the head is gone: the unit stands after the price and the arrival says what it is;
  // a piece without an arrival date has no such line (css/list.css)
  return el("tr", { "data-id": p.piece_id },
    el("td", { class: "c-pick" }, el("label", { class: "pick" }, box)),
    cell("c-brand", p.brand, 24), cell("c-article", p.article, 18), cell("c-serial", p.serial, 20),
    el("td", { class: "c-name", text: dash(p.name_ru) }),
    el("td", { class: "c-price r", "data-unit": priced ? tr("so'm") : null }, priced ? priceFull(p.price_uzs) : el("span", { class: "noprice", text: tr("No price yet") })),
    el("td", { class: "c-arrived" + (p.arrived ? "" : " none"), "data-label": tr("Arrived"), text: p.arrived ? fmtDate(p.arrived) : "—" }),
    el("td", { class: "c-state" }, stateTag(p.state)),
    el("td", { class: "c-tag" }, tagState(p)));
}
let listTried = false;               // Try again was pressed: when the answer is there the keyboard goes back to the list
let boxHeld = null;                  // the tick box that held the keyboard when a list was asked for: "pick-all" or a piece's id
// While a list is on its way the pieces of before stay (data.js loadList), dimmed, "Loading…" stands where their number was,
// and none of them can be ticked: they are not what the filter asks for any more.
function drawBusy() {
  const table = $("#pieces"), at = document.activeElement;
  if (!table) return;
  if (S.loading && at && at.matches("#pieces .pick input")) boxHeld = at.id || at.closest("tr").getAttribute("data-id");
  if (S.loading) table.setAttribute("aria-busy", "true"); else table.removeAttribute("aria-busy");
  table.classList.toggle("loading-list", S.loading && !!S.list);
  drawFound();
  drawChosen();
}
// The line over the table: how many were found, or the first 500 of how many. With no rows it is empty, and the table says why.
function drawFound() {
  const line = $("#found-line"), L = S.list, n = L ? L.pieces.length : 0, capped = !!L && L.total > n;
  line.innerHTML = "";
  if (L && S.loading) line.append(el("p", { class: capped ? "band" : "small", id: capped ? "list-cap" : "found", text: tr("Loading…") }));
  else if (n) line.append(capped
    ? el("p", { class: "band", id: "list-cap", text: tr("Showing the first {n} of {total}. Choose a brand or an arrival, or search.", { n, total: L.total }) })
    : el("p", { class: "small", id: "found", text: pl(L.total, "piece") }));
}
// The pieces found, from S: how many, the rows, or what there is instead of them (on its way, nothing, not loaded).
function drawList() {
  const table = $("#pieces");
  if (!table) return;                              // the start has not come, or the page is locked
  const L = S.list, body = table.tBodies[0];
  body.innerHTML = "";
  // in place of the rows: the cell of the tick boxes stays, empty, so that the row has the head's columns on paper too, where that column is left out
  const whole = (...kids) => body.append(el("tr", { class: "empty" }, el("td", { class: "c-pick" }), el("td", { colspan: String(COLS.length) }, kids)));
  if (S.listErr) whole(errorBox("list-err", tr("Could not load the list."), S.listErr.say(), () => { listTried = true; loadList(); }));
  else if (!L) whole(el("p", { class: "loading", id: "list-loading", text: tr("Loading…") }));
  else if (!L.pieces.length) whole(el("div", { id: "list-empty" }, el("p", { class: "h2", text: tr("No pieces found.") }), el("p", { text: filterSaid() })));
  else body.append(...L.pieces.map(pieceRow));
  drawBusy();
  if ((listTried || boxHeld) && !S.loading) {
    const row = boxHeld && [...body.rows].find((r) => r.getAttribute("data-id") === boxHeld);
    const n = (row && row.querySelector(".pick input")) || $("#list-err .btn") || $("#pick-all:enabled") || $("#q");
    listTried = false; boxHeld = null;
    if (document.activeElement === document.body && n) n.focus({ preventScroll: true });
  }
}

/* ------------------------------------------------------------ what is chosen */
const shown = () => (S.list ? S.list.pieces : []);
function pick(p, on) {
  if (on) S.chosen.set(p.piece_id, p); else S.chosen.delete(p.piece_id);
  drawChosen();
}
// The head's tick box: all rows shown, or none of them. What is chosen and not shown stays.
function pickAll(on) {
  for (const p of shown()) { if (on) S.chosen.set(p.piece_id, p); else S.chosen.delete(p.piece_id); }
  drawChosen();
}
function clearChosen() {
  S.chosen.clear();
  drawChosen();
  const n = $("#pick-all:enabled") || $("#q");     // "Clear" is gone with what it cleared
  if (n) n.focus({ preventScroll: true });
}
// The ticks, the head's box and the line under the page, from S.chosen. No box takes a tick while a list is on its way, or
// while the chosen pieces are read for the preview (printing.js pvReading): the button that opens it then says so.
function drawChosen() {
  const all = $("#pick-all"), n = S.chosen.size;
  if (!all) return;
  for (const row of document.querySelectorAll("#pieces tbody tr[data-id]")) {
    const box = row.querySelector(".c-pick input");
    box.checked = S.chosen.has(row.getAttribute("data-id"));
    box.disabled = S.loading || pvReading;
  }
  const here = shown().filter((p) => S.chosen.has(p.piece_id)).length, rows = S.listErr ? 0 : shown().length;
  all.disabled = !rows || S.loading || pvReading;
  all.checked = rows > 0 && here === rows;
  all.indeterminate = here > 0 && here < rows;
  $("#chosen-count").textContent = n ? tr("{n} chosen", { n }) : tr("Nothing chosen");
  $("#chosen-clear").hidden = !n;
  const go = $("#to-print"), name = tr("Preview and print"), wait = tr("Loading…");
  go.disabled = !n;
  // busy, it keeps the keyboard: aria-disabled, not disabled
  for (const a of ["aria-busy", "aria-disabled"]) if (pvReading) go.setAttribute(a, "true"); else go.removeAttribute(a);
  go.setAttribute("aria-label", pvReading ? name + ". " + wait : name);
  go.querySelector(".full").textContent = pvReading ? wait : name;
  go.querySelector(".short").textContent = pvReading ? wait : tr("Preview");
}
