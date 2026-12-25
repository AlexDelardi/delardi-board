// Switching off and handing over open tasks. (Run by qa/test.js.)
const { path, mock, CF, yes, no, cfInfo, rowsAre, check, setup, login, loaded, noHScroll, names, callsOf, toastText, person, openCard } = require("./lib");

module.exports = async (run, browser) => {
  // Open tasks on switch-off: the counts are asked first; with tasks the question also asks who takes them.
  // What becomes of the browsers remembered under their name (A23): said before the yes, when the service says it.
  await run("switch off, the browsers", async () => {
    for (const lang of ["en", "ru"]) for (const old of [false, true]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { lang }), ru = lang === "ru"; mock.old = old;
      Object.assign(mock.devices[2], { created_by: "Zz Lena Lead", people: ["Zz Lena Lead", "Zz Rita Rep"] });
      await openCard(page, "Zz Lena Lead"); await page.click("#panel-switch"); const i = await cfInfo(page), L = lang + (old ? " old service: " : ": ");
      const both = i.text.includes(ru ? "1 браузер останется в списке: им пользуется и коллега." : "1 browser stays remembered, a colleague uses it too.") && i.text.includes(ru ? "1 браузер будет забыт: следующий вход на нём считается новым." : "1 browser is forgotten; the next sign-in on it counts as new.");
      check(L + (old ? "nothing is said of the browsers, for the service does not tell" : "how many browsers stay remembered and how many go"), old ? !/browser|браузер|undefined|NaN/.test(i.text) : both, i.text);
      await no(page); await openCard(page, "Zz Nina New"); await page.click("#panel-switch");
      check(L + "with none of theirs no line", !/browser|браузер/.test((await cfInfo(page)).text)); await no(page);
      check(L + "no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("hand-over", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    const id = (n) => person(n).person_id;
    const pick = () => page.evaluate(() => {
      const d = document.querySelector(".kit-confirm"), sel = d.querySelector("select.kit-choice-sel"), note = d.querySelector(".kit-confirm-note");
      return { label: sel ? sel.closest("label").querySelector(".kit-choice-lbl").textContent : null, value: sel ? sel.value : null, opts: sel ? [...sel.options].map((o) => o.textContent) : null,
        okOff: d.querySelector("[data-kit-ok]").disabled, focusSel: document.activeElement === sel, note: note && !note.hidden ? note.textContent : "" };
    });
    const choose = async (v) => { await page.selectOption(CF + " .kit-choice-sel", v); await page.waitForTimeout(80); };
    const gone = () => page.waitForSelector("#person-panel", { state: "detached" });
    const OFF = "They are signed out at once and cannot sign in.";
    // a card in the folded "Switched off" list: unfolded first when a redraw has folded it again
    const openOff = openCard;

    // tasks: the pick list, required
    await openCard(page, "Zz Rita Rep");
    await page.click("#panel-switch");
    let i = await cfInfo(page), k = await pick();
    check("hand-over: a person with open tasks gets the same question with a pick list", i.title === "Switch Zz Rita Rep off?" && i.text.includes(OFF) && i.ok === "Switch off" && i.danger && k.label === "Who takes their open tasks?", { i, k });
    check("hand-over: the list offers the active people with a Tasks right, in the page's order, then Leave unassigned; not the person, not people without the right, not switched-off ones",
      JSON.stringify(k.opts) === JSON.stringify(["Choose…", "Zz Tessa Boss", "Zz Lena Lead", "Zz Nina New", "Leave unassigned"]), k.opts);
    check("hand-over: nothing is chosen, the button is disabled, focus is on the list", k.value === "" && k.okOff && k.focusSel, k);
    check("hand-over: the changes before a choice: access, the open tasks in her name, the helper tasks", rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (5)", "", "Zz Rita Rep"], ["Helper on 2 tasks", "", "removed"]]), i.rows);
    await page.waitForTimeout(350);
    await page.evaluate(() => document.querySelector(".kit-confirm [data-kit-ok]").click());
    check("hand-over: without a choice nothing is sent", !!(await page.$(CF)) && callsOf("switch_off").length === 0 && person("Zz Rita Rep").active);
    // a taker who cannot see some of them
    await choose(id("Zz Lena Lead"));
    i = await cfInfo(page); k = await pick();
    check("hand-over: a choice enables the button and names the taker in the changes", !k.okOff && rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (5)", "Zz Rita Rep", "Zz Lena Lead"], ["Helper on 2 tasks", "", "removed"]]), i.rows);
    check("hand-over: the counts are asked again with the taker, and what she cannot see is said quietly", k.note === "Zz Lena Lead cannot see 2 of them; those are left unassigned."
      && callsOf("tasks_of").slice(-1)[0].take_id === id("Zz Lena Lead") && callsOf("tasks_of").slice(-1)[0].person_id === id("Zz Rita Rep"), { k, c: callsOf("tasks_of") });
    await choose(id("Zz Tessa Boss"));
    k = await pick();
    check("hand-over: a taker who sees them all gets no such line", k.note === "" && callsOf("tasks_of").slice(-1)[0].take_id === id("Zz Tessa Boss"), k);
    const n1 = callsOf("tasks_of").length;
    await choose("none");
    i = await cfInfo(page); k = await pick();
    check("hand-over: Leave unassigned asks nothing more and shows 'unassigned'", k.note === "" && !k.okOff && callsOf("tasks_of").length === n1 && rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (5)", "Zz Rita Rep", "unassigned"], ["Helper on 2 tasks", "", "removed"]]), i.rows);
    await no(page);
    check("hand-over: Cancel after a choice changes nothing", callsOf("switch_off").length === 0 && person("Zz Rita Rep").active && mock.tasks.filter((t) => t.owner === "Zz Rita Rep").length === 7 && !!(await page.$("#person-panel")));
    // the taker path: what is sent, what is said
    await page.click("#panel-switch"); await cfInfo(page);
    await choose(id("Zz Lena Lead"));
    await yes(page); await gone();
    let c = callsOf("switch_off");
    check("hand-over: the switch-off is sent once, with the person and the taker", c.length === 1 && c[0].person_id === id("Zz Rita Rep") && c[0].take_id === id("Zz Lena Lead") && !person("Zz Rita Rep").active, c);
    check("hand-over: the toast counts what moved and what was left", (await toastText(page)) === "Zz Rita Rep is switched off. 3 tasks moved to Zz Lena Lead, 2 left unassigned.", await toastText(page));
    check("hand-over: she is in the switched-off list", !(await names(page, "#people-on")).includes("Zz Rita Rep") && (await names(page, "#people-off")).includes("Zz Rita Rep") && (await page.textContent("#people-off .group-head")) === "Switched off2");
    // one task: singular, and the taker list no longer offers the person just switched off
    await openCard(page, "Zz Lena Lead");
    await page.click("#panel-switch");
    i = await cfInfo(page); k = await pick();
    check("hand-over: one helper task is singular; a switched-off person is not offered", JSON.stringify(k.opts) === JSON.stringify(["Choose…", "Zz Tessa Boss", "Zz Nina New", "Leave unassigned"])
      && rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (4)", "", "Zz Lena Lead"]]), { i: i.rows, k });
    await no(page);
    await page.click("#panel-close"); await gone();
    // the unassigned path
    mock.reset(); await login(page); await loaded(page);
    await openCard(page, "Zz Rita Rep");
    await page.click("#panel-switch"); await cfInfo(page);
    await choose("none");
    await yes(page); await gone();
    c = callsOf("switch_off");
    check("hand-over: Leave unassigned sends no taker", c.length === 1 && c[0].person_id === id("Zz Rita Rep") && !("take_id" in c[0]) && mock.tasks.filter((t) => t.owner === "Zz Rita Rep" && t.status === "open" && !t.archived).length === 0, c);
    check("hand-over: the toast says how many are left unassigned", (await toastText(page)) === "Zz Rita Rep is switched off. 5 tasks left unassigned.", await toastText(page));
    // one task moved: singular
    await openCard(page, "Zz Lena Lead");
    await page.click("#panel-switch");
    i = await cfInfo(page);
    check("hand-over: the list says what is hers now: one open task, one helper task", rowsAre(i, [["Access", "switched on", "switched off"], ["Open tasks (1)", "", "Zz Lena Lead"], ["Helper on 1 task", "", "removed"]]), i.rows);
    await choose(id("Zz Nina New"));
    await yes(page); await gone();
    check("hand-over: one task moved is singular", (await toastText(page)) === "Zz Lena Lead is switched off. 1 task moved to Zz Nina New.", await toastText(page));
    // helper only: no pick list
    await openCard(page, "Zz Peter Peek");
    await page.click("#panel-switch");
    i = await cfInfo(page);
    check("hand-over: a person who only helps gets no pick list, and the list says the helper is removed", !(await page.$(CF + " select")) && i.focus && rowsAre(i, [["Access", "switched on", "switched off"], ["Helper on 1 task", "", "removed"]]), i);
    await yes(page); await gone();
    c = callsOf("switch_off");
    check("hand-over: ... sent with no taker; the plain toast", c.length === 3 && !("take_id" in c[2]) && (await toastText(page)) === "Zz Peter Peek is switched off." && mock.tasks.every((t) => t.helper !== "Zz Peter Peek"), c);
    check("hand-over: every switch-off went through switch_off, none through save_person", !callsOf("save_person").some((x) => x.person && "active" in x.person));

    // the error paths: the counts cannot be read; the switch-off is refused
    mock.reset(); await login(page); await loaded(page);
    await openCard(page, "Zz Rita Rep");
    mock.failNext = "tasks_of";
    await page.click("#panel-switch");
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    check("hand-over: when the counts cannot be read the error is shown and nothing is asked or switched", !(await page.$(CF)) && (await toastText(page)) === "Switching off Zz Rita Rep: Something went wrong on the server." && callsOf("switch_off").length === 0 && person("Zz Rita Rep").active && !!(await page.$("#person-panel")));
    await page.click("#panel-switch"); await cfInfo(page);
    await choose(id("Zz Lena Lead"));
    person("Zz Lena Lead").active = false;            // switched off by someone else meanwhile
    await yes(page);
    await page.waitForFunction(() => /cannot take tasks/.test((document.querySelector("#toast-stay") || {}).textContent));
    check("hand-over: a refusal is shown as said, and the person stays on, panel open", (await toastText(page)) === "Switching off Zz Rita Rep: That person is switched off and cannot take tasks. Choose someone else." && person("Zz Rita Rep").active
      && mock.tasks.filter((t) => t.owner === "Zz Rita Rep").length === 7 && !!(await page.$("#person-panel")) && (await page.textContent("#panel-switch")) === "Switch off");
    person("Zz Lena Lead").active = true;
    await page.click("#panel-switch"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    mock.failNext = "tasks_of";
    await choose(id("Zz Lena Lead"));
    k = await pick();
    check("hand-over: when the taker's count cannot be read the line is simply not shown, and the choice stands", k.note === "" && !k.okOff && k.value === id("Zz Lena Lead"), k);
    await no(page);
    await page.click("#panel-close"); await gone();

    // a person who is already off, with tasks still in his name
    await openCard(page, "Zz Gone Gary");
    await page.waitForSelector("#panel-handover");
    check("already off: his panel asks for the counts and offers a quiet button beside Switch on", (await page.textContent("#panel-handover")) === "Hand over open tasks" && (await page.getAttribute("#panel-handover", "class")) === "btn quiet"
      && (await page.textContent("#panel-switch")) === "Switch on" && callsOf("tasks_of").slice(-1)[0].person_id === id("Zz Gone Gary"));
    const hb = await page.evaluate(() => { const r = document.querySelector("#panel-handover").getBoundingClientRect(); return r.height; });
    check("already off: the button is at least 44 px high", hb >= 43.5, hb);
    await page.click("#panel-handover");
    i = await cfInfo(page); k = await pick();
    check("already off: the same pick-list question under its own title, not a danger button, no Access row", i.title === "Hand over Zz Gone Gary's open tasks?" && i.ok === "Hand over" && i.primary && !i.danger && k.okOff && k.label === "Who takes their open tasks?"
      && rowsAre(i, [["Open tasks (2)", "", "Zz Gone Gary"], ["Helper on 1 task", "", "removed"]]), { i, k });
    await choose(id("Zz Nina New"));
    const s0 = callsOf("switch_off").length;
    await yes(page); await gone();
    c = callsOf("switch_off");
    check("already off: it calls switch_off with the taker; he stays off; the toast says what moved", c.length === s0 + 1 && c[c.length - 1].person_id === id("Zz Gone Gary") && c[c.length - 1].take_id === id("Zz Nina New") && !person("Zz Gone Gary").active
      && (await toastText(page)) === "2 tasks moved to Zz Nina New." && mock.tasks.filter((t) => t.owner === "Zz Nina New").length === 2, { c, t: await toastText(page) });
    await page.waitForTimeout(150);
    await openOff(page, "Zz Gone Gary");
    await page.waitForTimeout(150);
    check("already off: with nothing left in his name the button is gone", !(await page.$("#panel-handover")) && !!(await page.$("#panel-switch")));
    await page.click("#panel-close"); await gone();
    await openOff(page, "Claude QA");
    await page.waitForTimeout(150);
    check("already off: no button for a person with no tasks", !(await page.$("#panel-handover")));
    await page.click("#panel-close"); await gone();
    // the question failing: no button, no error
    mock.reset(); await login(page); await loaded(page);
    mock.failNext = "tasks_of";
    await openCard(page, "Zz Gone Gary");
    await page.waitForTimeout(200);
    check("already off: when the counts cannot be read there is no button and no error", !(await page.$("#panel-handover")) && !(await page.$("#toast.show")) && callsOf("tasks_of").length === 1);
    await page.click("#panel-close"); await gone();
    // an active person's panel does not ask
    const t0 = callsOf("tasks_of").length;
    await openCard(page, "Zz Nina New"); await page.waitForTimeout(100);
    check("already off: an active person's panel asks nothing and has no such button", callsOf("tasks_of").length === t0 && !(await page.$("#panel-handover")));
    await page.click("#panel-close"); await gone();

    // nothing moved: "0 tasks moved to" is never said, only the rest
    mock.reset(); await login(page); await loaded(page);
    for (const t of mock.tasks) if (t.owner === "Zz Gone Gary") t.ribbon = "backoffice";      // Zz Nina New sees the shop floor only
    await openOff(page, "Zz Gone Gary"); await page.waitForSelector("#panel-handover");
    await page.click("#panel-handover"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    await yes(page); await gone();
    check("already off: a taker who gets none of them: no '0 tasks moved', only what was left", (await toastText(page)) === "2 tasks left unassigned." && callsOf("switch_off").slice(-1)[0].take_id === id("Zz Nina New"), await toastText(page));
    // nothing at all happened (the tasks were closed meanwhile): the toast is never empty
    mock.reset(); await login(page); await loaded(page);
    await openOff(page, "Zz Gone Gary"); await page.waitForSelector("#panel-handover");
    await page.click("#panel-handover"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    for (const t of mock.tasks) { if (t.owner === "Zz Gone Gary") t.status = "done"; if (t.helper === "Zz Gone Gary") t.helper = null; }
    await yes(page); await gone();
    check("already off: nothing moved, left or cleared: the toast says there are no open tasks left", (await toastText(page)) === "Zz Gone Gary has no open tasks left.", await toastText(page));

    // the two buttons are disabled from the click until the whole flow has ended
    mock.reset(); await login(page); await loaded(page);
    await openOff(page, "Zz Gone Gary"); await page.waitForSelector("#panel-handover");
    const offs = () => page.evaluate(() => ["#panel-switch", "#panel-handover"].map((q) => { const b = document.querySelector(q); return b ? b.disabled : null; }).join());
    const tap2 = (q) => page.evaluate((q) => document.querySelector(q).click(), q);
    const n = callsOf("tasks_of").length;
    mock.delay.tasks_of = 300;
    await page.click("#panel-handover");
    const w1 = await offs();
    await tap2("#panel-handover"); await tap2("#panel-switch");
    await cfInfo(page);
    check("busy: both buttons are disabled while the counts are read, and a second tap starts nothing", w1 === "true,true" && callsOf("tasks_of").length === n + 1 && (await page.$$(CF)).length === 1, { w1, n: callsOf("tasks_of").length - n });
    check("busy: still disabled while the question is open", (await offs()) === "true,true");
    await no(page);
    check("busy: Cancel enables both again, focus back on the button that was pressed", (await offs()) === "false,false" && (await page.evaluate(() => document.activeElement.id)) === "panel-handover", { o: await offs(), a: await page.evaluate(() => document.activeElement.id) });
    mock.delay.tasks_of = 0;
    await page.click("#panel-handover"); await cfInfo(page);
    await choose(id("Zz Nina New"));
    mock.delay.switch_off = 300; mock.failNext = "switch_off";
    await yes(page);
    const w2 = await offs();
    await tap2("#panel-handover");
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    check("busy: disabled while switch_off is on its way; an error enables both again, nothing was sent twice", w2 === "true,true" && (await offs()) === "false,false" && callsOf("switch_off").length === 1 && !!(await page.$("#person-panel")), { w2, o: await offs(), c: callsOf("switch_off").length });
    mock.delay.switch_off = 0;
    await page.click("#panel-switch"); await cfInfo(page);
    const w3 = await offs();
    await no(page);
    check("busy: Switch on locks both the same way, and Cancel enables them", w3 === "true,true" && (await offs()) === "false,false" && !person("Zz Gone Gary").active, { w3, o: await offs() });
    mock.delay.tasks_of = 300;
    await page.click("#panel-close"); await gone();
    await openCard(page, "Zz Nina New");
    await page.click("#panel-switch");
    const w4 = await page.evaluate(() => document.querySelector("#panel-switch").disabled);
    await cfInfo(page); await no(page);
    check("busy: Switch off is disabled from the click, enabled after Cancel", w4 === true && (await page.evaluate(() => document.querySelector("#panel-switch").disabled)) === false && person("Zz Nina New").active, w4);
    mock.delay.tasks_of = 0;
    check("hand-over: no script errors", errors.length === 0, errors);
    await ctx.close();

    // Russian: the words and the plural forms (1, 2-4, 5+)
    const r = await setup(browser, { width: 390, height: 844 }, { lang: "ru", touch: true });
    const rp = r.page;
    const ruChoose = async (v) => { await rp.selectOption(CF + " .kit-choice-sel", v); await rp.waitForTimeout(80); };
    const ruGone = () => rp.waitForSelector("#person-panel", { state: "detached" });
    const ruPick = () => rp.evaluate(() => { const d = document.querySelector(".kit-confirm"), sel = d.querySelector("select"), note = d.querySelector(".kit-confirm-note");
      return { label: d.querySelector(".kit-choice-lbl").textContent, opts: [...sel.options].map((o) => o.textContent), note: note.hidden ? "" : note.textContent, h: sel.getBoundingClientRect().height }; });
    await openCard(rp, "Zz Rita Rep");
    await rp.tap("#panel-switch");
    i = await cfInfo(rp); k = await ruPick();
    check("ru: the question, the pick list and its entries", i.title === "Отключить: Zz Rita Rep?" && k.label === "Кому передать открытые задачи?" && k.h >= 43.5
      && JSON.stringify(k.opts) === JSON.stringify(["Выберите…", "Zz Tessa Boss", "Zz Lena Lead", "Zz Nina New", "Оставить без ответственного"]), { i, k });
    check("ru: the changes", rowsAre(i, [["Доступ", "включён", "отключён"], ["Открытые задачи (5)", "", "Zz Rita Rep"], ["Помощник в 2 задачах", "", "снят"]]), i.rows);
    check("ru: the box fits the phone", await noHScroll(rp));
    await ruChoose(id("Zz Lena Lead"));
    k = await ruPick(); i = await cfInfo(rp);
    check("ru: the quiet line and the taker row", k.note === "Zz Lena Lead не видит 2 из них: такие останутся без ответственного." && i.rows[1].join("|") === "Открытые задачи (5)|Zz Rita Rep|Zz Lena Lead", { k, rows: i.rows });
    await ruChoose("none");
    i = await cfInfo(rp);
    check("ru: unassigned in the changes", i.rows[1][2] === "без ответственного", i.rows);
    await ruChoose(id("Zz Lena Lead"));
    await yes(rp); await ruGone();
    check("ru: toast, 3 moved (2-4 form) and 2 left", (await toastText(rp)) === "Zz Rita Rep: отключён. 3 задачи переданы: Zz Lena Lead, 2 остались без ответственного.", await toastText(rp));
    await openCard(rp, "Zz Lena Lead");
    await rp.tap("#panel-switch");
    i = await cfInfo(rp);
    check("ru: 4 open tasks, no helper row", rowsAre(i, [["Доступ", "включён", "отключён"], ["Открытые задачи (4)", "", "Zz Lena Lead"]]), i.rows);
    await no(rp); await rp.tap("#panel-close"); await ruGone();
    mock.reset(); await login(rp); await loaded(rp);
    await openCard(rp, "Zz Rita Rep"); await rp.tap("#panel-switch"); await cfInfo(rp);
    await ruChoose(id("Zz Tessa Boss"));
    await yes(rp); await ruGone();
    check("ru: toast, 5 moved (5+ form)", (await toastText(rp)) === "Zz Rita Rep: отключён. 5 задач передано: Zz Tessa Boss.", await toastText(rp));
    await openCard(rp, "Zz Lena Lead"); await rp.tap("#panel-switch");
    i = await cfInfo(rp);
    check("ru: one helper task (the 1 form)", i.rows[2] && i.rows[2].join("|") === "Помощник в 1 задаче||снят", i.rows);
    await ruChoose(id("Zz Nina New"));
    await yes(rp); await ruGone();
    check("ru: toast, 1 moved (the 1 form)", (await toastText(rp)) === "Zz Lena Lead: отключён. 1 задача передана: Zz Nina New.", await toastText(rp));
    mock.reset(); await login(rp); await loaded(rp);
    await openCard(rp, "Zz Rita Rep"); await rp.tap("#panel-switch"); await cfInfo(rp);
    await ruChoose("none");
    await yes(rp); await ruGone();
    check("ru: toast, 5 left unassigned", (await toastText(rp)) === "Zz Rita Rep: отключён. 5 задач осталось без ответственного.", await toastText(rp));
    await openCard(rp, "Zz Gone Gary");
    await rp.waitForSelector("#panel-handover");
    check("ru: the hand-over button", (await rp.textContent("#panel-handover")) === "Передать открытые задачи");
    await rp.tap("#panel-handover");
    i = await cfInfo(rp);
    check("ru: the hand-over question", i.title === "Передать открытые задачи: Zz Gone Gary?" && i.ok === "Передать" && i.text.includes("Сотрудник отключён, а эти задачи всё ещё числятся за ним."), i);
    await ruChoose("none");
    await yes(rp); await ruGone();
    check("ru: toast, 2 left (2-4 form), no first sentence for a person already off", (await toastText(rp)) === "2 задачи остались без ответственного.", await toastText(rp));
    mock.reset(); await login(rp); await loaded(rp);
    await openCard(rp, "Zz Gone Gary"); await rp.waitForSelector("#panel-handover");
    await rp.tap("#panel-handover"); await cfInfo(rp);
    await ruChoose(id("Zz Nina New"));
    for (const t of mock.tasks) { if (t.owner === "Zz Gone Gary") t.status = "done"; if (t.helper === "Zz Gone Gary") t.helper = null; }
    await yes(rp); await ruGone();
    check("ru: toast when nothing was left to hand over", (await toastText(rp)) === "Zz Gone Gary: открытых задач не осталось.", await toastText(rp));
    check("ru: no script errors", r.errors.length === 0, r.errors);
    await r.ctx.close();
  });
};
