// The CRM's checks, reservations: the tab on a client's page (what is reserved now, what was before and how it ended),
// the record that cannot be deleted, the Cockpit's "Reservations ending", and a service that does not give them yet.
// Run by qa/test.js: node qa/test.js reservations
const { mock, PAGE_URL, check, setup, drawerIdle, cardTab, noHScroll, norm, measure } = require("./lib");
const RICH = mock.RICH_ID, BARE = mock.BARE_ID;
const HELD = "A piece is reserved for this client, so the record cannot be deleted. Put the piece back in stock first.";

const openIt = async (page, id) => { await page.waitForFunction(() => typeof S !== "undefined" && !S.loading && !S.locked); await page.evaluate((x) => openCard(x), id); await page.waitForFunction((x) => S.cardId === x && S.card, id); await drawerIdle(page); };
const cells = (page, sel) => page.$$eval(sel + " tbody tr", (rows) => rows.map((r) => [...r.children].map((c) => c.textContent.replace(/\s+/g, " ").trim())));

module.exports = async (run, browser) => {
  await run("reservations: the tab", async () => {
    const P = "reservations: ";
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await openIt(page, RICH);
    const tabs = await page.$$eval("#drawer .card-tab", (n) => n.map((x) => x.dataset.tab).join());
    check(P + "the tab stands after Purchases, with the number reserved now", tabs === "overview,purchases,reservations,cleanup,history" && norm(await page.textContent('#drawer .card-tab[data-tab=reservations]')) === "Reservations3", tabs);
    await cardTab(page, "reservations");
    const now = await cells(page, "#drawer .reserved-now"), before = await cells(page, "#drawer .reserved-before");
    check(P + "now: the piece, its number and size, the past day said so, who and when, the note, the price", now.length === 3 && /Aurelle Rivière bracelet, white gold.*Zz Aurelle · ZZ-701 · Size 17/.test(now[0][0])
      && /its day has passed/.test(now[0][1]) && /^Zz Rep A\.|^Sales/.test(now[0][2]) && /, \d+ \w+ 20\d\d$/.test(now[0][2]) && now[0][3] === "Zz will decide with her husband" && now[0][4] === "48 200 000", JSON.stringify(now[0]));
    check(P + "now: a day to come says how far it is", /in 3 days/.test(now[1][1]) && !/passed/.test(now[1][1]), now[1][1]);
    check(P + "now: a piece the Catalogue does not know, with no day, note, price or name", /ZZ-703/.test(now[2][0]) && now[2][1] === "no date" && now[2].slice(3).every((x) => x === ""), JSON.stringify(now[2]));
    check(P + "before: how each ended", JSON.stringify(before.map((r) => [r[1], r[3]])) === JSON.stringify([["12 – 15 Nov 2026", "Bought, 15 Nov 2026"], ["28 Oct – 3 Nov 2026", "Put back in stock, 3 Nov 2026"], ["4 Oct 2026", "No longer for this client, 4 Oct 2026"]]), JSON.stringify(before));
    const links = (sel) => page.$$eval(sel + " tbody tr", (rows) => rows.map((r) => [...r.querySelectorAll("a")].map((a) => new URL(a.href).pathname.split("/").slice(-2)[0] + new URL(a.href).hash).join(" ")));
    const l1 = await links("#drawer .reserved-now"), l2 = await links("#drawer .reserved-before");
    check(P + "the links: the Catalogue where it knows the piece, the ticket where it was bought", /catalogue#\/model\/Q0006/.test(l1[0]) && l1[2] === "" && /catalogue#.* registry#\/ticket\//.test(l2[0]) && !/ticket/.test(l2[1]), JSON.stringify([l1, l2]));
    await page.evaluate(() => setLang("ru"));
    const ru = await page.textContent("#card-panel");
    check(P + "in Russian", /В резерве сейчас/.test(ru) && /срок прошёл/.test(ru) && /Возвращено в наличие, 3 ноя/.test(ru) && /Больше не для этого клиента/.test(ru) && !/[A-Za-z]{4,} (?:in|for|date)\b/.test(ru), ru.slice(0, 400));
    await page.evaluate(() => { setLang("en"); toggleDiscreet(); });
    check(P + "amounts hidden: no price", !/48.200.000/.test(await page.textContent("#card-panel")) && /•••/.test(await page.textContent("#card-panel")));
    await page.evaluate(() => toggleDiscreet());
    await openIt(page, BARE); await cardTab(page, "reservations");
    check(P + "none: said so, with the way to make one, and no number on the tab", /Nothing is reserved for this client\. A piece is reserved on its page in the Catalogue\./.test(await page.textContent("#card-panel")) && !(await page.$("#drawer .reserved-before")) && !(await page.$('#drawer .card-tab[data-tab=reservations] .badge')));
    check(P + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("reservations: the tab at every width", async () => {
    for (const [w, h, touch] of [[390, 844, true], [768, 1024, true], [1024, 768, true], [1280, 900, false]]) {
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch });
      await openIt(page, RICH); await cardTab(page, "reservations");
      const m = await measure(page, "#card-panel");
      check("reservations " + w + ": nothing wider than the page, every target 44 px, no small text", (await noHScroll(page)) && !m.small.length && !m.tiny.length && !errors.length, JSON.stringify([m, errors]));
      await ctx.close();
    }
  });
  await run("reservations: the record cannot be deleted", async () => {
    const P = "reservations, delete: ";
    mock.RESERVED[BARE] = { now: [{ ...mock.RESERVED[RICH].now[0] }], before: [] };
    try {
      const { ctx, page, calls } = await setup(browser, { width: 1280, height: 900 });
      await openIt(page, BARE); await cardTab(page, "cleanup");
      check(P + "no Delete, why, and Set aside is offered", !(await page.$('#drawer .review [data-act="delete"]')) && (await page.textContent("#drawer .review .no-delete")) === HELD && (await page.isVisible('#drawer .review [data-act="set-aside"]')));
      await page.evaluate(() => setLang("ru"));
      await page.evaluate(() => act("set_state", { state: "deleted", reason: "Zz" })); await page.waitForSelector("#drawer .review .form-err");
      check(P + "the database's refusal, from a page left open, reads in Russian", calls.some((c) => c.action === "set_state") && /зарезервировано изделие/.test(await page.textContent("#drawer .review .form-err")), await page.textContent("#drawer .review .form-err"));
      await ctx.close();
    } finally { delete mock.RESERVED[BARE]; }
  });
  await run("reservations: the Cockpit", async () => {
    const P = "reservations, Cockpit: ";
    const { ctx, page, errors } = await setup(browser, { width: 1500, height: 900 }, { pass: "rep", view: "cockpit" });
    await page.waitForSelector("#ck-reservations");
    const rows = await cells(page, "#ck-reservations");
    check(P + "the client, the day and the piece", rows.length === 2 && /4 days ago/.test(rows[0][1]) && /today/.test(rows[1][1]) && /Zz Aurelle · ZZ-708 · Size 54/.test(rows[0][2]), JSON.stringify(rows));
    const over = await page.evaluate(() => { const r = [...document.querySelectorAll(".ck-grid > *")].map((n) => n.getBoundingClientRect()); return r.some((a, i) => r.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); });
    check(P + "no two cards over each other", !over);
    await page.click("#ck-reservations tbody tr"); await page.waitForFunction(() => S.cardId && S.card);
    check(P + "a row opens the client on Reservations", (await page.evaluate(() => S.cardTab)) === "reservations" && !errors.length, errors.join());
    await ctx.close();
  });
  await run("reservations: a service from before", async () => {
    const P = "reservations, an older service: ";
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { login: false });
    await page.route("**/functions/v1/**", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      const body = JSON.parse(route.request().postData() || "{}"), [status, d] = mock.handle(body), out = { ...d }; delete out.reservations;
      return route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(out) });
    });
    await page.evaluate(([k, v]) => { localStorage.setItem(k, v); localStorage.setItem("crm_card_tab", "reservations"); }, ["crm_session", JSON.stringify(mock.signIn("rep"))]);
    await page.goto(PAGE_URL + "?season=off&view=cockpit"); await page.waitForSelector("#ck-dates");
    check(P + "no card in the Cockpit", !(await page.$("#ck-reservations")));
    await page.evaluate((id) => { S.cardTab = "reservations"; openCard(id); }, RICH); await page.waitForFunction(() => S.card); await drawerIdle(page);
    check(P + "no tab, and the page opens on the Overview", !(await page.$('#drawer .card-tab[data-tab=reservations]')) && (await page.evaluate(() => S.cardTab)) === "overview" && !!(await page.$("#drawer .card-tab[aria-selected=true]")) && !errors.length, errors.join());
    await ctx.close();
  });
};
