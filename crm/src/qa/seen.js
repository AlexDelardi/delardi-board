// The CRM's checks, what must be seen: every table shows all of its text at every width, in both languages (the client list,
// the cockpit, Insights), and a do-not-contact client's page offers no way to call or write.
// Run by qa/test.js: node qa/test.js seen
const { mock, BUILT, check, setup, settled, drawerIdle, cardTab } = require("./lib");

const PHONES = [360, 390, 430];
const WIDE = [721, 768, 820, 860, 900, 940, 980, 1024, 1040, 1100, 1180, 1230, 1280, 1320, 1366, 1440, 1490, 1536, 1850];

// The page with the fuller answers (qa/mock.js, handleRich); patch(body, answer) may change one more thing.
async function rich(browser, viewport, opts, patch) {
  const plain = mock.handle;
  const s = await setup(browser, viewport, { ...opts, login: false });
  await s.page.route("https://hugduzqwyqwryicfzipu.supabase.co/functions/v1/**", (route) => {
    const body = JSON.parse(route.request().postData() || "{}");
    const [status, data] = mock.handleRich(body);
    route.fulfill({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(patch ? patch(body, data) : data) });
  });
  await s.page.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }, ["crm_session", JSON.stringify(mock.signIn(opts.pass || "demo"))]);
  await s.page.reload();
  await s.page.waitForFunction(() => typeof S !== "undefined" && !S.locked);
  if (mock.handle !== plain) throw new Error("the stand-in changed");
  return s;
}
const resize = async (page, width, height) => {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
};

// Every piece of text in a table's cells, as drawn: inside its own cell, inside every box around it that cuts what does not
// fit, inside the frame and the window, and no word broken in two. Also: no box around a table that scrolls sideways.
const unseen = (page, frame) => page.evaluate((frame) => {
  const bad = [], seen = { cells: 0, tables: 0 };
  for (const box of document.querySelectorAll(frame + ", " + frame + " *")) if (box.clientWidth && box.scrollWidth > box.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(box).overflowX)) bad.push("scrolls: " + (box.id || box.className || box.tagName) + " " + box.scrollWidth + ">" + box.clientWidth);
  for (const table of document.querySelectorAll(frame + " table")) {
    if (!table.getClientRects().length) continue;
    seen.tables++;
    for (const cell of table.querySelectorAll("th, td")) {
      if (!cell.getClientRects().length || getComputedStyle(cell).visibility === "hidden") continue;
      seen.cells++;
      let left = 0, right = document.documentElement.clientWidth;
      const cut = (r) => { left = Math.max(left, r.left); right = Math.min(right, r.right); };
      cut(cell.getBoundingClientRect()); cut(cell.closest(frame).getBoundingClientRect());
      const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        if (!t.data.trim() || !t.parentElement.getClientRects().length) continue;
        let l = left, r = right;
        for (let n = t.parentElement; n !== cell; n = n.parentElement) if (getComputedStyle(n).overflowX !== "visible") { const b = n.getBoundingClientRect(); l = Math.max(l, b.left); r = Math.min(r, b.right); }
        for (const m of t.data.matchAll(/[\p{L}\p{N}]+/gu)) {
          const range = document.createRange(); range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length);
          const rs = [...range.getClientRects()].filter((x) => x.width > 0);
          const where = (table.id || table.className) + " “" + m[0] + "”";
          if (rs.some((x) => x.right > r + 1 || x.left < l - 1)) bad.push("cut: " + where);
          if (new Set(rs.map((x) => Math.round(x.top))).size > 1) bad.push("broken: " + where);
        }
      }
    }
  }
  return { bad: [...new Set(bad)], ...seen };
}, frame);
const say = (found) => Object.entries(found).map(([w, b]) => w + ": " + b.slice(0, 4).join(", ") + (b.length > 4 ? " +" + (b.length - 4) : "")).slice(0, 8).join(" | ");

