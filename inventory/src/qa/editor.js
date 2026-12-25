// Editor mode on the piece page: status, details, photos, their questions, and the typing it asks about.
// One of the files qa/test.js runs; alone:  node qa/test.js editor
const { fs, path, mock, SHOTS, check, norm, CF, yes, no, cfInfo, rowsAre, setup, gates, handedOver, settled, rowCount,
  toList, shot, pieceOf, openId, actionLabels, trainOn, money } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------- Editor mode: status by hand and field corrections
  await run("piece page: Editor mode", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const tp = pieceOf("in_stock", (p) => p.colour === "WG" && p.barcode);
    const other = pieceOf("in_stock", (p) => p !== tp && p.brand === tp.brand && p.colour === "RG" && p.price_uzs && p.barcode);
    await openId(page, tp.piece_id);
    check("editor: the switch shows with the edit right, off at the start", (await page.textContent("#pc-editor-switch")).trim() === "Editor mode" && !(await page.$("#pc-editor-band")) && !(await page.$("#pc-edit-state")) && !(await page.$("#pc-edit-fields")));
    check("editor: S.editor starts false", await page.evaluate(() => S.editor === false));
    await page.click("#pc-editor-switch");
    check("editor: on shows the band and both blocks", /^Editor mode\. Changes are recorded under your name\.$/.test(await page.textContent("#pc-editor-band")) && !!(await page.$("#pc-edit-state")) && !!(await page.$("#pc-edit-fields")));
    check("editor: the normal buttons stay", (await actionLabels(page)).join() === "Reserve,Marketing,Damaged");
    check("editor: the statuses offered exclude the current one", (await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).join() === ",in_transit,reserved,booked_out,damaged,not_received");
    check("editor: the status words are the page's own", (await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Choose…,In transit,Reserved,Marketing,Damaged,Not received");
    // a status change needs a note
    let n0 = editCalls("edit_state").length;
    await page.selectOption("#pe-state", "damaged");
    await page.click("#pe-state-submit");
    check("editor status: no note shows the error and sends nothing", (await page.textContent("#pe-state-err")).trim() === "Write why the status is changed." && editCalls("edit_state").length === n0 && await page.$eval("#pe-note", (n) => n.getAttribute("aria-invalid") === "true"));
    await page.selectOption("#pe-state", "reserved");
    check("editor status: Reserved asks for the client and the date", !!(await page.$("#pe-client")) && !!(await page.$("#pe-until")));
    await page.selectOption("#pe-state", "damaged");
    check("editor status: Damaged asks for neither", !(await page.$("#pe-client")) && !(await page.$("#pe-until")));
    await page.fill("#pe-note", "Counted by hand");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    const c1 = editCalls("edit_state").pop();
    check("editor status: edit_state sent with the state and the note, the page redrawn from the answer", c1.piece_id === tp.piece_id && c1.state === "damaged" && c1.note === "Counted by hand" && !("client_id" in c1) && tp.state === "damaged"
      && /Counted by hand/.test(await page.textContent("#pc-history li:first-child")) && !!(await page.$("#pc-editor-band")), JSON.stringify(c1));
    check("editor status: the new status is not offered again, the old one is", (await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).includes("in_stock") && !(await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).includes("damaged"));
    await page.selectOption("#pe-state", "reserved");
    await page.fill("#pe-client", "dld-9001");
    await page.fill("#pe-until", "2026-12-24");
    await page.fill("#pe-note", "Held for the client");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    const c2 = editCalls("edit_state").pop();
    check("editor status: client and until are sent for Reserved", c2.client_id === "dld-9001" && c2.until === "2026-12-24", JSON.stringify(c2));
    // a refusal shows in its block
    await page.selectOption("#pe-state", "booked_out");
    await page.fill("#pe-client", "DLD-0000");
    await page.fill("#pe-note", "x");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /No client with that reference/.test((document.querySelector("#pe-state-err") || {}).textContent || ""));
    check("editor status: a 409 is shown in the Status block", !!(await page.$("#pc-edit-state #pe-state-err:not([hidden])")));
    // field corrections (the refused status is still typed: the question, answered Leave)
    await openId(page, other.piece_id, true);
    check("editor: the switch survives opening another piece", !!(await page.$("#pc-editor-band")) && !!(await page.$("#pc-edit-fields")));
    check("editor fields: the inputs start with the piece's values", await page.$eval("#pe-serial", (n) => n.value) === other.serial && await page.$eval("#pe-barcode", (n) => n.value) === other.barcode
      && await page.$eval("#pe-price", (n) => n.value) === money(other.price_uzs));
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length >= 3);
    check("editor fields: the colour select comes from edit_options, with the piece's colour chosen", editCalls("edit_options").length >= 1 && (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "White gold,Yellow gold,Rose gold"
      && await page.$eval("#pe-colour", (n) => n.value) === "ZV-" + other.colour);
    n0 = editCalls("edit_piece").length;
    await page.click("#pe-fields-submit");
    check("editor fields: nothing changed sends nothing and says so", editCalls("edit_piece").length === n0 && (await page.textContent("#pe-fields-err")).trim() === "Nothing to change.");
    await page.fill("#pe-barcode", "ZZ-NEW-BARCODE");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-NEW-BARCODE/.test(document.querySelector("#pc-facts").textContent));
    const c3 = editCalls("edit_piece").pop();
    check("editor fields: only the edited field is sent", JSON.stringify(c3.fields) === JSON.stringify({ barcode: "ZZ-NEW-BARCODE" }) && c3.piece_id === other.piece_id, JSON.stringify(c3));
    const line = norm(await page.textContent("#pc-history li:first-child"));
    check("history: the correction shows as a line with the person and date", /^.*Barcode: \d+ → ZZ-NEW-BARCODE/.test(line) && /Stock Manager/.test(line), line);
    check("history: the change line sits in the History list, merged by time", (await page.$$eval("#pc-history li", (ns) => ns.length)) === 2 && (await page.$$eval("#pc-history li.pc-change", (ns) => ns.length)) === 1 && /Barcode:/.test(await page.textContent("#pc-history li:first-child")) && !!(await page.$("#pc-changes")));
    check("history: a change that is not manual is not shown", await page.evaluate(() => { const d = JSON.parse(JSON.stringify(S.pc.d)); d.changes.push({ at: "2026-01-01T00:00:00Z", field: "price", old_value: "1", new_value: "2", source: "colibri", actor: null }); return historyNodes(d).length === 2; }));
    check("history: photo actions read as words, in both languages, with no arrow", await page.evaluate(() => {
      const d = JSON.parse(JSON.stringify(S.pc.d)); const at = "2026-01-02T00:00:00Z"; d.events = [];
      d.changes = [{ at, field: "photo", old_value: null, new_value: "added", source: "manual", actor: "ZZ Editor" },
        { at, field: "photo", old_value: null, new_value: "main", source: "manual", actor: "ZZ Editor" },
        { at, field: "photo", old_value: "removed", new_value: null, source: "manual", actor: "ZZ Editor" }];
      const t = () => historyNodes(d).map((n) => n.querySelector(".ev-move").textContent.trim());
      const en = t(); const was = LANG; LANG = "ru"; const ru = t(); LANG = was;
      return en.join("|") === "Photo added|Main photo changed|Photo removed" && ru.join("|") === "Фото добавлено|Главное фото изменено|Фото удалено";
    }));
    // empty clears; serial cannot be emptied; a number for the price; colour and a date
    await page.fill("#pe-barcode", "");
    await page.fill("#pe-serial", "");
    await page.fill("#pe-price", "7000.5");
    await page.click("#pe-fields-submit");
    check("editor fields: a price that is not a whole number is refused on the page", (await page.textContent("#pe-fields-err")).trim() === "The price must be a whole number of soums." && editCalls("edit_piece").pop() === c3);
    await page.fill("#pe-price", "7 000 000");
    await page.selectOption("#pe-colour", "ZV-YG");
    await page.fill("#pe-arrived", "2026-11-20");
    await page.click("#pe-fields-submit");
    if (Math.abs(7000000 - other.price_uzs) * 10 > other.price_uzs * 3) await yes(page);   // a change of more than 30% asks first
    await page.waitForFunction(() => /Yellow|YG/.test(document.querySelector("#pc-facts").textContent));
    const c4 = editCalls("edit_piece").pop();
    check("editor fields: an emptied input sends null, an emptied serial is not sent, the price is a number", JSON.stringify(c4.fields) === JSON.stringify({ barcode: null, price_uzs: 7000000, arrived_on: "2026-11-20", variant_id: "ZV-YG" }), JSON.stringify(c4.fields));
    check("history: price lines use the money format", /Price: .* → 7 000 000/.test(norm(await page.textContent("#pc-history"))) || /Price: .*7[\s ]000[\s ]000/.test(await page.textContent("#pc-history")));
    check("history: an empty new value shows as a dash", /Barcode: ZZ-NEW-BARCODE → —/.test(norm(await page.textContent("#pc-history"))));
    // a refusal of the serial uses the arrive wording
    const clash = pieceOf("in_stock", (p) => p !== other && p.brand === other.brand);
    await page.fill("#pe-serial", clash.serial);
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /already on another piece/.test((document.querySelector("#pe-fields-err") || {}).textContent || ""));
    check("editor fields: a 409 is shown in the Correct details block, in the page's words", (await page.textContent("#pe-fields-err")).trim() === "This serial number is already on another piece." && !!(await page.$("#pc-edit-fields #pe-fields-err:not([hidden])")));
    // design: search, pick, save
    await page.fill("#pe-serial", other.serial);
    const find = await page.evaluate(() => { const q = document.querySelector("#pe-design-q"), i = q.parentElement.querySelector("svg"), b = q.getBoundingClientRect(), r = i && i.getBoundingClientRect(), go = document.querySelector("#pe-design-go").getBoundingClientRect();
      return { icon: !!r && r.width === 20 && r.left > b.left && r.right <= b.left + 40 && Math.abs((r.top + r.bottom) / 2 - (b.top + b.bottom) / 2) <= 2, room: parseFloat(getComputedStyle(q).paddingLeft) >= 40, wide: b.width > 200 && Math.abs(go.top - b.top) < 2 && go.left > b.right }; });
    check("editor design: Find a design has the magnifier, its text beside it, Search in the same row", find.icon && find.room && find.wide, JSON.stringify(find));
    await page.fill("#pe-design-q", "zz-");
    await page.click("#pe-design-go");
    await page.waitForSelector("#pe-design option[value^='ZM-']", { state: "attached" });
    check("editor design: the search asks edit_options with the text", editCalls("edit_options").pop().q === "zz-" && (await page.$$eval("#pe-design option[value^='ZM-']", (ns) => ns.length)) >= 2);
    const dsgs = (await page.$$eval("#pe-design option[value^='ZM-']", (ns) => ns.map((n) => n.value))).filter((v) => v !== other.model_id);
    const multi = dsgs.find((v) => !/[13579]$/.test(v)), single = dsgs.find((v) => /[13579]$/.test(v));
    await page.selectOption("#pe-design", multi);
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length === 4 && !document.querySelector("#pe-colour").disabled);
    check("editor design: a chosen design asks for its colours (edit_options with model_id) and fills the colour select", editCalls("edit_options").pop().model_id === multi
      && (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Choose the colour,White gold,Yellow gold,Rose gold" && await page.$eval("#pe-colour", (n) => n.value) === "");
    n0 = editCalls("edit_piece").length;
    await page.click("#pe-fields-submit");
    check("editor design: several colours and none chosen sends nothing and says so, in the block", editCalls("edit_piece").length === n0 && (await page.textContent("#pe-fields-err")).trim() === "Choose the colour." && !!(await page.$("#pc-edit-fields #pe-fields-err:not([hidden])")));
    await page.selectOption("#pe-design", single);
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length === 1 && !document.querySelector("#pe-colour").disabled);
    check("editor design: a design with one colour has it chosen", await page.$eval("#pe-colour", (n) => n.value) === "ZV-WG");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-EDT-NONE|ZZ-[A-Z]{2}-/.test(document.querySelector("#pc-facts").textContent) && !document.querySelector("#pe-design"));
    const c5 = editCalls("edit_piece").pop();
    check("editor design: model_id and variant_id are sent together, and the page is redrawn", c5.fields.model_id === single && c5.fields.variant_id === "ZV-WG" && Object.keys(c5.fields).length === 2 && other.model_id === single && other.variant_id === "ZV-WG", JSON.stringify(c5));
    check("history: the design and colour changes show the article and the colour code, not ids", /Design: ZZ-[A-Z]{2}-\d+ → ZZ-[A-Z]{2}-\d+/.test(await page.textContent("#pc-history")) && /Colour: [A-Z]{2} → [A-Z]{2}/.test(await page.textContent("#pc-history")) && !/ZV-|ZM-/.test(await page.textContent("#pc-history")), await page.textContent("#pc-history"));
    // a piece that is sold: three inputs, no Status block
    const sold = pieceOf("sold");
    await openId(page, sold.piece_id);
    check("editor sold: no Status block, and only barcode, size and colour", !(await page.$("#pc-edit-state")) && (await page.$$eval("#pc-edit-fields input, #pc-edit-fields select", (ns) => ns.map((n) => n.id))).join() === "pe-barcode,pe-size,pe-colour", (await page.$$eval("#pc-edit-fields input, #pc-edit-fields select", (ns) => ns.map((n) => n.id))).join());
    await page.fill("#pe-size", "ZZ-58");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-58/.test(document.querySelector("#pc-facts").textContent));
    check("editor sold: only the size is sent", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ size: "ZZ-58" }));
    check("editor: no script errors", errors.length === 0, errors.join(" | "));
    // switch off
    await page.click("#pc-editor-switch");
    check("editor: off removes the band and the blocks", !(await page.$("#pc-editor-band")) && !(await page.$("#pc-edit-state")) && !(await page.$("#pc-edit-fields")));
    await page.click("#pc-editor-switch");
    // Russian
    await page.evaluate(() => setLang("ru"));
    const ru = await page.evaluate(() => [document.querySelector("#pc-editor-switch").textContent, document.querySelector("#pc-editor-band").textContent, document.querySelector("#pc-edit-fields h2").textContent].join("|"));
    check("editor RU: the switch, the band and the block heading are in Russian", !/[A-Za-z]{4}/.test(ru), ru);
    await page.evaluate(() => setLang("en"));
    const src = fs.readFileSync(path.join(__dirname, "..", "editor.js"), "utf8");
    const words = [...new Set([...src.matchAll(/\btr\("([^"]+)"/g)].map((m) => m[1]))];
    const missing = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), words);
    const labels = await page.evaluate(() => Object.values(ED_FIELD).concat(Object.values(ED_CHANGE), ["Colour", "Design"]));
    const missing2 = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), labels);
    check("editor RU: every new English string has its Russian pair", words.length > 10 && missing.length === 0 && missing2.length === 0, missing.concat(missing2).join(" | "));
    await ctx.close();
    // a reload: off again, and nothing in storage
    const r = await setup(browser, { width: 1024, height: 768 });
    await settled(r.page);
    await openId(r.page, tp.piece_id);
    check("editor: after a reload it is off, and never stored", await r.page.evaluate(() => S.editor === false && !/editor/i.test(JSON.stringify(Object.entries(localStorage)) + JSON.stringify(Object.entries(sessionStorage)))) && !(await r.page.$("#pc-editor-band")));
    await r.ctx.close();
    // no edit right: no switch; training: no switch
    const t = await setup(browser, { width: 1024, height: 768 }, { pass: "nocrm" });
    await settled(t.page);
    await openId(t.page, tp.piece_id);
    check("editor rights: no switch without the edit right", !(await t.page.$("#pc-editor-switch")) && !(await t.page.$("#pc-edit-state")));
    check("editor rights: the API refuses the actions without the edit right", ["edit_state", "edit_piece", "edit_options"].every((a) => mock.handle({ action: a, token: mock.signIn("nocrm").token, piece_id: tp.piece_id, state: "damaged", note: "x", fields: { size: "1" } })[0] === 403));
    await t.ctx.close();
    const tr2 = await setup(browser, { width: 1024, height: 768 });
    await settled(tr2.page);
    await trainOn(tr2.page);
    await openId(tr2.page, mock.trainPieces[0].piece_id);
    check("editor rights: no switch in training", !(await tr2.page.$("#pc-editor-switch")));
    await tr2.ctx.close();
  });

  await run("piece page: Editor mode, arrival document", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const dp = pieceOf("in_stock", (p) => p.shipment && p.arrived && p.barcode);
    const np = pieceOf("in_stock", (p) => p !== dp && p.shipment && p.arrived && p.barcode);
    dp.arrival_doc = true;
    await openId(page, dp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pe-shipment");
    check("editor arrival: a piece with an arrival document shows no Arrival date field", !(await page.$("#pe-arrived")) && !!(await page.$("#pe-shipped")));
    await page.fill("#pe-shipment", "ZZ-SHIP-DOC");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-SHIP-DOC/.test(document.body.textContent));
    const c = editCalls("edit_piece").pop();
    check("editor arrival: a save sends the other fields and never arrived_on", !!c && c.piece_id === dp.piece_id && JSON.stringify(c.fields) === JSON.stringify({ shipment: "ZZ-SHIP-DOC" }));
    const refused = mock.handle({ action: "edit_piece", token: mock.signIn("demo").token, piece_id: dp.piece_id, fields: { arrived_on: "2026-01-05", size: "99" } });
    check("editor arrival: the server refuses it too, applying nothing", refused[0] === 409 && /arrival document/.test(JSON.stringify(refused[1])) && dp.size !== "99", JSON.stringify(refused));
    dp.arrival_doc = false;
    await openId(page, np.piece_id);
    await page.waitForSelector("#pe-shipment");
    check("editor arrival: a piece without one keeps the field", !!(await page.$("#pe-arrived")));
    check("editor arrival: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, current values", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const sp = pieceOf("in_stock", (p) => p.shipment && p.arrived && p.barcode);
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    check("editor values: the shipment and the arrival date come from the piece", await page.$eval("#pe-shipment", (n) => n.value) === sp.shipment && await page.$eval("#pe-arrived", (n) => n.value) === sp.arrived);
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    check("editor values: the colour is the piece's variant", await page.$eval("#pe-colour", (n) => n.value) === sp.variant_id);
    await page.fill("#pe-barcode", "ZZ-BC-1");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-BC-1/.test(document.querySelector("#pc-facts").textContent));
    check("editor values: an unchanged shipment, date and colour are not sent", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ barcode: "ZZ-BC-1" }));
    await page.fill("#pe-shipment", "");
    await page.fill("#pe-arrived", "");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => document.querySelector("#pe-shipment").value === "" && /Shipment: ZZ-SHIP/.test(document.querySelector("#pc-history").textContent));
    check("editor values: an emptied shipment and date are sent as null", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ shipment: null, arrived_on: null }) && sp.shipment === null);
    check("editor values: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, one request at a time", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const sp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.shipped_on === null);
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    // a slow edit_piece: the status button is disabled meanwhile; the status answer keeps what was typed in the other block
    mock.delay.edit_piece = 700;
    await page.fill("#pe-barcode", "ZZ-SLOW-1");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => document.querySelector("#pe-fields-submit").disabled);
    check("editor busy: while edit_piece is pending both buttons are disabled", await page.$eval("#pe-state-submit", (n) => n.disabled) && await page.$eval("#pe-fields-submit", (n) => n.disabled));
    const before = editCalls("edit_state").length;
    await page.evaluate(() => submitEditState());
    check("editor busy: a second request is not started", editCalls("edit_state").length === before);
    await page.waitForFunction(() => /ZZ-SLOW-1/.test(document.querySelector("#pc-facts").textContent));
    delete mock.delay.edit_piece;
    check("editor busy: the buttons are enabled again", !(await page.$eval("#pe-state-submit", (n) => n.disabled)) && !(await page.$eval("#pe-fields-submit", (n) => n.disabled)));
    await page.fill("#pe-size", "ZZ-S9");
    await page.selectOption("#pe-state", "damaged");
    await page.fill("#pe-note", "Chipped");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("editor busy: a status change leaves the unsaved details input alone", await page.$eval("#pe-size", (n) => n.value) === "ZZ-S9" && await page.$eval("#pe-barcode", (n) => n.value) === "ZZ-SLOW-1");
    // a refusal in the details block survives a successful status change
    await page.fill("#pe-serial", mock.pieces.find((q) => q !== sp && q.brand === sp.brand && q.state === "in_stock").serial);
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /already on another piece/.test((document.querySelector("#pe-fields-err") || {}).textContent || ""));
    await page.selectOption("#pe-state", "in_stock");
    await page.fill("#pe-note", "Fine again");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /In stock/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("editor busy: the other block keeps its error and its input", /already on another piece/.test(await page.textContent("#pe-fields-err")) && await page.$eval("#pe-size", (n) => n.value) === "ZZ-S9");
    check("editor busy: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- Editor mode: photos of the design colour
  await run("piece page: Editor mode, photos", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const calls = (a) => mock.calls.filter((c) => c.action === a);
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(200)]).toString("base64");
    const imgs = () => page.$$eval("#pc-photos li img", (ns) => ns.map((n) => n.getAttribute("src")));
    const ids = () => page.$$eval("#pc-photos li", (ns) => ns.map((n) => Number(n.getAttribute("data-photo"))));
    const err = async () => norm(await page.textContent("#pc-photos-err"));
    const stub = (extra) => page.evaluate(([w, extra]) => { window.__shrunk = 0; window.shrinkPhoto = async () => { window.__shrunk++; if (extra === "throw") throw new Error("bad"); return { full_b64: w, thumb_b64: w, width: 1200, height: 800 }; }; }, [WEBP, extra]);
    const png = (name, size) => ({ name, mimeType: "image/png", buffer: Buffer.alloc(size, 1) });
    // the real shrinkPhoto, in the browser: a 2000 x 1000 picture comes out 1200 x 600 and 400 x 200, both the same format; a small one is not enlarged
    const real = await page.evaluate(async () => {
      const make = async (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").fillRect(0, 0, w, h);
        return new File([await new Promise((r) => c.toBlob(r, "image/png"))], "x.png", { type: "image/png" }); };
      const dim = async (b64) => { const b = await createImageBitmap(await (await fetch("data:application/octet-stream;base64," + b64)).blob()); return [b.width, b.height]; };
      const big = await shrinkPhoto(await make(2000, 1000)), small = await shrinkPhoto(await make(300, 200));
      const head = (b64) => atob(b64.slice(0, 24));
      return { big: [big.width, big.height, await dim(big.full_b64), await dim(big.thumb_b64), head(big.full_b64).slice(8, 12), head(big.thumb_b64).slice(8, 12), /^data:/.test(big.full_b64)],
        small: [small.width, small.height, await dim(small.full_b64), await dim(small.thumb_b64)] };
    });
    check("photos: shrinkPhoto makes 1200 and 400 pictures, same format, no data: prefix", JSON.stringify(real.big) === JSON.stringify([1200, 600, [1200, 600], [400, 200], "WEBP", "WEBP", false]), JSON.stringify(real.big));
    check("photos: shrinkPhoto never enlarges a smaller picture", JSON.stringify(real.small) === JSON.stringify([300, 200, [300, 200], [300, 200]]), JSON.stringify(real.small));
    // a browser whose WebP toBlob gives null: both pictures come back as JPEG, and the next photo does not try WebP again
    const nowebp = await page.evaluate(async () => {
      const make = async (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").fillRect(0, 0, w, h);
        return new File([await new Promise((r) => c.toBlob(r, "image/png"))], "x.png", { type: "image/png" }); };
      const f = await make(900, 600);
      const orig = HTMLCanvasElement.prototype.toBlob, asked = [], sizes = [];
      HTMLCanvasElement.prototype.toBlob = function (cb, type, q) {
        asked.push(type);
        const c = this;
        if (type === "image/webp") return setTimeout(() => { sizes.push(c.width + "x" + c.height); cb(null); }, 0);
        return orig.call(this, (b) => { sizes.push(c.width + "x" + c.height); cb(b); }, type, q);
      };
      const freed = [];
      try {
        phWebp = null;
        const a = await shrinkPhoto(f), n1 = asked.length;
        const b = await shrinkPhoto(f);
        const head = (b64) => [...atob(b64.slice(0, 8))].slice(0, 3).map((ch) => ch.charCodeAt(0).toString(16)).join(" ");
        return { first: [head(a.full_b64), head(a.thumb_b64), a.width, a.height], asked1: asked.slice(0, n1), asked2: asked.slice(n1), webp: phWebp,
          second: [head(b.full_b64), head(b.thumb_b64)], sizes };
      } finally { HTMLCanvasElement.prototype.toBlob = orig; phWebp = null; }
    });
    check("photos: WebP toBlob gives null → both pictures are JPEG", JSON.stringify(nowebp.first) === JSON.stringify(["ff d8 ff", "ff d8 ff", 900, 600]), JSON.stringify(nowebp));
    check("photos: whether WebP is written is decided once: the next photo goes straight to JPEG", nowebp.asked1.filter((t) => t === "image/webp").length === 1
      && nowebp.asked2.length === 2 && nowebp.asked2.every((t) => t === "image/jpeg") && nowebp.webp === false, JSON.stringify(nowebp));
    // each canvas is emptied once its picture is out (iPad memory): the size seen by toBlob is the picture's, then 0 x 0
    const freedCanvas = await page.evaluate(async () => {
      const make = async (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").fillRect(0, 0, w, h);
        return new File([await new Promise((r) => c.toBlob(r, "image/png"))], "x.png", { type: "image/png" }); };
      const f = await make(500, 300);
      const orig = HTMLCanvasElement.prototype.toBlob, seen = [];
      HTMLCanvasElement.prototype.toBlob = function (cb, type, q) { const c = this; return orig.call(this, (b) => { cb(b); setTimeout(() => seen.push(c.width + "x" + c.height), 0); }, type, q); };
      try { await shrinkPhoto(f); await new Promise((r) => setTimeout(r, 20)); return seen; } finally { HTMLCanvasElement.prototype.toBlob = orig; }
    });
    check("photos: each canvas is set to 0 x 0 after its picture is exported", freedCanvas.length === 2 && freedCanvas.every((x) => x === "0x0"), JSON.stringify(freedCanvas));
    // a camera JPEG stored sideways with EXIF orientation 6 (made here, a few hundred bytes) comes out upright: taller than wide
    const exif = await page.evaluate(async () => {
      const c = document.createElement("canvas"); c.width = 40; c.height = 20;
      const g = c.getContext("2d"); g.fillStyle = "#c00"; g.fillRect(0, 0, 40, 20);
      const jpg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, "image/jpeg", 0.5))).arrayBuffer());
      // APP1 "Exif": big-endian TIFF, one IFD entry, tag 0x0112 (Orientation), SHORT, 1 value: 6 (turn 90° clockwise)
      const app1 = [0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
        0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
      const bytes = new Uint8Array(jpg.length + app1.length);
      bytes.set(jpg.subarray(0, 2)); bytes.set(app1, 2); bytes.set(jpg.subarray(2), 2 + app1.length);
      const file = new File([bytes], "zz-turned.jpg", { type: "image/jpeg" });
      // what this browser does with EXIF on its own: an <img> of the file
      const url = URL.createObjectURL(file), img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      URL.revokeObjectURL(url);
      const out = await shrinkPhoto(file);
      return { size: bytes.length, img: [img.naturalWidth, img.naturalHeight], out: [out.width, out.height] };
    });
    if (exif.img[0] < exif.img[1]) {
      check("photos: a JPEG with EXIF orientation 6 comes out upright (width < height)", exif.out[0] < exif.out[1] && exif.size < 1000, JSON.stringify(exif));
    } else {
      check("photos: this test browser does not honour EXIF orientation, so the upright test cannot be expressed here", true, JSON.stringify(exif));
    }
    await stub();
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main");
    check("photos: no Photos block outside editor mode (the read-only strip asked once)", !(await page.$("#pc-photos")) && calls("photos").length === 1);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    const own = mock.photos.filter((x) => x.model_id === sp.model_id && x.variant_id === sp.variant_id).sort((a, b) => a.ord - b.ord);
    const all = mock.photos.filter((x) => x.model_id === sp.model_id && x.variant_id === null);
    check("photos: the block asks photos for the piece and lists the colour's photos, then the design's", calls("photos").length === 1 && calls("photos")[0].piece_id === sp.piece_id
      && (await ids()).join() === own.concat(all).map((x) => x.id).join(), (await ids()).join());
    check("photos: thumbnails are the thumb path under photo_base, lazy, empty alt", (await imgs())[0] === mock.PHOTO_BASE + own[0].path_thumb
      && await page.$$eval("#pc-photos li img", (ns) => ns.every((n) => n.getAttribute("loading") === "lazy" && n.getAttribute("alt") === "")));
    check("photos: the explaining line", /Photos belong to the design's colour: they show for every piece of this colour, in Stock, the Catalogue and Sales\./.test(await page.textContent("#pc-photos")));
    check("photos: the line that says what Main is", /The main photo is the one the lists show for this design\./.test(await page.textContent("#pc-photos")));
    check("photos: the first is Main (no Make main), the others offer Make main and Remove", norm(await page.textContent("#pc-photos li:nth-child(1) .ph-tag")) === "Main" && !(await page.$("#pc-photos li:nth-child(1) [data-photo-main]"))
      && !!(await page.$("#pc-photos li:nth-child(1) [data-photo-remove]")) && (await page.$$("#pc-photos [data-photo-main]")).length === 3 && (await page.$$("#pc-photos [data-photo-remove]")).length === 4);
    check("photos: a photo without a colour is labelled All colours, can be made main and removed", norm(await page.textContent("#pc-photos li:nth-child(4) .ph-tag")) === "All colours"
      && !!(await page.$("#pc-photos li:nth-child(4) [data-photo-main]")) && !!(await page.$("#pc-photos li:nth-child(4) [data-photo-remove]")));
    check("photos: Add photo is a file input that offers the camera and the library", await page.$eval("#pc-photo-add", (n) => n.type === "file" && n.getAttribute("accept") === "image/*" && !n.disabled) && /Add photo/.test(await page.textContent("#pc-photos")));
    await page.selectOption("#pe-state", "damaged");
    // a status chosen and not submitted: switching off asks (ui/unsaved.js), answered Leave
    await page.click("#pc-editor-switch"); await yes(page); await page.waitForFunction(() => !S.editor); await page.click("#pc-editor-switch");
    check("photos: a redraw and the mode switched off and on do not ask again", calls("photos").length === 1 && (await ids()).length === 4);
    // make main
    const third = own[2].id;
    await page.click(`#pc-photos [data-photo-main="${third}"]`); await yes(page);
    await page.waitForFunction((i) => document.querySelector("#pc-photos li").getAttribute("data-photo") === String(i), third);
    check("photos: Make main sends photo_main and redraws from the answer", calls("photo_main").pop().photo_id === third && calls("photo_main").pop().piece_id === sp.piece_id
      && norm(await page.textContent("#pc-photos li:nth-child(1) .ph-tag")) === "Main" && (await ids()).join() === [third, own[0].id, own[1].id, all[0].id].join(), (await ids()).join());
    // the new line is in the page's History without reopening it
    await page.waitForFunction(() => /Main photo changed/.test((document.querySelector("#pc-history") || {}).textContent || ""));
    check("photos: Make main puts 'Main photo changed' into History without reopening the page", (await page.$$eval("#pc-history li.pc-change", (ns) => ns.filter((n) => /Main photo changed/.test(n.textContent)).length)) === 1);
    const mainIds = () => page.$$eval("#pc-photos li", (ns) => ns.filter((n) => [...n.querySelectorAll(".ph-tag")].some((t) => t.textContent.trim() === "Main")).map((n) => Number(n.getAttribute("data-photo"))));
    const offers = () => page.$$eval("#pc-photos [data-photo-main]", (ns) => ns.map((n) => Number(n.getAttribute("data-photo-main"))));
    check("photos: the Main tag is on the photo whose thumb is main_thumb, and only there", (await mainIds()).join() === String(third) && mock.mainOf(sp.model_id) === own[2].path_thumb);
    // Make main on the lone All colours photo, which is not main: photo_main, and the tag moves to it; All colours stays
    await page.click(`#pc-photos [data-photo-main="${all[0].id}"]`); await yes(page);
    await page.waitForFunction((i) => [...document.querySelectorAll(`#pc-photos li[data-photo="${i}"] .ph-tag`)].some((t) => t.textContent.trim() === "Main"), all[0].id);
    check("photos: Make main on the All colours photo sends photo_main and the Main tag moves to it", calls("photo_main").pop().photo_id === all[0].id
      && (await mainIds()).join() === String(all[0].id) && mock.mainOf(sp.model_id) === all[0].path_thumb, (await mainIds()).join());
    check("photos: the main All colours photo keeps its All colours tag and has no Make main; the others offer it",
      (await page.$$eval(`#pc-photos li[data-photo="${all[0].id}"] .ph-tag`, (ns) => ns.map((n) => n.textContent.trim()).join())) === "Main,All colours"
      && (await offers()).join() === [third, own[0].id, own[1].id].join(), (await offers()).join());
    // remove: asks first
    await page.click(`#pc-photos [data-photo-remove="${own[0].id}"]`);
    const pi = await cfInfo(page);
    check("photos: Remove asks first, on the kit's confirm, and sends nothing", pi.n === 1 && pi.title === "Remove this photo?" && pi.text.includes("This cannot be undone.") && calls("photo_remove").length === 0, JSON.stringify(pi));
    check("photos: the question has Remove photo (danger) and Keep photo (focused)", pi.ok === "Remove photo" && pi.danger && pi.cancel === "Keep photo" && pi.focus && pi.rows.length === 0, JSON.stringify(pi));
    check("photos: the question for a colour photo has no All colours line", !/Shown for every colour of this design\./.test(pi.text));
    await no(page);
    check("photos: Keep photo closes the question and sends nothing", !(await page.$(CF)) && calls("photo_remove").length === 0 && (await ids()).length === 4);
    await page.click(`#pc-photos [data-photo-remove="${all[0].id}"]`);
    const pa = await cfInfo(page);
    check("photos: removing an All colours photo says it is shown for every colour", pa.title === "Remove this photo?" && pa.text.includes("This cannot be undone.") && pa.text.includes("Shown for every colour of this design."), JSON.stringify(pa));
    await page.keyboard.press("Escape");
    await page.waitForSelector(CF, { state: "detached" });
    check("photos: Escape is Keep photo: nothing sent", calls("photo_remove").length === 0 && (await ids()).length === 4);
    await page.click(`#pc-photos [data-photo-remove="${own[0].id}"]`);
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#pc-photos li").length === 3);
    check("photos: Remove photo sends photo_remove and redraws from the answer", calls("photo_remove").pop().photo_id === own[0].id && !(await ids()).includes(own[0].id) && !(await page.$(CF)));
    await page.waitForFunction(() => /Photo removed/.test((document.querySelector("#pc-history") || {}).textContent || ""));
    check("photos: Remove photo puts 'Photo removed' into History without reopening the page", (await page.$$eval("#pc-history li.pc-change", (ns) => ns.filter((n) => /Photo removed/.test(n.textContent)).length)) === 1);
    check("photos: removing a photo that is not main keeps the main", (await mainIds()).join() === String(all[0].id));
    // the viewer's copy follows a photo change: after saving a field (the Editor block starts afresh from that copy)
    // the photos are the ones the last answer gave, not an older list, and nothing is asked again
    {
      const before = (await ids()).length, asked = calls("photos").length;
      await page.evaluate(() => {
        const pc = S.pc, p = pc.d.piece, ph = pc.ed.ph;
        pc.vw = { key: p.model_id + "/" + p.variant_id, list: ph.list.slice(), base: ph.base, main: ph.main, loading: false, err: null };
        phTake(ph, { photos: ph.list.slice(1), main_thumb: ph.main, photo_base: ph.base });   // an answer with one photo fewer
        pc.ed = null; renderPiece();                                                           // what saving a field does
      });
      await page.waitForSelector("#pc-photos li"); await page.waitForTimeout(300);
      check("photos: after saving a field the photos are the latest, not an older list", (await ids()).length === before - 1 && calls("photos").length === asked, (await ids()).length + " / " + before);
    }
    // add
    mock.delay.photo_add = 500;
    await page.setInputFiles("#pc-photo-add", png("ZZ-shot.png", 5000));
    await page.waitForFunction(() => /Uploading…/.test(document.querySelector("#pc-photos").textContent));
    check("photos: while a photo uploads the button says Uploading… and every editor button is off", await page.$eval("#pc-photo-add", (n) => n.disabled)
      && await page.$eval("#pe-state-submit", (n) => n.disabled) && await page.$eval("#pe-fields-submit", (n) => n.disabled) && await page.$$eval("#pc-photos button", (ns) => ns.every((n) => n.disabled)));
    await page.waitForFunction(() => !/Uploading…/.test(document.querySelector("#pc-photos").textContent));
    delete mock.delay.photo_add;
    const add = calls("photo_add").pop();
    check("photos: adding a file shrinks it and sends photo_add with both pictures", await page.evaluate(() => window.__shrunk) === 1 && add.piece_id === sp.piece_id && add.full_b64 === WEBP && add.thumb_b64 === WEBP && add.width === 1200 && add.height === 800
      && (await ids()).length === 4, JSON.stringify(Object.keys(add)));
    await page.waitForFunction(() => /Photo added/.test((document.querySelector("#pc-history") || {}).textContent || ""));
    check("photos: adding a photo puts 'Photo added' into History without reopening the page", (await page.$$eval("#pc-history li.pc-change", (ns) => ns.filter((n) => /Photo added/.test(n.textContent)).length)) === 1);
    check("photos: the file input is reset so the same file can be chosen again", await page.$eval("#pc-photo-add", (n) => n.value === "" && !n.disabled));
    await page.setInputFiles("#pc-photo-add", png("ZZ-shot.png", 5000));
    await page.waitForFunction(() => document.querySelectorAll("#pc-photos li").length === 5);
    check("photos: the same file again adds again", calls("photo_add").length === 2);
    check("photos: adding keeps the main", (await mainIds()).join() === String(all[0].id));
    // photo_add has a longer limit than the 20 s of other calls
    const lim = await page.evaluate(async (w) => {
      const orig = window.api; let got = null;
      window.api = (a, b, o) => { if (a === "photo_add") got = o; return Promise.resolve({ photos: S.pc.ed.ph.list, main_thumb: S.pc.ed.ph.main, photo_base: S.pc.ed.ph.base }); };
      try {
        photoPicked(S.pc, { files: [new File([new Uint8Array(200)], "zz-lim.png", { type: "image/png" })], value: "x" });
        await new Promise((r) => setTimeout(r, 100));
      } finally { window.api = orig; }
      return [got && got.limit, apiLimit(60000), apiLimit()];
    }, WEBP);
    check("photos: photo_add is given 60 s (other calls keep 20 s)", JSON.stringify(lim) === JSON.stringify([60000, 60000, 20000]), JSON.stringify(lim));
    await page.waitForFunction(() => !S.pc.ed.busy);
    // the answer is lost (the page stops waiting), but the server stored the photo: the list is asked again quietly and shows it
    const nLost = (await ids()).length, pLost = calls("photos").length, aLost = calls("photo_add").length;
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 300; });
    mock.delay.photo_add = 900;
    await page.setInputFiles("#pc-photo-add", png("ZZ-shot.png", 5000));
    await page.waitForFunction((n) => document.querySelectorAll("#pc-photos li").length === n + 1, nLost);
    delete mock.delay.photo_add;
    await page.evaluate(() => { window.__API_TIMEOUT_MS = undefined; });
    check("photos: a lost photo_add answer reloads the list quietly and the stored photo appears once", calls("photo_add").length === aLost + 1 && calls("photos").length === pLost + 1
      && (await ids()).includes(mock.photos[mock.photos.length - 1].id), (await ids()).join());
    check("photos: the stored photo does not look failed: no error line", !(await page.$("#pc-photos #pc-photos-err:not([hidden])")) || (await err()) === "");
    await page.waitForTimeout(700);
    // not a photo
    const n0 = calls("photo_add").length, s0 = await page.evaluate(() => window.__shrunk);
    await page.setInputFiles("#pc-photo-add", { name: "ZZ-note.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.waitForFunction(() => /Choose a photo\./.test((document.querySelector("#pc-photos-err") || {}).textContent || ""));
    check("photos: a file that is not a picture says Choose a photo. and sends nothing", calls("photo_add").length === n0 && await page.evaluate(() => window.__shrunk) === s0 && await page.$eval("#pc-photo-add", (n) => n.value === ""));
    await page.setInputFiles("#pc-photo-add", png("ZZ-huge.png", 25 * 1024 * 1024 + 1));
    await page.waitForTimeout(300);
    check("photos: a file over 25 MB says Choose a photo. and sends nothing", calls("photo_add").length === n0 && await err() === "Choose a photo." && await page.evaluate(() => window.__shrunk) === s0);
    await stub("throw");
    await page.setInputFiles("#pc-photo-add", png("ZZ-broken.png", 5000));
    await page.waitForFunction(() => window.__shrunk === 1);
    check("photos: a picture the browser cannot read says Choose a photo. and sends nothing", calls("photo_add").length === n0 && await err() === "Choose a photo.");
    await stub();
    // a refusal in the block: the photo is gone behind the page's back
    const gone = (await ids())[1];
    mock.photos.splice(mock.photos.findIndex((x) => x.id === gone), 1);
    await page.click(`#pc-photos [data-photo-main="${gone}"]`); await yes(page);
    await page.waitForFunction(() => /That photo is not of this design\./.test((document.querySelector("#pc-photos-err") || {}).textContent || ""));
    await page.waitForFunction((g) => ![...document.querySelectorAll("#pc-photos li")].some((n) => n.getAttribute("data-photo") === String(g)), gone);
    check("photos: a 409 shows in the Photos block, and the list is asked again", !!(await page.$("#pc-photos #pc-photos-err:not([hidden])")) && calls("photos").length === 3);
    check("photos: no script errors so far", errors.length === 0, errors.join(" | "));
    // the limit of 12 to a colour
    await toList(page);
    mock.fillPhotos(sp.model_id, sp.variant_id, 12);
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos li img");
    check("photos: with 12 photos in the colour, Add photo is off and says why", await page.$eval("#pc-photo-add", (n) => n.disabled) && /This colour already has 12 photos\./.test(await page.textContent("#pc-photos")));
    mock.photos.splice(0, mock.photos.length, ...mock.photos.filter((x) => x.variant_id === null || x.ord <= 3));
    await toList(page);
    // the main is a photo of another colour of the design: no listed photo is Main, every one offers Make main
    const keep = mock.mainOf(sp.model_id);
    mock.setMain(sp.model_id, "ZZ/" + sp.model_id + "/OTHER/m-99-400.webp");
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos li img");
    check("photos: a main of another colour is not on the page: no Main tag, Make main on every photo", (await mainIds()).length === 0
      && (await offers()).length === (await ids()).length && (await ids()).length > 0, (await offers()).join());
    mock.setMain(sp.model_id, keep);
    await toList(page);
    // a failed load
    mock.failNext = "photos";
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos-retry");
    check("photos: a failed load shows an error line and Try again, not Loading… for good", !/Loading…/.test(await page.textContent("#pc-photos")) && !!(await page.$("#pc-photos-loaderr")) && norm(await page.textContent("#pc-photos-retry")) === "Try again");
    await page.click("#pc-photos-retry");
    await page.waitForSelector("#pc-photos li img");
    check("photos: Try again loads them", !(await page.$("#pc-photos-retry")) && (await ids()).length > 0);
    // a piece without a design
    const nd = mock.pieces.find((p) => p.state === "in_stock" && p !== sp && p.model_id !== sp.model_id);
    const model0 = nd.model_id; nd.model_id = null;
    const n1 = calls("photos").length;
    await toList(page);
    await openId(page, nd.piece_id);
    check("photos: a piece without a design says so and offers no controls", /This piece has no design in the Catalogue\./.test(await page.textContent("#pc-photos")) && !(await page.$("#pc-photo-add")) && calls("photos").length === n1);
    nd.model_id = model0;
    // a late answer for a page no longer open is dropped: the same piece is opened again and shows the newer list
    await toList(page);
    const a = sp, b = mock.pieces.find((p) => p.state === "in_stock" && p.model_id && p.variant_id && p.model_id !== sp.model_id);
    mock.delay.photos = 1500;
    await openId(page, a.piece_id);
    await page.waitForFunction(() => /Loading…/.test((document.querySelector("#pc-photos") || {}).textContent || ""));
    delete mock.delay.photos;
    const nOld = mock.photos.filter((x) => x.model_id === a.model_id && (x.variant_id === a.variant_id || x.variant_id === null)).length;
    mock.fillPhotos(a.model_id, a.variant_id, mock.photos.filter((x) => x.model_id === a.model_id && x.variant_id === a.variant_id).length + 1);
    await toList(page);
    await openId(page, a.piece_id);
    await page.waitForFunction((n) => document.querySelectorAll("#pc-photos li").length === n + 1, nOld);
    // someone is typing in the reopened page when the late answer comes: nothing is redrawn under them
    await page.focus("#pe-size");
    await page.keyboard.type("Z");
    const late0 = calls("photos").length;
    await page.waitForTimeout(1600);
    check("photos: a late answer for a page no longer open does not change what the reopened page shows", (await ids()).length === nOld + 1
      && calls("photos").length === late0, (await ids()).join());
    check("photos: … and does not redraw the reopened page (the field being typed in keeps the focus)",
      await page.evaluate(() => document.activeElement && document.activeElement.id === "pe-size"), await page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName)));
    // a design without photos says so (the size typed above is not saved: Back asks, answered Leave)
    await page.click("#piece-back"); await yes(page); await page.waitForFunction((i) => location.hash !== "#/piece/" + i, a.piece_id);
    await openId(page, b.piece_id);
    await page.waitForFunction(() => /No photos yet\./.test((document.querySelector("#pc-photos") || {}).textContent || ""));
    check("photos: a design without photos says No photos yet.", (await page.$$("#pc-photos li")).length === 0 && /No photos yet\./.test(await page.textContent("#pc-photos")));
    // Russian
    await page.evaluate(() => setLang("ru"));
    const ruText = await page.evaluate(() => document.querySelector("#pc-photos").textContent);
    check("photos RU: the block is in Russian", !/[A-Za-z]{4}/.test(ruText), ruText);
    await page.evaluate(() => setLang("en"));
    const src = fs.readFileSync(path.join(__dirname, "..", "photos.js"), "utf8");
    const words = [...new Set([...src.matchAll(/\btr\("([^"]+)"/g)].map((m) => m[1]))];
    const extra = ["This colour already has 12 photos.", "That photo is not of this design.", "This piece has no design in the Catalogue.", "The photo is missing its file.", "A photo is missing or too large.", "Photos must be WebP or JPEG, both the same."];
    const missing = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), words.concat(extra));
    check("photos RU: every new English string and refusal has its Russian pair", words.length > 8 && missing.length === 0, missing.join(" | "));
    check("photos: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("photos for every viewer: Editor mode and training", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const calls = (a) => mock.calls.filter((c) => c.action === a);
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-view-photos a.phv-main");
    const shown = () => page.evaluate(() => [!!document.querySelector("#pc-view-photos"), !!document.querySelector("#pc-photos")]);
    check("editor login, mode off: the read-only strip, no Photos block", JSON.stringify(await shown()) === "[true,false]");
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    check("editor mode on: only the Photos block, the strip is not duplicated", JSON.stringify(await shown()) === "[false,true]");
    check("editor mode on: the Photos block stays under the facts", await page.evaluate(() => !!(document.querySelector("#pc-facts").compareDocumentPosition(document.querySelector("#pc-photos")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    check("editor mode on: the photos already read are used, not asked again", calls("photos").length === 1);
    // a change in Editor mode shows in the strip once the mode is off
    const second = mock.photos.filter((x) => x.model_id === sp.model_id && x.variant_id === sp.variant_id).sort((a, b) => a.ord - b.ord)[1];
    await page.click(`#pc-photos [data-photo-main="${second.id}"]`); await yes(page);
    await page.waitForFunction((i) => document.querySelector("#pc-photos li").getAttribute("data-photo") === String(i), second.id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-view-photos a.phv-main");
    check("editor mode off again: the strip is back, with the new main photo first, nothing asked",
      JSON.stringify(await shown()) === "[true,false]" && (await page.$eval("#pc-view-photos a.phv-main img", (n) => n.getAttribute("src"))) === mock.PHOTO_BASE + second.path_thumb && calls("photos").length === 1);
    await toList(page);
    // training: no thumbnail, no strip, no photo request
    await page.click("#train-toggle"); await page.waitForSelector("#train-band"); await settled(page);
    check("training: the list rows have no thumbnail or placeholder", (await page.$$("#rows .thumb")).length === 0 && (await rowCount(page)) > 0);
    const n0 = calls("photos").length;
    const tid = await page.$eval("#rows tr.prow", (n) => n.getAttribute("data-id"));
    await openId(page, tid);
    await page.waitForTimeout(300);
    check("training: the page shows no photos and asks for none", !(await page.$("#pc-view-photos")) && !(await page.$("#pc-photos")) && calls("photos").length === n0);
    check("photos in Editor mode and training: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, options and dates", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const sp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.arrived);
    await openId(page, sp.piece_id);
    // edit_options fails: an error line and Try again, not Loading… for good
    mock.failNext = "edit_options";
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pe-opts-retry");
    check("editor options: a failure shows the error and Try again, and the select is not stuck on Loading…", /Could not load the colours and designs\./.test(await page.textContent("#pc-edit-fields")) && !/Loading…/.test(await page.$eval("#pe-colour", (n) => n.textContent)) && (await page.textContent("#pe-opts-retry")).trim() === "Try again");
    await page.click("#pe-opts-retry");
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length >= 3 && !document.querySelector("#pe-opts-retry"));
    check("editor options: Try again loads the colours", (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "White gold,Yellow gold,Rose gold");
    // a current colour that is not among the colours: a lead option for it, nothing sent
    await page.click("#pc-editor-switch");
    Object.assign(sp, { variant_id: "ZV-GONE", colour: "ZZ" });
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => document.querySelectorAll("#pe-colour option").length >= 3 && !document.querySelector("#pe-colour").disabled);
    check("editor options: the current colour is shown when it is not among the colours", (await page.$$eval("#pe-colour option", (ns) => ns.map((n) => n.textContent.trim()))).join() === "ZZ,White gold,Yellow gold,Rose gold" && await page.$eval("#pe-colour", (n) => n.value) === "ZV-GONE");
    await page.fill("#pe-barcode", "ZZ-BC-2");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /ZZ-BC-2/.test(document.querySelector("#pc-facts").textContent));
    check("editor options: what is shown is what is sent (the colour is not)", JSON.stringify(editCalls("edit_piece").pop().fields) === JSON.stringify({ barcode: "ZZ-BC-2" }));
    // a partly typed date never clears the stored date
    check("editor dates: the arrival date starts as the stored one", await page.$eval("#pe-arrived", (n) => n.value) === sp.arrived);
    const n0 = editCalls("edit_piece").length;
    await page.click("#pe-arrived");
    await page.keyboard.press("Backspace");           // one segment of the date emptied: value "" with badInput
    const bad = await page.$eval("#pe-arrived", (n) => n.validity.badInput);
    await page.click("#pe-fields-submit");
    check("editor dates: a partly typed date is refused in the block and nothing is sent", bad && (await page.textContent("#pe-fields-err")).trim() === "That is not a real date." && editCalls("edit_piece").length === n0 && sp.arrived !== null, String(bad));
    await page.evaluate(() => setLang("ru"));
    check("editor dates RU: the refusal is in Russian", !/[A-Za-z]{4}/.test(await page.evaluate(() => { S.pc.ed.fx.err = null; return tr("That is not a real date."); })));
    await page.evaluate(() => setLang("en"));
    await page.fill("#pe-arrived", "2026-11-25");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /Arrival date: /.test(document.querySelector("#pc-history").textContent));
    check("editor dates: a real date is sent after the refusal", editCalls("edit_piece").pop().fields.arrived_on === "2026-11-25" && sp.arrived === "2026-11-25");
    check("editor options: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("piece page: Editor mode, review fixes", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const pieceCalls = () => mock.calls.filter((c) => c.action === "piece").length;
    const tp = pieceOf("in_stock", (p) => p.barcode && p.variant_id);
    await openId(page, tp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-edit-state");
    // the status select starts on Choose…; nothing chosen sends nothing
    check("editor review: the status select starts on an empty Choose…", await page.$eval("#pe-state", (n) => n.value) === ""
      && await page.$eval("#pe-state option:first-child", (n) => n.value === "" && n.textContent.trim() === "Choose…"));
    let n0 = editCalls("edit_state").length;
    await page.fill("#pe-note", "Counted again");
    await page.click("#pe-state-submit");
    check("editor review: Change status with nothing chosen says so in the block and sends nothing",
      (await page.textContent("#pe-state-err")).trim() === "Choose the status." && editCalls("edit_state").length === n0 && !!(await page.$("#pc-edit-state #pe-state-err:not([hidden])")));
    // the until date of a hold: a half-typed date is refused in the block
    await page.selectOption("#pe-state", "reserved");
    await page.fill("#pe-until", "2026-12-24");
    await page.click("#pe-until");
    await page.keyboard.press("Backspace");
    const bad = await page.$eval("#pe-until", (n) => n.validity.badInput);
    await page.fill("#pe-note", "Kept for a client");
    await page.click("#pe-state-submit");
    check("editor review: a half-typed until date is refused in the Status block and nothing is sent",
      bad && (await page.textContent("#pe-state-err")).trim() === "That is not a real date." && editCalls("edit_state").length === n0
      && await page.$eval("#pe-until", (n) => n.getAttribute("aria-invalid") === "true"), String(bad));
    await page.fill("#pe-until", "2026-12-24");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Reserved/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("editor review: a real until date is sent after the refusal", editCalls("edit_state").pop().until === "2026-12-24" && tp.state === "reserved");
    // a 409 of edit_state: the piece is asked again (the stale page is replaced) and the refusal stays in its block
    tp.state = "damaged";
    await page.selectOption("#pe-state", "damaged");
    await page.fill("#pe-note", "Chipped");
    let p0 = pieceCalls();
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("editor review: after a 409 of edit_state the piece is reloaded and the refusal stays in the Status block",
      pieceCalls() > p0 && (await page.textContent("#pe-state-err")).trim() === "The piece already has this status." && !!(await page.$("#pc-edit-state #pe-state-err:not([hidden])"))
      && !(await page.$$eval("#pe-state option", (ns) => ns.map((n) => n.value))).includes("damaged") && await page.$eval("#pe-state", (n) => n.value) === "");
    // in Russian, the database's sentence is shown in Russian
    await page.evaluate(() => setLang("ru"));
    tp.state = "in_transit";
    await page.selectOption("#pe-state", "in_transit");
    await page.fill("#pe-note", "x");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => S.pc && S.pc.d && S.pc.d.piece.state === "in_transit" && !document.querySelector("#pe-state-err").hidden);
    const ruErr = (await page.textContent("#pe-state-err")).trim();
    check("editor review RU: a refusal of the database is shown in Russian", ruErr === (await page.evaluate(() => RU["The piece already has this status."])) && !/[A-Za-z]{4}/.test(ruErr), ruErr);
    await page.evaluate(() => setLang("en"));
    // a 409 of edit_piece: reloaded too, the refusal stays in the Correct details block
    tp.state = "sold";
    n0 = editCalls("edit_piece").length;
    await page.fill("#pe-serial", "ZZ.REVIEW.1");
    p0 = pieceCalls();
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /Sold/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("editor review: after a 409 of edit_piece the piece is reloaded and the refusal stays in the Correct details block",
      editCalls("edit_piece").length === n0 + 1 && pieceCalls() > p0 && (await page.textContent("#pe-fields-err")).trim() === "A sold piece: only barcode, size and colour can be corrected."
      && !!(await page.$("#pc-edit-fields #pe-fields-err:not([hidden])")) && !(await page.$("#pc-edit-state")) && !(await page.$("#pe-serial")));
    // the database's editor sentences all have their Russian pair
    const dbWords = ["Your account cannot edit stock records.", "Write why the status is changed.", "A sale is made at the till.",
      "A sold piece changes only through its ticket.", "The piece already has this status.", "Unknown status.", "Nothing to change.",
      "The price must be a whole number of soums.", "That is not a real date.", "That colour is not a colour of this design.", "Choose the colour.",
      "Choose the design.", "That design was not found.", "That design belongs to another brand.", "A sold piece: only barcode, size and colour can be corrected.",
      "Another piece already carries this serial.", "Choose…", "Choose the status."];
    const noPair = await page.evaluate((ws) => ws.filter((w) => !(w in RU)), dbWords);
    check("editor review RU: every editor sentence of the database has its Russian pair", noPair.length === 0, noPair.join(" | "));
    check("editor review: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Task 3.3-2: a hand price change of more than 30%, the Editor's Status block and an import's Load ask first, with
  // what changes (was → becomes). Task 3.3-3: Make main asks first too (its order cannot be put back exactly).
  await run("confirms: a price change of more than 30%", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const edits = () => mock.calls.filter((c) => c.action === "edit_piece");
    const pp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.price_uzs);
    pp.price_uzs = 10000000;
    await openId(page, pp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    const save = async (v) => { await page.fill("#pe-price", v); await page.click("#pe-fields-submit"); };
    const saved = (n) => page.waitForFunction((n) => S.pc && S.pc.d && S.pc.d.piece.price_uzs === n && S.pc.ed && !S.pc.ed.busy, n);
    let n0 = edits().length;
    await save("13 000 000");                                  // exactly +30%: no question
    await saved(13000000);
    check("price: exactly +30% saves at once, with no question", edits().length === n0 + 1 && edits().pop().fields.price_uzs === 13000000 && !(await page.$(CF)));
    n0 = edits().length;
    await save("16 913 000");                                  // +30.1%
    const i1 = await cfInfo(page);
    check("price: +30.1% asks first, nothing sent yet", edits().length === n0, String(edits().length - n0));
    check("price: the question names the change in %, signed (one decimal where a whole number would read 30), the Price row was → becomes in the page's money format, the verb on a primary button",
      i1.title === "Change the price by +30.1%?" && rowsAre(i1, [["Price", "13 000 000 so'm", "16 913 000 so'm"]]) && i1.ok === "Change the price" && i1.primary && !i1.danger && i1.focus && i1.cancel === "Cancel", JSON.stringify(i1));
    check("price: no reason is asked", !(await page.$(CF + " textarea, " + CF + " input, " + CF + " select")));
    await no(page);
    check("price: Cancel sends nothing and keeps what was typed", edits().length === n0 && await page.$eval("#pe-price", (n) => n.value) === "16 913 000" && await page.evaluate(() => !S.pc.ed.busy && !S.pc.ed.confirming));
    await page.click("#pe-fields-submit");
    await yes(page);
    await saved(16913000);
    check("price: the change sends edit_piece with the price once confirmed", edits().length === n0 + 1 && JSON.stringify(edits().pop().fields) === JSON.stringify({ price_uzs: 16913000 }));
    await save("10 993 450");                                  // −35%
    const i2 = await cfInfo(page);
    check("price: a decrease of more than 30% asks too, with a minus sign", i2.title === "Change the price by −35%?" && rowsAre(i2, [["Price", "16 913 000 so'm", "10 993 450 so'm"]]), JSON.stringify(i2));
    await yes(page);
    await saved(10993450);
    n0 = edits().length;
    await save("7 695 415");                                   // exactly −30%
    await saved(7695415);
    check("price: exactly −30% saves at once", edits().length === n0 + 1 && !(await page.$(CF)));
    check("price: the rule in numbers (bigPriceChange)", await page.evaluate(() => [bigPriceChange(100, 130), bigPriceChange(100, 131), bigPriceChange(100, 70), bigPriceChange(100, 69), bigPriceChange(0, 500), bigPriceChange(null, 500), bigPriceChange(100, null), bigPriceChange(1000, 1450)].join("|")) === "|+31||−31||||+45");
    check("price: a change the rule caught that would round to 30 shows one decimal, rounded up, never 30 (decimal comma in Russian)",
      await page.evaluate(() => { const en = [bigPriceChange(1000, 1301), bigPriceChange(1000, 699), bigPriceChange(10000, 13049), bigPriceChange(100000, 130001), bigPriceChange(1000, 1305)];
        LANG = "ru"; const ru = [bigPriceChange(1000, 1301), bigPriceChange(1000, 699)]; LANG = "en"; return en.concat(ru).join("|"); }) === "+30.1|−30.1|+30.5|+30.1|+31|+30,1|−30,1");
    // another field with the price: one question, then both sent
    n0 = edits().length;
    await page.fill("#pe-size", "ZZ-61");
    await save("20 000 000");
    await cfInfo(page); await yes(page);
    await saved(20000000);
    check("price: other fields typed with it go in the same save", edits().length === n0 + 1 && edits().pop().fields.size === "ZZ-61");
    // Russian
    await page.evaluate(() => setLang("ru"));
    await save("40 000 000");
    const ru = await cfInfo(page);
    check("price RU: the question, the row and the verb in Russian", ru.title === "Изменить цену на +100%?" && rowsAre(ru, [["Цена", "20 000 000 сум", "40 000 000 сум"]]) && ru.ok === "Изменить цену" && ru.cancel === "Отмена", JSON.stringify(ru));
    await no(page);
    await page.fill("#pe-price", "20 000 000");
    await page.evaluate(() => setLang("en"));
    check("price: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // the price box says its unit and stands in thousands while it is typed; what is sent is the number it always was
  await run("price box: thousands apart while typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const edits = () => mock.calls.filter((c) => c.action === "edit_piece");
    const pp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.price_uzs);
    pp.price_uzs = 10000000;
    await openId(page, pp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    const box = () => page.$eval("#pe-price", (n) => n.value), caret = () => page.$eval("#pe-price", (n) => n.selectionStart);
    const at = (k) => page.$eval("#pe-price", (n, k) => { n.focus(); n.setSelectionRange(k, k); }, k);
    const label = () => page.evaluate(() => document.querySelector('label[for="pe-price"] .lbl, label.lbl[for="pe-price"]').textContent);
    check("price box: it names its unit and shows the price in thousands", (await label()) === "Price, so'm" && (await box()) === "10 000 000", (await label()) + " " + (await box()));
    check("price box: nothing typed, nothing to leave", !(await page.evaluate(() => editorDirty())));
    await page.click("#pe-price"); await page.keyboard.press("Control+A"); await page.keyboard.type("12500000");
    check("price box: typed figures stand in thousands, the caret at the end", (await box()) === "12 500 000" && (await caret()) === 10, (await box()) + " " + (await caret()));
    await at(4); await page.keyboard.type("7");
    check("price box: a digit in the middle: the caret stays behind it", (await box()) === "125 700 000" && (await caret()) === 5, (await box()) + " " + (await caret()));
    await page.keyboard.type("8");
    check("price box: and the next one goes in after it", (await box()) === "1 257 800 000" && (await caret()) === 7, (await box()) + " " + (await caret()));
    await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
    check("price box: Backspace takes them away again", (await box()) === "12 500 000" && (await caret()) === 4, (await box()) + " " + (await caret()));
    await at(3); await page.keyboard.press("Backspace");
    check("price box: Backspace behind a space takes the digit before it", (await box()) === "1 500 000" && (await caret()) === 1, (await box()) + " " + (await caret()));
    await page.keyboard.press("Delete");
    check("price box: Delete before a space takes the digit behind it", (await box()) === "100 000" && (await caret()) === 1, (await box()) + " " + (await caret()));
    await page.keyboard.press("Control+A"); await page.keyboard.type("10000000");
    check("price box: typed back to what it was is nothing to save", (await box()) === "10 000 000" && !(await page.evaluate(() => editorDirty())));
    // what would be sent, against the rule as it was before the box was in thousands: spaces out, digits only, an empty box is no price
    const before = (t) => { const v = t.trim().replace(/[\s\u00a0\u202f]/g, ""); return v === "10000000" ? "nothing" : v && !/^\d+$/.test(v) ? "refused" : JSON.stringify(v === "" ? null : Number(v)); };
    const paste = (t) => page.$eval("#pe-price", (n, t) => { n.focus(); n.select(); document.execCommand("insertText", false, t); }, t);
    const sends = () => page.evaluate(() => { const r = changedFields(S.pc, S.pc.ed, S.pc.d.piece); return r.err ? "refused" : "price_uzs" in r.fields ? JSON.stringify(r.fields.price_uzs) : "nothing"; });
    const odd = [];
    for (const t of ["31500000", "31 500 000", "31\u00a0500\u00a0000", " 31500000 ", "31,500,000", "31.500.000", "31500000.00", "7000.5", "-5000", "5 mln", "", " ", "0", "007", "5", "1000", "10 000 000", "1 0 0 0", "123456789012345", "12345678901234567890"]) {
      await paste(t);
      const got = await sends(), was = before(t);
      if (got !== was) odd.push(JSON.stringify(t) + ": " + got + ", before " + was);
      if (/[^\d\s\u00a0]/.test(t) && (await box()) !== t) odd.push(JSON.stringify(t) + " was rewritten: " + (await box()));
    }
    check("price box: pasted with spaces, commas or dots, empty, 0, very long: the same number as before, and what is not a figure stays as typed", odd.length === 0, odd.join(" | "));
    await paste("1234567890123"); check("price box: a very long figure is whole and in thousands", (await box()) === "1 234 567 890 123", await box());
    // on the way to the service
    const save = async (t) => { await paste(t); const n = edits().length; await page.click("#pe-fields-submit"); if (t !== "") await yes(page); await page.waitForFunction(() => S.pc.d && S.pc.ed && !S.pc.ed.busy); return edits().length === n + 1 ? JSON.stringify(edits().pop().fields) : "not sent"; };
    check("price box: sent as a number", (await save("48600000")) === '{"price_uzs":48600000}' && (await box()) === "48 600 000", await box());
    check("price box: 0 is sent as 0", (await save("0")) === '{"price_uzs":0}' && (await box()) === "0", await box());
    check("price box: emptied, no price is sent", (await save("")) === '{"price_uzs":null}' && (await box()) === "", await box());
    await paste("7250000"); await page.evaluate(() => setLang("ru"));
    check("price box RU: the unit in Russian, what was typed still in thousands", (await label()) === "Цена, сум" && (await box()) === "7 250 000", (await label()) + " " + (await box()));
    check("price box: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // the browser writes a date in its box its own way (11/20/2026 on an American device): under the box it stands in words
  await run("dates in words under their boxes", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const said = (id) => page.evaluate((id) => { const n = document.querySelector(id), w = document.getElementById(id.slice(1) + "-words"); return w && n.getAttribute("aria-describedby") === w.id && w.getBoundingClientRect().top >= n.getBoundingClientRect().bottom ? w.textContent : "no line"; }, id);
    const label = (id) => page.evaluate((id) => [...document.querySelector(id).labels].map((n) => n.textContent).join("|"), id);
    const dp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && !p.arrival_doc);
    dp.shipped_on = "2026-10-14"; dp.arrived_on = null;
    await openId(page, dp.piece_id);
    await page.click('#pc-actions [data-act="reserved"]'); await page.waitForSelector("#pf-until");
    check("date words: an empty box says nothing", (await said("#pf-until")) === "", await said("#pf-until"));
    await page.fill("#pf-until", "2026-12-24");
    check("date words: Hold until", (await said("#pf-until")) === "Thursday, 24 Dec 2026", await said("#pf-until"));
    check("date words: the box keeps its name, without the date", /^Hold until · Optional$/i.test(await label("#pf-until")), await label("#pf-until"));
    await page.click("#pf-until"); await page.keyboard.press("Backspace");
    check("date words: half typed, no date is said", (await said("#pf-until")) === "", await said("#pf-until"));
    await page.click("#pf-cancel");
    await page.click('#pc-actions [data-act="booked_out"]'); await page.fill("#pf-until", "2027-01-05");
    check("date words: Return date", (await said("#pf-until")) === "Tuesday, 5 Jan 2027", await said("#pf-until"));
    await page.click("#pf-cancel");
    await page.click("#pc-editor-switch"); await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    check("date words: Shipped on, as it is on file", (await said("#pe-shipped")) === "Wednesday, 14 Oct 2026", await said("#pe-shipped"));
    await page.fill("#pe-arrived", "2026-11-20");
    check("date words: Arrival date while it is typed", (await said("#pe-arrived")) === "Friday, 20 Nov 2026", await said("#pe-arrived"));
    await page.selectOption("#pe-state", "reserved"); await page.fill("#pe-until", "2026-12-06");
    check("date words: the Editor's Hold until", (await said("#pe-until")) === "Sunday, 6 Dec 2026", await said("#pe-until"));
    check("date words: the redraw kept the arrival date's", (await said("#pe-arrived")) === "Friday, 20 Nov 2026", await said("#pe-arrived"));
    // two boxes of one row stay level, and the line is whole, at every width and in both languages
    const odd = [];
    for (const l of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), l); await page.waitForSelector("#pe-until");
      for (const width of [360, 599, 600, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const o = await page.evaluate(() => { const top = (id) => Math.round(document.querySelector(id).getBoundingClientRect().top), bad = [];
          if (innerWidth >= 600) for (const [a, b] of [["#pe-state", "#pe-client"], ["#pe-shipment", "#pe-shipped"], ["#pe-arrived", "#pe-colour"], ["#pe-size", "#pe-price"]]) if (top(a) !== top(b)) bad.push(a + " " + top(a) + " " + b + " " + top(b));
          for (const w of document.querySelectorAll(".date-words")) if (w.textContent && (w.scrollWidth > w.clientWidth + 1 || w.getBoundingClientRect().height > 24)) bad.push(w.id + " " + w.getBoundingClientRect().height);
          return bad; });
        if (o.length) odd.push(l + " " + width + ": " + o.join(", "));
      }
    }
    check("date words: the boxes of a row stand level and the words take one line, both languages, 360 to 1280", odd.length === 0, odd.join(" | "));
    check("date words RU: the day, the date", (await said("#pe-arrived")) === "Пятница, 20 ноя 2026" && (await said("#pe-shipped")) === "Среда, 14 окт 2026", (await said("#pe-arrived")) + " " + (await said("#pe-shipped")));
    check("date words: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("confirms: the Editor's Status block", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const states = () => mock.calls.filter((c) => c.action === "edit_state");
    const sp = pieceOf("in_stock", (p) => p.barcode && p.variant_id);
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-edit-state");
    const n0 = states().length;
    await page.selectOption("#pe-state", "damaged");
    await page.fill("#pe-note", "ZZ chipped clasp");
    await page.click("#pe-state-submit");
    const i = await cfInfo(page);
    check("status: Change status asks first, with the Status row was → becomes in the page's words, the reason as a line, Change status on a primary button",
      i.title === "Change the status of " + sp.serial + "?" && rowsAre(i, [["Status", "In stock", "Damaged"]]) && /Reason: ZZ chipped clasp/.test(i.text) && i.ok === "Change status" && i.primary && !i.danger && i.focus, JSON.stringify(i));
    await no(page);
    check("status: Cancel sends nothing and keeps the choice and the reason", states().length === n0 && await page.$eval("#pe-state", (n) => n.value) === "damaged" && await page.$eval("#pe-note", (n) => n.value) === "ZZ chipped clasp" && sp.state === "in_stock");
    await page.click("#pe-state-submit");
    await yes(page);
    await page.waitForFunction(() => /Damaged/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    check("status: once confirmed edit_state is sent once", states().length === n0 + 1 && states().pop().state === "damaged" && states().pop().note === "ZZ chipped clasp");
    // a hold names its client and date too
    await page.selectOption("#pe-state", "reserved");
    await page.fill("#pe-client", "dld-9001");
    await page.fill("#pe-until", "2026-12-24");
    await page.fill("#pe-note", "ZZ held");
    await page.click("#pe-state-submit");
    const h = await cfInfo(page);
    check("status: a hold lists the client and the date before the reason", /Client: dld-9001/.test(h.text) && /Until: 24 Dec 2026/.test(h.text) && rowsAre(h, [["Status", "Damaged", "Reserved"]]), h.text);
    await no(page);
    // a second press while the question is open opens no second one
    await page.evaluate(() => { submitEditState(); submitEditState(); });
    await page.waitForSelector(CF);
    check("status: one question at a time", (await page.$$(CF)).length === 1 && (await cfInfo(page)).n === 1);
    await no(page);
    // Russian
    await page.evaluate(() => setLang("ru"));
    await page.selectOption("#pe-state", "in_stock");
    await page.fill("#pe-note", "ZZ ok");
    await page.click("#pe-state-submit");
    const ru = await cfInfo(page);
    check("status RU: the question, the row, the reason and the verb in Russian", ru.title === "Изменить статус " + sp.serial + "?" && rowsAre(ru, [["Статус", "Повреждено", "В наличии"]]) && /Причина: ZZ ok/.test(ru.text) && ru.ok === "Изменить статус", JSON.stringify(ru));
    await yes(page);
    await page.waitForFunction(() => /В наличии/.test(document.querySelector("#piece-page .pc-state .state").textContent));
    await page.evaluate(() => setLang("en"));
    check("status: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("confirms: Make main", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const mains = () => mock.calls.filter((c) => c.action === "photo_main");
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    const ids = () => page.$$eval("#pc-photos li", (ns) => ns.map((n) => Number(n.getAttribute("data-photo"))));
    const mainIds = () => page.$$eval("#pc-photos li", (ns) => ns.filter((n) => [...n.querySelectorAll(".ph-tag")].some((t) => /^(Main|Главное)$/.test(t.textContent.trim()))).map((n) => Number(n.getAttribute("data-photo"))));
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    const list0 = await ids(), prev = (await mainIds())[0];
    const at = list0.length - 1, other = list0[at];
    let n0 = mains().length;
    await page.click(`#pc-photos [data-photo-main="${other}"]`);
    const i = await cfInfo(page);
    check("make main: asks first, the main photo was → becomes by place, the line about the list cards, the verb on a primary button, nothing sent yet",
      i.title === "Make this the main photo?" && rowsAre(i, [["Main photo", "Photo " + (list0.indexOf(prev) + 1), "Photo " + (at + 1)]]) && /The list cards show the main photo\./.test(i.text)
      && i.ok === "Make main" && i.primary && !i.danger && i.focus && i.cancel === "Cancel" && mains().length === n0, JSON.stringify(i));
    await no(page);
    check("make main: Cancel sends nothing and changes nothing", mains().length === n0 && (await ids()).join() === list0.join() && (await mainIds()).join() === String(prev));
    await page.click(`#pc-photos [data-photo-main="${other}"]`);
    await yes(page);
    await page.waitForFunction((o) => [...document.querySelectorAll("#pc-photos li")].some((n) => n.getAttribute("data-photo") === String(o) && /Main/.test(n.textContent)) && !S.pc.ed.busy, other);
    check("make main: once confirmed, photo_main is sent once for the piece and the photo, and it is Main", mains().length === n0 + 1 && mains().pop().photo_id === other && mains()[mains().length - 1].piece_id === sp.piece_id && (await mainIds()).join() === String(other));
    check("make main: no undo bar", !(await page.$(".kit-undo")));
    // the design's main is a photo of another colour: it asks all the same, naming it so
    await page.evaluate(() => { S.pc.ed.ph.main = "zz-another-colour-thumb.webp"; renderPiece(); });
    const l1 = await ids();
    await page.click(`#pc-photos [data-photo-main="${l1[1]}"]`);
    const i2 = await cfInfo(page);
    check("make main: a main of another colour still asks, was \"Another colour's photo\"", rowsAre(i2, [["Main photo", "Another colour's photo", "Photo 2"]]), JSON.stringify(i2.rows));
    await no(page);
    // no main at all: only the new one
    await page.evaluate(() => { S.pc.ed.ph.main = null; renderPiece(); });
    await page.click(`#pc-photos [data-photo-main="${l1[1]}"]`);
    const i3 = await cfInfo(page);
    check("make main: no main yet → only the new one", rowsAre(i3, [["Main photo", "", "Photo 2"]]), JSON.stringify(i3.rows));
    await no(page);
    // the page left while the question is open: nothing is sent
    n0 = mains().length;
    await page.click(`#pc-photos [data-photo-main="${l1[1]}"]`);
    await page.waitForSelector(CF);
    await page.evaluate(() => { S.pc.ed = null; renderPiece(); });
    await page.waitForTimeout(50);
    if (await page.$(CF)) await yes(page);
    await page.waitForTimeout(150);
    check("make main: a yes after the editor started again sends nothing", mains().length === n0);
    // the browser's Back while a question is open: the page goes, and a yes afterwards sends nothing
    const removes = () => mock.calls.filter((c) => c.action === "photo_remove");
    for (const [what, sel, sent] of [["Make main", "data-photo-main", mains], ["Remove photo", "data-photo-remove", removes]]) {
      await toList(page);
      await openId(page, sp.piece_id);
      await page.waitForSelector("#pc-photos li img");
      const pid = (await ids())[1], before = sent().length;
      await page.click(`#pc-photos [${sel}="${pid}"]`);
      await page.waitForSelector(CF);
      await page.goBack();
      await page.waitForFunction(() => !S.pc && location.hash === "#/pieces");
      if (await page.$(CF)) await yes(page);
      await page.waitForTimeout(150);
      check("make main: " + what + " confirmed after the browser's Back left the page sends nothing", sent().length === before && !(await page.$(CF)), sent().length - before);
    }
    await toList(page);
    // Russian
    await openId(page, sp.piece_id);
    await page.waitForSelector("#pc-photos li img");
    await page.evaluate(() => setLang("ru"));
    const l2 = await ids();
    await page.click(`#pc-photos [data-photo-main="${l2[2]}"]`);
    const ru = await cfInfo(page);
    check("make main RU: the question, the row, the line and the verb in Russian", ru.title === "Сделать это фото главным?" && rowsAre(ru, [["Главное фото", "Фото " + (l2.indexOf((await mainIds())[0]) + 1), "Фото 3"]])
      && /Карточки в списке показывают главное фото\./.test(ru.text) && ru.ok === "Сделать главным" && ru.cancel === "Отмена", JSON.stringify(ru));
    await no(page);
    await page.evaluate(() => setLang("en"));
    check("make main: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // the 390 px screenshot of the price question, in Russian
  if (SHOTS) await run("confirms: screenshot 390", async () => {
    const { ctx, page } = await setup(browser, { width: 390, height: 844 }, { touch: true, dsf: 2 });
    await settled(page);
    const pp = pieceOf("in_stock", (p) => p.barcode && p.variant_id && p.price_uzs);
    pp.price_uzs = 31500000;
    await page.evaluate(() => setLang("ru"));
    await openId(page, pp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForFunction(() => !document.querySelector("#pe-colour").disabled);
    await page.fill("#pe-price", "45 000 000");
    await page.click("#pe-fields-submit");
    await cfInfo(page); await page.waitForTimeout(400);
    await shot(page, "price-confirm-390-ru");
    await ctx.close();
  });

  // the 390 px screenshot of the Make main question, in Russian
  if (SHOTS) await run("confirms: screenshot make main 390", async () => {
    const { ctx, page } = await setup(browser, { width: 390, height: 844 }, { touch: true, dsf: 2 });
    await settled(page);
    const seed = mock.photos[0];
    const sp = mock.pieces.find((p) => p.model_id === seed.model_id && p.variant_id === seed.variant_id && p.state === "in_stock");
    await page.evaluate(() => setLang("ru"));
    await openId(page, sp.piece_id);
    await page.click("#pc-editor-switch");
    await page.waitForSelector("#pc-photos li img");
    const ids = await page.$$eval("#pc-photos [data-photo-main]", (ns) => ns.map((n) => n.getAttribute("data-photo-main")));
    await page.click(`#pc-photos [data-photo-main="${ids[ids.length - 1]}"]`);
    await cfInfo(page); await page.waitForTimeout(400);
    await shot(page, "make-main-390-ru");
    await ctx.close();
  });

  // ---- unsaved typing (ui/unsaved.js): Editor mode with a changed field or a status chosen, not yet submitted
  await run("unsaved typing", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const editCalls = (a) => mock.calls.filter((c) => c.action === a);
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    // the sheet's scrim covers the bar: a click is sent to the element itself, as Enter on it with the keyboard would
    const tap = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
    const confirms = () => page.evaluate(() => document.querySelectorAll(".kit-confirm").length);
    const kitQ = (i) => i.n === 1 && i.title === "Leave without saving?" && i.ok === "Leave" && i.cancel === "Stay" && i.focus;
    const hash = () => page.evaluate(() => location.hash);
    const tp = pieceOf("in_stock", (p) => p.barcode && p.size);
    const other = pieceOf("in_stock", (p) => p !== tp);
    const edOn = async () => { await openId(page, tp.piece_id); if (!(await page.evaluate(() => S.editor))) await page.click("#pc-editor-switch"); await page.waitForSelector("#pe-size"); };
    await page.evaluate(() => { location.hash = "#/pieces"; }); await page.waitForTimeout(60);
    await edOn();
    check("unsaved: Editor mode, nothing typed: beforeunload is not prevented", (await unloadPrevented()) === false);
    await page.click("#piece-back"); await page.waitForSelector("#piece-page", { state: "detached", timeout: 2000 }).catch(() => {});
    check("unsaved: Editor mode, nothing typed: Back leaves at once", (await confirms()) === 0 && !(await page.$("#piece-page")) && (await hash()) === "#/pieces");
    await edOn();
    const size0 = await page.inputValue("#pe-size");
    await page.fill("#pe-size", "Zz 1");
    check("unsaved: a changed field: beforeunload is prevented", (await unloadPrevented()) === true);
    await page.fill("#pe-size", size0);
    check("unsaved: typed back to what was loaded: not dirty (by value)", (await unloadPrevented()) === false);
    await page.selectOption("#pe-state", "damaged");
    check("unsaved: a status chosen and not submitted: dirty", (await unloadPrevented()) === true);
    await page.selectOption("#pe-state", "");
    await page.fill("#pe-size", "Zz 1");
    await page.focus("#pe-size");
    // the page's ways out, the Editor switch, and the bar's
    for (const [name, how] of [["the page's Back", () => page.click("#piece-back")],
      ["Editor mode off", () => page.click("#pc-editor-switch")],
      ["another piece", () => page.evaluate((i) => { openPiece(i); }, other.piece_id)],
      ["a tab", () => page.evaluate(() => { const a = document.querySelector("#tab-review"); a.click(); a.click(); })],
      ["the wordmark", () => tap("header.kit-head .kit-brand")],
      ["a tool in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key^="tool:"]'); }],
      ["a section in the burger", async () => { await tap("header.kit-head .kit-burger"); await page.waitForSelector("#kit-menu"); await tap('#kit-menu [data-kit-key="sec:1"]'); }],
      ["Lock", () => tap("header.kit-head [data-part=lock]")]]) {
      await how();
      const q = await cfInfo(page);
      check("unsaved: " + name + " asks once, with the kit's question", kitQ(q) && (await confirms()) === 1, q);
      await no(page);
      check("unsaved: Stay on " + name + " keeps the page, Editor mode, the text and the place", (await page.inputValue("#pe-size")) === "Zz 1" && !!(await page.$("#pc-editor-band"))
        && (await page.evaluate(() => S.pc && S.pc.id)) === tp.piece_id && (await hash()) === "#/piece/" + tp.piece_id && (await gates(page)).length === 0);
    }
    check("unsaved: Stay gives the focus back to the field", (await page.evaluate(() => document.activeElement && document.activeElement.id)) === "pe-size");
    // Leave on Editor mode off: the mode goes off, the typing is dropped; on again, the field is as loaded
    await page.click("#pc-editor-switch"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => !document.querySelector("#pc-editor-band"));
    check("unsaved: Leave on Editor mode off switches it off and drops the typing", (await unloadPrevented()) === false && editCalls("edit_piece").length === 0);
    await page.click("#pc-editor-switch"); await page.waitForSelector("#pe-size");
    check("unsaved: on again, the field is as loaded", (await page.inputValue("#pe-size")) === size0);
    // Leave on a tab
    await page.fill("#pe-size", "Zz 1");
    await tap("#tab-review"); await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/review"); await page.waitForTimeout(100);
    check("unsaved: Leave on a tab goes there, closes the page, sends nothing", !(await page.$("#piece-page")) && editCalls("edit_piece").length === 0 && (await unloadPrevented()) === false && (await confirms()) === 0);
    // Leave on the page's Back
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");    // Editor mode stays on while other pieces are opened
    await page.fill("#pe-size", "Zz 1");
    await page.click("#piece-back"); await cfInfo(page); await yes(page);
    await page.waitForSelector("#piece-page", { state: "detached" });
    check("unsaved: Leave on the page's Back goes back to the list and sends nothing", editCalls("edit_piece").length === 0 && (await unloadPrevented()) === false && (await hash()) === "#/pieces");
    // the browser's Back
    await page.evaluate(() => { location.hash = "#/review"; }); await page.waitForTimeout(60);
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 2"); await page.waitForTimeout(50);
    const before = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterStay = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    check("unsaved: Stay on Back keeps the address, the history and the text", afterStay.hash === before.hash && afterStay.len === before.len && (await page.inputValue("#pe-size")) === "Zz 2", { before, afterStay });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/pieces"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back goes where one Back would have gone (the list) and drops the typing", !(await page.$("#piece-page")) && (await confirms()) === 0 && (await unloadPrevented()) === false);
    // a design chosen (a search by its button, then the list), nothing typed in the fields: Back asks all the same
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-design-q", "zz-"); await page.click("#pe-design-go");
    await page.waitForSelector("#pe-design option[value^='ZM-']", { state: "attached" });
    check("unsaved: a design search alone is not dirty", (await unloadPrevented()) === false);
    const dsg = await page.$eval("#pe-design option[value^='ZM-']", (n) => n.value);
    await page.selectOption("#pe-design", dsg);
    await page.waitForFunction((v) => S.pc && S.pc.ed && S.pc.ed.fx.design === v, dsg);
    check("unsaved: a design chosen makes the piece dirty", (await unloadPrevented()) === true);
    const beforeD = await page.evaluate(() => ({ hash: location.hash, len: history.length }));
    await page.goBack().catch(() => {});
    check("unsaved: after a design chosen, Back asks once", kitQ(await cfInfo(page)));
    await no(page); await page.waitForTimeout(100);
    const afterD = await page.evaluate(() => ({ hash: location.hash, len: history.length, design: S.pc && S.pc.ed && S.pc.ed.fx.design }));
    check("unsaved: Stay on Back after a design keeps the address, the history and the design", afterD.hash === beforeD.hash && afterD.len === beforeD.len && afterD.design === dsg, { beforeD, afterD });
    await page.goBack().catch(() => {});
    await cfInfo(page); await yes(page);
    await page.waitForFunction(() => location.hash === "#/pieces"); await page.waitForTimeout(150);
    check("unsaved: Leave on Back after a design goes back, closes the piece, sends nothing", !(await page.$("#piece-page")) && (await confirms()) === 0 && (await unloadPrevented()) === false && editCalls("edit_piece").length === 0);
    // a refused save still asks; a saved one does not
    await page.evaluate(() => { location.hash = "#/pieces"; }); await settled(page);
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-price", "abc");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => !document.querySelector("#pe-fields-err").hidden);
    check("unsaved: after a refused save it is still dirty", (await unloadPrevented()) === true);
    await page.click("#piece-back");
    check("unsaved: after a refused save Back still asks", kitQ(await cfInfo(page)));
    await no(page);
    await page.fill("#pe-price", String(tp.price_uzs || ""));
    await page.fill("#pe-size", "Zz 3");
    await page.click("#pe-fields-submit");
    await page.waitForFunction(() => /Zz 3/.test(document.querySelector("#pc-facts").textContent));
    check("unsaved: after a save nothing is dirty", (await unloadPrevented()) === false);
    await page.click("#piece-back"); await page.waitForSelector("#piece-page", { state: "detached", timeout: 2000 }).catch(() => {});
    check("unsaved: after a save Back leaves at once (past the kit's guard step), to the list", (await confirms()) === 0 && !(await page.$("#piece-page")) && (await hash()) === "#/pieces");
    // Leave on Lock: locked, nothing sent
    await openId(page, tp.piece_id); await page.waitForSelector("#pe-size");
    await page.fill("#pe-size", "Zz 4");
    const n = editCalls("edit_piece").length;
    await tap("header.kit-head [data-part=lock]"); await cfInfo(page); await yes(page);
    await handedOver(page);
    check("unsaved: Leave on Lock locks and sends nothing", editCalls("edit_piece").length === n && (await unloadPrevented()) === false);
    check("unsaved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
