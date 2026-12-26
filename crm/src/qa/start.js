// The start of Clients when crm-api does not answer as it should: the person stays signed in, the page says why and offers
// "Try again" (bar, menu and Lock in reach). Only a refusal of the session (401) or of the right (403) hands over to the home
// page, as before. (With the real sign-in and the home page's service: qa/hub.cjs, "start in crm".)
// Run by qa/test.js: node qa/test.js start
const { mock, check, setup, gates, handedOver, settled, noHScroll, barParts, openMenu, closeMenu } = require("./lib");

const SAYS = {
  en: { line: "No connection. Check the Wi-Fi or mobile data and try again.", slow: "The server did not answer. Try again.", fault: "Something went wrong on the server.", n: "Request failed (503)", again: "Try again" },
  ru: { line: "Нет связи. Проверьте Wi-Fi или мобильный интернет и попробуйте ещё раз.", slow: "Сервер не ответил. Попробуйте ещё раз.", fault: "Ошибка на сервере.", n: "Запрос не выполнен (503)", again: "Повторить" },
};
const CORS = { "Access-Control-Allow-Origin": "*" }, FAULT = { status: 500, body: { error: SAYS.en.fault } };
const FIRST = ["reference", "stats", "clients"];             // what the start asks, all at once
// How each start goes, one after another; none left: the stand-in answers. "abort": no line; "hang": no answer ever; "hold":
// answered when the test calls what is in net.held; "late": answered after 150 ms; "page": a 200 that is not the service's answer. A function is asked for
// each call (action, how many of it before), so that one of the three can fail alone.
async function wire(page) {
  const net = { next: [], n: {}, held: [], get asked() { return this.n.reference || 0; } };
  await page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/crm-api", async (r) => {
    let b = {};
    try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* the preflight */ }
    if (!FIRST.includes(b.action)) return r.fallback();
    const i = net.n[b.action] = (net.n[b.action] || 0) + 1, given = net.next[Math.min(i, net.asked || 1) - 1];
    const how = typeof given === "function" ? given(b.action, i - 1) : given;
    const say = (status, body) => r.fulfill({ status, contentType: "application/json", headers: CORS, body: typeof body === "string" ? body : JSON.stringify(body) }).catch(() => {});
    if (!how) return r.fallback();
    if (how === "abort") return r.abort("failed");
    if (how === "hang") return;
    if (how === "late") { await new Promise((go) => setTimeout(go, 150)); return r.fallback(); }
    if (how === "hold") { await new Promise((go) => net.held.push(go)); const [s, d] = mock.handle(b); return say(s, d); }
    if (how === "page") return say(200, "<!DOCTYPE html><title>Zz gateway</title>");
    return say(how.status, how.body);
  });
  return net;
}
const failed = (page) => page.waitForSelector("#start-err", { timeout: 5000 }).then(() => true, () => false);
const opened = (page) => page.waitForFunction(() => !S.locked, null, { timeout: 5000 }).then(() => true, () => false);
const seen = (page) => page.evaluate(() => {
  const box = document.querySelector("#start-err"), cs = box && getComputedStyle(box), app = document.querySelector("#app"), net = document.querySelector("#net");
  return { words: box ? box.querySelector("p").textContent : null, again: box ? box.querySelector("button").textContent : null, role: box && box.getAttribute("role"),
    frame: !!cs && cs.borderLeftWidth + cs.borderLeftColor === "2pxrgb(140, 47, 47)" && ["Top", "Right", "Bottom"].every((s) => parseFloat(cs["border" + s + "Width"]) === 0), title: document.querySelectorAll("main h1").length,
    drawn: document.querySelectorAll(".kit-tab, #toolbar, #scoreboard, #list-host, #quick-host, #ins-host, #cockpit-host, .discreet, table").length,
    shut: app.classList.contains("gated") || app.inert || app.getAttribute("aria-hidden") === "true", band: !!net && !net.hidden,
    data: !!(S.ref || S.stats), kept: !!JSON.parse(localStorage.getItem("crm_session") || "null"), token: !!S.session };
});
const empty = (page) => page.evaluate(() => S.locked && S.session === null && !localStorage.getItem("crm_session") && !S.ref && !S.stats && S.rows.every((r) => !/\d/.test(r.client_id))
  && !document.querySelector("#start-err, #screen-start") && document.querySelector("#app").classList.contains("gated"));      // the blurred made-up rows behind the gate, as at every lock

