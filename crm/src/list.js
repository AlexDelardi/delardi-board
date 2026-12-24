/* ===========================================================================
   All clients: what the list asks for, the counts above it, the search and filter bar, the pills, the rows, on every size.
   The sorting, the column checklists and the filters by column are in listx.js, the shortcuts and the clients opened
   lately in quick.js.
   ========================================================================= */
Object.assign(RU, {
  "Filters": "Фильтры",
  "Show counts": "Показать сводку",
  "Hide counts": "Скрыть сводку",
  "Search a client": "Найти клиента",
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
  S.loading = true; renderListHost();
  try {
    const list = await call("clients", listParams());
    if (seq !== listSeq || S.locked || S.session !== session) return;          // a newer request has superseded this one
    S.rows = list.rows || []; S.total = list.total || 0; S.error = null;
  } catch (e) {
    if (seq !== listSeq || S.locked || S.session !== session) return;
    S.error = e.message;
  }
  S.loading = false;
  renderListHost();
  renderScoreboard();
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
    return tile({ label: tr("Owner has left"), tone: "critical",
      val: String(st.orphaned.clients),
      sub: tr("{spend} of retail spend", { spend: fmtUZS(st.orphaned.spend) }),
      subTitle: fullUZS(st.orphaned.spend) + " — " + tr("Retail clients whose owner is no longer an assignable sales rep"),
      pressed, onclick });
  }
  const shared = (!locked && st.by_owner && (st.by_owner[SHARED] || st.by_owner.Unassigned)) || null;
  return tile({ label: tr(SHARED),
    val: locked ? "—" : String(shared ? shared.clients : 0),
    sub: locked ? "——" : tr("{spend} · lapsed and dormant", { spend: fmtUZS(shared ? shared.spend : 0) }),
    subTitle: locked ? "" : fullUZS(shared ? shared.spend : 0) + " — " + tr("Retail clients on the shared win-back list, worked by the whole team"),
    pressed, onclick });
}
// v14: three tiles do the day's work — what needs deciding, what needs
// confirming, what is done. The other three are reference, not a task, and
// fold away behind a toggle that each device remembers.
function renderScoreboard() {
  const host = $("#scoreboard");
  if (!host) return;
  host.innerHTML = "";
  host.classList.remove("more-open");
  const st = S.stats, f = S.f;
  const locked = S.locked || !st;
  // Reference figures only. The clean-up counts (to decide, to confirm, done, set aside) were retired on 24 Nov 2026:
  // the CRM is the client record now, not a list of records to work through.
  const retailOn = f.type === "retail" && !OWNER_TILE_KEYS.includes(f.owner);
  host.append(
    tile({ label: tr("Retail clients"),
      val: locked ? "—" : String(st.clients),
      sub: locked ? "——" : tr("{spend} lifetime spend", { spend: fmtUZS(st.total_spend) }),
      subTitle: locked ? "" : fullUZS(st.total_spend),
      pressed: retailOn,
      onclick: locked ? null : () => setFilter({ type: retailOn ? "" : "retail", owner: OWNER_TILE_KEYS.includes(f.owner) ? "" : f.owner }) }),
    ownerTile(st, f, locked),
    tile({ label: tr("Related parties"),
      val: locked ? "—" : String(st.related_party ? st.related_party.clients : 0),
      sub: locked ? "——" : tr("kept out of the retail figures") }),
  );
}
// The clean-up progress bar was retired with the clean-up; the host stays empty.
function renderProgress() {
  const host = $("#progress");
  if (!host) return;
  host.innerHTML = "";
  host.hidden = true;
}
// On a phone the counts fold away; the switch sits at the end of the list bar.
function countsToggle() {
  return el("button", { type: "button", class: "btn subtle counts-toggle", "aria-expanded": S.countsOpen ? "true" : "false",
    "aria-controls": "counts-host",
    onclick: () => { S.countsOpen = !S.countsOpen; pref("crm_counts", S.countsOpen ? "1" : null); renderCounts(); renderListHost(); },
    text: tr(S.countsOpen ? "Hide counts" : "Show counts") + (S.countsOpen ? " ▴" : " ▾") });
}
function renderCounts() {
  const host = $("#counts-host");
  if (!host) return;
  host.innerHTML = "";
  if (S.locked) return;
  if (S.countsOpen) {
    host.append(el("div", { class: "scoreboard", id: "scoreboard" }), el("div", { class: "progress", id: "progress" }));
    renderScoreboard(); renderProgress();
  }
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
function renderToolbar() {
  if (isPhone()) return renderSearchPhone();
  const q = el("input", { type: "search", placeholder: tr("Name, reference or phone"), value: S.f.q,
    "aria-label": tr("Search by name, client reference or phone number"),
    onfocus: () => { S.searchOpen = true; renderRecentDrop(); },
    onblur: () => { setTimeout(() => { S.searchOpen = false; renderRecentDrop(); }, 120); },
    onkeydown: (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();                       // the panel's handler stays out of it
      if (S.searchOpen && $(".recent-drop")) { S.searchOpen = false; renderRecentDrop(); }
      else e.target.blur();
    },
    oninput: (e) => { clearTimeout(searchTimer); const v = e.target.value.trim(); searchTimer = setTimeout(() => setFilter({ q: v }), 280); } });
  const tx = (list) => list.map(([v, t]) => [v, tr(t)]);
  // v14: one row — search, what is switched on, and the two actions. Everything
  // else opens on request. ABC and Lifecycle have gone from here altogether:
  // their column headings already hold the same checklist, and the bar was
  // carrying nine controls on the chance one of them was wanted.
  return el("div", { class: "toolbar" + (S.filtersOpen ? " open" : ""), id: "toolbar" }, [
    el("label", { class: "field search" }, [el("span", { class: "sr-only", text: tr("Search") }), q]),
    el("button", { class: "btn filters-toggle", type: "button", "aria-expanded": S.filtersOpen ? "true" : "false",
      "aria-controls": "filters", onclick: () => toggleFilters(), text: filtersLabel() }),
    el("div", { class: "fpills", id: "fpills", role: "group", "aria-label": tr("Filters in force") }),
    canAdd() || canExport() ? el("div", { class: "add-field" }, [addClientButton(), exportButton()]) : null,
    el("div", { class: "filters", id: "filters" }, [
      selectField(tr("Status"), "status", withMulti("status", tx(STATUS_OPTIONS))),
      selectField(tr("Owner"), "owner", withMulti("owner", ownerOptions())),
      selectField(tr("Records"), "type", tx(TYPES)),
      segmentField(),
      selectField(tr("Not contacted"), "contact", tx(CONTACT_FILTER)),
      selectField(tr("Sort"), "sort", sortOptions()),
      el("div", { class: "field reset" }, [el("span", { "aria-hidden": "true", text: " " }),
        el("button", { class: "btn subtle", type: "button", onclick: resetFilters, text: tr("Reset") })]),
    ]),
  ]);
}
function renderSearchPhone() {
  const q = el("input", { type: "search", id: "find-q", placeholder: tr("Name, reference or phone"), value: S.f.q, enterkeyhint: "search",
    autocomplete: "off", "aria-label": tr("Search by name, client reference or phone number"),
    oninput: (e) => { clearTimeout(searchTimer); const v = e.target.value.trim(); searchTimer = setTimeout(() => setFilter({ q: v }), 280); } });
  const n = activeFilterCount();
  return el("div", { class: "find", id: "toolbar" }, [
    el("label", { class: "find-q" }, [el("span", { class: "sr-only", text: tr("Search a client") }), q]),
    addClientButton(true),
    el("button", { class: "btn filters-toggle m", type: "button", onclick: () => openNav("filters"),
      text: n ? tr("Filters ({n})", { n }) : tr("Filters") }),
  ]);
}
const filtersLabel = () => { const n = activeFilterCount(); return n ? tr("Filters ({n})", { n }) : tr("Filters"); };
function toggleFilters(open) {
  S.filtersOpen = typeof open === "boolean" ? open : !S.filtersOpen;
  const bar = $("#toolbar");
  if (bar) bar.classList.toggle("open", S.filtersOpen);
  const btn = $(".filters-toggle");
  if (btn) btn.setAttribute("aria-expanded", S.filtersOpen ? "true" : "false");
  if (S.filtersOpen) { const first = $("#filters select"); if (first) first.focus(); }
  syncSticky();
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
  if (host.children.length > 1) {
    host.appendChild(el("button", { type: "button", class: "linkish clear-all", onclick: resetFilters, text: tr("Clear all") }));
  }
}
function renderToolbarValues() {
  refreshSelects();
  const btn = $(".filters-toggle");
  if (btn) btn.textContent = filtersLabel();
  renderPills();
  renderScoreboard();
  renderQuick();
  syncSticky();
}
function resetFilters() {
  S.f = blankFilters();
  const q = $("#toolbar input[type=search]");
  if (q) q.value = "";
  const fq = $("#find-q");
  if (fq) fq.value = "";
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
function statusChip(r) {
  const key = r.review_status || (r.queue_class === "conflict" ? "decision" : r.queue_class === "gap" ? "confirm" : "clean");
  // only a lead, a merged record and a deleted one carry a mark; an ordinary client record carries none
  if (!["lead", "merged", "deleted"].includes(key)) return el("span", { class: "muted", "aria-hidden": "true", text: "—" });
  const def = STATUS[key];
  let text = tr(def.label);
  if (key === "merged" && r.merged_into) text = tr("Merged") + " " + tr("into {id}", { id: r.merged_into });
  return chip(def, text);
}
function ownerCell(r) {
  if (blank(r.client_owner)) return el("span", { class: "muted", text: "—" });
  const kids = [el("span", { text: who(r.client_owner) })];
  if (ownerHasLeft(r.client_owner, r.owner_active)) kids.push(el("span", { class: "left-mark", text: tr("has left") }));
  return el("span", {}, kids);
}
function renderRow(r) {
  const open = () => openCard(r.client_id);
  const name = blank(r.display_name) ? tr("Unnamed record") : r.display_name;
  return el("tr", { tabindex: S.locked ? null : "0", "data-id": r.client_id, "aria-label": tr("Open {id}", { id: r.client_id }) + " — " + name,
    class: [r.review_status === "deleted" || r.review_status === "merged" ? "closed" : "", r.client_id === S.cardId ? "sel" : ""].join(" ").trim() || null,
    onclick: open, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } }, [
    // v14: the name leads; the reference, where the record came from and any
    // marks share one line under it instead of taking two.
    el("td", { class: "col-ref" }, [
      el("div", { class: "nm", text: name }),
      el("div", { class: "ref" }, [
        el("span", { class: "id", text: r.client_id }),
        el("span", { class: "src", text: sourceLine(r) }),
        r.related_party ? chip({ glyph: "◇", tone: "" }, tr("Related"), "dashed") : null,
        r.record_type === "prospect" ? chip({ glyph: "○", tone: "" }, tr("Prospect")) : null,
        r.do_not_contact ? dncChip() : null,
        ...foldedBits(r),
      ]),
    ]),
    el("td", { class: "col-review" }, [statusChip(r)]),
    el("td", { class: "col-abc" }, [r.abc_class ? el("span", { class: "abc", "data-c": r.abc_class, text: r.abc_class }) : el("span", { class: "muted", text: "—" })]),
    el("td", { class: "col-seg", text: trv(r.rfm_segment) }),
    el("td", { class: "col-life", text: trv(r.lifecycle_status) }),
    el("td", { class: "col-owner" }, [ownerCell(r)]),
    el("td", { class: "col-last num", text: fmtDate(r.last_purchase_at) }),
    contactCell(r),
    el("td", { class: "col-spend num", title: fullUZS(r.lifetime_spend_uzs), text: fmtUZS(r.lifetime_spend_uzs) }),
    el("td", { class: "col-meta" }, [
      r.abc_class ? el("span", { text: tr("Class {c}", { c: r.abc_class }) }) : null,
      r.lifecycle_status ? el("span", { text: tr(r.lifecycle_status) }) : null,
      !blank(r.client_owner) ? el("span", {}, [ownerCell(r)]) : null,
      r.last_purchase_at ? el("span", { text: tr("Last {d}", { d: fmtDate(r.last_purchase_at) }) }) : null,
      r.last_contact_on ? el("span", { class: "m-contact", text: tr("Contacted {d}", { d: fmtDate(r.last_contact_on) }) }) : null,
    ]),
  ]);
}
function renderListHost() {
  const host = $("#list-host");
  if (!host) return;
  const headFocus = headFocusKey();
  host.innerHTML = "";
  host.setAttribute("aria-busy", S.loading ? "true" : "false");

  const from = S.total ? S.f.offset + 1 : 0, to = Math.min(S.f.offset + PAGE, S.total);
  host.appendChild(el("div", { class: "listbar", role: "status", "aria-live": "polite" }, S.locked ? [] : [
    el("span", {}, [S.loading ? tr("Loading…") + " " : "", tr("Showing") + " ", el("b", { text: from + "–" + to }), " " + tr("of") + " ", el("b", { text: String(S.total) })]),
    // v14: on a desktop the filter bar's pills say all of this, so the line
    // here keeps to the count. The phone has no pills and still needs it.
    isPhone() ? el("span", { class: "scope", text: describeFilters() }) : null,
    isPhone() && S.f.drill && S.f.drill.label ? el("span", { class: "drill" }, [
      el("span", { class: "muted", text: tr("From insights") + ":" }), el("b", { text: S.f.drill.label }),
      el("button", { type: "button", class: "x", "aria-label": tr("Remove this filter") + ": " + S.f.drill.label, title: tr("Remove this filter"),
        onclick: () => { S.f.drill = null; S.f.offset = 0; renderToolbarValues(); loadList(); }, text: "×" }),
    ]) : null,
    $("#counts-host") ? countsToggle() : null,
  ]));

  const panel = el("div", { class: "panel" });
  if (S.error && !S.locked) {
    panel.appendChild(el("div", { class: "err-box" }, [
      el("p", { text: S.error }),
      el("button", { class: "btn", type: "button", onclick: loadList, text: tr("Try again") }),
    ]));
  } else if (!S.rows.length && !S.locked) {
    panel.appendChild(el("div", { class: "empty" }, [
      el("p", { text: tr("No records match these filters.") }),
      el("button", { class: "btn", type: "button", onclick: resetFilters, text: tr("Clear filters") }),
    ]));
  } else {
    const table = el("table", { class: "clients" + (S.loading ? " loading-list" : "") }, [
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
