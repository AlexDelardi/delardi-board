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
      check(`density, ${w}: the owner takes no more than it needs, the client the rest; the status is written under the name`, got.own <= 176 && got.name >= 300 && got.lead === "Обращение из Telegram", JSON.stringify(got));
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

  await run("points 5: a client's page, the small things", async () => {
    const s = await page(browser, 1280, 900), p = s.page;
    await open(p, "DLD-0901");
    const right = (sel, box) => p.evaluate(([a, b]) => [...document.querySelectorAll(a)].filter((n) => n.getClientRects().length).map((n) => { const r = document.createRange(); r.selectNodeContents(n); const c = n.closest(b), cs = getComputedStyle(c); return Math.round((c.getBoundingClientRect().right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth) - r.getBoundingClientRect().right) * 10) / 10; }), [sel, box]);
    for (const l of ["en", "ru"]) for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 900]]) {
      await size(p, w, h); await lang(p, l); await cardTab(p, "overview");
      const P = `client, ${l}, ${w}: `;
      const phones = await p.evaluate(() => [...document.querySelectorAll("#drawer .ph-row")].map((r) => { const a = r.querySelector(".ph-num").getBoundingClientRect(), b = r.querySelector(".ph-src").getBoundingClientRect(); return b.top >= a.bottom - 10 && Math.abs(a.left - b.left) < 1 ? "under" : "beside"; }).join());
      check(P + "where a number came from stands under it, for both", phones === "under,under", phones);
      const show = await p.evaluate(() => { const d = document.querySelector("#drawer .tg-missed dd"), a = d.children[0].getBoundingClientRect(), b = d.children[1].getBoundingClientRect(); return { line: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < 2, high: b.height }; });
      check(P + "Show stands on the line of its missed requests, 44 px high", show.line && show.high >= 43.5, JSON.stringify(show));
      const off = [...await right("#drawer .phead > .linkish", ".phead"), ...await right("#drawer .pgroup .row-edit", ".pgroup")];
      await cardTab(p, "cleanup"); off.push(...await right("#drawer .tbl.details td.st .btn", w === 360 || w === 390 ? "tr" : "td"));
      check(P + "the edit links end at the edge of their block", off.length >= 9 && off.every((x) => Math.abs(x) <= 1), off.join());
    }
    // the tabs stand still, whichever is on
    for (const l of ["en", "ru"]) for (const w of [360, 375, 389, 390, 400, 412, 420, 430, 440, 450, 480, 540, 599, 600, 768, 1280]) {
      await size(p, w, 844); await lang(p, l);
      const seen = [];
      for (const tab of ["overview", "purchases", "cleanup", "history"]) { await cardTab(p, tab); seen.push(await p.evaluate(() => [...document.querySelectorAll("#drawer .card-tab")].map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.width, r.height, n.querySelector(".tl").getBoundingClientRect().height].map((x) => Math.round(x)).join("/"); }).join(" "))); }
      check(`tabs, ${l}, ${w}: no name jumps to another line or place when it is chosen`, new Set(seen).size === 1, [...new Set(seen)].join(" | "));
    }
    // the bought pieces in blocks: the sum stands out at the right
    for (const [w, h] of [[390, 844], [768, 1024]]) {
      await size(p, w, h); await cardTab(p, "purchases");
      const got = await p.evaluate(() => [...document.querySelectorAll("#drawer .tbl.lines tbody tr")].map((tr) => { const td = tr.querySelector("td.r"), r = document.createRange(); r.selectNodeContents(td); const a = r.getBoundingClientRect(), b = tr.getBoundingClientRect(); return [Math.round(b.right - 12 - a.right), parseFloat(getComputedStyle(td).fontSize) > parseFloat(getComputedStyle(tr.querySelector("td")).fontSize)].join(); }));
      check(`purchases, ${w}: in a block the net sum is larger than the rest and at the right edge`, got.length > 5 && got.every((x) => x === "0,true"), [...new Set(got)].join(" | "));
    }
    // the forms: air over the owner's; a personal one names its group
    await size(p, 1280, 900); await cardTab(p, "overview");
    await p.evaluate(() => { startEdit({ kind: "owner", owner: "", reason: "" }); }); await p.waitForSelector("#owner-new");
    const air = await p.evaluate(() => { const f = document.querySelector("#owner-new").closest("form"), r = f.getBoundingClientRect(); return [r.top - f.previousElementSibling.getBoundingClientRect().bottom, f.closest(".part").nextElementSibling.getBoundingClientRect().top - r.bottom].map(Math.round); });
    check("owner's form: air over it and under it", air[0] >= 16 && air[1] >= 16, air.join());
    await p.evaluate(() => { S.edit = null; renderDrawer(); popOverlay("edit"); }); await p.waitForFunction(() => !S.popping);
    for (const l of ["en", "ru"]) for (const w of [768, 1280]) { await size(p, w, 900); await lang(p, l);
      for (const [key, words] of [["sizes", ["Sizes", "Размеры"]], ["prefs", ["Preferences", "Предпочтения"]], ["dates", ["Important dates", "Важные даты"]], ["address", ["Address", "Адрес"]], ["about", ["About the client", "О клиенте"]]]) {
        await p.click(`#drawer [data-act="edit-${key}"]`); await p.waitForSelector("#drawer form.p-form");
        const got = await p.evaluate(() => document.querySelector("#drawer form.p-form").innerText.split("\n")[0]);
        check(`personal, ${l}, ${w}: the form says it is about "${words[0]}"`, got.toLowerCase() === words[l === "ru" ? 1 : 0].toLowerCase(), got);
        await p.click("#drawer form.p-form .form-actions .btn:not(.primary)"); await p.waitForFunction(() => !S.edit && !S.popping);
      } }
    // the window made narrower while a field is in use
    await lang(p, "ru");
    for (const [from, to] of [[[1280, 800], [1024, 768]], [[1280, 800], [768, 1024]], [[1024, 768], [768, 1024]], [[1280, 800], [800, 500]], [[768, 1024], [1024, 768]]]) {
      await size(p, ...from);
      await p.click('#drawer [data-act="edit-prefs"]'); await p.waitForSelector("#pp-note"); await p.focus("#pp-note"); await p.keyboard.type("Zz");
      await size(p, ...to); await p.waitForTimeout(120);
      const got = await p.evaluate(() => { const n = document.activeElement, r = n.getBoundingClientRect(), t = document.querySelector("#drawer .card-tabs").getBoundingClientRect(); return { id: n.id, val: n.value.slice(-2), top: Math.round(r.top), bottom: Math.round(r.bottom), in: r.top >= t.bottom && r.bottom <= innerHeight }; });
      check(`the window, ${from.join(" x ")} to ${to.join(" x ")}: the field in use stays in sight, with its words`, got.id === "pp-note" && got.val === "Zz" && got.in, JSON.stringify(got));
      await p.click("#drawer form.p-form .form-actions .btn:not(.primary)"); await p.waitForFunction(() => !S.edit && !S.popping);
    }
    check("client, small things: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();
  });

  await run("points 6: words that are cut, a month, the narrow tables", async () => {
    const s = await page(browser, 1280, 900), p = s.page;
    const cut = {};
    for (const l of ["en", "ru"]) { await lang(p, l); await settled(p); for (const w of [360, 390, 720, 721, 740, 768, 800, 830, 831, 850, 899, 900, 1024, 1280]) {
      await size(p, w, 900);
      const got = await p.evaluate(() => { const q = document.querySelector("#toolbar input[type=search]"), cs = getComputedStyle(q), c = document.createElement("canvas").getContext("2d"); c.font = cs.font; return { room: q.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), needs: Math.ceil(c.measureText(q.placeholder).width), text: q.placeholder }; });
      if (got.needs > got.room) cut[l + w] = got;
      if (l === "ru" && (w === 768 || w === 900)) check(`search, ru, ${w}: the hint is the ${w === 768 ? "shorter" : "whole"} one`, got.text === (w === 768 ? "Имя или телефон" : "Имя, номер карты или телефон"), got.text);
    } }
    check("search: the hint is whole at every width, in both languages", !Object.keys(cut).length, JSON.stringify(cut));
    await s.close();
    const t = await page(browser, 390, 844, { view: "insights" }), q = t.page;
    await q.waitForSelector("#ins-host[aria-busy=false] .icard");
    for (const l of ["ru", "en"]) {
      await lang(q, l); await q.waitForSelector("#ins-host[aria-busy=false] .icard");
      const months = await q.evaluate(() => [...document.querySelectorAll(".cols.many .xl")].map((n) => n.textContent));
      check(`months, ${l}: May stands on the axis as a name, not as in a date`, months.length === 12 && months[4] === (l === "ru" ? "май" : "May"), months.join());
      const roles = await q.evaluate(() => document.querySelector(".tbl.plays").textContent);
      check(`playbook, ${l}: the seller is called as everywhere else`, l === "ru" ? /Продавец/.test(roles) : /Sales rep/.test(roles) && !/Advisor/.test(roles));
      for (const w of [360, 390, 430, 768]) {
        await size(q, w, 844);
        await q.evaluate(() => document.querySelectorAll("details.numbers").forEach((d) => { d.open = true; })); await q.waitForTimeout(80);
        const got = await q.evaluate(() => [...document.querySelectorAll(".nums-few")].map((n) => { const f = n.closest(".frame").getBoundingClientRect(), r = n.getBoundingClientRect(), folded = getComputedStyle(n.tHead).display === "none";
          const was = n.className; n.classList.remove("nums-fold"); const fits = n.offsetWidth <= n.parentElement.clientWidth; n.className = was;
          return { in: r.left >= f.left && r.right <= f.right, folded, fits }; }));
        check(`numbers, ${l}, ${w}: a table of two or three columns is in its frame, and in blocks only where it would not fit`, got.length === 4 && got.every((x) => x.in && x.folded === !x.fits) && (w === 360 || got.every((x) => !x.folded)), JSON.stringify(got));
      }
      await size(q, 390, 844);
    }
    check("Insights: no console errors", !t.errors.length, t.errors.join(" | "));
    await t.close();
    const n = await page(browser, 360, 740, { view: "insights", lang: "ru" });
    await lang(n.page, "ru"); await n.page.waitForSelector("#ins-host[aria-busy=false] .icard");
    const out = await n.page.evaluate(() => [...document.querySelectorAll("details.numbers > .nums-few")].filter((x) => x.offsetWidth > x.parentElement.clientWidth).length);
    check("numbers, ru, 360: a closed table is no wider than its frame either", out === 0, out + " wider");
    await n.close();
  });

  await run("points 7: the panel stays where it was read; Add client's late answers", async () => {
    const s = await page(browser, 844, 390), p = s.page, down = () => p.evaluate(() => { const n = document.querySelector("#filters .fl-body"); return [Math.round(n.scrollTop), n.scrollHeight - n.clientHeight]; });
    await lang(p, "ru"); await settled(p);
    await p.click(".filters-toggle"); await p.waitForFunction(() => kitLayerOpen());
    const at = await p.evaluate(() => { const r = document.querySelector("#filters .fl-body").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.move(...at);
    const seen = [], behind = await p.evaluate(() => scrollY);
    for (let i = 0; i < 8; i++) { await p.mouse.wheel(0, 60); await p.waitForTimeout(120); seen.push((await down())[0]); }
    const [end, all] = await down();
    check("filters, low: scrolling on past the end does not throw the panel back to its top", all > 40 && end >= all - 1 && seen.every((x, i) => !i || x >= seen[i - 1]), seen.join() + " of " + all);
    check("filters, low: the page behind stays", (await p.evaluate(() => scrollY)) === behind);
    await p.evaluate(() => window.scrollTo(0, 120)); await p.waitForTimeout(150);
    const scrolled = await down();
    await p.evaluate(() => { toastStay("Zz a line that stays."); }); await p.waitForTimeout(150);
    const lined = await down();
    await size(p, 844, 380);
    const sized = await down();
    check("filters, low: the page scrolled, a line that stays, another height: the panel is where it was read", [scrolled, lined, sized].every(([y]) => y >= all - 1), JSON.stringify([scrolled, lined, sized]));
    check("filters, low: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();

    const t = await page(browser, 1280, 800), q = t.page;
    const add = async () => { await q.click('.toolbar [data-act="add-client"]'); await q.waitForSelector(".addbox"); };
    await lang(q, "en"); await settled(q);
    let go = null, asked = 0;
    await q.route("**/*", async (r) => { const d = r.request().postData() || ""; if (/"action":"clients"/.test(d) && /"limit":3/.test(d)) { asked++; await new Promise((x) => { go = x; }); } return r.fallback(); });
    const kitYes = async () => { if (await q.evaluate(() => kitUnsavedAsking())) await q.evaluate(() => { const b = [...document.querySelectorAll("button")].find((n) => /^Leave/.test(n.textContent) && n.getClientRects().length); b.click(); }); };
    const cancel = async () => { await q.click("#add-cancel"); await kitYes(); await q.waitForFunction(() => !S.add && !S.popping); };
    await add(); await q.fill("#add-phone", "+998901230000"); await q.waitForTimeout(600);
    check("Add client: the number is looked up", asked === 1, String(asked));
    await cancel(); await add(); await q.fill("#add-name", "Zz Other");
    go(); await q.waitForTimeout(400);
    check("Add client: an old look-up says nothing in the next form", await q.evaluate(() => !S.addDup && !document.querySelector(".add-dup")));
    await q.fill("#add-phone", "+998901230000"); await cancel(); await add(); await q.waitForTimeout(600);
    check("Add client: a look-up still waiting goes with its form", asked === 1 && await q.evaluate(() => !S.addDup), String(asked));
    await cancel(); await q.unroute("**/*");

    for (const l of ["en", "ru"]) {
      await lang(q, l); await settled(q);
      let drop = null;
      await q.route("**/*", async (r) => { if (/"action":"client_add"/.test(r.request().postData() || "") && !drop) { await new Promise((x) => { drop = x; }); return r.abort("failed"); } return r.fallback(); });
      await add(); await q.fill("#add-name", "Zz Lost " + l); await q.click("#add-ok"); await q.waitForFunction(() => S.addBusy);
      await q.evaluate(() => { closeAddClient(); }); await q.waitForFunction(() => !S.add && !S.popping);
      for (let i = 0; !drop && i < 40; i++) await q.waitForTimeout(25);
      drop(); await q.waitForSelector("#toast-stay");
      const line = await q.evaluate(() => document.querySelector("#toast-stay").innerText);
      check(`Add client, ${l}: left while saving and no answer: it may be saved, and is to be searched for first`, (l === "en" ? /may or may not be saved\. Search/ : /возможно, сохранён, возможно, нет\. Поищите/).test(line), line);
      await q.unroute("**/*");
      await q.evaluate(() => { const n = document.querySelector("#toast-stay"); n.remove(); });
    }
    await t.close();
  });

  await run("points 8: a column's checklist when the window is turned; an answer to Add client that broke off", async () => {
    for (const [from, to, how, col] of [[[390, 844], [844, 390], "panel", "segment"], [[844, 390], [390, 844], "panel", "segment"], [[1366, 480], [1100, 430], "heading", "segment"],
      [[1280, 800], [1024, 768], "heading", "status"], [[1280, 800], [768, 1024], "heading", "status"], [[1024, 768], [768, 1024], "heading", "abc"], [[1024, 768], [1280, 800], "panel", "status"], [[1024, 768], [1280, 800], "panel", "segment"]]) {
      const P = `checklist, ${col} from its ${how}, ${from.join(" x ")} to ${to.join(" x ")}: `;
      const s = await page(browser, ...from, { touch: from[0] < 900 }), p = s.page;
      await lang(p, "ru"); await settled(p);
      if (how === "panel") { await p.click(".filters-toggle"); await p.waitForFunction(() => kitLayerOpen()); }
      await p.click(how === "panel" ? `#filters [data-facet-btn="${col}"]` : `.th-filter[data-facet="${col}"]`);
      await p.waitForSelector("#facet-pop .fp-row[data-value]");
      if (await p.evaluate(() => document.querySelector("#facet-pop .fp-all input").checked)) await p.click("#facet-pop .fp-all input");
      for (const n of [0, 1]) await p.locator("#facet-pop .fp-list input").nth(n).click();
      await size(p, ...to);
      const got = await p.evaluate(() => {
        const box = document.querySelector("#facet-pop"), r = box.getBoundingClientRect(), bar = document.querySelector(".kit-top").getBoundingClientRect().bottom;
        const seen = (n) => { const b = n.getBoundingClientRect(), hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return b.top >= 0 && b.bottom <= innerHeight && !!hit && (n.contains(hit) || hit.contains(n)); };
        return { box: [r.left, r.top, r.right, r.bottom].map(Math.round), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, corner: r.left < 1 && r.top < bar && innerWidth > 720,
          apply: seen(box.querySelector('[data-act="fp-apply"]')), close: seen(box.querySelector(".close")), list: box.querySelector(".fp-list").clientHeight, chosen: S.facet.chosen.size };
      });
      check(P + "the box is inside the window, Apply and × in sight, the ticks kept", got.inside && !got.corner && got.apply && got.close && got.list >= 40 && got.chosen === 2, JSON.stringify(got));
      await p.click('[data-act="fp-apply"]'); await settled(p); await p.waitForTimeout(120);
      const after = await p.evaluate((c) => ({ on: (S.f.multi[c] || []).length, at: document.activeElement === document.body ? "body" : document.activeElement.className, out: kitLayerOpen() && !document.querySelector("#filters").contains(document.activeElement) }), col);
      check(P + "Apply filters, and the keyboard is at a button in sight", after.on === 2 && after.at !== "body" && !after.out, JSON.stringify(after));
      check(P + "no console errors", !s.errors.length, s.errors.join(" | "));
      await s.close();
    }
    for (const left of [false, true]) {
      const s = await page(browser, 1280, 800), p = s.page; let go = null;
      await lang(p, "en"); await settled(p);
      await p.route("**/*", async (r) => { if (!/"action":"client_add"/.test(r.request().postData() || "")) return r.fallback(); await new Promise((x) => { go = x; }); return r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: "{" }); });
      await p.click('.toolbar [data-act="add-client"]'); await p.waitForSelector(".addbox"); await p.fill("#add-name", "Zz Broken"); await p.click("#add-ok"); await p.waitForFunction(() => S.addBusy);
      if (left) { await p.evaluate(() => { closeAddClient(); }); await p.waitForFunction(() => !S.add && !S.popping); }
      for (let i = 0; !go && i < 40; i++) await p.waitForTimeout(25);
      go(); await p.waitForFunction((l) => (l ? !!document.querySelector("#toast-stay") : !S.addBusy), left);
      const got = await p.evaluate(() => ({ form: !!S.add && S.add.name, said: document.body.innerText.includes("may or may not be saved. Search for them"), undef: document.body.innerText.includes("undefined"), card: S.cardId || null }));
      check(`Add client, the answer broke off, the form ${left ? "left" : "open"}: said as no answer, what was typed kept`, got.said && !got.undef && !got.card && got.form === (left ? false : "Zz Broken"), JSON.stringify(got));
      await s.close();
    }
  });

  // GPT's review of the whole step (VIS-22, 24 Dec 2026)
  await run("points 9: no way to contact on a closed record; the Cockpit and the client's page say the same of a person", async () => {
    let state = "";
    const s = await page(browser, 1280, 800, {}, client("DLD-0003", (d) => { if (!state) return;
      Object.assign(d.client, { record_state: state, state_by: "Zz Rep A.", state_at: "2026-10-02T09:00:00Z", state_reason: "Zz", merged_into: state === "merged" ? "DLD-0006" : null });
      Object.assign(d.queue, { review_status: state === "merged" ? "merged" : "deleted" }); })), p = s.page;
    const ways = () => p.evaluate(() => [...document.querySelectorAll('#drawer a[href^="tel:"], #drawer a[href*="t.me/"], #drawer a[href*="wa.me/"], #drawer a[href^="mailto:"]')].length);
    for (const now of ["", "merged", "deleted", "to_delete"]) for (const [w, h] of [[360, 740], [768, 1024], [1280, 800]]) for (const l of ["en", "ru"]) {
      state = now;
      await size(p, w, h); await lang(p, l);
      await p.evaluate(() => { if (S.cardId) closeCard(); }); await p.waitForFunction(() => !S.popping && !S.cardId);
      await open(p, "DLD-0003");
      const n = [];
      for (const tab of ["overview", "purchases", "cleanup", "history"]) { await cardTab(p, tab); n.push(await ways()); }
      await cardTab(p, "overview");
      const kept = await p.evaluate(() => [...document.querySelectorAll("#drawer .kept")].filter((b) => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.top >= 0 && r.bottom <= innerHeight; }).map((b) => b.getAttribute("href") + " " + b.textContent));
      const P = `closed records, ${now || "open"}, ${w}, ${l}: `;
      check(P + (now ? "no call, Telegram, WhatsApp or mail on any tab" : "the ways to contact are there"), now ? n.every((x) => x === 0) : n[0] >= 3, n.join());
      check(P + (now === "merged" ? "the main button opens the record that is kept" : "no such button"), now === "merged" ? kept.length === 1 && /^#DLD-0006 .*DLD-0006$/.test(kept[0]) : !kept.length, kept.join());
    }
    state = "merged"; await size(p, 390, 844);
    await p.evaluate(() => closeCard()); await p.waitForFunction(() => !S.popping && !S.cardId); await open(p, "DLD-0003");
    await p.click("#drawer .kept"); await p.waitForFunction(() => S.cardId === "DLD-0006"); await drawerIdle(p);
    check("closed records: the button leads there, and its own do not contact holds", (await ways()) === 0 && await p.evaluate(() => !!document.querySelector("#drawer .dnc-banner")));
    check("do not contact: the overview does not name a preferred way", await p.evaluate(() => ![...document.querySelectorAll("#drawer .ov-row dt")].some((n) => /Preferred contact|Способ связи/.test(n.textContent))));
    check("closed records: no console errors", !s.errors.length, s.errors.join(" | "));
    await s.close();

    const t = await page(browser, 1280, 900, { view: "cockpit", pass: "rep" }), q = t.page;
    await q.waitForSelector("#cockpit-host[aria-busy=false] .ck-card");
    await lang(q, "en"); await q.waitForSelector("#cockpit-host[aria-busy=false] .ck-card");
    const rows = await q.evaluate(() => ["dates", "to_contact", "follow_ups", "missed"].flatMap((k) => S.ck.doc[k].map((r) => ({ k, id: r.client_id, name: r.name, dnc: r.do_not_contact }))));
    const byId = {}, off = [];
    for (const r of rows) { (byId[r.id] ??= new Set()).add(r.name); }
    check("Cockpit's stand-in: one reference is one person", rows.length >= 18 && Object.values(byId).every((n) => n.size === 1), JSON.stringify(Object.entries(byId).filter(([, n]) => n.size > 1).map(([i]) => i)));
    for (const r of rows) {
      await q.evaluate((x) => { openCard(x); }, r.id); await q.waitForFunction((x) => S.cardId === x, r.id); await drawerIdle(q);
      const got = await q.evaluate(() => ({ name: document.querySelector("#drawer-title").textContent, dnc: !!document.querySelector("#drawer .dnc-banner"), ways: document.querySelectorAll('#drawer a[href^="tel:"], #drawer a[href*="t.me/"], #drawer a[href*="wa.me/"]').length }));
      if (got.name !== r.name || ((r.k === "dates" || r.k === "missed") && got.dnc !== !!r.dnc) || (got.dnc && got.ways) || ((r.k === "to_contact" || r.k === "follow_ups") && got.dnc)) off.push([r.k, r.id, r.name, got]);
      await q.evaluate(() => closeCard()); await q.waitForFunction(() => !S.popping && !S.cardId);
    }
    check("Cockpit: every row opens the same person, a marked one with do not contact and no way to contact, and none of those is under Who to contact or Purchases to follow up", ["dates", "missed"].every((k) => rows.some((r) => r.k === k && r.dnc)) && !off.length, JSON.stringify(off));
    check("Cockpit: no console errors", !t.errors.length, t.errors.join(" | "));
    await t.close();

    for (const [w, h] of [[360, 740], [1280, 800]]) {
      const u = await page(browser, w, h, { touch: w < 700 }), v = u.page;
      await lang(v, "en"); await settled(v); await open(v, "DLD-0013");
      const look = async (text) => { await cardTab(v, "cleanup"); await v.evaluate(() => startEdit({ kind: "lookup", ref: "" })); await v.waitForSelector("#lookup-ref"); if (text) await v.fill("#lookup-ref", text); };
      await look("DLD-0014"); await v.goBack(); await v.waitForTimeout(250);
      check(`look-up, ${w}: Back with a reference typed asks first, and it stays`, await v.evaluate(() => kitUnsavedAsking() && document.querySelector("#lookup-ref").value === "DLD-0014"));
      await v.evaluate(() => kitConfirmCancel()); await v.waitForTimeout(200);
      check(`look-up, ${w}: staying keeps it`, (await v.inputValue("#lookup-ref")) === "DLD-0014");
      await v.evaluate(() => { S.edit.ref = ""; document.querySelector("#lookup-ref").value = ""; }); await v.goBack(); await v.waitForTimeout(250);
      check(`look-up, ${w}: with nothing typed there is no question`, await v.evaluate(() => !kitUnsavedAsking()));
      await look("DLD-0014"); await v.click("#lookup-ref ~ .form-actions button:not([type=submit]), .editor .form-actions button:not([type=submit])"); await v.waitForTimeout(200);
      check(`look-up, ${w}: Cancel asks nothing`, await v.evaluate(() => !kitUnsavedAsking() && !S.edit));
      let go = null;                                 // the answer comes while the question is open
      await v.route("**/*", async (r) => { if (/"action":"peek"/.test(r.request().postData() || "") && !go) await new Promise((x) => { go = x; }); return r.fallback(); });
      await look("DLD-0014"); await v.press("#lookup-ref", "Enter"); await v.waitForTimeout(80); await v.goBack(); await v.waitForFunction(() => !!kitUnsavedAsking());
      go(); await v.waitForSelector("#merge-reason"); await v.waitForTimeout(150);
      check(`look-up, ${w}: found while the question is open: the question goes, the merge form stands`, await v.evaluate(() => !kitUnsavedAsking() && S.edit.kind === "merge"));
      await v.goBack(); await v.waitForTimeout(250);
      check(`look-up, ${w}: and the next Back leaves it without a question`, await v.evaluate(() => !kitUnsavedAsking() && !S.edit && S.cardId === "DLD-0013"));
      await u.close();
    }
  });
};
