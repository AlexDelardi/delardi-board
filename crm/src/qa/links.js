// The CRM's checks, the Catalogue's brand, the ticket button, and the ways to the other tools and back.
// Run by qa/test.js: node qa/test.js links
const { mock, BUILT, ROOT, PAGE_URL, check, setup, settled, drawerIdle, cardTab, norm, yes, no, cfInfo, kitQ } = require("./lib");

// does: DLD-0001's watch is stored as "Zz Old Label" and the Catalogue says Bulgari; its bracelet was sold through
// ticket ZZ-T-101; the other two lines have no ticket.
const TICKET_HREF = "../registry/#/ticket/0e0e0e0e-1111-4222-8333-444455556666";
// the page on the shared sign-in (ui/hub.js on), with the given tools map; every other address is refused
async function hubPage(browser, tools) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-GB" });
  const page = await ctx.newPage();
  const exp = new Date(Date.now() + 8 * 3600e3).toISOString();
  await ctx.addInitScript(([t, tl, e]) => { localStorage.setItem("delardi_session", JSON.stringify({ token: t, name: "Zz Rep A.", expires_at: e, tools: tl })); }, ["m".repeat(64), tools, exp]);
  await ctx.route(/.*/, (r) => r.abort());
  await ctx.route(PAGE_URL + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: BUILT }));
  await ctx.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "ok" });
    const body = JSON.parse(req.postData() || "{}"), fn = req.url().split("/").pop();
    const json = (status, data) => route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
    if (fn === "hub-api") return json(200, { ok: true, allowed: true, name: "Zz Rep A.", expires_at: exp, tools });
    const [status, data] = mock.handle(body);
    return json(status, data);
  });
  await page.goto(PAGE_URL + "?season=off");
  await settled(page);
  await page.evaluate(() => { location.hash = "#DLD-0001"; });
  await page.waitForSelector("#drawer .card-tabs");
  await cardTab(page, "purchases");
  await page.waitForSelector("#drawer .lines tbody tr");
  return { ctx, page };
}
async function brandTicketSuite(browser) {
  const P = "3.4-2: ";
  {
    const { ctx, page, calls, errors } = await setup(browser, { width: 1280, height: 800 });
    await ctx.route(/.*/, (r) => r.abort());   // nothing else leaves the page (the page's own routes come first)
    await settled(page);
    await page.evaluate(() => { location.hash = "#DLD-0001"; });
    await page.waitForSelector("#drawer .card-tabs");
    await cardTab(page, "overview");
    const chips = await page.$$eval("#drawer .brand-bars li", (ns) => ns.map((n) => n.querySelector(".bn").textContent.trim() + " " + n.querySelector(".amt").textContent.replace(/\s/g, " ")));
    check(P + "the overview's brand list sums by the Catalogue's brand", chips.some((c) => /^Bulgari 87 500 000$/.test(c)) && !chips.some((c) => /Zz Old Label/.test(c)), chips.join("|"));
    await cardTab(page, "purchases");
    const rollup = await page.$$eval("#drawer .rollups .rb tbody th", (ns) => ns.map((n) => n.textContent.trim()));
    check(P + "the brand totals are by the Catalogue's brand", rollup.includes("Bulgari") && rollup.includes("Messika") && !rollup.includes("Zz Old Label"), rollup.join("|"));
    const pchips = await page.$$eval("#drawer .pchips .qchip", (ns) => ns.map((n) => n.textContent.trim()));
    check(P + "the purchase chips too", pchips.includes("Bulgari · 1") && !pchips.some((c) => /Zz Old Label/.test(c)), pchips.join("|"));
    const watch = await page.$("#drawer .lines tbody tr:nth-child(2) .l1 b");
    check(P + "the line shows the Catalogue's brand, Colibri's label as its tooltip", (await watch.textContent()) === "Bulgari" && (await watch.getAttribute("title")) === "Colibri: Zz Old Label");
    check(P + "a line whose label agrees has no such tooltip", (await page.getAttribute("#drawer .lines tbody tr:first-child .l1 b", "title")) === null);
    // the chip filters the lines by the brand shown
    await page.click('#drawer .pchips .qchip:has-text("Bulgari")');
    check(P + "the Bulgari chip shows the watch", (await page.$$("#drawer .lines tbody tr")).length === 1 && /SERPENTI/.test(await page.textContent("#drawer .lines tbody tr")));
    await page.click('#drawer .pchips .qchip:has-text("All")');
    // the ticket button
    const tickets = await page.$$eval("#drawer .lines tbody tr", (ls) => ls.map((l) => { const a = l.querySelector("a.ticket-link"); return a ? [a.getAttribute("href"), a.textContent, a.getAttribute("aria-label"), a.getAttribute("target")] : null; }));
    check(P + "the line sold through a ticket has a button opening it in the Registry", JSON.stringify(tickets[0]) === JSON.stringify([TICKET_HREF, "Ticket", "Open ticket ZZ-T-101 in the Cash Registry", null]), JSON.stringify(tickets));
    check(P + "the lines without a ticket have none", tickets.length === 3 && tickets[1] === null && tickets[2] === null, JSON.stringify(tickets));
    const box = await page.$eval("#drawer a.ticket-link", (a) => { const r = a.getBoundingClientRect(), cs = getComputedStyle(a);
      return { w: r.width, h: r.height, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, color: cs.color, border: cs.borderTopColor, bg: cs.backgroundColor }; });
    check(P + "the button: 44 px at least, square, no shadow, navy on white as the kit's", box.h >= 44 && box.w >= 44 && box.radius === "0px" && box.shadow === "none"
      && box.color === "rgb(8, 41, 102)" && box.border === "rgb(8, 41, 102)" && box.bg === "rgb(255, 255, 255)", JSON.stringify(box));
    const pair = await page.$eval("#drawer .lines tbody tr:first-child .line-acts", (d) => { const c = d.querySelector(".cat-link").getBoundingClientRect(), t = d.querySelector(".ticket-link").getBoundingClientRect();
      return { ch: c.height, th: t.height, ctop: c.top, ttop: t.top, ctarget: d.querySelector(".cat-link").getAttribute("target") }; });
    check(P + "the catalogue's link beside it: 44 px, as tall and on the same line, the same tab", pair.ch >= 44 && Math.abs(pair.ch - pair.th) < 1
      && Math.abs(pair.ctop - pair.ttop) < 1 && pair.ctarget === null, JSON.stringify(pair));
    check(P + "the button in Russian", await page.evaluate(() => RU["Ticket"] === "Чек" && /^Открыть чек \{n\}/.test(RU["Open ticket {n} in the Cash Registry"])));
    // "bought brand X" from the insights: the list asks for the brand shown, and the old label finds nobody
    await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.cardId && !S.ov.length);
    await page.evaluate(() => drill({ brand: "Bulgari" }, "Bought Bulgari"));
    await settled(page);
    const n1 = await page.$$eval("table.clients tbody tr[data-id]", (rs) => rs.map((r) => r.dataset.id));
    check(P + "bought Bulgari: the list asks for the Catalogue's brand and finds its buyers", calls.filter((c) => c.action === "clients").pop().brand === "Bulgari" && n1.includes("DLD-0001"), n1.length);
    await page.evaluate(() => drill({ brand: "Zz Old Label" }, "Bought Zz Old Label"));
    await settled(page);
    check(P + "bought the old label: nobody", (await page.$$("table.clients tbody tr[data-id]")).length === 0);
    check(P + "no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // who may use the Registry (the shared sign-in's tools map, as the kit's menu greys a tool)
  {
    const { ctx, page } = await hubPage(browser, { crm: true, crm_edit: true, registry: true });
    const hrefs = await page.$$eval("#drawer a.ticket-link", (as) => as.map((a) => a.getAttribute("href")));
    check(P + "with the Registry right: the button", hrefs.length === 1 && hrefs[0] === TICKET_HREF, hrefs.join("|"));
    await ctx.close();
  }
  {
    const { ctx, page } = await hubPage(browser, { crm: true, crm_edit: true, registry: false });
    check(P + "without the Registry right: no button, the lines and the catalogue link stay", (await page.$$("#drawer a.ticket-link")).length === 0
      && (await page.$$("#drawer .lines tbody tr")).length === 3 && (await page.$$("#drawer .lines .cat-link")).length === 2);
    await ctx.close();
  }
}

// The client's page recomposed (13 Dec 2026, overview.js): the head as one band with the figures and the actions, the
// Overview in columns, the empty personal groups as one row of buttons, a phone's bar at the bottom. The mock's richest
// record (RICH: purchases over four brands, notes, contacts, Telegram, personal data in full) and its barest (BARE).
// ---- links to another tool's page and the way back (ui/back.js): the two halves, each against a blank stand-in for the other tool
async function crossToolSuite(browser) {
  const P = "cross-tool: ";
  const CAT = ROOT + "catalogue/", REG = ROOT + "registry/";
  const others = async (page) => { for (const u of [CAT, REG]) await page.route(u + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>other tool</title>" })); };
  const markNow = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
  const backText = async (page) => norm(await page.textContent("#card-back"));
  // leaving: the Catalogue and Ticket links of a purchase line
  {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await others(page);
    await settled(page);
    await page.evaluate(() => { location.hash = "#DLD-0001"; });
    await page.waitForSelector("#drawer .card-tabs");
    await cardTab(page, "purchases");
    await page.waitForSelector("#drawer .lines .cat-link");
    await page.evaluate(() => pref("crm_card_tab", "overview"));     // the remembered tab is another: the return must not lean on it
    const len = await page.evaluate(() => history.length);
    const catHref = await page.$eval("#drawer .lines .cat-link", (a) => a.href);
    await page.click("#drawer .lines .cat-link"); await page.waitForURL(catHref);
    let mark = await markNow(page);
    check(P + "the Catalogue link opens in the same tab and writes the mark", !!mark && mark.from === "crm" && mark.thing === "client" && mark.to === catHref && mark.len === len + 1 && mark.steps === 1, JSON.stringify(mark));
    const left = await page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back_left") || "null"));
    check(P + "the client and its tab are put aside for the return", !!left && left.keep.id === "DLD-0001" && left.keep.tab === "purchases" && /#DLD-0001$/.test(left.href), JSON.stringify(left));
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.cardId === "DLD-0001");
    await page.waitForSelector("#drawer .lines .cat-link");
    check(P + "Back from the Catalogue: the same client, on Purchases", (await page.evaluate(() => S.cardTab)) === "purchases" && /#DLD-0001$/.test(page.url())
      && (await page.getAttribute("#drawer .card-tab[data-tab=purchases]", "aria-selected")) === "true", page.url());
    check(P + "the returned page's own Back is the normal one", (await backText(page)) === "←Back" || (await backText(page)) === "← Back", await backText(page));
    // the same link again: the step ahead is replaced, the history is no longer, and the mark still fits what the other page will see
    await page.click("#drawer .lines .cat-link"); await page.waitForURL(catHref);
    mark = await markNow(page);
    const there = await page.evaluate(() => [history.length, document.referrer]);
    check(P + "the same link a second time: the mark fits the page it opens (history no longer than it says, the page left named)", !!mark && mark.to === catHref && there[0] <= mark.len
      && /#DLD-0001$/.test(mark.ref) && (!there[1] || there[1] === mark.ref.split("#")[0]), JSON.stringify([mark, there]));
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.cardId === "DLD-0001");
    await page.waitForSelector("#drawer .lines .cat-link");
    // a refresh of the client's page after that: the remembered tab again (what was put aside is used once)
    check(P + "what was put aside is used once", (await page.evaluate(() => sessionStorage.getItem("delardi_back_left"))) === null);
    // the ticket button, with a note typed: the question first
    await page.click("#drawer .add-note"); await page.waitForSelector("#note-text");
    await page.fill("#note-text", "Zz a note not saved");
    await cardTab(page, "purchases");                                // the note stays open beside the tabs
    await page.waitForSelector("#drawer .lines .ticket-link");
    const tkHref = await page.$eval("#drawer .lines .ticket-link", (a) => a.href);
    await page.evaluate(() => sessionStorage.removeItem("delardi_back"));
    await page.click("#drawer .lines .ticket-link");
    let q = await cfInfo(page).catch(() => null);
    check(P + "typing not saved: the Ticket button asks first", !!q && kitQ(q), JSON.stringify(q));
    if (q) await no(page);
    check(P + "Stay keeps the page and the note, and writes no mark", (await page.evaluate(() => S.cardId)) === "DLD-0001" && (await page.evaluate(() => S.edit && S.edit.note)) === "Zz a note not saved" && (await markNow(page)) === null);
    await page.click("#drawer .lines .ticket-link");
    q = await cfInfo(page).catch(() => null);
    if (q) await yes(page);
    await page.waitForURL(tkHref);
    mark = await markNow(page);
    check(P + "Leave follows the Ticket button with the mark", !!mark && mark.thing === "client" && mark.to === tkHref, JSON.stringify(mark));
    check(P + "leaving: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  // arriving: from a ticket, a piece, a model or a task
  {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await others(page);
    await settled(page);
    const TO = PAGE_URL + "?season=off#DLD-0003", FROM = REG + "#/ticket/zz";
    const arrive = async (thing) => {
      await page.goto(FROM);
      await page.evaluate(([to, thing]) => {
        if (thing) sessionStorage.setItem("delardi_back", JSON.stringify({ from: "registry", thing, steps: 1, to, len: history.length + 1, at: Date.now() }));
        else sessionStorage.removeItem("delardi_back");
        location.assign(to);
      }, [TO, thing]);
      await page.waitForURL(TO);
      await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.cardId === "DLD-0003");
      await drawerIdle(page);
    };
    await arrive("ticket");
    check(P + "opened from a ticket: Back says Back to ticket", /Back to ticket$/.test(await backText(page)), await backText(page));
    const box = await page.$eval("#card-back", (b) => { const r = b.getBoundingClientRect(); return [r.width, r.height, getComputedStyle(b).borderRadius, getComputedStyle(b).boxShadow]; });
    check(P + "the button is 44 px, square, no shadow", box[1] >= 44 && box[2] === "0px" && box[3] === "none", JSON.stringify(box));
    await page.evaluate(() => setLang("ru")); await drawerIdle(page);
    check(P + "Russian: «Назад к чеку»", /Назад к чеку$/.test(await backText(page)), await backText(page));
    await page.evaluate(() => setLang("en")); await drawerIdle(page);
    // another tab, and an empty form over the page: still the way back
    await cardTab(page, "history");
    check(P + "another tab of the same page keeps it", /Back to ticket$/.test(await backText(page)));
    await page.click("#drawer .add-note"); await page.waitForSelector("#note-text");
    await page.click("#card-back"); await page.waitForURL(FROM);
    check(P + "Back to ticket returns to the ticket, over the page's own steps", page.url() === FROM, page.url());
    // a refresh of the client's page: the ticket is still the page before
    await arrive("ticket");
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.cardId === "DLD-0003"); await drawerIdle(page);
    check(P + "after a refresh the way back is still there", /Back to ticket$/.test(await backText(page)), await backText(page));
    await page.click("#card-back"); await page.waitForURL(FROM);
    check(P + "and it still returns to the ticket", page.url() === FROM, page.url());
    // the second trip: the ticket still has the step ahead of it, so the same link replaces it and the history does not grow
    const len2 = await page.evaluate(() => history.length);
    await page.evaluate(([to, from, thing]) => {
        sessionStorage.setItem("delardi_back", JSON.stringify({ from, thing, steps: 1, to, len: history.length + 1, at: Date.now(), ref: location.href }));
        location.assign(to);
      }, [TO, "registry", "ticket"]);
    await page.waitForURL(TO);
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.cardId === "DLD-0003"); await drawerIdle(page);
    check(P + "the same link a second time (the history no longer): Back to ticket again", /Back to ticket$/.test(await backText(page)) && (await page.evaluate(() => history.length)) <= len2 + 1, await backText(page));
    await page.click("#card-back"); await page.waitForURL(FROM);
    check(P + "and the second trip returns to the ticket too", page.url() === FROM, page.url());
    // further inside the CRM: the list, then another client: the normal Back
    await arrive("piece");
    check(P + "opened from a piece: Back to piece", /Back to piece$/.test(await backText(page)), await backText(page));
    await page.goBack(); await page.waitForFunction(() => !S.cardId); await settled(page);
    await page.click('#list-host [data-id="DLD-0001"]'); await drawerIdle(page);
    check(P + "another client opened from the list has the normal Back", /^←\s?Back$/.test(await backText(page)), await backText(page));
    await page.click("#card-back"); await page.waitForFunction(() => !S.cardId);
    check(P + "which goes to the list", new URL(page.url()).pathname.endsWith("/crm/") && !/#/.test(page.url()), page.url());
    // no mark: a link, a bookmark
    await arrive(null);
    check(P + "opened with no mark: the normal Back", /^←\s?Back$/.test(await backText(page)), await backText(page));
    await page.click("#card-back"); await page.waitForFunction(() => !S.cardId);
    check(P + "the normal Back goes to the list, not out of the CRM", new URL(page.url()).pathname.endsWith("/crm/"), page.url());
    // a mark that does not fit (another client) is thrown away
    await page.goto(FROM);
    await page.evaluate((to) => { sessionStorage.setItem("delardi_back", JSON.stringify({ from: "registry", thing: "ticket", steps: 1, to: to.replace("DLD-0003", "DLD-0001"), len: history.length + 1, at: Date.now() })); location.assign(to); }, TO);
    await page.waitForURL(TO); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.cardId === "DLD-0003"); await drawerIdle(page);
    check(P + "a mark for another client: the normal Back, and the mark is gone", /^←\s?Back$/.test(await backText(page)) && (await markNow(page)) === null, await backText(page));
    check(P + "arriving: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
}

module.exports = async (run, browser) => {
  // 3.4-2: the Catalogue's brand on the card and in the filter; the ticket button and who sees it
  await run("links brand and ticket", () => brandTicketSuite(browser));
  await run("links between tools", () => crossToolSuite(browser));
};
