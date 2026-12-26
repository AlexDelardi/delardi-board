// Screens of the page that take a few steps to reach, on the invented data of qa/mock.js, in the shape of a state of
// qa/lib/v4tools.cjs ({ name, here, query, tab, pass?, prep?, act }): its open(browser, { tool: "crm", state, lang, w, h })
// takes one of these as it is, and state(name) here gives one by its name. qa/shots.js takes pictures of them; the suite
// reaches every one (qa/reach.js).
// here: what only this state draws (all of them). prep: a change to the stand-in first. tab: the kit tab that must be
// marked (its address; null: none is, a client's page has its own row; cardTab: the tab that is on there). kind: "panel" with its scope for a box over the page.
// More than v4tools reads: touch: on a touch screen (qa/shots.js opens it so); errs: the stand-in answers 500 on purpose;
// refuses: it answers 409 on purpose.
"use strict";

// ---- steps
const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => async (page) => { await page.waitForSelector(sel); await page.evaluate((s) => document.querySelector(s).click(), sel); };
const fill = (sel, text) => (page) => page.fill(sel, text);
const pause = (ms) => (page) => page.waitForTimeout(ms);
const run = (fn, arg) => (page) => page.evaluate(fn, arg);
const steps = (...fns) => async (page, m) => { for (const f of fns) if (f) await f(page, m); };
const rows = wait('#list-host[aria-busy="false"] [data-id]');

// ---- what a state changes in the stand-in
const answers = (fn) => (m) => { const h = m.handle; m.handle = (b) => fn(h, b, m); };
const both = (...preps) => (m) => preps.forEach((p) => p && p(m));
const full = (m) => { m.handle = m.handleFull; };
const paged = answers((h, b) => { const r = h(b); return b.action === "clients" && r[0] === 200 && !b.ids ? [200, { ...r[1], total: 312 }] : r; });
const nobody = answers((h, b) => (b.action === "clients" ? [200, { rows: [], total: 0, limit: 50, offset: 0 }] : h(b)));
const fails = (action, words) => answers((h, b) => (b.action === action ? [500, { error: words }] : h(b)));
const quiet = answers((h, b) => { const r = h(b); return b.action === "cockpit" && r[0] === 200 ? [200, { ...r[1], dates: [], to_contact: [], to_contact_total: 0, follow_ups: [], reservations: [], missed: [] }] : r; });
// one client's answer, changed: patch(document) on a copy
const client = (id, patch) => answers((h, b) => { const r = h(b); if (b.action !== "client" || b.id !== id || r[0] !== 200) return r; const d = JSON.parse(JSON.stringify(r[1])); patch(d); return [200, d]; });
const outcome = (record_state, reason, more) => client("DLD-0003", (d) => {
  Object.assign(d.client, { record_state, state_by: "Zz Rep A.", state_at: "2026-10-02T09:00:00Z", state_reason: reason }, more);
  if (record_state !== "parked") Object.assign(d.queue, { review_status: record_state }, more);
});
const chat = (m) => { m.SUGGESTED["DLD-0002"] = [{ ref: "zz-1", display_name: "Zz Katya", match_basis: "phone_shared", also_suggested_for: ["DLD-0007"], segment: "VIP buyer", last_client_message: "2026-09-09",
  messages_from_client: 12, messages_from_boutique: 19, pos_items: 2, last_pos_purchase: "2026-03-02", pos_brands: ["Zz Aurelle"], pos_revenue_uzs: 61e6, missed_requests: 2, phone: "+998901112233" }]; };

// ---- how a state is written: the list, a view, a client's page
const list = (name, act, more) => ({ name, here: "#list-host > *", prep: full, act: steps(rows, act), tab: "./", ...more });
const view = (query, name, here, more) => ({ name, here, query: "view=" + query, prep: full, act: wait(here), tab: "./?view=" + query, ...more });
// a client's page on one of its tabs; "rich", "bare" and "long" are the stand-in's own three records
const onClient = (id, tab, ...more) => steps(rows, (page, m) => page.evaluate((x) => { openCard(x); }, { rich: m.RICH_ID, bare: m.BARE_ID, long: m.LONG_ID }[id] || id),
  wait('#drawer[aria-busy="false"] .drawer-body[role=tabpanel]'), click(`#drawer .card-tab[data-tab=${tab}]`), wait(`#drawer .card-tab[data-tab=${tab}][aria-selected=true]`), pause(60), ...more);
