// A reservation for a client of the CRM: Find client in the Reserve window, + New client, Change, the name on the piece.
//   node qa/test.js reserve
const { ok, open, unlock, count, settle, setLangUI, PAGE, setHeld, setPieces, pieceAt } = require("../page");
const { setCrm, crmLog, crmGate, crmClient } = require("../crm");

const day = (n) => new Date(Date.now() + (5 + 24 * n) * 3600e3).toISOString().slice(0, 10);   // Tashkent's day
const PRIVATE = /Zz Соколов|DLD-000|Zz likes|crm-token|Zz Pieces Client/;

module.exports = async (browser) => {
  const start = async (opts, o, crm) => {
    setHeld("new"); setPieces(true, { change: true, ...o }); setCrm(crm === undefined ? { can_edit: true } : crm);
    const x = await open(browser, opts); await unlock(x.page);
    x.mp = async (id) => { await x.page.goto(PAGE + "#/model/" + id); await x.page.waitForFunction((k) => S.model && S.model.id === k && S.model.data, id); await x.page.waitForSelector(".mp-stock"); };
    x.again = async (id) => { await x.mp("HD0001"); await x.mp(id); };
    x.row = () => x.page.$eval(".piece", (n) => n.innerText.replace(/\s*\n\s*/g, "|"));
    x.sent = () => x.log.filter((b) => b.action === "set_piece_state").map(({ action: _a, token: _t, ...b }) => b);
    x.gone = () => x.page.waitForFunction(() => !document.querySelector("#layer .panel"));
    x.reserve = async () => { await x.page.click(".piece button:has-text('Reserve')"); await x.page.waitForSelector(".piece-form"); };
    x.find = async (q) => { await x.page.click("#pc-find"); await x.page.waitForSelector("#client-panel"); if (q) { await x.page.fill("#client-q", q); await x.page.waitForSelector("#client-results .cl-row"); } };
    x.choose = async (q) => { await x.find(q); await x.page.click("#client-results .cl-row"); await x.page.waitForSelector("#use-client"); await x.page.click("#use-client"); await x.page.waitForFunction(() => !document.querySelector("#client-panel")); };
    x.save = async () => { await x.page.click(".piece-form footer .btn.primary"); await x.gone(); };
    x.leave = async () => { await x.page.waitForSelector(".kit-dlg"); await x.page.waitForTimeout(400); await x.page.click(".kit-dlg button:has-text('Leave')"); };   // the kit takes no tap in the first moment
    x.focus = () => x.page.evaluate(() => document.activeElement.id || document.activeElement.textContent);
    x.said = (sel) => x.page.$eval(sel, (n) => n.innerText.replace(/\s*\n\s*/g, "|"));
    return x;
  };

  // ------------------------------------------------ find, choose, save, and the name on the piece
  {
    const x = await start(), { page, errors } = x;
    await x.mp("HD0005");
    ok(crmLog.length === 0, "the Catalogue asks the CRM nothing until Find client is opened", crmLog);
    await x.reserve();
    ok(await count(page, "#pc-client") === 0 && (await x.said("#pc-slot")) === "Find client", "reserve: Find client in place of the typed reference", await x.said("#pc-slot"));
    await x.find("DLD-0002");
    ok((await page.textContent("#cp-title")) === "Client for this reservation" && (await page.textContent("#panel-no-client")) === "No client" && await count(page, "#new-client") === 1, "the panel: its name, No client, + New client");
    await page.click("#client-results .cl-row"); await page.waitForSelector("#client-card");
    const c = await page.innerText("#client-card");
    ok(/Zz Соколова Мария/.test(c) && /Zz Rep A\./.test(c) && /31.500.000 so'm/.test(c) && /likes sapphires/.test(c) && /5 Jun 2015/.test(c) && await count(page, "#client-card a, #client-card button") === 0, "the card: who it is, who looks after them, what they bought; no way out of an unsaved form", c);
    ok(await x.focus() === "DLD-0002" || /Соколова/.test(await x.focus()), "the focus stays on the client chosen", await x.focus());
    await page.click("#use-client"); await page.waitForFunction(() => !document.querySelector("#client-panel"));
    ok((await x.said("#pc-slot")) === "Zz Соколова Мария|DLD-0002|Change client|No client" && await x.focus() === "pc-find", "chosen: the name and the reference, and the ways to change that", [await x.said("#pc-slot"), await x.focus()]);
    await page.click("#pc-nobody"); ok((await x.said("#pc-slot")) === "Find client" && await x.focus() === "pc-find", "No client takes it off");
    await x.choose("соколов игорь"); ok((await x.said("#pc-slot")).startsWith("Zz Соколов Игорь|DLD-0003"), "by the name");
    await x.find(); await page.click("#panel-no-client"); await settle(page); ok((await x.said("#pc-slot")) === "Find client", "No client in the panel too");
    await x.choose("DLD-0002"); await page.fill("#pc-note", "Zz thinks"); await x.save();
    const s = x.sent().at(-1); ok(s.client === "DLD-0002" && s.state === "reserved" && s.from === "in_stock" && s.until === day(3), "what is sent: the reference, not the name", s);
    await page.waitForSelector(".p-client");
    const a = await page.$eval(".p-client", (n) => [n.textContent, n.getAttribute("href"), n.parentNode.textContent]);
    ok(a[0] === "Zz Соколова Мария" && a[1] === "../crm/#DLD-0002" && a[2] === "For Zz Соколова Мария", "the piece says for whom, a link to their page in the CRM", a);

    // ---- Change
    ok((await x.row()).endsWith("Change|Back in stock"), "a reserved piece: Change before Back in stock", await x.row());
    await page.click(".piece button:has-text('Change')"); await page.waitForSelector(".piece-form");
    ok((await page.textContent(".piece-form h2")) === "Change the reservation" && await page.inputValue("#pc-until") === day(3) && await page.inputValue("#pc-note") === "Zz thinks" && (await x.said("#pc-slot")).startsWith("Zz Соколова Мария|DLD-0002")
      && (await page.textContent(".piece-form footer .primary")) === "Save", "change: starts from what the piece says");
    const n = x.sent().length; await x.save(); ok(x.sent().length === n, "change: nothing different, nothing sent");
    await page.click(".piece button:has-text('Change')"); await page.fill("#pc-until", day(8)); await page.keyboard.press("Escape"); await page.waitForSelector(".kit-dlg"); await page.click("button:has-text('Stay')"); await settle(page);
    const seen = pieceAt("HS-7").since; await x.choose("DLD-0003"); await x.save();
    ok(JSON.stringify(x.sent().at(-1)) === JSON.stringify({ piece_id: s.piece_id, from: "reserved", since: seen, state: "reserved", until: day(8), client: "DLD-0003", note: "Zz thinks" }), "change: another day and client, the note as it was", x.sent().at(-1));
    ok((await page.textContent("#toast")) === "The reservation is changed.", "change: said when done");
    await page.waitForFunction(() => /Игорь/.test(document.querySelector(".piece").innerText));
    // a day gone by stays when only the note changes; a new one gone by is refused
    pieceAt("HS-7").until = day(-4); await x.again("HD0005"); await page.click(".piece button:has-text('Change')"); await page.fill("#pc-note", "Zz called"); await x.save();
    ok(x.sent().at(-1).until === day(-4) && x.sent().at(-1).note === "Zz called", "change: past its day, only the note", x.sent().at(-1));
    await page.waitForFunction(() => /called/.test(document.querySelector(".piece").innerText)); await page.click(".piece button:has-text('Change')"); await page.fill("#pc-until", day(-1)); await page.click(".piece-form footer .btn.primary"); await settle(page);
    ok((await page.textContent("#pc-until-err")) === "The date is in the past.", "change: a new day gone by is refused");
    await page.fill("#pc-until", day(2)); Object.assign(pieceAt("HS-7"), { since: "sz", note: "Zz colleague" }); await page.click(".piece-form footer .btn.primary"); await page.waitForSelector(".piece-form .err-panel");
    ok(/changed meanwhile/.test(await page.textContent(".err-panel")), "change: a colleague was first: said so");
    await page.keyboard.press("Escape"); await x.leave(); await x.gone();
    ok(!errors.length, "find and change: no script errors", errors); await x.ctx.close();
  }

  // ------------------------------------------------ + New client
  {
    const x = await start(), { page, errors } = x;
    await x.mp("HD0005"); await x.reserve(); await x.find(); await page.click("#new-client"); await page.waitForSelector("#addwrap");
    ok(await x.focus() === "add-name" && (await page.textContent("#add-ok")) === "Add client", "new client: the CRM's own form");
    await page.waitForFunction(() => document.querySelectorAll("#add-owner option").length === 3 || document.querySelector("#add-owner").options.length > 1);
    await page.click("#add-ok"); ok(/at least two letters/.test(await page.textContent("#addwrap")) && !crmLog.some((b) => b.action === "client_add"), "new client: a name is needed");
    await page.fill("#add-name", "Zz Новый Клиент"); await page.keyboard.press("Escape"); await page.waitForSelector(".kit-dlg"); await page.click("button:has-text('Stay')"); await settle(page);
    ok(await page.inputValue("#add-name") === "Zz Новый Клиент", "new client: Escape asks first, Stay keeps it");
    await page.click("#add-ok"); await page.waitForFunction(() => !document.querySelector("#addwrap") && !document.querySelector("#client-panel")); await page.waitForSelector("#pc-chip .cid");
    ok((await x.said("#pc-slot")).startsWith("Zz Новый Клиент|PRS-9002"), "new client: saved, and on the reservation", await x.said("#pc-slot"));
    await x.save(); ok(x.sent().at(-1).client === "PRS-9002", "new client: sent with the reservation");
    // already on file: the one on file goes on the reservation
    await page.waitForSelector(".p-client"); await page.click(".piece button:has-text('Change')"); await x.find(); await page.click("#new-client"); await page.fill("#add-name", "Zz Соколова Мария"); await page.click("#add-ok"); await page.waitForSelector("[data-act=add-force]");
    await page.click("#addwrap .actions [data-open=DLD-0002]"); await x.leave(); await page.waitForFunction(() => /Соколова/.test(document.querySelector("#pc-slot").innerText));
    ok((await x.said("#pc-slot")).startsWith("Zz Соколова Мария|DLD-0002") && await count(page, "#client-panel") === 0, "new client: already on file, that one is chosen");
    // already on file, but a deleted record: it does not stay on the reservation
    crmClient("DLD-0002").record_state = "deleted";
    await page.click("#pc-nobody"); await x.find(); await page.click("#new-client"); await page.fill("#add-name", "Zz Соколова Мария"); await page.click("#add-ok"); await page.waitForSelector("[data-act=add-force]");
    await page.click("#addwrap .actions [data-open=DLD-0002]"); await x.leave(); await page.waitForFunction(() => /is deleted in the CRM/.test(document.body.innerText));
    ok(await count(page, "#pc-chip") === 0 && (await page.textContent("#pc-find")) === "Find client", "new client: a deleted record on file is said so and not kept");
    ok(!errors.length, "new client: no script errors", errors); await x.ctx.close();
  }
  // whose client it is: the person's own, also when the CRM says late who that is, or only the second time
  for (const [how, sure] of [["late", true], ["not the first time", false]]) {
    const x = await start(), { page } = x; let answer; const held = new Promise((r) => { answer = r; });
    crmGate.ref = () => held;
    await x.mp("HD0005"); await x.reserve(); await x.find();
    if (!sure) { answer(false); await settle(page); }
    await page.click("#new-client"); await page.waitForSelector("#addwrap"); await page.fill("#add-name", "Zz Поздний");
    if (sure) { ok((await page.inputValue("#add-owner")) === "Shared (store)", "new client, the reference " + how + ": the shared list until then"); answer(true); }
    await page.waitForFunction(() => document.querySelector("#add-owner").options.length === 3);
    ok((await page.inputValue("#add-owner")) === "Zz Rep A." && (await page.inputValue("#add-name")) === "Zz Поздний" && await x.focus() === "add-name", "new client, the reference " + how + ": the person's own, what was typed stays");
    await page.click("#add-ok"); await page.waitForSelector("#pc-chip .cid");
    ok(crmLog.find((b) => b.action === "client_add").owner === "Zz Rep A.", "new client, the reference " + how + ": saved as the person's own"); await x.ctx.close();
  }
  // the session ends on a search of a form that is closed by then: the next form still takes the reference
  {
    const x = await start(), { page } = x; let go; const held = new Promise((r) => { go = r; });
    await x.mp("HD0005"); await x.reserve(); await x.find(); await settle(page);
    crmGate.answer = [401, "Your session has expired."]; crmGate.hold = held; await page.fill("#client-q", "сок"); await page.waitForTimeout(500);
    await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("#client-panel")); await page.keyboard.press("Escape"); await x.gone();
    await x.reserve(); crmGate.hold = null; go(); await settle(page); await page.waitForTimeout(200);
    if (await count(page, "#pc-find")) await page.click("#pc-find");
    await page.waitForSelector("#pc-client");
    ok(await x.focus() === "pc-client" || await count(page, "#pc-client") === 1, "a session that ended behind the form: the reference is typed"); await x.ctx.close();
  }

  // ------------------------------------------------ Back, client view, lock: nothing of a client stays
  {
    const x = await start({ viewport: { width: 390, height: 844 }, touch: true, mobile: true }), { page, errors } = x;
    await x.mp("HD0005"); await x.reserve(); await page.fill("#pc-note", "Zz kept"); await x.find("DLD-0002"); await page.click("#client-results .cl-row"); await page.waitForSelector("#use-client");
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await page.$$eval("#client-panel button, #client-panel input", (ns) => ns.every((n) => n.getBoundingClientRect().height >= 44)), "phone: 44 px to tap, nothing sideways");
    await page.click(".cp-foot #new-client"); await page.waitForSelector("#addwrap"); await page.goBack(); await page.waitForFunction(() => !document.querySelector("#addwrap"));
    ok(await count(page, "#client-panel") === 1, "phone: Back closes the new client's form first");
    await page.goBack(); await page.waitForFunction(() => !document.querySelector("#client-panel"));
    ok(await page.inputValue("#pc-note") === "Zz kept" && /model/.test(page.url()), "phone: then the panel; the reservation stays as typed");
    await page.goBack(); await page.waitForSelector(".kit-dlg"); await page.click("button:has-text('Stay')"); await settle(page);
    ok(await page.inputValue("#pc-note") === "Zz kept", "phone: then Back asks about the reservation");
    const dom = () => page.evaluate(() => document.body.innerHTML);
    await x.find("DLD-0002"); await page.click("#client-results .cl-row"); await page.waitForSelector("#use-client");
    await page.evaluate(() => setClient(true)); await settle(page);
    ok(await count(page, "#client-panel, .piece-form") === 0 && !PRIVATE.test(await dom()), "client view: the panel and the form are gone, no name in the page", (await dom()).match(PRIVATE));
    await page.evaluate(() => setClient(false)); await page.waitForSelector(".piece");
    await x.reserve(); await x.find("DLD-0002"); let release; crmGate.hold = new Promise((r) => { release = r; }); await page.click("#client-results .cl-row");
    await page.evaluate(() => lockDown()); release(); await settle(page);
    ok(await count(page, "#client-panel, .piece-form, #addwrap") === 0 && !PRIVATE.test(await dom()) && await page.evaluate(() => sessionStorage.getItem("sales_crm_session")) === null && !(await page.evaluate(() => crmClients.on())), "lock: the panel, the client and the CRM's session are gone, also with an answer on its way", (await dom()).match(PRIVATE));
    ok(!errors.length, "back, client view, lock: no script errors", errors); await x.ctx.close();
  }

  // ------------------------------------------------ the CRM says no, is over, or was never there
  {
    const x = await start({}, {}, { can_edit: false }), { page, errors } = x;
    await x.mp("HD0005"); await x.reserve(); await x.find();
    ok(await count(page, "#new-client") === 0, "without the right to change clients: no + New client");
    crmGate.answer = "offline"; await page.fill("#client-q", "сок"); await page.waitForSelector("#client-panel .form-err");
    ok(/No connection/.test(await page.textContent("#client-panel .form-err")) && !(await page.evaluate(() => S.offline)), "no line: said in the panel");
    await page.fill("#client-q", "zz nobody"); await page.waitForFunction(() => /No client found/.test(document.querySelector("#client-panel").textContent));
    await page.fill("#client-q", ""); crmGate.answer = [401, "Your session has expired. Enter your passcode again."]; await page.fill("#client-q", "сок"); await page.waitForSelector("#pc-client");
    ok(await count(page, "#client-panel") === 0 && !(await page.evaluate(() => S.locked)) && /CRM session has ended/.test(await page.textContent("#toast")) && await x.focus() === "pc-client", "the CRM's session is over: said, and the reference is typed", await page.textContent("#toast"));
    await page.fill("#pc-client", "DLD-0003"); await x.save(); ok(x.sent().at(-1).client === "DLD-0003", "typed, as before");
    ok(!errors.length, "refusals: no script errors", errors); await x.ctx.close();
  }
  {
    const x = await start({}, { change: false }, false), { page } = x;
    await x.mp("HD0005"); await x.reserve(); ok(await count(page, "#pc-find") === 0 && await count(page, "#pc-client") === 1 && crmLog.length === 0, "without the clients' right: the typed reference, and the CRM is not asked");
    await page.keyboard.press("Escape"); await x.gone(); await x.mp("HD0002"); ok(!/Change/.test(await x.row()), "a service from before: no Change", await x.row()); await x.ctx.close();
  }

  // ------------------------------------------------ Russian
  {
    const x = await start(), { page } = x; await x.mp("HD0005"); await setLangUI(page, "ru");
    await page.click(".piece button:has-text('В резерв')"); await page.waitForSelector(".piece-form"); await x.find("DLD-0002"); await page.click("#client-results .cl-row"); await page.waitForSelector("#use-client");
    const latin = (t) => (t.replace(/DLD-\d+|PRS-\d+|Zz( Rep [AB]\.)?|Aurelle|likes sapphires|Telegram|Instagram|HS-\d/g, "").match(/[A-Za-z]{3,}/g) || []);
    ok(!latin(await page.innerText("#client-panel")).length, "the panel in Russian", latin(await page.innerText("#client-panel")));
    await page.click("#new-client"); await page.waitForSelector("#addwrap"); ok(!latin(await page.innerText("#addwrap")).length, "the new client's form in Russian", latin(await page.innerText("#addwrap")));
    await page.click("#add-cancel"); await page.click("#use-client"); await settle(page); ok(!latin(await page.innerText(".piece-form")).length, "the form in Russian", latin(await page.innerText(".piece-form")));
    await x.save(); await page.waitForSelector(".p-client"); ok(/Для: Zz Соколова/.test(await x.row()) && !latin(await x.row()).length, "the piece in Russian", await x.row()); await x.ctx.close();
  }
  setPieces(false); setHeld(false); setCrm(false);
};
