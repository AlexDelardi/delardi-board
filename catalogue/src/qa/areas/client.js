// Client view.
//   node qa/test.js client
const { ok, open, unlock, count, settle, openMenu, PAGE, shipped, MODELS, setHeld, menuSwitch, clientBar, leaveClient } = require("../page");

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
    ok(sorts.length === 5 && !sorts.includes("completeness"), "client view drops the completeness sort", sorts);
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
      ["in transit", shipped.model_id, /In transit|В пути/], ["in transit, new", "NV0001", /In transit|В пути/], ["sold out", gone.model_id, null],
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
    for (const l of ["en", "ru"]) {
      await page.evaluate((x) => setLang(x), l);
      for (const [name, id, word] of STATES) {
        await show(id);
        ok(!found(await read()).length, `client facts: ${name}, ${l}: no brand, reference, count, reason or internal word`, found(await read()));
        ok(word ? word.test(await page.textContent(".mp-stock .stock")) : await count(page, ".mp-stock") === 0, `client facts: ${name}, ${l}: its word`, await page.textContent(".mp-info"));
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
};
