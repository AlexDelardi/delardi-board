// The base of the look (Guideline v4): the tab row and the menu at every width, what the phone's own menu held, the amounts
// switch, the boxes over the page (the focus goes in, stays, comes back), sums and dates, one layout by width, the pieces
// every screen is built of (parts.js).
"use strict";
const fs = require("fs"), path = require("path");
const { check, setup, settled, drawerIdle, noHScroll } = require("./lib");
const { RICH_ID } = require("./mock");

const WIDTHS = [360, 390, 599, 600, 720, 721, 768, 1023, 1024, 1280, 1850];
const CSS = ["base", "list", "client", "forms", "cockpit", "insights", "print"].map((f) => [f, fs.readFileSync(path.join(__dirname, "..", "css", f + ".css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")]);
const openIt = async (page, id) => { await page.evaluate((x) => { openCard(x); }, id); await drawerIdle(page); await page.waitForTimeout(80); };
const press = (page, sel) => page.evaluate((s) => { const n = document.querySelector(s); n.focus(); n.click(); }, sel);
const menu = async (page) => { await page.evaluate(() => { if (!document.querySelector("#kit-menu")) document.querySelector(".kit-burger").click(); }); await page.waitForSelector("#kit-menu"); };
const shut = async (page) => { await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("#kit-menu")); };

// A box over the page: open it with its own button, then what holds for all of them. → what is wrong
// over: the panel it lies over, which stays open under it (a checklist opened from the filters, slice 6.5b).
async function box(page, { button, inside, gone, words, over }) {
  const wrong = [];
  await press(page, button);
  await page.waitForSelector(inside, { state: "visible" }); await page.waitForTimeout(120);
  const within = () => page.evaluate((s) => !!document.activeElement && !!document.activeElement.closest(s), inside);
  if (!(await within())) wrong.push("the focus does not go in");
  for (const key of ["Tab", "Shift+Tab"]) for (let i = 0; i < 25; i++) { await page.keyboard.press(key); if (!(await within())) { wrong.push(key + " " + (i + 1) + " leaves it"); break; } }
  const free = await page.evaluate((s) => {
    const own = document.querySelector(s), ok = (n) => own.contains(n) || n.contains(own) || n.closest("[inert]") || n.closest(".toast, .kit-undo");
    return [...document.querySelectorAll("a[href], button, input, select, textarea")].filter((n) => n.getClientRects().length && !ok(n)).map((n) => n.textContent || n.className).slice(0, 3);
  }, inside);
  if (free.length) wrong.push("not shut behind it: " + free.join("; "));
  await page.keyboard.press("Escape");
  await page.waitForFunction((s) => !document.querySelector(s), gone || inside, { timeout: 3000 }).catch(() => wrong.push("Escape leaves it open"));
  await page.waitForFunction(() => !S.popping); await page.waitForTimeout(80);
  const back = await page.evaluate(([s, w]) => { const n = document.activeElement, b = document.querySelector(s); return n === b || (!!w && n.textContent.includes(w)) ? "" : n.tagName + "." + n.className + "#" + n.id; }, [button, words]);
  if (back) wrong.push("the focus comes back to " + back);
  if (over) { if (!(await page.evaluate((s) => kitLayerOpen() && !!document.activeElement.closest(s), over))) wrong.push("the panel under it is not open"); }
  else if (await page.evaluate(() => kitLayerOpen() || !!document.querySelector("body > [inert], #drawer > [inert]"))) wrong.push("the page stays shut");
  return wrong;
}

