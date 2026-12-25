// The single sign-in: the home page (index.html), the shared script (ui/hub.js) and each tool's handover to it.
// Everything is served from the repository under a made-up address; hub-api and the tools' APIs are stand-ins.
// Run from the repository root:  node qa/hub.cjs   (ONLY="text" runs the groups whose name contains it)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const BASE = "https://tools.test/delardi-board/";
const HUB = "https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/hub-api";
const ONLY = process.env.ONLY || "";
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const { world, hub } = require("./lib/hub-mock.cjs");   // the stand-in for hub-api
const TYPES = { ".html": "text/html", ".webp": "image/webp", ".svg": "image/svg+xml", ".js": "text/javascript", ".css": "text/css" };

async function open(browser, w, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 800 }, locale: opts.locale || "en-GB", hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  if (opts.clock) await page.clock.install();            // the page's clock runs as usual and can be moved on (page.clock.fastForward)
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await ctx.route("**/*", async (r) => {
    const u = r.request().url();
    if (u.startsWith("data:")) return r.continue();
    if (u === HUB) {
      if (w.hubDown) return r.abort();
      // w.net[action]: what happens to that call instead of a plain answer, or a list of them, used up one call at a time. A
      // number: that status; "abort": no line; "hang": no answer ever; "lost": done on the server, the answer never comes;
      // "page": a 200 that is somebody else's web page; "null": a 200 that holds nothing; "hold": answered when the test calls the next of w.held
      const q = JSON.parse(r.request().postData() || "{}"), plan = w.net && w.net[q.action], how = Array.isArray(plan) ? plan.shift() : plan;
      const cors = { "Access-Control-Allow-Origin": "*" };
      if (how) { if (how === "lost" || how === "hold") { /* the server does its part, below */ } else w.calls.push(q); }
      if (how === "abort") return r.abort();
      if (how === "hang") return;
      if (typeof how === "number") return r.fulfill({ status: how, contentType: "application/json", headers: cors, body: JSON.stringify({ error: "Zz stand-in failure" }) });
      if (how === "page") return r.fulfill({ status: 200, contentType: "text/html", headers: cors, body: "<!DOCTYPE html><title>Zz Wi-Fi sign-in</title>" });
      if (how === "null") return r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: "null" });
      const [status, data] = hub(w, q);
      if (how === "lost") return r.abort();
      if (how === "hold") { await new Promise((go) => { (w.held = w.held || []).push(go); }); return r.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(data) }).catch(() => {}); }
      if (w.seenDelay && q.action === "seen") await new Promise((res) => setTimeout(res, w.seenDelay));
      return r.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
    }
    if (u.includes("/functions/v1/")) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, body: "ok" });
      let body = {}; try { body = JSON.parse(r.request().postData() || "{}"); } catch (e) { /* not JSON */ }
      w.toolCalls.push({ url: u, body });
      if (w.toolDelay) await new Promise((res) => setTimeout(res, w.toolDelay));
      if (w.toolStatus === "abort") return r.abort().catch(() => {});
      const err = w.toolStatus === 403 ? "This account does not have access to this tool." : w.toolStatus === 401 ? "That session is not valid. Enter your passcode again." : "Something went wrong on the server.";
      return r.fulfill({ status: w.toolStatus, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: err }) }).catch(() => {});
    }
    if (u.startsWith(BASE)) {
      let rel = decodeURIComponent(new URL(u).pathname.replace("/delardi-board/", ""));
      if (rel === "" || rel.endsWith("/")) rel += "index.html";
      if (rel.endsWith("blank.html")) return r.fulfill({ status: 200, contentType: "text/html", body: "<!DOCTYPE html><html><body><div id='app'></div></body></html>" });
      const f = path.join(ROOT, rel);
      if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
      return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f) });
    }
    return r.fulfill({ status: 404, body: "" });
  });
  if (opts.lang) await ctx.addInitScript((l) => { try { localStorage.setItem("delardi_lang", l); } catch (e) { /* ignore */ } }, opts.lang);
  if (opts.tab) await ctx.addInitScript((seed) => { try { if (!sessionStorage.getItem("__tabbed")) { sessionStorage.setItem("__tabbed", "1"); for (const k in seed) sessionStorage.setItem(k, seed[k]); } } catch (e) { /* ignore */ } }, opts.tab);
  if (opts.seed) await ctx.addInitScript((seed) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); for (const k in seed) localStorage.setItem(k, seed[k]); } } catch (e) { /* ignore */ } }, opts.seed);
  const [u0, frag] = (url || "").split("#");
  await page.goto(BASE + u0 + (u0.includes("?") ? "&" : "?") + "season=off" + (frag !== undefined ? "#" + frag : ""));
  return { ctx, page, errors };
}
// A session as the home page stores it, already known to the stand-in server.
function seed(w, code, extra) {
  const [, d] = hub(w, { action: "unlock", passcode: code });
  w.calls.length = 0;
  return Object.assign({ delardi_session: JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: d.tools }) }, extra || {});
}
const signIn = async (page, code) => { await page.fill("#pass", code); await page.click("#signin-btn"); };
const vis = (page, sel) => page.isVisible(sel);
// the home page's bar is the kit's (ui/shell.js kitHeader): the person's label and Lock are its parts
const WHO = '.kit-head [data-part="person"]', LOCK = '.kit-head [data-part="lock"]';
const stored = (page) => page.evaluate(() => localStorage.getItem("delardi_session"));
// a tool still to come (home/src/app.js PLANNED) has no data-tool; it is shown as planned:<id>
const shown = (page) => page.$$eval(".tool", (as) => as.filter((a) => !a.hidden).map((a) => (a.getAttribute("data-tool") || "planned:" + a.getAttribute("data-planned")) + (a.classList.contains("off") ? ":off" : "")).join(" "));
const atHome = (page) => page.waitForFunction((b) => location.href.split("?")[0] === b && !!document.getElementById("signin"), BASE);
const TOOLS = ["sales", "stock", "crm", "catalogue", "tasks", "perf", "access"];
// the label a tool is known by (its rights column, storage keys, ?next=) and the folder it lives in; they differ for the renamed tools
const DIR = { sales: "registry", stock: "inventory", perf: "performance" };
const dir = (id) => DIR[id] || id;

