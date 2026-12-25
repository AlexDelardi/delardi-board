// The kit's top bar, menu and dialog (ui/shell.js, ui/dialog.js) on the examples page (ui/examples/shell.html).
// The page is rebuilt first (python3 ui/build_examples.py) and served from the repository under a made-up address;
// hub-api is the page's own stand-in (kitHubCall). Run from anywhere:  node qa/shell.cjs   (ONLY="text" runs the
// groups whose name contains it)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.join(__dirname, "..");
const BASE = "https://tools.test/delardi-board/";
const PAGE = BASE + "ui/examples/shell.html";
const ONLY = process.env.ONLY || "";
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log((ok ? "PASS " : "FAIL ") + name + (!ok && detail !== undefined ? "  → " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : "")); };
const TYPES = { ".html": "text/html", ".webp": "image/webp", ".svg": "image/svg+xml", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
const SIZES = { 360: 740, 390: 844, 768: 1024, 1024: 768, 1280: 800 };
const PERSON = "Zz Alexandrina Montgomery-Zorn";

async function open(browser, query, opts = {}) {
  const width = opts.width || 1280;
  const ctx = await browser.newContext({ viewport: { width, height: opts.height || SIZES[width] || 800 }, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "Asia/Tashkent", locale: "en-GB", hasTouch: !!opts.touch });
  const page = await ctx.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ctx.route("**/*", async (r) => {
    const u = r.request().url();
    if (u.startsWith("data:")) return r.continue();
    if (!u.startsWith(BASE)) return r.abort();
    let rel = decodeURIComponent(new URL(u).pathname.slice("/delardi-board/".length));
    if (rel === "" || rel.endsWith("/")) rel += "index.html";
    const f = path.join(ROOT, rel);
    if (f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile()) return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || "application/octet-stream", body: opts.edit && f.endsWith("shell.html") ? opts.edit(fs.readFileSync(f, "utf8")) : fs.readFileSync(f) });
    return r.fulfill({ status: 404, contentType: "text/html", body: "<!DOCTYPE html><title>gone</title><p>not here</p>" });
  });
  await page.goto(PAGE + (query ? "?" + query : ""));
  await page.waitForSelector("header.kit-head");
  return { ctx, page, errors };
}

// The visible parts of the bar, in order (data-part), and facts about each.
const barParts = (page) => page.evaluate(() => {
  const h = document.querySelector("header.kit-head");
  return Array.from(h.querySelectorAll("[data-part]")).filter((n) => n.getClientRects().length && getComputedStyle(n).visibility !== "hidden").map((n) => n.getAttribute("data-part"));
});
const menuParts = (page) => page.evaluate(() => {
  const p = document.querySelector("#kit-menu .kit-shell-panel");
  return p ? Array.from(p.querySelectorAll("[data-part]")).filter((n) => n.getClientRects().length).map((n) => n.getAttribute("data-part")) : null;
});
// Every visible control under root is at least 44 × 44; no visible text under 11 px. → list of problems
const sizes = (page, sel) => page.evaluate((sel) => {
  const out = [];
  for (const root of document.querySelectorAll(sel)) {
    for (const n of root.querySelectorAll("a[href], button, [role=button], input, select")) {
      const r = n.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (r.width < 43.5 || r.height < 43.5) out.push("small control " + (n.textContent || n.getAttribute("aria-label") || n.tagName).trim().slice(0, 30) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode, el = t.parentElement;
      if (!t.textContent.trim() || !el.getClientRects().length) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 11) out.push("small text " + t.textContent.trim().slice(0, 20) + " " + fs);
    }
  }
  return out;
}, sel);
const active = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a ? { key: a.getAttribute("data-kit-key"), cls: a.className, text: (a.textContent || "").trim().slice(0, 40), inMenu: !!a.closest("#kit-menu"), inDialog: !!a.closest(".kit-dlg"), burger: a.classList.contains("kit-burger"), tag: a.tagName } : null;
});
const panels = (page) => page.evaluate(() => document.querySelectorAll("#kit-menu, .kit-shell-menu").length);
const burger = (page) => page.locator("header.kit-head .kit-burger");

