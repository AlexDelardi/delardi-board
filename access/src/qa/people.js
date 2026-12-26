// The list of people, the card and Add, a person without a passcode, Sells. (Run by qa/test.js.)
const { mock, CF, yes, no, cfInfo, rowsAre, check, setup, login, names, callsOf, toastText, go, shot, person, openCard } = require("./lib");

module.exports = async (run, browser) => {
  await run("the search has its magnifier", async () => {
    for (const hash of ["#/people", "#/rights"]) {
      const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { hash }), bad = [];
      for (const w of [720, 899, 1280]) {
        await page.setViewportSize({ width: w, height: 800 });
        const g = await page.evaluate(() => { const i = document.querySelector("#who-q"), f = i.getBoundingClientRect(), s = document.querySelector("#who-list .find svg"), r = s && s.getBoundingClientRect(), c = getComputedStyle(i), l = document.querySelector("#who-list .who-frame"), lc = getComputedStyle(l);
          return !r ? "none" : [r.left >= f.left && r.right <= f.left + parseFloat(c.paddingLeft), Math.abs(r.top + r.height / 2 - f.top - f.height / 2) < 2, r.width >= 16, f.height >= 44, Math.abs(f.width - (l.clientWidth - parseFloat(lc.paddingLeft) - parseFloat(lc.paddingRight))) < 2].join(); });
        if (g !== "true,true,true,true,true") bad.push(w + " " + g);
      }
      check(hash + ": a magnifier stands in the search field, before what is typed, and the field is as wide as its frame", bad.length === 0, bad);
      await page.mouse.click(...(await page.evaluate(() => { const r = document.querySelector("#who-q").getBoundingClientRect(); return [r.left + 16, r.top + 20]; })));
      check(hash + ": a tap on it is a tap on the field", (await page.evaluate(() => document.activeElement.id)) === "who-q");
      await ctx.close();
    }
  });
  await run("people", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    const row = (n) => page.textContent(`.person:has(.person-name:text-is("${n}"))`);
    check("people: nobody is chosen for the reader: the page says to choose", !!(await page.$("#one-none")) && (await page.textContent("#one-none")) === "Choose a person" && !(await page.$("#person-panel")));
    check("people: the active people, in order, each a row", JSON.stringify(await names(page, "#people-on")) === JSON.stringify(["Zz Tessa Boss", "Zz Lena Lead", "Zz Rita Rep", "Zz Nina New", "Zz Peter Peek"]));
    const lena = await row("Zz Lena Lead");
    await openCard(page, "Zz Lena Lead");
    const card = await page.textContent("#person-panel");
    check("people: the row says the role and how many rights, the card the rep name, the last sign-in and the rights in words", /Head of Sales/.test(lena) && /9 \/ 26/.test(lena) && (await page.getAttribute('.person:has(.person-name:text-is("Zz Lena Lead")) .num', "aria-label")) === "9 of 26 rights" && (await page.inputValue("#p-rep")) === "Zz Lena L." && /Last sign-in 2 Mar 2031/.test(card) && /Rights: 9 of 26/.test(card), lena + card);
    check("people: the chosen person is marked in the list", await page.evaluate(() => [...document.querySelectorAll(".person.is-chosen, .person-open[aria-current]")].map((n) => n.closest(".person").querySelector(".person-name").textContent).join() === "Zz Lena Lead,Zz Lena Lead"));
    check("people: it says whether the passcode can be looked up", /Passcode set earlier/.test(card) && (await openCard(page, "Zz Rita Rep"), /Passcode can be looked up/.test(await page.textContent("#person-panel"))));
    check("people: my own row is marked", /This is you(?!\.)/.test(await row("Zz Tessa Boss")) && !/This is you/.test(lena));
    await openCard(page, "Zz Nina New");
    check("people: no sign-in is said, not left blank", /No sign-in on record/.test(await page.textContent("#person-panel")));
    await page.click("#panel-close");
    check("people: three groups with their counts: active, switched off, test logins", JSON.stringify(await page.$$eval("#who-groups .group-head", (hs) => hs.map((h) => h.textContent))) === JSON.stringify(["Active5", "Switched off1", "Test logins1"]));
    check("people: they are listed and marked", JSON.stringify(await names(page, "#people-off")) === JSON.stringify(["Zz Gone Gary"]) && JSON.stringify(await names(page, "#people-test")) === JSON.stringify(["Claude QA"]) && /switched off/.test(await row("Zz Gone Gary")) && (await page.textContent("#people-test .person-state")) === "switched off" && /switched off, test login/.test(await page.getAttribute("#people-test .person-open", "aria-label")));
    check("people: no passcode is anywhere on the page", !(await page.content()).includes("opal4821"));

    // change the role and the rep name
    await openCard(page, "Zz Nina New");
    check("panel: opens on the person, Save waits for a change", (await page.textContent("#panel-title")) === "Zz Nina New" && await page.isDisabled("#panel-save") && (await page.inputValue("#p-role")) === "Sales Rep");
    await page.fill("#p-role", "Senior Sales Rep"); await page.fill("#p-rep", "Zz Nina N.");
    await page.click("#panel-save");
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved.");
    await page.waitForFunction(() => /Senior Sales Rep/.test([...document.querySelectorAll(".person")].filter((n) => /Zz Nina New/.test(n.textContent)).map((n) => n.textContent).join()), null, { timeout: 3000 }).catch(() => 0);   // "Saved." comes before the fresh list is drawn; a list that never follows fails below
    const sent = callsOf("save_person").slice(-1)[0].person;
    check("panel: only what was changed is sent, the role and the rep name, with what the form had seen", JSON.stringify(Object.keys(sent).sort()) === JSON.stringify(["person_id", "rep", "role", "was"]) && sent.role === "Senior Sales Rep" && JSON.stringify(sent.was) === JSON.stringify({ role: "Sales Rep", rep: null, sells: false }), sent);
    check("panel: saved, and the card behind follows", person("Zz Nina New").rep === "Zz Nina N." && /Senior Sales Rep/.test(await page.textContent('.person:has(.person-name:text-is("Zz Nina New"))')) && await page.isDisabled("#panel-save"));
    check("panel: a link goes to this person's rights", (await page.textContent("#panel-rights")) === "Rights: 2 of 26" && (await page.getAttribute("#panel-rights", "href")) === "#/rights/" + person("Zz Nina New").person_id);
    // a refusal is shown in the panel
    mock.failNext = "save_person";
    await page.fill("#p-role", "Other"); await page.click("#panel-save");
    await page.waitForSelector("#panel-err:not([hidden])");
    check("panel: a failed save says so and keeps what was typed", (await page.textContent("#panel-err")) === "Something went wrong on the server. It was not saved. Try again." && (await page.inputValue("#p-role")) === "Other" && person("Zz Nina New").role === "Senior Sales Rep");
    // with the kit's menu open over it, Escape closes the menu only
    await page.evaluate(() => kitShellOpen()); await page.waitForSelector("#kit-menu");
    await page.keyboard.press("Escape");
    check("panel: Escape with the kit menu open closes the menu, not the panel", !(await page.$("#kit-menu")) && !!(await page.$("#person-panel")));
    await page.keyboard.press("Escape");
    await yes(page);                               // what was typed is not saved: Leave
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("panel: Escape closes it", !(await page.$("#person-panel")));

    // switch off, with a question first
    await openCard(page, "Zz Nina New");
    await page.click("#panel-switch"); await page.waitForSelector(CF);
    check("switch off: asks first, in plain words", /Switch Zz Nina New off\?/.test(await page.textContent(CF)) && /signed out at once/.test(await page.textContent(CF)));
    const so = await cfInfo(page);
    check("switch off: the kit's confirm, Switch off on a danger button, Cancel focused", so.n === 1 && so.title === "Switch Zz Nina New off?" && so.ok === "Switch off" && so.danger && so.cancel === "Cancel" && so.focus, so);
    check("switch off: the list of changes: her state, switched on → switched off", rowsAre(so, [["Access", "switched on", "switched off"]]), so.rows);
    await no(page);
    check("switch off: No leaves her on", person("Zz Nina New").active && !!(await page.$("#person-panel")));
    await page.click("#panel-switch"); await yes(page);
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("switch off: she leaves the active list and is counted below", !(await names(page, "#people-on")).includes("Zz Nina New") && (await page.textContent("#people-off .group-head")) === "Switched off2" && !person("Zz Nina New").active && (await toastText(page)) === "Zz Nina New is switched off.");
    check("switch off: no open tasks, so the old question; asked for the counts first, then sent through switch_off with no taker, never through save_person",
      !so.text.includes("Who takes") && so.rows.length === 1 && callsOf("tasks_of").length === 2 && callsOf("tasks_of").every((c) => c.person_id === person("Zz Nina New").person_id && !("take_id" in c))
      && callsOf("switch_off").length === 1 && callsOf("switch_off")[0].person_id === person("Zz Nina New").person_id && !("take_id" in callsOf("switch_off")[0]) && !callsOf("save_person").some((c) => c.person && "active" in c.person), mock.calls.slice(-4));
    await openCard(page, "Zz Nina New");
    check("switch on: the same card offers to switch her back on", (await page.textContent("#panel-switch")) === "Switch on" && (await page.textContent("#p-state")) === "Switched off");
    await page.click("#panel-switch");
    const sn = await cfInfo(page);
    check("switch on: the kit's confirm, same words, Switch on on a primary button, the list switched off → switched on", sn.title === "Switch Zz Nina New on?" && sn.ok === "Switch on" && sn.primary && !sn.danger && sn.focus &&
      sn.text.includes("They can sign in again with their passcode and the rights they had.") && rowsAre(sn, [["Access", "switched off", "switched on"]]), sn);
    await no(page);
    check("switch on: Cancel leaves her off", !person("Zz Nina New").active && !!(await page.$("#person-panel")));
    await page.click("#panel-switch"); await yes(page);
    await page.waitForSelector("#person-panel", { state: "detached" });
    check("switch on: back in the active list with her rights", (await names(page, "#people-on")).includes("Zz Nina New") && person("Zz Nina New").rights.can_view_catalogue);
    check("switch on: still through save_person, and no hand-over button for a switched-off person with no tasks", callsOf("save_person").filter((c) => c.person && c.person.active === true).length === 1 && callsOf("switch_off").length === 1);
    await openCard(page, "Zz Tessa Boss");
    check("my own card: no way to switch myself off", !(await page.$("#panel-switch")) && /This is you(?!\.)/.test(await page.textContent("#person-panel")));
    await page.click("#panel-close");
    check("people: no script errors", errors.length === 0, errors);
    await shot(page, "a01-people");
    await ctx.close();
  });

  await run("add", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#add-person"); await page.waitForSelector("#person-form");
    check("add: name, role, rep name; nobody's rights can be copied, and it says so", !!(await page.$("#p-name")) && !!(await page.$("#p-role")) && !!(await page.$("#p-rep")) && !(await page.$("#person-form select")) && /start without any right/.test(await page.textContent("#person-form")));
    check("add: it says the name is for good and a passcode is made", /cannot be changed later/.test(await page.textContent("#person-form")) && /A passcode is generated/.test(await page.textContent("#person-form")));
    await page.click("#panel-save");
    check("add: no name, no call", (await page.textContent("#panel-err")) === "Give the person a name." && callsOf("save_person").length === 0 && (await page.getAttribute("#p-name", "aria-invalid")) === "true");
    await page.fill("#p-name", "zz lena lead"); await page.click("#panel-save");
    await page.waitForFunction(() => /already a person/.test(document.querySelector("#panel-err").textContent));
    check("add: a name already taken is refused by the server, in its words", !mock.people.some((p) => p.name === "zz lena lead"));
    await page.fill("#p-name", "Zz Omar Fresh"); await page.fill("#p-role", "Sales Rep");
    await page.click("#panel-save");
    await page.waitForSelector("#code-dialog");
    const code = await page.textContent("#code-out");
    check("add: the passcode is shown once, to hand over", /^[a-z]+\d{4}$/.test(code) && mock.codes[person("Zz Omar Fresh").person_id] === code && /Passcode for Zz Omar Fresh/.test(await page.textContent("#code-dialog")), code);
    check("add: the person is in the list with no right at all, and nothing about rights was sent", (await names(page, "#people-on")).includes("Zz Omar Fresh") && /0 \/ 26/.test(await page.textContent('.person:has(.person-name:text-is("Zz Omar Fresh"))')) && !Object.values(person("Zz Omar Fresh").rights).some(Boolean) && JSON.stringify(Object.keys(callsOf("save_person").slice(-1)[0].person).sort()) === JSON.stringify(["name", "rep", "role", "sells"]));
    check("add: the form is gone, their own card stands behind the passcode; the box leads on to their rights", !(await page.$("#p-name")) && (await page.textContent("#panel-title")) === "Zz Omar Fresh" && /no right yet/.test(await page.textContent("#code-next")) && (await page.getAttribute("#code-rights", "href")) === "#/rights/" + person("Zz Omar Fresh").person_id);
    await page.click("#code-ok");
    check("add: closed, the passcode is nowhere on the page", !(await page.$("#code-dialog")) && !(await page.content()).includes(code) && !(await page.evaluate((c) => JSON.stringify(S).includes(c), code)));
    check("add: the card leads on to their rights too", (await page.textContent("#panel-rights")) === "Give rights" && /No right yet/.test(await page.textContent("#no-rights")));
    await page.click("#add-person"); await page.waitForSelector("#p-name"); await page.fill("#p-name", "Zz Vera Next"); await page.click("#panel-save"); await page.waitForSelector("#code-dialog");
    const code2 = await page.textContent("#code-out"); await page.click("#code-rights"); await page.waitForSelector("#rights-host");
    check("add: Give rights closes the passcode and opens this person's rights", (await page.evaluate(() => location.hash)) === "#/rights/" + person("Zz Vera Next").person_id && !(await page.$("#code-dialog")) && !(await page.content()).includes(code2));
    check("add: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Two administrators, one person (A1): only what was changed is sent, with what the form had seen first; a clash shows both.
  await run("two administrators", async () => {
    const other = (o) => mock.handle({ action: "save_person", token: mock.signIn("nolog").token, person: { person_id: person("Zz Rita Rep").person_id, ...o } });
    const sent = () => callsOf("save_person").filter((c) => !c.token.includes("ZzPeterPeek")).slice(-1)[0].person;
    const said = (page, w) => page.waitForFunction((w) => document.querySelector("#toast").textContent === w, w);
    for (const old of [false, true]) {
      const L = old ? "old service: " : "";
      let { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }); mock.old = old;
      const refresh = async () => { await page.click("#refresh"); await page.waitForFunction(() => !S.snap.busy); };
      await openCard(page, "Zz Rita Rep"); await page.fill("#p-role", "Senior Rep");
      other({ rep: "Zz Rita Q.", sells: false });
      await page.click("#panel-save"); await said(page, "Saved.");
      const s = sent();
      check(L + "only the changed field is sent, with what the form had seen", JSON.stringify(Object.keys(s).sort()) === JSON.stringify(["person_id", "role", "was"]) && JSON.stringify(s.was) === JSON.stringify({ role: "Sales Rep", rep: "Zz Rita R.", sells: true }), s);
      check(L + "what the other administrator changed stands, in the file and in the card", person("Zz Rita Rep").rep === "Zz Rita Q." && !person("Zz Rita Rep").sells && person("Zz Rita Rep").role === "Senior Rep" && (await page.inputValue("#p-rep")) === "Zz Rita Q.");
      // the same field, and a reading in between: what was seen when the typing began is kept, the clash is shown before anything is sent
      await page.fill("#p-role", "Zz mine"); other({ role: "Zz theirs" }); const n = callsOf("save_person").length;
      await refresh(); await page.waitForSelector("#panel-clash");
      const box = (await page.textContent("#panel-clash")).replace(/\s+/g, " ");
      check(L + "a reading does not hide the clash: what is on file and what was typed, side by side", /On file now ?Zz theirs/.test(box) && /You typed ?Zz mine/.test(box) && (await page.inputValue("#p-role")) === "Zz mine", box);
      await refresh();
      check(L + "nor does the next one, and Save waits for the choice", !!(await page.$("#panel-clash")) && await page.isDisabled("#panel-save") && callsOf("save_person").length === n && person("Zz Rita Rep").role === "Zz theirs");
      await page.click("#clash-mine");
      check(L + "keep mine: the line goes, the typing stays, Save can be pressed", !(await page.$("#panel-clash")) && (await page.inputValue("#p-role")) === "Zz mine" && await page.isEnabled("#panel-save"));
      await page.click("#panel-save"); await said(page, "Saved."); await page.waitForFunction(() => !S.panel.busy);
      check(L + "keep mine: saved over what was shown", person("Zz Rita Rep").role === "Zz mine" && sent().was.role === "Zz theirs", sent());
      check(L + "two administrators: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
    // no reading in between: the service refuses, the page reads again
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await openCard(page, "Zz Rita Rep"); await page.fill("#p-role", "Zz mine"); await page.fill("#p-rep", "Zz Rita M."); other({ role: "Zz theirs" });
    await page.click("#panel-save"); await page.waitForSelector("#panel-clash");
    check("refused: said in the service's words, nothing of it is saved, nothing typed is lost", /Somebody else has changed this person\. Look at it again\./.test(await page.textContent("#panel-err")) && person("Zz Rita Rep").role === "Zz theirs" && person("Zz Rita Rep").rep === "Zz Rita R." && (await page.inputValue("#p-role")) === "Zz mine" && (await page.inputValue("#p-rep")) === "Zz Rita M.");
    check("refused: on the screen it is said once, by the choice itself", (await page.$eval("#panel-err", (n) => n.getBoundingClientRect().height)) <= 1 && await page.isVisible("#clash-say"));
    check("refused: only the field that clashes is named", (await page.$$("#panel-clash .clash-row")).length === 1 && /Role/.test(await page.textContent("#panel-clash .clash-row")));
    await page.click("#clash-file");
    check("take what is on file: that field follows, the rest of the typing stays", (await page.inputValue("#p-role")) === "Zz theirs" && (await page.inputValue("#p-rep")) === "Zz Rita M." && !(await page.$("#panel-clash")) && await page.isHidden("#panel-err"));
    await page.click("#panel-save"); await said(page, "Saved.");
    check("and only that rest is sent", JSON.stringify(Object.keys(sent()).sort()) === JSON.stringify(["person_id", "rep", "was"]) && person("Zz Rita Rep").rep === "Zz Rita M." && person("Zz Rita Rep").role === "Zz theirs", sent());
    // both typed the same: no clash
    await page.fill("#p-role", "Zz same"); other({ role: "Zz same" }); await page.click("#refresh"); await page.waitForFunction(() => !S.snap.busy);
    check("the same value from both is no clash and nothing to save", !(await page.$("#panel-clash")) && await page.isDisabled("#panel-save"));
    check("refused: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A person made without a passcode (a former seller, slice 5.3a): the card and the panel say so, and switching them
  // on is refused until a passcode is issued.
  await run("no passcode", async () => {
    for (const lang of ["en", "ru"]) {
      const ru = lang === "ru";
      mock.reset();
      const gary = person("Zz Gone Gary");
      gary.passcode = "none"; gary.passcode_set_at = null;
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { keep: true, lang });
      const card = await page.textContent('#people-off .person:has(.person-name:text-is("Zz Gone Gary"))');
      check(lang + " no passcode: the card says so", card.includes(ru ? "Нет кода" : "No passcode") && !card.includes(ru ? "Код задан ранее" : "Passcode set earlier"), card);
      await openCard(page, "Claude QA");
      check(lang + " no passcode: the others are as before", (await page.textContent("#person-panel .panel-tags")).includes(ru ? "Код задан ранее" : "Passcode set earlier") && !(await page.textContent('#people-test .person')).includes(ru ? "Нет кода" : "No passcode"));
      await openCard(page, "Zz Gone Gary");
      const st = await page.textContent("#pass-state");
      check(lang + " no passcode: the panel says one is issued before switching on, offers New passcode, no Show",
        st === (ru ? "У этого сотрудника нет кода. Выдайте код, прежде чем включать его." : "This person has no passcode. Issue one before switching them on.") && !!(await page.$("#pass-new")) && !(await page.$("#pass-show")), st);
      // no question that ends in a refusal (A18): Switch on waits, a line says what comes first, and the service refuses all the same
      check(lang + " no passcode: Switch on waits and says that a passcode comes first; nothing is asked or sent", await page.isDisabled("#panel-switch") && (await page.textContent("#switch-first")) === (ru ? "Сначала выдайте код: без него войти нельзя." : "Issue a passcode first: without one they cannot sign in.") && !(await page.$(CF)) && callsOf("save_person").length === 0, await page.textContent(".switch-box"));
      check(lang + " no passcode: the service refuses it too", mock.handle({ action: "save_person", token: mock.signIn("demo").token, person: { person_id: gary.person_id, active: true } })[0] === 409 && !gary.active);
      await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); await page.click("#code-ok");
      check(lang + " no passcode: with one issued Switch on is free", await page.isEnabled("#panel-switch") && !(await page.$("#switch-first")));
      await page.click("#panel-switch"); await yes(page); await page.waitForSelector("#person-panel", { state: "detached" });
      check(lang + " no passcode: and switches on", person("Zz Gone Gary").active);
      check(lang + " no passcode: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  // By keyboard (A17): into the card, back to the row, and never on nothing after a change.
  await run("keyboard", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const at = () => page.evaluate(() => { const a = document.activeElement; return a.id || (a.closest("li[data-id]") ? a.closest("li[data-id]").querySelector(".person-name").textContent : a.localName); });
    const key = async (n) => { await page.focus(`#who-list li[data-id="${person(n).person_id}"] .person-open`); await page.keyboard.press("Enter"); await page.waitForFunction((n) => (document.querySelector("#panel-title") || {}).textContent === n, n); };
    await key("Zz Nina New");
    check("Enter on a row: the focus is on the card's heading", (await at()) === "panel-title", await at());
    await page.keyboard.press("Tab"); const next = await page.evaluate(() => !!document.activeElement.closest("#person-panel"));
    check("Tab goes on into the card", next, await at());
    await page.keyboard.press("Escape"); await page.waitForSelector("#person-panel", { state: "detached" });
    check("Escape: back on the row", (await at()) === "Zz Nina New", await at());
    await key("Zz Nina New"); await page.focus("#panel-close"); await page.keyboard.press("Enter"); await page.waitForSelector("#person-panel", { state: "detached" });
    check("Close: back on the row", (await at()) === "Zz Nina New", await at());
    // a pointer leaves the focus where it was put
    await page.click(`#who-list li[data-id="${person("Zz Nina New").person_id}"] .person-open`); await page.waitForSelector("#panel-title");
    check("a click on a row does not move the focus into the card", (await at()) === "Zz Nina New", await at());
    // after each change
    mock.delay.save_person = 200; await page.fill("#p-role", "Zz one"); await page.focus("#panel-save"); await page.keyboard.press("Enter"); await page.waitForTimeout(80);
    check("while it is saved the focus is in the card", (await at()) === "panel-title", await at());
    await page.waitForFunction(() => document.querySelector("#toast").textContent === "Saved."); delete mock.delay.save_person;
    check("saved: the focus is in the card", (await at()) === "panel-title", await at());
    await page.fill("#p-role", "Zz two"); mock.failNext = "save_person"; await page.focus("#panel-save"); await page.keyboard.press("Enter"); await page.waitForSelector("#panel-err:not([hidden])");
    check("not saved: the focus is on Save again", (await at()) === "panel-save", await at());
    await page.focus("#panel-cancel"); await page.keyboard.press("Enter");
    check("Cancel puts the card back to what is on file and keeps the focus in it", (await page.inputValue("#p-role")) === "Zz one" && !(await page.$("#panel-cancel")) && (await at()) === "panel-title", await at());
    await page.focus("#p-sells"); await page.keyboard.press("Space"); check("Sells: the focus stays on it", (await at()) === "p-sells"); await page.keyboard.press("Space");
    await page.focus("#panel-switch"); await page.keyboard.press("Enter"); await yes(page); await page.waitForSelector("#person-panel", { state: "detached" }); await page.waitForTimeout(150);
    check("switched off: the focus is on their row, in its new place", (await at()) === "Zz Nina New" && await page.evaluate(() => !!document.activeElement.closest("#people-off")), await at());
    await page.focus("#add-person"); await page.keyboard.press("Enter"); await page.waitForSelector("#p-name");
    check("Add: the focus is on the name", (await at()) === "p-name", await at());
    await page.keyboard.press("Escape"); await page.waitForSelector("#person-panel", { state: "detached" }); check("Add closed: back on its button", (await at()) === "add-person", await at());
    await key("Zz Rita Rep"); await page.focus("#pass-new"); await page.keyboard.press("Enter"); await yes(page); await page.waitForSelector("#code-dialog"); await page.keyboard.press("Enter"); await page.waitForSelector("#code-dialog", { state: "detached" }); await page.waitForTimeout(60);
    check("the box with a new passcode closed: the focus is on New passcode", (await at()) === "pass-new", await at());
    check("keyboard: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Sells (wave 5 slice 5.3b): a tick in the person panel, in the look of a right, saved with the form and logged.
  await run("sells", async () => {
    for (const lang of ["en", "ru"]) {
      const ru = lang === "ru";
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang });
      await openCard(page, "Zz Rita Rep");
      const tick = async () => page.evaluate(() => { const b = document.querySelector("#p-sells"), r = b.getBoundingClientRect(), cs = getComputedStyle(b);
        return { pressed: b.getAttribute("aria-pressed"), tag: b.querySelector(".tick-word").textContent, name: b.querySelector(".row-name").textContent, h: r.height, radius: cs.borderRadius, shadow: cs.boxShadow, inForm: !!b.closest("#person-form") }; });
      let t = await tick();
      check(lang + " sells: a tick in the panel's form, on for a seller, in the look of a right (44 px, square, no shadow)",
        t.inForm && t.pressed === "true" && t.tag === (ru ? "Вкл" : "On") && t.name === (ru ? "Продаёт" : "Sells") && t.h >= 44 && /^0px/.test(t.radius) && t.shadow === "none", t);
      await page.click("#panel-close");
      await openCard(page, "Zz Nina New");
      t = await tick();
      check(lang + " sells: off for a person who does not sell; Save waits", t.pressed === "false" && t.tag === (ru ? "Выкл" : "Off") && await page.isDisabled("#panel-save"), t);
      await page.click("#p-sells");
      t = await tick();
      check(lang + " sells: a tap ticks it and enables Save, nothing sent yet", t.pressed === "true" && t.tag === (ru ? "Вкл" : "On") && await page.isEnabled("#panel-save") && !callsOf("save_person").length, t);
      await page.click("#panel-save");
      await page.waitForFunction(() => document.querySelector("#toast").classList.contains("show") && !document.querySelector("#toast-stay"));
      const sent = callsOf("save_person").slice(-1)[0].person;
      check(lang + " sells: saved as sells with the form", sent.sells === true && sent.person_id === person("Zz Nina New").person_id && person("Zz Nina New").sells === true && (await tick()).pressed === "true" && await page.isDisabled("#panel-save"), sent);
      // a label another seller has: the database's refusal, in the panel, in the page's language
      await page.fill("#p-rep", "zz rita r.");
      await page.click("#panel-save");
      await page.waitForSelector("#panel-err:not([hidden])");
      check(lang + " sells: another seller's sales rep name is refused, in words", (await page.textContent("#panel-err")) === (ru ? "Такое имя продавца уже есть у кого-то другого." : "Someone else already has that sales rep name.") && person("Zz Nina New").rep === null);
      await page.fill("#p-rep", "Shared (store)");
      await page.click("#panel-save");
      await page.waitForFunction((w) => document.querySelector("#panel-err").textContent === w, ru ? "Это имя магазина. Продавцу нужно своё имя." : "That sales rep name is the store's. A seller needs a name of their own.");
      // untick, then the label goes through (not selling: the name is the person's own business)
      await page.click("#p-sells");
      await page.click("#panel-save");
      await page.waitForFunction(() => !document.querySelector("#panel-save").textContent.includes("…") && document.querySelector("#panel-err").hidden);
      check(lang + " sells: unticked, saved", person("Zz Nina New").sells === false && person("Zz Nina New").rep === "Shared (store)", person("Zz Nina New"));
      await page.click("#panel-close");
      // the history says it
      await go(page, "#/rights"); await page.waitForSelector("#history .h-line");
      const lines = await page.$$eval('#history .h-line[data-action="profile"] .h-what', (ns) => ns.map((n) => n.textContent));
      check(lang + " sells: the history lines read sensibly", lines.includes(ru ? "Продаёт: вкл" : "Sells: on") && lines.includes(ru ? "Продаёт: выкл" : "Sells: off"), lines);
      // a new person who sells
      await go(page, "#/people"); await page.waitForSelector("#add-person");
      await page.click("#add-person"); await page.waitForSelector("#p-sells");
      check(lang + " sells: the add form has the tick, off", (await tick()).pressed === "false");
      await page.fill("#p-name", "Zz Sam Seller"); await page.click("#p-sells");
      await page.click("#panel-save");
      await page.waitForSelector("#code-dialog");
      check(lang + " sells: added as a seller", callsOf("save_person").slice(-1)[0].person.sells === true && person("Zz Sam Seller").sells === true);
      await page.click("#code-ok");
      check(lang + " sells: no script errors", errors.length === 0, errors);
      await shot(page, "a20-sells-" + lang);
      await ctx.close();
    }
  });
};
