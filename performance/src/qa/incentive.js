// The checks of the Incentive screen: the sums by person, the right to edit, the counts and "Paid". Run through qa/test.js: node qa/test.js incentive
"use strict";
const { mock, check, norm, setup, loaded, noHScroll, cells, callsOf, confirmInfo, confirmOk, confirmCancel, shot, figuresOnly, setCurrency } = require("./lib");
const { rich } = require("./fuller");

// the fuller month of qa/fuller.js for one group; the function given back puts the stand-in's own data back
const fuller = (o) => { const h = mock.handle; rich(mock, o); return () => { mock.handle = h; }; };
// what of a table cannot be read: a cell out of its frame or of the window, or a text wider than its cell
const cut = (page, sel) => page.$$eval(sel + " :is(th, td)", (ns) => { const w = document.documentElement.clientWidth;
  return ns.filter((n) => n.getClientRects().length && n.textContent.trim() && getComputedStyle(n).position !== "absolute").filter((n) => { const r = n.getBoundingClientRect(), f = (n.closest(".frame, .table-wrap") || document.body).getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(n); const t = g.getBoundingClientRect();
    return t.right > Math.min(f.right, w) + 1 || t.left < f.left - 1 || n.scrollWidth > n.clientWidth + 1; }).map((n) => n.textContent.trim().slice(0, 24)); });

