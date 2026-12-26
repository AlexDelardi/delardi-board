// The CRM's checks, All clients in its new look (slice 6.5b): the line under a name, how many clients a screen holds, the
// shortcuts, the filters' panel at every width (Show N, Back, the window turned), the title of a checklist, the list with
// nothing in it. The columns by width and the sorts of the folded ones are in qa/seen.js.
// Run by qa/test.js: node qa/test.js listview
"use strict";
const { mock, check, setup, settled } = require("./lib");

// the page on the fuller answers (qa/mock.js, handleFull); patch(body, [status, data]) may change one more thing
async function full(browser, w, h, opts = {}, patch) {
  const plain = mock.handle;
  mock.handle = (b) => { const r = mock.handleFull(b); return patch ? patch(b, r) : r; };
  const s = await setup(browser, { width: w, height: h }, opts);
  await settled(s.page);
  return { ...s, close: async () => { mock.handle = plain; await s.ctx.close(); } };
}
const size = async (page, w, h) => { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(60); await page.waitForFunction(() => !S.popping); };
const lang = async (page, l) => { await page.evaluate((x) => { if (LANG !== x) setLang(x); }, l); await settled(page); };
const isOpen = (page) => page.evaluate(() => !!document.querySelector(".toolbar.open") && document.querySelector("#filters").getClientRects().length > 0 && kitLayerOpen());
const shut = (page) => page.waitForFunction(() => !S.popping && !document.querySelector(".toolbar.open") && !kitLayerOpen());

