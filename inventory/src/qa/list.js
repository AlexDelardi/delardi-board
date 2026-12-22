// The pieces list (#/pieces): paging, totals, filters, the table tools, the export, and the list in Training.
// One of the files qa/test.js runs; alone:  node qa/test.js list
const { fs, path, mock, check, norm, money, setup, handedOver, settled, rowCount, colText, wrappedTags, noHScroll,
  listCalls, openMenu, closeMenu, chooseLang, back, shot, categoryOf, ORDER, WORDS, trainOn, callsOf } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------------------------ export to .xlsx
  // A stored ZIP: walk the local file headers (no inflate needed) and return { name: text }.
  const unzip = (buf) => {
    const out = {};
    for (let o = 0; buf.readUInt32LE(o) === 0x04034b50;) {
      const method = buf.readUInt16LE(o + 8), size = buf.readUInt32LE(o + 22);
      const nl = buf.readUInt16LE(o + 26), xl = buf.readUInt16LE(o + 28);
      const name = buf.toString("utf8", o + 30, o + 30 + nl);
      if (method !== 0) throw new Error("not stored: " + name);
      out[name] = buf.toString("utf8", o + 30 + nl + xl, o + 30 + nl + xl + size);
      o += 30 + nl + xl + size;
    }
    return out;
  };
  const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  // → [ { A: {t, s, v, text}, B: … } ] one object per row, keyed by column letter
  const sheetRows = (xml) => [...xml.matchAll(/<row r="(\d+)">([\s\S]*?)<\/row>/g)].map((m) => {
    const cells = {};
    for (const c of m[2].matchAll(/<c r="([A-Z]+)\d+"((?: [a-z]+="[^"]*")*)>([\s\S]*?)<\/c>/g)) {
      const attr = (n) => (new RegExp(" " + n + '="([^"]*)"').exec(c[2]) || [])[1];
      const v = /<v>(.*?)<\/v>/.exec(c[3]), t = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3]);
      cells[c[1]] = { t: attr("t"), s: attr("s"), v: v ? v[1] : null, text: t ? unxml(t[1]) : null };
    }
    return cells;
  });
  const tashkentToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const download = async (page) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-btn")]);
    const file = await dl.path();
    const z = require("child_process").spawnSync("python3", ["-m", "zipfile", "-t", file], { encoding: "utf8" });
    check("export: python3 -m zipfile -t accepts the downloaded file", z.status === 0, (z.stderr || z.stdout || "").trim());
    return { name: dl.suggestedFilename(), parts: unzip(fs.readFileSync(file)) };
  };
  const EXPORT_EN = ["Serial", "Barcode", "Brand", "Reference", "Model", "Collection", "Category", "Size", "State", "Arrived", "Price, so'm"];
  const EXPORT_RU = ["Серийный №", "Штрихкод", "Бренд", "Артикул", "Модель", "Коллекция", "Категория", "Размер", "Статус", "Поступило", "Цена, сум"];
  // ---------------------------------------------------- the list, paging
  await run("list", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const exp = mock.expectList({});
    check("list: 50 rows on page 1", (await rowCount(page)) === 50);
    const heads = await page.$$eval(".tbl thead th", (ns) => ns.map((n) => n.textContent.replace(/[↕↑↓▾]/g, "").trim()));   // without the sort arrow and the checklist ▾
    check("list: the columns", heads.join("|") === "Serial|Brand|Reference / Model|Size|State|Arrived|Price", heads.join("|"));
    check("list: a kit table", await page.evaluate(() => !!document.querySelector("table.tbl #rows")));
    const serials = await colText(page, 0);
    check("list: rows in the API's order", serials.join() === exp.rows.map((r) => r.serial).join());
    const first = exp.rows[0];
    const cells = await page.$$eval("#rows tr.prow:first-child td", (ns) => ns.map((n) => n.textContent.trim()));
    check("list: reference on line 1, model on line 2 (small)", await page.evaluate(() => {
      const td = document.querySelector("#rows tr.prow td.ref");
      return !!td.querySelector(".ref-a") && !!td.querySelector(".ref-m.small");
    }) && cells[2].startsWith(first.article) && cells[2].endsWith(first.model_name), cells[2]);
    check("list: price right-aligned, grouped by spaces", cells[6] === money(first.price_uzs) &&
      await page.$eval("#rows tr.prow td:last-child", (n) => n.classList.contains("r")), cells[6]);
    check("list: Arrived is the arrival date", await page.evaluate((iso) => fmtDate(iso), first.arrived) === cells[5] &&
      /^\d{1,2} [A-Z][a-z]{2} 202\d$/.test(cells[5]), cells[5]);
    const arr = await page.$$eval("#rows tr.prow", (rs) => rs.map((r) => { const c = r.querySelector("td.since"); return [r.querySelector("td").textContent.trim(), c.textContent.trim(), c.className, c.title]; }));
    const yearOnly = mock.pieces.filter((p) => !p.arrived && p.arrived_year).map((p) => p.serial), none = mock.pieces.filter((p) => !p.arrived && !p.arrived_year).map((p) => p.serial);
    check("list: without an arrival document the year shows, marked as an estimate",
      arr.filter((a) => yearOnly.includes(a[0])).length > 0 && arr.filter((a) => yearOnly.includes(a[0])).every((a) => a[1] === "≈ 2025" && /\best\b/.test(a[2]) && /Estimated/.test(a[3])),
      JSON.stringify(arr.filter((a) => yearOnly.includes(a[0])).slice(0, 2)));
    check("list: no arrival at all is a dash", arr.filter((a) => none.includes(a[0])).every((a) => a[1] === "—"), JSON.stringify(arr.filter((a) => none.includes(a[0]))));
    check("list: the state is a word", await page.$eval("#rows tr.prow td.st .state", (n) => n.textContent.trim()) === WORDS[first.state]);
    check("pager: Page 1 of 2, Previous disabled", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 2" &&
      await page.$eval("#pg-prev", (b) => b.disabled) && !(await page.$eval("#pg-next", (b) => b.disabled)));
    check("pager: the count of pieces", /60 pieces/.test(await page.textContent("#pager")));
    await page.click("#pg-next");
    await page.waitForFunction(() => S.page === 2 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 10);
    check("pager: page 2 has the other 10", (await rowCount(page)) === 10 &&
      (await colText(page, 0)).join() === mock.expectList({ page: 2 }).rows.map((r) => r.serial).join());
    check("pager: Page 2 of 2, Next disabled", norm(await page.textContent("#pager .pg-n")) === "Page 2 of 2" &&
      await page.$eval("#pg-next", (b) => b.disabled));
    check("pager: page 2 was asked of the API", listCalls().some((c) => c.filters && c.filters.page === 2));
    await page.click("#pg-prev");
    await page.waitForFunction(() => S.page === 1 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("pager: Previous goes back to page 1", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 2" &&
      await page.$eval("#pg-prev", (b) => b.disabled) && (await colText(page, 0)).join() === mock.expectList({ page: 1 }).rows.map((r) => r.serial).join());
    // unpriced
    const unpricedSerial = mock.pieces.find((p) => p.price_uzs === null && p.state === "in_stock").serial;
    const idx = (await colText(page, 0)).indexOf(unpricedSerial);
    check("list: an unpriced piece shows —", idx >= 0 && (await colText(page, 6))[idx] === "—", String(idx));
    // the row opens the piece
    await page.click("#rows tr.prow:nth-child(2)");
    await page.waitForFunction((id) => location.hash === "#/piece/" + id && S.pc && S.pc.id === id, exp.rows[1].piece_id).catch(() => {});
    check("row: a click opens the piece's page (#/piece/<id>)", await page.evaluate((id) => location.hash === "#/piece/" + id && S.pc && S.pc.id === id, exp.rows[1].piece_id));
    await back(page);
    await settled(page);
    await page.focus("#rows tr.prow:nth-child(3)");
    await page.keyboard.press("Enter");
    await page.waitForFunction((id) => S.pc && S.pc.id === id, exp.rows[2].piece_id).catch(() => {});
    check("row: Enter on a focused row opens it too", await page.evaluate((id) => location.hash === "#/piece/" + id && S.pc && S.pc.id === id, exp.rows[2].piece_id));
    await back(page);
    await settled(page);
    check("row: rows are focusable", await page.$eval("#rows tr.prow", (n) => n.tabIndex === 0));
    check("list: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // -------------------------------------------------------------- totals
  await run("totals", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const exp = mock.expectList({});
    const by = Object.fromEntries(exp.totals.map((t) => [t.state, t]));
    const cards = await page.$$eval("#totals .tot", (ns) => ns.map((n) => ({ state: n.dataset.state, text: n.textContent.replace(/\s+/g, " ").trim(),
      pressed: n.getAttribute("aria-pressed") })));
    check("totals: one card per state, in the set order", cards.map((c) => c.state).join() === ORDER.filter((s) => by[s]).join(),
      cards.map((c) => c.state).join());
    let allRight = true, bad = "";
    for (const c of cards) {
      const t = by[c.state];
      const want = [WORDS[c.state], t.pieces + (t.pieces === 1 ? " piece" : " pieces"), money(t.value) + " so'm"];
      if (!want.every((w) => c.text.includes(w))) { allRight = false; bad = c.text + " ≠ " + want.join(" / "); }
      if (t.unpriced > 0 !== c.text.includes(t.unpriced + " without price")) { allRight = false; bad = c.text; }
    }
    check("totals: each card has the state word, pieces and value in so'm, and N without price", allRight, bad);
    check("totals: the cards are buttons, none pressed", cards.every((c) => c.pressed === "false") &&
      await page.$$eval("#totals .tot", (ns) => ns.every((n) => n.tagName === "BUTTON")));
    // click a card → that state only
    await page.click("#totals .tot[data-state=reserved]");
    await page.waitForFunction(() => S.filters.state === "reserved" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 5);
    const st = await page.$$eval("#rows td.st .state", (ns) => ns.map((n) => n.textContent.trim()));
    check("totals: clicking a card filters the list by its state", st.length === 5 && st.every((s) => s === "Reserved"), st.join());
    check("totals: the API was asked for that state", (listCalls().pop().filters || {}).states.join() === "reserved");
    check("totals: the state select follows the card", (await page.$eval("#f-state", (s) => s.value)) === "reserved");
    const act = await page.$eval("#totals .tot[data-state=reserved]", (n) => { const c = getComputedStyle(n);
      return { p: n.getAttribute("aria-pressed"), w: c.outlineWidth, s: c.outlineStyle, c: c.outlineColor }; });
    check("totals: the active card has a 2px navy outline", act.p === "true" && act.w === "2px" && act.s === "solid" && act.c === "rgb(8, 41, 102)", JSON.stringify(act));
    check("totals: every card stays (totals ignore the state filter)", (await page.$$("#totals .tot")).length === cards.length);
    check("pager: one page for the filtered set", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 1");
    await page.click("#totals .tot[data-state=reserved]");
    await page.waitForFunction(() => S.filters.state === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("totals: clicking it again clears the filter", (await page.$eval("#f-state", (s) => s.value)) === "" &&
      (await page.$eval("#totals .tot[data-state=reserved]", (n) => n.getAttribute("aria-pressed"))) === "false");
    // the state select
    await page.selectOption("#f-state", "sold");
    await page.waitForFunction(() => S.filters.state === "sold" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 8);
    check("filters: the state select filters and presses its card",
      (await page.$eval("#totals .tot[data-state=sold]", (n) => n.getAttribute("aria-pressed"))) === "true");
    const opts = await page.$$eval("#f-state option", (ns) => ns.map((n) => n.textContent.trim()));
    check("filters: the state select has All and the seven states", opts.join() === ["All states"].concat(ORDER.map((s) => WORDS[s])).join(), opts.join());
    check("totals: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("totals: money never breaks inside the number", async () => {
    for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
      const { ctx, page, errors } = await setup(browser, vp);
      await settled(page);
      const m = await page.$$eval("#totals .tot", (ns) => ns.map((n) => {
        const a = n.querySelector(".t-amt"), r = n.getBoundingClientRect(), l = n.querySelector(".lbl").getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(a).lineHeight) || 0;
        return { state: n.dataset.state, oneLine: !!a && a.getBoundingClientRect().height <= lh + 1, top: Math.round(l.top - r.top), h: Math.round(r.height), rowTop: Math.round(r.top),
          noWrapCss: getComputedStyle(a).whiteSpace, text: n.querySelector(".t-v").textContent };
      }));
      check(`totals ${vp.width}: every amount sits on one line`, m.length > 0 && m.every((c) => c.oneLine), JSON.stringify(m.filter((c) => !c.oneLine)));
      check(`totals ${vp.width}: the number never wraps (white-space: nowrap)`, m.every((c) => c.noWrapCss === "nowrap"));
      check(`totals ${vp.width}: the amount reads "<number> so'm"`, m.every((c) => /^\d{1,3}( \d{3})* so'm$/.test(c.text.replace(/\s+/g, " ").trim())), m.map((c) => c.text).join("|"));
      const rows = {};
      for (const c of m) (rows[c.rowTop] = rows[c.rowTop] || []).push(c);
      check(`totals ${vp.width}: cards in a row have equal height and contents start at the top`, Object.values(rows).every((r) => r.every((c) => c.h === r[0].h && c.top === r[0].top)), JSON.stringify(rows));
      check(`totals ${vp.width}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // ------------------------------------------------------------- filters
  await run("filters", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    // search, debounced
    const before = listCalls().length;
    await page.type("#f-q", "ZZ.00.10007", { delay: 20 });
    await page.waitForFunction(() => S.filters.q === "ZZ.00.10007" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 1);
    check("search: by serial finds one piece", (await colText(page, 0)).join() === "ZZ.00.10007");
    check("search: debounced — one request for the whole word", listCalls().length - before === 1, String(listCalls().length - before));
    check("search: the focus stays in the box", await page.evaluate(() => document.activeElement && document.activeElement.id === "f-q"));
    check("search: totals follow the search", (await page.$$("#totals .tot")).length === 1);
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.filters.q === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    await page.fill("#f-q", "no such thing anywhere");
    await page.waitForFunction(() => !S.listBusy && S.list.count === 0 && !!document.querySelector("#rows .empty"));
    check("search: no match says so", /No pieces match/.test(await page.textContent("#rows")));
    check("search: no match leaves no cards and Page 1 of 1", (await page.$$("#totals .tot")).length === 0 &&
      norm(await page.textContent("#pager .pg-n")) === "Page 1 of 1");
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.filters.q === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    // brand
    const brands = await page.$$eval("#f-brand option", (ns) => ns.map((n) => n.textContent.trim()));
    check("filters: the brand select lists the facets", brands.join() === "All brands,Zz Atelier,Zz Jeweller,Zz Watchmaker", brands.join());
    await page.selectOption("#f-brand", "Zz Watchmaker");
    await page.waitForFunction(() => S.filters.brand === "Zz Watchmaker" && !S.listBusy);
    const bcol = await colText(page, 1);
    check("filters: brand filters the rows", bcol.length === mock.expectList({ brand: "Zz Watchmaker" }).count && bcol.every((b) => b === "Zz Watchmaker"), bcol.length);
    await page.selectOption("#f-brand", "");
    await page.waitForFunction(() => S.filters.brand === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    // category
    const cats = await page.$$eval("#f-cat option", (ns) => ns.map((n) => n.value + "=" + n.textContent.trim()));
    check("filters: categories humanised", cats.includes("bracelet_element=Bracelet element") && cats.includes("ring=Ring") && cats[0] === "=All categories", cats.join());
    await page.selectOption("#f-cat", "bracelet_element");
    await page.waitForFunction(() => S.filters.category === "bracelet_element" && !S.listBusy);
    check("filters: category filters the rows", (await rowCount(page)) === mock.expectList({ category: "bracelet_element" }).count &&
      (listCalls().pop().filters || {}).category === "bracelet_element");
    await page.selectOption("#f-cat", "");
    await page.waitForFunction(() => S.filters.category === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    // price
    await page.fill("#f-min", "20 000 000");
    await page.fill("#f-max", "40000000");
    await page.waitForFunction(() => S.filters.price_min === 20000000 && S.filters.price_max === 40000000 && !S.listBusy);
    const exp = mock.expectList({ price_min: 20000000, price_max: 40000000 });
    const prices = (await colText(page, 6)).map((p) => Number(p.replace(/\D/g, "")));
    check("filters: price from/to filters the rows", prices.length === Math.min(50, exp.count) && prices.every((p) => p >= 20000000 && p <= 40000000),
      prices.length + " vs " + exp.count);
    const last = listCalls().pop().filters || {};
    check("filters: price bounds go to the API as whole numbers", last.price_min === 20000000 && last.price_max === 40000000, JSON.stringify(last));
    await page.fill("#f-min", "abc");
    await page.waitForTimeout(400);
    check("filters: a price that is not a number is marked, and nothing is asked", await page.$eval("#f-min", (n) => n.getAttribute("aria-invalid")) === "true" &&
      (listCalls().pop().filters || {}).price_min === 20000000);
    await page.fill("#f-min", "");
    await page.fill("#f-max", "");
    await page.waitForFunction(() => S.filters.price_min === null && S.filters.price_max === null && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("filters: clearing the prices clears the filter", await page.$eval("#f-min", (n) => !n.hasAttribute("aria-invalid")));
    // a filter change goes back to page 1
    await page.click("#pg-next");
    await page.waitForFunction(() => S.page === 2 && !S.listBusy);
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.filters.brand === "Zz Jeweller" && !S.listBusy);
    check("filters: a change goes back to page 1", await page.evaluate(() => S.page === 1) && (listCalls().pop().filters || {}).page === 1);
    check("filters: kept in S only (not in the URL or storage)", /#\/pieces$|\/inventory\/$/.test(page.url()) &&
      await page.evaluate(() => !/Jeweller/.test(JSON.stringify(Object.assign({}, sessionStorage, localStorage)))));
    check("filters: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("pager: the last row of the last page leaves", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    mock.pieces.splice(51);                           // 51 pieces: page 2 holds one
    await settled(page);
    await page.evaluate(() => loadList());
    await page.waitForFunction(() => !S.listBusy && /51 pieces/.test(document.querySelector("#pager").textContent));
    await page.click("#pg-next");
    await page.waitForFunction(() => S.page === 2 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 1);
    mock.pieces.pop();                                // a change moves it out: 50 pieces, one page
    const calls0 = listCalls().length;
    await page.evaluate(() => loadList());
    await page.waitForFunction(() => S.page === 1 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50, null, { timeout: 4000 }).catch(() => {});
    const asked = listCalls().slice(calls0).map((c) => c.filters.page).join();
    check("pager: an empty page past the end falls back to the last page, rows shown", (await rowCount(page)) === 50 && await page.evaluate(() => S.page === 1), asked);
    check("pager: it asked page 2, then page 1, once", asked === "2,1", asked);
    check("pager: Page 1 of 1, no empty-state text", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 1" && !/No pieces match/.test(await page.textContent("#rows")));
    check("pager: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("pieces without a catalogue model", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const bare = (n, brand) => ({ piece_id: "00000000-0000-4000-8000-00000000099" + n, serial: "ZZ.00.9900" + n, barcode: null, brand,
      article: null, collection: null, model_name: null, colour: null, size: null, category: null, state: "in_stock",
      state_since: new Date(Date.now() - 86400000).toISOString(), price_uzs: null, hold_client_id: null, hold_until: null,
      state_note: null, shipped_on: null, first_seen_at: new Date().toISOString(), model: null });
    const withBrand = bare("1", "Zz Watchmaker"), nothing = bare("2", null);
    mock.pieces.push(withBrand, nothing);
    await settled(page);
    await page.fill("#f-q", "ZZ.00.9900");
    await page.waitForFunction(() => document.querySelectorAll("#rows tr.prow").length === 2 && !S.listBusy);
    const cellsOf = (id) => page.$$eval(`#rows tr[data-id="${id}"] td`, (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
    const a = await cellsOf(withBrand.piece_id), b = await cellsOf(nothing.piece_id);
    check("no model: the row shows — for reference, size, price; the serial and the state stay", a[0] === withBrand.serial && a[1] === "Zz Watchmaker" && a[2] === "—" && a[3] === "—" && a[4] === "In stock" && a[6] === "—", a.join("|"));
    check("no model, no brand: the brand cell shows —", b[0] === nothing.serial && b[1] === "—" && b[2] === "—", b.join("|"));
    await page.click(`#rows tr[data-id="${withBrand.piece_id}"]`);
    await page.waitForSelector("#pc-title");
    check("no model: the page opens, the title is the brand", norm(await page.textContent("#pc-title")) === "Zz Watchmaker" && (await page.textContent("#pc-facts")).includes(withBrand.serial));
    await back(page);
    await page.click(`#rows tr[data-id="${nothing.piece_id}"]`);
    await page.waitForSelector("#pc-title");
    check("no model, no brand: the page title falls back to the serial", norm(await page.textContent("#pc-title")) === nothing.serial, norm(await page.textContent("#pc-title")));
    const facts = norm(await page.textContent("#pc-facts"));
    check("no model: the empty facts show —, no 'null' or 'undefined' on screen", !/null|undefined/.test(await page.textContent("#piece-page")) && /Reference—/.test(facts) && /Price—/.test(facts), facts);
    check("no model: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------- long names, widths
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    await run("widths " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp);
      await settled(page);
      const ok = await page.evaluate((name) => {
        const td = [...document.querySelectorAll("#rows td.ref")].find((n) => n.textContent.includes(name));
        if (!td) return "missing";
        const m = td.querySelector(".ref-m");
        const lh = parseFloat(getComputedStyle(m).lineHeight) || 18;
        return m.getBoundingClientRect().height > lh * 1.5 ? "wraps" : "one line " + m.getBoundingClientRect().height;
      }, mock.LONG_NAME);
      check(`widths ${vp.width}×${vp.height}: the 60-character model name wraps`, ok === "wraps", ok);
      check(`widths ${vp.width}×${vp.height}: no sideways scroll`, await noHScroll(page));
      const tagsEvery = async (lang) => {
        const bad = [];
        for (const st of ["", "in_stock", "reserved", "booked_out", "in_transit", "damaged", "not_received", "sold"]) {
          await page.selectOption("#f-state", st);
          await page.waitForFunction((x) => S.filters.state === x && !S.listBusy, st);
          bad.push(...(await wrappedTags(page, "#rows td.st")));
        }
        check(`widths ${vp.width}×${vp.height} ${lang}: state tags in the list stay on one line`, bad.length === 0, bad.join());
        check(`widths ${vp.width}×${vp.height} ${lang}: still no sideways scroll`, await noHScroll(page));
        await page.selectOption("#f-state", "");
        await page.waitForFunction(() => S.filters.state === "" && !S.listBusy);
      };
      await tagsEvery("EN");
      await openMenu(page);
      check(`widths ${vp.width}×${vp.height}: no sideways scroll with the menu open`, await noHScroll(page));
      await closeMenu(page);
      await chooseLang(page, "ru");
      await settled(page);
      check(`widths ${vp.width}×${vp.height}: no sideways scroll in RU`, await noHScroll(page));
      await tagsEvery("RU");
      const small = await page.evaluate(() => [...document.querySelectorAll("#main button, #main select, #main input")]
        .filter((n) => { const r = n.getBoundingClientRect(); return r.width && (r.height < 43.5); }).map((n) => n.id || n.className));
      check(`widths ${vp.width}×${vp.height}: controls are 44 px targets`, small.length === 0, small.join());
      check(`widths ${vp.width}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  await run("kitXlsx unit", async () => {
    const vm = require("vm");
    const src = fs.readFileSync(path.join(__dirname, "..", "..", "..", "ui", "xlsx.js"), "utf8");
    const ctx = vm.createContext({ Blob, TextEncoder, Uint8Array, Uint32Array, DataView, Date, Math, String, isFinite });
    const kitXlsx = vm.runInContext(src + "\n;kitXlsx", ctx);
    const blob = kitXlsx("A/B:" + "x".repeat(40), [{ title: "Name", key: "n" }, { title: "Qty", key: "q", type: "number" }, { title: "Day", key: "d", type: "date" }],
      [{ n: "a & <b>", q: 5, d: "2026-11-16" }, { n: "c", q: null, d: "" }]);
    const buf = Buffer.from(await blob.arrayBuffer());
    check("kitXlsx: a Blob with the xlsx MIME type", blob.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    check("kitXlsx: the bytes start with PK\\x03\\x04", buf.readUInt32LE(0) === 0x04034b50);
    const parts = unzip(buf);
    check("kitXlsx: [Content_Types].xml and xl/workbook.xml are in it", !!parts["[Content_Types].xml"] && !!parts["xl/workbook.xml"] && !!parts["xl/worksheets/sheet1.xml"]);
    check("kitXlsx: the sheet name loses forbidden characters and is cut to 31", /<sheet name="A B x{27}" /.test(parts["xl/workbook.xml"]), parts["xl/workbook.xml"]);
    const rows = sheetRows(parts["xl/worksheets/sheet1.xml"]);
    check("kitXlsx: heading row, then the data rows", rows.length === 3 && rows[0].A.text === "Name" && rows[1].A.text === "a & <b>");
    check("kitXlsx: number cell numeric, date cell a serial, empties left out", rows[1].B.v === "5" && !rows[1].B.t && rows[1].C.v === "46342" && !rows[2].B && !rows[2].C, JSON.stringify(rows[1]));
    // numeric strings in a number column, control characters, and tabs / newlines
    const b2 = kitXlsx("N", [{ title: "T", key: "t" }, { title: "Q", key: "q", type: "number" }],
      [{ t: "x\u0001y\u0008z\u001f", q: "31500000" }, { t: "a\nb\tc", q: "12.5" }, { t: "n", q: "abc" }, { t: "m", q: " 7 " }, { t: "k", q: "1e3" }, { t: "j", q: "-4" }]);
    const x2 = unzip(Buffer.from(await b2.arrayBuffer()))["xl/worksheets/sheet1.xml"];
    const r2 = sheetRows(x2);
    check("kitXlsx: a numeric string in a number column is a number cell", r2[1].B && !r2[1].B.t && r2[1].B.v === "31500000" && r2[2].B.v === "12.5" && r2[6].B.v === "-4", JSON.stringify(r2[1]));
    check("kitXlsx: a non-numeric or odd string in a number column leaves the cell empty", !r2[3].B && !r2[4].B && !r2[5].B, JSON.stringify([r2[3], r2[4], r2[5]]));
    check("kitXlsx: control characters never reach the sheet XML", !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x2) && r2[1].A.text === "xyz", JSON.stringify(r2[1].A));
    check("kitXlsx: newline and tab survive", r2[2].A.text === "a\nb\tc", JSON.stringify(r2[2].A));
    check("kitXlsx: no tool words in the writer", !/crm|client|colibri|\btr\(|console\./i.test(src));
  });

  await run("export", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    check("export: the button sits in the header row, top right, reading Download .xlsx", await page.evaluate(() => {
      const b = document.querySelector("#export-btn"), f = document.querySelector(".filters");
      return !!b && b.textContent.trim() === "Download .xlsx" && b.getBoundingClientRect().bottom <= f.getBoundingClientRect().top + 1
        && b.getBoundingClientRect().right > window.innerWidth / 2;
    }));
    // whole list, nothing filtered
    let r = await download(page);
    check("export: the file is Delardi_stock_<Tashkent date>.xlsx", r.name === `Delardi_stock_${tashkentToday()}.xlsx`, r.name);
    check("export: it holds [Content_Types].xml, xl/workbook.xml and sheet1.xml", !!r.parts["[Content_Types].xml"] && !!r.parts["xl/workbook.xml"] && !!r.parts["xl/worksheets/sheet1.xml"]);
    check("export: the sheet is called Stock", /<sheet name="Stock" /.test(r.parts["xl/workbook.xml"]));
    let rows = sheetRows(r.parts["xl/worksheets/sheet1.xml"]);
    const cols = "ABCDEFGHIJK".split("");
    check("export: the header row (EN)", cols.map((c) => rows[0][c] && rows[0][c].text).join("|") === EXPORT_EN.join("|"), JSON.stringify(rows[0]));
    check("export: no header says cost, margin or себестоимость", !rows[0].L && !/cost|margin|себестоим|purchase|landed/i.test(Object.values(rows[0]).map((c) => c.text).join(" ")));
    check("export: no cost key in the sheet at all", !/cost|margin|себестоим/i.test(r.parts["xl/worksheets/sheet1.xml"]));
    check("export: every page of the list is in it", rows.length - 1 === mock.pieces.length, rows.length - 1 + " vs " + mock.pieces.length);
    const first = mock.pieces.find((p) => p.price_uzs !== null);
    const idx = rows.findIndex((x) => x.A && x.A.text === first.serial);
    check("export: a priced piece has a numeric price cell", rows[idx].K && !rows[idx].K.t && rows[idx].K.v === String(first.price_uzs), JSON.stringify(rows[idx].K));
    const unpSerial = mock.pieces.find((p) => p.price_uzs === null).serial;
    const unp = rows.findIndex((x) => x.A && x.A.text === unpSerial);
    check("export: an unpriced piece has an empty price cell", unp > 0 && !!rows[unp].A && !rows[unp].K, JSON.stringify(rows[unp]));
    check("export: Since is a date cell, State and Category are words", rows[idx].J && !rows[idx].J.t && /^\d{5}$/.test(rows[idx].J.v) && rows[idx].I.text === WORDS[first.state] && rows[idx].G.text === categoryOf(first.category), JSON.stringify(rows[idx]));
    check("export: the button is enabled again and a toast says Saved", await page.$eval("#export-btn", (b) => !b.disabled && b.textContent.trim() === "Download .xlsx")
      && (await page.textContent("#toast")).trim() === `Saved: ${r.name}`);

    // filtered to a state: one row per filtered piece, same filters as the screen
    await page.selectOption("#f-state", "reserved");
    await settled(page);
    await page.waitForFunction(() => S.list.rows.every((x) => x.state === "reserved"));
    const want = mock.pieces.filter((p) => p.state === "reserved");
    r = await download(page);
    rows = sheetRows(r.parts["xl/worksheets/sheet1.xml"]);
    check("export: filtered to Reserved gives one row per reserved piece", rows.length - 1 === want.length && want.length > 0 && rows.slice(1).every((x) => x.I.text === "Reserved"), rows.length - 1 + " vs " + want.length);
    const ex = mock.calls.filter((c) => c.action === "export").pop();
    check("export: it asked stock-api for the same filters", ex && JSON.stringify(ex.filters.states) === '["reserved"]', JSON.stringify(ex && ex.filters));

    // preparing: disabled and worded
    mock.delay.export = 700;
    await page.click("#export-btn");
    check("export: while preparing the button is disabled and says Preparing the file…", await page.$eval("#export-btn", (b) => b.disabled && /Preparing the file…/.test(b.textContent)));
    await page.waitForEvent("download");
    mock.delay.export = 0;
    await page.waitForFunction(() => !document.querySelector("#export-btn").disabled);

    // nothing to export
    await page.selectOption("#f-state", "");
    await page.fill("#f-q", "zzzznomatch");
    await page.waitForFunction(() => S.list && !S.listBusy && S.list.rows.length === 0);
    await page.click("#export-btn");
    await page.waitForFunction(() => /Nothing to download/.test(document.querySelector("#toast").textContent));
    check("export: nothing to export says so", (await page.textContent("#toast")).trim() === "Nothing to download: no piece matches these filters." && await page.$eval("#toast", (t) => !t.classList.contains("err")));
    check("export: nothing to export leaves the button enabled", await page.$eval("#export-btn", (b) => !b.disabled));
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.list && !S.listBusy && S.list.rows.length > 0);

    // 409
    const extra = mock.pieces.slice(0, 1)[0];
    for (let i = 0; i < 5001; i++) mock.pieces.push({ ...extra, piece_id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0") });
    await page.click("#export-btn");
    await page.waitForFunction(() => /too many rows/.test(document.querySelector("#toast").textContent));
    const sentence = await page.textContent("#toast");
    check("export: 409 shows the server sentence in an error toast", /^too many rows to export \(\d+\); narrow the filters$/.test(sentence.trim()) && await page.$eval("#toast", (t) => t.classList.contains("err")), sentence);
    check("export: 409 keeps the button enabled", await page.$eval("#export-btn", (b) => !b.disabled && b.textContent.trim() === "Download .xlsx"));
    mock.pieces.length -= 5001;

    check("export: no foreign request (blob: is local), no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
    await ctx.close();
  });

  await run("export RU", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await chooseLang(page, "ru");
    check("export RU: the button reads Скачать .xlsx", (await page.textContent("#export-btn")).trim() === "Скачать .xlsx");
    await page.selectOption("#f-state", "sold");
    await settled(page);
    await page.waitForFunction(() => S.list.rows.every((x) => x.state === "sold"));
    const r = await download(page);
    const rows = sheetRows(r.parts["xl/worksheets/sheet1.xml"]);
    check("export RU: headers in Russian", "ABCDEFGHIJK".split("").map((c) => rows[0][c] && rows[0][c].text).join("|") === EXPORT_RU.join("|"), JSON.stringify(rows[0]));
    check("export RU: sheet «Склад», state in Russian", /<sheet name="Склад" /.test(r.parts["xl/workbook.xml"]) && rows[1].I.text === "Продано");
    check("export RU: no cost header", !/себестоим|cost|margin/i.test(Object.values(rows[0]).map((c) => c.text).join(" ")));
    check("export RU: toast Сохранено", (await page.textContent("#toast")).trim() === `Сохранено: ${r.name}`);
    await page.selectOption("#f-state", "");
    await page.fill("#f-q", "zzzznomatch");
    await page.waitForFunction(() => S.list && !S.listBusy && S.list.rows.length === 0);
    await page.click("#export-btn");
    await page.waitForFunction(() => /Скачивать нечего/.test(document.querySelector("#toast").textContent));
    check("export RU: nothing-to-download toast", (await page.textContent("#toast")).trim() === "Скачивать нечего: под фильтры не подходит ни одно изделие.");
    check("export RU: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("training: switch, list, stores", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    check("training: the header has a Training switch, off", await page.$eval("#train-toggle", (b) => b.textContent.trim() === "Training" && b.getAttribute("aria-pressed") === "false"));
    check("training: no band and no store filter in real stock", await page.evaluate(() => !document.querySelector("#train-band") && !document.querySelector("#f-store")));
    check("training: real stock never offers the state In transfer", !(await page.$$eval("#f-state option", (ns) => ns.map((n) => n.value))).includes("in_transfer"));
    await page.selectOption("#f-brand", "Zz Atelier");
    await settled(page);
    const before = mock.calls.length;
    await trainOn(page);
    const after = mock.calls.slice(before).map((c) => c.action);
    check("training: switching on asks train_facets and train_list, nothing real", after.includes("train_facets") && after.includes("train_list") && after.every((a) => /^train_/.test(a)), after.join(","));
    check("training: the switch is pressed and the band says what this is", await page.evaluate(() =>
      document.querySelector("#train-toggle").getAttribute("aria-pressed") === "true" && /TRAINING/.test(document.querySelector("#train-band").textContent)
      && /made-up pieces/i.test(document.querySelector("#train-band").textContent)));
    check("training: the twelve made-up pieces, filters cleared", (await rowCount(page)) === 12 && (await page.$eval("#f-brand", (n) => n.value)) === "");
    check("training: every row shows its store", (await page.$$eval("#rows td.store", (ns) => ns.map((n) => n.textContent.trim()))).filter((t) => /^Training store [AB]$/.test(t)).length === 12);
    check("training: brands are the training brands", (await page.$$eval("#f-brand option", (ns) => ns.map((n) => n.value))).join("|") === "|Training Jeweller|Training Watchmaker");
    const states = await page.$$eval("#f-state option", (ns) => ns.map((n) => n.value));
    check("training: states are the five training states", states.join("|") === "|in_stock|reserved|booked_out|damaged|in_transfer", states.join("|"));
    check("training: only the Pieces tab, no export", await page.evaluate(() => !!document.querySelector("#tab-pieces") && !document.querySelector("#tab-review") && !document.querySelector("#tab-import") && !document.querySelector("#export-btn")));
    check("training: Reset button for a manager", !!(await page.$("#train-reset")));
    check("training: one totals card, 12 pieces", norm(await page.textContent("#totals")).includes("12 pieces") && (await page.$$("#totals .tot")).length === 1);
    await page.selectOption("#f-store", "TRN-B");
    await page.waitForFunction(() => !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 4);
    const last = callsOf("train_list").pop();
    check("training: the store filter is sent as the store's code", last.filters.store === "TRN-B" && (await rowCount(page)) === 4, JSON.stringify(last.filters));
    await page.evaluate(() => { location.hash = "#/review"; });
    await page.waitForTimeout(150);
    check("training: #/review shows the training pieces, not the review queue", await page.evaluate(() => !!document.querySelector("#rows") && !document.querySelector("#rv-host")));
    check("training: fits 1024 without sideways scroll", await noHScroll(page));
    await shot(page, "t01-training-list");
    // off again: back to real stock
    const b2 = mock.calls.length;
    await page.click("#train-toggle");
    await page.waitForFunction(() => !S.training && S.list && !S.listBusy && !document.querySelector("#train-band") && document.querySelectorAll("#rows tr.prow").length === 50);
    const off = mock.calls.slice(b2).map((c) => c.action);
    check("training: switching off asks the real facets and list", off.includes("facets") && off.includes("list") && !off.some((a) => /^train_/.test(a)), off.join(","));
    check("training: off → tabs and export are back, store filter gone", await page.evaluate(() => !!document.querySelector("#tab-review") && !!document.querySelector("#tab-import") && !!document.querySelector("#export-btn") && !document.querySelector("#f-store")));
    check("training: no real piece was asked to change", callsOf("set_state").length === 0 && callsOf("resolve").length === 0 && callsOf("import").length === 0);
    check("training: no foreign request, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
    await ctx.close();
  });

  // ------------------------------------------- table tools: sort and column checklists
  await run("table tools: sort by a column", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const lastList = () => mock.calls.filter((c) => c.action === "list").pop();
    const sorts = await page.$$eval("table.pieces thead .th-sort", (ns) => ns.map((n) => n.dataset.sort));
    check("sort: every column but Size can be sorted", sorts.join() === "serial,brand,article,state,since,price", sorts.join());
    check("sort: nothing sorted at first, and nothing sent", !(await page.$("table.pieces thead th[aria-sort]")) && !("sort" in lastList().filters) && !(await page.$("#f-clear")));
    await page.click("#pg-next");
    await settled(page);
    await page.click('.th-sort[data-sort="serial"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="ascending"] .th-sort[data-sort="serial"]'));
    check("sort: a click sorts ascending, on the server, from page 1", lastList().filters.sort === "serial.asc" && lastList().filters.page === 1 && (await colText(page, 0))[0] === "ZZ.00.10001", JSON.stringify(lastList().filters));
    check("sort: the arrow shows the direction", (await page.$eval('.th-sort[data-sort="serial"] .arr', (n) => n.textContent)) === "↑");
    await page.click('.th-sort[data-sort="serial"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="descending"]'));
    check("sort: a second click reverses", lastList().filters.sort === "serial.desc" && (await colText(page, 0))[0] === "ZZ.00.10060");
    check("sort: the keyboard stays on the header after the redraw", await page.evaluate(() => document.activeElement && document.activeElement.dataset.sort === "serial"));
    await page.click('.th-sort[data-sort="price"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort] .th-sort[data-sort="price"]'));
    check("sort: Price and Since start with the largest", lastList().filters.sort === "price.desc" && (await colText(page, 0))[0] === "ZZ.00.10002" && (await page.$$("th[aria-sort]")).length === 1);
    check("sort: Clear filters appears", !!(await page.$("#f-clear")));
    // the download follows the sort
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-btn")]);
    await dl.path();
    check("sort: the download asks for the same order", mock.calls.filter((c) => c.action === "export").pop().filters.sort === "price.desc");
    await page.click("#f-clear");
    await page.waitForFunction(() => !S.listBusy && !document.querySelector("th[aria-sort]") && !document.querySelector("#f-clear"));
    check("sort: Clear filters goes back to the usual order", !("sort" in lastList().filters) && (await colText(page, 0))[0] === "ZZ.00.10001");
    check("sort: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("table tools: column checklists", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const lastList = () => mock.calls.filter((c) => c.action === "list").pop();
    const lastFacet = () => mock.calls.filter((c) => c.action === "facet").pop();
    const popRows = () => page.$$eval("#facet-pop .fp-list .fp-row", (ns) => ns.map((n) => n.querySelector(".fp-l").textContent.trim() + ":" + n.querySelector(".fp-n").textContent.trim() + ":" + (n.querySelector("input").checked ? "1" : "0")));
    const waitPop = () => page.waitForFunction(() => document.querySelector("#facet-pop [data-act=fp-apply]"));
    check("checklist: ▾ on Brand and State only", (await page.$$eval("table.pieces thead .th-filter", (ns) => ns.map((n) => n.dataset.facet))).join() === "brand,state");
    await page.selectOption("#f-state", "in_stock");
    await settled(page);
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    check("checklist: asks for the brand values under the other filters", lastFacet().column === "brand" && lastFacet().filters.states.join() === "in_stock" && !("page" in lastFacet().filters), JSON.stringify(lastFacet()));
    check("checklist: each value with its count, all ticked when there is no filter", (await popRows()).join("|") === "Zz Atelier:10:1|Zz Jeweller:10:1|Zz Watchmaker:10:1", (await popRows()).join("|"));
    check("checklist: a dialog named after the column, opened by its button", await page.evaluate(() => document.querySelector("#facet-pop").getAttribute("role") === "dialog"
      && /Brand/.test(document.querySelector("#facet-pop").getAttribute("aria-label")) && document.querySelector('.th-filter[data-facet="brand"]').getAttribute("aria-expanded") === "true"));
    await page.click("#facet-pop .fp-all input");
    check("checklist: Select all unticks everything, and Apply needs at least one", (await popRows()).every((r) => r.endsWith(":0")) && await page.$eval("#facet-pop [data-act=fp-apply]", (b) => b.disabled));
    await page.click('#facet-pop .fp-row[data-value="Zz Atelier"] input');
    await page.click('#facet-pop .fp-row[data-value="Zz Watchmaker"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !document.querySelector("#facet-pop") && !S.listBusy && document.querySelector('.th-filter[data-facet="brand"].on'));
    check("checklist: two brands are sent as a list, with the state still on", (lastList().filters.brands || []).join() === "Zz Atelier,Zz Watchmaker" && !("brand" in lastList().filters) && lastList().filters.states.join() === "in_stock", JSON.stringify(lastList().filters));
    check("checklist: only those brands are listed", [...new Set(await colText(page, 1))].join() === "Zz Atelier,Zz Watchmaker" && (await rowCount(page)) === 20);
    check("checklist: the Brand select says Several (2)", (await page.$eval("#f-brand", (n) => n.value + ":" + n.selectedOptions[0].textContent.trim())) === "__multi:Several (2)");
    check("checklist: the totals follow the brands", norm(await page.textContent('#totals .tot[data-state="in_stock"]')).includes("20 pieces"));
    // open again: the two are ticked; the state checklist counts under the brands
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    check("checklist: opens with what is chosen", (await popRows()).map((r) => r.slice(-1)).join("") === "101");
    await page.keyboard.press("Escape");
    check("checklist: Escape closes it and focus goes back to its button", await page.evaluate(() => !document.querySelector("#facet-pop") && document.activeElement.dataset.facet === "brand"));
    await page.click('.th-filter[data-facet="state"]');
    await waitPop();
    check("checklist: State counts are under the brands, not under the state filter", (await popRows()).slice(0, 2).join("|") === "In stock:20:1|Reserved:3:0" && lastFacet().filters.brands.length === 2, (await popRows()).join("|"));
    await page.click('#facet-pop .fp-row[data-value="reserved"] input');
    await shot(page, "f02-checklist-state", { fullPage: false });
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !document.querySelector("#facet-pop") && !S.listBusy && document.querySelector("#f-state").value === "__multi");
    check("checklist: two states → Several (2), sent as states", lastList().filters.states.join() === "in_stock,reserved" && (await rowCount(page)) === 23, JSON.stringify(lastList().filters));
    check("checklist: no totals card is pressed while several states are chosen", (await page.$$('#totals .tot[aria-pressed="true"]')).length === 0);
    // a totals card is one state: it replaces the several
    await page.click('#totals .tot[data-state="reserved"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-state").value === "reserved");
    check("checklist: a totals card replaces the several states with its one", lastList().filters.states.join() === "reserved" && !(await page.$('#f-state option[value="__multi"]')));
    // one value from a checklist is the select's own value
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click('#facet-pop .fp-row[data-value="Zz Atelier"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "Zz Watchmaker");
    check("checklist: one value left is the single filter", lastList().filters.brand === "Zz Watchmaker" && !("brands" in lastList().filters) && !(await page.$('#f-brand option[value="__multi"]')));
    // the select clears a checklist; Clear filter in the checklist clears the select
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click("#facet-pop [data-act=fp-clear]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "" && !document.querySelector('.th-filter[data-facet="brand"].on'));
    check("checklist: Clear filter takes the brand filter off", !("brand" in lastList().filters) && !("brands" in lastList().filters));
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click('#facet-pop .fp-row[data-value="Zz Jeweller"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "__multi");
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => !S.listBusy && !document.querySelector('#f-brand option[value="__multi"]'));
    check("checklist: choosing one brand in the select drops the several", lastList().filters.brand === "Zz Jeweller" && !("brands" in lastList().filters));
    // a click elsewhere closes; the download carries the lists
    await page.selectOption("#f-brand", "");
    await settled(page);
    await page.click('.th-filter[data-facet="brand"]');
    await waitPop();
    await page.click('#facet-pop .fp-row[data-value="Zz Jeweller"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "__multi");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-btn")]);
    await dl.path();
    check("checklist: the download asks for the same brands", (mock.calls.filter((c) => c.action === "export").pop().filters.brands || []).join() === "Zz Atelier,Zz Watchmaker");
    await page.click('.th-filter[data-facet="state"]');
    await waitPop();
    await page.mouse.click(5, 300);
    check("checklist: a click elsewhere closes it", !(await page.$("#facet-pop")));
    await page.click("#f-clear");
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "" && document.querySelector("#f-state").value === "" && !document.querySelector(".th-filter.on"));
    check("checklist: Clear filters takes everything off", (await rowCount(page)) === 50 && Object.keys(lastList().filters).join() === "page");
    // an answer that arrives after the lock is not drawn
    mock.delay.facet = 400;
    await page.click('.th-filter[data-facet="brand"]');
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
    await handedOver(page);
    await page.waitForTimeout(600);
    check("checklist: the lock takes it away, and a late answer does not bring it back", !(await page.$("#facet-pop")) && await page.evaluate(() => S.facet === null));
    delete mock.delay.facet;
    check("checklist: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("table tools: a checklist is a panel of the kit", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await chooseLang(page, "ru"); await settled(page);
    await page.click('.th-filter[data-facet="state"]');
    await page.waitForSelector("#facet-pop [data-act=fp-apply]");
    const box = () => page.evaluate(() => { const p = document.querySelector("#facet-pop"), r = p.getBoundingClientRect(), all = [...p.querySelectorAll("button, .fp-row")].map((n) => n.getBoundingClientRect());
      return { in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, tap: all.every((x) => x.height >= 43.5 && x.width >= 43.5 && x.left >= r.left && x.right <= r.right + 1),
        spill: [...p.querySelectorAll("button")].filter((b) => b.scrollWidth > b.clientWidth + 1).length, ticks: [...p.querySelectorAll(".fp-list input")].map((i) => (i.checked ? 1 : 0)).join(""), shut: document.querySelector("#app").inert }; });
    let b = await box();
    check("checklist RU: whole on the screen, its rows and buttons 44 px, no word out of its button, the page behind it shut", b.in && b.tap && b.spill === 0 && b.shut, JSON.stringify(b));
    await page.click('#facet-pop .fp-row[data-value="sold"] input'); await page.click('#facet-pop .fp-row[data-value="reserved"] input');
    const asked = mock.calls.length;
    for (const [w, h] of [[768, 1024], [390, 844], [1024, 768]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(80);
      b = await box();
      check(`checklist: turned to ${w}, it is still open, whole, with its ticks`, b.ticks === "1011110" && b.in && b.tap && b.spill === 0, JSON.stringify(b));
    }
    check("checklist: turning asks nothing", mock.calls.length === asked);
    for (let i = 0; i < 14; i++) await page.keyboard.press("Tab");
    check("checklist: Tab stays in it", await page.evaluate(() => !!document.activeElement.closest("#facet-pop")));
    await page.keyboard.press("Escape");
    check("checklist: Escape closes it, nothing is applied, the focus is on its heading", await page.evaluate(() => !document.querySelector("#facet-pop, .facet-wrap") && !kitLayerOpen() && S.facet === null && document.activeElement.id === "th-f-state"
      && !S.filters.multi.state.length) && mock.calls.length === asked);
    check("checklist panel: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("table tools: training, RU, portrait", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
    await settled(page);
    await chooseLang(page, "ru");
    await settled(page);
    await page.click("#train-toggle");
    await page.waitForFunction(() => S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 12);
    check("training tools: Store can be sorted and has a checklist", (await page.$$eval("table.pieces thead .th-filter", (ns) => ns.map((n) => n.dataset.facet))).join() === "brand,store,state"
      && !!(await page.$('.th-sort[data-sort="store"]')));
    await page.click('.th-filter[data-facet="store"]');
    await page.waitForFunction(() => document.querySelector("#facet-pop [data-act=fp-apply]"));
    const f = mock.calls.filter((c) => c.action === "train_facet").pop();
    check("training tools: the values come from train_facet", f && f.column === "store" && mock.calls.filter((c) => c.action === "facet").length === 0);
    const rows = await page.$$eval("#facet-pop .fp-list .fp-row", (ns) => ns.map((n) => n.dataset.value + ":" + n.querySelector(".fp-l").textContent.trim() + ":" + n.querySelector(".fp-n").textContent.trim()));
    check("training tools: stores by name with counts", rows.join("|") === "TRN-A:Training store A:8|TRN-B:Training store B:4", rows.join("|"));
    check("tools RU: the checklist is in Russian and inside the screen", await page.evaluate(() => { const p = document.querySelector("#facet-pop"), r = p.getBoundingClientRect();
      return /Выбрать все/.test(p.textContent) && /Применить/.test(p.textContent) && r.left >= 0 && r.right <= window.innerWidth; }));
    await page.click('#facet-pop .fp-row[data-value="TRN-A"] input');
    await page.click("#facet-pop [data-act=fp-apply]");
    await page.waitForFunction(() => !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 4);
    check("training tools: one store left is the Store select's value", (await page.$eval("#f-store", (n) => n.value)) === "TRN-B" && mock.calls.filter((c) => c.action === "train_list").pop().filters.store === "TRN-B");
    await page.click('.th-sort[data-sort="price"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="descending"]'));
    check("training tools: sorted through train_list", mock.calls.filter((c) => c.action === "train_list").pop().filters.sort === "price.desc" && (await colText(page, 0))[0] === "TRN-0011");
    check("tools RU 768: no sideways scroll, no tag wraps", (await noHScroll(page)) && (await wrappedTags(page, "#rows")).length === 0);
    await shot(page, "f01-table-tools-ru-portrait");
    // leaving training takes the sort and the checklists with it
    await page.click("#train-toggle");
    await page.waitForFunction(() => !S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("training tools: the mode switch clears sort and filters", !(await page.$("th[aria-sort]")) && !(await page.$("#f-clear")) && Object.keys(mock.calls.filter((c) => c.action === "list").pop().filters).join() === "page");
    check("training tools: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
