// Pieces held: damaged, reserved, marketing.
//   node qa/test.js held
const { ok, open, unlock, count, settle, openFilters, lastF, setLangUI, PAGE, API, setHeld } = require("../page");

module.exports = async (browser) => {
  // ----------------------------------------------- held pieces (22 Dec 2026)
  // Damaged, reserved, marketing: their own words for staff; "On request" in client view, where the reason is neither
  // asked for, nor kept, nor written anywhere.
  {
    setHeld("new");
    const WHY = /damaged|reserved|booked|marketing|повреждено|резерв|маркетинг/i;
    const HD = ["HD0001", "HD0002", "HD0003", "HD0004", "HD0005", "HD0006"];
    const reads = (log) => log.filter((b) => ["list", "model", "facets"].includes(b.action));
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const hc = (id) => ".card[href='#/model/" + id + "']";
    const word = (id) => page.$$eval(".cards .card", (ns, id) => (ns.find((n) => n.of === id).querySelector(".stock") || { textContent: "" }).textContent, id);   // a card simply in stock carries no word
    const words = async () => { const o = []; for (const id of HD) o.push(await word(id)); return o.join(); };
    const memory = () => page.evaluate(() => JSON.stringify([S.list, S.recent, S.arrivals, S.model, S.cartData, S.sheetF]));
    const dom = () => page.evaluate(() => document.querySelector("#app").outerHTML + document.querySelector("#layer").innerHTML);

    // the cards
    await page.goto(PAGE + "#/list?avail=all&q=Held"); await page.waitForSelector(hc("HD0001"));
    ok(await words() === "Damaged,Reserved,Marketing,Damaged,,To order", "held: each card says its own word, after In stock, In transit and To order", await words());
    ok(await count(page, ".cards .card.out") === 0, "held: a held design is not dimmed as a sold one");
    ok(JSON.stringify(await page.$$eval(hc("HD0004") + " .dot", (n) => n.map((x) => x.classList.contains("out")))) === "[true,false]", "held: of its colours only the one with nothing is dimmed");
    const hyd = log.filter((b) => b.action === "list" && !b.filter_version).at(-1);
    ok(hyd.held_reasons === true && log.filter((b) => b.action === "list" && b.filter_version === 2).every((b) => !("held_reasons" in b)), "held: staff's page asks why for the cards; the filtered list needs no reason", hyd);
    await setLangUI(page, "ru");
    ok(await words() === "Повреждено,В резерве,Маркетинг,Повреждено,,Под заказ", "held: the words in Russian", await words());
    await setLangUI(page, "en");

    // the filter
    await openFilters(page);
    const stockChips = () => page.$$eval(".sheet .grp:has(.lbl) .chip", (ns) => ns.map((n) => n.textContent)).then((x) => x.join("|"));
    const chip = ".sheet .chip:has-text('Held (damaged, reserved, marketing)')";
    ok((await page.textContent(chip + " .cnt")) === "4", "held: the filter offers Held with its count", await stockChips());
    ok(log.filter((b) => b.action === "facets").at(-1).held_reasons === true, "held: the sheet asks for the choice");
    await page.click(chip); await page.waitForTimeout(450); await page.click(".sheet footer .btn.primary"); await page.waitForSelector(hc("HD0001"));
    ok(lastF(log).availability === "held" && page.url().includes("avail=held") && await count(page, ".cards .card") === 4, "held: the choice lists the held designs", [lastF(log), page.url()]);
    ok(await count(page, ".pills .chip:has-text('Held (damaged, reserved, marketing)')") === 1, "held: the choice shows as a pill");
    await page.goto(PAGE + "#/list?avail=held"); await settle(page);
    ok((await page.textContent("h1.page")) === "Held", "held: the list's title", await page.textContent("h1.page"));
    await setLangUI(page, "ru");
    ok((await page.textContent("h1.page")) === "Не в продаже" && (await page.textContent(".pills .chip")).startsWith("Не в продаже (повреждено, в резерве, маркетинг)"), "held: title and pill in Russian", await page.textContent(".pills"));
    await setLangUI(page, "en");
    await page.goto(PAGE + "#/list?avail=out&q=Held"); await page.waitForSelector(".empty");
    ok(await count(page, ".cards .card") === 0, "held: Sold out lists only what is really gone");

    // the design page
    const mp = async (id, v) => { await page.goto(PAGE + "#/model/" + id + (v ? "?v=" + v : "")); await page.waitForFunction((x) => S.model && S.model.id === x && S.model.data, id); await page.waitForSelector(".mp-stock"); return (await page.$$eval(".mp-stock > *", (n) => n.map((x) => x.textContent))).join("|"); };
    ok(await mp("HD0001") === "Damaged|1 piece|Arrived: 2025", "held: the design page says Damaged and how many", await page.textContent(".mp-stock"));
    ok(await mp("HD0002") === "Reserved|2 pieces|Arrived: 2025", "held: Reserved", await page.textContent(".mp-stock"));
    ok(await mp("HD0003") === "Marketing|1 piece|Arrived: 2025", "held: Marketing", await page.textContent(".mp-stock"));
    ok(await mp("HD0004") === "Damaged|Damaged: 1 · Reserved: 1|Arrived: 2025", "held: two reasons in one colour are told apart; the design opens on the held colour, not on the empty one", await page.textContent(".mp-stock"));
    const chips = () => page.$$eval(".mp-colour", (n) => n.map((x) => x.textContent + (x.classList.contains("out") ? "/out" : "")).join());
    ok(await chips() === "Yellow goldsold out/out,White golddamaged", "held: each colour's chip has its own word", await chips());
    await mp("HD0005");
    ok(await page.textContent(".mp-stock .stock") === "In stock" && await chips() === "White gold,Yellow golddamaged", "held: a colour in stock opens first, the other says Damaged", await chips());
    ok((await mp("HD0005", "HD0005-YG")).startsWith("Damaged|1 piece"), "held: the damaged colour, opened by its address");
    ok((await mp("HD0006")).startsWith("To order"), "held: a design to order with a damaged piece stays To order");
    ok(log.filter((b) => b.action === "model").every((b) => b.held_reasons === true), "held: staff's page asks why for a design");
    await mp("HD0004"); await page.click(".report-btn"); await page.waitForSelector(".sheet.report");
    ok((await page.textContent(".sheet.report .page-sub")).includes("HD0004-WG"), "held: a report is about the colour on screen", await page.textContent(".sheet.report .page-sub"));
    await page.click(".sheet.report header .btn"); await settle(page);

    // the selection: the staff's word on the screen, the client's on what leaves
    await page.evaluate((ids) => { S.cart = ids.map((m) => ({ m, v: null })); cartSave(); }, HD);
    await page.goto(PAGE + "#/selection"); await page.waitForFunction(() => document.querySelectorAll(".sel-row .stock").length === 6);
    const selWords = () => page.$$eval(".sel-row .stock", (n) => n.map((x) => x.textContent).join());
    ok(await selWords() === "Damaged,Reserved,Marketing,Damaged,In stock,To order" && await count(page, ".sel-row.out") === 0, "held: the selection's words", await selWords());
    const message = () => page.evaluate(() => selMessage(S.cart.map(selLine), true));
    let msg = await message();
    ok(!WHY.test(msg) && (msg.match(/ · On request · /g) || []).length === 4 && msg.includes("Ref. HD0006 · To order"), "held: the copied message says On request, never why", msg);
    await page.click(".sel-actions .btn.primary"); await page.waitForFunction(() => S.selSheet && S.selSheet.pdfText);
    let pdf = await page.evaluate(() => [].concat(S.selSheet.pdfText).join("\n"));
    ok(!WHY.test(pdf) && (pdf.match(/ON REQUEST/g) || []).length === 4 && (pdf.match(/TO ORDER/g) || []).length === 1, "held: the PDF says On request, never why", pdf);
    await page.click(".sheet header .btn"); await settle(page);
    await setLangUI(page, "ru"); msg = await message();
    ok(!WHY.test(msg) && (msg.match(/По запросу · /g) || []).length === 4 && (msg.match(/Под заказ · /g) || []).length === 1, "held: the message in Russian", msg);
    await setLangUI(page, "en");

    // client view: what the page keeps loses the reasons at once, and nothing asked in it brings them
    await mp("HD0001");
    ok(/"qty_damaged":1/.test(await memory()), "held: staff's page has the reasons (else the next check proves nothing)");
    await page.evaluate(() => setClient(true)); await settle(page);
    ok(!/qty_damaged|qty_reserved|qty_booked_out/.test(await memory()), "held: client view on: no reason is left in the page's memory");
    ok((await page.$$eval(".mp-stock > *", (n) => n.map((x) => x.textContent))).join("|") === "On request" && !WHY.test(await dom()), "held: the client sees On request alone, and no word or class says why", await page.textContent(".mp-stock"));
    const from = log.length;
    ok(await mp("HD0004") === "On request", "held: a design opened in client view", await page.textContent(".mp-stock"));
    ok(await chips() === "Yellow goldon request,White goldon request", "held: the colours in client view", await chips());
    ok(!WHY.test(await dom()), "held: nothing on the design page says why");
    await page.goto(PAGE + "#/list?avail=all&q=Held"); await page.waitForFunction(() => [...document.querySelectorAll(".cards .card")].some((x) => x.of === "HD0001"));
    ok(await words() === "On request,On request,On request,On request,,To order" && !WHY.test(await dom()), "held: the cards in client view", await words());
    await openFilters(page);
    ok(!(await dom()).includes("Held (") && await count(page, ".sheet .chip:has-text('On request')") === 0, "held: client view's filter does not offer the choice");
    await page.click(".sheet header .btn"); await settle(page);
    await page.goto(PAGE + "#/list?avail=held"); await page.waitForFunction(() => [...document.querySelectorAll(".cards .card")].some((x) => x.of === "HD0001"));
    ok((await page.textContent("h1.page")) === "On request" && (await page.textContent(".pills .chip")).startsWith("On request") && !WHY.test(await dom()), "held: an address that names the choice reads On request", await page.textContent(".pills"));
    await openFilters(page);
    ok(await count(page, ".sheet .chip[aria-pressed=true]:has-text('On request')") === 1 && !WHY.test(await dom()), "held: and its chip in the sheet");
    await page.click(".sheet header .btn"); await settle(page);
    await page.goto(PAGE + "#/list"); await settle(page);
    ok(lastF(log).availability === "boutique", "held: a staff member's Held does not become the client's list", lastF(log));
    await page.goto(PAGE + "#/selection"); await page.waitForFunction(() => document.querySelectorAll(".sel-row .stock").length === 6);
    ok(await selWords() === "On request,On request,On request,On request,In stock,To order" && !WHY.test(await dom()), "held: the selection in client view", await selWords());
    const asked = reads(log.slice(from));
    ok(asked.length > 6 && asked.every((b) => !("held_reasons" in b)) && !/qty_damaged|qty_reserved|qty_booked_out/.test(await memory()), "held: nothing asked in client view asks why, and no answer brought it", asked.filter((b) => "held_reasons" in b));
    await page.evaluate(() => setLang("ru"));
    ok(await selWords() === "По запросу,По запросу,По запросу,По запросу,В наличии,Под заказ" && !WHY.test(await dom()), "held: client view in Russian", await selWords());
    await page.evaluate(() => setLang("en"));

    // client view left: the reasons come back by themselves, on this page and on the ones kept
    await page.evaluate(() => setClient(false));
    await page.waitForFunction(() => [...document.querySelectorAll(".sel-row .stock")].some((n) => n.textContent === "Damaged"));
    ok(await selWords() === "Damaged,Reserved,Marketing,Damaged,In stock,To order", "held: client view left: the words are back", await selWords());
    await page.goto(PAGE + "#/list?avail=all&q=Held"); await page.waitForSelector(hc("HD0001"));
    await page.evaluate(() => setClient(true)); await settle(page);
    // an answer asked for before client view came on is stripped when it lands in it; one asked in it is asked again after it
    const late = await page.evaluate(async () => {
      S.client = false; const a = call("model", { model_id: "HD0001" }); S.client = true; const inClient = await a;
      const b = call("model", { model_id: "HD0001" }); S.client = false; const after = await b; S.client = true;
      return ["qty_damaged" in inClient.model, inClient.model.held, after.model.qty_damaged];
    });
    ok(JSON.stringify(late) === "[false,true,1]", "held: an answer on its way when the view changes follows the view it lands in", late);
    // the neutral word, when the reasons do not come
    await page.route(API, (r) => r.abort());
    await page.evaluate(() => setClient(false)); await settle(page);
    ok(await word("HD0001") === "Held" && await count(page, hc("HD0001") + " .stock.held") === 1, "held: no answer: the neutral word for staff", await word("HD0001"));
    ok(errors.length === 0, "held: no script errors", errors);
    await ctx.close();

    // a service from before says nothing of held pieces: today's words, and it is never asked what it does not know
    setHeld("old");
    const o = await open(browser);
    await unlock(o.page);
    await o.page.goto(PAGE + "#/list?avail=all&q=Held"); await o.page.waitForSelector(hc("HD0001"));
    ok((await o.page.textContent(hc("HD0001") + " .stock")) === "Sold out" && await count(o.page, hc("HD0001") + ".out") === 1, "held, old service: Sold out as before");
    await openFilters(o.page);
    ok(!(await o.page.textContent(".sheet")).includes("Held (") && await o.page.getAttribute(".sheet footer .btn.primary", "data-state") === "ready", "held, old service: the filter works and does not offer Held");
    await o.page.click(".sheet header .btn"); await settle(o.page);
    await o.page.goto(PAGE + "#/list?avail=held"); await o.page.waitForSelector(".cards .card");
    ok(lastF(o.log).availability === "boutique", "held, old service: an address with avail=held opens the default list", lastF(o.log));
    await o.page.goto(PAGE + "#/model/HD0001"); await o.page.waitForSelector(".mp-stock");
    ok((await o.page.textContent(".mp-stock .stock")) === "Sold out", "held, old service: the design page as before");
    ok(o.log.every((b) => !("held_reasons" in b)), "held, old service: it is never sent the question");
    ok(o.errors.length === 0, "held, old service: no script errors", o.errors);
    await o.ctx.close();
    setHeld(false);
  }
};
