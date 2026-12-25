// The checks of what every screen is built of (parts.js, css/base.css): the period beside the title, the currency in the
// menu, the headline cards, a frame's table that folds, a closed block, a box over the page. Run through qa/test.js: node qa/test.js look
"use strict";
const { mock, check, norm, setup, noHScroll, openMenu, closeMenu, chooseLang, setCurrency } = require("./lib");
const { rich } = require("./fuller");

const WITH_PERIOD = { month: "#month-select", year: "#year-select", brands: "#month-select", incentive: "#month-select", inputs: "#in-month-select", managers: "#mgr-month-select" };
// the page itself; a table that still scrolls in a box of its own is its screen's matter
const pageFits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1);
const go = async (page, tab, sel) => { await page.click("#tab-" + tab); await page.waitForSelector("#screen-" + tab + " " + sel); await page.waitForTimeout(80); };

module.exports = async (run, browser) => {
  await run("look: the period beside the title", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "boss" });
    const at = () => page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), t = r("main .page-name"), p = r("main .month-picker"), all = [...document.querySelectorAll("main .page-tools :is(button, select)")].map((n) => n.getBoundingClientRect());
      const top = r("main .page-top"), w = document.documentElement.clientWidth;
      return { beside: p.left >= t.right && p.top < t.bottom && p.bottom > t.top, under: p.top >= t.bottom, right: Math.round(w - Math.max(...all.map((b) => b.right))), wide: Math.round(p.width) === Math.round(top.width), small: all.filter((b) => b.height < 44 || b.width < 44).length, first: document.querySelector("main .screen > *").className }; });
    for (const [w, h] of [[1440, 900], [1280, 800], [1024, 768], [768, 1024], [390, 844], [360, 740]]) {
      await page.setViewportSize({ width: w, height: h });
      const bad = [];
      for (const [tab, sel] of Object.entries(WITH_PERIOD)) {
        await go(page, tab, sel);
        const a = await at(), ok = a.small === 0 && a.first === "page-top" && (w >= 1024 ? a.beside && a.right === 24 : w < 600 ? a.under && a.wide : a.beside || a.under) && (await pageFits(page));
        if (!ok) bad.push(tab + " " + JSON.stringify(a));
      }
      check(`period ${w}: on every tab that has one, ${w >= 1024 ? "at the right of the title" : w < 600 ? "under the title, as wide as the page" : "beside or under the title"}, 44 px`, bad.length === 0, bad.join(" | "));
    }
    check("period: nothing of it in the bar or the tab row", !(await page.$(".kit-tabs select, .kit-tabs .btn, .kit-head select")));
    await page.setViewportSize({ width: 1280, height: 800 });
    await go(page, "month", "#month-select");
    check("title: says how far the running month goes and in what", norm(await page.textContent(".page-name .meta")) === "so far, 1 to 17 Oct · in so'm", await page.textContent(".page-name .meta"));
    await page.click("#month-prev"); await page.waitForFunction(() => S.month === "2031-09" && !S.busy);
    check("title: a month that is over is the whole month", norm(await page.textContent(".page-name .meta")) === "the whole month · in so'm");
    await chooseLang(page, "ru"); await page.click("#month-next"); await page.waitForFunction(() => S.month === "2031-10" && !S.busy);
    check("title: the same in Russian", norm(await page.textContent(".page-name .meta")) === "месяц идёт, 1–17 окт · в сумах", await page.textContent(".page-name .meta"));
    check("period: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("look: the currency in the menu", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "boss" });
    const inMenu = async () => { await openMenu(page); const n = (await page.$$("#kit-menu [data-cur]")).length; await closeMenu(page); return n; };
    const seen = {};
    for (const tab of ["month", "year", "brands", "incentive", "inputs", "managers", "my"]) { await page.click("#tab-" + tab); await page.waitForSelector(tab === "my" ? "#my-name" : "#screen-" + tab + " .page-top"); seen[tab] = await inMenu(); }
    check("currency: in the menu where sums are shown in either, and nowhere else", JSON.stringify(seen) === JSON.stringify({ month: 2, year: 2, brands: 2, incentive: 2, inputs: 0, managers: 0, my: 0 }), JSON.stringify(seen));
    await page.click("#tab-month"); await page.waitForSelector("#hl-net");
    await openMenu(page);
    await page.focus('#kit-menu [data-cur="usd"]'); await page.keyboard.press("Enter");
    await page.waitForFunction(() => /\$/.test(document.querySelector("#hl-net .keynum").textContent));
    check("currency: chosen by the keyboard, the menu stays and the focus stays on the choice", await page.evaluate(() => { const a = document.activeElement; return !!a.closest("#kit-menu") && a.dataset.cur === "usd" && a.getAttribute("aria-pressed") === "true"; }));
    await closeMenu(page);
    check("currency: the title line says dollars and the rate", norm(await page.textContent(".page-name .meta")) === "so far, 1 to 17 Oct · in US dollars, 12 000 so'm each", await page.textContent(".page-name .meta"));
    const words = [];
    for (const lang of ["en", "ru"]) { await chooseLang(page, lang); for (const tab of Object.keys(WITH_PERIOD)) for (const cur of ["uzs", "usd"]) { await go(page, tab, WITH_PERIOD[tab]); if (tab !== "inputs" && tab !== "managers") await setCurrency(page, cur); if (/\bUZS\b/.test(await page.innerText("body"))) words.push(lang + " " + tab + " " + cur); } }
    check("currency: nowhere is it written UZS", words.length === 0, words.join(", "));
    check("currency menu: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("look: the pieces", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    const cards = () => page.$$eval("#screen-month .head-card", (ns) => ns.map((n) => { const r = n.getBoundingClientRect(), f = n.querySelector(".keynum").getBoundingClientRect(), l = n.querySelector(".lbl").getBoundingClientRect(); return { top: Math.round(r.top), right: f.left >= l.right - 1, under: f.top >= l.bottom - 1, bg: getComputedStyle(n).backgroundColor }; }));
    await page.setViewportSize({ width: 721, height: 900 }); await page.waitForTimeout(60);
    let c = await cards();
    check("headline: three cards side by side from 721 px, the figure under its name, on the tinted ground", c.length === 3 && new Set(c.map((x) => x.top)).size === 1 && c.every((x) => x.under && x.bg === "rgb(238, 241, 247)"), JSON.stringify(c));
    await page.setViewportSize({ width: 720, height: 900 }); await page.waitForTimeout(60);
    c = await cards();
    check("headline: one above the other to 720 px, the figure at the right of its name", new Set(c.map((x) => x.top)).size === 3 && c.every((x) => x.right), JSON.stringify(c));
    await page.setViewportSize({ width: 360, height: 740 }); await page.waitForTimeout(100);       // past 600 px the page draws itself again
    await page.evaluate(() => { document.querySelector("main").replaceChildren(headCards([headCard("zz1", "Net sales", fmtMoney(123456789012), ["plan 1 300 000 000 so'm, gap −287 600 000 so'm"], { part: .5 })])); });
    const parts = await page.$$eval("#zz1 .nb", (ns) => ns.map((n) => [n.textContent, n.getClientRects().length]));
    check("headline: a long figure fits a phone and no figure breaks in its middle", (await noHScroll(page)) && parts.length === 3 && parts.every((p) => p[1] === 1) && parts[1][0] === "1 300 000 000 so'm" && await page.$eval("#zz1 .meter-fill", (n) => Math.abs(n.getBoundingClientRect().width / n.parentElement.getBoundingClientRect().width - .5) < .01), JSON.stringify(parts));
    // a table that folds where its frame is narrow, whatever the window
    await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(100);
    await page.evaluate(() => { const t = (id) => kitTable({ cls: "zz-t", fold: 600, id, caption: "Zz", cols: [{ label: "Name" }, { label: "Net sales", r: true }, { label: "Note" }, { label: "Actions", sr: true, cls: "act" }],
        rows: [{ attrs: { "data-id": "1" }, cells: ["Zz One", "10", "", el("button", { type: "button", class: "btn", text: "Go" })] }, ["Zz Two", { text: "20", cls: "zz", title: "Zz title" }, "Zz", null]], foot: ["All", "30", "", ""] });
      const a = frame("Zz wide", "aside", t("zz-a")), b = frame("Zz narrow", null, t("zz-b")); b.style.width = "400px"; document.querySelector("main").replaceChildren(a, b); });
    const t = (id) => page.evaluate((id) => { const n = document.getElementById(id), td = n.querySelector("tbody td"), empty = n.querySelector("tbody tr td:nth-child(3)");
      return { head: getComputedStyle(n.querySelector("thead")).display, label: getComputedStyle(td, "::before").content, right: getComputedStyle(td).textAlign, empty: getComputedStyle(empty).display, fits: n.getBoundingClientRect().right <= n.closest(".frame").getBoundingClientRect().right }; }, id);
    const wide = await t("zz-a"), narrow = await t("zz-b");
    check("table: a table where its frame has room, a block for each row where not, each figure under its heading, an empty cell left out", wide.head === "table-header-group" && wide.right === "right" && narrow.head === "none" && narrow.label === '"Net sales"' && narrow.empty === "none" && wide.fits && narrow.fits, JSON.stringify([wide, narrow]));
    check("table: rows, cells and the total as given", (await page.$eval("#zz-a tbody tr", (r) => r.dataset.id)) === "1" && (await page.$eval("#zz-a tbody tr:nth-child(2) td", (d) => d.className + d.title)) === "r zzZz title" && (await page.$$eval("#zz-a tfoot :is(th, td)", (ns) => ns.map((n) => n.textContent).join("|"))) === "All|30||" && (await page.$eval("#zz-a thead th:last-child .sr-only", (n) => n.textContent)) === "Actions");
    check("frame: a navy line at its top, the title in the serif, never bold", await page.$eval("main .frame", (n) => { const s = getComputedStyle(n), h = getComputedStyle(n.querySelector(".h2")); return s.borderTopWidth === "3px" && s.borderTopColor === "rgb(8, 41, 102)" && s.borderLeftWidth === "1px" && s.boxShadow === "none" && /Palatino/.test(h.fontFamily) && h.fontWeight === "400"; }));
    await page.evaluate(() => { document.querySelector("main").replaceChildren(folded("zz-f", "More", el("p", { text: "Zz inside" })), emptyBox("Nothing yet", "Why.", { label: "Do it", id: "zz-do", run: () => { window.__done = true; } }, "zz-e")); });
    check("closed block: closed until asked for, 44 px", !(await page.isVisible("#zz-f p")) && (await page.$eval("#zz-f summary", (n) => n.getBoundingClientRect().height)) >= 44);
    await page.focus("#zz-f summary"); await page.keyboard.press("Enter"); await page.waitForTimeout(30);
    check("closed block: opened by the keyboard, and remembered for the next drawing", (await page.isVisible("#zz-f p")) && await page.evaluate(() => folded("zz-f", "More", []).open && !folded("zz-g", "More", []).open));
    await page.click("#zz-do");
    check("empty place: a line, a sentence, one thing to do", (await page.evaluate(() => window.__done === true)) && norm(await page.textContent("#zz-e")) === "Nothing yetWhy.Do it");
    check("pieces: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // "7 012 400 000" on one line and "so'm" alone on the next: a figure and its currency stay together, in the head cards above all
  await run("look: a figure keeps its currency", async () => {
    const TABS = { month: "#hl-net", year: "#yr-net", brands: "#br-stock", incentive: "#inc-net" };
    for (const scale of [1, 10]) {
      mock.reset(); const own = mock.handle; rich(mock, { scale });
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { pass: "boss", keepMock: true }), bad = [];
      let seen = 0;
      for (const lang of ["en", "ru"]) {
        await page.setViewportSize({ width: 1280, height: 900 }); await chooseLang(page, lang);
        for (const [tab, sel] of Object.entries(TABS)) {
          await page.setViewportSize({ width: 1280, height: 900 }); await go(page, tab, ".head-card"); if (!(await page.$(sel))) bad.push("no " + sel);
          for (const w of [1280, 1024, 820, 768, 390, 360]) {
            await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(100);
            const r = await page.evaluate(() => { const out = []; let n = 0;
              for (const c of document.querySelectorAll("main .head-card")) {
                const tw = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), chars = [];
                while (tw.nextNode()) for (let i = 0; i < tw.currentNode.data.length; i++) chars.push([tw.currentNode, i]);
                const all = chars.map(([t, i]) => t.data[i]).join(""), foot = ([t, i]) => { const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 1); return g.getBoundingClientRect().bottom; };
                for (const m of all.matchAll(/\d\s(so'm|сум)/g)) { n++; if (Math.abs(foot(chars[m.index]) - foot(chars[m.index + 2])) > 6) out.push(c.id + " " + all.slice(Math.max(0, m.index - 12), m.index + 7)); }
                if (c.scrollWidth > c.clientWidth + 1) out.push(c.id + " is wider than its card");
                if (parseFloat(getComputedStyle(c.querySelector(".keynum")).fontSize) < 16) out.push(c.id + " too small");
              }
              return { out, n }; });
            seen += r.n; if (r.out.length || r.n < 2 || !(await pageFits(page))) bad.push([tab, lang, w, r.out.join(", ")].join(" "));
          }
        }
      }
      check("a figure keeps its currency" + (scale > 1 ? ", ten times the sums" : "") + ": the four tabs in both languages at six widths", bad.length === 0, seen + " figures; " + bad.slice(0, 12).join(" | "));
      check("a figure keeps its currency: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close(); mock.handle = own;
    }
  });

  // A name of two lines beside one of one line: the figures under them stand on one line all the same, in the headline cards and in
  // the blocks a table folds into. And a title that goes over to a second line does not begin it with the dot before its unit.
  await run("look: names of two lines", async () => {
    mock.reset(); const own = mock.handle; rich(mock, { scale: 1 });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { pass: "boss", keepMock: true }), off = [], dots = [];
    let rows = 0, two = 0, titles = 0;
    for (const lang of ["en", "ru"]) {
      await page.setViewportSize({ width: 1280, height: 900 }); await chooseLang(page, lang);
      for (const tab of ["month", "year", "brands", "incentive"]) {
        await page.setViewportSize({ width: 1280, height: 900 }); await go(page, tab, ".head-card"); await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
        for (const w of [1180, 1080, 1024, 960, 900, 834, 768, 721, 600, 520, 430, 390, 375, 360]) {
          await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(60);
          const r = await page.evaluate(() => { const out = { rows: 0, two: 0, off: [], titles: 0, dots: [] };
            // the figures side by side: where the first line of each ends, and how high its name is
            const lineOf = (n) => { const tw = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); while (tw.nextNode()) if (tw.currentNode.data.trim()) { const g = document.createRange(); g.selectNodeContents(tw.currentNode); return g.getClientRects()[0]; } return null; };
            const look = (name, list) => { const by = {}; list.forEach((x) => { (by[x.row] = by[x.row] || []).push(x); });
              for (const l of Object.values(by)) if (l.length > 1) { out.rows++; if (l.some((x) => x.tall)) out.two++; const y = l.map((x) => x.fig.top + x.fig.height / 2); if (Math.max(...y) - Math.min(...y) > 3) out.off.push(name + ": " + l.map((x) => x.name).join(" / ") + " " + Math.round(Math.max(...y) - Math.min(...y))); } };
            for (const h of innerWidth > 720 ? document.querySelectorAll("main .heads") : []) look("cards", [...h.children].map((c) => { const l = c.querySelector(".lbl"); return { row: Math.round(c.getBoundingClientRect().top), name: l.textContent, tall: l.getBoundingClientRect().height > 22, fig: lineOf(c.querySelector(".keynum")) }; }));
            for (const t of document.querySelectorAll("main .tbl:is(.yr-months, .br-table, .arr-table, .arr-values, .every)")) for (const tr of t.querySelectorAll("tbody tr, tfoot tr")) { if (getComputedStyle(tr).display !== "grid") continue;
              const cols = getComputedStyle(tr).gridTemplateColumns.split(" ").length; look(t.className, [...tr.querySelectorAll("td")].filter((c) => c.getClientRects().length && lineOf(c)).map((c, i) => ({ row: Math.floor(i / cols), name: c.dataset.label, tall: c.getBoundingClientRect().height > 50, fig: lineOf(c) }))); }
            for (const h of document.querySelectorAll("main .chart .h2")) { const t = h.firstChild, i = t.data.indexOf("·"); if (i < 0) continue; out.titles++; const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 1); if (g.getBoundingClientRect().left - h.getBoundingClientRect().left < 6) out.dots.push(h.textContent); }
            return out; });
          rows += r.rows; two += r.two; titles += r.titles; [...new Set(r.off)].forEach((x) => off.push([tab, lang, w, x].join(" "))); r.dots.forEach((x) => dots.push([tab, lang, w, x].join(" ")));
        }
      }
    }
    check("names of two lines: the figures of a row stand on one line, cards and blocks", off.length === 0 && two > 100, rows + " rows, " + two + " with a name of two lines; off " + off.length + ": " + off.slice(0, 8).join(" | "));
    check("a chart's title: the unit does not begin its line with a dot", dots.length === 0 && titles > 100, titles + " titles; " + dots.slice(0, 8).join(" | "));
    check("names of two lines: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close(); mock.handle = own; mock.reset();
  });

  await run("look: a box over the page", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const box = () => page.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), m = r("#tk-dialog .modal"), f = r("#tk-dialog .modal-foot"); return { l: Math.round(m.left), r: Math.round(innerWidth - m.right), t: Math.round(m.top), b: Math.round(innerHeight - m.bottom), foot: Math.round(innerHeight - f.bottom), inert: document.querySelector("#app").inert, kinds: [...document.querySelectorAll("#tk-dialog .modal-foot .btn")].map((n) => n.id).join(), small: [...document.querySelectorAll("#tk-dialog :is(button, input, select)")].filter((n) => n.getBoundingClientRect().height < 44).length, scroll: document.querySelector("#tk-dialog .modal-body").scrollWidth <= document.querySelector("#tk-dialog .modal-body").clientWidth }; });
    await page.click(".tk-correct"); await page.waitForSelector("#tk-form");
    let b = await box();
    check("box: in the middle from 721 px, the page behind it cannot be reached, the main button last", b.l === b.r && b.l > 100 && Math.abs(b.t - b.b) <= 1 && b.inert && b.kinds === "tk-cancel,tk-save" && b.small === 0 && b.scroll, JSON.stringify(b));
    await page.setViewportSize({ width: 390, height: 520 }); await page.waitForTimeout(60);
    b = await box();
    check("box: from the bottom on a phone, as wide as it, its buttons in sight though the form is longer", b.l === 0 && b.r === 0 && b.b === 0 && b.t > 0 && b.foot >= 0 && b.foot <= 1 && b.small === 0 && b.scroll, JSON.stringify(b));
    await page.click("#tk-cancel");
    check("box: Cancel closes it", !(await page.$("#tk-dialog")) && !(await page.evaluate(() => document.querySelector("#app").inert)));
    await page.click(".tk-correct"); await page.waitForSelector("#tk-form");
    await page.evaluate(() => lockDown());
    check("box: a lock takes it away", !(await page.$("#tk-dialog")));
    check("box: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // the sums of a year of eleven digits, each on one line: eleven columns still end inside the sheet
  await run("look: on paper, ten times the sums", async () => {
    mock.reset(); const own = mock.handle; rich(mock, { scale: 10 });
    const { ctx, page, errors } = await setup(browser, { width: 718, height: 1000 }, { keepMock: true, hash: "#/year/2031", wait: (p) => p.waitForSelector("#yr-months") });
    for (const lang of ["en", "ru"]) {
      await page.evaluate((l) => setLang(l), lang); await page.emulateMedia({ media: "print" }); await page.waitForTimeout(60);
      const r = await page.evaluate(() => { const t = document.querySelector("#yr-months"), end = t.closest(".frame").getBoundingClientRect().right, total = t.tFoot.rows[0].cells[1], g = document.createRange(); g.selectNodeContents(total);
        // the least room between what stands in two cells beside each other, and the space inside a figure, that of its thousands
        const at = (n, a, b) => { const x = document.createRange(); if (b) { x.setStart(n, a); x.setEnd(n, b); } else x.selectNodeContents(n); return [...x.getClientRects()].filter((q) => q.width); };
        let least = 99, pair = ""; for (const row of t.rows) [...row.cells].forEach((c, i, all) => { if (!i) return; const x = Math.min(...at(c).map((q) => q.left)) - Math.max(...at(all[i - 1]).map((q) => q.right)); if (x < least) { least = x; pair = all[i - 1].textContent + " | " + c.textContent; } });
        const sum = total.firstChild, gap = sum.data.lastIndexOf("\u00a0"), inner = at(sum, gap, gap + 1)[0].width, line = [...t.rows].every((row) => [...row.cells].slice(1).every((c) => getComputedStyle(c).borderLeftStyle === "solid"));
        return { over: Math.round(t.getBoundingClientRect().right - end), lines: Math.round(g.getBoundingClientRect().height / parseFloat(getComputedStyle(total).lineHeight)), sum: total.textContent, least: Math.round(least * 10) / 10, pair, inner: Math.round(inner * 10) / 10, line }; });
      check("paper, year, " + lang + ", sums of eleven digits: inside the frame, a total on one line", r.over <= 0 && r.lines === 1 && r.sum.length > 12, JSON.stringify(r));
      check("paper, year, " + lang + ": two figures beside each other stand apart: a line between them, and twice the room there is inside a figure", r.line && r.least >= 4.9 && r.least >= 2 * r.inner, JSON.stringify(r));
      await page.emulateMedia({ media: null });
    }
    // a long name is parted on paper only (year.js PARTED)
    await page.setViewportSize({ width: 1112, height: 800 }); await page.waitForTimeout(80);
    const whole = await page.$$eval("#yr-months thead th", (ns) => ns.filter((n) => n.textContent.includes("\u00ad")).map((n) => { const g = document.createRange(); g.selectNodeContents(n); return new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size; }));
    check("year 1112, on the screen: the same names are not parted", whole.join() === "1,1", whole.join());
    check("paper, ten times the sums: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close(); mock.handle = own;
  });

  // A sheet of A4 upright is as wide as a phone's page or an iPad's, and is neither: the cards stand side by side, laid out as
  // on a wide screen, and a table that fits it is a table. (qa/v4-print.cjs: nothing cut, the heads repeated, nothing dark.)
  await run("look: on paper", async () => {
    const TABLES = { month: [".tickets", ".every", ".kpi", ".months"], year: [".yr-months", ".yr-cum"], brands: [".br-table", ".arr-table"], incentive: [".inc-sellers", ".inc-prog"], managers: [".mgr-lines"], inputs: [".in-programmes"] };
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { pass: "boss" });
    for (const lang of ["en", "ru"]) {
      await page.emulateMedia({ media: null }); await page.setViewportSize({ width: 1280, height: 800 }); if (lang === "ru") await chooseLang(page, "ru");
      for (const [tab, tables] of Object.entries(TABLES)) {
        await page.emulateMedia({ media: null }); await page.setViewportSize({ width: 1280, height: 800 }); if (tab !== "month" || lang === "ru") await go(page, tab, WITH_PERIOD[tab]); await page.waitForTimeout(80);
        await page.evaluate(() => window.dispatchEvent(new Event("beforeprint"))); await page.emulateMedia({ media: "print" }); await page.setViewportSize({ width: 718, height: 1000 }); await page.waitForTimeout(80);
        const r = await page.evaluate((tables) => {
          const box = (n) => n.getBoundingClientRect(), heads = [...document.querySelectorAll("main .heads")];
          const folded = tables.filter((q) => { const t = document.querySelector("main .tbl" + q); return !t || getComputedStyle(t.tHead).display !== "table-header-group" || getComputedStyle(t.tBodies[0].rows[0]).display !== "table-row"; });
          const wide = [...document.querySelectorAll("main .tbl")].filter((t) => { const f = t.closest(".frame"), c = getComputedStyle(f), b = box(f); return box(t).width && box(t).right > b.right - parseFloat(c.paddingRight) + 1; }).map((t) => t.className + " " + Math.round(box(t).width));
          const small = [...document.querySelectorAll("main *")].filter((n) => box(n).width > 1 && [...n.childNodes].some((x) => x.nodeType === 3 && x.data.trim()) && !n.closest("svg, .sr-only") && parseFloat(getComputedStyle(n).fontSize) < 11).length;
          const cards = heads.flatMap((h) => [...h.querySelectorAll(".head-card")].map((c, i, all) => { const l = c.querySelector(".lbl"), k = c.querySelector(".keynum"), under = c.querySelector(".head-lines"), left = box(c).left + parseFloat(getComputedStyle(c).paddingLeft);
            return Math.abs(box(c).top - box(all[0]).top) < 1 && (!i || box(c).left > box(all[i - 1]).right) && Math.abs(box(l).left - left) < 1 && box(k).top >= box(l).bottom - 1 && Math.abs(box(k).left - left) < 1 && getComputedStyle(k).textAlign !== "right" && (!under || !under.textContent || box(under).top >= box(k).bottom - 1); }));
          // a chart that ends its frame does not hold on to the frame after it: or the sheet before them stays empty
          const holds = [...document.querySelectorAll(".chart-plot")].filter((n) => ![...n.parentElement.children].slice([...n.parentElement.children].indexOf(n) + 1).some((x) => box(x).height) && getComputedStyle(n).breakAfter === "avoid").length;
          return { folded, wide, small, cards: cards.length, bad: cards.filter((x) => !x).length, holds };
        }, tables);
        check(`paper, ${tab}, ${lang}: the cards side by side, each with its name, its figure and its lines under one another`, r.bad === 0 && (r.cards > 0 || /managers|inputs/.test(tab)), JSON.stringify(r));
        check(`paper, ${tab}, ${lang}: the tables are tables, inside their frames, no text under 11 px`, !r.folded.length && !r.wide.length && !r.small, JSON.stringify([r.folded, r.wide, r.small]));
        check(`paper, ${tab}, ${lang}: a chart does not hold on to the next frame`, r.holds === 0, String(r.holds));
        if (tab === "year") { const sheets = ((await page.pdf({ format: "A4", preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length; check(`paper, year, ${lang}: no sheet is left with the cards alone`, r.holds === 0 && sheets <= 5, r.holds + " held, " + sheets + " sheets"); }
        await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
      }
    }
    check("paper: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
