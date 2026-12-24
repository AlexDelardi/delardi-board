// Screens of the page that take a few steps to reach, on the invented data of qa/mock.js, in the shape of a state of
// qa/lib/v4tools.cjs ({ name, here, hash, tab, act, prep? }): its open(browser, { tool: "inventory", state, lang, w, h })
// takes one of these as it is. qa/shots.js takes pictures of them; the suite reaches every one (shell.js, "states").
// here: what only this state draws (all of them). tab: the tab that is marked; null: none, as on a piece's page.
"use strict";
const path = require("path");
const FX = (n) => path.join(__dirname, "fixtures", n);

const wait = (sel) => (page) => page.waitForSelector(sel);
const click = (sel) => async (page) => { await page.waitForSelector(sel); await page.evaluate((s) => document.querySelector(s).click(), sel); };
const steps = (...fns) => async (page, m) => { for (const f of fns) await f(page, m); };
const rows = wait("#rows tr.prow");
const upload = (file) => async (page) => { await page.waitForSelector("#imp-file", { state: "attached" }); await page.setInputFiles("#imp-file", FX(file)); await page.waitForSelector("#imp-rows, #imp-err"); };
// The page of the first piece in this state (pred: a further condition).
const piece = (state, pred) => async (page, m) => {
  const p = m.pieces.find((x) => x.state === state && (!pred || pred(x, m)));
  if (!p) throw new Error("the mock has no such piece: " + state);
  await page.evaluate((id) => { openPiece(id); }, p.piece_id);
  await page.waitForSelector("#piece-page #pc-title");
};
// The first two pieces in transit get temporary numbers and the same design, as a file without serials leaves them.
function noSerial(m) {
  const [a, b] = m.pieces.filter((x) => x.state === "in_transit");
  Object.assign(a, { serial: "T-000123", serial_pending: true, barcode: null });
  Object.assign(b, { serial: "T-000124", serial_pending: true, barcode: null, brand: a.brand, article: a.article, model_name: a.model_name, category: a.category, size: a.size, colour: a.colour });
}
const editor = steps(click("#pc-editor-switch"), wait("#pc-editor-band"), wait("#pe-size"));
const training = steps(rows, click("#train-toggle"), wait("#train-band"), wait("#rows tr.prow"), (page) => page.waitForFunction(() => S.training && !S.listBusy && (S.facets.stores || []).length > 0));
const trainPiece = (state) => async (page) => { await page.evaluate((s) => { openPiece(S.list.rows.find((r) => r.state === s).piece_id); }, state); await page.waitForSelector("#piece-page #pc-title"); };

const list = (name, here, act, more) => Object.assign({ name, here, hash: "#/pieces", tab: "#/pieces", act: act ? steps(rows, act) : rows }, more);
const onPiece = (name, here, act) => ({ name, here, hash: "#/pieces", tab: null, act: steps(rows, act) });
const onImport = (name, here, act) => ({ name, here, hash: "#/import", tab: "#/import", act });