const card = (name, id, tab, act, more) => ({ name, here: "#card-panel", act: onClient(id, tab || "overview", act), tab: null, cardTab: tab || "overview", ...more });
const form = (edit) => steps(run((e) => startEdit(e), edit), pause(80));
const personal = (group) => steps(run((g) => startPersonal(g, S.card), group), pause(80));
const lookUp = steps(form({ kind: "lookup", ref: "" }), fill("#lookup-ref", "DLD-0002"), run(() => document.querySelector("#lookup-ref").closest("form").requestSubmit()), wait("#merge-reason"));
const adding = (...more) => steps(run(() => openAddClient()), wait("#addwrap .addbox"), ...more);
const ADD = { kind: "panel", scope: "#addwrap .addbox", here: "#addwrap .addbox" };

const STATES = [
  // the list
  list("list-full"),
  list("list-paged", null, { prep: both(full, paged) }),
  list("list-filters-open", steps(run(() => toggleFilters(true)), pause(80)), { kind: "panel", scope: "#filters", here: "#filters" }),
  list("list-pills", steps(run(() => setFilter({ abc_class: "A", contact: "60" })), rows, pause(80))),
  list("list-facet", steps(run(() => { if (innerWidth <= 1100) toggleFilters(true); }), run(() => { [...document.querySelectorAll('.th-filter[data-facet="abc"], .facet-btn[data-facet-btn="abc"], .facet-btn[data-facet-btn="segment"]')].find((b) => b.offsetParent).click(); }), pause(250)), { kind: "panel", scope: "#facet-pop", here: "#facet-pop" }),
  list("list-recent", steps(run(() => { S.recentRows = S.rows.slice(0, 5); document.querySelector("#toolbar input[type=search]").focus(); }), pause(60))),
  list("list-drill", steps(run(() => drill({ segments: ["Cannot lose", "At risk - high value"] }, "Priority win-back list")), rows, pause(80))),
  list("list-shortcut", steps(run(() => setFilter({ quick: "cannot" })), rows, pause(80))),
  list("list-hidden-amounts", steps(run(() => toggleDiscreet()), pause(3300))),
  list("list-toast", steps(run(() => toast(tr("Amounts hidden on this device."))), pause(100))),
  list("list-offline", steps(run(() => netDown()), pause(200))),
  list("list-empty", null, { here: "#list-host .empty", prep: nobody, act: wait("#list-host .empty") }),
  list("list-error", steps(async (page, m) => { fails("clients", "Zz could not load the list.")(m); await page.evaluate(() => loadList()); }, wait("#list-host .err-box")), { here: "#list-host .err-box", errs: true }),
  list("list-loading", steps(run(() => { S.loading = true; renderListHost(); document.querySelector("#list-host").setAttribute("aria-busy", "false"); }), pause(60))),
  list("list-viewer", null, { pass: "viewer" }),
  list("list-rep", null, { pass: "rep" }),
  // adding a client, the download
  list("add", adding(), ADD),
  list("add-errors", adding(fill("#add-dob", "99.99.2020"), fill("#add-phone", "12"), click("#add-ok"), pause(250)), ADD),
  list("add-duplicate", adding(fill("#add-name", "Zz-Соколова Мария Андреевна"), fill("#add-phone", "+998901230000"), pause(700), click("#add-ok"), pause(300)), { ...ADD, refuses: true }),
  list("add-unsaved", adding(fill("#add-name", "Zz Анна"), run(() => closeAddAsk()), pause(200)), { here: ".kit-confirm" }),
  list("export", steps(run(() => openExport()), wait("#expwrap .addbox")), { kind: "panel", scope: "#expwrap .addbox", here: "#expwrap .addbox" }),
  // the Cockpit
  view("cockpit", "cockpit-rep", "#cockpit-host .ck-card", { pass: "rep" }),
  view("cockpit", "cockpit-manager", "#cockpit-host .ck-card", { pass: "manager" }),
  view("cockpit", "cockpit-pick", "#ck-none"),
  view("cockpit", "cockpit-none", "#ck-none", { pass: "viewer" }),
  view("cockpit", "cockpit-empty", "#cockpit-host .ck-card", { pass: "rep", prep: both(full, quiet) }),
  view("cockpit", "cockpit-error", "#cockpit-host .err-box", { pass: "rep", prep: fails("cockpit", "Zz could not load."), errs: true }),
  // Insights
  view("insights", "insights-full", "#ins-host .icard"),
  view("insights", "insights-numbers", "#ins-host .icard", { act: steps(wait("#ins-host .icard"), run(() => document.querySelectorAll("details.numbers").forEach((d) => { d.open = true; })), pause(80)) }),
  view("insights", "insights-error", "#ins-host .err-box", { prep: fails("insights", "Zz could not load."), errs: true }),
  // a client's page: its tabs
  card("client-overview-rich", "rich"),
  card("client-full-record", "rich", "overview", steps(click(".ov-more-btn"), wait("#ov-more"))),
  card("client-long-names", "long", "overview", null, { prep: full }),
  card("client-long-names-details", "long", "cleanup", null, { prep: full }),
  card("client-bare", "bare"),
  card("client-purchases-rich", "rich", "purchases"),
  card("client-purchases-category", "DLD-0001", "purchases", steps(run(() => { S.purView = "category"; renderDrawer(); }), pause(60))),
  card("client-purchases-none", "bare", "purchases"),
  card("client-reservations-rich", "rich", "reservations"),
  card("client-reservations-none", "bare", "reservations"),
  card("client-history-rich", "rich", "history"),
  card("client-history-none", "bare", "history"),
  card("client-details-rich", "rich", "cleanup"),
  card("client-details-bare", "bare", "cleanup"),
  // ... and what it may be
  card("client-dnc", "DLD-0006"),
  card("client-viewer", "rich", "overview", null, { pass: "viewer" }),
  card("client-viewer-details", "rich", "cleanup", null, { pass: "viewer" }),
  card("client-set-aside", "DLD-0003", "cleanup", null, { prep: outcome("parked", "client not reachable") }),
  card("client-deleted", "DLD-0003", "cleanup", null, { prep: outcome("deleted", "test entry") }),
  card("client-merged", "DLD-0003", "cleanup", null, { prep: outcome("merged", null, { merged_into: "DLD-0001" }) }),
  card("client-suggested-chat", "DLD-0002", "cleanup", null, { prep: chat }),
  { ...card("client-error"), here: "#drawer .err-box", errs: true, act: steps(rows, async (page, m) => { fails("client", "Zz could not load the record.")(m); await page.evaluate(() => { openCard("DLD-0001"); }); }, wait("#drawer .err-box")) },
  // ... and its forms
  card("client-edit-name", "DLD-0001", "cleanup", form({ kind: "field", field: "name", source: "value", value: "", basis: "client" })),
  card("client-edit-phone", "DLD-0001", "cleanup", steps(click('#drawer tr[data-row="phone"] td.st button'), pause(80))),
  card("client-park", "DLD-0001", "cleanup", form({ kind: "park", reason: "" })),
  card("client-delete", "bare", "cleanup", form({ kind: "delete", reason: "" })),
  card("client-lookup", "DLD-0001", "cleanup", form({ kind: "lookup", ref: "" })),
  card("client-merge", "DLD-0001", "cleanup", steps(lookUp, pause(60))),
  card("client-merge-confirm", "DLD-0001", "cleanup", steps(lookUp, pause(250), run(() => document.querySelector("#merge-reason").closest("form").requestSubmit()), wait(".kit-confirm"), pause(60))),
  card("client-owner", "DLD-0001", "overview", form({ kind: "owner", owner: "", reason: "" })),
  card("client-contact-prefs", "DLD-0001", "overview", form({ kind: "contact", dnc: false, note: "", ref: "" })),
  card("client-log-contact", "rich", "overview", steps(run(() => logContactFromFoot()), pause(80))),
  card("client-log-error", "rich", "overview", steps(run(() => logContactFromFoot()), pause(80), run(() => document.querySelector(".ct-form").requestSubmit()), pause(120))),
  card("client-note", "rich", "overview", steps(run(() => addNoteFromFoot()), pause(80))),
  card("client-note-unsaved", "rich", "overview", steps(run(() => addNoteFromFoot()), pause(80), fill("#note-text", "Zz typed"), run(() => cardBack()), pause(250)), { here: ".kit-confirm" }),
  card("client-sizes", "rich", "overview", personal("sizes")),
  card("client-prefs", "rich", "overview", personal("prefs")),
  card("client-about", "rich", "overview", personal("about")),
  card("client-date", "rich", "overview", form({ kind: "impdate", dkind: "", label: "", text: "" })),
];
const state = (name) => { const s = STATES.find((x) => x.name === name); if (!s) throw new Error("qa/states.js has no state " + name); return s; };
// the same on a touch screen
const touch = (name, of) => ({ ...state(of), name, touch: true });
STATES.push(touch("list-ipad", "list-full"), touch("client-ipad", "client-overview-rich"), touch("insights-ipad", "insights-full"), touch("cockpit-ipad", "cockpit-rep"));

module.exports = STATES;
module.exports.state = state;
