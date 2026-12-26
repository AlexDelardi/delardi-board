// The start of Inventory when stock-api does not answer as it should: the person stays signed in, the page says why and
// offers "Try again" (bar, menu and Lock in reach). Only a refusal of the session (401) or of the right (403) hands over to
// the home page, as before. (With the real sign-in and the home page's service: qa/hub.cjs, "start in stock".)
// One of the files qa/test.js runs; alone:  node qa/test.js start
const { mock, API, SESSION_KEY, check, setup, gates, handedOver, settled, noHScroll, barParts, openMenu, closeMenu, chooseLang, shot } = require("./lib");

const SAYS = {
  en: { line: "No connection. Check the Wi-Fi and try again.", slow: "The server did not answer. Try again.", fault: "Something went wrong on the server.", n: "Request failed (503)", again: "Try again" },
  ru: { line: "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.", slow: "Сервер не ответил. Попробуйте ещё раз.", fault: "Ошибка на сервере.", n: "Запрос не выполнен (503)", again: "Повторить" },
};
const CORS = { "Access-Control-Allow-Origin": "*" }, FAULT = { status: 500, body: { error: SAYS.en.fault } };
// What happens to the next calls of `ping`, one after another; none left: the stand-in answers. "abort": no line; "hang": no
// answer ever; "hold": answered when the test calls the next of net.held; "page": a 200 that is not the service's answer.
async function wire({ page, mine }) {
  const net = { next: [], asked: 0, held: [] };
  await page.route(API, async (r) => {
    let b = {};
    try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* the preflight */ }
    if (b.action !== "ping") return r.fallback();
    net.asked++;
    if (net.next.length) mine(r.request());
    const how = net.next.shift(), say = (status, body) => r.fulfill({ status, contentType: "application/json", headers: CORS, body: typeof body === "string" ? body : JSON.stringify(body) }).catch(() => {});
    if (!how) return r.fallback();
    if (how === "abort") return r.abort("failed");
    if (how === "hang") return;
    if (how === "hold") { await new Promise((go) => net.held.push(go)); const [s, d] = mock.handle(b); return say(s, d); }
    if (how === "page") return say(200, "<!DOCTYPE html><title>Zz gateway</title>");
    return say(how.status, how.body);
  });
  return net;
}
const failed = (page) => page.waitForSelector("#start-err", { timeout: 5000 }).then(() => true, () => false);
const seen = (page) => page.evaluate((key) => {
  const box = document.querySelector("#start-err"), cs = box && getComputedStyle(box), app = document.querySelector("#app");
  return { words: box ? box.querySelector("p").textContent : null, again: box ? box.querySelector("button").textContent : null, role: box && box.getAttribute("role"),
    frame: !!cs && cs.borderLeftWidth + cs.borderLeftColor === "2pxrgb(140, 47, 47)" && ["Top", "Right", "Bottom"].every((s) => parseFloat(cs["border" + s + "Width"]) === 0), title: document.querySelectorAll("#main h1").length,
    drawn: document.querySelectorAll(".kit-tab, #train-toggle, #train-band, #rows, .screen:not(#screen-start)").length, shut: app.inert || app.getAttribute("aria-hidden") === "true",
    kept: !!sessionStorage.getItem(key), token: !!S.token };
}, SESSION_KEY);