module.exports = async (run, browser) => {
  await run("base 1: the tab row and the menu", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const wrong = [];
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => { setView("clients"); if (LANG !== l) setLang(l); }, lang); await settled(page);
      const want = lang === "ru" ? "Все клиенты,Кабинет,Аналитика" : "All clients,Cockpit,Insights";
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(120);
        for (const v of ["clients", "cockpit", "insights"]) {
          await page.click('.kit-tab[data-view="' + v + '"]'); await page.waitForFunction((x) => S.view === x, v);
          const r = await page.evaluate(() => { const bar = document.querySelector(".kit-top > .kit-head"), row = bar && bar.nextElementSibling, t = row ? [...row.querySelectorAll(".kit-tab")] : [];
            return { row: !!row && row.matches("nav.kit-tabs"), under: row && Math.abs(row.getBoundingClientRect().top - bar.getBoundingClientRect().bottom) < 1, names: t.map((n) => n.textContent).join(), now: t.filter((n) => n.getAttribute("aria-current") === "page").map((n) => n.dataset.view).join(),
              low: t.filter((n) => n.getBoundingClientRect().height < 44 || n.getBoundingClientRect().width < 44).length, out: t.filter((n) => n.getBoundingClientRect().right > innerWidth).length, main: document.querySelectorAll("main").length }; });
          if (!r.row || !r.under || r.names !== want || r.now !== v || r.low || r.out || r.main !== 1 || !(await noHScroll(page))) wrong.push([lang, w, v, JSON.stringify(r)].join(" "));
        }
        await menu(page);
        const secs = await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent).join() + " " + ns.filter((n) => n.getAttribute("aria-current") === "page").map((n) => n.textContent).join());
        if (secs !== want + " " + want.split(",")[2]) wrong.push([lang, w, "menu", secs].join(" "));
        await shut(page);
      }
    }
    check("tabs: under the bar at every width, the same three in the menu, the one in use marked in both", !wrong.length, wrong.slice(0, 4).join(" | "));
    await page.setViewportSize({ width: 1280, height: 800 });
    const href = await page.$$eval(".kit-tab[data-view]", (ns) => ns.map((n) => n.getAttribute("href")).join());
    check("tabs: links to the addresses the other tools use", href === "./,./?view=cockpit,./?view=insights", href);
    await ctx.route("**/*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>Zz</p>" }));      // the new tab: nothing leaves the test
    const [other] = await Promise.all([ctx.waitForEvent("page"), page.click('.kit-tab[data-view="cockpit"]', { modifiers: ["Control"] })]);
    check("tabs: pressed with Ctrl it is the browser's new tab, and this page stays", /view=cockpit/.test(other.url()) && (await page.evaluate(() => S.view)) === "insights", other.url());
    check("tabs: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    const rep = await setup(browser, { width: 390, height: 844 }, { pass: "rep", touch: true }); await settled(rep.page);
    check("tabs: a seller has My clients in the middle, on a phone too", (await rep.page.$$eval(".kit-tab", (ns) => ns.map((n) => n.textContent).join())) === "All clients,My clients,Insights");
    await rep.ctx.close();
  });

  await run("base 2: a client's page has its own tabs only", async () => {
    for (const [w, h] of [[390, 844], [768, 1024], [1280, 800], [1280, 480]]) {
      const P = `client's tabs, ${w} x ${h}: `, { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: w < 1000 });
      await settled(page); await openIt(page, RICH_ID);
      const seen = await page.$$eval(".kit-tab", (ns) => ns.filter((n) => n.getClientRects().length).map((n) => [n.textContent.replace(/\d+$/, ""), n.getAttribute("aria-current")].join(":")));
      check(P + "Overview, Purchases, Details, History, one marked, the views not among them", seen.join() === "Overview:page,Purchases:,Details:,History:", seen.join());
      await page.evaluate(() => { document.querySelector("#drawer .drawer-body").style.minHeight = "3000px"; window.scrollTo(0, 1500); }); await page.waitForTimeout(120);
      const at = () => page.evaluate(() => ({ bar: Math.round(document.querySelector(".kit-head").getBoundingClientRect().bottom), tabs: Math.round(document.querySelector(".card-tabs").getBoundingClientRect().top) }));
      const p = await at(), goes = w < 600 || h < 520;
      check(P + (goes ? "scrolled, the bar goes and the tabs stand at the top edge" : "scrolled, the bar stays and the tabs stand under it"), goes ? p.bar <= 0 && p.tabs === 0 : p.bar === 56 && p.tabs === 56, JSON.stringify(p));
      if (goes) {
        // Tab goes on from the title, which may bring the page back up: it is scrolled down again before the bar takes the focus
        await page.keyboard.press("Tab"); await page.waitForTimeout(50); await page.evaluate(() => { window.scrollTo(0, 1500); document.querySelector(".kit-burger").focus({ preventScroll: true }); }); await page.waitForTimeout(120);
        const k = await at();
        check(P + "the keyboard in the bar brings it back, over the tabs' place", k.bar === 56 && k.tabs === 56, JSON.stringify(k));
      }
      await menu(page);
      check(P + "the views are in the menu", (await page.$$("#kit-menu [data-part=sections] a")).length === 3);
      await page.click('#kit-menu [data-kit-key="sec:2"]'); await page.waitForFunction(() => S.view === "insights" && !S.cardId);
      check(P + "and lead there", await page.isVisible('.kit-tab[data-view="insights"][aria-current="page"]') && !errors.length, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("base 3: what the phone's own menu held", async () => {
    const { ctx, page, calls, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await settled(page);
    check("old menu: it is gone, with its scrim", !(await page.$("#nav, #nav-scrim, .nav-drawer")) && (await page.evaluate(() => typeof openNav)) === "undefined");
    for (const v of ["cockpit", "insights", "clients"]) { await page.tap('.kit-tab[data-view="' + v + '"]'); await page.waitForFunction((x) => S.view === x, v); }
    await settled(page);
    check("old menu: Add a client and Download .xlsx are beside the search", await page.isVisible('.toolbar [data-act="add-client"]') && await page.isVisible('.toolbar [data-act="export"]'));
    await page.tap(".filters-toggle"); await page.waitForSelector(".toolbar.open");
    const has = await page.$$eval("#filters .field", (ns) => ns.filter((n) => n.getClientRects().length).map((n) => (n.querySelector("select") || {}).dataset ? n.querySelector("select").dataset.key : (n.querySelector("[data-facet-btn]") || { dataset: { facetBtn: "reset" } }).dataset.facetBtn));
    const lack = ["status", "owner", "type", "segment", "lifecycle", "abc", "contact", "sort", "reset"].filter((k) => !has.includes(k));
    check("old menu: sort, every filter and every checklist, Reset are in the filter panel", !lack.length && has.filter((k) => k === "owner").length === 2, lack.join() + " / " + has.join());
    for (const [key, v, want] of [["sort", "name.asc", "order_by"], ["status", "lead", "status"], ["type", "prospect", "record_type"], ["contact", "60", "not_contacted"]]) {
      const n = calls.length; await page.selectOption(`#filters select[data-key="${key}"]`, v); await settled(page);
      const q = calls.slice(n).filter((c) => c.action === "clients").pop() || {};
      check("old menu: " + key + " is asked of the service", q[want] !== undefined, JSON.stringify(q));
    }
    await page.tap("#filters .reset button"); await settled(page);
    for (const col of ["abc", "segment", "lifecycle", "owner"]) {
      await page.evaluate((c) => document.querySelector('#filters [data-facet-btn="' + c + '"]').click(), col); await page.waitForSelector("#facet-pop .fp-row");
      await page.evaluate(() => { document.querySelector("#facet-pop .fp-all input").click(); }); await page.evaluate(() => { [...document.querySelectorAll("#facet-pop .fp-list input")].slice(0, 2).forEach((b) => document.querySelector('#facet-pop .fp-list input[value="' + CSS.escape(b.value) + '"]').click()); });
      const n = calls.length; await page.tap("#facet-pop [data-act=fp-apply]"); await settled(page);
      const q = calls.slice(n).filter((c) => c.action === "clients").pop() || {}, key = { abc: "abc_classes", segment: "segments", lifecycle: "lifecycles", owner: "owners" }[col];
      check("old menu: two values of " + col + " at once", (q[key] || []).length === 2, JSON.stringify(q));
      await page.evaluate(() => resetFilters()); await settled(page);
    }
    await page.tap("#filters .fl-show"); await page.waitForFunction(() => !S.popping && !kitLayerOpen());      // the panel lies over the page since 24 Dec 2026
    await menu(page);
    check("old menu: the language, the amounts, who is signed in with their right and Lock are in the kit's menu", (await page.$$('#kit-menu [data-kit-key^="lang:"]')).length === 2 && await page.isVisible("#kit-menu .discreet")
      && /Tester\s*can edit/.test(await page.textContent("#kit-menu [data-part=person]")) && await page.isVisible('#kit-menu [data-kit-key="lock"]'));
    await shut(page);
    // a swipe in from the edge is nobody's now
    await page.evaluate(() => { const t = (x) => new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 300 });
      document.body.dispatchEvent(new TouchEvent("touchstart", { touches: [t(5)], changedTouches: [t(5)], bubbles: true })); document.body.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(200)], bubbles: true })); });
    check("old menu: a swipe from the edge opens nothing", !(await page.$("#kit-menu")) && !(await page.evaluate(() => kitLayerOpen())) && !errors.length, errors.join(" | "));
    await ctx.close();
  });

  await run("base 4: Hide amounts", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const eyes = [];
    for (const w of [390, 768, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(100); if (await page.$(".kit-head .discreet, main .discreet")) eyes.push(w); await openIt(page, RICH_ID); if (await page.$(".kit-head .discreet, #drawer .discreet")) eyes.push(w + " client"); await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.popping); }
    check("amounts: no eye in the bar nor on a client's page, at any width", !eyes.length, eyes.join());
    await menu(page);
    const group = await page.evaluate(() => { const b = document.querySelector("#kit-menu .discreet"), s = b.closest(".kit-p-sec"), r = b.getBoundingClientRect(); return [s.querySelector(".kit-p-lbl").textContent, b.textContent, b.getAttribute("aria-pressed"), r.height >= 44].join("|"); });
    check("amounts: a switch in the menu under With a client", group === "With a client|Hide amounts|false|true", group);
    await page.click("#kit-menu .discreet"); await page.waitForFunction(() => S.discreet);
    check("amounts: pressed, the menu stays, the switch says so and the sums are dots", (await page.getAttribute("#kit-menu .discreet", "aria-pressed")) === "true" && (await page.textContent("table.clients td.col-spend")).startsWith("•••"));
    await page.reload(); await settled(page);
    check("amounts: remembered on the device", await page.evaluate(() => S.discreet) && (await page.textContent("table.clients td.col-spend")).startsWith("•••") && !errors.length, errors.join(" | "));
    await page.evaluate(() => setLang("ru")); await menu(page);
    check("amounts: in Russian", /С клиентом/.test(await page.textContent("#kit-menu")) && /Скрыть суммы/.test(await page.textContent("#kit-menu .discreet")));
    await ctx.close();
  });

  for (const [w, h, touch] of [[390, 844, true], [768, 1024, true], [1280, 800, false]]) await run("base 5: boxes over the page, " + w, async () => {
    const { ctx, page, calls, errors } = await setup(browser, { width: w, height: h }, { touch });
    await settled(page);
    const P = "box, " + w + ": ", say = async (name, o) => { const x = await box(page, o); check(P + name + ": the focus goes in, stays, and comes back; the page behind is shut; Escape closes", !x.length, x.join(" | ")); };
    await say("the download", { button: '.toolbar [data-act="export"]', inside: "#expwrap .expbox" });
    if (w <= 1100) await page.evaluate(() => toggleFilters(true));
    await say("a column's checklist", { button: w > 1100 ? '.th-filter[data-facet="segment"]' : '.facet-btn[data-facet-btn="segment"]', inside: "#facet-pop", over: w > 1100 ? null : "#filters" });
    await page.evaluate(() => toggleFilters(false)); await page.waitForFunction(() => !S.popping && !kitLayerOpen());
    // the clients opened lately: the search field and the list under it are one box
    await page.evaluate(() => { S.recentRows = S.rows.slice(0, 4); });
    await say("the clients opened lately", { button: "#toolbar input[type=search]", inside: ".toolbar .field.search", gone: ".recent-drop" });
    // beside a panel on kitLayer the kit's own confirm: its focus comes back into the panel, Stay keeps the typing
    await openIt(page, RICH_ID);
    if (w <= 720) {
      for (const [name, button] of [["a note", "#drawer .add-note"], ["a contact", "#drawer .log-contact"], ["sizes", '#drawer [data-act="edit-sizes"]']]) await say(name, { button, inside: "#drawer .sheet" });
      await page.evaluate(() => setCardTab("cleanup")); await page.waitForTimeout(80);
      for (const f of ["name", "phone", "dob"]) await say("the field " + f, { button: `#drawer button[data-field="${f}"]`, inside: "#drawer .sheet" });
      await page.evaluate(() => setCardTab("overview")); await page.waitForTimeout(80);
      await press(page, "#drawer .add-note"); await page.waitForSelector("#note-text"); await page.keyboard.type("Zz typed");
      check(P + "opened in the panel, the cursor is in its field", (await page.inputValue("#note-text")) === "Zz typed");
      await page.keyboard.press("Escape"); await page.waitForSelector(".kit-confirm");
      check(P + "Escape with typing asks, over the panel", (await page.$$("#drawer .sheet")).length === 1);
      await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".kit-confirm")); await page.waitForTimeout(80);
      check(P + "Stay: the panel, the words and the focus are where they were", (await page.inputValue("#note-text")) === "Zz typed" && await page.evaluate(() => !!document.activeElement.closest(".sheet") && kitLayerOpen()));
      // the page behind is drawn again (a refresh): the panel is the same one, open, and the page is still shut
      await page.evaluate(() => { document.querySelector(".sheet-wrap").dataset.same = "1"; renderDrawer(); renderAll(); }); await page.waitForTimeout(120);
      check(P + "drawn again behind it: the same panel, the focus in it, the page shut", await page.evaluate(() => document.querySelector(".sheet-wrap").dataset.same === "1" && !!document.activeElement.closest(".sheet") && !!document.querySelector("#app[inert]") && !!document.querySelector("#drawer > .drawer-head[inert]")));
      const n = calls.length; await page.tap("#drawer .sheet .btn.primary"); await page.waitForFunction(() => !S.edit && !S.busy); await page.waitForTimeout(150);
      check(P + "saved: the panel closes, the page is free, the focus is on its button", calls.slice(n).some((c) => c.action === "add_note") && !(await page.$(".sheet-wrap")) && await page.evaluate(() => !kitLayerOpen() && !document.querySelector("#app[inert]") && document.activeElement.classList.contains("add-note")));
      await press(page, "#drawer .add-note"); await page.waitForSelector("#drawer .sheet");
    } else {
      await press(page, "#drawer .add-note"); await page.waitForSelector("#note-text");
      check(P + "from 721 px a form is in the page, not over it", !(await page.$(".sheet-wrap")) && !(await page.evaluate(() => kitLayerOpen())));
      await page.keyboard.press("Escape"); await page.waitForFunction(() => !S.edit && !S.popping); await page.waitForTimeout(60);
      check(P + "closed, the focus is on the button that opened it", await page.evaluate(() => document.activeElement.classList.contains("add-note")), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
      await page.evaluate(() => refreshCard()); await page.waitForTimeout(60);
      check(P + "and stays there when the client is read again behind the page", await page.evaluate(() => document.activeElement.classList.contains("add-note")), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
    }
    // Back closes a box and leaves nothing shut; Lock clears all
    await page.evaluate(() => { if (S.edit) cancelEdit(); }); await page.waitForFunction(() => !S.popping);
    await page.evaluate(() => closeCard()); await page.waitForFunction(() => !S.popping && !S.cardId); await settled(page);
    await press(page, '.toolbar [data-act="export"]'); await page.waitForSelector("#expwrap"); await page.goBack(); await page.waitForFunction(() => !S.exp); await page.waitForTimeout(80);
    check(P + "the browser's Back closes the download and frees the page", !(await page.$("#expwrap, body > [inert]")) && (await page.evaluate(() => S.ov.length)) === 0);
    await press(page, '.toolbar [data-act="export"]'); await page.waitForSelector("#expwrap"); await page.evaluate(() => lockNow()); await page.waitForTimeout(80);
    check(P + "Lock closes what is open", !(await page.$("#expwrap, .sheet-wrap, #facet-wrap")) && !(await page.evaluate(() => kitLayerOpen())));
    check(P + "no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("base 6: a press beside the clients opened lately", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page); await page.evaluate(() => { S.recentRows = S.rows.slice(0, 3); });
    await page.click("#toolbar input[type=search]"); await page.waitForSelector(".recent-drop");
    const b = await (await page.$(".filters-toggle")).boundingBox();
    await page.mouse.click(b.x + 10, b.y + 10); await page.waitForTimeout(100);
    check("lately: a press beside it closes it and does what was pressed", !(await page.$(".recent-drop")) && !!(await page.$(".toolbar.open")));
    await page.keyboard.press("Escape");
    await page.click("#toolbar input[type=search]"); await page.waitForSelector(".recent-drop"); await page.keyboard.type("Zz-А"); await settled(page); await page.waitForTimeout(350);
    check("lately: typing closes it, the words stay in the field", !(await page.$(".recent-drop")) && (await page.inputValue("#toolbar input[type=search]")) === "Zz-А" && !(await page.evaluate(() => kitLayerOpen())));
    await page.fill("#toolbar input[type=search]", ""); await page.waitForTimeout(350); await settled(page);
    await page.click("#toolbar input[type=search]"); await page.waitForSelector(".recent-drop"); await page.click(".recent-drop .rd-row");
    await drawerIdle(page);
    check("lately: a press on a client opens the page", !!(await page.evaluate(() => S.cardId)) && !(await page.evaluate(() => kitLayerOpen())) && !errors.length, errors.join(" | "));
    await ctx.close();
  });

  await run("base 7: sums and dates", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    const say = () => page.evaluate(() => [fmtSum(1204600000), fmtSum(-58330000.4), fmtSum(0), fmtSum(null), fmtSum(950, false), fmtShort(1204600000), fmtShort(474850000), fmtShort(48999), fmtDate("2026-09-29"), fmtDate("2026-05-03T10:00:00Z"), fmtDate(null), dayText(3, 3)].map((x) => x.replace(/\u00a0/g, "_")).join("|"));
    const en = await say(); await page.evaluate(() => setLang("ru")); const ru = await say();
    check("sums and dates: English", en === "1_204_600_000_so'm|−58_330_000_so'm|0_so'm|—|950|1.20bn|474.9m|48_999|29 Sep 2026|3 May 2026|—|3 Mar", en);
    check("sums and dates: Russian", /^1_204_600_000_сум\|−58_330_000_сум\|0_сум\|—\|950\|1,20.млрд\|474,9.млн\|48_999\|29 сен 2026\|3 мая? 2026\|—\|3 мар$/.test(ru), ru);
    await settled(page);
    const texts = [await page.textContent("main")];
    for (const id of [RICH_ID, "DLD-0001"]) for (const t of ["overview", "purchases", "cleanup", "history"]) { await openIt(page, id); await page.evaluate((x) => setCardTab(x), t); await page.waitForTimeout(60); texts.push(await page.textContent("#drawer")); }
    const bad = texts.flatMap((t) => t.match(/.{12}(UZS|\d\s?г\.|млн|млрд|\d+(\.\d+)?(bn|m)\b).{0,6}/g) || []).filter((x) => !/up to 40 m/.test(x));
    check("sums and dates: no short sum, no UZS and no «г.» on the list and a client's page", !bad.length, bad.slice(0, 5).join(" | "));
    await ctx.close();
  });

  await run("base 8: one layout by width", async () => {
    const at = CSS.flatMap(([f, s]) => (s.match(/@media[^{]*(pointer|hover|orientation)[^{]*/g) || []).map((m) => f + ": " + m.trim()));
    check("layout: no style asks for the pointer, the hand or the way the screen is held", !at.length, at.join(" | "));
    const shape = async (touch, w, h) => { const { ctx, page } = await setup(browser, { width: w, height: h }, { touch }); await settled(page);
      const boxes = () => page.evaluate(() => [...document.querySelectorAll("main > *, .toolbar > *, table.clients thead th, table.clients tbody tr:first-child td, #drawer > *, #drawer .ov-col, .head-acts .btn")].filter((n) => n.getClientRects().length).map((n) => { const r = n.getBoundingClientRect(); return [n.className, r.left, r.top, r.width].map((x) => (typeof x === "number" ? Math.round(x) : x)).join(":"); }).join("\n"));
      const a = await boxes(); await openIt(page, RICH_ID); const b = await boxes(); await ctx.close(); return a + "\n--\n" + b; };
    for (const [w, h] of [[768, 1024], [1024, 768], [1180, 820]]) { const a = await shape(false, w, h), b = await shape(true, w, h), i = a.split("\n").findIndex((l, k) => l !== b.split("\n")[k]); check(`layout ${w} x ${h}: a finger and a mouse see the same page`, a === b, a.split("\n")[i] + " / " + b.split("\n")[i]); }
    const hex = CSS.filter(([f]) => f !== "insights").flatMap(([f, s]) => (s.match(/#[0-9a-f]{3,8}\b(?![^{]*\{)|rgba?\((?!0, 26, 74)[^)]*\)|border-radius|box-shadow|color-mix/gi) || []).map((m) => f + ": " + m));
    check("look: no colour of its own, no round corner, no shadow in the styles (Insights' charts: its own task)", !hex.filter((x) => !/#fff/i.test(x)).length, hex.join(" | "));
  });

  await run("base 9: messages", async () => {
    for (const [w, h, touch] of [[390, 844, true], [768, 1024, true], [1024, 768, true], [1280, 800, false]]) {
      const P = `messages ${w} x ${h}: `, { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch }); await settled(page); await openIt(page, RICH_ID);
      await page.evaluate(() => toast("Zz done")); await page.waitForTimeout(2700); const still = await page.evaluate(() => document.querySelector("#toast").classList.contains("show")); await page.waitForTimeout(600);
      check(P + "the passing one is there three seconds", still && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show"))));
      await page.evaluate(() => { toastStay("Zz the first line that says at some length what was refused and why it was"); toastStay("Zz the second"); });
      const over = [];
      for (const start of ["note", "contact", "sizes", "prefs", "name"]) {
        await page.evaluate((s) => { if (s === "note") startEdit({ kind: "note", note: "" }); else if (s === "contact") startEdit({ kind: "contact", ...contactValues(S.card.client) }); else if (s === "name") startEdit({ kind: "field", field: "name", source: "value", value: "Zz", basis: "" }); else startPersonal(s, S.card); }, start);
        await page.waitForTimeout(120);
        const n = await page.$$eval("#drawer form.editor :is(input, textarea, select)", (ns) => ns.length);
        for (let i = 0; i < n; i++) {
          await page.evaluate((k) => { const f = [...document.querySelectorAll("#drawer form.editor :is(input, textarea, select)")][k]; if (f && !f.disabled) f.focus(); }, i); await page.waitForTimeout(15);
          const bad = await page.evaluate(() => { const a = document.activeElement.getBoundingClientRect(), t = document.querySelector("#toast-stay").getBoundingClientRect(); return a.bottom > t.top + 1 && a.top < t.bottom - 1 && a.right > t.left && a.left < t.right ? document.activeElement.id || document.activeElement.name : ""; });
          if (bad) over.push(start + " " + bad);
        }
        await page.evaluate(() => cancelEdit()); await page.waitForFunction(() => !S.popping);
      }
      check(P + "a line that stays lies over no field in use", !over.length, over.join(" | "));
      await page.waitForTimeout(3300);
      check(P + "it stays until it is closed", (await page.$$("#toast-stay > div")).length === 2 && !errors.length, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("base 10: the pieces of parts.js", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await page.evaluate(() => { document.querySelector("#list-host").innerHTML = ""; window.__got = [];
      const rows = [{ id: "a", cells: ["Zz One", chip("Active"), "1"], open: () => __got.push("a"), name: "Zz open one" }, ["Zz Two", "—", "2"]];
      document.querySelector("#list-host").append(frame("Zz title", "Zz aside", [figures([tile({ label: "Zz", val: "7", sub: "z" }), tile({ label: "Zy", val: "8", onclick: () => __got.push("tile") })]), kitTable("zz-tbl", 500, [{ label: "Client" }, { label: "Status" }, { label: "Sum", r: true }], rows, "Zz table"),
        folded("Zz more", [el("p", { id: "zz-in", text: "Zz inside" })]), stateBox("empty", "Zz nothing", { label: "Zz again", run: () => __got.push("again") }), stateBox("error", "Zz wrong"), stateBox("loading", "Zz wait")], "", "zz-frame")); });
    const wide = await page.evaluate(() => { const f = document.querySelector("#zz-frame"), cs = getComputedStyle(f), t = f.querySelector("table"); return { frame: cs.borderTopWidth + " " + cs.borderTopColor, h: f.querySelector("h2").textContent, aside: f.querySelector(".aside").textContent, cells: f.querySelectorAll(".stat").length,
      row: getComputedStyle(t.rows[1]).display, head: t.querySelector("thead").getClientRects().length > 0, scope: [...t.rows[1].cells].map((c) => c.tagName + (c.dataset.label || "")).join(), alert: f.querySelector(".err-box").getAttribute("role"), shut: f.querySelector("#zz-in").checkVisibility({ contentVisibilityAuto: true }) }; });
    check("pieces: a frame with its navy edge, title and aside, figures, a table, a closed block, an error said aloud", wide.frame === "3px rgb(8, 41, 102)" && wide.h === "Zz title" && wide.aside === "Zz aside" && wide.cells === 2 && wide.row === "table-row" && wide.head && wide.scope === "TH,TDStatus,TDSum" && wide.alert === "alert" && !wide.shut, JSON.stringify(wide));
    await page.click("#zz-frame button.stat"); await page.focus('#zz-frame tr[data-id="a"]'); await page.keyboard.press("Enter"); await page.click("#zz-frame >> text=Zz again"); await page.click("#zz-frame summary");
    check("pieces: what can be pressed answers, a row by the keyboard too", (await page.evaluate(() => __got.join())) === "tile,a,again" && await page.isVisible("#zz-in"));
    await page.evaluate(() => { document.querySelector("#zz-frame").style.width = "480px"; }); await page.waitForTimeout(120);
    check("pieces: in a narrow frame the table is a block a row, whatever the window", (await page.evaluate(() => getComputedStyle(document.querySelector("#zz-frame tbody tr")).display)) !== "table-row" && !errors.length, errors.join(" | "));
    await ctx.close();
  });
};