async function main() {
  // ---- the page is built from the kit, and the committed copy is the built one
  const built = path.join(ROOT, "ui/examples/shell.html");
  const before = fs.existsSync(built) ? fs.readFileSync(built) : null;
  const r = cp.spawnSync("python3", [path.join(ROOT, "ui/build_examples.py")], { encoding: "utf8" });
  check("ui/build_examples.py builds the examples page", r.status === 0 && fs.existsSync(built), (r.stderr || r.stdout || "").slice(-300));
  if (r.status !== 0 || !fs.existsSync(built)) { console.log(pass + " passed, " + fail + " failed"); process.exit(1); }
  const after = fs.readFileSync(built);
  check("the committed examples page is the built one", before !== null && before.equals(after), "rebuild and commit ui/examples/shell.html");
  const html = after.toString("utf8");
  check("the examples page carries no comments", !/<!--/.test(html) && !/^\s*\/\/ /m.test(html) && !/\/\*(?!!)[\s\S]*?\*\//.test(html.replace(/url\([^)]*\)/g, "")));
  check("the examples page reaches no other site", !/https?:\/\/(?!www\.w3\.org)[a-z]/i.test(html.replace(/https:\/\/hugduzqwyqwryicfzipu\.supabase\.co\/functions\/v1\/hub-api/g, "")));

  const browser = await chromium.launch();
  const group = async (name, fn) => {
    if (ONLY && !name.includes(ONLY)) return;
    try { await fn(); } catch (e) { check(name + ": ran to the end", false, e.message.split("\n")[0]); }
  };

  // ---- the bar at every width, in both languages
  await group("bar", async () => {
    for (const width of [360, 390, 768, 1024, 1280]) for (const lang of ["en", "ru"]) {
      const tag = "bar " + width + " " + lang;
      const { ctx, page, errors } = await open(browser, "lang=" + lang, { width });
      const geo = await page.evaluate(() => {
        const h = document.querySelector("header.kit-head"), r = h.getBoundingClientRect();
        const kids = Array.from(h.querySelectorAll("[data-part]")).filter((n) => n.getClientRects().length).map((n) => n.getBoundingClientRect());
        const title = h.querySelector("[data-part=title]");
        const vis = Array.from(title.querySelectorAll("*")).filter((n) => n.getClientRects().length).map((n) => n.textContent).join("") || title.textContent;
        return { h: r.height, top: r.top, inside: kids.every((k) => k.top >= r.top - 0.5 && k.bottom <= r.bottom + 0.5), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
          title: vis.trim(), nowrap: getComputedStyle(title).whiteSpace === "nowrap" && getComputedStyle(title).textOverflow === "ellipsis" };
      });
      check(tag + ": one row, 56 px high", Math.round(geo.h) === 56 && geo.inside, geo);
      check(tag + ": the page does not scroll sideways", geo.sw <= geo.cw, geo.sw + " > " + geo.cw);
      const want = width <= 599 ? ["brand", "title", "burger"] : width <= 899 ? ["brand", "rule", "title", "switches", "lock", "burger"] : ["brand", "rule", "title", "switches", "person", "lock", "burger"];
      const got = await barParts(page);
      check(tag + ": the bar holds " + want.join(", "), JSON.stringify(got) === JSON.stringify(want), got);
      const name = width <= 599 ? (lang === "ru" ? "Показатели" : "Performance") : (lang === "ru" ? "Панель показателей" : "Performance Dashboard");
      check(tag + ": the name is the " + (width <= 599 ? "short" : "full") + " one, cut and never wrapped", geo.title === name && geo.nowrap, geo.title);
      const tl = await page.evaluate(() => { const n = document.querySelector("header [data-part=title]"); return { tag: n.tagName, href: n.getAttribute("href") }; });
      check(tag + ": with titleHref the name is a link to the tool's own start", tl.tag === "A" && tl.href === "#/overview", tl);
      const small = await sizes(page, "header.kit-head");
      check(tag + ": controls at least 44 × 44, no text under 11 px", small.length === 0, small);
      const b = await page.evaluate(() => { const b = document.querySelector(".kit-burger"); return b && { exp: b.getAttribute("aria-expanded"), ctl: b.getAttribute("aria-controls"), label: b.getAttribute("aria-label") }; });
      check(tag + ": the burger has aria-expanded and aria-controls", b && b.exp === "false" && b.ctl === "kit-menu" && b.label === (lang === "ru" ? "Меню" : "Menu"), b);
      if (width >= 900) {
        const who = await page.evaluate(() => { const n = document.querySelector("header [data-part=person]"); return { text: n.textContent, cut: n.scrollWidth > n.clientWidth, ell: getComputedStyle(n).textOverflow }; });
        check(tag + ": the 30-letter label is in the bar, cut with an ellipsis", who.text === "Zz Alexandrina Montgomery-Zorn" && who.ell === "ellipsis", who);
      }
      const lock = await page.evaluate(() => (document.querySelector("header [data-part=lock]") || {}).textContent);
      if (width > 599) check(tag + ": Lock is spelled out", lock === (lang === "ru" ? "Заблокировать" : "Lock"), lock);
      check(tag + ": no page errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // ---- the menu
  await group("menu", async () => {
    for (const [width, lang] of [[390, "ru"], [1280, "en"], [768, "ru"], [360, "en"]]) {
      const tag = "menu " + width + " " + lang;
      const { ctx, page } = await open(browser, "lang=" + lang, { width });
      await burger(page).click();
      await page.waitForSelector("#kit-menu .kit-shell-panel");
      const g = await page.evaluate(() => {
        const p = document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect();
        const w = document.querySelector("#kit-menu");
        return { right: p.right, left: p.left, width: p.width, top: p.top, h: p.height, vw: innerWidth, vh: innerHeight, role: w.getAttribute("role"), modal: w.getAttribute("aria-modal"),
          exp: document.querySelector(".kit-burger").getAttribute("aria-expanded"), bg: getComputedStyle(document.querySelector("#kit-menu .kit-shell-panel")).backgroundColor,
          scrim: getComputedStyle(document.querySelector("#kit-menu .kit-shell-scrim")).backgroundColor };
      });
      check(tag + ": opens from the right, 320 px or 86% of the width, full height", Math.abs(g.right - g.vw) < 1 && Math.abs(g.width - Math.min(320, 0.86 * g.vw)) < 1 && g.top === 0 && Math.abs(g.h - g.vh) < 1, g);
      check(tag + ": a navy panel over a 40% navy scrim, a modal dialog; the burger says it is open", g.bg === "rgb(0, 26, 74)" && g.scrim === "rgba(0, 26, 74, 0.4)" && g.role === "dialog" && g.modal === "true" && g.exp === "true", g);
      const want = ["person", "tools", "sections"].concat(width <= 599 ? ["switches"] : []).concat(["lang", "news", "help", "lock"]);
      const got = await menuParts(page);
      check(tag + ": holds the parts in order", JSON.stringify(got) === JSON.stringify(want), got);
      const f = await active(page);
      check(tag + ": focus goes to the close button", f && f.key === "close", f);
      const tools = await page.evaluate(() => Array.from(document.querySelectorAll("#kit-menu [data-part=tools] li > *")).map((n) => ({ tag: n.tagName, text: n.firstChild.textContent, sr: n.textContent, cur: n.getAttribute("aria-current"), dis: n.getAttribute("aria-disabled"), href: n.getAttribute("href"), op: getComputedStyle(n).opacity, bold: getComputedStyle(n).fontWeight })));
      const T = lang === "ru" ? ["Касса", "Склад", "Клиенты", "Каталог", "Задачи", "Показатели", "Доступ"] : ["Registry", "Inventory", "CRM", "Catalogue", "Tasks", "Performance", "Access"];
      check(tag + ": the tools by short name, Access last", JSON.stringify(tools.map((t) => t.text)) === JSON.stringify(T), tools.map((t) => t.text));
      const cur = tools.find((t) => t.cur === "page");
      check(tag + ": the current tool is marked aria-current and bold", cur && cur.text === T[5] && Number(cur.bold) >= 600, cur);
      for (const dis of [tools[1], tools[6]])
      check(tag + ": " + (dis && dis.text) + ", without the right, is greyed and not a link, and says so to a screen reader", dis && dis.tag !== "A" && !dis.href && dis.dis === "true" && Number(dis.op) < 0.7 && dis.sr.includes(lang === "ru" ? "Нет доступа" : "No access"), dis);
      check(tag + ": the other tools are links to their addresses", tools.filter((t) => t.tag === "A").map((t) => t.href).join() === "../registry/,../crm/,../catalogue/,../tasks/", tools.map((t) => t.href));
      const secs = await page.evaluate(() => Array.from(document.querySelectorAll("#kit-menu [data-part=sections] a")).map((n) => ({ text: n.textContent, cur: n.getAttribute("aria-current"), href: n.getAttribute("href") })));
      check(tag + ": the four sections, the current one marked", secs.length === 4 && secs[0].cur === "page" && secs.slice(1).every((s) => !s.cur) && secs[3].href === "#/plans", secs);
      const labels = await page.evaluate(() => Array.from(document.querySelectorAll("#kit-menu .kit-p-lbl")).map((n) => ({ t: n.textContent, fs: getComputedStyle(n).fontSize, tt: getComputedStyle(n).textTransform })));
      const L = lang === "ru" ? ["Инструменты", "Этот инструмент", "Язык"] : ["Tools", "This tool", "Language"];
      check(tag + ": section labels, small capitals", JSON.stringify(labels.map((l) => l.t)) === JSON.stringify(L) && labels.every((l) => l.fs === "12px" && l.tt === "uppercase"), labels);
      const words = await page.evaluate(() => ["news", "help", "lock"].map((k) => document.querySelector("#kit-menu [data-part=" + k + "]").textContent.trim()).concat([document.querySelector("#kit-menu [data-kit-key=close]").getAttribute("aria-label"), document.querySelector("#kit-menu .kit-p-who").textContent]));
      const W = lang === "ru" ? ["Что нового", "Помощь", "Заблокировать", "Закрыть меню", PERSON] : ["What's new", "Help", "Lock", "Close the menu", PERSON];
      check(tag + ": the texts", JSON.stringify(words) === JSON.stringify(W), words);
      const small = await sizes(page, "#kit-menu");
      check(tag + ": controls at least 44 × 44, no text under 11 px", small.length === 0, small);
      check(tag + ": the page does not scroll sideways", await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      // Tab and Shift+Tab stay inside
      let out = 0;
      for (let i = 0; i < 30; i++) { await page.keyboard.press("Tab"); if (!(await active(page)).inMenu) out++; }
      for (let i = 0; i < 30; i++) { await page.keyboard.press("Shift+Tab"); if (!(await active(page)).inMenu) out++; }
      check(tag + ": Tab and Shift+Tab stay inside", out === 0, out + " presses left the menu");
      // Escape closes, focus back on the burger
      await page.keyboard.press("Escape");
      let a = await active(page);
      check(tag + ": Escape closes it and focus returns to the burger", (await panels(page)) === 0 && a.burger && (await burger(page).getAttribute("aria-expanded")) === "false", a);
      // a tap beside the panel
      await burger(page).click();
      await page.waitForSelector("#kit-menu");
      await page.mouse.click(10, 300);
      a = await active(page);
      check(tag + ": a tap beside the panel closes it, focus on the burger", (await panels(page)) === 0 && a.burger, a);
      // a choice (a section)
      await burger(page).click();
      await page.click("#kit-menu [data-part=sections] a >> nth=2");
      await page.waitForTimeout(50);
      a = await active(page);
      check(tag + ": a choice closes it and goes there, focus on the burger", (await panels(page)) === 0 && a.burger && (await page.evaluate(() => location.hash)) === "#/team", { a, hash: await page.evaluate(() => location.hash) });
      // the close button
      await burger(page).click();
      await page.click("#kit-menu [data-kit-key=close]");
      a = await active(page);
      check(tag + ": the close button closes it, focus on the burger", (await panels(page)) === 0 && a.burger, a);
      await ctx.close();
    }
    // the switch is in the menu on a phone and works there
    const { ctx, page } = await open(browser, "lang=en", { width: 390 });
    await burger(page).click();
    const sw = await page.evaluate(() => Array.from(document.querySelectorAll("#kit-menu [data-part=switches] button")).map((b) => b.textContent + ":" + b.getAttribute("aria-pressed")).join());
    check("menu 390: the tool's own switch is in the menu", sw === "USD:true,UZS:false", sw);
    await ctx.close();
    // a link among the switches: the menu closes as for a section, and the page goes there
    {
      const { ctx, page, errors } = await open(browser, "lang=en&swlink=1", { width: 390 });
      await burger(page).click();
      await page.click("#kit-menu [data-part=switches] a[href='#/plans']");
      await page.waitForFunction(() => location.hash === "#/plans");
      const st = await page.evaluate(() => ({ n: document.querySelectorAll("#kit-menu").length, exp: document.querySelector(".kit-burger").getAttribute("aria-expanded"), hash: location.hash }));
      check("menu 390: a link among the switches goes there and closes the menu", st.n === 0 && st.exp === "false" && st.hash === "#/plans", st);
      check("menu 390: a link among the switches, no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // ---- the bar redrawn while the menu is open
  await group("redraw", async () => {
    // a language change made in the menu, with the keyboard
    let { ctx, page } = await open(browser, "lang=en", { width: 390 });
    await burger(page).click();
    await page.focus("#kit-menu [data-kit-key='lang:ru']");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(50);
    let a = await active(page);
    const st = await page.evaluate(() => ({ n: document.querySelectorAll("#kit-menu").length, lbl: document.querySelector("#kit-menu .kit-p-lbl").textContent, exp: document.querySelector(".kit-burger").getAttribute("aria-expanded"),
      ru: document.querySelector("#kit-menu [data-kit-key='lang:ru']").getAttribute("aria-pressed"), bar: document.querySelector("header [data-part=title]").textContent, renders: demo.renders }));
    check("redraw: a language change in the menu: one panel, still open, Russian texts", st.n === 1 && st.lbl === "Инструменты" && st.exp === "true" && st.ru === "true" && st.renders >= 2, st);
    check("redraw: focus stays on the language control", a && a.key === "lang:ru", a);
    // more redraws: never two panels
    await page.evaluate(() => { demo.render(); demo.render(); demo.render(); });
    check("redraw: three more redraws, still one panel", (await panels(page)) === 1);
    a = await active(page);
    check("redraw: focus still on the language control", a && a.key === "lang:ru", a);
    // kitMenuClose
    await page.evaluate(() => kitMenuClose());
    check("redraw: kitMenuClose() removes the panel", (await panels(page)) === 0 && (await burger(page).getAttribute("aria-expanded")) === "false");
    await page.evaluate(() => demo.render());
    check("redraw: a redraw after kitMenuClose does not open it again", (await panels(page)) === 0);
    await ctx.close();

    // a timed refresh after the panel was scrolled down, focus on a control far down (keyboard)
    ({ ctx, page } = await open(browser, "lang=ru", { width: 390, height: 480 }));
    await burger(page).click();
    await page.focus("#kit-menu [data-kit-key=help]");
    let s = await page.evaluate(() => { const p = document.querySelector("#kit-menu .kit-shell-panel"); p.scrollTop = p.scrollHeight; return { top: p.scrollTop, max: p.scrollHeight - p.clientHeight }; });
    check("redraw: the panel can scroll at 390 × 480", s.top > 100, s);
    await page.evaluate(() => demo.render());
    await page.waitForTimeout(50);
    let s2 = await page.evaluate(() => document.querySelector("#kit-menu .kit-shell-panel").scrollTop);
    a = await active(page);
    check("redraw: a timed refresh keeps the panel's scroll position", Math.abs(s2 - s.top) <= 1, { before: s.top, after: s2 });
    check("redraw: a timed refresh keeps focus on the same control", a && a.key === "help", a);
    // the panel scrolled half-way, focus on body: the refresh keeps the place and does not move focus to the top
    await page.evaluate(() => { document.activeElement.blur(); const p = document.querySelector("#kit-menu .kit-shell-panel"); p.scrollTop = 150; });
    await page.evaluate(() => demo.render());
    s2 = await page.evaluate(() => document.querySelector("#kit-menu .kit-shell-panel").scrollTop);
    check("redraw: scrolled with no focus in the panel, a refresh keeps the scroll position", Math.abs(s2 - 150) <= 1, s2);
    await ctx.close();

    // iPad Safari: a tap on a <button> does not move focus to it (simulated: a click that leaves focus on the body)
    ({ ctx, page } = await open(browser, "lang=en", { width: 390, height: 480 }));
    await burger(page).click();
    await page.evaluate(() => { const p = document.querySelector("#kit-menu .kit-shell-panel"); p.scrollTop = p.scrollHeight; document.activeElement.blur(); });
    const t0 = await page.evaluate(() => document.querySelector("#kit-menu .kit-shell-panel").scrollTop);
    const tap = (sel) => page.evaluate((sel) => {
      const b = document.querySelector(sel);
      const o = { bubbles: true, cancelable: true, composed: true, pointerType: "touch", isPrimary: true };
      b.dispatchEvent(new PointerEvent("pointerdown", o)); b.dispatchEvent(new PointerEvent("pointerup", o));
      b.click();   // a programmatic click does not move focus, as a tap in iPad Safari
      return document.activeElement === document.body || document.activeElement === b ? "ok" : "focus moved elsewhere";
    }, sel);
    await tap("#kit-menu [data-part=switches] button:nth-child(2)");
    await page.waitForTimeout(50);
    let t1 = await page.evaluate(() => ({ top: document.querySelector("#kit-menu .kit-shell-panel").scrollTop, uzs: document.querySelector("#kit-menu [data-part=switches] button:nth-child(2)").getAttribute("aria-pressed"), n: document.querySelectorAll("#kit-menu").length }));
    a = await active(page);
    check("redraw (iPad tap): a tap on the tool's switch redraws: one panel, still open, the switch changed", t1.n === 1 && t1.uzs === "true", t1);
    check("redraw (iPad tap): the panel keeps its scroll position", Math.abs(t1.top - t0) <= 1, { before: t0, after: t1.top });
    check("redraw (iPad tap): focus is on the tapped control, not lost to the page", a && a.inMenu && a.key === "sw:1", a);
    // the language buttons, tapped the same way
    await page.evaluate(() => document.activeElement.blur());
    await tap("#kit-menu [data-kit-key='lang:ru']");
    await page.waitForTimeout(50);
    t1 = await page.evaluate(() => ({ top: document.querySelector("#kit-menu .kit-shell-panel").scrollTop, lbl: document.querySelector("#kit-menu .kit-p-lbl").textContent, n: document.querySelectorAll("#kit-menu").length }));
    a = await active(page);
    check("redraw (iPad tap): EN/RU tapped: one panel, Russian, same scroll position", t1.n === 1 && t1.lbl === "Инструменты" && Math.abs(t1.top - t0) <= 1, t1);
    check("redraw (iPad tap): focus on the language control", a && a.key === "lang:ru", a);
    // a timed refresh after the tap, focus still on body
    await page.evaluate(() => document.activeElement.blur());
    await page.evaluate(() => demo.render());
    t1 = await page.evaluate(() => document.querySelector("#kit-menu .kit-shell-panel").scrollTop);
    a = await active(page);
    check("redraw (iPad tap): a later refresh keeps the place and puts focus on the last tapped control", Math.abs(t1 - t0) <= 1 && a.key === "lang:ru", { t1, a });
    await ctx.close();
  });

  // ---- leaving the page: beforeLeave
  await group("leave", async () => {
    for (const answer of [false, true]) {
      const tag = "leave (" + (answer ? "yes" : "no") + ")";
      const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
      await page.evaluate((v) => { demo.leave = v; }, answer);
      const url0 = page.url();
      // the wordmark
      await page.click("header [data-part=brand]");
      // going: wait for the address itself; staying: give a refusal time to show it does not go
      if (answer) await page.waitForURL(BASE + "ui/").catch(() => {}); else await page.waitForTimeout(150);
      let url = page.url();
      check(tag + ": the wordmark " + (answer ? "goes" : "stays"), answer ? url === BASE + "ui/" : url === url0, url);
      if (answer) { await page.goto(PAGE); await page.evaluate((v) => { demo.leave = v; }, answer); }
      // a tool in the menu
      await burger(page).click();
      await page.click("#kit-menu [data-part=tools] a >> text=CRM");
      if (answer) await page.waitForURL(BASE + "ui/crm/").catch(() => {}); else await page.waitForTimeout(150);
      url = page.url();
      check(tag + ": a tool link " + (answer ? "goes" : "stays"), answer ? url === BASE + "ui/crm/" : url === url0, url);
      if (answer) { await page.goto(PAGE); await page.evaluate((v) => { demo.leave = v; }, answer); }
      // a section in the menu
      await burger(page).click();
      await page.click("#kit-menu [data-part=sections] a >> nth=3");
      if (answer) await page.waitForFunction(() => location.hash === "#/plans").catch(() => {}); else await page.waitForTimeout(100);
      const hash = await page.evaluate(() => location.hash);
      check(tag + ": a section link " + (answer ? "goes" : "stays"), answer ? hash === "#/plans" : hash === "", hash);
      // the tool's name in the bar (a link to the tool's own start) is a way out like the others
      await page.evaluate(() => { history.replaceState(null, "", location.pathname + location.search); });
      await page.click("header [data-part=title]");
      if (answer) await page.waitForFunction(() => location.hash === "#/overview").catch(() => {}); else await page.waitForTimeout(100);
      const hashT = await page.evaluate(() => location.hash);
      check(tag + ": the tool's name in the bar " + (answer ? "goes" : "stays"), answer ? hashT === "#/overview" : hashT === "", hashT);
      // Lock in the bar and in the menu
      await page.click("header [data-part=lock]");
      await page.waitForTimeout(50);
      await burger(page).click();
      await page.click("#kit-menu [data-part=lock]");
      await page.waitForTimeout(50);
      const d = await page.evaluate(() => ({ locks: demo.locks, leaves: demo.leaves.length }));
      check(tag + ": Lock (bar and menu) " + (answer ? "locks" : "does not lock"), d.locks === (answer ? 2 : 0) && d.leaves >= 2, d);
      check(tag + ": the menu is closed after Lock", (await panels(page)) === 0);
      await ctx.close();
    }
    // with no beforeLeave, a tool link simply goes
    const { ctx, page } = await open(browser, "lang=en&guard=off", { width: 1280 });
    await burger(page).click();
    await page.click("#kit-menu [data-part=tools] a >> text=Tasks");
    await page.waitForURL(BASE + "ui/tasks/");
    check("leave: with no beforeLeave a tool link goes at once", page.url() === BASE + "ui/tasks/", page.url());
    await ctx.close();
  });

  // ---- signed out and client view
  await group("modes", async () => {
    for (const width of [360, 768, 1280]) for (const lang of ["en", "ru"]) {
      let { ctx, page } = await open(browser, "mode=signedout&lang=" + lang, { width });
      let parts = await barParts(page);
      const want = width <= 599 ? ["brand", "title", "lang"] : ["brand", "rule", "title", "lang"];
      check("signedout " + width + " " + lang + ": wordmark, title and language only", JSON.stringify(parts) === JSON.stringify(want), parts);
      let g = await page.evaluate(() => ({ h: document.querySelector("header.kit-head").getBoundingClientRect().height, sw: document.documentElement.scrollWidth <= document.documentElement.clientWidth, burger: !!document.querySelector(".kit-burger"), title: document.querySelector("header [data-part=title]").textContent,
        links: document.querySelectorAll("header a, header [href]").length, alt: (document.querySelector("header [data-part=brand] img") || { alt: "" }).alt }));
      check("signedout " + width + " " + lang + ": 56 px, no burger, the wordmark a plain image and no link at all in the bar, no sideways scroll", Math.round(g.h) === 56 && !g.burger && g.links === 0 && g.alt === "Delardi" && g.sw, g);
      let small = await sizes(page, "header.kit-head");
      check("signedout " + width + " " + lang + ": sizes", small.length === 0, small);
      await ctx.close();
      ({ ctx, page } = await open(browser, "mode=client&lang=" + lang, { width }));
      parts = await barParts(page);
      const wantC = width <= 599 ? ["brand", "lang", "leave"] : ["brand", "rule", "title", "lang", "leave"];
      check("client " + width + " " + lang + ": wordmark, title, language and leave only", JSON.stringify(parts) === JSON.stringify(wantC), parts);
      g = await page.evaluate(() => ({ h: document.querySelector("header.kit-head").getBoundingClientRect().height, sw: document.documentElement.scrollWidth <= document.documentElement.clientWidth, burger: !!document.querySelector(".kit-burger"),
        links: document.querySelectorAll("header a, header [href]").length, brand: document.querySelector("header [data-part=brand]").tagName,
        leave: [...document.querySelectorAll("header [data-part=leave] span")].filter((n) => n.getClientRects().length).map((n) => ({ text: n.textContent, cut: n.scrollWidth > n.clientWidth })),
        name: document.querySelector("header [data-part=leave]").getAttribute("aria-label") }));
      check("client " + width + " " + lang + ": 56 px, no burger, no link at all in the bar, no sideways scroll", Math.round(g.h) === 56 && !g.burger && g.links === 0 && g.brand !== "A" && g.sw, g);
      // the way out reads in full at every width: the short label on a phone, the full one from 600 px; its name is the full one
      const full = lang === "ru" ? "Выйти из режима клиента" : "Leave client view", short = lang === "ru" ? "Выйти" : "Leave";
      check("client " + width + " " + lang + ": the leave button reads in full (" + (width <= 599 ? short : full) + ") and is named in full", g.leave.length === 1 && g.leave[0].text === (width <= 599 ? short : full) && !g.leave[0].cut && g.name === full, g);
      small = await sizes(page, "header.kit-head");
      check("client " + width + " " + lang + ": sizes", small.length === 0, small);
      // the keyboard reaches only the language and leave controls in the bar
      const keys = [];
      for (let i = 0; i < 6; i++) { await page.keyboard.press("Tab"); keys.push(await page.evaluate(() => { const a = document.activeElement; return a.closest("header") ? (a.closest("[data-part]") || a).getAttribute("data-part") : "page"; })); }
      check("client " + width + " " + lang + ": Tab in the bar reaches only the language and leave", keys.every((k) => k === "lang" || k === "leave" || k === "page"), keys);
      await page.click("header [data-part=leave]");
      check("client " + width + " " + lang + ": the leave button calls onLeaveClient", (await page.evaluate(() => demo.leftClient)) === 1);
      await ctx.close();
    }
  });

  // ---- What's new and Help
  await group("news", async () => {
    for (const [width, lang] of [[1280, "en"], [390, "ru"]]) {
      const tag = "news " + width + " " + lang;
      const { ctx, page } = await open(browser, "lang=" + lang, { width });
      await burger(page).click();
      await page.click("#kit-menu [data-part=news]");
      await page.waitForSelector(".kit-dlg .kit-news-item");
      const d = await page.evaluate(() => {
        const box = document.querySelector(".kit-dlg");
        return { n: document.querySelectorAll(".kit-dlg").length, menu: !!document.querySelector("#kit-menu"), title: document.getElementById(box.getAttribute("aria-labelledby")).textContent,
          items: Array.from(box.querySelectorAll(".kit-news-item")).map((i) => ({ t: i.querySelector(".kit-news-title").textContent, d: i.querySelector(".kit-news-date").textContent, x: i.querySelector(".kit-news-text").innerText })),
          bold: box.querySelectorAll(".kit-news-item b").length, call: demo.calls[demo.calls.length - 1] };
      });
      const E = lang === "ru" ? ["16 ноя 2026", "21 окт 2026", "2 окт 2026"] : ["16 Nov 2026", "21 Oct 2026", "2 Oct 2026"];
      check(tag + ": the dialog replaces the menu, titled What's new", d.n === 1 && !d.menu && d.title === (lang === "ru" ? "Что нового" : "What's new"), d);
      check(tag + ": newest first, dates as 16 Nov 2026", JSON.stringify(d.items.map((i) => i.d)) === JSON.stringify(E), d.items);
      check(tag + ": the text keeps its line breaks", d.items[2] && /\n/.test(d.items[2].x), d.items[2]);
      check(tag + ": it asked hub-api for news with the session's token", d.call && d.call.action === "news" && d.call.body && d.call.body.token === "zz-demo-token", d.call);
      const small = await sizes(page, ".kit-dlg");
      check(tag + ": controls at least 44 × 44, no text under 11 px", small.length === 0, small);
      await page.keyboard.press("Escape");
      const a = await active(page);
      check(tag + ": Escape closes it, focus on the burger", (await page.locator(".kit-dlg").count()) === 0 && a.burger, a);
      await page.evaluate(() => { demo.news = "markup"; });
      await burger(page).click();
      await page.click("#kit-menu [data-part=news]");
      await page.waitForSelector(".kit-dlg .kit-news-item");
      const m = await page.evaluate(() => ({ t: Array.from(document.querySelectorAll(".kit-dlg .kit-news-title")).map((n) => n.textContent), x: Array.from(document.querySelectorAll(".kit-dlg .kit-news-text")).map((n) => n.textContent), tags: document.querySelectorAll(".kit-dlg .kit-news-item b, .kit-dlg .kit-news-item i").length }));
      check(tag + ": markup is shown as text, never as markup", m.t.some((x) => x.endsWith("<b>x</b>")) && m.x.includes("<i>y</i>") && m.tags === 0, m);
      await page.keyboard.press("Escape");
      for (const [mode, line] of [["400", lang === "ru" ? "Не удалось загрузить. Попробуйте позже." : "Could not load. Try again later."], ["reject", lang === "ru" ? "Не удалось загрузить. Попробуйте позже." : "Could not load. Try again later."], ["empty", lang === "ru" ? "Пока ничего нового." : "Nothing new yet."]]) {
        await page.evaluate((m) => { demo.news = m; }, mode);
        await burger(page).click();
        await page.click("#kit-menu [data-part=news]");
        await page.waitForFunction(() => document.querySelector(".kit-dlg .kit-calm"));
        const t = await page.evaluate(() => ({ calm: Array.from(document.querySelectorAll(".kit-dlg .kit-calm")).map((n) => n.textContent), items: document.querySelectorAll(".kit-dlg .kit-news-item").length }));
        check(tag + ": the stub " + mode + " shows one calm line", t.calm.length === 1 && t.calm[0] === line && t.items === 0, t);
        await page.keyboard.press("Escape");
      }
      // the session ends or changes hands while "What's new" is open
      await page.evaluate(() => { demo.news = "hold"; });
      await burger(page).click();
      await page.click("#kit-menu [data-part=news]");
      await page.evaluate(() => kitMenuClose());
      check(tag + ": kitMenuClose (lock) also closes What's new", (await page.locator(".kit-dlg").count()) === 0);
      await page.evaluate(() => demo.release());
      await page.waitForTimeout(50);
      check(tag + ": a late answer after the lock shows nothing", (await page.locator(".kit-dlg").count()) === 0);
      await burger(page).click();
      await page.click("#kit-menu [data-part=news]");
      await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("delardi_session")); s.token = "zz-other-token"; localStorage.setItem("delardi_session", JSON.stringify(s)); });
      await page.evaluate(() => demo.release());
      await page.waitForFunction(() => !document.querySelector(".kit-dlg"));
      check(tag + ": an answer for a session no longer current is not shown, the dialog closes", (await page.locator(".kit-dlg .kit-news-item").count()) === 0 && (await page.locator(".kit-dlg").count()) === 0);
      await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("delardi_session")); s.token = "zz-demo-token"; localStorage.setItem("delardi_session", JSON.stringify(s)); demo.news = "ok"; });
      await burger(page).click();
      await page.click("#kit-menu [data-part=help]");
      await page.evaluate(() => kitMenuClose());
      check(tag + ": kitMenuClose also closes Help", (await page.locator(".kit-dlg").count()) === 0);
      await burger(page).click();
      await page.click("#kit-menu [data-part=help]");
      const h = await page.evaluate(() => { const b = document.querySelector(".kit-dlg"); return b && b.querySelector(".kit-dlg-body").textContent; });
      check(tag + ": Help says the answers are being prepared", h === (lang === "ru" ? "Вопросы и ответы по этому инструменту готовятся." : "Questions and answers for this tool are being prepared."), h);
      await ctx.close();
    }
    // kitNewsBody by itself
    const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
    const k = await page.evaluate(() => {
      const n = kitNewsBody([{ id: 1, published_at: "2026-01-05T10:00:00Z", title: { en: "", ru: "Только по-русски" }, body: { en: "B", ru: "Б" } }, null, { id: 2 }, { id: 3, published_at: "2026-05-09T10:00:00Z", title: { en: "May", ru: "Май" }, body: { en: "x", ru: "y" } }], "ru");
      return Array.from(n.querySelectorAll(".kit-news-item")).map((i) => i.querySelector(".kit-news-title").textContent + "|" + i.querySelector(".kit-news-date").textContent);
    });
    check("kitNewsBody: drops broken entries, falls back to the other language, 9 мая 2026", JSON.stringify(k) === JSON.stringify(["Май|9 мая 2026", "Только по-русски|5 янв 2026"]), k);
    await ctx.close();
  });

  // ---- kitDialog
  await group("dialog", async () => {
    const { ctx, page } = await open(browser, "lang=en", { width: 1280 });
    await page.focus("#tab-overview");
    await page.evaluate(() => {
      window.__closed = [];
      const body = document.createElement("p"); body.textContent = "Body of the first dialog.";
      kitDialog({ title: "First", body, lang: "en", onClose: () => window.__closed.push("first"), actions: [{ label: "Other", onClick: () => window.__closed.push("other-click") }, { label: "Go on", primary: true, onClick: () => false }] });
    });
    let d = await page.evaluate(() => {
      const w = document.querySelector(".kit-dlg-wrap"), b = w.querySelector(".kit-dlg"), r = b.getBoundingClientRect();
      const app = document.getElementById("app");
      return { role: b.getAttribute("role"), modal: b.getAttribute("aria-modal"), lab: document.getElementById(b.getAttribute("aria-labelledby")).textContent, w: r.width, cx: r.left + r.width / 2, vw: innerWidth,
        inert: app.inert === true && app.getAttribute("aria-hidden") === "true", top: getComputedStyle(b).borderTopWidth + " " + getComputedStyle(b).borderTopColor, scrim: getComputedStyle(w.querySelector(".kit-dlg-scrim")).backgroundColor,
        focus: document.activeElement.textContent, titleFont: getComputedStyle(document.getElementById(b.getAttribute("aria-labelledby"))).fontFamily };
    });
    check("dialog: role dialog, aria-modal, labelled by its title", d.role === "dialog" && d.modal === "true" && d.lab === "First", d);
    check("dialog: centred, 480 px, navy 2 px top rule, 40% navy scrim, Palatino title", Math.abs(d.w - 480) < 1 && Math.abs(d.cx - d.vw / 2) < 1 && d.top === "2px rgb(8, 41, 102)" && d.scrim === "rgba(0, 26, 74, 0.4)" && /Palatino/.test(d.titleFont), d);
    check("dialog: the page behind is inert and aria-hidden", d.inert, d);
    check("dialog: focus goes in (the primary action)", d.focus === "Go on", d.focus);
    let out = 0;
    for (let i = 0; i < 8; i++) { await page.keyboard.press("Tab"); if (!(await active(page)).inDialog) out++; }
    for (let i = 0; i < 8; i++) { await page.keyboard.press("Shift+Tab"); if (!(await active(page)).inDialog) out++; }
    check("dialog: Tab and Shift+Tab stay inside", out === 0, out);
    await page.click(".kit-dlg button >> text=Go on");
    check("dialog: an action whose onClick returns false keeps it open", (await page.locator(".kit-dlg").count()) === 1);
    // a second dialog replaces the first
    await page.evaluate(() => { const b = document.createElement("p"); b.textContent = "Second."; kitDialog({ title: "Second", body: b, lang: "ru", onClose: () => window.__closed.push("second") }); });
    d = await page.evaluate(() => ({ n: document.querySelectorAll(".kit-dlg").length, wraps: document.querySelectorAll(".kit-dlg-wrap").length, title: document.querySelector(".kit-dlg-title").textContent, closed: window.__closed.slice(), btn: document.querySelector(".kit-dlg-actions button").textContent, inert: document.getElementById("app").inert }));
    check("dialog: a second dialog replaces the first (its onClose is called)", d.n === 1 && d.wraps === 1 && d.title === "Second" && d.closed.join() === "first" && d.inert, d);
    check("dialog: with no actions there is one primary Close in the dialog's language", d.btn === "Закрыть", d.btn);
    await page.keyboard.press("Escape");
    d = await page.evaluate(() => ({ n: document.querySelectorAll(".kit-dlg-wrap").length, focus: document.activeElement.id, inert: document.getElementById("app").inert, hidden: document.getElementById("app").getAttribute("aria-hidden"), closed: window.__closed.slice() }));
    check("dialog: Escape closes it; focus returns to what had it; the page is live again", d.n === 0 && d.focus === "tab-overview" && !d.inert && d.hidden === null && d.closed.join() === "first,second", d);
    // the scrim
    await page.evaluate(() => { const b = document.createElement("p"); b.textContent = "Third."; kitDialog({ title: "Third", body: b, lang: "en" }); });
    await page.mouse.click(20, 400);
    check("dialog: a tap on the scrim closes it", (await page.locator(".kit-dlg-wrap").count()) === 0);
    // close() and the returned element
    const c = await page.evaluate(() => { const b = document.createElement("p"); const d = kitDialog({ title: "Fourth", body: b, lang: "en" }); const was = d.el.isConnected; d.close(); return { was, now: d.el.isConnected }; });
    check("dialog: { el, close() }", c.was && !c.now, c);
    // an error thrown by the caller's onClose is reported with console.error; the dialog still closes
    const errs = [];
    page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
    const f = await page.evaluate(() => {
      const b = document.createElement("p");
      const d = kitDialog({ title: "Fifth", body: b, lang: "en", onClose: () => { throw new Error("zz-onclose-boom"); }, actions: [{ label: "Go", primary: true }] });
      document.querySelector(".kit-dlg-actions button").click();
      return { gone: !d.el.isConnected, wraps: document.querySelectorAll(".kit-dlg-wrap").length, inert: document.getElementById("app").inert };
    });
    await page.waitForTimeout(100);
    check("dialog: a failing onClose still closes the dialog and frees the page", f.gone && f.wraps === 0 && !f.inert, f);
    check("dialog: a failing onClose is reported with console.error", errs.some((t) => /zz-onclose-boom/.test(t)), errs);
    await ctx.close();
    // a bottom sheet at 720 px and under
    for (const [w, h] of [[720, 900], [390, 844]]) {
      const { ctx, page } = await open(browser, "lang=ru", { width: w, height: h });
      await page.evaluate(() => { const b = document.createElement("p"); b.textContent = "Sheet."; kitDialog({ title: "Лист", body: b, lang: "ru" }); });
      const r = await page.evaluate(() => { const r = document.querySelector(".kit-dlg").getBoundingClientRect(); return { l: r.left, w: r.width, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
      check("dialog " + w + ": a full-width sheet at the bottom", Math.abs(r.l) < 1 && Math.abs(r.w - r.vw) < 1 && Math.abs(r.b - r.vh) < 1, r);
      await ctx.close();
    }
    const { ctx: c2, page: p2 } = await open(browser, "lang=en", { width: 721, height: 900 });
    await p2.evaluate(() => { const b = document.createElement("p"); b.textContent = "x"; kitDialog({ title: "Centre", body: b, lang: "en" }); });
    const r2 = await p2.evaluate(() => document.querySelector(".kit-dlg").getBoundingClientRect().width);
    check("dialog 721: centred again, 480 px", Math.abs(r2 - 480) < 1, r2);
    await c2.close();
  });

  // ---- the tab row and what stays pinned (kitPin; guideline v4, section 4)
  const long = (page) => page.evaluate(() => { const m = document.querySelector("main"), a = m.querySelector("#zz-long") || document.createElement("div"); a.id = "zz-long"; a.innerHTML = Array.from({ length: 40 }, (_, i) => '<p style="margin:0 0 40px"><input id="zz-' + i + '" style="width:200px"></p>').join(""); m.append(a); });
  const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
  const at = (page, y) => page.evaluate((y) => { if (y !== undefined) window.scrollTo(0, y); const b = document.querySelector(".kit-head").getBoundingClientRect(), t = document.querySelector(".kit-tabs").getBoundingClientRect(); return { bar: Math.round(b.top), tabs: Math.round(t.top), h: t.height, y: scrollY, goes: document.documentElement.classList.contains("kit-bar-goes") }; }, y);
  const stays = (g) => g.bar === 0 && g.tabs === 56, goes = (g) => g.bar === -56 && g.tabs === 0;
  const manyTabs = (page, n) => page.evaluate((n) => { const nav = document.querySelector(".kit-tabs"); document.querySelectorAll(".zz-more").forEach((x) => x.remove()); for (let i = 0; i < n; i++) { const a = document.createElement("a"); a.className = "kit-tab zz-more"; a.href = "#/zz" + i; a.textContent = "Zz section " + i; nav.append(a); } }, n);

  await group("pinning", async () => {
    let { ctx, page, errors } = await open(browser, "lang=en", { width: 768, height: 526 });
    await long(page);
    let g = await at(page, 400);
    check("pinned 768 x 526: bar and tabs take 19.96%, both stay", stays(g) && !g.goes && g.y === 400, g);
    await page.setViewportSize({ width: 768, height: 525 }); await frames(page);
    g = await at(page);
    check("pinned 768 x 525: 20%, the bar goes and the tabs stay; the page keeps its place", goes(g) && g.goes && g.y === 400, g);
    g = await at(page, 0);
    check("pinned: at the top of the page the bar shows all the same", g.bar === 0 && g.tabs === 56, g);
    await page.setViewportSize({ width: 768, height: 1024 }); await frames(page);
    check("pinned: a higher window brings the bar back", stays(await at(page, 400)));
    await page.setViewportSize({ width: 390, height: 844 }); await frames(page);
    check("pinned: turned to a phone's width only the tabs stay", goes(await at(page, 400)));
    await page.setViewportSize({ width: 1024, height: 760 }); await frames(page);
    check("pinned: turned back, both stay", stays(await at(page, 400)));
    // the tab row changes with no redraw: a second line (56 + 97 px) reaches 20% of 760
    await manyTabs(page, 8); await frames(page);
    g = await at(page);
    check("pinned: a tab row that takes a second line lets the bar go", g.h > 90 && goes(g), g);
    await manyTabs(page, 0); await frames(page);
    check("pinned: back on one line the bar stays", stays(await at(page)));
    // a band under the tabs does not count for the 20%, but does for the room above a focused field
    const pad = () => page.evaluate(() => getComputedStyle(document.querySelector("#zz-3")).scrollMarginTop);
    check("pinned: the room above a focused field is the pinned part and 8 px", (await pad()) === "113px", await pad());
    await page.evaluate(() => { const b = document.createElement("div"); b.className = "band"; b.id = "zz-band"; b.style.height = "60px"; document.querySelector(".kit-top").append(b); }); await frames(page);
    g = await at(page);
    check("pinned: a band is pinned with the tabs, does not count for the 20%, counts for the room above a focused field", stays(g) && (await pad()) === "173px", [g, await pad()]);
    await page.evaluate(() => document.querySelector("#zz-band").remove()); await frames(page);
    check("pinned: no script error", errors.length === 0, errors);
    await ctx.close();
  });

  await group("pinning redraw", async () => {
    const { ctx, page } = await open(browser, "lang=en", { width: 768, height: 500 });
    await long(page);
    // the tools build the whole block again: replace .kit-top 200 times while scrolled
    const r = await page.evaluate(async () => {
      let made = 0, seen = 0, gone = 0, resizes = 0;
      const RO = ResizeObserver.prototype, o = RO.observe, d = RO.disconnect, add = window.addEventListener;
      RO.observe = function (n) { seen++; return o.call(this, n); }; RO.disconnect = function () { gone++; return d.call(this); };
      window.addEventListener = function (t) { if (t === "resize") resizes++; return add.apply(this, arguments); };
      window.scrollTo(0, 400);
      const wrong = [], raf = () => new Promise((r) => requestAnimationFrame(r));
      for (let i = 0; i < 200; i++) {
        const old = document.querySelector(".kit-top"), top = document.createElement("div"), nav = old.querySelector(".kit-tabs").cloneNode(true);
        top.className = "top kit-top";
        top.append(kitHeader({ tool: "performance", lang: "en", person: "Zz", sections: [] }), nav);
        old.replaceWith(top); made++;
        const t = nav.getBoundingClientRect().top;                          // at once, before kitPin has run
        if (i % 20 === 0) await raf(); else await null;
        if (Math.abs(t) > 0.5 || Math.abs(nav.getBoundingClientRect().top) > 0.5 || scrollY !== 400) wrong.push([i, t, scrollY]);
      }
      return { made, seen, gone, resizes, wrong: wrong.slice(0, 3), left: document.querySelectorAll(".kit-top").length };
    });
    check("redraw: 200 new headers, the tabs never leave the top and the page never moves", r.wrong.length === 0 && r.left === 1, r);
    check("redraw: one block is watched at a time and no second resize listener is added", r.seen === r.gone && r.seen <= 200 && r.resizes === 0, r);
    await page.setViewportSize({ width: 768, height: 900 }); await frames(page);
    check("redraw: the last header follows the window", stays(await at(page, 400)));
    await ctx.close();
    // a page without the block is left alone (the CRM, the Catalogue, Home)
    const o2 = await open(browser, "lang=en", { width: 768, height: 400 });
    const n = await o2.page.evaluate(async () => { document.querySelector(".kit-top").classList.remove("kit-top"); demo.render(); await new Promise((r) => setTimeout(r, 0)); return [document.documentElement.className, document.documentElement.style.length]; });
    check("redraw: a page without .kit-top gets no class and no measures", n[0] === "" && n[1] === 0, n);
    await o2.ctx.close();
  });

  await group("pinning keyboard", async () => {
    // an iPad with its on-screen keyboard: the window's own height is made lower while a field has the focus (the worst
    // case; Safari lowers only the visual viewport, which the kit does not read)
    const { ctx, page } = await open(browser, "lang=en", { width: 1024, height: 768, touch: true });
    await long(page);
    await page.focus("#zz-5");
    await page.setViewportSize({ width: 1024, height: 400 }); await frames(page);
    let g = await at(page, 400);
    check("keyboard: while typing a lower window does not take the bar away", stays(g), g);
    await page.evaluate(() => { demo.render(); }); await frames(page);
    check("keyboard: nor does a redraw while typing", stays(await at(page)));
    await page.evaluate(() => { document.activeElement.blur(); demo.render(); }); await frames(page);
    check("keyboard: nor a redraw after the field, while the keyboard is still closing", stays(await at(page)));
    await page.setViewportSize({ width: 1024, height: 768 }); await frames(page);
    check("keyboard: closed again, both stay", stays(await at(page)));
    await page.setViewportSize({ width: 1024, height: 400 }); await frames(page);
    check("keyboard: with no field in use a lower window counts", goes(await at(page)));
    await page.focus("#zz-6"); await page.setViewportSize({ width: 768, height: 1024 }); await frames(page);
    check("keyboard: turning the device counts, also while typing", stays(await at(page)));
    await ctx.close();
    const m = await open(browser, "lang=en", { width: 1024, height: 768 });
    await long(m.page); await m.page.focus("#zz-5");
    await m.page.setViewportSize({ width: 1024, height: 400 }); await frames(m.page);
    check("keyboard: on a computer (no touch) a lower window counts at once, also while typing", goes(await at(m.page, 400)));
    await m.ctx.close();
  });

  await group("pinning after the keyboard", async () => {
    const wait = (page, ms) => page.waitForTimeout(ms);
    let { ctx, page, errors } = await open(browser, "lang=en", { width: 1024, height: 768, touch: true });
    await long(page);
    await page.focus("#zz-5");
    await page.setViewportSize({ width: 1024, height: 400 }); await frames(page); await at(page, 400);
    // another field: still typing
    await page.focus("#zz-6"); await wait(page, 800);
    check("after a field: going to another field changes nothing", stays(await at(page)));
    // the window really is lower: once the field is left, it counts after half a second, with no redraw and no resize
    await page.evaluate(() => document.activeElement.blur()); await wait(page, 200);
    check("after a field: not at once", stays(await at(page)));
    await wait(page, 700);
    let g = await at(page);
    check("after a field: a window made lower meanwhile is measured half a second later", goes(g) && g.y === 400, g);
    // the keyboard closes in steps: the bar must not go for a moment
    await page.setViewportSize({ width: 1024, height: 768 }); await frames(page);
    await page.focus("#zz-7"); await page.setViewportSize({ width: 1024, height: 380 }); await frames(page);
    await page.evaluate(() => { window.__flips = 0; new MutationObserver(() => window.__flips++).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] }); document.activeElement.blur(); });
    for (const h of [440, 480, 520, 768]) { await page.setViewportSize({ width: 1024, height: h }); await wait(page, 200); }
    await wait(page, 700);
    check("after a field: the keyboard closing in steps never moves the bar", stays(await at(page)) && (await page.evaluate(() => window.__flips)) === 0, await page.evaluate(() => window.__flips));
    // the field goes with a redraw (no focusout in some browsers): the lower window is found all the same
    await page.focus("#zz-8"); await page.setViewportSize({ width: 1024, height: 400 }); await frames(page);
    await page.evaluate(() => { document.activeElement.remove(); demo.render(); }); await wait(page, 900);
    check("after a field: a field that a redraw took away counts as left", goes(await at(page, 400)));
    // one timer at a time, and none left when it is quiet
    const t = await page.evaluate(async () => {
      const live = new Set(), S = window.setTimeout, C = window.clearTimeout; let most = 0;
      window.setTimeout = (f, ms) => { if (ms !== 500) return S(f, ms); const id = S(() => { live.delete(id); f(); }, ms); live.add(id); most = Math.max(most, live.size); return id; };
      window.clearTimeout = (id) => { live.delete(id); C(id); };
      for (let i = 10; i < 30; i++) { document.querySelector("#zz-" + i).focus({ preventScroll: true }); document.activeElement.blur(); }
      await new Promise((r) => S(r, 800)); window.setTimeout = S; window.clearTimeout = C; return [most, live.size];
    });
    check("after a field: twenty fields, one timer at a time and none left", t[0] === 1 && t[1] === 0, t);
    check("after a field: no script error", errors.length === 0, errors);
    await ctx.close();
    // two fingers: a window made lower while the page is zoomed in is measured when the zoom ends
    ({ ctx, page, errors } = await open(browser, "lang=en", { width: 1024, height: 768, touch: true }));
    await long(page); await at(page, 400);
    const cdp = await ctx.newCDPSession(page), zoom = (f) => cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: f });
    await zoom(2); await frames(page);
    const z = await page.evaluate(() => visualViewport.scale);
    await page.setViewportSize({ width: 1024, height: 400 }); await wait(page, 700);
    const during = await page.evaluate(() => [visualViewport.scale, document.documentElement.classList.contains("kit-bar-goes")]);
    await zoom(1); await wait(page, 900);
    const after = await page.evaluate(() => [visualViewport.scale, document.documentElement.classList.contains("kit-bar-goes")]);
    check("after a zoom: nothing changes while zoomed in, the lower window counts when the zoom ends", z === 2 && during[0] > 1 && !during[1] && after[0] === 1 && after[1], { z, during, after });
    await ctx.close();
  });

  await group("pinning focus", async () => {
    for (const [w, h] of [[390, 844], [768, 1024], [768, 500]]) {
      const { ctx, page } = await open(browser, "lang=en", { width: w, height: h });
      await long(page);
      await page.evaluate(() => { window.scrollTo(0, 1500); });
      const last = await page.evaluate(() => { const b = document.querySelector(".kit-tabs").getBoundingClientRect().bottom; const i = [...document.querySelectorAll("#zz-long input")].findIndex((x) => x.getBoundingClientRect().top > b + 60); document.querySelector("#zz-" + i).focus({ preventScroll: true }); return i; });
      const bad = [];
      for (let i = 1; i <= 6; i++) {
        await page.keyboard.press("Shift+Tab");
        const r = await page.evaluate(() => ({ id: document.activeElement.id, top: document.activeElement.getBoundingClientRect().top, under: Math.max(0, document.querySelector(".kit-tabs").getBoundingClientRect().bottom) }));
        if (r.id !== "zz-" + (last - i) || r.top < r.under) bad.push(r);
      }
      check("focus " + w + " x " + h + ": going back with Shift+Tab no field hides under the pinned part", bad.length === 0, bad);
      // a control in the pinned part itself: focus there must not move the page
      const y = await page.evaluate(() => { window.scrollTo(0, 1200); document.querySelector("#tab-overview, .kit-tab").focus({ preventScroll: true }); return scrollY; });
      await page.keyboard.press("Tab");
      const f = await page.evaluate(() => [document.activeElement.className, scrollY]);
      check("focus " + w + " x " + h + ": Tab from one pinned tab to the next does not move the page", f[0] === "kit-tab" && f[1] === y, [f, y]);
      await ctx.close();
    }
  });

  // The bar that has scrolled away comes back while it holds the keyboard focus. → the names of the checks that failed
  const held = async (w, h, edit) => {
    const bad = [], { ctx, page, errors } = await open(browser, "lang=en", { width: w, height: h, edit, touch: !edit });
    const ok = (name, yes, got) => { if (!yes) bad.push(name); if (!edit) check("focus in the bar " + w + " x " + h + ": " + name, yes, got); };
    await long(page);
    const deep = 1400;
    const here = () => page.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { what: a.getAttribute("data-part") || a.className || a.tagName, seen: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && !!t && a.contains(t), top: r.top, y: scrollY, bar: !!a.closest(".kit-head") }; });
    const start = async () => { await page.evaluate((y) => { document.activeElement.blur(); window.scrollTo(0, y); document.querySelector(".kit-tab").focus({ preventScroll: true }); }, deep); await frames(page); };
    await start();
    ok("scrolled deep, the bar is away", goes(await at(page)), await at(page));
    const back = [];
    for (let i = 0; i < 6; i++) { await page.keyboard.press("Shift+Tab"); const r = await here(); if (!r.bar) break; back.push(r); if (r.what === "brand") break; }
    ok("Shift+Tab from the first tab: each control of the bar is in view, the page does not move", back.length >= 2 && back[0].what === "burger" && back[back.length - 1].what === "brand" && back.every((r) => r.seen && r.y === deep), back);
    const on = [];
    for (let i = 0; i < 6; i++) { await page.keyboard.press("Tab"); const r = await here(); on.push(r); if (!r.bar) break; }
    await frames(page);
    ok("Tab forward: the same, and the bar goes again when the focus reaches the tabs", on.length === back.length && on.every((r) => r.seen && r.y === deep) && !on[on.length - 1].bar && goes(await at(page)) && (await here()).seen, [on, await at(page)]);
    await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Enter"); await page.waitForSelector("#kit-menu"); await frames(page);
    await page.keyboard.press("Escape"); await frames(page);
    let r = await here();
    ok("back from the menu the menu button is in view", r.what === "burger" && r.seen && r.y === deep, r);
    await page.keyboard.press("Enter"); await page.focus('[data-kit-key="help"]'); await page.keyboard.press("Enter"); await page.waitForSelector(".kit-dlg"); await frames(page); await page.keyboard.press("Escape"); await frames(page);
    r = await here();
    ok("back from a dialog of the menu too", r.what === "burger" && r.seen && r.y === deep, r);
    await page.evaluate(() => { document.querySelector(".kit-head .kit-burger").focus(); demo.render(); document.querySelector("#zz-20").focus(); }); await frames(page);
    ok("the bar drawn again and the focus gone to the page: tabs only", goes(await at(page)), await at(page));
    // the keyboard brought the bar, the pointer takes over: a press must not move what is under it
    await start(); await page.keyboard.press("Shift+Tab");
    await page.evaluate(() => { window.__hit = []; document.addEventListener("click", (e) => { __hit.push(e.target.closest("a, button") && e.target.closest("a, button").className); e.preventDefault(); e.stopPropagation(); }, true); });
    const box = await page.evaluate(() => { const r = document.querySelectorAll(".kit-tab")[1].getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 6]; });
    await page.mouse.move(box[0], box[1]); await page.mouse.down(); await page.waitForTimeout(60); await page.mouse.up(); await frames(page);
    ok("a press on a tab while the bar is back lands on it; then the bar goes", (await page.evaluate(() => __hit.join())) === "kit-tab" && goes(await at(page)), [await page.evaluate(() => __hit), await at(page)]);
    ok("no script error", errors.length === 0, errors);
    await ctx.close();
    return bad;
  };
  await group("pinning focus in the bar", async () => {
    for (const [w, h] of [[360, 568], [390, 844], [768, 525]]) await held(w, h);
    // a tap is not the keyboard: the bar half scrolled away stays where it is
    const { ctx, page } = await open(browser, "lang=en", { width: 360, height: 568, touch: true });
    await long(page); await at(page, 20);
    await page.locator("header.kit-head .kit-burger").evaluate((n) => { const r = n.getBoundingClientRect(); window.__p = [r.left + 20, r.bottom - 8]; });
    const p = await page.evaluate(() => __p);
    await page.touchscreen.tap(p[0], p[1]); await page.waitForSelector("#kit-menu"); await frames(page);
    await page.touchscreen.tap(10, 400); await page.waitForSelector("#kit-menu", { state: "detached" }); await frames(page);
    const g = await at(page);
    check("focus in the bar: a tap on the menu button and beside the menu moves neither the bar nor the page", g.bar === -20 && g.y === 20, g);
    await ctx.close();
    // changed copies: each must fail its own check, and that one first
    const sw = (a, b) => (t) => { if (t.split(a).length !== 2) throw new Error("the edit expects once: " + a); return t.replace(a, () => b); };
    for (const [fault, edit, own] of [
      ["the bar does not come back for the keyboard", sw(".kit-bar-held .kit-top { top: 0; }", ""), "Shift+Tab from the first tab: each control of the bar is in view, the page does not move"],
      ["the bar stays when the focus has left it", sw("  kitPinHeld(false);", ""), "Tab forward: the same, and the bar goes again when the focus reaches the tabs"],
      ["the bar goes under the pointer", sw("if (kitPins.down) return;", ""), "a press on a tab while the bar is back lands on it; then the bar goes"]
    ]) for (const [w, h] of [[360, 568], [768, 525]]) {
      const bad = await held(w, h, edit).catch((e) => ["crashed: " + e.message]);
      check("changed copy " + w + " x " + h + ", " + fault + ': fails "' + own + '" first', bad[0] === own, bad);
    }
  });

  // A press that ends without a pointerup, and a modifier key on its own (6.2, GPT review P3).
  await group("pinning focus, lost presses", async () => {
    const { ctx, page, errors } = await open(browser, "lang=en", { width: 768, height: 525 });
    await long(page);
    const held = () => page.evaluate(() => document.documentElement.classList.contains("kit-bar-held"));
    const start = async () => { await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 1400); document.querySelector(".kit-tab").focus({ preventScroll: true }); }); await frames(page); await page.keyboard.press("Shift+Tab"); await frames(page); return held(); };
    const send = (type, target, init) => page.evaluate(([type, target, init]) => { (target === "window" ? window : document.body).dispatchEvent(new (type.startsWith("pointer") ? PointerEvent : type === "blur" ? FocusEvent : MouseEvent)(type, Object.assign({ bubbles: type !== "blur" }, init))); }, [type, target, init || {}]);
    const away = async () => { await page.evaluate(() => document.querySelector("#zz-20").focus({ preventScroll: true })); await frames(page); };
    for (const [name, press, end] of [
      ["the right button", { button: 2 }, null],
      ["the middle button", { button: 1 }, null],
      ["a press that turned into the context menu", { button: 0 }, () => send("contextmenu", "body")],
      ["a press the browser took over (pointercancel)", { button: 0 }, () => send("pointercancel", "body")],
      ["a press let go outside the window (blur)", { button: 0 }, () => send("blur", "window")]
    ]) {
      const back = await start();
      await send("pointerdown", "body", press); if (end) await end();
      await away();
      check("lost press: after " + name + " the bar goes with the focus", back && !(await held()), [back, await held()]);
    }
    let back = await start();
    await send("pointerdown", "body", { button: 0 }); await page.keyboard.press("Tab"); await away();
    check("lost press: a key ends it", back && !(await held()), [back, await held()]);
    back = await start();
    await send("pointerdown", "body", { button: 0 }); await away();
    check("lost press: while the button is really down the bar stays", back && await held(), [back, await held()]);
    await send("pointerup", "body", { button: 0 }); await frames(page);
    check("lost press: and goes when it is let go", !(await held()));
    // a modifier alone is not the keyboard: a tap put the focus in the bar, then Shift, Control, Alt or Meta is pressed
    for (const key of ["Control", "Shift", "Alt", "Meta"]) {
      await page.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 1400); }); await frames(page);
      await send("pointerdown", "body", { button: 0 }); await send("pointerup", "body", { button: 0 });
      await page.evaluate(() => document.querySelector(".kit-head .kit-burger").focus({ preventScroll: true })); await frames(page);
      await page.keyboard.press(key); await frames(page);
      check("a lone " + key + " does not bring the bar", !(await held()));
    }
    await page.keyboard.press("ArrowLeft"); await frames(page);
    check("another key does", await held());
    check("lost press: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await group("tab row", async () => {
    for (const [w, h, tab] of [[360, 568, 44], [390, 844, 44], [768, 1024, 48]]) {
      const { ctx, page } = await open(browser, "lang=ru", { width: w, height: h });
      await manyTabs(page, w < 600 ? 1 : 5);
      const g = await page.evaluate(() => { const n = document.querySelector(".kit-tabs"), c = n.querySelector("[aria-current]"), s = getComputedStyle(c); const ts = [...n.querySelectorAll(".kit-tab")].map((t) => { const r = t.getBoundingClientRect(), k = document.createRange(); k.selectNodeContents(t); const q = k.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, w: r.width, h: r.height, off: Math.abs((q.left + q.right) / 2 - (r.left + r.right) / 2) }; });
        return { h: n.getBoundingClientRect().height, rows: new Set(ts.map((t) => Math.round(t.t))).size, out: ts.filter((t) => t.l < 0 || t.r > innerWidth).length, small: ts.filter((t) => t.w < 44 || t.h < 44).length, th: ts[0].h, off: Math.max(...ts.map((t) => t.off)), sw: n.scrollWidth <= n.clientWidth, wrap: getComputedStyle(n).flexWrap, ox: getComputedStyle(n).overflowX, color: s.color, weight: s.fontWeight, line: s.borderBottomWidth + " " + s.borderBottomColor }; });
      check("tab row " + w + ": two rows of " + tab + " px tabs, none off the screen, nothing scrolls sideways" + (w < 600 ? ", 90 px at most" : ""), g.rows === 2 && g.th === tab && g.out === 0 && g.sw && g.wrap === "wrap" && g.ox === "visible" && (w >= 600 || g.h <= 90), g);
      check("tab row " + w + ": every tab at least 44 x 44, label centred, the current one navy bold on 2 px navy", g.small === 0 && g.off <= 1 && g.color === "rgb(8, 41, 102)" && Number(g.weight) >= 700 && g.line === "2px rgb(8, 41, 102)", g);
      // a tool's own control at the end of the row: beside the tabs at the right, or whole on the next line at the right
      const s = await page.evaluate(() => { const n = document.querySelector(".kit-tabs"), x = document.createElement("div"); x.className = "kit-tabs-side"; x.innerHTML = '<button class="btn" type="button">Zz one</button><button class="btn" type="button">Zz two</button>'; n.append(x); const r = x.getBoundingClientRect(), p = parseFloat(getComputedStyle(n).paddingRight), bs = [...x.children].map((b) => b.getBoundingClientRect()); const one = { gap: innerWidth - p - r.right, line: bs[0].top === bs[1].top, w: r.width }; document.querySelectorAll(".zz-more").forEach((z) => z.remove()); const r2 = x.getBoundingClientRect(); return { one, gap2: innerWidth - p - r2.right, w2: r2.width }; });
      check("tab row " + w + ": a control of the tool stands at the right, whole, wherever the row breaks", Math.abs(s.one.gap) < 1 && Math.abs(s.gap2) < 1 && s.one.line && Math.abs(s.one.w - s.w2) < 1, s);
      await ctx.close();
    }
  });

  await browser.close();
  console.log(pass + " passed, " + fail + " failed");
  process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.log("FAIL crashed: " + e.message); console.log(pass + " passed, " + (fail + 1) + " failed"); process.exit(1); });
