// The Task tracker's checks: the way in and out, the bar, the menu, the languages, the sizes, the season. (node qa/test.js base)
const {
  fs, path, mock, API, BUILT, yes, no, check, setup, login, gates, handedOver, loaded, noHScroll, titles, go, barParts,
  barTitle, openMenu, closeMenu, chooseLang, shot, reading, edit, taskOf } = require("./lib");

module.exports = async (run, browser) => {
  await run("gate", async () => {
    const out = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("gate: nothing behind a missing session, and the page hands over to the home page's sign-in", (await out.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(out.page)).join() === "tasks");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await out.page.$("#gate")) && !(await out.page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await out.ctx.close();
    const none = await setup(browser, { width: 1024, height: 768 }, { pass: "none", login: false });
    await login(none.page, "none");
    await none.page.waitForFunction(() => (window.__gates || []).length > 0);
    check("gate: a login with no ribbon is sent to the home page, which tells it", (await none.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(none.page)).join() === "tasks");
    await none.ctx.close();
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
    check("gate: the tracker opens on My tasks", (await page.textContent("h1.title")) === "My tasks" && (await page.getAttribute("#tab-my", "aria-current")) === "page");
    check("gate: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("gate: 1024 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("gate: the header names the tool (full name at 1024 px) and the person", (await barTitle(page)) === "Task Manager" && (await page.textContent("header.kit-head [data-part=person]")) === "Zz Tessa Boss");
    check("gate: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    check("gate: the tab title and the nav are the full name", await page.title() === "Delardi Task Manager" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Task Manager");
    await openMenu(page);
    check("gate: the menu lists the registry's tools, Tasks as the current one", await page.evaluate(() => { const c = document.querySelector("#kit-menu [data-part=tools] [aria-current=page]"); return !!c && c.textContent === "Tasks" && [...document.querySelectorAll("#kit-menu [data-part=tools] li")].map((l) => l.textContent.trim()).join() === "Registry,Inventory,CRM,Catalogue,Tasks,Performance,Labels,Access"; }));
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    const tabsNow = () => page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.getAttribute("href")).join());
    check("gate: the menu's sections are the tabs, My tasks current", /^My tasks( \(\d+\))?=#\/my\*,Team=#\/team,Done=#\/done,Archive=#\/archive$/.test(await secs()) &&
      (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.getAttribute("href")).join())) === (await tabsNow()), await secs() + " / " + await tabsNow());
    await page.click("#kit-menu [data-part=sections] a[href='#/team']");
    await page.waitForFunction(() => location.hash === "#/team");
    await openMenu(page);
    check("gate: a section chosen in the menu is shown, and marked next time", /Team=#\/team\*/.test(await secs()) && (await page.getAttribute("#tab-team", "aria-current")) === "page", await secs());
    await closeMenu(page);
    await page.evaluate(() => { location.hash = "#/my"; });
    await page.waitForFunction(() => (document.querySelector("h1.title") || {}).textContent === "My tasks");
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("gate: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(150);
    check("gate: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("gate: the short name on a phone (390 px)", (await barTitle(page)) === "Tasks");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`gate: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(150);
    await page.evaluate(() => setLang("ru"));
    check("gate: Russian, Менеджер задач in the bar and the tab", (await barTitle(page)) === "Менеджер задач" && await page.title() === "Delardi Менеджер задач", await page.title());
    await page.evaluate(() => setLang("en"));
    await openMenu(page);
    await page.evaluate(() => lockDown());
    check("gate: lock closes the menu and takes it out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    check("gate: no requests leave for anywhere but the API", foreign.length === 0, foreign);
    check("gate: no script errors", errors.length === 0, errors);
    await shot(page, "t01-my-desktop");
    await ctx.close();
  });

  // ---- the suggestions inbox is gone (the database has none since 20261218), and so is the old modal's styling
  await run("no inbox", async () => {
    const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
    // the page's own scripts and styles, all of them
    const page_src = ["", "css"].flatMap((d) => fs.readdirSync(path.join(__dirname, "..", d)).filter((f) => /\.(js|css|html)$/.test(f)).map((f) => src(path.join(d, f)))).join("\n"), api_src = src(path.join("api", "index.ts"));
    check("no inbox: the page's source does not name it", !/inbox|suggestions drafted|\.sug\b|sug-act/i.test(page_src));
    check("no inbox: the service has no inbox action and calls no inbox function", !/inbox/i.test(api_src) && /action === "archived"/.test(api_src) && /call\("tsk_archived", \{ p_user: name \}\)/.test(api_src));
    check("no inbox: the old modal's styles and selector are gone, the panel's stay", !/modal-wrap/.test(page_src) && /#task-panel/.test(src("app.js")) && /#task-panel \{/.test(src("css/task.css")));
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 });
    await page.click("#ribbon-switch [data-ribbon=backoffice]");
    check("no inbox: no Inbox tab on Backoffice, for the login that had it", !(await page.$("#tab-inbox")) && !/Inbox/.test(await page.textContent(".kit-tabs")));
    await go(page, "#/inbox");
    check("no inbox: its old address shows My tasks", (await page.textContent("h1.title")) === "My tasks" && !(await page.$("#screen-inbox")));
    check("no inbox: the page keeps no inbox state and calls no inbox action", await page.evaluate(() => !("inbox" in S)) && !mock.calls.some((c) => /inbox/.test(c.action)));
    const refused = await page.evaluate(() => api("inbox").then(() => "answered", (e) => e.status));
    check("no inbox: the stand-in service does not know the action", refused === 400, refused);
    check("no inbox: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", lang: "ru" });
    check("ru: the screen, tabs and groups are in Russian", (await page.textContent("h1.title")) === "Мои задачи" && /Команда/.test(await page.textContent("#tab-team")) && /Просрочено/.test(await page.textContent("h2[data-group=overdue]")));
    const meta = await page.textContent("ul[data-group=overdue] .task-meta");
    check("ru: a row reads in Russian, with Russian plurals", /Высокий/.test(meta) && /1 из 2/.test(meta) && /1 комментарий/.test(meta), meta);
    await page.click("#new-task"); await page.waitForSelector("#task-form");
    check("ru: the form and its scopes are in Russian", JSON.stringify(await page.$$eval("#t-scope option", (os) => os.map((o) => o.textContent))) === JSON.stringify(["Операции", "CRM", "Бренды", "Сервис", "Продажи"])
      && (await page.textContent("#panel-save")) === "Добавить задачу");
    await page.click("#panel-save");
    check("ru: its refusals too", (await page.textContent("#t-title-err")) === "Укажите название задачи.");
    await page.click("#panel-close");
    await chooseLang(page, "en");
    check("ru: switching back to English redraws the screen", (await page.textContent("h1.title")) === "My tasks");
    check("russian: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  for (const [w, h, label] of [[390, 780, "phone 390"], [360, 720, "phone 360"], [820, 1180, "iPad portrait"], [1024, 768, "iPad landscape"]]) {
    await run("layout " + label, async () => {
      const phone = w < 600;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true });
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44); }).map((x) => (x.textContent || x.id || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *, #task-panel *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      check(label + ": My tasks does not scroll sideways", await noHScroll(page));
      check(label + ": everything to tap on My tasks is 44 px", (await small("#app button, #app a.kit-tab, #app .task-open")).length === 0, await small("#app button, #app a.kit-tab, #app .task-open"));
      check(label + ": no text under 11 px", (await tiny()).length === 0, await tiny());
      if (phone) {
        check(label + ": the header is one slim row with a menu button", (await barParts(page)) === "brand,title,burger" && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
        check(label + ": the ribbon switch stands in the head of the list, with New task across its width", await page.$eval(".page-head .page-tools:has(.ribbon-switch):has(#new-task)", (n) => n.getBoundingClientRect().width > window.innerWidth * 0.8));
        await openMenu(page);
        check(label + ": the menu holds the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
          /Zz Tessa Boss/.test(await page.textContent("#kit-menu [data-part=person]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")));
        await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);
        check(label + ": the menu is a panel from the right edge and the header keeps its height", await page.$eval("#kit-menu .kit-shell-panel", (m) => { const r = m.getBoundingClientRect(); return r.left >= window.innerWidth * 0.1 && r.top === 0 && Math.round(r.bottom) === window.innerHeight; })
          && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
        check(label + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, await small("#kit-menu button, #kit-menu a"));
        await page.click('#kit-menu [data-kit-key="close"]');
        check(label + ": its close button closes it", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      } else {
        check(label + ": the header holds wordmark, rule, full name, " + (w >= 900 ? "person, " : "") + "Lock and the burger", (await barParts(page)) === (w >= 900 ? "brand,rule,title,person,lock,burger" : "brand,rule,title,lock,burger") &&
          (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56, await barParts(page));
      }
      await go(page, "#/team");
      check(label + ": Team does not scroll sideways", await noHScroll(page));
      check(label + ": Team stacks the scopes as lists", await page.evaluate(() => { const c = [...document.querySelectorAll(".col")].map((x) => x.getBoundingClientRect()); return c.every((r, i) => i === 0 || r.top > c[i - 1].top); }));
      check(label + ": Team's filters and buttons are 44 px", (await small("#screen-team select, #screen-team input, #screen-team button")).length === 0, await small("#screen-team select, #screen-team input, #screen-team button"));
      await shot(page, "t10-team-" + w);
      await page.click(".task:has-text('Call back about the ring') .task-open"); await reading(page, "Call back about the ring size");
      for (const how of ["read", "in the form"]) {
        if (how !== "read") await edit(page);
        check(label + ": the task panel fits the screen, " + how, await page.$eval("#task-panel", (n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 && n.scrollWidth <= n.clientWidth + 1; }));
        check(label + ": everything to tap in the panel is 44 px, " + how, (await small("#task-panel button, #task-panel a, #task-panel input:not([type=checkbox]), #task-panel select, #task-panel textarea, #task-panel .step-l")).length === 0,
          await small("#task-panel button, #task-panel a, #task-panel input:not([type=checkbox]), #task-panel select, #task-panel textarea, #task-panel .step-l"));
        check(label + ": no text under 11 px in the panel, " + how, (await tiny()).length === 0, await tiny());
        await shot(page, "t11-panel-" + w + (how === "read" ? "" : "-form"));
      }
      await page.click("#panel-close");
      await go(page, "#/my");
      await shot(page, "t12-my-" + w);
      check(label + ": no script errors", errors.length === 0, errors);
      await ctx.close();
    });
  }

  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" });
    await loaded(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("tasks: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=tasks", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }, { pass: "rep" }));
    await loaded(page);
    await page.evaluate(() => { history.replaceState(null, "", "#/piece/zz1"); lockDown(); });
    await handedOver(page);
    check("tasks: the idle lock and a refused session keep the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=tasks#at=%23%2Fpiece%2Fzz1", await page.evaluate(() => window.__targets));
    await ctx.close();
  });

  await run("session", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "rep" });
    await page.click("ul[data-group=overdue] .task-open"); await reading(page);
    await page.evaluate(() => lockNow());            // the idle lock, or a lock from another tab: the panel is open at that moment
    check("lock: the page hands over to the home page", (await gates(page)).join() === "tasks");
    check("lock: nothing of the tasks stays on screen or in memory", (await page.$eval("#app", (a) => a.children.length)) === 0 && !(await page.$("#task-panel")) && await page.evaluate(() => S.doc === null && S.panel === null && S.token === null));
    await login(page, "rep"); await loaded(page);
    await reading(page); await page.click("#panel-close"); await page.waitForSelector("#task-panel", { state: "detached" });      // its address opened it again
    mock.expire();
    await page.click("ul[data-group=today] .quick");
    await page.waitForFunction(() => (window.__gates || []).length > 0);
    check("session: an expired session ends at the home page's sign-in, nothing left behind", (await gates(page)).join() === "tasks" && (await page.$eval("#app", (a) => a.children.length)) === 0 && await page.evaluate(() => S.token === null));
    check("session: no script errors", errors.length === 0, errors);
    await ctx.close();
    // a right taken away mid-session
    const r = await setup(browser, { width: 1024, height: 768 }, { pass: "fresh" });
    mock.revoke("fresh");
    await r.page.reload();
    await r.page.waitForFunction(() => (window.__gates || []).length > 0);
    check("session: a login that lost its ribbons is locked out and handed to the home page, which tells it", (await gates(r.page)).join() === "tasks" && (await r.page.$eval("#app", (a) => a.children.length)) === 0);
    mock.restore("fresh", true, false);
    await r.ctx.close();
    // …and the same when it happens between two taps, with a task open
    for (const act of ["quick", "comment", "save"]) {
      mock.reset();
      const q = await setup(browser, { width: 1024, height: 768 }, { pass: "rep", keep: true });
      if (act !== "quick") { await q.page.click("ul[data-group=overdue] .task-open"); await reading(q.page); }
      mock.revoke("rep");
      if (act === "quick") await q.page.click("ul[data-group=today] .quick");
      if (act === "comment") { await q.page.fill("#t-comment", "x"); await q.page.click("#t-comment-send"); }
      if (act === "save") { await edit(q.page); await q.page.fill("#t-notes", "x"); await q.page.click("#panel-save"); }
      await q.page.waitForFunction(() => (window.__gates || []).length > 0);
      check("session: access taken away mid-session locks the page on the next " + act + ", with nothing left behind",
        (await gates(q.page)).join() === "tasks" && (await q.page.$eval("#app", (a) => a.children.length)) === 0 && !(await q.page.$("#task-panel")) && await q.page.evaluate(() => S.doc === null && S.panel === null));
      mock.restore("rep", true, false);
      await q.ctx.close();
    }
    // a failed load can be tried again
    mock.reset();
    const f = await setup(browser, { width: 1024, height: 768 }, { login: false });
    mock.failNext = "snapshot";
    await login(f.page, "rep");
    await f.page.waitForSelector("#doc-err");
    check("load: a failed load says so and offers Try again", /Something went wrong/.test(await f.page.textContent("#doc-err")));
    await f.page.click("#doc-err .btn"); await loaded(f.page);
    check("load: trying again loads the tasks", (await titles(f.page, "#screen-my")).length === 6);
    await f.ctx.close();
  });

  // A 200 that is not the service's own answer (the sign-in page of a public Wi-Fi, an empty body) is no answer
  await run("an answer that is not the service's", async () => {
    const PAGE = "<!doctype html><title>Wi-Fi</title><p>Sign in to go on</p>", NONE = "The server did not answer. Try again.";
    const words = (page, sel) => page.$eval(sel, (n) => n.textContent).catch(() => null), still = (page) => page.waitForFunction(() => !saveNow && !S.loading && (!S.panel || (!S.panel.busy && !S.panel.running)));
    for (const [name, foreign] of [["a page", PAGE], ["{}", "{}"], ["null", "null"], ["nothing", ""], ["a list", "[]"], ["half a snapshot", '{"me":{"name":"Zz Rita Rep","floor":true},"tasks":[]}'], ["a snapshot without tasks", '{"me":{"name":"Zz Rita Rep","floor":true},"scopes":[],"people":[],"tasks":null}']]) {
      mock.reset();
      const x = await setup(browser, { width: 1024, height: 768 }, { login: false }); x.net.snapshot = [{ foreign }];
      await login(x.page, "rep"); await x.page.waitForSelector("#doc-err", { timeout: 3000 }).catch(() => {});
      check(`not the service's (${name}): the start says that the server did not answer, with Try again; no empty list, nothing left loading`, (await words(x.page, "#doc-err p")) === NONE && (await words(x.page, "#doc-err .btn")) === "Try again" && !(await x.page.$("#my-empty, #doc-loading")), await words(x.page, "main"));
      if (await x.page.$("#doc-err .btn")) await x.page.click("#doc-err .btn"); await x.page.waitForSelector("#screen-my .task", { timeout: 3000 }).catch(() => {});
      check(`not the service's (${name}): Try again loads the tasks; the person stayed signed in; no script errors`, (await titles(x.page, "#screen-my")).length === 6 && (await gates(x.page)).length === 0 && x.errors.length === 0, x.errors);
      await x.ctx.close();
    }
    mock.reset();
    const { ctx, page, errors, net } = await setup(browser, { width: 1280, height: 800 }, { pass: "demo", keep: true, hash: "#/team" }), RING = "Call back about the ring size", t = taskOf(RING);
    // later on: the lists stay, and why nothing new has come is said
    net.snapshot = [{ foreign: PAGE }]; await page.click("#refresh"); await page.waitForSelector("#stale-err", { timeout: 3000 }).catch(() => {});
    check("not the service's: Refresh: the lists stay, and it is said", ((await words(page, "#stale-err p")) || "").startsWith(NONE) && (await titles(page, "#cols")).length === 8, await words(page, "#screen-team"));
    await page.click("#refresh"); await still(page);
    // a task
    net.task = [{ foreign: "{}" }]; await page.click(`.task:has-text('${RING}') .task-open`); await page.waitForSelector("#panel-err", { timeout: 3000 }).catch(() => {});
    check("not the service's: a task: said, with Try again", (await words(page, "#panel-err p")) === NONE && (await words(page, "#panel-err .btn")) === "Try again", await words(page, "#task-panel"));
    if (await page.$("#panel-err .btn")) await page.click("#panel-err .btn"); await reading(page, RING);
    // what changes something: the page looks whether it is on file, and says that it is not
    const file = JSON.stringify(t), lines = () => page.$$eval("#toast-stay p", (n) => n.map((x) => x.textContent));
    net.save = [{ foreign: "{}" }]; await page.click("#t-status [data-v=waiting]"); await still(page);
    check("not the service's: a status: back to what is on file, and it is said", (await page.getAttribute("#t-status [data-v=todo]", "aria-pressed")) === "true" && (await lines()).join() === RING + ": " + NONE, await lines());
    net.comment = [{ foreign: PAGE }]; await page.fill("#t-comment", "Zz words"); await page.click("#t-comment-send"); await still(page);
    check("not the service's: a comment: it stays in its box, and it is said", (await page.inputValue("#t-comment")) === "Zz words" && (await words(page, "#t-comment-err")) === NONE, await words(page, "#t-comment-err"));
    await page.fill("#t-comment", ""); net.tick = [{ foreign: "null" }]; await page.click(".step:has-text('Call') input"); await still(page);
    check("not the service's: a tick: taken back, and it is said", !(await page.isChecked(".step:has-text('Call') input")) && (await lines()).pop() === "Call: " + NONE, await lines());
    await edit(page); net.save = [{ foreign: PAGE }]; await page.fill("#t-notes", "Zz note"); await page.click("#panel-save"); await still(page);
    check("not the service's: Save: the form stays with the typing and the reason", (await words(page, "#panel-err")) === NONE && (await page.inputValue("#t-notes").catch(() => "")) === "Zz note", await words(page, "#panel-err"));
    net.client_search = [{ foreign: "{}" }]; await page.fill("#t-client-q", "Vale"); await page.waitForFunction(() => document.querySelector("#t-found").textContent);
    check("not the service's: looking for a client: said, not 'No client found.'", (await words(page, "#t-found")) === NONE, await words(page, "#t-found"));
    await page.click("#panel-cancel"); net.archive = [{ foreign: "{}" }]; await page.click("#panel-archive"); await yes(page); await still(page);
    check("not the service's: Archive: the task stays, and it is said", !!(await page.$("#task-panel")) && (await words(page, "#panel-err p")) === NONE, await words(page, "#panel-err p"));
    check("not the service's: nothing has changed on file", JSON.stringify(t) === file);
    await page.click("#panel-close"); net.archived = [{ foreign: "{}" }]; await page.click("#tab-archive"); await page.waitForSelector("#archive-err, #archive-empty");
    check("not the service's: the Archive: said, not 'Nothing is archived.'", (await words(page, "#archive-err p")) === NONE && !(await page.$("#archive-empty")), await words(page, "#screen-archive"));
    // an error without the service's words
    await go(page, "#/team"); await still(page); net.snapshot = [{ foreign: "null", status: 502 }]; await page.click("#refresh"); await page.waitForSelector("#stale-err", { timeout: 3000 }).catch(() => {});
    check("an error without words: its number is said", ((await words(page, "#stale-err p")) || "").startsWith("Request failed (502)"), await words(page, "#stale-err"));
    check("not the service's: no script errors", errors.length === 0, errors);
    await ctx.close();
    const r = await setup(browser, { width: 1024, height: 768 }, { login: false, lang: "ru" }); r.net.snapshot = [{ foreign: PAGE }]; await login(r.page, "rep"); await r.page.waitForSelector("#doc-err", { timeout: 3000 }).catch(() => {});
    check("not the service's, in Russian", (await words(r.page, "#doc-err")) === "Сервер не ответил. Попробуйте ещё раз.Повторить", await words(r.page, "#doc-err"));
    await r.ctx.close();
  });

  await run("season", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2031-12-10T08:00:00Z" });
    check("season: in December the tracker wears the band and a mark", await page.evaluate(() => document.documentElement.classList.contains("season-christmas")) && !!(await page.$(".season-mark")));
    check("season: the mark does not cover the New task button", await page.evaluate(() => { const m = document.querySelector(".season-mark").getBoundingClientRect(), b = document.querySelector("#new-task").getBoundingClientRect(); return m.right <= b.left || m.left >= b.right || m.bottom <= b.top || m.top >= b.bottom; }));
    check("season: no script errors", errors.length === 0, errors);
    await shot(page, "t20-season");
    await ctx.close();
    const off = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2031-06-10T08:00:00Z" });
    check("season: out of season there is none", !(await off.page.$(".season-mark")) && !(await off.page.evaluate(() => document.documentElement.classList.contains("season-christmas"))));
    await off.ctx.close();
  });
};
