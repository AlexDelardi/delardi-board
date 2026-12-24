// The checks of the Month screen, its months, the Correct ticket sheet. Run through qa/test.js: node qa/test.js month
"use strict";
const { mock, check, norm, setup, loaded, noHScroll, cells, callsOf, shot } = require("./lib");

module.exports = async (run, browser) => {
  await run("month screen", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    const hl = async (id) => norm(await page.textContent(id));
    check("headline: net sales in so'm and USD with the ticket count", (await hl("#hl-net")) === "Net sales210 000 000 so'm$17 5004 tickets", await hl("#hl-net"));
    check("headline: against plan: attainment, plan and gap", (await hl("#hl-plan")) === "Against plan105.0%plan 200 000 000 so'mgap +10 000 000 so'm", await hl("#hl-plan"));
    check("headline: against last year", (await hl("#hl-ly")) === "Against last year+10.5%last year 190 000 000 so'm$15 833", await hl("#hl-ly"));
    const kpi = await cells(page, "#kpi tbody tr");
    const rowOf = (k) => kpi.find((r) => r[0] === k);
    check("kpi: 16 rows, five columns", kpi.length === 16 && kpi.every((r) => r.length === 6) && (await cells(page, "#kpi thead tr"))[0].join("|") === "|This month|Last year|Change|Year to date|Last year to date");
    check("kpi: net sales row", rowOf("Net sales").join("|") === "Net sales|210 000 000|190 000 000|+10.5%|230 000 000|200 000 000", rowOf("Net sales").join("|"));
    check("kpi: tickets, UPT, average ticket", rowOf("Tickets").slice(1, 4).join("|") === "4|2|+100.0%" && rowOf("Units per ticket (UPT)")[1] === "1.00" && rowOf("Average ticket (NSPT)")[1] === "52 500 000");
    check("kpi: discount and multi-item are percentages with no change column", rowOf("Discount").slice(1, 4).join("|") === "2.3%|0.0%|—" && rowOf("Tickets with 2+ items")[1] === "25.0%", rowOf("Discount").join("|"));
    check("kpi: large tickets and the base book", rowOf("Large tickets")[1] === "1" && rowOf("Large tickets, value")[1] === "130 000 000" && rowOf("Base book, tickets")[1] === "3" && rowOf("Base book, average")[1] === "26 666 667");
    check("kpi: visits and conversion for this month only", rowOf("Visits").slice(1).join("|") === "16|—|—|—|—" && rowOf("Conversion").slice(1).join("|") === "25.0%|—|—|—|—", rowOf("Conversion").join("|"));
    check("kpi: the large-ticket line and appointments are explained", /120 000 000 so'm or more \(USD 10,000 at 12 000\)/.test(norm(await page.textContent("#screen-month"))) && /by appointment 4/.test(norm(await page.textContent("#screen-month"))));
    const life = await cells(page, "#life tbody tr");
    check("clients: four lifecycle rows with tickets, value and share", life.map((r) => r.join("|")).join(" / ") === "New|1|24 000 000|11.4% / Returning|1|130 000 000|61.9% / Recaptured|1|50 000 000|23.8% / No record|1|16 000 000|7.6%", life.map((r) => r.join("|")).join(" / "));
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
    check("tickets: all seven, with seller, basis and lifecycle", tk.length === 7 && tk[0].slice(0, 7).join("|") === "2 Oct 2031|PF-A1|Zztest One|Zz Bee|Retail|Recaptured|50 000 000" && tk[3][4] === "Founder" && tk[3][5] === "—", tk[0].join("|"));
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
    check("correct: the month is redrawn from the answer, no second request", norm(await page.textContent("#hl-net")).startsWith("Net sales194 000 000 so'm") && callsOf("month").length === 1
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
};
