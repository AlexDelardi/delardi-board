// The CRM's checks, the new look as one whole (slice 6.5b, B5): what the review of the base found, each with its test.
//   whole 1: a sum is never cut, whatever the data: the list drops a column by itself     whole 2: a checklist, the keyboard, Back
//   whole 3: a client that opens closes what lay over the list                            whole 4: a line that stays covers no button
//   whole 5: the menu, a phone turned, a checklist that failed, words
//   whole 6: Add a client on the kit's controller, and its answer that comes late
//   whole 7: the look: the air in a client's head, the signs on the buttons, notes and contacts, a phone's list
//   whole 8: the bars of a chart, and what a sheet of paper shows     whole 9: every word is written once
// Run by qa/test.js: node qa/test.js whole
"use strict";
const { mock, check, setup, settled, drawerIdle, CF, yes, no } = require("./lib");

async function full(browser, w, h, opts = {}, patch) {
  const plain = mock.handle;
  mock.handle = (b) => { const r = mock.handleFull(b); return patch ? patch(b, r) : r; };
  const s = await setup(browser, { width: w, height: h }, opts);
  await settled(s.page);
  return { ...s, close: async () => { mock.handle = plain; await s.ctx.close(); } };
}
const size = async (page, w, h) => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(60); await page.waitForFunction(() => !S.popping); };
const lang = async (page, l) => { await page.evaluate((x) => { if (LANG !== x) setLang(x); }, l); await settled(page); };
const lately = (page) => page.evaluate(() => { S.recentRows = S.rows.slice(0, 4); });
// nothing is shut and nothing lies over the page
const free = (page) => page.evaluate(() => !kitLayerOpen() && !document.querySelector("body > [inert], #app [inert]"));
const LINES = ["Zz the first line that says at some length what was refused and why it was so.", "Zz the second line that says at some length what was refused."];