module.exports = async (run, browser) => {
  const IPAD = { width: 1024, height: 768 };
  const failing = async (next, o = {}) => {
    const s = await setup(browser, o.vp || IPAD, Object.assign({ hash: "#/review" }, o.setup));
    await s.page.waitForSelector("#rv-host");
    if (o.limit) await s.ctx.addInitScript((ms) => { window.__API_TIMEOUT_MS = ms; }, o.limit);
    if (o.lang) await s.page.evaluate((l) => localStorage.setItem("delardi_lang", l), o.lang);
    if (o.training) await s.page.evaluate(() => sessionStorage.setItem(TRAIN_KEY, "1"));
    s.net = await wire(s); s.net.next = next.slice();
    await s.page.reload();
    return s;
  };

  for (const [name, how, key] of [["500", FAULT, "fault"], ["503 without words", { status: 503, body: {} }, "n"], ["429", { status: 429, body: { error: SAYS.en.fault } }, "fault"], ["no line", "abort", "line"], ["no answer", "hang", "slow"], ["an answer that is not one", "page", "slow"]])
    for (const lang of ["en", "ru"]) await run(`start fails: ${name} ${lang}`, async () => {
      const N = `start fails, ${name} ${lang}: `, W = SAYS[lang];
      const { ctx, page, net, errors } = await failing([how], { lang, limit: how === "hang" ? 300 : 0 });
      const up = await failed(page), d = await seen(page).catch(() => ({}));
      check(N + "one framed line with the reason and Try again", up && d.words === W[key] && d.again === W.again && d.role === "alert" && d.frame && d.title === 1, JSON.stringify(d));
      check(N + "the person stays signed in: the gate is not asked", up && d.token && d.kept && (await gates(page)).length === 0, (await gates(page)).join());
      check(N + "nothing of the tool is drawn, and the page is not shut", d.drawn === 0 && d.shut === false, JSON.stringify(d));
      check(N + "the bar, with Lock and the menu", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
      await openMenu(page);
      check(N + "the menu opens, with the other tools", await page.evaluate(() => document.querySelectorAll("#kit-menu [data-part=tools] a").length > 0));
      await closeMenu(page);
      await page.click("#start-again"); await page.waitForSelector("#rv-host");
      check(N + "Try again opens the screen of the address", !(await page.$("#start-err")) && (await page.$$(".kit-tab")).length === 4 && !!(await page.$("#train-toggle")) && net.asked === 2 && await page.evaluate(() => location.hash) === "#/review", String(net.asked));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });

  await run("start fails: the words follow the language, the parts fit", async () => {
    for (const w of [360, 390, 768, 1280]) {
      const { ctx, page, errors } = await failing([FAULT], { vp: { width: w, height: 800 }, setup: w < 1000 ? { touch: true } : {} });
      await failed(page); await shot(page, "inv-start-fails-" + w + "-en");
      await chooseLang(page, "ru"); await shot(page, "inv-start-fails-" + w + "-ru");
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
    check("start fails: while it asks the page says so", await page.evaluate(() => /Loading/.test(document.querySelector("#main").textContent) && !!document.querySelector("#main [aria-busy=true]") && !document.querySelector("#start-err")));
    net.held.forEach((go) => go()); await page.waitForSelector("#rv-host");
    check("start fails: pressed twice, it asks once", net.asked === 3, String(net.asked));
    check("start fails: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("start fails: Training is kept", async () => {
    const { ctx, page } = await failing([FAULT], { training: true });
    await failed(page); const d = await seen(page);
    await page.click("#start-again"); await settled(page);
    check("start fails in Training: nothing of it on the start, and Try again opens Training", d.drawn === 0 && await page.evaluate(() => S.training === true) && !!(await page.$("#train-band")), JSON.stringify(d));
    await ctx.close();
  });

  await run("start fails: Lock, and Lock while it asks again", async () => {
    const a = await failing([FAULT]); await failed(a.page);
    await a.page.click(".kit-head [data-part=lock]"); await handedOver(a.page);
    check("start fails: Lock hands over, nothing stays on the page", await a.page.evaluate((k) => S.token === null && !sessionStorage.getItem(k) && document.querySelector("#app").textContent.trim() === "", SESSION_KEY));
    await a.ctx.close();
    const b = await failing([FAULT, "hold"]); await failed(b.page);
    await b.page.click("#start-again"); await b.page.waitForTimeout(80); await b.page.click(".kit-head [data-part=lock]"); await handedOver(b.page);
    b.net.held.forEach((go) => go()); await b.page.waitForTimeout(250);
    check("start fails: an answer that comes after Lock opens nothing", await b.page.evaluate(() => S.locked && S.token === null && document.querySelector("#app").textContent.trim() === "") && b.errors.length === 0, b.errors.join(" | "));
    await b.ctx.close();
  });

  await run("start refused: 401 and 403 as before", async () => {
    for (const status of [401, 403]) {
      const { ctx, page } = await failing([{ status, body: { error: status === 401 ? "That session is not valid. Enter your passcode again." : "This account does not have access to Inventory." } }]);
      await handedOver(page);
      check(`start ${status}: handed over to the home page, nothing drawn`, (await gates(page)).join() === "inventory" && await page.evaluate((k) => S.token === null && !sessionStorage.getItem(k) && document.querySelector("#app").textContent.trim() === "", SESSION_KEY));
      await ctx.close();
    }
  });
};
