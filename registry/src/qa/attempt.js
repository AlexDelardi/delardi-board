// The one-time reference of a post (wave 6, slice 6.4, step B): the till asks the server by itself whether a sale was posted.
// One of the files qa/test.js runs; alone:  node qa/test.js attempt
// Every group ends with the count of tickets in the stand-in: never two for one sale, and none for a sale called "not posted".
const { mock, API, PAGE_URL, check, norm, setup, login, handedOver, addLine, toPay, addPay, toReview, outcomeText, waitOutcome, noHScroll,
  smallButtons, shot, CORS, lastTicket, readyToPost, cfInfo, yes } = require("./lib");

module.exports = async (run, browser) => {
  const PHONE = { width: 390, height: 844 }, IPAD = { width: 1024, height: 768 };
  const attemptIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_post_attempt") || "null"));
  const over = (page) => page.evaluate(() => S.attempt === null);       // the tab's copy goes a moment later ("ref told, then loaded again")
  const refusedIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_refused_sale") || "null"));
  /* The wire between the page and the stand-in. plan: { post_once, post_check, post }, each a word or (body, n, page) → a
     word: "pass"; "lost" (the request never arrives); "cut" (it arrives, the answer is lost); "twice" (the network sends it
     twice, the second answer comes back); "late" (no answer now, w.arrive() lets it arrive); "hold" (w.release()); "409"-like
     raw answers as { status, body }; { then: word } after another copy of the same request has arrived. w.log: every request
     as it left, with what the tab kept at that moment. */
  async function wire(page, plan) {
    const w = { log: [], late: [], held: [], plan: plan || {} };
    const n = {};
    await page.route(API, async (r) => {
      let b = {};
      try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* the preflight */ }
      if (!["post", "post_once", "post_check"].includes(b.action)) return r.fallback();
      n[b.action] = (n[b.action] || 0) + 1;
      const kept = await attemptIn(page).catch(() => undefined);
      w.log.push({ action: b.action, ref: b.post_ref, mode: b.expect_mode, sale: b.sale, kept });
      let a = w.plan[b.action] || "pass";
      if (typeof a === "function") a = await a(b, n[b.action]) || "pass";
      const cut = () => r.abort("failed").catch(() => {});
      const say = ([status, data]) => r.fulfill({ status, contentType: "application/json", headers: CORS, body: typeof data === "string" ? data : JSON.stringify(data) }).catch(() => {});
      if (a.then) { mock.handle(b); a = a.then; }
      if (a === "pass") return say(mock.handle(b));
      if (a === "lost") return cut();
      if (a === "cut") { mock.handle(b); return cut(); }
      if (a === "twice") { mock.handle(b); return say(mock.handle(b)); }
      if (a === "late") { w.late.push(b); return cut(); }
      if (a === "hold") { w.held.push({ b, say }); return; }
      return say([a.status, a.body]);
    });
    w.arrive = () => mock.handle(w.late.shift());
    w.release = async () => { const h = w.held.shift(), got = mock.handle(h.b); await h.say(got); return got; };
    w.sent = (x) => w.log.filter((l) => l.action === x);
    return w;
  }
  const made = () => mock.state.tickets.length - 5;            // the stand-in starts with five
  const EN = {
    asking: /Checking whether the sale was posted…/, back: "Checked: this sale was not posted. You can post it again.",
    unsure: "It is not known yet whether this sale was posted.", other: "The frozen sale was posted by the person who sent it: Till Manager.",
    kept: "Checked: the sale sent by Till Manager was not posted. It is kept in this tab and comes back when Till Manager signs in here.",
  };
  const RU = {
    asking: /Проверяем, проведена ли продажа…/, back: "Проверено: эта продажа не проведена. Её можно провести снова.",
    unsure: "Пока неизвестно, проведена ли эта продажа.", other: "Замороженная продажа проведена. Её отправил(а) Till Manager.",
    kept: "Проверено: продажа не проведена. Её отправил(а) Till Manager. Она сохранена в этой вкладке и вернётся, когда Till Manager войдёт здесь.",
  };
  async function start(o = {}) {
    const s = await setup(browser, o.vp || IPAD, Object.assign({ clock: true }, o));
    if (o.lang === "ru") await s.page.evaluate(() => setLang("ru"));
    const w = await wire(s.page, o.plan);
    await readyToPost(s.page);
    return Object.assign(s, { w });
  }
  const receipt = (page) => page.waitForSelector("#screen-receipt .receipt .rc-ticket");
  const back = (page) => page.waitForSelector("#screen-review #post-outcome.refused");
  const unsure = (page) => page.waitForSelector("#post-outcome.unknown.asking");
  const stopped = (page) => page.waitForFunction(() => S.ask && S.ask.state === "stopped");
  const settledText = (page) => page.waitForSelector("#oc-settled").then(() => page.textContent("#oc-settled p")).then(norm);
  // asks until the till has an answer or has stopped asking by itself
  async function askOut(page) { for (const s of [2100, 5100, 10100]) { await page.waitForFunction(() => S.ask && S.ask.state === "waiting"); await page.clock.fastForward(s); } await stopped(page); }
  const end = async (name, s, tickets) => {
    check(name + `: ${tickets} ticket(s) in the stand-in at the end`, made() === tickets, String(made()));
    check(name + ": no script errors, nothing else asked for", s.errors.length === 0 && s.foreign.length === 0, s.errors.concat(s.foreign).join(" | "));
    await s.ctx.close();
  };

  /* ------------------------------------------------ the four answers, both languages, phone and iPad */
  for (const [where, vp, touch] of [["phone", PHONE, true], ["iPad", IPAD, true]]) for (const lang of ["en", "ru"]) {
    const T = lang === "ru" ? RU : EN, o = { vp, touch, lang, mode: "live" }, N = `ref ${where} ${lang} `;
    const fits = async (page, what) => { check(N + what + ": no sideways scroll, buttons of 44 px", await noHScroll(page) && (await smallButtons(page)).length === 0, (await smallButtons(page)).join()); await shot(page, `c3-${what.replace(/\W+/g, "-")}-${vp.width}-${lang}`); };
    await run(N + "posted, the answer lost", async () => {
      let free; const gate = new Promise((ok) => { free = ok; });
      const s = await start({ ...o, plan: { post_once: "cut", post_check: async () => { await gate; return "pass"; } } });
      await s.page.click("#post");
      await s.page.waitForSelector("#post-outcome.asking");
      const t = await outcomeText(s.page);
      check(N + "asking: says it checks, the sale frozen, no Post", T.asking.test(t) && !(await s.page.$("#post")) && !!(await s.page.$("#frozen-sale")), t);
      await fits(s.page, "asking");
      free();
      await receipt(s.page);
      check(N + "posted: the receipt opens by itself, nothing pressed", /D-000003/.test(await s.page.textContent("#screen-receipt")) && (await over(s.page)));
      check(N + "posted: one post, one question, one reference kept before sending", s.w.log.map((l) => l.action).join() === "post_once,post_check" &&
        s.w.log[0].kept.ref === s.w.log[0].ref && s.w.log[0].kept.state === "sending" && s.w.log[1].ref === s.w.log[0].ref, JSON.stringify(s.w.log.map((l) => [l.action, l.ref])));
      await end(N + "posted", s, 1);
    });
    await run(N + "not posted", async () => {
      const s = await start({ ...o, plan: { post_once: (b, n) => (n === 1 ? "lost" : "pass") } });
      await s.page.click("#post");
      await back(s.page);
      const t = await outcomeText(s.page);
      check(N + "not posted: the sale is back with one sentence", t.includes(T.back) && (await s.page.evaluate(() => S.sale.lines.length + "/" + S.sale.payments.length + "/" + S.sale.seller)) === "1/1/Zz Rep A.", t);
      await fits(s.page, "not posted");
      await s.page.clock.fastForward(60000);
      check(N + "not posted: the till does not post it by itself", s.w.sent("post_once").length === 1 && made() === 0);
      await s.page.click("#post");
      await receipt(s.page);
      const refs = s.w.sent("post_once").map((l) => l.ref);
      check(N + "not posted: the next press of Post has a new reference", refs.length === 2 && refs[0] !== refs[1], refs.join());
      await end(N + "not posted", s, 1);
    });
    await run(N + "no answer yet", async () => {
      const s = await start({ ...o, plan: { post_once: "cut", post_check: "lost" } });
      await s.page.click("#post");
      await unsure(s.page);
      check(N + "no answer: says it is not known yet", (await outcomeText(s.page)).startsWith(T.unsure), await outcomeText(s.page));
      await askOut(s.page);
      check(N + "no answer: asked at once, then after 2, 5 and 10 s, then no more by itself", s.w.sent("post_check").length === 4, String(s.w.sent("post_check").length));
      check(N + "no answer: still frozen, never not posted, no Post", (await outcomeText(s.page)).startsWith(T.unsure) && !(await s.page.$("#post")) && (await attemptIn(s.page)).state === "unknown");
      await fits(s.page, "no answer");
      s.w.plan.post_check = "pass";
      await s.page.click("#oc-ask");
      await receipt(s.page);
      await end(N + "no answer", s, 1);
    });
    for (const posted of [true, false]) await run(N + "another person, " + (posted ? "posted" : "not posted"), async () => {
      const s = await start({ ...o, plan: { post_once: posted ? "cut" : "lost", post_check: "lost" } });
      await s.page.click("#post");
      await unsure(s.page);
      await s.page.evaluate(() => lockDown());
      await handedOver(s.page);
      s.w.plan.post_check = "pass";
      await login(s.page, "nocrm");
      const t = await settledText(s.page), all = await s.page.textContent("#app");
      check(N + `another person (${posted}): one sentence, posted or not posted`, t === (posted ? T.other : T.kept), t);
      check(N + `another person (${posted}): no number, no total, no piece of it`, !/D-0000|31.500.000|ZZ\.00/.test(all) && (await over(s.page)));
      check(N + `another person (${posted}): the till is free for their own sale`, !!(await s.page.$("#screen-sale #q")) && (await s.page.evaluate(() => S.sale.lines.length)) === 0);
      await fits(s.page, "another person " + (posted ? "posted" : "not posted"));
      await s.page.click("#oc-settled-ok");
      check(N + `another person (${posted}): closed`, !(await s.page.$("#oc-settled")));
      await s.page.evaluate(() => lockDown());
      await handedOver(s.page);
      await login(s.page, "demo");
      if (posted) check(N + "another person: posted, so nothing comes back to the sender", (await s.page.evaluate(() => S.sale.lines.length)) === 0 && (await refusedIn(s.page)) === null);
      else {
        await back(s.page);
        check(N + "another person: not posted, so the sender gets it back, editable, asked about once only", (await outcomeText(s.page)).includes(T.back) && !!(await s.page.$("#post")) && (await refusedIn(s.page)) === null);
      }
      await end(N + "another person", s, posted ? 1 : 0);
    });
  }

  /* ---------------------------------------------------------- late, doubled, held */
  for (const mode of ["live", "training"]) {
    await run(`ref ${mode}: no answer in 31 s, not posted, then the first request arrives`, async () => {
      const s = await start({ mode, plan: { post_once: (b, n) => (n === 1 ? "hold" : "pass") } });
      await s.page.click("#post");
      await s.page.waitForSelector("#post-outcome.sending");
      await s.page.clock.fastForward(29000);
      check(`ref ${mode} 29 s: nothing is asked while the answer is still awaited`, s.w.sent("post_check").length === 0);
      await s.page.clock.fastForward(2000);
      await back(s.page);
      const [st, d] = await s.w.release();                     // the first request arrives now
      check(`ref ${mode} late: the reference is closed, the late request is refused`, st === 409 && /closed as not posted/.test(d.error) && made() === 0, JSON.stringify(d));
      await s.page.waitForTimeout(200);
      check(`ref ${mode} late: its answer changes nothing on the page`, (await outcomeText(s.page)).includes(EN.back) && (await s.page.evaluate(() => S.sale.lines.length)) === 1);
      await s.page.click("#post");
      await receipt(s.page);
      await end(`ref ${mode} late`, s, 1);
    });
    await run(`ref ${mode}: the network sends it twice`, async () => {
      const s = await start({ mode, plan: { post_once: "twice" } });
      await s.page.dblclick("#post");
      await receipt(s.page);
      check(`ref ${mode} twice: the second copy gets the same ticket`, s.w.sent("post_check").length === 0 && s.w.sent("post_once").length === 1);
      await end(`ref ${mode} twice`, s, 1);
    });
    await run(`ref ${mode}: one copy posted, the other cut`, async () => {
      const s = await start({ mode, plan: { post_once: { then: "lost" } } });
      await s.page.click("#post");
      await receipt(s.page);
      await end(`ref ${mode} one of two`, s, 1);
    });
  }
  await run("ref a late answer after 31 s, the question not answered", async () => {
    const s = await start({ mode: "live", plan: { post_once: "hold", post_check: "lost" } });
    await s.page.click("#post");
    await s.page.clock.fastForward(31000);
    await unsure(s.page);
    await s.w.release();
    await receipt(s.page);
    check("ref late answer: posted is posted, whenever it comes", await over(s.page));
    await end("ref late answer", s, 1);
  });
  await run("ref still running", async () => {
    let finish = null;
    const s = await start({ mode: "live", plan: { post_once: (b) => { finish = mock.begin(b); return "lost"; } } });
    await s.page.click("#post");
    await unsure(s.page);
    check("ref running: says honestly that it is not known yet", /^It is not known yet whether this sale was posted\. The server is still working on this sale\. The till asks again by itself/.test(await outcomeText(s.page)), await outcomeText(s.page));
    await s.page.clock.fastForward(2100);
    await s.page.waitForFunction(() => S.ask && S.ask.state === "waiting");
    check("ref running: asked again after 2 s", s.w.sent("post_check").length === 2);
    finish();
    await s.page.clock.fastForward(5100);
    await receipt(s.page);
    await end("ref running", s, 1);
  });
  await run("ref the connection returns", async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    await askOut(s.page);
    s.w.plan.post_check = "pass";
    await s.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await back(s.page);
    check("ref online: asked as soon as the connection returns", s.w.sent("post_check").length === 5);
    await end("ref online", s, 0);
  });
  await run("ref a question never answered", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut", post_check: (b, n) => (n === 1 ? "hold" : "pass") } });
    await s.page.click("#post");
    await s.page.waitForSelector("#post-outcome.asking");
    await s.page.clock.fastForward(31000);
    await unsure(s.page);
    await s.page.clock.fastForward(2100);
    await receipt(s.page);
    await end("ref question held", s, 1);
  });

  /* ------------------------------------------------- only the exact answer counts */
  const NO = [["a 400 unknown action", { status: 400, body: { error: "Unknown action: post_check" } }], ["a 404", { status: 404, body: {} }], ["a 403", { status: 403, body: { error: "Your account cannot make sales." } }],
    ["a 409", { status: 409, body: { error: "piece ZZ.00.30001 is not in stock" } }], ["a 500", { status: 500, body: { error: "Something went wrong on the server." } }], ["a page", { status: 200, body: "<html>proxy</html>" }],
    ["an empty answer", { status: 200, body: {} }], ["Not_Posted", { status: 200, body: { state: "Not_Posted" } }], ["an error that says not_posted", { status: 500, body: { state: "not_posted" } }],
    ["posted without a ticket", { status: 200, body: { state: "posted" } }], ["posted, mine, without a ticket", { status: 200, body: { state: "posted", mine: true } }]];
  await run("ref no answer is ever not posted", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut" } });
    let now = NO[0][1];
    s.w.plan.post_check = () => now;
    await s.page.click("#post");
    await unsure(s.page);
    for (const [name, a] of NO) {
      now = a;
      await s.page.evaluate(() => askPosted());
      await s.page.waitForFunction(() => S.ask && S.ask.state !== "asking");
      check("ref " + name + ": the sale stays frozen, never not posted", (await outcomeText(s.page)).startsWith(EN.unsure) && !(await s.page.$("#post")) && (await attemptIn(s.page)).state === "unknown" && !(await s.page.$("#oc-settled")), await outcomeText(s.page));
    }
    s.w.plan.post_check = "pass";
    await s.page.evaluate(() => askPosted());
    await receipt(s.page);
    await end("ref no answer", s, 1);
  });
  await run("ref a ticket that is not this sale", async () => {
    for (const [name, patch] of [["another total", { total: 1 }], ["another mode", { mode: "training" }]]) {
      const s = await start({ mode: "live", plan: { post_once: "cut", post_check: (b) => ({ status: 200, body: Object.assign(mock.handle(b)[1], patch) }) } });
      await s.page.click("#post");
      await stopped(s.page);
      const t = await outcomeText(s.page);
      check(`ref ${name}: never taken for this sale; frozen, and it says so`, /^Sale status unknown\./.test(t) && /found a ticket with another total or mode/.test(t) && !(await s.page.$("#screen-receipt")) && !(await s.page.$("#post")), t);
      check(`ref ${name}: Tickets can be checked, and the server asked again`, !!(await s.page.$("#oc-check")) && !!(await s.page.$("#oc-ask")) && (await s.page.evaluate(() => S.mode)) === "live");
      await s.page.clock.fastForward(30000);
      check(`ref ${name}: not asked again by itself`, s.w.sent("post_check").length === 1);
      await end("ref " + name, s, 1);
    }
  });
  await run("ref answers to the post", async () => {
    // [the answer to the post, whether another copy posted it, what the person ends with]
    const ODD = [["a page", { status: 200, body: "<html>proxy</html>" }], ["a 200 of another reference", { status: 200, body: { state: "posted", post_ref: "10000000-0000-4000-8000-000000000001", status: "posted", ticket_id: "10000000-0000-4000-8000-000000000001", ticket_no: "D-000009", mode: "live", total: 31500000 } }],
      ["a 200 with another total", (b) => ({ status: 200, body: { state: "posted", post_ref: b.post_ref, status: "posted", ticket_id: "10000000-0000-4000-8000-000000000001", ticket_no: "D-000009", mode: "live", total: 1 } })],
      ["a 408", { status: 408, body: "" }], ["a 500", { status: 500, body: { error: "Something went wrong on the server." } }], ["a 502 page", { status: 502, body: "Bad gateway" }],
      ["a 409 without a sentence", { status: 409, body: "" }], ["a 400 without a sentence", { status: 400, body: "" }], ["a 403", { status: 403, body: { error: "Your account cannot make sales." } }],
      ["a 400 the till does not know", { status: 400, body: { error: "Body must be JSON." } }],
      ["belongs to another sale", { status: 409, body: { error: "This posting reference belongs to another sale." } }]];
    for (const [name, a] of ODD) for (const posted of [true, false]) {
      const s = await start({ mode: "live" });
      s.w.plan.post_once = (b) => { const x = typeof a === "function" ? a(b) : a; if (posted) mock.handle(b); return x; };
      await s.page.click("#post");
      if (posted) await receipt(s.page); else await back(s.page);
      const t = posted ? "" : await outcomeText(s.page);
      check(`ref ${name}, ${posted ? "" : "not "}posted: the server is asked, and its word stands`, s.w.sent("post_check").length === 1 && (posted || (name === "a 403" ? /Your account cannot make sales\./ : / the till does not know/.test(name) ? /Body must be JSON\./ : /Checked: this sale was not posted\. You can post it again\./).test(t)), t);
      check(`ref ${name}: the ticket is the stand-in's`, !posted || (await s.page.evaluate(() => S.lastPosted.ticket_id)) === lastTicket().ticket.ticket_id);
      await end(`ref ${name}, ${posted ? "" : "not "}posted`, s, posted ? 1 : 0);
    }
  });
  await run("ref refused by the server", async () => {
    const s = await start({ mode: "live" });
    mock.sellBehind("ZZ.00.30001");
    await s.page.click("#post");
    await back(s.page);
    check("ref refused: the refusal as before, nothing asked", /^Not posted\. No payment was recorded\. piece ZZ\.00\.30001 is not in stock/.test(await outcomeText(s.page)) && s.w.sent("post_check").length === 0, await outcomeText(s.page));
    mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").state = "in_stock";
    check("ref refused: a second copy of that request cannot post it either", /closed as not posted/.test(mock.handle({ action: "post_once", token: await s.page.evaluate(() => S.token), post_ref: s.w.log[0].ref, expect_mode: "live", sale: s.w.log[0].sale })[1].error));
    // a sentence the till does not know is a refusal too: post_once says 409 only for a sale it has closed
    s.w.plan.post_once = { status: 409, body: { error: "a new rule of the database" } };
    await s.page.evaluate(() => { S.refusal = null; renderAll(); });
    await s.page.click("#post");
    await waitOutcome(s.page, /a new rule of the database/);
    s.w.plan.post_once = { status: 409, body: { error: "This attempt was closed as not posted. Post the sale again." } };
    await s.page.click("#post");
    await waitOutcome(s.page, /Checked: this sale was not posted/);
    s.w.plan.post_once = { status: 400, body: { error: "A discount above 10% needs a reason. Write why on the sale." } };
    await s.page.click("#post");
    await waitOutcome(s.page, /needs a reason/);
    check("ref refused: every press had its own reference", new Set(s.w.sent("post_once").map((l) => l.ref)).size === 4 && s.w.sent("post_check").length === 0);
    await end("ref refused", s, 0);
  });

  /* -------------------------------------------------------- saved first, reload */
  await run("ref the tab cannot keep it", async () => {
    const s = await start({ mode: "live" });
    await s.page.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_post_attempt") throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    await s.page.click("#post");
    await back(s.page);
    check("ref storage: nothing is sent", s.w.log.length === 0 && /could not keep a copy of the sale, so it was not sent/.test(await outcomeText(s.page)), await outcomeText(s.page));
    await end("ref storage", s, 0);
  });
  for (const posted of [true, false]) await run("ref reload while sending, " + (posted ? "posted" : "not posted"), async () => {
    const s = await start({ mode: "live", plan: { post_once: "hold" } });
    await s.page.click("#post");
    await s.page.waitForSelector("#post-outcome.sending");
    const ref = (await attemptIn(s.page)).ref;
    if (posted) await s.w.release().catch(() => {});
    if (posted) await receipt(s.page);
    else {
      await s.page.reload();
      await back(s.page);
      check("ref reload: the kept reference is the one asked about", s.w.sent("post_check").length === 1 && s.w.sent("post_check")[0].ref === ref);
      await s.w.release();
    }
    await end("ref reload " + posted, s, posted ? 1 : 0);
  });
  await run("ref reload, posted meanwhile", async () => {
    const s = await start({ mode: "live", plan: { post_once: "hold" } });
    await s.page.click("#post");
    await s.page.waitForSelector("#post-outcome.sending");
    mock.handle(s.w.held[0].b);                                  // posted, the answer still on its way when the page goes
    await s.page.reload();
    await receipt(s.page);
    await end("ref reload, posted meanwhile", s, 1);
  });
  await run("ref told, then loaded again", async () => {
    // the answer came while a reload was on its way: the new page starts from the old address, and must not show an empty till
    const s = await start();
    await s.page.click("#post");
    await receipt(s.page);
    check("ref told: the tab's copy is still there for a moment", !!(await attemptIn(s.page)));
    await s.page.reload();
    await receipt(s.page);
    check("ref told: loaded again at the receipt itself: nothing to ask", s.w.sent("post_check").length === 0 && (await attemptIn(s.page)) === null);
    await s.page.click("#new-sale");
    await readyToPost(s.page);
    await s.page.click("#post");
    await receipt(s.page);
    await s.page.evaluate(() => { history.replaceState(null, "", "#/review"); });
    await s.page.reload();
    await receipt(s.page);
    check("ref told: loaded again, the till asks again and opens the receipt", s.w.sent("post_check").length === 1 && s.w.sent("post_once").length === 2);
    await s.page.clock.fastForward(3100);
    check("ref told: then the copy goes", (await attemptIn(s.page)) === null);
    await s.page.reload();
    await receipt(s.page);
    check("ref told: and nothing is asked any more", s.w.sent("post_check").length === 1);
    await end("ref told", s, 2);
  });
  /* ------------------------------------------------ the sale that came back survives a reload (comeback.js; UX-04 F1-F3) */
  const backIn = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_returned_sale") || "null"));
  const saleOn = (page) => page.evaluate(() => S.sale.lines.map((l) => l.serial + ":" + l.discount_pct).join() + "/" + S.sale.payments.map((p) => p.amount).join());
  const disc = async (page, v) => { await page.click("#back"); await page.waitForSelector("#screen-sale .l-disc"); await page.fill(".l-disc", v); };
  const STOCK = /piece ZZ\.00\.30001 is not in stock/i, SALE = "ZZ.00.30001:0/31500000";
  for (const how of ["asked", "refused"]) for (const wait of [0, 4000, 30000]) await run(`back: not posted (${how}), loaded again after ${wait / 1000} s`, async () => {
    const s = await start({ mode: "live", plan: how === "asked" ? { post_once: "lost" } : {} }), N = `back ${how} ${wait}: `;
    if (how === "refused") mock.sellBehind("ZZ.00.30001");
    await s.page.click("#post");
    await back(s.page);
    check(N + "its copy is in the tab, the frozen one is gone", (await backIn(s.page)).sale.lines.length === 1 && (await attemptIn(s.page)) === null);
    if (wait) await s.page.clock.fastForward(wait);
    const asked = s.w.sent("post_check").length;
    for (const n of [1, 2]) {
      await s.page.reload();
      await back(s.page);
      const t = await outcomeText(s.page);
      check(N + `reload ${n}: the same sale, the same words`, (await saleOn(s.page)) === SALE && (how === "asked" ? t.includes(EN.back) : STOCK.test(t) && !t.includes(EN.back)), t);
      check(N + `reload ${n}: Post only where it can help`, !!(await s.page.$("#post")) === (how === "asked") && !!(await s.page.$("#back")));
    }
    check(N + "nothing is asked again", s.w.sent("post_check").length === asked);
    // posted again: the copy in the tab is the new press's, and the older one is gone
    if (how === "asked") {
      s.w.plan.post_once = "hold";
      await s.page.click("#post");
      await s.page.waitForSelector("#post-outcome.sending");
      const ref = s.w.sent("post_once").pop().ref;
      await s.page.clock.fastForward(3100);
      check(N + "the next press keeps its own copy, alone", (await attemptIn(s.page)).ref === ref && (await backIn(s.page)) === null);
      await s.w.release();
      await receipt(s.page);
      await s.page.clock.fastForward(3100);
      await s.page.click("#new-sale");
      await s.page.reload();
      await s.page.waitForSelector("#screen-sale #q");
      check(N + "posted: it does not come back", (await s.page.evaluate(() => S.sale.lines.length)) === 0);
    }
    await end(N, s, how === "asked" ? 1 : 0);
  });
  for (const wait of [0, 4000]) await run(`back: changed after ${wait / 1000} s, then loaded again`, async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost" } }), N = `back changed ${wait}: `;
    await s.page.click("#post");
    await back(s.page);
    if (wait) await s.page.clock.fastForward(wait);
    await disc(s.page, "6");                                     // typed, the field not left
    await s.page.reload();
    await s.page.waitForSelector("#screen-sale .l-disc");
    check(N + "the discount typed is there", (await saleOn(s.page)) === "ZZ.00.30001:6/31500000" && (await s.page.inputValue(".l-disc")) === "6", await saleOn(s.page));
    await s.page.evaluate(() => { location.hash = "#/review"; });
    await s.page.waitForSelector("#screen-pay #pay-rows");
    check(N + "the payment no longer fits, so there is no review", (await s.page.isDisabled("#to-review")) && /Overpaid/.test(await s.page.textContent("#why")));
    await s.page.reload();
    await s.page.waitForSelector("#screen-pay #pay-rows");
    await s.page.fill(".pay-row input.amt", "29610000");
    await s.page.reload();
    await s.page.waitForSelector("#screen-pay #pay-rows");
    check(N + "a corrected payment is there too", (await saleOn(s.page)) === "ZZ.00.30001:6/29610000" && !(await s.page.isDisabled("#to-review")), await saleOn(s.page));
    await disc(s.page, "7x");
    await s.page.reload();
    await s.page.waitForSelector("#screen-sale .l-disc");
    check(N + "a discount that cannot be read stays, marked, and holds the sale", (await s.page.inputValue(".l-disc")) === "7x" && (await s.page.isVisible(".l-err")) && (await s.page.isDisabled("#to-pay")));
    await end(N, s, 0);
  });
  await run("back: a changed price, loaded again", async () => {
    const s = await start({ mode: "live", plan: { post_once: { status: 409, body: { error: "The price of piece ZZ.00.30001 is 33 000 000 so'm in Inventory. Remove it and add it again." } } } }), N = "back price: ";
    await s.page.click("#post");
    await back(s.page);
    const was = await outcomeText(s.page);
    await s.page.reload();
    await back(s.page);
    check(N + "the same refusal, both prices, no Post", (await outcomeText(s.page)) === was && /33 000 000/.test(norm(await s.page.textContent("#review-lines"))) && !(await s.page.$("#post")), was);
    // the piece taken off: the refusal is over, also after a reload, and an empty sale is nothing to keep
    await s.page.click("#back");
    await s.page.click(".l-x");
    check(N + "the piece taken off: the refusal is over", (await backIn(s.page)).refusal === null);
    await addLine(s.page, "2000000000031");
    await s.page.reload();
    await s.page.waitForSelector("#screen-sale .line");
    check(N + "added again: kept again, without the old refusal", (await s.page.evaluate(() => S.sale.lines.length === 1 && S.refusal === null)));
    await end(N, s, 0);
  });
  await run("back: the only piece taken off", async () => {
    const s = await start({ mode: "training" }), N = "back emptied: ";
    mock.sellBehind("ZZ.00.30001");
    await s.page.click("#post");
    await back(s.page);
    await s.page.click("#back");
    await s.page.click(".l-x");
    const rest = () => s.page.evaluate(() => [S.sale.lines.length, S.sale.walk_in, S.sale.payments.length, S.sale.seller].join());
    await s.page.reload();
    await s.page.waitForSelector("#screen-sale #q");
    check(N + "loaded again: the client, the payment and the seller stay", (await rest()) === "0,true,1,Zz Rep A.", await rest());
    await s.page.evaluate(() => lockDown());
    await login(s.page, "demo");
    await s.page.waitForFunction(() => !S.locked && S.ref);
    check(N + "a lock and the same account: they stay too", (await rest()) === "0,true,1,Zz Rep A.", await rest());
    // the till is Live now: what is put on it is a live sale, and is kept as one
    mock.switchModeBehind("live");
    await s.page.evaluate(() => api("ping"));
    await s.page.waitForFunction(() => S.mode === "live");
    await addLine(s.page, "2000000000048");
    check(N + "begun again in Live: kept as a live sale", (await backIn(s.page)).mode === "live" && (await s.page.evaluate(() => S.sale.made_in)) === "live");
    await s.page.reload();
    await s.page.waitForSelector("#screen-sale .line");
    check(N + "and there after a reload", (await rest()).startsWith("1,true,1"));
    await end(N, s, 0);
  });
  for (const done of [true, false]) await run("back: loaded again while it is being suspended, " + (done ? "suspended" : "not"), async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost" } }), N = `back suspending ${done}: `;
    await s.page.click("#post");
    await back(s.page);
    await s.page.click("#back");
    await s.page.route(API, async (r) => {
      const b = JSON.parse(r.request().postData() || "{}");
      if (b.action !== "suspend") return r.fallback();
      if (done) mock.handle(b);                                  // done, and the page goes before the answer
      N_HELD.push(r);
    });
    const N_HELD = [];
    await s.page.click("#suspend");
    for (let k = 0; !N_HELD.length && k < 200; k++) await s.page.waitForTimeout(5);
    await s.page.reload();
    await s.page.waitForFunction(() => !S.locked && S.ref && Array.isArray(S.drafts));
    await s.page.waitForFunction((d) => (d ? S.sale.lines.length === 0 : S.sale.lines.length === 1 && S.back && !S.back.suspending), done);
    check(N + (done ? "it is in the suspended sales, not on screen as well" : "it is still on screen"),
      (await s.page.evaluate(() => S.drafts.length)) === (done ? 1 : 0) && ((await backIn(s.page)) === null) === done);
    await end(N, s, 0);
  });
  // slice 6.7, second round: the list cannot be read after the reload, so the mark must still be there for the next one
  await run("back: loaded again while it is being suspended, the list not read", async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost" } }), N = "back suspending, list not read: ", held = [];
    await s.page.click("#post");
    await back(s.page);
    await s.page.click("#back");
    let list = "abort";
    await s.page.route(API, async (r) => {
      const b = JSON.parse(r.request().postData() || "{}");
      if (b.action === "drafts" && list === "abort") return r.abort("failed");
      if (b.action !== "suspend") return r.fallback();
      mock.handle(b);                                              // done, and the page goes before the answer
      held.push(r);
    });
    await s.page.click("#suspend");
    for (let k = 0; !held.length && k < 200; k++) await s.page.waitForTimeout(5);
    for (const n of [1, 2]) {
      await s.page.reload();
      await s.page.waitForFunction(() => !S.locked && S.ref && S.draftsErr);
      check(N + `loaded again (${n}): not known yet, the sale on screen, and the tab still says so`, (await s.page.evaluate(() => S.sale.lines.length)) === 1 && (await backIn(s.page) || {}).suspending === true, JSON.stringify((await backIn(s.page) || {}).suspending));
    }
    list = "pass";
    await s.page.reload();
    await s.page.waitForFunction(() => !S.locked && S.ref && Array.isArray(S.drafts) && !S.sale.lines.length, null, { timeout: 3000 }).catch(() => {});
    check(N + "once the list is read: it is there, not on screen as well", (await s.page.evaluate(() => S.drafts.length + "/" + S.sale.lines.length)) === "1/0" && (await backIn(s.page)) === null, await s.page.evaluate(() => S.drafts.length + "/" + S.sale.lines.length));
    await end(N, s, 0);
  });
  await run("back: two copies of one sale in the tab", async () => {
    const s = await start({ mode: "training", plan: { post_once: "lost" } }), N = "back twice: ";
    await s.page.click("#post");
    await back(s.page);
    await s.page.evaluate(() => { const k = JSON.parse(sessionStorage.getItem("sales_returned_sale")); sessionStorage.setItem("sales_refused_sale", JSON.stringify([{ id: k.id, account: k.account, mode: k.mode, sale: k.sale, lastPct: null, text: "", checked: true, at: k.at }])); });
    await s.page.reload();
    await back(s.page);
    check(N + "the older copy goes when the sale is put back", (await refusedIn(s.page)) === null);
    s.w.plan.post_once = "pass";
    await s.page.click("#post");
    await receipt(s.page);
    await s.page.clock.fastForward(3100);
    await s.page.click("#new-sale");
    await s.page.reload();
    await s.page.waitForSelector("#screen-sale #q");
    check(N + "posted: nothing of it comes back", (await s.page.evaluate(() => S.sale.lines.length)) === 0);
    await end(N, s, 1);
  });
  await run("back: no room at a sign-in", async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost" } }), N = "back no room, sign-in: ";
    await s.page.click("#post");
    await back(s.page);
    await s.page.evaluate(() => lockDown());
    await login(s.page, "rep");
    await s.page.waitForFunction(() => !S.locked && S.ref);
    await s.page.evaluate(() => lockDown());
    await s.page.addInitScript(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_returned_sale" && !window.__room) throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    await login(s.page, "demo");
    await s.page.waitForFunction(() => !S.locked && S.ref);
    await s.page.evaluate(() => { location.hash = "#/sale"; });
    check(N + "it stays in the list, and that is said", (await refusedIn(s.page)).length === 1 && (await s.page.evaluate(() => S.sale.lines.length)) === 0 && /cannot be put back now: the browser has no room/.test(await settledText(s.page)));
    await end(N, s, 0);
  });
  await run("back: the page before, from the browser's history", async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost" } }), N = "back history: ";
    await s.page.click("#post");
    await back(s.page);
    const shown = () => s.page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await s.page.evaluate(() => { const k = JSON.parse(sessionStorage.getItem("sales_returned_sale")); k.sale.lines[0].discount_pct = 5; sessionStorage.setItem("sales_returned_sale", JSON.stringify(k)); });
    await shown();
    check(N + "a newer copy in the tab is taken", (await saleOn(s.page)) === "ZZ.00.30001:5/31500000", await saleOn(s.page));
    await s.page.evaluate(() => sessionStorage.removeItem("sales_returned_sale"));
    await shown();
    check(N + "a copy that is gone is not written again", (await s.page.evaluate(() => S.sale.lines.length)) === 0 && (await backIn(s.page)) === null);
    await end(N, s, 0);
  });
  await run("back: suspended", async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost" } }), N = "back over: ";
    await s.page.click("#post");
    await back(s.page);
    await s.page.click("#back");
    await s.page.click("#suspend");
    await s.page.waitForFunction(() => !S.sale.lines.length);
    check(N + "suspended: the copy goes", (await backIn(s.page)) === null && (await attemptIn(s.page)) === null);
    await end(N, s, 0);
  });
  await run("back: the answer came in Tickets, then loaded again", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut", post_check: "lost" } }), N = "back tickets: ";
    s.w.plan.post_once = "lost";
    await s.page.click("#post");
    await unsure(s.page);
    await s.page.evaluate(() => { location.hash = "#/tickets"; });
    await s.page.waitForSelector("#screen-tickets");
    s.w.plan.post_check = "pass";
    await s.page.evaluate(() => askPosted());
    await s.page.waitForFunction(() => S.attempt === null);
    await s.page.reload();
    await s.page.waitForSelector("#screen-tickets");
    check(N + "still in Tickets, the sale is there and said", (await saleOn(s.page)) === SALE && /The sale in progress is kept: 1 piece/.test(norm(await s.page.textContent("#toast"))));
    await s.page.evaluate(() => { location.hash = "#/review"; });
    await back(s.page);
    check(N + "the review says it was not posted", (await outcomeText(s.page)).includes(EN.back));
    await end(N, s, 0);
  });
  await run("back: a lock, another seller, then its own", async () => {
    const s = await start({ mode: "live" }), N = "back account: ";
    mock.sellBehind("ZZ.00.30001");
    await s.page.click("#post");
    await back(s.page);
    await s.page.evaluate(() => lockDown());
    await login(s.page, "rep");
    await s.page.waitForFunction(() => !S.locked && S.ref);
    check(N + "another seller: an empty till and one sentence", (await s.page.evaluate(() => S.sale.lines.length)) === 0 && (await backIn(s.page)) === null && (await refusedIn(s.page)).length === 1);
    check(N + "the sentence names whose sale waits", (await settledText(s.page)) === EN.kept, await settledText(s.page));
    await s.page.evaluate(() => lockDown());
    await login(s.page, "demo");
    await s.page.waitForFunction(() => !S.locked && S.ref);
    await s.page.evaluate(() => { location.hash = "#/review"; });
    await back(s.page);
    check(N + "its own account: the sale, the refusal, no Post", (await saleOn(s.page)) === SALE && STOCK.test(await outcomeText(s.page)) && !(await s.page.$("#post")));
    await s.page.reload();
    await back(s.page);
    check(N + "and again after a reload", (await saleOn(s.page)) === SALE && STOCK.test(await outcomeText(s.page)) && (await refusedIn(s.page)) === null);
    await end(N, s, 0);
  });
  // never into the slot of the sign-in trip, which names no account: the next seller would get this sale and its client
  for (const how of ["changed", "never kept"]) await run("back: no room at the lock, " + how, async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost" } }), N = `back no room, lock, ${how}: `;
    const noRoom = () => s.page.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_returned_sale") throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    if (how === "never kept") await noRoom();
    await s.page.click("#post");
    await back(s.page);
    if (how === "changed") {
      await noRoom();
      await s.page.evaluate(() => { S.sale.lines[0].discount_pct = 5; renderAll(); });
    }
    check(N + "said", /This tab cannot keep the latest changes to this sale\./.test(await s.page.textContent("#toast")));
    await s.page.evaluate(() => lockDown());
    check(N + "nothing without an account", (await s.page.evaluate(() => sessionStorage.getItem("sales_kept_sale"))) === null);
    await login(s.page, "rep");
    await s.page.waitForFunction(() => !S.locked && S.ref && !(S.attempt && S.attempt.state !== "unknown"));
    check(N + "another seller: an empty till", (await s.page.evaluate(() => S.sale.lines.length + (S.sale.client_id || S.sale.new_client ? 1 : 0))) === 0);
    await s.page.evaluate(() => lockDown());
    await login(s.page, "demo");
    await s.page.waitForFunction(() => !S.locked && S.ref);
    await s.page.evaluate(() => { location.hash = "#/review"; });
    await back(s.page);
    check(N + "its own account: the sale as last kept, once", (await saleOn(s.page)) === SALE && (await refusedIn(s.page)) === null && (await attemptIn(s.page)) === null);
    await end(N, s, 0);
  });
  for (const how of ["asked", "refused"]) await run("back: the tab cannot keep the copy, " + how, async () => {
    const s = await start({ mode: "live", plan: how === "asked" ? { post_once: "lost" } : {} }), N = `back no room ${how}: `;
    if (how === "refused") mock.sellBehind("ZZ.00.30001");
    await s.page.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_returned_sale") throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    await s.page.click("#post");
    await back(s.page);
    check(N + "said, and the frozen copy stays", /This tab cannot keep the latest changes to this sale\./.test(await s.page.textContent("#toast")) && !!(await attemptIn(s.page)));
    await s.page.reload();                                       // room again: asked, and back with the same words
    await back(s.page);
    check(N + "loaded again: the sale is back", (await saleOn(s.page)) === SALE && (how === "asked" ? (await outcomeText(s.page)).includes(EN.back) : STOCK.test(await outcomeText(s.page)) && !(await s.page.$("#post"))), await outcomeText(s.page));
    check(N + "and kept as any other", !!(await backIn(s.page)) && (await attemptIn(s.page)) === null);
    await end(N, s, 0);
  });
  await run("ref a new sale right after the receipt", async () => {
    const s = await start({ plan: { post_check: "lost" } });
    await s.page.click("#post");
    await receipt(s.page);
    await s.page.click("#new-sale");
    await s.page.waitForSelector("#screen-sale #q");
    check("ref new sale: the copy goes with the receipt", (await attemptIn(s.page)) === null);
    await readyToPost(s.page);
    s.w.plan.post_once = "hold";
    await s.page.click("#post");
    await s.page.clock.fastForward(3100);
    check("ref new sale: the copy of the next one is not touched", (await attemptIn(s.page)).ref === s.w.sent("post_once")[1].ref);
    await s.w.release();
    await receipt(s.page);
    await end("ref new sale", s, 2);
  });
  await run("ref a reload while it is not known", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    await s.page.reload();
    await unsure(s.page);
    check("ref unknown, reloaded: still frozen, the same reference", (await attemptIn(s.page)).ref === s.w.log[0].ref && new Set(s.w.log.map((l) => l.ref)).size === 1);
    s.w.plan.post_check = "pass";
    await s.page.clock.fastForward(2100);
    await receipt(s.page);
    await end("ref unknown, reloaded", s, 1);
  });

  /* --------------------------------------------------------- the service of before */
  await run("ref the service of before", async () => {
    const s = await start({ mode: "live", service: "before" });
    await s.page.click("#post");
    await receipt(s.page);
    const [once, plain] = s.w.log;
    check("ref before: the reference is off the kept copy, and saved, before the plain post goes", s.w.log.map((l) => l.action).join() === "post_once,post" && once.kept.ref === once.ref &&
      plain.kept && !("ref" in plain.kept) && plain.kept.state === "sending" && plain.kept.id === once.kept.id, JSON.stringify(s.w.log.map((l) => [l.action, l.kept && l.kept.ref])));
    await end("ref before", s, 1);
  });
  await run("ref the service of before, its save fails", async () => {
    const s = await start({ mode: "live", service: "before" });
    await s.page.evaluate(() => { let n = 0; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_post_attempt" && n++) throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    await s.page.click("#post");
    await back(s.page);
    check("ref before, no save: nothing more is sent", s.w.log.map((l) => l.action).join() === "post_once" && /was not sent\. Nothing was posted\./.test(await outcomeText(s.page)), await outcomeText(s.page));
    check("ref before, no save: the sale is editable, nothing kept as sent", (await s.page.evaluate(() => S.sale.lines.length)) === 1 && (await attemptIn(s.page)) === null);
    await end("ref before, no save", s, 0);
  });
  await run("ref the service of before, its answer lost, then the new one", async () => {
    const s = await start({ mode: "live", service: "before", plan: { post: "cut" } });
    await s.page.click("#post");
    await s.page.waitForSelector("#post-outcome.unknown:not(.asking)");
    mock.serviceBefore(false);                                   // deployed meanwhile
    await s.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await s.page.reload();
    await s.page.waitForSelector("#post-outcome.unknown:not(.asking)");
    await s.page.clock.fastForward(60000);
    check("ref none: a sale sent without a reference is never asked about", s.w.sent("post_check").length === 0 && /^Sale status unknown\. Do not post it again until Tickets has been checked\./.test(await outcomeText(s.page)) && !(await s.page.$("#post")), await outcomeText(s.page));
    await s.page.click("#oc-check");
    await s.page.waitForFunction(() => S.check && S.check.state === "done");
    check("ref none: step A finds it in Tickets", /One ticket agrees with this sale: D-000003/.test(await s.page.textContent("#check-band")));
    await end("ref none", s, 1);
  });
  await run("ref a copy frozen before the change", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    for (const bad of [undefined, null, "", "x", 5]) {
      await s.page.evaluate((ref) => { const a = JSON.parse(sessionStorage.getItem("sales_post_attempt")); if (ref === undefined) delete a.ref; else a.ref = ref; sessionStorage.setItem("sales_post_attempt", JSON.stringify(a)); }, bad);
      const n = s.w.sent("post_check").length;
      await s.page.reload();
      await s.page.waitForSelector("#post-outcome.unknown:not(.asking)");
      await s.page.evaluate(() => { askPosted(); window.dispatchEvent(new Event("online")); });
      await s.page.clock.fastForward(31000);
      check(`ref old copy (${JSON.stringify(bad)}): never asked about, step A as before`, s.w.sent("post_check").length === n && !!(await s.page.$("#oc-check")) && !(await s.page.$("#oc-ask")) && !(await s.page.$("#post")));
    }
    await end("ref old copy", s, 1);
  });
  await run("ref sent to the new service, then set back", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut" } });
    s.w.plan.post_check = () => { mock.serviceBefore(true); return "pass"; };
    await s.page.click("#post");
    await askOut(s.page);
    const t = await outcomeText(s.page);
    check("ref set back: not known; Tickets can be checked, and the server asked again", /^Sale status unknown\..*could not say whether the sale was posted \(400\)/.test(t) && !!(await s.page.$("#oc-check")) && !!(await s.page.$("#oc-ask")) && !(await s.page.$("#post")), t);
    await s.page.click("#oc-check");
    await s.page.waitForFunction(() => S.check && S.check.state === "done");
    await s.page.click("#oc-back");
    await s.page.click("#oc-match");
    await s.page.waitForSelector(".kit-confirm [data-kit-ok]"); await s.page.clock.fastForward(400); await s.page.click(".kit-confirm [data-kit-ok]");
    await receipt(s.page);
    await end("ref set back", s, 1);
  });
  await run("ref the answer of the service of before comes after 31 s", async () => {
    const s = await start({ mode: "live", service: "before", plan: { post_once: "hold" } });
    await s.page.click("#post");
    await s.page.clock.fastForward(31000);
    await unsure(s.page);
    await s.w.release();
    await back(s.page);
    check("ref before, late: nothing is posted by itself; the sale is back", s.w.sent("post").length === 0 && !!(await s.page.$("#post")));
    await end("ref before, late", s, 0);
  });

  /* ------------------------------------------ voided, cleared, another mode, a session gone */
  await run("ref voided since", async () => {
    for (const lang of ["en", "ru"]) {
      const s = await start({ mode: "live", lang, plan: { post_once: "cut", post_check: (b) => { lastTicket().ticket.status = "void"; return "pass"; } } });
      await s.page.click("#post");
      const t = await settledText(s.page);
      check(`ref voided ${lang}: said with its number, the sale does not come back`, t === (lang === "ru" ? "Продажа была проведена, чек D-000003, а потом аннулирована. На экран она не возвращается." : "The sale was posted as D-000003 and has been voided since. It is not put back.") &&
        (await s.page.evaluate(() => S.sale.lines.length)) === 0 && (await over(s.page)), t);
      await shot(s.page, "c3-voided-1024-" + lang);
      await end("ref voided " + lang, s, 1);
    }
  });
  await run("ref test sales cleared since", async () => {
    const s = await start({ plan: { post_once: "cut", post_check: () => { mock.state.tickets.pop(); return "pass"; } } });
    await s.page.click("#post");
    const t = await settledText(s.page);
    check("ref cleared: said, the sale does not come back", t === "The sale was posted as T-000001, and that test ticket has been cleared since. It is not put back." && (await s.page.evaluate(() => S.sale.lines.length)) === 0, t);
    await end("ref cleared", s, 0);
  });
  for (const [from, to] of [["training", "live"], ["live", "training"]]) await run(`ref sent in ${from}, the till now ${to}`, async () => {
    const s = await start({ mode: from, plan: { post_once: "lost", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    mock.switchModeBehind(to);
    await s.page.evaluate(() => api("ping"));
    await s.page.waitForFunction((m) => S.mode === m, to);
    s.w.plan.post_check = "pass";
    await s.page.evaluate(() => askPosted());
    const t = await settledText(s.page), word = from === "live" ? "Live" : "Training";
    check(`ref ${from} to ${to}: not posted, kept for its own mode, not on this screen`, t === `Checked: this sale was not posted. It is kept in this tab. When the till is in ${word} again, reload the page and it comes back.` && (await s.page.evaluate(() => S.sale.lines.length)) === 0, t);
    await s.page.reload();
    await s.page.waitForSelector("#screen-sale #q");
    check(`ref ${from} to ${to}: a sign-in in ${to} does not bring it up`, (await s.page.evaluate(() => S.sale.lines.length)) === 0 && (await refusedIn(s.page)).length === 1);
    mock.switchModeBehind(from);
    await s.page.reload();
    await back(s.page);
    check(`ref ${from} to ${to}: back in ${from} it is on screen`, (await s.page.evaluate(() => S.mode + S.sale.lines.length)) === from + "1");
    await end(`ref ${from} to ${to}`, s, 0);
  });
  await run("ref a test ticket found on a Live till", async () => {
    const s = await start({ plan: { post_once: "cut", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    mock.switchModeBehind("live");
    await s.page.evaluate(() => api("ping"));
    s.w.plan.post_check = "pass";
    await s.page.evaluate(() => askPosted());
    await receipt(s.page);
    check("ref test ticket: its receipt opens and the till stays Live", (await s.page.evaluate(() => S.mode)) === "live" && !(await s.page.$(".training-band")) && /T-000001/.test(await s.page.textContent("#screen-receipt")));
    await end("ref test ticket", s, 1);
  });
  for (const posted of [true, false]) await run("ref 401 on the post, " + (posted ? "another copy posted" : "not posted"), async () => {
    const s = await start({ mode: "live", plan: { post_once: (b) => { if (posted) mock.handle(b); mock.state.sessions.clear(); return "pass"; } } });
    await s.page.click("#post");
    await handedOver(s.page);
    const kept = await refusedIn(s.page);
    check(`ref 401 (${posted}): kept for its account, with its reference`, kept.length === 1 && kept[0].account === "Till Manager" && kept[0].ref === s.w.log[0].ref && (await attemptIn(s.page)) === null);
    await login(s.page, "nocrm");
    await s.page.waitForSelector("#screen-sale #q");
    check(`ref 401 (${posted}): another person has a free till, and nothing of it`, (await s.page.evaluate(() => S.sale.lines.length)) === 0 && !/ZZ\.00/.test(await s.page.textContent("#app")) && s.w.sent("post_check").length === 0);
    await s.page.evaluate(() => lockDown());
    await handedOver(s.page);
    await login(s.page, "demo");
    if (posted) await receipt(s.page); else await back(s.page);
    check(`ref 401 (${posted}): asked before it is given back`, s.w.sent("post_check").length === 1 && (posted || (await outcomeText(s.page)).includes(EN.back)) && (await refusedIn(s.page)) === null);
    await end(`ref 401 ${posted}`, s, posted ? 1 : 0);
  });
  await run("ref 401 on the question", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut", post_check: (b, n) => { if (n === 1) mock.state.sessions.clear(); return "pass"; } } });
    await s.page.click("#post");
    await handedOver(s.page);
    check("ref 401 on the question: still frozen in the tab", (await attemptIn(s.page)).state === "unknown");
    await login(s.page, "demo");
    await receipt(s.page);
    await end("ref 401 on the question", s, 1);
  });
  await run("ref two sales of a 401, one after the other", async () => {
    const s = await start({ mode: "live", plan: { post_once: () => { mock.state.sessions.clear(); return "pass"; } } });
    await s.page.click("#post");
    await handedOver(s.page);
    await s.page.evaluate(() => { const k = JSON.parse(sessionStorage.getItem("sales_refused_sale")); k.push(Object.assign({}, k[0], { id: "second", ref: "20000000-0000-4000-8000-000000000002" })); sessionStorage.setItem("sales_refused_sale", JSON.stringify(k)); });
    await login(s.page, "demo");
    await back(s.page);
    check("ref two of a 401: the older comes back, and it says another waits", /Another sale refused when the session ended is kept in this tab/.test(await outcomeText(s.page)) && (await refusedIn(s.page)).length === 1, await outcomeText(s.page));
    await s.page.clock.fastForward(3100);                        // the first one has been seen
    await s.page.evaluate(() => { S.sale = newSale(); lockDown(); });
    await handedOver(s.page);
    await login(s.page, "demo");
    await back(s.page);
    check("ref two of a 401: the second comes back at the next sign-in", (await refusedIn(s.page)) === null);
    await end("ref two of a 401", s, 0);
  });

  /* ------------------------------------------------------------- who is asking */
  await run("ref a manager settles another person's sale", async () => {
    const s = await start({ mode: "live", pass: "rep", plan: { post_once: "cut", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    await s.page.evaluate(() => lockDown());
    await handedOver(s.page);
    s.w.plan.post_check = "pass";
    await login(s.page, "keeper");                              // Manage the till, no post right
    await receipt(s.page);
    check("ref manager: Manage the till sees the number; the receipt opens", /D-000003/.test(await s.page.textContent("#screen-receipt")));
    await end("ref manager", s, 1);
  });
  await run("ref a person who may not ask", async () => {
    const s = await start({ mode: "live", pass: "rep", plan: { post_once: "lost", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    await s.page.evaluate(() => lockDown());
    await handedOver(s.page);
    s.w.plan.post_check = "pass";
    const n = s.w.sent("post_check").length;
    await login(s.page, "look");                                // looks up sales only
    await s.page.evaluate(() => { location.hash = "#/sale"; });
    await unsure(s.page);
    const t = await outcomeText(s.page);
    check("ref no right: not asked, says who can, nothing of the sale", s.w.sent("post_check").length === n && /Someone who can make sales or manage the till has to sign in here\./.test(t) && !/ZZ\.00|31 500/.test(await s.page.textContent("#app")), t);
    await s.page.evaluate(() => lockDown());
    await handedOver(s.page);
    await login(s.page, "rep");
    await back(s.page);
    await end("ref no right", s, 0);
  });
  await run("ref another person, the tab cannot keep the sale", async () => {
    const s = await start({ mode: "live", plan: { post_once: "lost", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    await s.page.addInitScript(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === "sales_refused_sale") throw new Error("QuotaExceededError"); return o.call(this, k, v); }; });
    await s.page.evaluate(() => lockDown());
    await handedOver(s.page);
    s.w.plan.post_check = "pass";
    await login(s.page, "nocrm");
    await stopped(s.page);
    const t = await outcomeText(s.page);
    check("ref cannot keep: the sale is not lost: it stays frozen, and says why", /^Not posted\. No payment was recorded\. The sale was not posted, but this tab could not keep it for Till Manager/.test(t) && !!(await attemptIn(s.page)) && !/ZZ\.00/.test(t), t);
    await end("ref cannot keep", s, 0);
  });
  await run("ref somebody else signs in on the same page while asking", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut", post_check: (b, n) => (n === 1 ? "hold" : "pass") } });
    await s.page.click("#post");
    await s.page.waitForSelector("#post-outcome.asking");
    const o = mock.signIn("nocrm");
    await s.page.evaluate((x) => { S.token = x.token; S.name = x.name; S.rights = x.rights; }, o);
    await s.w.release();                                        // the answer for the first person, with the number
    const t = await settledText(s.page);
    check("ref other token: that answer is not used; asked again for the person now signed in", t === EN.other && s.w.sent("post_check").length === 2 && !/D-0000/.test(await s.page.textContent("#app")), t);
    await end("ref other token", s, 1);
  });
  await run("ref looking at Tickets when the answer comes", async () => {
    const s = await start({ mode: "live", plan: { post_once: "cut", post_check: "lost" } });
    await s.page.click("#post");
    await unsure(s.page);
    await s.page.evaluate(() => { location.hash = "#/tickets"; });
    await s.page.waitForSelector("#screen-tickets");
    lastTicket().ticket.status = "void";
    s.w.plan.post_check = "pass";
    await s.page.evaluate(() => askPosted());
    await s.page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    check("ref in Tickets: a notice that stays, the screen is not taken away", /voided since/.test(await s.page.textContent("#toast")) && !!(await s.page.$("#screen-tickets")) && !!(await s.page.$("#toast .toast-x")));
    await s.page.evaluate(() => { location.hash = "#/sale"; });
    check("ref in Tickets: and it stands on the sale screen too", /voided since/.test(await settledText(s.page)));
    await end("ref in Tickets", s, 1);
  });
  for (const what of ["posted", "not posted", "refused"]) await run("ref a void reason being typed when the answer comes, " + what, async () => {
    const s = await start({ mode: "live", plan: { post_once: "hold", post_check: "lost" } });
    await s.page.click("#post");
    await s.page.waitForSelector("#post-outcome.sending");
    if (what === "not posted") { await s.page.clock.fastForward(31000); await unsure(s.page); }
    await s.page.evaluate(() => { location.hash = "#/tickets"; });
    await s.page.click("#screen-tickets tr.tk-row");
    await s.page.click("#void");
    await s.page.fill("#void-reason", "Wrong card type");
    const at = await s.page.evaluate(() => location.hash);
    if (what === "refused") mock.sellBehind("ZZ.00.30001");
    if (what === "not posted") { s.w.plan.post_check = "pass"; await s.page.evaluate(() => { askPosted(); }); } else await s.w.release();
    await s.page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    const t = norm(await s.page.textContent("#toast"));
    check(`ref typing, ${what}: a notice says it, the reason stays`, (what === "posted" ? /The sale was posted: D-\d+\./ : /The sale was not posted\. It is back under New sale\./).test(t) &&
      (await s.page.inputValue("#void-reason")) === "Wrong card type" && (await s.page.evaluate(() => location.hash)) === at && at.startsWith("#/ticket"), t);
    await s.page.evaluate(() => { go("#/sale"); });
    await settledText(s.page);
    check(`ref typing, ${what}: the sale screen says it and holds ${what === "posted" ? "nothing" : "the sale"}`, (await s.page.evaluate(() => S.sale.lines.length)) === (what === "posted" ? 0 : 1));
    if (what !== "posted") { await s.page.evaluate(() => { go("#/review"); }); await back(s.page); }
    if (what === "not posted") await s.w.release();              // the first request arrives late: refused
    await end("ref typing, " + what, s, what === "posted" ? 1 : 0);
  });
  await run("ref a resumed suspended sale", async () => {
    const s = await setup(browser, IPAD, { mode: "live", clock: true });
    const w = await wire(s.page, { post_once: "lost" });
    await addLine(s.page, "2000000000031");
    await s.page.click("#suspend");
    await s.page.waitForFunction(() => !S.sale.lines.length && S.drafts && S.drafts.length === 1);
    await s.page.click("#suspended");
    await s.page.click(".modal [data-id] button, .modal .btn.primary");
    await s.page.waitForFunction(() => S.sale.lines.length === 1);
    await toPay(s.page); await addPay(s.page, "cash", "31 500 000"); await toReview(s.page);
    await s.page.click("#post");
    await back(s.page);
    check("ref suspended: not posted, it is still the suspended sale's", (await s.page.evaluate(() => S.sale.draft_id)) === 8 && mock.state.drafts.length === 1);
    w.plan.post_once = "cut";
    await s.page.click("#post");
    await receipt(s.page);
    check("ref suspended: posted, the suspended sale is gone from the list", await s.page.waitForFunction(() => S.drafts.length === 0).then(() => true) && mock.state.drafts.length === 0);
    await end("ref suspended", s, 1);
  });

  /* ------------------------------------------------- the two refusals step A did not know */
  await run("ref the known refusals", async () => {
    const s = await setup(browser, IPAD, { mode: "live", service: "before" });
    const got = await s.page.evaluate(() => ["choose a seller: Zz Rep B. is not a current sales rep", "The new client's details are not readable. Fill in the form again."].map((raw) => [knownRefusal({ status: 409, raw }), knownRefusal({ status: 500, raw }), knownRefusal({ status: 409, raw: raw + " x" })].join()));
    check("ref known refusals: both are known now, whole sentences only, as a refusal only", got.every((x) => x === "true,false,false"), got.join(" | "));
    // raised before anything is written: in pos_post_sale (and what it calls for them) no write stands above them
    const fs = require("fs"), path = require("path"), dir = path.join(__dirname, "..", "..", "..", "db", "functions");
    const sql = (f) => fs.readFileSync(path.join(dir, f), "utf8").replace(/--.*$/gm, "");
    const post = sql("pos_post_sale.sql"), WRITE = /\b(insert\s+into|update\s+\w+\s+set|delete\s+from|nextval|crm_client_add\s*\()/i, first = post.search(WRITE);
    const sellers = [...post.matchAll(/choose a seller: %s is not a current sales rep/g)].map((m) => m.index), form = post.indexOf("pos_new_client_in(");
    check("ref known refusals: raised before the first write of pos_post_sale", first > 0 && sellers.length === 2 && sellers.every((i) => i < first) && form > 0 && form < first, JSON.stringify([first, sellers, form]));
    check("ref known refusals: what raises them writes nothing", !WRITE.test(sql("acc_seller_pick.sql")) && !WRITE.test(sql("pos_new_client_in.sql")) && /details are not readable/.test(sql("pos_new_client_in.sql")));
    await end("ref known refusals", s, 0);
  });

  /* ------------------------------------------------------------------ at random
     Some hundred posts through a network that loses, delays and doubles, with reloads, locks and other people. What the
     person was told is read from the screen. At the end every request still on its way arrives. The rule: the tickets are
     exactly the sales called posted, one each; no sale called not posted has one. SEED=n repeats a run. */
  await run("ref at random", async () => {
    const SEED = Number(process.env.SEED || 20261223), POSTS = Number(process.env.POSTS || 300);
    let x = SEED >>> 0;
    const rnd = () => { x = (x + 0x6d2b79f5) >>> 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = (o) => { const all = Object.entries(o); let r = rnd() * all.reduce((a, [, n]) => a + n, 0); for (const [k, n] of all) if ((r -= n) < 0) return k; return all[0][0]; };
    const s = await setup(browser, IPAD, { clock: true });
    const { page } = s, late = [], told = new Map(), used = {}, twiceTold = [];
    const count = (k) => { used[k] = (used[k] || 0) + 1; };
    let held = null, running = [];
    const w = await wire(page, {
      post_once: (b) => {
        const k = pick({ pass: 4, lost: 3, cut: 3, twice: 2, late: 3, "posted 500": 2, "500": 1, "posted 403": 1, held: 2, running: 2, "posted, then again late": 2 });
        count(k);
        if (k === "late") { late.push(b); return "lost"; }
        if (k === "posted 500" || k === "500") { if (k !== "500") mock.handle(b); return { status: 500, body: { error: "Something went wrong on the server." } }; }
        if (k === "posted 403") { mock.handle(b); return { status: 403, body: { error: "Your account cannot make sales." } }; }
        if (k === "held") return "hold";
        if (k === "running") { running.push(mock.begin(b)); return "lost"; }
        if (k === "posted, then again late") { late.push(b); return "cut"; }
        return k;
      },
      post_check: () => { const k = pick({ pass: 6, lost: 2, "500": 1, page: 1 }); if (k === "500") return { status: 500, body: {} }; if (k === "page") return { status: 200, body: "<html>" }; return k; },
    });
    const people = ["demo", "rep", "nocrm"];
    let ref = null;
    const tell = (r, what) => { if (told.has(r) && told.get(r) !== what) twiceTold.push(r + ": " + told.get(r) + ", then " + what); told.set(r, what); };
    // Everything the screen has said of the sale just sent, noted at once in the tab, so that a reload or a lock right after
    // it loses nothing: "posted", "not posted", or both one after the other (which would be a fault). "": still frozen.
    await page.addInitScript(() => {
      const look = () => {
        const q = (x) => document.querySelector(x), note = q("#oc-settled");
        const said = q("#screen-receipt") ? "posted" : q("#post-outcome.refused") ? "not posted" : note ? (/was not posted/.test(note.textContent) ? "not posted" : "posted") : "";
        const all = (sessionStorage.getItem("__told") || "").split("+").filter(Boolean);
        if (said && all[all.length - 1] !== said) sessionStorage.setItem("__told", all.concat(said).join("+"));
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true });
    });
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref);
    // "" also while the till asks once more after a reload that came right after the answer
    const read = () => page.evaluate(() => (S.attempt ? "" : sessionStorage.getItem("__told") || ""));
    let stuck = 0; const odd = [];
    for (let i = 0; i < POSTS; i++) {
      const mode = rnd() < 0.3 ? "live" : "training";
      mock.state.pieces.find((p) => p.serial === "ZZ.00.30001").state = "in_stock";   // another piece of the kind, so that a double sale could go through in Live too
      mock.switchModeBehind(mode);
      await page.evaluate((m) => {
        S.settled = []; S.refusal = null; syncMode(m); sessionStorage.removeItem("sales_refused_sale");
        S.sale = Object.assign(newSale(), { seller: "Zz Rep A.", walk_in: true, lines: [{ piece_id: "00000000-0000-4000-8000-000000000001", serial: "ZZ.00.30001", brand: "Messika", price_uzs: 31500000, discount_pct: 0 }], payments: [{ method: "cash", card_type: null, amount: 31500000 }] });
        go("#/review");
      }, mode);
      await page.waitForSelector("#post:not([disabled])");
      await page.evaluate(() => sessionStorage.removeItem("__told"));
      const before = w.sent("post_once").length;
      await page.click("#post");
      for (let k = 0; w.sent("post_once").length === before && k < 100; k++) await page.waitForTimeout(5);
      ref = w.sent("post_once").pop().ref;
      const turn = pick({ stay: 6, reload: 2, lock: 1, other: 2 });
      count(turn);
      if (turn === "reload") { await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked && S.ref); }
      if (turn === "lock" || turn === "other") { const now = await page.evaluate(() => S.name); await page.evaluate(() => { if (!S.locked) lockDown(); }); await login(page, turn === "lock" ? people.find((p) => mock.signIn(p).name === now) : people[Math.floor(rnd() * 3)]); await page.waitForFunction(() => !S.locked && S.ref); }
      let what = null;
      for (let k = 0; k < 60 && !what; k++) {
        await page.waitForTimeout(10);
        if (rnd() < 0.3 && late.length) mock.handle(late.splice(Math.floor(rnd() * late.length), 1)[0]);   // one of the late ones arrives, of this sale or an earlier one
        if (rnd() < 0.5 && running.length) running.shift()();
        if (w.held.length && rnd() < 0.3) { if (rnd() < 0.5) await w.release(); else { late.push(w.held.shift().b); } }
        what = await read();
        if (!what) {
          // a question on its way is given its time; then the clock runs on: the 30 seconds of a post, the next question
          await page.waitForFunction(() => !S.ask || S.ask.state !== "asking", null, { timeout: 2000 }).catch(() => {});
          await page.clock.fastForward(31000); if (await page.$("#oc-ask")) await page.click("#oc-ask").catch(() => {});
        }
      }
      if (!what) { stuck++; what = "frozen"; if (odd.length < 5) odd.push([i, mode, turn, Object.keys(used).length, await page.evaluate(() => JSON.stringify([S.name, S.locked, location.hash, S.attempt && [S.attempt.state, S.attempt.why, S.attempt.account, S.attempt.mode], S.ask, S.mode, S.sale.lines.length, S.settled, S.refusal && S.refusal.text, (sessionStorage.getItem("sales_refused_sale") || "").length]))]); }
      tell(ref, what);
      while (w.held.length) late.push(w.held.shift().b);
    }
    running.forEach((f) => f());
    late.forEach((b) => mock.handle(b));                         // everything still on its way arrives
    const posted = [...told].filter(([, t]) => t === "posted").map(([r]) => r), back0 = [...told].filter(([, t]) => t === "not posted").map(([r]) => r);
    const ticketOf = (r) => { const q = mock.state.refs.get(r); return q && q.state === "posted" ? q.answer.ticket_id : null; };
    const say = `seed ${SEED}: ${told.size} posts, ${posted.length} posted, ${back0.length} not posted, ${made()} tickets; ` + JSON.stringify(used);
    console.log("ref at random: " + say);
    check("ref at random: every sale got an answer", stuck === 0 && told.size === POSTS && posted.length + back0.length === POSTS, say + " stuck " + stuck + " " + odd.join(" || "));
    check("ref at random: each sale called posted has its one ticket", new Set(posted.map(ticketOf)).size === posted.length && posted.every((r) => mock.state.tickets.some((t) => t.ticket.ticket_id === ticketOf(r))), say);
    check("ref at random: no sale called not posted has a ticket", back0.every((r) => !ticketOf(r)), back0.filter(ticketOf).join() + " " + say);
    check("ref at random: tickets = sales called posted", made() === posted.length, say);
    check("ref at random: both answers came up, often", posted.length > POSTS / 5 && back0.length > POSTS / 10, say);
    check("ref at random: no answer was taken back", twiceTold.length === 0, twiceTold.join(" | "));
    await end("ref at random", s, posted.length);
  });
};