module.exports = async (run, browser) => {
  await run("whole 1: the sums of the list", async () => {
    // the widest there is: eleven figures, long words in every column, a name of capitals
    const s = await full(browser, 1280, 800, {}, (b, r) => {
      if (b.action !== "clients" || r[0] !== 200) return r;
      const rows = r[1].rows.map((x, i) => (i % 5 ? x : { ...x, lifetime_spend_uzs: 88888888888, review_status: i % 2 ? "lead" : "merged", merged_into: "DLD-0001", rfm_segment: "At risk - high value", lifecycle_status: "Reactivation",
        client_owner: "Zz-Шамшиддинова М.", owner_active: false, display_name: i % 3 ? x.display_name : "ZZ-ЩЁЛКОВСКАЯ-МУХАММАДЖОНОВА ЖЮЩЪЫ" }));
      return [200, { ...r[1], rows }];
    });
    const { page } = s;
    const at = () => page.evaluate(() => {
      const f = document.querySelector(".list-frame"), box = f.getBoundingClientRect(), out = [];
      if (getComputedStyle(f).overflowX !== "visible") out.push("the frame hides what is too wide");
      if (document.documentElement.scrollWidth > innerWidth) out.push("the page scrolls sideways");
      for (const n of document.querySelectorAll("table.clients thead th, table.clients tbody :is(th, td)")) {
        if (!n.getClientRects().length) continue;
        const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect();
        if (q.width && (q.right > box.right || q.left < box.left)) { out.push(n.textContent.slice(0, 30) + " ends " + Math.round(q.right - box.right) + " px outside"); break; }
      }
      const heads = [...document.querySelectorAll("table.clients thead th")].filter((n) => n.getClientRects().length).map((n) => n.querySelector(".th-sort").dataset.sort);
      return { out, heads };
    });
    for (const l of ["en", "ru"]) {
      await lang(page, l);
      const bad = {}, heads = {};
      for (const w of [360, 390, 720, 721, 722, 768, 834, 842, 951, 1023, 1024, 1025, 1101, 1180, 1241, 1260, 1262, 1279, 1280, 1281, 1366, 1440]) {
        await size(page, w, 900);
        const got = await at();
        if (got.out.length) bad[w] = got.out;
        heads[w] = got.heads;
      }
      check(`sums, ${l}: with the widest data every figure stands whole inside the frame at every edge`, !Object.keys(bad).length, JSON.stringify(bad));
      check(`sums, ${l}: from 721 px the name and the lifetime spend always have their column`, Object.entries(heads).every(([w, h]) => w <= 720 || (h[0] === "name" && h[h.length - 1] === "spend")), JSON.stringify(heads));
    }
    // a frame narrower than any edge foresees: the next column goes by itself, its value stands under the name, its filter in the panel
    await size(page, 1024, 900);
    await page.addStyleTag({ content: "#list-host { max-width: 560px; }" });
    await page.evaluate(() => fitList());
    const got = await at();
    check("sums: in a narrower frame the next column goes by itself", !got.out.length && got.heads.length < 7, JSON.stringify(got));
    const kept = await page.evaluate(() => { const gone = ["abc", "contact", "owner"].filter((c) => !document.querySelector(`table.clients thead [data-sort="${c}"]`).getClientRects().length);
      return { gone, under: gone.every((c) => [...document.querySelectorAll("table.clients .fo-" + c)].some((n) => n.getClientRects().length)), sorts: gone.every((c) => sortOptions().some(([k]) => k.startsWith(c + "."))),
        fields: gone.filter((c) => c !== "contact").every((c) => getComputedStyle(document.querySelector(`.${c}-field`)).display !== "none") }; });
    check("sums: what went stands under the name, can be sorted by and filtered in the panel", kept.gone.length > 0 && kept.under && kept.sorts && kept.fields, JSON.stringify(kept));
    check("sums: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("whole 2: a column's checklist, the keyboard and Back", async () => {
    // nine values and more: the checklist has its search
    const many = (b, r) => (b.action !== "facets" || r[0] !== 200 ? r : [200, { ...r[1], values: r[1].values.concat(Array.from({ length: 9 }, (_, i) => ({ value: "Zz seg " + i, count: 1 }))) }]);
    for (const [w, h] of [[360, 640], [390, 844], [720, 900], [1280, 800]]) {
      const s = await full(browser, w, h, { touch: w <= 720 }, many), { page } = s, P = `checklist, ${w}: `, phone = w <= 720;
      if (phone) { await page.click(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen()); }
      await page.click(phone ? '#filters [data-facet-btn="segment"]' : '.th-filter[data-facet="segment"]');
      await page.waitForSelector("#facet-pop .fp-q");
      await page.click("#facet-pop .fp-q"); await page.keyboard.type("Zz sg"); await page.keyboard.press("ArrowLeft");
      await page.setViewportSize({ width: w, height: h - 300 }); await page.waitForTimeout(200);
      await page.keyboard.type("e");
      const q = await page.evaluate(() => { const n = document.querySelector("#facet-pop .fp-q"); return { text: n.value, at: n.selectionStart, in: document.activeElement === n, shown: document.querySelectorAll("#facet-pop .fp-list .fp-row").length }; });
      check(P + "the phone's keyboard makes the window lower: the field, its text and the cursor stay", q.text === "Zz seg" && q.at === 5 && q.in && q.shown === 9, JSON.stringify(q));
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(200);
      if (phone) {
        await page.goBack(); await page.waitForFunction(() => !S.popping && !document.querySelector("#facet-wrap"));
        check(P + "Back closes the checklist alone, the panel under it stays, with the focus on its button", await page.evaluate(() => !!document.querySelector(".toolbar.open") && kitLayerOpen() && document.activeElement.dataset.facetBtn === "segment"), await page.evaluate(() => document.activeElement.className));
        await page.goBack(); await page.waitForFunction(() => !S.popping && !S.filterPanel);
        check(P + "Back again closes the panel, still in the tool", (await free(page)) && /\/crm\//.test(page.url()) && await page.evaluate(() => S.ov.length === 0));
        // closed by its own buttons: no step of the history is left
        for (const how of ["×", "Apply", "Escape", "beside", "Show"]) {
          await page.click(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
          await page.click('#filters [data-facet-btn="segment"]'); await page.waitForSelector("#facet-pop .fp-q");
          if (how === "×" || how === "Show") await page.click("#facet-pop .close"); else if (how === "Apply") await page.click("#facet-pop [data-act=fp-apply]");
          else if (how === "Escape") await page.keyboard.press("Escape"); else await page.mouse.click(w / 2, 12);
          await page.waitForFunction(() => !S.popping && !S.facet);
          const one = await page.evaluate(() => S.ov.join() === "filters" && history.state.depth === 1 && !!S.filterPanel);
          await page.click("#filters .fl-show"); await page.waitForFunction(() => !S.popping && !S.filterPanel); await settled(page);
          check(P + how + " closes the checklist and leaves no step behind", one && (await free(page)) && await page.evaluate(() => S.ov.length === 0 && !(history.state && history.state.depth)));
        }
      }
      check(P + "no console errors", !s.errors.length, s.errors.join(" | "));
      await s.close();
    }
    // opened from a heading on a wide window, then the window is a phone's: Back closes it and stays; and the other way round
    const s = await full(browser, 1024, 700, { touch: true }), { page } = s;       // under 1024 px no heading has a checklist, the panel has them all
    await page.click('.th-filter[data-facet="abc"]'); await page.waitForSelector("#facet-pop .fp-row");
    await page.click("#facet-pop .fp-list .fp-row input");
    const ticked = () => page.evaluate(() => S.facet && S.facet.chosen.size);
    const n = await ticked();
    await size(page, 390, 844);
    check("checklist, turned: upright it is still open, what was ticked too", (await ticked()) === n && await page.isVisible("#facet-pop"));
    await page.goBack(); await page.waitForFunction(() => !S.popping && !S.facet);
    check("checklist, turned: Back closes it and stays in the tool", (await free(page)) && /\/crm\//.test(page.url()) && await page.evaluate(() => S.ov.length === 0));
    await page.click(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
    await page.click('#filters [data-facet-btn="segment"]'); await page.waitForSelector("#facet-pop .fp-row");
    await size(page, 844, 700); await page.waitForFunction(() => !S.popping && S.filterPanel);
    check("checklist, turned back: both are open, neither is a step of the history", await page.evaluate(() => !!S.facet && !!S.filterPanel && S.ov.length === 0 && !(history.state && history.state.depth)));
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(80);
    check("checklist, turned back: Escape twice, the page is free", await free(page));
    check("checklist, turned: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("whole 3: a client opens over what is open on the list", async () => {
    for (const [w, h] of [[390, 844], [768, 1024], [1280, 800]]) for (const what of ["lately", "a checklist", "the panel", "the panel and a checklist"]) for (const how of ["Forward", "an address", "a link"]) {
      const phone = w <= 720;
      if (phone && how === "Forward" && what !== "lately") continue;      // the panel is a step of the history there: nothing lies ahead
      if (w < 1024 && what === "a checklist") continue;                   // there it is only over the panel
      if (w >= 1280 && what === "the panel and a checklist") continue;    // every column has its heading, the panel no checklist
      const s = await full(browser, w, h, { touch: phone }), { page } = s, P = `over the list, ${w}, ${what}, ${how}: `;
      if (how === "Forward") { await page.evaluate(() => { openCard("DLD-0001"); }); await drawerIdle(page); await page.goBack(); await page.waitForFunction(() => !S.cardId && !S.popping); await settled(page); await page.waitForTimeout(80); await page.evaluate(() => document.activeElement.blur()); }
      if (what === "lately") { await lately(page); await page.click("#toolbar input[type=search]"); await page.waitForSelector(".recent-drop"); }
      if (/panel/.test(what)) { await page.click(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen()); }
      if (/checklist/.test(what)) { await page.evaluate(() => { [...document.querySelectorAll('.th-filter[data-facet="segment"], #filters [data-facet-btn="segment"]')].find((n) => n.getClientRects().length && !n.closest("[inert]")).click(); }); await page.waitForSelector("#facet-pop .fp-row"); }
      if (how === "Forward") await page.goForward(); else if (how === "an address") await page.evaluate(() => { location.hash = "#DLD-0001"; }); else await page.evaluate(() => { openCard("DLD-0001"); });
      await page.waitForFunction(() => S.cardId === "DLD-0001" && !S.popping); await drawerIdle(page);
      const gone = !(await page.$(".recent-drop, #facet-wrap, .toolbar.open"));
      await page.click('#drawer .card-tab[data-tab="purchases"]', { timeout: 1500 }).catch(() => {});
      const tab = await page.evaluate(() => S.cardTab), ok = await free(page);
      await page.click("#card-back", { timeout: 1500 }).catch(() => {}); await page.waitForFunction(() => !S.popping);
      await page.waitForTimeout(60);
      const list = await page.evaluate(() => !S.cardId && !location.hash);
      check(P + "it is closed, the client's page answers, Back brings the list", gone && ok && tab === "purchases" && list, JSON.stringify({ gone, ok, tab, list }));
      if (s.errors.length) check(P + "no console errors", false, s.errors.join(" | "));
      await s.close();
    }
  });

  await run("whole 4: a line that stays covers no button of a box", async () => {
    const ON = { "the panel": "#filters button, #filters select", "a checklist": "#facet-pop .close, #facet-pop .fp-actions button", "the download": "#expwrap button, #expwrap input" };
    for (const [w, h] of [[360, 568], [390, 700], [768, 1024], [844, 390], [1024, 768], [1280, 800]]) {
      const s = await full(browser, w, h, { touch: w < 900 }), { page } = s;
      for (const l of ["en", "ru"]) for (const when of ["before", "after"]) for (const [what, sel] of Object.entries(ON)) {
        await lang(page, l);
        const say = () => page.evaluate((x) => x.forEach(toastStay), LINES);
        if (when === "before") await say();
        if (what === "the download") { await page.evaluate(() => openExport()); await page.waitForSelector("#expwrap form"); }
        else if (what === "the panel" || w < 1024) { await page.evaluate(() => toggleFilters(true)); await page.waitForFunction(() => kitLayerOpen()); }
        if (what === "a checklist") { await page.evaluate(() => { [...document.querySelectorAll('.th-filter[data-facet="abc"], #filters [data-facet-btn="segment"]')].find((n) => n.getClientRects().length).click(); }); await page.waitForSelector("#facet-pop .fp-row"); }
        if (when === "after") await say();
        await page.waitForTimeout(60);
        // every button, brought into sight inside its box, is the one under the finger
        const bad = await page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((n) => n.getClientRects().length && !n.disabled).map((n) => {
          n.scrollIntoView({ block: "nearest" });
          const r = n.getBoundingClientRect(), wrong = [[.5, .5], [.1, .15], [.9, .85]].some(([x, y]) => { const e = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); return !e || !(n.contains(e) || e.contains(n) && !e.matches("body, html") || (n.labels && [...n.labels].some((k) => k.contains(e)))) || e.closest("#toast-stay"); });
          return wrong ? (n.textContent.trim().slice(0, 20) || n.className || n.tagName) + " " + Math.round(r.top) + ".." + Math.round(r.bottom) : "";
        }).filter(Boolean), sel);
        check(`lines, ${w}x${h}, ${l}, ${what}, said ${when}: every button can be pressed`, !bad.length, bad.join(" | "));
        await page.evaluate(() => { const x = document.querySelector("#toast-stay"); while (document.querySelector("#toast-stay")) toastStayOff(document.querySelector("#toast-stay > div")); });
        for (let i = 0; i < 3 && !(await free(page)); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(60); await page.waitForFunction(() => !S.popping); }
      }
      check(`lines, ${w}x${h}: no console errors`, !s.errors.length, s.errors.join(" | "));
      await s.close();
    }
  });

  await run("whole 5: the smaller points", async () => {
    // the menu keeps the focus when the amounts are hidden from a client's page
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      const s = await full(browser, w, h), { page } = s;
      await page.evaluate(() => { openCard("DLD-0001"); }); await drawerIdle(page);
      await page.click(".kit-burger"); await page.waitForSelector("#kit-menu"); await page.focus("#kit-menu .discreet");
      await page.keyboard.press("Space"); await page.waitForTimeout(80);
      const first = await page.evaluate(() => [S.discreet, document.activeElement.classList.contains("discreet"), !!document.activeElement.closest("#kit-menu")].join());
      await page.keyboard.press("Space"); await page.waitForTimeout(80);
      check(`menu, ${w}: Hide amounts on a client's page keeps the focus on its switch`, first === "true,true,true" && await page.evaluate(() => !S.discreet), first);
      await page.keyboard.press("Escape"); await page.waitForTimeout(80);
      check(`menu, ${w}: closed, the focus is on its button`, await page.evaluate(() => document.activeElement.classList.contains("kit-burger")));
      await s.close();
    }
    // a phone turned while "Opened lately" is open
    const t = await full(browser, 390, 844, { touch: true });
    await lately(t.page); await t.page.tap("#toolbar input[type=search]"); await t.page.waitForSelector(".recent-drop");
    for (const [w, h] of [[844, 390], [390, 844]]) {
      await size(t.page, w, h);
      check(`turned to ${w}: the search keeps the focus and "Opened lately" is open under it`, await t.page.evaluate(() => document.activeElement.matches("#toolbar input[type=search]") && !!document.querySelector(".recent-drop") && kitLayerOpen()));
    }
    await t.page.keyboard.press("Escape"); await t.page.waitForTimeout(60);
    check("turned: Escape closes it and the page is free", !(await t.page.$(".recent-drop")) && await free(t.page));
    await t.page.evaluate(() => document.activeElement.blur()); await t.page.tap("#toolbar input[type=search]"); await t.page.waitForSelector(".recent-drop"); await size(t.page, 844, 390);
    const b = await (await t.page.$(".filters-toggle")).boundingBox();
    await t.page.touchscreen.tap(b.x + 10, b.y + 10); await t.page.waitForTimeout(80);
    check("turned: one press beside it does what was pressed", !(await t.page.$(".recent-drop")) && await t.page.evaluate(() => !!S.filterPanel));
    await t.page.keyboard.press("Escape"); await t.page.waitForTimeout(60);
    // typed and not asked for yet, then turned: the words and the cursor stay
    await t.page.tap("#toolbar input[type=search]"); await t.page.keyboard.type("Zz-А"); await t.page.setViewportSize({ width: 390, height: 844 }); await t.page.waitForTimeout(80); await t.page.keyboard.type("б");
    check("turned: what is being typed in the search stays, with the cursor", (await t.page.inputValue("#toolbar input[type=search]")) === "Zz-Аб", await t.page.inputValue("#toolbar input[type=search]"));
    check("turned: no console errors", !t.errors.length, t.errors.join(" | "));
    await t.close();
    // words that were left in English, and a tab that has another name now
    const ru = await full(browser, 1280, 800, { locale: "ru-RU" });
    await ru.page.evaluate(() => { if (LANG !== "ru") setLang("ru"); }); await settled(ru.page);
    const words = await ru.page.evaluate(() => [tr("Added"), tr("Checking…"), tr("A Telegram chat may belong to this client: see Details."), tr("Details")]);
    check("words: Added, Checking and Details in Russian", words[0] === "Добавлено" && words[1] === "Проверяем…" && words[2].includes("«" + words[3] + "»"), words.join(" | "));
    await ru.close();
    // a checklist that could not be loaded
    let broken = true;
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      broken = true;
      const s = await full(browser, w, h, { touch: w < 700 }, (b, r) => (b.action === "facets" && broken ? [500, { error: "Zz broken." }] : r)), { page } = s;
      if (w < 700) { await page.click(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen()); }
      await page.click(w < 700 ? '#filters [data-facet-btn="segment"]' : '.th-filter[data-facet="segment"]'); await page.waitForSelector("#facet-pop [role=alert]");
      const at = await page.evaluate(() => ({ text: document.querySelector("#facet-pop [role=alert]").textContent, close: !!document.querySelector("#facet-pop .close"), focus: document.activeElement.textContent, in: !!document.activeElement.closest("#facet-pop") }));
      check(`checklist failed, ${w}: it says so, with Try again under the cursor and a way to close it`, /Zz broken/.test(at.text) && at.close && at.focus === "Try again" && at.in, JSON.stringify(at));
      broken = false; await page.keyboard.press("Enter"); await page.waitForSelector("#facet-pop .fp-row input");
      check(`checklist failed, ${w}: Try again brings the values, the focus in them`, await page.evaluate(() => !!document.activeElement.closest("#facet-pop .fp-row, #facet-pop .fp-q")));
      await page.keyboard.press("Escape"); await page.waitForFunction(() => !S.facet);
      await s.close();
    }
  });

  await run("whole 6: Add a client", async () => {
    const BTN = '.toolbar [data-act="add-client"]';
    const inBox = (page) => page.evaluate(() => !!document.querySelector("#addwrap .addbox") && document.querySelector("#addwrap .addbox").contains(document.activeElement));
    const asked = (page) => page.waitForSelector(CF), answer = (page, leave) => (leave ? yes : no)(page);
    for (const [w, h, locale] of [[390, 844, "ru-RU"], [834, 1194, "en-GB"], [1280, 800, "ru-RU"]]) {
      const s = await full(browser, w, h, { touch: w < 1000, locale }), { page } = s, P = `add, ${w}: `;
      const open = async () => { await page.click(BTN); await page.waitForSelector("#addwrap .addbox"); await page.waitForTimeout(40); };
      const gone = () => page.waitForFunction(() => !S.add && !S.popping && !document.querySelector("#addwrap"));
      await open();
      check(P + "it opens on the kit's controller, the cursor in the name, the page behind shut", await page.evaluate(() => kitLayerOpen() && document.activeElement.id === "add-name" && document.querySelector("#app").inert));
      let out = 0;
      for (const key of ["Tab", "Shift+Tab"]) for (let i = 0; i < 25; i++) { await page.keyboard.press(key); if (!(await inBox(page))) out++; }
      check(P + "the keyboard stays in it", out === 0, out);
      // drawn again with the focus on a control: it stays in the form
      await page.focus("#addwrap .close"); await page.evaluate(() => renderAll());
      check(P + "drawn again, the focus is still in it and the page still shut", await inBox(page) && await page.evaluate(() => document.querySelector("#app").inert && kitLayerOpen()));
      for (const [how, go] of [["Escape", () => page.keyboard.press("Escape")], ["×", () => page.click("#addwrap .close")], ["Cancel", () => page.click("#addwrap .form-actions .subtle")],
        ["the browser's Back", () => page.evaluate(() => history.back())], ["a press beside it", () => page.evaluate(() => document.querySelector("#addwrap .add-scrim").click())]]) {
        if (!(await page.$("#addwrap"))) await open();
        await go(); await gone(); await page.waitForTimeout(40);
        check(P + `${how} closes it, the page is free, the focus is on its button`, await free(page) && await page.evaluate((b) => document.activeElement === document.querySelector(b) && !S.ov.length && !(history.state && history.state.depth), BTN), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 90)));
      }
      // with something typed: Escape asks once, over the form; Stay goes back to the field
      await open(); await page.keyboard.type("Zz-Поздний Ответ");
      await page.keyboard.press("Escape"); await asked(page); await answer(page, false); await page.waitForFunction(() => !kitUnsavedAsking());
      check(P + "Escape asks first; Stay leaves the words, the cursor in the field", (await page.inputValue("#add-name")) === "Zz-Поздний Ответ" && await page.evaluate(() => document.activeElement.id === "add-name" && document.querySelector("#app").inert));
      await page.keyboard.press("Escape"); await asked(page); await answer(page, true); await gone();
      check(P + "Leave closes it and frees the page", await free(page));
      await open(); await page.evaluate(() => { S.add.name = "Zz"; lockDown(); });
      check(P + "Lock closes it without asking", await page.evaluate(() => !S.add && !document.querySelector("#addwrap") && !kitLayerOpen()));
      check(P + "no console errors", !s.errors.length, s.errors.join(" | "));
      await s.close();
    }
    // the form's look: the kit's edges on its choices, a phone's buttons at the foot of the window, 44 px
    for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) {
      const s = await full(browser, w, h, { touch: w < 700, locale: "ru-RU" }), { page } = s;
      await page.click(BTN); await page.waitForSelector("#addwrap .addbox");
      const m = await page.evaluate(() => {
        const box = document.querySelector(".addbox"), r = box.getBoundingClientRect(), act = box.querySelector(".form-actions").getBoundingClientRect();
        return { side: box.scrollWidth - box.clientWidth, low: [...box.querySelectorAll("button, input:not([type=radio]), select, .opt")].filter((n) => n.getBoundingClientRect().height < 43.5).map((n) => n.id || n.className).join(), act: Math.round(act.bottom - innerHeight), box: [r.top, r.bottom, innerHeight].map(Math.round).join() };
      });
      check(`add, look ${w}: nothing sideways, 44 px everywhere`, m.side <= 0 && !m.low, JSON.stringify(m));
      check(`add, look ${w}: Add and Cancel are in sight without scrolling`, m.act <= 0, JSON.stringify(m));
      await s.close();
    }
    // the answer that comes late: the form was left while the save was on its way
    for (const [w, lang2] of [[390, "ru"], [1280, "en"]]) for (const what of ["on the list", "on another client", "another form open", "refused", "locked", "the question open"]) {
      mock.reset();
      let go = null, refuse = false;
      const s = await full(browser, w, 844, { locale: lang2 === "ru" ? "ru-RU" : "en-GB" }), { page } = s, P = `late, ${w}, ${what}: `;
      await page.route("**/*", async (route) => {
        const b = route.request().postData() || "";
        if (!/"action":"client_add"/.test(b)) return route.fallback();
        await new Promise((res) => { go = res; });
        return refuse ? route.fulfill({ status: 400, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "Zz refused." }) }) : route.fallback();
      });
      await page.click(BTN); await page.waitForSelector("#addwrap .addbox");
      await page.fill("#add-name", "Zz-Поздний Ответ"); await page.click("#add-ok");
      for (let i = 0; i < 40 && !go; i++) await page.waitForTimeout(25);
      if (what === "locked") await page.evaluate(() => lockDown());
      else {
        await page.evaluate(() => history.back()); await asked(page);
        if (what !== "the question open") { await answer(page, true); await page.waitForFunction(() => !S.add && !S.popping && !kitLayerOpen()); }
      }
      if (what === "on another client") { await page.evaluate(() => { openCard("DLD-0003"); }); await drawerIdle(page); }
      if (what === "another form open") { await page.click(BTN); await page.waitForSelector("#addwrap .addbox"); await page.fill("#add-name", "Zz-Другая"); }
      refuse = what === "refused";
      const was = await page.evaluate(() => [S.cardId, location.hash, S.ov.join()].join("|"));
      go(); await page.waitForTimeout(500); await page.waitForFunction(() => !S.popping);
      const at = await page.evaluate(() => ({ now: [S.cardId, location.hash, S.ov.join()].join("|"), toast: document.querySelector("#toast").textContent, shown: document.querySelector("#toast").classList.contains("show"), stay: (document.querySelector("#toast-stay") || {}).textContent || "", typed: S.add && S.add.name, busy: S.addBusy }));
      if (what === "the question open") {
        await drawerIdle(page);
        check(P + "saved: the question goes, the new client opens as always", await page.evaluate(() => /^PRS-\d+$/.test(S.cardId) && !kitUnsavedAsking() && !S.add && !document.querySelector("#addwrap")) && await free(page), JSON.stringify(at));
      } else {
        check(P + "the page stays as it is", at.now === was, JSON.stringify([was, at]));
        if (what === "refused") check(P + "a line that stays says it was not saved", /Zz refused/.test(at.stay) && !at.shown, JSON.stringify(at));
        else if (what === "locked") check(P + "a locked page says nothing", !/PRS-/.test(at.toast + at.stay), JSON.stringify(at));
        else check(P + "a line says which record it became", new RegExp((lang2 === "ru" ? "^Сохранено" : "^Saved") + ": PRS-\\d+\\.$").test(at.toast) && at.shown, JSON.stringify(at));
        if (what === "another form open") check(P + "what is being typed now is left alone", at.typed === "Zz-Другая" && !at.busy, JSON.stringify(at));
      }
      check(P + "no console errors", !s.errors.filter((x) => !/400/.test(x)).length, s.errors.join(" | "));
      await s.close();
    }
  });

  await run("whole 7: the look", async () => {
    for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [834, 1194], [1280, 800]]) for (const l of ["en", "ru"]) {
      const s = await full(browser, w, h, { touch: w < 1000, locale: l === "ru" ? "ru-RU" : "en-GB" }), { page } = s, P = `look, ${w}, ${l}: `;
      await page.evaluate(() => { openCard("DLD-0001"); }); await drawerIdle(page);
      // the head: 16 to 20 px between the name, the figures, the buttons and the tabs
      const gaps = await page.evaluate(() => { const r = [".head-id", ".head-figs", ".head-acts", ".card-tabs"].map((x) => document.querySelector("#drawer " + x)).filter(Boolean).map((n) => n.getBoundingClientRect()); return r.slice(1).map((x, i) => Math.round(x.top - r[i].bottom)); });
      check(P + "16 to 20 px between the name, the figures, the buttons and the tabs", gaps.length >= 2 && gaps.every((g) => g >= 16 && g <= 20), gaps.join());
      const acts = await page.$$eval("#drawer .head-acts .ph-acts a", (as) => as.map((a) => ({ t: a.textContent, svg: a.querySelectorAll("svg[aria-hidden=true]").length, h: a.getBoundingClientRect().height, name: a.getAttribute("aria-label") })));
      check(P + "each way to reach the client has its sign and its word", acts.length === (w < 721 ? 1 : 3) && acts.every((a) => a.svg === 1 && a.t && a.h >= 44 && /\d/.test(a.name)), JSON.stringify(acts));
      if (w < 721) {
        const foot = await page.$eval("#drawer .drawer-foot", (f) => { const k = [...f.children], r = k.map((x) => x.getBoundingClientRect()); const room = k.map((x) => { const g = document.createRange(); g.selectNodeContents(x); const q = g.getBoundingClientRect(), b = x.getBoundingClientRect(); return Math.min(q.left - b.left, b.right - q.right); }); return { rows: new Set(r.map((x) => Math.round(x.top))).size, room: Math.min(...room), high: Math.max(...r.map((x) => x.height)), signs: f.querySelectorAll("svg").length }; });
        check(P + "the bar at the foot: one row, each word on one line with room at its sides (so without signs)", foot.rows === 1 && foot.room >= 4 && foot.high <= 48 && !foot.signs, JSON.stringify(foot));
      } else check(P + "the buttons of the head keep one row", await page.evaluate(() => new Set([...document.querySelectorAll("#drawer .head-acts .btn")].map((n) => Math.round(n.getBoundingClientRect().top))).size) === 1);
      const tk = await page.$$eval("#drawer .ov-lines .ticket-link", (as) => as.map((a) => { const r = a.getBoundingClientRect(); return { t: a.textContent, svg: !!a.querySelector("svg"), w: Math.round(r.width), h: Math.round(r.height), name: a.getAttribute("aria-label"), title: a.title }; }));
      check(P + "the ticket of a latest line: a sign of 44 px with a spoken name", tk.length > 0 && tk.every((a) => !a.t && a.svg && a.w === 44 && a.h === 44 && /(ticket|чек)/i.test(a.name) && a.title === a.name), JSON.stringify(tk));
      const text = await page.evaluate(() => { const of = (k) => { const n = document.querySelector(`#drawer .timeline li.${k} .cnote`), c = n && getComputedStyle(n); return c && [c.fontSize, c.color, c.lineHeight].join(); }; return [of("note"), of("contact")]; });
      check(P + "a note and a contact are written in one size and colour", !!text[0] && text[0] === text[1] && text[0].startsWith("15px"), text.join(" | "));
      check(P + "no console errors", !s.errors.length, s.errors.join(" | "));
      await s.close();
    }
    // a phone's list: the shortcuts are one line until asked for, the buttons take two rows at most, a long name its own line
    for (const [w, h, first, pass] of [[360, 740, 660, "rep"], [390, 844, 660, null]]) for (const l of ["en", "ru"]) {
      const s = await full(browser, w, h, { touch: true, ...(pass ? { pass } : {}), locale: l === "ru" ? "ru-RU" : "en-GB" }, (b, r) => {
        if (b.action !== "clients" || r[0] !== 200) return r;
        return [200, { ...r[1], rows: r[1].rows.map((x, i) => (i ? x : { ...x, display_name: "Zz-Константинопольская-Мухаммаджонова Александра", lifetime_spend_uzs: 12846500000 })) }];
      }), { page } = s, P = `phone's list, ${w}, ${l}: `, name = l === "ru" ? "Быстрые списки" : "Quick lists", all = pass ? 8 : 7;
      const at = () => page.evaluate(() => { const d = document.querySelector(".quick details"), sum = d && d.querySelector("summary"); return { open: !!d && d.open, title: sum && sum.textContent, h: sum && sum.getBoundingClientRect().height, chips: [...document.querySelectorAll(".quick .qchip")].filter((n) => n.checkVisibility()).length, first: Math.round(document.querySelector("table.clients tbody tr").getBoundingClientRect().top + scrollY),
        rows: new Set([...document.querySelectorAll(".filters-toggle, .export-btn, .add-client")].filter((n) => n.checkVisibility()).map((n) => Math.round(n.getBoundingClientRect().top))).size }; });
      let a = await at();
      check(P + "Quick lists is one closed line of 44 px", !a.open && a.title === name + (pass ? ": " + (l === "ru" ? "Мои клиенты" : "My clients") : "") && a.h >= 44 && a.chips === 0, JSON.stringify(a));
      check(P + "Filters, Download and Add take two rows at most, the first client starts higher", a.rows <= 2 && a.first <= first, JSON.stringify(a));
      await page.tap(".quick summary"); await page.waitForTimeout(60); a = await at();
      check(P + "a press opens them all", a.open && a.chips === all, JSON.stringify(a));
      const word = await page.$eval(".quick .qchip:nth-child(3)", (n) => n.textContent);
      await page.tap(".quick .qchip:nth-child(3)"); await settled(page); a = await at();
      check(P + "the chosen one is named in the title", a.title === name + ": " + word && a.open, JSON.stringify(a));
      await page.tap(".quick summary"); await page.waitForTimeout(60); a = await at();
      check(P + "and closed it still says which", !a.open && a.title === name + ": " + word, JSON.stringify(a));
      await page.evaluate(() => setFilter({ quick: "", dnc_out: true })); await settled(page); a = await at();
      check(P + "a list drawn again leaves it closed", !a.open && a.title.startsWith(name + ": "), JSON.stringify(a));
      await page.evaluate(() => setFilter({ dnc_out: false })); await settled(page);
      const nm = await page.evaluate(() => { const tr = document.querySelector("table.clients tbody tr"), n = tr.querySelector(".nm"), g = document.createRange(); g.selectNodeContents(n); const lines = [...new Set([...g.getClientRects()].map((r) => Math.round(r.top)))].length, sum = tr.querySelector(".col-spend").getBoundingClientRect(), r = n.getBoundingClientRect(); return { lines, wide: Math.round(r.width), row: tr.clientWidth, under: sum.top >= r.bottom - 1 }; });
      check(P + "a long name has the row's width, the sum under it", nm.lines <= 2 && nm.wide > nm.row * .7 && nm.under, JSON.stringify(nm));
      await size(page, 768, 1024); a = await at();
      check(P + "from 721 px they stand in the open, with no title to press", a.chips === all && await page.evaluate(() => !document.querySelector(".quick summary")), JSON.stringify(a));
      await s.close();
    }
  });

  await run("whole 8: the charts, and paper", async () => {
    const s = await full(browser, 1280, 800, { locale: "ru-RU" }); const { page } = s;
    await page.evaluate(() => setView("insights")); await page.waitForSelector(".cols .bar .part.s2");
    const bars = await page.evaluate(() => [...document.querySelectorAll(".cols .bar")].filter((b) => b.children.length > 1).map((b) => { const r = b.getBoundingClientRect(), k = [...b.children].map((c) => c.getBoundingClientRect()); return Math.round(r.height - k.reduce((a, c) => a + c.height, 0)) + Math.round(k[1].top - k[0].bottom); }));
    check("a bar of two parts: they touch and fill it", bars.length > 5 && bars.every((g) => Math.abs(g) <= 1), bars.join());
    await s.close();
    for (const w of [721, 744, 768]) {
      const t = await full(browser, w, 1024, { locale: "ru-RU" }); await t.page.evaluate(() => openCard("DLD-0901")); await drawerIdle(t.page); await t.page.evaluate(() => setCardTab("purchases"));
      const room = await t.page.$$eval(".rollups .frame", (fs) => fs.map((f) => { const c = getComputedStyle(f); return Math.round(f.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - f.querySelector("table").offsetWidth); }));
      check("the two tables of Purchases stay in their frames, " + w, room.length === 2 && room.every((r) => r >= 0), room.join());
      await t.close();
    }
    // a client on paper: nothing lies over anything, no control is left, both tables of Purchases are there
    const c = await full(browser, 1280, 800); await c.page.evaluate(() => openCard("DLD-0006")); await drawerIdle(c.page);
    const paper = async () => { await c.page.emulateMedia({ media: "print" }); await c.page.setViewportSize({ width: 702, height: 1000 }); await c.page.waitForTimeout(80); };
    await paper();
    const at = await c.page.evaluate(() => { const seen = (q) => [...document.querySelectorAll(q)].filter((n) => n.checkVisibility()), r = seen("#drawer .head-figs, #card-panel > *, #card-panel .ov > *").map((n) => n.getBoundingClientRect());
      return { over: r.slice(1).some((x, i) => x.top < r[i].top), head: Math.round(document.querySelector("#card-panel").firstElementChild.getBoundingClientRect().top - document.querySelector("#drawer .head-figs").getBoundingClientRect().bottom), left: seen("#drawer :is(button, .btn, .ticket-link, .drawer-foot, .card-tabs)").map((n) => n.className + " " + n.textContent).slice(0, 5) }; });
    check("paper: the head and what follows do not touch", at.head >= 8, JSON.stringify(at));
    check("paper: no control of the page is printed", !at.left.length, JSON.stringify(at));
    await c.close();
  });

  await run("whole 9: every word is written once", async () => {
    // of two Russian words for the same English the later file's would hold, and nobody would know which
    const fs = require("fs"), path = require("path"), at = {}, src = path.join(__dirname, "..");
    for (const f of fs.readdirSync(src).filter((x) => x.endsWith(".js"))) {
      for (const [table] of fs.readFileSync(path.join(src, f), "utf8").matchAll(/(?:const RU = \{|Object\.assign\(RU, \{)[^]*?\n\}\)?;/g)) {
        for (const [, key, bare] of table.matchAll(/(?:"((?:[^"\\]|\\.)*)"|\b([A-Za-z]\w*)): *\n? *"(?:[^"\\]|\\.)*"/g)) (at[key || bare] = at[key || bare] || []).push(f);
      }
    }
    const twice = Object.entries(at).filter(([, files]) => files.length > 1);
    check("the tables of words were read", Object.keys(at).length > 800, Object.keys(at).length);
    check("no English word has two Russian ones, or one twice", !twice.length, twice.slice(0, 8).map(([k, files]) => k + ": " + files.join(", ")).join(" | "));
  });
};
