/* ===========================================================================
   All clients: what the list asks for, the counts above it, the search and filter bar, the pills, the rows, on every size.
   The sorting, the column checklists and the filters by column are in listx.js, the shortcuts and the clients opened
   lately in quick.js.
   ========================================================================= */
Object.assign(RU, {
  "Show {n}": "Показать {n}",
  "Show the list": "Показать список",
  "Name or phone": "Имя или телефон",
  "never": "не было",
  "Never contacted": "Контакта не было",
  "Bought {d}": "Покупка {d}",
  "The list could not be loaded.": "Список не загрузился.",
  "The figures above the list could not be read again.": "Цифры над списком не удалось обновить.",
});

/* -------------------------------------------------------- what is asked for */
const SORTS = [
  ["spend", "Highest spend"], ["spend_asc", "Lowest spend"],
  ["recent", "Most recent purchase"], ["oldest", "Longest since purchase"],
  ["touched", "Recently changed"], ["id", "Reference"],
];
const TYPES = [
  ["", "All records"], ["retail", "Retail clients"], ["client", "All clients"],
  ["prospect", "Prospects"], ["related", "Related parties"],
];
const STATUS_OPTIONS = [
  // The clean-up statuses (to decide, to confirm, done, set aside) were retired on 24 Nov 2026. What is left says what
  // kind of record it is, where that matters.
  ["", "Any status"], ["lead", "Telegram leads"], ["merged", "Merged"], ["deleted", "Deleted"],
];
function listParams() {
  const f = S.f, p = { sort: f.sort, limit: PAGE, offset: f.offset };
  if (f.q) p.q = f.q;
  if (f.status) p.status = f.status;
  if (f.abc_class) p.abc_class = f.abc_class;
  if (f.lifecycle_status) p.lifecycle_status = f.lifecycle_status;
  if (f.owner === "__orphaned") p.owner_status = "orphaned";
  else if (f.owner === "__assignable") p.owner_status = "assignable";
  else if (f.owner === "__unassigned") p.owner_status = "unassigned";
  else if (f.owner) p.client_owner = f.owner;
  if (f.type === "retail") { p.record_type = "client"; p.related = "exclude"; }
  else if (f.type === "client") p.record_type = "client";
  else if (f.type === "prospect") p.record_type = "prospect";
  else if (f.type === "related") p.related = "only";
  quickParams(f, p);
  listParamsX(f, p);
  if (f.drill && f.drill.params) Object.assign(p, f.drill.params);
  return p;
}
let listSeq = 0;
async function loadList() {
  const seq = ++listSeq, session = S.session;
  S.loading = true; S.error = null; renderListHost();
  try {
    const list = await call("clients", listParams());
    if (seq !== listSeq || S.locked || S.session !== session) return;          // a newer request has superseded this one
    S.rows = list.rows || []; S.total = list.total || 0; S.error = null;
  } catch (e) {
    if (seq !== listSeq || S.locked || S.session !== session) return;
    S.error = e.message;
    if (S.figuresOld) S.figuresOld++;                // no list to ask once more after: said now
  }
  S.loading = false;
  renderListHost();
  renderScoreboard();
  if (S.figuresOld && !S.error) await readFigures();
}
function setFilter(patch) {
  patch = multiPatch(patch);
  Object.assign(S.f, patch, { offset: "offset" in patch ? patch.offset : 0 });
  renderToolbarValues();
  loadList();
}

/* -------------------------------------------------------------- placeholder */
// The blurred layer shown while the page is locked. Invented, not redacted: there is
// no real row in the DOM to un-blur, read from the network tab, or lift.
function skeleton() {
  const rows = [];
  const st = ["decision", "confirm", "clean", "confirm", "decision", "checked", "confirm", "clean"];
  for (let i = 0; i < 14; i++) {
    rows.push({
      client_id: "DLD-····", display_name: "—————— ————", record_type: "client", in_colibri: true, in_marketing: i % 3 !== 0,
      review_status: st[i % st.length], conflict_fields: i % 2, gap_fields: 1 + (i % 3),
      abc_class: ["A", "B", "C"][i % 3], rfm_segment: "———", lifecycle_status: "———",
      client_owner: "———", owner_active: true, last_purchase_at: null, lifetime_spend_uzs: null,
      related_party: false, do_not_contact: false,
    });
  }
  return rows;
}

