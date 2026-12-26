// The start of the Catalogue when catalogue-api does not answer as it should: the person stays signed in, the page says why
// and offers "Try again" (bar, menu and Lock in reach). Only a refusal of the session (401) or of the right (403) hands over
// to the home page, as before. In client view the page shows the client's bar and one plain sentence, nothing of the staff's.
// (With the real sign-in and the home page's service: qa/hub.cjs, "start in catalogue".)
//   node qa/test.js start
const { ok, open, unlock, gates, handedOver, handle, barParts, openMenu, leaveClient, menuSwitch, clientBar, MODELS, PAGE, API } = require("../page");

const SAYS = {
  en: { line: "No connection. Check the Wi-Fi and try again.", slow: "The server did not answer. Try again.", fault: "Something went wrong on the server.", n: "Request failed (503)", client: "Could not load this page.", again: "Try again" },
  ru: { line: "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.", slow: "Сервер не ответил. Попробуйте ещё раз.", fault: "Ошибка на сервере.", n: "Запрос не выполнен (503)", client: "Не удалось загрузить страницу.", again: "Повторить" },
};
const CORS = { "Access-Control-Allow-Origin": "*" }, FAULT = { status: 500, body: { error: SAYS.en.fault } };
// What happens to the next calls of `reference`, one after another; none left: the stand-in answers. "abort": no line;
// "hang": no answer ever; "hold": answered when the test calls what is in net.held; "page": a 200 that is not the service's.
async function wire(page) {
  const net = { next: [], asked: 0, held: [] };
  await page.route(API, async (r) => {
    let b = {};
    try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* the preflight */ }
    if (b.action !== "reference") return r.fallback();
    net.asked++;
    const how = net.next.shift(), say = (status, body) => r.fulfill({ status, contentType: "application/json", headers: CORS, body: typeof body === "string" ? body : JSON.stringify(body) }).catch(() => {});
    if (!how) return r.fallback();
    if (how === "abort") return r.abort("internetdisconnected");
    if (how === "hang") return;
    if (how === "hold") { await new Promise((go) => net.held.push(go)); const [s, d] = handle(b, []); return say(s, d); }
    if (how === "page") return say(200, "<!DOCTYPE html><title>Zz gateway</title>");
    return say(how.status, how.body);
  });
  return net;
}
const failed = (page) => page.waitForSelector("#start-err", { timeout: 5000 }).then(() => true, () => false);
const design = (page, id) => page.waitForFunction((x) => S.model && S.model.id === x && S.model.data, id, { timeout: 5000 }).then(() => true, () => false);
const seen = (page) => page.evaluate(() => {
  const box = document.querySelector("#start-err"), cs = box && getComputedStyle(box), app = document.querySelector("#app");
  return { words: box ? box.querySelector("p").textContent : null, again: box ? box.querySelector("button").textContent : null, role: box && box.getAttribute("role"),
    frame: !!cs && cs.borderLeftWidth + cs.borderLeftColor === "2pxrgb(140, 47, 47)" && ["Top", "Right", "Bottom"].every((s) => parseFloat(cs["border" + s + "Width"]) === 0), title: document.querySelectorAll("#main h1").length,
    drawn: document.querySelectorAll("#main a, #main input, #main .card, .netbar, .hero").length, shut: app.classList.contains("gated") || app.inert || app.getAttribute("aria-hidden") === "true",
    data: !!(S.ref || S.list || S.model), kept: !!JSON.parse(localStorage.getItem("cat_session") || "null"), token: !!S.session, client: S.client };
});
const locked = (page) => page.evaluate(() => S.locked && S.session === null && !localStorage.getItem("cat_session") && !S.ref && !document.querySelector("#start-err, #screen-start"));

