// The CRM's checks, what the last reviews of the new look found (24 Dec 2026, slice 6.5b): the filters' panel in a low window,
// do not contact on every tab and beside every state, how many clients the first screen holds, a long note read whole, the
// forms and links of a client's page, the narrow tables of Insights.
// Run by qa/test.js: node qa/test.js points
"use strict";
const { mock, check, setup, settled, drawerIdle, cardTab } = require("./lib");

const plain = mock.handle;
// the page on the fuller answers (qa/mock.js, handleFull) or the plain ones; patch(body, data) may change one more thing
async function page(browser, w, h, opts = {}, patch) {
  mock.handle = (b) => { const [st, d] = (opts.plain ? plain : mock.handleFull)(b); return [st, patch && st === 200 ? patch(b, JSON.parse(JSON.stringify(d))) : d]; };
  const s = await setup(browser, { width: w, height: h }, { locale: "ru-RU", ...opts });
  if (!opts.view) await settled(s.page);
  return { ...s, close: async () => { mock.handle = plain; await s.ctx.close(); } };
}
const size = async (p, w, h) => { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(180); await p.waitForFunction(() => !S.popping); };
const lang = async (p, l) => { await p.evaluate((x) => { if (LANG !== x) setLang(x); }, l); };
const open = async (p, id) => { await p.evaluate((x) => { openCard(x); }, id); await drawerIdle(p); };
const client = (id, change) => (b, d) => { if (b.action === "client" && b.id === id) change(d); return d; };