/* --------------------------------------------------------------- scoreboard */
// Fifth tile. Normally the shared list (lapsed and dormant clients the whole
// team works). If a sales rep leaves and their clients have not been moved yet,
// it becomes "Owner has left" so the gap cannot sit unnoticed.
const OWNER_TILE_KEYS = ["__orphaned", "__unassigned"];
function ownerTile(st, f, locked) {
  const orphaned = !locked && st.orphaned && st.orphaned.clients > 0;
  const key = orphaned ? "__orphaned" : "__unassigned";
  const pressed = f.owner === key && f.type === "retail";
  const onclick = locked ? null : () => setFilter(pressed ? { owner: "", type: "" } : { owner: key, type: "retail" });
  if (orphaned) {
    return tile({ label: tr("Owner has left"),
      val: String(st.orphaned.clients),
      sub: tr("{spend} of retail spend", { spend: fmtSum(st.orphaned.spend) }),
      subTitle: tr("Retail clients whose owner is no longer an assignable sales rep"),
      pressed, onclick });
  }
  const shared = (!locked && st.by_owner && (st.by_owner[SHARED] || st.by_owner.Unassigned)) || null;
  return tile({ label: tr(SHARED),
    val: locked ? "—" : String(shared ? shared.clients : 0),
    sub: locked ? "——" : tr("{spend} · lapsed and dormant", { spend: fmtSum(shared ? shared.spend : 0) }),
    subTitle: locked ? "" : tr("Retail clients on the shared win-back list, worked by the whole team"),
    pressed, onclick });
}
// The line under the figures when they could not be read again (S.figuresOld, app.js).
function renderFiguresOld() {
  const host = $("#figures-old");
  if (!host) return;
  host.hidden = S.locked || S.figuresOld < 2;
  host.replaceChildren(...(host.hidden ? [] : [el("span", { role: "status", text: tr("The figures above the list could not be read again.") }), " ",
    el("button", { type: "button", class: "btn sm", onclick: (e) => { const b = e.currentTarget; if (b.getAttribute("aria-disabled")) return; b.setAttribute("aria-disabled", "true"); b.textContent = tr("Loading…"); readFigures(); }, text: tr("Try again") })]));
}
// Three figures over the list; a click on one filters it.
function renderScoreboard() {
  renderFiguresOld();
  const host = $("#scoreboard");
  if (!host) return;
  host.innerHTML = "";
  const st = S.stats, f = S.f;
  const locked = S.locked || !st;
  // Reference figures only. The clean-up counts (to decide, to confirm, done, set aside) were retired on 24 Nov 2026:
  // the CRM is the client record now, not a list of records to work through.
  const retailOn = f.type === "retail" && !OWNER_TILE_KEYS.includes(f.owner);
  host.append(
    tile({ label: tr("Retail clients"),
      val: locked ? "—" : String(st.clients),
      sub: locked ? "——" : tr("{spend} lifetime spend", { spend: fmtSum(st.total_spend) }),
      pressed: retailOn,
      onclick: locked ? null : () => setFilter({ type: retailOn ? "" : "retail", owner: OWNER_TILE_KEYS.includes(f.owner) ? "" : f.owner }) }),
    ownerTile(st, f, locked),
    tile({ label: tr("Related parties"),
      val: locked ? "—" : String(st.related_party ? st.related_party.clients : 0),
      sub: locked ? "——" : tr("kept out of the retail figures") }),
  );
}
/* ------------------------------------------------------------------ toolbar */
function ownerOptions() {
  const opts = [["", tr("All owners")], ["__assignable", tr("Current sales reps")], ["__unassigned", tr(SHARED)], ["__orphaned", tr("Owner has left")]];
  const reps = (S.ref && S.ref.sales_reps) || [];
  const active = reps.filter((r) => r.active && !isShared(r.label));
  const former = reps.filter((r) => !r.active);
  for (const r of active) opts.push([r.label, who(r.label)]);
  for (const r of former) opts.push([r.label, tr("{label} (left)", { label: who(r.label) })]);
  return opts;
}
function selectField(label, key, options) {
  const s = el("select", { "data-key": key, "aria-label": label,
    onchange: (e) => setFilter({ [key]: e.target.value }) },
    options.map(([v, t]) => el("option", { value: v, text: t })));
  s.value = selectValue(key);
  return el("label", { class: "field" }, [el("span", { text: label }), s]);
}
const FILTER_KEYS = ["status", "owner", "type", "abc_class", "lifecycle_status"];
let searchTimer = null;
// What the search takes. On an iPad held upright, beside three buttons, and on the narrowest phones the Russian words do not
// fit: there in fewer.
const tightSearch = window.matchMedia("(max-width: 374px), (min-width: 721px) and (max-width: 830px)");
const searchHint = () => tr(LANG === "ru" && tightSearch.matches ? "Name or phone" : "Name, reference or phone");
tightSearch.addEventListener("change", () => { const q = $("#toolbar input[type=search]"); if (q) q.placeholder = searchHint(); });
function renderToolbar() {
  if (S.filterPanel) redrawFilters();
  const q = el("input", { type: "search", placeholder: searchHint(), value: S.f.q,
    "aria-label": tr("Search by name, client reference or phone number"),
    autocomplete: "off", enterkeyhint: "search", onfocus: recentOpen, onclick: recentOpen,
    onkeydown: (e) => { if (e.key === "Escape") { e.stopPropagation(); e.target.blur(); } },
    oninput: (e) => { clearTimeout(searchTimer); const v = e.target.value.trim(); searchTimer = setTimeout(() => setFilter({ q: v }), 280); } });
  const tx = (list) => list.map(([v, t]) => [v, tr(t)]);
  // One row at every width: the search, the filters behind their button, the two actions; under it what is switched on.
  // The panel under the button (from the bottom of a phone) has what no heading of the table offers: a column that is folded
  // away has its checklist there (segmentField, css/list.css).
  return el("div", { class: "toolbar", id: "toolbar" }, [
    el("label", { class: "field search" }, [icon("search"), el("span", { class: "sr-only", text: tr("Search") }), q]),
    el("button", { class: "btn filters-toggle", type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": "filters",
      onclick: () => toggleFilters() }, [icon("filters"), el("span", { class: "ft-l", text: filtersLabel() })]),
    canAdd() || canExport() ? el("div", { class: "add-field" }, [exportButton(), addClientButton()]) : null,
    el("div", { class: "fpills", id: "fpills", role: "group", "aria-label": tr("Filters in force") }),
    el("div", { class: "filters-wrap" }, [el("div", { class: "filters-scrim" }),
      el("section", { class: "filters", id: "filters", role: "dialog", "aria-modal": "true", "aria-labelledby": "filters-title", tabindex: "-1" }, [
        el("div", { class: "fl-head" }, [el("h2", { class: "h2", id: "filters-title", text: tr("Filters") }),
          el("button", { class: "btn subtle close", type: "button", "aria-label": tr("Close"), onclick: () => closeFilters(), text: "×" })]),
        el("div", { class: "fl-body" }, [
          selectField(tr("Status"), "status", withMulti("status", tx(STATUS_OPTIONS))),
          selectField(tr("Records"), "type", tx(TYPES)),
          selectField(tr("Owner"), "owner", withMulti("owner", ownerOptions())),
          segmentField(),
          selectField(tr("Not contacted"), "contact", tx(CONTACT_FILTER)),
          selectField(tr("Sort"), "sort", sortOptions()),
        ]),
        el("div", { class: "fl-foot" }, [
          el("div", { class: "field reset" }, [el("button", { class: "btn subtle", type: "button", onclick: resetFilters, text: tr("Clear filters") })]),
          el("button", { class: "btn primary fl-show", type: "button", onclick: () => closeFilters(), text: showLabel() }),
        ]),
      ])]),
  ]);
}
const filtersLabel = () => { const n = activeFilterCount(); return n ? tr("Filters ({n})", { n }) : tr("Filters"); };
// "Show 12": how many clients the choices leave, on the button that puts a phone's panel away.
const showLabel = () => (S.error ? tr("Show the list") : tr("Show {n}", { n: S.total }));

