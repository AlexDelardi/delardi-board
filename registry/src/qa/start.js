// The start of the till when sales-api does not answer as it should: the person stays signed in, the page says why and
// offers "Try again" (bar, menu and Lock in reach), and what the tab keeps of a sale comes back afterwards exactly as after
// a reload. Only a refusal of the session (401) or of the right (403) hands over to the home page, as before.
// One of the files qa/test.js runs; alone:  node qa/test.js start
const { mock, ROOT, PAGE_URL, API, CORS, check, norm, setup, hubCalls, hubSession, addLine, readyToPost, draftOf, noHScroll, smallButtons,
  barParts, openMenu, closeMenu, chooseLang, shot } = require("./lib");

const SAYS = {
  en: { line: "No connection. Check the Wi-Fi and try again.", slow: "The server did not answer. Try again.", fault: "Something went wrong on the server.", n: "Request failed (503)", again: "Try again" },
  ru: { line: "Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.", slow: "Сервер не ответил. Попробуйте ещё раз.", fault: "Ошибка на сервере.", n: "Запрос не выполнен (503)", again: "Повторить" },
};
// What the page of a failed start says of a sale the tab keeps: sent and not known, or not posted.
const HOLDS = {
  en: { sent: "A sale was sent, and it is not known yet whether it was posted. Keep this page open and press Try again: the till then checks it.", kept: "A sale that was not posted is kept in this tab. Keep this page open and press Try again." },
  ru: { sent: "Продажа отправлена, но пока неизвестно, проведена ли она. Не закрывайте эту страницу и нажмите «Повторить»: касса это проверит.", kept: "В этой вкладке сохранена непроведённая продажа. Не закрывайте эту страницу и нажмите «Повторить»." },
};
const FAULT = { status: 500, body: { error: SAYS.en.fault } };
// What happens to the next calls of `reference`, one after another; none left: the stand-in answers. "abort": no line; "hang":
// no answer ever; "hold": answered when the test calls the next of net.held; "page": a 200 that is not the service's answer;
// { status, body }: that answer.
async function wire(page) {
  const net = { next: [], asked: 0, held: [] };
  await page.route(API, async (r) => {
    let b = {};
    try { b = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* the preflight */ }
    if (b.action !== "reference") return r.fallback();
    net.asked++;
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
const session = (page) => page.evaluate(() => localStorage.getItem("delardi_session"));
const failed = (page) => page.waitForSelector("#start-err", { timeout: 5000 }).then(() => true, () => false);
const open = (page) => page.waitForFunction(() => !S.locked && !!S.ref);
const did = (a) => hubCalls.filter((c) => c.action === a).length;
// The page as it stands after a failed start: what must be there, and what must not.
const seen = (page) => page.evaluate(() => {
  const box = document.querySelector("#start-err"), cs = box && getComputedStyle(box);
  return { words: box ? box.querySelector("p").textContent : null, again: box ? box.querySelector("button").textContent : null, role: box && box.getAttribute("role"),
    frame: !!cs && cs.borderLeftWidth + cs.borderLeftColor === "2pxrgb(140, 47, 47)" && ["Top", "Right", "Bottom"].every((s) => parseFloat(cs["border" + s + "Width"]) === 0), boxes: document.querySelectorAll("#main .notice, #main .err-panel, #main .frame").length,
    tabs: document.querySelectorAll(".kit-tab, .training-band, .screen:not(#screen-start)").length, title: document.querySelectorAll("#main h1").length,
    shut: document.querySelector("#app").inert || document.querySelector("#app").getAttribute("aria-hidden") === "true" || !!document.querySelector("#hub-cover"),
    kept: !!sessionStorage.getItem("sales_session"), token: !!S.token };
});

module.exports = async (run, browser) => {
  const IPAD = { width: 1024, height: 768 };
  // the till open on the shared session; then its next `reference` calls go by the plan, and the page is loaded again
  const failing = async (next, o = {}) => {
    const s = await setup(browser, o.vp || IPAD, Object.assign({ hub: true, login: false, hash: "#/sale" }, o.setup));
    s.page.setDefaultTimeout(8000);
    await s.page.waitForSelector("#lines");
    if (o.limit) await s.ctx.addInitScript((ms) => { window.__API_TIMEOUT_MS = ms; }, o.limit);
    if (o.lang) await s.page.evaluate((l) => localStorage.setItem("delardi_lang", l), o.lang);
    if (o.before) await o.before(s.page);
    s.net = await wire(s.page); s.net.next = next.slice(); hubCalls.length = 0;
    await s.page.reload();
    return s;
  };

  for (const [name, how, key] of [["500", FAULT, "fault"], ["503 without words", { status: 503, body: {} }, "n"], ["429", { status: 429, body: { error: SAYS.en.fault } }, "fault"], ["no line", "abort", "line"], ["no answer", "hang", "slow"], ["an answer that is not one", "page", "slow"]])
    for (const lang of ["en", "ru"]) await run(`start fails: ${name} ${lang}`, async () => {
      const N = `start fails, ${name} ${lang}: `, W = SAYS[lang];
      const { ctx, page, net, errors } = await failing([how], { lang, limit: how === "hang" ? 300 : 0 });
      const was = await session(page);
      const up = await failed(page), d = await seen(page).catch(() => ({}));
      check(N + "one framed line with the reason and Try again", up && d.words === W[key] && d.again === W.again && d.role === "alert" && d.frame && d.boxes === 1 && d.title === 1, JSON.stringify(d));
      check(N + "the person stays signed in, here and in every tool", up && d.token && d.kept && (await session(page)) === was && was !== null && did("me") === 0 && did("lock") === 0 && page.url().startsWith(PAGE_URL), page.url() + JSON.stringify(hubCalls.map((c) => c.action)));
      check(N + "nothing of the till is drawn, and the page is not shut", d.tabs === 0 && d.shut === false, JSON.stringify(d));
      check(N + "the bar, with Lock and the menu", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
      await openMenu(page);
      check(N + "the menu opens, with the other tools", await page.evaluate(() => document.querySelectorAll("#kit-menu [data-part=tools] a").length > 0));
      await closeMenu(page);
      await page.click("#start-again"); await open(page);
      check(N + "Try again opens the till", !!(await page.$("#screen-sale")) && !(await page.$("#start-err")) && (await page.$$(".kit-tab")).length === 3 && !!(await page.$(".training-band")) && net.asked === 2, String(net.asked));
      check(N + "no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    });

  await run("start fails: the words follow the language, the parts fit", async () => {
    for (const w of [360, 390, 768, 1280]) {
      const { ctx, page, errors } = await failing([FAULT], { vp: { width: w, height: 800 }, setup: w < 1000 ? { touch: true } : {} });
      await failed(page); await shot(page, "start-fails-" + w + "-en");
      await chooseLang(page, "ru"); await shot(page, "start-fails-" + w + "-ru");
      const d = await seen(page);
      check(`start fails ${w}: in the other language at once`, d.words === SAYS.ru.fault && d.again === SAYS.ru.again, JSON.stringify(d));
      check(`start fails ${w}: no sideways scroll, 44 px`, await noHScroll(page) && (await smallButtons(page)).length === 0, (await smallButtons(page)).join());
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
    net.held.forEach((go) => go()); await open(page);
    check("start fails: pressed twice, it asks once", net.asked === 3, String(net.asked));
    check("start fails: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("start fails: a late answer opens nothing", async () => {
    const { ctx, page, net, errors } = await failing(["hold"], { limit: 300 });
    await failed(page); net.held.forEach((go) => go()); await page.waitForTimeout(200);
    const d = await seen(page);
    check("start fails: an answer after the wait is over opens nothing by itself", d.words === SAYS.en.slow && d.tabs === 0, JSON.stringify(d));
    await page.click("#start-again"); await open(page);
    check("start fails: and Try again opens the till", !!(await page.$("#screen-sale")) && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("start refused: 401 and 403 as before", async () => {
    const a = await failing([{ status: 401, body: { error: "That session is not valid. Enter your passcode again." } }]);
    await a.page.waitForURL((u) => u.href.startsWith(ROOT + "?next=registry"));
    check("start 401: the session of all tools ends, the home page's sign-in, with the place", (await session(a.page)) === null && did("me") === 1 && did("lock") === 1 && a.page.url() === ROOT + "?next=registry#at=%23%2Fsale", a.page.url());
    await a.ctx.close();
    const b = await failing([{ status: 403, body: { error: "This account does not have access to Sales." } }]);
    await b.page.waitForURL((u) => !u.href.startsWith(PAGE_URL));
    check("start 403: the gate asks the home page's service, as before", did("me") === 1 && b.page.url().startsWith(ROOT), b.page.url());
    await b.ctx.close();
  });

  await run("start fails: Lock", async () => {
    const { ctx, page } = await failing([FAULT], { before: (p) => addLine(p, "2000000000031").then(() => p.evaluate(() => keepSale())) });
    await failed(page);
    await page.click(".kit-head [data-part=lock]"); await page.waitForURL((u) => u.href.startsWith(ROOT + "?next="));
    check("start fails: Lock signs out of everything, without a place", (await session(page)) === null && did("lock") === 1 && page.url() === ROOT + "?next=registry", page.url());
    check("start fails: Lock leaves the kept sale in the tab", (await page.evaluate(() => JSON.parse(sessionStorage.getItem("sales_kept_sale")).sale.lines.length)) === 1);
    await ctx.close();
  });

  await run("start fails: the idle lock", async () => {
    const { ctx, page } = await setup(browser, IPAD, { touch: true, clock: true, hub: true, login: false });
    await page.waitForSelector("#lines"); const net = await wire(page); net.next = [FAULT]; await page.reload(); await failed(page);
    await page.clock.fastForward("15:30"); await page.waitForURL((u) => u.href.startsWith(ROOT + "?next="), { timeout: 5000 }).catch(() => {});
    check("start fails: an iPad left there for 15 minutes is locked", page.url() === ROOT + "?next=registry&why=idle" && (await session(page)) === null, page.url());
    await ctx.close();
  });

  /* What the tab keeps. Each case is made by the till itself; the tab's storage is then the same for two pages: one is
     loaded again and opens, the other fails twice first (once at a reload, once at Try again). They must end alike. */
  const KEPT = {
    "a sale set aside at the lock": async (page) => { await addLine(page, "2000000000031"); await page.selectOption("#seller", "Zz Rep A."); await page.click("#walk-in"); await page.evaluate(() => keepSale()); },
    "a sale sent, its answer lost": async (page) => { await readyToPost(page); await page.route(API, (r) => (/"post_(once|check)"/.test(r.request().postData() || "") ? r.abort("failed") : r.fallback())); await page.click("#post"); await page.waitForSelector("#post-outcome.unknown"); },
    "a sale the server refused": async (page) => { await readyToPost(page); mock.repriceBehind("ZZ.00.30001", 33000000); await page.click("#post"); await page.waitForSelector("#post-outcome.refused"); mock.repriceBehind("ZZ.00.30001", 31500000); },
    "a sale waiting for another account": async (page) => { await page.evaluate(() => { const l = { piece_id: "zz", serial: "ZZ.00.30001", price_uzs: 31500000, discount_pct: 0 };
      sessionStorage.setItem("sales_refused_sale", JSON.stringify([{ id: "zz-1", account: "Zz Somebody", mode: S.mode, sale: Object.assign(newSale(), { lines: [l] }), lastPct: null, text: "Zz refused", at: new Date().toISOString() }])); }); },
  };
  const tab = (page) => page.evaluate(() => { const o = {}; for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); if (/^sales_(kept|post|open|refused|returned)/.test(k)) o[k] = sessionStorage.getItem(k); } return JSON.stringify(o, Object.keys(o).sort()); });
  // the sale on screen, what is known of it, and what the page says
  const state = (page) => page.evaluate(() => JSON.stringify({ sale: S.sale, pct: S.lastPct, attempt: S.attempt, back: S.back && [S.back.account, S.back.mode, S.back.sale === S.sale], refusal: S.refusal && S.refusal.text,
    settled: S.settled, cases: S.cases, ask: S.ask && S.ask.no, waits: S.refusedWaiting, drafts: (S.drafts || []).length, hash: location.hash, toast: document.querySelector("#toast.show") ? document.querySelector("#toast").textContent : "",
    screen: document.querySelector("#main").textContent }));
  for (const [what, make] of Object.entries(KEPT)) await run("start fails: " + what, async () => {
    const ends = [];
    for (const fails of [false, true]) {
      const s = await setup(browser, IPAD, { hub: true, login: false, hash: "#/sale", mode: "live" }), { page } = s;
      page.setDefaultTimeout(8000);
      page.on("dialog", (d) => d.accept().catch(() => {}));                      // "Leave the page?" while a sale's status is unknown
      await page.waitForSelector("#lines");
      mock.state.drafts.push(Object.assign(draftOf(20, "ZZ.00.40001"), { mode: "live" }));
      await make(page);
      if (fails) {
        const net = await wire(page); net.next = [FAULT, "abort"];
        const had = await tab(page);
        await page.reload(); await failed(page);
        const at1 = await tab(page);
        await page.click("#start-again"); await page.waitForFunction((t) => { const p = document.querySelector("#start-err p"); return p && p.textContent === t; }, SAYS.en.line);
        await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));   // left for another tool and back
        await page.waitForTimeout(80);
        const same = (a, b) => { const x = JSON.parse(a), y = JSON.parse(b); return Object.keys(x).join() === Object.keys(y).join() && Object.keys(x).every((k) => JSON.stringify(strip(x[k])) === JSON.stringify(strip(y[k]))); };
        const strip = (t) => { const v = JSON.parse(t); if (v && !Array.isArray(v)) { delete v.why; delete v.state; } return v; };   // the page that was left wrote these as it went
        check(`start fails, ${what}: the tab keeps it as it was, nothing is lost and nothing shown`, same(had, at1) && (await tab(page)) === at1 && (await page.evaluate(() => S.sale.lines.length === 0 && !S.attempt && !S.back && !document.querySelector("#lines, #post-outcome"))), at1);
        await page.click("#start-again");
      } else await page.reload();
      await page.waitForFunction(() => !S.locked && !!S.ref && S.drafts !== null); await page.waitForTimeout(250);
      ends.push(await state(page));
      check(`start fails, ${what}: no script errors (${fails ? "failed twice" : "reloaded"})`, s.errors.length === 0, s.errors.join(" | "));
      await s.ctx.close();
    }
    const plain = (t) => t.replace(/"(ref|id|at|when|since|sent_at|post_ref)":"[^"]*"/g, '"$1":"-"').replace(/\d\d:\d\d(:\d\d)?/g, "-");
    check(`start fails, ${what}: after Try again the till stands exactly as after a reload`, plain(ends[0]) === plain(ends[1]), ends.map(plain).join("\n   "));
    if (what.startsWith("a sale set aside")) check("start fails, a sale set aside: it is on screen, the page says so, and the suspended sale is counted", /sale in progress is kept: 1 piece/.test(ends[1]) && JSON.parse(ends[1]).sale.lines.length === 1 && JSON.parse(ends[1]).drafts === 1 && /Suspended \(1\)/.test(ends[1]), ends[1]);
  });

  // the page of a failed start shows nothing of a sale the tab keeps, so it says that there is one, and closing the tab asks:
  // with the tab the sale is gone. Another account's refused sale stays unseen, as on the open till.
  const entry = (o) => async (page) => { await page.evaluate((o) => {
    const l = { piece_id: "zz", serial: "ZZ.00.30001", price_uzs: 31500000, discount_pct: 0 }, k = Object.assign({ id: "zz-1", account: S.name, mode: S.mode, sale: Object.assign(newSale(), { lines: [l] }), lastPct: null, text: "Zz refused", at: new Date().toISOString() }, o);
    if (k.ref) Object.assign(k, { ref: newPostRef(), state: "unknown", why: "session", total: 31500000, draft_id: null, sent: 1 });
    sessionStorage.setItem("sales_refused_sale", JSON.stringify([k])); }, o);
    if (o.ref) await page.route(API, (r) => (/"post_check"/.test(r.request().postData() || "") ? r.abort("failed") : r.fallback())); };
  const both = async (page) => { await KEPT["a sale sent, its answer lost"](page); await page.evaluate(() => sessionStorage.setItem("sales_kept_sale", JSON.stringify({ mode: S.mode, sale: Object.assign(newSale(), { lines: [{ piece_id: "zz" }] }), lastPct: null }))); };
  for (const [what, make, says] of [["nothing", async () => {}, null], ["a sale set aside at the lock", KEPT["a sale set aside at the lock"], "kept"], ["a sale sent, its answer lost", KEPT["a sale sent, its answer lost"], "sent"],
    ["a sale sent, and one set aside", both, "sent"], ["a sale the server refused", KEPT["a sale the server refused"], "kept"], ["a sale refused when the session ended", entry({}), "kept"],
    ["a sale refused when the session ended, sent under a reference", entry({ ref: true }), "sent"], ["a sale waiting for another account", KEPT["a sale waiting for another account"], null],
    ["another account's sale, sent under a reference", entry({ account: "Zz Somebody", ref: true }), null], ["what cannot be read", async (page) => { await page.evaluate(() => ["sales_post_attempt", "sales_returned_sale", "sales_refused_sale", "sales_kept_sale"].forEach((k) => sessionStorage.setItem(k, "{broken"))); }, null]])
    await run("start fails, the tab holds: " + what, async () => {
      const N = `start fails, the tab holds ${what}: `, s = await setup(browser, IPAD, { hub: true, login: false, hash: "#/sale", mode: "live" }), { page } = s;
      page.setDefaultTimeout(8000);
      page.on("dialog", (d) => d.accept().catch(() => {}));
      const line = () => page.evaluate(() => { const n = document.querySelector("#start-err #start-sale"); return n && n.getClientRects().length ? n.textContent : null; });
      const asks = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
      await page.waitForSelector("#lines"); await make(page);
      const net = await wire(page); net.next = [FAULT, "hold"];
      await page.reload(); await failed(page);
      check(N + (says ? "the page says so, after the reason" : "nothing is said"), (await line()) === (says && HOLDS.en[says]) && (await seen(page)).words === SAYS.en.fault, await line());
      check(N + (says ? "closing the tab asks" : "closing the tab does not ask"), (await asks()) === !!says);
      await chooseLang(page, "ru"); await shot(page, "start-holds-" + (says || "none") + "-ru");
      check(N + "in Russian", (await line()) === (says && HOLDS.ru[says]), await line());
      await chooseLang(page, "en");
      await page.click("#start-again"); await page.waitForSelector("#main [aria-busy=true]");
      check(N + "the same while it asks again", (await asks()) === !!says);
      net.held.forEach((go) => go());
      await page.waitForFunction(() => !S.locked && !!S.ref); await page.waitForTimeout(150);
      check(N + "on the open till closing asks only for a sale whose status is unknown, as before", (await asks()) === (says === "sent"));
      check(N + "no script errors", s.errors.length === 0, s.errors.join(" | "));
      await s.ctx.close();
    });
  await run("start fails, the tab holds: Lock, closing", async () => {
    for (const how of ["Lock", "closing"]) {
      const s = await setup(browser, IPAD, { hub: true, login: false, hash: "#/sale", mode: "live" }), { page } = s;
      page.setDefaultTimeout(8000);
      const asked = []; let answer = "accept"; page.on("dialog", (d) => { asked.push(d.type()); d[answer]().catch(() => {}); });
      await page.waitForSelector("#lines"); await KEPT["a sale sent, its answer lost"](page);
      const net = await wire(page); net.next = [FAULT]; await page.reload(); await failed(page);
      const had = await tab(page); asked.length = 0; answer = "dismiss";
      if (how === "Lock") {
        await page.click(".kit-head [data-part=lock]"); await page.waitForURL((u) => u.href.startsWith(ROOT + "?next="));
        check("start fails, a sale sent, Lock: the browser does not ask, the tab keeps the sale", asked.length === 0 && (await tab(page)) === had, asked.join());
      } else {
        await openMenu(page); await closeMenu(page);                              // the browser asks only on a page that was used
        await page.close({ runBeforeUnload: true }); await page.waitForTimeout(400);
        check("start fails, a sale sent, closing the tab: the browser asks, and Stay leaves it all there", asked.join() === "beforeunload" && !page.isClosed() && !!(await page.$("#start-sale")) && (await tab(page)) === had, asked.join());
        answer = "accept";
      }
      await s.ctx.close();
    }
  });
  await run("start fails, the tab holds: the line fits", async () => {
    for (const w of [360, 768]) for (const lang of ["en", "ru"]) {
      const { ctx, page, errors } = await failing([FAULT], { lang, vp: { width: w, height: 800 }, setup: { touch: true }, before: (p) => addLine(p, "2000000000031").then(() => p.evaluate(() => keepSale())) });
      await failed(page); await shot(page, `start-holds-${w}-${lang}`);
      check(`start fails, the tab holds, ${w} ${lang}: no sideways scroll, 44 px, one frame, the line apart from the reason`, await noHScroll(page) && (await smallButtons(page)).length === 0 && (await seen(page)).boxes === 1
        && await page.evaluate(() => { const [a, b] = document.querySelectorAll("#start-err p"), r = a.getBoundingClientRect(), t = b.getBoundingClientRect(); return t.top >= r.bottom && getComputedStyle(a).color !== getComputedStyle(b).color; }) && errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });
};