module.exports = async (browser) => {
  const A = MODELS.find((m) => m.in_stock), AT = "#/model/" + A.model_id;
  const failing = async (next, o = {}) => {
    const s = await open(browser, { viewport: { width: 1024, height: 768 }, ...o.open });
    await unlock(s.page);
    if (o.hash) { await s.page.goto(PAGE + o.hash); await design(s.page, A.model_id); }
    if (o.client) { await menuSwitch(s.page, "Show to a client"); await s.page.waitForTimeout(100); }
    await s.page.evaluate((o) => { if (o.lang) localStorage.setItem("delardi_lang", o.lang); if (o.hide) localStorage.setItem("cat_hide_amounts", "1"); }, o);
    if (o.limit) await s.ctx.addInitScript((ms) => { window.__API_TIMEOUT_MS = ms; }, o.limit);
    s.net = await wire(s.page); s.net.next = next.slice();
    await s.page.reload();
    return s;
  };
  const group = async (name, fn) => { try { await fn(); } catch (e) { ok(false, name + " (ran to the end)", String(e.message).split("\n")[0]); } };

  for (const [name, how, key] of [["500", FAULT, "fault"], ["503 without words", { status: 503, body: {} }, "n"], ["429", { status: 429, body: { error: SAYS.en.fault } }, "fault"], ["no line", "abort", "line"], ["no answer", "hang", "slow"], ["an answer that is not one", "page", "slow"]])
    for (const lang of ["en", "ru"]) await group(`start fails: ${name} ${lang}`, async () => {
      const N = `start fails, ${name} ${lang}: `, W = SAYS[lang];
      const { ctx, page, net, errors } = await failing([how], { lang, limit: how === "hang" ? 300 : 0, hash: AT });
      const up = await failed(page), d = await seen(page).catch(() => ({}));
      ok(up && d.words === W[key] && d.again === W.again && d.role === "alert" && d.frame && d.title === 1, N + "one framed line with the reason and Try again", d);
      ok(up && d.token && d.kept && (await gates(page)).length === 0, N + "the person stays signed in: the gate is not asked", await gates(page));
      ok(d.drawn === 0 && d.data === false && d.shut === false, N + "nothing of the tool is drawn or kept, one line only, and the page is not shut", d);
      ok(await barParts(page) === "brand,rule,title,person,lock,burger", N + "the bar, with Lock and the menu", await barParts(page));
      await openMenu(page);
      const m = await page.evaluate(() => ({ tools: document.querySelectorAll("#kit-menu [data-part=tools] a").length, own: document.querySelectorAll("#kit-menu [data-part=switches] *, #kit-menu a[href^='#/']").length }));
      ok(m.tools > 0 && m.own === 0, N + "the menu opens, with the other tools and nothing of this one", m);
      await page.keyboard.press("Escape");
      if (up) await page.click("#start-again");
      ok(await design(page, A.model_id) && !(await page.$("#start-err")) && net.asked === 2 && await page.evaluate(() => location.hash) === AT, N + "Try again opens the design of the address", net.asked);
      ok(errors.length === 0, N + "no script errors", errors);
      await ctx.close();
    });

  for (const w of [360, 390, 768, 1280]) for (const client of [false, true]) await group(`start fails ${w} ${client}`, async () => {
    const N = `start fails ${w}${client ? ", client view" : ""}: `, { ctx, page, errors } = await failing([FAULT], { client, open: { viewport: { width: w, height: 800 }, touch: w < 1000, mobile: w < 700 } });
    const shot = async (l) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cat-start-fails-${w}${client ? "-client" : ""}-${l}.png` }); };
    await failed(page); await shot("en"); await page.evaluate(() => setLang("ru")); await shot("ru");
    const d = await seen(page);
    ok(d.words === (client ? SAYS.ru.client : SAYS.ru.fault) && d.again === SAYS.ru.again, N + "in the other language at once", d);
    const low = await page.$$eval("button, a.btn", (ns) => ns.filter((n) => n.getClientRects().length).filter((n) => { const r = n.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).length);
    ok(low === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), N + "no sideways scroll, 44 px", low);
    ok(errors.length === 0, N + "no script errors", errors);
    await ctx.close();
  });

  await group("start fails: again, twice, by keyboard", async () => {
    const { ctx, page, net, errors } = await failing([FAULT, "abort", "hold"]);
    await failed(page); await page.focus("#start-again"); await page.keyboard.press("Enter");
    await page.waitForFunction((t) => { const p = document.querySelector("#start-err p"); return p && p.textContent === t; }, SAYS.en.line);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === "start-again", "start fails again: the new reason, the keyboard on Try again");
    await page.evaluate(() => { const b = document.querySelector("#start-again"); b.click(); b.click(); }); await page.waitForTimeout(80);
    ok(await page.evaluate(() => /Loading/.test(document.querySelector("#main").textContent) && !!document.querySelector("#main [aria-busy=true]") && !document.querySelector("#start-err, .netbar")), "start fails: while it asks the page says so, and nothing else");
    net.held.forEach((go) => go()); await page.waitForSelector(".entry a");
    ok(net.asked === 3, "start fails: pressed twice, it asks once", net.asked);
    ok(errors.length === 0, "start fails, by keyboard: no script errors", errors);
    await ctx.close();
  });
  await group("start fails: the line is back", async () => {
    const { ctx, page, net, errors } = await failing(["abort"], { hash: AT });
    await failed(page); await page.evaluate(() => window.dispatchEvent(new Event("online")));
    ok(await design(page, A.model_id) && net.asked === 2 && !(await page.$(".netbar")), "start fails without a line: it opens by itself when the line is back", net.asked);
    ok(errors.length === 0, "the line is back: no script errors", errors);
    await ctx.close();
  });
  await group("start fails: hidden prices", async () => {
    const { ctx, page } = await failing([FAULT], { hide: true, hash: AT });
    await failed(page); await page.click("#start-again"); await design(page, A.model_id); await page.waitForSelector(".mp-top");
    ok(await page.evaluate(() => S.hide === true && localStorage.getItem("cat_hide_amounts") === "1" && !/\d[\d\s\u00a0]*\s*so.m/.test(document.querySelector("#main").textContent)), "start fails with the prices hidden: hidden after Try again");
    await ctx.close();
  });

  await group("start fails: Lock", async () => {
    const a = await failing([FAULT], { hash: AT }); await failed(a.page);
    await a.page.click("header.kit-head [data-part=lock]"); await handedOver(a.page);
    ok(await locked(a.page) && await a.page.evaluate(() => window.__targets.at(-1)) === "next=catalogue", "start fails: Lock hands over, without the place", await a.page.evaluate(() => window.__targets));
    await a.page.evaluate(() => { S.offline = true; window.dispatchEvent(new Event("online")); }); await a.page.waitForTimeout(150);
    ok(a.net.asked === 1, "start fails: after Lock the line that is back asks for nothing", a.net.asked);
    await a.ctx.close();
    const b = await failing([FAULT, "hold"]); await failed(b.page);
    await b.page.click("#start-again"); await b.page.waitForTimeout(80); await b.page.click("header.kit-head [data-part=lock]"); await handedOver(b.page);
    b.net.held.forEach((go) => go()); await b.page.waitForTimeout(250);
    ok(await locked(b.page) && b.errors.length === 0, "start fails: an answer that comes after Lock opens nothing", b.errors);
    await b.ctx.close();
    const c = await failing(["hold"], { limit: 200 }); await failed(c.page); c.net.held.forEach((go) => go()); await c.page.waitForTimeout(200);
    const d = await seen(c.page); ok(d.words === SAYS.en.slow && d.data === false && d.drawn === 0, "start fails: an answer after the time limit is not taken", d);
    await c.ctx.close();
  });
  await group("start refused", async () => {
    for (const status of [401, 403]) for (const client of [false, true]) {
      const { ctx, page } = await failing([{ status, body: { error: status === 401 ? "Your session has expired. Enter your passcode again." : "This account does not have access to the catalogue." } }], { client });
      await handedOver(page);
      ok((await gates(page)).join() === "catalogue" && await locked(page) && await page.evaluate(() => S.client === false && !localStorage.getItem("cat_client")), `start ${status}${client ? " in client view" : ""}: handed over to the home page, the session gone`);
      await ctx.close();
    }
  });

  // Client view: the iPad is in the client's hands. Read as in areas/client.js: every text and every attribute.
  const read = (page) => page.evaluate(() => [...document.querySelectorAll("#app, #app *")].flatMap((n) => [...n.attributes].filter((a) => a.name !== "src" && a.name !== "class").map((a) => a.value)
    .concat([...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data))).concat(document.title, location.hash, [...document.querySelectorAll("#toast, #layer, #net, #print")].map((n) => n.textContent)).join("\n"));
  const STAFF = { status: 500, body: { error: "Zz fault at " + A.model_id + " (" + A.brand + ")" } };
  for (const [name, how, key] of [["500", STAFF, "client"], ["503 without words", { status: 503, body: {} }, "client"], ["no line", "abort", "line"]]) for (const lang of ["en", "ru"]) await group(`start fails in client view: ${name} ${lang}`, async () => {
    const N = `start fails in client view, ${name} ${lang}: `, { ctx, page, net, errors } = await failing([how], { client: true, lang, hash: AT });
    const up = await failed(page), d = await seen(page).catch(() => ({}));
    ok(up && d.words === SAYS[lang][key] && d.again === SAYS[lang].again && d.frame && d.client === true && d.drawn === 0, N + "one framed line in plain words, and Try again", d);
    const bar = await barParts(page);
    ok(await clientBar(page) && !/person|lock|burger/.test(bar) && await page.evaluate(() => document.querySelectorAll("#app a[href]").length) === 0, N + "the client's bar only: no person, no menu, no way to another tool", bar);
    const t = await read(page);
    ok(!t.includes(A.model_id) && !t.includes(A.brand) && !/Tester|Zz fault|503/.test(t) && /#\/c\/\d+/.test(t), N + "no reference, brand, name or word of the service, in the address neither", t.slice(0, 300));
    for (let i = 0; i < 3; i++) { await page.evaluate(() => history.back()); await page.waitForTimeout(150); }
    const t2 = await read(page);
    ok(page.url().startsWith(PAGE) && !t2.includes(A.model_id) && await clientBar(page) && !!(await page.$("#start-err")), N + "Back stays there, and says no more", page.url());
    await page.click("#start-again");
    ok(await design(page, A.model_id) && await clientBar(page) && await page.evaluate(() => S.client && !!history.state && !!history.state.catClient && /^#\/c\/\d+$/.test(location.hash)) && net.asked === 2, N + "Try again opens the same design, in client view", await page.evaluate(() => location.hash));
    for (let i = 0; i < 2; i++) { await page.evaluate(() => history.back()); await page.waitForTimeout(150); }
    ok(await clientBar(page) && page.url().startsWith(PAGE) && !page.url().includes(A.model_id), N + "and Back stays in client view as before", page.url());
    ok(errors.length === 0, N + "no script errors", errors);
    await ctx.close();
  });
  await group("start fails in client view: left", async () => {
    const { ctx, page, errors } = await failing([STAFF], { client: true, hash: AT });
    await failed(page); await leaveClient(page); await page.waitForTimeout(150);
    const d = await seen(page);
    ok(d.client === false && d.words === STAFF.body.error && await barParts(page) === "brand,rule,title,person,lock,burger", "start fails, client view left: the staff's bar and the service's words", [d, await barParts(page)]);
    await page.click("#start-again");
    ok(await design(page, A.model_id) && !(await clientBar(page)) && await page.evaluate(() => location.hash.split("?")[0]) === AT, "start fails, client view left: Try again opens the design for staff", await page.evaluate(() => location.hash));
    ok(errors.length === 0, "client view left: no script errors", errors);
    await ctx.close();
  });
};