/* the panel: over the page (kitLayer), so the list behind it follows each choice at once. On a phone it is a step of the
   history as well: Back puts it away and stays in the tool. */
function toggleFilters(open) {
  const now = !!S.filterPanel, want = typeof open === "boolean" ? open : !now;
  if (want !== now) (want ? openFilters : closeFilters)();
}
function openFilters() {
  const bar = $("#toolbar");
  if (!bar) return;
  const p = S.filterPanel = { step: isPhone() };     // the width it was opened at, too: redrawFilters
  bar.classList.add("open");
  $(".filters-toggle").setAttribute("aria-expanded", "true");
  if (p.step) pushOverlay("filters");
  placeFilters(true);
  toastPlace();                                      // the lines that stay make room for it, and it for them
  p.layer = kitLayer($("#toolbar .filters-wrap"), { inside: $("#filters"), scrim: $("#toolbar .filters-scrim"), focus: "#filters select", remove: false,
    fallback: () => $(".filters-toggle"), canClose: () => { closeFilters(); return false; }, onClose: () => { if (S.filterPanel === p) closeFilters(false); } });
}
// From 721 px the panel hangs under its button and is as high as the window leaves room above the lines that stay (freeHeight,
// app.js); opening goes up to where the toolbar is pinned when that is what it needs.
function placeFilters(opening) {
  const box = $("#filters");
  if (!box || !S.filterPanel) return;
  const body = $(".fl-body", box), down = body.scrollTop;      // measured at its full height, and then where it was read
  Object.assign(box.style, { position: "", top: "", right: "", maxHeight: "" });
  if (isPhone()) return;
  const top = () => $("#toolbar .filters-wrap").getBoundingClientRect().top, room = () => freeHeight() - top() - 8;
  if (opening && box.offsetHeight > room()) window.scrollBy(0, Math.min(box.offsetHeight - room(), Math.max(0, $("#toolbar").getBoundingClientRect().top - $(".kit-top").getBoundingClientRect().bottom)));
  // a low window (a phone lying down): over the toolbar, as high as it needs, with the button of a phone's panel (css/list.css)
  if (room() < 240 || (window.innerHeight < 600 && box.offsetHeight > room())) Object.assign(box.style, { position: "fixed", top: Math.max(8, freeHeight() - 8 - box.offsetHeight) + "px", right: "24px", maxHeight: freeHeight() - 16 + "px" });
  else box.style.maxHeight = room() + "px";
  body.scrollTop = down;
}
function closeFilters(refocus, fromHistory) {
  const p = S.filterPanel, bar = $("#toolbar"), btn = $(".filters-toggle");
  S.filterPanel = null;
  if (bar) bar.classList.remove("open");             // out of sight first, then the focus goes back
  if (btn) btn.setAttribute("aria-expanded", "false");
  if (!p) return;
  toastPlace();
  if (S.facet) closeFacet(true, p.step || fromHistory);      // its step goes with the panel's
  if (p.layer) p.layer.close(refocus !== false);
  if (p.step && !fromHistory) popOverlay("filters");
}
// The page is drawn anew and its panel went with the old one: it is closed, or, when the window was only turned over the
// width of a phone, opened again with the checklist that lay over it.
function redrawFilters() {
  const turned = !S.locked && S.filterPanel.step !== isPhone(), f = turned ? S.facet : null;
  if (f) { S.facet = null; f.layer.close(false); }
  closeFilters(false);
  if (turned) setTimeout(() => { openFilters(); if (f && S.filterPanel) { f.step = false; S.facet = f; facetLayer(f); renderFacet(); } }, 0);
}
// Each filter in force, as a pill that can take itself off. That is the point
// of folding the bar: the screen says what is on, not what is available.
function renderPills() {
  const host = $("#fpills");
  if (!host) return;
  host.innerHTML = "";
  for (const p of activeFilterPills()) {
    host.appendChild(el("span", { class: "fpill" }, [
      el("b", { text: p.label }), el("span", { class: "fpv", text: p.value }),
      el("button", { type: "button", class: "x", title: tr("Remove this filter"),
        "aria-label": tr("Remove this filter") + ": " + p.label + " " + p.value,
        onclick: p.clear, text: "×" }),
    ]));
  }
  // not while the list under it is empty: that says it itself, with the same button
  if (host.children.length > 1) host.appendChild(el("button", { type: "button", class: "linkish clear-all", hidden: noneMatch() ? true : null, onclick: resetFilters, text: tr("Clear filters") }));
}
function renderToolbarValues() {
  refreshSelects();
  const btn = $(".filters-toggle");
  if (btn) btn.querySelector(".ft-l").textContent = filtersLabel();
  renderPills();
  renderScoreboard();
  renderQuick();
  syncSticky();
}
function resetFilters() {
  S.f = blankFilters();
  const q = $("#toolbar input[type=search]");
  if (q) q.value = "";
  renderToolbarValues();
  loadList();
}

