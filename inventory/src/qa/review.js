// Review (#/review) and Colibri differences (#/colibri).
// One of the files qa/test.js runs; alone:  node qa/test.js review
const { mock, check, norm, CF, yes, no, cfInfo, setup, handedOver, settled, wrappedTags, noHScroll, listCalls,
  chooseLang, back, openId } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------------------- the review queue
  const KIND_EN = { missing_from_export: "Missing from the stock export", serial_reused: "Serial number reused", ticket_conflict: "Sale conflicts with stock",
    overdue_in_transit: "Overdue in transit", dropped_from_incoming: "Dropped from incoming" };
  const KIND_RU = { missing_from_export: "Нет в выгрузке остатков", serial_reused: "Повторное использование серийного номера", ticket_conflict: "Продажа противоречит остаткам",
    overdue_in_transit: "Задерживается в пути", dropped_from_incoming: "Выпало из поступлений" };
  const ANS_EN = { sold: "Sold", damaged: "Damaged", booked_out: "Marketing", still_in_stock: "Still in stock", still_in_transit: "Still in transit", not_delivered: "Not delivered" };
  const ANS_RU = { sold: "Продано", damaged: "Повреждено", booked_out: "Маркетинг", still_in_stock: "Есть в наличии", still_in_transit: "Всё ещё в пути", not_delivered: "Не поставлено" };
  const KIND_ANS = { missing_from_export: ["sold", "damaged", "booked_out", "still_in_stock"], serial_reused: ["sold", "damaged", "booked_out", "still_in_stock"],
    ticket_conflict: ["sold", "damaged", "booked_out", "still_in_stock"], overdue_in_transit: ["still_in_transit", "not_delivered"], dropped_from_incoming: ["still_in_transit", "not_delivered"] };
  const resolveCalls = () => mock.calls.filter((c) => c.action === "resolve");
  const rvRows = (page) => page.$$eval("#rv-rows tr.rrow", (ns) => ns.map((n) => ({ id: n.getAttribute("data-review"), cells: [...n.children].map((c) => (c.querySelector(".rk-word") || c).textContent.replace(/[\s  ]+/g, " ").trim()),
    note: n.querySelector(".rv-note") ? n.querySelector(".rv-note").textContent.trim() : null,
    answers: [...n.querySelectorAll("button[data-answer]")].map((b) => b.getAttribute("data-answer") + ":" + b.textContent.trim()) })));
  const rvTab = (page) => page.$eval("#tab-review", (n) => n.textContent.trim());
  const openReview = async (page) => { await page.click("#tab-review"); await page.waitForSelector("#rv-rows tr.rrow, #rv-empty"); };
  await run("review queue", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    check("review: the tab shows the count of open items right after login", (await rvTab(page)) === "Review 5", await rvTab(page));
    await openReview(page);
    const rows = await rvRows(page);
    check("review: five rows, oldest first, one of each kind", rows.length === 5 && rows.map((r) => r.cells[0]).join("|") === Object.values(KIND_EN).join("|"), rows.map((r) => r.cells[0]).join("|"));
    const r1 = rows[0];
    const p0 = mock.pieces[0];
    check("review: a row lists the piece's name over Brand · serial, the state word and the raised date",
      r1.cells[1] === p0.model_name + " " + p0.brand + " · " + p0.serial && r1.cells[2] === "In stock" && /^\d{1,2} [A-Z][a-z]{2} 2026$/.test(r1.cells[3]), JSON.stringify(r1.cells));
    // Codex (PR #11): the diagnostic note the import wrote is shown with the review, before anyone closes it
    check("review: the import's note is shown under the kind; none where there is none",
      rows[2].note === "Ticket D-000777, line 1, sold this piece, but it is missing from the sales file" && rows[1].note === "This serial was sold or marked Not received before" && rows[0].note === null, JSON.stringify(rows.map((r) => r.note)));
    // every sentence the load and the till write is known, in both languages; a colleague's own words stay as written
    const said = await page.evaluate(() => {
      const all = ["serial AB 12 is in the stock load but was sold on D-000777", "serial was sold or not received before", "sale line 5b1c9a52-0000-4000-8000-00000000000a on a piece that is sold",
        "refund line 5b1c9a52-0000-4000-8000-00000000000a but the serial is live as another piece", "ticket D-000777 date moved from 2026-11-03 to 2026-11-04 after it sold this piece",
        "ticket D-000777 line 1 sold this piece but is missing from the sales export", "ticket D-000777 line 1 sold this piece but the sales export now shows serial none (sale)"];
      const own = "ticket was wrong, asked the cashier", was = LANG, out = { own: [] };
      for (const l of ["en", "ru"]) { LANG = l; out[l] = all.map(reviewNote); out.own.push(reviewNote(own)); }
      LANG = was;
      return { ...out, all };
    });
    check("review: each sentence of the load and the till is said in the page's language", said.en.every((t, i) => t !== said.all[i] && !/[{}]|export|load|5b1c/.test(t)) && said.ru.every((t) => /^[А-Я]/.test(t) && !/[{}]|[a-z]{3}|5b1c/.test(t))
      && /\b3 ноя/.test(said.ru[4]) && said.ru[2].includes("«Продано»"), JSON.stringify(said));
    check("review: a colleague's own note stays as written", said.own.every((t) => t === "ticket was wrong, asked the cashier"), said.own.join("|"));
    check("review: the headings are Kind, Piece, State, Raised, Answer", (await page.$$eval("#rv-table thead th", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Kind,Piece,State,Raised,Answer");
    const kinds = Object.keys(KIND_EN);
    check("review: each row offers exactly its kind's answers, in words", rows.every((r, i) => r.answers.join() === KIND_ANS[kinds[i]].map((a) => a + ":" + ANS_EN[a]).join()), JSON.stringify(rows.map((r) => r.answers)));
    check("review: the answer buttons are 44 px targets", await page.$$eval("#rv-rows button", (ns) => ns.every((n) => n.getBoundingClientRect().height >= 43.5)));
    // the piece opens its page; Back comes back to the queue, the piece's button focused
    await page.click(`#rv-rows tr.rrow[data-review="1"] .rv-piece`);
    await page.waitForSelector("#piece-page #pc-title");
    check("review: clicking the piece opens the piece's page", (await page.textContent("#pc-label")).includes(p0.serial) && await page.evaluate((i) => location.hash === "#/piece/" + i, p0.piece_id));
    await back(page);
    await page.waitForSelector("#rv-rows");
    check("review: Back comes back to the queue, the piece's button focused", await page.evaluate(() => location.hash === "#/review" && document.activeElement === document.querySelector('#rv-rows tr.rrow[data-review="1"] .rv-piece')));
    // an answer opens the note field; Cancel closes it
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="still_in_stock"]');
    await page.waitForSelector("#rv-form");
    check("review: an answer opens a note field and Close the review under the row", !!(await page.$("#rv-note")) && (await page.textContent("#rv-confirm")) === "Close the review");
    await page.click("#rv-cancel");
    check("review: Cancel closes it without a request", !(await page.$("#rv-form")) && resolveCalls().length === 0);
    // resolve with a note
    await page.click('#rv-rows tr.rrow[data-review="2"] button[data-answer="damaged"]');
    await page.fill("#rv-note", "Clasp found bent");
    await page.click("#rv-confirm");
    await page.waitForSelector(CF);
    check("review: Close the review asks \"Close this review?\"", /Close this review\?/.test(await page.textContent(CF)));
    const rvi = await cfInfo(page);
    check("review: the kit's confirm, same lines, the verb on a primary button, Cancel focused, no list", rvi.title === "Close this review?" && rvi.ok === "Close the review" && rvi.primary && rvi.focus &&
      rvi.text.includes("Answer: Damaged") && rvi.text.includes("Clasp found bent") && rvi.rows.length === 0, JSON.stringify(rvi));
    await no(page);
    check("review: Cancel in the confirm sends nothing and keeps the answer form", resolveCalls().length === 0 && !!(await page.$("#rv-note")) && (await page.inputValue("#rv-note")) === "Clasp found bent");
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 4);
    const c = resolveCalls();
    check("review: resolve is sent with the review, the answer and the note", c.length === 1 && c[0].review_id === 2 && c[0].resolution === "damaged" && c[0].note === "Clasp found bent", JSON.stringify(c));
    check("review: the row is gone and the count drops", !(await page.$('tr.rrow[data-review="2"]')) && (await rvTab(page)) === "Review 4", await rvTab(page));
    check("review: toast \"Review closed.\"", /Review closed\./.test(await page.textContent("#toast")));
    check("review: the resolution changed the piece (damaged) in the mock", mock.pieces[5].state === "damaged");
    // the list shows it too
    const before = listCalls().length;
    await page.click("#tab-pieces");
    await settled(page);
    check("review: the list is refreshed after a resolve", listCalls().length > before && /damaged/.test(await page.textContent("#totals")));
    // 409 keeps the row
    await openReview(page);
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="sold"]');
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForSelector(".rv-err:not([hidden])");
    check("review: a 409 shows the database sentence verbatim under the row", norm(await page.textContent(".rv-err")) === "state in_stock → sold is not allowed", await page.textContent(".rv-err"));
    check("review: and keeps the row and the count", (await rvRows(page)).length === 4 && (await rvTab(page)) === "Review 4");
    check("review: and reloads the reviews", mock.calls.filter((x) => x.action === "reviews").length >= 4);
    // in-transit kinds
    await page.click('#rv-rows tr.rrow[data-review="4"] button[data-answer="not_delivered"]');
    await page.fill("#rv-note", "Supplier confirms it did not ship");
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 3);
    check("review: Not delivered closes an overdue-in-transit item", mock.pieces[40].state === "not_received" && (await rvTab(page)) === "Review 3");
    // the piece's page lists its open review; once resolved, the page no longer does
    await page.click('#rv-rows tr.rrow[data-review="3"] .rv-piece');
    await page.waitForSelector("#pc-title");
    check("review: the piece's page lists the review", /Sale conflicts with stock/.test(await page.textContent("#pc-reviews")));
    const p3 = await page.evaluate(() => S.pc.id);
    await back(page);
    await page.click('#rv-rows tr.rrow[data-review="3"] button[data-answer="still_in_stock"]');
    await page.click("#rv-confirm");
    await yes(page);
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 2);
    await openId(page, p3);
    check("review: the piece's page after a resolve has no open review left", !(await page.$("#pc-reviews")) && !!(await page.$("#pc-title")));
    check("review: no script errors, no foreign requests", errors.length === 0 && foreign.length === 0, errors.concat(foreign).join(" | "));
    await ctx.close();
  });

  await run("review queue mock mirrors the database", async () => {
    mock.reset();
    const tok = mock.signIn("demo").token;
    const call = (b) => mock.handle(Object.assign({ action: "resolve", token: tok }, b));
    mock.reviews[0].status = "resolved";
    const closed = call({ review_id: 1, resolution: "nonsense" });
    check("mock: a closed review with a bad answer says \"is not open\" first", closed[0] === 409 && closed[1].error === "review 1 is not open", JSON.stringify(closed));
    const bad = call({ review_id: 4, resolution: "sold" });
    check("mock: an answer not allowed for the kind names the kind", bad[0] === 409 && bad[1].error === "resolution sold is not allowed for overdue_in_transit", JSON.stringify(bad));
    const unk = call({ review_id: 4, resolution: "nonsense" });
    check("mock: an unknown word falls out of the per-kind check", unk[1].error === "resolution nonsense is not allowed for overdue_in_transit", JSON.stringify(unk));
  });

  await run("review queue focus and double submit", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await openReview(page);
    const active = () => page.evaluate(() => { const a = document.activeElement; return a === document.body ? "body" : (a.closest("tr.rrow") ? a.closest("tr.rrow").getAttribute("data-review") : "") + ":" + (a.getAttribute("data-answer") || a.id); });
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="sold"]');
    await page.click("#rv-cancel");
    check("review focus: Cancel returns to that row's answer button", (await active()) === "1:sold", await active());
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="sold"]');
    await page.click("#rv-confirm");
    await no(page);
    check("review focus: a declined confirmation returns to the note field", (await active()) === ":rv-note", await active());
    await page.click("#rv-cancel");
    // double click on Confirm while the request is held
    mock.delay.resolve = 500;
    await page.click('#rv-rows tr.rrow[data-review="5"] button[data-answer="still_in_transit"]');
    const rcount = () => mock.calls.filter((x) => x.action === "reviews").length;
    const rc0 = rcount();
    const draws = () => page.$eval("#rv-host", (n) => Number(n.getAttribute("data-draws")));
    const d0 = await draws();
    await page.click("#rv-confirm");
    await yes(page);
    await page.$eval("#rv-confirm", (n) => { n.click(); n.click(); }).catch(() => {});
    await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 4);
    // the reload after the resolve has been asked for (calls rise) and its answer drawn (busy, success, reload = 3 draws)
    await page.waitForFunction((n) => Number(document.querySelector("#rv-host").getAttribute("data-draws")) >= n, d0 + 3);
    check("review: the reviews are reloaded after a resolve", rcount() > rc0);
    check("review: a double click on Confirm sends one resolve", resolveCalls().length === 1, String(resolveCalls().length));
    const a = await active();
    check("review focus: after a resolve it lands on the next row's first answer", a === "4:still_in_transit", a);
    delete mock.delay.resolve;
    for (const id of [4, 3, 2, 1]) {
      const first = await page.$eval(`#rv-rows tr.rrow[data-review="${id}"]`, (r) => { const b = r.querySelectorAll("button[data-answer]"); return b[b.length - (b.length > 2 ? 1 : 2)].getAttribute("data-answer"); });
      await page.click(`#rv-rows tr.rrow[data-review="${id}"] button[data-answer="${first}"]`);
      await page.click("#rv-confirm");
      await yes(page);
      await page.waitForFunction((n) => document.querySelectorAll("#rv-rows tr.rrow").length === n, id - 1).catch(() => {});
      if (id === 1) await page.waitForSelector("#rv-empty");
    }
    check("review focus: with the list empty it lands on the tab", await page.evaluate(() => document.activeElement.id === "tab-review"));
    check("review focus: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("review queue focus after a piece's page", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await openReview(page);
    await page.click('#rv-rows tr.rrow[data-review="2"] .rv-piece');
    await page.waitForSelector("#piece-page #pc-title");
    check("review focus: the piece's page has the focus on its heading", await page.evaluate(() => document.activeElement === document.querySelector("#pc-title")));
    // the browser's Back: the queue as it was, and the piece's button keeps the focus through the queue's reload
    const r0 = mock.calls.filter((x) => x.action === "reviews").length;
    await page.goBack();
    await page.waitForSelector("#rv-rows");
    await page.waitForTimeout(300);
    check("review focus: browser Back to the queue, the piece's button focused after the reload", mock.calls.filter((x) => x.action === "reviews").length > r0 &&
      await page.evaluate(() => location.hash === "#/review" && document.activeElement === document.querySelector('#rv-rows tr.rrow[data-review="2"] .rv-piece')));
    check("review focus (piece page): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("review queue empty and without manage", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "look" });
    await settled(page);
    check("review (view only): the count is there", (await rvTab(page)) === "Review 5");
    await openReview(page);
    const rows = await rvRows(page);
    check("review (view only): the list, no Answer column and no buttons", rows.length === 5 && !(await page.$("#rv-rows button[data-answer]")) &&
      (await page.$$eval("#rv-table thead th", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Kind,Piece,State,Raised");
    check("review (view only): the piece still opens its page", await (async () => { await page.click("#rv-rows tr.rrow .rv-piece"); await page.waitForSelector("#pc-title"); return true; })());
    await back(page);
    await ctx.close();
    // empty
    const t = await setup(browser, { width: 1280, height: 800 });
    await settled(t.page);                           // the start-up must be over before the page is loaded again (a reload in the middle of it was the flaky wait)
    mock.reviews.forEach((r) => { r.status = "resolved"; });
    await t.page.reload();
    await t.page.waitForSelector("#rows");
    check("review (empty): the tab shows just Review", (await rvTab(t.page)) === "Review");
    await openReview(t.page);
    check("review (empty): \"No open reviews.\" in the serif line", await t.page.$eval("#rv-empty", (n) => /No open reviews\./.test(n.textContent) && /Palatino/.test(getComputedStyle(n).fontFamily)));
    await t.ctx.close();
    check("review (empty): no script errors", errors.length === 0 && t.errors.length === 0, errors.concat(t.errors).join(" | "));
  });

  // ---------------------------------------------------------------- Colibri differences (one register)
  await run("colibri differences", async () => {
    mock.reset();
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await settled(page);
    const dfTab = () => page.$eval("#tab-colibri", (n) => n.textContent.trim());
    const drawn = async () => { const n = await page.$eval("#df-host", (h) => h.getAttribute("data-draws")); return n; };
    const afterDraw = async (act) => { const before = await drawn(); await act(); await page.waitForFunction((b) => { const h = document.querySelector("#df-host"); return h && h.getAttribute("data-draws") !== b && !S.df.busy; }, before); };
    const rows = () => page.$$eval("#df-rows tr.drow", (ns) => ns.map((n) => ({ id: n.getAttribute("data-diff"), serial: n.querySelector(".serial").textContent, field: n.querySelector(".df-fld").textContent,
      ours: n.querySelector(".dv.ours .dv-val").textContent, col: n.querySelector(".dv.col .dv-val").textContent })));
    await page.waitForFunction(() => / 5$/.test(document.querySelector("#tab-colibri").textContent));
    check("colibri: the tab carries the open count", (await dfTab()) === "Colibri 5", await dfTab());
    await page.click("#tab-colibri");
    await page.waitForSelector("#df-rows tr.drow");
    let rs = await rows();
    const heads = await page.$$eval("#df-table thead th", (ns) => ns.map((n) => n.textContent.trim()).filter(Boolean));
    check("colibri: columns Piece, Field, Ours, Colibri, Load date, Answer", heads.join() === "Piece,Field,Ours,Colibri,Load date,Answer", heads.join());
    check("colibri: five open lines, two on one piece", rs.length === 5 && rs.filter((r) => r.serial === mock.pieces[2].serial).length === 2, JSON.stringify(rs));
    const priceRow = rs.find((r) => r.field === "Price" && r.serial === mock.pieces[2].serial);
    const listPrice = await page.evaluate((n) => fmtUZS(n), mock.pieces[2].price_uzs);
    check("colibri: a price is shown as prices are elsewhere in Stock", priceRow && priceRow.ours === listPrice && /\D/.test(priceRow.ours), JSON.stringify(priceRow));
    check("colibri: count line says 5 open", /5 open/.test(await page.textContent("#df-count")));

    // keep ours on one line: no question, the line goes, the count drops
    const calls0 = mock.calls.filter((c) => c.action === "diff_decide").length;
    await afterDraw(() => page.click('#df-rows tr.drow[data-diff="' + priceRow.id + '"] .df-keep'));
    rs = await rows();
    const last = mock.calls.filter((c) => c.action === "diff_decide").pop();
    check("colibri: Keep ours removes the line without a question", rs.length === 4 && !rs.some((r) => r.id === priceRow.id) && !(await page.$(CF + " [data-kit-ok]")), JSON.stringify(rs));
    check("colibri: one call, by id, take false", mock.calls.filter((c) => c.action === "diff_decide").length === calls0 + 1 && last.take === false && last.ids.join() === priceRow.id, JSON.stringify(last));
    check("colibri: the tab count follows", (await dfTab()) === "Colibri 4", await dfTab());
    check("colibri: the piece keeps its price", mock.pieces[2].price_uzs === Number(mock.diffs.find((d) => String(d.diff_id) === priceRow.id).ours));

    // take Colibri's on one line: the piece changes, the toast says so
    const sizeRow = rs.find((r) => r.field === "Size");
    await afterDraw(() => page.click('#df-rows tr.drow[data-diff="' + sizeRow.id + '"] .df-take'));
    check("colibri: Take Colibri's changes the piece", mock.pieces[2].size === "53" && (await rows()).length === 3);
    check("colibri: toast Updated from Colibri.", /Updated from Colibri\./.test(await page.textContent(".toast, #toast")));

    // two ticked lines, kept in one call
    rs = await rows();
    await page.check('#df-rows input[data-diff="' + rs[0].id + '"]');
    await page.check('#df-rows input[data-diff="' + rs[1].id + '"]');
    check("colibri: the bar counts the ticked lines and offers the two answers for them", /2 selected/.test(await page.textContent("#df-count")) && !!(await page.$("#df-keep-sel")) && !(await page.$("#df-keep-all")));
    await afterDraw(async () => { await page.click("#df-keep-sel"); await yes(page); });
    const two = mock.calls.filter((c) => c.action === "diff_decide").pop();
    check("colibri: both ticked lines decided in one call with ids", two.ids.length === 2 && two.take === false && !two.filters && (await rows()).length === 1, JSON.stringify(two));
    await ctx.close();
    check("colibri: no script errors", errors.length === 0, errors.join(" | "));

    // everything the filters show, after a question
    mock.reset();
    const t = await setup(browser, { width: 1280, height: 900 });
    await settled(t.page); await t.page.click("#tab-colibri");
    await t.page.waitForSelector("#df-rows tr.drow");
    const before = await t.page.$eval("#df-host", (h) => h.getAttribute("data-draws"));
    await t.page.selectOption("#df-field", "price");
    await t.page.waitForFunction((b) => document.querySelector("#df-host").getAttribute("data-draws") !== b && document.querySelectorAll("#df-rows tr.drow").length === 2, before);
    check("colibri: the Field filter leaves the price lines", (await t.page.$$eval("#df-rows .df-fld", (ns) => ns.map((n) => n.textContent))).join() === "Price,Price");
    const shown = await t.page.$$eval("#df-rows tr.drow", (ns) => ns.map((n) => [n.querySelector(".serial").textContent + " · " + n.querySelector(".df-fld").textContent,
      n.querySelector(".dv.ours .dv-val").textContent, n.querySelector(".dv.col .dv-val").textContent]));
    const d0 = mock.calls.filter((c) => c.action === "diff_decide").length;
    await t.page.click("#df-take-all");
    const tki = await cfInfo(t.page);
    check("colibri: take all shown asks on the kit's confirm, Take Colibri's on a primary button, Cancel focused", tki.title === "Take Colibri's: all 2?" && tki.text.includes("Price") && tki.ok === "Take Colibri's" &&
      tki.primary && tki.focus && tki.text.includes("The pieces change at once. Their history keeps the old values."), JSON.stringify(tki));
    check("colibri: take's list of changes: each line, ours → Colibri's", JSON.stringify(tki.rows) === JSON.stringify(shown.map((r) => r.map((x) => x.replace(/\s+/g, " ").trim()))), JSON.stringify([tki.rows, shown]));
    await no(t.page);
    check("colibri: Cancel sends nothing", mock.calls.filter((c) => c.action === "diff_decide").length === d0 && (await t.page.$$("#df-rows tr.drow")).length === 2);
    check("colibri: the buttons for all carry the number they decide", (await t.page.textContent("#df-keep-all")) === "Keep ours: all 2" && (await t.page.textContent("#df-take-all")) === "Take Colibri's: all 2");
    await t.page.click("#df-keep-all");
    await t.page.waitForFunction(() => /Keep ours: all 2\?/.test(document.querySelector(".kit-confirm").textContent));
    check("colibri: all asks first, with the number", true);
    const kpi = await cfInfo(t.page);
    check("colibri: keep all shown, Keep ours on a primary button, plain (nothing on the piece changes)", kpi.ok === "Keep ours" && kpi.primary && kpi.focus && kpi.rows.length === 0 &&
      kpi.text.includes("Colibri will not raise these values again."), JSON.stringify(kpi));
    await yes(t.page);
    await t.page.waitForFunction(() => document.querySelectorAll("#df-rows tr.drow").length === 3 && !document.querySelector("#df-field").value);
    check("colibri: with the filter's last line gone, the list is back to everything open", true);
    const all = mock.calls.filter((c) => c.action === "diff_decide").pop();
    check("colibri: all shown sends the two lines counted, not the filters, and what is shown for the list that comes back", all && all.ids.length === 2 && all.filters === undefined && all.shown.field === "price" && all.take === false, JSON.stringify(all));
    check("colibri: the other three lines are still open", mock.diffs.filter((d) => d.status === "open").length === 3 && mock.diffs.filter((d) => d.status === "kept").length === 2);
    await t.ctx.close();
    check("colibri (all shown): no script errors", t.errors.length === 0, t.errors.join(" | "));

    // no manage right: no tab, and the address shows the pieces
    const v = await setup(browser, { width: 1280, height: 900 }, { pass: "look" });
    await settled(v.page); await v.page.evaluate(() => { location.hash = "#/colibri"; }); await v.page.waitForTimeout(300);
    check("colibri: no tab and no screen without the manage right", !(await v.page.$("#tab-colibri")) && !(await v.page.$("#screen-colibri")) && !!(await v.page.$("#rows")));
    const vt = mock.signIn("look").token;
    check("colibri: the API refuses a viewer", mock.handle({ action: "diffs", token: vt })[0] === 403 && mock.handle({ action: "diff_decide", token: vt, take: false, ids: [1] })[0] === 403);
    await v.ctx.close();

    // empty
    const e = await setup(browser, { width: 1280, height: 900 });
    mock.diffs.forEach((d) => { d.status = "kept"; });
    await e.page.reload();
    await e.page.waitForSelector("#rows");
    await e.page.click("#tab-colibri");
    await e.page.waitForSelector("#df-empty");
    check("colibri (empty): the tab shows no count and the screen says they agree", (await e.page.$eval("#tab-colibri", (n) => n.textContent.trim())) === "Colibri"
      && /No differences\. Colibri and Stock agree\./.test(await e.page.textContent("#df-empty")));
    await e.ctx.close();

    // RU and phone
    mock.reset();
    const ph = await setup(browser, { width: 390, height: 844 });
    await settled(ph.page); await ph.page.evaluate(() => { location.hash = "#/colibri"; });
    await ph.page.waitForSelector("#df-rows tr.drow");
    const fit = await ph.page.evaluate(() => {
      const row = document.querySelector("#df-rows tr.drow"), k = row.querySelector(".df-keep").getBoundingClientRect(), t = row.querySelector(".df-take").getBoundingClientRect();
      return { noScroll: document.documentElement.scrollWidth <= window.innerWidth, inView: k.left >= 0 && t.right <= window.innerWidth, tall: k.height >= 44 && t.height >= 44,
        labels: [...row.querySelectorAll("td.dv")].map((n) => getComputedStyle(n, "::before").content).join() };
    });
    check("colibri phone: a line is a card, both answers reachable, values labelled, no sideways scroll", fit.noScroll && fit.inView && fit.tall && fit.labels === '"Ours","Colibri"', JSON.stringify(fit));
    await ph.page.evaluate(() => setLang("ru"));
    await ph.page.waitForSelector("#df-rows tr.drow");
    check("colibri RU: answers in Russian", (await ph.page.textContent("#df-rows .df-keep")) === "Оставить наше" && (await ph.page.textContent("#df-rows .df-take")) === "Взять из Colibri");
    await ph.ctx.close();
    check("colibri phone: no script errors", ph.errors.length === 0, ph.errors.join(" | "));
  });

  // more than one page (the service cuts the list at 100 lines)
  const manyDiffs = (n) => {
    const have = mock.diffs.length, brands = ["Zz Jeweller", "Zz Atelier", "Zz Other"];
    for (let k = have; k < n; k++) { const p = mock.pieces[k % 30];
      mock.diffs.push({ diff_id: 1000 + k, piece_id: p.piece_id, brand: brands[k % 3], serial: "ZZ-" + String(k).padStart(5, "0"), article: "ZZ" + k, field: k % 4 ? "price" : "size",
        ours: k % 4 ? "1000000" : "52", colibri: k % 4 ? "2000000" : "53", raised_at: "2026-11-20T10:00:00Z", status: "open" }); }
  };
  await run("colibri differences on several pages", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    manyDiffs(240);
    await page.reload();
    await settled(page);
    await page.click("#tab-colibri");
    await page.waitForSelector("#df-pager");
    const asks = () => mock.calls.filter((c) => c.action === "diffs"), decided = () => mock.calls.filter((c) => c.action === "diff_decide");
    const serials = () => page.$$eval("#df-rows .serial", (ns) => ns.map((n) => n.textContent));
    const onPage = (n) => page.waitForFunction((n) => { const p = document.querySelector("#df-pager .pg-n"); return p && !S.df.busy && p.textContent.startsWith("Page " + n + " "); }, n);
    const p1 = await serials();
    check("colibri pages: 100 lines, Page 1 of 3, 1–100 of 240, Previous off", p1.length === 100 && (await page.textContent("#df-pager .pg-n")) === "Page 1 of 3" && (await page.textContent("#df-pager .pg-count")) === "1–100 of 240" &&
      await page.$eval("#df-prev", (b) => b.disabled) && !(await page.$eval("#df-next", (b) => b.disabled)));
    check("colibri pages: the first page is asked for as before, without a page number", asks().every((c) => !("page" in c.filters)));
    check("colibri pages: all says 240, not 100", (await page.textContent("#df-take-all")) === "Take Colibri's: all 240" && (await page.textContent("#df-count")) === "240 open");
    await page.check("#df-rows input[data-diff]");
    await page.click("#df-next"); await onPage(2);
    const p2 = await serials();
    check("colibri pages: Next asks for page 2 and shows other lines", asks().pop().filters.page === 2 && p2.length === 100 && !p2.some((s) => p1.includes(s)) && (await page.textContent("#df-pager .pg-count")) === "101–200 of 240");
    check("colibri pages: it starts at the top, the heading focused, the ticks of the page before are gone", await page.evaluate(() => window.scrollY === 0 && document.activeElement.id === "df-title" && S.df.sel.size === 0 && !!document.querySelector("#df-take-all")));
    // one line decided on page 2: page 2 stays, although the answer to a decision is always page 1
    const id = await page.$eval("#df-rows tr.drow", (r) => Number(r.getAttribute("data-diff")));
    await page.click("#df-rows .df-keep");
    await page.waitForFunction((i) => !S.df.busy && !document.querySelector('#df-rows tr[data-diff="' + i + '"]'), id);
    check("colibri pages: a line decided on page 2 leaves the person on page 2", (await page.textContent("#df-pager .pg-n")) === "Page 2 of 3" && (await page.textContent("#df-count")) === "239 open" && (await serials()).length === 100 && decided().pop().ids.join() === String(id));
    // the whole of the last page decided: the page before it is the last now
    await page.click("#df-next"); await onPage(3);
    check("colibri pages: the last page has the rest, Next off", (await serials()).length === 39 && await page.$eval("#df-next", (b) => b.disabled));
    await page.check("#df-all");
    await page.click("#df-keep-sel"); await yes(page); await onPage(2);
    check("colibri pages: the last page emptied, the page before it is shown", (await page.textContent("#df-pager .pg-n")) === "Page 2 of 2" && (await serials()).length === 100 && decided().pop().ids.length === 39);
    // a filter starts at page 1; what "all" sends is the filter of the lines on screen
    await page.selectOption("#df-field", "price"); await onPage(1);
    const nPrice = mock.diffs.filter((d) => d.status === "open" && d.field === "price").length;
    check("colibri pages: a filter goes to page 1", !("page" in asks().pop().filters) && nPrice > 100 && (await page.textContent("#df-keep-all")) === "Keep ours: all " + nPrice);
    await page.click("#df-keep-all");
    const k = await cfInfo(page);
    check("colibri pages: the question says how many, the filter and that it is every page", k.title === "Keep ours: all " + nPrice + "?" && k.text.includes("Price") && k.text.includes("All pages, not only the lines on this one."), JSON.stringify(k));
    await no(page);
    const sizes = () => mock.diffs.filter((d) => d.status === "open" && d.field === "size").length, size0 = sizes();
    await page.click("#df-keep-all");
    await yes(page);
    await page.waitForFunction(() => !S.df.busy && S.df.data && S.df.data.total < 100);
    const all = decided().pop();
    check("colibri pages: all decides the lines of that filter on every page, and no other", all.ids.length === nPrice && all.shown.field === "price" && mock.diffs.every((d) => d.field !== "price" || d.status === "kept") && sizes() === size0, JSON.stringify(all.shown));
    check("colibri pages: one page, no pager", !(await page.$("#df-pager")));
    check("colibri pages: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("colibri differences, a page that does not come", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    manyDiffs(150);
    await page.reload();
    await settled(page);
    await page.click("#tab-colibri");
    await page.waitForSelector("#df-pager");
    await page.waitForTimeout(300);
    mock.failNext = "diffs";
    await page.click("#df-next");
    await page.waitForSelector("#toast.err.show");
    check("colibri pages: a page that does not come says so and leaves page 1", (await page.textContent("#df-pager .pg-n")) === "Page 1 of 2" && (await page.$$("#df-rows tr.drow")).length === 100 && await page.evaluate(() => S.df.page === 1));
    mock.failNext = "diffs";
    await page.selectOption("#df-field", "size");
    await page.waitForFunction(() => !document.querySelector("#df-field").value);
    check("colibri pages: nor does a filter: the select goes back to what the lines show", (await page.textContent("#df-keep-all")) === "Keep ours: all 150");
    check("colibri pages (failure): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ what is decided, and when (fix round of 6.3)
  const colibri = async (n, vp) => {
    const o = await setup(browser, vp || { width: 1280, height: 900 });
    if (n) manyDiffs(n);
    await o.page.reload();
    await settled(o.page);
    await o.page.click("#tab-colibri");
    await o.page.waitForSelector("#df-rows tr.drow");
    await o.page.waitForTimeout(250);                                  // the list asked for by the tab is in
    return o;
  };
  const decidedCalls = () => mock.calls.filter((c) => c.action === "diff_decide");
  const openNow = () => mock.diffs.filter((d) => d.status === "open").length;
  const waiting = (page) => page.evaluate(() => { const off = (s) => { const ns = [...document.querySelectorAll(s)]; return ns.length > 0 && ns.every((n) => n.disabled); };
    return { all: off(".df-acts button"), row: off("#df-rows .rv-answers button"), ticks: off("#df-rows input"), pager: document.querySelector("#df-pager") ? off("#df-pager button") : null }; });
  const dfReady = (page) => page.waitForFunction(() => S.df && S.df.data && !S.df.busy && !S.df.asking);

  await run("colibri: nothing is decided while an answer is on its way", async () => {
    const { ctx, page, errors } = await colibri(240);
    mock.delay.diffs = 600;
    await page.selectOption("#df-field", "size");
    let w = await waiting(page);
    check("colibri waiting: a filter's answer on its way: the bulk, row and page buttons and the ticks wait", w.all && w.row && w.ticks && w.pager, JSON.stringify(w));
    check("colibri waiting: another filter can still be chosen", !(await page.$eval("#df-brand", (n) => n.disabled)));
    await page.click("#tab-review"); await page.click("#tab-colibri"); await page.waitForSelector("#df-rows");
    w = await waiting(page);
    check("colibri waiting: a trip to another tab does not free them", w.all && w.row && w.pager, JSON.stringify(w));
    await page.waitForFunction(() => S.df.data.total < 100);
    w = await waiting(page);
    check("colibri waiting: the answer is in: they can be used, with its number", !w.all && !w.row && (await page.textContent("#df-keep-all")) === "Keep ours: all " + mock.diffs.filter((d) => d.field === "size").length, JSON.stringify(w));
    await page.selectOption("#df-field", ""); await dfReady(page);
    await page.click("#df-next");
    w = await waiting(page);
    check("colibri waiting: a page on its way: the same", w.all && w.row && w.ticks && w.pager, JSON.stringify(w));
    await page.waitForFunction(() => /^Page 2/.test(document.querySelector("#df-pager .pg-n").textContent));
    w = await waiting(page);
    check("colibri waiting: and free again on page 2", !w.all && !w.row && !w.ticks && decidedCalls().length === 0, JSON.stringify(w));
    check("colibri waiting: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("colibri: all is the lines that were counted", async () => {
    const o = await colibri(0), { page } = o;
    // one page
    await page.click("#df-keep-all");
    let q = await cfInfo(page);
    check("colibri all: the question names the filters, also when none is on", q.title === "Keep ours: all 5?" && q.text.includes("All brands · All fields"), q.text);
    manyDiffs(9);                                                      // a load brought four more while the question was open
    await yes(page); await page.waitForFunction(() => S.df.data.total === 4 && !S.df.busy);
    let c = decidedCalls().pop();
    check("colibri all: one page sends its lines, not the filters; what came later stays open", c.ids.length === 5 && !c.filters && openNow() === 4, JSON.stringify(c));
    check("colibri all: the message says how many", /^Kept ours: 5\.?$/.test(await page.textContent("#toast .toast-text")), await page.textContent("#toast"));
    await page.selectOption("#df-field", "price"); await dfReady(page);
    await page.click("#df-keep-all"); q = await cfInfo(page); await no(page);
    check("colibri all: a field alone is named with every brand", q.text.includes("All brands · Price"), q.text);
    await page.evaluate(() => setLang("ru"));
    await page.click("#df-keep-all"); q = await cfInfo(page); await no(page);
    check("colibri all RU: the filters", q.text.includes("Все бренды · Цена"), q.text);
    await o.ctx.close();
    // several pages
    const t = await colibri(240), p = t.page;
    manyDiffs(250);                                                    // ten more since the screen was drawn
    await p.click("#df-keep-all");
    q = await cfInfo(p);
    check("colibri all: more than a page is collected first, and the question has the number collected", q.title === "Keep ours: all 250?" && q.text.includes("All pages, not only the lines on this one."), JSON.stringify(q));
    manyDiffs(265);                                                    // and fifteen more under the question
    await yes(p); await p.waitForFunction(() => S.df.data.total === 15 && !S.df.busy);
    c = decidedCalls().pop();
    check("colibri all: exactly the lines collected are decided, in one call", c.ids.length === 250 && new Set(c.ids).size === 250 && !c.filters && openNow() === 15, String(c.ids && c.ids.length));
    check("colibri all: the message says 250", /^Kept ours: 250\.?$/.test(await p.textContent("#toast .toast-text")), await p.textContent("#toast"));
    // a page that cannot be collected: nothing is asked and nothing decided
    manyDiffs(400);
    await p.click("#tab-review"); await p.click("#tab-colibri"); await p.waitForFunction(() => S.df.data.total > 100);
    const n0 = decidedCalls().length;
    mock.failWhen = (b) => b.action === "diffs" && b.filters.page === 2;
    await p.click("#df-take-all"); await p.waitForSelector("#toast.err.show");
    check("colibri all: a page that does not come: the error is said, nothing is asked or decided, the buttons are back", !(await p.$(CF)) && decidedCalls().length === n0 && !(await waiting(p)).all && await p.evaluate(() => document.activeElement.id === "df-take-all"));
    check("colibri all: no script errors", o.errors.concat(t.errors).length === 0, o.errors.concat(t.errors).join(" | "));
    await t.ctx.close();
    // more than the service takes in one call
    const m = await colibri(2105);
    await m.page.click("#df-keep-all"); await m.page.waitForSelector("#toast.err.show");
    check("colibri all: over 2 000 lines it says so and asks to filter", /2 000/.test(norm(await m.page.textContent("#toast"))) && /brand or a field/.test(await m.page.textContent("#toast")) && !(await m.page.$(CF)) && decidedCalls().length === 0, await m.page.textContent("#toast"));
    await m.ctx.close();
  });

  await run("colibri: messages of a decision", async () => {
    const { ctx, page } = await colibri(0);
    const said = async () => page.textContent("#toast .toast-text");
    const id = await page.$eval("#df-rows tr.drow", (r) => Number(r.dataset.diff)), d = mock.diffs.find((x) => x.diff_id === id);
    mock.pieces.find((x) => x.piece_id === d.piece_id).state = "sold";
    await page.click("#df-rows .df-take"); await page.waitForFunction((i) => !S.df.busy && !document.querySelector('#df-rows [data-diff="' + i + '"]'), id);
    check("colibri message: the only line skipped does not read as kept", (await said()) === "1 skipped: the piece has left stock.", await said());
    mock.diffs.filter((x) => x.status === "open").forEach((x) => { x.status = "kept"; });
    await page.click("#df-rows .df-keep"); await page.waitForSelector("#df-empty");
    check("colibri message: decided elsewhere meanwhile", (await said()) === "Already decided elsewhere.", await said());
    await ctx.close();
  });

  await run("colibri: a list asked for while a decision runs", async () => {
    const { ctx, page, errors } = await colibri(0);
    const id = await page.$eval("#df-rows tr.drow", (r) => r.dataset.diff);
    await page.evaluate(() => { const real = window.fetch; window.fetch = async (u, o) => { const r = await real(u, o), late = /"action":"diffs"/.test(o.body) ? 900 : /diff_decide/.test(o.body) ? 500 : 0; await new Promise((f) => setTimeout(f, late)); return r; }; });
    // the mock decides at once: the list the tab asks for must be the one before it, so the lines are put back for that one answer
    await page.click("#df-rows .df-keep"); await page.waitForFunction(() => S.df.busy); await page.waitForTimeout(100);
    const d = mock.diffs.find((x) => String(x.diff_id) === id); d.status = "open";
    await page.click("#tab-review"); await page.click("#tab-colibri"); await page.waitForTimeout(150); d.status = "kept";
    await page.waitForTimeout(1500);
    check("colibri: a list older than the decision does not bring its line back", !(await page.$('#df-rows tr[data-diff="' + id + '"]')) && (await page.$$("#df-rows tr.drow")).length === 4);
    check("colibri (older list): no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("colibri: the last line of the last page, and the list does not come", async () => {
    for (const [name, when, seen] of [
      ["the page before it", (b) => b.action === "diffs" && b.filters.page === 2, async (p) => (await p.textContent("#df-pager .pg-n")) === "Page 1 of 2" && (await p.$$("#df-rows tr.drow")).length === 100],
      ["any page", (b) => b.action === "diffs", async (p) => (await p.textContent("#df-pager .pg-n")) === "Page 1 of 2" && (await p.$$("#df-rows tr.drow")).length === 100]]) {
      const o = await colibri(201), p = o.page;
      await p.click("#df-next"); await p.waitForFunction(() => S.df.data.page === 2); await p.click("#df-next"); await p.waitForFunction(() => S.df.data.page === 3);
      mock.failWhen = when;
      await p.click("#df-rows .df-keep"); await p.waitForFunction(() => !S.df.busy && document.querySelector("#toast.show"));
      const t = await p.textContent("#toast");
      check("colibri last line, " + name + " fails: lines under the right pager, and the error is said", (await seen(p)) && /Kept ours/.test(t) && /did not load/.test(t) && (await p.$("#toast.err")) !== null, t + " / " + (await p.textContent("#df-host")).slice(-60));
      check("colibri last line, " + name + ": no script errors", o.errors.length === 0, o.errors.join(" | "));
      await o.ctx.close();
    }
    // the filter's last line goes and the whole list cannot be asked for
    const o = await colibri(0), p = o.page;
    await p.selectOption("#df-field", "barcode"); await dfReady(p);
    mock.failWhen = (b) => b.action === "diffs";
    await p.click("#df-rows .df-keep"); await p.waitForSelector("#df-host .err-panel");
    check("colibri last line of a filter: an error panel with a way on, no empty table", !(await p.$("#df-table")) && /Could not load the differences\./.test(await p.textContent("#df-host")));
    mock.failWhen = null;
    await p.click("#df-host .err-panel .btn"); await p.waitForSelector("#df-rows tr.drow");
    check("colibri last line of a filter: Try again shows everything open", (await p.$$("#df-rows tr.drow")).length === openNow() && (await p.inputValue("#df-field")) === "");
    await o.ctx.close();
  });

  await run("colibri: the ticks and a page or filter that does not come", async () => {
    const o = await colibri(240), p = o.page;
    const tick = async () => { for (const i of [0, 1, 2, 3]) await p.evaluate((i) => document.querySelectorAll("#df-rows input")[i].click(), i); };
    const on = () => p.evaluate(() => [S.df.sel.size, document.querySelectorAll("#df-rows input:checked").length, document.querySelector("#df-count").textContent].join());
    await tick();
    mock.failNext = "diffs"; await p.focus("#df-next"); await p.keyboard.press("Enter"); await p.waitForSelector("#toast.err.show");
    check("colibri ticks: a page that fails leaves them, and the keyboard on its button", (await on()) === "4,4,4 selected" && await p.evaluate(() => document.activeElement.id === "df-next"), await on());
    await p.evaluate(() => hideToast());
    mock.failNext = "diffs"; await p.selectOption("#df-field", "price"); await p.waitForSelector("#toast.err.show");
    check("colibri ticks: so does a filter that fails", (await on()) === "4,4,4 selected" && (await p.inputValue("#df-field")) === "", await on());
    await p.selectOption("#df-field", "price"); await p.waitForFunction(() => S.df.shown.field === "price");
    check("colibri ticks: a filter that answers clears them, as a page does", (await p.evaluate(() => S.df.sel.size)) === 0);
    await tick(); await p.click("#df-next"); await p.waitForFunction(() => S.df.data.page === 2);
    check("colibri ticks: a page that comes clears them", (await p.evaluate(() => S.df.sel.size)) === 0);
    // more than one ticked line asks, whichever the answer
    await tick();
    const n0 = decidedCalls().length;
    await p.click("#df-keep-sel");
    let q = await cfInfo(p);
    check("colibri ticks: Keep ours for four asks first", q.title === "Keep ours on 4 lines?" && q.ok === "Keep ours" && q.focus && q.text.includes("Colibri will not raise these values again."), JSON.stringify(q));
    await no(p);
    check("colibri ticks: Cancel sends nothing and leaves them", decidedCalls().length === n0 && (await on()) === "4,4,4 selected", await on());
    await p.click("#df-take-sel"); q = await cfInfo(p); await no(p);
    check("colibri ticks: so does Take Colibri's", q.title === "Take Colibri's value on 4 lines?" && q.rows.length === 4, JSON.stringify(q));
    await p.click("#df-keep-sel"); await yes(p); await p.waitForFunction(() => !S.df.busy && S.df.sel.size === 0);
    check("colibri ticks: Yes decides the four", decidedCalls().pop().ids.length === 4 && /^Kept ours: 4\.?$/.test(await p.textContent("#toast-over")) && (await p.$("#toast.err.show")) !== null);     // the failure of before was not closed: it stays
    check("colibri ticks: no script errors", o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
  });

  // the tab opened without a connection: the lines of before stay, and the page says that they could not be read again
  await run("no connection when a tab opens", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const line = (on) => page.evaluate((on) => { if (!window.__net) window.__net = window.fetch; window.fetch = on ? window.__net : () => Promise.reject(new TypeError("Failed to fetch")); }, on);
    const said = () => page.evaluate(() => { const t = document.querySelector("#toast"); return t.matches(".err.show") ? t.textContent.trim() : ""; });
    const off = async () => { if (await said()) await page.click("#toast .toast-x"); };
    await page.click("#tab-colibri"); await page.waitForSelector("#df-rows .drow"); await page.waitForTimeout(300);
    await page.click("#df-rows input[data-diff]");
    const n = await page.$$eval("#df-rows .drow", (ns) => ns.length);
    await page.click("#tab-pieces"); await settled(page);
    await line(false);
    await page.evaluate(async () => { await loadDiffs(); });
    check("no connection: behind another screen nothing is said", (await said()) === "", await said());
    await page.click("#tab-colibri"); await page.waitForTimeout(400);
    check("no connection: the Colibri tab says so, with the lines and the tick of before", (await said()) === "Could not load the differences. No connection. Check the Wi-Fi and try again." && (await page.$$("#df-rows .drow")).length === n && (await page.textContent("#df-count")) === "1 selected", (await said()) + " " + (await page.textContent("#df-count")));
    await off(); await line(true);
    await page.click("#tab-review"); await page.waitForSelector("#rv-rows .rrow"); await page.waitForTimeout(300);
    await page.click("#tab-pieces"); await settled(page); await line(false);
    await page.click("#tab-review"); await page.waitForTimeout(400);
    check("no connection: the Review tab says so, with the questions of before", (await said()) === "Could not load the reviews. No connection. Check the Wi-Fi and try again." && (await page.$$("#rv-rows .rrow")).length === 5, await said());
    await off();
    await page.evaluate(() => setLang("ru")); await page.waitForTimeout(400);
    check("no connection RU", (await said()) === "Не удалось загрузить проверки. Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.", await said());
    await off(); await line(true);
    await page.click("#tab-colibri"); await page.waitForTimeout(400);
    check("no connection: back again, nothing is said", (await said()) === "", await said());
    check("no connection: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // Try again: the panel makes way for "Loading…" while it asks, and is there again, with the keyboard on its button, when it fails again
  await run("Try again shows that it asks (Review, Colibri)", async () => {
    for (const [name, action, hash, host, ready] of [["Colibri", "diffs", "#/colibri", "#df-host", "#df-rows .drow"], ["Review", "reviews", "#/review", "#rv-host", "#rv-rows .rrow"]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      mock.failWhen = (r) => r.action === action;
      await page.reload(); await settled(page);
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForSelector(host + " .err-panel .btn"); await page.waitForTimeout(300);
      mock.delay[action] = 700;
      await page.focus(host + " .err-panel .btn"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
      const now = () => page.evaluate((h) => { const n = document.querySelector(h); return { panel: !!n.querySelector(".err-panel"), loading: /Loading…/.test(n.textContent), on: !!document.activeElement.closest(".err-panel") }; }, host);
      const a = await now(); await page.waitForSelector(host + " .err-panel"); const b = await now();
      check("try again, " + name + ": while it asks it says Loading, without the panel", !a.panel && a.loading, JSON.stringify(a));
      check("try again, " + name + ": failed again, the panel is back and the keyboard on its button", b.panel && !b.loading && b.on, JSON.stringify(b));
      mock.failWhen = null; mock.delay[action] = 0;
      await page.click(host + " .err-panel .btn"); await page.waitForSelector(ready);
      check("try again, " + name + ": then the lines", !(await page.$(host + " .err-panel")));
      check("try again, " + name + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("review queue: a note stays with its question", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page); await openReview(page);
    const pick = (id, a) => page.click(`#rv-rows tr.rrow[data-review="${id}"] button[data-answer="${a}"]`), note = () => page.inputValue("#rv-note");
    await pick(3, "damaged"); await page.fill("#rv-note", "Zz clasp bent");
    await pick(3, "sold");
    check("review note: another answer of the same question keeps it", (await note()) === "Zz clasp bent");
    await pick(1, "damaged");
    check("review note: another question starts empty", (await note()) === "");
    await page.fill("#rv-note", "Zz other"); await pick(3, "damaged");
    check("review note: back at the first its note is there", (await note()) === "Zz clasp bent");
    await pick(1, "damaged");
    check("review note: and the other's at the other", (await note()) === "Zz other");
    await page.click("#rv-confirm"); await yes(page); await page.waitForFunction(() => document.querySelectorAll("#rv-rows tr.rrow").length === 4);
    check("review note: each question is closed with its own", resolveCalls().pop().note === "Zz other");
    await pick(3, "damaged"); await page.click("#rv-cancel"); await pick(3, "damaged");
    check("review note: Cancel drops it, as before", (await note()) === "");
    check("review note: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // the queue is asked for again behind an open answer: typing, caret and field stay
  await run("review queue: a redraw keeps the typing", async () => {
    for (const touch of [false, true]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch });
      const L = touch ? "review typing (iPad)" : "review typing";
      await settled(page);
      await openReview(page);
      await page.waitForTimeout(300);
      await page.click('#rv-rows tr.rrow[data-review="3"] button[data-answer="damaged"]');
      await page.click("#rv-note");
      await page.keyboard.type("Zz clasp bent");
      await page.keyboard.press("ArrowLeft");
      await page.evaluate(() => { document.querySelector("#rv-note").dataset.mark = "1"; });
      const again = () => page.evaluate(async () => { const h = document.querySelector("#rv-host"), n = h.getAttribute("data-draws"); await loadReviews(); return h.getAttribute("data-draws") !== n; });
      await again();
      check(L + ": the same queue again: the very same field, still focused", await page.evaluate(() => { const n = document.querySelector("#rv-note"); return n.dataset.mark === "1" && document.activeElement === n && n.value === "Zz clasp bent" && n.selectionStart === 12; }));
      mock.reviews[0].status = "resolved";                             // closed on another device
      await again();
      check(L + ": another question went: this one is still open, its answer and typing kept", await page.evaluate(() => { const n = document.querySelector("#rv-note");
        return document.querySelectorAll("#rv-rows tr.rrow").length === 4 && n.value === "Zz clasp bent" && document.querySelector('tr.rrow[data-review="3"] [data-answer="damaged"]').getAttribute("aria-pressed") === "true"; }));
      if (!touch) check(L + ": and the caret where it was", await page.evaluate(() => { const n = document.querySelector("#rv-note"); return document.activeElement === n && n.selectionStart === 12; }));
      check(L + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // ------------------------------------------------------------------ the v4 look of both screens
  const CARD = "rgb(238, 241, 247)", NAVY = "rgb(8, 41, 102)", MIST = "rgb(211, 220, 233)", CLEAR = "rgba(0, 0, 0, 0)";
  const WIDTHS = [360, 390, 599, 600, 660, 720, 768, 900, 948, 949, 1024, 1099, 1100, 1280, 1850];
  // what sticks out of the page, or of the button or cell it stands in; and what is to tap and under 44 px
  const badFit = (page, sel) => page.evaluate((sel) => {
    const o = [];
    if (document.documentElement.scrollWidth > window.innerWidth) o.push("page " + document.documentElement.scrollWidth);
    for (const n of document.querySelectorAll(sel + " *")) {
      if (!n.getClientRects().length || n.closest(".sr-only")) continue;
      const b = n.getBoundingClientRect(), name = n.tagName + "." + n.className;
      if (b.left < -0.5 || b.right > window.innerWidth + 0.5) o.push(name + " to " + Math.round(b.right));
      if (n.matches("td, th, button, label") && n.scrollWidth > n.clientWidth + 1 && n.clientWidth) o.push(name + " holds " + n.scrollWidth + " in " + n.clientWidth);
      if (n.matches("button, select, label.df-tick, label.df-allrow") && (b.height < 43.5 || b.width < 43.5)) o.push(name + " " + Math.round(b.width) + "x" + Math.round(b.height));
    }
    return [...new Set(o)].slice(0, 6);
  }, sel);
  // one line of text: a number, a date or a state that breaks
  const broken = (page, sel) => page.$$eval(sel, (ns) => ns.filter((n) => { const g = document.createRange(); g.selectNodeContents(n); const tops = [...g.getClientRects()].filter((b) => b.width).map((b) => b.top); return tops.length && Math.max(...tops) - Math.min(...tops) > 12; }).map((n) => n.textContent));

  await run("review look", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    const p4 = mock.pieces[40];
    p4.serial = "T-000123"; p4.serial_pending = true;                 // came without its serial
    await settled(page);
    await openReview(page);
    const h = await page.$eval("#screen-review h1", (n) => ({ t: n.textContent, font: getComputedStyle(n).fontFamily, w: n.getBoundingClientRect().width }));
    check("review look: the heading is seen, Review 5, and one line says what this is", h.t === "Review 5" && /Palatino/.test(h.font) && h.w > 40 && /^Things the stock check could not settle by itself\. Choose an answer/.test(await page.textContent(".rv-lede")));
    const r4 = (await rvRows(page))[3];
    check("review look: a temporary number is not shown as a serial", r4.cells[1].endsWith(p4.brand + " · No serial yet · T-000123"), r4.cells[1]);
    await page.click('#rv-rows tr.rrow[data-review="4"] button[data-answer="not_delivered"]');
    await page.click("#rv-confirm");
    check("review look: nor in the question", (await cfInfo(page)).text.includes("Overdue in transit · No serial yet · T-000123"));
    await no(page);
    const paint = () => page.$$eval("#rv-table tbody", (bs) => bs.map((b) => ({ open: b.className === "open", rows: b.children.length, form: !!b.querySelector("#rv-form"),
      bg: [...new Set([...b.children].map((x) => getComputedStyle(x).backgroundColor))].join(), rule: [...new Set([...b.children].map((x) => { const c = getComputedStyle(x.firstElementChild), t = getComputedStyle(b); return c.borderLeftWidth === "3px" ? c.borderLeftColor : t.borderLeftWidth + t.borderLeftColor; }))].join() })));
    const isRight = (ps) => ps.length === 5 && ps.every((x, i) => (i === 3 ? x.open && x.rows === 2 && x.form && x.bg === CARD && (x.rule === NAVY || x.rule === "3px" + NAVY) : !x.open && x.rows === 1 && x.bg === CLEAR));
    let ps = await paint();
    check("review look: a body per question; only the open one is tinted, with a 3 px navy rule, its form inside", isRight(ps), JSON.stringify(ps));
    check("review look: the head is on mist", (await page.$eval("#rv-table thead th", (n) => getComputedStyle(n).backgroundColor)) === MIST);
    await page.fill("#rv-note", "Zz typed");
    await page.evaluate(async () => { S.rv.items[0].note = "changed"; await loadReviews(); });
    ps = await paint();
    check("review look: a redraw keeps the tint and the typing", isRight(ps) && (await page.inputValue("#rv-note")) === "Zz typed", JSON.stringify(ps));
    for (const l of ["en", "ru"]) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate((l) => setLang(l), l);
      await page.waitForSelector("#rv-form");
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 });
        const bad = await badFit(page, "#main");
        const cut = await broken(page, "#rv-table :is(.state, .num)");
        const st = await page.evaluate(() => { const g = (s) => document.querySelector(s).getBoundingClientRect(), a = [...document.querySelectorAll("#rv-table .rrow")][0].querySelectorAll(".rv-ans");
          return { head: !!document.querySelector("#rv-table thead").getClientRects().length, two: Math.round(a[0].getBoundingClientRect().top) === Math.round(a[1].getBoundingClientRect().top) && a[2].getBoundingClientRect().top > a[1].getBoundingClientRect().top && Math.abs(a[0].getBoundingClientRect().width - a[1].getBoundingClientRect().width) < 1 }; });
        const tint = isRight(await paint());
        check("review " + w + " " + l + ": nothing cut off, 44 px, " + (w < 1100 ? "blocks" : "a table") + (w < 600 ? ", two answers a row" : "") + ", the open one tinted",
          !bad.length && !cut.length && st.head === (w >= 1100) && (w >= 600 || st.two) && tint, JSON.stringify([bad, cut, st, tint]));
      }
    }
    check("review look: Russian heading and words", (await page.textContent("#screen-review h1")) === "Проверка 5" && (await page.$eval("#rv-table .since", (n) => n.getAttribute("data-label"))) === "Дата выявления" && (await page.textContent("#rv-table")).includes("Серийного номера пока нет · T-000123"));
    check("review look: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("colibri look", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    manyDiffs(130);
    Object.assign(mock.diffs[0], { ours: "1234500000", colibri: "1234600000" });
    Object.assign(mock.diffs[4], { serial: "T-000123", brand: "Zz Atelier" });
    await page.reload();
    await settled(page);
    await page.click("#tab-colibri");
    await page.waitForSelector("#df-pager");
    const row = await page.$eval("#df-rows tr.drow", (r) => ({ name: r.querySelector("th .item").textContent, font: getComputedStyle(r.querySelector("th .item")).fontFamily, order: [...r.children].map((c) => c.className.split(" ")[0]).join() }));
    check("colibri look: the piece in the serif over its serial, ours beside Colibri's, the buttons last", / · /.test(row.name) && /Palatino/.test(row.font) && row.order === "dc,dp,df-fld,dv,dv,since,da", JSON.stringify(row));
    const all = await page.$$eval("#df-rows .serial", (ns) => ns.map((n) => n.textContent));
    check("colibri look: a temporary number is not shown as a serial", !all.includes("T-000123") && all.includes("No serial yet · T-000123"));
    for (const l of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), l);
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 });
        const bad = await badFit(page, "#main");
        const cut = await broken(page, "#df-table :is(.num, .since > span)");
        const st = await page.evaluate(() => { const shown = (s) => !!document.querySelector(s).getClientRects().length, r = document.querySelector("#df-rows tr"), g = (s) => r.querySelector(s).getBoundingClientRect();
          return { head: shown("#df-table thead"), all: shown(".df-allrow"), room: document.querySelector(".df-wrap").clientWidth, side: Math.abs(g(".ours").top - g(".col").top) < 1 && g(".col").left >= g(".ours").right - 1,
            clear: g(".dc").right <= g(".dp").left + 1, tint: [...document.querySelectorAll("#df-rows tr")].slice(0, 4).map((n) => getComputedStyle(n).backgroundColor).join() }; });
        const table = st.room > 900;
        check("colibri " + w + " " + l + ": nothing cut off, numbers whole, 44 px, " + (table ? "a table" : "blocks with their own tick for all"),
          !bad.length && !cut.length && st.head === table && st.all === !table && table === (w > 948) && st.side && st.clear && st.tint === [CLEAR, CARD, CLEAR, CARD].join(), JSON.stringify([bad, cut, st]));
      }
    }
    // folded: the tick for the whole page
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click(".df-allrow");
    check("colibri look: folded, one tick takes the page's 100 lines", await page.evaluate(() => S.df.sel.size === 100 && document.querySelector("#df-all-blocks").checked) && /100/.test(await page.textContent("#df-count")));
    await page.click(".df-allrow");
    check("colibri look: and gives them back", await page.evaluate(() => S.df.sel.size === 0));
    check("colibri look: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("review queue RU, lock, widths", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await settled(page);
    await chooseLang(page, "ru");
    await openReview(page);
    check("review RU: the tab", (await rvTab(page)) === "Проверка 5", await rvTab(page));
    const rows = await rvRows(page);
    const kinds = Object.keys(KIND_RU);
    check("review RU: kind words and answer words", rows.every((r, i) => r.cells[0] === KIND_RU[kinds[i]] && r.answers.join() === KIND_ANS[kinds[i]].map((a) => a + ":" + ANS_RU[a]).join()), JSON.stringify(rows.map((r) => [r.cells[0], r.answers])));
    check("review RU: the date and state in Russian", /^\d{1,2} (янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек) 2026$/.test(rows[0].cells[3]) && rows[0].cells[2] === "В наличии", JSON.stringify(rows[0].cells));
    check("review RU: headings", (await page.$$eval("#rv-table thead th", (ns) => ns.map((n) => n.textContent.trim()))).join() === "Вид,Изделие,Статус,Дата выявления,Ответ");
    check("review 768 RU: state tags stay on one line", (await wrappedTags(page, "#rv-rows")).length === 0, (await wrappedTags(page, "#rv-rows")).join());
    check("review 768: no sideways scroll", await noHScroll(page) && await page.$eval(".tbl-wrap", (n) => n.scrollWidth <= n.clientWidth + 1));
    check("review 768: controls are 44 px targets", await page.$$eval("#rv-rows button", (ns) => ns.every((n) => n.getBoundingClientRect().height >= 43.5)));
    await page.click('#rv-rows tr.rrow[data-review="1"] button[data-answer="booked_out"]');
    await page.fill("#rv-note", "x");
    await page.click("#rv-confirm");
    await page.waitForSelector(CF);
    check("review RU: the confirmation asks «Закрыть проверку?»", /Закрыть проверку\?/.test(await page.textContent(CF)));
    check("review RU: and both buttons say it", (await cfInfo(page)).ok === "Закрыть проверку" && (await page.textContent("#rv-confirm")) === "Закрыть проверку", (await cfInfo(page)).ok);
    check("review 768 RU: no sideways scroll with the form open", await noHScroll(page));
    // a late answer after the lock draws nothing
    mock.delay.resolve = 600;
    await yes(page);
    await page.waitForTimeout(150);
    await page.click(".kit-head .kit-hbtn >> text=Заблокировать");
    await handedOver(page);
    await page.waitForTimeout(900);
    check("review lock: a late answer draws nothing and keeps nothing", await page.evaluate(() => S.locked && S.rv === null && S.reviewCount === null && !document.querySelector("#rv-rows") && !document.querySelector(".kit-confirm")));
    check("review 768: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
