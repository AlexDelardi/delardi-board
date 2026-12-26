// The pieces list (#/pieces): paging, totals, filters, the table tools, the export, and the list in Training.
// One of the files qa/test.js runs; alone:  node qa/test.js list
const { fs, path, mock, check, norm, money, nb, setup, handedOver, settled, rowCount, wrappedTags, noHScroll,
  listCalls, openMenu, closeMenu, chooseLang, back, shot, categoryOf, ORDER, WORDS, trainOn, callsOf, yes, openId, pieceOf } = require("./lib");

// A column of the rows by its class (css/list.css), as the table shows it: the brand is the first word of the line under the name.
const col = (page, c) => page.$$eval("#rows tr.prow", (ns, c) => ns.map((n) => (c === "brand" ? n.querySelector(".at-table span") : c === "name" ? n.querySelector(".item") : c === "price" ? n.querySelector(".c-price").firstChild : n.querySelector(".c-" + c)).textContent.trim()), c);
// More filters: opened, something done in it, closed with its button.
const inFilters = async (page, fn) => {
  await page.click("#f-more"); await page.waitForSelector("#fl-show");
  await fn(); await settled(page);
  await page.click("#fl-show"); await page.waitForSelector("#filters-panel", { state: "detached" });
};
const tick = (page, column, ...values) => inFilters(page, async () => { for (const v of values) await page.click(`#fl-${column} .fp-row[data-value="${v}"]`); });
const pressState = (page, s) => page.click(`#totals .tot[data-state="${s}"]`);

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
    check("list: the columns", heads.join("|") === "Piece|Size|Serial|State|Arrived|Price, so'm", heads.join("|"));
    check("list: a kit table", await page.evaluate(() => !!document.querySelector("table.tbl #rows")));
    const serials = await col(page, "serial");
    check("list: rows in the API's order", serials.join() === exp.rows.map((r) => r.serial).join());
    const first = exp.rows[0];
    const cells = await page.$$eval("#rows tr.prow:first-child td", (ns) => ns.map((n) => n.innerText.trim()));
    check("list: the name leads in Palatino 17, brand and reference in small under it", cells[0] === first.model_name + "\n" + first.brand + " · " + first.article && await page.$eval("#rows .item", (n) => { const c = getComputedStyle(n), m = getComputedStyle(n.nextElementSibling); return /Palatino/.test(c.fontFamily) && c.fontSize === "17px" && c.fontWeight === "400" && m.fontSize === "13px"; }), cells[0]);
    check("list: price right-aligned, grouped by spaces, the unit in the heading only", cells[5] === nb(money(first.price_uzs)) &&
      await page.$eval("#rows tr.prow td:last-child", (n) => getComputedStyle(n).textAlign === "right"), cells[5]);
    check("list: Arrived is the arrival date", await page.evaluate((iso) => fmtDate(iso), first.arrived) === cells[4] &&
      /^\d{1,2} [A-Z][a-z]{2} 202\d$/.test(cells[4]), cells[4]);
    const arr = await page.$$eval("#rows tr.prow", (rs) => rs.map((r) => { const c = r.querySelector(".c-since"); return [r.querySelector(".c-serial").textContent, c.innerText.replace(/\s+/g, " ").trim(), c.title]; }));
    const yearOnly = mock.pieces.filter((p) => !p.arrived && p.arrived_year).map((p) => p.serial), none = mock.pieces.filter((p) => !p.arrived && !p.arrived_year).map((p) => p.serial);
    check("list: without an arrival document the year shows, with the word estimated",
      arr.filter((a) => yearOnly.includes(a[0])).length > 0 && arr.filter((a) => yearOnly.includes(a[0])).every((a) => a[1] === "≈ 2025 estimated" && /Estimated/.test(a[2])),
      JSON.stringify(arr.filter((a) => yearOnly.includes(a[0])).slice(0, 2)));
    check("list: no arrival at all is a dash", arr.filter((a) => none.includes(a[0])).every((a) => a[1] === "—"), JSON.stringify(arr.filter((a) => none.includes(a[0]))));
    check("list: the state is a word", await page.$eval("#rows tr.prow .c-state .state", (n) => n.textContent.trim()) === WORDS[first.state]);
    check("pager: Page 1 of 2, Previous disabled", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 2" &&
      await page.$eval("#pg-prev", (b) => b.disabled) && !(await page.$eval("#pg-next", (b) => b.disabled)));
    check("pager: the count of pieces", /60 pieces/.test(await page.textContent("#pager")));
    await page.click("#pg-next");
    await page.waitForFunction(() => S.page === 2 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 10);
    check("pager: page 2 has the other 10", (await rowCount(page)) === 10 &&
      (await col(page, "serial")).join() === mock.expectList({ page: 2 }).rows.map((r) => r.serial).join());
    check("pager: Page 2 of 2, Next disabled", norm(await page.textContent("#pager .pg-n")) === "Page 2 of 2" &&
      await page.$eval("#pg-next", (b) => b.disabled));
    check("pager: page 2 was asked of the API", listCalls().some((c) => c.filters && c.filters.page === 2));
    await page.click("#pg-prev");
    await page.waitForFunction(() => S.page === 1 && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("pager: Previous goes back to page 1", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 2" &&
      await page.$eval("#pg-prev", (b) => b.disabled) && (await col(page, "serial")).join() === mock.expectList({ page: 1 }).rows.map((r) => r.serial).join());
    // unpriced
    const unpricedSerial = mock.pieces.find((p) => p.price_uzs === null && p.state === "in_stock").serial;
    const idx = (await col(page, "serial")).indexOf(unpricedSerial);
    check("list: a piece without a price says No price yet", idx >= 0 && (await col(page, "price"))[idx] === "No price yet", String(idx));
    check("list: the spoken name of a row is the piece, its serial, state and price", (await page.getAttribute("#rows tr.prow", "aria-label")) === [first.model_name, first.brand, first.article, "Serial " + first.serial, "Size " + first.size, "In stock", nb(money(first.price_uzs) + " so'm")].join(", "), await page.getAttribute("#rows tr.prow", "aria-label"));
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
    const cards = await page.$$eval("#totals .tot", (ns) => ns.map((n) => ({ state: n.dataset.state, text: n.textContent, pressed: n.getAttribute("aria-pressed"), tag: n.tagName, w: n.getBoundingClientRect().width, h: n.getBoundingClientRect().height })));
    const lower = (w) => w.charAt(0).toLowerCase() + w.slice(1);
    check("totals: a count for each state with its word, in the set order", cards.map((c) => c.text).join("|") === ORDER.filter((s) => by[s]).map((s) => by[s].pieces + " " + lower(WORDS[s])).join("|"), cards.map((c) => c.text).join("|"));
    check("totals: each is a button of 44 px, none pressed", cards.every((c) => c.pressed === "false" && c.tag === "BUTTON" && c.h >= 44 && c.w >= 44), JSON.stringify(cards));
    const unpriced = exp.totals.reduce((n, t) => n + t.unpriced, 0), line = norm(await page.textContent("#totals"));
    check("totals: how many have no price; no money in the line", line.includes(unpriced + " without price") && !/so'm|\d{3} \d{3}/.test(line), line);
    // the table with the money
    await page.click("#totals-open"); await page.waitForSelector("#totals-box");
    const rows = await page.$$eval("#totals-box tbody tr", (rs) => rs.map((r) => [r.dataset.state, r.querySelector(".state").textContent, (r.querySelector("th .small") || {}).textContent || ""].concat([...r.querySelectorAll("td")].map((c) => c.textContent)).join("|")));
    check("totals: Totals opens the table: state, without price, pieces, value", rows.join() === ORDER.filter((s) => by[s]).map((s) => [s, WORDS[s], by[s].unpriced ? by[s].unpriced + " without price" : "", by[s].pieces, nb(money(by[s].value))].join("|")).join()
      && norm(await page.textContent("#totals-box thead")) === "StatePiecesValue, so'm" && !/Under the filters/.test(await page.textContent("#totals-box")), rows.join());
    await page.keyboard.press("Escape"); await page.waitForSelector("#totals-box", { state: "detached" });
    check("totals: closed, the focus is on Totals again", await page.evaluate(() => document.activeElement.id === "totals-open"));
    // other filters whose answer does not come: no number and no money of the ones before
    const brand = await page.evaluate(() => S.facets.brands[0]);
    mock.failWhen = (b) => b.action === "list";
    await page.selectOption("#f-brand", brand); await page.waitForSelector("#rows .err-panel");
    check("totals: a list that did not load leaves no old number and no way to the old money", /^…/.test(await page.textContent("#totals .tot")) && !/\d/.test(await page.textContent("#totals")) && await page.isDisabled("#totals-open"), await page.textContent("#totals"));
    mock.failWhen = null;
    await page.selectOption("#f-brand", ""); await settled(page);
    // click a card → that state only
    await page.click("#totals .tot[data-state=reserved]");
    await page.waitForFunction(() => S.filters.state === "reserved" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 5);
    const st = await page.$$eval("#rows .c-state .state", (ns) => ns.map((n) => n.textContent.trim()));
    check("totals: clicking a card filters the list by its state", st.length === 5 && st.every((s) => s === "Reserved"), st.join());
    check("totals: the API was asked for that state", (listCalls().pop().filters || {}).states.join() === "reserved");
    check("totals: a chip says so, with the number found", (await page.$$eval("#f-chips .chip", (ns) => ns.map((n) => n.textContent))).join() === "Reserved" && (await page.textContent("#found-n")) === "5 of 60 pieces");
    const act = await page.$eval("#totals .tot[data-state=reserved]", (n) => { const c = getComputedStyle(n);
      return { p: n.getAttribute("aria-pressed"), w: c.borderBottomWidth, c: c.borderBottomColor, b: c.fontWeight, f: document.activeElement === n }; });
    check("totals: the state chosen is bold over a 2 px navy line and keeps the keyboard", act.p === "true" && act.w === "2px" && act.c === "rgb(8, 41, 102)" && act.b === "700" && act.f, JSON.stringify(act));
    check("totals: every card stays (totals ignore the state filter)", (await page.$$("#totals .tot")).length === cards.length);
    check("pager: one page for the filtered set", norm(await page.textContent("#pager .pg-n")) === "Page 1 of 1");
    await page.click("#totals .tot[data-state=reserved]");
    await page.waitForFunction(() => S.filters.state === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("totals: clicking it again clears the filter", !(await page.$("#f-chips .chip")) && (await page.textContent("#found-n")) === "60 pieces" &&
      (await page.$eval("#totals .tot[data-state=reserved]", (n) => n.getAttribute("aria-pressed"))) === "false");
    // the same from More filters
    await tick(page, "state", "sold");
    check("filters: State in More filters filters and presses its count", (await rowCount(page)) === 8 && (await page.$eval("#totals .tot[data-state=sold]", (n) => n.getAttribute("aria-pressed"))) === "true");
    await page.click("#f-more"); await page.waitForSelector("#fl-state");
    const opts = await page.$$eval("#fl-state .fp-row", (ns) => ns.map((n) => n.textContent));
    check("filters: More filters has the seven states, each with its count", opts.join() === ORDER.map((s) => WORDS[s] + (by[s] ? by[s].pieces : 0)).join(), opts.join());
    await page.keyboard.press("Escape");
    check("totals: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("totals: money never breaks inside the number", async () => {
    for (const [w, h] of [[1024, 768], [360, 720]]) for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h });
      mock.pieces.filter((p) => p.state === "in_stock").forEach((p) => { p.price_uzs = 1234567890; });
      await settled(page);
      if (lang === "ru") await chooseLang(page, "ru");
      await page.evaluate(() => loadList()); await settled(page);
      await page.click("#totals-open"); await page.waitForSelector("#totals-box");
      const m = await page.evaluate(() => { const b = document.querySelector("#totals-box"), body = b.closest(".kit-dlg-body"); const lines = (n) => { const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; };
        return { vals: [...b.querySelectorAll("td:last-child")].map((n) => n.textContent + "/" + lines(n)), in: b.querySelector("table").getBoundingClientRect().right <= b.getBoundingClientRect().right + 1 && body.scrollWidth <= body.clientWidth }; });
      check(`totals ${w} ${lang}: every amount on one line, whole numbers in groups, the table inside its sheet`, m.vals.length === 7 && m.vals.every((v) => /^\d{1,3}(\u00a0\d{3})*\/1$/.test(v)) && m.in, JSON.stringify(m));
      check(`totals ${w} ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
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
    check("search: by serial finds one piece", (await col(page, "serial")).join() === "ZZ.00.10007");
    check("search: debounced — one request for the whole word", listCalls().length - before === 1, String(listCalls().length - before));
    check("search: the focus stays in the box", await page.evaluate(() => document.activeElement && document.activeElement.id === "f-q"));
    check("search: totals follow the search", (await page.$$("#totals .tot")).length === 1);
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.filters.q === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    await page.fill("#f-q", "no such thing anywhere");
    await page.waitForFunction(() => !S.listBusy && S.list.count === 0 && !!document.querySelector("#rows .empty"));
    check("search: no match says so", /No pieces match/.test(await page.textContent("#rows")));
    check("search: no match: a Palatino line, one sentence, Clear filters", await page.evaluate(() => { const e = document.querySelector("#rows .empty"), h = getComputedStyle(e.querySelector(".h2")); return /Palatino/.test(h.fontFamily) && h.fontSize === "21px" && /Change the search or take a filter off\./.test(e.textContent) && e.querySelectorAll("button").length === 1; })
      && (await page.textContent("#rows-clear")) === "Clear filters" && (await page.textContent("#found-n")) === "0 of 60 pieces");
    check("search: no match: Clear filters stands there once", await page.evaluate(() => [...document.querySelectorAll("#screen-pieces button")].filter((b) => b.getClientRects().length && /^Clear/.test(b.textContent.trim())).length === 1));
    await page.click("#rows-clear");
    await page.waitForFunction(() => !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("search: Clear filters empties the search and brings the list back", (await page.inputValue("#f-q")) === "" && await page.evaluate(() => document.activeElement.id === "f-more"));
    await page.fill("#f-q", "no such thing anywhere");
    await page.waitForFunction(() => !S.listBusy && S.list.count === 0 && !!document.querySelector("#rows .empty"));
    check("search: no match leaves no counts and no pager", (await page.$$("#totals .tot")).length === 0 && !(await page.isVisible("#pager")) && !(await page.$("#pager button")));
    await page.fill("#f-q", "");
    await page.waitForFunction(() => S.filters.q === "" && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    // brand
    const brands = await page.$$eval("#f-brand option", (ns) => ns.map((n) => n.textContent.trim()));
    check("filters: the brand select lists the facets", brands.join() === "All brands,Zz Atelier,Zz Jeweller,Zz Watchmaker", brands.join());
    await page.selectOption("#f-brand", "Zz Watchmaker");
    await page.waitForFunction(() => S.filters.brand === "Zz Watchmaker" && !S.listBusy);
    const bcol = await col(page, "brand");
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
    await page.click("#f-more"); await page.waitForSelector("#f-min");
    await page.fill("#f-min", "20 000 000");
    await page.fill("#f-max", "40000000");
    await page.waitForFunction(() => S.filters.price_min === 20000000 && S.filters.price_max === 40000000 && !S.listBusy);
    const exp = mock.expectList({ price_min: 20000000, price_max: 40000000 });
    const prices = (await col(page, "price")).map((p) => Number(p.replace(/\D/g, "")));
    check("filters: price from/to filters the rows", prices.length === Math.min(50, exp.count) && prices.every((p) => p >= 20000000 && p <= 40000000),
      prices.length + " vs " + exp.count);
    const last = listCalls().pop().filters || {};
    check("filters: price bounds go to the API as whole numbers", last.price_min === 20000000 && last.price_max === 40000000, JSON.stringify(last));
    await page.fill("#f-min", "abc");
    await page.waitForTimeout(400);
    await page.click("#fl-show");
    check("filters: a price that is not a number is marked with a sentence, keeps the panel open, and nothing is asked", await page.$eval("#f-min", (n) => n.getAttribute("aria-invalid")) === "true" && await page.isVisible("#f-min-err") && await page.evaluate(() => document.activeElement.id === "f-min") &&
      (listCalls().pop().filters || {}).price_min === 20000000);
    await page.fill("#f-min", "");
    await page.fill("#f-max", "");
    await page.waitForFunction(() => S.filters.price_min === null && S.filters.price_max === null && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
    check("filters: clearing the prices clears the filter", await page.$eval("#f-min", (n) => !n.hasAttribute("aria-invalid")) && !(await page.isVisible("#f-min-err")));
    // the tap on Show does not leave the field on an iPad: what was typed a moment ago still counts
    await page.evaluate(() => { const i = document.querySelector("#f-max"); i.value = "30000000"; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("#fl-show").click(); });
    await page.waitForFunction(() => !document.querySelector("#filters-panel") && !S.listBusy);
    check("filters: a price typed just before Show is taken", (listCalls().pop().filters || {}).price_max === 30000000 && (await page.textContent("#f-chips .chip-t")) === "Price to " + nb("30 000 000 so'm"), await page.textContent("#f-chips"));
    await page.click('#f-chips [data-chip="price"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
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
    check("no model: the brand leads, the size is —, the price is not there yet; the serial and the state stay", a[0].startsWith("Zz Watchmaker") && a[1] === "—" && a[2] === withBrand.serial && a[3] === "In stock" && a[5] === "No price yet", a.join("|"));
    check("no model, no brand: a dash leads, the serial stays", b[0].startsWith("—") && b[1] === "—" && b[2] === nothing.serial && !/null|undefined/.test(b.join()), b.join("|"));
    await page.click(`#rows tr[data-id="${withBrand.piece_id}"]`);
    await page.waitForSelector("#pc-title");
    check("no model: the page opens, the title is the brand", norm(await page.textContent("#pc-title")) === "Zz Watchmaker" && (await page.textContent("#pc-facts")).includes(withBrand.serial));
    await back(page);
    await page.click(`#rows tr[data-id="${nothing.piece_id}"]`);
    await page.waitForSelector("#pc-title");
    check("no model, no brand: the page title falls back to the serial", norm(await page.textContent("#pc-title")) === nothing.serial, norm(await page.textContent("#pc-title")));
    const facts = norm(await page.textContent("#pc-facts"));
    check("no model: the empty facts show —, no 'null' or 'undefined' on screen", !/null|undefined/.test(await page.textContent("#piece-page")) && /Reference—/.test(facts) && /PriceNo price yet/.test(facts), facts);
    check("no model: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------- long names, widths
  for (const vp of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    await run("widths " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp);
      await settled(page);
      const ok = await page.evaluate((name) => {
        const n = [...document.querySelectorAll("#rows .item")].find((n) => n.textContent === name);
        return !n ? "missing" : n.getBoundingClientRect().height > (parseFloat(getComputedStyle(n).lineHeight) || 23) * 1.5 ? "wraps" : "one line";
      }, mock.LONG_NAME);
      check(`widths ${vp.width}×${vp.height}: the 60-character model name wraps`, ok === "wraps", ok);
      check(`widths ${vp.width}×${vp.height}: no sideways scroll`, await noHScroll(page));
      const tagsEvery = async (lang) => {
        const bad = [];
        for (const st of ["", "in_stock", "reserved", "booked_out", "in_transit", "damaged", "not_received", "sold"]) {
          if (st) await pressState(page, st);
          await page.waitForFunction((x) => S.filters.state === x && !S.listBusy, st);
          bad.push(...(await wrappedTags(page, "#rows .c-state")));
        }
        check(`widths ${vp.width}×${vp.height} ${lang}: state tags in the list stay on one line`, bad.length === 0, bad.join());
        check(`widths ${vp.width}×${vp.height} ${lang}: still no sideways scroll`, await noHScroll(page));
        await pressState(page, "sold");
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

  // The words of every request, as the page before this look (main at 0b110f2) sent them: written down by driving its seven
  // fields, its headings and its checklists. Here the same choice is made in every place that offers it now.
  await run("requests as before", async () => {
    const list = (page, a) => mock.calls.filter((c) => c.action === a).pop();
    const sent = (a) => JSON.stringify(list(null, a).filters);
    const head = (c, n) => async (p) => { for (let i = 0; i < n; i++) { await p.click(`.th-sort[data-sort="${c}"]`); await settled(p); } };
    const sorted = (v) => (p) => inFilters(p, () => p.selectOption("#fl-sort", v));
    const checklist = (c, ...vs) => async (p) => {
      await p.click(`.th-filter[data-facet="${c}"]`); await p.waitForSelector("#facet-pop [data-act=fp-apply]");
      if (!(await p.$eval("#facet-pop .fp-all input", (n) => n.checked))) await p.click("#facet-pop .fp-all input");
      if (vs.length) await p.click("#facet-pop .fp-all input");
      for (const v of vs) await p.click(`#facet-pop .fp-row[data-value="${v}"] input`);
      await p.click("#facet-pop [data-act=fp-apply]"); await p.waitForSelector("#facet-pop", { state: "detached" });
    };
    const ticks = (c, ...vs) => (p) => tick(p, c, ...vs);
    const price = (a, b) => (p) => inFilters(p, async () => { if (a) await p.fill("#f-min", a); if (b) await p.fill("#f-max", b); await p.waitForTimeout(350); });
    const ALL = ORDER;
    const same = [
      ["nothing chosen", '{"page":1}', async () => {}],
      ["search", '{"page":1,"q":"ZZ.00 atelier"}', (p) => p.fill("#f-q", " ZZ.00 atelier ")],
      ["one state", '{"page":1,"states":["reserved"]}', (p) => pressState(p, "reserved"), ticks("state", "reserved"), checklist("state", "reserved")],
      ["three states", '{"page":1,"states":["in_stock","damaged","sold"]}', ticks("state", "sold", "in_stock", "damaged"), checklist("state", "sold", "in_stock", "damaged")],
      ["all states", '{"page":1}', ticks("state", ...ALL), checklist("state")],
      ["one brand", '{"page":1,"brand":"Zz Jeweller"}', (p) => p.selectOption("#f-brand", "Zz Jeweller"), ticks("brand", "Zz Jeweller"), checklist("brand", "Zz Jeweller")],
      ["two brands", '{"page":1,"brands":["Zz Atelier","Zz Watchmaker"]}', ticks("brand", "Zz Watchmaker", "Zz Atelier"), checklist("brand", "Zz Watchmaker", "Zz Atelier")],
      ["category", '{"page":1,"category":"ring"}', (p) => p.selectOption("#f-cat", "ring"), (p) => inFilters(p, () => p.selectOption("#fl-cat", "ring"))],
      ["price from and to", '{"page":1,"price_min":20000000,"price_max":40000000}', price("20 000 000", "40.000.000")],
      ["price from", '{"page":1,"price_min":20000000}', price("20000000")],
      ["price to", '{"page":1,"price_max":40000000}', price(null, "40000000")],
      ["everything at once", '{"page":1,"q":"ZZ","category":"ring","price_min":1000,"price_max":900000000,"states":["in_stock","reserved"],"brands":["Zz Atelier","Zz Jeweller"],"sort":"price.desc"}',
        async (p) => { await tick(p, "state", "reserved", "in_stock"); await tick(p, "brand", "Zz Jeweller", "Zz Atelier"); await p.fill("#f-q", "ZZ"); await p.waitForTimeout(350); await p.selectOption("#f-cat", "ring"); await price("1000", "900000000")(p); await head("price", 1)(p); }],
    ];
    for (const [c, first, second] of [["serial", "asc", "desc"], ["brand", "asc", "desc"], ["article", "asc", "desc"], ["state", "asc", "desc"], ["since", "desc", "asc"], ["price", "desc", "asc"]]) {
      // Reference has no heading of its own any more: its order is in More filters
      const ways = (dir, n) => (c === "article" ? [] : [head(c, n)]).concat(sorted(c + "." + dir));
      same.push(["sort by " + c, `{"page":1,"sort":"${c}.${first}"}`, ...ways(first, 1)], ["sort by " + c + ", the other way", `{"page":1,"sort":"${c}.${second}"}`, ...ways(second, 2)]);
    }
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await settled(page);
    for (const [name, want, ...ways] of same) {
      const bad = [];
      for (let i = 0; i < ways.length; i++) {
        await page.evaluate(() => { clearFilters(); }); await settled(page);
        await ways[i](page); await page.waitForTimeout(350); await settled(page);
        const l = sent("list");
        const [dl] = await Promise.all([page.waitForEvent("download").catch(() => null), page.click("#export-btn")]);
        if (dl) await dl.path();
        await page.waitForFunction(() => !S.exporting);
        const e = sent("export"), wantE = want.replace(/^\{"page":1,?/, "{");
        if (l !== want) bad.push("way " + (i + 1) + " list " + l);
        if (e !== wantE) bad.push("way " + (i + 1) + " export " + e);
      }
      check(`request: ${name}: the list and the download ask word for word as before (${ways.length} way${ways.length > 1 ? "s" : ""})`, bad.length === 0, bad.join(" | "));
    }
    check("request: nothing but list, facet and export was asked for it", mock.calls.every((c) => ["ping", "facets", "reviews", "designs", "diffs", "list", "facet", "export"].includes(c.action)), [...new Set(mock.calls.map((c) => c.action))].join());
    check("request: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // Training
    const t = await setup(browser, { width: 1280, height: 900 });
    await settled(t.page); await trainOn(t.page); await t.page.waitForFunction(() => (S.facets.stores || []).length > 0 && !S.listBusy);
    for (const [name, want, ...ways] of [
      ["a state", '{"page":1,"states":["in_transfer"]}', ticks("state", "in_transfer")],
      ["two states, in the service's order", '{"page":1,"states":["in_transfer","damaged"]}', ticks("state", "damaged", "in_transfer")],
      ["a brand", '{"page":1,"brand":"Training Jeweller"}', (p) => p.selectOption("#f-brand", "Training Jeweller"), ticks("brand", "Training Jeweller")],
      ["both brands", '{"page":1}', ticks("brand", "Training Jeweller", "Training Watchmaker"), checklist("brand")],
      ["a store", '{"page":1,"store":"TRN-B"}', ticks("store", "TRN-B"), checklist("store", "TRN-B")],
      ["sort by store", '{"page":1,"sort":"store.asc"}', head("store", 1), sorted("store.asc")],
      ["sort by since", '{"page":1,"sort":"since.desc"}', head("since", 1), sorted("since.desc")],
      ["price from", '{"page":1,"price_min":5}', price("5")]]) {
      const bad = [];
      for (const way of ways) { await t.page.evaluate(() => { clearFilters(); }); await settled(t.page); await way(t.page); await t.page.waitForTimeout(350); await settled(t.page); if (sent("train_list") !== want) bad.push(sent("train_list")); }
      check(`request in training: ${name}: word for word as before (${ways.length} way${ways.length > 1 ? "s" : ""})`, bad.length === 0, bad.join(" | "));
    }
    await t.ctx.close();
  });

  await run("more filters", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await page.click("#f-more"); await page.waitForSelector("#fl-show");
    const st = () => page.evaluate(() => { const w = document.querySelector("#filters-panel"), p = w && w.querySelector(".panel"), r = p && p.getBoundingClientRect(); if (!p) return null;
      const small = [...p.querySelectorAll("button, select, input:not([type=checkbox]), .fp-row")].filter((n) => { const b = n.getBoundingClientRect(); return b.width < 43.5 || b.height < 43.5 || b.left < r.left - 1 || b.right > r.right + 1; }).map((n) => n.id || n.textContent);
      return { role: p.getAttribute("role"), name: document.getElementById(p.getAttribute("aria-labelledby")).textContent, w: r.width, right: Math.round(r.right) === innerWidth, small, shut: document.querySelector("#app").inert, side: p.scrollWidth > p.clientWidth || p.querySelector(".fl-body").scrollWidth > p.querySelector(".fl-body").clientWidth,
        foot: p.querySelector(".fl-foot").getBoundingClientRect().bottom <= innerHeight + 1, show: p.querySelector("#fl-show").textContent, on: [...p.querySelectorAll("input:checked")].map((n) => n.value).join() }; });
    let s = await st();
    check("more filters: a dialog of 560 px at the right with its name, the page shut behind it", s.role === "dialog" && s.name === "More filters" && s.w === 560 && s.right && s.shut && s.foot && !s.side, JSON.stringify(s));
    check("more filters: everything in it is 44 px", s.small.length === 0, s.small.join());
    check("more filters: the button says how many it shows", s.show === "Show 60 pieces", s.show);
    await page.click('#fl-state [data-value="in_stock"]'); await page.click('#fl-state [data-value="reserved"]'); await page.click('#fl-brand [data-value="Zz Atelier"]'); await settled(page);
    s = await st();
    const want = mock.expectList({ states: ["in_stock", "reserved"], brand: "Zz Atelier" });
    check("more filters: what is ticked holds at once and the button follows", s.show === "Show " + want.count + " pieces" && s.on === "in_stock,reserved,Zz Atelier" && (await rowCount(page)) === want.count, JSON.stringify(s));
    await page.fill("#f-min", "1 000"); await page.waitForTimeout(350); await settled(page);
    const asked = listCalls().length;
    for (const [w, h] of [[768, 1024], [390, 844], [360, 720], [1024, 768]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(80);
      s = await st();
      check(`more filters: turned to ${w}, still open with its ticks and its price, the whole of a phone's width`, !!s && s.on === "in_stock,reserved,Zz Atelier" && (await page.inputValue("#f-min")) === "1 000" && s.w === (w < 600 ? w : 560) && s.small.length === 0 && s.foot && !s.side, JSON.stringify(s));
    }
    check("more filters: turning asks nothing", listCalls().length === asked);
    for (let i = 0; i < 30; i++) await page.keyboard.press("Tab");
    check("more filters: Tab stays in it", await page.evaluate(() => !!document.activeElement.closest("#filters-panel")));
    await page.keyboard.press("Escape");
    const gone = () => page.evaluate(() => !document.querySelector("#filters-panel") && S.fp === null && !kitLayerOpen() && !document.querySelector("#app").inert && document.activeElement.id === "f-more");
    check("more filters: Escape closes it, the filters stay, the focus is on its button", (await gone()) && (await page.evaluate(() => S.filters.multi.state.join())) === "in_stock,reserved");
    // the chips
    const chips = () => page.$$eval("#f-chips .chip-t", (ns) => ns.map((n) => n.textContent).join("|"));
    check("chips: one a filter", (await chips()) === "In stock, Reserved|Zz Atelier|Price from " + nb("1 000 so'm"), await chips());
    check("chips: each has a button of 44 px that says what it takes off", (await page.$$eval("#f-chips .chip button", (ns) => ns.map((n) => { const r = n.getBoundingClientRect(); return n.getAttribute("aria-label") + (r.width >= 44 && r.height >= 44); }))).join("|") === "Take off: In stock, Reservedtrue|Take off: Zz Ateliertrue|Take off: Price from " + nb("1 000 so'm") + "true");
    await page.focus('#f-chips [data-chip="state"]'); await page.keyboard.press("Enter"); await settled(page);
    check("chips: one taken off, the rest stay and the keyboard is on the next", (await chips()) === "Zz Atelier|Price from " + nb("1 000 so'm") && await page.evaluate(() => document.activeElement.dataset.chip === "brand"), await chips());
    // a tap beside it, then Clear all inside
    await page.click("#f-more"); await page.waitForSelector("#fl-show");
    await page.mouse.click(40, 500);
    check("more filters: a tap beside it closes it", await gone());
    await page.click("#f-more"); await page.waitForSelector("#fl-show");
    await page.click("#fl-clear"); await settled(page);
    s = await st();
    check("more filters: Clear all empties everything and stays open", s.on === "" && s.show === "Show 60 pieces" && (await page.inputValue("#f-min")) === "" && !(await page.$("#f-chips .chip")) && await page.evaluate(() => document.activeElement.id === "fl-clear"), JSON.stringify(s));
    for (const v of ORDER) await page.click(`#fl-state [data-value="${v}"]`);
    await settled(page);
    check("more filters: every state ticked is no filter; the ticks stay", (await st()).on === ORDER.join() && !("states" in listCalls().pop().filters));
    // the list cannot be loaded: the button gives no number
    await page.evaluate(() => { S.listError = "Zz"; drawResults(); });
    check("more filters: no answer, no number", (await st()).show === "Show the pieces");
    await page.evaluate(() => lockDown());
    check("more filters: the lock takes it away", await page.evaluate(() => !document.querySelector("#filters-panel") && S.fp === null));
    check("more filters: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // renderAll must not free the page under an open panel, not even for the length of the redraw: kitHeader shuts it again a
  // moment later, so looking afterwards proves nothing. Looked at here while the redraw's own task still runs, with the page's
  // own panels, and once more with the guard taken out, which must show.
  await run("a redraw under an open panel", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const redraw = (guard) => page.evaluate((guard) => {
      const src = renderAll.toString(), open = src.replace("!kitLayerOpen()", "true");
      if (open === src) throw new Error("the guard is not in renderAll");
      const draw = guard ? renderAll : (0, eval)("(" + open + ")"), at = document.activeElement;
      draw();
      const app = document.querySelector("#app"), during = { inert: app.inert, hidden: app.getAttribute("aria-hidden") };
      const q = document.querySelector("#f-q"); q.focus(); during.taken = document.activeElement === q; at.focus();
      return during;
    }, guard);
    for (const [name, opener, ready] of [["More filters", "#f-more", "#fl-show"], ["a checklist", "#th-f-state", "#facet-pop [data-act=fp-apply]"]]) {
      await page.click(opener); await page.waitForSelector(ready);
      if (name === "More filters") await page.fill("#f-min", "12");
      const kept = await redraw(true);
      check(`guard: ${name} open, a redraw never frees the page, and nothing on it can take the focus`, kept.inert === true && kept.hidden === "true" && !kept.taken && (await page.isVisible(ready)) && (name !== "More filters" || (await page.inputValue("#f-min")) === "12"), JSON.stringify(kept));
      const without = await redraw(false);
      check(`guard: ${name} open, without the guard the same look finds the page free`, without.inert === false && without.taken, JSON.stringify(without));
      await page.keyboard.press("Escape"); await settled(page);
    }
    check("guard: with nothing open a redraw leaves the page free", (await redraw(true)).inert === false);
    check("guard: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Three lines up to 720 px, a table above; Arrived from 901. Nothing is cut off or wider than the window, in both languages, with
  // long names, prices and a piece without its serial, and in Training with the Store.
  await run("rows at every width", async () => {
    const WIDTHS = [360, 390, 599, 600, 660, 720, 721, 768, 900, 901, 1024, 1280, 1850];
    for (const train of [false, true]) for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 800 });
      const [a, b] = mock.pieces.filter((x) => x.state === "in_transit");
      Object.assign(a, { serial: "T-000123", serial_pending: true, price_uzs: 1234567890 });
      Object.assign(b, { article: "ZZLONGREFERENCE-WITHOUT-A-BREAK-00998877665544332211", serial: "ZZ.2026.SERIAL.0099887766" });
      await settled(page);
      if (train) await trainOn(page);
      if (lang === "ru") await chooseLang(page, "ru");
      await page.evaluate(() => loadList()); await settled(page);
      if (!train) { await pressState(page, "in_transit"); await settled(page); }
      const bad = [];
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 800 });
        const m = await page.evaluate(() => {
          const seen = (n) => n && n.getClientRects().length > 0, W = document.documentElement.clientWidth, out = [];
          for (const n of document.querySelectorAll("#main *")) { const r = n.getBoundingClientRect(); if (r.width && (r.right > W + 0.5 || r.left < -0.5)) out.push((n.className || n.tagName) + " " + Math.round(r.right)); }
          for (const n of document.querySelectorAll("#main *")) if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth && !/^(INPUT|SELECT|TR|TBODY|THEAD|SPAN)$/.test(n.tagName) && !n.closest(".sr-only")) out.push("spill " + (n.className || n.tagName));
          const rows = [...document.querySelectorAll("#rows tr.prow")], r = rows[0], mid = (n) => { const b = n.getBoundingClientRect(); return b.top + b.height / 2; }, R = (n) => n.getBoundingClientRect();
          const name = r.querySelector(".item"), meta = [...r.querySelectorAll(".meta")].find(seen), state = r.querySelector(".c-state .state"), price = r.querySelector(".c-price"), row = R(r);
          return { page: document.documentElement.scrollWidth <= W, out: [...new Set(out)].slice(0, 4), head: seen(document.querySelector("#list-head")), since: seen(r.querySelector(".c-since")), unit: seen(price.querySelector(".unit")),
            meta: meta.innerText, lines: R(name).bottom <= R(meta).top + 1 && R(meta).bottom <= R(state).top + 8 && Math.abs(mid(state) - mid(price)) < 3 && R(state).right < R(price).left && Math.round(row.right - R(price).right) <= 12,
            store: seen(r.querySelector(".c-store")), broken: rows.filter((x) => { const n = x.querySelector(".c-price"), g = document.createRange(); g.selectNodeContents(n); return new Set([...g.getClientRects()].map((q) => Math.round(q.bottom))).size > 1; }).length,
            small: [...document.querySelectorAll("#main button, #main select, #main input")].filter((n) => { const b = n.getBoundingClientRect(); return b.width && (b.width < 43.5 || b.height < 43.5); }).map((n) => n.id || n.className),
            text: r.innerText };
        });
        const narrow = w <= 720, why = [];
        if (!m.page || m.out.length) why.push("cut off: " + m.out.join("; "));
        if (m.head === narrow || m.unit !== narrow) why.push(narrow ? "still a table" : "no table");
        if (narrow && !m.lines) why.push("not three lines");
        if (m.since !== (w > 900)) why.push("the date column");
        if (m.broken) why.push(m.broken + " prices break");
        if (m.small.length) why.push("small: " + m.small.join());
        if (train && (narrow ? !/Training store [AB]/.test(m.meta) : !m.store)) why.push("no store");
        if (!train && !(await page.innerText("#rows")).includes("T-000123")) why.push("no temporary number");
        if (why.length) bad.push(w + ": " + why.join(", "));
      }
      check(`rows ${train ? "in training " : ""}${lang}: three lines to 720 px, a table above, nothing cut off at ${WIDTHS.join(", ")}`, bad.length === 0, bad.join(" || "));
      check(`rows ${train ? "in training " : ""}${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("a narrow row", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    const p = mock.pieces.find((x) => x.state === "in_transit" && x.size) || mock.pieces.find((x) => x.state === "in_transit");
    Object.assign(p, { serial: "T-000123", serial_pending: true, size: "52", price_uzs: 48600000 });
    const q = mock.pieces.find((x) => x.state === "in_stock"); q.price_uzs = null;
    await settled(page);
    await page.fill("#f-q", "T-000123"); await page.waitForFunction(() => !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 1);
    const words = () => page.$eval("#rows tr.prow", (n) => n.innerText.split(/\n+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("|"));
    check("narrow row: name / brand, reference, temporary number, size / state, price with its unit", (await words()) === [p.model_name, `${p.brand} · ${p.article} · No serial yet, T-000123 · 52`, "In transit", "48 600 000 so'm"].join("|"), await words());
    check("narrow row: said as a temporary number, not as a serial", (await page.getAttribute("#rows tr.prow", "aria-label")) === [p.model_name, p.brand, p.article, "No serial yet", "temporary number T-000123", "Size 52", "In transit", nb("48 600 000 so'm")].join(", "), await page.getAttribute("#rows tr.prow", "aria-label"));
    await page.fill("#f-q", q.serial); await page.waitForFunction((s) => !S.listBusy && S.list.rows.length === 1 && S.list.rows[0].serial === s, q.serial);
    check("narrow row: No price yet stands in the price's place", (await words()).endsWith("In stock|No price yet"), await words());
    // Category and Brand are not in the row on a phone, but in More filters
    await page.fill("#f-q", ""); await page.waitForFunction(() => !S.listBusy && S.list.rows.length === 50);
    check("narrow: only the search and the filters button stand in the row", !(await page.isVisible("#f-brand")) && !(await page.isVisible("#f-cat")) && (await page.getAttribute("#f-more", "aria-label")) === "More filters" && await page.$eval("#f-more", (n) => n.getBoundingClientRect().width === 44));
    await inFilters(page, async () => { await page.selectOption("#fl-cat", "ring"); await settled(page); await page.selectOption("#fl-sort", "price.desc"); });
    check("narrow: category and sort from More filters", JSON.stringify(listCalls().pop().filters) === '{"page":1,"category":"ring","sort":"price.desc"}' && (await page.$$eval("#f-chips .chip-t", (ns) => ns.map((n) => n.textContent).join("|"))) === "Ring|Price: highest first");
    // opened with the keyboard; Back comes back to the row
    const id = await page.$eval("#rows tr.prow:nth-child(3)", (n) => n.dataset.piece);
    await page.focus("#rows tr.prow:nth-child(3)"); await page.keyboard.press("Enter"); await page.waitForSelector("#pc-title");
    await back(page); await settled(page);
    check("narrow: opened by the keyboard, Back comes back to the row with the focus and the filters", await page.evaluate((id) => document.activeElement.dataset.piece === id, id) && !!(await page.$('#f-chips [data-chip="category"]')));
    check("narrow row: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ fix round of 6.3
  await run("a piece in transit has not arrived", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const on = mock.pieces.filter((p) => p.state === "in_transit");
    on.forEach((p, i) => { p.arrived = i ? null : "2026-05-04"; p.arrived_year = 2025; });
    await settled(page);
    await page.click("#totals .tot[data-state=in_transit]"); await settled(page);
    const rows = await page.$$eval("#rows tr.prow", (rs) => rs.map((r) => { const c = r.querySelector(".c-since"); return [c.textContent, c.title, r.getAttribute("aria-label")]; }));
    check("in transit: Arrived is a dash in the list, without an estimate, nor in the row's spoken name", rows.length === on.length && rows.every((r) => r[0] === "—" && !r[1] && !/2025|2026|≈|estimated/.test(r[2])), JSON.stringify(rows));
    for (const p of on.slice(0, 2)) {
      await openId(page, p.piece_id);
      const f = await page.$$eval("#pc-facts .pc-fact", (ns) => ns.filter((n) => n.querySelector("dt").textContent === "Arrived").map((n) => n.querySelector("dd").textContent.trim()));
      check("in transit: and on Overview" + (p.arrived ? " (a date on file)" : " (a year on file)"), f.join() === "—", f.join());
    }
    check("in transit: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("what is open closes with its screen", async () => {
    // the lock and the Training switch over the totals
    const LOCK = () => lockDown();
    for (const [name, act] of [["the lock", LOCK], ["the Training switch", () => { setTraining(true); }]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      await settled(page);
      await page.click("#totals-open"); await page.waitForSelector("#totals-box");
      const had = await page.evaluate(() => /\d{3}\u00a0\d{3}/.test(document.body.innerText));
      await page.evaluate(act);
      const box = await page.evaluate(() => !!document.querySelector("#totals-box, .kit-dlg"));
      const money = await page.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll("script, style").forEach((n) => n.remove()); return (c.textContent.match(/\d{1,3}\s\d{3}\s\d{3}/) || [null])[0]; });
      check(`totals open: ${name} closes it` + (act === LOCK ? ", and no amount is left in the page" : ""), had && !box && (act !== LOCK || money === null), JSON.stringify([had, box, money]));
      check(`totals open: ${name}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // the browser's Back and Forward
    for (const [w, h] of [[1024, 768], [390, 844]]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { hash: "#/review" });
      await page.waitForSelector("#rv-rows"); await page.click("#tab-pieces"); await settled(page);
      for (const [name, opener, ready] of [["More filters", "#f-more", "#fl-show"], ["Totals", "#totals-open", "#totals-box"]].concat(w > 720 ? [["a checklist", "#th-f-state", "#facet-pop [data-act=fp-apply]"]] : [])) {
        await page.click(opener); await page.waitForSelector(ready);
        await page.goBack(); await page.waitForSelector("#rv-rows");
        const st = await page.evaluate(() => [location.hash, !document.querySelector("#filters-panel, #totals-box, #facet-pop, .kit-dlg"), kitLayerOpen(), document.querySelector("#app").inert, S.fp, S.facet]);
        check(`${w}: ${name} open, the browser's Back: the screen before, nothing over it, the page free`, JSON.stringify(st) === JSON.stringify(["#/review", true, false, false, null, null]), JSON.stringify(st));
        await page.goForward(); await settled(page);
      }
      // a question of the screen that is left goes as Cancel
      await page.goBack(); await page.waitForSelector("#rv-rows"); await page.click('#rv-rows button[data-answer="damaged"]'); await page.click("#rv-confirm"); await page.waitForSelector(".kit-confirm");
      await page.goForward(); await settled(page);
      check(`${w}: a question open, the browser's Forward: it goes as Cancel`, await page.evaluate(() => !document.querySelector(".kit-confirm") && !document.querySelector("#app").inert) && !mock.calls.some((c) => c.action === "resolve"));
      check(`${w}: open panels and Back: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("the number found while an answer is on its way", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const said = () => page.evaluate(() => [(document.querySelector("#fl-show") || {}).textContent, document.querySelector("#found-n").textContent, document.querySelector("#pager .pg-count").textContent].join("|"));
    await page.click("#f-more"); await page.waitForSelector("#fl-show");
    mock.delay.list = 700;
    await page.click('#fl-state [data-value="sold"]'); await page.waitForTimeout(100);
    check("waiting: neither the button nor the counts show the old number", (await said()) === "Show the pieces|…|…", await said());
    await settled(page);
    check("waiting: the answer is in", (await said()) === "Show 8 pieces|8 of 60 pieces|8 pieces", await said());
    await page.click("#fl-show"); await page.click("#f-clear"); await page.waitForTimeout(100);
    check("waiting: so when the filters are cleared", (await page.textContent("#found-n")) === "…");
    await settled(page);
    await page.click("#pg-next"); await page.waitForTimeout(100);
    check("waiting: another page of the same list keeps its number", (await page.textContent("#found-n")) === "60 pieces" && (await page.textContent("#pager .pg-count")) === "60 pieces");
    await settled(page);
    delete mock.delay.list;
    // "4 of 60": the 60 only from an answer without a filter that is newer than the last change
    await page.selectOption("#f-brand", "Zz Atelier"); await settled(page);
    const n = mock.expectList({ brand: "Zz Atelier" }).count;
    check("of all: a filter after the whole list says both", (await page.textContent("#found-n")) === n + " of 60 pieces");
    const p = pieceOf("in_stock", (x) => x.brand === "Zz Atelier");
    await openId(page, p.piece_id);
    await back(page); await settled(page);
    check("of all: reading a piece changes nothing", (await page.textContent("#found-n")) === n + " of 60 pieces");
    await openId(page, p.piece_id);
    await page.click('#pc-actions [data-act="damaged"]'); await page.fill("#pf-note", "Zz"); await page.click("#pf-submit"); await yes(page);
    await page.waitForFunction(() => S.pc.d.piece.state === "damaged");
    await back(page); await settled(page);
    check("of all: after a change only the number found", (await page.textContent("#found-n")) === n + " pieces", await page.textContent("#found-n"));
    await page.click("#f-clear"); await settled(page); await page.selectOption("#f-brand", "Zz Atelier"); await settled(page);
    check("of all: the whole list seen again, both", (await page.textContent("#found-n")) === n + " of 60 pieces");
    // the unfiltered answer was asked for before the change and comes after it
    await page.click("#f-clear"); await settled(page);
    await page.evaluate(() => { const real = window.fetch; window.fetch = async (u, o) => { const r = await real(u, o); if (/"action":"list"/.test(o.body)) await new Promise((f) => setTimeout(f, 500)); return r; }; loadList(); });
    await page.evaluate((id) => api("set_state", { piece_id: id, state: "in_stock", note: "Zz" }).catch(() => {}), p.piece_id);
    await settled(page); await page.selectOption("#f-brand", "Zz Atelier"); await settled(page);
    check("of all: an answer older than the change does not count", (await page.textContent("#found-n")) === n + " pieces", await page.textContent("#found-n"));
    check("waiting: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("filters: the prices stand in thousands while they are typed", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await page.click("#f-more"); await page.waitForSelector("#f-min");
    const box = (id) => page.inputValue(id), labels = () => page.$$eval("#filters-panel .fl-pair .lbl", (ns) => ns.map((n) => n.textContent).join());
    check("filter prices: each names its unit", (await labels()) === "Price from, so'm,Price to, so'm", await labels());
    await page.click("#f-min"); await page.keyboard.type("20000000");
    check("filter prices: typed figures stand in thousands", (await box("#f-min")) === "20 000 000" && await page.$eval("#f-min", (n) => n.selectionStart === 10), await box("#f-min"));
    await page.$eval("#f-min", (n) => n.setSelectionRange(1, 1)); await page.keyboard.type("5");
    check("filter prices: in the middle the caret stays behind its digit", (await box("#f-min")) === "250 000 000" && await page.$eval("#f-min", (n) => n.selectionStart === 2), await box("#f-min"));
    await page.waitForTimeout(350); await settled(page);
    check("filter prices: asked as a whole number", listCalls().pop().filters.price_min === 250000000, JSON.stringify(listCalls().pop().filters));
    // the number that holds, against readAmount of the very text that was pasted
    const odd = [];
    for (const [t, want] of [["31500000", 31500000], ["31 500 000", 31500000], ["31\u00a0500\u00a0000", 31500000], ["31,500,000", 31500000], ["31.500.000", 31500000], ["31500000.00", 31500000], ["1500,5", 1500], ["0", 0], ["", null],
      ["007", 7], ["123456789012345", 123456789012345], ["1234567890123456", "bad"], ["-5", "bad"], ["abc", "bad"]]) {
      await page.$eval("#f-max", (n, t) => { n.focus(); n.select(); document.execCommand("insertText", false, t); n.dispatchEvent(new Event("change")); }, t);
      const got = await page.evaluate(() => (document.querySelector("#f-max").getAttribute("aria-invalid") ? "bad" : S.filters.price_max));
      if (got !== want) odd.push(JSON.stringify(t) + ": " + got);
    }
    check("filter prices: pasted with spaces, commas or dots, empty, 0, very long: the same number as before", odd.length === 0, odd.join(" | "));
    await page.fill("#f-max", "900000000"); await page.waitForTimeout(350); await settled(page);
    await page.click("#fl-show"); await page.waitForSelector("#filters-panel", { state: "detached" }); await page.click("#f-more"); await page.waitForSelector("#f-min");
    check("filter prices: opened again they stand as they were", (await box("#f-min")) === "250 000 000" && (await box("#f-max")) === "900 000 000", (await box("#f-min")) + " " + (await box("#f-max")));
    await page.evaluate(() => setLang("ru"));
    await page.evaluate(() => drawFilterPanel());
    check("filter prices RU: the unit in Russian", (await labels()) === "Цена от, сум,Цена до, сум", await labels());
    check("filter prices: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("list: Try again shows that it asks", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const now = () => page.evaluate(() => { const n = document.querySelector("#rows"); return { panel: !!n.querySelector(".err-panel"), rows: n.querySelectorAll(".prow").length, loading: /Loading…/.test(n.textContent), on: !!document.activeElement.closest(".err-panel") }; });
    // a list that was read before, then one that is lost: a filter, the very same list, and the first list of all
    for (const how of ["another list", "the same list", "the first list"]) {
      mock.failWhen = (r) => r.action === "list"; mock.delay.list = 0;
      if (how === "another list") await page.selectOption("#f-brand", "Zz Jeweller"); else if (how === "the same list") await page.evaluate(() => { loadList(); }); else await page.reload();
      await page.waitForSelector("#rows .err-panel .btn"); await page.waitForTimeout(300);
      mock.delay.list = 700;
      await page.focus("#rows .err-panel .btn"); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
      const a = await now(); await page.waitForSelector("#rows .err-panel"); const b = await now();
      check("try again, " + how + ": while it asks it says Loading, without the panel or old rows", !a.panel && a.loading && !a.rows, JSON.stringify(a));
      check("try again, " + how + ": lost again, the panel is back and the keyboard on its button", b.panel && !b.loading && b.on, JSON.stringify(b));
      mock.failWhen = null; mock.delay.list = 0;
      await page.click("#rows .err-panel .btn"); await page.waitForSelector("#rows .prow");
      check("try again, " + how + ": then the rows", !(await now()).panel && !(await now()).loading);
    }
    // a filter typed after the failure says it too, and the keyboard stays in the search
    mock.failWhen = (r) => r.action === "list";
    await page.fill("#f-q", "ZZ.00.1"); await page.waitForSelector("#rows .err-panel");
    await page.fill("#f-q", "ZZ.00.10"); await page.waitForTimeout(700);
    check("try again: a search that fails twice keeps the keyboard in the box", (await now()).panel && await page.evaluate(() => document.activeElement.id === "f-q"));
    check("try again: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The filter panels of all tools end alike: Clear filters first, and the button that shows the list last, at the right,
  // or at the bottom where the two do not fit beside each other (GPT, VIS-26 F1).
  await run("more filters: the two buttons at its foot", async () => {
    for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      await settled(page); await page.evaluate((l) => setLang(l), lang); await settled(page);
      await page.click("#f-more"); await page.waitForSelector("#fl-show");
      for (const [w, h] of [[1024, 768], [390, 844], [360, 720]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(80);
        const s = await page.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(), c = r("fl-clear"), s = r("fl-show"), f = document.querySelector("#filters-panel .fl-foot").getBoundingClientRect();
          return { first: [...document.querySelectorAll("#filters-panel .fl-foot button")].map((b) => b.id).join(), beside: s.top === c.top && s.left >= c.right, below: s.top >= c.bottom, right: Math.abs(f.right - s.right) < 25, whole: s.width > f.width - 49 }; });
        check(`more filters: at ${w}, ${lang}, Clear filters is first and Show is last, at the right or at the bottom`, s.first === "fl-clear,fl-show" && s.right && (s.beside || (s.below && s.whole)), JSON.stringify(s));
      }
      check(`more filters: its foot, ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("Clear all with the keyboard in a price", async () => {
    for (const wait of [450, 0]) for (const touch of [false, true]) {
      const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch });
      await settled(page);
      await page.click("#f-more"); await page.focus("#f-min"); await page.keyboard.type("20000000"); await page.waitForTimeout(wait);
      await page.evaluate(() => document.querySelector("#fl-clear").click());      // a tap on an iPad does not take the focus from the field
      await page.waitForTimeout(500); await settled(page);
      const st = await page.evaluate(() => [S.filters.price_min, document.querySelector("#f-min").value, document.querySelector("#fl-show").textContent]);
      check(`clear all${touch ? " (touch)" : ""}, ${wait} ms after the last key: the price does not come back`, JSON.stringify(st) === JSON.stringify([null, "", "Show 60 pieces"]) && !(listCalls().pop().filters || {}).price_min, JSON.stringify(st));
      await page.fill("#f-min", "20 000 000"); await page.waitForTimeout(350); await settled(page);
      check(`clear all${touch ? " (touch)" : ""}: a price typed after it holds`, (await page.evaluate(() => S.filters.price_min)) === 20000000);
      check("clear all: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("words that do not break, a list that shows it scrolls", async () => {
    const lines = (page, sel) => page.$$eval(sel, (ns) => ns.map((n) => { const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) for (const m of w.currentNode.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(w.currentNode, m.index); r.setEnd(w.currentNode, m.index + m[0].length); if (new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size > 1) out.push(m[0]); } return out.join(); }).filter(Boolean).join());
    for (const price of [68000000, 1234567890]) {
      const { ctx, page } = await setup(browser, { width: 360, height: 740 });
      mock.pieces.filter((p) => p.state === "in_stock").forEach((p) => { p.price_uzs = price; });
      await page.evaluate(() => setLang("ru")); await settled(page); await page.evaluate(() => loadList()); await settled(page);
      await page.click("#totals-open"); await page.waitForSelector("#totals-box");
      const cut = await lines(page, "#totals-box :is(thead th, td, .state)"), fit = await page.evaluate(() => { const b = document.querySelector("#totals-box").closest(".kit-dlg-body"), t = b.querySelector("table").getBoundingClientRect(), o = b.querySelector("#totals-box").getBoundingClientRect(); return b.scrollWidth <= b.clientWidth && t.right <= o.right + 1; });
      check(`totals RU 360, ${price}: no heading, state or number breaks inside a word, the table inside its sheet`, !cut && fit, cut + " " + fit);
      await shot(page, "totals-360-ru-" + price);
      await ctx.close();
    }
    for (const lang of ["en", "ru"]) {
      const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
      await page.evaluate((l) => setLang(l), lang); await settled(page);
      await page.click("#th-f-state"); await page.waitForSelector("#facet-pop [data-act=fp-apply]");
      const st = await page.evaluate(() => { const l = document.querySelector("#facet-pop .fp-list"), r = l.getBoundingClientRect(); return { n: l.children.length, seen: [...l.children].filter((x) => x.getBoundingClientRect().bottom <= r.bottom + 0.5).length, scrolls: l.scrollHeight > l.clientHeight }; });
      check(`checklist ${lang}: the seven states are all seen`, st.n === 7 && st.seen === 7 && !st.scrolls, JSON.stringify(st));
      await page.keyboard.press("Escape");
      // more values than fit: a row is cut in half, so that it is plain that there is more
      mock.pieces.forEach((p, i) => { p.brand = "Zz Brand " + String(i % 12).padStart(2, "0"); });
      await page.click("#th-f-brand"); await page.waitForSelector("#facet-pop [data-act=fp-apply]");
      const cut = await page.evaluate(() => { const l = document.querySelector("#facet-pop .fp-list"), r = l.getBoundingClientRect(); return [...l.children].some((x) => { const b = x.getBoundingClientRect(); return b.top < r.bottom - 10 && b.bottom > r.bottom + 10; }); });
      check(`checklist ${lang}: a longer list shows a row cut at its end`, cut);
      await ctx.close();
    }
  });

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
    check("export: the button sits over the table at the right, reading Download .xlsx", await page.evaluate(() => {
      const b = document.querySelector("#export-btn"), f = document.querySelector("table.pieces");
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
    await pressState(page, "reserved");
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
    await page.click("#f-clear"); await settled(page);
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
    await pressState(page, "sold");
    await settled(page);
    await page.waitForFunction(() => S.list.rows.every((x) => x.state === "sold"));
    const r = await download(page);
    const rows = sheetRows(r.parts["xl/worksheets/sheet1.xml"]);
    check("export RU: headers in Russian", "ABCDEFGHIJK".split("").map((c) => rows[0][c] && rows[0][c].text).join("|") === EXPORT_RU.join("|"), JSON.stringify(rows[0]));
    check("export RU: sheet «Склад», state in Russian", /<sheet name="Склад" /.test(r.parts["xl/workbook.xml"]) && rows[1].I.text === "Продано");
    check("export RU: no cost header", !/себестоим|cost|margin/i.test(Object.values(rows[0]).map((c) => c.text).join(" ")));
    check("export RU: toast Сохранено", (await page.textContent("#toast")).trim() === `Сохранено: ${r.name}`);
    await page.click("#f-clear"); await settled(page);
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
    check("training: no band and no store filter in real stock", await page.evaluate(() => !document.querySelector("#train-band") && !document.querySelector("#rows .c-store")));
    await page.click("#f-more"); await page.waitForSelector("#fl-state");
    check("training: real stock never offers the state In transfer, nor a store", !(await page.$('#fl-state [data-value="in_transfer"]')) && !(await page.$("#fl-store")));
    await page.keyboard.press("Escape");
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
    check("training: every row shows its store", (await page.$$eval("#rows .c-store", (ns) => ns.map((n) => n.textContent.trim()))).filter((t) => /^Training store [AB]$/.test(t)).length === 12);
    check("training: brands are the training brands", (await page.$$eval("#f-brand option", (ns) => ns.map((n) => n.value))).join("|") === "|Training Jeweller|Training Watchmaker");
    await page.click("#f-more"); await page.waitForSelector("#fl-store");
    const states = await page.$$eval("#fl-state .fp-row", (ns) => ns.map((n) => n.dataset.value));
    await page.keyboard.press("Escape");
    check("training: states are the five training states", states.join("|") === "in_stock|reserved|booked_out|damaged|in_transfer", states.join("|"));
    check("training: only the Pieces tab, no export", await page.evaluate(() => !!document.querySelector("#tab-pieces") && !document.querySelector("#tab-review") && !document.querySelector("#tab-import") && !document.querySelector("#export-btn")));
    check("training: Reset button for a manager", !!(await page.$("#train-reset")));
    check("training: one count, 12 in stock", norm(await page.textContent("#totals")).includes("12 in stock") && (await page.$$("#totals .tot")).length === 1);
    await tick(page, "store", "TRN-B");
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
    check("training: off → tabs and export are back, store filter gone", await page.evaluate(() => !!document.querySelector("#tab-review") && !!document.querySelector("#tab-import") && !!document.querySelector("#export-btn") && !document.querySelector("#rows .c-store")));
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
    check("sort: every column but Size can be sorted, Piece by its brand", sorts.join() === "brand,serial,state,since,price", sorts.join());
    check("sort: nothing sorted at first, and nothing sent", !(await page.$("table.pieces thead th[aria-sort]")) && !("sort" in lastList().filters) && !(await page.$("#f-clear")));
    const headTop = await page.$eval("#list-head", (n) => Math.round(n.getBoundingClientRect().top + scrollY));
    await page.click("#pg-next");
    await settled(page);
    await page.click('.th-sort[data-sort="serial"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="ascending"] .th-sort[data-sort="serial"]'));
    check("sort: a click sorts ascending, on the server, from page 1", lastList().filters.sort === "serial.asc" && lastList().filters.page === 1 && (await col(page, "serial"))[0] === "ZZ.00.10001", JSON.stringify(lastList().filters));
    check("sort: the arrow shows the direction", (await page.$eval('.th-sort[data-sort="serial"] .arr', (n) => n.textContent)) === "↑");
    await page.click('.th-sort[data-sort="serial"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="descending"]'));
    check("sort: a second click reverses", lastList().filters.sort === "serial.desc" && (await col(page, "serial"))[0] === "ZZ.00.10060");
    check("sort: the keyboard stays on the header after the redraw", await page.evaluate(() => document.activeElement && document.activeElement.dataset.sort === "serial"));
    await page.click('.th-sort[data-sort="price"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort] .th-sort[data-sort="price"]'));
    check("sort: Price and Since start with the largest", lastList().filters.sort === "price.desc" && (await col(page, "serial"))[0] === "ZZ.00.10002" && (await page.$$("th[aria-sort]")).length === 1);
    check("sort: a chip says it, and Clear filters appears; the headings did not move", (await page.textContent("#f-chips .chip-t")) === "Price: highest first" && (await page.textContent("#f-clear")) === "Clear filters" && (await page.$eval("#list-head", (n) => Math.round(n.getBoundingClientRect().top + scrollY))) === headTop);
    check("sort: the arrows are navy-deep, sorted or not", (await page.$$eval("#list-head .arr, #list-head .th-filter", (ns) => ns.map((n) => { const c = getComputedStyle(n); return c.color + c.opacity; }))).every((c) => c === "rgb(0, 26, 74)1"));
    // the download follows the sort
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export-btn")]);
    await dl.path();
    check("sort: the download asks for the same order", mock.calls.filter((c) => c.action === "export").pop().filters.sort === "price.desc");
    await page.click("#f-clear");
    await page.waitForFunction(() => !S.listBusy && !document.querySelector("th[aria-sort]") && !document.querySelector("#f-clear"));
    check("sort: Clear all goes back to the usual order", !("sort" in lastList().filters) && (await col(page, "serial"))[0] === "ZZ.00.10001");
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
    check("checklist: ▾ on Piece (its brands) and State only", (await page.$$eval("table.pieces thead .th-filter", (ns) => ns.map((n) => n.dataset.facet))).join() === "brand,state");
    await pressState(page, "in_stock");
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
    check("checklist: only those brands are listed", [...new Set(await col(page, "brand"))].join() === "Zz Atelier,Zz Watchmaker" && (await rowCount(page)) === 20);
    check("checklist: the Brand select says Several (2)", (await page.$eval("#f-brand", (n) => n.value + ":" + n.selectedOptions[0].textContent.trim())) === "__multi:Several (2)");
    check("checklist: the totals follow the brands", norm(await page.textContent('#totals .tot[data-state="in_stock"]'))=== "20 in stock");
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
    await page.waitForFunction(() => !document.querySelector("#facet-pop") && !S.listBusy && S.filters.multi.state.length === 2);
    check("checklist: two states → one chip with both, sent as states", (await page.textContent("#f-chips .chip-t")) === "In stock, Reserved" && lastList().filters.states.join() === "in_stock,reserved" && (await rowCount(page)) === 23, JSON.stringify(lastList().filters));
    check("checklist: no count is pressed while several states are chosen", (await page.$$('#totals .tot[aria-pressed="true"]')).length === 0);
    // a count is one state: it replaces the several
    await page.click('#totals .tot[data-state="reserved"]');
    await page.waitForFunction(() => !S.listBusy && S.filters.state === "reserved");
    check("checklist: a count replaces the several states with its one", lastList().filters.states.join() === "reserved" && await page.evaluate(() => !S.filters.multi.state.length));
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
    await page.waitForFunction(() => !S.listBusy && document.querySelector("#f-brand").value === "" && S.filters.state === "" && !document.querySelector(".th-filter.on"));
    check("checklist: Clear all takes everything off", (await rowCount(page)) === 50 && Object.keys(lastList().filters).join() === "page");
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
    check("training tools: one store left is the one store of the filter, its name on a chip", (await page.textContent("#f-chips .chip-t")) === "Training store B" && mock.calls.filter((c) => c.action === "train_list").pop().filters.store === "TRN-B");
    await page.click('.th-sort[data-sort="price"]');
    await page.waitForFunction(() => !S.listBusy && document.querySelector('th[aria-sort="descending"]'));
    check("training tools: sorted through train_list", mock.calls.filter((c) => c.action === "train_list").pop().filters.sort === "price.desc" && (await col(page, "serial"))[0] === "TRN-0011");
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