module.exports = [
  // the list
  list("pieces-filtered", ["#f-clear", "#rows tr.prow"], async (page) => { await page.selectOption("#f-brand", "Zz Jeweller", { force: true }); await page.click('#totals .tot[data-state="in_stock"]'); await page.waitForFunction(() => !S.listBusy && S.list.rows.every((r) => r.state === "in_stock")); }),
  list("pieces-none", "#rows tr.empty", async (page) => { await page.fill("#f-q", "zz nothing like it"); await page.waitForSelector("#rows tr.empty"); }),
  list("pieces-checklist", ["#facet-pop .fp-row", "#facet-pop .fp-actions"], steps(click('.th-filter[data-facet="state"]'), wait("#facet-pop .fp-actions"))),
  list("pieces-more", ["#filters-panel #fl-show", "#filters-panel #fl-sort"], steps(click("#f-more"), wait("#fl-show"))),
  list("pieces-totals", "#totals-box tbody tr", steps(click("#totals-open"), wait("#totals-box"))),
  // pieces in transit without their serial: a temporary number each, two alike (the same design and size)
  list("pieces-no-serial", "#rows tr.prow", async (page) => { await page.click('#totals .tot[data-state="in_transit"]'); await page.waitForFunction(() => !S.listBusy && S.list.rows.length > 1 && S.list.rows.every((r) => r.state === "in_transit")); }, { prep: noSerial }),
  // Review and Colibri
  { name: "review-answer", here: ["#rv-rows tr.rrow.open", "#rv-form"], hash: "#/review", tab: "#/review", act: steps(click('#rv-rows tr.rrow button[data-answer="damaged"]'), wait("#rv-form")) },
  { name: "review-none", here: "#rv-empty", hash: "#/review", tab: "#/review", prep: (m) => { m.reviews.length = 0; }, act: wait("#rv-empty") },
  { name: "review-same", here: ["#sd-host .sd-q", "#sd-lately"], hash: "#/review", tab: "#/review", prep: (m) => { m.askSame(); }, act: steps(wait("#sd-host .sd-q"), (page) => page.evaluate(() => document.querySelector("#sd-title").scrollIntoView({ block: "center" }))) },
  { name: "review-same-only", here: "#sd-host .sd-q", hash: "#/review", tab: "#/review", prep: (m) => { m.reviews.length = 0; m.askSame(); }, act: wait("#sd-host .sd-q") },
  { name: "colibri-selected", here: ["#df-rows tr", "#df-take-sel"], hash: "#/colibri", tab: "#/colibri", act: steps(click("#df-rows input[data-diff]"), wait("#df-take-sel")) },
  // the piece page
  onPiece("piece-sold", ["#pc-title", "#pc-sales"], piece("sold")),
  onPiece("piece-transit", ["#pc-title", "#pc-arrive"], piece("in_transit")),
  Object.assign(onPiece("piece-no-serial", ["#pc-title", "#pc-arrive"], piece("in_transit", (p) => p.serial_pending)), { prep: noSerial }),
  onPiece("piece-damaged", ["#pc-title", "#pc-hold"], piece("damaged")),
  onPiece("piece-held", ["#pc-title", "#pc-hold"], piece("reserved")),
  onPiece("piece-colibri", "#pc-colibri, #pc-colibri-none", steps(piece("in_stock"), click("#pc-tab-colibri"), wait("#pc-colibri, #pc-colibri-none"))),
  onPiece("piece-origin", "#pc-origin", steps(piece("in_stock"), click("#pc-tab-origin"), wait("#pc-origin"))),
  onPiece("piece-reserve", ["#pc-form", "#piece-page .pc-form-foot"], steps(piece("in_stock"), click('#pc-actions [data-act="reserved"]'), wait("#pc-form"))),
  onPiece("piece-bookout", ["#pc-form", "#piece-page .pc-form-foot"], steps(piece("in_stock"), click('#pc-actions [data-act="booked_out"]'), wait("#pc-form"))),
  onPiece("piece-arrive", "#piece-page .pc-form-foot", steps(piece("in_transit"), click('#pc-arrive [data-act="arrive"]'), wait("#piece-page .pc-form-foot"))),
  onPiece("piece-edit-form", ["#pc-editor-band", "#pe-size"], steps(piece("in_stock"), editor)),
  onPiece("piece-edit-typed", ["#pc-editor-band", "#pe-size"], steps(piece("in_stock"), editor, (page) => page.fill("#pe-size", "Zz 9"))),
  onPiece("piece-reserve-ask", ".kit-confirm", steps(piece("in_stock"), click('#pc-actions [data-act="reserved"]'), wait("#pc-form"), click('#pc-form button[type="submit"]'), wait(".kit-confirm"))),
  // Import
  onImport("import-preview", ["#imp-rows tbody tr", "#imp-apply"], upload("upload_ok.xlsx")),
  onImport("import-new", ["#imp-rows tr.imp-create", "#imp-apply"], upload("upload_new.xlsx")),
  onImport("import-errors", ["#imp-rows tr.imp-error", "#imp-blocked"], upload("upload_errors.xlsx")),
  onImport("import-refused", "#imp-err", upload("not_a_workbook.xlsx")),
  onImport("import-waiting", "#imp-waiting-rows tbody tr", steps(upload("upload_ok.xlsx"), click("#imp-apply"), wait(".kit-confirm [data-kit-ok]"), (page) => page.waitForTimeout(350), click(".kit-confirm [data-kit-ok]"), wait("#imp-waiting-rows tbody tr"))),
  // Training
  { name: "training-piece", here: ["#train-band", "#pc-title"], hash: "#/pieces", tab: null, act: steps(training, trainPiece("in_stock")) },
  { name: "training-transfer", here: ["#train-band", "#piece-page .pc-form-foot"], hash: "#/pieces", tab: null, act: steps(training, trainPiece("in_stock"), click('#pc-actions [data-act="transfer"]'), wait("#piece-page .pc-form-foot")) },
];
