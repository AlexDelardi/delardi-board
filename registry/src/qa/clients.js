// The client on the sale (search, card, a new client) and the suspended sales.
// One of the files qa/test.js runs; alone:  node qa/test.js clients
const { mock, ROOT, PAGE_URL, API, check, norm, CF, yes, no, cfInfo, setup, login, addLine, lineText, valOf, toPay,
  addPay, postEnabled, toReview, post, noHScroll, smallButtons, chooseLang, shot, draftOf, openClientPanel,
  niceDay, openSokolova, holdNew, actionTap, errorSaid, waitOutcome, CORS } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------ an answer that comes while a question is open (6.2, GPT review P1)
  // What a finger at this place meets, also when a tap would go through it (inert): the part really on top.
  const topAt = (page, sel) => page.evaluate((sel) => {
    const b = document.querySelector(sel); if (!b) return "not there";
    const r = b.getBoundingClientRect(), was = [...document.querySelectorAll("[inert]")];
    was.forEach((n) => { n.inert = false; });
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    was.forEach((n) => { n.inert = true; });
    return at === b || b.contains(at) ? "itself" : at ? at.id || at.className || at.tagName : "nothing";
  }, sel);
  // The layers that can be used at this moment: over the page and not inert.
  const usable = (page) => page.evaluate(() => [...document.querySelectorAll("body > .modal-wrap, body > .kit-dlg-wrap, body > .panel-wrap, body > #addwrap")].filter((n) => !n.inert).map((n) => n.id || n.className).join());
  // The next answers of this action wait for release().
  const holdAction = async (page, action) => {
    const held = []; let on = true;
    await page.route(API, async (r) => {
      let b = {}; try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* not JSON */ }
      if (!on || b.action !== action) return r.fallback();
      await new Promise((go) => held.push(go));
      return r.fallback();
    });
    return { held, release: async () => { on = false; held.splice(0).forEach((go) => go()); await page.waitForTimeout(150); }, again: () => { on = true; } };
  };
  const helpByTouch = async (page) => { await page.tap(".kit-burger"); await page.waitForSelector("#kit-menu"); await page.tap('[data-kit-key="help"]'); await page.waitForSelector(".kit-dlg"); };
  // --------------------------------------------------- client search and use
  await run("client search and use", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    check("client: the CRM session comes with the sign-in: the till asks crm-api for the reference with it and never to unlock", mock.crm.calls.some((c) => c.action === "reference" && !!c.token) && !mock.crm.calls.some((c) => c.action === "unlock"), mock.crm.calls.map((c) => c.action).join());
    await addLine(page, "2000000000031");
    await openClientPanel(page, "Соколова");
    const rows = await page.$$eval("#client-results .cl-row", (ns) => ns.map((n) => n.textContent));
    check("client search: Соколова finds DLD-9001", rows.length === 1 && /Zz Соколова Мария Андреевна/.test(rows[0]) && /DLD-9001/.test(rows[0]), rows.join("|"));
    check("client search: the search went to crm-api with the CRM token",
      mock.crm.calls.some((c) => c.action === "clients" && c.q === "Соколова" && mock.crm.sessions.has(c.token)));
    await page.click("#client-results .cl-row >> nth=0");
    await page.waitForSelector("#client-card .cc-name");
    const card = norm(await page.textContent("#client-card"));
    check("client panel: the display name", /Zz Соколова Мария Андреевна/.test(card), card);
    check("client panel: the owner label", /Zz Rep A\./.test(norm(await page.textContent("#client-card .cc-owner"))), card);
    const href = await page.getAttribute("#client-card a.cc-crm", "href");
    check("client panel: 'View in CRM ↗' links to the CRM card (../crm/#DLD-9001, the CRM's deep link)", /^\.\.\/crm\/#DLD-9001$/.test(href || "") &&
      /View in CRM ↗/.test(await page.textContent("#client-card a.cc-crm")), href);
    check("client panel: purchase count and total from the rollup", /2 purchases/.test(card) && /54 700 000/.test(card), card);
    check("client panel: the last purchase date reads like 14 Nov 2026", card.includes(niceDay(mock.tkDate(2))), card);
    check("client panel: notes as the card shows them", /Looking for a gift for her sister/.test(card) && /Prefers an appointment after 18:00/.test(card), card);
    check("client panel: important dates", /Wedding anniversary/.test(card) && /Child's birthday/.test(card), card);
    const all = await page.evaluate(() => document.body.innerText);
    check("client panel: no ABC class anywhere", !/\bABC\b/.test(all) && !/Class A\b/.test(all), "");
    check("client panel: no lifecycle / segment tag anywhere", !/Champion/.test(all) && !/\bActive\b/.test(all), "");
    check("client panel: + New offered (CRM editor)", await page.isVisible("#new-client"));
    check("client: Use this client is primary, + New client secondary", await page.evaluate(() =>
      document.querySelector("#use-client").classList.contains("primary") && document.querySelector("#new-client").classList.contains("btn") &&
      !document.querySelector("#new-client").classList.contains("primary")));
    const pb = await page.evaluate(() => { const r = document.querySelector("#client-panel .panel").getBoundingClientRect(); return { right: r.right, w: r.width, vw: innerWidth }; });
    check("client: opens as a right panel 560 wide at 1024", Math.abs(pb.right - pb.vw) <= 1 && Math.abs(pb.w - 560) <= 1, JSON.stringify(pb));
    await page.setViewportSize({ width: 560, height: 900 });
    await page.waitForTimeout(50);
    const pn = await page.evaluate(() => { const r = document.querySelector("#client-panel .panel").getBoundingClientRect(); return { w: r.width, vw: innerWidth }; });
    check("client: full width under 600 px", Math.abs(pn.w - pn.vw) <= 1, JSON.stringify(pn));
    await page.setViewportSize({ width: 1024, height: 768 });
    check("client: the scrim sits behind the panel and closes it", await page.evaluate(() => !!document.querySelector("#client-panel .panel-scrim") && !document.querySelector("#client-panel .modal")));
    await shot(page, "client-panel-1024x768");
    await page.click("#use-client");
    await page.waitForSelector("#client-panel", { state: "detached" });
    const slot = norm(await page.textContent("#screen-sale .client-slot"));
    check("client use: the sale shows the client", /Zz Соколова Мария Андреевна/.test(slot) && /DLD-9001/.test(slot), slot);
    check("client use: Walk-in is off", (await page.getAttribute("#walk-in", "aria-pressed")) === "false");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    check("client use: Post enabled with a client and no Walk-in", await postEnabled(page));
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post_once");
    check("client use: the post carries client_id DLD-9001 and no walk_in", sent && sent.sale.client_id === "DLD-9001" && !sent.sale.walk_in,
      JSON.stringify(sent && sent.sale));
    check("client: only the two APIs are asked", foreign.length === 0, foreign.join(" "));
    check("client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------- purchase opens ticket
  await run("purchase opens ticket", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await openSokolova(page);
    const n = (await page.$$("#client-card .purchase")).length;
    const links = await page.$$("#client-card .purchase.link");
    const plain = await page.$$eval("#client-card .purchase:not(.link)", (ns) => ns.map((x) => x.tagName + ":" + x.querySelectorAll("a,button").length));
    check("purchase: two rows from the card's transactions", n === 2, String(n));
    check("purchase: the row with a ticket line is a link", links.length === 1);
    check("purchase: the row without one is not a link", plain.length === 1 && /^(LI|DIV):0$/.test(plain[0]), plain.join(","));
    await links[0].click();
    await page.waitForSelector("#screen-ticket");
    check("purchase: opens #/ticket/<id> of D-000002", /#\/ticket\/30000000-0000-4000-8000-000000000004$/.test(page.url()) &&
      /D-000002/.test(await page.textContent("#screen-ticket")), page.url());
    check("purchase: looked up with ticket_by_line", mock.state.calls.some((c) => c.action === "ticket_by_line" && c.line_id === "20000000-0000-4000-8000-000000000202"));
    check("purchase: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ add client
  // Wave 4.2b: the CRM's form fills a new client that is HELD with the sale; nothing reaches the CRM until the post.
  await run("add client", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    await openClientPanel(page);
    await page.click("#new-client");
    await page.waitForSelector("#addwrap #add-name");
    check("add client: the CRM add-client form opens", /Add a client/.test(await page.textContent("#addwrap")));
    const owners = await page.$$eval("#add-owner option", (os) => os.map((o) => o.value));
    check("add client: the owner choice lists the CRM reps", owners.includes("Zz Rep A.") && owners.includes("Shared (store)") && !owners.includes("Zz Former 1"), owners.join(","));
    check("add client: the form says the client is saved only when the sale is posted", norm(await page.textContent("#add-when")) === "Saved in the CRM only when the sale is posted. Nothing is saved before that." &&
      norm(await page.textContent("#addwrap form button[type=submit]")) === "Use for this sale");
    const n0 = mock.crm.clients.length;
    await page.fill("#add-name", "Zz Новикова Елена Петровна");
    await page.fill("#add-phone", "+998 90 321 00 77");
    await page.click("#addwrap form button[type=submit]");
    await page.waitForSelector("#addwrap", { state: "detached" });
    await page.waitForSelector("#client-panel", { state: "detached" });
    const slot = norm(await page.textContent("#screen-sale .client-slot"));
    check("add client: the new client is on the sale, marked new, with when it is saved", /Zz Новикова Елена Петровна · new/.test(slot) && /Saved in the CRM when the sale is posted\./.test(slot), slot);
    check("add client: nothing was sent to the CRM: no client_add, no record", !mock.crm.calls.some((c) => c.action === "client_add") && mock.crm.clients.length === n0);
    check("add client: the sale holds the form", await page.evaluate(() => S.sale.new_client && S.sale.new_client.name === "Zz Новикова Елена Петровна" && S.sale.new_client.phone === "+998 90 321 00 77" && !S.sale.client_id && !S.sale.walk_in));
    // Edit opens the form again, filled in
    await page.click("#edit-new-client");
    await page.waitForSelector("#addwrap #add-name");
    check("add client: Edit opens the form with what was typed", (await valOf(page, "#add-name")) === "Zz Новикова Елена Петровна" && (await valOf(page, "#add-phone")) === "+998 90 321 00 77");
    await page.fill("#add-name", "Zz Новикова Елена");
    await page.click("#addwrap form button[type=submit]");
    await page.waitForSelector("#addwrap", { state: "detached" });
    check("add client: the change is held", /Zz Новикова Елена · new/.test(norm(await page.textContent("#screen-sale .client-slot"))));
    // Walk-in drops it; walking away leaves nothing behind
    await page.click("#walk-in");
    check("add client: Walk-in replaces the new client", await page.evaluate(() => S.sale.walk_in && !S.sale.new_client));
    check("add client: still nothing in the CRM", !mock.crm.calls.some((c) => c.action === "client_add") && mock.crm.clients.length === n0);
    // a sales-api from before 4.2b (no crm_edit in its rights) would drop the held client: the form is not offered then
    await page.evaluate(() => { delete S.rights.crm_edit; });
    await openClientPanel(page);
    check("add client: with the service before 4.2b, no + New client", !(await page.$("#new-client")));
    await page.click("#client-close");
    check("add client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // Two letters are a name; what is wrong stands under its field; nothing typed is lost (wave 6, slice 6.4)
  await run("new client errors", async () => {
    for (const lang of ["en", "ru"]) for (const [w, h] of [[390, 844], [1024, 768]]) {
      const at = `new client errors ${lang} ${w}: `, ru = lang === "ru";
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { mode: "live" });
      await page.evaluate((l) => setLang(l), lang);
      await addLine(page, "2000000000031");
      await openClientPanel(page);
      await page.click("#new-client");
      await page.waitForSelector("#add-name");
      const look = () => page.evaluate(() => {
        const box = document.querySelector("#addwrap .addbox").getBoundingClientRect(), head = document.querySelector("#addwrap .sheet-head").getBoundingClientRect();
        const seen = (n) => { const r = n.getBoundingClientRect(); return r.top >= head.bottom - 1 && r.bottom <= Math.min(box.bottom, innerHeight) + 1; };
        const f = (id) => { const n = document.getElementById("add-" + id), e = document.getElementById("add-" + id + "-err");
          return { bad: n.getAttribute("aria-invalid") === "true", by: n.getAttribute("aria-describedby"), text: e ? e.textContent : null,
            under: !!e && n.nextElementSibling === e, seen: seen(n) && (!e || seen(e)), value: n.value }; };
        return { name: f("name"), phone: f("phone"), dob: f("dob"), at: document.activeElement.id, note: document.querySelector("#add-note").value, how: S.add.how, gender: S.add.gender };
      });
      const NAME = ru ? "Напишите имя: не меньше двух букв." : "Write at least two letters of the name.";
      const send = () => page.click("#addwrap form button[type=submit]");
      await page.fill("#add-phone", "+998 90 1");
      await page.fill("#add-dob", "31.02.1990");
      await page.fill("#add-note", "Zz note");
      await page.check('#addwrap input[name="add-g"][value="F"]');
      await page.check('#addwrap input[name="add-how"][value="Event"]');
      await send();
      let x = await look();
      check(at + "each wrong field has its own message under it, marked and tied to it", [x.name, x.phone, x.dob].every((f) => f.bad && f.text && f.under) &&
        x.name.by === "add-name-err" && x.phone.by === "add-phone-err" && x.dob.by === "add-dob-err" && x.name.text === NAME, JSON.stringify(x));
      check(at + "the cursor is in the first wrong field, in sight with its message", x.at === "add-name" && x.name.seen, JSON.stringify(x));
      check(at + "nothing typed is lost", x.phone.value === "+998 90 1" && x.dob.value === "31.02.1990" && x.note === "Zz note" && x.how === "Event" && x.gender === "F", JSON.stringify(x));
      const no = [];
      for (const bad of ["", "   ", "12", "123", "—", "Я.", "Я 5", "- -"]) {
        await page.fill("#add-name", bad);
        await send();
        // a busy machine can read the page before the press has been handled; a press that did nothing still fails below
        await page.waitForFunction(() => document.querySelector("#add-name").getAttribute("aria-invalid") === "true" && document.activeElement.id === "add-name", null, { timeout: 3000 }).catch(() => {});
        x = await look();
        if (!(x.name.bad && x.name.text === NAME && x.at === "add-name" && x.name.value === bad)) no.push(bad);
      }
      check(at + "figures, a dash, one letter and a full stop are no name", no.length === 0, JSON.stringify(no));
      const yes = await page.evaluate(() => ["Ян", "Li", "O'B", "Ў.Қ.", "李明", "Zz Ян Ли"].filter((n) => { S.add.name = n; return !!addCheck().name; }));
      check(at + "two letters of any script are a name", yes.length === 0, JSON.stringify(yes));
      await page.fill("#add-name", "Ян");
      x = await look();
      check(at + "typing it right takes the message away, the others stay, the cursor stays", !x.name.bad && !x.name.by && !x.name.text && x.phone.bad && x.dob.bad && x.at === "add-name", JSON.stringify(x));
      await send();
      x = await look();
      check(at + "the next wrong field is next", x.at === "add-phone" && x.phone.seen && x.dob.bad, JSON.stringify(x));
      await page.fill("#add-phone", "+998 90 321 00 11");
      await send();
      x = await look();
      check(at + "then the date", x.at === "add-dob" && x.dob.seen && !x.phone.bad, JSON.stringify(x));
      await page.fill("#add-dob", "28.02.1990");
      await send();
      await page.waitForSelector("#addwrap", { state: "detached" });
      check(at + "«Ян» is on the sale with all that was typed", await page.evaluate(() => { const n = S.sale.new_client; return n.name === "Ян" && n.dob === "1990-02-28" && n.gender === "F" && n.how_met === "Event" && n.note === "Zz note"; }));
      check(at + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // «Ян» through the whole way: held, suspended, resumed, posted; in training and live
  await run("two letters all the way", async () => {
    for (const mode of ["training", "live"]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode });
      await page.evaluate(() => setLang("ru"));
      await addLine(page, "2000000000031");
      await holdNew(page, "Ян");
      await page.selectOption("#seller", "Zz Rep A.");
      await page.click("#suspend");
      await page.waitForSelector("#lines .empty");
      await page.click("#suspended");
      await page.waitForSelector(".draft-resume");
      check(`two letters ${mode}: the suspended sale names «Ян»`, /Ян/.test(await page.textContent("#drafts .draft-client")));
      await page.click(".draft-resume");
      await page.waitForSelector(".resumed");
      await toPay(page, { walkIn: false });
      await addPay(page, "cash", "31 500 000");
      await post(page);
      await page.waitForSelector("#screen-receipt .receipt");
      const sent = mock.state.calls.filter((c) => c.action === "post_once").pop();
      check(`two letters ${mode}: posted with «Ян»`, sent.sale.new_client.name === "Ян" && sent.sale.draft_id > 0 && mock.crm.made.length === (mode === "live" ? 1 : 0), JSON.stringify(sent.sale));
      check(`two letters ${mode}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  // What the server refused in the form is at its field when the form is opened again
  await run("new client refused", async () => {
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Refused One", "+998 90 555 66 77");
    await page.evaluate(() => { S.sale.new_client.name = "123"; });           // a form held before the rule of two letters
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#post-outcome.refused");
    check("new client refused: the server's own sentence is a known refusal, the sale is back", await page.evaluate(() => !S.attempt && S.refusal.text === "Write the client's name." && S.sale.new_client.name === "123"));
    await page.evaluate(() => go("#/sale"));
    await page.waitForSelector("#edit-new-client");
    await page.click("#edit-new-client");
    await page.waitForSelector("#add-name-err");
    check("new client refused: the form opens with it at the name, the cursor there, the rest as typed", await page.evaluate(() => document.activeElement.id === "add-name" &&
      document.querySelector("#add-name").getAttribute("aria-invalid") === "true" && document.querySelector("#add-phone").value === "+998 90 555 66 77" &&
      document.querySelector("#add-name-err").textContent === "Write at least two letters of the name."));
    const map = await page.evaluate(() => [["That is not a phone number.", "phone"], ["That date of birth is outside the plausible range.", "dob"], ["Choose a current sales rep or the shared list.", "owner"], ["choose a seller", null]]
      .filter(([t, f]) => { const b = addServerBad(t); return (b ? Object.keys(b)[0] : null) !== f; }));
    check("new client refused: phone, date and owner go to their fields, the rest to none", map.length === 0, JSON.stringify(map));
    await page.fill("#add-name", "Li");
    await page.click("#addwrap form button[type=submit]");
    await page.waitForSelector("#addwrap", { state: "detached" });
    await page.click("#edit-new-client");
    await page.waitForSelector("#add-name");
    check("new client refused: put right, it is not said again", !(await page.$("#addwrap .form-err")));
    await ctx.close();
  });

  await run("new client on post", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" });
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Юсупова Камола", "+998 90 444 55 66");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    check("new client: Review is offered with a new client", await postEnabled(page));
    check("new client: the payment screen names the new client", /Zz Юсупова Камола · New client/.test(norm(await page.textContent("#screen-pay .ps-block"))));
    await toReview(page);
    check("new client: the review names the client, the phone, and says the record is made on Post",
      norm(await page.textContent("#review-client dd")) === "Zz Юсупова Камола · New client" && norm(await page.textContent("#review-client-phone dd")) === "+998 90 444 55 66" &&
      norm(await page.textContent("#review-new-client")) === "New client, saved in the CRM when you press Post sale.", norm(await page.textContent("#screen-review")));
    check("new client: still nothing in the CRM before Post", mock.crm.made.length === 0 && !mock.crm.calls.some((c) => c.action === "client_add"));
    mock.state.calls.length = 0;
    // a copy of the sale set aside for a trip that never came back (View in CRM, a sign-in): the post drops it
    await page.evaluate(() => sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, sale: S.sale, lastPct: null })));
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    check("new client: a posted sale leaves no copy in the tab for a reload to bring back", await page.evaluate(() => sessionStorage.getItem("sales_kept_sale") === null));
    const sent = mock.state.calls.find((c) => c.action === "post_once");
    check("new client: the post carries the form, not a client or Walk-in", sent && sent.sale.new_client && sent.sale.new_client.name === "Zz Юсупова Камола" &&
      sent.sale.new_client.phone === "+998 90 444 55 66" && !sent.sale.client_id && !sent.sale.walk_in && !("dobText" in sent.sale.new_client), JSON.stringify(sent && sent.sale));
    check("new client: the post made one record, PRS-9001, the sale's client", mock.crm.made.length === 1 && mock.crm.made[0].client_id === "PRS-9001" &&
      mock.state.tickets[mock.state.tickets.length - 1].ticket.client_id === "PRS-9001");
    check("new client: the page never called the CRM's client_add", !mock.crm.calls.some((c) => c.action === "client_add"));
    check("new client: the toast names the new record", /New client PRS-9001 saved in the CRM\./.test(await page.textContent("#toast")));
    check("new client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // already on file: nothing posted; the seller uses the record on file, then posts
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" }));
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Соколова Мария Андреевна");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#on-file");
    const of = norm(await page.textContent("#on-file"));
    check("on file: the post is refused and says so plainly, nothing posted", /This client may already be in the CRM\. Nothing was posted\./.test(of) &&
      !mock.state.tickets.some((x) => x.ticket.source === "delardi" && x.ticket.ticket_no === "D-000003") && mock.crm.made.length === 0, of);
    check("on file: the record found is offered for this sale", /Use DLD-9001 for this sale/.test(of) && !!(await page.$("#on-file-other")));
    await page.click("#on-file .on-file-use");
    await page.waitForSelector("#on-file", { state: "detached" });
    await page.waitForFunction(() => S.sale.client_id === "DLD-9001" && S.sale.client_name);
    check("on file: the record on file is now the sale's client, the new one dropped", await page.evaluate(() => !S.sale.new_client && !S.sale.walk_in));
    mock.state.calls.length = 0;
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    const s2 = mock.state.calls.find((c) => c.action === "post_once");
    check("on file: posted with DLD-9001 and no new client", s2 && s2.sale.client_id === "DLD-9001" && !s2.sale.new_client && mock.crm.made.length === 0, JSON.stringify(s2 && s2.sale));
    await ctx.close();

    // "It is a different person": the CRM's own choice, then Post again makes the record
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" }));
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Соколова Мария Андреевна");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#on-file");
    await page.click("#on-file-other");
    await page.waitForSelector("#on-file", { state: "detached" });
    mock.state.calls.length = 0;
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    const s3 = mock.state.calls.find((c) => c.action === "post_once");
    check("different person: the post says force, a new record is made", s3 && s3.sale.new_client.force === true && mock.crm.made.length === 1, JSON.stringify(s3 && s3.sale));
    check("different person: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // training: no record, the ticket is a Walk-in that keeps the name
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }));
    await addLine(page, "2000000000031");
    await holdNew(page, "Zz Training Person");
    await toPay(page, { walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await toReview(page);
    check("training: the review says the new client is not saved", norm(await page.textContent("#review-new-client")) === "Training: the new client is not saved in the CRM. The test ticket keeps the name only.");
    await page.click("#post");
    await page.waitForSelector("#screen-receipt .receipt");
    const tk = mock.state.tickets[mock.state.tickets.length - 1].ticket;
    check("training: no CRM record, a Walk-in ticket with the name", mock.crm.made.length === 0 && tk.walk_in && !tk.client_id && tk.client_raw === "Zz Training Person");
    await page.goto(PAGE_URL + "#/ticket/" + tk.ticket_id);
    await page.waitForSelector("#screen-ticket .tk-meta");
    check("training: the ticket shows Walk-in with the name", /Walk-in · Zz Training Person/.test(norm(await page.textContent("#screen-ticket .tk-meta"))));
    check("training: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a suspended sale keeps the new client's form
  await run("suspended sale keeps the new client", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { mode: "live" });
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await holdNew(page, "Zz Ахмедова Дилноза", "+998 93 111 22 33");
    await page.click("#suspend");
    await page.waitForFunction(() => /Suspended \(1\)/.test(document.querySelector("#suspended")?.textContent));
    const d = mock.state.drafts[0];
    check("suspend: the form went with the suspended sale, no record made", d.new_client && d.new_client.name === "Zz Ахмедова Дилноза" && d.new_client.phone === "+998 93 111 22 33" && mock.crm.made.length === 0, JSON.stringify(d));
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    check("suspend: the list says New client and the name", /Client: New client: Zz Ахмедова Дилноза/.test(norm(await page.textContent("#drafts .draft"))));
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id !== null);
    check("resume: the new client is back on the sale", /Zz Ахмедова Дилноза · new/.test(norm(await page.textContent("#screen-sale .client-slot"))) &&
      await page.evaluate(() => S.sale.new_client.phone === "+998 93 111 22 33"));
    await toPay(page, { seller: null, walkIn: false });
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("resume: posting it makes the record and deletes that suspended sale", mock.crm.made.length === 1 && mock.crm.made[0].form.name === "Zz Ахмедова Дилноза" && mock.state.drafts.length === 0);
    check("suspend new client: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // a resumed sale holding a new client, on the till of someone without the Clients edit right (wave 4.2b): the form is
  // not brought back, a plain line says a new client is held, suspending again keeps it, and Post waits for someone who can
  for (const who of ["poster", "nocrm"]) {
    await run(`held new client without the edit right (${who})`, async () => {
      const N = who + ": ";
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: who, mode: "live" });
      await page.waitForSelector("#screen-sale");
      const form = { name: "Zz Held Person", phone: "+998 90 000 11 22" };
      mock.state.drafts.push({ draft_id: 31, mode: "live", created_by: "Zz Rep A.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: false,
        seller: "Zz Rep A.", new_client: Object.assign({}, form),
        lines: [{ piece_id: mock.state.pieces.find((x) => x.serial === "ZZ.00.30001").piece_id, price_uzs: 31500000, discount_pct: 0, net_uzs: null, seller: null }] });
      await page.click("#suspended");
      await page.waitForSelector("#drafts .draft");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 31);
      await page.waitForSelector("#held-new-client");
      const slot = norm(await page.textContent("#screen-sale .client-slot"));
      check(N + "the form is not on the sale, the held line says so", await page.evaluate(() => !S.sale.new_client && !!S.sale.held_new) &&
        /saved when the sale is posted by someone who can add clients/i.test(slot) && !(await page.$("#edit-new-client")), slot);
      check(N + "the name shows only with the Clients view right", who === "poster" ? /Zz Held Person/.test(slot) : !/Zz Held Person/.test(slot), slot);
      // Payment: Review waits, with a plain sentence
      await page.click("#to-pay"); await page.waitForSelector("#screen-pay");
      await addPay(page, "cash", "31 500 000");
      const why = norm(await page.textContent("#why"));
      check(N + "Review waits for someone who can add clients", (await page.$eval("#to-review", (b) => b.disabled)) &&
        why === "Only someone who can add clients can post this sale with its new client. You can suspend it for them.", why);
      await page.click("#back");
      await page.waitForSelector("#screen-sale");
      // suspend again: no new_client key is sent, the database (mock) keeps the form
      await page.click("#suspend");
      await page.waitForFunction(() => S.sale.draft_id === null);
      const sus = mock.state.calls.filter((c) => c.action === "suspend").pop();
      check(N + "suspend again: sent without new_client, the form is kept", sus && sus.sale.draft_id === 31 && !("new_client" in sus.sale) &&
        !sus.sale.walk_in && !sus.sale.client_id && mock.state.drafts.find((d) => d.draft_id === 31).new_client.name === "Zz Held Person", JSON.stringify(sus && sus.sale));
      // Walk-in instead: the held client goes (the person chose so)
      await page.click("#suspended");
      await page.waitForSelector("#drafts .draft");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 31);
      await page.click("#walk-in");
      check(N + "Walk-in replaces the held line", await page.evaluate(() => !S.sale.held_new) && !(await page.$("#held-new-client")));
      await page.click("#suspend");
      await page.waitForFunction(() => S.sale.draft_id === null);
      check(N + "suspended as Walk-in: the held form is cleared", mock.state.drafts.find((d) => d.draft_id === 31).new_client === null);
      // Walk-in on, then off again: the held client was taken off, so suspending sends new_client: null and clears it
      mock.state.drafts.find((d) => d.draft_id === 31).new_client = Object.assign({}, form);
      mock.state.drafts.find((d) => d.draft_id === 31).walk_in = false;
      await page.click("#suspended");
      await page.waitForSelector("#drafts .draft");
      await page.click("#drafts .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 31);
      await page.waitForSelector("#held-new-client");
      await page.click("#walk-in");
      await page.click("#walk-in");
      check(N + "Walk-in off again: no client and nothing held", await page.evaluate(() => !S.sale.walk_in && !S.sale.held_new && !S.sale.new_client));
      await page.click("#suspend");
      await page.waitForFunction(() => S.sale.draft_id === null);
      const sus2 = mock.state.calls.filter((c) => c.action === "suspend").pop();
      check(N + "taken off: sent new_client null, the stored form is cleared", sus2 && sus2.sale.new_client === null &&
        mock.state.drafts.find((d) => d.draft_id === 31).new_client === null, JSON.stringify(mock.state.drafts.find((d) => d.draft_id === 31)));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  // the same in Russian: the held line
  await run("held new client line in Russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "poster", mode: "live" });
    await page.waitForSelector("#screen-sale");
    await chooseLang(page, "ru");
    mock.state.drafts.push({ draft_id: 32, mode: "live", created_by: "Zz Rep A.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: false,
      seller: null, new_client: { name: "Zz Held Person" },
      lines: [{ piece_id: mock.state.pieces.find((x) => x.serial === "ZZ.00.30001").piece_id, price_uzs: 31500000, discount_pct: 0, net_uzs: null, seller: null }] });
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 32);
    const line = norm(await page.textContent("#held-new-client"));
    check("ru: the held line", line === "В продаже новый клиент: Zz Held Person. Он сохранится, когда продажу проведёт сотрудник, который может добавлять клиентов.", line);
    check("ru: no sideways scroll", await noHScroll(page));
    check("ru: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // with the edit right, a resumed sale suspended again without change still sends its form (and keeps it)
  await run("held new client with the edit right", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: "live" });
    mock.state.drafts.push({ draft_id: 33, mode: "live", created_by: "Zz Rep A.", created_at: "2026-11-15T09:05:00Z", client_id: null, walk_in: false,
      seller: null, new_client: { name: "Zz Held Person" },
      lines: [{ piece_id: mock.state.pieces.find((x) => x.serial === "ZZ.00.30001").piece_id, price_uzs: 31500000, discount_pct: 0, net_uzs: null, seller: null }] });
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts .draft-resume");
    await page.waitForFunction(() => S.sale.draft_id === 33);
    check("edit right: the form is back, no held line", await page.evaluate(() => S.sale.new_client && S.sale.new_client.name === "Zz Held Person" && !S.sale.held_new) && !(await page.$("#held-new-client")));
    await page.click("#suspend");
    await page.waitForFunction(() => S.sale.draft_id === null);
    const sus = mock.state.calls.filter((c) => c.action === "suspend").pop();
    check("edit right: the form is sent again", sus && sus.sale.new_client && sus.sale.new_client.name === "Zz Held Person", JSON.stringify(sus && sus.sale));
    check("edit right: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------------- no crm access
  await run("no crm access", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    await login(page, "nocrm");
    await page.waitForSelector("#screen-sale");
    const slot = norm(await page.textContent("#screen-sale .client-slot"));
    check("no crm access: the line is shown", /No CRM access — Walk-in only/.test(slot), slot);
    check("no crm access: only Walk-in is offered", !!(await page.$("#walk-in")) && !(await page.$("#find-client")) && !(await page.$("#new-client")));
    await addLine(page, "2000000000031");
    await toPay(page);
    const pay = norm(await page.textContent("#screen-pay .client-slot"));
    check("no crm access: the payment screen says so too", /No CRM access — Walk-in only/.test(pay) && !(await page.$("#find-client")), pay);
    check("no crm access: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const vp of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    const L = "late list " + vp.width + ": ";
    await run("late list " + vp.width, async () => {
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      mock.state.drafts.push(draftOf(20, "ZZ.00.40001"));
      await page.evaluate(() => loadDrafts());
      const cancels = () => mock.state.calls.filter((c) => c.action === "cancel_draft").length;
      const listed = () => page.$$eval("#drafts .draft", (ns) => ns.map((n) => n.getAttribute("data-draft")).join());
      const hold = await holdAction(page, "drafts");
      await page.tap("#suspended");
      await page.waitForSelector("#drafts [data-draft='20']");                       // the list of the time before
      mock.state.drafts.push(draftOf(21, "ZZ.00.20001"));                              // meanwhile on another iPad
      await page.tap("#drafts [data-draft='20'] .draft-cancel");
      await page.waitForSelector(CF); await page.waitForTimeout(350);
      await hold.release();
      check(L + "the fresh list comes: the question stays on top, its button is what a finger meets", (await topAt(page, CF + " [data-kit-ok]")) === "itself" && (await topAt(page, CF + " [data-kit-cancel]")) === "itself", await topAt(page, CF + " [data-kit-ok]"));
      check(L + "the list is not drawn again under the question", (await listed()) === "20", await listed());
      check(L + "one usable layer, the question", (await usable(page)) === "kit-dlg-wrap", await usable(page));
      // tap where the list is seen beside the question: its ground closes the question as Cancel, nothing is sent
      const p = await page.evaluate(() => { const m = document.querySelector("#drafts-panel .modal").getBoundingClientRect(), d = document.querySelector(".kit-dlg").getBoundingClientRect();
        const y = Math.max(m.top + 20, 4); return d.top > y + 4 ? { x: m.left + m.width / 2, y } : { x: (m.left + d.left) / 2, y: m.top + m.height / 2 }; });
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForSelector(CF, { state: "detached" });
      await page.waitForFunction(() => document.querySelectorAll("#drafts .draft").length === 2);
      check(L + "a tap where the list was sends nothing; the question gone, the fresh list is drawn", cancels() === 0 && mock.state.drafts.length === 2 && (await listed()) === "21,20", [cancels(), await listed()].join(" / "));
      check(L + "one usable layer, the list", (await usable(page)) === "drafts-panel", await usable(page));
      await page.tap("#drafts [data-draft='20'] .draft-cancel");
      await page.waitForSelector(CF); await page.waitForTimeout(350); await page.tap(CF + " [data-kit-ok]");
      await page.waitForFunction(() => document.querySelectorAll("#drafts .draft").length === 1);
      check(L + "Cancel it works after that: that sale only", cancels() === 1 && mock.state.drafts.map((d) => d.draft_id).join() === "21", mock.state.drafts.map((d) => d.draft_id).join());
      await page.tap("#drafts [data-draft='21'] .draft-resume");
      await page.waitForFunction(() => S.sale.draft_id === 21);
      check(L + "and Resume", !!(await page.waitForSelector("#lines .line").catch(() => null)) && !(await page.$("#drafts-panel")) && (await page.$$("#lines .line")).length === 1);
      // closed by the person: no answer brings it back, neither the list's own nor the one after a cancelled sale
      mock.state.drafts.push(draftOf(22, "ZZ.00.20002"));
      await page.evaluate(() => loadDrafts());
      hold.again();
      await page.tap("#suspended"); await page.waitForSelector("#drafts [data-draft='22']");
      await page.tap("#drafts-panel-close");
      await hold.release();
      check(L + "closed before its answer: not opened again", !(await page.$("#drafts-panel")));
      await page.tap("#suspended"); await page.waitForSelector("#drafts [data-draft='22']"); await page.waitForTimeout(100);
      hold.again();
      await page.tap("#drafts [data-draft='22'] .draft-cancel");
      await page.waitForSelector(CF); await page.waitForTimeout(350); await page.tap(CF + " [data-kit-ok]");
      await page.waitForSelector(CF, { state: "detached" });
      await page.tap("#drafts-panel-close");
      await hold.release();
      check(L + "closed while a sale is being cancelled: not opened again", !(await page.$("#drafts-panel")) && !mock.state.drafts.some((d) => d.draft_id === 22));
      check(L + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  await run("late boxes", async () => {
    // the till's other boxes that an answer opens, coming while Help is open: Help stays the one usable layer, then the box
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
    await addLine(page, "2000000000031");
    const late = async (name, id, press, open) => {
      await helpByTouch(page);
      await page.evaluate(open); await page.waitForSelector("#" + id, { state: "attached" }); await page.waitForTimeout(50);
      check("late box, " + name + ": Help stays on top and is the one usable layer", (await topAt(page, ".kit-dlg .btn")) === "itself" && (await usable(page)) === "kit-dlg-wrap", await usable(page));
      await page.tap(".kit-dlg .btn"); await page.waitForSelector(".kit-dlg", { state: "detached" });
      check("late box, " + name + ": Help closed, the box is the one usable layer", (await usable(page)) === id && (await topAt(page, press)) === "itself", await usable(page));
      await page.tap(press); await page.waitForSelector("#" + id, { state: "detached" });
    };
    await page.evaluate(() => { S.sale.new_client = { name: "Zz Late Person" }; });
    await late("Already on file", "on-file", "#on-file-other", () => { openOnFile(["DLD-9001"]); });
    await late("Close the case", "close-case", "#close-case .modal-foot .btn:not(.primary)", () => {
      const c = { id: "zz-case", sale: S.sale, total: 1, mode: S.mode, at: new Date().toISOString() }; S.cases = [c]; closeCase(c); });
    check("late box: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------ suspend: up to five (wave 4.2b)
  await run("suspend: up to five", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("suspend: 'Suspended (0)' at first", /Suspended \(0\)/.test(await page.textContent("#suspended")));
    const suspendOne = async (code, n) => {
      await addLine(page, code);
      await page.click("#suspend");
      await page.waitForFunction((n) => new RegExp("Suspended \\(" + n + "\\)").test(document.querySelector("#suspended")?.textContent), n);
    };
    await addLine(page, "2000000000031");
    await page.selectOption("#seller", "Zz Rep A.");
    await page.click("#suspend");
    await page.waitForFunction(() => /Suspended \(1\)/.test(document.querySelector("#suspended")?.textContent));
    check("suspend: the screen is cleared", (await page.$$("#lines .line")).length === 0 && (await valOf(page, "#seller")) === "");
    const sus = mock.state.calls.find((c) => c.action === "suspend");
    check("suspend: sent the lines and the seller", sus && sus.sale.lines.length === 1 && sus.sale.seller === "Zz Rep A." && !sus.sale.payments, JSON.stringify(sus && sus.sale));
    await suspendOne("ZZ.00.20001", 2);
    await suspendOne("ZZ.00.20002", 3);
    // a suspended sale made on another iPad, by someone else, is listed too
    mock.state.drafts.push({ draft_id: 20, mode: "training", created_by: "Zz Rep B.", created_at: "2026-11-15T09:05:00Z", client_id: "DLD-9002", walk_in: false,
      seller: "Zz Rep B.", new_client: null, lines: [{ piece_id: mock.state.pieces.find((p) => p.serial === "ZZ.00.40001").piece_id, price_uzs: 245000000, discount_pct: 10, net_uzs: null, seller: null }] });
    // a post goes through beside four suspended sales (no longer blocked)
    await addLine(page, "ZZ.00.80001");
    await toPay(page);
    await addPay(page, "cash", "99 000 000");
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("post: a sale posts beside four suspended ones; they all stay", mock.state.drafts.length === 4);
    await page.click("#new-sale");
    await page.waitForSelector("#screen-sale");
    await suspendOne("ZZ.00.80001", 5);      // the count read again after a suspend includes the other iPad's
    // the list: who, when, pieces, total, client
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    const rows = await page.$$eval("#drafts .draft", (ns) => ns.map((n) => n.innerText.replace(/\s+/g, " ")));
    check("list: all five, newest first", rows.length === 5, rows.join(" | "));
    const other = rows.find((r) => /#20/.test(r)) || "";
    check("list: another iPad's sale shows who suspended it and when", /Suspended by Zz Rep B\., 15 Nov 2026, 14:05/.test(other), other);
    check("list: its client by name (Clients right), its pieces and its total", /Client: Zz Соколов Игорь Петрович · DLD-9002/.test(other) && /1 piece/.test(other) && /Total 220 500 000 so'm/.test(other), other);
    const first = rows.find((r) => /#8\b/.test(r)) || "";
    check("list: a Walk-in-less sale says no client yet, its seller", /Client: no client yet/.test(first) && /Seller: Zz Rep A\./.test(first), first);
    check("list: every row offers Resume and Cancel", (await page.$$("#drafts .draft-resume")).length === 5 && (await page.$$("#drafts .draft-cancel")).length === 5);
    check("list: buttons at least 44 px", (await smallButtons(page)).length === 0, (await smallButtons(page)).join(", "));
    await page.click("#drafts-panel-close");
    // the sixth is refused: the list opens with the reason, the sale on screen is kept
    await addLine(page, "2000000000079");
    await page.click("#suspend");
    await page.waitForSelector("#drafts-note");
    check("sixth: refused, the list says why", norm(await page.textContent("#drafts-note")) === "Five sales are already suspended. Resume or cancel one of them first." &&
      (await page.$$("#drafts .draft")).length === 5 && mock.state.drafts.length === 5);
    await page.click("#drafts-panel-close");
    check("sixth: the sale on screen is kept", (await page.$$("#lines .line")).length === 1);
    // cancel asks first (the kit's confirm)
    await page.click("#suspended");
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts [data-draft='20'] .draft-cancel");
    const ci = await cfInfo(page);
    check("cancel: the kit's confirm, same words, the verb on a danger button, Cancel focused, no list", ci.n === 1 && ci.title === "Cancel suspended sale #20?" &&
      ci.text.includes("Its pieces are released and nothing of it is kept.") && ci.ok === "Cancel the suspended sale" && ci.danger && ci.cancel === "Cancel" && ci.focus && ci.rows.length === 0, JSON.stringify(ci));
    await no(page);
    check("cancel: saying no keeps it", !mock.state.calls.some((c) => c.action === "cancel_draft") && mock.state.drafts.length === 5);
    await page.click("#drafts [data-draft='20'] .draft-cancel");
    await yes(page);
    await page.waitForFunction(() => /Suspended \(4\)/.test(document.querySelector("#suspended")?.textContent));
    check("cancel: confirmed → only that one goes", mock.state.drafts.length === 4 && !mock.state.drafts.some((d) => d.draft_id === 20));
    // Resume from the list while another sale is on screen asks first
    await page.waitForSelector("#drafts .draft");
    await page.click("#drafts [data-draft='9'] .draft-resume");
    const ri = await cfInfo(page);
    check("resume: asks on the kit's confirm, same words, Resume on a primary button, Cancel focused", ri.n === 1 && ri.title === "Resume suspended sale #9?" &&
      ri.text.includes("The sale on screen will be cleared.") && ri.ok === "Resume" && ri.primary && !ri.danger && ri.focus && ri.rows.length === 0, JSON.stringify(ri));
    await no(page);
    check("resume: Cancel keeps the sale on screen", /ZZ\.00\.70001/.test(await lineText(page, 1, ".l-serial")) && await page.evaluate(() => S.sale.draft_id === null));
    await page.click("#drafts [data-draft='9'] .draft-resume");
    await yes(page);
    await page.waitForFunction(() => S.sale.draft_id === 9);
    check("resume: that sale is back, with its draft_id", /ZZ\.00\.20001/.test(await lineText(page, 1, ".l-serial")));
    await toPay(page);
    await addPay(page, "cash", "18 400 000");
    mock.state.calls.length = 0;
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    const sent = mock.state.calls.find((c) => c.action === "post_once");
    check("resume: the post carries draft_id 9; only that one goes", sent && sent.sale.draft_id === 9 && mock.state.drafts.length === 3 && !mock.state.drafts.some((d) => d.draft_id === 9), JSON.stringify(sent && sent.sale));
    // a piece of a suspended sale cannot go on another sale
    await page.click("#new-sale");
    await page.fill("#q", "ZZ.00.30001");
    await page.waitForSelector("#sugg .sg");
    check("held: a piece of a suspended sale shows which one, and cannot be added", /in suspended sale #8/.test(await page.textContent("#sugg")) && !(await page.$("#sugg button.sg")));
    check("suspend: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------ wave 6, slice 6.7: no answer to Suspend and to Cancel
  // The till never says that nothing happened: it says that no answer came and where to look, and an answer that comes
  // after the limit changes nothing on the screen.
  for (const lang of ["en", "ru"]) {
    await run(`suspend without an answer ${lang}`, async () => {
      const N = `suspend without an answer ${lang}: `, L = (en, ru) => (lang === "ru" ? ru : en);
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      await page.evaluate((l) => setLang(l), lang);
      await addLine(page, "2000000000031");
      const tap = await actionTap(page, "suspend", (b, n) => (n === 1 ? "hold" : "pass"), 500);
      await page.click("#suspend");
      const said = await errorSaid(page);
      check(N + "said after the time limit, with where to look", said === L("No answer came. It is not known whether the sale was suspended. Look in Suspended before you do it again.",
        "Ответ не пришёл. Неизвестно, отложена ли продажа. Посмотрите «Отложенные», прежде чем повторять."), said);
      check(N + "the sale stays on the screen", (await page.$$("#lines .line")).length === 1);
      const d = await tap.late();                    // the server did it after all, and its answer comes too late
      await page.waitForTimeout(150);
      check(N + "the late answer changes nothing on the screen", (await page.$$("#lines .line")).length === 1 && (await errorSaid(page)) === said && mock.state.drafts.length === 1);
      await page.click("#suspended"); await page.waitForSelector("#drafts .draft");
      check(N + "where the words point the sale is found", /ZZ\.00\.30001/.test(await page.textContent("#drafts")) && /\(1\)/.test(await page.textContent("#suspended")));
      await page.click("#drafts-panel-close");
      await page.click("#suspend");                  // pressed again without looking
      await page.waitForFunction((no) => new RegExp("(sale |№)" + no).test(document.querySelector("#toast").textContent), d.draft_id);
      check(N + "pressed again the service refuses it: never suspended twice", tap.n === 2 && mock.state.drafts.length === 1 && (await page.$$("#lines .line")).length === 1);
      const tap2 = await actionTap(page, "cancel_draft", "hold");
      await page.click("#suspended"); await page.waitForSelector(".draft-cancel"); await page.click(".draft-cancel"); await yes(page);
      await page.waitForFunction((t) => document.querySelector("#toast").textContent.includes(t), L("was cancelled", "отменена ли"));
      const c = await errorSaid(page);
      check(N + "Cancel without an answer: the same", c === L("No answer came. It is not known whether suspended sale #", "Ответ не пришёл. Неизвестно, отменена ли отложенная продажа №") + d.draft_id +
        L(" was cancelled. Look in Suspended before you do it again.", ". Посмотрите «Отложенные», прежде чем повторять."), c);
      check(N + "and the list is read again", (await page.$$("#drafts .draft")).length === 1);
      await tap2.late();
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
  // ------------------------------------------------------ slice 6.7, second round: what a lost answer leaves behind
  const lostAnswer = (b) => { mock.handle(b); return "abort"; };          // the server does it, and its answer is lost
  const NOT_KNOWN = /It is not known whether|Неизвестно,/;
  const toastText = (page) => page.$eval("#toast", (n) => (n.classList.contains("show") ? (n.classList.contains("err") ? "err: " : "") + n.textContent : "")).then(norm);
  const said = (page, re) => page.waitForFunction((s) => { const n = document.querySelector("#toast"); return n.classList.contains("show") && new RegExp(s).test(n.textContent); }, re.source, { timeout: 4000 }).catch(() => {});
  const cancelIn = async (page, id) => { if (!(await page.$("#drafts-panel"))) await page.click("#suspended"); await page.waitForSelector("#draft-cancel-" + id); await page.click("#draft-cancel-" + id); await yes(page); };
  await run("a lost answer, then it works", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 1366 });      // the notice stands clear of the list's buttons
    mock.state.drafts.push(draftOf(7, "ZZ.00.40001"));
    let cancel = "abort", suspend = "abort";
    await actionTap(page, "suspend", () => suspend);
    await actionTap(page, "cancel_draft", () => cancel);
    await addLine(page, "2000000000031");
    await page.click("#suspend"); await said(page, NOT_KNOWN);
    suspend = "pass";
    await page.click("#suspend"); await said(page, /Sale suspended as #8/);
    check("lost, then suspended: the error that it is not known has gone", (await toastText(page)) === "Sale suspended as #8.", await toastText(page));
    // an error about something else stays, the notice over it
    await cancelIn(page, 7); await said(page, NOT_KNOWN); await page.click("#drafts-panel-close");
    await addLine(page, "2000000000086");
    await page.click("#suspend"); await said(page, /Sale suspended as #9/);
    const both = await toastText(page);
    check("lost, then suspended: an error about another suspended sale stays", /^err: /.test(both) && /suspended sale #7 was cancelled/.test(both) && /Sale suspended as #9\./.test(both), both);
    cancel = "pass";
    await cancelIn(page, 7); await said(page, /#7 cancelled/);
    check("lost, then cancelled: the error that it is not known has gone", (await toastText(page)) === "Suspended sale #7 cancelled.", await toastText(page));
    check("a lost answer, then it works: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // The sale on screen came from suspended sale 7, and nobody knows whether Cancel worked. Only a list that was really read,
  // in the mode of that sale, and without 7 in it frees the sale; the words fit a cancelled and a posted one.
  const GONE = { en: "Suspended sale #7 is no longer in the list. The till cannot tell whether it was cancelled or posted in the meantime. What is on screen is a new sale now: look in Tickets before you post it.",
    ru: "Отложенной продажи №7 больше нет в списке. Касса не может определить, отменили её или за это время провели. На экране теперь новая продажа: посмотрите «Чеки», прежде чем проводить её." };
  const onScreen = (page) => page.evaluate(() => [S.sale.draft_id, S.sale.lines.length, !!document.querySelector(".resumed")].join());
  const resumed7 = async (o = {}) => {
    const s = await setup(browser, { width: 1024, height: 768 }, o);
    mock.state.drafts.push(Object.assign(draftOf(7, "ZZ.00.40001"), { mode: o.mode || "training" }));
    await s.page.click("#suspended"); await s.page.click("#draft-resume-7"); await s.page.waitForSelector(".resumed");
    return s;
  };
  for (const lang of ["en", "ru"]) await run(`cancelled, the answer lost, that sale on screen ${lang}`, async () => {
    const { ctx, page, errors } = await resumed7(), N = `cancel lost, on screen ${lang}: `;
    await page.evaluate((l) => setLang(l), lang);
    await actionTap(page, "cancel_draft", lostAnswer);
    await cancelIn(page, 7); await said(page, /№7 больше нет|#7 is no longer/);
    check(N + "said that it is gone, and that the till cannot tell why", (await toastText(page)) === "err: " + GONE[lang], await toastText(page));
    check(N + "the sale stays, as a new one", (await onScreen(page)) === ",1,false", await onScreen(page));
    await page.click("#drafts-panel-close");
    await page.click("#suspend"); await page.waitForFunction(() => !S.sale.lines.length, null, { timeout: 3000 }).catch(() => {});
    check(N + "it can be suspended again, under a new number", mock.state.drafts.map((d) => d.draft_id).join() === "8", JSON.stringify(mock.state.drafts.map((d) => d.draft_id)));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("cancel not known, the sale on screen: when it stays as it is", async () => {
    const { ctx, page, errors } = await resumed7(), N = "cancel not known, on screen: ";
    let drafts = "pass";
    await actionTap(page, "drafts", () => drafts);
    let cancel = "abort";
    await actionTap(page, "cancel_draft", () => cancel);
    await cancelIn(page, 7); await said(page, NOT_KNOWN);
    check(N + "still in the list: nothing changes, and it is said to be not known", (await onScreen(page)) === "7,1,true" && NOT_KNOWN.test(await toastText(page)), await onScreen(page) + " " + await toastText(page));
    drafts = "abort"; cancel = "abort";
    mock.state.drafts = [];                          // it arrives after all; the list cannot be read
    await cancelIn(page, 7); await page.waitForSelector("#drafts-err");
    check(N + "the list was not read: the same", (await onScreen(page)) === "7,1,true" && NOT_KNOWN.test(await toastText(page)), await onScreen(page) + " " + await toastText(page));
    drafts = "pass";
    await page.click("#drafts-again"); await said(page, /#7 is no longer/);
    check(N + "read again, and it is not there: the sale is free", (await onScreen(page)) === ",1,false" && (await toastText(page)) === "err: " + GONE.en, await onScreen(page) + " " + await toastText(page));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("cancel not known, the till in the other mode since", async () => {
    const { ctx, page, errors } = await resumed7(), N = "cancel not known, other mode: ";
    await actionTap(page, "cancel_draft", () => "abort");
    await page.click("#suspended"); await page.waitForSelector("#draft-cancel-7");
    mock.switchModeBehind("live");
    await cancelIn(page, 7); await said(page, NOT_KNOWN); await page.waitForFunction(() => S.mode === "live");
    check(N + "the Live list says nothing about a test sale: the sale keeps its number", (await onScreen(page)) === "7,1,true" && mock.state.drafts.length === 1, await onScreen(page));
    await page.click("#drafts-panel-close");
    mock.switchModeBehind("training"); mock.state.drafts = [];
    await page.click("#suspended"); await said(page, /#7 is no longer/);
    check(N + "the training list does", (await onScreen(page)) === ",1,false", await onScreen(page));
    await page.click("#drafts-panel-close");
    mock.switchModeBehind("live"); await page.evaluate(() => api("ping"));
    check(N + "and a test sale freed of its number is still asked about before it becomes a real one", await page.evaluate(() => S.sale.made_in === "training" && S.mode === "live"));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // the list is opened again while the answer to Cancel is still on its way: the answer says it, not the list
  await run("cancelled, the list read before the answer comes", async () => {
    const { ctx, page, errors } = await resumed7(), N = "cancel, the list first: ";
    let answer; const gate = new Promise((ok) => { answer = ok; });
    await page.route(API, async (r) => {
      const b = JSON.parse(r.request().postData() || "{}");
      if (b.action !== "cancel_draft") return r.fallback();
      const [status, data] = mock.handle(b);
      await gate;
      return r.fulfill({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) });
    });
    await cancelIn(page, 7); await page.click("#drafts-panel-close");
    await page.click("#suspended"); await page.waitForFunction(() => /No sale is suspended/.test((document.querySelector("#drafts") || {}).textContent));
    check(N + "nothing is said before the answer", !/^err|no longer/.test(await toastText(page)) && (await onScreen(page)) === "7,1,true", await toastText(page) + " " + await onScreen(page));
    answer(); await said(page, /#7 cancelled/);
    check(N + "then that it is cancelled, and the sale is a new one", (await toastText(page)) === "Suspended sale #7 cancelled." && (await onScreen(page)) === ",1,false", await toastText(page) + " " + await onScreen(page));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("posted on another iPad, Cancel not known", async () => {
    const { ctx, page, errors } = await resumed7({ mode: "live" }), N = "posted elsewhere, cancel not known: ", had = mock.state.tickets.length;
    const token = await page.evaluate(() => S.token), l = mock.state.drafts[0].lines[0];
    await actionTap(page, "cancel_draft", () => "abort");
    await page.click("#suspended"); await page.waitForSelector("#draft-cancel-7");
    mock.handle({ action: "post", token, expect_mode: "live", sale: { draft_id: 7, seller: "Zz Rep B.", walk_in: true, lines: [{ piece_id: l.piece_id, price_uzs: l.price_uzs, discount_pct: 0 }], payments: [{ method: "cash", amount: l.price_uzs }] } });
    await cancelIn(page, 7); await said(page, /#7 is no longer/);
    check(N + "the colleague's sale is there; never said to be cancelled", mock.state.tickets.length === had + 1 && (await toastText(page)) === "err: " + GONE.en, await toastText(page));
    await page.click("#drafts-panel-close"); await page.click("#toast .toast-x");
    await toPay(page, { walkIn: false }); await addPay(page, "cash", "245 000 000"); await post(page);
    await waitOutcome(page, /not in stock/);
    check(N + "pressing Post all the same is refused: one ticket", mock.state.tickets.length === had + 1, String(mock.state.tickets.length - had));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // Nobody pressed Cancel here: a colleague took it away, and the server's refusal names the number
  for (const how of ["suspend", "post"]) await run("taken away on another iPad, then " + how, async () => {
    const { ctx, page, errors } = await resumed7({ mode: "live" }), N = `taken away elsewhere, ${how}: `;
    mock.state.drafts = [];
    if (how === "suspend") await page.click("#suspend");
    else { await toPay(page, { walkIn: false }); await addPay(page, "cash", "245 000 000"); await post(page); await waitOutcome(page, /no longer exists/); }
    await said(page, /#7 is no longer/);
    check(N + "said that it is gone, and the sale is a new one", (await toastText(page)) === "err: " + GONE.en && (await onScreen(page)) === ",1,false", await toastText(page) + " " + await onScreen(page));
    if (how === "suspend") { await page.click("#suspend"); await page.waitForFunction(() => !S.sale.lines.length, null, { timeout: 3000 }).catch(() => {}); }
    check(N + (how === "suspend" ? "it can be suspended again" : "the refusal stays on the review"), how === "suspend" ? mock.state.drafts.length === 1 : /no longer exists/.test(await page.$eval("#main", (n) => n.textContent)));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // The till was switched to Live since: "not found" then only says that the number belongs to the other mode
  await run("resumed in Training, the till switched to Live", async () => {
    const { ctx, page, errors } = await resumed7(), N = "resumed in Training, now Live: ", had = mock.state.tickets.length;
    mock.switchModeBehind("live");
    await page.click("#suspend"); await said(page, /switched to live/i); await page.waitForFunction(() => S.mode === "live");
    await page.click("#suspend"); await said(page, /#7 belongs to Training/);
    await page.waitForTimeout(300);
    check(N + "the sale keeps its number, and nothing is said about the list", (await onScreen(page)) === "7,1,true" && !/no longer in the list/.test(await toastText(page)) && mock.state.drafts.length === 1, await onScreen(page) + " " + await toastText(page));
    await toPay(page, { walkIn: false }); await addPay(page, "cash", "245 000 000"); await toReview(page);
    await page.click("#post"); await page.waitForTimeout(500);
    check(N + "Post makes no real ticket of it", mock.state.tickets.length === had, String(mock.state.tickets.length - had));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // the way out of a sale whose number belongs to the other mode: it is named, and an emptied sale lets the number go
  for (const lang of ["en", "ru"]) await run("a number of the other mode, the way out " + lang, async () => {
    const { ctx, page, errors } = await resumed7(), N = `a number of the other mode ${lang}: `;
    await page.evaluate((l) => setLang(l), lang);
    mock.switchModeBehind("live");
    await page.click("#suspend"); await page.waitForFunction(() => S.mode === "live");
    await page.click("#suspend"); await said(page, /Take the pieces off|Уберите изделия/);
    check(N + "said where it belongs and what to do", (await toastText(page)) === "err: " + { en: "Suspended sale #7 belongs to Training and stays in its list. Take the pieces off to begin a new sale.", ru: "Отложенная продажа №7 относится к режиму «Обучение» и остаётся в его списке. Уберите изделия, чтобы начать новую продажу." }[lang], await toastText(page));
    await page.click("#lines .line .btn.subtle"); await addLine(page, "2000000000031");
    check(N + "emptied, a new piece: a new sale of the mode the till is in now", (await onScreen(page)) === ",1,false" && await page.evaluate(() => S.sale.made_in === "live"), await onScreen(page));
    await page.click("#suspend"); await page.waitForFunction(() => !S.sale.lines.length, null, { timeout: 3000 }).catch(() => {});
    check(N + "it can be suspended, the practice one still stands", mock.state.drafts.map((d) => d.draft_id + d.mode).join() === "7training,8live", mock.state.drafts.map((d) => d.draft_id + d.mode).join());
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // Suspended in the other mode it would come back as a sale of that mode: the question of Post comes before that
  for (const [from, to, re] of [["training", "live", /Suspend this as a real sale\?/], ["live", "training", /Suspend this as a test sale\?/]]) await run(`begun in ${from}, suspended in ${to}`, async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { mode: from }), N = `begun in ${from}, suspended in ${to}: `;
    const asks = () => page.waitForSelector(".kit-confirm", { timeout: 2000 }).then((n) => n.textContent(), () => "");
    await addLine(page, "2000000000031"); mock.switchModeBehind(to);
    await page.click("#suspend"); await page.waitForFunction((m) => S.mode === m, to); await page.waitForTimeout(150);
    await page.click("#suspend"); const q = await asks();
    check(N + "it is asked first", re.test(q) && !mock.state.drafts.length, q);
    if (q) { await no(page); await page.waitForTimeout(150); }
    check(N + "No: it is not suspended, and the sale stays", !mock.state.drafts.length && (await onScreen(page)) === ",1,false", await onScreen(page));
    await page.click("#suspend"); if (await asks()) await yes(page); await said(page, /Sale suspended as #8/);
    check(N + "Yes: suspended, in the mode that was agreed to", mock.state.drafts.map((d) => d.mode).join() === to, JSON.stringify(mock.state.drafts.map((d) => d.mode)));
    check(N + "no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("suspended, and the list does not come", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    const list = await actionTap(page, "drafts", (b, n) => (n === 1 ? "hold" : "pass"));
    await page.click("#suspend"); await said(page, /Sale suspended as #8/);
    for (let k = 0; !list.held.length && k < 100; k++) await page.waitForTimeout(10);
    await page.waitForTimeout(100);
    check("suspended, list late: the old lines are off the screen at once", (await page.$$("#lines .line")).length === 0 && !!(await page.$("#lines .empty")) && list.held.length === 1);
    await addLine(page, "2000000000048"); await page.click("#suspend"); await said(page, /Sale suspended as #9/);
    check("suspended, list late: the next sale can be suspended meanwhile", mock.state.drafts.length === 2, String(mock.state.drafts.length));
    await list.late();
    check("suspended, list late: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // slice 6.7: the search of the client panel has its magnifier, as the search of the sale
  await run("client search magnifier", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 });
    await page.click("#find-client"); await page.waitForSelector("#client-q");
    const g = await page.evaluate(() => { const i = document.querySelector("#client-q"), s = i.parentElement.querySelector(".glass svg"); if (!s) return null;
      const a = s.getBoundingClientRect(), b = i.getBoundingClientRect(); return { clear: a.left > b.left && a.right < b.left + parseFloat(getComputedStyle(i).paddingLeft), level: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) <= 1.5, wide: b.width > 300 }; });
    check("client search: its magnifier, clear of the text, the field as wide as before", !!g && g.clear && g.level && g.wide, JSON.stringify(g));
    await page.fill("#client-q", "Соколова"); await page.waitForSelector("#client-results .cl-row");
    check("client search: typing keeps the field and the focus", await page.evaluate(() => document.activeElement.id === "client-q" && document.activeElement.value === "Соколова"));
    check("client search magnifier: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("suspend: a broken line and a failed server", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await addLine(page, "2000000000031");
    const how = ["abort", { status: 504, body: {} }];
    await actionTap(page, "suspend", (b, n) => how[n - 1]);
    await page.click("#suspend");
    const t1 = await errorSaid(page);
    check("suspend: a cut connection proves nothing either", /^No answer came\. It is not known whether/.test(t1), t1);
    await page.click("#toast .toast-x");
    await page.click("#suspend");
    const t2 = await errorSaid(page);
    check("suspend: nor does a server that failed on the way", /^The server answered with an error \(504\)\. It is not known whether/.test(t2), t2);
    check("suspend, a broken line: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("client search without an answer", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await actionTap(page, "crm:clients", "hold", 500);
    await page.click("#find-client"); await page.fill("#client-q", "Соколова");
    const t = await page.waitForSelector("#client-panel .form-err", { timeout: 4000 }).then((n) => n.textContent()).catch(() => "");
    check("client search: no answer in the time limit is said", t === "The server did not answer. Try again.", t);
    check("client search: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // ------------------------------------------------------ suspended sales that could not be read are not "Suspended (0)"
  for (const lang of ["en", "ru"]) {
    await run(`suspended not read ${lang}`, async () => {
      const N = `suspended not read ${lang}: `, L = (en, ru) => (lang === "ru" ? ru : en);
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      mock.state.drafts.push(draftOf(7, "ZZ.00.40001"));
      let how = "abort";
      await actionTap(page, "drafts", () => how);
      await page.evaluate((l) => { S.drafts = null; setLang(l); return loadDrafts(); }, lang);      // the first reading, lost
      const word = async () => norm(await page.textContent("#suspended"));
      check(N + "the button gives no number", (await word()) === L("Suspended", "Отложенные"), await word());
      await page.click("#suspended");
      await page.waitForSelector("#drafts-err", { timeout: 4000 });
      const parts = async () => (await page.$$eval("#drafts-err p", (ns) => ns.map((n) => n.textContent))).join("|");
      const t = await parts();
      check(N + "the panel says so, and why", t === L("The suspended sales could not be read.|No connection. Check the Wi-Fi and try again.", "Отложенные продажи не удалось прочитать.|Нет связи. Проверьте Wi-Fi и попробуйте ещё раз."), t);
      check(N + "and never that there are none", !(await page.textContent("#drafts")).includes(L("No sale is suspended.", "Отложенных продаж нет.")));
      how = "pass";
      await page.click("#drafts-again"); await page.waitForSelector("#drafts .draft");
      check(N + "Try again reads them", !(await page.$("#drafts-err")) && (await word()) === L("Suspended (1)", "Отложенные (1)"), await word());
      await page.click("#drafts-panel-close");
      how = { status: 500, body: { error: "Something went wrong on the server." } };
      await page.click("#suspended"); await page.waitForSelector("#drafts-err");
      check(N + "an older list stays under the same line, said to be older; the number goes", (await page.$$("#drafts .draft")).length === 1 &&
        (await parts()).endsWith(L("|Below is the list as it was last read.", "|Ниже список, прочитанный раньше.")) && (await word()) === L("Suspended", "Отложенные"), await parts());
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }

  // ------------------------------------------ I3: Sales rights, no CRM view right
  await run("sales only, no crm", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    await login(page, "nocrm");
    await page.waitForSelector("#screen-sale");
    check("sales only: rights.crm is false", await page.evaluate(() => S.rights.crm === false));
    await page.click("a.kit-tab[href='#/tickets']");
    await page.waitForSelector("#screen-tickets tr.tk-row");
    const list = norm(await page.textContent("#screen-tickets"));
    const row = norm(await page.textContent("#screen-tickets tr.tk-row:has(.tk-no:text-is('D-000002')) .tk-client"));
    const phNo = await page.getAttribute("#tk-q", "placeholder");
    check("sales only: the search hint does not promise a client name", !/client|клиент/i.test(phNo) && /ticket|чек/i.test(phNo), phNo);
    check("sales only: the list shows the client reference, not the name", row === "DLD-9001" && !/Соколова/.test(list), row);
    const listCall = mock.state.calls.filter((c) => c.action === "tickets").pop();
    const [, listRes] = mock.handle(Object.assign({}, listCall));
    check("sales only: no client_name in the list answer", listRes.rows.every((r) => !("client_name" in r)), JSON.stringify(listRes.rows[0]));
    await page.click("#screen-tickets tr.tk-row:has(.tk-no:text-is('D-000002'))");
    await page.waitForSelector("#screen-ticket .tl-row");
    await page.click("#show-receipt");
    await page.waitForSelector("#screen-ticket .receipt");
    const det = norm(await page.evaluate(() => document.querySelector("#screen-ticket").innerText));
    check("sales only: the receipt says Client: DLD-9001, without the name", /Client: DLD-9001/.test(det) && !/Соколова/.test(det), det);
    await page.goBack();
    await page.waitForSelector("#screen-tickets tr.tk-row");
    await page.click("#screen-tickets tr.tk-row:has(.tk-no:text-is('C-104230'))");
    await page.waitForSelector("#screen-ticket .tl-row");
    const det2 = norm(await page.evaluate(() => document.querySelector("#screen-ticket").innerText));
    check("sales only: Colibri's raw client text is not shown", !/Zz Invented Buyer/.test(det2), det2);
    // a walk-in receipt is unchanged
    const tok = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_session")).token);
    const [, d1] = mock.handle({ action: "ticket", token: tok, ticket_id: "30000000-0000-4000-8000-000000000003" });
    check("sales only: a Walk-in receipt keeps 'Client: Walk-in'", /Client: Walk-in/.test(d1.ticket.receipt_text));
    const p = mock.state.pieces.find((x) => x.serial === "ZZ.00.30001");
    const [st403, b403] = mock.handle({ action: "post", token: tok, expect_mode: "training", sale: { client_id: "DLD-9001", seller: "Zz Rep A.",
      lines: [{ piece_id: p.piece_id, price_uzs: 31500000 }], payments: [{ method: "cash", amount: 31500000 }] } });
    check("sales only: (contract) a post naming a client is 403", st403 === 403 && b403.error === "Your account cannot attach clients — use Walk-in.", b403.error);
    // the page posts Walk-in, which goes through
    await page.click("a.kit-tab[href='#/sale']");
    await page.waitForSelector("#screen-sale");
    await addLine(page, "2000000000031");
    await toPay(page);
    await addPay(page, "cash", "31 500 000");
    await post(page);
    await page.waitForSelector("#screen-receipt .receipt");
    check("sales only: a Walk-in sale posts", /T-000001/.test(await page.textContent("#screen-receipt")));
    check("sales only: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------- wave 4.2b: View in CRM keeps the sale; the post right opens a ticket; notes
  await run("view in CRM keeps the sale", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    // the CRM's page, as a stand-in: its own Back steps back in the history (ui/back.js kitBackGo)
    await page.route(ROOT + "crm/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><title>crm</title><p id=crm>CRM</p>" }));
    await addLine(page, "2000000000031");
    await addLine(page, "ZZ.00.20001");
    await page.selectOption("#seller", "Zz Rep B.");
    await openSokolova(page);
    const a = await page.$("#client-card a.cc-crm");
    check("view in CRM: opens in the same tab (no target), at the CRM's card", (await a.getAttribute("target")) === null && /^\.\.\/crm\/#DLD-9001$/.test(await a.getAttribute("href")));
    await page.click("#client-card .cc-crm");
    await page.waitForURL(ROOT + "crm/#DLD-9001");
    const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_kept_sale") || "null"));
    const mark = await page.evaluate(() => JSON.parse(sessionStorage.getItem("delardi_back") || "null"));
    check("view in CRM: the sale was set aside in this tab", kept && kept.sale.lines.length === 2 && kept.sale.seller === "Zz Rep B.", JSON.stringify(kept));
    check("view in CRM: the way back was marked for the CRM page (from the till)", mark && mark.from === "registry" && /crm\/#DLD-9001$/.test(mark.to), JSON.stringify(mark));
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref && document.querySelectorAll("#lines .line").length === 2);
    check("view in CRM: back in the till, the sale is as it was", await page.evaluate(() => S.sale.lines.map((l) => l.serial).join() === "ZZ.00.30001,ZZ.00.20001" && S.sale.seller === "Zz Rep B."));
    check("view in CRM: what was set aside is used once", await page.evaluate(() => sessionStorage.getItem("sales_kept_sale") === null));
    // with a client chosen and a new client held, both come back too
    await holdNew(page, "Zz Round Trip");
    await openSokolova(page);
    await page.click("#client-card .cc-crm");
    await page.waitForURL(ROOT + "crm/#DLD-9001");
    await page.goBack();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref && document.querySelectorAll("#lines .line").length === 2);
    check("view in CRM: a held new client comes back with the sale", await page.evaluate(() => S.sale.new_client && S.sale.new_client.name === "Zz Round Trip"));
    check("view in CRM: only the page, the APIs and the CRM page are asked", foreign.length === 0, foreign.join(" "));
    check("view in CRM: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // F5: a new client on the sale: one button edits the form, the other changes the client
  for (const lang of ["en", "ru"]) {
    await run(`new client buttons ${lang}`, async () => {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
      await page.evaluate((l) => { setLang(l); S.sale.new_client = { name: "Zz Новикова Елена", phone: null, gender: null, dob: null, dobText: "", owner: null, how_met: null, note: null }; renderAll(); }, lang);
      const t = async (sel) => norm(await page.textContent(sel));
      const edit = await t("#edit-new-client"), change = await t("#find-client");
      check(`new client ${lang}: two buttons, two words`, edit !== change && edit === (lang === "ru" ? "Изменить" : "Edit") && change === (lang === "ru" ? "Сменить клиента" : "Change client"), edit + " / " + change);
      await page.click("#edit-new-client");
      check(`new client ${lang}: the first opens the form as typed`, (await valOf(page, "#add-name")) === "Zz Новикова Елена" && !(await page.$("#client-panel")));
      await page.evaluate(() => closeAddClient(true));
      await page.click("#find-client");
      check(`new client ${lang}: the second opens the search for another client`, !!(await page.$("#client-panel")) && !(await page.$("#add-name")));
      check(`new client ${lang}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    });
  }
};
