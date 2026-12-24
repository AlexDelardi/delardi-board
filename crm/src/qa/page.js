// The CRM's checks, the client's page after slice 6.5: one state in the head, the figures and their units, which button
// leads, the phone's foot, the do-not-contact band, one / two / three columns, frames and tables that fold, forms that use
// the page's width. Run by qa/test.js: node qa/test.js page
const { mock, PAGE_URL, check, setup, settled, drawerIdle, cardTab, noHScroll, norm, measure } = require("./lib");

module.exports = async (run, browser) => {
  const P = "page: ", RICH = mock.RICH_ID, BARE = mock.BARE_ID;
  const open = async (page, id, tab) => { await page.goto(PAGE_URL + "?season=off#" + id); await drawerIdle(page); if (tab) await cardTab(page, tab); };
  const start = async (w, h, opts) => { const s = await setup(browser, { width: w, height: h }, opts || (w < 1100 ? { touch: true } : {})); await settled(s.page); return s; };
  const ru = async (page) => { await page.evaluate(() => setLang("ru")); await settled(page); };
  const txt = (page, sel) => page.$$eval(sel, (ns) => ns.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
  const clear = (errors, what) => check(P + what + ": no console errors", errors.length === 0, errors.join(" | "));
  // words or figures cut by their own box: an ellipsis, or a box smaller than what it holds
  const cut = (page, sel) => page.$$eval(sel, (ns) => ns.filter((n) => n.getBoundingClientRect().width && (n.scrollWidth > n.clientWidth + 1 || getComputedStyle(n).textOverflow === "ellipsis")).map((n) => n.textContent.slice(0, 40)));

  await run("page 1: one state in the head", async () => {
    const { ctx, page, errors } = await start(1280, 800);
    await open(page, RICH, "overview");
    const chips = () => txt(page, "#drawer .head-id .chips .chip");
    const as = async (patch) => { await page.evaluate((p) => { Object.assign(S.card.client, p); renderDrawer(); }, patch); return chips(); };
    check(P + "a client: the segment, and nothing else", JSON.stringify(await chips()) === '["Champion"]', String(await chips()));
    const dnc = await as({ do_not_contact: true });
    check(P + "do not contact comes before the segment", JSON.stringify(dnc) === '["Do not contact"]', String(dnc));
    const parked = await as({ record_state: "parked", state_reason: "client not reachable" });
    check(P + "set aside comes before both, with its words", parked.length === 1 && /^Set aside · client not reachable$/.test(parked[0]), String(parked));
    const merged = await as({ record_state: "merged", merged_into: "DLD-0001", state_reason: null });
    const link = await page.$eval("#drawer .head-id .state-link", (a) => [a.getAttribute("href"), a.getBoundingClientRect().height]);
    check(P + "merged comes before all, a link of 44 px to the record that stays", merged.length === 1 && /DLD-0001/.test(merged[0]) && link[0] === "#DLD-0001" && link[1] >= 44, merged + " " + link);
    const gone = await as({ record_state: "deleted", merged_into: null, state_reason: "test entry" });
    check(P + "deleted too, with its reason", gone.length === 1 && /^Deleted · test entry$/.test(gone[0]), String(gone));
    // a long reason wraps in its chip and stays inside the page, at 390 too
    const long = "Zz moved abroad and asked the boutique to close the file until she is back, which may take a year or two";
    await as({ record_state: "parked", state_reason: long });
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(120);
    check(P + "a long reason is whole on a phone, nothing scrolls sideways", (await chips())[0].endsWith("a year or two") && (await cut(page, "#drawer .head-id .chip")).length === 0 && (await noHScroll(page)));
    clear(errors, "one state"); await ctx.close();
  });

  await run("page 2: the figures and the buttons", async () => {
    const { ctx, page, errors } = await start(1280, 800);
    await open(page, RICH, "overview");
    const f = await page.evaluate(() => { const l = [...document.querySelectorAll("#drawer .head-figs .fig")].map((n) => n.getBoundingClientRect()), h = document.querySelector("#drawer-title").getBoundingClientRect();
      return { left: Math.round(l[0].left - h.left), tops: new Set(l.map((r) => Math.round(r.top))).size, kids: Math.max(...[...document.querySelectorAll("#drawer .head-figs .fig")].map((n) => n.children.length)) }; });
    check(P + "four figures at the left in one row, a label and a value each, no third line", f.left === 0 && f.tops === 1 && f.kids === 2, JSON.stringify(f));
    check(P + "the spend is the full sum, its unit in the label", (await txt(page, "#drawer .fig dt"))[0] === "Lifetime spend, so'm" && (await txt(page, "#drawer .fig-n"))[0] === "474 850 000");
    const kinds = await page.$$eval("#drawer .head-acts .btn", (bs) => bs.map((b) => b.textContent + ":" + (b.classList.contains("primary") ? "main" : b.classList.contains("quiet") ? "quiet" : "plain")).join(" "));
    check(P + "Log contact is the one main button, Add note is quiet, the three links are plain", kinds === "Call:plain Telegram:plain WhatsApp:plain Add note:quiet Log contact:main", kinds);
    check(P + "no other main button on the page", (await page.$$("#drawer .btn.primary")).length === 1);
    await page.evaluate(() => toggleDiscreet());
    const shown = norm(await page.textContent("#drawer"));
    check(P + "Hide amounts: no sum is left anywhere on the Overview", !/\d{1,3}[\s ]\d{3}[\s ]000/.test(shown), (shown.match(/.{20}\d{1,3}[\s ]\d{3}[\s ]000/) || [""])[0]);
    await cardTab(page, "purchases");
    const tab = norm(await page.textContent("#drawer"));
    check(P + "nor on Purchases", !/\d{1,3}[\s ]\d{3}[\s ]000/.test(tab), (tab.match(/.{20}\d{1,3}[\s ]\d{3}[\s ]000/) || [""])[0]);
    await page.evaluate(() => toggleDiscreet());
    clear(errors, "figures"); await ctx.close();
  });

  for (const [w, h] of [[360, 640], [390, 844]]) for (const lang of ["en", "ru"]) await run("page 3: the phone's foot " + w + " " + lang, async () => {
    const at = w + " " + lang, { ctx, page, errors } = await start(w, h);
    if (lang === "ru") await ru(page);
    for (const tab of ["overview", "purchases", "cleanup", "history"]) {
      await open(page, RICH, tab);
      const d = await page.evaluate(async () => {
        const f = document.querySelector("#drawer .drawer-foot"), bs = [...f.querySelectorAll(".btn")], R = (n) => n.getBoundingClientRect();
        const one = new Set(bs.map((b) => Math.round(R(b).top))).size, fit = bs.every((b) => { const r = document.createRange(); r.selectNodeContents(b); const t = R(r); return t.left >= R(b).left + 2 && t.right <= R(b).right - 2 && t.height < 24; });
        scrollTo(0, document.documentElement.scrollHeight); await new Promise((ok) => setTimeout(ok, 80));
        const last = [...document.querySelectorAll("#drawer .drawer-body *")].reduce((m, n) => Math.max(m, n.children.length ? 0 : R(n).bottom), 0);
        const out = { words: bs.map((b) => b.textContent).join("|"), one, fit, h: Math.round(R(f).height), tap: Math.min(...bs.map((b) => R(b).height)), free: last <= R(f).top + 1 };
        scrollTo(0, 0); return out; });
      check(P + at + " " + tab + ": Call, Telegram and Log contact in one row, at most 80 px, their words whole", d.words === (lang === "ru" ? "Позвонить|Telegram|Отметить контакт" : "Call|Telegram|Log contact") && d.one === 1 && d.fit && d.h <= 80 && d.tap >= 44, JSON.stringify(d));
      check(P + at + " " + tab + ": the end of the page can come up over the foot", d.free);
      const tabs = await page.$$eval("#drawer .card-tab", (ns) => ns.map((n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && n.scrollWidth <= n.clientWidth + 1; }));
      check(P + at + " " + tab + ": the four tabs are in sight, whole", tabs.length === 4 && tabs.every(Boolean) && (await noHScroll(page)), String(tabs));
    }
    check(P + at + ": WhatsApp and Add note are at the top", (await txt(page, "#drawer .head-acts .btn")).join("|") === (lang === "ru" ? "WhatsApp|Добавить заметку" : "WhatsApp|Add note"));
    clear(errors, at); await ctx.close();
  });

  await run("page 4: do not contact", async () => {
    for (const w of [390, 768, 1280]) {
      const { ctx, page, errors } = await start(w, 844);
      await open(page, RICH, "overview");
      await page.evaluate(() => { Object.assign(S.card.client, { do_not_contact: true, contact_note: "Zz asked us not to call" }); renderDrawer(); });
      const d = await page.evaluate(() => { const b = document.querySelector("#drawer .dnc-banner").getBoundingClientRect(); return { left: b.left, wide: Math.round(b.width) === document.documentElement.clientWidth,
        text: document.querySelector("#drawer .dnc-banner").textContent, acts: [...document.querySelectorAll("#drawer .drawer-head .btn, #drawer .drawer-foot .btn")].filter((n) => !n.classList.contains("card-back")).map((n) => n.textContent).sort().join("|"),
        links: [...document.querySelectorAll("#drawer a")].filter((a) => /^tel:|t\.me|wa\.me/.test(a.getAttribute("href"))).length, nums: document.querySelectorAll("#drawer .ph-num").length }; });
      check(P + w + ": the band takes the page's width and says why", d.left === 0 && d.wide && /Do not contact/.test(d.text) && /Zz asked us not to call/.test(d.text), JSON.stringify(d));
      check(P + w + ": only Add note and Log contact are left; the numbers can be read, none is a link", d.acts === "Add note|Log contact" && d.links === 0 && d.nums === 2, JSON.stringify(d));
      await page.evaluate(() => openMore(true));
      for (const tab of ["purchases", "cleanup", "history"]) { await cardTab(page, tab); d.links += await page.$$eval("#drawer a", (as) => as.filter((a) => /^tel:|t\.me|wa\.me/.test(a.getAttribute("href"))).length); }
      check(P + w + ": nor on the other tabs", d.links === 0, String(d.links));
      clear(errors, "do not contact " + w); await ctx.close();
    }
  });

  await run("page 5: the Overview's columns", async () => {
    const { ctx, page, errors } = await start(1280, 900, {});
    await open(page, RICH, "overview");
    for (const [w, n, ratio] of [[720, 1], [721, 2], [1023, 2], [1024, 3, [1, 1.6, 1.3]], [1280, 3, [1, 1.6, 1.3]], [1850, 3, [1, 1.6, 1.3]]]) {
      await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
      const c = await page.evaluate(() => { const by = {}; for (const f of document.querySelectorAll("#drawer .ov .frame")) { const r = f.getBoundingClientRect(); by[Math.round(r.left)] = r.width; } return Object.keys(by).map(Number).sort((a, b) => a - b).map((k) => by[k]); });
      const right = !ratio || ratio.every((x, i) => Math.abs(c[i] / c[0] - x) < 0.03);
      check(P + w + ": " + n + " column" + (n > 1 ? "s" : "") + (ratio ? " of 1 / 1.6 / 1.3" : ""), c.length === n && right && (await noHScroll(page)), c.join("/"));
      const over = await cut(page, "#drawer .ov dt, #drawer .ov dd, #drawer .ov .item, #drawer .ov .amt, #drawer .ov .bn, #drawer .fig-n, #drawer .fig dt, #drawer .ov .phead > *");
      check(P + w + ": no name, figure or label is cut", over.length === 0, over.join("|"));
    }
    const frames = await page.$$eval("#drawer .ov .frame", (fs) => fs.map((f) => { const cs = getComputedStyle(f); return [cs.borderTopWidth, cs.borderTopColor, cs.borderLeftWidth, cs.borderRadius, cs.boxShadow].join(" "); }));
    check(P + "Client, Purchases and Notes are the kit's frames", frames.length === 3 && frames.every((x) => x === "3px rgb(8, 41, 102) 1px 0px none"), frames.join("|"));
    const rows = await txt(page, "#drawer .ov-client dt");
    check(P + "the Client column begins with the numbers, then the owner and the last contact", rows.slice(0, 3).join("|") === "Phone|Owner|Last contact", rows.join("|"));
    check(P + "class and stage, brand preference, contact note, referred by, missed requests, Telegram, preferred contact follow", ["Class and stage", "Brand preference", "Contact note", "Referred by", "Missed requests", "Telegram", "Preferred contact"].every((x) => rows.includes(x)), rows.join("|"));
    const order = await page.$$eval("#drawer .drawer-body > *", (ns) => ns.map((n) => n.className.split(" ")[0] + (n.classList.contains("ov-more") ? ":more" : "")).join("|"));
    check(P + "then the Personal data band, then the full record", order === "ov|personal|frame:more", order);
    await open(page, BARE, "overview");
    check(P + "a client with little on file: no row stands empty, no preferred contact", !(await txt(page, "#drawer .ov-client dt")).includes("Preferred contact") && (await txt(page, "#drawer .ov-client dd")).every(Boolean));
    clear(errors, "columns"); await ctx.close();
  });

  await run("page 6: the latest purchases", async () => {
    for (const w of [360, 768, 1280]) {
      const { ctx, page, errors } = await start(w, 844);
      if (w === 360) await ru(page);
      await open(page, "DLD-0001", "overview");
      const d = await page.$$eval("#drawer .ov-lines li", (ls) => ls.map((l) => { const n = l.querySelector(".item"), t = l.querySelector(".ticket-link"), r = t && t.getBoundingClientRect(); return { cut: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1 || getComputedStyle(n).textOverflow === "ellipsis",
        tk: t ? [t.getAttribute("href"), Math.round(r.width) >= 44 && Math.round(r.height) >= 44] : null, out: l.scrollWidth > l.clientWidth + 1 }; }));
      check(P + w + ": each piece's name is whole", d.length === 3 && d.every((x) => !x.cut && !x.out), JSON.stringify(d));
      check(P + w + ": the line sold on a ticket has its button, 44 px; the others have none", !!d[0].tk && /registry\/.*#\/ticket\//.test(d[0].tk[0]) && d[0].tk[1] && !d[1].tk && !d[2].tk, JSON.stringify(d));
      const bar = await page.$eval("#drawer .brand-bars li", (l) => { const b = l.querySelector(".bar").getBoundingClientRect(), n = l.querySelector(".bn").getBoundingClientRect(), a = l.querySelector(".amt").getBoundingClientRect(); return [b.top >= n.bottom - 1 && b.top >= a.bottom - 1, Math.round(b.width) === Math.round(l.getBoundingClientRect().width)]; });
      check(P + w + ": a brand's bar stands under its name and sum, as wide as both", bar[0] && bar[1], String(bar));
      clear(errors, "latest " + w); await ctx.close();
    }
  });

  await run("page 7: the full record and the tabs", async () => {
    for (const [w, folded] of [[390, true], [768, false], [1280, false]]) {
      const { ctx, page, errors } = await start(w, 844);
      await open(page, RICH, "overview");
      const shut = await page.$eval("#drawer .ov-more", (f) => [f.classList.contains("frame"), f.querySelector("button").getAttribute("aria-expanded"), f.getBoundingClientRect().height < 90]);
      await page.click("#drawer .ov-more-btn"); await page.waitForSelector("#ov-more");
      const all = norm(await page.textContent("#drawer #ov-more"));
      check(P + w + ": the full record is one frame, closed until pressed; no field says \"not mapped yet\"", shut[0] && shut[1] === "false" && shut[2] && !/not mapped/i.test(all) && (await page.$$("#drawer .ov-more .frame")).length === 0, shut.join());
      check(P + w + ": it does not scroll sideways, open", (await noHScroll(page)) && (await cut(page, "#ov-more dt, #ov-more dd")).length === 0);
      for (const tab of ["purchases", "cleanup", "history"]) {
        await cardTab(page, tab);
        const bad = await page.evaluate(() => { const loose = [...document.querySelectorAll("#drawer .drawer-body h3")].filter((h) => !h.closest(".frame")).map((h) => h.textContent);
          const wide = [...document.querySelectorAll("#drawer .drawer-body *")].filter((n) => n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)).map((n) => n.className); return loose.concat(wide); });
        check(P + w + " " + tab + ": every part is a frame, nothing in it scrolls sideways", bad.length === 0 && (await noHScroll(page)), bad.join("|"));
        const m = await measure(page, "#drawer");
        check(P + w + " " + tab + ": every control at least 44 px, no text under 12 px", m.small.length === 0 && m.tiny.length === 0, m.small.concat(m.tiny).join(", "));
      }
      await cardTab(page, "purchases");
      const t = await page.$eval("#drawer .tbl.lines tbody tr", (r) => [getComputedStyle(r).display, r.children[4].dataset.label]);
      check(P + w + ": a purchase is " + (folded || w === 768 ? "a block, each value under its name" : "a line of the table"), folded || w === 768 ? t[0] !== "table-row" && /so'm/.test(t[1]) : t[0] === "table-row", String(t));
      clear(errors, "tabs " + w); await ctx.close();
    }
  });

  await run("page 8: the forms use the width", async () => {
    for (const w of [768, 1024]) {
      const { ctx, page, errors } = await start(w, 1000);
      await open(page, RICH, "overview");
      const forms = [["contact", () => startEdit({ kind: "contact", dnc: false, note: "", ref: "" }), "#contact-note", "#referred-by"], ["owner", () => startEdit({ kind: "owner", owner: "", reason: "" }), "#owner-new", "#owner-reason"],
        ["an important date", () => startEdit({ kind: "impdate", dkind: "", label: "", text: "" }), "#pd-label", "#pd-date"], ["log contact", () => logContactFromFoot(), "#ct-by", "#ct-note"]];
      for (const [name, go, a, b] of forms) {
        await page.evaluate(go); await page.waitForSelector("#drawer form.editor " + a);
        const d = await page.evaluate(([x, y]) => { const f = document.querySelector("#drawer form.editor"), R = (n) => n.getBoundingClientRect(), p = R(document.querySelector(x)), q = R(document.querySelector(y));
          return { form: Math.round(R(f).width), row: Math.abs(p.top - q.top) < 2 && q.left > p.right, min: Math.round(Math.min(p.width, q.width)) }; }, [a, b]);
        check(P + w + " " + name + ": the form uses the page's width, its two fields side by side", d.form >= (w === 768 ? 600 : 540) && d.row && d.min >= 160, JSON.stringify(d));
        check(P + w + " " + name + ": no sideways scroll", await noHScroll(page));
        await page.click('#drawer form.editor button:has-text("Cancel")'); await page.waitForSelector("#drawer " + a, { state: "detached" });
      }
      clear(errors, "forms " + w); await ctx.close();
    }
  });
};
