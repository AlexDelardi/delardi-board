// The Labels checks: the way in and out, the bar and the menu, the lock, a session or a right that ended, the idle lock, a
// start that failed, the season. (node qa/test.js base)
const { fs, path, mock, BUILT, check, setup, login, gates, handedOver, loaded, still, rowsOf, words, callsOf, lastFilter, toastText, barParts, barTitle, openMenu, closeMenu, chooseLang, shot } = require("./lib");

const wide = { width: 1280, height: 800 };
const SRC = path.join(__dirname, "..");
// Nothing of the pieces is left: not on screen, not in memory, not in the tab's storage.
const bare = (page) => page.evaluate(() => document.querySelector("#app").children.length === 0 && !document.querySelector("#pieces, #pick-bar, .kit-dlg-wrap")
  && S.token === null && S.locked === true && S.start === null && S.list === null && S.err === null && S.listErr === null && S.loading === false && S.chosen.size === 0
  && S.filter.q === "" && S.filter.brand === "" && S.filter.arrival === "" && S.filter.which === "no_tag" && sessionStorage.getItem("labels_session") === null);
const tick = (page, serial) => page.click(`#pieces tbody tr:has(.c-serial:text-is("${serial}")) .c-pick label`);

module.exports = async (run, browser) => {
  await run("gate", async () => {
    const out = await setup(browser, wide, { login: false });
    check("gate: nothing behind a missing session, and the page hands over to the home page's sign-in", (await out.page.$eval("#app", (a) => a.children.length)) === 0 && (await gates(out.page)).join() === "labels" && mock.calls.length === 0, [await gates(out.page), mock.calls]);
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await out.page.$("#gate")) && !/type: "password"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await out.ctx.close();
    const none = await setup(browser, wide, { login: false });
    await login(none.page, "none");
    await handedOver(none.page);
    check("gate: a person without \"Print tags\" is refused at the start (403) and sent to the home page, which tells it", (await gates(none.page)).join() === "labels" && (await bare(none.page)) && mock.calls.map((c) => c.action).join() === "start", mock.calls.map((c) => c.action));
    await none.ctx.close();
    const { ctx, page, errors, foreign } = await setup(browser, wide);
    const rows = await rowsOf(page);
    check("gate: with a session it asks for the start, then for the list", mock.calls.map((c) => c.action).join() === "start,list" && mock.calls.every((c) => typeof c.token === "string" && c.token.length >= 20), mock.calls.map((c) => c.action));
    check("gate: it opens on \"No tag yet\"", lastFilter() === '{"which":"no_tag"}' && (await page.getAttribute('#which [data-which="no_tag"]', "aria-pressed")) === "true"
      && rows.length === 23 && rows.every((r) => r.tag === "No tag yet"), [lastFilter(), rows.length]);
    check("gate: one screen, no tabs: its title, and nothing of another screen", (await words(page, "main h1.title")) === "Tags" && !(await page.$("nav.kit-tabs, .kit-tab")) && (await page.$$("main .screen")).length === 1);
    check("gate: the person is the one the start names", await page.evaluate(() => S.name === "Zz Tessa Boss" && S.start.me.name === "Zz Tessa Boss"));
    check("gate: no requests leave for anywhere but the API", foreign.length === 0, foreign);
    check("gate: no script errors", errors.length === 0, errors);
    await shot(page, "l01-list-1280");
    await ctx.close();
  });

  await run("bar", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    check("bar: the kit's, one per page, pinned with nothing under it", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1 && !!document.querySelector(".kit-top > header.kit-head") && document.querySelector(".kit-top").children.length === 1));
    check("bar: 1280 px: wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("bar: it names the tool as the registry does, and the person", (await barTitle(page)) === "Label Printing" && (await page.textContent("header.kit-head [data-part=person]")) === "Zz Tessa Boss", await barTitle(page));
    check("bar: the tab's title is the full name", (await page.title()) === "Delardi Label Printing", await page.title());
    const own = ["app.js", "words.js", "data.js", "list.js", "template.html"].map((f) => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n");
    check("bar: the page's own scripts do not write the tool's name: it is the registry's", !/Label Printing|Печать бирок/.test(own.replace(/<title>[^<]*<\/title>/, "")));
    await page.evaluate(() => { localStorage.setItem("delardi_session", JSON.stringify({ registry: [{ id: "labels", name: { en: "Zz Tag Room", ru: "Зз Бирочная" }, short: { en: "Zz Tags", ru: "Зз Бирки" }, aliases: [] }] })); renderAll(); });
    check("bar: a registry that names the tool otherwise is followed, in the bar and in the tab's title", (await barTitle(page)) === "Zz Tag Room" && (await page.title()) === "Delardi Zz Tag Room", await barTitle(page));
    await page.evaluate(() => { localStorage.removeItem("delardi_session"); renderAll(); });
    await openMenu(page);
    check("bar: the menu lists the registry's tools, Labels as the current one", await page.evaluate(() => { const c = document.querySelector("#kit-menu [data-part=tools] [aria-current=page]");
      return !!c && c.textContent === "Labels" && [...document.querySelectorAll("#kit-menu [data-part=tools] li")].map((l) => l.textContent.trim()).join() === "Registry,Inventory,CRM,Catalogue,Tasks,Performance,Labels,Access"; }));
    check("bar: the menu holds the person, the language and the lock, and no sections (one screen)", !(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
      /Zz Tessa Boss/.test(await page.textContent("#kit-menu [data-part=person]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")));
    await closeMenu(page);
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("bar: 768 px: wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(150);
    check("bar: 390 px: wordmark, short name, burger", (await barParts(page)) === "brand,title,burger" && (await barTitle(page)) === "Labels", [await barParts(page), await barTitle(page)]);
    for (const w of [360, 768, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`bar: the burger is there at ${w} px, 44 px, in a bar of 56 px`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize(wide); await page.waitForTimeout(150);
    await chooseLang(page, "ru");
    check("bar: in Russian, Печать бирок in the bar and in the tab's title; the screen follows", (await barTitle(page)) === "Печать бирок" && (await page.title()) === "Delardi Печать бирок" && (await words(page, "main h1.title")) === "Бирки", [await barTitle(page), await page.title()]);
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(150);
    check("bar: the short Russian name on a phone", (await barTitle(page)) === "Бирки", await barTitle(page));
    await page.setViewportSize(wide);
    await chooseLang(page, "en");
    check("bar: back to English, the screen is drawn again and the list is not asked for twice", (await words(page, "main h1.title")) === "Tags" && callsOf("list").length === 1 && (await rowsOf(page)).length === 23, callsOf("list").length);
    await openMenu(page);
    await page.evaluate(() => lockDown());
    check("bar: a lock closes the menu and takes it out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    check("bar: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  await run("lock", async () => {
    const { ctx, page, errors } = await setup(browser, wide);
    await tick(page, "ZZ.LBL.0002"); await tick(page, "ZZ.LBL.0005");
    await page.fill("#q", "ZZ.LBL"); await still(page);
    check("lock: before it, two pieces are chosen and a search is on", await page.evaluate(() => S.chosen.size === 2 && S.filter.q === "ZZ.LBL" && !!S.list && S.list.pieces.length > 0));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("lock: pressing Lock hands over to the home page, without a place to come back to", (await gates(page)).join() === "labels" && (await page.evaluate(() => window.__targets.at(-1))) === "next=labels", await page.evaluate(() => window.__targets));
    check("lock: no piece is left on screen or in memory, and no session in the tab", await bare(page));
    check("lock: it says so", (await toastText(page)) === "Locked.", await toastText(page));
    await login(page); await loaded(page);
    check("lock: signed in again, the page starts afresh on \"No tag yet\" with nothing chosen", (await rowsOf(page)).length === 23 && (await words(page, "#chosen-count")) === "Nothing chosen" && (await page.inputValue("#q")) === "");
    check("lock: no script errors", errors.length === 0, errors);
    await ctx.close();
  });

  // The session ends, or "Print tags" is taken away, while the page is open: whatever is asked next locks the page.
  await run("session", async () => {
    const ONE = { batch: mock.id(77), layout: "tag_58x31" };
    const ACTS = {
      start: (page) => page.evaluate(() => { loadStart(); }),
      list: (page) => page.click('#which [data-which="all"]'),
      record: (page, sent) => page.evaluate((b) => { api("record", b).catch(() => { /* the page says it by locking */ }); }, sent),
    };
    for (const [why, cut, status] of [["a session that ended (401)", () => mock.expire(), 401], ["the right taken away (403)", () => mock.revoke("demo"), 403]]) {
      for (const act of Object.keys(ACTS)) {
        const { ctx, page, errors } = await setup(browser, wide);
        await tick(page, "ZZ.LBL.0002");
        const p = mock.pieces[1], sent = Object.assign({ pieces: [{ piece_id: p.piece_id, tag_code: p.tag_code, price_uzs: p.price_uzs }] }, ONE);
        const before = mock.calls.length, prints = mock.prints.length;
        cut();
        await ACTS[act](page, sent);
        await handedOver(page);
        const asked = mock.calls.slice(before).map((c) => c.action).join();
        check(`session: ${why}: the next ${act} locks the page and hands over to the home page`, (await gates(page)).join() === "labels" && asked === act, asked);
        check(`session: ${why}, at ${act}: no piece is left on screen or in memory`, await bare(page));
        check(`session: ${why}, at ${act}: nothing was written and no script errors`, mock.prints.length === prints && errors.length === 0, errors);
        const [st] = mock.handle({ action: act, token: "tok-0000000000000000000000000000" });
        check(`session: ${why}: the stand-in answers ${act} with ${status === 401 ? "401, as for a token it does not know" : "403 for the person"}`, status === 401 ? st === 401 : mock.handle(Object.assign({ action: act, token: mock.signIn("demo").token, filter: {} }, sent))[0] === 403);
        await ctx.close();
        mock.reset();
      }
    }
    // at the reload of an open page
    const r = await setup(browser, wide);
    mock.revoke("demo");
    await r.page.reload();
    await handedOver(r.page);
    check("session: opened again without the right: locked out and handed to the home page, which tells it", (await gates(r.page)).join() === "labels" && (await bare(r.page)));
    await r.ctx.close();
    // an answer that is on its way when the page locks is not kept
    mock.reset();
    const l = await setup(browser, wide, { net: { list: [0, 500] } });
    await l.page.click('#which [data-which="all"]');
    await l.page.evaluate(() => lockDown());
    await l.page.waitForTimeout(800);
    check("session: a list that arrives after the lock is not kept or drawn", await bare(l.page));
    check("session: no script errors", l.errors.length === 0, l.errors);
    await l.ctx.close();
  });

  await run("idle", async () => {
    const { ctx, page } = await setup(browser, { width: 820, height: 1180 }, { touch: true, now: "2031-03-03T06:00:00Z" });
    await page.clock.setFixedTime(new Date("2031-03-03T06:14:00Z"));
    await page.evaluate(() => idleCheck());
    check("idle: 14 minutes on an iPad: still open", (await gates(page)).length === 0 && (await rowsOf(page)).length === 23);
    await page.clock.setFixedTime(new Date("2031-03-03T06:16:00Z"));
    await page.evaluate(() => idleCheck());
    await handedOver(page);
    check("idle: an iPad left for 15 minutes is locked and handed to the home page's sign-in, with nothing left behind", (await gates(page)).join() === "labels" && (await bare(page)));
    await ctx.close();
    const pc = await setup(browser, wide, { now: "2031-03-03T06:00:00Z" });
    await pc.page.clock.setFixedTime(new Date("2031-03-03T06:16:00Z"));
    await pc.page.evaluate(() => idleCheck());
    check("idle: a PC with a mouse is not locked by this page after 15 minutes (the sign-in's own 30 minutes do it)", (await gates(pc.page)).length === 0 && (await rowsOf(pc.page)).length === 23);
    await pc.ctx.close();
    // a tab that comes back with an old last touch on a touch device starts locked
    const old = await setup(browser, { width: 820, height: 1180 }, { touch: true, login: false });
    await old.page.evaluate(([k, v]) => { sessionStorage.setItem(k, v); sessionStorage.setItem("labels_last_active", String(Date.now() - 16 * 60000)); }, ["labels_session", require("./lib").sessionFor("demo")]);
    await old.page.reload(); await handedOver(old.page);
    check("idle: a tab reopened on an iPad 16 minutes after its last touch starts locked, and asks the service nothing", (await gates(old.page)).join() === "labels" && mock.calls.length === 0, mock.calls.length);
    await old.ctx.close();
  });

  await run("start fails", async () => {
    const f = await setup(browser, wide, { login: false });
    mock.failNext = "start";
    await login(f.page);
    await f.page.waitForSelector("#start-err");
    check("start: a start that failed says so in the kit's error panel, with Try again, and shows no filter and no list", (await words(f.page, "#start-err p:first-child")) === "Could not open Labels." && (await words(f.page, "#start-err p:nth-child(2)")) === "Something went wrong on the server."
      && (await words(f.page, "#start-err .btn")) === "Try again" && (await f.page.$eval("#start-err", (n) => n.classList.contains("err-box") && n.getAttribute("role") === "alert" && getComputedStyle(n).borderLeftColor === "rgb(140, 47, 47)"))
      && !(await f.page.$("#which, #pieces, #pick-bar")), await words(f.page, "main"));
    check("start: the person stays signed in, and the list was not asked for", (await gates(f.page)).length === 0 && callsOf("list").length === 0);
    await f.page.click("#start-err .btn"); await loaded(f.page);
    check("start: Try again opens the page", (await rowsOf(f.page)).length === 23 && !(await f.page.$("#start-err")));
    check("start: no script errors", f.errors.length === 0, f.errors);
    await f.ctx.close();
    // a 200 that is not the service's own answer (the sign-in page of a public Wi-Fi, an empty body) is no answer
    const NONE = "The server did not answer. Try again.";
    for (const [name, foreign] of [["a page", "<!doctype html><title>Wi-Fi</title><p>Sign in to go on</p>"], ["{}", "{}"], ["null", "null"], ["nothing", ""], ["half a start", '{"me":{"name":"Zz Tessa Boss"},"counts":{},"brands":[]}']]) {
      const x = await setup(browser, wide, { login: false }); x.net.start = [{ foreign }];
      await login(x.page); await x.page.waitForSelector("#start-err", { timeout: 3000 }).catch(() => {});
      check(`start: not the service's answer (${name}): the page says that the server did not answer`, (await words(x.page, "#start-err p:nth-child(2)")) === NONE && !(await x.page.$("#pieces")), await words(x.page, "main"));
      if (await x.page.$("#start-err .btn")) await x.page.click("#start-err .btn");
      await loaded(x.page).catch(() => {});
      check(`start: not the service's answer (${name}): Try again opens the page; nobody was locked out; no script errors`, (await rowsOf(x.page)).length === 23 && (await gates(x.page)).length === 0 && x.errors.length === 0, x.errors);
      await x.ctx.close();
    }
    const ru = await setup(browser, wide, { login: false, lang: "ru" }); ru.net.start = ["abort"];
    await login(ru.page); await ru.page.waitForSelector("#start-err");
    check("start: no connection, in Russian", (await words(ru.page, "#start-err")) === "Не удалось открыть «Бирки».Нет связи. Проверьте Wi-Fi и попробуйте ещё раз.Повторить", await words(ru.page, "#start-err"));
    await ru.ctx.close();
  });

  await run("season", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2031-12-10T08:00:00Z" });
    check("season: in December the page wears the band and a mark by its title", await page.evaluate(() => document.documentElement.classList.contains("season-christmas")) && !!(await page.$(".page-name .season-mark")));
    check("season: the mark does not cover the layout buttons", await page.evaluate(() => { const m = document.querySelector(".season-mark").getBoundingClientRect(); return [...document.querySelectorAll("#layout button")].every((n) => { const b = n.getBoundingClientRect(); return m.right <= b.left || m.left >= b.right || m.bottom <= b.top || m.top >= b.bottom; }); }));
    check("season: no script errors", errors.length === 0, errors);
    await ctx.close();
    const off = await setup(browser, { width: 1024, height: 768 }, { query: "", now: "2031-06-10T08:00:00Z" });
    check("season: out of season there is none", !(await off.page.$(".season-mark")) && !(await off.page.evaluate(() => document.documentElement.classList.contains("season-christmas"))));
    await off.ctx.close();
  });
};
