// The checks of the Inputs screen: the targets, the split, the service before and after. Run through qa/test.js: node qa/test.js inputs
"use strict";
const { path, mock, check, norm, setup, loaded, noHScroll, cells, callsOf, chooseLang, confirmInfo, confirmOk, confirmCancel, shot, figuresOnly } = require("./lib");
const { fuller, cut } = require("./incentive");

module.exports = async (run, browser) => {
  // ---- the faults of the study (perf_look_gap.md F1; perf_behaviour.md P11, P12, P16, P23)
  await run("inputs: a plan of 0 is no plan", async () => {
    // typed into a month without a plan: nothing has changed; typed over a plan: the plan is taken away, and that is what is asked and sent
    const empty = await setup(browser, { width: 1280, height: 850 }, { hash: "#/inputs/2031-09", wait: (p) => p.waitForSelector("#in-plan") });
    await empty.page.fill("#in-plan", "0"); await empty.page.click("#in-save"); await empty.page.waitForTimeout(150);
    check("0 in a month without a plan: nothing has changed, nothing is asked or sent", (await empty.page.textContent("#in-saved-note")).trim() === "Nothing has changed." && !(await empty.page.$(".kit-confirm")) && callsOf("save_month").length === 0 && !(await empty.page.evaluate(() => inputsDirty())),
      [await empty.page.textContent("#in-saved-note"), callsOf("save_month").length].join(" | "));
    await empty.page.fill("#in-plan", "0"); await empty.page.fill("#in-visits", "7"); await empty.page.click("#in-save"); await empty.page.waitForFunction(() => /Saved|Inputs saved/.test(document.querySelector("#in-saved-note").textContent) || document.querySelector(".kit-confirm")).catch(() => {});
    const first = callsOf("save_month").pop();
    check("0 beside another figure: that figure is saved, the plan goes as none", !!first && first.inputs.plan_uzs === null && first.inputs.visits === 7 && (await empty.page.inputValue("#in-plan")) === "" && empty.errors.length === 0, JSON.stringify(first && first.inputs));
    await empty.ctx.close();
    mock.reset(); Object.assign(mock.inputs["2031-10"], { sellers: [], plan_large_uzs: null, plan_large_tickets: null });
    const over = await setup(browser, { width: 1280, height: 850 }, { hash: "#/inputs/2031-10", keepMock: true, wait: (p) => p.waitForSelector("#in-plan") });
    await over.page.fill("#in-plan", "0"); await over.page.click("#in-save");
    const asked = await confirmInfo(over.page);
    check("0 over a plan: the question says that the plan goes", asked.rows.map(norm).join(" / ") === "Store target: 200 000 000 so'm → —", JSON.stringify(asked.rows));
    await confirmOk(over.page); await over.page.waitForFunction(() => S.form && !S.form.busy && document.querySelector("#in-plan") && document.querySelector("#in-plan").value === "").catch(() => {});
    check("0 over a plan: none is sent, and the box is empty afterwards", callsOf("save_month").pop().inputs.plan_uzs === null && (await over.page.inputValue("#in-plan")) === "" && over.errors.length === 0, JSON.stringify([callsOf("save_month").pop().inputs.plan_uzs, await over.page.inputValue("#in-plan")]));
    await over.ctx.close();
    // a 0 that is on file already: an empty box, and the month still waits for its plan
    for (const pass of ["demo", "viewer"]) {
      mock.reset(); Object.assign(mock.inputs["2031-10"], { plan_uzs: 0, sellers: [], plan_large_uzs: null, plan_large_tickets: null });
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 850 }, { hash: "#/inputs", keepMock: true, pass, wait: (p) => p.waitForSelector("#screen-inputs :is(#in-plan, #inputs-values .frame)") });
      check("0 on file (" + pass + "): the running month opens, its plan is still to be typed", await page.evaluate(() => S.inMonth) === "2031-10", await page.evaluate(() => S.inMonth));
      const shown = pass === "demo" ? await page.inputValue("#in-plan") : norm(await page.textContent("#inputs-values .in-grid > :first-child"));
      check("0 on file (" + pass + "): shown as no plan", shown === (pass === "demo" ? "" : "Store target, so'm—") && errors.length === 0, shown + errors.join());
      await ctx.close();
    }
  });
  await run("inputs faults: the word null", async () => {
    for (const opts of [{ pass: "viewer" }, {}]) for (const lang of ["en", "ru"]) {
      const { ctx, page } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs/2031-10", ...opts });
      await page.waitForSelector("#in-split"); await page.evaluate((l) => setLang(l), lang);
      const txt = await page.textContent("#app");
      check("null: not on Inputs, " + (opts.pass || "editor") + " " + lang, !/null|undefined|NaN/.test(txt), (txt.match(/.{20}(null|undefined|NaN).{20}/) || [])[0]);
      await ctx.close();
    }
  });
  await run("inputs faults: no figure is cut", async () => {
    for (const [scale, pass] of [[1, "boss"], [10, "boss"], [10, "viewer"]]) {
      const back = fuller({ scale }), { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs/2031-10", keepMock: true, pass, wait: (p) => p.waitForSelector("#in-split") });
      for (const lang of ["en", "ru"]) {
        await page.evaluate((l) => setLang(l), lang);
        const bad = [];
        for (const w of [360, 375, 390, 412, 600, 640, 721, 768, 820, 860, 900, 940, 1000, 1024, 1180, 1280, 1440, 1850]) {
          await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(30);
          const c = [...await cut(page, "#screen-inputs table"), ...await page.$$eval("#screen-inputs :is(input.figure, #in-note)", (ns) => ns.filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).map((n) => n.id + n.className + " " + n.value))];
          if (c.length || !(await noHScroll(page))) bad.push(w + ": " + c.slice(0, 4).join(", "));
        }
        check("inputs " + lang + " (" + pass + "), sums times " + scale + ": every figure can be read from 360 to 1850 px, nothing slides sideways", bad.length === 0, bad.join(" | "));
      }
      check("inputs cut: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close(); back();
    }
  });
  await run("inputs faults: copy last month", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs/2031-11" });
    await page.waitForSelector("#in-copy");
    const [A, B, C] = mock.PEOPLE.map((p) => p.person_id), row = (k) => "#in-split tbody tr:nth-child(" + k + ") ";
    const rows = () => page.$$eval("#in-split tbody tr", (rs) => rs.map((r) => [r.querySelector(".in-p-person").value, r.querySelector(".in-p-share").value, r.querySelector(".in-p-comm").checked, r.querySelector(".in-p-elig").checked].join()));
    const bar = async () => { await page.waitForSelector(".kit-undo .kit-undo-btn"); await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent.trim() !== ""); return norm(await page.textContent(".kit-undo-text")); };
    await page.click("#in-copy");
    check("copy: nothing was typed: no undo bar", (await rows()).length === 2 && !(await page.$(".kit-undo")));
    await page.fill("#in-plan", "100 000 000");
    await page.selectOption(row(2) + ".in-p-person", C); await page.fill(row(1) + ".in-p-share", "61,5"); await page.fill(row(2) + ".in-p-share", "38.5"); await page.click(row(2) + ".in-p-elig");
    const typed = await rows();
    await page.click("#in-copy");
    check("copy: over what was typed: last month is in, no question, and the bar says so", (await rows()).map((r) => r.split(",").slice(0, 2).join()).join("|") === A + ",75|" + B + ",25" && !(await page.$(".kit-confirm"))
      && (await bar()) === "The split was replaced by last month's.", await bar());
    await page.click(".kit-undo .kit-undo-btn"); await page.waitForFunction((c) => document.querySelectorAll("#in-split .in-p-person")[1].value === c, C);
    check("copy: Undo brings back the people, the shares and the ticks as typed", JSON.stringify(await rows()) === JSON.stringify(typed) && (await page.inputValue("#in-plan")) === "100 000 000", JSON.stringify([typed, await rows()]));
    await page.evaluate(() => { kitUndoClear(); setLang("ru"); });
    await page.click("#in-copy");
    check("copy RU: the bar is in Russian", (await bar()) === "Распределение заменено прошлым месяцем.", await bar());
    // another month: the chance to undo is over and nothing of the old form comes back
    await page.evaluate(() => { dropTyping(); setInMonth("2031-10"); }); await page.waitForFunction(() => S.inMonth === "2031-10" && !!document.querySelector("#in-split"));
    const there = await rows();
    if (await page.$(".kit-undo .kit-undo-btn")) { await page.click(".kit-undo .kit-undo-btn"); await page.waitForTimeout(80); }
    check("copy: Undo never writes into another month", JSON.stringify(await rows()) === JSON.stringify(there) && await page.evaluate(() => !inputsDirty()), JSON.stringify(await rows()));
    check("copy: nothing was sent, no script errors", callsOf("save_month").length === 0 && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("inputs faults: Undo of the copy after a save that did not go", async () => {
    // the same people and shares last month, one tick another: the month is read again before the question, and the copy can still be undone
    for (const [way, go] of [["Cancel", async (page) => { await confirmCancel(page); }], ["a failed save", async (page, net) => { net.save_month = ["abort"]; await confirmOk(page); await page.waitForFunction(() => !document.querySelector("#in-err").hidden); }]]) {
      const { ctx, page, net, errors } = await setup(browser, { width: 1280, height: 850 }, { hash: "#/inputs/2031-10", wait: (p) => p.waitForSelector("#in-split") });
      mock.inputs["2031-09"] = JSON.parse(JSON.stringify(mock.inputs["2031-10"])); mock.inputs["2031-09"].sellers.forEach((s) => { s.commission = true; });
      await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); }); await page.waitForSelector("#in-copy");
      const ticks = () => page.$$eval("#in-split input[type=checkbox]", (n) => n.map((x) => x.checked).join()), was = await ticks();
      await page.click("#in-copy"); const copied = await ticks(); await page.click("#in-save"); await page.waitForSelector(".kit-confirm"); await go(page, net);
      await page.waitForSelector(".kit-undo .kit-undo-btn"); await page.click(".kit-undo .kit-undo-btn"); await page.waitForTimeout(120);
      check("copy, then " + way + ": Undo brings back what stood there", copied !== was && (await ticks()) === was && !(await page.evaluate(() => inputsDirty())) && errors.length === 0, [was, copied, await ticks()].join(" | "));
      await ctx.close();
    }
  });
  await run("inputs faults: the month is read again", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs/2031-10" });
    await page.waitForSelector("#in-visits");
    await page.click("#tab-month"); await page.waitForSelector("#kpi");
    mock.inputs["2031-10"].visits = 99; mock.inputs["2031-10"].updated_by = "Zz Other";               // somebody else has saved meanwhile
    await page.click("#tab-inputs"); await page.waitForSelector("#in-visits");
    check("read again: another person's save is in the form when Inputs is opened again", (await page.inputValue("#in-visits")) === "99" && /Zz Other/.test(await page.textContent("#inputs-saved")), await page.inputValue("#in-visits"));
    await page.fill("#in-note", "Zz mine"); await page.click("#in-save");
    await page.waitForFunction(() => /Saved/.test(document.querySelector("#in-saved-note").textContent));
    check("read again: saving something else does not write the older visits back", mock.inputs["2031-10"].visits === 99 && mock.inputs["2031-10"].note === "Zz mine");
    // typed and not saved: an answer that comes late, or a redraw, takes nothing
    await page.fill("#in-visits", "98"); await page.evaluate(() => renderAll());
    check("read again: only when it is opened, never under the typing", (await page.inputValue("#in-visits")) === "98");
    check("read again: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("inputs faults: the rate, and what is marked", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs/2031-10" });
    await page.waitForSelector("#in-fx");
    const err = async () => norm(await page.textContent("#in-err")), marked = (s) => page.getAttribute(s, "aria-invalid"), focus = () => page.evaluate(() => document.activeElement && document.activeElement.id);
    for (const v of ["12,1", "12.1", "1", "999,99", "1000000"]) {
      await page.fill("#in-fx", v); await page.click("#in-save");
      check("rate: " + v + " so'm for a dollar cannot be true: marked, said, nothing sent", (await marked("#in-fx")) === "true" && callsOf("save_month").length === 0 && (await err()) === "The rate is how many so'm one dollar costs: from 1 000 to 100 000." && (await focus()) === "in-fx", v + " " + (await err()));
    }
    await page.evaluate(() => setLang("ru"));
    check("rate RU: the sentence in Russian", (await err()) === "Курс: сколько сум стоит один доллар, от 1 000 до 100 000.", await err());
    await page.evaluate(() => setLang("en"));
    await page.fill("#in-visits", "five"); await page.fill("#in-fx", "x"); await page.click("#in-save");
    check("marked: with several figures at fault the first one has the cursor", (await marked("#in-visits")) === "true" && (await marked("#in-fx")) === "true" && (await focus()) === "in-visits" && (await err()) === "Check the figures marked.", await focus());
    await page.fill("#in-visits", "16");
    check("marked: typing in a box takes its mark away", (await marked("#in-visits")) === null);
    await page.fill("#in-fx", "12 650,5"); await page.click("#in-save");
    await page.waitForFunction(() => /Saved/.test(document.querySelector("#in-saved-note").textContent));
    check("rate: a true one goes through", callsOf("save_month").length === 1 && callsOf("save_month")[0].inputs.fx === 12650.5);
    check("rate: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("inputs faults: money while it is typed", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs/2031-10" });
    await page.waitForSelector("#in-plan");
    const at = () => page.$eval("#in-plan", (n) => n.value.slice(0, n.selectionStart) + "|" + n.value.slice(n.selectionEnd)), put = (k) => page.$eval("#in-plan", (n, k) => { n.focus(); n.setSelectionRange(k, k); }, k);
    const key = async (...ks) => { for (const k of ks) await page.keyboard.press(k); return at(); };
    check("money: what is on file stands with its spaces, at the right", (await page.inputValue("#in-plan")) === "200 000 000" && (await page.$eval("#in-plan", (n) => getComputedStyle(n).textAlign)) === "right");
    await page.fill("#in-plan", ""); await page.focus("#in-plan");
    const seen = [];
    for (const c of "1234567") seen.push(await key(c));
    check("money: the spaces come while it is typed, the cursor stays at the end", seen.join(" ; ") === "1| ; 12| ; 123| ; 1 234| ; 12 345| ; 123 456| ; 1 234 567|", seen.join(" ; "));
    await put(3); let a = await key("9");                            // 1 2|34 567
    check("money: in the middle the cursor stays behind the digit typed", a === "12 9|34 567", a);
    a = await key("Backspace"); check("money: Backspace takes that digit away again", a === "1 2|34 567", a);
    await put(2); a = await key("Backspace"); check("money: Backspace behind a space takes the digit before it", a === "|234 567", a);
    await put(3); a = await key("Delete"); check("money: Delete before a space takes the digit after it", a === "23 4|67", a);
    await page.fill("#in-plan", "");
    await page.keyboard.type("1000,50"); check("money: a comma is left as typed until the box is left", (await at()) === "1000,50|" || (await at()) === "1 000,50|", await at());
    await page.keyboard.press("Tab"); check("money: then the box shows the figure that will be saved", (await page.inputValue("#in-plan")) === "1 000", await page.inputValue("#in-plan"));
    await page.fill("#in-plan", "560.000.000"); await page.keyboard.press("Tab");
    check("money: a pasted figure with dots is read as the same figure", (await page.inputValue("#in-plan")) === "560 000 000", await page.inputValue("#in-plan"));
    await page.fill("#in-plan", "abc"); await page.keyboard.press("Tab");
    check("money: letters stay to be seen and corrected", (await page.inputValue("#in-plan")) === "abc");
    await page.fill("#in-plan", "200000000");
    check("money: typed back to what is on file: nothing unsaved", await page.evaluate(() => !inputsDirty()));
    await page.focus("#in-plan-large-uzs"); await page.keyboard.type("45600000");
    check("money: the other money boxes do the same", (await page.inputValue("#in-plan-large-uzs")).endsWith("45 600 000") || (await page.inputValue("#in-plan-large-uzs")) === "45 600 000", await page.inputValue("#in-plan-large-uzs"));
    // Chrome emptied every block above the preview on the first key (frames straight inside a fieldset)
    const gone = () => page.$$eval("#inputs-form .frame", (ns) => ns.filter((n) => n.offsetHeight < 60 || [...n.querySelectorAll("table")].some((t) => !t.offsetHeight)).map((n) => n.textContent.slice(0, 30)));
    check("money: every block still stands while figures are typed", (await page.$$("#inputs-form .frame")).length >= 5 && (await gone()).length === 0, (await gone()).join(" | "));
    const T = "#in-split tbody tr:nth-child(1) .in-p-target";
    await page.fill(T, ""); await page.focus(T); await page.keyboard.type("160000000");
    check("money: a personal target too, and the share follows", (await page.inputValue(T)) === "160 000 000" && (await page.inputValue("#in-split tbody tr:nth-child(1) .in-p-share")) === "80", await page.inputValue(T));
    check("money: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Remove a row of the split before Save: no question, and the kit's undo bar puts the row back where it was.
  await run("inputs: undo a removed row", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { hash: "#/inputs" });
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    const rowsNow = () => page.$$eval("#in-split tbody tr", (rs) => rs.map((r) => [r.querySelector(".in-p-person").value, r.querySelector(".in-p-share").value].join("=")));
    const before = await rowsNow();
    await page.click("#in-split tbody tr:nth-child(1) .in-p-remove");
    await page.waitForSelector(".kit-undo .kit-undo-btn");
    await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent.trim() !== "");
    check("undo: the row is gone at once, no question, and the bar names the person", (await rowsNow()).length === before.length - 1 && !(await page.$(".kit-confirm"))
      && norm(await page.textContent(".kit-undo-text")) === "Zz Ann removed from the split.", norm(await page.textContent(".kit-undo-text")));
    check("undo: nothing was sent", callsOf("save_month").length === 0);
    await page.click(".kit-undo .kit-undo-btn");
    await page.waitForFunction((n) => document.querySelectorAll("#in-split tbody tr").length === n, before.length);
    check("undo: the row is back in its place with its share", JSON.stringify(await rowsNow()) === JSON.stringify(before), JSON.stringify(await rowsNow()));
    check("undo: the form is as loaded again: nothing unsaved", await page.evaluate(() => !inputsDirty()));
    // the person is chosen again in another row before Undo: the bar refuses, in Russian too
    await page.evaluate(() => { kitUndoClear(); setLang("ru"); });
    const first = before[0].split("=")[0];
    await page.click("#in-split tbody tr:nth-child(1) .in-p-remove");
    await page.waitForSelector(".kit-undo .kit-undo-btn");
    await page.waitForFunction(() => document.querySelector(".kit-undo-text").textContent.trim() !== "");
    check("undo RU: the bar is in Russian", norm(await page.textContent(".kit-undo-text")) === "Zz Ann: убрано из распределения." && norm(await page.textContent(".kit-undo-btn")) === "Отменить", norm(await page.textContent(".kit-undo")));
    await page.click("#in-add");
    await page.selectOption("#in-split tbody tr:last-child .in-p-person", first);
    await page.click(".kit-undo .kit-undo-btn");
    await page.waitForSelector(".kit-undo.kit-undo-said");
    check("undo: refused once the person is in another row, and no second row of theirs appears", /Распределение с тех пор изменилось/.test(await page.textContent(".kit-undo"))
      && (await rowsNow()).filter((r) => r.startsWith(first + "=")).length === 1, norm(await page.textContent(".kit-undo")));
    check("undo: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // The page is live before the service (go-live, between the merge and the perf-api deploy): the old service's ping has no
  // `tabs`. Inputs sends it nothing, because it would pass on an empty split; once the new service answers, Save works.
  await run("inputs: old service", async () => {
    mock.reset(); mock.oldService = true;
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs", keepMock: true, pass: "boss" });
    await page.waitForSelector("#in-save");
    check("old service: every screen's tab, no My performance and no Managers", await page.evaluate(() => S.oldService === true && !!document.querySelector("#tab-month") && !document.querySelector("#tab-my") && !document.querySelector("#tab-managers")));
    await page.fill("#in-visits", "33");
    const saves = callsOf("save_month").length, pings = callsOf("ping").length;
    await page.click("#in-save");
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden);
    const e1 = norm(await page.textContent("#in-err"));
    check("old service: Save sends nothing and says so; the page asked again who answers", e1 === "The tool is being updated. Nothing was saved. Try again in a few minutes." && callsOf("save_month").length === saves && callsOf("ping").length === pings + 1, e1);
    check("old service: what was typed stays in the form", (await page.inputValue("#in-visits")) === "33");
    await page.evaluate(() => setLang("ru"));
    await page.click("#in-save");
    await page.waitForFunction(() => /Инструмент обновляется/.test(document.querySelector("#in-err").textContent));
    check("old service RU: the sentence in Russian, still nothing sent", callsOf("save_month").length === saves);
    await page.evaluate(() => setLang("en"));
    mock.oldService = false;                       // the service is deployed while the page is open
    await page.click("#in-save");
    await page.waitForFunction(() => S.oldService === false && /Saved/.test((document.querySelector("#in-saved-note") || {}).textContent));
    check("new service answers: the same Save goes through, and the new tabs appear", callsOf("save_month").length === saves + 1 && mock.inputs[await page.evaluate(() => S.inMonth)].visits === 33 && !!(await page.$("#tab-my")));
    check("old service: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Save says it saved: a short line by the button, which survives the re-render after the save, goes on the next edit or
  // after 4 seconds, and is never shown for a failed save, a viewer, or a session that ended mid-save.
  await run("inputs saved", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { hash: "#/inputs", touch: true });
    await page.waitForSelector("#in-plan");
    await page.waitForSelector("#in-plan");
    const dflt = await page.evaluate(() => ({ inM: S.inMonth, m: S.month }));
    check("inputs saved: the default month on Inputs is not the month open on the other screens (the case that was missed)", dflt.inM !== dflt.m, dflt);
    const note = async () => page.evaluate(() => { const n = document.querySelector("#in-saved-note"); return n ? { text: n.textContent.trim(), role: n.getAttribute("role"), inForm: !!n.closest("form"), nextToSave: !!n.parentElement.querySelector("#in-save") } : null; });
    const n0 = await note();
    check("inputs saved: before any save the status place is there and empty", !!n0 && n0.text === "" && n0.role === "status" && n0.nextToSave, n0);
    await page.click("#in-save");     // nothing changed: said there too, and nothing is sent
    const nc = await note();
    check("inputs saved: with nothing changed it says so by the Save button, and sends nothing", nc.text === "Nothing has changed." && nc.role === "status" && nc.nextToSave && callsOf("save_month").length === 0 && !(await page.$(".kit-confirm")), nc);
    await page.fill("#in-visits", "3"); await page.click("#in-save");
    await page.waitForFunction(() => document.querySelector("#in-saved-note") && document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved.");
    const n1 = await note();
    check("inputs saved: a save says Saved., by the Save button", n1.text === "✓ Saved." && n1.role === "status" && n1.nextToSave && n1.inForm, n1);
    check("inputs saved: it is still there after the form was rebuilt from the answer", (await note()).text === "✓ Saved." && (await page.inputValue("#in-plan")) !== "abc");
    check("inputs saved: one confirmation only: one Saved. element and no toast", (await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0 && /Saved\./.test(e.textContent)).length + ([...document.querySelectorAll('[role="status"]')].filter((e) => /Saved\./.test(e.textContent)).length))) === 2 && !(await page.evaluate(() => document.querySelector("#toast").classList.contains("show"))));
    check("inputs saved: the note is readable: normal weight, the main ink colour", await page.evaluate(() => { const c = getComputedStyle(document.querySelector("#in-saved-note")); return c.fontWeight === "400" && c.color === "rgb(0, 26, 74)"; }));
    if (process.env.SHOT5) { await page.evaluate(() => document.querySelector("#in-save").scrollIntoView({ block: "center" })); await page.screenshot({ path: process.env.SHOT5 + "/slice3-task5-perf-saved.png" }); }
    // a language switch redraws: the line follows the language
    await page.evaluate(() => setLang("ru"));
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("inputs saved: a redraw keeps it, in the page's language", (await note()).text === "✓ Сохранено.", await note());
    await page.evaluate(() => setLang("en"));
    await page.waitForFunction(() => /Inputs for/.test(document.querySelector("#screen-inputs .title").textContent));
    // a changed figure saved in the default month says it too
    await page.fill("#in-plan", "230 000 000"); await page.click("#in-save"); await confirmOk(page);   // a changed store target is confirmed
    await page.waitForFunction(() => document.querySelector("#in-saved-note") && document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved." && S.doc.inputs !== undefined);
    await page.waitForTimeout(300);
    check("inputs saved: a changed figure in the default month says Saved., also after the month was read again", (await note()).text === "✓ Saved." && (await page.inputValue("#in-plan")) === "230 000 000", await note());
    // the same month as the other screens
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    await page.fill("#in-visits", "17"); await page.click("#in-save");
    await page.waitForFunction(() => document.querySelector("#in-saved-note") && document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved.");
    check("inputs saved: the month open on the other screens says it too", (await note()).text === "✓ Saved.");
    // the next edit takes it away
    await page.fill("#in-plan", "210 000 000");
    check("inputs saved: the next edit clears it", (await note()).text === "", await note());
    // after 4 seconds
    await page.click("#in-save"); await confirmOk(page);
    await page.waitForFunction(() => document.querySelector("#in-saved-note").textContent.trim() === "✓ Saved.");
    await page.waitForTimeout(3300);
    check("inputs saved: still there before 4 seconds", (await note()).text === "✓ Saved.");
    await page.waitForTimeout(1200);
    check("inputs saved: gone after 4 seconds", (await note()).text === "", await note());
    // a refusal never says Saved.
    await page.fill("#in-plan-large", "9");
    await page.click("#in-save");
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("inputs saved: a refused save shows its error and never Saved.", (await note()).text === "" && /cannot be more/.test(await page.textContent("#in-err")), await note());
    // a bad figure (nothing sent) never says Saved. either
    await page.fill("#in-plan", "abc"); await page.click("#in-save");
    check("inputs saved: a figure that cannot be read never says Saved.", (await note()).text === "");
    check("inputs saved: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    if (process.env.SHOT5) {   // the same, at a desktop width, in the default month
      const d = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" });
      await d.page.waitForSelector("#in-plan"); await d.page.fill("#in-visits", "3"); await d.page.click("#in-save");
      await d.page.waitForFunction(() => /Saved\./.test(document.querySelector("#in-saved-note").textContent));
      await d.page.evaluate(() => document.querySelector("#in-save").scrollIntoView({ block: "center" }));
      await d.page.screenshot({ path: process.env.SHOT5 + "/slice3-task5-perf-saved-desktop.png" }); await d.ctx.close();
    }
    // a failure on the server: the error, no Saved.
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-plan");
    mock.failNext = "save_month";
    await page.fill("#in-visits", "21"); await page.click("#in-save");       // a changed one: the month is read again after a failure, and what is on file as typed is saved
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("inputs saved: a server failure shows the error and never Saved.", (await note()).text === "" && /Something went wrong/.test(await page.textContent("#in-err")));
    await ctx.close();

    // the session ends while the save is on its way
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-plan");
    mock.delay.save_month = 400;
    await page.fill("#in-visits", "3"); await page.click("#in-save"); await page.waitForFunction(() => /Saving/.test(document.querySelector("#in-save").textContent));
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    check("inputs saved: a session that ended mid-save shows no Saved.", !(await page.evaluate(() => /Saved\.|Сохранено\./.test((document.querySelector("#screen-inputs") || { textContent: "" }).textContent))) && (await page.$$("#in-saved-note")).length === 0);
    await ctx.close();

    // a person without the edit right has no Save and no status line
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer", hash: "#/inputs" }));
    await page.waitForSelector("#inputs-saved");
    check("inputs saved: a viewer has no Save and no Saved. line", !(await page.$("#in-save")) && !(await page.$("#in-saved-note")) && !/Saved\.|Сохранено\./.test(await page.textContent("#screen-inputs")));
    await ctx.close();
  });

  await run("inputs", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" });
    const val = (sel) => page.$eval(sel, (n) => n.value);
    await page.waitForSelector("#in-plan");
    check("inputs: opens on the month after the last month with sales, with its own picker", (await page.textContent("#screen-inputs .title")).trim() === "Inputs for November 2031"
      && (await page.$eval("#in-month-select", (n2) => n2.value)) === "2031-11" && await page.$eval("#in-month-next", (b) => b.disabled) && !(await page.$("#month-select")) && !(await page.$("[data-cur]"))
      && (await val("#in-plan")) === "" && callsOf("month").map((c) => c.month).sort().join() === "2031-10,2031-11");
    check("inputs: the month ahead already lists the scheme's programmes, and has no split yet", (await page.$$("#in-programmes tbody tr")).length === 4 && !(await page.$("#in-split"))
      && norm(await page.textContent("#in-sum")) === "Nobody has a target this month yet.");
    await page.click("#in-month-prev");
    await page.waitForFunction(() => S.inMonth === "2031-10" && S.inDoc && S.inDoc.doc && document.querySelector("#in-plan") && document.querySelector("#in-plan").value !== "");
    const loads = () => callsOf("month").length, loads0 = loads();
    const col = (cls, prop) => page.$$eval("#in-split " + cls, (ns, p) => ns.map((n) => String(n[p])), prop || "value");
    const [A, B, C] = mock.PEOPLE.map((p) => p.person_id);
    check("inputs: the form opens with what is on file", (await val("#in-plan")) === "200 000 000" && (await val("#in-plan-tickets")) === "5" && (await val("#in-visits")) === "16" && (await val("#in-fx")) === ""
      && (await val("#in-note")) === "first plan" && /Last saved by Demo Director/.test(await page.textContent("#inputs-saved")));
    check("inputs: the store target is one figure, labelled so", norm(await page.textContent('label[for="in-plan"] .lbl')) === "Store target, so'm");
    check("inputs: a row per person with share, personal target and the two ticks", (await page.$$("#in-split tbody tr")).length === 2
      && (await col(".in-p-person")).join() === A + "," + B && (await col(".in-p-share")).join() === "75,25" && (await col(".in-p-target")).join("|") === "150 000 000|50 000 000"
      && (await col(".in-p-comm", "checked")).join() === "true,false" && (await col(".in-p-elig", "checked")).join() === "true,true", JSON.stringify([await col(".in-p-share"), await col(".in-p-target")]));
    check("inputs: programme counts and Paid are no longer on this screen", (await page.$$("#screen-inputs .in-s-count, #screen-inputs .in-s-paid, #screen-inputs .inc-count")).length === 0 && !/Paid/.test(await page.textContent("#inputs-form")));
    check("inputs: a person's list offers only people not used in another row", (await page.$$eval("#in-split tbody tr:nth-child(1) .in-p-person option", (os) => os.map((o) => o.textContent))).join("|") === "Choose…|Zz Ann|Zz Cee");
    // a bad figure is marked and nothing is sent
    await page.fill("#in-plan", "abc");
    await page.click("#in-save");
    check("inputs: letters in a figure are marked and nothing is sent", (await page.getAttribute("#in-plan", "aria-invalid")) === "true" && callsOf("save_month").length === 0 && (await page.textContent("#in-err")).trim() === "Check the figures marked.");
    // the store target changes: every personal target follows its share at once
    await page.fill("#in-plan", "250 000 000");
    check("inputs: a new store target recomputes the personal targets from the shares", (await col(".in-p-target")).join("|") === "187 500 000|62 500 000", (await col(".in-p-target")).join("|"));
    await page.fill("#in-fx", "12 500,5");
    await page.click("#in-add");
    check("inputs: Add a person gives an empty row with the keyboard in its list", (await page.$$("#in-split tbody tr")).length === 3 && await page.evaluate(() => document.activeElement.classList.contains("in-p-person"))
      && (await col(".in-p-share")).join() === "75,25,", (await col(".in-p-share")).join());
    await page.selectOption("#in-split tbody tr:nth-child(3) .in-p-person", C);
    await page.fill("#in-split tbody tr:nth-child(3) .in-p-share", "10");
    check("inputs: over 100% the line says by how much and Save is off, with the reason beside it", norm(await page.textContent("#in-sum")) === "Shares add up to 110%. That is 10% more than the store target."
      && (await page.$eval("#in-save", (b2) => b2.disabled)) && norm(await page.textContent("#in-save-why")) === "Save is off until the shares add up to exactly 100%.", norm(await page.textContent("#in-sum")));
    await page.fill("#in-split tbody tr:nth-child(1) .in-p-share", "65");
    check("inputs: at exactly 100% the line says so and Save is on", norm(await page.textContent("#in-sum")) === "Shares add up to 100%." && !(await page.$eval("#in-save", (b2) => b2.disabled))
      && (await page.$eval("#in-save-why", (n) => n.hidden)) && (await col(".in-p-target")).join("|") === "162 500 000|62 500 000|25 000 000", (await col(".in-p-target")).join("|"));
    await page.click("#in-save");
    const cf = await confirmInfo(page);
    check("inputs: Save asks first, listing what changes", cf.title === "Save the targets for October 2031?" && cf.ok === "Save"
      && cf.rows.join(" | ") === "Store target: 200 000 000 so'm → 250 000 000 so'm | Target split: Zz Ann: 75%, 150 000 000 so'm → 65%, 162 500 000 so'm | Target split: Zz Cee: 10%, 25 000 000 so'm" && callsOf("save_month").length === 0, JSON.stringify(cf));
    await confirmCancel(page);
    check("inputs: Cancel on the confirm sends nothing and keeps what was typed", callsOf("save_month").length === 0 && (await val("#in-plan")) === "250 000 000" && (await col(".in-p-share")).join() === "65,25,10");
    await page.click("#in-save"); await confirmOk(page);
    await page.waitForFunction(() => S.doc.inputs.plan_uzs === 250000000 && !S.busy && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    const c = callsOf("save_month").pop();
    check("inputs: the whole month is sent, the split as person, share and the two ticks", c.month === "2031-10" && c.inputs.plan_uzs === 250000000 && c.inputs.plan_tickets === 5 && c.inputs.fx === 12500.5 && c.inputs.note === "first plan"
      && JSON.stringify(c.inputs.sellers) === JSON.stringify([{ person_id: A, share_pct: 65, commission: true, eligible: true }, { person_id: B, share_pct: 25, commission: false, eligible: true }, { person_id: C, share_pct: 10, commission: true, eligible: true }]), JSON.stringify(c.inputs));
    check("inputs: saved, and the form is rebuilt from the answer", (await val("#in-plan")) === "250 000 000" && (await val("#in-fx")) === "12500.5"
      && (await col(".in-p-target")).join("|") === "162 500 000|62 500 000|25 000 000" && loads() === loads0 + 2, String(loads() - loads0));      // read before each of the two questions, not after the save
    check("inputs: the plan save kept what was paid", mock.inputs["2031-10"].sellers[0].paid_uzs === 1400000);
    // the other screens follow without another request
    await page.click("#tab-month");
    await page.waitForSelector("#hl-plan");
    check("inputs: the month screen shows the new plan", norm(await page.textContent("#hl-plan")).includes("plan 250 000 000 so'm") && loads() === loads0 + 2);
    // a refusal from the server stays on the form with what was typed (no target changed: no confirm)
    await page.click("#tab-inputs");
    await page.waitForSelector("#in-plan-large");
    await page.fill("#in-plan-large", "9");
    await page.click("#in-save");
    await page.waitForFunction(() => !document.querySelector("#in-err").hidden && !document.querySelector("#in-save").disabled);
    check("inputs: a refusal is shown and the typed value is kept", (await page.textContent("#in-err")).trim() === "Planned large tickets cannot be more than planned tickets." && (await val("#in-plan-large")) === "9");
    // typed values survive a language switch; removing a person
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("inputs RU: what was typed is still there, labels in Russian", (await val("#in-plan-large")) === "9" && /План магазина, сум/.test(await page.textContent("#screen-inputs")) && /Фокус на часы/.test(await page.textContent("#in-programmes"))
      && /Распределение плана/.test(await page.textContent("#screen-inputs")) && norm(await page.textContent("#in-sum")) === "Доли в сумме дают 100%.");
    await page.fill("#in-plan-large", "1");
    await page.click("#in-split tbody tr:nth-child(3) .in-p-remove");
    check("inputs: Remove takes the row at once, with no question; under 100% Save is off", (await page.$$("#in-split tbody tr")).length === 2 && !(await page.$(".kit-confirm"))
      && norm(await page.textContent("#in-sum")) === "Доли в сумме дают 90%. 10% плана магазина никому не назначено." && (await page.$eval("#in-save", (b2) => b2.disabled)), norm(await page.textContent("#in-sum")));
    await page.fill("#in-split tbody tr:nth-child(1) .in-p-share", "75");
    await page.click("#in-save");
    const cfRu = await confirmInfo(page);
    check("inputs RU: the confirm is in Russian and names the person who leaves", cfRu.title === "Сохранить планы за октябрь 2031?" && cfRu.ok === "Сохранить"
      && cfRu.rows.join(" | ") === "Распределение: Zz Ann: 65%, 162 500 000 сум → 75%, 187 500 000 сум | Распределение: Zz Cee: 10%, 25 000 000 сум → убран из распределения", JSON.stringify(cfRu));
    await confirmOk(page);
    await page.waitForFunction(() => S.doc.inputs.sellers.length === 2 && !S.busy);
    check("inputs: a removed person is not sent", callsOf("save_month").pop().inputs.sellers.map((x) => x.person_id).join() === A + "," + B);
    check("inputs 1024: no sideways scroll", await noHScroll(page));
    await shot(page, "p03-inputs-ru", true);
    check("inputs: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---- the target split (wave 4.1): shares of the store target by person, the programmes under it
  await run("target split", async () => {
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" });
    const [A, B, C] = mock.PEOPLE.map((p) => p.person_id);
    const col = (cls, prop) => page.$$eval("#in-split " + cls, (ns, p) => ns.map((n) => String(n[p])), prop || "value");
    const sum = async () => norm(await page.textContent("#in-sum"));
    const saveOff = () => page.$eval("#in-save", (b) => b.disabled);
    const row = (k) => "#in-split tbody tr:nth-child(" + k + ") ";
    await page.waitForSelector("#in-plan");
    // a month with nothing typed: equal shares while no share was typed by hand
    check("split: a month with no split says so, and Save is on", (await sum()) === "Nobody has a target this month yet." && !(await saveOff()) && !!(await page.$("#in-add")) && !!(await page.$("#in-copy")));
    await page.fill("#in-plan", "100 000 001");
    await page.click("#in-add");
    check("split: the first person starts with the whole store target", (await col(".in-p-share")).join() === "100" && (await col(".in-p-target")).join() === "100 000 001");
    await page.selectOption(row(1) + ".in-p-person", A);
    await page.click("#in-add");
    check("split: a second person: shares are spread equally", (await col(".in-p-share")).join() === "50,50" && (await col(".in-p-target")).join("|") === "50 000 001|50 000 000", (await col(".in-p-target")).join("|"));
    await page.selectOption(row(2) + ".in-p-person", B);
    await page.click("#in-add");
    check("split: a third: two decimals, the last row takes the remainder, shares and targets still add up", (await col(".in-p-share")).join() === "33.33,33.33,33.34"
      && (await col(".in-p-target")).join("|") === "33 330 000|33 330 000|33 340 001" && (await sum()) === "Shares add up to 100%.", (await col(".in-p-target")).join("|"));
    check("split: a row for every person, the last still empty: Add a person is off, and the screen does not claim everyone is in", (await page.$eval("#in-add", (b) => b.disabled)) === true && !(await page.$("#in-full")));
    await page.selectOption(row(3) + ".in-p-person", C);
    check("split: everyone is in: Add a person is off, with the reason", (await page.$eval("#in-add", (b) => b.disabled)) && norm(await page.textContent("#in-full")) === "Everyone on the list is already in the split.");
    await page.click(row(3) + ".in-p-remove");
    // typing either box fills the other
    await page.fill("#in-plan", "1 000 000 000");
    await page.fill(row(1) + ".in-p-share", "62,5");
    check("split: a typed share fills the personal target from the store target", (await col(".in-p-target")).join("|") === "625 000 000|333 300 000" && (await col(".in-p-share")).join("|") === "62,5|33.33", (await col(".in-p-target")).join("|"));
    check("split: under 100% the line says how much is not given to anyone, and Save is off", (await sum()) === "Shares add up to 95.83%. 4.17% of the store target is not given to anyone." && (await saveOff())
      && norm(await page.textContent("#in-save-why")) === "Save is off until the shares add up to exactly 100%.", await sum());
    await page.fill(row(2) + ".in-p-target", "250 000 000");
    check("split: a typed personal target fills the share", (await col(".in-p-share")).join("|") === "62,5|25" && (await page.$eval(row(2) + ".in-p-target", (n) => n.value)) === "250 000 000"
      && (await sum()) === "Shares add up to 87.5%. 12.5% of the store target is not given to anyone.", JSON.stringify([await col(".in-p-share"), await sum()]));
    await page.fill(row(2) + ".in-p-target", "333 333 333");
    check("split: the share from a typed target is kept to two decimals", (await col(".in-p-share"))[1] === "33.33" && (await page.$eval(row(2) + ".in-p-target", (n) => n.value)) === "333 333 333");
    await page.press(row(2) + ".in-p-target", "Tab");
    check("split: leaving the box shows the target that share gives", (await page.$eval(row(2) + ".in-p-target", (n) => n.value)) === "333 300 000");
    // once a share was typed, a new row starts empty
    await page.click("#in-add");
    check("split: after a share was typed by hand, a new row starts empty and the others stay", (await col(".in-p-share")).join("|") === "62,5|33.33|" && (await col(".in-p-target"))[2] === "");
    // refused until exactly 100%: in the page, and by the server
    await page.evaluate(() => { saveInputs(); });
    check("split: a save under 100% is refused in the page, nothing is sent", norm(await page.textContent("#in-err")) === "Shares must add up to 100%." && callsOf("save_month").length === 0 && !(await page.$(".kit-confirm")), norm(await page.textContent("#in-err")));
    const srv = await page.evaluate(async (a) => { try { await api("save_month", { month: "2031-11", inputs: { plan_uzs: 100, sellers: [{ person_id: a, share_pct: 80 }] } }); return "saved"; } catch (e) { return e.status + " " + e.message; } }, A);
    check("split: the server refuses a split under 100% too", srv === "409 Shares must add up to 100%." && !mock.inputs["2031-11"], srv);
    await page.fill(row(2) + ".in-p-share", "37.5");
    await page.evaluate(() => { saveInputs(); });
    const cfe = await confirmInfo(page);
    check("split: at 100% an added row left untouched is not part of the split: Save asks, listing the two people", (await sum()) === "Shares add up to 100%."
      && cfe.rows.join(" | ") === "Store target: — → 1 000 000 000 so'm | Target split: Zz Ann: 62.5%, 625 000 000 so'm | Target split: Zz Bee: 37.5%, 375 000 000 so'm" && (await page.$$("#in-split tbody tr")).length === 2, JSON.stringify(cfe.rows));
    await confirmCancel(page);
    check("split: nothing was sent", callsOf("save_month").length === 1 && !mock.inputs["2031-11"]);
    await ctx.close();

    // a share without a person, and a split without a store target
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-plan");
    await page.click("#in-add");
    await page.evaluate(() => { saveInputs(); });
    check("split: a row with a share and no person: the person is asked for", norm(await page.textContent("#in-err")) === "Choose a person in every row." && (await page.getAttribute(row(1) + ".in-p-person", "aria-invalid")) === "true" && callsOf("save_month").length === 0);
    await page.selectOption(row(1) + ".in-p-person", A);
    await page.evaluate(() => { saveInputs(); });
    check("split: a split without a store target is refused", norm(await page.textContent("#in-err")) === "Set the store target before splitting it between people." && callsOf("save_month").length === 0);
    // the unsaved-typing guard covers the split's fields
    const unloadPrevented = () => page.evaluate(() => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    await page.evaluate(() => setInMonth("2031-10")); await confirmOk(page); await page.waitForSelector("#in-split tbody tr");
    check("split: a month just opened is not dirty", (await unloadPrevented()) === false);
    await page.click(row(2) + ".in-p-elig");
    check("split: a tick changed is unsaved typing", (await unloadPrevented()) === true);
    await page.click(row(2) + ".in-p-elig");
    check("split: ticked back: not dirty", (await unloadPrevented()) === false);
    await page.fill(row(1) + ".in-p-share", "70");
    check("split: a share changed is unsaved typing", (await unloadPrevented()) === true);
    await page.fill(row(1) + ".in-p-share", "75");
    // the preview: sales needed and commission at 80 / 100 / 120% of the personal target, and the scheme's cost at plan
    const pv = () => cells(page, '.in-preview[data-person="Zz Ann"] tbody tr');
    check("preview: sales needed and commission at 80, 100 and 120% for a person with commission", JSON.stringify(await pv()) === JSON.stringify([["80%", "120 000 000", "0.00%", "0"], ["100%", "150 000 000", "0.40%", "600 000"], ["120%", "180 000 000", "0.70%", "1 260 000"]]), JSON.stringify(await pv()));
    check("preview: no table for a person without commission", (await page.$$(".in-preview")).length === 1);
    const cost = async () => norm(await page.textContent("#in-cost"));
    check("preview: the scheme's cost at plan: commission, the programmes ceiling, and the total as a share of the store target",
      (await cost()) === "Commission at plan600 000Programmes, at most2 200 0002 eligible × 1 100 000Total, at most2 800 0001.40% of the store target", await cost());
    await page.click(row(2) + ".in-p-elig");
    check("preview: a person not eligible leaves the programmes ceiling at once", /Programmes, at most1 100 0001 eligible/.test(await cost()) && /Total, at most1 700 0000\.85%/.test(await cost()), await cost());
    await page.click(row(2) + ".in-p-comm");
    check("preview: commission ticked for the second person adds their table", (await page.$$(".in-preview")).length === 2 && /Commission at plan800 000/.test(await cost()), await cost());
    await page.click("#in-save");
    const cf = await confirmInfo(page);
    check("split: the confirm names each tick that changes, with the person", cf.rows.join(" | ") === "Commission applies: Zz Bee: no → yes | Eligible for programmes: Zz Bee: yes → no", JSON.stringify(cf.rows));
    await confirmOk(page);
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && S.inDoc.doc.inputs.sellers[1] && S.inDoc.doc.inputs.sellers[1].eligible === false && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    check("split: the ticks are sent and come back", JSON.stringify(callsOf("save_month").pop().inputs.sellers[1]) === JSON.stringify({ person_id: B, share_pct: 25, commission: true, eligible: false })
      && (await col(".in-p-elig", "checked")).join() === "true,false");
    check("split: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // "Copy last month": people, shares and both ticks; a person no longer on the list is left out with a note; nothing saved
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-copy");
    mock.inputs["2031-10"].sellers[1].eligible = false;
    await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); });          // the month is read again, with last month as it now is
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && document.querySelector("#in-copy"));
    await page.fill("#in-plan", "400 000 000");
    await page.click("#in-copy");
    check("copy: people, shares and both ticks come from last month", (await col(".in-p-person")).join() === A + "," + B && (await col(".in-p-share")).join() === "75,25" && (await col(".in-p-target")).join("|") === "300 000 000|100 000 000"
      && (await col(".in-p-comm", "checked")).join() === "true,false" && (await col(".in-p-elig", "checked")).join() === "true,false" && !(await page.$("#in-skipped")), JSON.stringify([await col(".in-p-share"), await col(".in-p-elig", "checked")]));
    check("copy: nothing is saved until Save, and no question is asked", callsOf("save_month").length === 0 && !(await page.$(".kit-confirm")) && !mock.inputs["2031-11"]);
    await page.click("#in-save");
    const cfc = await confirmInfo(page);
    check("copy: Save then lists the new people", cfc.rows.join(" | ") === "Store target: — → 400 000 000 so'm | Target split: Zz Ann: 75%, 300 000 000 so'm | Target split: Zz Bee: 25%, 100 000 000 so'm | Commission applies: Zz Bee: no | Eligible for programmes: Zz Bee: no", JSON.stringify(cfc.rows));
    await confirmOk(page);
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && S.inDoc.doc.inputs.sellers.length === 2 && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    check("copy: saved as typed", mock.inputs["2031-11"].sellers.map((x) => x.seller + ":" + x.plan_uzs + ":" + x.eligible).join() === "Zz Ann:300000000:true,Zz Bee:100000000:false");
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-copy");
    mock.dropPerson(B);
    await page.evaluate(() => { S.inDoc = null; S.form = null; renderAll(); });
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && document.querySelector("#in-copy"));
    await page.click("#in-copy");
    check("copy: a person no longer on the list is left out, with one line saying so", (await col(".in-p-person")).join() === A && norm(await page.textContent("#in-skipped")) === "Left out, not on the list of salespeople: Zz Bee."
      && (await sum()) === "Shares add up to 75%. 25% of the store target is not given to anyone." && (await saveOff()), norm(await page.textContent("#screen-inputs")).slice(0, 300));
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    check("copy RU: the note, the line and the reason by Save are in Russian", norm(await page.textContent("#in-skipped")) === "Не перенесены, нет в списке продавцов: Zz Bee."
      && (await sum()) === "Доли в сумме дают 75%. 25% плана магазина никому не назначено." && norm(await page.textContent("#in-save-why")) === "Сохранить нельзя, пока доли не дадут ровно 100%."
      && (await page.$eval("#in-add", (b) => b.textContent)) === "Добавить сотрудника" && (await page.$eval("#in-copy", (b) => b.textContent)) === "Скопировать прошлый месяц", norm(await page.textContent("#in-save-why")));
    await ctx.close();

    // the programmes of the scheme in force, read-only, under the split
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs" }));
    await page.waitForSelector("#in-programmes");
    check("programmes: the line on caps stands above the list", norm(await page.textContent("#in-caps")) === "Every cap is per person. If two people each sell two watches, both are paid for two."
      && await page.evaluate(() => !!(document.querySelector("#in-caps").compareDocumentPosition(document.querySelector("#in-programmes")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    const progs = await cells(page, "#in-programmes tbody tr");
    check("programmes: one row each with what it pays, its cap and its condition in plain words", JSON.stringify(progs) === JSON.stringify([
      ["Two-piece ticket", "270 000", "2", "Two or more items on one receipt"], ["Watch focus", "640 000", "3", "Any watch, except Zz Skip"],
      ["Client recaptured", "430 000", "2", "A client with no purchase for more than 250 days who buys again"], ["New client", "220 000", "2", "First purchase of a new client"]]), JSON.stringify(progs));
    check("programmes: the other kinds of condition read plainly too", (await page.evaluate(() => [progCondition({ rule: { kind: "brand", brands: ["Zz One", "Zz Two"] } }), progCondition({ rule: { kind: "category", category: "jewellery" } }),
      progCondition({ rule: { kind: "category", category: "zzbags", exclude_brands: ["Zz One"] } }), progCondition({})].join(" | "))) === "Each piece of Zz One, Zz Two | Any piece of jewellery | Any piece in the category zzbags, except Zz One | —");
    check("programmes: the most one person can earn stands at the foot", norm(await page.textContent("#in-person-cap")) === "Most one person can earn on programmes in a month: 1 100 000 so'm.");
    check("programmes: the commission bands and the store guardrail are beside it", JSON.stringify(await cells(page, "#in-bands tbody tr")) === JSON.stringify([["below 85%", "0.00%"], ["from 85%", "0.40%"], ["from 105%", "0.70%"], ["from 125%", "1.20%"]])
      && JSON.stringify(await cells(page, "#in-guard tbody tr")) === JSON.stringify([["from 0%", "×0.83"], ["from 82%", "×0.91"], ["from 92%", "×0.96"], ["from 102%", "×1.00"]]), JSON.stringify([await cells(page, "#in-bands tbody tr"), await cells(page, "#in-guard tbody tr")]));
    check("programmes: nothing in the block can be typed or pressed", (await page.$$("#in-programmes input, #in-programmes button, #in-bands input, #in-guard input, .in-two button")).length === 0);
    check("programmes: the scheme is named", /^Scheme: Zz scheme, in force from October 2031\.$/.test(norm(await page.textContent("#in-scheme"))), norm(await page.textContent("#in-scheme")));
    await chooseLang(page, "ru");
    await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
    const ruTxt = norm(await page.textContent("#inputs-form"));
    check("programmes RU: the block is in Russian", norm(await page.textContent("#in-caps")) === "Каждый лимит считается на одного человека. Если двое продали по двое часов, каждому платят за двое."
      && /Программы мотивации/.test(ruTxt) && /Любые часы, кроме Zz Skip/.test(ruTxt) && /Два и более изделия в одном чеке/.test(ruTxt) && /Первая покупка нового клиента/.test(ruTxt)
      && /Клиент без покупок более 250 дней, который покупает снова/.test(ruTxt) && /Максимум по программам на одного человека в месяц: 1 100 000 сум\./.test(ruTxt) && /Ставки комиссии/.test(ruTxt) && /Коэффициент магазина/.test(ruTxt)
      && /от 85%/.test(ruTxt) && /0,40%/.test(ruTxt), ruTxt.slice(-600));
    await chooseLang(page, "en");
    // a month before any scheme: one line
    mock.seedLegacy("2031-09");
    await page.evaluate(() => setInMonth("2031-09")); await page.waitForSelector("#in-noscheme");
    check("programmes: a month with no scheme in force says so in one line", norm(await page.textContent("#in-noscheme")) === "No incentive scheme is on file for this month." && !(await page.$("#in-programmes")) && !(await page.$("#in-caps")));
    // that month was saved with typed targets: shown as they are, with the share they amount to
    check("old month: typed targets are shown as text with the share worked out, and a line saying so", JSON.stringify(await cells(page, "#in-split tbody tr")) === JSON.stringify([["Zz Ann", "60%", "60 000 000", "Yes", "Yes"], ["Zz Old Hand", "40%", "40 000 000", "No", "Yes"]])
      && norm(await page.textContent("#in-legacy")) === "This month was saved with typed targets. The shares shown are worked out from them." && (await page.$$("#in-split input, #in-split select")).length === 0
      && !!(await page.$("#in-convert")) && !(await saveOff()), JSON.stringify(await cells(page, "#in-split tbody tr")));
    await page.fill("#in-visits", "9");
    await page.click("#in-save");
    await page.waitForFunction(() => S.inDoc && S.inDoc.doc && S.inDoc.doc.inputs.visits === 9 && document.querySelector("#in-save") && !document.querySelector("#in-save").disabled);
    const cOld = callsOf("save_month").pop();
    check("old month: correcting the visits sends no split, asks nothing, and the typed targets stay", !("sellers" in cOld.inputs) && cOld.inputs.visits === 9
      && mock.inputs["2031-09"].sellers.map((x) => x.seller + ":" + x.plan_uzs + ":" + x.share_pct).join() === "Zz Ann:60000000:null,Zz Old Hand:40000000:null", JSON.stringify(cOld.inputs));
    await page.click("#in-convert");
    check("old month: Change the split makes rows of the people still on the list and names the others", (await col(".in-p-person")).join() === A && (await col(".in-p-share")).join() === "60"
      && norm(await page.textContent("#in-skipped")) === "Left out, not on the list of salespeople: Zz Old Hand." && (await saveOff()) && callsOf("save_month").length === 1);
    check("programmes: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // without the edit right: the same information as text
    ({ ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer", hash: "#/inputs" }));
    await page.waitForSelector("#inputs-saved");
    await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
    check("read-only: the split as text, with its sum line", JSON.stringify(await cells(page, "#in-split tbody tr")) === JSON.stringify([["Zz Ann", "75%", "150 000 000", "Yes", "Yes"], ["Zz Bee", "25%", "50 000 000", "No", "Yes"]])
      && (await sum()) === "Shares add up to 100%.", JSON.stringify(await cells(page, "#in-split tbody tr")));
    check("read-only: the preview, the programmes, the bands and the guardrail are there too", (await page.$$('.in-preview[data-person="Zz Ann"] tbody tr')).length === 3 && (await page.$$("#in-programmes tbody tr")).length === 4
      && !!(await page.$("#in-caps")) && !!(await page.$("#in-person-cap")) && (await page.$$("#in-bands tbody tr")).length === 4 && (await page.$$("#in-guard tbody tr")).length === 4);
    check("read-only: nothing to type, press or choose", await figuresOnly(page));
    check("read-only: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // every width: nothing scrolls sideways, in both languages, with a row being edited; controls are 44 px targets
    for (const w of [360, 390, 768, 1024, 1280]) {
      ({ ctx, page, errors } = await setup(browser, { width: w, height: 800 }, { hash: "#/inputs" }));
      await page.waitForSelector("#in-plan");
      await page.evaluate(() => setInMonth("2031-10")); await page.waitForSelector("#in-split tbody tr");
      await page.click("#in-add");
      const fits = () => noHScroll(page);
      const en = await fits();
      const tall = await page.evaluate(() => [...document.querySelectorAll("#in-split select, #in-split input[type=text], #in-split .in-tickbox, #in-split .btn, #in-add, #in-copy, #in-save")].every((n) => n.getBoundingClientRect().height >= 44));
      const seen = await page.evaluate(() => [...document.querySelectorAll("#in-split .in-p-target, #in-split .in-p-share, #in-split .in-p-person")].every((n) => { const r = n.getBoundingClientRect(); return r.width >= 60 && r.left >= 0 && r.right <= window.innerWidth; }));
      await page.evaluate(() => setLang("ru"));
      await page.waitForFunction(() => /Вводные за/.test(document.querySelector("#screen-inputs .title").textContent));
      check("split " + w + ": nothing scrolls sideways in English or Russian", en && (await fits()));
      check("split " + w + ": every control of the split is a 44 px target and is on screen", tall && seen);
      await shot(page, "w4-inputs-ru-" + w, true);
      await page.evaluate(() => setLang("en"));
      await shot(page, "w4-inputs-en-" + w, true);
      await ctx.close();
    }
  });

  // the big ticket bonus: the stand-in's scheme has none until mock.setBig()
  await run("inputs: the big ticket bonus", async () => {
    const PLAN = "The big ticket bonus is not in this estimate: it depends on the receipts.", text = (page, sel) => page.$eval(sel, (n) => n.textContent.replace(/\s+/g, " ").trim()).catch(() => "none");
    for (const pass of ["demo", "viewer"]) {
      mock.reset(); mock.setBig();
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs/2031-10", keepMock: true, pass, wait: (p) => p.waitForSelector("#in-programmes") });
      check("big ticket bonus (" + pass + "): a frame with the rule, read-only", (await text(page, "#in-big")) === "Big ticket bonus2% of the whole receipt for every receipt above $7 000 (84 000 000 so'm). On top of commission and outside the programme cap." && (await page.$$("#in-big :is(input, button, select, a)")).length === 0 && await page.$eval("#in-big", (n) => n.classList.contains("frame")), await text(page, "#in-big"));
      check("big ticket bonus (" + pass + "): the cost at plan says that it is not in it", (await text(page, "#in-cost-big")) === PLAN && await page.evaluate(() => document.querySelector("#in-cost").getBoundingClientRect().bottom <= document.querySelector("#in-cost-big").getBoundingClientRect().top && document.querySelector("#in-preview").contains(document.querySelector("#in-cost-big"))), await text(page, "#in-cost-big"));
      if (pass === "demo") {                       // the preview is drawn again while a share is typed
        await page.fill("#in-split .in-p-share", "70");
        check("big ticket bonus: the line stays while the split is typed", (await text(page, "#in-cost-big")) === PLAN);
        await page.fill("#in-split .in-p-share", "75");
      }
      await page.evaluate(() => setLang("ru"));
      check("big ticket bonus RU (" + pass + ")", (await text(page, "#in-big")) === "Бонус за чек2% от всей суммы чека за каждый чек свыше $7 000 (84 000 000 сум). Сверх комиссии и вне лимита программ." && (await text(page, "#in-cost-big")) === "Бонус за чек в эту оценку не входит: он зависит от чеков.", (await text(page, "#in-big")) + " / " + (await text(page, "#in-cost-big")));
      const bad = [];
      for (const lang of ["ru", "en"]) for (const w of [360, 390, 768, 1024, 1280, 1850]) { await page.evaluate((l) => setLang(l), lang); await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(30);
        if (!(await noHScroll(page)) || await page.evaluate(() => { const f = document.querySelector("#in-big").getBoundingClientRect(); return [...document.querySelectorAll("#in-big *")].some((n) => { const r = n.getBoundingClientRect(); return r.left < f.left || r.right > f.right; }); })) bad.push(lang + " " + w); }
      check("big ticket bonus (" + pass + "): inside its frame from 360 to 1850 px, no script errors", bad.length === 0 && errors.length === 0, bad.concat(errors).join(", "));
      await ctx.close();
    }
    const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash: "#/inputs/2031-10", wait: (p) => p.waitForSelector("#in-programmes") });
    check("no big ticket bonus in the scheme: no frame, no line, no word of it", !(await page.$("#in-big")) && !(await page.$("#in-cost-big")) && !/Big ticket/i.test(await page.textContent("#app")));
    await ctx.close();
  });
};
