// Passcodes: looked up, issued, lost on the way, one's own. (Run by qa/test.js.)
const { mock, CF, yes, no, cfInfo, check, setup, answer, HOME, setupHub, gates, handedOver, loaded, callsOf, go, toastText, shot, person, openCard } = require("./lib");

module.exports = async (run, browser) => {
  await run("passcode", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openCard(page, "Zz Lena Lead");
    check("passcode (set earlier): it says it cannot be shown, and offers only a new one", /set before this tool and cannot be shown/.test(await page.textContent("#pass-state")) && !(await page.$("#pass-show")) && !!(await page.$("#pass-new")));
    await page.click("#pass-new"); await page.waitForSelector(CF);
    check("new passcode: asks first and says what it does", /A new passcode for Zz Lena Lead\?/.test(await page.textContent(CF)) && /stops working at once/.test(await page.textContent(CF)));
    const np = await cfInfo(page);
    check("new passcode: the kit's confirm, Issue it on a primary button, Cancel focused, no list", np.ok === "Issue it" && np.primary && np.focus && np.rows.length === 0, np);
    await no(page);
    check("new passcode: No changes nothing", callsOf("new_passcode").length === 0);
    await page.click("#pass-new"); await yes(page);
    await page.waitForSelector("#code-dialog");
    const code = await page.textContent("#code-out");
    check("new passcode: shown to hand over", /^[a-z]+\d{4}$/.test(code) && mock.codes[person("Zz Lena Lead").person_id] === code && /New passcode for Zz Lena Lead/.test(await page.textContent("#code-dialog")), code);
    await page.click("#code-out-copy");
    check("new passcode: Copy puts it on the clipboard", (await page.evaluate(() => navigator.clipboard.readText())) === code && (await toastText(page)) === "Copied.");
    await page.click("#code-ok");
    check("new passcode: the card now says it can be looked up", /It can be looked up here; each look is recorded/.test(await page.textContent("#pass-state")) && !!(await page.$("#pass-show")));
    const views = () => mock.history.filter((h) => h.action === "passcode_view").length;
    check("show: nothing is fetched until asked", callsOf("show_passcode").length === 0 && views() === 0);
    await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    check("show: the passcode appears, and the look is recorded", (await page.textContent("#pass-out")) === code && views() === 1 && (await page.textContent("#pass-show")) === "Hide");
    await page.click("#pass-show");
    check("show: Hide takes it off the screen and out of the page", !(await page.$("#pass-out")) && !(await page.content()).includes(code) && !(await page.evaluate((c) => JSON.stringify(S).includes(c), code)));
    await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    check("show: each look is asked for and recorded again", views() === 2);
    await page.click("#panel-close");
    check("show: closing the card drops it", !(await page.content()).includes(code));
    // a refusal
    await openCard(page, "Zz Rita Rep");
    mock.failNext = "show_passcode";
    await page.click("#pass-show");
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    check("show: a failure is said and nothing is shown", !(await page.$("#pass-out")) && (await page.isEnabled("#pass-show")));
    await page.click("#panel-close");
    // no key on the server
    mock.keyReady = false;
    await page.reload(); await loaded(page);
    check("no key: the page says passcodes cannot be issued yet", /passcode key is not set up/.test(await page.textContent("#no-key")));
    await openCard(page, "Zz Peter Peek"); await page.click("#pass-new"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    check("no key: asking for one says why, and shows none", /passcode key is not set up/.test(await toastText(page)) && !(await page.$("#code-dialog")));
    check("passcode: no script errors", errors.length === 0, errors);
    await shot(page, "a02-passcode");
    await ctx.close();
  });

  await run("passcode own and late", async () => {
    // one's own: the session ends with the old passcode, and the new one must still be readable
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Tessa Boss");
    await page.click("#pass-new"); await yes(page);
    await page.waitForSelector("#code-dialog");
    const snaps = callsOf("snapshot").length;
    await page.waitForTimeout(400);
    const own = await page.textContent("#code-out");
    check("own passcode: it stays on screen, and the page asks the server for nothing", /^[a-z]+\d{4}$/.test(own) && !!(await page.$("#code-dialog")) && !(await gates(page)).length && callsOf("snapshot").length === snaps, own);
    check("own passcode: it says they are signed out and must note it", /your own passcode/.test(await page.textContent("#code-note")));
    await page.click("#code-ok");
    await handedOver(page);
    check("own passcode: the hand-over says why with the fixed flag, so the home page can say it", (await page.evaluate(() => window.__whys)).join() === "passcode");
    check("own passcode: closing hands over to the home page's sign-in", (await gates(page)).join() === "access" && !(await page.content()).includes(own) && (await page.$eval("#app", (a) => a.children.length)) === 0);
    check("own passcode: no errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    // an answer that arrives after the page was locked
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Lena Lead");
    mock.delay.new_passcode = 500;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    delete mock.delay.new_passcode;
    const late = mock.codes[person("Zz Lena Lead").person_id];
    check("late answer: a new passcode that arrives after Lock is not shown", !!late && !(await page.$("#code-dialog")) && (await gates(page)).join() === "access" && !(await page.content()).includes(late));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await page.click("#add-person"); await page.waitForSelector("#person-panel");
    await page.fill("#p-name", "Zz Late Lara");
    mock.delay.save_person = 500;
    await page.click("#panel-save");
    await page.waitForTimeout(100);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    delete mock.delay.save_person;
    const lara = mock.people.find((x) => x.name === "Zz Late Lara");
    check("late answer: a new person's passcode that arrives after Lock is not shown", !!lara && !(await page.$("#code-dialog")) && !(await page.content()).includes(mock.codes[lara.person_id]));
    await ctx.close();
  });

  // While a code is on show the card still tells the truth about its person.
  await run("code on show, changed elsewhere", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }), rita = person("Zz Rita Rep"), other = (b) => mock.handle({ token: mock.signIn("nolog").token, person_id: rita.person_id, ...b });
    const refresh = async () => { await page.click("#refresh"); await page.waitForFunction(() => !S.snap.busy); };
    await openCard(page, "Zz Rita Rep"); await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    other({ action: "switch_off" }); await refresh();
    check("switched off elsewhere while the code is on show: the card says so, the code stays", (await page.textContent("#p-state")) === "Switched off" && (await page.textContent("#panel-switch")) === "Switch on" && (await page.textContent("#pass-out")) === "opal4821" && (await page.textContent("#pass-show")) === "Hide");
    other({ action: "new_passcode" }); await refresh();
    check("another passcode issued meanwhile: the old one goes", !(await page.$("#pass-out")) && (await page.textContent("#pass-show")) === "Show passcode" && !(await page.content()).includes("opal4821"));
    check("code on show: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // How long a passcode stands (A12): one that was looked up a minute at most, and never while nobody is looking.
  await run("code hides", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    const rita = person("Zz Rita Rep"), hash = "#/people/" + rita.person_id;
    const gone = async () => !(await page.$("#pass-out")) && !(await page.content()).includes("opal4821") && !(await page.evaluate(() => JSON.stringify(S).includes("opal4821")));
    const vis = (v) => page.evaluate((v) => { Object.defineProperty(document, "visibilityState", { get: () => v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, v);
    const show = async () => { await page.click("#pass-show"); await page.waitForSelector("#pass-out"); };
    await go(page, "#/people"); await openCard(page, "Zz Lena Lead"); await openCard(page, "Zz Rita Rep");
    check("before the look: nothing asks, the line says that each look is recorded and leaves a notice", /each look is recorded and leaves a notice/.test(await page.textContent("#pass-state")));
    await show();
    check("looked up: no question, and it says that it hides", !(await page.$(CF)) && (await page.textContent("#pass-hides")) === "Hides in 60 seconds.");
    await vis("hidden");
    check("the window or the tab is left: gone at once", await gone() && (await page.textContent("#pass-show")) === "Show passcode");
    await vis("visible"); check("coming back does not bring it back", await gone());
    await show(); await page.click("#panel-close"); check("the card closed: gone", await gone());
    await openCard(page, "Zz Rita Rep"); await show(); await openCard(page, "Zz Lena Lead"); check("another person: gone", await gone());
    await page.goBack(); await page.waitForFunction((h) => location.hash === h, hash); check("and Back to the card does not bring it back", await gone());
    await show(); await page.click("#tab-devices"); await page.waitForSelector("#devices"); check("another screen: gone", await gone());
    await page.goBack(); await page.waitForFunction((h) => location.hash === h, hash); check("Back to the card from another screen: still gone", await gone());
    // something typed: the way out asks first, and the code is gone while it asks
    for (const [name, how] of [["Back", () => page.goBack().catch(() => {})], ["a tab", () => page.click("#tab-rights")], ["Lock", () => page.click("header.kit-head [data-part=lock]")], ["Close", () => page.click("#panel-close")]]) {
      await page.fill("#p-role", "Zz typed"); await show(); await how(); await page.waitForSelector(CF);
      check("something typed, " + name + ": gone while the question stands", await gone()); await no(page);
    }
    await page.fill("#p-role", "Sales Rep");
    // the answer comes when the window is left already
    mock.delay.show_passcode = 300; await page.click("#pass-show"); await page.waitForTimeout(60); await vis("hidden"); await page.waitForTimeout(500);
    check("an answer that comes when nobody looks is not shown", await gone()); await vis("visible"); check("nor later", await gone()); delete mock.delay.show_passcode;
    // a minute
    await page.clock.install(); await show(); await page.clock.runFor(50000);
    check("after 50 seconds it still stands", (await page.textContent("#pass-out")) === "opal4821");
    await page.clock.runFor(11000); check("after a minute it has gone by itself", await gone() && (await page.textContent("#pass-show")) === "Show passcode");
    await show(); await page.clock.runFor(30000); await page.click("#pass-show"); await show(); await page.clock.runFor(45000);
    check("hidden and shown again: a minute of its own", (await page.textContent("#pass-out")) === "opal4821"); await page.clock.runFor(16000); check("and gone after it", await gone());
    check("code hides: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // A new passcode of somebody else stays until it is closed by hand, but for Lock and the page going away.
  await run("new code stays", async () => {
    const issue = async (page) => { await openCard(page, "Zz Rita Rep"); await openCard(page, "Zz Lena Lead"); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); return page.textContent("#code-out"); };
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    let code = await issue(page);
    check("a new passcode: the focus is on its button, Tab stays in the box", (await page.evaluate(() => document.activeElement.id)) === "code-ok" && await (async () => { for (let i = 0; i < 4; i++) { await page.keyboard.press("Tab"); if (!(await page.evaluate(() => !!document.activeElement.closest("#code-dialog")))) return false; } return true; })());
    await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { get: () => "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
    await page.clock.install(); await page.clock.runFor(130000);
    check("a new passcode: it stays when the window is left and after two minutes", (await page.textContent("#code-out")) === code);
    await page.goBack().catch(() => {}); await page.waitForTimeout(80).catch(() => {});
    check("a new passcode: Back does not take it", (await page.textContent("#code-out")) === code);
    await page.click("#code-ok"); check("a new passcode: closed by hand, gone", !(await page.content()).includes(code));
    check("a new passcode: no script errors", errors.length === 0, errors);
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }));
    code = await issue(page); await page.evaluate(() => lockNow());
    check("a new passcode: Lock takes it", !(await page.$("#code-dialog")) && !(await page.content()).includes(code));
    await ctx.close();
  });

  // The page the browser keeps for Back (A13): nothing of people or codes in it; the sign-in is asked again before anything is drawn.
  await run("kept page", async () => {
    for (const [name, prep] of [["a passcode looked up", async (page) => { await openCard(page, "Zz Rita Rep"); await page.click("#pass-show"); await page.waitForSelector("#pass-out"); return "opal4821"; }],
      ["a new passcode", async (page) => { await openCard(page, "Zz Lena Lead"); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); return page.textContent("#code-out"); }],
      ["one's own new passcode", async (page) => { await openCard(page, "Zz Tessa Boss"); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); return page.textContent("#code-out"); }]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }), code = await prep(page);
      const left = await page.evaluate((c) => { window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
        const html = document.documentElement.outerHTML, s = JSON.stringify(S); return { people: /Zz (Rita|Lena|Tessa)/.test(document.body.innerText) || /Zz (Rita|Lena)/.test(s), code: html.includes(c) || s.includes(c), app: document.querySelector("#app").children.length }; }, code);
      check("the page is left, " + name + ": no person, no card and no code stays in it", !left.people && !left.code && left.app === 0, left);
      // locked meanwhile in another tool: Back shows nothing and hands over
      mock.expire();
      await page.addInitScript(() => { window.__drew = false; new MutationObserver(() => { if (document.querySelector(".person, #person-panel")) window.__drew = true; }).observe(document, { childList: true, subtree: true }); });
      await page.evaluate(() => { window.__old = 1; window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); }).catch(() => {});
      await page.waitForFunction(() => !window.__old && (window.__gates || []).length > 0);
      check("Back after a lock elsewhere, " + name + ": the sign-in is asked first, nobody was drawn", !(await page.evaluate(() => window.__drew)) && !(await page.content()).includes(code));
      check("kept page, " + name + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
    // still signed in: the page is read anew
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }); await openCard(page, "Zz Rita Rep");
    await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })); window.__old = 1; window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); }).catch(() => {});
    await page.waitForFunction(() => !window.__old && document.querySelector("#panel-title"));
    check("Back while still signed in: the same card, read again", (await page.textContent("#panel-title")) === "Zz Rita Rep");
    check("kept page, signed in: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // Another administrator's passcode: not offered, only replaced. One's own can be looked up.
  await run("an administrator's code", async () => {
    for (const lang of ["en", "ru"]) {
      mock.reset(); for (const n of ["Zz Peter Peek", "Zz Tessa Boss"]) { person(n).passcode = "viewable"; person(n).passcode_set_at = "2031-03-02T09:00:00Z"; mock.codes[person(n).person_id] = "zinc0" + (n.length + 100); }
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { keep: true, lang });
      await openCard(page, "Zz Peter Peek");
      const st = await page.textContent("#pass-state");
      check(lang + " another administrator: no Show passcode, New passcode is there, one line says why", !(await page.$("#pass-show")) && !!(await page.$("#pass-new")) && (lang === "ru" ? /Код администратора видит только он сам/ : /An administrator's passcode is shown to nobody else/).test(st), st);
      check(lang + " another administrator: nothing on the card says it can be looked up", !/can be looked up|можно посмотреть/i.test(await page.textContent("#person-panel")));
      await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog");
      const note = await page.textContent("#code-note");
      check(lang + " another administrator's new passcode: the box does not promise a second look", (lang === "ru" ? /Позже посмотреть его нельзя/ : /It cannot be looked up later/).test(note), note);
      await page.click("#code-ok"); check(lang + " and the card still offers no look", !(await page.$("#pass-show")));
      await openCard(page, "Zz Tessa Boss");
      check(lang + " one's own can be looked up", !!(await page.$("#pass-show")));
      // the right was taken away and no new passcode issued: only the service knows; its refusal stands on the card
      person("Zz Peter Peek").rights.can_manage_access = true;
      mock.handle({ action: "set_right", token: mock.signIn("demo").token, person_id: person("Zz Peter Peek").person_id, right: "can_manage_access", on: false });
      await page.click("#refresh"); await page.waitForFunction(() => !S.snap.busy); await openCard(page, "Zz Peter Peek");
      await page.click("#pass-show"); await page.waitForFunction(() => document.querySelector("#toast-stay"));
      check(lang + " once an administrator: the service refuses, and the card says it from then on", !(await page.$("#pass-out")) && !(await page.$("#pass-show")) && !!(await page.$("#pass-new")));
      check(lang + " an administrator's code: no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("no code on paper", async () => {
    const { ctx, page } = await setup(browser, { width: 1280, height: 900 }), seen = (sel) => page.$$eval(sel, (ns) => ns.filter((n) => n.getClientRects().length).length);
    await openCard(page, "Zz Rita Rep"); await page.click("#pass-show"); await page.waitForSelector("#pass-out");
    await page.emulateMedia({ media: "print" });
    check("on paper: no card, no passcode", (await seen(".code")) === 0 && (await seen("#person-panel")) === 0 && (await seen("#pass-hides")) === 0);
    await page.emulateMedia({ media: "screen" }); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); await page.emulateMedia({ media: "print" });
    check("on paper: nor the box with a new one", (await seen(".code")) === 0 && (await seen("#code-dialog")) === 0);
    await ctx.close();
  });

  // U1-4: one's own new passcode. The box closes only on purpose; a lost or unreadable answer is said, never retried.
  // An answer that comes while a dialog of the kit is open (6.2, GPT review P1, P2), by touch.
  await run("late passcode", async () => {
    const top = (page, sel) => page.evaluate((sel) => {
      const b = document.querySelector(sel); if (!b) return "not there";
      const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return b.closest("[inert]") ? "inert" : at === b || b.contains(at) ? "itself" : at ? at.id || at.className || at.tagName : "nothing"; }, sel);
    const usable = (page) => page.evaluate(() => [...document.querySelectorAll("body > .modal-wrap, body > .kit-dlg-wrap, body > .panel-wrap, body > #app")].filter((n) => !n.inert).map((n) => n.id || n.className).join());
    const help = async (page) => { await page.tap(".kit-burger"); await page.waitForSelector("#kit-menu"); await page.tap('[data-kit-key="help"]'); await page.waitForSelector(".kit-dlg"); };
    const issue = async (page, name) => { await openCard(page, name); mock.delay.new_passcode = 1500; await page.tap("#pass-new"); await yes(page); await page.waitForSelector(CF, { state: "detached" }); await page.tap("#panel-close"); };
    for (const vp of [{ width: 390, height: 844 }, { width: 1024, height: 768 }]) for (const over of ["Help", "the menu"]) {
      const L = "late own passcode over " + over + " " + vp.width + ": ";
      const { ctx, page, errors } = await setup(browser, vp, { touch: true });
      await issue(page, "Zz Tessa Boss");
      if (over === "Help") await help(page); else { await page.tap(".kit-burger"); await page.waitForSelector("#kit-menu"); }
      await page.waitForSelector("#code-dialog"); delete mock.delay.new_passcode;
      await page.waitForTimeout(100);
      check(L + "the box is on top and its button can be pressed", (await top(page, "#code-ok")) === "itself" && (await top(page, "#code-out")) === "itself", [await top(page, "#code-ok"), await top(page, "#code-out")]);
      check(L + "it is the one usable layer: " + over + " is gone, the page stays shut", (await usable(page)) === "code-dialog" && !(await page.$(".kit-dlg, #kit-menu")), await usable(page));
      await page.evaluate(() => renderAll());
      check(L + "a redraw behind it does not free the page", (await usable(page)) === "code-dialog", await usable(page));
      const code = await page.textContent("#code-out");
      check(L + "the passcode can be read", /^[a-z]+\d{4}$/.test(code) && !(await gates(page)).length, code);
      await page.tap("#code-ok", { timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(100);
      check(L + "its button hands over to the sign-in", (await gates(page)).join() === "access" && !(await page.$("#code-dialog")), await gates(page));
      check(L + "no script errors", errors.length === 0, errors);
      await ctx.close();
    }
    // the box for another person, and "the answer was lost" for one's own: under Help until it is closed, then usable
    for (const [name, who, id, press, lost] of [["another's passcode", "Zz Lena Lead", "code-dialog", "#code-ok", null], ["own answer lost", "Zz Tessa Boss", "pass-unknown", "#pass-unknown-ok", "garble"]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { touch: true });
      if (lost) mock.lost.new_passcode = lost;
      await issue(page, who); await help(page);
      await page.waitForSelector("#" + id, { state: "attached" }); delete mock.delay.new_passcode; await page.waitForTimeout(100);
      check("late box, " + name + ": Help stays on top, the one usable layer", (await usable(page)) === "kit-dlg-wrap" && (await top(page, ".kit-dlg .btn")) === "itself", [await usable(page), await top(page, ".kit-dlg .btn")]);
      await page.tap(".kit-dlg .btn"); await page.waitForSelector(".kit-dlg", { state: "detached" });
      check("late box, " + name + ": Help closed, its button works", (await top(page, press)) === "itself", await top(page, press));
      if (lost) check("late box, " + name + ": the focus is on its button", await page.waitForFunction((s) => document.activeElement === document.querySelector(s), press, { timeout: 1000 }).then(() => true, () => false));   // a frame after Help is gone (kitDlgAfter's timer)
      await page.tap(press); await page.waitForSelector("#" + id, { state: "detached" });
      check("late box, " + name + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    }
  });

  await run("own passcode box", async () => {
    const OWN_CF = { en: "Your current passcode stops working at once and you are signed out everywhere. Note the new one before you close the next box.",
      ru: "Ваш текущий код сразу перестанет работать, и вы выйдете из системы везде. Запишите новый код, прежде чем закрыть следующее окно." };
    const BACK = { en: "I have noted it. Back to sign-in", ru: "Код записан. Вернуться ко входу" };
    const UNSURE = { en: "The change may have gone through. Your old passcode may no longer work. If you cannot sign in, use the administrator recovery steps.",
      ru: "Код мог уже смениться. Ваш прежний код может больше не работать. Если не получается войти, воспользуйтесь шагами восстановления администратора." };
    const inBox = (page) => page.evaluate(() => { const d = document.querySelector("#code-dialog"); return !!d && d.contains(document.activeElement); });
    const focusId = (page) => page.evaluate(() => document.activeElement && document.activeElement.id);
    // nothing of the code anywhere: the page, the script's state, either storage
    const traceless = (page, code) => page.evaluate((c) => !document.documentElement.outerHTML.includes(c) && !JSON.stringify(typeof S === "undefined" ? {} : S).includes(c)
      && ![localStorage, sessionStorage].some((st) => Object.keys(st).some((k) => String(st.getItem(k)).includes(c))), code);
    const openOwn = async (page) => { await openCard(page, "Zz Tessa Boss"); await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog"); return page.textContent("#code-out"); };

    for (const lang of ["en", "ru"]) {
      const ru = lang === "ru";
      let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang });
      // the confirm before the change, for one's own code
      await openCard(page, "Zz Tessa Boss");
      await page.click("#pass-new");
      let i = await cfInfo(page);
      check(lang + " own confirm: it says you are signed out and must note the new one", i.text.includes(OWN_CF[lang]) && !i.text.includes(ru ? "сотрудник выйдет" : "they are signed out"), i.text);
      await no(page);
      check(lang + " own confirm: Cancel changes nothing and frees the button", callsOf("new_passcode").length === 0 && await page.isEnabled("#pass-new"));
      await page.click("#panel-close");
      // someone else's confirm keeps its words
      await openCard(page, "Zz Lena Lead");
      await page.click("#pass-new");
      i = await cfInfo(page);
      check(lang + " other's confirm: unchanged", i.text.includes(ru ? "Текущий код сразу перестанет работать, сотрудник выйдет из системы везде." : "The current passcode stops working at once and they are signed out everywhere.") && !i.text.includes(OWN_CF[lang]), i.text);
      await no(page);
      await page.click("#panel-close");
      // the own box
      const code = await openOwn(page);
      const b = await page.evaluate(() => { const k = document.querySelector("#code-ok"), r = k.getBoundingClientRect(); return { text: k.textContent, h: r.height, w: r.width, fits: r.right <= innerWidth }; });
      check(lang + " own box: no ×, one button with its words, at least 44 px", !(await page.$("#code-dialog-close")) && b.text === BACK[lang] && b.h >= 44 && b.fits && (await page.$$("#code-dialog .modal-foot button")).length === 1, b);
      check(lang + " own box: focus starts on the button", (await focusId(page)) === "code-ok");
      await page.mouse.click(10, 10);                                 // the scrim
      await page.waitForTimeout(150);
      check(lang + " own box: a tap on the scrim does nothing, focus stays on the button", !!(await page.$("#code-dialog")) && !(await gates(page)).length && (await focusId(page)) === "code-ok", await focusId(page));
      // the rest of the page is out of reach: every other child of body inert and hidden from screen readers
      const rest = await page.evaluate(() => [...document.body.children].filter((n) => n.id !== "code-dialog" && !["SCRIPT", "STYLE", "TEMPLATE"].includes(n.tagName))
        .filter((n) => !n.inert || n.getAttribute("aria-hidden") !== "true").map((n) => n.id || n.className || n.tagName));
      check(lang + " own box: everything else on the page is inert and hidden", rest.length === 0, rest);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
      check(lang + " own box: Escape does nothing, and the panel behind stays", !!(await page.$("#code-dialog")) && !!(await page.$("#person-panel")) && !(await gates(page)).length);
      let stays = true;
      for (let n = 0; n < 5; n++) { await page.keyboard.press("Tab"); stays = stays && await inBox(page); }
      for (let n = 0; n < 5; n++) { await page.keyboard.press("Shift+Tab"); stays = stays && await inBox(page); }
      check(lang + " own box: Tab and Shift+Tab stay in the box", stays);
      await page.evaluate(() => document.querySelector("#p-role") && document.querySelector("#p-role").focus());
      check(lang + " own box: focus cannot be put behind it", await inBox(page));
      check(lang + " own box: the page asked the server for nothing more", callsOf("new_passcode").length === 1 && !(await gates(page)).length);
      await page.focus("#code-ok");
      await page.keyboard.press("Enter");
      await handedOver(page);
      check(lang + " own box: Enter on the button locks and hands over, with the passcode flag", (await gates(page)).join() === "access" && (await page.evaluate(() => window.__whys)).join() === "passcode" && !(await page.$("#code-dialog")));
      check(lang + " own box: nothing of the code is left on the page or in storage", await traceless(page, code));
      check(lang + " own box: no script errors", errors.length === 0, errors);
      await ctx.close();
      // Space, on a phone
      ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { lang, touch: true }));
      const code2 = await openOwn(page);
      const fits = await page.evaluate(() => { const k = document.querySelector("#code-ok").getBoundingClientRect(); return k.right <= innerWidth && k.height >= 44 && document.documentElement.scrollWidth <= innerWidth + 1; });
      check(lang + " own box (phone): the button fits and is tall enough", fits);
      await page.keyboard.press("Space");
      await handedOver(page);
      check(lang + " own box: Space on the button locks too", (await gates(page)).join() === "access" && await traceless(page, code2));
      await ctx.close();
      // a change that went through, its answer lost, then one whose answer cannot be read
      for (const how of ["drop", "garble", "504"]) {
        ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { lang }));
        await openCard(page, "Zz Tessa Boss");
        const before = mock.codes[person("Zz Tessa Boss").person_id];
        mock.lost.new_passcode = how;
        await page.click("#pass-new"); await yes(page);
        await page.waitForSelector("#pass-unknown");
        await page.waitForTimeout(300);
        const txt = await page.textContent("#pass-unknown");
        const now = mock.codes[person("Zz Tessa Boss").person_id];
        check(lang + " own, answer " + how + ": the page says the change may have gone through and what to do", txt.includes(UNSURE[lang]), txt);
        check(lang + " own, answer " + how + ": no code is shown and none is issued again", !!now && now !== before && callsOf("new_passcode").length === 1 && !(await page.$("#code-dialog")) && !(await page.content()).includes(now));
        await page.click("#pass-unknown .modal-foot button");
        await page.waitForTimeout(300);
        check(lang + " own, answer " + how + ": closing it issues nothing", callsOf("new_passcode").length === 1 && !(await page.$("#pass-unknown")));
        check(lang + " own, answer " + how + ": no script errors", errors.length === 0, errors);
        await ctx.close();
      }
    }

    // a second press while the change is running
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await openCard(page, "Zz Lena Lead");
    mock.delay.new_passcode = 600;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    check("busy: the button is off while the change is running", await page.isDisabled("#pass-new"));
    await page.evaluate(() => { newPasscode(); document.querySelector("#pass-new").click(); });
    await page.waitForTimeout(150);
    check("busy: a second press asks nothing and sends nothing", !(await page.$(CF)) && callsOf("new_passcode").length === 1);
    await page.waitForSelector("#code-dialog");
    delete mock.delay.new_passcode;
    check("busy: one passcode issued", callsOf("new_passcode").length === 1);
    // another person's box still closes as today: × here, then the scrim, then Escape
    await page.click("#code-dialog-close");
    check("other's box: the × closes it, the page stays", !(await page.$("#code-dialog")) && !(await gates(page)).length && !!(await page.$("#person-panel")) && await page.isEnabled("#pass-new"));
    await page.click("#pass-new"); await yes(page); await page.waitForSelector("#code-dialog");
    check("other's box: the button still reads Close", (await page.textContent("#code-ok")) === "Close");
    await page.click("#code-dialog .modal-scrim", { position: { x: 5, y: 5 } });
    check("other's box: the scrim closes it, the page stays", !(await page.$("#code-dialog")) && !(await gates(page)).length);
    // someone else's answer lost: said, the card is read again, nothing issued by itself
    mock.lost.new_passcode = "garble";
    await page.click("#pass-new"); await yes(page);
    await page.waitForSelector("#pass-unseen");
    check("other's answer unreadable: read again, the card says that nobody has seen it, no box, nothing issued again", /nobody has seen it/.test(await page.textContent("#pass-unseen")) && !(await page.$("#code-dialog")) && callsOf("new_passcode").length === 3 && await page.isEnabled("#pass-new"), await toastText(page));
    check("busy: no script errors", errors.length === 0, errors);
    await ctx.close();

    // Close, and a second press, while the change is running
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Lena Lead");
    mock.delay.new_passcode = 800;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.click("#panel-close");
    await page.waitForTimeout(60);
    check("busy, the card closed meanwhile: it waits for the passcode and says so, the button is still off", !!(await page.$("#person-panel")) && (await toastText(page)) === "Still saving…" && await page.isDisabled("#pass-new"));
    await page.evaluate(() => { newPasscode(); document.querySelector("#pass-new").click(); });
    await page.waitForTimeout(150);
    check("busy, Close pressed: a second press asks nothing and sends nothing", !(await page.$(CF)) && callsOf("new_passcode").length === 1);
    await page.waitForSelector("#code-dialog");
    delete mock.delay.new_passcode;
    check("busy, Close pressed: one passcode issued, the button is on again", callsOf("new_passcode").length === 1 && await page.isEnabled("#pass-new"));
    await page.click("#code-dialog-close");
    // someone else's answer lost on the way, and the reading after it too: the connection is said, and that the change may have gone through
    mock.lost.new_passcode = mock.lost.snapshot = "drop";
    await page.click("#pass-new"); await yes(page);
    await page.waitForFunction(() => document.querySelector("#toast-stay"));
    const lostSaid = await toastText(page);
    check("other's answer lost: the connection, and that the change may have gone through", /No connection/.test(lostSaid) && lostSaid.includes("The change may have gone through. Look at their card before you issue another.") && !(await page.$("#code-dialog")) && callsOf("new_passcode").length === 2 && await page.isEnabled("#pass-new"), lostSaid);
    check("busy, Close pressed: no script errors", errors.length === 0, errors);
    await ctx.close();

    // the idle lock while the own box is open (an iPad)
    ({ ctx, page, errors } = await setup(browser, { width: 820, height: 1180 }, { touch: true, now: "2031-03-03T06:00:00Z" }));
    let code = await openOwn(page);
    await page.clock.setFixedTime(new Date("2031-03-03T06:16:00Z"));
    await page.evaluate(() => idleCheck());
    await handedOver(page);
    check("idle: the idle lock closes the own box and hands over", !(await page.$("#code-dialog")) && (await gates(page)).join() === "access" && await traceless(page, code));
    const after = await page.evaluate(() => ({ app: document.querySelector("#app").inert, others: [...document.body.children].filter((n) => n.id !== "app" && n.inert).map((n) => n.id || n.className || n.tagName) }));
    check("idle: the locked page stays inert behind, everything else is given back", after.app === true && after.others.length === 0, after);
    check("idle: a scroll counts as being here", await page.evaluate(() => { lastActive = 0; document.body.dispatchEvent(new Event("scroll")); return lastActive > 0; }));
    await ctx.close();

    // a late answer: after a lock, and after another sign-in in the same page
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Tessa Boss");
    mock.delay.new_passcode = 500;
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.evaluate(() => lockNow());
    await page.waitForTimeout(800);
    let late = mock.codes[person("Zz Tessa Boss").person_id];
    check("late own answer after Lock: nothing shown, nothing said, nothing kept", !(await page.$("#code-dialog")) && !(await page.$("#pass-unknown")) && await traceless(page, late));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await openCard(page, "Zz Tessa Boss");
    mock.delay.new_passcode = 500;
    mock.lost.new_passcode = "drop";
    await page.click("#pass-new"); await yes(page);
    await page.waitForTimeout(100);
    await page.evaluate((t) => { S.token = t; }, mock.signIn("nolog").token);   // signed in afresh while the answer was on its way
    await page.waitForTimeout(800);
    delete mock.delay.new_passcode;
    check("late lost answer after another sign-in: not said to the new session", !(await page.$("#pass-unknown")) && !(await page.$("#code-dialog")));
    await ctx.close();

    // with the single sign-in on: a lock in another tab, and the shared idle check, close the own box
    let h = await setupHub(browser, { width: 1280, height: 800 });
    code = await openOwn(h.page);
    // the dead session is not asked after while the code is on show: a touch would answer 401 and take the box away
    await h.page.evaluate(() => { localStorage.setItem("delardi_last_touch", String(Date.now() - 6 * 60000)); kitHubTouchAt = 0; kitHubTick = 0; });
    await h.page.click("#code-dialog .modal-body", { position: { x: 5, y: 5 } });
    await h.page.waitForTimeout(300);
    check("hub: a touch of the box does not ask the server after the ended session", !h.hub.includes("touch") && !!(await h.page.$("#code-dialog")), h.hub);
    const other = await h.ctx.newPage();
    await other.goto(HOME + "blank.html");
    await other.evaluate(() => localStorage.removeItem("delardi_session"));     // locked in another tab
    await h.page.waitForFunction(() => !document.querySelector("#code-dialog"));
    check("hub: a lock in another tab closes the own box, nothing of the code left", h.homes.length > 0 && await traceless(h.page, code) && await h.page.evaluate(() => S.locked && S.token === null), h.homes);
    check("hub: no script errors", h.errors.length === 0, h.errors);
    await h.ctx.close();
    h = await setupHub(browser, { width: 1280, height: 800 });
    code = await openOwn(h.page);
    await h.page.evaluate(() => { localStorage.setItem("delardi_last_active", String(Date.now() - 31 * 60000)); kitHubIdleCheck(); });
    await h.page.waitForFunction(() => !document.querySelector("#code-dialog"));
    check("hub: the shared idle lock closes the own box, nothing of the code left", h.homes.some((u) => /why=idle/.test(u)) && await traceless(h.page, code), h.homes);
    await h.ctx.close();
  });
};
