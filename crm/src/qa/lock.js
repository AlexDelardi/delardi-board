// The CRM's checks, the sign-in on the home page, the lock, a session the service refuses, and the first look at the page.
// Run by qa/test.js: node qa/test.js lock
const { fs, path, mock, os, openPanel, BUILT, gates, handedOver, ROOT, PAGE_URL, API, check, setup, settled, cardTab } = require("./lib");

module.exports = async (run, browser) => {
  // --------------------------- opened on the home page's sign-in (ui/hub.js)
  // The page that works must stay open: its lock card function runs on every redraw, and handing an open page to
  // the home page signed the person out the moment the list was drawn (live, 25 Nov 2026).
  await run("lock 1: opened on the home page's sign-in", async () => {
    const raw = fs.readFileSync(path.join(__dirname, "..", "..", "index.html"), "utf8");
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-GB" });
    const page = await ctx.newPage();
    const hub = [], api = [];
    await ctx.addInitScript((t) => { localStorage.setItem("delardi_session", JSON.stringify({ token: t, name: "Zz Rep A.", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { crm: true, crm_edit: true } })); }, "m".repeat(64));
    await page.route(PAGE_URL + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: raw }));
    await page.route(ROOT, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>landing</p>" }));
    await page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "ok" });
      const body = JSON.parse(req.postData() || "{}"), fn = req.url().split("/").pop();
      const json = (status, data) => route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
      if (fn === "hub-api") { hub.push(body.action); return json(200, { ok: true, allowed: true, name: "Zz Rep A.", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { crm: true, crm_edit: true } }); }
      api.push(body.action);
      const [status, data] = mock.handle(body);
      return json(status, data);
    });
    await page.goto(PAGE_URL + "?season=off");
    await settled(page);
    await page.waitForTimeout(600);
    check("single sign-in: the page opens on the shared session and stays open", page.url().startsWith(PAGE_URL) && !(await page.$("#gate")) && !(await page.$("#hub-cover")) && (await page.locator("#list-host tbody tr").count()) > 0, page.url());
    check("single sign-in: it asks the home page only to log the visit, never who it is or to lock", hub.join(",") === "open", hub.join(","));
    await page.evaluate(() => renderAll()); await page.waitForTimeout(700);
    check("single sign-in: still open after the list is redrawn", page.url().startsWith(PAGE_URL) && !(await page.$("#hub-cover")) && hub.join(",") === "open", hub.join(","));
    await ctx.close();
  });

  // ---------- the API refuses the session while a client card is open: the home page gets the place as `at`
  await run("lock 2: the API refuses the session while a client card is open", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-GB" });
    const page = await ctx.newPage();
    let refuse = false;
    const sent = [];
    page.on("request", (rq) => { if (/[?&]next=/.test(rq.url())) sent.push(rq.url()); });
    await ctx.addInitScript((t) => { localStorage.setItem("delardi_session", JSON.stringify({ token: t, name: "Zz Rep A.", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { crm: true, crm_edit: true } })); }, "m".repeat(64));
    await page.route(PAGE_URL + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: BUILT }));
    await page.route(ROOT + "?*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>landing</p>" }));
    await page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "ok" });
      const body = JSON.parse(req.postData() || "{}"), fn = req.url().split("/").pop();
      const json = (status, data) => route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
      if (fn === "hub-api") return json(200, { ok: true, allowed: true, name: "Zz Rep A.", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { crm: true, crm_edit: true } });
      if (refuse) return json(401, { error: "That session is not valid. Enter your passcode again." });
      const [status, data] = mock.handle(body);
      return json(status, data);
    });
    await page.goto(PAGE_URL + "?season=off");
    await settled(page);
    await page.evaluate(() => { location.hash = "#DLD-0001"; });
    await page.waitForSelector("#drawer .card-tabs");
    refuse = true;
    await page.evaluate(() => loadList());
    await page.waitForURL((u) => u.href.startsWith(ROOT + "?next=crm"), { timeout: 8000 }).catch(() => {});
    check("gate: a 401 from the CRM's own API hands over to the home page with the open card as `at`", sent.length >= 1 && sent[0] === ROOT + "?next=crm" && page.url() === ROOT + "?next=crm#at=%23DLD-0001", sent.join(" | ") + " / " + page.url());
    await ctx.close();
  });

  // ---------- the Lock button with a client card open: the home page gets no place
  await run("lock 3: the Lock button with a client card open", async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-GB" });
    const page = await ctx.newPage();
    let refuse = false;
    const sent = [];
    page.on("request", (rq) => { if (/[?&]next=/.test(rq.url())) sent.push(rq.url()); });
    await ctx.addInitScript((t) => { localStorage.setItem("delardi_session", JSON.stringify({ token: t, name: "Zz Rep A.", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { crm: true, crm_edit: true } })); }, "m".repeat(64));
    await page.route(PAGE_URL + "**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: BUILT }));
    await page.route(ROOT + "?*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>landing</p>" }));
    await page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "ok" });
      const body = JSON.parse(req.postData() || "{}"), fn = req.url().split("/").pop();
      const json = (status, data) => route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
      if (fn === "hub-api") return json(200, { ok: true, allowed: true, name: "Zz Rep A.", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { crm: true, crm_edit: true } });
      if (refuse) return json(401, { error: "That session is not valid. Enter your passcode again." });
      const [status, data] = mock.handle(body);
      return json(status, data);
    });
    await page.goto(PAGE_URL + "?season=off");
    await settled(page);
    await page.evaluate(() => { location.hash = "#DLD-0001"; });
    await page.waitForSelector("#drawer .card-tabs");
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());   // the open card's drawer covers the header
    await page.waitForURL((u) => u.href.startsWith(ROOT + "?next=crm"), { timeout: 8000 }).catch(() => {});
    check("gate: pressing Lock with a client card open hands over to the home page without the card as `at`", sent.length >= 1 && sent.every((u) => u === ROOT + "?next=crm") && page.url() === ROOT + "?next=crm", sent.join(" | ") + " / " + page.url());
    await ctx.close();
  });

  // ------------------------------------------------ no passcode card of its own
  await run("lock 4: no passcode card of its own", async () => {
    const out = await setup(browser, { width: 1280, height: 800 }, { login: false });
    await handedOver(out.page);
    check("gate: no session: the page hands over to the home page's sign-in, asking the API nothing", (await gates(out.page)).join() === "crm" && out.calls.length === 0);
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await out.page.$("#gate")) && !(await out.page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !out.calls.some((c) => c.action === "unlock"));
    await out.ctx.close();
    const on = await setup(browser, { width: 1280, height: 800 });
    await settled(on.page);
    check("gate: with a session the page is open and has not handed over", !(await gates(on.page)).length && !(await on.page.$("#gate")));
    await on.page.evaluate(() => lockNow());
    await handedOver(on.page);
    check("gate: Lock drops the session and hands over, nothing of the clients stays", (await gates(on.page)).join() === "crm" && await on.page.evaluate(() => S.session === null && S.ref === null && !localStorage.getItem("crm_session")));
    await on.ctx.close();
    // the API refuses the session: signed out, handed over
    const gone = await setup(browser, { width: 1280, height: 800 });
    await settled(gone.page);
    await gone.page.evaluate(() => { S.session.token = "x".repeat(64); return loadList(); }).catch(() => {});
    await handedOver(gone.page);
    check("gate: a session the API refuses (401) ends at the home page's sign-in", (await gates(gone.page)).join() === "crm" && await gone.page.evaluate(() => S.session === null && S.locked));
    await gone.ctx.close();
  });

  // ------------------------------------------------ the page still works
  await run("lock 5: the page still works", async () => {
    const { ctx, page, calls, errors } = await setup(browser, { width: 1440, height: 900 });
    await settled(page);
    check("list: rows and the count", (await page.$$("table.clients tbody tr")).length > 5 && /of 48/.test(await page.textContent(".listbar")));
    check("list: nine column headings", (await page.$$("table.clients thead th")).length === 9);
    await openPanel(page);
    const names = await page.$$eval("#filters select[data-key=owner] option", (os) => os.map((o) => o.textContent));
    await page.keyboard.press("Escape");
    check("names: the owner filter offers people, not labels", names.includes("Zz Rep A.") && names.includes("Zz Rep B.") && !names.some((n) => /Sales rep/.test(n)), names.join("|"));
    check("names: a former seller is marked as left", names.some((n) => /Zz Former 4 \(left\)/.test(n)), names.join("|"));
    const row = await page.textContent("table.clients tbody tr:first-child");
    check("names: the list shows the owner by name", /Zz Rep|Shared/.test(row), row);
    // the card
    await page.evaluate(() => { location.hash = "#DLD-0001"; });
    await page.waitForSelector("#drawer .card-tabs");
    await cardTab(page, "overview");
    const card = await page.textContent("#drawer .drawer-body");
    check("card: phone, owner and the notes and contacts", card.includes("+998 90 123 00 00") && card.includes("Zz Rep A.") && card.includes("Notes and contacts"), card.slice(0, 200));
    check("card: personal data", card.includes("Ring 16.5") && card.includes("Wedding anniversary"));
    await cardTab(page, "purchases");
    const links = await page.$$eval("#drawer .lines .cat-link", (ns) => ns.map((n) => [n.getAttribute("href"), n.getAttribute("target")]));
    check("purchases: a line in the catalogue links to its model in the colour sold", links.some(([h, t]) => h === "../catalogue/#/model/Q0006?v=Q0006-WG" && t === null), JSON.stringify(links));
    check("purchases: the catalogue's link opens in the same tab, as the ticket's button does", links.every(([, t]) => t === null), JSON.stringify(links));
    check("purchases: a model without a colour links to the model", links.some(([h]) => h === "../catalogue/#/model/Q0010"), JSON.stringify(links));
    const firstLine = await page.textContent("#drawer .lines tbody tr:first-child");
    check("purchases: a catalogue line shows the catalogue's name", firstLine.includes("Aurelle Rivière bracelet, white gold"), firstLine);
    check("purchases: and its thumbnail", (await page.getAttribute("#drawer .lines tbody tr:first-child img.thumb", "src") || "").endsWith("/Q0006/Q0006-WG/1-400.webp"));
    check("purchases: Colibri's text stays as the tooltip", (await page.getAttribute("#drawer .lines tbody tr:first-child .item", "title") || "").startsWith("Colibri: "));
    check("purchases: a line the catalogue cannot name keeps Colibri's text", (await page.textContent("#drawer .lines tbody tr:nth-child(2) .item")).includes("SERPENTI"));
    check("purchases: a line not in the catalogue has no link", links.length === (await page.$$eval("#drawer .lines tbody tr", (ns) => ns.length)) - 1, links.length);
    await cardTab(page, "cleanup");
    const det = (await page.textContent("#drawer table.compare")).replace(/\s+/g, " ");
    check("card: details hold one value for each field, with no sources beside them",
      (await page.$$eval("#drawer table.compare tbody tr", (rs) => rs.map((r) => r.dataset.row).join(","))) === "name,phone,gender,dob"
      && !(await page.$("#drawer table.compare thead")) && !/Colibri|Questionnaire|differ|to confirm/.test(det), det);
    check("card: the tab is Details and the clean-up steps are gone", (await page.textContent('#drawer .card-tab[data-tab="cleanup"]')).trim() === "Details"
      && !/Mark as checked|Accept single-source|Possible duplicate|Different people/.test(await page.textContent("#drawer")));   // "Set aside…" is back for a client with purchases (3.4-4)
    await page.click('#drawer table.compare button[data-field="name"]');
    await page.waitForSelector("#fe-other");
    check("card: a field is edited in place, starting from what is there", (await page.inputValue("#fe-other")).length > 0 && !(await page.$('input[name="fe-src"]'))
      && /How do you know\?/.test(await page.textContent("#drawer form.editor")));
    await page.fill("#fe-other", "Zz Corrected Name");
    await page.click('input[name="fe-basis"][value="client"]');
    await page.click("#drawer form.editor button[type=submit]");
    await page.waitForFunction(() => !document.querySelector("#fe-other"));
    check("card: saving sends the one value", calls.some((c) => c.action === "resolve_field" && c.field === "name" && c.source === "value" && c.value === "Zz Corrected Name" && c.basis === "client"));
    check("card: merging is offered as a deliberate step", /Merge with another record/.test(await page.textContent("#drawer .dups")));
    await page.keyboard.press("Escape");
    check("no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