module.exports = async (run, browser) => {
  // ---- the faults of the study (perf_look_gap.md F2, F14, F15; perf_behaviour.md P10, P15)
  await run("incentive faults: no figure is cut", async () => {
    // eleven digits, long names, both languages, every width where the ten columns were cut
    for (const scale of [1, 10]) {
      const back = fuller({ scale });
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive", keepMock: true });
      for (const lang of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), lang);
        const bad = [];
        for (const w of [360, 390, 600, 721, 768, 900, 940, 980, 1024, 1060, 1100, 1140, 1180, 1200, 1240, 1280, 1366, 1440, 1850]) {
          await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(30);
          const c = [...await cut(page, "#inc-sellers"), ...await cut(page, ".inc-prog")];
          if (c.length || !(await noHScroll(page))) bad.push(w + ": " + c.slice(0, 4).join(", "));
        }
        check("incentive " + lang + ", sums times " + scale + ": every figure of every seller can be read from 360 to 1850 px, nothing slides sideways", bad.length === 0, bad.join(" | "));
      }
      check("incentive cut: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close(); back();
    }
  });
  await run("incentive faults: a person's programmes stay in their frame", async () => {
    // a count typed in says so beside it, where nothing can be typed: the widest line, in Russian
    const back = fuller(), bad = [];
    const { ctx, page } = await setup(browser, { width: 640, height: 800 }, { hash: "#/incentive", pass: "viewer", keepMock: true });
    for (const lang of ["ru", "en"]) {
      await page.evaluate((l) => setLang(l), lang);
      for (const w of [360, 390, 595, 599, 605, 610, 615, 620, 625, 630, 635, 640, 768, 1024, 1180, 1200, 1220, 1240, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(30); if (!(await noHScroll(page))) bad.push(lang + " " + w); }
    }
    check("incentive, for a person who may only look: no table is wider than its frame from 360 to 1280 px", bad.length === 0, bad.join(", "));
    await ctx.close(); back();
  });
  await run("incentive faults: the sums say what they are", async () => {
    let more = 0, att = null, all = false;
    const patch = { month: (d) => { const inc = d.incentive; if (!inc) return d;
      if (more) { inc.store.net += more; d.cur.net += more; }
      if (att) Object.assign(inc.sellers[0], att);
      if (all) { inc.sellers.forEach((s) => { s.paid = s.total; }); inc.total.paid = inc.total.total + 5000; }
      return d; } };
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 }, { hash: "#/incentive", patch });
    const again = async () => { await page.click("#refresh"); await page.waitForFunction(() => !S.busy); await page.waitForTimeout(40); };
    const total = async () => (await cells(page, "#inc-total"))[0];
    check("total difference: a dash while somebody is not paid yet", (await total()).pop() === "—" && (await total())[8] === "1 400 000", (await total()).join("|"));
    all = true; await again();
    check("total difference: the difference of the sums once everyone is paid", (await total()).pop() === "+5 000", (await total()).join("|"));
    all = false; await again();
    check("sellers: no row for sales without a seller when there are none", !(await page.$("#inc-nobody")) && (await page.$$("#inc-sellers tbody tr")).length === 2);
    more = 30000000; await again();
    const rows = await cells(page, "#inc-sellers tbody tr"), n = (t) => Number(t.replace(/\D/g, ""));
    check("sellers: sales with no seller on the ticket have their own row, so the rows add up to the total", rows.length === 3 && rows[2][0] === "No seller on the ticket" && rows[2][1] === "30 000 000" && rows[2].slice(2).every((x) => x === "" || x === "—")
      && rows.reduce((a, r) => a + n(r[1]), 0) === n((await total())[1]), JSON.stringify(rows.concat([await total()])));
    await page.evaluate(() => setLang("ru"));
    check("sellers RU: the row says it in Russian", (await cells(page, "#inc-sellers tbody tr"))[2][0] === "Продавец в чеке не указан");
    await page.evaluate(() => setLang("en")); more = 0;
    check("programmes: the sum before the cap says that it is one", /^Total1 100 000 before the cap 1 340 000$/.test(norm(await page.textContent('.inc-prog[data-seller="Zz Bee"] tfoot'))) && !/cap/.test(await page.textContent('.inc-prog[data-seller="Zz Ann"] tfoot')), norm(await page.textContent('.inc-prog[data-seller="Zz Bee"] tfoot')));
    // 84.6% of the target: the band starts at 85%
    att = { net: 126900000, plan: 150000000, attainment: 0.846, rate: 0, commission: 0 }; await again();
    const r = (await cells(page, "#inc-sellers tbody tr"))[0];
    check("attainment: one decimal, cut and never rounded up: 84.6% beside a rate of nil", r[3] === "84.6%" && r[4] === "0.00%", r.join("|"));
    check("incentive sums: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  // somebody who sold for a programme and is not in the month's split: nothing can be typed for them, so nobody waits for it
  await run("incentive faults: a sum for somebody outside the split", async () => {
    let paid = false;
    const patch = { month: (d) => { const inc = d.incentive, a = inc && inc.sellers[0]; if (!inc) return d;
      const out = Object.assign(JSON.parse(JSON.stringify(a)), { seller: "Zz Dee Left", person_id: null, in_split: false, net: 0, plan: null, attainment: null, commission: 0, programmes_before_cap: 220000, programmes_total: 220000, total: 220000, paid: null });
      inc.sellers.push(out); inc.total.programmes += 220000; inc.total.total += 220000;
      if (paid) { inc.sellers.forEach((s) => { if (s !== out) s.paid = s.total; }); inc.total.paid = inc.total.total - 220000; } return d; } };
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 }, { hash: "#/incentive", patch }), diff = async () => (await cells(page, "#inc-total"))[0].pop(), words = async () => norm(await page.textContent(".inc-all"));
    check("outside the split: while one in the split is not paid, the total waits, and the line says for whom", (await diff()) === "—" && /The total difference shows once everyone in the target split is paid\./.test(await words()), await words());
    paid = true; await page.click("#refresh"); await page.waitForFunction(() => !S.busy); await page.waitForTimeout(40);
    check("outside the split: everyone who can be paid is paid: the difference of the two sums stands there", (await diff()) === "−220 000", (await cells(page, "#inc-total"))[0].join("|"));
    check("outside the split: the line says whose sum it is and why it stays", /Zz Dee Left is not in this month's target split: 220 000 so'm of programmes is in the total and cannot be marked as paid here\./.test(await words()) && !/shows once/.test(await words()), await words());
    await page.evaluate(() => setLang("ru"));
    check("outside the split: in Russian", /Zz Dee Left: нет в распределении плана за этот месяц\./.test(await words()), await words());
    check("outside the split: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("incentive faults: dollars that do not add up say so", async () => {
    const patch = { month: (d) => { if (d.incentive) { const s = d.incentive.sellers, t = d.incentive.total; s.forEach((x) => { x.commission = 1206000; x.programmes_total = 6000; x.total = 1212000; }); t.commission = 2412000; t.programmes = 12000; t.total = 2424000; } return d; } };
    const { ctx, page } = await setup(browser, { width: 1440, height: 900 }, { hash: "#/incentive", patch });
    check("incentive: in so'm nothing is said about rounding", !(await page.$(".rounded")));
    await setCurrency(page, "usd"); const r = (await cells(page, "#inc-sellers tbody tr"))[0];
    check("incentive: 101 and 1 beside 101: the line says that sums are rounded", r.slice(5, 8).join("|") === "101|1|101" && /^Rounded, so sums can differ by 1\.$/.test(norm(await page.$eval(".inc-all .rounded", (n) => n.textContent).catch(() => ""))), r.join("|"));
    await ctx.close();
  });
  await run("incentive faults: what is typed stays with its person", async () => {
    let turned = false;
    const patch = { month: (d) => { if (turned && d.incentive) d.incentive.sellers.reverse(); return d; } };
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive", patch });
    const ANN = '.inc-person[data-seller="Zz Ann"] ', BEE = '.inc-person[data-seller="Zz Bee"] ', val = (s) => page.$eval(s + ".inc-paid", (n) => n.value);
    await page.click(BEE + ".inc-paid"); await page.keyboard.type("45");
    turned = true; await page.evaluate(() => refreshNow()); await page.waitForFunction(() => !S.busy); await page.waitForTimeout(40);
    check("paid: the sellers changed places in the new figures", (await page.$$eval(".inc-person", (ns) => ns.map((n) => n.dataset.seller).join())) === "Zz Bee,Zz Ann");
    await page.keyboard.type("6000");
    check("paid: the typing goes on in the same person's box", (await val(BEE)) === "456 000" && (await val(ANN)) === "1 400 000", (await val(BEE)) + " / " + (await val(ANN)));
    check("paid: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("incentive", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/incentive" });
    check("incentive: opens straight from the address, no second month request", !!(await page.$("#screen-incentive")) && callsOf("month").length === 1);
    check("incentive: the scheme and the warning that it is an estimate", /Scheme: Zz scheme, in force from October 2031\./.test(norm(await page.textContent("#inc-scheme"))) && /An estimate from the tickets/.test(await page.textContent("#inc-scheme")));
    check("incentive: the store line", norm(await page.textContent("#inc-store")) === "Store210 000 000 so'mPlan200 000 000 so'mAttainment105.0%Guardrail factor×1.00", norm(await page.textContent("#inc-store")));
    const rows = await cells(page, "#inc-sellers tbody tr");
    check("incentive: first seller: sales, plan, attainment, rate, commission, programmes, total, paid, difference",
      rows[0].join("|") === "Zz Ann|160 000 000|150 000 000|106.6%|0.70%|1 120 000|220 000|1 340 000|1 400 000|+60 000", rows[0].join("|"));
    check("incentive: a seller without commission says so", rows[1].join("|") === "Zz Bee|50 000 000|50 000 000|100.0%|no commission|0|1 100 000|1 100 000|—|—", rows[1].join("|"));
    check("incentive: the total line; no total Difference while somebody is not paid yet", (await cells(page, "#inc-total"))[0].join("|") === "All sellers|210 000 000||||1 120 000|1 320 000|2 440 000|1 400 000|—", (await cells(page, "#inc-total"))[0].join("|"));
    check("incentive: cost and the cap are stated", /Cost of the scheme: 1\.16% of retail sales\./.test(norm(await page.textContent("#screen-incentive"))) && /capped at 1 100 000 so'm per person/.test(norm(await page.textContent("#screen-incentive"))));
    const prog = await cells(page, '.inc-prog[data-seller="Zz Bee"] tbody tr');
    check("incentive: programme lines with the count from tickets, the cap and the amount", prog.map((r) => r.join("|")).join(" / ")
      === "Two-piece ticket|1||2|270 000|270 000 / Watch focus|1||3|640 000|640 000 / Client recaptured|1||2|430 000|430 000 / New client|0||2|220 000|0", prog.map((r) => r.join("|")).join(" / "));
    check("incentive: the Counted box is empty and shows the count from tickets behind it", (await page.$$eval('.inc-prog[data-seller="Zz Bee"] .inc-count', (ns) => ns.map((n) => n.value + "/" + n.placeholder))).join() === "/1,/1,/1,/0");
    check("incentive: the capped total shows the uncapped sum beside it", norm(await page.textContent('.inc-prog[data-seller="Zz Bee"] tfoot')) === "Total1 100 000 before the cap 1 340 000");
    check("incentive 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p02-incentive", true);
    check("incentive: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("edit right", async () => {
    // A person who can view Performance but not edit it: nothing that changes targets or tickets is on the page.
    let { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer" });
    check("viewer: ping told the page it cannot edit", await page.evaluate(() => S.canEdit === false));
    check("viewer: the month and its tickets are still shown", (await page.$$("#tickets tbody tr")).length === 7 && !!(await page.$("#hl-plan")));
    check("viewer: no Correct control and no Correct column on the tickets", (await page.$$(".tk-correct")).length === 0 && (await page.$$("#tickets thead th")).length === 7
      && (await page.$$("#tickets button")).length === 0);
    mock.marks["10000000-0000-4000-8000-000000000006"] = { basis: "trade", seller: null, client_id: null, note: "zz" };
    await page.reload(); await loaded(page);
    check("viewer: a corrected ticket still shows its mark, without a control to change it", (await page.$$('#tickets tr[data-id$="06"] .mark-note')).length === 1 && (await page.$$("#tickets button")).length === 0);
    await page.click("#tab-inputs"); await page.waitForSelector("#screen-inputs");
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#screen-inputs #inputs-cur");
    check("viewer: Inputs shows the values as plain text, with no field, no Save, no Add or Remove",
      (await figuresOnly(page)) && !(await page.$("#in-save")));
    const txt = norm(await page.textContent("#screen-inputs"));
    check("viewer: the typed figures are still readable", /200000000|200 000 000/.test(txt) && /first plan/.test(txt) && /Zz Ann/.test(txt) && /Zz Bee/.test(txt) && /16/.test(txt), txt.slice(0, 300));
    const labelsOf = () => page.$$eval("#in-split tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => c.getAttribute("data-label") || "")));
    const viewerLabels = await labelsOf();
    check("viewer: every cell of a person's row carries its column label (narrow screens hide the header)", viewerLabels.length === 2 && viewerLabels.every((r) => r.length === 5 && r.slice(1).every((l) => l !== "")), JSON.stringify(viewerLabels));
    await page.evaluate(() => setLang("ru")); await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    const viewerRu = await labelsOf();
    check("viewer RU: the labels are in Russian", viewerRu.every((r) => r.slice(1).every((l) => l !== "")) && viewerRu[0][1] === "Доля" && viewerRu[0][2] === "Личный план, сум" && viewerRu[0][4] === "Участвует в программах", JSON.stringify(viewerRu[0]));
    await page.evaluate(() => setLang("en"));
    check("viewer: no script errors", errors.length === 0, errors.join(" | "));
    check("viewer: nothing was sent that changes anything", callsOf("save_month").length === 0 && callsOf("mark_ticket").length === 0);
    await ctx.close();

    // The editor sees everything as before.
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }));
    check("editor: ping told the page it can edit", await page.evaluate(() => S.canEdit === true));
    check("editor: a Correct control on every ticket", (await page.$$(".tk-correct")).length === 7 && (await page.$$("#tickets thead th")).length === 8);
    await page.click("#tab-inputs"); await page.waitForSelector("#in-save");
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    const edLabels = await page.$$eval("#in-split tbody tr", (rs) => rs.map((r) => [...r.children].map((c) => c.getAttribute("data-label") || "")));
    check("viewer: the labels equal the editable table's for the target and the two ticks", JSON.stringify(viewerLabels[0].slice(2, 5)) === JSON.stringify(edLabels[0].slice(2, 5)) && edLabels[0][0] === "Person" && edLabels[0][1] === "Share, %", JSON.stringify([viewerLabels[0], edLabels[0]]));
    check("editor: Inputs has its fields and Save", !!(await page.$("#in-plan")) && !!(await page.$("#in-save")) && !!(await page.$("#in-add")));
    await ctx.close();

    // The right is taken away while the page is open: the sentence appears in the form's own error place, in both languages,
    // and the page asks again, so the controls go.
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }));
    await page.click("#tab-inputs"); await page.waitForSelector("#in-save");
    mock.revokeEdit();
    const pings = callsOf("ping").length;
    await page.fill("#in-visits", "3"); await page.click("#in-save");
    await page.waitForFunction(() => S.canEdit === false && !document.querySelector("#in-save"));
    const e1 = norm(await page.textContent("#in-err"));
    check("revoked: the refusal is shown where Inputs shows errors, and the page asked ping again", e1 === "This account can no longer edit Performance, so nothing was saved." && callsOf("ping").length === pings + 1, e1);
    check("revoked: the fields and Save are gone", await figuresOnly(page));
    await page.evaluate(() => setLang("ru"));
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("revoked RU: the sentence in Russian", /У этой учётной записи больше нет права изменять показатели, поэтому ничего не сохранено\./.test(await page.textContent("#screen-inputs")), norm(await page.textContent("#screen-inputs")).slice(0, 200));
    await ctx.close();

    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }));
    await page.click('#tickets tr[data-id$="06"] .tk-correct'); await page.waitForSelector("#tk-form");
    mock.revokeEdit();
    await page.selectOption("#tk-basis", "trade"); await page.click("#tk-save");
    await page.waitForFunction(() => !document.querySelector("#tk-err").hidden && S.canEdit === false && !document.querySelector(".tk-correct"));
    check("revoked: the ticket form shows the sentence in its error place, and Correct is gone from the tickets", norm(await page.textContent("#tk-err")) === "This account can no longer edit Performance, so nothing was saved." && !(await page.$("#tk-save")));
    check("revoked: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* Counts and "Paid" are typed on the Incentive screen, one person at a time (perf_save_payout). */
  await run("payout", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive" });
    const BEE = '.inc-person[data-seller="Zz Bee"] ', ANN = '.inc-person[data-seller="Zz Ann"] ';
    const vals = (box) => page.$$eval(box + ".inc-count", (ns) => ns.map((n) => n.value));
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    const toastText = () => page.$eval("#toast", (t) => (t.classList.contains("show") ? t.textContent : ""));
    const errText = (box) => page.$eval(box + ".inc-err", (n) => (n.hidden ? "" : n.textContent));
    const reload = async () => { await page.reload(); await loaded(page); await page.waitForSelector("#inc-sellers"); };
    await page.waitForSelector("#inc-sellers");
    check("payout: a count box per programme for each person in the split, and one Paid box with Save", (await page.$$(BEE + ".inc-count")).length === 4 && (await page.$$(ANN + ".inc-count")).length === 4
      && (await page.$$(".inc-paid")).length === 2 && (await page.$$(".inc-save")).length === 2 && norm(await page.textContent(BEE + ".inc-save")) === "Save the payout");
    check("payout: the saved Paid is in its box, an empty one stays empty", (await page.$eval(ANN + ".inc-paid", (n) => n.value)) === "1 400 000" && (await page.$eval(BEE + ".inc-paid", (n) => n.value)) === "");
    check("payout: the hint says an empty count uses the tickets", norm(await page.textContent("#inc-how")) === "Leave a count empty to use the tickets.");
    check("payout: every box has a name for a screen reader", (await page.getAttribute(BEE + '.inc-count[data-key="newc"]', "aria-label")) === "Counted for New client" && (await page.getAttribute(BEE + ".inc-save", "aria-label")) === "Save the payout: Zz Bee");
    check("payout: nothing typed: leaving is not stopped", (await unloadPrevented()) === false);
    // nothing changed: no question, nothing sent
    await page.click(BEE + ".inc-save");
    await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show"));
    check("payout: Save with nothing changed says so and sends nothing", (await toastText()) === "Nothing has changed." && callsOf("save_payout").length === 0 && !(await page.$(".kit-confirm")));
    // a count that is not a number
    await page.fill(BEE + '.inc-count[data-key="newc"]', "two");
    await page.click(BEE + ".inc-save");
    const typed = (box) => page.$eval(box + ".inc-typed", (n) => (n.hidden ? "" : n.textContent.replace(/\s+/g, " ").trim())).catch(() => "none");
    check("payout: a count that cannot be read: the amounts are said to be the saved ones, without a new sum", (await typed(BEE)) === "The amounts above are as last saved." && (await typed(ANN)) === "", (await typed(BEE)) + "|" + (await typed(ANN)));
    check("payout: a count that is not a whole number is refused in the page", (await errText(BEE)) === "A count is a whole number up to 9999." && callsOf("save_payout").length === 0 && !(await page.$(".kit-confirm"))
      && (await page.getAttribute(BEE + '.inc-count[data-key="newc"]', "aria-invalid")) === "true");
    // a count and Paid: the question lists both, Cancel sends nothing
    await page.fill(BEE + '.inc-count[data-key="newc"]', "2");
    await page.fill(BEE + ".inc-paid", "1 000 000");
    check("payout: typed and not saved: leaving is stopped", (await unloadPrevented()) === true);
    check("payout: beside a count typed, the amounts are said to be the saved ones, with what the typed one makes", (await typed(BEE)) === "The amounts above are as last saved. With the counts typed: programmes 1 100 000 so'm, whole estimate 1 100 000 so'm.", await typed(BEE));
    await page.click(BEE + ".inc-save");
    let q = await confirmInfo(page);
    check("payout: the question names the person and lists each change", q.title === "Save the payout for Zz Bee?" && q.ok === "Save"
      && q.rows.join(" / ") === "Counted: New client: 0 (from tickets) → 2 (typed in) / Paid: — → 1 000 000 so'm", JSON.stringify(q));
    check("payout: the question says what comes out: the estimate, capped, and what is paid over or under it", q.after.join(" / ") === "Incentive estimate: 1 100 000 so'm / Paid minus the estimate: −100 000 so'm", JSON.stringify(q.after));
    await confirmCancel(page);
    check("payout: Cancel sends nothing and keeps what was typed", callsOf("save_payout").length === 0 && (await vals(BEE)).join() === ",,,2" && (await page.$eval(BEE + ".inc-paid", (n) => n.value)) === "1 000 000");
    // typed for another person too: saving one keeps the other's typing
    await page.fill(ANN + '.inc-count[data-key="focus"]', "3");
    await page.click(BEE + ".inc-save");
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved." );
    const sent = callsOf("save_payout")[0] || {};
    check("payout: what is sent: the month, the person, only the typed counts, Paid", callsOf("save_payout").length === 1 && sent.month === "2031-10" && sent.seller === "Zz Bee"
      && JSON.stringify(sent.programme_counts) === '{"newc":2}' && sent.paid_uzs === 1000000, JSON.stringify(sent));
    check("payout: the estimate follows: the amount, the total before the cap, and Paid with its difference",
      (await cells(page, BEE + ".inc-prog tbody tr"))[3].join("|") === "New client|0||2|220 000|440 000" && norm(await page.textContent(BEE + ".inc-prog tfoot")) === "Total1 100 000 before the cap 1 780 000"
      && (await cells(page, '#inc-sellers tbody tr[data-seller="Zz Bee"]'))[0].slice(8).join("|") === "1 000 000|−100 000", JSON.stringify(await cells(page, '#inc-sellers tbody tr[data-seller="Zz Bee"]')));
    check("payout: the saved count stays in its box, the other person's typing is kept", (await vals(BEE)).join() === ",,,2" && (await vals(ANN)).join() === ",3,," && (await unloadPrevented()) === true);
    check("payout: the server holds the count and Paid", JSON.stringify(mock.inputs["2031-10"].sellers[1].programme_counts) === '{"newc":2}' && mock.inputs["2031-10"].sellers[1].paid_uzs === 1000000);
    // leaving with something typed asks first
    await page.click("#tab-inputs");
    q = await confirmInfo(page);
    check("payout: leaving the screen with a count typed asks first", q.title === "Leave without saving?");
    await confirmCancel(page);
    check("payout: Stay keeps the screen and the typing", !!(await page.$("#screen-incentive")) && (await vals(ANN)).join() === ",3,,");
    await page.fill(ANN + '.inc-count[data-key="focus"]', "");
    check("payout: typed back to what is saved: leaving is not stopped", (await unloadPrevented()) === false);
    check("payout: typed back to what is saved: nothing is said about the amounts", (await typed(ANN)) === "" && (await typed(BEE)) === "", await typed(ANN));
    // emptied: back to the tickets, Paid cleared
    await page.fill(BEE + '.inc-count[data-key="newc"]', "");
    await page.fill(BEE + ".inc-paid", "");
    await page.click(BEE + ".inc-save");
    q = await confirmInfo(page);
    check("payout: an emptied count goes back to the tickets, and the question says so", q.rows.join(" / ") === "Counted: New client: 2 (typed in) → 0 (from tickets) / Paid: 1 000 000 so'm → —", JSON.stringify(q.rows));
    check("payout: nothing paid: the estimate alone, without a difference", q.after.join(" / ") === "Incentive estimate: 1 100 000 so'm", JSON.stringify(q.after));
    await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-save').disabled && document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-prog tfoot').textContent.replace(/\s/g, " ").includes("before the cap 1 340 000"));
    check("payout: sent with no count and no Paid", JSON.stringify(callsOf("save_payout")[1].programme_counts) === "{}" && callsOf("save_payout")[1].paid_uzs === null && mock.inputs["2031-10"].sellers[1].paid_uzs === null);
    // the server's refusal is shown beside the person, and the typing stays
    await page.fill(BEE + ".inc-paid", "5");
    await page.click(BEE + ".inc-save"); await page.waitForSelector(".kit-confirm");
    mock.inputs["2031-10"].sellers.splice(1, 1);                 // after the month was read for the question
    await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-err').hidden);
    check("payout: a refusal from the server is shown under the person, the typing stays", (await errText(BEE)) === "That person is not in this month's target split. Add them on the Inputs screen first."
      && (await page.$eval(BEE + ".inc-paid", (n) => n.value)) === "5" && !(await page.$eval(BEE + ".inc-save", (b) => b.disabled)));
    // a person who sold but is not in the split: nothing to type, and the reason
    await page.evaluate(() => dropTyping());
    await reload();
    check("payout: a person outside the split has no boxes, and the screen says why", (await page.$$(BEE + ".inc-count, " + BEE + ".inc-paid, " + BEE + ".inc-save")).length === 0
      && norm(await page.textContent(BEE + ".inc-outside")) === "Not in this month's target split, so counts and Paid cannot be typed. Add them on Inputs first." && (await page.$$(ANN + ".inc-count")).length === 4);
    await ctx.close();

    // what the question says comes out is what the service then works out: over a programme's limit, under and over the person's
    // cap, with a commission beside it, back to the tickets
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive" }));
    await page.waitForSelector("#inc-sellers");
    const sum = (t) => (/\d/.test(t) ? Number(t.replace(/^.*→/, "").replace(/^[^:]*:/, "").replace("−", "-").replace(/[^\d-]/g, "")) : null), told = [];
    for (const [name, counts, paid] of [["Zz Ann", { focus: "9" }, "2 000 000"], ["Zz Ann", { focus: "0", newc: "0" }, "2 000 000"], ["Zz Bee", { focus: "0", newc: "1" }, "250 000"], ["Zz Bee", { focus: "0", two_piece: "0", recaptured: "0", newc: "4" }, "260 000"], ["Zz Bee", { focus: "", newc: "" }, "3 000 000"]]) {
      const box = '.inc-person[data-seller="' + name + '"] ', of = () => page.evaluate((n) => { const s = S.doc.incentive.sellers.find((x) => x.seller === n); return { total: s.total, paid: s.paid, prog: s.programmes_total }; }, name), was = await of();
      for (const [k, v] of Object.entries(counts)) await page.fill(box + '.inc-count[data-key="' + k + '"]', v);
      await page.fill(box + ".inc-paid", paid);
      const line = await typed(box); await page.click(box + ".inc-save"); q = await confirmInfo(page); await confirmOk(page);
      await page.waitForFunction((n) => S.pay && !(S.pay.rows[n] && S.pay.rows[n].busy) && document.querySelector("#toast").textContent === "Saved.", name);
      const now = await of(), nums = (line.match(/\d[\d ]*(?= so'm)/g) || []).map((x) => Number(x.replace(/ /g, "")));
      told.push(q.after.length === 2 && sum(q.after[0]) === now.total && sum(q.after[1]) === now.paid - now.total && /→/.test(q.after[0]) === (was.total !== now.total) && nums.join() === [now.prog, now.total].join() ? "" : JSON.stringify([name, counts, q.after, line, was, now]));
    }
    check("payout: the estimate and the difference in the question, and the line on the screen, are what is saved", told.length === 5 && told.every((x) => x === ""), told.filter(Boolean).join(" // "));
    await ctx.close();

    // not eligible this month: the counts stay on show, greyed, the amount is nil; Paid can still be typed
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive" }));
    mock.inputs["2031-10"].sellers[1].eligible = false;
    mock.inputs["2031-10"].sellers[1].programme_counts = { focus: 2 };
    await reload();
    check("not eligible: the screen says so for that person only", norm(await page.textContent(BEE + ".inc-not-eligible")) === "Not eligible for programmes this month" && !(await page.$(ANN + ".inc-not-eligible")));
    const off = await cells(page, BEE + ".inc-prog tbody tr");
    check("not eligible: the counts are shown as text, the typed one keeps its box so it can be emptied, every amount nil", (await page.$$(BEE + ".inc-count")).length === 1
      && (await page.$eval(BEE + '.inc-count[data-key="focus"]', (n) => n.value)) === "2"
      && off.map((r) => r[1] + "|" + r[2] + "|" + r[5]).join(" / ") === "1|1|0 / 1||0 / 1|1|0 / 0|0|0" && norm(await page.textContent(BEE + ".inc-prog tfoot")) === "Total0", JSON.stringify(off));
    check("not eligible: the table is greyed", await page.evaluate((sel) => { const t = document.querySelector(sel + ".inc-prog"), a = document.querySelector('.inc-person[data-seller="Zz Ann"] .inc-prog');
      return t.classList.contains("inc-off") && !a.classList.contains("inc-off") && getComputedStyle(t.querySelector("tbody td")).color !== getComputedStyle(a.querySelector("tbody td")).color; }, BEE));
    check("not eligible: Paid can still be typed for that person", !!(await page.$(BEE + ".inc-paid")) && !!(await page.$(BEE + ".inc-save")));
    await page.fill(BEE + ".inc-paid", "70000");
    await page.click(BEE + ".inc-save");
    q = await confirmInfo(page);
    check("not eligible: the estimate in the question has no programmes in it", q.after.join(" / ") === "Incentive estimate: 0 so'm / Paid minus the estimate: +70 000 so'm", JSON.stringify(q.after));
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    check("not eligible: saving Paid keeps the count typed earlier", q.rows.join() === "Paid: — → 70 000 so'm" && !("programme_counts" in callsOf("save_payout")[0]) && callsOf("save_payout")[0].paid_uzs === 70000 && JSON.stringify(mock.inputs["2031-10"].sellers.find((s) => s.seller === "Zz Bee").programme_counts) === '{"focus":2}', JSON.stringify(callsOf("save_payout")[0]));
    // every width, both languages: nothing scrolls sideways, every control is a 44 px target
    for (const w of [360, 390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 });
      for (const lang of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), lang);
        await page.waitForFunction((l) => (l === "ru") === /Сохранить выплату/.test(document.querySelector(".inc-save").textContent), lang);
        const tall = await page.evaluate(() => [...document.querySelectorAll(".inc-count, .inc-paid, .inc-save")].every((n) => { const r = n.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= window.innerWidth + 1; }));
        check("payout " + w + " " + lang + ": no sideways scroll, 44 px controls, all on screen", (await noHScroll(page)) && tall);
        if (w === 360) await shot(page, "p-payout-360-" + lang, true);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => setLang("ru"));
    await page.waitForFunction(() => /Сохранить выплату/.test(document.querySelector(".inc-save").textContent));
    check("payout RU: the notice, the hint, the labels", norm(await page.textContent(BEE + ".inc-not-eligible")) === "В этом месяце не участвует в программах" && norm(await page.textContent("#inc-how")) === "Оставьте количество пустым, чтобы считать по чекам."
      && /Выплачено, сум/.test(await page.textContent(ANN + ".inc-pay")) && (await page.$eval(BEE + '.inc-count[data-key="focus"]', (n) => n.value)) === "2", norm(await page.textContent(ANN + ".inc-pay")));
    await page.fill(ANN + '.inc-count[data-key="newc"]', "1");
    await page.click(ANN + ".inc-save");
    q = await confirmInfo(page);
    const ruLine = await typed(ANN);
    check("payout RU: the line and what comes out are in Russian", /^Суммы выше взяты из последнего сохранения\. С введённым количеством: программы \d[\d ]* сум, вся оценка \d[\d ]* сум\.$/.test(ruLine) && /^Оценка мотивации: .* сум$/.test(q.after[0]) && /^Выплачено минус оценка: [+−]?\d[\d ]* сум$/.test(q.after[1]) && q.after.length === 2, ruLine + JSON.stringify(q.after));
    check("payout RU: the question is in Russian", q.title === "Сохранить выплату для Zz Ann?" && q.ok === "Сохранить" && /^Засчитано: Новый клиент: \d+ \(по чекам\) → 1 \(введено вручную\)$/.test(q.rows.join(" / ")), JSON.stringify(q));
    await confirmCancel(page);
    await page.evaluate(() => { dropTyping(); setLang("en"); });
    await reload();
    // the count typed earlier can be emptied (else the person could never be taken out of the split)
    await page.fill(BEE + '.inc-count[data-key="focus"]', "");
    await page.click(BEE + ".inc-save");
    q = await confirmInfo(page);
    await confirmOk(page);
    await page.waitForFunction(() => !document.querySelector('.inc-person[data-seller="Zz Bee"] .inc-count'));
    { const last = callsOf("save_payout").slice(-1)[0];
      check("not eligible: the typed count can be emptied", q.rows.length === 1 && /2 \(typed in\)/.test(q.rows[0]) && JSON.stringify(last.programme_counts) === "{}", JSON.stringify([q.rows, last])); }
    check("payout: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // without the edit right: the same figures as text, nothing to type or save
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "viewer", hash: "#/incentive" }));
    mock.inputs["2031-10"].sellers[1].programme_counts = { newc: 1 };
    await reload();
    check("viewer: no count box, no Paid box, no Save, no hint", (await page.$$(".inc-count, .inc-paid, .inc-save, #inc-how, .inc-outside")).length === 0);
    check("viewer: a count typed over the tickets is marked", (await cells(page, BEE + ".inc-prog tbody tr"))[3].slice(1, 3).join("|") === "0|1 (typed in)", JSON.stringify(await cells(page, BEE + ".inc-prog tbody tr")));
    check("viewer: Paid is still readable in the table", /1 400 000/.test(norm(await page.textContent('#inc-sellers tbody tr[data-seller="Zz Ann"]'))) && (await noHScroll(page)));
    check("viewer: nothing was sent, no script errors", callsOf("save_payout").length === 0 && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  /* A plan save on Inputs never carries the counts or "Paid", and they are still there after it. */
  await run("plan save keeps payout", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/incentive" });
    const BEE = '.inc-person[data-seller="Zz Bee"] ', row = (k) => "#in-split tbody tr:nth-child(" + k + ") ";
    await page.fill(BEE + '.inc-count[data-key="newc"]', "2");
    await page.fill(BEE + ".inc-paid", "1 000 000");
    await page.click(BEE + ".inc-save");
    await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    const held = () => { const r = mock.inputs["2031-10"].sellers.find((x) => x.seller === "Zz Bee"); return JSON.stringify(r.programme_counts) + " " + r.paid_uzs + " " + r.share_pct + " " + r.plan_uzs; };
    const before = held();
    await page.click("#tab-inputs");
    await page.waitForSelector("#in-plan");
    await page.evaluate(() => setInMonth("2031-10"));
    await page.waitForFunction(() => S.inMonth === "2031-10" && document.querySelectorAll("#in-split tbody tr").length === 2);
    const shares = await page.$$eval("#in-split .in-p-share", (ns) => ns.map((n) => n.value));
    // the store target and both shares change
    await page.fill("#in-plan", "300 000 000");
    await page.fill(row(1) + ".in-p-share", "55");
    await page.fill(row(2) + ".in-p-share", "45");
    await page.click("#in-save");
    const q = await confirmInfo(page);
    await confirmOk(page);
    await page.waitForFunction(() => { const n = document.querySelector("#in-saved-note"); return n && /Saved\./.test(n.textContent); });
    const sent = callsOf("save_month")[0] || { inputs: {} };
    check("plan save: the question lists the target and the shares, nothing about counts or Paid", q.rows.length === 3 && /^Store target: /.test(q.rows[0]) && !/Paid|Counted/.test(q.rows.join(" ")), JSON.stringify(q.rows));
    check("plan save: a row is sent as person, share and the two ticks only", callsOf("save_month").length === 1 && (sent.inputs.sellers || []).length === 2
      && sent.inputs.sellers.every((x) => Object.keys(x).sort().join() === "commission,eligible,person_id,share_pct") && shares.join() !== "55,45", JSON.stringify(sent.inputs.sellers));
    check("plan save: the target changed, the count and Paid on file did not", before.startsWith('{"newc":2} 1000000 ') && held().startsWith('{"newc":2} 1000000 ') && held() !== before, before + " / " + held());
    await page.click("#tab-incentive");
    await page.waitForSelector(BEE + ".inc-paid");
    check("plan save: Incentive still shows the typed count and Paid", (await page.$eval(BEE + '.inc-count[data-key="newc"]', (n) => n.value)) === "2" && (await page.$eval(BEE + ".inc-paid", (n) => n.value)).replace(/\s/g, "") === "1000000"
      && /1 000 000/.test(norm(await page.textContent('#inc-sellers tbody tr[data-seller="Zz Bee"]'))));
    check("plan save: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
module.exports.fuller = fuller; module.exports.cut = cut;          // qa/inputs.js looks at its tables the same way