/* ----------------------------------------------------------------- the rows */
function sourceLine(r) {
  if (r.added_by_hand) return tr("Added by the team") + (blank(r.how_met) ? "" : " · " + tr(r.how_met));
  const tg = sourceLineTg(r);
  if (tg) return tg;
  return "";                                      // where a record first came from no longer matters on the list
}
// Its words, in the list: a lead, a merged record and a deleted one say what they are; an ordinary client says nothing.
function statusWords(r) {
  if (!["lead", "merged", "deleted"].includes(r.review_status)) return "";
  return r.review_status === "merged" && r.merged_into ? tr("Merged") + " " + tr("into {id}", { id: r.merged_into }) : tr(STATUS[r.review_status].label);
}
function ownerCell(r) {
  if (blank(r.client_owner)) return el("span", { class: "muted", text: "—" });
  const kids = [el("span", { text: who(r.client_owner) })];
  if (ownerHasLeft(r.client_owner, r.owner_active)) kids.push(" ", el("span", { class: "left-mark", text: tr("has left") }));
  return el("span", {}, kids);
}
// The line under the name: plain words on one baseline. First the reference, where the record came from and what is marked
// on it (navy); then what the columns that are folded away held, one piece a column, shown by the styles when its column
// goes (css/list.css, .fo). An empty value says nothing there.
function underName(r) {
  const bit = (cls, text) => (blank(text) ? null : el("span", { class: cls, text }));
  return el("div", { class: "ref" }, [
    bit("id", r.client_id), bit("src", sourceLine(r)),
    r.related_party ? bit("mark", tr("Related")) : null,
    r.record_type === "prospect" ? bit("mark", tr("Prospect")) : null,
    r.do_not_contact ? bit("mark dnc", tr("Do not contact")) : null,
    bit("mark fo fo-status", statusWords(r)),
    bit("fo fo-abc", r.abc_class ? tr("Class {c}", { c: r.abc_class }) : ""),
    bit("fo fo-seg", blank(r.rfm_segment) ? "" : trv(r.rfm_segment)),
    bit("fo fo-life", blank(r.lifecycle_status) ? "" : trv(r.lifecycle_status)),
    blank(r.client_owner) ? null : el("span", { class: "fo fo-owner" }, [ownerCell(r)]),
    bit("fo fo-last", r.last_purchase_at ? tr("Bought {d}", { d: fmtDate(r.last_purchase_at) }) : ""),
    bit("fo fo-contact", r.last_contact_on ? tr("Contacted {d}", { d: fmtDate(r.last_contact_on) }) : tr("Never contacted")),
  ]);
}
function renderRow(r) {
  const open = () => openCard(r.client_id), none = (v) => (blank(v) ? " muted" : "");
  const name = blank(r.display_name) ? tr("Unnamed record") : r.display_name, status = statusWords(r);
  return el("tr", { tabindex: S.locked ? null : "0", "data-id": r.client_id, "aria-label": tr("Open {id}", { id: r.client_id }) + " — " + name,
    class: [r.review_status === "deleted" || r.review_status === "merged" ? "closed" : "", r.client_id === S.cardId ? "sel" : ""].join(" ").trim() || null,
    onclick: open, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } }, [
    el("th", { scope: "row", class: "col-ref" }, [el("div", { class: "nm", text: name }), underName(r)]),
    el("td", { class: "col-review" }, status ? [el("span", { class: "chip" }, r.review_status === "merged" && r.merged_into ? [tr("Merged") + " ", el("span", { class: "id", text: tr("into {id}", { id: r.merged_into }) })] : status)] : []),
    el("td", { class: "col-abc" }, [r.abc_class ? el("span", { class: "abc", "data-c": r.abc_class, text: r.abc_class }) : el("span", { class: "muted", text: "—" })]),
    el("td", { class: "col-seg" + none(r.rfm_segment), text: trv(r.rfm_segment) }),
    el("td", { class: "col-life" + none(r.lifecycle_status), text: trv(r.lifecycle_status) }),
    el("td", { class: "col-owner" }, [ownerCell(r)]),
    el("td", { class: "col-last num" + none(r.last_purchase_at), text: fmtDate(r.last_purchase_at) }),
    contactCell(r),
    el("td", { class: "col-spend num" + none(r.lifetime_spend_uzs) }, blank(r.lifetime_spend_uzs) ? "—" : [fmtSum(r.lifetime_spend_uzs, false), el("span", { class: "unit", text: "\u00a0" + SUM_UNIT() })]),
  ]);
}
const noneMatch = () => !S.locked && !S.loading && !S.error && !S.rows.length;
function renderListHost() {
  const host = $("#list-host");
  if (!host) return;
  const headFocus = headFocusKey();
  host.innerHTML = "";
  host.setAttribute("aria-busy", S.loading ? "true" : "false");

  const from = S.f.offset + 1, to = Math.min(S.f.offset + PAGE, S.total), clear = $("#fpills .clear-all");
  if (clear) clear.hidden = noneMatch();
  // how many are shown, at the end of the shortcuts (app.js), and nothing over a list that could not be read; that it is loading, or that nothing matches, is read aloud only: the list itself goes pale, or says it
  $("#list-count").replaceChildren(...(S.locked ? [] : [S.loading ? el("span", { class: "sr-only", text: tr("Loading…") + " " }) : "",
    noneMatch() ? el("span", { class: "sr-only", text: tr("No records match these filters.") }) : !S.total || S.error ? "" : el("span", {}, [tr("Showing") + " ", el("b", { text: from + "–" + to }), " " + tr("of") + " ", el("b", { text: String(S.total) })])]));

  const panel = el("div", { class: "frame list-frame" });
  if (S.error && !S.locked) {
    panel.append(stateBox("error", S.error, { label: tr("Try again"), run: loadList }));
    panel.querySelector(".err-box").prepend(el("h2", { class: "h2", text: tr("The list could not be loaded.") }));
  } else if (S.loading && !S.rows.length) {
    panel.append(stateBox("loading", tr("Loading…")));
  } else if (noneMatch()) {
    panel.append(stateBox("empty", tr("No records match these filters."), { label: tr("Clear filters"), run: resetFilters }));
  } else {
    const table = el("table", { class: "tbl clients" + (S.loading ? " loading-list" : "") }, [
      el("caption", { class: "sr-only", text: tr("Client records") }),
      el("thead", {}, [listHeader()]),
      el("tbody", {}, S.rows.map(renderRow)),
    ]);
    panel.appendChild(table);
    if (!S.locked && S.total > PAGE) {
      panel.appendChild(el("div", { class: "pager" }, [
        el("button", { class: "btn sm", type: "button", disabled: S.f.offset === 0 ? true : null,
          onclick: () => setFilter({ offset: Math.max(0, S.f.offset - PAGE) }), text: tr("← Previous") }),
        el("span", { text: tr("Page {n} of {m}", { n: Math.floor(S.f.offset / PAGE) + 1, m: Math.ceil(S.total / PAGE) }) }),
        el("button", { class: "btn sm", type: "button", disabled: S.f.offset + PAGE >= S.total ? true : null,
          onclick: () => setFilter({ offset: S.f.offset + PAGE }), text: tr("Next →") }),
      ]));
    }
  }
  host.appendChild(panel);
  const show = $("#filters .fl-show");
  if (show) show.textContent = showLabel();
  fitList();
  restoreHeadFocus(headFocus);
}
function describeFilters() {
  const f = S.f, parts = [];
  if (f.status) parts.push(tr((STATUS_OPTIONS.find((o) => o[0] === f.status) || ["", f.status])[1]).toLowerCase());
  if (f.type) parts.push(tr((TYPES.find((t) => t[0] === f.type) || ["", ""])[1]).toLowerCase());
  if (f.owner) parts.push(tr("owner: {o}", { o: ((ownerOptions().find((o) => o[0] === f.owner) || ["", f.owner])[1]).toLowerCase() }));
  if (f.abc_class) parts.push(tr("class {c}", { c: f.abc_class }));
  if (f.lifecycle_status) parts.push(tr(f.lifecycle_status).toLowerCase());
  parts.push(...describeFiltersX());
  if (f.quick && QUICK_SCOPE[f.quick]) parts.push(tr(QUICK_SCOPE[f.quick]));
  if (f.dnc_out) parts.push(tr("do-not-contact left out"));
  if (f.q) parts.push("“" + f.q + "”");
  return parts.length ? "· " + parts.join(" · ") : "";
}
