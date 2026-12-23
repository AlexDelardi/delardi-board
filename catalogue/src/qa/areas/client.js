// Client view.
//   node qa/test.js client
const { ok, open, unlock, count, settle, openMenu, PAGE, shipped, MODELS, setHeld, menuSwitch, clientBar, leaveClient, lastF, BUILT } = require("../page");

module.exports = async (browser) => {
  // ------------------------------------------------- client view
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    // client view
    await menuSwitch(page, "Show to a client");
    ok(await clientBar(page), "client view says it is on");
    // the kit's client bar says it, once: the second line under it, with a way out of its own, is gone
    const under = await page.evaluate(() => ({ h: document.querySelector("#app > .top").offsetHeight, outs: [...document.querySelectorAll("button")].filter((n) => n.getClientRects().length && /leave/i.test(n.getAttribute("aria-label") || n.textContent)).length }));
    ok(under.h === 56 && under.outs === 1, "client view: one bar, with one way out, and nothing under it", under);
    ok(!(await page.$("header.kit-head .kit-burger")) && !(await page.$("#kit-menu")), "client view: no menu, so no way to the other tools");
    ok(!(await page.$("header.kit-head a")) && !(await page.$$eval("[href]", (ns) => ns.some((n) => /^\.\.\//.test(n.getAttribute("href"))))), "client view: the wordmark is no link, and nothing links to the tools home");
    ok(!(await page.isVisible(".hero p:has-text('in stock')")), "client view hides the stock counts on the start screen");
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card");
    ok(await count(page, ".card .flagmark") === 0, "client view hides the TBC tags");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    const sorts = await page.$$eval(".sheet [data-sort]", (ns) => ns.map((n) => n.dataset.sort));
    ok(sorts.length === 4 && !sorts.includes("completeness") && !sorts.includes("reference"), "client view drops the sorts by completeness and by reference", sorts);
    await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" });
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok(await count(page, ".tbc") === 0, "client view: no TBC on the model page");
    ok(await count(page, ".unv") === 0, "client view: no quality marks");
    ok(!(await page.isVisible("details.owner")), "client view: no owner's block");
    ok(await count(page, ".buyers") === 0, "client view: no 'Who bought it'");
    ok(!(await page.isVisible(".report-btn")), "client view: no report button");
    ok(!(await page.textContent(".mp-stock")).match(/piece/), "client view: no piece count");
    await page.goto(PAGE + "#/model/" + shipped.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".mp-stock .stock.transit") && !(await page.isVisible(".mp-transit")), "client view: In transit shows, the shipment details do not");
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.waitForSelector(".mp-top");
    ok(await page.isVisible(".advisor .story"), "client view keeps the story");
    await page.reload(); await page.waitForSelector(".mp-top");
    ok(await clientBar(page), "client view survives a reload");
    await leaveClient(page);
    ok(!(await clientBar(page)), "leaving client view");
    ok(await count(page, ".tbc") > 0, "TBC is back after client view");

    // locking ends client view
    await menuSwitch(page, "Show to a client");
    ok(!(await page.$("header.kit-head [data-part=lock]")), "client view: no Lock in the bar (language and leave only)");
    await page.evaluate(() => lockDown());   // the idle lock
    await unlock(page);
    ok(!(await clientBar(page)), "the next person does not inherit client view");
    ok(errors.length === 0, "client view: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- client view: the address bar says no reference
  {
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page); await page.waitForSelector(".cards .card");
    const client = async (on) => { await page.evaluate((v) => setClient(v), on); await settle(page); };
    const bar = () => page.evaluate(() => location.href.slice(location.href.indexOf("#"))), name = () => page.textContent(".mp-info h1");
    const [A, B] = MODELS.filter((m) => m.colours && m.colours.length > 1 && m.in_stock), at = (m) => "#/model/" + encodeURIComponent(m.model_id);
    const TOKEN = /^#\/c\/\d+$/;
    // turned on at a design, a colour changed, a reload, another design and Back, and off again
    await page.goto(PAGE + at(A)); await page.waitForSelector(".mp-top"); const nameA = await name();
    await page.evaluate(() => window.scrollTo(0, 200)); await client(true);
    ok(TOKEN.test(await bar()), "client address: a design's reference is not in it", await bar());
    await page.click(".mp-colour >> nth=1"); await settle(page);
    ok(TOKEN.test(await bar()) && await page.getAttribute(".mp-colour >> nth=1", "aria-pressed") === "true", "client address: nor a colour's", await bar());
    await page.reload(); await page.waitForSelector(".mp-top");
    ok(TOKEN.test(await bar()) && await page.getAttribute(".mp-colour >> nth=1", "aria-pressed") === "true" && await clientBar(page), "client address: a reload opens the same design and colour", await bar());
    await page.evaluate((h) => { go(h); }, at(B)); await page.waitForFunction((id) => S.model && S.model.id === id && S.model.data, B.model_id); await settle(page);
    const second = await bar(); ok(TOKEN.test(second), "client address: the next design", second);
    await page.goBack(); await page.waitForFunction((id) => S.model && S.model.id === id && S.model.data, A.model_id); await settle(page);
    ok(TOKEN.test(await bar()) && await bar() !== second && await page.getAttribute(".mp-colour >> nth=1", "aria-pressed") === "true", "client address: Back opens the design before, its colour kept", await bar());
    await page.goForward(); await page.waitForFunction((id) => S.model && S.model.id === id && S.model.data, B.model_id); await settle(page);
    ok(await bar() === second, "client address: and Forward the next again", await bar());
    await leaveClient(page); await settle(page);
    ok((await bar()).startsWith(at(B)), "client address: client view left, the staff's address is back", await bar());
    await page.goBack(); await page.waitForFunction((id) => S.model && S.model.id === id && S.model.data, A.model_id); await settle(page);
    ok((await bar()).startsWith(at(A)) && await name() === nameA, "client address: and on the steps made in client view too", await bar());
    // links, too: Back walks through the steps made in client view, one at a time, and stops at the first
    await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card"); await client(true);
    await page.click("a[href='#/brands']"); await page.waitForSelector("main a.tile"); await page.click("main a.tile >> nth=0"); await page.waitForSelector(".cards .card");
    await page.click("#main .cards .card >> nth=0"); await page.waitForSelector(".mp-top"); const views = [];
    for (let i = 0; i < 4; i++) { await page.goBack(); await settle(page); views.push(await page.evaluate(() => parseHash().view)); }
    ok(views.join() === "list,brands,start,start" && await clientBar(page), "client view: Back walks through its own steps and stops at the first", views);
    await leaveClient(page); await settle(page);
    // the page's own Back button never stands still: over the client's steps, then to the list
    await page.goto(PAGE + at(A)); await page.waitForSelector(".mp-top"); await client(true);
    await page.evaluate((h) => { go(h); }, at(B)); await page.waitForFunction((id) => S.model && S.model.id === id && S.model.data, B.model_id); await settle(page);
    await page.click(".mp-back"); await page.waitForFunction((id) => S.model && S.model.id === id, A.model_id); await settle(page);
    await page.click(".mp-back"); await page.waitForSelector(".cards .card");
    ok(await clientBar(page) && await page.evaluate(() => parseHash().view) !== "model", "client view: the design page's Back button goes on to the list at the first step", await bar());
    await leaveClient(page); await settle(page);
    // turned on and off at once: the page stays where it was
    await page.goto(PAGE + at(B)); await page.waitForSelector(".mp-top"); await page.evaluate(() => window.scrollTo(0, 120));
    const y = await page.evaluate(() => window.scrollY); await client(true); await leaveClient(page); await page.waitForTimeout(150);
    ok(await bar() === at(B) && await page.evaluate(() => window.scrollY) === y, "client address: on and off again, the address and the place on the page are as before", [await bar(), y]);
    // the browser's Back over the step client view added
    await client(true); await page.goBack(); await page.waitForTimeout(150);
    ok(TOKEN.test(await bar()) && await clientBar(page) && !!(await page.$(".mp-top")), "client address: Back past client view's own step stays, and says no reference", await bar());
    await leaveClient(page); await settle(page);
    // a search of the staff's, a selection sent by a colleague, a staff filter; the client's own search may be read
    await page.goto(PAGE + "#/list?q=" + encodeURIComponent(A.article)); await page.waitForSelector(".cards .card"); const n = log.length;
    await client(true); await page.waitForSelector(".cards .card");
    ok(TOKEN.test(await bar()) && !(await page.evaluate(() => [...document.querySelectorAll("[href]")].map((x) => x.getAttribute("href")).join(" "))).includes(encodeURIComponent(A.article)), "client address: what the staff searched for is not in it, nor in a link", await bar());
    ok(log.slice(n).filter((x) => x.action === "list").every((x) => x.filters.q === A.article), "client address: the search itself stays on");
    await page.click(".pills .chip:has-text('Search text')"); await settle(page);
    ok(/^#\/list/.test(await bar()) && !(await bar()).includes("q="), "client address: the search taken off, a plain list", await bar());
    await page.fill("#q-list", "ring"); await page.waitForFunction(() => location.hash.includes("q=ring")); await settle(page);
    ok(/[?&]q=ring/.test(await bar()), "client address: the client's own search may stand in it", await bar());
    await client(false);
    for (const h of ["#/selection?p=" + encodeURIComponent(A.model_id), "#/list?avail=held", "#/list?incomplete=1", "#/list?avail=out&sort=completeness", "#/list?sort=reference", "#/list?stock=out"]) {
      await page.goto(PAGE + h); await settle(page); await client(true);
      ok(TOKEN.test(await bar()) || /^#\/list(\?|$)/.test(await bar()) && !/held|incomplete|out|reference|completeness/.test(await bar()), "client address: " + h.split(/[=]/).slice(0, 2).join("="), await bar()); await client(false); await settle(page);
    }
    // an address that was not kept in this tab opens the start page
    await client(true); await page.goto(PAGE + "#/c/9999"); await page.waitForSelector(".hero, #q-start"); await settle(page);
    ok(await bar() === "#/", "client address: an unknown one is the start page", await bar());
    ok(errors.length === 0, "client address: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- client view: the browser's Back stays in the catalogue's client view
  {
    const HOME = new URL("../", PAGE).href;
    const { ctx, page, errors } = await open(browser, { viewport: { width: 390, height: 844 } });
    await ctx.route(HOME, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>home</title><p id=home>the tools</p>" }));
    await unlock(page); await page.waitForSelector(".cards .card");
    // the reviewer's way: the home page, the catalogue, the selection, client view from the menu
    const fresh = async () => {
      await page.goto(HOME); await page.waitForSelector("#home");
      await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card");
      await page.evaluate(() => { location.hash = "#/selection"; }); await page.waitForFunction(() => document.querySelector(".sel-empty, .sel-row"));
      await openMenu(page);
      await page.click("#kit-menu [data-part=switches] [aria-label='Show to a client']"); await settle(page);
    };
    const back = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(350); };
    const where = () => page.evaluate(() => typeof S === "undefined" ? { home: true, url: location.href }
      : { url: location.href, client: !!S.client, bar: !!document.querySelector(".kit-client [data-part=leave]"), menu: document.querySelectorAll(".kit-burger, #kit-menu").length,
          out: [...document.querySelectorAll("body [href]")].map((n) => n.getAttribute("href")).filter((x) => !x.startsWith("#")).length, sheet: !!document.querySelector(".sheet") });
    const inClient = (w) => !w.home && w.url.startsWith(PAGE) && w.client && w.bar && w.menu === 0 && w.out === 0;
    await fresh();
    ok(inClient(await where()), "client Back: client view is on", await where());
    const seen = [];
    for (let i = 0; i < 3; i++) { await back(); seen.push(await where()); }
    ok(seen.every(inClient), "client Back ×3: still the catalogue's client view, no menu, nothing out", seen);
    // from an overlay opened in client view: Back closes it, then stays
    await page.evaluate(() => { location.hash = "#/list"; }); await page.waitForSelector(".cards .card");
    await page.click(".listbar .btn:has-text('Filters')"); await page.waitForSelector(".sheet");
    const seen2 = [];
    for (let i = 0; i < 3; i++) { await back(); seen2.push(await where()); }
    ok(!seen2[0].sheet && seen2.every(inClient), "client Back ×3 from the filters: the panel closes, then client view stays", seen2);
    // leaving by the button: one tap, and no step of history is left behind to hold staff in
    await page.click("header.kit-head [data-part=leave]"); await settle(page);
    let w = await where();
    ok(!w.client && w.menu === 1, "client Back: the leave button still leaves in one tap", w);
    await fresh();
    await page.click("header.kit-head [data-part=leave]"); await settle(page);
    await back(); w = await where();
    ok(!w.home && w.url === PAGE + "#/" && !w.client, "after leaving: Back goes to the step before the selection, not a copy of it", w);
    await back(); w = await where();
    ok(w.home, "after leaving: and Back again reaches the home page", w);
    // a reload in client view keeps the hold
    await page.goto(PAGE + "#/"); await page.waitForSelector(".cards .card");
    await openMenu(page); await page.click("#kit-menu [data-part=switches] [aria-label='Show to a client']"); await settle(page);
    await page.reload(); await page.waitForSelector(".kit-client");
    const seen3 = [];
    for (let i = 0; i < 3; i++) { await back(); seen3.push(await where()); }
    ok(seen3.every(inClient), "client Back ×3 after a reload: still client view", seen3);
    ok(errors.length === 0, "client Back: no script errors", errors);
    await ctx.close();
  }

  // ------------------------------------------- the design page in every state: nothing of the staff's on the client's screen
  // Read: the text of the page and every attribute of every element in it, but the address of a photo (the service names
  // the file by the design's reference; nothing on the screen shows it).
  {
    setHeld("new");
    const { ctx, page, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock);
    const plain = MODELS.find((m) => m.in_stock && !m.image_key && m.category === "watch"), gone = MODELS.find((m) => /^Q/.test(m.model_id) && !m.in_stock && !m.qty_transit && !m.colours);
    const STATES = [["in stock, colours", ring.model_id, /In stock|В наличии/], ["no photo", plain.model_id, /In stock|В наличии/], ["to order", "ZZ0001", /To order|Под заказ/], ["in stock and to order", "ZZ0003", /In stock|В наличии/],
      ["in transit", shipped.model_id, /In transit|В пути/], ["in transit, new", "NV0001", /In transit|В пути/], ["sold out", gone.model_id, /On request|По запросу/],
      ["damaged", "HD0001", /On request|По запросу/], ["reserved", "HD0002", /On request|По запросу/], ["booked out", "HD0003", /On request|По запросу/], ["held for two reasons", "HD0004", /On request|По запросу/]];
    const brands = [...new Set(MODELS.map((m) => m.brand))];
    const RULES = {
      brand: new RegExp(brands.join("|"), "i"), reference: /\b(Q-?\d+|ZZ\d{4}|NV\d{4}|HD\d{4}|SN\w+|TR[A-Z]+\d+)\b/, count: /\b\d+ (pieces?|in transit)\b|\d+ (шт|в пути)/i,
      reason: /damaged|reserved|booked out|sold out|повреждено|резерв|выдано|нет в наличии|не в продаже/i,
      internal: /TBC|уточняется|not yet confirmed|check the piece|проверить|colibri|details on file|details incomplete|arrived|shipped|another colour|поступление|отправлено|заполнено|другого цвета|data and sources|данные и источники|who bought|кто купил|report an error|сообщить об ошибке|occasion|good to know|for the advisor|повод|полезно знать|для консультанта|article|\bref\b|арт\./i,
    };
    const read = () => page.evaluate(() => [...document.querySelectorAll("#app, #app *")].flatMap((n) => [...n.attributes].filter((a) => a.name !== "src" && a.name !== "class").map((a) => a.value)
      .concat([...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data))).concat(document.title, [...document.querySelectorAll("#toast, #layer, #print")].map((n) => n.textContent)).join("\n"));
    const found = (t) => Object.entries(RULES).filter(([, re]) => re.test(t)).map(([k, re]) => k + ": " + t.match(re)[0]);
    const show = async (id) => { await page.goto(PAGE + "#/model/" + id); await page.waitForFunction((x) => S.model && S.model.id === x && S.model.data, id); await page.waitForSelector(".mp-top"); };
    // the reading is not blind: on the staff's page it finds every kind
    await show("HD0001"); const staff = found(await read()).map((x) => x.split(":")[0]);
    ok(["brand", "reference", "count", "reason", "internal"].every((k) => staff.includes(k)), "client facts: the same reading finds every kind on the staff's page", staff);
    await menuSwitch(page, "Show to a client");
    // the cards of the start page and of the lists: nothing in their attributes either (a link's address would say the reference)
    for (const h of ["#/", "#/list", "#/list?avail=all"]) {
      await page.goto(PAGE + h); await page.waitForSelector("#main .cards .card");
      const t = await page.evaluate(() => [...document.querySelectorAll("#main .cards, #main .cards *")].flatMap((n) => [...n.attributes].filter((a) => a.name !== "src" && a.name !== "class").map((a) => a.value)).join("\n"));
      ok(!RULES.brand.test(t) && !RULES.reference.test(t) && !(await page.$('#main a[href*="#/model/"]')), "client facts: the cards on " + h + " carry no brand and no reference, in no attribute", (t.match(RULES.reference) || t.match(RULES.brand) || [""])[0]);
    }
    await page.click("#main .cards .card >> nth=0"); await page.waitForSelector(".mp-top");
    ok(true, "client: a tap on a card opens the design");
    for (const l of ["en", "ru"]) {
      await page.evaluate((x) => setLang(x), l);
      for (const [name, id, word] of STATES) {
        await show(id);
        ok(!found(await read()).length, `client facts: ${name}, ${l}: no brand, reference, count, reason or internal word`, found(await read()));
        ok(word.test(await page.textContent(".mp-stock .stock")), `client facts: ${name}, ${l}: its word`, await page.textContent(".mp-info"));
        ok(await page.$$eval(".mp-colour .cnt", (ns) => ns.every((n) => /^(in transit|to order|on request|в пути|под заказ|по запросу)$/.test(n.textContent))), `client facts: ${name}, ${l}: the colours' words`);
        ok(await page.$$eval(".facts dd, .mp-title, .rel .nm", (ns) => ns.every((n) => n.textContent.trim() && n.textContent !== "—")) && await count(page, ".unv, .val.inh") === 0, `client facts: ${name}, ${l}: no empty fact or name, no mark`);
      }
      await show(ring.model_id);
      for (let i = 0; i < 3; i++) { await page.click(`.mp-colour >> nth=${i}`); await settle(page); const f = found(await read()); ok(!f.length, `client facts: colour ${i + 1}, ${l}`, f); }
    }
    // a text on file that names the brand, a reference or Colibri is not shown; a name loses only that part, and keeps its accents
    const named = await page.evaluate(([id, brand]) => {
      const d = S.model.data, a = d.variants[0].attributes;
      const put = (k, v, ru) => { a[k] = { value: v, flag: "confirmed", ...(ru ? { ru } : {}) }; };
      put("motif_story_en", "A story told by " + brand + "."); put("motif_story_ru", "История от " + brand.toUpperCase() + "."); put("description_en", "Ring " + d.variants[0].variant_id + " in gold.");
      put("setting", "pavé", "паве " + brand); put("model_name", brand + " — Étoile Йод"); for (const v of d.variants) v.description_ru = "Кольцо " + d.model.article;
      history.replaceState(history.state, "", "#/model/" + id); render();
      return { title: document.querySelector(".mp-title").textContent, advisor: !!document.querySelector(".advisor .story"), desc: !!document.querySelector(".desc") };
    }, [ring.model_id, ring.brand]);
    ok(named.title === "Étoile Йод" && !named.advisor && !named.desc && !found(await read()).length, "client facts: texts that name the brand or a reference", [named, found(await read())]);
    await page.evaluate(() => setLang("en"));
    ok(!found(await read()).length && await count(page, ".desc") === 0, "client facts: the same in English", found(await read()));
    // the ways on from the page: a matching piece, and back to a list that is not the brand's
    await show("HD0001");
    ok(await count(page, ".rels .rel") > 0 && await count(page, ".rels a, .mp-colours a") === 0, "client view: matching pieces and colours carry no address");
    const was = page.url(); await page.click(".rels .rel >> nth=0"); await page.waitForFunction((u) => location.href !== u && S.model && S.model.data, was); await page.waitForSelector(".mp-top");
    ok(!found(await read()).length, "client view: a matching piece opens, clean too", found(await read()));
    await page.goto(PAGE + "#/model/" + ring.model_id); await page.reload(); await page.waitForSelector(".mp-top");
    await page.click(".mp-back"); await page.waitForSelector(".cards .card");
    ok((await page.evaluate(() => location.hash)) === "#/list?type=ring" && !RULES.brand.test(await page.textContent("h1.page")), "client view: Catalogue opens the list of the same kind, not the brand's", page.url());
    await leaveClient(page); await show(ring.model_id);
    ok(await page.isVisible(".mp-info .brandname") && await page.isVisible(".mp-sub .ref"), "client view left: the brand and the reference are back");
    ok(errors.length === 0, "client facts: no script errors", errors);
    await ctx.close();
    setHeld(false);
  }

  // ------------------------------------------- the fix round (22 Dec 2026): the other screens, names, words, late notices
  {
    setHeld("new");
    const { ctx, page, log, errors } = await open(browser);
    await unlock(page);
    const ring = MODELS.find((m) => m.retail_category === "ring" && m.colours && m.in_stock), gone = MODELS.find((m) => /^Q/.test(m.model_id) && !m.in_stock && !m.qty_transit && !m.colours);
    const client = async (on) => { await page.evaluate((v) => setClient(v), on); await settle(page); };
    const show = async (id) => { await page.goto(PAGE + "#/model/" + id); await page.waitForFunction((x) => S.model && S.model.id === x && S.model.data, id); await page.waitForSelector(".mp-top"); };
    const hash = () => page.evaluate(() => location.hash), listed = () => log.filter((x) => x.action === "reports_list").length;

    // the error reports are the owner's: client view goes to the start page, by its switch, by an address and by Back
    await page.evaluate((id) => call("report_create", { model_id: id, variant_id: null, field_key: "price", message: "Zz wrong price" }), ring.model_id);
    await page.goto(PAGE + "#/reports"); await page.waitForSelector(".rep");
    const before = listed();
    await client(true); await page.waitForSelector(".entry");
    ok(await hash() === "#/" && await count(page, ".rep") === 0 && !(await page.textContent("#main")).includes("Zz wrong") && await page.evaluate(() => !S.reports), "client view turned on over the reports: the start page, and nothing of them kept", await hash());
    await page.evaluate(() => { location.hash = "#/reports"; }); await settle(page);
    ok(await hash() === "#/" && await count(page, ".entry") === 1, "client view: the reports' address opens the start page", await hash());
    await page.evaluate(() => history.back()); await page.waitForTimeout(350);
    ok(await clientBar(page) && await count(page, ".rep") === 0 && await count(page, ".seg") === 0, "client view: Back does not reach the reports either", await hash());
    await page.goto(PAGE + "#/reports"); await page.reload(); await page.waitForSelector(".entry");
    ok(await hash() === "#/" && listed() === before, "client view: no report was asked for", [await hash(), listed() - before]);
    await client(false);
    // a report closed as client view comes on asks for no list
    await page.goto(PAGE + "#/reports"); await page.waitForSelector(".rep");
    const asked = listed();
    await page.evaluate(() => { const f = window.fetch; window.__fetch = f; window.fetch = async (...a) => { await new Promise((r) => setTimeout(r, 300)); return f(...a); }; });
    await page.click(".rep button:has-text('Fixed')"); await client(true); await page.waitForTimeout(500);
    ok(listed() === asked && await count(page, ".entry") === 1, "client view: a report closed late asks for nothing more", listed() - asked);
    await page.evaluate(() => { window.fetch = window.__fetch; }); await client(false);

    // a colour without a name of its own is numbered: never its code or its reference
    await show(ring.model_id); await client(true);
    const colours = async (l) => { await page.evaluate((x) => setLang(x), l); return page.evaluate(() => {
      const d = S.model.data, [, b, c] = d.variants;
      Object.assign(b, { colour_code: "411.NX", colour_name_en: null, colour_name_ru: null, to_order: true, order_sizes: "50-60" }); Object.assign(c, { colour_code: null, colour_name_en: d.model.brand + " Blue", colour_name_ru: null, to_order: true });
      render();
      const row = { ...d.model, colours: d.variants.map((v) => ({ ...v })) };
      return { chips: [...document.querySelectorAll(".mp-colour > span:nth-child(2)")].map((n) => n.textContent).join(), order: document.querySelector(".mp-order").textContent, dots: [...card(row).querySelectorAll(".dot")].map((n) => n.title).join() }; }); };
    let c = await colours("en");
    ok(c.chips === "White gold,Colour 2,Colour 3" && c.order === "Can also be ordered: Colour 2, sizes 50-60; Colour 3" && c.dots === "White gold,Colour 2,Colour 3", "client colours: numbered where there is no name to show", c);
    c = await colours("ru");
    ok(c.chips === "Белое золото,Цвет 2,Цвет 3" && c.order.startsWith("Также можно заказать: Цвет 2, размеры 50-60") && c.dots === "Белое золото,Цвет 2,Цвет 3", "client colours, Russian", c);
    await page.evaluate(() => setLang("en")); await client(false);
    ok((await page.$$eval(".mp-colour > span:nth-child(2)", (ns) => ns.map((n) => n.textContent))).slice(0, 2).join() === "White gold,411.NX", "client colours: staff read the code as before");

    // the name on a card, its photo and its bookmark
    await page.goto(PAGE + "#/list"); await page.waitForSelector(".cards .card"); await client(true);
    const names = await page.evaluate(() => {
      const m = { ...S.list.rows.find((x) => x.image_key) || S.list.rows[0], image_key: "x/1.webp" };
      const look = (over) => { const w = card({ ...m, ...over }); return [w.querySelector(".nm").textContent, w.querySelector("img").alt, w.querySelector(".pick").getAttribute("aria-label")].join("|"); };
      return { branded: look({ model_name: m.brand + " Étoile " + m.article }), none: look({ model_name: null, collection: null }), bare: look({ model_name: null, collection: null, retail_category: null }), ref: look({ model_name: m.article, retail_category: null }), short: look({ model_name: "7B", article: "7B" }) };
    });
    ok(names.branded === "Étoile|Étoile|Add to selection: Étoile" && names.none === "Ring|Ring|Add to selection: Ring" && names.bare === "Jewellery|Jewellery|Add to selection: Jewellery" && names.ref === names.bare && names.short === names.none, "client cards: the name, the photo's words and the bookmark's say no brand and no reference", names);

    // the brand and the reference however they are written
    ok(await page.evaluate(() => BRAND_LOGOS.every((b) => BRAND_SPELT.some(([x]) => partsOf(b).join(" ").startsWith(partsOf(x).join(" "))))), "every brand with a logo has its Russian spelling");
    const GP = { brand: "Girard-Perregaux", article: "81010-11", model_id: "81010-11", category: "watch", retail_category: "watch" };
    const as = (brand, article) => ({ brand, article, model_id: article, category: "jewellery", retail_category: "ring" });
    const SAID = [
      ...["Girard Perregaux Laureato", "GIRARD\u2011PERREGAUX Laureato", "Girard\u2013Perregaux Laureato", "Girard.Perregaux/Laureato", "GirardPerregaux Laureato", "Girard\u00a0Perregaux Laureato", "Жирар-Перрего Laureato", "жирар перрего Laureato", "Girard-Perregaux's Laureato", "Girard-Perregaux\u2019s Laureato",
        "Laureato 81010 11", "Laureato 8101011", "Laureato 81010/11", "Laureato 81010.11", "Laureato 81010\u201111", "Laureato 81010-11-631", "81010-11-631-11A Laureato", "Laureato (81010-11)", "Laureato ref. 81010-11", "Laureato REF81010-11", "Laureato by Girard-Perregaux", "Laureato 81010"].map((t) => [GP, t, "Laureato"]),
      [GP, "81010-11-631", "Watch"], [GP, "Girard-Perregaux", "Watch"], [GP, "Laureato 42 mm", "Laureato 42 mm"], [GP, "Laureato 1810105", "Laureato 1810105"],
      [as("Étoile d'Or", "ED-12"), "ETOILE D'OR Lumière", "Lumière"], [as("Étoile d'Or", "ED-12"), "E\u0301toile d\u2019Or Lumière", "Lumière"], [as("Etoile", "ED-12"), "Étoiles Lumière", "Étoiles Lumière"],
      [as("Messika", "12345-WG"), "Мессика Move", "Move"], [as("Messika", "12345-WG"), "Кольцо от Мессики", "Кольцо"], [as("Messika", "12345-WG"), "Move 12345 WG", "Move"], [as("Messika", "12345-WG"), "Move 12345wg", "Move"],
      [as("Genius", "G-1000"), "Ingenius Loop", "Ingenius Loop"], [as("Genius", "G-1000"), "Geniuses Loop", "Geniuses Loop"], [as("Genius", "G-1000"), "Джениус Loop", "Loop"],
      [as("Fabio Collection", "F-100"), "Fabio Roma", "Roma"], [as("Fabio Collection", "F-100"), "Фабио Рома", "Рома"], [as("Fabio Collection", "F-100"), "Фабиола", "Фабиола"], [as("Fabio Collection", "F-100"), "Fabiola", "Fabiola"],
      ...[["Palmiero", "Пальмиеро"], ["Stephen Webster", "Стивен Вебстер"], ["Stephen Webster", "СТИВЕНА ВЕБСТЕРА"], ["Chimento", "Кименто"], ["Leo Pizzo", "Лео Пиццо"], ["Akillis", "Акиллис"], ["Vhernier", "Верньер"], ["Franck Muller", "Франк Мюллер"], ["Franck Muller", "Franck Müller"]].map(([b, r]) => [as(b, "X-1000"), r + " Aria", "Aria"]),
    ];
    const read = await page.evaluate((rows) => rows.map(([m, t]) => [nameShown(t, m, []), forClient(t, m, [])]), SAID);
    const wrong = SAID.map(([m, t, want], i) => [t, want, ...read[i]]).filter(([t, want, name, text]) => name !== want || (text === null) !== (want !== t));
    ok(!wrong.length, "client names: the brand and the reference in any spelling go whole, and no other word does", wrong);
    ok(await page.evaluate((rows) => { S.client = false; const same = rows.every(([m, t]) => nameShown(t, m, []) === t && forClient(t, m, []) === t); S.client = true; return same; }, SAID), "client names: staff read every text as it is");
    ok(!/\(\?<[=!]/.test(BUILT), "no look-behind in the page: an older Safari would not open it");

    // the staff's own ways to look for a design
    await client(false);
    await page.goto(PAGE + "#/list?incomplete=1&avail=all&sort=completeness"); await page.waitForSelector(".cards .card");
    ok((await page.textContent(".pills")).includes("Key details TBC"), "client list: (staff's list of what is still to complete)");
    await client(true); await page.waitForSelector(".cards .card");
    const f = lastF(log);
    ok(!f.incomplete && f.sort === "newest" && !(await page.textContent("#main")).includes("TBC"), "client list: the filter for what is still to complete goes, and its sort", [f, await page.textContent(".count-line")]);
    await client(false);
    await page.goto(PAGE + "#/list?q=Q-0009"); await page.waitForSelector(".cards .card");
    await client(true); await page.waitForSelector(".cards .card");
    const seen = () => page.evaluate(() => [...document.querySelectorAll("#app, #app *")].flatMap((n) => [n.value, ...[...n.attributes].filter((a) => !["src", "href", "class"].includes(a.name)).map((a) => a.value), ...[...n.childNodes].filter((x) => x.nodeType === 3).map((x) => x.data)]).join("\n"));
    ok(!/Q-?0009/.test(await seen()) && (await page.textContent("h1.page")) === "Search results" && await count(page, ".cards .card") === 1 && lastF(log).q === "Q-0009", "client list: what staff searched for is not said", [await page.textContent("h1.page"), await page.textContent(".pills")]);
    await page.click("#q-list"); await page.keyboard.type("nuit"); await page.waitForTimeout(700);
    ok(lastF(log).q === "nuit" && await page.inputValue("#q-list") === "nuit" && (await page.textContent(".pills")).includes("nuit"), "client list: what is typed in client view is shown", [lastF(log).q, await page.textContent(".pills")]);
    await page.goto(PAGE + "#/"); await page.waitForSelector("#q-start");
    for (const [l, w] of [["en", /reference|serial/i], ["ru", /артикул|серийн/i]]) { await page.evaluate((x) => setLang(x), l); ok(!w.test(await page.getAttribute("#q-start", "placeholder")), "client start: the search field names no reference, " + l, await page.getAttribute("#q-start", "placeholder")); }
    await page.evaluate(() => setLang("en"));
    await page.goto(PAGE + "#/collections"); await page.waitForSelector(".group-h");
    ok(!/\d/.test(await page.textContent("#main")), "client collections: no numbers", await page.textContent(".chiprow"));
    // a sort by reference is not the client's
    await client(false); await page.goto(PAGE + "#/list?avail=all&sort=reference"); await page.waitForSelector(".cards .card");
    ok(lastF(log).sort === "reference", "client sort: (staff's list by reference)");
    await client(true); await page.waitForSelector(".cards .card");
    ok(lastF(log).sort === "newest", "client sort: by reference becomes the default order", lastF(log).sort);
    await page.click("#scope-filters"); await page.waitForSelector(".sheet .grp:has-text('Brands') .chip");
    ok((await page.$$eval(".sheet [data-sort]", (ns) => ns.map((n) => n.dataset.sort + n.getAttribute("aria-pressed")))).join() === "newesttrue,brandfalse,price_ascfalse,price_descfalse", "client sort: Reference is not offered");
    await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" }); await client(false);

    // a staff notice that comes late is not for the client, and one that was there leaves no words behind
    await show("NV0001"); await page.waitForSelector("#clear-new");
    await page.evaluate(() => { const f2 = window.fetch; window.__fetch = f2; window.fetch = async (...a) => { await new Promise((r) => setTimeout(r, 300)); return f2(...a); }; });
    await page.click("#clear-new"); await client(true); await page.waitForTimeout(600);
    ok((await page.textContent("#toast")) === "" && await count(page, "#toast.show") === 0, "client view: a late 'Marked complete' is not shown", await page.textContent("#toast"));
    await page.evaluate(() => { window.fetch = window.__fetch; }); await client(false);
    MODELS.find((m) => m.model_id === "NV0001").is_new = true;
    await page.evaluate(() => toast("Zz staff words")); await client(true);
    ok((await page.textContent("#toast")) === "", "client view turned on: a notice that was up is emptied", await page.textContent("#toast"));

    // sold out reads and looks exactly as a held design does
    const look = () => page.evaluate(() => [document.querySelector(".mp-price").className, document.querySelector(".mp-stock").outerHTML, [...document.querySelectorAll(".mp-colour")].map((n) => n.className + n.textContent).join()].join("|"));
    await show("HD0001"); const heldLook = await look(); await show(gone.model_id);
    ok(await look() === heldLook, "client view: a sold-out design's price and word are a held one's", [heldLook, await look()]);
    await show("HD0004");
    ok((await page.$$eval(".mp-colour", (ns) => ns.map((n) => n.className + n.querySelector(".cnt").textContent))).join() === "chip mp-colouron request,chip mp-colouron request", "client view: nor can the two be told apart among the colours");
    ok(errors.length === 0, "client view, the fix round: no script errors", errors);
    await ctx.close();
    setHeld(false);
  }
};