module.exports = async (run, browser) => {
  await run("listview 1: the rows", async () => {
    const s = await full(browser, 1440, 900), { page } = s;
    for (const l of ["en", "ru"]) {
      await lang(page, l);
      for (const [w, h] of [[360, 740], [390, 844], [720, 1000], [721, 1000], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]) {
        await size(page, w, h);
        const bad = await page.evaluate((wide) => {
          const out = [], shown = (n) => n.getClientRects().length > 0, navy = "rgb(8, 41, 102)";
          for (const tr of document.querySelectorAll("table.clients tbody tr")) {
            const id = tr.dataset.id, bits = [...tr.querySelectorAll(".ref > *")].filter(shown);
            // where a letter stands: the foot of a piece of text of the same size
            const lines = {};
            for (const b of bits) {
              const cs = getComputedStyle(b), r = b.getClientRects()[0];
              if (cs.fontSize !== "13px" || cs.borderTopWidth !== "0px" || cs.backgroundColor !== "rgba(0, 0, 0, 0)" || cs.fontWeight !== "400") out.push(id + ": " + b.textContent + " in another style");
              const key = Object.keys(lines).find((y) => Math.abs(y - r.top) < 8);
              if (key === undefined) lines[r.top] = b.textContent; else if (Math.abs(key - r.top) > .6) out.push(id + ": " + b.textContent + " off the line of " + lines[key]);
            }
            const dnc = tr.querySelector(".ref .dnc");
            if (dnc && getComputedStyle(dnc).color !== navy) out.push(id + ": do not contact in " + getComputedStyle(dnc).color);
            const row = S.rows.find((r) => r.client_id === id), plain = !["lead", "merged", "deleted"].includes(row.review_status);
            if (!!row.do_not_contact !== !!dnc) out.push(id + ": do not contact is " + (dnc ? "" : "not ") + "there");
            const st = tr.querySelector(".col-review");
            if (plain && st.textContent !== "") out.push(id + ": the status of an ordinary client says " + st.textContent);
            if (!wide && [...tr.querySelectorAll(".nm, .ref > *")].some((n) => shown(n) && n.textContent.trim() === "—")) out.push(id + ": a lonely dash");
            if (tr.getBoundingClientRect().height < 47.5) out.push(id + ": " + tr.getBoundingClientRect().height + " px high");
          }
          // the alert colour is for errors
          if ([...document.querySelectorAll("main *")].some((n) => getComputedStyle(n).color === "rgb(140, 47, 47)")) out.push("the alert colour is on the list");
          return out;
        }, w > 720);
        check(`rows, ${l}, ${w}: under the name one style on one line, marks in navy, nothing in red, no lonely dash`, !bad.length, bad.slice(0, 5).join(" | "));
      }
      const fit = await page.evaluate(() => { const rows = [...document.querySelectorAll("table.clients tbody tr")], h = Math.min(...rows.map((r) => r.getBoundingClientRect().height)); return { h, fit: (innerHeight - rows[0].getBoundingClientRect().top) / h }; });
      check(`rows, ${l}: eight clients with ordinary names fit on 1440 x 900`, fit.fit >= 8, JSON.stringify(fit));
      const never = await page.$$eval("table.clients td.col-contact", (ns) => ns.map((n) => n.textContent));
      check(`rows, ${l}: Last contact says when, or that there was none`, never.includes(l === "ru" ? "не было" : "never") && !never.includes("—") && never.some((x) => /2026/.test(x)), [...new Set(never)].join());
    }
    check("rows: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("listview 2: the shortcuts", async () => {
    const s = await full(browser, 390, 844, { pass: "rep", touch: true }), { page } = s;
    for (const l of ["en", "ru"]) for (const [w, h] of [[360, 740], [390, 844], [599, 900], [768, 1024], [1280, 800]]) {
      await size(page, w, h); await lang(page, l);
      const shutIt = await page.$(".quick details:not([open]) summary"); if (shutIt) await shutIt.click();      // on a phone they stand in a closed block since 24 Dec 2026 (whole 7)
      const got = await page.evaluate(() => { const box = document.querySelector(".quick .qchips"); return { n: box.children.length, in: [...box.children].every((c) => { const r = c.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 44 && r.width >= 44; }), still: box.scrollWidth <= box.clientWidth, page: document.documentElement.scrollWidth <= innerWidth }; });
      check(`shortcuts, ${l}, ${w}: all eight are on the page, 44 px high, and nothing scrolls sideways`, got.n === 8 && got.in && got.still && got.page, JSON.stringify(got));
    }
    await s.close();
  });

  await run("listview 3: the filters on a phone", async () => {
    const s = await full(browser, 390, 844, { touch: true }), { page, calls } = s;
    const button = () => page.textContent("#filters .fl-show");
    await page.tap(".filters-toggle"); await page.waitForSelector("#filters select", { state: "visible" });
    const at = await page.evaluate(() => { const r = document.querySelector("#filters").getBoundingClientRect(); return { bottom: Math.round(innerHeight - r.bottom), left: r.left, width: r.width, inside: r.top >= 0, focus: document.activeElement.dataset.key }; });
    check("panel, phone: it comes from the bottom, the whole width, the focus in its first field", at.bottom === 0 && at.left === 0 && at.width === 390 && at.inside && at.focus === "status", JSON.stringify(at));
    check("panel, phone: its button says how many it shows", (await button()) === "Show 48", await button());
    await page.selectOption('#filters select[data-key="contact"]', "60"); await settled(page);
    const n = await page.evaluate(() => S.total);
    check("panel, phone: a choice asks for the list at once, and the button follows", n > 0 && n < 48 && (await button()) === "Show " + n && await isOpen(page), n + " / " + (await button()));
    await page.tap("#filters .fl-show"); await shut(page);
    check("panel, phone: Show puts it away; the focus is on Filters, which counts what is on", await page.evaluate(() => document.activeElement.classList.contains("filters-toggle")) && (await page.textContent(".filters-toggle")).trim() === "Filters (1)");
    // the phone's Back closes it and stays in the tool
    for (const how of ["Back", "Escape", "beside", "×"]) {
      await page.tap(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
      if (how === "Back") await page.goBack(); else if (how === "Escape") await page.keyboard.press("Escape");
      else if (how === "beside") await page.touchscreen.tap(195, 30); else await page.tap("#filters .close");
      await shut(page);
      check(`panel, phone: ${how} closes it, the page is free, no step of the history is left`, await page.evaluate(() => S.ov.length === 0 && !history.state?.depth && !document.querySelector("#app [inert], body > [inert]") && document.activeElement.classList.contains("filters-toggle")), await page.evaluate(() => S.ov.join() + " " + JSON.stringify(history.state) + " " + document.activeElement.className));
    }
    // a checklist over it is a step of its own (24 Dec 2026, B5): Back takes the one on top (more in whole 2); Reset puts all back
    await page.tap(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
    await page.tap('#filters [data-facet-btn="segment"]'); await page.waitForSelector("#facet-pop .fp-row");
    await page.goBack(); await page.waitForFunction(() => !S.popping && !S.facet);
    check("panel, phone: Back with a checklist over it closes the checklist, the panel stays", !(await page.$("#facet-wrap")) && await isOpen(page));
    await page.goBack(); await shut(page);
    check("panel, phone: and Back again the panel", await page.evaluate(() => !S.filterPanel && S.ov.length === 0));
    await page.tap(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
    await page.selectOption('#filters select[data-key="sort"]', "owner.desc"); await settled(page);
    const q = calls.filter((c) => c.action === "clients").pop();
    check("panel, phone: the list can be sorted by the owner, whose column is not there", q.order_by === "owner" && q.dir === "desc", JSON.stringify(q));
    await page.tap("#filters .reset button"); await settled(page);
    check("panel, phone: Reset puts everything back and the panel stays", (await button()) === "Show 48" && (await page.inputValue('#filters select[data-key="sort"]')) === "spend" && await isOpen(page), await button());
    // Lock
    await page.evaluate(() => lockNow()); await page.waitForTimeout(80);
    check("panel, phone: Lock closes it", await page.evaluate(() => !kitLayerOpen() && !S.filterPanel && !document.querySelector(".toolbar.open")));
    check("panel, phone: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("listview 4: the filters on a desk", async () => {
    const s = await full(browser, 1280, 800), { page } = s;
    await page.evaluate(() => window.scrollTo(0, 900)); await page.waitForTimeout(150);
    const pins = () => page.evaluate(() => ["#toolbar", "table.clients thead th"].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top)).join());
    const before = await pins();
    await page.click(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
    const at = await page.evaluate(() => { const b = document.querySelector(".filters-toggle").getBoundingClientRect(), p = document.querySelector("#filters").getBoundingClientRect(); return { under: Math.round(p.top - b.bottom), over: p.left <= b.left && p.right >= b.right, inside: p.right <= innerWidth && p.bottom <= innerHeight }; });
    check("panel, desk: it hangs under its button, inside the window", at.under >= 0 && at.under <= 8 && at.over && at.inside, JSON.stringify(at));
    check("panel, desk: the search and the headings stay where they are", (await pins()) === before, before + " / " + await pins());
    await page.selectOption('#filters select[data-key="contact"]', "60"); await settled(page); await page.waitForTimeout(150);
    check("panel, desk: a choice stands as a pill behind it, the panel stays", await isOpen(page) && (await page.$$("#fpills .fpill")).length === 1);
    check("panel, desk: no second button to close it", !(await page.isVisible("#filters .fl-show")));
    await page.mouse.click(60, 700); await shut(page);
    check("panel, desk: a press beside it closes it and opens nothing", !(await page.evaluate(() => S.cardId)));
    await page.click(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
    const b = await (await page.$(".filters-toggle")).boundingBox();
    await page.mouse.click(b.x + 20, b.y + 20); await shut(page);
    check("panel, desk: a second press on Filters closes it", !(await isOpen(page)));
    check("panel, desk: no step of the history for it", await page.evaluate(() => S.ov.length === 0));
    // the values that are chosen can be read whole, on every width
    for (const l of ["en", "ru"]) for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
      await size(page, w, h); await lang(page, l);
      await page.evaluate(() => toggleFilters(true));
      const cut = await page.evaluate(() => [...document.querySelectorAll("#filters select")].map((n) => {
        const cs = getComputedStyle(n), c = document.createElement("canvas").getContext("2d"); c.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
        const need = c.measureText(n.selectedOptions[0].textContent).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 22; return need > n.clientWidth ? n.dataset.key + " " + Math.round(need) + ">" + n.clientWidth : ""; }).filter(Boolean));
      check(`panel, ${l}, ${w}: what is chosen is read whole`, !cut.length, cut.join());
      await page.evaluate(() => toggleFilters(false)); await shut(page);
    }
    check("panel, desk: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("listview 5: the window turned with the panel open", async () => {
    const s = await full(browser, 844, 390, { touch: true }), { page } = s;
    await page.tap(".filters-toggle"); await page.waitForFunction(() => kitLayerOpen());
    await size(page, 390, 844);
    check("turned: upright the panel is open from the bottom", await isOpen(page) && await page.isVisible("#filters .fl-show") && await page.evaluate(() => S.ov.join() === "filters"));
    await page.tap('#filters [data-facet-btn="segment"]'); await page.waitForSelector("#facet-pop .fp-list input");
    await page.tap("#facet-pop .fp-all input"); await page.tap("#facet-pop .fp-list .fp-row:nth-child(2)");
    await size(page, 844, 390);
    check("turned: with a checklist over it, both are open and what was ticked stays", await isOpen(page) && await page.evaluate(() => !!document.querySelector("#facet-pop") && S.facet.chosen.size === 1 && !document.querySelector("#facet-wrap").inert && S.ov.length === 0));
    await page.keyboard.press("Escape"); await page.waitForFunction(() => !S.facet);
    check("turned: Escape closes the checklist first", await isOpen(page));
    await page.keyboard.press("Escape"); await shut(page);
    check("turned: and then the panel; nothing is left shut", await page.evaluate(() => S.ov.length === 0 && !document.querySelector("#app [inert], body > [inert]")));
    check("turned: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("listview 6: a column's checklist has its title", async () => {
    const s = await full(browser, 1280, 800), { page } = s;
    for (const [l, want] of [["en", "Status,ABC,Segment,Lifecycle,Owner"], ["ru", "Статус,ABC,Сегмент,Жизненный цикл,Ответственный"]]) {
      await lang(page, l);
      const got = [];
      for (const c of ["status", "abc", "segment", "lifecycle", "owner"]) {
        await page.click('.th-filter[data-facet="' + c + '"]'); await page.waitForSelector("#facet-pop .fp-row");
        got.push(await page.textContent("#facet-pop .fp-head .h2"));
        await page.click("#facet-pop .fp-head .close"); await page.waitForFunction(() => !S.facet && !kitLayerOpen());
      }
      check(`checklist, ${l}: its title is the column's name; × closes it`, got.join() === want, got.join());
    }
    await lang(page, "en"); await page.evaluate(() => setFilter({ multi: { ...S.f.multi, status: ["lead", "merged"] } })); await settled(page);
    const pill = async () => (await page.$$eval("#fpills .fpill", (ns) => ns.map((n) => n.textContent.replace("×", "")))).join();
    check("checklist: two statuses at once stand as a pill too, as the count on Filters says", (await pill()) === "StatusTelegram lead, Merged" && (await page.textContent(".filters-toggle")).trim() === "Filters (1)", await pill());
    await page.click("#fpills .x"); await settled(page);
    check("checklist: and the pill takes them off", !(await pill()) && await page.evaluate(() => !S.f.multi.status.length));
    await s.close();
  });

  await run("listview 7: nothing to show", async () => {
    let how = "none";
    const s = await full(browser, 1280, 800, {}, (b, r) => (b.action !== "clients" || b.ids ? r : how === "none" ? [200, { rows: [], total: 0, limit: 50, offset: 0 }] : how === "fails" ? [500, { error: "Zz broken." }] : r)), { page } = s;
    check("nothing: the list says so in a frame, with a way out", /No records match/.test(await page.textContent("#list-host .frame .empty")) && await page.isVisible('#list-host .empty button:has-text("Clear filters")'));
    await page.evaluate(() => { S.loading = true; renderListHost(); });
    check("nothing yet: while the answer is on its way it does not say that nothing matches", /^Loading…$/.test((await page.textContent("#list-host .frame")).trim()));
    how = "fails"; await page.evaluate(() => loadList());
    check("an error: what happened, the service's words and Try again", /The list could not be loaded\.\s*Zz broken\./.test(await page.textContent("#list-host .err-box")) && (await page.getAttribute("#list-host .err-box", "role")) === "alert");
    check("an error: no range of clients stands over a list that is not there", (await page.textContent("#list-count")) === "", await page.textContent("#list-count"));
    check("an error: the panel's button does not name a number it does not know", (await page.textContent("#filters .fl-show")) === "Show the list");
    how = "fine"; await page.click('#list-host .err-box button'); await settled(page);
    check("an error: Try again brings the list, and its range", (await page.$$("table.clients tbody tr")).length === 48 && (await page.textContent("#list-count")) === "Showing 1–48 of 48");
    how = "fails"; await page.evaluate(() => loadList());
    check("an error over a list that was there: its range goes as well", (await page.$$("#list-host .err-box")).length === 1 && (await page.textContent("#list-count")) === "", await page.textContent("#list-count"));
    await s.close();
  });
};