(async () => {
  const browser = await chromium.launch();
  const run = async (name, fn) => {
    if (ONLY && !name.includes(ONLY)) return;
    try { await fn(); } catch (e) { check(name + " (ran to the end)", false, String(e.message).split("\n")[0]); }
  };

  await run("home signed out", async () => {
    const w = world();
    const { ctx, page, errors } = await open(browser, w);
    await page.waitForSelector("#signin:not([hidden])");
    check("signed out: only the sign-in card", await vis(page, "#pass") && !(await vis(page, "#tools")) && !(await vis(page, WHO)) && !(await vis(page, LOCK)) && !(await vis(page, ".tool")));
    check("signed out: the server is asked nothing", w.calls.length === 0, w.calls);
    check("signed out: it says to sign in", /Sign in to open your tools/.test(await page.textContent("#lede")));
    await page.click("#signin-btn");
    check("empty passcode: asked for, nothing sent", (await page.textContent("#signin-err")) === "Enter your passcode." && w.calls.length === 0);
    await signIn(page, "nope");
    await page.waitForFunction(() => /not right/.test(document.getElementById("signin-err").textContent));
    check("wrong passcode: said, field emptied, nothing kept", (await page.inputValue("#pass")) === "" && (await stored(page)) === null && !(await vis(page, "#tools")));
    await signIn(page, "flood");
    await page.waitForFunction(() => /Too many/.test(document.getElementById("signin-err").textContent));
    check("too many wrong passcodes: the server's 15-minute message, said", (await page.textContent("#signin-err")) === "Too many wrong passcodes. Try again in 15 minutes.", await page.textContent("#signin-err"));
    await signIn(page, "pause");
    await page.waitForFunction(() => /paused/.test(document.getElementById("signin-err").textContent));
    check("sign-in paused: the server's other 15-minute message, said", (await page.textContent("#signin-err")) === "Sign-in is paused for 15 minutes. Try again later.", await page.textContent("#signin-err"));
    w.hubDown = true;
    await signIn(page, "rep");
    await page.waitForFunction(() => /No connection/.test(document.getElementById("signin-err").textContent));
    check("no connection: said, still signed out", (await stored(page)) === null);
    w.hubDown = false;
    await signIn(page, "rep");
    await page.waitForSelector("#tools:not([hidden])");
    check("signed in: the cards, greyed where there is no access, Access too", (await shown(page)) === "registry inventory:off crm catalogue tasks performance:off access:off planned:labels:off planned:website:off", await shown(page));
    check("signed in: name and Lock in the header, the sign-in card gone", (await page.textContent(WHO)) === "Zz Rita Rep" && await vis(page, LOCK) && !(await vis(page, "#signin")));
    check("signed in: each card says whether it opens", (await page.textContent('.tool[data-tool="registry"] .status-text')) === "You have access" && (await page.textContent('.tool[data-tool="inventory"] .status-text')) === "No access"
      && (await page.getAttribute('.tool[data-tool="inventory"]', "aria-disabled")) === "true" && (await page.getAttribute('.tool[data-tool="registry"]', "aria-disabled")) === null);
    const st = JSON.parse(await stored(page));
    check("signed in: the session is kept for every tab, and the passcode nowhere", /^tok/.test(st.token) && st.name === "Zz Rita Rep" && st.tools.registry === true && !("sales" in st.tools)
      && !(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.documentElement.outerHTML)).includes('"rep"') && (await page.inputValue("#pass")) === "");
    await page.click('.tool[data-tool="inventory"]', { force: true });
    check("greyed card: says why and goes nowhere", (await page.textContent("#say p")) === "You do not have access to this tool. Ask the administrator." && page.url().startsWith(BASE + "?") || page.url() === BASE, page.url());
    check("greyed card: still on the home page", new URL(page.url()).pathname === "/delardi-board/");
    await page.click(LOCK);
    await page.waitForSelector("#signin:not([hidden])");
    check("Lock: back to the sign-in card, the session ended here and on the server", (await stored(page)) === null && !(await vis(page, "#tools")) && w.calls.some((c) => c.action === "lock" && c.token === st.token) && !w.sessions[st.token]);
    await signIn(page, "boss");
    await page.waitForSelector("#tools:not([hidden])");
    check("access manager: seven cards, none greyed, then the two tools still to come", (await shown(page)) === "registry inventory crm catalogue tasks performance access planned:labels:off planned:website:off", await shown(page));
    await Promise.all([page.waitForURL(BASE + "registry/"), page.click('.tool[data-tool="registry"]')]);
    check("an open card goes to its tool", true);
    check("no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("home signed in", async () => {
    const w = world();
    let { ctx, page } = await open(browser, w, "", { seed: seed(w, "rep") });
    await page.waitForSelector("#tools:not([hidden])");
    await page.waitForFunction(() => true);
    check("coming back signed in: the cards at once, and the server is asked who and what", (await shown(page)).startsWith("registry inventory:off") && !(await vis(page, "#signin")));
    await page.waitForTimeout(150);
    check("coming back: one question to the server", w.calls.filter((c) => c.action === "me").length === 1, w.calls);
    w.tools["Zz Rita Rep"].crm = false;
    await page.reload(); await page.waitForSelector("#tools:not([hidden])");
    await page.waitForFunction(() => document.querySelector('.tool[data-tool="crm"]').classList.contains("off"));
    check("a right taken away greys its card on the next visit", JSON.parse(await stored(page)).tools.crm === false);
    delete w.tools["Zz Rita Rep"];
    await page.reload(); await page.waitForSelector("#signin:not([hidden])");
    check("switched off meanwhile: signed out and told", (await stored(page)) === null && /session has ended/.test(await page.textContent("#notice")));
    await ctx.close();
    // the server cannot be reached
    const w2 = world(); const s2 = seed(w2, "rep"); w2.hubDown = true;
    ({ ctx, page } = await open(browser, w2, "?next=sales", { seed: s2 }));
    await page.waitForFunction(() => /No connection/.test(document.getElementById("notice").textContent));
    check("no connection: the cards stay, it says so, and nobody is sent on", await vis(page, "#tools") && new URL(page.url()).pathname === "/delardi-board/" && (await stored(page)) !== null);
    await ctx.close();
    // denied
    const w3 = world();
    ({ ctx, page } = await open(browser, w3, "?denied=stock", { seed: seed(w3, "rep") }));
    await page.waitForSelector("#tools:not([hidden])");
    check("sent back from a tool without access: told, still signed in, address tidied", (await page.textContent("#notice")) === "You do not have access to this tool. Ask the administrator." && (await stored(page)) !== null && !page.url().includes("denied"), page.url());
    await ctx.close();
  });

  // ---- wave 6, slice 6.6a: when the line or the server fails ----
  const said = (page) => page.evaluate(() => { const n = document.getElementById("notice"); return n.hidden || !n.getClientRects().length ? "" : n.textContent; });
  const saysSoon = (page, text) => page.waitForFunction((x) => { const n = document.getElementById("notice"); return !n.hidden && n.textContent === x; }, text, { timeout: 4000 }).then(() => true, () => false);
  const asks = (w) => w.calls.filter((c) => c.action === "me").length;
  const EN_ENDED = "Your session has ended. Sign in again.", EN_SERVER = "The server did not answer.", EN_LINE = "No connection. Check the Wi-Fi and try again.";

  await run("home server fault", async () => {
    // only 401 says that the session is over. Any other answer leaves the person signed in, with the tiles and a way to ask again
    for (const how of [500, 503, 429, 403, 400, "page"]) {
      const w = world(), sd = seed(w, "rep"); w.net = { me: [how] };
      const { ctx, page, errors } = await open(browser, w, "", { seed: sd });
      const told = await saysSoon(page, EN_SERVER), keeps = (await stored(page)) === sd.delardi_session;
      check("server fault (" + how + "): the person stays signed in, the tiles stay, and it says that the server did not answer", told && keeps && (await vis(page, "#tools")) && !(await vis(page, "#signin")), { says: await said(page), keeps });
      check("server fault (" + how + "): it offers Try again", (await page.$eval("#again", (n) => n.textContent).catch(() => "")) === "Try again" && (await vis(page, "#again")));
      w.tools["Zz Rita Rep"].crm = false;
      await page.click("#again", { timeout: 2000 }).catch(() => {});
      await page.waitForFunction(() => document.getElementById("notice").hidden, null, { timeout: 3000 }).catch(() => {});
      check("server fault (" + how + "): Try again asks once more, and the rights are the server's again", (await said(page)) === "" && !(await vis(page, "#again")) && asks(w) === 2 && (await vis(page, "#tools"))
        && (await page.$eval('.tool[data-tool="crm"]', (n) => n.classList.contains("off"))), { says: await said(page), asked: asks(w) });
      check("server fault (" + how + "): no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // a second failure says so again; a double press asks once
    {
      const w = world(), sd = seed(w, "rep"); w.net = { me: [500, "hold"] };
      const { ctx, page } = await open(browser, w, "", { seed: sd, lang: "ru" });
      check("server fault: the keyboard is not moved", await saysSoon(page, "Сервер не ответил.") && await page.evaluate(() => document.activeElement === document.body));
      check("RU server fault: «Сервер не ответил.», «Повторить»", (await saysSoon(page, "Сервер не ответил.")) && (await page.textContent("#again").catch(() => "")) === "Повторить", await said(page));
      await page.evaluate(() => { const b = document.getElementById("again"); if (b) { b.click(); b.click(); } });
      await page.waitForTimeout(200);
      check("server fault: two presses on Try again ask once", asks(w) === 2, asks(w));
      await page.focus("#again").catch(() => {});
      (w.held || []).forEach((go) => go());
      await page.waitForFunction(() => document.getElementById("notice").hidden, null, { timeout: 2000 }).catch(() => {});
      check("server fault: when the button goes, the keyboard is on the first tile", await page.evaluate(() => document.activeElement === document.querySelector("#tools .tool")));
      await ctx.close();
    }
    // the place in the tool that asked is not forgotten
    {
      const w = world(), sd = seed(w, "rep"); w.net = { me: [500] }; w.toolDelay = 1500;
      const { ctx, page } = await open(browser, w, "?next=crm#at=%23%2Fclient%2Fzz1", { seed: sd });
      await saysSoon(page, EN_SERVER);
      await Promise.all([page.waitForURL(BASE + "crm/#/client/zz1", { timeout: 4000 }).catch(() => {}), page.click("#again", { timeout: 2000 }).catch(() => {})]);
      check("server fault: after Try again the person is back in the tool that asked, at the place", page.url() === BASE + "crm/#/client/zz1", page.url());
      await ctx.close();
    }
    // no line: as before, and with Try again; 401 ends it, as before
    {
      const w = world(), sd = seed(w, "rep"); w.net = { me: ["abort"] };
      let { ctx, page } = await open(browser, w, "", { seed: sd });
      check("no line: the tiles stay, it says so and offers Try again", (await saysSoon(page, EN_LINE)) && (await vis(page, "#tools")) && (await vis(page, "#again")) && (await stored(page)) !== null, await said(page));
      await ctx.close();
      const w2 = world(), s2 = seed(w2, "rep"); w2.net = { me: [401] };
      ({ ctx, page } = await open(browser, w2, "", { seed: s2 }));
      check("a 401 ends the session everywhere", (await saysSoon(page, EN_ENDED)) && (await stored(page)) === null && (await vis(page, "#signin")) && !(await vis(page, "#again")), await said(page));
      await ctx.close();
    }
  });

  const SLOW = "The server did not answer. Try again.", err = (page) => page.evaluate(() => { const n = document.getElementById("signin-err"); return n.hidden ? "" : n.textContent; });
  const free = (page) => page.evaluate(() => { const b = document.getElementById("signin-btn"); return !b.disabled && b.textContent === "Sign in"; });
  const locked = (w) => w.calls.filter((c) => c.action === "lock").map((c) => c.token);
  const wait = (page) => page.waitForTimeout(150);
  await run("home no answer", async () => {
    // sign-in: 20 seconds, then a plain sentence and the button again
    {
      const w = world(); w.net = { unlock: ["hang"] };
      const { ctx, page, errors } = await open(browser, w, "", { clock: true });
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "rep"); await wait(page);
      await page.clock.fastForward(18000); await wait(page);
      check("no answer to the passcode: after 18 seconds it is still asking", !(await free(page)) && (await err(page)) === "");
      await page.clock.fastForward(3000); await wait(page);
      check("no answer to the passcode: after 20 seconds it says so and the button can be pressed again", (await err(page)) === SLOW && (await free(page)), await err(page));
      check("no answer to the passcode: the keyboard is in the field", await page.evaluate(() => document.activeElement.id === "pass"));
      await signIn(page, "rep"); await page.waitForSelector("#tools:not([hidden])", { timeout: 2000 }).catch(() => {});
      check("no answer to the passcode: the next try signs in, and the sentence is gone", (await vis(page, "#tools")) && (await err(page)) === "" && locked(w).length === 0, locked(w));
      check("no answer to the passcode: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });
  await run("home late yes", async () => {
    // a yes that comes later is dropped, and the session it opened is ended on the server; the browser's marker is kept as from any yes
    {
      const w = world(); w.net = { unlock: ["hold"] }; w.deviceBack = "ab".repeat(32);
      const { ctx, page } = await open(browser, w, "?next=crm", { clock: true, lang: "ru" });
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "rep"); await wait(page);
      await page.clock.fastForward(21000); await wait(page);
      check("RU no answer to the passcode: «Сервер не ответил. Попробуйте ещё раз.»", (await err(page)) === "Сервер не ответил. Попробуйте ещё раз.", await err(page));
      const open1 = Object.keys(w.sessions), went = [];
      page.on("framenavigated", (f) => { if (f === page.mainFrame()) went.push(f.url()); });
      (w.held || []).forEach((go) => go()); await page.waitForTimeout(300);
      check("a late yes: the person stays at the sign-in, nothing is stored and nothing is followed", (await vis(page, "#signin")) && !(await vis(page, "#tools")) && (await stored(page)) === null && went.length === 0 && page.url() === BASE, went);
      check("a late yes: the session it opened is ended on the server", open1.length === 1 && locked(w).join() === open1.join() && Object.keys(w.sessions).length === 0, { open1, locked: locked(w) });
      check("a late yes: the browser's marker is kept, as from any yes", (await page.evaluate(() => localStorage.getItem("delardi_device"))) === "ab".repeat(32));
      await ctx.close();
    }
    // it comes when the second try has signed the person in: that session stays as it is
    {
      const w = world(); w.net = { unlock: ["hold"] };
      const { ctx, page } = await open(browser, w, "", { clock: true });
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "boss"); await wait(page);
      await page.clock.fastForward(21000); await wait(page);
      const [first] = Object.keys(w.sessions);
      await signIn(page, "rep"); await page.waitForSelector("#tools:not([hidden])", { timeout: 2000 }).catch(() => {});
      const before = await stored(page);
      (w.held || []).forEach((go) => go()); await page.waitForTimeout(300);
      check("a late yes after another sign-in: that session stays, the late one is ended", before !== null && (await stored(page)) === before && JSON.parse(before).name === "Zz Rita Rep" && locked(w).join() === first && Object.keys(w.sessions).length === 1, { locked: locked(w), first });
      await ctx.close();
    }
  });
  await run("home late no", async () => {
    // a late no is dropped too: it does not speak over the second try
    {
      const w = world(); w.net = { unlock: ["hold"] };
      const { ctx, page } = await open(browser, w, "", { clock: true });
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "nope"); await wait(page);
      await page.clock.fastForward(21000); await wait(page);
      (w.held || []).forEach((go) => go()); await page.waitForTimeout(300);
      check("a late no: the sentence stays the one about the server", (await err(page)) === SLOW, await err(page));
      await ctx.close();
    }
  });
  await run("home no answer while opening", async () => {
    // opening signed in: the question who this is has the same limit
    {
      const w = world(), sd = seed(w, "rep"); w.net = { me: ["hang"] };
      const { ctx, page } = await open(browser, w, "", { seed: sd, clock: true });
      await page.waitForSelector("#tools:not([hidden])"); await wait(page);
      await page.clock.fastForward(21000); await wait(page);
      check("no answer while the page opens: after 20 seconds it says so and offers Try again, the tiles stay", (await said(page)) === EN_SERVER && (await vis(page, "#again")) && (await vis(page, "#tools")) && (await stored(page)) === sd.delardi_session, await said(page));
      await ctx.close();
    }
  });

  await run("home passcode kept", async () => {
    // the passcode stays in the field when it was not the passcode that failed: one press tries again
    for (const [how, text] of [["abort", EN_LINE], ["lost", EN_LINE], [500, "Something went wrong. Try again."], [403, "Something went wrong. Try again."]]) {
      const w = world(); w.net = { unlock: [how] };
      const { ctx, page } = await open(browser, w, "");
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "rep");
      await page.waitForFunction(() => !document.getElementById("signin-err").hidden);
      const kept = await page.inputValue("#pass");
      check("passcode kept (" + how + "): it is still in the field, the keyboard too, and it says why", kept === "rep" && (await err(page)) === text && await page.evaluate(() => document.activeElement.id === "pass"), { kept, says: await err(page) });
      if (!kept) await page.fill("#pass", "rep");
      await page.click("#signin-btn"); await page.waitForSelector("#tools:not([hidden])");
      check("passcode kept (" + how + "): one more press signs in, and the field is empty", (await page.inputValue("#pass")) === "" && !(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes('"rep"'));
      await ctx.close();
    }
    {
      const w = world(); w.net = { unlock: ["hang"] };
      const { ctx, page } = await open(browser, w, "", { clock: true });
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "rep"); await wait(page); await page.clock.fastForward(21000); await wait(page);
      check("passcode kept (no answer): it is still in the field", (await page.inputValue("#pass")) === "rep");
      await ctx.close();
    }
    for (const code of ["nope", "flood", "pause"]) {
      const w = world(), { ctx, page } = await open(browser, w, "");
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, code); await page.waitForFunction(() => !document.getElementById("signin-err").hidden);
      check("passcode refused (" + code + "): the field is empty, as before", (await page.inputValue("#pass")) === "" && await page.evaluate(() => document.activeElement.id === "pass"));
      await ctx.close();
    }
  });

  const field = (page) => page.inputValue("#pass");
  await run("home field not red", async () => {
    // red is for a passcode that is wrong or refused, not for a line or a server that failed
    const look = (page) => page.evaluate(() => { const n = document.getElementById("pass"); n.blur(); const c = getComputedStyle(n); return { invalid: n.getAttribute("aria-invalid"), edge: c.borderTopColor, wide: c.borderTopWidth }; });
    for (const lang of ["en", "ru"]) {
      const w = world(), { ctx, page } = await open(browser, w, "", { lang, clock: true });
      await page.waitForSelector("#signin:not([hidden])");
      const calm = await look(page);
      for (const how of ["abort", 500, 403, "page", "hang"]) {
        w.net = { unlock: [how] }; await signIn(page, "rep"); await wait(page);
        if (how === "hang") { await page.clock.fastForward(21000); await wait(page); }
        const a = await look(page);
        check(lang + ", the sign-in failed (" + how + "): it is said, and the field looks as before", (await err(page)) !== "" && a.invalid === null && a.edge === calm.edge && a.wide === calm.wide, a);
      }
      w.net = {};
      for (const code of ["nope", "flood", "pause", ""]) {
        await signIn(page, code); await wait(page);
        const a = await look(page);
        check(lang + ", the passcode is refused or missing (" + (code || "empty") + "): the field is red and says so", a.invalid === "true" && a.edge === "rgb(140, 47, 47)", a);
      }
      await ctx.close();
    }
  });
  await run("home no usable body", async () => {
    // a 200 that is not the service's own answer (a Wi-Fi sign-in page, null, half an answer) is no answer
    const gives = (page, body) => page.context().route(HUB, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body }));
    const soon = new Date(Date.now() + 8 * 3600e3).toISOString(), tools = { crm: true }, token = "zz-token-" + "x".repeat(40);
    const J = JSON.stringify;
    for (const [what, body] of [["a page", "<!DOCTYPE html><title>Zz Wi-Fi sign-in</title>"], ["nothing", ""], ["null", "null"], ["a text", '"ok"'], ["a list", "[]"], ["{}", "{}"],
      ["no token", J({ name: "Zz Rita Rep", expires_at: soon, tools })], ["no tools", J({ token, name: "Zz Rita Rep", expires_at: soon })], ["no end", J({ token, name: "Zz Rita Rep", tools })]]) {
      const w = world(), { ctx, page, errors } = await open(browser, w, "");
      await page.waitForSelector("#signin:not([hidden])"); await gives(page, body);
      await signIn(page, "rep"); await wait(page);
      check("sign-in answered with 200 and " + what + ": the server did not answer, and one press tries again", (await err(page)) === SLOW && (await free(page)) && (await field(page)) === "rep" && (await stored(page)) === null && !(await vis(page, "#tools")), { says: await err(page), button: await page.textContent("#signin-btn") });
      check("sign-in answered with 200 and " + what + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    for (const [what, body] of [["null", "null"], ["a list", "[]"], ["no tools", J({ name: "Zz Rita Rep", expires_at: soon })], ["no end", J({ name: "Zz Rita Rep", tools })]]) {
      const w = world(), sd = seed(w, "rep"), { ctx, page, errors } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])"); await wait(page); await gives(page, body);
      const kept = await stored(page);
      await page.reload(); await saysSoon(page, EN_SERVER);
      check("who is this, answered with 200 and " + what + ": the tiles and the session stay, it says that the server did not answer", (await said(page)) === EN_SERVER && (await vis(page, "#again")) && (await vis(page, "#tools")) && (await stored(page)) === kept, await said(page));
      check("who is this, answered with 200 and " + what + ": no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // Lock: only the service's own yes says that it was heard
    for (const body of ["<!DOCTYPE html><title>Zz Wi-Fi sign-in</title>", "null", "{}"]) {
      const w = world(), sd = seed(w, "rep"), { ctx, page, errors } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])"); await wait(page); await gives(page, body);
      await page.click(LOCK);
      check("Lock answered with 200 and " + body.slice(0, 9) + ": signed out here, and it says that the server did not hear it", (await saysSoon(page, "You are signed out here. The server did not hear it and ends the session within 30 minutes.")) && (await vis(page, "#signin")) && (await stored(page)) === null && errors.length === 0, [await said(page), errors]);
      await ctx.close();
    }
    // a late 200 without a body, after the 20 seconds: nothing breaks
    const w = world(); w.net = { unlock: ["hang"] };
    const { ctx, page, errors } = await open(browser, w, "", { clock: true });
    await page.waitForSelector("#signin:not([hidden])");
    let go; const held = new Promise((yes) => { go = yes; });
    await ctx.route(HUB, async (r) => { await held; return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "null" }); });
    await signIn(page, "rep"); await wait(page); await page.clock.fastForward(21000); await wait(page);
    go(); await wait(page);
    check("a late 200 without a body: dropped, no script errors", (await err(page)) === SLOW && errors.length === 0, [await err(page), errors]);
    await ctx.close();
  });
  await run("home passcode left", async () => {
    // a passcode that waits after a failed answer is for the person who typed it, not for the next one at a shared iPad: 60
    // seconds after the last key or the failed answer the field is empty, and nothing is said about it
    const iPad = { clock: true, touch: true, viewport: { width: 1024, height: 768 } };
    const unlocks = (w) => w.calls.filter((c) => c.action === "unlock").length;
    const failed = async (how, code, more) => {
      const w = world(); w.net = { unlock: [how] };
      const o = await open(browser, w, "", Object.assign({}, iPad, more));
      await o.page.waitForSelector("#signin:not([hidden])");
      await signIn(o.page, code); await wait(o.page);
      return Object.assign(o, { w });
    };
    for (const how of ["abort", 500]) {
      const { ctx, page, w, errors } = await failed(how, "boss"), says = await err(page);
      await page.clock.fastForward(57000); await wait(page);
      check("passcode left (" + how + "): under a minute it waits for one more press", (await field(page)) === "boss");
      await page.clock.fastForward(5000); await wait(page);
      check("passcode left (" + how + "): after a minute the field is empty, and nothing is said about it", (await field(page)) === "" && (await err(page)) === says && says !== "" && (await said(page)) === "", [await field(page), await err(page)]);
      await page.tap("#signin-btn"); await wait(page);
      check("passcode left (" + how + "): the next person's press signs nobody in", !(await vis(page, "#tools")) && (await stored(page)) === null && unlocks(w) === 1 && (await err(page)) === "Enter your passcode.", { asked: unlocks(w), says: await err(page) });
      check("passcode left (" + how + "): no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // every key starts the minute again; so does the failed answer, however long it took
    {
      const { ctx, page } = await failed(500, "bos");
      await page.clock.fastForward(50000); await page.focus("#pass"); await page.keyboard.press("End"); await page.keyboard.type("s");
      await page.clock.fastForward(50000); await wait(page);
      check("passcode left: a key starts the minute again", (await field(page)) === "boss", await field(page));
      await page.clock.fastForward(11000); await wait(page);
      check("passcode left: a minute after the last key it is gone", (await field(page)) === "", await field(page));
      await ctx.close();
      const w = world(); w.net = { unlock: ["hang"] };
      const o = await open(browser, w, "", iPad); await o.page.waitForSelector("#signin:not([hidden])");
      await o.page.fill("#pass", "boss"); await o.page.clock.fastForward(50000); await o.page.click("#signin-btn"); await wait(o.page);
      await o.page.clock.fastForward(21000); await wait(o.page);
      check("passcode left: typed long ago, sent now, no answer: it still waits for one more press", (await err(o.page)) === SLOW && (await field(o.page)) === "boss", [await err(o.page), await field(o.page)]);
      await o.page.clock.fastForward(61000); await wait(o.page);
      check("passcode left: a minute after the failed answer it is gone", (await field(o.page)) === "", await field(o.page));
      await o.ctx.close();
    }
    // typed and never sent
    {
      const w = world(), { ctx, page } = await open(browser, w, "", iPad); await page.waitForSelector("#signin:not([hidden])");
      await page.fill("#pass", "boss"); await page.clock.fastForward(61000); await wait(page);
      check("passcode typed and never sent: gone after a minute too", (await field(page)) === "" && (await err(page)) === "", await field(page));
      await ctx.close();
    }
    // the page is hidden (another program, the screen off) or left
    for (const [what, go] of [["hidden", () => { for (const [k, v] of [["hidden", true], ["visibilityState", "hidden"]]) Object.defineProperty(document, k, { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); }],
      ["left", () => { window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })); }]]) {
      const { ctx, page } = await failed("abort", "boss");
      await page.evaluate(go);
      check("passcode left, the page is " + what + ": the field is empty at once", (await field(page)) === "" && (await err(page)) === EN_LINE, await field(page));
      await ctx.close();
    }
    // the device slept: its clock is on, no timer has run
    {
      const { ctx, page, w } = await failed(500, "boss");
      await page.evaluate(() => { const now = Date.now; Date.now = () => now.call(Date) + 45 * 60000; });
      await page.tap("#signin-btn"); await wait(page);
      check("passcode left, the device slept: a press sends nothing", unlocks(w) === 1 && !(await vis(page, "#tools")) && (await field(page)) === "" && (await err(page)) === "Enter your passcode.", { asked: unlocks(w), says: await err(page) });
      await ctx.close();
    }
    // another tab signed in: this one keeps no passcode behind its tiles
    {
      const { ctx, page } = await failed(500, "boss");
      const two = await ctx.newPage(); await two.goto(BASE + "?season=off"); await two.waitForSelector("#signin:not([hidden])");
      await signIn(two, "rep"); await page.waitForSelector("#tools:not([hidden])");
      check("passcode left, signed in from another tab: the field behind the tiles is empty", (await field(page)) === "", await field(page));
      await ctx.close();
    }
  });
  await run("home passcode replaced", async () => {
    // coming back to a passcode that waits selects it, so that the next person's typing replaces it
    const pc = {};
    for (const [how, come] of [["still in the field", async () => {}], ["by the keyboard", async (page) => { await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab"); }],
      ["by a click", async (page) => { await page.click("#lede"); await page.click("#pass"); }], ["by a tap", async (page) => { await page.tap("#lede"); await page.tap("#pass"); }]]) {
      const w = world(); w.net = { unlock: ["abort"] };
      const { ctx, page } = await open(browser, w, "", how === "by a tap" ? { touch: true, viewport: { width: 768, height: 1024 } } : pc);
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "boss"); await wait(page);
      await come(page); await page.keyboard.type("rep");
      check("a passcode that waits, the focus " + how + ": typing replaces it", (await field(page)) === "rep", await field(page));
      await ctx.close();
    }
    // a half-typed one that was never sent is the same person's: a change of language in between, and they type on
    const w = world(), { ctx, page } = await open(browser, w, "");
    await page.waitForSelector("#signin:not([hidden])");
    await page.click("#pass"); await page.keyboard.type("re");
    await page.click('.kit-head button[lang="ru"]'); await page.click("#pass"); await page.keyboard.press("End"); await page.keyboard.type("p");
    check("a half-typed passcode survives a change of language and is typed on", (await field(page)) === "rep", await field(page));
    await ctx.close();
  });

  const online = (page) => page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await run("home line back", async () => {
    for (const [how, text] of [["abort", EN_LINE], [500, EN_SERVER]]) {
      const w = world(), sd = seed(w, "boss"); w.net = { me: [how] }; w.unread = 3;
      const { ctx, page } = await open(browser, w, "", { seed: sd });
      await saysSoon(page, text);
      await online(page); await page.waitForTimeout(300);
      check("the line is back (" + how + "): it asks again by itself, the sentence goes and the unread count comes", (await said(page)) === "" && asks(w) === 2 && (await page.textContent("#unread")) === "3", { says: await said(page), asked: asks(w) });
      await online(page); await online(page); await page.waitForTimeout(200);
      check("the line is back (" + how + "): nothing is asked when nothing is wrong", asks(w) === 2, asks(w));
      await ctx.close();
    }
    // signed out: "No connection." is not true any more
    const w = world(); w.net = { unlock: ["abort"] };
    const { ctx, page } = await open(browser, w, "");
    await page.waitForSelector("#signin:not([hidden])");
    await signIn(page, "rep"); await page.waitForFunction(() => !document.getElementById("signin-err").hidden);
    await online(page); await page.waitForTimeout(150);
    check("the line is back, signed out: the sentence goes, the passcode stays, nothing is sent", (await err(page)) === "" && (await page.inputValue("#pass")) === "rep" && w.calls.length === 1, [await err(page), w.calls.length]);
    await signIn(page, "nope"); await page.waitForFunction(() => !document.getElementById("signin-err").hidden);
    await online(page); await page.waitForTimeout(150);
    check("the line is back: a refused passcode is still said", (await err(page)) === "That passcode is not right.");
    await ctx.close();
  });

  const comeBack = (page) => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  await run("home coming back", async () => {
    // rights and unread notices are asked again when one comes back to the page, at most once a minute
    {
      const w = world(), sd = seed(w, "boss"); w.unread = 2;
      const { ctx, page, errors } = await open(browser, w, "", { seed: sd, clock: true });
      await page.waitForFunction(() => { const n = document.getElementById("unread"); return n && !n.hidden; });
      const now = () => page.evaluate(() => ({ badge: document.getElementById("unread").hidden ? "" : document.getElementById("unread").textContent, tasks: !document.querySelector('.tool[data-tool="tasks"]').classList.contains("off") }));
      w.unread = 0; w.tools["Zz Tessa Boss"].tasks = false;
      await comeBack(page); await page.waitForTimeout(250);
      check("coming back within a minute: nothing is asked", asks(w) === 1, asks(w));
      await page.clock.fastForward(61000);
      await page.focus('.tool[data-tool="crm"]');
      await comeBack(page); await page.waitForTimeout(300);
      const a = await now();
      check("coming back after a minute: the unread badge is gone and the tile without the right is greyed", a.badge === "" && !a.tasks, a);
      check("coming back: asked once, though the browser says it twice", asks(w) === 2, asks(w));
      check("coming back: the keyboard stays where it was, nothing is said", (await page.evaluate(() => document.activeElement.getAttribute("data-tool"))) === "crm" && (await said(page)) === "");
      w.unread = 5; w.tools["Zz Tessa Boss"].tasks = true;
      await page.clock.fastForward(61000); await comeBack(page); await page.waitForTimeout(300);
      const b = await now();
      check("coming back later: a new count and a right given back are shown", b.badge === "5" && b.tasks && asks(w) === 3, b);
      // it fails: nobody pressed anything, so nothing is said and nothing moves; the line's return asks again
      w.net = { me: ["abort", 500] }; w.unread = 7;
      for (const how of ["no line", "a server fault"]) {
        await page.clock.fastForward(61000); await comeBack(page); await page.waitForTimeout(300);
        check("coming back with " + how + ": the page stays as it is", (await said(page)) === "" && (await now()).badge === "5" && (await stored(page)) !== null, await said(page));
      }
      await online(page); await page.waitForTimeout(300);
      check("coming back without a line: asked again when the line is back", (await now()).badge === "7", await now());
      // the session ended meanwhile
      w.sessions = {};
      await page.clock.fastForward(61000); await comeBack(page);
      check("coming back to a session that is over: the sign-in, and why", (await saysSoon(page, EN_ENDED)) && (await stored(page)) === null);
      const n = asks(w);
      await page.clock.fastForward(61000); await comeBack(page); await page.waitForTimeout(200);
      check("coming back signed out: nothing is asked", asks(w) === n);
      check("coming back: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // signed in from another tab: this one has no count of its own, and asks when one comes back to it
    {
      const w = world(); w.unread = 4;
      const { ctx, page } = await open(browser, w, "", { clock: true });
      await page.waitForSelector("#signin:not([hidden])");
      const two = await ctx.newPage(); await two.goto(BASE + "?season=off"); await two.waitForSelector("#signin:not([hidden])");
      await signIn(two, "boss"); await two.waitForSelector("#tools:not([hidden])");
      await page.waitForSelector("#tools:not([hidden])");
      await comeBack(page); await page.waitForTimeout(300);
      check("signed in from another tab: coming back brings the unread count", (await page.textContent("#unread")) === "4" && !(await page.$eval("#unread", (n) => n.hidden)));
      await ctx.close();
    }
  });

  await run("home answer for another", async () => {
    // the answer to "who is this" speaks of the session it was asked for. When the browser holds another one by then (another
    // tab signed in or locked, and this tab has not heard of it yet), it neither writes nor clears it
    for (const [answer, setup] of [["yes", () => {}], ["401", (w) => { w.net.me = [401]; }]]) for (const now of ["another person's session", "no session"]) {
      const w = world(), sd = seed(w, "rep"); w.net = {};
      const { ctx, page, errors } = await open(browser, w, "", { seed: sd, clock: true });
      await page.waitForSelector("#tools:not([hidden])"); await wait(page);
      let go; const held = new Promise((yes) => { go = yes; }), n = asks(w);
      await ctx.route(HUB, async (r) => { if (JSON.parse(r.request().postData() || "{}").action === "me") await held; return r.fallback(); });
      await page.clock.fastForward(61000); await comeBack(page); await wait(page);
      setup(w);
      const [, d] = hub(w, { action: "unlock", passcode: "boss" }), other = JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: d.tools });
      await page.evaluate((v) => { if (v) localStorage.setItem("delardi_session", v); else localStorage.removeItem("delardi_session"); }, now === "no session" ? null : other);
      go(); await page.waitForTimeout(300);
      const has = await stored(page);
      check("a late " + answer + ", the browser holds " + now + " by then: it is left so", asks(w) === n + 1 && has === (now === "no session" ? null : other), { asked: asks(w) - n, has: has && JSON.parse(has).name });
      check("a late " + answer + ", the browser holds " + now + " by then: the page shows " + (now === "no session" ? "the sign-in" : "that person"), now === "no session" ? (await vis(page, "#signin")) && !(await vis(page, "#tools")) : (await vis(page, "#tools")) && (await page.textContent(WHO)) === "Zz Tessa Boss");
      check("a late " + answer + " (" + now + "): no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("home lock forgets the way", async () => {
    // a tool sent the person here and wanted them back; they press Lock before that is followed: the next person is not taken there
    for (const [how, text] of [[500, EN_SERVER], ["abort", EN_LINE], ["hold", ""]]) {
      const w = world(), sd = seed(w, "boss"); w.net = { me: [how] }; w.toolDelay = 1500;
      const { ctx, page } = await open(browser, w, "?next=crm#at=%23%2Fclient%2Fzz1", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])"); if (text) await saysSoon(page, text);
      await page.click(LOCK); await page.waitForSelector("#signin:not([hidden])");
      (w.held || []).forEach((go) => go()); await wait(page);
      await signIn(page, "rep"); await page.waitForTimeout(500);
      check("Lock while the server has not said yes (" + how + "): the next person stays on the home page", page.url() === BASE && (await vis(page, "#tools")), page.url());
      await ctx.close();
    }
  });

  await run("home greyed tile", async () => {
    // a tile without the right is no link: nothing to open in a new tab, copy or drag. The keyboard still reaches it, and it says why
    const w = world(), sd = seed(w, "rep");
    const { ctx, page, errors } = await open(browser, w, "", { seed: sd, clock: true });
    await page.waitForSelector("#tools:not([hidden])"); await page.waitForTimeout(200);
    const T = (id) => '.tool[data-tool="' + id + '"]';
    const as = (id) => page.$eval(T(id), (n) => ({ tag: n.tagName, href: n.getAttribute("href"), links: n.querySelectorAll("a, [href]").length, role: n.getAttribute("role"), off: n.classList.contains("off"), dis: n.getAttribute("aria-disabled"), tab: n.tabIndex }));
    for (const id of ["inventory", "performance"]) { const x = await as(id); check("greyed tile (" + id + "): no link, said to be off, reached by the keyboard", x.tag !== "A" && x.href === null && x.links === 0 && x.off && x.dis === "true" && x.role === "button" && x.tab === 0, x); }
    const open1 = await as("crm");
    check("an open tile is a link to its tool", open1.tag === "A" && open1.href === "crm/" && open1.role === null && open1.dis === null && !open1.off, open1);
    const like = await page.evaluate(() => { const f = (n) => { const c = getComputedStyle(n), i = getComputedStyle(n.querySelector(".tool-art")); return [n.tagName, c.cursor, c.backgroundColor, c.borderTopColor, i.filter, i.opacity, getComputedStyle(n.querySelector(".tool-name")).color].join(); };
      return [document.querySelector('.tool[data-tool="inventory"]'), document.querySelector(".tool[data-planned]")].map(f); });
    check("greyed tile: drawn as the coming tiles are", like[0] === like[1], like);
    const tabs = []; ctx.on("page", (x) => tabs.push(x));
    for (const o of [{ button: "middle" }, { modifiers: ["Control"] }, { modifiers: ["Shift"] }, {}]) await page.click(T("performance"), Object.assign({ force: true }, o));
    await page.waitForTimeout(300);
    check("greyed tile: a middle click, Ctrl or Shift with a click open nothing", tabs.length === 0 && new URL(page.url()).pathname === "/delardi-board/", tabs.length);
    // the right is given while the page is open: the tile becomes a link, and the keyboard stays on it; and back again
    for (const [on, tag] of [[true, "A"], [false, "DIV"]]) {
      await page.focus(T("inventory"));
      w.tools["Zz Rita Rep"].inventory = on;
      await page.clock.fastForward(61000); await comeBack(page); await page.waitForTimeout(300);
      const x = await as("inventory");
      check("the right is " + (on ? "given" : "taken") + " while the page is open: the tile is " + (on ? "a link" : "no link") + ", the keyboard stays on it", x.tag === tag && x.off === !on && (await page.evaluate(() => document.activeElement.getAttribute("data-tool"))) === "inventory", x);
    }
    // the keyboard on a tile still to come, and what was said about it, stay too
    for (const id of ["labels", "website"]) {
      await page.focus('[data-planned="' + id + '"]'); await page.keyboard.press("Enter");
      w.tools["Zz Rita Rep"].inventory = !w.tools["Zz Rita Rep"].inventory;
      await page.clock.fastForward(61000); await comeBack(page); await page.waitForTimeout(300);
      const x = await page.evaluate(() => ({ on: document.activeElement.getAttribute("data-planned") || document.activeElement.tagName, says: (document.querySelector("#say p") || {}).textContent }));
      check("a right changes while the keyboard is on a tile still to come (" + id + "): it stays there", x.on === id && x.says === "This tool is coming soon." && (await as("inventory")).off === !w.tools["Zz Rita Rep"].inventory, x);
      await page.keyboard.press("Escape");
    }
    check("greyed tile: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("home why not", async () => {
    // why a tile does not open is said in the kit's short message, where one looks: the page does not jump, the keyboard stays, and it can be closed
    const EN_NO = "You do not have access to this tool. Ask the administrator.", EN_SOON = "This tool is coming soon.";
    const now = (page) => page.evaluate(() => { const n = document.querySelector("#say .toast"), r = n && n.getBoundingClientRect(), x = n && n.querySelector("button"), k = x && x.getBoundingClientRect(), a = document.activeElement;
      return { says: n ? n.querySelector("p").textContent : "", seen: !!r && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, x: k ? k.width >= 44 && k.height >= 44 && x.getAttribute("aria-label") : null,
        live: document.getElementById("say") && document.getElementById("say").getAttribute("role"), y: Math.round(scrollY), h: document.documentElement.scrollHeight, on: a.getAttribute("data-tool") || a.getAttribute("data-planned") || a.id || a.tagName, notice: document.getElementById("notice").hidden }; });
    for (const lang of ["en", "ru"]) {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page, errors } = await open(browser, w, "", { seed: sd, lang, touch: true, viewport: { width: 360, height: 568 } });
      await page.waitForSelector("#tools:not([hidden])"); await page.waitForTimeout(200);
      const no = lang === "en" ? EN_NO : "У вас нет доступа к этому инструменту. Обратитесь к администратору.", soon = lang === "en" ? EN_SOON : "Этот инструмент скоро появится.", close = lang === "en" ? "Close" : "Закрыть";
      for (const [sel, id, text] of [['[data-planned="website"]', "website", soon], ['[data-tool="performance"]', "performance", no]]) {
        await page.locator(sel).scrollIntoViewIfNeeded();
        const b = await now(page);
        await page.tap(sel, { force: true }); await page.waitForTimeout(150);
        const a = await now(page);
        check(lang + ", a tap on " + id + " low on a small phone: it is said in sight, in a message that can be closed", a.says === text && a.seen && a.x === close && a.live === "status" && a.notice, a);
        check(lang + ", a tap on " + id + ": the page does not jump and does not grow", a.y === b.y && a.h === b.h, { before: [b.y, b.h], after: [a.y, a.h] });
        check(lang + ", a tap on " + id + ": the keyboard is on the tile", a.on === id, a.on);
        await page.tap("#say button", { timeout: 1500 }).catch(() => {}); await page.waitForTimeout(100);
        const c = await now(page);
        check(lang + ", closed: the message is gone and the keyboard is on the tile again", c.says === "" && c.on === id && c.y === b.y, c);
      }
      check(lang + ", why a tile does not open: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // with the keyboard; then what ends the message
    const w = world(), sd = seed(w, "rep");
    const { ctx, page } = await open(browser, w, "", { seed: sd });
    await page.waitForSelector("#tools:not([hidden])"); await page.waitForTimeout(200);
    const next = () => page.evaluate(() => { const all = [...document.querySelectorAll("#tools .tool")], i = all.indexOf(document.activeElement); return i; });
    for (const key of ["Enter", "Space"]) {
      await page.focus('[data-tool="inventory"]'); await page.keyboard.press(key); await page.waitForTimeout(100);
      const a = await now(page);
      check(key + " on a greyed tile: it is said, the keyboard stays there", a.says === EN_NO && a.on === "inventory" && a.y === 0, a);
      const i = await next(); await page.keyboard.press("Tab");
      check(key + ": Tab goes on to the next tile, not back to the first", i >= 0 && (await next()) === i + 1);
      await page.keyboard.press("Escape"); await page.waitForTimeout(100);
      check(key + ": Escape closes the message", (await now(page)).says === "");
    }
    const tap = (sel) => page.click(sel, { force: true }).then(() => page.waitForTimeout(100));
    await tap('[data-planned="labels"]'); await tap('[data-tool="performance"]');
    check("a second greyed tile: one message, the new one", (await page.$$("#say .toast")).length === 1 && (await now(page)).says === EN_NO);
    await page.mouse.click(640, 5); await page.waitForTimeout(100);
    check("a tap elsewhere: the message goes", (await now(page)).says === "");
    await page.focus('[data-tool="inventory"]'); await page.keyboard.press("Enter");
    await page.evaluate((s) => document.querySelector(s).click(), LOCK); await page.waitForSelector("#signin:not([hidden])");
    check("Lock: the message goes", (await now(page)).says === "");
    await ctx.close();
    // sent back by a tool: that stands under the title, and can be closed
    const w2 = world(), o = await open(browser, w2, "?denied=stock", { seed: seed(w2, "rep") });
    await o.page.waitForSelector("#tools:not([hidden])"); await o.page.waitForTimeout(200);
    check("sent back by a tool: the sentence stands above the tiles and can be closed", (await said(o.page)) === EN_NO && (await o.page.getAttribute("#notice-x", "aria-label").catch(() => "")) === "Close");
    await o.page.click("#notice-x", { timeout: 1500 }).catch(() => {}); await o.page.waitForTimeout(100);
    check("sent back by a tool, closed: it is gone and the keyboard is on the first tile", (await said(o.page)) === "" && !(await vis(o.page, "#notice-box")) && await o.page.evaluate(() => document.activeElement === document.querySelector("#tools .tool")));
    await o.ctx.close();
  });

  await run("home lock without a line", async () => {
    const EN = "You are signed out here. The server did not hear it and ends the session within 30 minutes.", RU = "Здесь вы вышли. Сервер об этом не узнал и завершит сеанс в течение 30 минут.";
    for (const [how, lang, text] of [["abort", "en", EN], [500, "ru", RU], ["hang", "en", EN], [null, "en", ""]]) {
      const w = world(), sd = seed(w, "rep"); w.net = { lock: how };
      const { ctx, page } = await open(browser, w, "", { seed: sd, lang, clock: true });
      await page.waitForSelector("#tools:not([hidden])"); await page.waitForTimeout(150);
      await page.click(LOCK); await page.waitForTimeout(200);
      if (how === "hang") { check("Lock, no answer yet: signed out here at once, nothing said", (await vis(page, "#signin")) && (await said(page)) === ""); await page.clock.fastForward(21000); await page.waitForTimeout(150); }
      check("Lock (" + (how || "the server hears it") + ", " + lang + "): signed out here, and " + (text ? "it says that the session on the server is still open" : "nothing more to say"), (await vis(page, "#signin")) && (await stored(page)) === null && (await said(page)) === text
        && await page.evaluate(() => document.activeElement.id === "pass"), await said(page));
      await signIn(page, "rep"); await page.waitForSelector("#tools:not([hidden])");
      check("Lock (" + (how || "the server hears it") + "): the next sign-in takes the sentence away", (await said(page)) === "");
      await ctx.close();
    }
    // the next person is in before the answer: the sentence does not come any more
    const w = world(), sd = seed(w, "rep"); w.net = { lock: ["hang"] };
    const { ctx, page } = await open(browser, w, "", { seed: sd, clock: true });
    await page.waitForSelector("#tools:not([hidden])"); await page.waitForTimeout(150);
    await page.click(LOCK); await signIn(page, "boss"); await page.waitForSelector("#tools:not([hidden])");
    await page.clock.fastForward(21000); await page.waitForTimeout(150);
    check("Lock, no answer, and the next person is signed in: nothing is said to them", (await said(page)) === "" && (await vis(page, "#tools")));
    await ctx.close();
  });

  await run("home next", async () => {
    const w = world();
    let { ctx, page } = await open(browser, w, "?next=sales");
    await page.waitForSelector("#signin:not([hidden])");
    check("asked to sign in by a tool: the address is tidied", !page.url().includes("next="), page.url());
    await Promise.all([page.waitForURL(BASE + "registry/"), signIn(page, "rep")]);
    check("after signing in the person is back in the tool that asked", true);
    await ctx.close();
    ({ ctx, page } = await open(browser, w, "?next=stock"));
    await signIn(page, "rep");
    await page.waitForSelector("#tools:not([hidden])");
    check("a tool they cannot open: they stay on the home page and are told", new URL(page.url()).pathname === "/delardi-board/" && /do not have access/.test(await page.textContent("#notice")));
    await ctx.close();
    ({ ctx, page } = await open(browser, w, "?next=https://evil.test/"));
    await signIn(page, "rep");
    await page.waitForSelector("#tools:not([hidden])");
    await page.waitForTimeout(200);
    check("only a tool's name is followed, never an address", new URL(page.url()).pathname === "/delardi-board/" && new URL(page.url()).host === "tools.test");
    await ctx.close();
    const w2 = world();
    ({ ctx, page } = await open(browser, w2, "?next=crm", { seed: seed(w2, "rep") }));
    await page.waitForURL(BASE + "crm/");
    check("already signed in: straight on, once the server has confirmed", w2.calls.some((c) => c.action === "me"));
    await ctx.close();
  });

  await run("home next at", async () => {
    // after signing in the person is put back at the place they were at (the address hash), and only there
    const goes = async (query, expectPath, seedIt) => {
      const w = world(); w.toolDelay = 1500;
      const { ctx, page } = await open(browser, w, query, seedIt ? { seed: seed(w, "boss") } : {});
      if (!seedIt) { await page.waitForSelector("#signin:not([hidden])"); await signIn(page, "boss"); }
      await page.waitForURL((u) => u.pathname.startsWith("/delardi-board/") && u.pathname !== "/delardi-board/", { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(200);
      const u = new URL(page.url());
      await ctx.close();
      return u.pathname.replace("/delardi-board/", "") + u.hash;
    };
    let r = await goes("?next=stock#at=%23%2Freview");
    check("next and at: signing in lands on the tool at that place", r === "inventory/#/review", r);
    r = await goes("?next=stock#at=%23%2Freview", null, true);
    check("next and at, already signed in: the same", r === "inventory/#/review", r);
    r = await goes("?next=stock#at=https%3A%2F%2Fexample.org");
    check("at that is an address: ignored, the tool's front page", r === "inventory/", r);
    r = await goes("?next=stock#at=%2Fpiece%2Fzz1");
    check("at that does not start with #: ignored", r === "inventory/", r);
    r = await goes("?next=stock#at=%23%2Freview%2F" + "a".repeat(190));
    check("at of 199 characters: followed", r === "inventory/#/review/" + "a".repeat(190), r.length);
    r = await goes("?next=stock#at=%23%2Freview%2F" + "a".repeat(191));
    check("at of 200 characters: ignored", r === "inventory/", r.length);
    r = await goes("?next=stock#at=%23%2F%zz");
    check("at that does not decode: ignored, nothing breaks", r === "inventory/", r);
    r = await goes("?#at=%23%2Fpiece%2Fzz1");
    check("at without next: nowhere to go, stays on the home page", r === "", r);
    r = await goes("?next=https%3A%2F%2Fevil.test%2F#at=%23x");
    check("an address as next is still never followed", r === "", r);
    r = await goes("?next=stock&at=%23%2Fpiece%2Fzz1");
    check("at in the query string (the old way) is no longer followed: the place travels in the fragment only", r === "inventory/", r);
    r = await goes("?next=stock#other");
    check("a fragment that is not at=: ignored", r === "inventory/", r);
    {
      const w = world(); w.toolDelay = 1500;
      const { ctx, page } = await open(browser, w, "?next=stock&why=passcode#at=%23%2Fpiece%2Fzz1");
      await page.waitForSelector("#signin:not([hidden])");
      check("next, why and at: the address is tidied of the query and of the fragment", page.url() === BASE, page.url());
      await ctx.close();
    }
  });

  await run("home registry returns", async () => {
    const goes = async (query, who) => {
      const w = world(); w.toolDelay = 1500;
      const { ctx, page } = await open(browser, w, query);
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, who || "boss");
      await page.waitForURL((u) => u.pathname !== "/delardi-board/", { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(200);
      const u = new URL(page.url());
      const shownNow = await shown(page).catch(() => "");
      await ctx.close();
      return { at: u.pathname.replace("/delardi-board/", "") + u.hash, shownNow };
    };
    let r = await goes("?next=sales#at=%23%2Fticket%2Fabc");
    check("an old label in ?next= and a place: the registry folder at that place", r.at === "registry/#/ticket/abc", r.at);
    r = await goes("?next=registry#at=%23%2Fticket%2Fabc");
    check("the new id in ?next= does the same", r.at === "registry/#/ticket/abc", r.at);
    r = await goes("?next=perf");
    check("perf goes to performance/", r.at === "performance/", r.at);
    r = await goes("?next=nonsense");
    check("an unknown next goes nowhere and shows the tools", r.at === "" && r.shownNow.startsWith("registry"), r);
    r = await goes("?next=stock", "rep");
    check("a tool without the right (through its old label): stays, told", r.at === "" && r.shownNow.includes("inventory:off"), r);
    r = await goes("?next=//evil.example");
    check("next=//evil.example goes nowhere and shows the tools", r.at === "" && r.shownNow.startsWith("registry"), r);
    r = await goes("?next=registry/../../x");
    check("next=registry/../../x goes nowhere and shows the tools", r.at === "" && r.shownNow.startsWith("registry"), r);
    {
      // the registry that unlock brings is stored for every tool, and draws the tiles
      const w = world();
      const reg = JSON.parse(fs.readFileSync(path.join(ROOT, "ui/registry.json"), "utf8"));
      const extra = Object.assign({}, reg[2], { id: "zzextra", aliases: [], art: "crm.webp", name: { en: "Zz Extra", ru: "Зз Экстра" }, short: { en: "Zz Extra", ru: "Зз Экстра" }, desc: { en: "Zz desc", ru: "Зз описание" } });
      w.registry = reg.slice(0, 7).concat([extra]);
      w.tools["Zz Tessa Boss"].zzextra = true;
      const { ctx, page } = await open(browser, w, "");
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "boss");
      await page.waitForSelector("#tools:not([hidden])");
      check("a stored registry of 8 entries draws 8 tiles, the last as the registry says", (await page.$$eval("#tools .tool[data-tool]", (a) => a.length)) === 8 && (await page.textContent('.tool[data-tool="zzextra"] .tool-name')) === "Zz Extra");
      check("the registry from unlock is stored with the session", JSON.parse(await stored(page)).registry.length === 8);
      w.registry = reg.slice(0, 7);
      await page.reload(); await page.waitForSelector("#tools:not([hidden])");
      await page.waitForFunction(() => document.querySelectorAll("#tools .tool[data-tool]").length === 7);
      check("the registry from me replaces it on the next visit", JSON.parse(await stored(page)).registry.length === 7);
      await ctx.close();
    }
  });

  await run("home news", async () => {
    const mk = (id, title, body, ru) => ({ id, published_at: "2026-12-01T10:00:00Z", title: { en: title, ru: (ru && ru.title) || "" }, body: { en: body, ru: (ru && ru.body) || "" } });
    const start = async (w, query, opts) => {
      const o = await open(browser, w, query, opts);
      await o.page.waitForSelector("#signin:not([hidden])");
      await signIn(o.page, "boss");
      return o;
    };
    // one announcement: shown before any forwarding; the button sends seen, then follows next
    {
      const w = world(); w.news = [mk(1, "Zz new till", "First line\nSecond line")]; w.toolDelay = 1500;
      const { ctx, page, errors } = await start(w, "?next=sales#at=%23%2Fticket%2Fabc");
      await page.waitForSelector('[role="dialog"]');
      await page.waitForTimeout(300);
      check("news: the dialog is there, the page has not moved on", new URL(page.url()).pathname === "/delardi-board/" && w.seen.length === 0);
      const d = await page.$eval('[role="dialog"]', (n) => ({ modal: n.getAttribute("aria-modal"), label: document.getElementById(n.getAttribute("aria-labelledby")).textContent, text: n.innerText, ws: getComputedStyle(n.querySelector(".kit-news-text")).whiteSpace }));
      check("news: role dialog, aria-modal, labelled by its title", d.modal === "true" && d.label === "What's new", d);
      check("news: title and text in the page's language, line breaks kept", /Zz new till/.test(d.text) && /First line\nSecond line/.test(d.text) && d.ws === "pre-line", d);
      check("news: focus is on the Got it button", (await page.evaluate(() => document.activeElement.textContent)) === "Got it");
      check("news: the page behind is inert", await page.evaluate(() => ["main", "#top", "footer"].every((t) => document.querySelector(t).inert === true)));
      await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab");
      check("news: focus stays inside while open", await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]')));
      await Promise.all([page.waitForURL(BASE + "registry/#/ticket/abc"), page.click('[role="dialog"] button')]);
      check("news: Got it sends seen with the id, then follows next", w.seen.length === 1 && w.seen[0].length === 1 && w.seen[0][0] === 1 && w.calls.some((c) => c.action === "seen" && c.token && c.ids[0] === 1), w.seen);
      check("news: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // Escape does the same
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")]; w.toolDelay = 1500;
      const { ctx, page } = await start(w, "?next=crm");
      await page.waitForSelector('[role="dialog"]');
      await Promise.all([page.waitForURL(BASE + "crm/"), page.keyboard.press("Escape")]);
      check("news: Escape closes, counts as seen, and follows next", w.seen.length === 1 && w.seen[0][0] === 1, w.seen);
      await ctx.close();
    }
    // without next: the dialog closes and the page is usable again
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")];
      const { ctx, page } = await start(w, "");
      await page.waitForSelector('[role="dialog"]');
      await page.click('[role="dialog"] button');
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
      await page.waitForFunction(() => document.querySelector("main").inert !== true);
      check("news: closing without next leaves the tools, usable, and sends seen once", (await vis(page, "#tools")) && w.seen.length === 1);
      await ctx.close();
    }
    // two announcements in one dialog, oldest first, one seen with both ids
    {
      const w = world(); w.news = [mk(1, "Zz oldest", "body one"), mk(2, "Zz newest", "body two")]; w.toolDelay = 1500;
      const { ctx, page } = await start(w, "?next=tasks");
      await page.waitForSelector('[role="dialog"]');
      const order = await page.$$eval('[role="dialog"] .kit-news-item', (as) => as.map((a) => a.querySelector(".kit-news-title").textContent + "/" + a.querySelector(".kit-news-text").textContent));
      check("news: two in one dialog, each with its own title and body (dated alike: in the order the service gives them)", order.join() === "Zz oldest/body one,Zz newest/body two" && (await page.$$('[role="dialog"]')).length === 1, order);
      await Promise.all([page.waitForURL(BASE + "tasks/"), page.click('[role="dialog"] button')]);
      check("news: one seen carries both ids", w.seen.length === 1 && w.seen[0].join() === "1,2", w.seen);
      await ctx.close();
    }
    // more announcements than the service takes in one request: acknowledged in batches of at most 20, one after another
    {
      const w = world(); w.news = Array.from({ length: 45 }, (_, i) => mk(i + 1, "Zz item " + (i + 1), "text")); w.toolDelay = 1500;
      const { ctx, page } = await start(w, "?next=crm");
      await page.waitForSelector('[role="dialog"]');
      await Promise.all([page.waitForURL(BASE + "crm/", { timeout: 6000 }), page.click('[role="dialog"] button')]);
      await page.waitForTimeout(300);
      const all = [].concat(...w.seen).sort((a, b) => a - b);
      check("news: 45 announcements are acknowledged in three requests of 20, 20 and 5", w.seen.length === 3 && w.seen.map((x) => x.length).join() === "20,20,5" && Math.max(...w.seen.map((x) => x.length)) <= 20, w.seen.map((x) => x.length));
      check("news: every one of the 45 ids is acknowledged exactly once", all.length === 45 && all.every((n, i) => n === i + 1), all);
      check("news: batches carry the session's token", w.calls.filter((c) => c.action === "seen").length === 3 && w.calls.filter((c) => c.action === "seen").every((c) => c.token));
      await ctx.close();
    }
    // the first batch fails: the others are still sent and the person still goes on
    {
      const w = world(); w.news = Array.from({ length: 45 }, (_, i) => mk(i + 1, "Zz item " + (i + 1), "text")); w.toolDelay = 1500; w.seenFirstStatus = 400;
      const { ctx, page } = await start(w, "?next=crm");
      await page.waitForSelector('[role="dialog"]');
      await Promise.all([page.waitForURL(BASE + "crm/", { timeout: 6000 }), page.click('[role="dialog"] button')]);
      await page.waitForTimeout(300);
      check("news: a failed first batch does not stop the other batches or the person", w.seen.length === 3 && w.seen.map((x) => x.length).join() === "20,20,5", w.seen.map((x) => x.length));
      await ctx.close();
    }
    // a failing seen does not stop the person; a slow one is not waited for beyond 3 seconds
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")]; w.seenStatus = 500; w.toolDelay = 1500;
      const { ctx, page } = await start(w, "?next=crm");
      await page.waitForSelector('[role="dialog"]');
      await Promise.all([page.waitForURL(BASE + "crm/", { timeout: 2500 }), page.click('[role="dialog"] button')]);
      check("news: a seen that fails does not hold the person", true);
      await ctx.close();
      const w2 = world(); w2.news = [mk(1, "Zz one", "text")]; w2.seenDelay = 8000; w2.toolDelay = 1500;
      const o = await start(w2, "?next=crm");
      await o.page.waitForSelector('[role="dialog"]');
      const t0 = Date.now();
      await Promise.all([o.page.waitForURL(BASE + "crm/", { timeout: 6000 }), o.page.click('[role="dialog"] button')]);
      const took = Date.now() - t0;
      check("news: a slow seen is not waited for beyond about 3 seconds", took >= 2500 && took < 5000, took);
      await o.ctx.close();
    }
    // text is shown literally
    {
      const w = world(); w.news = [mk(1, '<b>x</b> "q"', '<b>x</b> "q" <img src=x onerror=alert(1)>')];
      const { ctx, page } = await start(w, "");
      await page.waitForSelector('[role="dialog"]');
      const r = await page.$eval('[role="dialog"] .kit-news-item', (a) => ({ head: a.querySelector(".kit-news-title").textContent, body: a.querySelector(".kit-news-text").textContent, tags: a.querySelectorAll("b, img").length }));
      check("news: markup in a text is shown literally", r.head === '<b>x</b> "q"' && r.body === '<b>x</b> "q" <img src=x onerror=alert(1)>' && r.tags === 0, r);
      await ctx.close();
    }
    // a long text scrolls inside the dialog at 390 px, the button stays reachable
    {
      const w = world(); w.news = [mk(1, "Zz long", ("Zz word " .repeat(300)).slice(0, 2000))];
      const { ctx, page } = await open(browser, w, "", { viewport: { width: 390, height: 700 }, touch: true });
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "boss");
      await page.waitForSelector('[role="dialog"]');
      const g = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]'), list = d.querySelector(".kit-dlg-body"), b = d.querySelector("button").getBoundingClientRect();
        return { dh: d.getBoundingClientRect().height, vh: innerHeight, scrolls: list.scrollHeight > list.clientHeight, btnIn: b.top >= 0 && b.bottom <= innerHeight, noX: document.documentElement.scrollWidth <= innerWidth };
      });
      check("news: 2 000 characters scroll inside the dialog at 390 px, the button stays on screen", g.scrolls && g.btnIn && g.dh <= g.vh && g.noX, g);
      await ctx.close();
    }
    // an empty Russian text shows the English
    {
      const w = world(); w.news = [mk(1, "Zz english title", "Zz english body", { title: "Зз заголовок", body: "" })];
      const o = await open(browser, w, "", { lang: "ru" });
      await o.page.waitForSelector("#signin:not([hidden])");
      await signIn(o.page, "boss");
      await o.page.waitForSelector('[role="dialog"]');
      const r = await o.page.$eval('[role="dialog"]', (d) => ({ title: d.querySelector(".kit-dlg-title").textContent, head: d.querySelector(".kit-news-title").textContent, body: d.querySelector(".kit-news-text").textContent, ok: d.querySelector("button").textContent }));
      check("news (RU): the Russian title and the dialog's own words, and English where the Russian text is empty", r.title === "Что нового" && r.head === "Зз заголовок" && r.body === "Zz english body" && r.ok === "Понятно", r);
      await o.ctx.close();
    }
    // the dialog belongs to the session that opened it
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")]; w.toolDelay = 1500;
      const { ctx, page } = await start(w, "?next=crm");
      await page.waitForSelector('[role="dialog"]');
      const other = await ctx.newPage();
      await other.goto(BASE + "blank.html");
      const [, d] = hub(w, { action: "unlock", passcode: "rep" });
      w.calls.length = 0;
      await other.evaluate((v) => localStorage.setItem("delardi_session", v), JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: d.tools }));
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
      await page.waitForTimeout(400);
      check("news: another tab signs in as someone else: the dialog is gone, no seen, nothing followed, their tools shown",
        w.seen.length === 0 && new URL(page.url()).pathname === "/delardi-board/" && (await shown(page)).startsWith("registry inventory:off") && !(await page.evaluate(() => document.querySelector("main").inert)), { seen: w.seen, url: page.url() });
      await ctx.close();
    }
    // the 30-second check finds another person's session in storage without any storage event: the dialog goes too
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")]; w.toolDelay = 1500;
      const { ctx, page } = await start(w, "?next=crm");
      await page.waitForSelector('[role="dialog"]');
      const [, d] = hub(w, { action: "unlock", passcode: "rep" });
      w.calls.length = 0;
      const urls = []; page.on("framenavigated", (f) => { if (f === page.mainFrame()) urls.push(f.url()); });
      await page.evaluate((v) => { localStorage.setItem("delardi_session", v); document.dispatchEvent(new Event("visibilitychange")); }, JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: d.tools }));
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'), null, { timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(400);
      const gone = !(await page.$('[role="dialog"]'));
      const mainState = await page.evaluate(() => { const m = document.querySelector("main"); return { inert: m.inert, hidden: m.hasAttribute("aria-hidden") }; });
      check("news: the 30-second check finds a replaced session: the dialog is gone, no seen, main usable, nothing followed",
        gone && w.seen.length === 0 && !w.calls.some((c) => c.action === "seen") && !mainState.inert && !mainState.hidden && urls.length === 0 && new URL(page.url()).pathname === "/delardi-board/" && (await shown(page)).startsWith("registry inventory:off"), { gone, seen: w.seen, mainState, urls, url: page.url() });
      await page.waitForTimeout(3300);
      check("news: after the replaced session nothing is followed later either", w.seen.length === 0 && new URL(page.url()).pathname === "/delardi-board/", page.url());
      await ctx.close();
    }
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")]; w.seenDelay = 8000; w.toolDelay = 1500;
      const { ctx, page } = await start(w, "?next=crm");
      await page.waitForSelector('[role="dialog"]');
      await page.click('[role="dialog"] button');
      await page.click(LOCK);
      await page.waitForTimeout(3600);
      check("news: Lock within the wait after Got it: nothing is followed", new URL(page.url()).pathname === "/delardi-board/" && (await vis(page, "#signin")), page.url());
      await ctx.close();
    }
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")];
      const { ctx, page } = await start(w, "");
      await page.waitForSelector('[role="dialog"]');
      await page.evaluate(() => { const b = document.querySelector('[role="dialog"] button'); b.click(); b.click(); });
      await page.waitForTimeout(400);
      check("news: two quick presses on Got it send exactly one seen", w.seen.length === 1, w.seen);
      check("news: closing without next puts focus on the first tile; aria-hidden is gone", (await page.evaluate(() => document.activeElement === document.querySelector("#tools .tool") && !document.querySelector("main").hasAttribute("aria-hidden"))));
      await ctx.close();
    }
    {
      const w = world(); w.news = [mk(1, "Zz one", "text")];
      const { ctx, page } = await start(w, "");
      await page.waitForSelector('[role="dialog"]');
      check("news: the page behind is aria-hidden while open", await page.evaluate(() => ["main", "#top", "footer"].every((t) => document.querySelector(t).getAttribute("aria-hidden") === "true")));
      await ctx.close();
    }
    // no news, or an old service without the field: no dialog
    for (const news of [[], undefined]) {
      const w = world(); if (news) w.news = news; w.toolDelay = 1500;
      const { ctx, page } = await start(w, "");
      await page.waitForSelector("#tools:not([hidden])");
      await page.waitForTimeout(200);
      check("news: " + (news ? "an empty list" : "no news field") + " shows no dialog and asks nothing", !(await page.$('[role="dialog"]')) && w.seen.length === 0);
      await ctx.close();
    }
  });

  await run("home why", async () => {
    // a tool says why the session ended with a fixed flag; the home page turns known flags into a sentence
    const w = world();
    let { ctx, page } = await open(browser, w, "?next=access&why=passcode");
    await page.waitForSelector("#signin:not([hidden])");
    check("why=passcode: the home page asks to sign in with the new passcode, above the field", (await page.textContent("#notice")) === "Sign in with your new passcode." && !(await page.$eval("#notice", (n) => n.hidden)), await page.textContent("#notice"));
    check("why=passcode: the address is tidied", !page.url().includes("why="), page.url());
    await ctx.close();
    ({ ctx, page } = await open(browser, w, "?why=passcode", { lang: "ru" }));
    await page.waitForSelector("#signin:not([hidden])");
    check("RU why=passcode: «Войдите с новым кодом доступа.»", (await page.textContent("#notice")) === "Войдите с новым кодом доступа.", await page.textContent("#notice"));
    await ctx.close();
    for (const bad of ["why=evil", "why=constructor", "why=%3Cb%3E", "why=passcodes", "why=__proto__"]) {
      ({ ctx, page } = await open(browser, w, "?" + bad));
      await page.waitForSelector("#signin:not([hidden])");
      check("unknown flag (" + bad + "): nothing is shown", await page.$eval("#notice", (n) => n.hidden && n.textContent === ""), await page.textContent("#notice"));
      await ctx.close();
    }
    // the shared code puts only a flag from its fixed list into the address
    ({ ctx, page } = await open(browser, w, "access/blank.html"));
    await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__q = (why) => kitHubNext('access', why);" });
    const q = await page.evaluate(() => [window.__q("passcode"), window.__q("evil"), window.__q("<b>"), window.__q()]);
    check("hub.js: the hand-over adds why only for a flag in its list", q.join("|") === "next=access&why=passcode|next=access|next=access|next=access", q.join("|"));
    await page.evaluate(() => { location.hash = "#/piece/zz1"; });
    const q2 = await page.evaluate(() => [window.__q("passcode"), window.__q()]);
    check("hub.js: the place goes in the fragment after the query, never in the query", q2.join("|") === "next=access&why=passcode#at=%23%2Fpiece%2Fzz1|next=access#at=%23%2Fpiece%2Fzz1", q2.join("|"));
    await page.evaluate(() => kitHubNoPlace());
    const q3 = await page.evaluate(() => [window.__q("passcode"), window.__q()]);
    check("hub.js: after a deliberate Lock (kitHubNoPlace) the hand-over carries no place", q3.join("|") === "next=access&why=passcode|next=access", q3.join("|"));
    await ctx.close();
  });

  await run("home idle and tabs", async () => {
    const w = world();
    const old = String(Date.now() - 16 * 60000);
    let { ctx, page } = await open(browser, w, "", { seed: seed(w, "rep", { delardi_last_active: old }), touch: true, viewport: { width: 390, height: 780 } });
    await page.waitForSelector("#signin:not([hidden])");
    check("iPad or phone left 15 minutes: signed out, told why, ended on the server", /15 minutes without use/.test(await page.textContent("#notice")) && (await stored(page)) === null && w.calls.some((c) => c.action === "lock") && Object.keys(w.sessions).length === 0);
    check("phone: nothing wider than the screen", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await signIn(page, "rep"); await page.waitForSelector("#tools:not([hidden])");
    check("phone signed in: nothing wider than the screen", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    // on a phone the kit's bar holds the wordmark, the short name and the burger; Lock (44 px) and the person's name are in
    // its menu, and the name is also written in the page
    const hdr = await page.evaluate(() => { const h = document.querySelector("header.kit-head"), b = h.querySelector('[data-part="burger"]').getBoundingClientRect(), sh = h.getBoundingClientRect();
      return { fits: b.right <= window.innerWidth && sh.height === 56 && b.width >= 44 && b.height >= 44, who: getComputedStyle(h.querySelector('[data-part="person"]')).display, signed: document.getElementById("signed").textContent, signedShown: getComputedStyle(document.getElementById("signed")).display !== "none" }; });
    await page.click('.kit-head [data-part="burger"]');
    const menuLock = await page.evaluate(() => { const l = document.querySelector('#kit-menu [data-part="lock"]').getBoundingClientRect(); return { lock: l.width >= 44 && l.height >= 44, who: document.querySelector("#kit-menu .kit-p-who").textContent }; });
    await page.keyboard.press("Escape");
    check("phone signed in: the header fits (Lock 44 px, in the menu), and the name is in the page", hdr.fits && hdr.who === "none" && hdr.signed === "Zz Rita Rep" && hdr.signedShown && menuLock.lock && menuLock.who === "Zz Rita Rep", [hdr, menuLock]);
    await ctx.close();
    const w2 = world();
    ({ ctx, page } = await open(browser, w2, "", { seed: seed(w2, "rep", { delardi_last_active: old }) }));
    await page.waitForSelector("#tools:not([hidden])");
    check("a desk computer is not locked for being idle", (await stored(page)) !== null);
    // a second tab
    const page2 = await ctx.newPage();
    await page2.goto(BASE + "?season=off"); await page2.waitForSelector("#tools:not([hidden])");
    await page2.click(LOCK);
    await page.waitForSelector("#signin:not([hidden])");
    check("Lock in one tab locks the other", !(await vis(page, "#tools")));
    await signIn(page2, "boss"); await page2.waitForSelector("#tools:not([hidden])");
    await page.waitForSelector("#tools:not([hidden])");
    check("signing in in one tab signs in the other", (await page.textContent(WHO)) === "Zz Tessa Boss");
    await ctx.close();
  });

  await run("home russian", async () => {
    const w = world();
    const { ctx, page } = await open(browser, w, "", { lang: "ru" });
    await page.waitForSelector("#signin:not([hidden])");
    check("RU: the sign-in card", (await page.textContent("#signin-btn")) === "Войти" && /Войдите/.test(await page.textContent("#lede")) && (await page.textContent('label[for="pass"]')) === "Код доступа");
    await signIn(page, "nope");
    await page.waitForFunction(() => document.getElementById("signin-err").textContent === "Код доступа неверный.");
    await signIn(page, "flood");
    await page.waitForFunction(() => /Слишком много/.test(document.getElementById("signin-err").textContent));
    check("RU: too many wrong passcodes", (await page.textContent("#signin-err")) === "Слишком много неверных кодов. Попробуйте через 15 минут.", await page.textContent("#signin-err"));
    await signIn(page, "pause");
    await page.waitForFunction(() => /приостановлен/.test(document.getElementById("signin-err").textContent));
    check("RU: sign-in paused", (await page.textContent("#signin-err")) === "Вход приостановлен на 15 минут. Попробуйте позже.", await page.textContent("#signin-err"));
    await signIn(page, "rep"); await page.waitForSelector("#tools:not([hidden])");
    await page.click('.tool[data-tool="performance"]', { force: true });
    check("RU: cards and the no-access message", (await page.textContent('.tool[data-tool="performance"] .status-text')) === "Нет доступа" && /нет доступа к этому инструменту/.test(await page.textContent("#say p")) && (await page.textContent(LOCK)).trim() === "Заблокировать");
    await ctx.close();
  });

  await run("home bar and menu", async () => {
    // the kit's bar (ui/shell.js kitHeader, tool null, title "Tools") and its menu, as Global constraints list them
    const REG = JSON.parse(fs.readFileSync(path.join(ROOT, "ui/registry.json"), "utf8"));
    const parts = (page) => page.evaluate(() => { const h = document.querySelector("#top header.kit-head");
      return { n: document.querySelectorAll("header.kit-head").length, h: h.getBoundingClientRect().height, one: h.scrollWidth <= h.clientWidth + 1,
        parts: [...h.querySelectorAll("[data-part]")].filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== "hidden").map((n) => n.getAttribute("data-part")).join(" "),
        title: [...h.querySelectorAll('[data-part="title"] > span')].filter((n) => n.getClientRects().length).map((n) => n.textContent).join(""),
        seen: [...h.querySelectorAll('[data-part="title"] > span')].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 2 && r.height > 2; }).map((n) => n.textContent).join("") }; });
    const w = world();
    let { ctx, page, errors } = await open(browser, w, "");
    await page.waitForSelector("#signin:not([hidden])");
    let b = await parts(page);
    check("home bar signed out (1280): wordmark, rule, title, language; nothing else", b.n === 1 && b.h === 56 && b.parts === "brand rule title lang" && b.title === "Tools" && b.seen === "Tools", b);
    await page.setViewportSize({ width: 390, height: 780 });
    b = await parts(page);
    check("home bar signed out (390): wordmark, title, language, one 56 px row", b.h === 56 && b.one && b.parts === "brand title lang", b);
    await page.setViewportSize({ width: 1280, height: 800 });
    await signIn(page, "boss"); await page.waitForSelector("#tools:not([hidden])");
    // signed in, the wordmark stands alone at the left: the name of the page is its title, and the bar keeps it for a screen reader
    const want = { 1280: "brand person lock burger", 1024: "brand person lock burger", 768: "brand lock burger", 390: "brand burger", 360: "brand burger" };
    for (const lang of ["en", "ru"]) {
      if (lang === "ru") { await page.evaluate(() => { localStorage.setItem("delardi_lang", "ru"); }); await page.reload(); await page.waitForSelector("#tools:not([hidden])"); }
      for (const wd of [1280, 1024, 768, 390, 360]) {
        await page.setViewportSize({ width: wd, height: 800 });
        b = await parts(page);
        check("home bar signed in (" + lang + ", " + wd + "): " + want[wd] + "; one 56 px row; for a screen reader " + (lang === "ru" ? "«Инструменты»" : "Tools"), b.n === 1 && b.h === 56 && b.one && b.parts === want[wd] && b.title === (lang === "ru" ? "Инструменты" : "Tools") && b.seen === (b.parts.includes("title") ? b.title : ""), b);
      }
    }
    await page.evaluate(() => { localStorage.setItem("delardi_lang", "en"); }); await page.reload(); await page.waitForSelector("#tools:not([hidden])");
    for (const wd of [1280, 390]) {
      await page.setViewportSize({ width: wd, height: 800 });
      await page.click('.kit-head [data-part="burger"]');
      await page.waitForSelector("#kit-menu");
      const m = await page.evaluate(() => { const p = document.querySelector("#kit-menu .kit-shell-panel");
        return { order: [...p.querySelectorAll("[data-part]")].filter((n) => n.getClientRects().length).map((n) => n.getAttribute("data-part")).join(" "),
          who: p.querySelector(".kit-p-who").textContent,
          tools: [...p.querySelectorAll('[data-part="tools"] li > *')].map((n) => n.tagName + ":" + n.firstChild.textContent + (n.getAttribute("aria-current") ? ":here" : "") + (n.getAttribute("aria-disabled") ? ":off" : "")).join("|"),
          hrefs: [...p.querySelectorAll('[data-part="tools"] a')].map((a) => a.href).join("|"), current: p.querySelectorAll("[aria-current]").length }; });
      check("home menu (" + wd + "): the person, Tools, language, What's new, Help, Lock, in that order; no This tool, no switches", m.order === "person tools lang news help lock" && m.who === "Zz Tessa Boss", m);
      check("home menu (" + wd + "): every tool is a link, in the registry order, none marked current", m.tools === REG.map((t) => "A:" + t.short.en).join("|") && m.current === 0, m.tools);
      check("home menu (" + wd + "): each tool's link is its folder beside the home page", m.hrefs === REG.map((t) => BASE + t.id + "/").join("|"), m.hrefs);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("#kit-menu"));
    }
    // Help on the home page speaks of the tools, not of "this tool"
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => { localStorage.setItem("delardi_lang", l); }, lang); await page.reload(); await page.waitForSelector("#tools:not([hidden])");
      await page.click('.kit-head [data-part="burger"]');
      await page.click('#kit-menu [data-part="help"]');
      const h = await page.evaluate(() => { const b = document.querySelector(".kit-dlg .kit-dlg-body"); return b && b.textContent; });
      check("home menu (" + lang + "): Help speaks of the tools", h === (lang === "ru" ? "Вопросы и ответы по инструментам готовятся." : "Questions and answers about the tools are being prepared."), h);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector(".kit-dlg"));
    }
    await page.evaluate(() => { localStorage.setItem("delardi_lang", "en"); }); await page.reload(); await page.waitForSelector("#tools:not([hidden])");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.click('.kit-head [data-part="burger"]');
    await Promise.all([page.waitForURL(BASE + "crm/"), page.click('#kit-menu [data-part="tools"] a[href$="crm/"]')]);
    check("home menu: a tool in the menu opens it", true);
    check("home bar and menu: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // a person without some rights: greyed and not a link; Access not listed
    const w2 = world();
    ({ ctx, page } = await open(browser, w2, "", { seed: seed(w2, "rep") }));
    await page.waitForSelector("#tools:not([hidden])");
    await page.click('.kit-head [data-part="burger"]');
    const t2 = await page.$$eval('#kit-menu [data-part="tools"] li > *', (as) => as.map((n) => n.tagName + ":" + n.firstChild.textContent + (n.getAttribute("aria-disabled") ? ":off" : "")).join("|"));
    const off = { inventory: 1, performance: 1 };
    check("home menu (rep): no right: greyed, not a link; Access not listed", t2 === REG.filter((t) => t.id !== "access").map((t) => (off[t.id] ? "SPAN:" : "A:") + t.short.en + (off[t.id] ? ":off" : "")).join("|"), t2);
    // Lock in the menu signs out on the page, as the bar's Lock does
    await page.click('#kit-menu [data-part="lock"]');
    await page.waitForSelector("#signin:not([hidden])");
    check("home menu: Lock signs out, the menu is gone", (await stored(page)) === null && !(await page.$("#kit-menu")) && w2.calls.some((c) => c.action === "lock"));
    // the language from the bar's switch when signed out
    await page.click('.kit-head [data-part="lang"] button[lang="ru"]');
    check("home bar signed out: the language switch changes the page", (await page.textContent("#signin-btn")) === "Войти" && (await page.evaluate(() => localStorage.getItem("delardi_lang"))) === "ru");
    await ctx.close();
  });

  await run("home news dialog", async () => {
    // the sign-in notice is the kit's dialog (ui/dialog.js kitDialog) with the kit's list (kitNewsBody), newest first
    const mk = (id, at, title) => ({ id, published_at: at, title: { en: title, ru: "" }, body: { en: "text " + id, ru: "" } });
    const w = world(); w.news = [mk(1, "2026-11-02T10:00:00Z", "Zz older"), mk(2, "2026-12-01T10:00:00Z", "Zz newer")];
    const { ctx, page } = await open(browser, w, "");
    await page.waitForSelector("#signin:not([hidden])");
    await signIn(page, "boss");
    await page.waitForSelector('[role="dialog"]');
    const d = await page.evaluate(() => { const n = document.querySelector('[role="dialog"]');
      return { kit: n.classList.contains("kit-dlg") && !!n.closest(".kit-dlg-wrap"), old: !!document.querySelector(".news-back, .news"), one: document.querySelectorAll('[role="dialog"]').length,
        items: [...n.querySelectorAll(".kit-news-item")].map((a) => a.querySelector(".kit-news-title").textContent + "/" + a.querySelector(".kit-news-date").textContent).join(","),
        primary: document.activeElement.classList.contains("primary") && document.activeElement.textContent }; });
    check("news: the sign-in notice is one kitDialog, the old dialog is gone", d.kit && !d.old && d.one === 1, d);
    check("news: the kit's list, newest first, with dates", d.items === "Zz newer/1 Dec 2026,Zz older/2 Nov 2026", d.items);
    check("news: focus on the kit's primary Got it", d.primary === "Got it", d.primary);
    await page.click(".kit-dlg-scrim", { position: { x: 5, y: 5 } });
    await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    await page.waitForTimeout(300);
    check("news: a tap beside the dialog closes it and counts as seen, with both ids", w.seen.length === 1 && w.seen[0].slice().sort().join() === "1,2", w.seen);
    await ctx.close();
  });

  for (const id of TOOLS) {
    await run("tool " + id, async () => {
      // signed out: to the home page, and back after signing in
      let w = world();
      let { ctx, page, errors } = await open(browser, w, dir(id) + "/");
      await atHome(page);
      await page.waitForSelector("#signin:not([hidden])");
      check(id + ": opened signed out, the person lands on the sign-in, and the tool asked its API nothing", w.toolCalls.length === 0 && !(await page.$("#gate-pass")), w.toolCalls.length);
      w.toolDelay = 1500;
      await Promise.all([page.waitForURL((u) => u.pathname === "/delardi-board/" + dir(id) + "/"), signIn(page, "boss")]);
      check(id + ": after signing in they are back in the tool", true);
      await page.waitForFunction(() => document.readyState === "complete");
      const tok = JSON.parse(await stored(page)).token;
      await page.waitForTimeout(500);
      check(id + ": the tool uses the shared session with its own API", w.toolCalls.length > 0 && w.toolCalls.every((c) => c.body.token === tok), w.toolCalls.slice(0, 2));
      check(id + ": it draws no passcode card of its own", !(await page.$("#gate-pass")) && !(await page.$("#gate")));
      check(id + ": the visit is logged once", w.calls.filter((c) => c.action === "open" && c.tool === dir(id) && c.token === tok).length === 1, w.calls);
      if (id === "sales") check("sales: the client panel's CRM session is the shared one", (await page.evaluate(() => (JSON.parse(sessionStorage.getItem("sales_crm_session") || "{}")).token)) === tok);
      // the tool's API refuses the session (it ended): signed out everywhere, sign in again
      await atHome(page);
      await page.waitForSelector("#signin:not([hidden])");
      check(id + ": a session the tool's API refuses ends at the sign-in, signed out here and on the server", (await stored(page)) === null && !w.sessions[tok] && w.calls.some((c) => c.action === "lock" && c.token === tok));
      check(id + ": no script errors on the way", errors.length === 0, errors.join(" | "));
      await ctx.close();
      // no access to this tool: back to the home page, told, still signed in
      w = world(); w.toolStatus = 403;
      const sd = seed(w, "boss"); w.tools["Zz Tessa Boss"][dir(id)] = false;
      ({ ctx, page } = await open(browser, w, dir(id) + "/", { seed: sd }));
      await atHome(page);
      await page.waitForSelector("#tools:not([hidden])");
      check(id + ": without access the person is sent back, told, and stays signed in", /do not have access/.test(await page.textContent("#notice")) && (await stored(page)) !== null && !w.calls.some((c) => c.action === "lock")
        && (await page.$eval('.tool[data-tool="' + dir(id) + '"]', (a) => a.classList.contains("off"))));
      await ctx.close();
    });
  }

  // An old last-touch time left behind by the tool must not lock a session signed in a moment ago (it used to send
  // the person round and round: sign in, locked for being idle, sign in).
  await run("stale idle", async () => {
    const old = String(Date.now() - 40 * 60000);
    for (const [id, key, local] of [["sales", "sales_last_active"], ["stock", "stock_last_active"], ["tasks", "tasks_last_active"], ["perf", "perf_last_active"], ["access", "access_last_active"],
      ["crm", "crm_last_active", true], ["catalogue", "cat_idle", true]]) {
      const w = world(); w.toolDelay = 2500;
      const sd = seed(w, "boss", Object.assign({ delardi_last_active: String(Date.now()) }, local ? { [key]: old } : {}));
      const { ctx, page } = await open(browser, w, dir(id) + "/", { seed: sd, tab: local ? null : { [key]: old }, touch: true, viewport: { width: 820, height: 1180 } });
      await page.waitForTimeout(900);
      const now = await page.evaluate(([k, l]) => Number((l ? localStorage : sessionStorage).getItem(k) || 0), [key, !!local]);
      check(id + ": an old idle time in the tab does not lock a fresh sign-in", new URL(page.url()).pathname === "/delardi-board/" + dir(id) + "/" && !w.calls.some((c) => c.action === "lock" || c.action === "me")
        && (await stored(page)) !== null && Date.now() - now < 60000 && w.toolCalls.length > 0, { url: page.url(), calls: w.calls.map((c) => c.action), now });
      await ctx.close();
    }
    // and the shared session left idle still locks
    const w = world();
    const { ctx, page } = await open(browser, w, "registry/", { seed: seed(w, "boss", { delardi_last_active: old }), touch: true, viewport: { width: 820, height: 1180 } });
    await atHome(page);
    await page.waitForSelector("#signin:not([hidden])");
    check("a shared session left idle on a touch device still ends at the sign-in", (await stored(page)) === null && w.toolCalls.length === 0);
    await ctx.close();
  });

  await run("other tabs", async () => {
    const w = world();
    const { ctx, page } = await open(browser, w, "registry/blank.html", { seed: seed(w, "rep") });
    await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__n = 0; window.__ok = kitHubAdopt('sales', 'sales_session', { active: () => { window.__n++; }, leaving: () => { sessionStorage.setItem('__left', 'kept'); } });" });
    check("adopt: the tool starts on the shared session", await page.evaluate(() => window.__ok === true && JSON.parse(sessionStorage.getItem("sales_session")).name === "Zz Rita Rep"));
    await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "delardi_last_active", newValue: String(Date.now()) })));
    check("someone using another tab counts as activity here, so this tab does not lock everyone for being idle", (await page.evaluate(() => window.__n)) === 1);
    await Promise.all([page.waitForURL((u) => u.pathname === "/delardi-board/"), page.evaluate(() => { localStorage.removeItem("delardi_session"); window.dispatchEvent(new StorageEvent("storage", { key: "delardi_session" })); })]);
    check("locked in another tab: the tool is told before the page leaves (the till sets its sale aside), then goes to the sign-in", (await page.evaluate(() => sessionStorage.getItem("__left"))) === "kept");
    await ctx.close();
  });

  await run("still here", async () => {
    // A fake clock: Date.now() moves by window.__skew minutes, so minutes can pass without waiting.
    const w = world();
    const sd = seed(w, "rep");
    const tok = JSON.parse(sd.delardi_session).token;
    const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
    const clock = (pg) => pg.evaluate(() => { if (!window.__real) { window.__real = Date.now.bind(Date); window.__skew = 0; Date.now = () => window.__real() + window.__skew * 60000; } });
    const key = (pg) => pg.keyboard.press("a");
    let asked = 0;                                   // touches the page sent, counted on the wire (also when nobody answers)
    const touches = () => asked;
    const sent = [];
    ctx.on("request", (rq) => { if (rq.url() === HUB && /"action":"touch"/.test(rq.postData() || "")) asked++; });
    page.on("request", (rq) => { if (/[?&]next=/.test(rq.url())) sent.push(rq.url()); });
    const navs = [];                                 // addresses the page was taken to, with their fragment (a request URL has none)
    page.on("framenavigated", (f) => { if (f === page.mainFrame() && /[?&]next=/.test(f.url())) navs.push(f.url()); });
    await clock(page);
    await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__ok = kitHubAdopt('stock', 'stock_session', { leaving: () => { sessionStorage.setItem('__left', 'kept'); } });" });
    check("still here: adopting the session is the server's last word, no touch is sent for it", touches() === 0, w.calls.map((c) => c.action));
    // a second tab of the same browser adopts the session at minute 0, before the first tab's touch
    const page2 = await ctx.newPage();
    await page2.goto(BASE + "inventory/blank.html?season=off");
    await clock(page2);
    await page2.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__ok = kitHubAdopt('stock', 'stock_session', {});" });
    await page.evaluate(() => { window.__skew = 4; });
    await key(page); await page.waitForTimeout(150);
    check("still here: input 4 minutes after the last word sends nothing", touches() === 0);
    await page.evaluate(() => { window.__skew = 6; });
    await key(page); await page.waitForFunction(() => true); await page.waitForTimeout(250);
    check("still here: input 6 minutes after sends exactly one touch, with the token", touches() === 1 && w.calls.find((c) => c.action === "touch").token === tok, [asked, w.calls.map((c) => c.action)]);
    await page.evaluate(() => { window.__skew = 6.5; });
    await key(page); await page.waitForTimeout(150);
    check("still here: more input right after sends no second one", touches() === 1);
    // the second tab knows only minute 0 itself: the touch at minute 6 is known to it only through the shared time
    await page2.evaluate(() => { window.__skew = 9; });
    await key(page2); await page2.waitForTimeout(250);
    check("still here: a second tab (adopted at minute 0) does not send its own at minute 9: the touch time is shared", touches() === 1, touches());
    await page2.close();
    // answers that change nothing
    const calm = async (label, setup, skew) => {
      setup();
      await page.evaluate((m) => { window.__skew = m; }, skew);
      const before = touches();
      await key(page); await page.waitForTimeout(250);
      check("still here: " + label + " changes nothing", touches() === before + 1 && new URL(page.url()).pathname === "/delardi-board/inventory/blank.html" && !!(await stored(page)) && sent.length === 0, { t: touches() - before, url: page.url() });
    };
    await calm("no connection", () => { w.hubDown = true; }, 12);
    w.hubDown = false;
    await calm("400 from an older service that does not know touch", () => { w.touchStatus = 400; }, 18);
    await calm("403", () => { w.touchStatus = 403; }, 24);
    await calm("429", () => { w.touchStatus = 429; }, 30);
    await calm("500", () => { w.touchStatus = 500; }, 36);
    w.touchStatus = 0;
    // the server says the session is over: signed out here, to the home page with the place
    await page.evaluate(() => { location.hash = "#/piece/zz1"; });
    delete w.sessions[tok];
    await page.evaluate(() => { window.__skew = 42; });
    await key(page);
    await page.waitForURL((u) => u.pathname === "/delardi-board/", { timeout: 5000 }).catch(() => {});
    check("still here: a 401 ends the session and goes to the home page with the tool and the place", sent.length === 1 && sent[0] === BASE + "?next=stock&why=ended" && navs[0] === BASE + "?next=stock&why=ended#at=%23%2Fpiece%2Fzz1", [sent, navs]);
    check("still here: a 401 clears the shared session and the tool's own is told it is leaving", (await stored(page)) === null && (await page.evaluate(() => sessionStorage.getItem("__left"))) === "kept");
    await ctx.close();
  });

  await run("idle all devices", async () => {
    // Every device: 30 minutes without input in any tab of this browser covers the page and hands over to the home page
    // with the place (a touch device keeps its stricter 15). A fake clock moves Date.now(); the check is run by the
    // visibilitychange the browser sends when a tab comes back to the front (timers sleep in background tabs).
    const clock = (pg) => pg.evaluate(() => { if (!window.__real) { window.__real = Date.now.bind(Date); window.__skew = 0; Date.now = () => window.__real() + window.__skew * 60000; } });
    const adopt = (pg, tool) => pg.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__ok = kitHubAdopt('" + tool + "', '" + tool + "_session', { leaving: () => { sessionStorage.setItem('__left', 'kept'); } });" });
    const back = (pg, m) => pg.evaluate((n) => { window.__skew = n; document.dispatchEvent(new Event("visibilitychange")); }, m);
    const watch = (pg) => { const navs = []; pg.on("framenavigated", (f) => { if (f === pg.mainFrame() && /[?&]next=/.test(f.url())) navs.push(f.url()); }); return navs; };
    const covered = (pg) => pg.evaluate(() => !!document.getElementById("hub-cover"));
    const tabOf = async (ctx, w, tool) => { const pg = await ctx.newPage(); await pg.goto(BASE + dir(tool) + "/blank.html?season=off"); await clock(pg); await adopt(pg, tool); return pg; };

    // desktop: input at minute 0; minute 29 nothing; minute 31 covered and on its way, with the tool and the place
    {
      const w = world(), sd = seed(w, "rep");
      const tok = JSON.parse(sd.delardi_session).token;
      const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
      const navs = watch(page);
      await clock(page); await adopt(page, "stock");
      await page.evaluate(() => { location.hash = "#/piece/zz1"; });
      await page.keyboard.press("a");
      await back(page, 29); await page.waitForTimeout(250);
      check("30 minutes idle (desktop): minute 29 changes nothing", !(await covered(page)) && navs.length === 0 && !!(await stored(page)));
      await back(page, 31);
      await page.waitForURL((u) => u.pathname === "/delardi-board/", { timeout: 5000 }).catch(() => {});
      check("30 minutes idle (desktop): minute 31 hands over to the home page with the tool and the place", navs[0] === BASE + "?next=stock&why=idle#at=%23%2Fpiece%2Fzz1", navs);
      check("30 minutes idle (desktop): the shared session is ended here and the tool is told it is leaving", (await stored(page)) === null && (await page.evaluate(() => sessionStorage.getItem("__left"))) === "kept" && w.calls.some((c) => c.action === "lock" && c.token === tok), w.calls.map((c) => c.action));
      await ctx.close();
    }
    // the cover is on screen in the same moment (before the home page has loaded)
    {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
      await clock(page); await adopt(page, "stock");
      const at = await page.evaluate(() => { window.__skew = 31; document.dispatchEvent(new Event("visibilitychange")); return !!document.getElementById("hub-cover"); });
      check("30 minutes idle: the page is covered at once", at === true);
      await ctx.close();
    }
    // another tab of the same browser is used at minute 20: this tab stays open until minute 50
    {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
      const navs = watch(page);
      await clock(page); await adopt(page, "stock");
      const page2 = await tabOf(ctx, w, "stock");
      await page2.evaluate(() => { window.__skew = 20; });
      await page2.keyboard.press("a"); await page2.waitForTimeout(150);
      await back(page, 49); await page.waitForTimeout(250);
      check("30 minutes idle: input in another tab at minute 20 keeps this tab open at minute 49", !(await covered(page)) && navs.length === 0 && !!(await stored(page)));
      await back(page, 51);
      await page.waitForURL((u) => u.pathname === "/delardi-board/", { timeout: 5000 }).catch(() => {});
      check("30 minutes idle: and it hands over at minute 51", navs.length === 1 && navs[0].startsWith(BASE + "?next=stock&why=idle"), navs);
      await ctx.close();
    }
    // a touch device keeps its 15 minutes
    {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd, touch: true, viewport: { width: 390, height: 780 } });
      const navs = watch(page);
      await clock(page); await adopt(page, "stock");
      await back(page, 14); await page.waitForTimeout(250);
      check("touch device: minute 14 changes nothing", !(await covered(page)) && navs.length === 0);
      await back(page, 16);
      await page.waitForURL((u) => u.pathname === "/delardi-board/", { timeout: 5000 }).catch(() => {});
      check("touch device: minute 16 hands over (the 15 minutes stay)", navs.length === 1 && navs[0].startsWith(BASE + "?next=stock&why=idle"), navs);
      await ctx.close();
    }
    // the check also runs on its own timer, every 30 seconds
    {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
      await clock(page);
      await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__ints = []; { const si = window.setInterval; window.setInterval = function (f, ms) { window.__ints.push(ms); return si.apply(window, arguments); }; }\nwindow.__ok = kitHubAdopt('stock', 'stock_session', {});" });
      check("30 minutes idle: kitHubAdopt starts a timer that looks every 30 seconds", (await page.evaluate(() => window.__ints)).includes(30000), await page.evaluate(() => window.__ints));
      await ctx.close();
    }
  });

  await run("still here future stamp", async () => {
    // a last-touch time in the future (the clock was ahead, then corrected) counts as no value
    const w = world(); const sd = seed(w, "rep");
    const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
    let asked = 0;
    ctx.on("request", (rq) => { if (rq.url() === HUB && /"action":"touch"/.test(rq.postData() || "")) asked++; });
    await page.evaluate(() => { window.__real = Date.now.bind(Date); window.__skew = 0; Date.now = () => window.__real() + window.__skew * 60000; });
    await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__ok = kitHubAdopt('stock', 'stock_session', {});" });
    await page.evaluate(() => { localStorage.setItem("delardi_last_touch", String(Date.now() + 3600e3)); kitHubTouchAt = Date.now() + 3600e3; window.__skew = 6; });
    await page.keyboard.press("a"); await page.waitForTimeout(250);
    check("still here: a stored touch time in the future counts as stale, so the signal is still sent", asked === 1, asked);
    await ctx.close();
  });

  // The home page is covered by the same two mechanisms as the tools: it counts as activity and it signs out after the
  // idle limit. It does so in its OWN signed-out view (no hand-over: there is nowhere to go).
  await run("home still here and idle", async () => {
    const clock = (pg) => pg.evaluate(() => { if (!window.__real) { window.__real = Date.now.bind(Date); window.__skew = 0; Date.now = () => window.__real() + window.__skew * 60000; } });
    const skew = (pg, m) => pg.evaluate((n) => { window.__skew = n; }, m);
    const back = (pg, m) => pg.evaluate((n) => { window.__skew = n; document.dispatchEvent(new Event("visibilitychange")); }, m);
    const wire = (ctx, page) => {
      const c = { touch: 0, nav: [] };
      ctx.on("request", (rq) => { if (rq.url() === HUB && /"action":"touch"/.test(rq.postData() || "")) c.touch++; });
      page.on("framenavigated", (f) => { if (f === page.mainFrame()) c.nav.push(f.url()); });
      return c;
    };
    const out = async (page) => (await vis(page, "#signin")) && !(await vis(page, "#tools"));

    // A: input on the signed-in home page is activity, with one "still here" per 5 minutes
    {
      const w = world(), sd = seed(w, "rep");
      const tok = JSON.parse(sd.delardi_session).token;
      const { ctx, page } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])");
      const c = wire(ctx, page);
      await clock(page);
      await skew(page, 4); await page.keyboard.press("a"); await page.waitForTimeout(150);
      check("home still here: input 4 minutes after the page was opened sends nothing", c.touch === 0, c.touch);
      await skew(page, 6); await page.mouse.click(5, 5); await page.waitForTimeout(250);
      check("home still here: a click 6 minutes after sends exactly one touch, with the token", c.touch === 1 && w.calls.find((x) => x.action === "touch").token === tok, [c.touch, w.calls.map((x) => x.action)]);
      const t1 = await page.evaluate(() => localStorage.getItem("delardi_last_touch"));
      await skew(page, 7); await page.keyboard.press("a"); await page.waitForTimeout(150);
      check("home still here: more input right after sends no second one, and the shared touch time is written", c.touch === 1 && Number(t1) > 0, [c.touch, t1]);
      check("home still here: the shared last-activity time is updated by input", Math.abs(Number(await page.evaluate(() => localStorage.getItem("delardi_last_active"))) - (Date.now() + 7 * 60000)) < 60000);
      // a tool tab of the same browser has just sent the touch: the home page sends none of its own
      await page.evaluate(() => { localStorage.setItem("delardi_last_touch", String(Date.now())); });
      await skew(page, 11); await page.keyboard.press("a"); await page.waitForTimeout(150);
      check("home still here: a touch sent by another tab 4 minutes ago is shared, so none is sent", c.touch === 1, c.touch);
      await ctx.close();
    }
    // A: answers that change nothing; a 401 shows the home page's own signed-out view
    {
      const w = world(), sd = seed(w, "rep");
      const tok = JSON.parse(sd.delardi_session).token;
      const { ctx, page } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])");
      const c = wire(ctx, page);
      await clock(page);
      let m = 6;
      for (const [label, setup] of [["no connection", () => { w.hubDown = true; }], ["400", () => { w.touchStatus = 400; }], ["403", () => { w.touchStatus = 403; }], ["429", () => { w.touchStatus = 429; }], ["500", () => { w.touchStatus = 500; }]]) {
        setup(); await skew(page, m); const before = c.touch;
        await page.keyboard.press("a"); await page.waitForTimeout(250);
        check("home still here: " + label + " changes nothing", c.touch === before + 1 && (await vis(page, "#tools")) && !!(await stored(page)), { t: c.touch - before });
        w.hubDown = false; w.touchStatus = 0; m += 6;
      }
      delete w.sessions[tok];
      await skew(page, m); const navs0 = c.nav.length; const before = c.touch;
      await page.keyboard.press("a"); await page.waitForSelector("#signin:not([hidden])");
      check("home still here: a 401 shows the home page's own signed-out view with the session-ended notice", (await out(page)) && /session has ended/.test(await page.textContent("#notice")) && (await stored(page)) === null, await page.textContent("#notice"));
      check("home still here: a 401 does not redirect or reload the home page", c.nav.length === navs0 && new URL(page.url()).pathname === "/delardi-board/", c.nav);
      // C: nobody signed in: no touch, no idle sign-out
      const calls = w.calls.length;
      await skew(page, m + 60); await page.keyboard.press("a"); await page.keyboard.press("b"); await page.mouse.click(5, 5);
      await back(page, m + 90); await page.waitForTimeout(300);
      check("home signed out: input sends no touch, and the timers do nothing", c.touch === before + 1 && w.calls.length === calls && (await out(page)), { t: c.touch - before, n: w.calls.length - calls });
      await ctx.close();
    }
    // B: 30 minutes idle on a desk computer
    {
      const w = world(), sd = seed(w, "rep");
      const tok = JSON.parse(sd.delardi_session).token;
      const { ctx, page } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])");
      const c = wire(ctx, page);
      await clock(page);
      await skew(page, 20); await page.keyboard.press("a");
      await back(page, 49); await page.waitForTimeout(250);
      check("home idle (desktop): input at minute 20 keeps the page signed in at minute 49", (await vis(page, "#tools")) && !!(await stored(page)));
      await back(page, 51); await page.waitForSelector("#signin:not([hidden])");
      check("home idle (desktop): at minute 51 it is signed out in the page, with the 30 minute notice and no redirect", (await out(page)) && /30 minutes without use/.test(await page.textContent("#notice")) && c.nav.length === 0, [await page.textContent("#notice"), c.nav]);
      check("home idle (desktop): the session is ended on the server and in the browser", (await stored(page)) === null && w.calls.some((x) => x.action === "lock" && x.token === tok) && !w.sessions[tok], w.calls.map((x) => x.action));
      check("home idle (desktop): the sign-in field is ready", await page.evaluate(() => document.activeElement && document.activeElement.id === "pass"));
      await signIn(page, "rep"); await page.waitForSelector("#tools:not([hidden])");
      check("home idle (desktop): signing in again works and the notice is gone", (await page.textContent("#notice")) === "" && (await vis(page, "#tools")));
      await ctx.close();
    }
    // B: the 30 second timer itself runs the check, with no visibility change
    {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])");
      await page.evaluate(() => { window.__ints = []; });
      await page.evaluate(() => { localStorage.setItem("delardi_last_active", String(Date.now() - 31 * 60000)); });
      await page.waitForSelector("#signin:not([hidden])", { timeout: 36000 });
      check("home idle: the timer alone (every 30 seconds) signs out a page whose last activity is 31 minutes old", await out(page));
      await ctx.close();
    }
    // B: touch device keeps its 15 minutes
    {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "", { seed: sd, touch: true, viewport: { width: 390, height: 780 } });
      await page.waitForSelector("#tools:not([hidden])");
      await clock(page);
      await back(page, 14); await page.waitForTimeout(200);
      const still = await vis(page, "#tools");
      await back(page, 16); await page.waitForSelector("#signin:not([hidden])");
      check("home idle (touch): minute 14 nothing, minute 16 signed out with the 15 minute notice", still && /15 minutes without use/.test(await page.textContent("#notice")) && (await stored(page)) === null);
      await ctx.close();
    }
    // D: a last-activity stamp from days ago does not sign out a fresh sign-in, here or in a tool
    {
      const w = world();
      const { ctx, page } = await open(browser, w, "", { seed: { delardi_last_active: String(Date.now() - 3 * 86400e3) } });
      await page.waitForSelector("#signin:not([hidden])");
      await signIn(page, "boss"); await page.waitForSelector("#tools:not([hidden])");
      const stamp = Number(await page.evaluate(() => localStorage.getItem("delardi_last_active")));
      check("home sign-in: stamps the last-activity time (a stamp from days ago is replaced)", Date.now() - stamp < 60000, Date.now() - stamp);
      await back(page, 1); await page.waitForTimeout(200);
      check("home sign-in: the home page is still signed in right after", await vis(page, "#tools"));
      const navs = []; page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs.push(f.url()); });
      await page.goto(BASE + "inventory/blank.html?season=off");
      await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__ok = kitHubAdopt('stock', 'stock_session', {});" });
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await page.waitForTimeout(400);
      check("home sign-in then a tool: not covered, no hand-over", (await page.evaluate(() => window.__ok === true && !document.getElementById("hub-cover"))) && new URL(page.url()).pathname === "/delardi-board/inventory/blank.html" && !!(await stored(page)) && !w.calls.some((x) => x.action === "lock"), [page.url(), w.calls.map((x) => x.action)]);
      await ctx.close();
    }
  });

  // ---- Task 6: the device marker, the unread count, the reasons, scrolling as activity, the other tab's sign-in ----
  const HEX = "ab".repeat(32), HEX2 = "0123456789abcdef".repeat(4);
  const unlocks = (w) => w.calls.filter((c) => c.action === "unlock");
  const rest = async (page, code) => { await signIn(page, code); await page.waitForSelector("#tools:not([hidden])"); };

  await run("device marker", async () => {
    // a stored marker is sent with the passcode; a returned one is kept and sent next time
    let w = world(); w.deviceBack = HEX2;
    let { ctx, page, errors } = await open(browser, w, "", { seed: { delardi_device: HEX } });
    await page.waitForSelector("#signin:not([hidden])");
    await rest(page, "rep");
    check("marker: a stored marker goes with the passcode", unlocks(w)[0].device === HEX, unlocks(w)[0]);
    check("marker: the marker the service sends back is kept", (await page.evaluate(() => localStorage.getItem("delardi_device"))) === HEX2);
    await page.click(LOCK); await page.waitForSelector("#signin:not([hidden])");
    check("marker: Lock does not remove the marker", (await page.evaluate(() => localStorage.getItem("delardi_device"))) === HEX2);
    await rest(page, "rep");
    check("marker: the new one is sent at the next sign-in", unlocks(w)[1].device === HEX2, unlocks(w)[1]);
    const sess = await page.evaluate(() => [localStorage.getItem("delardi_session"), JSON.stringify(sessionStorage), location.href].join("|"));
    check("marker: never in the session object, sessionStorage or the address", !sess.includes(HEX2) && !sess.includes(HEX), sess.slice(0, 80));
    check("marker: sent only with the passcode, never with another call", w.calls.filter((c) => c.device !== undefined).every((c) => c.action === "unlock"));
    check("marker: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // nothing stored: no field, and a good one that comes back is kept
    w = world(); w.deviceBack = HEX;
    ({ ctx, page } = await open(browser, w, ""));
    await page.waitForSelector("#signin:not([hidden])");
    await rest(page, "rep");
    check("marker: none stored, none sent", !("device" in unlocks(w)[0]), unlocks(w)[0]);
    check("marker: the first one the service gives is kept", (await page.evaluate(() => localStorage.getItem("delardi_device"))) === HEX);
    await ctx.close();
    // bad values are neither sent nor stored
    for (const bad of ["zz", HEX.slice(1), HEX + "a", "g".repeat(64), "<b>"]) {
      w = world(); w.deviceBack = bad;
      ({ ctx, page } = await open(browser, w, "", { seed: { delardi_device: bad } }));
      await page.waitForSelector("#signin:not([hidden])");
      await rest(page, "rep");
      check("marker: a stored value that is not 64 hex characters is not sent (" + bad.slice(0, 8) + ")", !("device" in unlocks(w)[0]), unlocks(w)[0]);
      await ctx.close();
    }
    w = world(); w.deviceBack = "nothex";
    ({ ctx, page } = await open(browser, w, ""));
    await page.waitForSelector("#signin:not([hidden])"); await rest(page, "rep");
    check("marker: a bad value from the service is not stored", (await page.evaluate(() => localStorage.getItem("delardi_device"))) === null);
    await ctx.close();
    // upper case is accepted
    w = world(); const UP = HEX2.toUpperCase();
    ({ ctx, page } = await open(browser, w, "", { seed: { delardi_device: UP } }));
    await page.waitForSelector("#signin:not([hidden])"); await rest(page, "rep");
    check("marker: upper-case hex counts", unlocks(w)[0].device === UP);
    await ctx.close();
    // storage that throws for the marker: sign-in works, no error shown
    w = world(); w.deviceBack = HEX;
    ({ ctx, page, errors } = await open(browser, w, ""));
    await page.addInitScript(() => { const g = Storage.prototype.getItem, s = Storage.prototype.setItem; Storage.prototype.getItem = function (k) { if (k === "delardi_device") throw new Error("denied"); return g.apply(this, arguments); }; Storage.prototype.setItem = function (k, v) { if (k === "delardi_device") throw new Error("denied"); return s.apply(this, arguments); }; });
    await page.reload(); await page.waitForSelector("#signin:not([hidden])");
    await rest(page, "rep");
    check("marker: storage that refuses the marker: sign-in works, none sent, no error shown", !("device" in unlocks(w)[0]) && (await page.$eval("#signin-err", (n) => n.hidden)) && errors.length === 0, errors);
    await ctx.close();
    w = world(); w.deviceBack = HEX;
    ({ ctx, page, errors } = await open(browser, w, ""));
    await page.addInitScript(() => { Storage.prototype.getItem = function () { throw new Error("denied"); }; Storage.prototype.setItem = function () { throw new Error("denied"); }; Storage.prototype.removeItem = function () { throw new Error("denied"); }; });
    await page.reload(); await page.waitForSelector("#signin:not([hidden])");
    await rest(page, "rep");
    check("marker: private mode (all storage refused): sign-in still works", !("device" in unlocks(w)[0]) && errors.length === 0, errors);
    await ctx.close();
  });

  await run("notice badge", async () => {
    const badge = (page) => page.$eval('.tool[data-tool="access"] .badge', (n) => ({ t: n.textContent, l: n.getAttribute("aria-label"), h: n.hidden })).catch(() => null);
    const none = async (page) => { const b = await badge(page); return !b || b.h; };
    for (const [u, text, en, ru] of [[3, "3", "3 unread notices", "Непрочитанных уведомлений: 3"], [1, "1", "1 unread notice", "Непрочитанных уведомлений: 1"], [99, "99", "99 unread notices", "Непрочитанных уведомлений: 99"], [100, "99+", "More than 99 unread notices", "Непрочитанных уведомлений: больше 99"], [2500, "99+", "More than 99 unread notices", "Непрочитанных уведомлений: больше 99"]]) {
      const w = world(); w.unread = u;
      let { ctx, page } = await open(browser, w, "");
      await page.waitForSelector("#signin:not([hidden])"); await rest(page, "boss");
      const b = await badge(page);
      check("badge: " + u + " unread shows " + text + " on the Access tile, labelled", b && !b.h && b.t === text && b.l === en, b);
      check("badge: only on the Access tile", (await page.$$(".tool .badge:not([hidden])")).length === 1);
      await page.reload(); await page.waitForSelector("#tools:not([hidden])");
      await page.waitForFunction(() => { const n = document.querySelector('.tool[data-tool="access"] .badge'); return n && !n.hidden; });
      check("badge: also from the service's answer when the page is opened signed in", (await badge(page)).t === text);
      await ctx.close();
      ({ ctx, page } = await open(browser, w, "", { lang: "ru" }));
      await page.waitForSelector("#signin:not([hidden])"); await rest(page, "boss");
      check("RU badge: " + u + " → «" + ru + "»", (await badge(page)).l === ru, await badge(page));
      await ctx.close();
    }
    for (const [label, u] of [["0", 0], ["missing", undefined], ["a word", "many"], ["negative", -2], ["a fraction", 2.5], ["null", null]]) {
      const w = world(); w.unread = u;
      const { ctx, page } = await open(browser, w, "");
      await page.waitForSelector("#signin:not([hidden])"); await rest(page, "boss");
      check("badge: " + label + " shows none", await none(page), await badge(page));
      await ctx.close();
    }
    // a person who is not an administrator sees the Access tile greyed, without the count, even if one came
    const w = world(); w.unread = 4;
    const { ctx, page } = await open(browser, w, "");
    await page.waitForSelector("#signin:not([hidden])"); await rest(page, "rep");
    check("badge: a person without the right to open Access sees none", (await page.$eval('.tool[data-tool="access"]', (a) => a.classList.contains("off"))) && (await page.$$(".tool .badge:not([hidden])")).length === 0);
    await ctx.close();
  });

  await run("home reasons", async () => {
    const w = world();
    const note = async (page) => page.$eval("#notice", (n) => (n.hidden ? "" : n.textContent));
    let { ctx, page } = await open(browser, w, "?next=stock&why=idle");
    await page.waitForSelector("#signin:not([hidden])");
    check("why=idle (desktop): «Locked after 30 minutes without use.»", (await note(page)) === "Locked after 30 minutes without use.", await note(page));
    check("why=idle: the address is tidied", !page.url().includes("why="), page.url());
    await ctx.close();
    ({ ctx, page } = await open(browser, w, "?why=idle", { touch: true, viewport: { width: 390, height: 780 } }));
    await page.waitForSelector("#signin:not([hidden])");
    check("why=idle (touch device): the 15-minute sentence", (await note(page)) === "Locked after 15 minutes without use.", await note(page));
    await ctx.close();
    ({ ctx, page } = await open(browser, w, "?why=ended"));
    await page.waitForSelector("#signin:not([hidden])");
    check("why=ended: «Your session has ended. Sign in again.»", (await note(page)) === "Your session has ended. Sign in again.", await note(page));
    await ctx.close();
    ({ ctx, page } = await open(browser, w, "?why=idle", { lang: "ru" }));
    await page.waitForSelector("#signin:not([hidden])");
    check("RU why=idle: «Заблокировано: 30 минут без действий.»", (await note(page)) === "Заблокировано: 30 минут без действий.", await note(page));
    await ctx.close();
    ({ ctx, page } = await open(browser, w, "?why=ended", { lang: "ru" }));
    await page.waitForSelector("#signin:not([hidden])");
    check("RU why=ended: «Сеанс завершён. Войдите снова.»", (await note(page)) === "Сеанс завершён. Войдите снова.", await note(page));
    await ctx.close();
    for (const bad of ["why=idles", "why=Idle", "why=idle30", "why=new_passcode", "why=toString"]) {
      ({ ctx, page } = await open(browser, w, "?" + bad));
      await page.waitForSelector("#signin:not([hidden])");
      check("unknown flag (" + bad + "): nothing is shown", (await note(page)) === "", await note(page));
      await ctx.close();
    }
    // the shared code's list
    ({ ctx, page } = await open(browser, w, "access/blank.html"));
    await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__q = (why) => kitHubNext('stock', why);" });
    const q = await page.evaluate(() => [window.__q("idle"), window.__q("ended"), window.__q("passcode"), window.__q("lock")]);
    check("hub.js: idle and ended are in the fixed list", q.join("|") === "next=stock&why=idle|next=stock&why=ended|next=stock&why=passcode|next=stock", q.join("|"));
    await ctx.close();
  });

  await run("scrolling is activity", async () => {
    const clock = (pg) => pg.evaluate(() => { if (!window.__real) { window.__real = Date.now.bind(Date); window.__skew = 0; Date.now = () => window.__real() + window.__skew * 60000; } });
    const adopt = (pg) => pg.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__ok = kitHubAdopt('stock', 'stock_session', {});" });
    const back = (pg, m) => pg.evaluate((n) => { window.__skew = n; document.dispatchEvent(new Event("visibilitychange")); }, m);
    const kinds = {
      wheel: (pg) => pg.evaluate(() => document.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, bubbles: true }))),
      touchmove: (pg) => pg.evaluate(() => document.body.dispatchEvent(new Event("touchmove", { bubbles: true }))),
      "scroll inside an inner box": (pg) => pg.evaluate(() => { const d = document.createElement("div"); d.id = "inner"; d.style.cssText = "height:50px;overflow:auto"; d.innerHTML = "<div style='height:500px'></div>"; document.body.appendChild(d); d.scrollTop = 100; }).then(() => pg.waitForTimeout(150)),
    };
    for (const k of Object.keys(kinds)) {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
      const navs = []; page.on("framenavigated", (f) => { if (f === page.mainFrame() && /[?&]next=/.test(f.url())) navs.push(f.url()); });
      await clock(page); await adopt(page);
      await page.evaluate(() => { window.__skew = 29; });
      await kinds[k](page);
      await back(page, 31); await page.waitForTimeout(300);
      check("activity (tool page): " + k + " at minute 29 keeps the page open at minute 31", navs.length === 0 && !!(await stored(page)), navs);
      await back(page, 61); await page.waitForURL((u) => u.pathname === "/delardi-board/", { timeout: 5000 }).catch(() => {});
      check("activity (tool page): " + k + " is not a permanent pass: idle again, it ends", navs.length === 1 && /why=idle/.test(navs[0]), navs);
      await ctx.close();
    }
    // the same on the home page
    for (const k of Object.keys(kinds)) {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])");
      await clock(page);
      await page.evaluate(() => { window.__skew = 29; });
      await kinds[k](page);
      await back(page, 31); await page.waitForTimeout(300);
      check("activity (home page): " + k + " at minute 29 keeps the page signed in at minute 31", (await vis(page, "#tools")) && !!(await stored(page)));
      await ctx.close();
    }
    // and without it the same timing does end the session (the check above is not vacuous)
    {
      const w = world(), sd = seed(w, "rep");
      const { ctx, page } = await open(browser, w, "", { seed: sd });
      await page.waitForSelector("#tools:not([hidden])"); await clock(page);
      await back(page, 31); await page.waitForSelector("#signin:not([hidden])");
      check("activity (home page): with no input the same timing signs out", (await stored(page)) === null);
      await ctx.close();
    }
  });

  await run("home other tab forgets next", async () => {
    const w = world();
    const { ctx, page } = await open(browser, w, "?next=sales#at=%23%2Fpiece%2Fzz1");
    await page.waitForSelector("#signin:not([hidden])");
    const page2 = await ctx.newPage();
    await page2.goto(BASE + "?season=off"); await page2.waitForSelector("#signin:not([hidden])");
    await signIn(page2, "rep"); await page2.waitForSelector("#tools:not([hidden])");
    await page.waitForSelector("#tools:not([hidden])");
    check("other tab signs in: this tab shows the tools and does not move", new URL(page.url()).pathname === "/delardi-board/");
    await page.click(LOCK); await page.waitForSelector("#signin:not([hidden])");
    await signIn(page, "rep"); await page.waitForSelector("#tools:not([hidden])");
    await page.waitForTimeout(400);
    check("other tab signed in: this tab forgot its next and at, so its own sign-in stays here", new URL(page.url()).pathname === "/delardi-board/" && (await vis(page, "#tools")), page.url());
    await ctx.close();
    // the other tab signs out: same
    const w2 = world();
    const c2 = await open(browser, w2, "?next=crm#at=%23%2Fx");
    await c2.page.waitForSelector("#signin:not([hidden])");
    const p2 = await c2.ctx.newPage(); await p2.goto(BASE + "?season=off"); await p2.waitForSelector("#signin:not([hidden])");
    await signIn(p2, "boss"); await p2.waitForSelector("#tools:not([hidden])");
    await c2.page.waitForSelector("#tools:not([hidden])");
    await p2.click(LOCK); await c2.page.waitForSelector("#signin:not([hidden])");
    await signIn(c2.page, "boss"); await c2.page.waitForSelector("#tools:not([hidden])"); await c2.page.waitForTimeout(400);
    check("other tab signed out: this tab stays on the home page after its own sign-in", new URL(c2.page.url()).pathname === "/delardi-board/", c2.page.url());
    await c2.ctx.close();
  });

  await run("gate ended reason", async () => {
    // the gate's `me` call is refused (401): the server ended the session, so the home page is told why=ended
    // (the gate is called with the tool's id, as every tool page does: hub.js alone here, without the registry to resolve an old label)
    const go = async (setup, why) => {
      const w = world(), sd = seed(w, "boss");
      setup(w, JSON.parse(sd.delardi_session).token);
      const { ctx, page } = await open(browser, w, "inventory/blank.html", { seed: sd });
      const navs = []; page.on("framenavigated", (f) => { if (f === page.mainFrame() && /[?&]next=/.test(f.url())) navs.push(f.url()); });
      await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nwindow.__r = kitHubGate('inventory'" + (why ? ", '" + why + "'" : "") + ");" });
      await page.waitForURL((u) => u.pathname === "/delardi-board/", { timeout: 5000 }).catch(() => {});
      await ctx.close();
      return navs[0];
    };
    check("gate: a 401 from `me` hands over with why=ended", (await go((w, t) => { delete w.sessions[t]; })) === BASE + "?next=inventory&why=ended");
    check("gate: a 401 from `me` is ended even when the tool passes another flag", (await go((w, t) => { delete w.sessions[t]; }, "passcode")) === BASE + "?next=inventory&why=ended");
    check("gate: a session still valid on the server keeps the tool's own flag", (await go(() => {}, "passcode")) === BASE + "?next=inventory&why=passcode");
    check("gate: a valid session and no flag adds none", (await go(() => {})) === BASE + "?next=inventory");
  });

  // The gate asks the home page's service who this is. Only its 401, or the tool's own service refusing a session that is good
  // there, ends the session; a server that fails says nothing about the person: they stay signed in and the home page opens.
  // navs: every page the browser goes to after the first, so that a round trip is seen.
  const gateAt = async (w, sd, call, opts) => {
    const o = await open(browser, w, "inventory/blank.html#/piece/zz1", Object.assign({ seed: sd }, opts));
    const navs = []; o.page.on("framenavigated", (f) => { if (f === o.page.mainFrame()) navs.push(f.url().replace(BASE, "/")); });
    await o.page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\nkitHubAdopt('inventory', 'stock_session', {});" + call }).catch(() => {});   // it may leave at once
    return Object.assign(o, { navs });
  };
  const GATE = "kitHubGate('inventory');", did = (w, a) => w.calls.filter((c) => c.action === a).length;
  await run("gate server fault", async () => {
    for (const how of [500, 503, 429, 403, 400, "page", "null"]) {
      const w = world(), sd = seed(w, "boss");
      w.net = { me: Array(9).fill(how) };
      const { ctx, page, errors, navs } = await gateAt(w, sd, GATE);
      await atHome(page).catch(() => {}); const told = await saysSoon(page, EN_SERVER);
      check("gate, the server fails (" + how + "): the home page opens, says that the server did not answer, and offers Try again", told && (await vis(page, "#again")) && (await vis(page, "#tools")) && !(await vis(page, "#signin")), { says: await said(page).catch(() => "-"), at: page.url() });
      check("gate, the server fails (" + how + "): the session of all tools stays, here and on the server", (await stored(page)) === sd.delardi_session && did(w, "lock") === 0 && Object.keys(w.sessions).length === 1, did(w, "lock"));
      w.net = {}; await page.click("#again", { timeout: 1500 }).catch(() => {}); await page.waitForTimeout(400);
      check("gate, the server fails (" + how + "): one way to the home page and no way back by itself, also after Try again", navs.join() === "/" && page.url() === BASE && (await said(page)) === "" && (await vis(page, "#tools")), navs);
      check("gate, the server fails (" + how + "): no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // no line: as before
    const w = world(), sd = seed(w, "boss"); w.net = { me: ["abort", "abort"] };
    const { ctx, page } = await gateAt(w, sd, GATE); await atHome(page);
    check("gate, no line: the home page says so, the session stays", (await saysSoon(page, EN_LINE)) && (await stored(page)) === sd.delardi_session && did(w, "lock") === 0);
    await ctx.close();
  });
  // A server that takes the question and never answers: 20 seconds, then the home page opens as without a line.
  await run("gate waits 20 seconds", async () => {
    const sameOne = async (page, sd) => (JSON.parse((await stored(page)) || "{}").token || "-") === JSON.parse(sd.delardi_session).token;
    const pressed = (w, page) => page.waitForFunction(() => typeof kitHubAsking !== "undefined" && kitHubAsking && !!document.getElementById("hub-cover")).then(() => page.waitForTimeout(150));
    {
      const w = world(), sd = seed(w, "boss"); w.net = { me: ["hang"] };
      const { ctx, page, navs, errors } = await gateAt(w, sd, GATE, { clock: true }); await pressed(w, page);
      await page.clock.fastForward(19000); await page.waitForTimeout(250);
      check("gate, no answer: after 19 seconds it still waits, the page covered", navs.length === 0 && did(w, "me") === 1 && !!(await page.$("#hub-cover")), navs);
      await page.clock.fastForward(1500); await atHome(page).catch(() => {}); await page.waitForSelector("#tools:not([hidden])", { timeout: 2500 }).catch(() => {});
      check("gate, no answer: after 20 seconds the home page opens, the session of all tools kept, here and on the server", navs.join() === "/" && (await sameOne(page, sd)) && did(w, "lock") === 0 && Object.keys(w.sessions).length === 1 && (await vis(page, "#tools")), { navs, locks: did(w, "lock") });
      check("gate, no answer: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    {
      // the answer comes after the page has gone on: it changes nothing (a 401 then: the home page asks for itself)
      const w = world(), sd = seed(w, "boss"); w.net = { me: ["hold"] };
      const { ctx, page, navs } = await gateAt(w, sd, GATE, { clock: true }); await pressed(w, page);
      await page.route(BASE, async (r) => { await new Promise((ok) => setTimeout(ok, 600)); return r.fallback(); });   // the way there takes a moment
      await page.clock.fastForward(20500); (w.held || []).forEach((go) => go());
      await atHome(page).catch(() => {}); await page.waitForTimeout(400);
      check("gate, the answer comes just after the 20 seconds: one way to the home page, nothing locked, the session stays", navs.join() === "/" && did(w, "lock") === 0 && (await sameOne(page, sd)), { navs, locks: did(w, "lock") });
      await ctx.close();
    }
    {
      // the server knows the session, the tool's own service refused it: it ends, also when the server never answers the lock
      const w = world(), sd = seed(w, "boss"); w.net = { lock: ["hang"] };
      const { ctx, page, navs } = await gateAt(w, sd, GATE, { clock: true });
      await page.waitForFunction(() => !!document.getElementById("hub-cover")); await page.waitForTimeout(300);
      await page.clock.fastForward(20500); await atHome(page).catch(() => {});
      check("gate, refused by the tool and the lock is never answered: signed out here after 20 seconds, the place kept", navs[0] === "/?next=inventory#at=%23%2Fpiece%2Fzz1" && (await page.waitForSelector("#signin:not([hidden])", { timeout: 2500 }).then(() => true, () => false)), navs);
      await ctx.close();
    }
  });
  await run("gate no circle", async () => {
    // the tool's own service refuses the session and the home page's service fails now and then: at most one hop, whatever the order
    const F = 500, Y = null, turns = [["fails always", Array(30).fill(F)], ["fails, answers, fails, …", Array(30).fill(0).map((_, i) => (i % 2 ? Y : F))], ["answers, fails, answers, …", Array(30).fill(0).map((_, i) => (i % 2 ? F : Y))]];
    for (const [what, plan] of turns) for (const from of ["the tool", "the home page"]) {
      const w = world(), sd = seed(w, "boss"); w.net = { me: plan.slice() };
      const { ctx, page } = await open(browser, w, "blank.html", { seed: sd });
      const navs = []; page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs.push(f.url().replace(BASE, "/").replace(/[?&]season=off/, "")); });
      await page.goto(BASE + (from === "the tool" ? "crm/" : "?next=crm#at=%23%2Fclient%2Fzz1")); await page.waitForTimeout(2500);
      const n = navs.length; await page.waitForTimeout(700);
      const hops = navs.filter((u, i) => i && (/^\/crm/.test(u) !== /^\/crm/.test(navs[i - 1]))).length;
      check("no circle, the server " + what + ", opened from " + from + ": at most one way there and one back, then it rests", navs.length === n && hops <= (from === "the tool" ? 1 : 2) && new URL(page.url()).pathname === "/delardi-board/", navs);
      await ctx.close();
    }
  });
  for (const id of TOOLS) await run("gate in " + id, async () => {
    // the real page: its own service refuses, the home page's fails. (A page that was not built again with ui/hub.js fails here.)
    const w = world(), sd = seed(w, "boss"); w.net = { me: Array(9).fill(500) };
    const { ctx, page, errors } = await open(browser, w, dir(id) + "/", { seed: sd });
    check(id + ": refused by its own service while the server fails: the home page says so, the session stays", (await atHome(page).then(() => saysSoon(page, EN_SERVER))) && (await vis(page, "#again")) && (await stored(page)) === sd.delardi_session && did(w, "lock") === 0, { at: page.url(), locks: did(w, "lock") });
    check(id + ": the same, no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // Lock pressed in the tool ends the session here, whatever the server says or does not say
    const w2 = world(), s2 = seed(w2, "boss"); w2.net = { me: "abort", lock: "abort" }; w2.toolDelay = 6000;
    const o = await open(browser, w2, dir(id) + "/", { seed: s2 }); await o.page.waitForTimeout(150);
    await o.page.evaluate("lockNow()").catch(() => {}); await atHome(o.page);
    check(id + ": Lock without a line: signed out here, at the sign-in", await o.page.waitForSelector("#signin:not([hidden])", { timeout: 2500 }).then(() => true, () => false) && (await stored(o.page)) === null, { at: o.page.url() });
    await o.ctx.close();
  });
  for (const id of TOOLS) for (const how of [500, 429, 503, "abort"]) await run("start in " + id + " " + how, async () => {
    // a tool whose own service has a short fault while the home page's service knows the session: that says nothing about the
    // person. The page stays, says why and offers Try again; nobody is asked who this is and nothing is locked.
    const w = world(), sd = seed(w, "boss"); w.toolStatus = how;
    const { ctx, page, errors } = await open(browser, w, dir(id) + "/", { seed: sd });
    const told = await page.waitForFunction((t) => { const m = document.querySelector("#app main"); return !!m && m.textContent.includes(t) && [...m.querySelectorAll("button")].some((b) => b.textContent === "Try again" && b.getClientRects().length); }, how === "abort" ? "No connection." : "Something went wrong on the server.", { timeout: 5000 }).then(() => true, () => false);
    await wait(page);
    check(id + ", its service answers " + how + " at the start: the page stays, with the reason and Try again", told && new URL(page.url()).pathname === "/delardi-board/" + dir(id) + "/" && !(await page.$("#hub-cover")), page.url());
    check(id + ", its service answers " + how + " at the start: signed in to every tool as before, nothing asked, nothing locked", (await stored(page)) === sd.delardi_session && did(w, "me") === 0 && did(w, "lock") === 0 && Object.keys(w.sessions).length === 1, w.calls.map((c) => c.action));
    check(id + ", its service answers " + how + " at the start: Lock and the menu are there", (await vis(page, LOCK)) && (await vis(page, ".kit-head .kit-burger")));
    await page.click(LOCK); await atHome(page);
    check(id + ", its service answers " + how + " at the start: and Lock signs out", await page.waitForSelector("#signin:not([hidden])", { timeout: 2500 }).then(() => true, () => false) && (await stored(page)) === null && did(w, "lock") === 1, { at: page.url(), locks: did(w, "lock") });
    check(id + ", its service answers " + how + " at the start: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  for (const id of ["sales", "stock", "crm", "catalogue"]) await run("start idle in " + id, async () => {
    // the page of a failed start is somebody's open session: an iPad left there locks after 15 minutes like any other page
    const w = world(), sd = seed(w, "boss"); w.toolStatus = 503;
    const { ctx, page } = await open(browser, w, dir(id) + "/", { seed: sd, touch: true, clock: true });
    await page.waitForSelector("#start-err"); const at = page.url();
    await page.clock.fastForward("14:00"); await wait(page);
    check(id + ", its start failed: 14 minutes on, still there, signed in", page.url() === at && !!(await page.$("#start-err")) && (await stored(page)) === sd.delardi_session, page.url());
    await page.clock.fastForward("02:00"); await atHome(page).catch(() => {});
    check(id + ", its start failed: after 15 minutes without a touch it is locked, everywhere", new URL(page.url()).pathname === "/delardi-board/" && (await stored(page)) === null && did(w, "lock") === 1, { at: page.url(), locks: did(w, "lock") });
    await ctx.close();
  });
  await run("gate and Lock", async () => {
    for (const how of [500, 403, "abort", "hang", "page", null]) {
      const w = world(), sd = seed(w, "boss"); w.net = { me: how, lock: how };
      const { ctx, page, navs } = await gateAt(w, sd, "kitHubNoPlace(); " + GATE);
      const out = await page.waitForSelector("#signin:not([hidden])", { timeout: 3000 }).then(() => true, () => false);
      check("Lock pressed in a tool (the server: " + (how || "answers") + "): signed out here at once, at the sign-in, the server is told, no place is carried", out && (await stored(page)) === null && did(w, "lock") === 1 && navs.join() === "/?next=inventory,/", { navs, locks: did(w, "lock") });
      await ctx.close();
    }
  });
  await run("gate one answer", async () => {
    // a tool may draw its locked page twice: it asks once, and the first answer counts
    {
      const w = world(), sd = seed(w, "boss"); w.net = { me: ["hold", 401] };
      const { ctx, page } = await gateAt(w, sd, GATE + GATE); await wait(page);
      check("the gate called twice asks once", did(w, "me") === 1, did(w, "me"));
      (w.held || []).forEach((go) => go()); await atHome(page);
      await ctx.close();
    }
    // somebody else signed in from another tab before the answer came: their session is neither cleared nor overwritten
    for (const [what, plan] of [["401", (w, r) => r.fulfill({ status: 401, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{}" })],
      ["no access", (w, r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ name: "Zz Rita Rep", expires_at: new Date(Date.now() + 8 * 3600e3).toISOString(), tools: { crm: true, inventory: false } }) })],
      ["yes", (w, r) => r.fallback()]]) {
      const w = world(), sd = seed(w, "rep");
      let go; const held = new Promise((yes) => { go = yes; });
      const o = await open(browser, w, "inventory/blank.html", { seed: sd }); let first = true;
      await o.ctx.route(HUB, async (r) => { if (JSON.parse(r.request().postData() || "{}").action !== "me" || !first) return r.fallback(); first = false; await held; return plan(w, r); });
      await o.page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, "ui/hub.js"), "utf8") + "\n" + GATE }); await wait(o.page);
      const [, d] = hub(w, { action: "unlock", passcode: "boss" }), other = JSON.stringify({ token: d.token, name: d.name, expires_at: d.expires_at, tools: d.tools });
      await o.page.evaluate((v) => localStorage.setItem("delardi_session", v), other);
      go(); await atHome(o.page); await o.page.waitForSelector("#tools:not([hidden])", { timeout: 2500 }).catch(() => {});
      check("a late " + what + " for the session before: the person who signed in meanwhile stays signed in", JSON.parse((await stored(o.page)) || "{}").token === d.token && !!w.sessions[d.token] && (await vis(o.page, "#tools")) && (await o.page.textContent(WHO)) === "Zz Tessa Boss", await stored(o.page));
      await o.ctx.close();
    }
  });

  // The session is over while a question of the kit is open (6.2, GPT review P3): the cover takes the taps, the question
  // goes as Cancel, and the tool was told first. → the names of the checks that failed, for the changed copy.
  const endOver = async (edit) => {
    const bad = [], ok = (name, yes, got) => { if (!yes) bad.push(name); if (!edit) check("ended over a question: " + name, yes, got); };
    const w = world(), sd = seed(w, "rep");
    const { ctx, page, errors } = await open(browser, w, "inventory/blank.html", { seed: sd, viewport: { width: 390, height: 844 }, touch: true });
    await ctx.route(/[?&]next=/, (r) => r.fulfill({ status: 204, body: "" }));   // the page stays to be looked at
    const text = (f) => fs.readFileSync(path.join(ROOT, f), "utf8"), hubJs = edit ? edit(text("ui/hub.js")) : text("ui/hub.js");
    const regJs = text("ui/registry.js").replace("/*__KIT_REGISTRY__*/[]", text("ui/registry.json"));
    await page.addStyleTag({ content: text("ui/kit.css") });
    await page.addScriptTag({ content: [hubJs, regJs].concat(["ui/layer.js", "ui/dialog.js", "ui/confirm.js", "ui/undo.js", "ui/unsaved.js", "ui/shell.js"].map(text)).join("\n")
      + "\nwindow.log = []; kitHubAdopt('stock', 'stock_session', { leaving: () => { log.push(kitDlgOpen() ? 'told while open' : 'told late'); } });" });
    const r = await page.evaluate(async () => {
      const said = kitConfirm({ title: "Zz cancel the sale?", ok: "Cancel it", danger: true, lang: "en" }).then((v) => { log.push("answer " + v); });
      const b = document.querySelector("[data-kit-ok]").getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      await new Promise((go) => setTimeout(go, 320));
      kitHubEnd("stock", "", "ended");
      const at = document.elementFromPoint(x, y), cover = document.getElementById("hub-cover");
      const out = { open: !!document.querySelector(".kit-dlg"), top: at === cover, inert: cover.inert };
      if (at) at.click();
      await Promise.race([said, new Promise((go) => setTimeout(go, 50))]);
      return Object.assign(out, { log: log.join() });
    });
    ok("the question is gone when the cover comes", !r.open, r);
    ok("the cover is on top and takes the tap", r.top && !r.inert, r);
    ok("the tool is told first (it sets its work aside), then the question goes as Cancel", r.log === "told while open,answer false", r);
    ok("no script errors", errors.length === 0, errors);
    await ctx.close();
    return bad;
  };
  await run("ended over a question", async () => {
    await endOver();
    const bad = await endOver((t) => { const a = "  if (typeof kitMenuClose === 'function') kitMenuClose();\n"; if (t.split(a).length !== 2) throw new Error("the edit expects kitMenuClose once in ui/hub.js"); return t.replace(a, ""); });
    check("changed copy, the question stays open under the cover: fails \"the question is gone when the cover comes\" first", bad[0] === "the question is gone when the cover comes", bad);
  });

  await run("menu", async () => {
    // the list is the registry (ui/registry.json); the stand-in session has only the ids, and the bar is opened with an old label (sales)
    const REG = JSON.parse(fs.readFileSync(path.join(ROOT, "ui/registry.json"), "utf8"));
    const regJs = fs.readFileSync(path.join(ROOT, "ui/registry.js"), "utf8").replace("/*__KIT_REGISTRY__*/[]", JSON.stringify(REG));
    const w = world();
    const { ctx, page } = await open(browser, w, "blank.html", { seed: seed(w, "rep") });
    // the Tools part of the kit's menu (ui/shell.js), as the bar of the tool id opens it; a greyed entry's name without its spoken "no access"
    await page.addScriptTag({ content: ["ui/hub.js", null, "ui/layer.js", "ui/dialog.js", "ui/shell.js"].map((f) => (f ? fs.readFileSync(path.join(ROOT, f), "utf8") : regJs)).join("\n")
      + "\nwindow.__menu = (id, lang) => { document.body.appendChild(kitHeader({ tool: id, lang })); kitShellOpen(); const out = [...document.querySelectorAll('#kit-menu [data-part=tools] li > *')].map((n) => n.tagName + ':' + n.firstChild.textContent + (n.getAttribute('aria-disabled') ? ':off' : '') + (n.getAttribute('aria-current') ? ':here' : '')).join('|'); kitMenuClose(); document.querySelector('header.kit-head').remove(); return out; };" });
    const off = { inventory: 1, performance: 1 };   // the rep's rights: stock and perf are false, access is false
    const want = (here) => REG.filter((t) => t.id !== "access").map((t) => (t.id === here ? "SPAN:" : off[t.id] ? "SPAN:" : "A:") + t.short.en + (t.id === here ? ":here" : off[t.id] ? ":off" : "")).join("|");
    const m = await page.evaluate(() => window.__menu("sales", "en"));
    check("Tools menu: tools without access are listed, greyed, and are not links; Access (hidden without the right) is not listed", m === want("registry"), m);
    const ask = () => page.evaluate(() => ["sales", "registry", "stock", "inventory", "perf", "performance", "crm"].map((l) => l + "=" + kitHubAllowed(l)).join(" "));
    const ALLOWED = "sales=true registry=true stock=false inventory=false perf=false performance=false crm=true";
    let a = await ask();
    check("kitHubAllowed: a session with only ids answers a tool addressed by its old label or its id", a === ALLOWED, a);
    // a session stored before the change has only the old keys for the renamed tools: the alias entries answer
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("delardi_session"));
      s.tools = { sales: true, stock: false, crm: true, catalogue: true, tasks: true, perf: false, access: false, crm_edit: false, catalogue_manage: false };
      localStorage.setItem("delardi_session", JSON.stringify(s)); });
    a = await ask();
    check("kitHubAllowed: a session stored with only the old keys still answers by id and by old label", a === ALLOWED, a);
    const m3 = await page.evaluate(() => window.__menu("registry", "en"));
    check("Tools menu: the same greying from a session with only the old keys", m3 === want("registry"), m3);
    await page.evaluate(() => localStorage.removeItem("delardi_session"));
    const m2 = await page.evaluate(() => window.__menu("sales", "en"));
    check("Tools menu: with no shared session every tool is a link, as before", m2 === REG.map((t) => (t.id === "registry" ? "SPAN:" : "A:") + t.short.en + (t.id === "registry" ? ":here" : "")).join("|"), m2);
    await ctx.close();
  });

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
