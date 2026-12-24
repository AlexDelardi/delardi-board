/* ===========================================================================
   The CRM's own menu on a phone (#nav): Filters, or a swipe in from the left edge. It holds the views, the filters, the
   language and the amounts switch. In a file of its own, to go when the kit's menu and the list's filter panel have it all.
   ========================================================================= */
Object.assign(RU, {
  "Menu": "Меню",
  "Close the menu": "Закрыть меню",
  "Settings": "Настройки",
  "Language": "Язык",
  "Signed in as {name}": "Вход: {name}",
});
function langSwitch() {
  return el("div", { class: "lang", role: "group", "aria-label": tr("Language") }, ["en", "ru"].map((l) =>
    el("button", { type: "button", lang: l, "aria-pressed": LANG === l ? "true" : "false",
      onclick: () => { if (LANG !== l) setLang(l); }, text: l.toUpperCase() })));
}
function openNav(section) {
  if (S.locked || S.navOpen) return;
  S.navOpen = true;
  S.navFocus = document.activeElement;
  pushOverlay("menu");
  renderNav();
  const d = $("#nav");
  d.classList.add("open"); d.setAttribute("aria-hidden", "false");
  $("#nav-scrim").classList.add("open");
  const target = section && d.querySelector('[data-section="' + section + '"]');
  if (target) { target.scrollIntoView({ block: "start" }); const f = target.querySelector("select, button"); if (f) f.focus(); }
  else { const c = d.querySelector(".nav-close"); if (c) c.focus(); }
}
function closeNav(fromHistory, then) {
  if (!S.navOpen) { if (then) then(); return; }
  S.navOpen = false; S.navFacet = null;
  const d = $("#nav");
  d.classList.remove("open"); d.setAttribute("aria-hidden", "true");
  $("#nav-scrim").classList.remove("open");
  if (!fromHistory) popOverlay("menu", then); else if (then) then();
  const back = S.navFocus && document.contains(S.navFocus) ? S.navFocus : null;
  if (back && !S.cardId) back.focus();
}
function navRow(label, current, onclick, extra) {
  return el("button", { type: "button", class: "nav-row", "aria-current": current ? "page" : null, onclick },
    [el("span", { text: label }), extra || null]);
}
function renderNav() {
  const d = $("#nav");
  if (!d) return;
  d.innerHTML = "";
  if (!S.navOpen) return;
  const go = (v) => closeNav(false, () => viewGo(v));
  const tx = (list) => list.map(([v, t]) => [v, tr(t)]);
  const sections = [
    el("div", { class: "nav-section", "data-section": "views" }, [
      el("h3", { text: tr("Views") }),
      el("div", { class: "nav-list" }, viewList().map((t) => navRow(t.label, t.current, () => go(t.view)))
        .concat(canAdd() ? [navRow("+ " + tr("Add a client"), false, () => closeNav(false, openAddClient))] : [])
        .concat(canExport() ? [navRow("⤓ " + tr("Download .xlsx"), false, () => closeNav(false, () => openExport()))] : [])),
    ]),
  ];
  if (S.view === "clients" && S.navFacet) {
    sections.length = 0;                                  // a checklist takes the menu until Back
    sections.push(navFacetSection());
  } else if (S.view === "clients") {
    sections.push(el("div", { class: "nav-section", "data-section": "filters" }, [
      el("h3", { text: tr("Sort and filter") }),
      el("div", { class: "nav-filters" }, [
        selectField(tr("Sort"), "sort", sortOptions()),
        selectField(tr("Status"), "status", withMulti("status", tx(STATUS_OPTIONS))),
        selectField(tr("Owner"), "owner", withMulti("owner", ownerOptions())),
        selectField(tr("Records"), "type", tx(TYPES)),
        selectField(tr("ABC"), "abc_class", withMulti("abc_class", [["", tr("Any class")], ["A", "A"], ["B", "B"], ["C", "C"]])),
        selectField(tr("Lifecycle"), "lifecycle_status", withMulti("lifecycle_status", [["", tr("Any")]].concat(LIFECYCLES.map((l) => [l, tr(l)])))),
        selectField(tr("Not contacted"), "contact", tx(CONTACT_FILTER)),
        navFacetRows(),
        el("button", { class: "btn", type: "button", onclick: () => { resetFilters(); renderNav(); }, text: tr("Reset") }),
      ]),
    ]));
  }
  if (!S.navFacet) sections.push(el("div", { class: "nav-section", "data-section": "settings" }, [
    el("h3", { text: tr("Settings") }),
    el("div", { class: "nav-list" }, [
      el("div", { class: "nav-row static" }, [el("span", { text: tr("Language") }), langSwitch()]),
      navRow(tr(S.discreet ? "Show amounts" : "Hide amounts"), false, toggleDiscreet, eyeIcon(S.discreet)),
      // the tools are in the kit's menu (the bar's burger), not here
    ]),
  ]));
  d.append(
    el("div", { class: "nav-head" }, [
      el("h2", { text: tr("Menu") }),
      el("button", { class: "btn subtle icon-btn nav-close", type: "button", "aria-label": tr("Close the menu"),
        onclick: () => closeNav(), text: "×" }),
    ]),
    el("div", { class: "nav-body" }, sections),
    el("div", { class: "nav-foot" }, [
      el("span", { class: "muted", text: tr("Signed in as {name}", { name: S.session ? S.session.name : "" }) +
        " · " + (canEdit() ? tr("can edit") : tr("view only")) }),
      el("button", { class: "btn", type: "button", onclick: () => closeNav(false, lockNow), text: tr("Lock") }),
    ]),
  );
}
// A swipe in from the left edge opens the menu, a swipe left closes it. On All
// clients the list's bar has Add a client and a Filters button that opens this
// menu too (Download .xlsx is in it). The views, the language and the amounts
// switch are also in the kit's menu; Add a client and Download .xlsx are not, so
// on Cockpit and Insights the way to them without the gesture is through All
// clients.
(function edgeSwipe() {
  const EDGE = 24, MIN = 60, DRIFT = 60;
  let x0 = null, y0 = null, mode = null;
  document.addEventListener("touchstart", (e) => {
    if (!isPhone() || S.locked || S.cardId || e.touches.length !== 1) { mode = null; return; }
    const t = e.touches[0];
    if (S.navOpen) { x0 = t.clientX; y0 = t.clientY; mode = "close"; }
    else if (t.clientX <= EDGE) { x0 = t.clientX; y0 = t.clientY; mode = "open"; }
    else mode = null;
  }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (!mode || x0 === null) { mode = null; return; }
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = Math.abs(t.clientY - y0);
    if (dy < DRIFT) {
      if (mode === "open" && dx > MIN) openNav();
      if (mode === "close" && dx < -MIN) closeNav();
    }
    mode = null; x0 = null;
  }, { passive: true });
})();
$("#nav-scrim").addEventListener("click", () => closeNav());
