// The checks of the Month screen, its months, the Correct ticket sheet. Run through qa/test.js: node qa/test.js month
"use strict";
const { mock, check, norm, setup, loaded, noHScroll, cells, callsOf, shot, setCurrency, chooseLang, asks, focusOn, toastOn } = require("./lib");
const { rich } = require("./fuller");

// a full month (qa/fuller.js) as an answer of the stand-in: patch: { month: fuller({ scale: 10 }) }
const fuller = (opts) => { const m = { handle: mock.handle.bind(mock) }; rich(m, opts); return (d, body) => m.handle(body)[1]; };
const text = async (page, sel) => norm(await page.textContent(sel));

module.exports = async (run, browser) => {
  await run("month: a plan of 0 is no plan", async () => {
    mock.reset(); mock.inputs["2031-06"] = Object.assign(JSON.parse(JSON.stringify(mock.inputs["2031-10"])), { plan_uzs: 0, sellers: [] });
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { keepMock: true });
    const row = (await cells(page, '#months tr[data-month="2031-06"]'))[0], all = (await cells(page, '#trend tr[data-month="2031-06"]'))[0];
    check("plan of 0: a dash for the plan in both tables of the months, as for a month without one", row[2] === "—" && row[3] === "—" && all[2] === "—", row.join("|") + " / " + all.join("|"));
    await page.hover('#trend-chart g.bar[data-key="2031-06"]');
    check("plan of 0: a dash in the values of its bar", /Plan—/.test(norm(await page.textContent(".chart-tip"))), norm(await page.textContent(".chart-tip")));
    await ctx.close();
    // nothing but a 0: the chart has no plan in its legend
    mock.reset(); Object.assign(mock.inputs["2031-10"], { plan_uzs: 0, sellers: [] });
    const none = await setup(browser, { width: 1280, height: 900 }, { keepMock: true });
    check("only a plan of 0: the chart does not speak of a plan", !/Plan/.test(await none.page.textContent("#trend-chart-frame .legend")) && !(await none.page.$("#hl-plan .num")) && errors.length + none.errors.length === 0, await none.page.textContent("#trend-chart-frame .legend"));
    await none.page.evaluate(() => { location.hash = "#/incentive/2031-10"; }); await none.page.waitForSelector("#inc-plan");
    check("only a plan of 0: a dash on Incentive too", norm(await none.page.textContent("#inc-plan")) === "Plan—", norm(await none.page.textContent("#inc-plan")));
    await none.ctx.close();
  });
  await run("month screen", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const hl = async (id) => norm(await page.textContent(id));
    check("headline: net sales against the plan, in so'm and USD", (await hl("#hl-net")) === "Net sales against plan210 000 000 so'mgap +10 000 000 so'm105.0% of plan 200 000 000 so'm$17 500", await hl("#hl-net"));
    check("headline: against plan: attainment, plan and gap", (await hl("#hl-plan")) === "gap +10 000 000 so'm105.0% of plan 200 000 000 so'm", await hl("#hl-plan"));
    check("headline: against last year", (await hl("#hl-ly")) === "Against last year+10.5%+20 000 000 so'm so far, against all of October last yearlast year 190 000 000 so'm$15 833", await hl("#hl-ly"));
    check("headline: the average ticket and the ticket count", (await hl("#hl-atv")) === "Average ticket52 500 000 so'm4 tickets so far, 2 in all of October last yearlast year 95 000 000 so'm$4 375", await hl("#hl-atv"));
    const kpi = await cells(page, "#kpi tbody tr");
    const ytd = await cells(page, "#kpi-ytd tbody tr"), rowOf = (k) => kpi.find((r) => r[0] === k), toDate = (k) => ytd.find((r) => r[0] === k);
    check("kpi: 16 rows for the month, with last year and the change", kpi.length === 16 && kpi.every((r) => r.length === 4) && (await cells(page, "#kpi thead tr"))[0].slice(1).join("|") === "This month|Last year|Change");
    check("year to date: a table of its own with the same rows; the visits are typed for a month only", ytd.length === 14 && ytd.every((r, i) => r.length === 4 && r[0] === kpi[i][0]) && (await cells(page, "#kpi-ytd thead tr"))[0].slice(1).join("|") === "This year|Last year|Change" && (await text(page, "#mo-ytd h2")) === "Year to date");
    check("kpi: net sales row", rowOf("Net sales").join("|") === "Net sales|210 000 000|190 000 000|+20 000 000 +10.5%" && toDate("Net sales").slice(0, 3).join("|") === "Net sales|230 000 000|200 000 000", rowOf("Net sales").join("|") + toDate("Net sales").join("|"));
    check("kpi: tickets, UPT, average ticket", rowOf("Tickets").slice(1, 4).join("|") === "4|2|+2 +100.0%" && rowOf("Units per ticket (UPT)")[1] === "1.00" && rowOf("Average ticket (NSPT)")[1] === "52 500 000");
    check("kpi: the discount as a sum with its percentage; multi-item is a percentage with no change", rowOf("Discount").slice(1, 4).join("|") === "5 000 000 2.3%|0 0.0%|—" && rowOf("Tickets with 2+ items").slice(1).join("|") === "25.0%|25.0%|—", rowOf("Discount").join("|"));
    check("kpi: large tickets and the base book", rowOf("Large tickets")[1] === "1" && rowOf("Large tickets, value")[1] === "130 000 000" && rowOf("Base book, tickets")[1] === "3" && rowOf("Base book, average")[1] === "26 666 667");
    check("kpi: visits and conversion for this month only", rowOf("Visits").slice(1).join("|") === "16|—|—" && rowOf("Conversion").slice(1).join("|") === "25.0%|—|—", rowOf("Conversion").join("|"));
    check("kpi: the large-ticket line and appointments are explained", /120 000 000 so'm or more \(\$10 000 at 12 000\)/.test(norm(await page.textContent("#screen-month"))) && /by appointment 4/.test(norm(await page.textContent("#screen-month"))));
    const names = await page.$$eval("#tickets td.tk-client .item", (ns) => ns.map((n) => getComputedStyle(n).font.replace(/"/g, ""))), others = await page.$eval("#tickets td.tk-seller", (n) => getComputedStyle(n).fontFamily);
    check("tickets: the client stands in the letters of a name, 17 px Palatino, as in the other tools", names.length > 0 && names.every((f) => /^17px.*Palatino Linotype/.test(f)) && !/Palatino/.test(others), names[0] + " / " + others);
    const life = await cells(page, "#life tbody tr");
    check("clients: four lifecycle rows with tickets, value and share", life.slice(0, 4).map((r) => r.join("|")).join(" / ") === "New|1|24 000 000|11.4% / Returning|1|130 000 000|61.9% / Recaptured|1|50 000 000|23.8% / No record|1|16 000 000|7.6%", life.map((r) => r.join("|")).join(" / "));
    // trend: 13 bars, the current one marked, plan tick, a table of the same figures, a tooltip on hover and on focus
    check("trend: 13 bars, the last is this month, still running, one plan behind it", await page.evaluate(() => { const b = [...document.querySelectorAll("#trend-chart g.bar")];
      return b.length === 13 && b[12].classList.contains("open") && !b[11].classList.contains("open") && b[12].dataset.key === "2031-10" && document.querySelectorAll("#trend-chart rect.plan").length === 1 && b.filter((g) => g.querySelector(".main") && g.querySelector(".main").getBoundingClientRect().height > 3).length === 3; }));
    check("trend: the chart has a name, its unit and the keys", norm(await page.getAttribute("#trend-chart", "aria-label")) === "Net sales by month · million so'm" && (await page.$$eval("#trend-chart-frame .legend > span", (ns) => ns.map((n) => n.textContent).join())) === "Net sales,October so far,Plan", await page.textContent("#trend-chart-frame .phead"));
    const tr0 = (await cells(page, "#trend tbody tr"))[0];
    check("trend: the table lists the same months, newest first", (await page.$$("#trend tbody tr")).length === 13 && tr0.join("|") === "Oct 2031|210 000 000|200 000 000|4|52 500 000|1.00|2.3%|25%", tr0.join("|"));
    await page.hover('#trend-chart g.bar[data-key="2031-10"]');
    check("trend: hovering a bar shows its month, sales, plan and tickets", norm(await page.textContent(".chart-tip")) === "October 2031Net sales210 000 000 so'mPlan200 000 000 so'mTickets4", norm(await page.textContent(".chart-tip")));
    await page.mouse.move(5, 5);
    check("trend: the tooltip goes when the pointer leaves", !(await page.isVisible("#trend-chart .chart-tip")));
    await page.focus("#trend-chart"); await page.keyboard.press("Home");
    check("trend: the keyboard reaches a bar too", /October 2030/.test(await page.textContent("#trend-chart .chart-tip")) && /^October 2030: Net sales/.test(await page.getAttribute("#trend-chart", "aria-valuetext")));
    await page.evaluate(() => document.activeElement.blur());
    // bridge
    const br = async (id) => (await cells(page, id + " .br-row")).map((r) => r[0] + ":" + r[2]).join("|");
    check("bridge from last year: three parts between the two totals", (await br("#bridge-ly")) === "Last year:190 000 000|More or fewer tickets:+190 000 000|Share of large tickets:−110 000 000|Ticket size:−60 000 000|Actual:210 000 000", await br("#bridge-ly"));
    check("bridge from plan", (await br("#bridge-plan")) === "Plan:200 000 000|More or fewer tickets:−40 000 000|Share of large tickets:+15 000 000|Ticket size:+35 000 000|Actual:210 000 000", await br("#bridge-plan"));
    check("bridge: a part that takes away is drawn to the left and outlined, one that adds to the right and filled", await page.evaluate(() => {
      const f = [...document.querySelectorAll("#bridge-ly .br-fill")]; return f.length === 3 && f[0].classList.contains("pos") && f[1].classList.contains("neg") && f[1].style.right === "50%" && f[0].style.left === "50%"; }));
    // left out and tickets
    check("left out: founder and staff with their amounts", (await cells(page, "#excluded tbody tr")).map((r) => r.join("|")).join(" / ") === "Founder|1|5 000 000 / Staff|1|8 000 000");
    const tk = await cells(page, "#tickets tbody tr");
    check("tickets: all seven, with seller, basis and lifecycle", tk.length === 7 && tk[0].slice(0, 7).join("|") === "2 Oct 2031|PF-A1|Zztest One|Zz Bee|Retail|Recaptured after 630 days|50 000 000" && tk[3][4] === "Founder" && tk[3][5] === "—", tk[0].join("|"));
    check("tickets: the large one and the refund are tagged", /large/.test(tk[1][1]) && /refund/.test(tk[6][1]) && tk[6][6] === "−10 000 000", tk[1][1] + " / " + tk[6].join("|"));
    check("tickets: a ticket without a client shows a dash", tk[5][2] === "—" && tk[5][5] === "No record");
    check("month 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p01-month", true);
    check("month: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("month picker and empty month", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    check("picker: 13 months, newest first, next is off on the last month", (await page.$$("#month-select option")).length === 13 && (await page.$eval("#month-select option", (o) => o.textContent)) === "October 2031"
      && await page.$eval("#month-next", (b) => b.disabled) && !(await page.$eval("#month-prev", (b) => b.disabled)));
    await page.click("#month-prev");
    await page.waitForFunction(() => S.month === "2031-09" && S.doc && !S.busy);
    check("picker: previous month is asked and drawn", (await page.textContent("#screen-month .title")).trim() === "September 2031" && callsOf("month").pop().month === "2031-09");
    const t = norm(await page.textContent("#screen-month"));
    check("empty month: dashes, no plan, nothing left out, no tickets", /No plan typed in for this month\./.test(t) && /No sales in the same month last year\./.test(t) && /Nothing was left out this month\./.test(t) && /No tickets this month\./.test(t)
      && norm(await page.textContent("#hl-net")).startsWith("Net sales0 so'm"));
    check("empty month: the plan card links to Inputs", (await page.getAttribute("#hl-plan a", "href")) === "#/inputs/2031-09");
    check("empty month: the bridge blocks say why they are empty", /No sales in the same month last year/.test(await page.textContent("#bridge-ly")) && /No plan typed in/.test(await page.textContent("#bridge-plan")));
    await page.click("#tab-incentive");
    await page.waitForSelector("#inc-none");
    check("empty month: no scheme on file", (await page.textContent("#inc-none")).trim() === "No incentive scheme is on file for this month.");
    // a reload keeps the month; the select jumps
    await page.reload();
    await loaded(page);
    check("picker: a reload stays on the month", await page.evaluate(() => S.month === "2031-09"));
    await page.selectOption("#month-select", "2030-10");
    await page.waitForFunction(() => S.month === "2030-10" && S.doc && !S.busy);
    check("picker: previous is off on the first month", await page.$eval("#month-prev", (b) => b.disabled));
    // a slow answer for a month that is no longer on screen is dropped
    mock.delay.month = 400;
    await page.selectOption("#month-select", "2031-08");
    delete mock.delay.month;
    await page.selectOption("#month-select", "2031-10");
    await page.waitForFunction(() => S.month === "2031-10" && S.doc && !S.busy);
    await page.waitForTimeout(600);
    check("picker: a late answer for another month is not drawn", await page.evaluate(() => S.doc.month === "2031-10-01" && document.querySelector("#screen-incentive .title").textContent.includes("October 2031")));
    // a failed load can be retried
    mock.failNext = "month";
    await page.click("#month-prev");
    await page.waitForSelector("#month-err");
    check("load failed: the reason and Try again", /Something went wrong on the server/.test(await page.textContent("#month-err")));
    await page.click("#month-err button");
    await page.waitForFunction(() => S.doc && !S.busy && !document.querySelector("#month-err"));
    check("load failed: Try again loads the month", await page.evaluate(() => S.doc.month === "2031-09-01"));
    check("picker: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("correct a ticket", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await page.click('#tickets tr[data-id="10000000-0000-4000-8000-000000000006"] .tk-correct');
    await page.waitForSelector("#tk-form");
    check("correct: the form names the ticket and starts on As the rules say", /PF-A6/.test(await page.textContent("#tk-dialog-title")) && (await page.$eval("#tk-basis", (s) => s.value)) === ""
      && (await page.$$eval("#tk-basis option", (ns) => ns.map((n) => n.textContent.trim()))).join("|") === "As the rules say|Retail|Founder|Trade|Staff|Cost-price transfer|Other");
    await page.selectOption("#tk-basis", "trade");
    await page.fill("#tk-note", "wholesale");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog") && S.doc.cur.net === 194000000);
    const c = callsOf("mark_ticket").pop();
    check("correct: sends the month, the ticket and the mark", c.month === "2031-10" && c.ticket_id.endsWith("06") && JSON.stringify(c.mark) === '{"basis":"trade","seller":null,"client_id":null,"note":"wholesale"}', JSON.stringify(c));
    check("correct: the month is redrawn from the answer, no second request", norm(await page.textContent("#hl-net")).startsWith("Net sales against plan194 000 000 so'm") && callsOf("month").length === 1
      && (await cells(page, "#excluded tbody tr")).map((r) => r[0]).join() === "Founder,Staff,Trade");
    check("correct: the ticket shows Trade and the hand mark", await page.evaluate(() => { const r = document.querySelector('#tickets tr[data-id$="06"]');
      return r.classList.contains("off") && r.cells[4].textContent.includes("Trade") && !!r.querySelector(".mark-note"); }));
    // the form opens with the correction; a seller is added without losing the basis
    await page.click('#tickets tr[data-id$="06"] .tk-correct');
    await page.waitForSelector("#tk-form");
    check("correct: opens with what was corrected", (await page.$eval("#tk-basis", (s) => s.value)) === "trade" && (await page.$eval("#tk-note", (s) => s.value)) === "wholesale");
    await page.selectOption("#tk-basis", "retail");
    await page.selectOption("#tk-seller", "Zz Bee");
    await page.fill("#tk-client", "nope");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-err").hidden);
    check("correct: a refusal is shown in the form and nothing changes", (await page.textContent("#tk-err")).trim() === "No client with that reference." && !!(await page.$("#tk-dialog")) && !(await page.$eval("#tk-save", (b) => b.disabled)));
    await page.fill("#tk-client", "dld-9104");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: seller and client corrected", await page.evaluate(() => { const r = document.querySelector('#tickets tr[data-id$="06"]'); return r.cells[3].textContent === "Zz Bee" && S.doc.cur.net === 210000000; }));
    // taking it back
    await page.click('#tickets tr[data-id$="06"] .tk-correct');
    await page.waitForSelector("#tk-form");
    await page.selectOption("#tk-basis", "");
    await page.selectOption("#tk-seller", ""); await page.fill("#tk-client", ""); await page.fill("#tk-note", "");
    await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-dialog"));
    check("correct: all empty takes the correction back", Object.keys(mock.marks).length === 0 && await page.evaluate(() => !document.querySelector(".mark-note")));
    // Escape and Cancel close without a request
    const n = callsOf("mark_ticket").length;
    await page.click('#tickets tr[data-id$="01"] .tk-correct');
    await page.waitForSelector("#tk-form");
    await page.click("#tk-cancel");
    check("correct: Cancel closes and sends nothing", !(await page.$("#tk-dialog")) && callsOf("mark_ticket").length === n);
    check("correct: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---- F6, P8: what an unfinished month is compared with, and what is still to go
  await run("month: the words of a running month and of one that is over", async () => {
    const o = await setup(browser, { width: 1280, height: 900 }, { patch: { month: fuller() } }), p = o.page;
    check("running: the plan card says plainly what is still to go", (await text(p, "#hl-togo")) === "To go287 600 000 so'm" && (await p.$eval("#hl-togo .num", (n) => parseFloat(getComputedStyle(n).fontSize))) >= 18, await text(p, "#hl-net"));
    check("running: how much of the plan, cut to one decimal, with a bar of that share", /77\.8% of plan 1 300 000 000 so'm/.test(await text(p, "#hl-plan")) && Math.abs(parseFloat(await p.$eval("#hl-net .meter-fill", (n) => n.style.width)) - 77.8) < .11, await text(p, "#hl-plan"));
    check("running: against last year names the whole month last year", (await text(p, "#hl-ly")) === "Against last year+7.5%+70 700 000 so'm so far, against all of October last yearlast year 941 700 000 so'm$78 475", await text(p, "#hl-ly"));
    check("running: the average ticket, with last year's", (await text(p, "#hl-atv")) === "Average ticket28 122 222 so'm36 tickets so far, 31 in all of October last yearlast year 30 377 419 so'm$2 344", await text(p, "#hl-atv"));
    check("running: Key figures, Year to date and both bridges say it too", /so far, against all of October last year/.test(await text(p, "#mo-kpi .phead")) && /January to October, October so far; last year all of January to October/.test(await text(p, "#mo-ytd .phead"))
      && /against all of October last year/.test(await text(p, "#bridge-ly .phead")) && /against the plan of the whole month/.test(await text(p, "#bridge-plan .phead")), await text(p, "#mo-ytd .phead"));
    check("running: its row by month says so far, no other does", (await cells(p, "#months tbody tr"))[0][0] === "Oct 2031 so far" && (await p.$$eval("#months .so-far", (n) => n.length)) === 1, (await cells(p, "#months tbody tr"))[0].join("|"));
    check("nowhere: same days", !/same days/i.test(await text(p, "#screen-month")));
    await o.ctx.close();
    // the target reached before the month is over: nothing to go
    const r = await setup(browser, { width: 1280, height: 900 });
    check("running, the plan reached: no To go, but what is over it", !(await r.page.$("#hl-togo")) && /gap \+10 000 000 so'm/.test(await text(r.page, "#hl-plan")) && (await r.page.$eval("#hl-net .meter-fill", (n) => n.style.width)) === "100%");
    await r.ctx.close();
    const e = await setup(browser, { width: 1280, height: 900 }, { now: "2031-11-03T08:00:00Z", patch: { month: fuller(), span: () => ({ first: "2030-10-01", last: "2031-10-01" }) } }), q = e.page;
    check("over: the gap instead of To go, and no word about so far", /gap −287 600 000 so'm/.test(await text(q, "#hl-plan")) && !(await q.$("#hl-togo")) && !/so far/.test(await text(q, "#screen-month")) && (await text(q, "#hl-ly")).startsWith("Against last year+7.5%+70 700 000 so'mlast year"), await text(q, "#hl-plan"));
    check("over: the average ticket says nothing about so far either", (await text(q, "#hl-atv")) === "Average ticket28 122 222 so'm36 tickets, 31 last yearlast year 30 377 419 so'm$2 344", await text(q, "#hl-atv"));
    check("over: no script errors", e.errors.length === 0 && o.errors.length === 0, e.errors.concat(o.errors).join(" | "));
    await e.ctx.close();
  });

  // ---- F3, F4, F8: every figure and every button in sight at every width, long sums, both languages
  await run("month: nothing is cut or hidden", async () => {
    const o = await setup(browser, { width: 360, height: 740 }, { patch: { month: fuller({ scale: 11 }) } }), p = o.page;
    await p.evaluate(() => { document.querySelectorAll("details.fold").forEach((d) => { d.open = true; }); });
    for (const lang of ["ru", "en"]) {
      await p.setViewportSize({ width: 1024, height: 768 }); await chooseLang(p, lang);
      const bad = [], shapes = {};
      for (const w of [360, 390, 430, 600, 700, 768, 820, 910, 1024, 1100, 1180, 1280, 1366, 1440, 1850]) {
        await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(60);
        const f = await p.evaluate(() => {
          const out = [], main = document.querySelector("#screen-month"), seen = (n) => n.getClientRects().length > 0;
          if (document.documentElement.scrollWidth > innerWidth) out.push("page " + document.documentElement.scrollWidth);
          for (const n of main.querySelectorAll("*")) if (seen(n) && !n.closest("svg, .sr-only, select") && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline" && n.clientWidth) out.push("wide " + n.tagName + "." + n.className + " " + n.scrollWidth + ">" + n.clientWidth);
          for (const t of main.querySelectorAll("table")) {
            const box = t.closest(".frame").getBoundingClientRect();
            for (const c of t.querySelectorAll("tbody :is(td, th), tfoot :is(td, th)")) for (const b of getComputedStyle(c).display === "contents" ? c.children : [c]) { if (!c.childNodes.length || getComputedStyle(b).display === "none") continue; const r = b.getBoundingClientRect(); if (!r.width || r.right > box.right || r.left < box.left) out.push("cell " + t.id + " " + c.textContent); }
          }
          const b = [...main.querySelectorAll(".tk-correct")];
          if (b.length !== 41 || b.some((x) => { const r = x.getBoundingClientRect(); return r.height < 44 || r.width < 44 || r.right > innerWidth; })) out.push("Correct");
          const words = [...main.querySelectorAll("td, th, .tag, .keynum, .num, .nb")].filter((n) => seen(n) && getComputedStyle(n).textOverflow === "ellipsis");
          if (words.length) out.push("dots " + words.length);
          return { out: out.slice(0, 4), as: [...main.querySelectorAll("table")].map((t) => t.id + ":" + (getComputedStyle(t).display === "table" ? "table" : "blocks")).join() };
        });
        if (f.out.length) bad.push(w + ": " + f.out.join("; "));
        shapes[w] = f.as;
      }
      check(lang + ": 360 to 1850 px, no sideways scroll, no cell outside its frame, every Correct 44 px and in sight", bad.length === 0, bad.join(" | "));
      check(lang + ": tables where they fit, blocks on a phone", /kpi:blocks,months:blocks/.test(shapes[390]) && /tickets:blocks/.test(shapes[390]) && !/blocks/.test(shapes[1024]) && !/blocks/.test(shapes[1280]) && !/kpi:blocks|months:blocks/.test(shapes[600]), JSON.stringify([shapes[390], shapes[600], shapes[768], shapes[1024]]));
    }
    // a phone's block holds what the table does
    await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(80);
    const seen = await p.$$eval("#kpi tbody tr:first-child > *, #months tbody tr:nth-child(2) > *", (ns) => ns.map((n) => [n.getClientRects().length > 0, getComputedStyle(n, "::before").content.replace(/^"|"$/g, ""), n.innerText.replace(/\s+/g, " ").trim()].join("~")));
    check("phone: this month, last year, the change; by month the plan and how much of it", seen.length === 8 && seen.every((x) => x.startsWith("true")) && /Last year/.test(seen[2]) && /Plan/.test(seen[6]) && /Of plan/.test(seen[7]), JSON.stringify(seen));
    check("nothing is cut: no script errors", o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
  });

  // ---- the order of the screen, and what stands in a frame
  await run("month: the order and the frames", async () => {
    const o = await setup(browser, { width: 1280, height: 900 }, { patch: { month: fuller() } }), p = o.page;
    const ids = await p.$$eval("#screen-month > .heads, #screen-month .frame", (ns) => ns.map((n) => n.id || n.className));
    check("order: the cards, the chart, the key figures beside the months, the year to date, all figures, the clients beside what is left out, the bridges, the tickets last",
      ids.join() === "heads wide-first,trend-chart-frame,mo-kpi,mo-months,mo-ytd,mo-all,mo-life,mo-out,bridge-ly,bridge-plan,mo-tickets", ids.join());
    const at = (sel) => p.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.left), Math.round(r.right)]; });
    check("order: side by side from 1024 px", (await at("#mo-kpi"))[0] === (await at("#mo-months"))[0] && (await at("#mo-kpi"))[2] < (await at("#mo-months"))[1] && (await at("#mo-life"))[0] === (await at("#mo-out"))[0] && (await at("#bridge-ly"))[0] === (await at("#bridge-plan"))[0]);
    check("every table stands in a frame", await p.$$eval("#screen-month table", (ts) => ts.length === 7 && ts.every((t) => !!t.closest(".frame"))), String(await p.$$eval("#screen-month table", (ts) => ts.length)));
    check("all figures by month: closed until asked for", !(await p.$eval("#mo-all details", (d) => d.open)) && !(await p.isVisible("#trend")) && (await text(p, "#mo-all summary")) === "All figures by month");
    await p.click("#mo-all summary");
    check("all figures by month: opens to today's eight columns", (await p.isVisible("#trend")) && (await cells(p, "#trend thead tr"))[0].join("|") === "Month|Net sales|Plan|Tickets|NSPT|UPT|Discount|Conversion" && (await cells(p, "#trend tbody tr")).length === 13);
    await p.click("#refresh"); await p.waitForTimeout(80); await loaded(p);
    check("all figures by month: a redraw leaves it open", await p.isVisible("#trend"));
    check("order: no script errors", o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
  });

  // ---- the tickets as blocks, the year to date on a phone, what a person who cannot edit is offered
  await run("month: on a phone", async () => {
    const o = await setup(browser, { width: 390, height: 844 }, { patch: { month: fuller() } }), p = o.page;
    // of each block: which of its pieces share a line, from the top
    const lines = () => p.$$eval("#tickets tbody tr", (rs) => rs.map((r) => { const at = [];
      for (const [k, q] of [["no", ".tk-no"], ["basis", ".tk-basis .tag"], ["sum", ".tk-sum"], ["client", ".tk-client"], ["seller", ".tk-seller"], ["life", ".tk-life"], ["note", ".mark-note"], ["date", "th"], ["button", ".tk-correct"]]) {
        const n = r.querySelector(q), b = n && n.getBoundingClientRect(); if (!b || !b.width) continue;
        const l = at.find((x) => b.top < x.bottom - 4 && b.bottom > x.top + 4); if (l) l.k.push(k); else at.push({ top: b.top, bottom: b.bottom, k: [k] }); }
      const box = r.getBoundingClientRect(), c = r.querySelector(".tk-client").getBoundingClientRect(), t = r.querySelector(".tk-correct"), q = t && t.getBoundingClientRect();
      return { t: at.map((x) => x.k.join("+")).join(" / "), h: Math.round(box.height), client: c.width > box.width - 30, button: !q || (q.height >= 44 && q.right > box.right - 16) }; }));
    const all = await lines();
    check("tickets on a phone: the number with how it was counted and the sum, the client, the seller with the status, the date with Correct",
      all.length > 30 && all.filter((x) => /^no\+basis\+sum \/ client \/ seller(\+life| \/ life)?( \/ note)? \/ date\+button$/.test(x.t)).length > all.length * .7 && all.filter((x) => /seller\+life/.test(x.t)).length > 5, [...new Set(all.map((x) => x.t))].join(" | "));
    check("tickets on a phone: the client over the full width, Correct at the right and 44 px, a block under 190 px", all.every((x) => x.client && x.button && x.h < 190), JSON.stringify(all.filter((x) => !x.client || !x.button || x.h >= 190).slice(0, 3)));
    check("the year to date is closed until asked for on a phone", !(await p.isVisible("#kpi-ytd")) && (await text(p, "#mo-ytd summary")) === "Year to date");
    await p.click("#mo-ytd summary");
    check("the year to date opens with its words and every figure", (await cells(p, "#kpi-ytd tbody tr")).length === 14 && /last year all of January to October/.test(await text(p, "#mo-ytd .note")), await text(p, "#mo-ytd .note"));
    check("a month on a phone is not longer than 12 000 px", (await p.evaluate(() => { document.querySelector("#mo-ytd details").open = false; return document.documentElement.scrollHeight; })) < 12000, String(await p.evaluate(() => document.documentElement.scrollHeight)));
    await p.setViewportSize({ width: 768, height: 1024 }); await p.waitForTimeout(150);
    check("wider the year to date stands open, without a lid", (await p.isVisible("#kpi-ytd")) && !(await p.$("#mo-ytd details")));
    check("tickets on an iPad: two lines", (await lines()).filter((x) => /^no\+basis\+sum\+date \/ client\+seller\+life\+button/.test(x.t)).length > 30, [...new Set((await lines()).map((x) => x.t))].join(" | "));
    check("a ticket's status is one client's; the clients by lifecycle stay in the plural", (await chooseLang(p, "ru"), [...new Set(await p.$$eval("#tickets .tk-life", (ns) => ns.map((n) => n.firstChild.textContent.trim())))].sort().join()) === "Без карточки,Возвращённый,Новый,Постоянный,—"
      && (await p.$$eval("#life tbody th", (ns) => ns.map((n) => n.textContent))).slice(0, 4).join() === "Новые,Постоянные,Возвращённые,Без карточки", (await p.$$eval("#life tbody th", (ns) => ns.map((n) => n.textContent))).join());
    check("on a phone: no script errors", o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
    // no plan yet: the way to Inputs is offered to who can type one there
    for (const [pass, link] of [["demo", true], ["viewer", false]]) {
      const q = await setup(browser, { width: 1280, height: 900 }, { pass, hash: "#/month/2031-01" });
      check("no plan for the month, " + pass + ": " + (link ? "the way to Inputs" : "said, without a link that leads nowhere"), /No plan typed in for this month\./.test(await text(q.page, "#hl-net")) && !!(await q.page.$("#hl-net a")) === link, await text(q.page, "#hl-net"));
      await q.ctx.close();
    }
  });

  // ---- P20: zero, not there, below zero
  await run("month: zero, no figures and below zero", async () => {
    const o = await setup(browser, { width: 1280, height: 900 }), p = o.page, kind = (k) => p.$eval(`#trend-chart .bar[data-key="${k}"]`, (n) => { const m = n.querySelector(".main"); return m ? (m.getBoundingClientRect().height < 3 ? "zero" : "bar") : "none"; });
    await p.selectOption("#month-select", "2031-01"); await p.waitForFunction(() => S.month === "2031-01" && S.doc && !S.busy);
    check("chart: a month before the first sale is not there, a month without sales is a zero", (await kind("2030-09")) === "none" && (await kind("2030-10")) === "bar" && (await kind("2030-12")) === "zero", [await kind("2030-09"), await kind("2030-10"), await kind("2030-12")].join());
    const row = async (id, m) => (await cells(p, id + " tbody tr")).find((r) => r[0].startsWith(m));
    check("tables: a dash for the first, 0 for the other", (await row("#months", "Sep 2030"))[1] === "—" && (await row("#months", "Dec 2030"))[1] === "0" && (await row("#trend", "Sep 2030")).slice(1).join("") === "———————" && (await row("#trend", "Dec 2030"))[1] === "0", (await row("#trend", "Sep 2030")).join("|"));
    const k = await cells(p, "#kpi tbody tr");
    check("key figures: last year before the first sale is a dash, not 0", k[0].slice(1).join("|") === "0|—|—", k[0].join("|"));
    await o.ctx.close();
    const n = await setup(browser, { width: 1280, height: 900 }, { patch: { month: fuller({ neg: true }) } });
    const g = await n.page.evaluate(() => { const b = (k) => document.querySelector(`#trend-chart .bar[data-key="${k}"] .main`).getBoundingClientRect(), z = document.querySelector("#trend-chart .axis.zero line").getBoundingClientRect().top; return [b("2031-05").top - z, b("2031-05").height, b("2031-04").bottom - z]; });
    check("a month below zero hangs under the zero line", Math.abs(g[0]) <= 1.5 && g[1] > 2 && Math.abs(g[2]) <= 1.5, JSON.stringify(g));
    check("its row says so with a true minus, and its share of the plan too", (await cells(n.page, "#months tbody tr"))[5].join("|") === "May 2031|−36 600 000|650 000 000|−5.7%", (await cells(n.page, "#months tbody tr"))[5].join("|"));
    check("zero: no script errors", n.errors.length === 0 && o.errors.length === 0, n.errors.concat(o.errors).join(" | "));
    await n.ctx.close();
  });

  // ---- P22, P24: what a large ticket is, and shares that add up
  await run("month: a large ticket and the lifecycle add up", async () => {
    const o = await setup(browser, { width: 1280, height: 900 }, { patch: { month: (d) => Object.assign(d, { fx: 12600, large_from_uzs: 126000000 }) } }), p = o.page;
    await setCurrency(p, "usd"); await p.waitForFunction(() => /\$/.test(document.querySelector("#hl-net .keynum").textContent));
    check("dollars: a large ticket is 10 000 dollars at the month's rate, not another dollar sum", /A large ticket is 126 000 000 so'm or more \(\$10 000 at 12 600\)\./.test(await text(p, "#mo-kpi")) && !/10 500/.test(await text(p, "#mo-kpi")), await text(p, "#mo-kpi .note"));
    check("a large ticket: no figure of the line is broken over two lines", (await p.$$eval("#mo-kpi p.note .nb", (n) => n.map((x) => x.textContent.replace(/\s/g, " ")).join())).includes("$10 000,12 600"), await p.$$eval("#mo-kpi p.note", (n) => n.map((x) => x.innerHTML).join()));
    await setCurrency(p, "uzs");
    const life = await cells(p, "#life tbody tr"), foot = (await cells(p, "#life tfoot tr"))[0], n = (s) => Number(s.replace(/[\s%]/g, "").replace("−", "-"));
    check("lifecycle: the refund has a row of its own, so the shares add up to 100%", life.length === 5 && life[4].join("|") === "Refunds|—|−10 000 000|−4.8%" && Math.abs(life.reduce((a, r) => a + n(r[3]), 0) - 100) < .15 && life.reduce((a, r) => a + n(r[2]), 0) === 210000000, life.map((r) => r.join("|")).join(" / "));
    check("lifecycle: the total is the month's net sales and tickets", foot.join("|") === "Total|4|210 000 000|100.0%", foot.join("|"));
    await o.ctx.close();
    const f = await setup(browser, { width: 1280, height: 900 }, { patch: { month: fuller() } });
    check("lifecycle: without a refund there is no such row", (await cells(f.page, "#life tbody tr")).length === 4 && !/Refunds/.test(await text(f.page, "#mo-life")));
    await f.ctx.close();
  });

  // ---- the first of a month, before its first sale: nothing has fallen by 100%
  await run("month: begun and nothing sold yet", async () => {
    const none = (p) => Object.assign(p, { net: 0, gross: 0, discount_pct: null, tickets: 0, units: 0, upt: null, atv: null, asp: null, multi_item_share: null, clients: 0, large: { tickets: 0, net: 0 }, base: { tickets: 0, net: 0, avg: null },
      lifecycle: Object.fromEntries(Object.keys(p.lifecycle).map((k) => [k, { tickets: 0, net: 0 }])) });
    const first = (d, body) => { const x = fuller()(d, body); none(x.cur); x.plan.attainment = 0; x.plan.gap = -x.plan.plan; x.tickets = []; x.excluded = []; x.funnel.conversion = 0;
      for (const b of [x.bridge.ly, x.bridge.plan]) Object.assign(b, { to: 0, tickets: -b.from, mix: 0, size: 0 }); Object.assign(x.trend[12], { net: 0, tickets: 0, atv: null, upt: null, discount_pct: null, conversion: 0 }); return x; };
    const o = await setup(browser, { width: 1280, height: 900 }, { patch: { month: first } }), p = o.page, all = await text(p, "#screen-month");
    check("no sale yet: the change against last year is a dash that says why, with last year beside it", (await text(p, "#hl-ly")) === "Against last year—No sales yet this month.last year 941 700 000 so'm$78 475", await text(p, "#hl-ly"));
    check("no sale yet: no fall of 100% anywhere on the screen", !/−100/.test(all), (all.match(/.{40}−100.{10}/) || []).join());
    const kpi = await cells(p, "#kpi tbody tr"), row = (k) => kpi.find((r) => r[0] === k);
    check("no sale yet: the key figures stand beside last year's without a change, and no discount is given", row("Net sales").slice(1).join("|") === "0|941 700 000|—" && row("Tickets").slice(1).join("|") === "0|31|—" && row("Discount")[1] === "—" && row("Discount")[3] === "—", row("Net sales").concat(row("Discount")).join("|"));
    check("no sale yet: the bridges say so", /No sales yet this month\./.test(await text(p, "#bridge-ly")) && /No sales yet this month\./.test(await text(p, "#bridge-plan")) && !(await p.$(".br-row")), await text(p, "#bridge-ly"));
    check("no sale yet: what is to go is the whole plan", (await text(p, "#hl-togo")) === "To go1 300 000 000 so'm" && (await text(p, "#hl-atv")).startsWith("Average ticket—0 tickets so far, 31 in all of October last year"), await text(p, "#hl-atv"));
    await chooseLang(p, "ru");
    check("no sale yet: in Russian", /^К прошлому году—В этом месяце продаж пока нет\./.test(await text(p, "#hl-ly")) && o.errors.length === 0, await text(p, "#hl-ly") + o.errors.join());
    await o.ctx.close();
    // a month that is over and sold nothing did fall to nothing
    const e = await setup(browser, { width: 1280, height: 900 }, { now: "2031-11-03T08:00:00Z", patch: { month: first, span: () => ({ first: "2030-10-01", last: "2031-10-01" }) } });
    check("over without a sale: it did fall by 100%", (await text(e.page, "#hl-ly")).startsWith("Against last year−100.0%"), await text(e.page, "#hl-ly"));
    await e.ctx.close();
  });

  // ---- dollars: every amount rounded once from so'm, a difference is the so'm difference rounded; where that shows, it is said
  await run("month: one way of rounding dollars", async () => {
    // net 17 500.4 and last year 15 832.6: 17 500 and 15 833, and 1 667.8 between them; one bridge is off by one, the other is not
    const odd = (d) => { Object.assign(d.cur, { net: 210004800, gross: 215000000 }); Object.assign(d.ly, { net: 189991200, gross: 189991200 }); d.plan.gap = d.cur.net - d.plan.plan; d.tickets[6].net = -9990000;
      d.bridge.ly = { from: 189991200, to: 210004800, tickets: 190002000, mix: -109998000, size: -59990400 }; d.bridge.plan = { from: 198000000, to: 210000000, tickets: -36000000, mix: 12000000, size: 36000000 }; return d; };
    const o = await setup(browser, { width: 1280, height: 900 }, { patch: { month: odd } }), p = o.page, said = (id) => p.$$eval(id + " .rounded", (n) => n.map((x) => x.textContent).join()), WORDS = "Rounded, so sums can differ by 1.";
    check("rounding: in so'm nothing is said about it", !(await p.$(".rounded")));
    await setCurrency(p, "usd");
    const kpi = await cells(p, "#kpi tbody tr"), br = (await cells(p, "#bridge-ly .br-row")).map((r) => r[2]), foot = (await cells(p, "#life tfoot tr"))[0];
    check("rounding: the change on the card and in the table is one figure", /\+\$1 668 so far/.test(await text(p, "#hl-ly")) && kpi[0].join("|") === "Net sales|17 500|15 833|+1 668 +10.5%", kpi[0].join("|") + " / " + await text(p, "#hl-ly"));
    check("rounding: the sum of the month is one figure on the card, in the bridge and in the total of the clients", (await text(p, "#hl-net .keynum")) === "$17 500" && br[4] === "17 500" && foot[2] === "17 500", br.join("|") + foot.join("|"));
    check("rounding: each part of the bridge is its own sum, a half away from zero on both sides", br.join("|") === "15 833|+15 834|−9 167|−4 999|17 500", br.join("|"));
    check("rounding: a refund of 832.5 dollars is 833, as a sale would be", (await p.$eval('#tickets tr[data-id$="07"] .tk-sum', (n) => n.textContent)) === "−833", await p.$eval('#tickets tr[data-id$="07"] .tk-sum', (n) => n.textContent));
    check("rounding: said where the lines do not add up", (await said("#bridge-ly")) === WORDS && (await said("#mo-kpi")) === WORDS, await said("#bridge-ly") + "|" + await said("#mo-kpi"));
    check("rounding: and not where they do", (await said("#bridge-plan")) === "" && (await said("#mo-life")) === "", await said("#bridge-plan") + "|" + await said("#mo-life"));
    await chooseLang(p, "ru");
    check("rounding: in Russian", /^Суммы округлены/.test(await said("#bridge-ly")) && o.errors.length === 0, await said("#bridge-ly") + o.errors.join());
    await o.ctx.close();
  });

  // ---- P9: an address with a month that is not in the list
  await run("month: a month that cannot be opened", async () => {
    const o = await setup(browser, { width: 1280, height: 900 }, { hash: "#/month/2031-12" }), p = o.page;
    check("an address with a month to come: the month in use, and a line that says so", (await text(p, "#screen-month h1")) === "October 2031" && (await text(p, "#mo-elsewhere")) === "December 2031 has not begun yet. This is October 2031.", await p.$eval("#screen-month", (n) => n.textContent.slice(0, 200)));
    await p.selectOption("#month-select", "2031-06"); await p.waitForFunction(() => S.month === "2031-06" && S.doc && !S.busy);
    check("another month chosen: the line goes", !(await p.$("#mo-elsewhere")));
    await p.evaluate(() => { location.hash = "#/month/2029-03"; }); await p.waitForSelector("#mo-elsewhere");
    check("a month before the first sale says that", (await text(p, "#mo-elsewhere")) === "There are no sales on file for March 2029. This is June 2031." && (await p.evaluate(() => location.hash)) === "#/month/2031-06", await text(p, "#mo-elsewhere"));
    await p.click("#tab-year"); await p.waitForSelector("#yr-months"); await p.click("#tab-month"); await p.waitForSelector("#kpi");
    check("opened again by its tab: the line is gone", !(await p.$("#mo-elsewhere")) && o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
  });

  // ---- P17 and the box of a ticket
  await run("correct a ticket: what is asked and said", async () => {
    const o = await setup(browser, { width: 1024, height: 768 }), p = o.page, open = async (n) => { await p.click(`#tickets tr[data-id$="${n}"] .tk-correct`); await p.waitForSelector("#tk-form"); };
    await open("01");
    check("correct: the field for the client says what is asked for", /DLD-0123/.test(await text(p, "#tk-client-help")) && (await p.getAttribute("#tk-client", "aria-describedby")) === "tk-client-help", await text(p, "#tk-form"));
    await p.fill("#tk-note", "Zz only a reason"); await p.click("#tk-save"); await p.waitForTimeout(120);
    check("correct: a reason alone is not taken for a correction: nothing is sent, the box says what is missing", callsOf("mark_ticket").length === 0 && !!(await p.$("#tk-dialog")) && /^Choose what to correct/.test(await text(p, "#tk-err")) && (await p.inputValue("#tk-note")) === "Zz only a reason" && !/is corrected/.test(await text(p, "#toast")), await text(p, "#toast"));
    check("correct: the focus goes to the first choice", await p.evaluate(() => document.activeElement.id === "tk-basis"));
    await p.selectOption("#tk-basis", "trade");
    check("correct: with a choice made the sentence goes", await p.$eval("#tk-err", (n) => n.hidden));
    await p.click("#tk-save"); await p.waitForSelector("#tk-dialog", { state: "detached" });
    check("correct: with the choice it is saved and said", callsOf("mark_ticket").pop().mark.note === "Zz only a reason" && (await text(p, "#toast")) === "Ticket PF-A1 is corrected.");
    check("correct: the ticket says in words that it was corrected, and why", (await text(p, '#tickets tr[data-id$="01"] .mark-note')) === "Corrected by hand: Zz only a reason", await text(p, '#tickets tr[data-id$="01"]'));
    await open("01"); await p.selectOption("#tk-basis", ""); await p.click("#tk-save"); await p.waitForSelector("#tk-dialog", { state: "detached" });
    check("correct: taken back, it says so", (await text(p, "#toast")) === "Ticket PF-A1 is counted by the rules again." && !(await p.$(".mark-note")), await text(p, "#toast"));
    await open("01"); await p.click("#tk-save"); await p.waitForTimeout(80);
    check("correct: Save with nothing chosen on a ticket never corrected sends nothing", callsOf("mark_ticket").length === 2 && /^Choose what to correct/.test(await text(p, "#tk-err")));
    await p.click("#tk-cancel"); check("correct: Cancel closes it without a question", !(await p.$("#tk-dialog")) && (await asks(p)) === 0 && o.errors.length === 0, o.errors.join(" | "));
    await o.ctx.close();
  });
};