module.exports = async (run, browser) => {
  const IPAD = { width: 1024, height: 768 };
  const failing = async (next, o = {}) => {
    const s = await setup(browser, o.vp || IPAD, o.setup || {});
    await s.page.evaluate((o) => {
      if (o.lang) localStorage.setItem("delardi_lang", o.lang);
      if (o.discreet) localStorage.setItem("crm_discreet", "1");
      if (o.fresh) sessionStorage.removeItem("crm_mine_default");
      if (o.hash) history.replaceState(null, "", location.pathname + location.search + o.hash);
    }, o);
    if (o.limit) await s.ctx.addInitScript((ms) => { window.__API_TIMEOUT_MS = ms; }, o.limit);
    s.net = await wire(s.page); s.net.next = next.slice();
    await s.page.reload();
    return s;
  };

  for (const [name, how, key] of [["500", FAULT, "fault"], ["503 without words", { status: 503, body: {} }, "n"], ["429", { status: 429, body: { error: SAYS.en.fault } }, "fault"], ["no line", "abort", "line"], ["no answer", "hang", "slow"], ["an answer that is not one", "page", "slow"]])
    for (const lang of ["en", "ru"]) await run(`start fails: ${name} ${lang}`, async () => {
      const N = `start fails, ${name} ${lang}: `, W = SAYS[lang];
      const { ctx, page, net, errors } = await failing([how], { lang, limit: how === "hang" ? 300 : 0, setup: { view: "insights" } });
      const up = await failed(page), d = await seen(page).catch(() => ({}));
      check(N + "one framed line with the reason and Try again", up && d.words === W[key] && d.again === W.again && d.role === "alert" && d.frame && d.title === 1 && !d.band, JSON.stringify(d));
      check(N + "the person stays signed in: the gate is not asked", up && d.token && d.kept && (await gates(page)).length === 0, (await gates(page)).join());
      check(N + "nothing of the tool is drawn or kept, and the page is not shut", d.drawn === 0 && d.data === false && d.shut === false, JSON.stringify(d));
      check(N + "the bar, with Lock and the menu", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
      await openMenu(page);
      const m = await page.evaluate(() => ({ tools: document.querySelectorAll("#kit-menu [data-part=tools] a").length, own: document.querySelectorAll("#kit-menu .discreet, #kit-menu a[href*='view=']").length }));
      check(N + "the menu opens, with the other tools and nothing of this one", m.tools > 0 && m.own === 0, JSON.stringify(m));
      await closeMenu(page);
      if (up) await page.click("#start-again");
      const on = await opened(page);
      check(N + "Try again opens the view of the address", on && !(await page.$("#start-err")) && (await page.$$(".kit-tab")).length >= 3 && !!(await page.$("#ins-host")) && net.asked === 2 && !(await seen(page)).shut, String(net.asked));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });

  await run("start fails: one of the three calls alone", async () => {
    for (const [name, how] of [["the counts", (a) => (a === "stats" ? FAULT : null)], ["the list", (a) => (a === "clients" ? { status: 502, body: {} } : null)], ["the list is not one", (a) => (a === "clients" ? { status: 200, body: {} } : null)]]) {
      const { ctx, page, errors } = await failing([how]);
      const up = await failed(page), d = await seen(page).catch(() => ({}));
      check(`start fails, ${name} alone: the reason and nothing half drawn`, up && d.drawn === 0 && d.data === false && d.token && (await gates(page)).length === 0, JSON.stringify(d));
      if (up) { await page.click("#start-again"); await settled(page); }
      check(`start fails, ${name} alone: Try again opens the list`, up && await page.locator("#list-host tbody tr").count() > 0 && errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // a sales rep's page asks the list twice, the second time for their own clients: that call fails
    const { ctx, page, errors } = await failing([(a, n) => (a === "clients" && n === 1 ? FAULT : null)], { fresh: true, setup: { pass: "rep" } });
    const net2 = await page.evaluate(() => S.f.quick);
    const up = await failed(page), d = await seen(page).catch(() => ({}));
    check("start fails, a rep's own clients: the reason and nothing half drawn", up && d.drawn === 0 && d.data === false && (await gates(page)).length === 0, JSON.stringify(d) + net2);
    if (up) { await page.click("#start-again"); await settled(page); }
    check("start fails, a rep's own clients: Try again opens on them", up && await page.evaluate(() => S.f.quick === "mine" && S.rows.length > 0 && S.rows.every((r) => r.client_owner === "Zz Rep A.")) && errors.length === 0,
      await page.evaluate(() => S.f.quick + " " + S.rows.map((r) => r.client_owner).join()) + errors.join(" | "));
    await ctx.close();
  });

  // the others answer after the one that failed: that is not the line coming back, so nothing starts again and nothing is said
  await run("start fails: one call without an answer, the others answer after it", async () => {
    const said = (page) => page.evaluate(() => { const t = document.querySelector("#toast"); return t.classList.contains("show") || t.textContent ? t.textContent : ""; });
    const asks = (net) => FIRST.map((a) => net.n[a] || 0).join();
    for (const who of FIRST) {
      const N = `start fails, no answer to ${who} alone: `, alone = (a) => (a === who ? "abort" : "late");
      const { ctx, page, net, errors } = await failing([alone, alone, alone]);
      const up = await failed(page); await page.waitForTimeout(700);
      let d = await seen(page);
      check(N + "asked once, the reason stays", up && asks(net) === "1,1,1" && d.words === SAYS.en.line && d.drawn === 0 && d.data === false && (await gates(page)).length === 0, asks(net) + " " + JSON.stringify(d));
      check(N + "nothing says that the line is back", (await said(page)) === "" && !d.band, await said(page));
      await page.focus("#start-again"); await page.evaluate(() => { window.__box = document.querySelector("#start-err"); }); await page.waitForTimeout(400);
      check(N + "the line and its button stay as they are", await page.evaluate(() => document.querySelector("#start-err") === window.__box && document.activeElement.id === "start-again"));
      // the browser says that the line is back: once more by itself, and no more than that
      await page.evaluate(() => window.dispatchEvent(new Event("online"))); await page.waitForTimeout(700);
      d = await seen(page);
      check(N + "the line is back: asked once more, not again and again", asks(net) === "2,2,2" && d.words === SAYS.en.line && (await said(page)) === "", asks(net) + " " + await said(page));
      await page.click("#start-again"); await page.waitForTimeout(700);
      check(N + "Try again asks once", asks(net) === "3,3,3" && (await seen(page)).words === SAYS.en.line && (await said(page)) === "", asks(net));
      await page.evaluate(() => window.dispatchEvent(new Event("online"))); await opened(page); await settled(page);
      check(N + "the line is back for good: it opens, with nothing about the line", await page.locator("#list-host tbody tr").count() > 0 && !(await seen(page)).band && (await said(page)) === "" && errors.length === 0, await said(page) + errors.join(" | "));
      await ctx.close();
    }
    // what a failed start still had on its way comes while the next one asks, and after it opened
    const { ctx, page, net, errors } = await failing([(a) => (a === "stats" ? "abort" : "hold"), "hold"]);
    await failed(page); await page.click("#start-again"); await page.waitForTimeout(80);
    const old = net.held.splice(0, 2), now = net.held.splice(0);
    old[0](); await page.waitForTimeout(80);
    check("start fails, an answer of the first start while the second asks: it still asks, once", asks(net) === "2,2,2" && await page.evaluate(() => S.startBusy && S.locked) && (await said(page)) === "", asks(net));
    now.forEach((go) => go()); await settled(page); old[1](); await page.waitForTimeout(150);
    check("start fails, an answer of the first start after the second opened: nothing changes", asks(net) === "2,2,2" && (await said(page)) === "" && !(await seen(page)).band && errors.length === 0, asks(net) + (await said(page)) + errors.join(" | "));
    await ctx.close();
  });
  // a 200 that is not the service's answer, to all three calls or to one of them: the server did not answer, the line is there
  await run("start fails: a 200 that is not an answer", async () => {
    for (const [what, how] of [["null", { status: 200, body: "null" }], ["{}", { status: 200, body: "{}" }], ["a list", { status: 200, body: "[]" }], ["a page", "page"]])
      for (const who of ["all three", ...FIRST]) {
        const { ctx, page, errors } = await failing([(a) => (who === "all three" || a === who ? how : null)]);
        const up = await failed(page), d = await seen(page).catch(() => ({}));
        check(`start fails, ${what} for ${who}: the server did not answer`, up && d.words === SAYS.en.slow && d.drawn === 0 && d.data === false && !d.band && (await gates(page)).length === 0, JSON.stringify(d));
        if (up) { await page.click("#start-again"); await settled(page); }
        check(`start fails, ${what} for ${who}: Try again opens the list`, up && await page.locator("#list-host tbody tr").count() > 0 && errors.length === 0, errors.join(" | "));
        await ctx.close();
      }
  });

  // the same with the tool open: an answer after a call that got none says "Connection is back." and the screen is read again,
  // once. What that reading itself brings (one of its calls has no answer, the next has) is not the line coming back again
  await run("the line is back, the tool is open: the screen is read again once", async () => {
    for (const [name, view, card, who] of [["the list", "", "", "stats"], ["the list", "", "", "reference"], ["Insights", "insights", "", "insights"], ["the Cockpit", "cockpit", "", "clients"], ["a client", "", "DLD-0001", "client"]]) {
      const N = `the line, ${name}, no answer to ${who}: `, { ctx, page, errors } = await setup(browser, IPAD, { view });
      if (card) { await page.evaluate((c) => openCard(c), card); await page.waitForSelector("#drawer .card-tabs"); }
      await page.waitForTimeout(200);
      const n = {}, st = { who };
      await page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", async (r) => {
        let b = {};
        try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* the preflight */ }
        if (!b.action) return r.fallback();
        n[b.action] = (n[b.action] || 0) + 1;
        if (b.action === st.who) return r.abort("failed");
        await new Promise((go) => setTimeout(go, 40)); return r.fallback();
      });
      const most = () => Math.max(...Object.values(n)), toasted = () => page.evaluate(() => document.querySelector("#toast").textContent);
      await page.evaluate(() => { netDown(); call("ping").catch(() => {}); });
      await page.waitForFunction(() => document.querySelector("#toast").textContent === "Connection is back.", null, { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(900);
      const first = most();
      check(N + "said, and read again once", (await toasted()) === "Connection is back." && first >= 1 && first <= 2, JSON.stringify(n));
      await page.waitForTimeout(500);
      check(N + "then the page rests", most() === first, JSON.stringify(n));
      // the browser says it itself: read again, now that everything answers
      st.who = ""; await page.evaluate(() => { netDown(); window.dispatchEvent(new Event("online")); }); await page.waitForTimeout(600);
      check(N + "the browser's own word reads it again", most() > first && most() <= first + 2 && await page.evaluate(() => !S.offline && document.querySelector("#net").hidden) && errors.length === 0, JSON.stringify(n) + errors.join(" | "));
      await ctx.close();
    }
  });

  await run("start fails: the words follow the language, the parts fit", async () => {
    for (const w of [360, 390, 768, 1280]) {
      const { ctx, page, errors } = await failing([FAULT], { vp: { width: w, height: 800 }, setup: w < 1000 ? { touch: true } : {} });
      const shot = async (l) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/crm-start-fails-${w}-${l}.png` }); };
      await failed(page); await shot("en");
      await page.evaluate(() => setLang("ru")); await shot("ru");
      const d = await seen(page);
      check(`start fails ${w}: in the other language at once`, d.words === SAYS.ru.fault && d.again === SAYS.ru.again, JSON.stringify(d));
      const low = await page.$$eval("button, a.btn", (ns) => ns.filter((n) => n.getClientRects().length).filter((n) => { const r = n.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).length);
      check(`start fails ${w}: no sideways scroll, 44 px`, await noHScroll(page) && low === 0, String(low));
      check(`start fails ${w}: no script errors`, errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("start fails: Try again fails, pressed twice, by keyboard", async () => {
    const { ctx, page, net, errors } = await failing([FAULT, "abort", "hold"]);
    await failed(page); await page.focus("#start-again"); await page.keyboard.press("Enter");
    await page.waitForFunction((t) => { const p = document.querySelector("#start-err p"); return p && p.textContent === t; }, SAYS.en.line);
    check("start fails again: the new reason, the keyboard on Try again", await page.evaluate(() => document.activeElement && document.activeElement.id) === "start-again");
    await page.evaluate(() => { const b = document.querySelector("#start-again"); b.click(); b.click(); }); await page.waitForTimeout(80);
    check("start fails: while it asks the page says so, and nothing else", await page.evaluate(() => /Loading/.test(document.querySelector("main").textContent) && !!document.querySelector("main [aria-busy=true]") && !document.querySelector("#start-err")) && !(await seen(page)).band);
    net.held.forEach((go) => go()); await settled(page);
    check("start fails: pressed twice, it asks once", net.asked === 3, String(net.asked));
    check("start fails: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // as before this page was there: when the line is back the tool opens by itself, on the client of the address
  await run("start fails: no line, and the line is back", async () => {
    const { ctx, page, net, errors } = await failing(["abort"], { hash: "#DLD-0001" });
    await failed(page);
    check("start fails: the address keeps the client", await page.evaluate(() => location.hash) === "#DLD-0001");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForSelector("#drawer .card-tabs", { timeout: 5000 }).catch(() => {});
    check("start fails: the line is back, the client of the address is open", await page.evaluate(() => S.cardId === "DLD-0001" && location.hash === "#DLD-0001" && !S.locked) && net.asked === 2, String(net.asked));
    await page.goBack(); await page.waitForFunction(() => !S.cardId);
    check("start fails: Back leads to the list, not out of the page", await page.evaluate(() => !S.locked && location.hash === "") && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("start fails: Try again opens the client of the address", async () => {
    const { ctx, page, errors } = await failing([FAULT], { hash: "#DLD-0001" });
    await failed(page); await page.click("#start-again"); await page.waitForSelector("#drawer .card-tabs");
    check("start fails: Try again opens the client of the address, once", await page.evaluate(() => S.cardId === "DLD-0001" && S.ov.length === 1) && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("start fails: hidden amounts stay hidden", async () => {
    const { ctx, page } = await failing([FAULT], { discreet: true });
    await failed(page);
    check("start fails with the amounts hidden: no figure on the page", !/\d{3}/.test(await page.evaluate(() => document.querySelector("#app").innerText)));
    await page.click("#start-again"); await settled(page);
    const d = await page.evaluate(() => ({ on: S.discreet, kept: localStorage.getItem("crm_discreet"), dots: (document.querySelector("#list-host").innerText.match(/•••/g) || []).length, rows: document.querySelectorAll("#list-host tbody tr").length, money: /\d[\d\s,.]*\s*(UZS|M\b)/.test(document.querySelector("#list-host").innerText) }));
    check("start fails with the amounts hidden: hidden after Try again", d.on === true && d.kept === "1" && d.dots >= d.rows && d.rows > 0 && !d.money, JSON.stringify(d));
    await ctx.close();
  });

  await run("start fails: Lock, and Lock while it asks again", async () => {
    const a = await failing([FAULT], { hash: "#DLD-0001" }); await failed(a.page);
    await a.page.click(".kit-head [data-part=lock]"); await handedOver(a.page);
    check("start fails: Lock hands over, nothing stays on the page or in the address", await empty(a.page) && await a.page.evaluate(() => location.hash) === "");
    await a.page.evaluate(() => { S.offline = true; window.dispatchEvent(new Event("online")); }); await a.page.waitForTimeout(150);
    check("start fails: after Lock the line that is back asks for nothing", a.net.asked === 1, String(a.net.asked));
    await a.ctx.close();
    const b = await failing([FAULT, "hold"]); await failed(b.page);
    await b.page.click("#start-again"); await b.page.waitForTimeout(80); await b.page.click(".kit-head [data-part=lock]"); await handedOver(b.page);
    b.net.held.forEach((go) => go()); await b.page.waitForTimeout(250);
    check("start fails: an answer that comes after Lock opens nothing", await empty(b.page) && await b.page.evaluate(() => S.locked && !S.stats) && b.errors.length === 0, b.errors.join(" | "));
    await b.ctx.close();
  });
  await run("start fails: an answer that comes too late", async () => {
    const { ctx, page, net } = await failing(["hold"], { limit: 200 });
    await failed(page); net.held.forEach((go) => go()); await page.waitForTimeout(200);
    const d = await seen(page);
    check("start fails: an answer after the time limit is not taken", d.words === SAYS.en.slow && d.data === false && d.drawn === 0, JSON.stringify(d));
    await ctx.close();
  });

  await run("start refused: 401 and 403 as before", async () => {
    for (const status of [401, 403]) {
      const { ctx, page } = await failing([{ status, body: { error: status === 401 ? "That session is not valid. Enter your passcode again." : "This account does not have access to the CRM." } }]);
      await handedOver(page);
      check(`start ${status}: handed over to the home page, the session gone`, (await gates(page)).join() === "crm" && await page.evaluate(() => S.session === null && !localStorage.getItem("crm_session") && !S.ref && !document.querySelector("#start-err")));
      await ctx.close();
    }
  });
};