module.exports = async (run, browser) => {
  // ---------------------------------------------------------------- 1. the client list
  const looks = [["mouse", WIDE, 900, {}], ["touch, lying", WIDE.filter((w) => w <= 1366), 700, { touch: true }], ["touch, standing", WIDE.filter((w) => w <= 1040), 1366, { touch: true }], ["phone", PHONES, 800, { touch: true }]];
  for (const [look, widths, height, opts] of looks) await run("seen 1: the list, " + look, async () => {
    const { ctx, page, errors } = await rich(browser, { width: widths[0], height }, opts);
    await settled(page);
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), lang); await settled(page);
      const P = `list, ${look}, ${lang}: `, cut = {}, lost = {}, noFilter = {};
      let least = Infinity;
      for (const w of widths) {
        await resize(page, w, height);
        const got = await unseen(page, "#list-host .frame");
        least = Math.min(least, got.cells);
        if (got.bad.length) cut[w] = got.bad;
        // what a column no longer shows stands in the row all the same (on a phone too since 24 Dec 2026, slice 6.5b)
        const rows = await page.evaluate(() => S.rows.map((r) => {
          const row = document.querySelector('table.clients tr[data-id="' + r.client_id + '"]'), text = row.innerText.replace(/\s+/g, " ");
          const want = { spend: r.lifetime_spend_uzs ? fmtSum(r.lifetime_spend_uzs, false) : "", last: r.last_purchase_at ? fmtDate(r.last_purchase_at) : "", owner: who(r.client_owner), abc: r.abc_class,
            status: ["lead", "merged", "deleted"].includes(r.review_status) ? tr(STATUS[r.review_status].label) : "", segment: r.rfm_segment ? tr(r.rfm_segment) : "", life: r.lifecycle_status ? tr(r.lifecycle_status) : "",
            contact: r.last_contact_on ? fmtDate(r.last_contact_on) : LANG === "ru" ? "не было" : "never" };
          return Object.keys(want).filter((k) => want[k] && !text.toLowerCase().includes(String(want[k]).replace(/\s+/g, " ").toLowerCase())).map((k) => r.client_id + " " + k);
        }).flat());
        if (rows.length) lost[w] = rows;
        if (look === "phone") continue;                // its panel: base 3, listview 3
        const filters = await page.evaluate(() => {
          const shown = (n) => !!(n && n.getClientRects().length);
          toggleFilters(true);
          const out = ["status", "abc", "segment", "lifecycle", "owner"].filter((c) => !shown(document.querySelector('.th-filter[data-facet="' + c + '"]'))
            && !shown(document.querySelector('#filters [data-facet-btn="' + c + '"], #filters select[data-key="' + c + '"]')));
          toggleFilters(false);
          return out;
        });
        if (filters.length) noFilter[w] = filters;
      }
      check(P + "every cell's text is whole and inside the frame, at every width", least > 40 && !Object.keys(cut).length, say(cut) || least + " cells");
      check(P + "what a folded column held stands under the name", !Object.keys(lost).length, say(lost));
      if (look === "phone") continue;
      check(P + "every column's filter can be reached", !Object.keys(noFilter).length, say(noFilter));
    }
    check(`list, ${look}: no console errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("seen 2: a folded column's filter in the panel", async () => {
    const { ctx, page, errors } = await rich(browser, { width: 860, height: 900 }, {});
    await settled(page);
    const at = (w) => resize(page, w, 900).then(() => page.$$eval("table.clients thead th", (ns) => ns.filter((n) => n.getClientRects().length).map((n) => n.querySelector(".th-sort").dataset.sort).join()));
    const heads = {}; for (const w of [1850, 1280, 1279, 1024, 1023, 721]) heads[w] = await at(w);
    // the widths since 24 Dec 2026 (slice 6.5b): all nine from 1280; Status stands under the name below that (an iPad held sideways has room for four clients so), Last contact from 1024
    check("fold: all nine columns from 1280; under it without Status, Segment and Lifecycle, under 1024 also without ABC, Owner and Last contact", JSON.stringify(heads) === JSON.stringify({
      721: "name,last,spend", 1023: "name,last,spend", 1024: "name,abc,owner,last,contact,spend", 1279: "name,abc,owner,last,contact,spend",
      1280: "name,status,abc,segment,lifecycle,owner,last,contact,spend", 1850: "name,status,abc,segment,lifecycle,owner,last,contact,spend" }), JSON.stringify(heads));
    await resize(page, 860, 900);
    await page.click(".filters-toggle");
    for (const [col, pick, sent] of [["abc", "A", "abc_class"], ["lifecycle", "Lapsed", "lifecycle_status"]]) {
      await page.click('#filters [data-facet-btn="' + col + '"]');
      await page.waitForSelector("#facet-pop .fp-row[data-value]");
      await page.click("#facet-pop .fp-all input");
      await page.click('#facet-pop .fp-row[data-value="' + pick + '"] input');
      await page.click('#facet-pop [data-act="fp-apply"]');
      await settled(page);
      const now = await page.evaluate((k) => [S.f[k], document.querySelector('#filters [data-facet-btn="' + (k === "abc_class" ? "abc" : "lifecycle") + '"] .fb-l').textContent], sent);
      check("fold: the panel's " + col + " list filters, and its button says what is chosen", now.join() === pick + "," + pick, now.join());
      await page.evaluate(() => resetFilters()); await settled(page);
      check("fold: Reset puts the " + col + " button back to All", (await page.textContent('#filters [data-facet-btn="' + col + '"] .fb-l')) === "All");
    }
    check("fold: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------------------- 2. the cockpit and Insights
  for (const [view, opts, tables] of [["cockpit", { pass: "rep" }, 5], ["insights", {}, 14]]) for (const touch of [false, true]) await run(`seen 3: ${view}, ${touch ? "touch" : "mouse"}`, async () => {
    const widths = touch ? PHONES.concat(WIDE.filter((w) => w <= 1366)) : PHONES.concat(WIDE);
    const { ctx, page, errors } = await rich(browser, { width: 1280, height: 900 }, { ...opts, touch, view });
    await page.waitForSelector(".icard table");
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), lang); await page.waitForSelector(".icard table");
      const P = `${view}, ${touch ? "touch" : "mouse"}, ${lang}: `, cut = {}, away = {};
      let least = Infinity;
      for (const w of widths) {
        await resize(page, w, 900);
        await page.waitForSelector(".icard table");
        await page.evaluate(() => document.querySelectorAll("details.numbers").forEach((d) => { d.open = true; }));
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const got = await unseen(page, ".icard");
        least = Math.min(least, got.tables);
        if (got.bad.length) cut[w] = got.bad;
        const side = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (side > 1) away[w] = [String(side)];
      }
      check(P + "every table's text is whole and inside its card, no word broken, no box that scrolls sideways", least >= tables && !Object.keys(cut).length, say(cut) || least + " tables");
      check(P + "the page does not scroll sideways", !Object.keys(away).length, say(away));
    }
    check(`${view}, ${touch ? "touch" : "mouse"}: no console errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("seen 4: a folded table reads as a table", async () => {
    const { ctx, page } = await rich(browser, { width: 390, height: 900 }, { pass: "rep", view: "cockpit" });
    await page.waitForSelector("#ck-contact");
    const row = () => page.$eval("#ck-contact tbody tr", (r) => [r.querySelector("th[scope=row] .nm") ? "client" : "", ...[...r.cells].filter((c) => c.dataset.label).map((c) => c.dataset.label + "=" + getComputedStyle(c, "::before").content.replace(/"/g, ""))].join("|"));
    check("fold: on a phone each figure of Who to contact carries its heading", (await row()) === "client|Why=Why|Last purchase=Last purchase|Lifetime spend=Lifetime spend", await row());
    await page.click("#ck-contact tbody tr"); await drawerIdle(page);
    check("fold: the block still opens the client", await page.evaluate(() => !!S.cardId));
    await ctx.close();
  });

  // ---------------------------------------------------------------- 3. the monogram
  await run("seen 5: nothing pale over the figures", async () => {
    check("monogram: no picture lies over the page, and none is shipped for it", !/watermark/.test(BUILT));
  });

  // ---------------------------------------------------------------- 4. do not contact
  const LINKS = 'a[href^="tel:"], a[href*="t.me"], a[href*="wa.me"], a[href^="tg:"], a[href^="whatsapp:"], a[href^="sms:"]';
  await run("seen 6: a do-not-contact client cannot be called", async () => {
    // the richest invented client: two numbers, a Telegram chat with a third; barred or not by the test
    let barred = true;
    const { ctx, page, errors } = await rich(browser, { width: 1280, height: 900 }, {}, (body, d) => {
      if (body.action !== "client") return d;
      const c = { ...d.client, do_not_contact: barred, contact_note: "Zz asked us not to call.", phone_marketing: "+998901239904" };
      const chat = { ref: "zz-9", display_name: "Zz Leyla", link_status: "phone", phone: "+998901239905", messages_from_client: 3, messages_from_boutique: 4 };
      return { ...d, client: c, telegram: { ...d.telegram, chats: (d.telegram.chats || []).length ? d.telegram.chats.map((x) => ({ ...x, phone: chat.phone })) : [chat] } };
    });
    await settled(page);
    for (const now of [true, false]) {
      barred = now;
      const found = {}, few = {};
      for (const lang of ["en", "ru"]) for (const w of [360, 390, 430, 721, 768, 1024, 1099, 1100, 1280, 1850]) {
        await resize(page, w, 900);
        await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang);
        await page.evaluate((id) => { S.moreOpen = true; return S.cardId ? quietRefresh() : openCard(id); }, mock.RICH_ID);
        await drawerIdle(page);
        for (const tab of ["overview", "purchases", "cleanup", "history"]) {
          await cardTab(page, tab);
          const got = await page.evaluate((sel) => ({ links: [...document.querySelectorAll(sel)].map((a) => a.getAttribute("href")), nums: document.querySelectorAll("#drawer .phones .ph-num").length, more: !!document.querySelector("#ov-more"),
            plain: [...document.querySelectorAll("#drawer .phones .ph-num")].every((n) => n.tagName === "SPAN" && getComputedStyle(n).textDecorationLine === "none") }), LINKS);
          if (now && got.links.length) found[lang + w + tab] = got.links;
          if (tab === "overview" && (got.nums < 3 || !got.more || (now && !got.plain) || (!now && (got.links.filter((h) => h.startsWith("tel:")).length < 3 || !got.links.some((h) => h.includes("t.me")) || !got.links.some((h) => h.includes("wa.me")))))) few[lang + w] = [JSON.stringify(got)];
        }
      }
      if (now) check("barred: no call, Telegram or WhatsApp link on any tab, at any width, in both languages", !Object.keys(found).length, say(found));
      check(now ? "barred: every number is there, as plain text" : "allowed: every number still calls, and Telegram and WhatsApp are offered", !Object.keys(few).length, say(few));
    }
    check("barred: an iPhone does not make its own call links out of plain numbers", /<meta name="format-detection" content="telephone=no">/.test(BUILT));
    check("barred: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------------------- 5. sorting by a column that is folded
  await run("seen 7: sorting by a folded column", async () => {
    const { ctx, page, calls, errors } = await setup(browser, { width: 1440, height: 900 });
    await settled(page);
    const COLS = { status: ["Status", "Статус"], abc: ["ABC", "ABC"], owner: ["Owner", "Ответственный"], segment: ["Segment", "Сегмент"], lifecycle: ["Lifecycle", "Жизненный цикл"] }, wrong = {};
    for (const lang of ["en", "ru"]) for (const w of [390, 720, 721, 768, 1023, 1024, 1100, 1279, 1280, 1440]) {
      await resize(page, w, 900);
      await page.evaluate((l) => { if (LANG !== l) setLang(l); }, lang);
      const got = await page.evaluate((cols) => {
        const list = [...document.querySelectorAll('#toolbar select[data-key="sort"] option')].map((o) => [o.value, o.textContent]);
        const gone = cols.filter((c) => { const b = document.querySelector('table.clients [data-sort="' + c + '"]'); return !b || !b.getClientRects().length; });
        return { list, gone };
      }, Object.keys(COLS));
      await page.waitForFunction(() => !S.popping);
      const want = got.gone.flatMap((c) => [["asc", "ascending", "по возрастанию"], ["desc", "descending", "по убыванию"]].map(([d, en, ru]) => c + "." + d + "=" + (lang === "ru" ? `По столбцу «${COLS[c][1]}», ${ru}` : `By ${COLS[c][0]}, ${en}`)));
      const have = got.list.filter(([v]) => /^(status|abc|segment|lifecycle|owner)\./.test(v)).map((x) => x.join("="));
      if (have.join() !== want.join() || new Set(got.list.map((x) => x[0])).size !== got.list.length) wrong[lang + w] = [have.join("; ") + " / " + want.join("; ")];
    }
    check("sort: the panel offers both directions of each column that is folded, and of no other, at every width, in both languages", !Object.keys(wrong).length, say(wrong));
    await page.evaluate(() => setLang("en")); await resize(page, 768, 900); await page.click(".filters-toggle");
    for (const v of ["lifecycle.desc", "abc.asc"]) {
      const n = calls.length;
      await page.selectOption('#toolbar select[data-key="sort"]', v); await settled(page);
      const q = calls.slice(n).filter((c) => c.action === "clients").pop() || {};
      check("sort: " + v + " is asked of the service and stays chosen", q.order_by + "." + q.dir === v && (await page.inputValue('#toolbar select[data-key="sort"]')) === v, JSON.stringify(q));
    }
    await resize(page, 1440, 900);
    check("sort: with the column back its heading shows the same order", (await page.getAttribute('table.clients th:has([data-sort="abc"])', "aria-sort")) === "ascending");
    check("sort: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // the blocks of a phone have no headings at all; an iPad held upright has the table as any other window of its width since
    // 24 Dec 2026 (slice 6.5b: the layout goes by the width alone), and the widths above say what is offered there
    for (const [w, h] of [[360, 740], [390, 844], [720, 1100]]) {
      const t = await setup(browser, { width: w, height: h }, { touch: true }); await settled(t.page);
      const r = await t.page.evaluate(() => {
        return { heads: [...document.querySelectorAll("table.clients thead th")].filter((n) => n.getClientRects().length).length, sort: [...document.querySelectorAll('#toolbar select[data-key="sort"] option')].map((o) => o.value) }; });
      const lack = Object.keys(COLS).flatMap((c) => [c + ".asc", c + ".desc"]).filter((k) => !r.sort.includes(k));
      check("sort: no headings at " + w + ", so every column with a checklist is offered both ways, and the names Z to A", r.sort.includes("name.desc") && r.heads === 0 && !lack.length, r.heads + " " + lack.join());
      await t.ctx.close();
    }
  });
};