module.exports = async (run, browser) => {
  await run("points 1: the filters in a low window", async () => {
    const s = await page(browser, 844, 390), p = s.page;
    for (const l of ["en", "ru"]) for (const [w, h] of [[844, 390], [932, 430], [768, 560], [721, 480], [721, 360], [1024, 500], [1280, 480]]) for (const down of [0, 500]) {
      await size(p, w, h); await lang(p, l); await settled(p);
      await p.evaluate((y) => window.scrollTo(0, y), down);
      await p.click(".filters-toggle"); await p.waitForFunction(() => kitLayerOpen());
      const got = await p.evaluate(() => {
        const box = document.querySelector("#filters"), body = box.querySelector(".fl-body"), r = box.getBoundingClientRect(), shown = (n) => n.getClientRects().length > 0, out = [];
        if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) out.push("the panel " + [r.left, r.top, r.right, r.bottom].map(Math.round));
        const seen = (n, what) => { const b = n.getBoundingClientRect(), hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); if (!hit || !(n.contains(hit) || hit.contains(n)) || b.bottom > r.bottom || b.top < r.top) out.push(what + " out of sight"); };
        const reset = box.querySelector(".reset button"), show = box.querySelector(".fl-show");
        for (const [n, what] of [[reset, "Reset"], [show, "Show N"], [box.querySelector(".close"), "×"]]) if (!shown(n)) out.push(what + " not drawn"); else seen(n, what);
        for (const n of [...body.querySelectorAll("select, button")].filter(shown)) { n.scrollIntoView({ block: "nearest" }); seen(n, n.dataset.key || n.dataset.facetBtn); }
        for (const n of [reset, show]) if (shown(n)) seen(n, "after the scroll, " + n.textContent);
        return { out, body: body.clientHeight };
      });
      check(`filters, ${l}, ${w} x ${h}, page ${down ? "scrolled" : "at its top"}: every field can be reached, Reset and Show N stay in sight`, !got.out.length && got.body >= 120, JSON.stringify(got));
      await p.click("#filters .close"); await p.waitForFunction(() => !kitLayerOpen());
    }
    check("filters, low: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("points 2: do not contact on every tab, beside every state", async () => {
    let state = "";
    const s = await page(browser, 1280, 800, {}, client("DLD-0006", (d) => {
      Object.assign(d.client, { contact_note: "Zz просила не звонить." });
      if (state) { Object.assign(d.client, { record_state: state, state_by: "Zz Rep A.", state_at: "2026-10-02T09:00:00Z", state_reason: "Zz" }); if (state !== "parked") Object.assign(d.queue, { review_status: state }); }
      if (state === "merged") d.client.merged_into = "DLD-0001";
    })), p = s.page;
    for (const now of ["", "parked", "merged", "deleted"]) for (const [w, h] of [[390, 844], [768, 1024], [1280, 800]]) {
      state = now;
      await size(p, w, h);
      await p.evaluate(() => { if (S.cardId) closeCard(); }); await p.waitForFunction(() => !S.popping && !S.cardId);
      await open(p, "DLD-0006");
      const bad = [];
      for (const l of ["en", "ru"]) { await lang(p, l); for (const tab of ["overview", "purchases", "cleanup", "history"]) {
        await cardTab(p, tab);
        const got = await p.evaluate(() => { const all = [...document.querySelectorAll("#drawer .dnc-banner")].filter((n) => n.getClientRects().length), b = all[0]; if (!b) return "none";
          const r = b.getBoundingClientRect(), t = document.querySelector("#drawer .card-tabs").getBoundingClientRect(), next = b.nextElementSibling.getBoundingClientRect();
          return [all.length, b.textContent, Math.abs(r.top - t.bottom) <= 1 ? "under the tabs" : "at " + Math.round(r.top - t.bottom), r.left === 0 && Math.round(r.right) === document.documentElement.clientWidth ? "whole width" : "narrow", next.top >= r.bottom + 11 ? "clear" : "touches"].join("|"); });
        if (got !== "1|" + (l === "ru" ? "Не беспокоить" : "Do not contact") + "Zz просила не звонить.|under the tabs|whole width|clear") bad.push(l + " " + tab + ": " + got);
      } }
      check(`do not contact, ${now || "open"}, ${w}: the band stands under the tabs on all four`, !bad.length, bad.slice(0, 4).join(" / "));
      const chip = await p.textContent("#drawer .head-id .chips");
      check(`do not contact, ${now || "open"}, ${w}: the one state beside the name keeps its order`, { "": /Не беспокоить/, parked: /^Отложен/, merged: /DLD-0001/, deleted: /^Удал/ }[now].test(chip), chip);
    }
    check("do not contact: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("points 3: how many clients the first screen holds", async () => {
    for (const l of ["en", "ru"]) for (const [w, h, want] of [[1024, 768, 4], [768, 1024, 6], [1440, 900, 8]]) {
      const s = await page(browser, w, h, { plain: true }), p = s.page;
      await lang(p, l); await settled(p); await size(p, w, h);
      const got = await p.evaluate(() => { const rows = [...document.querySelectorAll("table.clients tbody tr")], b = rows.map((r) => r.getBoundingClientRect());
        const lines = (n) => { const r = document.createRange(); r.selectNodeContents(n); const at = []; for (const x of r.getClientRects()) if (x.width > 0 && !at.some((y) => Math.abs(y - x.top) < 8)) at.push(x.top); return at.length; };
        return { whole: b.filter((r) => r.bottom <= innerHeight).length, first: Math.round(b[0].top), high: b.slice(0, 8).map((r) => Math.round(r.height)).join(), names: rows.slice(0, 8).filter((r) => lines(r.querySelector(".nm")) > 1).length,
          under: rows.slice(0, 8).filter((r) => lines(r.querySelector(".ref")) > 1).length, gone: [...S.gone].join() }; });
      check(`density, ${l}, ${w} x ${h}: at least ${want} whole clients on the first screen, their names on one line`, got.whole >= want && !got.names, JSON.stringify(got));
      if (w === 1024) check(`density, ${l}, ${w}: Status stands under the name; one line there, but for a client with marks`, /status/.test(got.gone) && got.under <= 2, JSON.stringify(got));
      await s.close();
    }
    // the hard rows: a status, a long owner
    const s = await page(browser, 1024, 768), p = s.page;
    for (const w of [1024, 1100, 1279]) {
      await size(p, w, 768);
      const got = await p.evaluate(() => {
        const own = [...document.querySelectorAll("table.clients .col-owner")].map((n) => n.getBoundingClientRect().width)[0], lead = S.rows.find((r) => r.review_status === "lead"), at = lead && document.querySelector('[data-id="' + lead.client_id + '"] .fo-status');
        return { own: Math.round(own), name: Math.round(document.querySelector("table.clients .col-ref").getBoundingClientRect().width), lead: at && at.getClientRects().length ? at.textContent : null };
      });
      check(`density, ${w}: the owner takes no more than it needs, the client the rest; the status is written under the name`, got.own <= 176 && got.name >= 300 && got.lead === "Лид из Telegram", JSON.stringify(got));
    }
    await size(p, 1024, 768);
    // Status in the panel: one at once, several at once, and its sort
    await p.click(".filters-toggle"); await p.waitForFunction(() => kitLayerOpen());
    check("density: the panel has Status, a checklist for several, and its sort", await p.isVisible('#filters select[data-key="status"]') && await p.isVisible('#filters [data-facet-btn="status"]') && (await p.$$eval('#filters select[data-key="sort"] option', (os) => os.map((o) => o.value))).includes("status.asc"));
    await p.click('#filters [data-facet-btn="status"]'); await p.waitForSelector("#facet-pop .fp-row[data-value]");
    await p.click("#facet-pop .fp-all input");
    for (const n of [1, 2]) await p.click("#facet-pop .fp-list .fp-row:nth-child(" + n + ") input");
    await p.click('#facet-pop [data-act="fp-apply"]'); await settled(p);
    check("density: several statuses from the panel stand as a pill", /Статус/.test(await p.textContent("#fpills")) && await p.evaluate(() => S.f.multi.status.length === 2), await p.textContent("#fpills"));
    // the count beside the shortcuts, where there is room; never over the table or off the page
    await p.evaluate(() => { closeFilters(); resetFilters(); }); await p.waitForFunction(() => !S.popping); await settled(p);
    for (const l of ["en", "ru"]) for (const [w, h] of [[360, 740], [390, 844], [721, 1000], [768, 1024], [1024, 768], [1280, 800], [1440, 900]]) {
      await size(p, w, h); await lang(p, l); await settled(p);
      const got = await p.evaluate(() => { const c = document.querySelector(".listbar"), r = c.getBoundingClientRect(), f = document.querySelector(".list-frame").getBoundingClientRect(), chips = [...document.querySelectorAll(".quick .qchip")].filter((n) => n.getClientRects().length), last = chips.length ? chips[chips.length - 1].getBoundingClientRect() : null;
        const room = last ? document.querySelector("#toolbar .fpills").parentElement.getBoundingClientRect().right - 24 - last.right : 0;
        return { text: c.textContent.replace(/\s+/g, " "), beside: !!last && r.top < last.bottom && r.bottom > last.top, room: Math.round(room), wide: Math.round(r.width), in: r.left >= 0 && r.right <= innerWidth && r.bottom <= f.top }; });
      const fits = w > 720 && got.room > got.wide + 12;
      check(`density, ${l}, ${w}: the count of the list stands ${fits ? "at the end of the shortcuts" : "over the table"}`, got.in && got.beside === fits && /48/.test(got.text), JSON.stringify(got));
    }
    check("density: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("points 4: a long note of a contact", async () => {
    const long = "Zz " + "Просила напомнить о кольце для сестры, размер ещё не знает, перезвонит после праздников. ".repeat(6).trim();
    const s = await page(browser, 1280, 900, {}, client("DLD-0901", (d) => { d.contacts[0].note = long; })), p = s.page;
    await open(p, "DLD-0901");
    for (const l of ["en", "ru"]) for (const [w, h] of [[390, 844], [768, 1024], [1280, 900]]) {
      await size(p, w, h); await lang(p, l);

      const look = () => p.evaluate((t) => { const n = [...document.querySelectorAll("#drawer .cnote")].find((x) => x.textContent === t), b = n && n.parentElement.querySelector(".pt-more"); return { cut: n.scrollHeight > n.clientHeight + 1, btn: b && b.getClientRects().length ? b.textContent : null, focus: document.activeElement === b, high: b ? Math.round(b.getBoundingClientRect().height) : 0, others: [...document.querySelectorAll("#drawer .timeline .pt-more")].filter((x) => x !== b && x.getClientRects().length).length }; }, long);
      const a = await look();
      check(`note, ${l}, ${w}: a longer one is cut and says so, a short one does not`, a.cut && a.btn === (l === "ru" ? "Показать всё" : "Show all") && a.high >= 44 && !a.others, JSON.stringify(a));
      if (!a.btn) continue;

      await p.evaluate((t) => { const n = [...document.querySelectorAll("#drawer .cnote")].find((x) => x.textContent === t); if (n.scrollHeight > n.clientHeight + 1) n.parentElement.querySelector(".pt-more").click(); }, long);
      const b = await look();
      check(`note, ${l}, ${w}: the press shows it whole and keeps the focus`, !b.cut && b.btn === (l === "ru" ? "Свернуть" : "Show fewer") && b.focus, JSON.stringify(b));
      await p.evaluate((t) => { [...document.querySelectorAll("#drawer .cnote")].find((x) => x.textContent === t).parentElement.querySelector(".pt-more").click(); }, long);
      check(`note, ${l}, ${w}: and puts it away again`, (await look()).cut);
    }
    check("note: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });
};
