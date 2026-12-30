// The shell: the gate and the hand-over, the header and its menu, the lock and the idle lock, the languages, Training as a
// mode, phones, and the kit in the built page.
// One of the files qa/test.js runs; alone:  node qa/test.js shell
const { path, mock, BUILT, check, norm, CF, yes, setup, SESSION_KEY, sessionFor, login, gates, handedOver, settled,
  rowCount, colText, wrappedTags, noHScroll, listCalls, barParts, barTitle, openMenu, closeMenu, chooseLang,
  pageFits, back, shot, ORDER, WORDS_RU, openId, actionLabels, trainOn, trainId, confirmYes } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------------------------ the gate
  await run("gate", async () => {
    const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 }, { login: false });
    check("page: translate=no on <html> and the google notranslate meta", await page.evaluate(() =>
      document.documentElement.getAttribute("translate") === "no" &&
      !!document.querySelector('meta[name="google"][content="notranslate"]')));
    check("page: viewport meta and a favicon", await page.evaluate(() =>
      !!document.querySelector('meta[name="viewport"]') && /^data:image\/png/.test(document.querySelector('link[rel="icon"]').href)));
    check("gate: nothing behind the card before a passcode", await page.evaluate(() =>
      document.querySelector("#app").textContent.trim() === "" && !document.querySelector("#rows")));
    check("gate: no session: the page hands over to the home page's sign-in", (await gates(page)).join() === "inventory");
    check("gate: the page has no passcode card of its own, and never calls unlock", !(await page.$("#gate")) && !(await page.$("#gate-pass")) && !/gate-pass|type: "password"|class: "gate-card"|["']unlock["']/.test(BUILT) && !mock.calls.some((c) => c.action === "unlock"));
    await login(page, "none");
    await handedOver(page);
    check("gate: a login without view is handed to the home page too, which tells it, and nothing is drawn", (await gates(page)).join() === "inventory" && await page.evaluate(() => S.token === null && document.querySelector("#app").textContent.trim() === "" && !document.querySelector("#rows")));
    await login(page, "demo");
    await settled(page);
    check("gate: a session opens the pieces list", (await rowCount(page)) === 50);
    check("gate: the token is kept in sessionStorage", await page.evaluate(() => !!sessionStorage.getItem("stock_session")));
    check("gate: #app is not inert once unlocked", await page.evaluate(() => document.querySelector("#app").inert === false));
    // a reload keeps the session (ping)
    await page.reload();
    await settled(page);
    check("gate: a reload keeps the session", !(await gates(page)).length && (await rowCount(page)) === 50);
    check("gate: no request leaves for anything but stock-api", foreign.length === 0, foreign.join(" "));
    check("gate: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------------- the header
  await run("header", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    check("header: wordmark (vector) linking to the landing page", await page.evaluate(() => {
      const a = document.querySelector(".kit-head a.kit-brand");
      return !!a && a.getAttribute("href") === "../" && /^data:image\/svg\+xml/.test(a.querySelector("img").src);
    }));
    check("header: the bar is the kit's, one per page", await page.evaluate(() => document.querySelectorAll("header.kit-head.kit-bar").length === 1));
    check("header: 1024 px — wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("header: the full name and the person", (await barTitle(page)) === "Inventory Management" && (await page.textContent("header.kit-head [data-part=person]")) === "Stock Manager");
    check("header: no Tools drop-down button and no EN/RU in the bar", !(await page.$(".kit-head [data-kit-menu]")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.$(".kit-head .kit-lang")));
    await openMenu(page);
    const items = await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()));
    const current = await page.$$eval("#kit-menu [data-part=tools] [aria-current=page]", (ns) => ns.map((n) => n.textContent.trim()));
    check("menu: the registry's tools, Inventory current (not a link)", items.join() === "Registry,Inventory,CRM,Catalogue,Tasks,Performance,Labels,Access" &&
      current.join() === "Inventory" && !(await page.$("#kit-menu a[href='../inventory/']")), items.join() + " / " + current.join());
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + "=" + n.getAttribute("href") + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("menu: this tool's sections are its tabs, Pieces current", (await secs()) === "Pieces=#/pieces*,Review=#/review,Colibri=#/colibri,Import=#/import", await secs());
    await page.click("#kit-menu [data-part=sections] a[href='#/review']");
    await page.waitForFunction(() => location.hash === "#/review");
    await openMenu(page);
    check("menu: a section chosen in it is shown, and marked next time", (await secs()) === "Pieces=#/pieces,Review=#/review*,Colibri=#/colibri,Import=#/import", await secs());
    check("menu: EN/RU in the menu, EN pressed", await page.evaluate(() =>
      [...document.querySelectorAll("#kit-menu .kit-lang .kit-hbtn")].map((b) => b.textContent + ":" + b.getAttribute("aria-pressed")).join() === "EN:true,RU:false"));
    await closeMenu(page);
    await page.evaluate(() => { location.hash = "#/pieces"; });
    await settled(page);
    check("name: the tab title is the full name, the nav is named by it", await page.title() === "Delardi Inventory Management" && (await page.getAttribute("nav.kit-tabs", "aria-label")) === "Inventory Management");
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(100);
    check("header: 768 px — wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(100);
    check("header: 390 px — wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    check("name: the short name on a phone (390 px)", (await barTitle(page)) === "Inventory");
    for (const w of [390, 768, 1024, 1280]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50);
      check(`header: the burger is there at ${w} px, 44 px, for the menu`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56; }));
    }
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(100);
    // tabs
    const tabs = await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim() + (n.getAttribute("aria-current") === "page" ? "*" : "")));
    check("tabs: Pieces (current), Review with its count, and Import for a login that can change stock", tabs.join() === "Pieces*,Review 5,Colibri 5,Import", tabs.join());
    check("routes: the default is #/pieces", await page.evaluate(() => route().name === "pieces"));
    await page.click(".kit-tabs .kit-tab >> text=Review");
    await page.waitForSelector("#screen-review");
    check("routes: #/review shows the review screen, Review current", /#\/review$/.test(page.url()) &&
      /^Review/.test(norm(await page.textContent(".kit-tabs .kit-tab[aria-current=page]"))));
    await page.click(".kit-tabs .kit-tab >> text=Pieces");
    await settled(page);
    check("routes: back to #/pieces shows the list", /#\/pieces$/.test(page.url()) && (await rowCount(page)) === 50);
    await page.evaluate(() => { location.hash = "#/nowhere"; });
    await page.waitForTimeout(100);
    await settled(page);
    check("routes: an unknown route shows the list", await page.evaluate(() => route().name === "pieces") && (await rowCount(page)) === 50);
    check("header: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------------ RU
  await run("russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await page.selectOption("#f-brand", "Zz Atelier");
    await page.waitForFunction(() => S.filters.brand === "Zz Atelier" && !S.listBusy);
    await chooseLang(page, "ru");
    await settled(page);
    check("RU: the html lang is ru", await page.evaluate(() => document.documentElement.lang === "ru"));
    check("RU: header Склад, Заблокировать, the menu Инструменты", (await barTitle(page)) === "Склад" && (await page.title()) === "Delardi Склад" &&
      norm(await page.textContent("header.kit-head [data-part=lock]")) === "Заблокировать" &&
      await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); b.click(); const t = document.querySelector("#kit-menu [data-part=tools] .kit-p-lbl").textContent; kitMenuClose(); return t === "Инструменты" && b.getAttribute("aria-label") === "Меню"; }));
    const tabs = await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim()));
    check("RU: tabs Изделия / Проверка / Импорт", tabs.join() === "Изделия,Проверка 5,Colibri 5,Импорт", tabs.join());
    const heads = await page.$$eval(".tbl thead th", (ns) => ns.map((n) => n.textContent.replace(/[↕↑↓▾]/g, "").trim()));   // without the sort arrow and the checklist ▾
    check("RU: the column heads", heads.join("|") === "Изделие|Размер|Серийный №|Статус|Поступило|Цена, сум", heads.join("|"));
    const lbls = await page.evaluate(() => { openFilters(); const t = (s) => [...document.querySelectorAll("#filters-panel " + s)].map((n) => n.textContent.trim()); const r = [t("#fl-state .fp-l"), t(".lbl")]; S.fp.layer.close(); return r; });
    const opts = lbls[0];
    check("RU: state words", opts.join() === ORDER.map((s) => WORDS_RU[s]).join(), opts.join());
    const cats = await page.$$eval("#f-cat option", (ns) => ns.map((n) => n.value + "=" + n.textContent.trim()));
    const RU_CATS = { ring: "Кольцо", watch: "Часы", necklace: "Колье", earrings: "Серьги", bracelet: "Браслет", strap: "Ремешок",
      clasp: "Застёжка", bracelet_element: "Элемент браслета", cufflinks: "Запонки" };
    check("RU: category words", cats[0] === "=Все категории" && cats.slice(1).every((c) => { const [k, w] = c.split("="); return RU_CATS[k] === w; }), cats.join());
    check("RU: the brand filter is kept across the switch", (await page.$eval("#f-brand", (s) => s.value)) === "Zz Atelier" &&
      (await page.$$eval("#f-brand option", (ns) => ns[0].textContent.trim())) === "Все бренды");
    const card = norm(await page.textContent("#totals"));
    check("RU: the counts in Russian, and the number found", /^\d+ в наличии/.test(card) && /Итоги$/.test(card) && /^\d+ из 60 изделий$/.test(await page.textContent("#found-n")), card);
    check("RU: dates in Russian months", /^\d{1,2} (янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек) 202\d$/.test((await colText(page, 4))[0]), (await colText(page, 4))[0]);
    check("RU: the pager", /^Страница 1 из 1$/.test(norm(await page.textContent("#pager .pg-n"))) &&
      norm(await page.textContent("#pg-prev")) === "Назад" && norm(await page.textContent("#pg-next")) === "Далее");
    check("RU: the filter labels", lbls[1].join("|") === "Статус|Бренд|Категория|Цена от, сум|Цена до, сум|Сортировка", lbls[1].join("|"));
    check("RU: the title", await page.evaluate(() => document.title === "Delardi Склад"));
    check("RU: fmtDate and money", await page.evaluate(() => fmtDate("2026-11-16T09:05:00Z") === "16 ноя 2026" &&
      fmtDate("2026-11-16T20:30:00Z") === "17 ноя 2026" && fmtMoney(31500000) === "31\u00a0500\u00a0000\u00a0сум"));
    await chooseLang(page, "en");
    await settled(page);
    check("EN: fmtDate and money", await page.evaluate(() => fmtDate("2026-11-16T09:05:00Z") === "16 Nov 2026" && fmtMoney(31500000) === "31\u00a0500\u00a0000\u00a0so'm"));
    check("lang: kept for the next visit (shared key)", await page.evaluate(() => localStorage.getItem("delardi_lang") === "en"));
    check("RU: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------- hooks for Tasks 4–6
  await run("hooks", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const tags = await page.evaluate(() => Object.keys(STATE_WORDS).map((s) => { const t = stateTag(s); return s + ":" + t.className + ":" + t.textContent; }));
    check("hooks: STATE_WORDS has the seven states and training's In transfer", tags.length === 8 && tags[7] === "in_transfer:state:In transfer", tags.join());
    tags.pop();
    check("hooks: stateTag gives the words of guideline v4", tags.join() === [
      "in_stock:state:In stock", "reserved:state held:Reserved", "booked_out:state:Marketing", "in_transit:state held:In transit",
      "damaged:state bad:Damaged", "not_received:state bad:Not received", "sold:state:Sold"].join(), tags.join());
    check("hooks: openPiece, renderList, S are globals", await page.evaluate(() => typeof openPiece === "function" &&
      typeof renderList === "function" && typeof S === "object" && typeof api === "function" && typeof kitConfirm === "function"));
    check("hooks: S.rights from the session", await page.evaluate(() => S.rights.view && S.rights.manage && S.rights.crm));
    check("hooks: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // -------------------------------------------------------------- the lock
  await run("lock carries no place", async () => {
    // a deliberate Lock hands over to the home page without the place; the idle lock and a 401 (lockDown) keep it
    let { ctx, page } = await setup(browser, { width: 1280, height: 800 });
    await settled(page);
    await page.evaluate(() => history.replaceState(null, "", "#/piece/zz1"));
    await page.click("header.kit-head [data-part=lock]");
    await handedOver(page);
    check("inventory: pressing Lock hands over without the place", (await page.evaluate(() => window.__targets.at(-1))) === "next=inventory", await page.evaluate(() => window.__targets));
    await ctx.close();
    ({ ctx, page } = await setup(browser, { width: 1280, height: 800 }));
    await settled(page);
    // a real piece's page (#/piece/<id>), opened from the list, then the idle lock (lockDown)
    const pid = await page.$eval("#rows tr.prow:nth-child(4)", (n) => n.getAttribute("data-piece"));
    await page.click("#rows tr.prow:nth-child(4)");
    await page.waitForSelector("#piece-page #pc-title");
    await page.evaluate(() => lockDown());
    await handedOver(page);
    check("inventory: the idle lock and a refused session keep the place (the piece's page)", (await page.evaluate(() => window.__targets.at(-1))) === "next=inventory#at=" + encodeURIComponent("#/piece/" + pid), await page.evaluate(() => window.__targets));
    check("lock: the address stays on the piece, nothing of it is on screen", await page.evaluate((i) => location.hash === "#/piece/" + i && !document.querySelector("#pc-title"), pid));
    await login(page);
    await page.waitForFunction((i) => S.pc && S.pc.id === i && S.pc.d && document.querySelector("#pc-title"), pid);
    check("lock: signing in again opens the same piece's page", await page.evaluate((i) => location.hash === "#/piece/" + i && !S.locked, pid));
    await ctx.close();
  });

  await run("lock", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.filters.brand === "Zz Jeweller" && !S.listBusy);
    await openMenu(page);
    await page.evaluate(() => { kitConfirm({ title: "Zz question", ok: "Zz yes", cancel: "Zz no", lang: "en" }); });
    await page.waitForSelector(".kit-confirm");
    await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());   // the dialog's scrim covers the header
    await handedOver(page);
    check("lock: Lock says so and hands over to the home page", /Locked/.test(await page.textContent("#toast")) && (await gates(page)).join() === "inventory");
    check("lock: the menu is closed and taken out of the page", await page.evaluate(() => !document.querySelector("#kit-menu") && kitShell.open === false));
    check("lock: dialogs are removed", !(await page.$(".kit-confirm")) && !(await page.evaluate(() => kitLayerOpen())));
    const foc = await page.evaluate(() => { const b = document.querySelector(".kit-head .kit-burger"); if (b) b.focus();
      return { inert: document.querySelector("#app").inert === true, focused: !!b && document.activeElement === b }; });
    check("lock: #app is inert, Tab cannot reach the header", foc.inert && !foc.focused, JSON.stringify(foc));
    check("lock: the session is dropped", await page.evaluate(() => !sessionStorage.getItem("stock_session") && S.token === null));
    await login(page);
    await settled(page);
    check("lock: signing in again opens the list, and #app is usable", await page.evaluate(() => document.querySelector("#app").inert === false && S.locked === false));
    // a lost session (401) locks the page
    mock.expireAll();
    await page.selectOption("#f-brand", "Zz Jeweller");
    await page.waitForFunction(() => S.locked);
    check("lock: a 401 from the API locks the page and hands over to the home page", (await gates(page)).join() === "inventory" && await page.evaluate(() => S.token === null));
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("idle lock", async () => {
    const { ctx, page } = await setup(browser, { width: 768, height: 1024 }, { touch: true, clock: true });
    await settled(page);
    await page.clock.fastForward(16 * 60 * 1000);
    await page.waitForFunction(() => S.locked, null, { timeout: 5000 });
    check("idle: a touch device locks after 15 minutes without use, and hands over to the home page", (await gates(page)).join() === "inventory");
    await ctx.close();
  });

  await run("view only", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
    await settled(page);
    check("view only: the list opens for a view-only login", (await rowCount(page)) === 50 && await page.evaluate(() => !S.rights.manage));
    check("view only: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("api timeout", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const lim = (v) => page.evaluate((x) => { window.__API_TIMEOUT_MS = x; return apiLimit(); }, v);
    check("timeout clamp: the override can only shorten the 20 s limit",
      (await lim(400)) === 400 && (await lim(999999)) === 20000 && (await lim(0)) === 20000 && (await lim(-5)) === 20000 && (await lim("abc")) === 20000 && (await lim(undefined)) === 20000 && (await lim(19999)) === 19999);
    await page.evaluate(() => { window.__API_TIMEOUT_MS = 400; });
    mock.delay.facets = 1500;
    let t0 = Date.now();
    let m = await page.evaluate(async () => { try { await api("facets"); return "no error"; } catch (e) { return e.message + "|" + e.status; } });
    check("timeout: a hung request throws the sentence after the limit, not after the answer", m.startsWith("The server did not answer. Try again.") && Date.now() - t0 < 1400, m + " " + (Date.now() - t0));
    await chooseLang(page, "ru");
    m = await page.evaluate(async () => { try { await api("facets"); return "no error"; } catch (e) { return e.message; } });
    check("timeout RU: «Сервер не ответил. Попробуйте ещё раз.»", m === "Сервер не ответил. Попробуйте ещё раз.", m);
    await chooseLang(page, "en");
    mock.delay.facets = 0;
    // a busy panel is released: the error shows, the panel can be closed
    const piece = mock.pieces.find((q) => q.state === "in_stock" && q.price_uzs !== null);
    await page.fill("#f-q", piece.serial);
    await page.waitForFunction((id) => document.querySelector(`#rows tr[data-id="${id}"]`), piece.piece_id);
    await page.click(`#rows tr[data-id="${piece.piece_id}"]`);
    await page.waitForSelector("#piece-page");
    await page.click('#pc-actions button[data-act="reserved"]');
    mock.delay.set_state = 1500;
    await page.click("#pf-submit");
    await page.waitForSelector(CF);
    await yes(page);
    await page.waitForFunction(() => /The server did not answer/.test((document.querySelector("#pf-err") || {}).textContent || ""), null, { timeout: 1200 });
    const busyErr = norm(await page.textContent("#pf-err"));
    const submitFree = await page.$eval("#pf-submit", (n) => !n.disabled);
    await page.click("#piece-back");
    await page.waitForFunction(() => !document.querySelector("#piece-page"), null, { timeout: 1500 });
    check("timeout: the page shows the sentence, the form is free again, and Back leaves it", busyErr === "The server did not answer. Try again." && submitFree && !(await page.$("#piece-page")), busyErr + " " + submitFree);
    mock.delay.set_state = 0;
    check("timeout: no script errors", errors.length === 0, errors.join(" | "));
    await page.waitForTimeout(1300);
    await ctx.close();
  });

  await run("lock clears the list, facets and price timers", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const n = listCalls().length;
    // typed and locked in the same task, so the debounces are certainly still pending
    await page.evaluate(() => {
      openFilters();                               // the prices are in More filters
      for (const [id, v] of [["f-min", "20000000"], ["f-q", "ZZ"]]) {
        const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true }));
      }
      lockNow();
    });
    await handedOver(page);
    check("lock: S.list, S.listError and S.facets are cleared", await page.evaluate(() => S.list === null && S.listError === null && S.facets === null));
    await page.waitForTimeout(600);
    check("lock: a pending price or search debounce asks nothing", listCalls().length === n, listCalls().length + " vs " + n);
    check("lock: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ---------------------------------------------------------------- the place on the page survives a start (a return from the home page)
  await run("start on the address hash", async () => {
    // a valid route is kept, an unknown or empty one is the pieces list; a route the person lacks the right for stays guarded
    for (const [hash, shown, label] of [["#/import", "#screen-import", "Import"], ["#/review", "#screen-review", "Review"], ["#/colibri", "#screen-colibri", "Colibri"]]) {
      const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 }, { hash });
      await page.waitForSelector(".kit-tabs");
      await page.waitForTimeout(300);
      const kept = await page.evaluate(() => location.hash);
      check("start: " + hash + " is kept and its screen is shown (" + label + ")", kept === hash && (await page.$(shown)) !== null && !(await page.$("#rows")), kept);
      check("start: " + hash + " no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    // after a hand-over the person signs in again and the page starts again on the same address
    {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 });
      await settled(page);
      await page.evaluate(() => { location.hash = "#/import"; });
      await page.waitForSelector("#screen-import");
      await login(page);
      await page.waitForSelector("#screen-import");
      check("hand-over: coming back from signing in returns to #/import, not #/pieces", (await page.evaluate(() => location.hash)) === "#/import");
      await ctx.close();
    }
    for (const hash of ["#/nowhere", "#/", "#/Import", "#/pieces/zz", "#garbage", ""]) {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash });
      await settled(page);
      const h = await page.evaluate(() => location.hash);
      check("start: '" + hash + "' (unknown or empty) is the pieces list", (await rowCount(page)) === 50 && /^(#\/pieces(\/zz)?|)$/.test(h) && (await page.evaluate(() => route().name)) === "pieces", h);
      await ctx.close();
    }
    {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash: "#/nowhere" });
      await settled(page);
      check("start: an unknown address is replaced by #/pieces", (await page.evaluate(() => location.hash)) === "#/pieces");
      await ctx.close();
    }
    // guarded as before: a login without the manage right opening #/import or #/colibri gets the list and no such tab
    for (const hash of ["#/import", "#/colibri"]) {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 }, { hash, login: false });
      await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [SESSION_KEY, sessionFor("look")]);
      await page.reload(); await settled(page);
      const tabs = await page.$$eval(".kit-tabs .kit-tab", (ns) => ns.map((n) => n.textContent.trim()).join());
      check("start: " + hash + " without the manage right is still the list, no Import or Colibri tab", (await rowCount(page)) === 50 && !(await page.$("#screen-import")) && !/Import|Colibri/.test(tabs), tabs);
      await ctx.close();
    }
    // Training has the pieces screen only, whatever the address says
    {
      const { ctx, page } = await setup(browser, { width: 1280, height: 900 });
      await settled(page);
      await page.evaluate(() => { sessionStorage.setItem("stock_training", "1"); location.hash = "#/import"; });
      await page.reload(); await page.waitForSelector("#rows");
      check("start: in Training an address of another screen shows the pieces list", !(await page.$("#screen-import")) && (await page.evaluate(() => route().name)) === "pieces");
      await ctx.close();
    }
  });

  // ------------------------------------------------------ screens (SHOTS)
  // Seven screenshots when SHOTS is set; the no-sideways-scroll check on every screen always runs.
  await run("screens", async () => {
    const quiet = (page) => page.waitForFunction(() => { const t = document.querySelector("#toast"); return !t || !t.classList.contains("show"); }, null, { timeout: 10000 });
    const snap = async (page, name, label) => {
      await quiet(page);
      await page.waitForTimeout(500);   // the toast fades out
      check(`screens: ${label} has no sideways scroll`, await noHScroll(page));
      await shot(page, name);
    };
    const pc = mock.pieces.find((q) => q.state === "in_stock" && q.price_uzs !== null);
    {
      const { ctx, page, errors, foreign } = await setup(browser, { width: 1024, height: 768 });
      await settled(page);
      await snap(page, "s01-list", "list 1024");
      await page.fill("#f-q", pc.serial);
      await page.waitForFunction((id) => document.querySelector(`#rows tr[data-id="${id}"]`) && !S.listBusy, pc.piece_id);
      await openId(page, pc.piece_id);
      await snap(page, "s02-piece", "piece 1024");
      await page.click('#pc-actions button[data-act="reserved"]');
      await page.fill("#pf-client", "DLD-9001");
      await page.fill("#pf-until", "2026-11-23");
      await page.fill("#pf-note", "Invented client, asked to hold until Monday.");
      await snap(page, "s03-change", "Reserve form 1024");
      await page.click("#pf-cancel");
      await back(page);
      await page.evaluate(() => { location.hash = "#/review"; });
      await page.waitForSelector("#review-list, .review, #rv-list, main", { timeout: 5000 });
      await page.waitForFunction(() => /#\/review$/.test(location.href) && !document.querySelector("#rows"));
      await page.waitForTimeout(300);
      await snap(page, "s04-review", "review 1024");
      await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
      await handedOver(page);
      await snap(page, "s05-lock", "lock 1024");
      check("screens: no foreign request, no script errors", foreign.length === 0 && errors.length === 0, foreign.concat(errors).join(" | "));
      await ctx.close();
    }
    {
      const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
      await settled(page);
      await snap(page, "s06-list-portrait", "list 768");
      await openId(page, pc.piece_id);
      await snap(page, "s07-piece-portrait", "piece 768");
      check("screens: portrait no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("training: viewer, reload, lock, RU, stale answers", async () => {
    {
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "look" });
      await settled(page);
      await trainOn(page);
      check("training viewer: sees the pieces, no Reset", (await rowCount(page)) === 12 && !(await page.$("#train-reset")));
      await openId(page, trainId(3));
      check("training viewer: no actions; the piece has its own address in Training too", !(await page.$("#pc-actions")) && await page.evaluate((i) => location.hash === "#/piece/" + i && S.training, trainId(3)));
      await back(page);
      check("training viewer: Back comes back to the training list", await page.evaluate(() => /^(#\/pieces)?$/.test(location.hash) && S.training && document.querySelectorAll("#rows tr.prow").length === 12));
      // a reload keeps the mode
      await page.reload();
      await page.waitForFunction(() => typeof S !== "undefined" && S.training && S.list && !S.listBusy && document.querySelector("#train-band"));
      check("training: a reload stays in training", (await rowCount(page)) === 12);
      // the lock leaves nothing behind, and unlocking comes back to training
      await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
      await handedOver(page);
      check("training lock: nothing kept behind the card", await page.evaluate(() => S.list === null && S.facets === null));
      await login(page, "look");
      await page.waitForFunction(() => S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 12);
      check("training: after unlocking it is still training", !!(await page.$("#train-band")) && !!(await page.$("#rows .c-store")));
      // locked, then reloaded before unlocking: the mode is still Training after the passcode
      await page.$eval("header.kit-head [data-part=lock]", (b) => b.click());
      await handedOver(page);
      await page.reload();
      await login(page, "look");
      await page.waitForFunction(() => typeof S !== "undefined" && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length > 0);
      check("training: lock, reload, unlock stays in training", await page.evaluate(() => S.training && !!document.querySelector("#train-band") && document.querySelectorAll("#rows tr.prow").length === 12));
      check("training viewer: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    {
      const { ctx, page, errors } = await setup(browser, { width: 768, height: 1024 });
      await settled(page);
      await chooseLang(page, "ru");
      await settled(page);
      await trainOn(page);
      const band = norm(await page.textContent("#train-band"));
      check("training RU: the band and the switch are in Russian", /ОБУЧЕНИЕ/.test(band) && /вымышленные/i.test(band) && (await page.$eval("#train-toggle", (b) => b.textContent.trim())) === "Обучение", band);
      await openId(page, trainId(1));
      await page.click('#pc-actions button[data-act="transfer"]');
      await page.click("#pf-submit");
      await confirmYes(page);
      await page.waitForFunction(() => document.querySelector("#piece-page .pc-state .state").textContent.trim() === "В перемещении");
      check("training RU: actions in Russian", (await actionLabels(page)).join("|") === "Принять|Отменить перемещение", (await actionLabels(page)).join("|"));
      check("training RU: no tag wraps on the page", (await wrappedTags(page, "#piece-page")).length === 0);
      await back(page);
      await settled(page);
      check("training RU 768: no sideways scroll, no tag wraps in the list", (await noHScroll(page)) && (await wrappedTags(page, "#rows")).length === 0);
      await shot(page, "t03-training-ru-portrait");
      check("training RU: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
    {
      // a training list answer that arrives after the switch back must not be drawn over real stock
      const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
      await settled(page);
      await trainOn(page);
      mock.delay.train_list = 500;
      await page.evaluate(() => { singleChosen("store", "TRN-B"); filtersChanged(); });
      await page.click("#train-toggle");
      await page.waitForFunction(() => !S.training && S.list && !S.listBusy && document.querySelectorAll("#rows tr.prow").length === 50);
      await page.waitForTimeout(700);
      check("training stale: a late training answer is not drawn over real stock", (await rowCount(page)) === 50 && !(await colText(page, 2)).some((t) => /^TRN-/.test(t)));
      // and a piece page opened in training closes with the switch
      delete mock.delay.train_list;
      await trainOn(page);
      await openId(page, trainId(4));
      await page.$eval("#train-toggle", (b) => b.click());
      await page.waitForFunction(() => !S.training && !document.querySelector("#piece-page"));
      check("training: the open piece closes when the mode changes", !(await page.$("#piece-page")));
      check("training stale: no script errors", errors.length === 0, errors.join(" | "));
      await ctx.close();
    }
  });

  await run("kit css", async () => {
    const r = require("child_process").spawnSync(process.execPath, [path.join(__dirname, "..", "..", "..", "qa", "kit.cjs")], { encoding: "utf8" });
    check("kit: node qa/kit.cjs exits 0", r.status === 0, (r.stderr || r.stdout).trim().split("\n")[0]);
  });

  // Phones (guideline v2, section 4): one slim navy row with a menu button, the tabs pinned, rows of three lines.
  for (const [w, h] of [[390, 844], [360, 720]]) {
    await run("phone " + w, async () => {
      const L = "phone " + w;
      const { ctx, page, errors } = await setup(browser, { width: w, height: h }, { touch: true });
      await settled(page);
      const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
      const small = (sel) => page.$$eval(sel, (xs) => xs.filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((x) => (x.id || x.textContent || x.className).trim().slice(0, 24)));
      const tiny = () => page.$$eval("#app *", (ns) => ns.filter((n) => n.children.length === 0 && n.textContent.trim() && n.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(n).fontSize) < 11).map((n) => n.textContent.trim().slice(0, 20)));
      // nothing outside a table's own scrolling box may reach past the right edge
      const cut = () => page.$$eval("#main *", (ns) => ns.filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1 && !n.closest(".tbl-wrap, .table-wrap"); }).map((n) => (n.className || n.tagName) + " " + n.textContent.trim().slice(0, 16)).slice(0, 4));
      const TAPS = "#app button, #app a.kit-tab, #app select, #app input:not([type=hidden]):not([type=checkbox]):not([type=file]), #app summary";
      check(L + ": the header is one navy row of 56 px with a menu button", !!(await page.$("header.kit-head .kit-burger")) && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + ": the bar holds the wordmark, the short name and the burger only", (await barParts(page)) === "brand,title,burger" && (await barTitle(page)) === "Inventory", await barParts(page));
      check(L + ": tools, language and lock are not in the bar", !(await page.$(".kit-head .kit-lang")) && !(await page.$(".kit-head .kit-tool-wrap")) && !(await page.isVisible(".kit-head [data-part=lock]")));
      // the Training switch, 44 px, whole on the screen. Off: a row of its own right after the pinned block. On: the same row
      // inside the pinned block, under the tabs, so that what is pinned says it. The band comes after the block in both.
      const trainRow = () => page.evaluate(() => { const n = document.querySelector(".kit-tabs"), b = document.querySelector("#train-toggle"), r = b.getBoundingClientRect(), tb = document.querySelector("#train-band");
        const ts = [...n.querySelectorAll(".kit-tab")].map((t) => t.getBoundingClientRect());
        return { nav: Math.round(n.getBoundingClientRect().height), oneRow: ts.every((t) => t.top === ts[0].top && t.left >= 0 && t.right <= innerWidth && t.width >= 44 && t.height >= 44) && n.scrollWidth <= n.clientWidth && getComputedStyle(n).overflowX === "visible",
          own: b.parentElement.id === "train-bar" && document.querySelectorAll("#train-toggle, #train-bar").length === 2 && (S.training
            ? b.parentElement.previousElementSibling === n && !!tb && tb.previousElementSibling === n.closest(".kit-top")
            : !b.closest(".kit-top") && !tb && b.parentElement.previousElementSibling === document.querySelector("#app > .kit-top")),
          whole: r.height >= 44 && r.width >= 44 && r.left >= 0 && r.right <= innerWidth }; });
      const trainOk = (g) => g.nav <= 46 && g.oneRow && g.own && g.whole;
      let tg = await trainRow();
      check(L + ": the tabs are one row, the Training switch has its own row under the pinned part", trainOk(tg), JSON.stringify(tg));
      check(L + ": Pieces does not scroll sideways", await noH());
      check(L + ": nothing on Pieces is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
      check(L + ": everything to tap on Pieces is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      check(L + ": no text under 11 px on Pieces", (await tiny()).length === 0, (await tiny()).join());
      check(L + ": the counts by state take less room than a third of the screen", await page.$$eval("#totals .tot", (ts) => ts.length >= 5 && ts[ts.length - 1].getBoundingClientRect().bottom - ts[0].getBoundingClientRect().top < window.innerHeight / 3));
      check(L + ": the rows stand in the page, with no box of their own to scroll", await page.$eval(".tbl-wrap", (n) => n.scrollWidth <= n.clientWidth && getComputedStyle(n).overflowX === "visible"));
      check(L + ": the price of every row is on the screen", await page.$$eval("#rows .c-price", (ns) => ns.length > 10 && ns.every((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; })));
      await shot(page, "p01-pieces-" + w);
      // the menu
      await page.fill("#f-q", "ZZ"); await settled(page);
      await openMenu(page);
      check(L + ": the menu holds the person, the tools, the sections, the language and the lock", !!(await page.$("#kit-menu [data-part=tools]")) && !!(await page.$("#kit-menu [data-part=sections]")) && !!(await page.$("#kit-menu .kit-lang")) &&
        /Stock Manager/.test(await page.textContent("#kit-menu [data-part=person]")) && /Lock/.test(await page.textContent("#kit-menu [data-part=lock]")));
      check(L + ": the sections are listed, Pieces marked", (await page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join())) === "Pieces*,Review,Colibri,Import");
      check(L + ": opening the menu keeps the search", (await page.inputValue("#f-q")) === "ZZ");
      await page.waitForFunction(() => Math.round(document.querySelector("#kit-menu .kit-shell-panel").getBoundingClientRect().right) === window.innerWidth);
      check(L + ": the menu is a panel from the right edge and the header keeps its height", await page.$eval("#kit-menu .kit-shell-panel", (m) => { const r = m.getBoundingClientRect(); return r.left >= window.innerWidth * 0.1 && r.top === 0 && Math.round(r.bottom) === window.innerHeight; })
        && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56);
      check(L + ": everything in the menu is 44 px", (await small("#kit-menu button, #kit-menu a")).length === 0, (await small("#kit-menu button, #kit-menu a")).join());
      // keyboard focus stays in the panel: Shift+Tab from the close button and Tab past the last control wrap around
      await page.focus('#kit-menu [data-kit-key="close"]'); await page.keyboard.press("Shift+Tab");
      check(L + ": Shift+Tab from the close button stays in the menu", await page.evaluate(() => !!document.activeElement.closest("#kit-menu .kit-shell-panel")));
      for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
      check(L + ": Tab never leaves the menu", await page.evaluate(() => !!document.activeElement.closest("#kit-menu .kit-shell-panel")));
      await page.keyboard.press("Escape");
      check(L + ": Escape closes the menu and returns to its button", !(await page.$("#kit-menu")) && await page.evaluate(() => document.activeElement.matches("header.kit-head .kit-burger")));
      await page.fill("#f-q", ""); await settled(page);
      // pinned part
      const pin = await page.evaluate(() => { window.scrollTo(0, 500); const t = document.querySelector("#app > .top").getBoundingClientRect(); const o = [Math.round(Math.max(0, t.bottom)), window.innerHeight, window.scrollY, document.querySelector(".kit-head").getBoundingClientRect().bottom]; window.scrollTo(0, 0); return o; });
      check(L + ": scrolled, only the tab row stays pinned", pin[2] > 0 && pin[0] >= 44 && pin[0] <= 46 && pin[3] <= 1, pin.join());
      // a piece
      await page.click("#rows tr.prow .item"); await page.waitForSelector("#pc-title");
      // one step, with its own lookup: the page is redrawn when the piece's details arrive, and a handle taken a moment earlier would be measured detached
      const pc = await page.evaluate(() => { const n = document.querySelector("#piece-page"); const r = n.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), window.innerWidth, n.scrollWidth, n.clientWidth, document.documentElement.scrollWidth]; });
      const fit = await pageFits(page);
      check(L + ": the piece page is the full width of the screen and does not scroll sideways", fit.fits && pc[3] <= pc[4] + 1 && pc[5] <= pc[2] + 1, pc.join() + " " + JSON.stringify(fit));
      check(L + ": everything to tap on the piece card is 44 px", (await small("#piece-page button, #piece-page [role=tab]")).length === 0, (await small("#piece-page button, #piece-page [role=tab]")).join());
      await shot(page, "p02-piece-" + w);
      await back(page);
      for (const [hash, name] of [["#/review", "Review"], ["#/import", "Import"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(350);
        check(L + ": " + name + " does not scroll sideways", await noH());
        check(L + ": nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        check(L + ": everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
        check(L + ": no text under 11 px on " + name, (await tiny()).length === 0, (await tiny()).join());
        if (name === "Review") check(L + ": each review is a card — state, date and answers on screen without sideways scrolling", await page.evaluate(() => { const w = document.querySelector("#rv-table").closest(".tbl-wrap"); const inside = [...document.querySelectorAll("#rv-table tr.rrow td, #rv-table .rv-ans")].every((n) => { const r = n.getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1; }); return w.scrollWidth <= w.clientWidth + 1 && inside && document.querySelectorAll("#rv-table .rv-ans").length > 0; }));
        await shot(page, "p03-" + name.toLowerCase() + "-" + w);
      }
      // Russian, and Training (one more filter, one more column)
      await chooseLang(page, "ru"); await page.waitForTimeout(250);
      tg = await trainRow();
      check(L + " RU: the header is still one row of 56 px, the tabs one row, the Training switch under them", !(await page.$("#kit-menu")) && (await page.$eval(".kit-head", (n) => Math.round(n.getBoundingClientRect().height))) === 56 && trainOk(tg), JSON.stringify(tg));
      for (const [hash, name] of [["#/import", "Import"], ["#/review", "Review"], ["#/pieces", "Pieces"]]) {
        await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(350);
        check(L + " RU: " + name + " does not scroll sideways", await noH());
        check(L + " RU: nothing on " + name + " is cut off at the right", (await cut()).length === 0, (await cut()).join(" | "));
        check(L + " RU: everything to tap on " + name + " is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      }
      await settled(page);
      await shot(page, "p04-ru-pieces-" + w);
      await page.focus("#train-toggle"); await page.keyboard.press("Enter"); await page.waitForSelector("#train-band"); await settled(page);
      tg = await trainRow();
      check(L + " RU Training: the pressed switch keeps its row, now in the pinned part under the tabs, the band after it, and the focus", trainOk(tg) && await page.evaluate(() => document.activeElement.id === "train-toggle" && document.activeElement.getAttribute("aria-pressed") === "true"), JSON.stringify(tg));
      check(L + " RU Training: Pieces does not scroll sideways, nothing cut off", await noH() && (await cut()).length === 0, (await cut()).join(" | "));
      check(L + " RU Training: everything to tap is 44 px", (await small(TAPS)).length === 0, (await small(TAPS)).join());
      const pinned = () => page.evaluate(() => { window.scrollTo(0, 500); const t = document.querySelector("#app > .top").getBoundingClientRect(), b = document.querySelector("#train-toggle"), r = b.getBoundingClientRect();
        const o = { bottom: t.bottom, y: window.scrollY, pressed: b.getAttribute("aria-pressed"), top: r.top, end: r.bottom, h: r.height, hit: r.top >= 0 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b, pin: parseFloat(document.documentElement.style.getPropertyValue("--kit-pin-h")) }; window.scrollTo(0, 0); return o; });
      const pinOn = (p) => p.y > 0 && p.bottom <= 90 && p.pressed === "true" && p.top >= 44 && p.end <= p.bottom && p.h >= 44 && p.hit && Math.abs(p.pin - p.bottom - 8) <= 1;
      let pinT = await pinned();
      check(L + " RU Training: scrolled, the tabs and the pressed switch stay, within 90 px, and the room above a focused control follows", pinOn(pinT), JSON.stringify(pinT));
      await chooseLang(page, "en"); await page.waitForTimeout(250);
      pinT = await pinned();
      check(L + " EN Training: the same", pinOn(pinT), JSON.stringify(pinT));
      await chooseLang(page, "ru"); await page.waitForTimeout(250);
      await shot(page, "p05-ru-training-" + w);
      await page.click("#train-toggle"); await page.waitForFunction(() => !S.training && !document.querySelector("#train-band")); await settled(page);
      tg = await trainRow(); pinT = await pinned();
      check(L + " RU: switched off, the switch is back in its row that scrolls away", tg.own && tg.whole && pinT.bottom <= 90 && pinT.end <= pinT.bottom && !pinT.hit, JSON.stringify([tg, pinT]));
      // long tabs: counts of two and three digits. Two rows at most, and within 90 px pinned, in both languages
      for (const lang of ["en", "ru"]) for (const [rv, df] of [[12, 34], [99, 100], [128, 999]]) {
        await chooseLang(page, lang); await page.waitForTimeout(150);
        const tabs = await page.evaluate(([rv, df]) => { S.reviewCount = rv; S.diffCount = df; redrawHeader(); const ts = [...document.querySelectorAll(".kit-tab")].map((t) => t.getBoundingClientRect());
          return { text: document.querySelector(".kit-tabs").textContent, rows: new Set(ts.map((r) => Math.round(r.top))).size, in: ts.every((r) => r.left >= 0 && r.right <= innerWidth), last: ts.length }; }, [rv, df]);
        const p = await pinned();
        check(L + " " + lang.toUpperCase() + ": the tabs with counts of " + rv + " and " + df + " take two rows at most, 90 px pinned", tabs.last === 4 && tabs.text.includes(" " + rv + "Colibri " + df) && tabs.rows <= 2 && tabs.in && p.y > 0 && p.bottom <= 90, JSON.stringify([tabs, p.bottom]));
      }
      // with the same counts, Training on: only Pieces is left, so the switch under it always fits
      await page.evaluate(() => document.querySelector("#train-toggle").click()); await page.waitForSelector("#train-band"); await settled(page);
      const one = await page.$$eval(".kit-tab", (ns) => ns.length); pinT = await pinned();
      check(L + " RU Training: Pieces is the only tab, whatever the counts were", one === 1 && pinOn(pinT), JSON.stringify([one, pinT]));
      check(L + ": no script errors", errors.length === 0, errors.join());
      await ctx.close();
    });
  }
  await run("phone to tablet", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await settled(page);
    await openMenu(page);
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(200);
    check("phone turned: the full bar comes back, the burger stays, one menu still open", (await barParts(page)) === "brand,rule,title,lock,burger" && (await barTitle(page)) === "Inventory Management" &&
      (await page.$$("#kit-menu")).length === 1, await barParts(page));
    check("phone turned: the Training switch is back in the tab row, once", await page.evaluate(() => !!document.querySelector(".kit-tabs-side #train-toggle") && !document.querySelector("#train-bar") && document.querySelectorAll("#train-toggle").length === 1));
    check("phone turned: the list is still there", (await rowCount(page)) > 0);
    check("phone turned: no script errors", errors.length === 0, errors.join());
    await ctx.close();
  });

  // The confirms are the kit's: the tool's own box is gone from the built page; the photo question's words in Russian.
  await run("confirms on the kit", async () => {
    check("kit confirm: the built page has no confirm box of its own", !BUILT.includes("confirm-dialog") && !BUILT.includes("function confirmBox") && BUILT.includes("function kitConfirm(") && !BUILT.includes("ph-ask"));
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const ru = await page.evaluate(() => { setLang("ru"); const r = [tr("Remove this photo?"), tr("This cannot be undone."), tr("Remove photo"), tr("Keep photo"), tr("Serial number"), tr("Status"), tr("Store")]; setLang("en"); return r; });
    check("kit confirm (RU): the photo question and the list's labels are Russian", ru.join("|") === "Удалить это фото?|Это нельзя отменить.|Удалить фото|Оставить фото|Серийный номер|Статус|Магазин", ru.join("|"));
    check("kit confirm: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // ------------------------------------------------------------ guideline v4 switched on
  await run("the v4 look", async () => {
    check("v4: the built page carries the kit's fold", BUILT.includes("function kitFold("));
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 900 });
    await settled(page);
    const style = (sel, ...ps) => page.$eval(sel, (n, ps) => { const c = getComputedStyle(n); return ps.map((p) => c[p]).join("|"); }, ps);
    check("v4: the head of the list is filled, not a line", (await style("#list-head th:nth-child(2)", "backgroundColor")) === "rgb(211, 220, 233)", await style("#list-head th:nth-child(2)", "backgroundColor"));

    // a state is a word: no box, an icon only for the two exceptions, the alert colour only for what cannot be sold
    const words = () => page.evaluate(() => Object.keys(STATE_WORDS).map((s) => {
      const t = stateTag(s); document.querySelector("#main").append(t);
      const c = getComputedStyle(t), svg = t.querySelector("svg"), w = [...t.childNodes].pop().getBoundingClientRect(), i = svg && svg.getBoundingClientRect();
      const out = { s, text: t.textContent, color: c.color, box: c.borderTopWidth + c.backgroundColor + c.paddingLeft + c.textTransform, icon: svg ? [i.width, i.height, Math.round(w.left - i.right), svg.getAttribute("aria-hidden"), getComputedStyle(svg).stroke === c.color].join() : "" };
      t.remove(); return out;
    }));
    const NAVY = "rgb(0, 26, 74)", SLATE = "rgb(91, 100, 120)", ALERT = "rgb(140, 47, 47)";
    const colour = { reserved: NAVY, in_transit: NAVY, damaged: ALERT, not_received: ALERT };
    let ws = await words();
    check("state words: never a box", ws.length === 8 && ws.every((w) => w.box === "0pxrgba(0, 0, 0, 0)0pxnone"), JSON.stringify(ws.map((w) => w.box)));
    check("state words: Damaged and Not received in the alert colour, the held ones navy, the others slate", ws.every((w) => w.color === (colour[w.s] || SLATE)), JSON.stringify(ws.map((w) => [w.s, w.color])));
    check("state words: a 20 px icon only before Reserved and In transit, hidden from screen readers", ws.every((w) => w.icon === (["reserved", "in_transit"].includes(w.s) ? "20,20,6,true,true" : "")), JSON.stringify(ws.map((w) => [w.s, w.icon])));
    check("state words: EN", ws.map((w) => w.text).join() === "In stock,Reserved,Marketing,In transit,Damaged,Not received,Sold,In transfer", ws.map((w) => w.text).join());
    await chooseLang(page, "ru"); ws = await words();
    check("state words: RU, Reserved is В резерве", ws.map((w) => w.text).join() === "В наличии,В резерве,Маркетинг,В пути,Повреждено,Не получено,Продано,В перемещении", ws.map((w) => w.text).join());
    check("state words: the State filter says the same", (await page.textContent("#totals [data-state=reserved]")).endsWith("в резерве"));
    await chooseLang(page, "en");

    // the count of a tab: a number after the word
    await page.waitForFunction(() => document.querySelector("#tab-review .n") && document.querySelector("#tab-colibri .n"));
    const tab = await page.$eval("#tab-review", (t) => { const r = document.createRange(); r.selectNodeContents(t.firstChild); const n = t.querySelector(".n"); return { text: t.textContent, gap: n.getBoundingClientRect().left - r.getBoundingClientRect().right }; });
    check("tabs: Review 5, the number just after the word, no brackets", tab.text === "Review 5" && tab.gap >= 5 && tab.gap <= 12, JSON.stringify(tab));
    check("tabs: no number at 0", await page.evaluate(() => { const was = S.reviewCount; S.reviewCount = 0; setReviewTab(); const t = document.querySelector("#tab-review"), ok = t.textContent === "Review" && !t.querySelector(".n"); S.reviewCount = was; setReviewTab(); return ok && t.textContent === "Review 5"; }));

    // the Training switch: a full target in the row of the tabs
    const sw = await page.evaluate(() => { const b = document.querySelector("#train-toggle").getBoundingClientRect(), t = document.querySelector(".kit-tabs").getBoundingClientRect(); return { h: b.height, w: b.width, in: b.top >= t.top - 1 && b.bottom <= t.bottom + 1 }; });
    check("training switch: 44 px, in the row of the tabs", sw.h >= 44 && sw.w >= 44 && sw.in, JSON.stringify(sw));
    check("v4: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("widths of the screens", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1850, height: 1000 });
    await settled(page);
    const box = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) }; });
    const full = (b) => b.w >= 1780 && b.l <= 32 && b.l === 1850 - b.r;
    const id = await page.$eval("#rows tr.prow", (n) => n.getAttribute("data-piece"));
    const list = await box("#screen-pieces .tbl-wrap");
    check("1850: Pieces takes the whole width", full(list), JSON.stringify(list));
    await page.click("#tab-review"); await page.waitForSelector("#rv-rows tr.rrow");
    const rv = await box("#screen-review table.tbl");
    check("1850: Review takes the whole width", rv.w >= 1780, JSON.stringify(rv));
    await page.click("#tab-colibri"); await page.waitForSelector("#df-rows tr.drow");
    const df = await box("#df-table");
    check("1850: Colibri takes the whole width", df.w >= 1780, JSON.stringify(df));
    await page.click("#tab-import"); await page.waitForSelector("#imp-file", { state: "attached" });
    const im = await box("#screen-import");
    check("1850: Import stops at 1200 px, in the middle", im.w === 1200 && im.l === 1850 - im.r, JSON.stringify(im));
    await page.evaluate((i) => openPiece(i), id); await page.waitForSelector("#piece-page #pc-title");
    const pc = await box("#piece-page");
    check("1850: the piece page stops at 1200 px, in the middle", pc.w === 1200 && pc.l === 1850 - pc.r, JSON.stringify(pc));
    check("1850: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // A notice goes after 3 seconds; an error stays until it is closed.
  await run("toasts", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { clock: true });
    await settled(page);
    const shown = () => page.$eval("#toast", (t) => t.classList.contains("show"));
    const text = () => page.$eval("#toast", (t) => t.textContent.trim());
    await page.evaluate(() => toast("Zz saved."));
    await page.clock.fastForward(2900);
    const at29 = await shown();
    await page.clock.fastForward(200);
    check("toast: a notice goes after 3 seconds", at29 && !(await shown()));
    await page.evaluate(() => toast("Zz failed.", true));
    await page.clock.fastForward(60000);
    check("toast: an error is still there after a minute", (await shown()) && (await text()) === "Zz failed.");
    const x = await page.$eval("#toast .toast-x", (b) => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, name: b.getAttribute("aria-label"), hit: b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }; });
    check("toast: its close button is a full target with a name", x.w >= 44 && x.h >= 44 && x.name === "Close" && x.hit, JSON.stringify(x));
    await page.focus("#f-q"); await page.focus("#toast .toast-x"); await page.keyboard.press("Enter");
    check("toast: closed with the keyboard, the focus goes back to where it was", !(await shown()) && (await page.evaluate(() => document.activeElement.id)) === "f-q" && !(await page.$("#toast button")));
    // a notice while an error waits to be read stands above it, for its own 3 seconds; the error is still there after it
    await page.evaluate(() => { toast("Zz failed.", true); toast("Zz saved."); });
    const both = () => page.evaluate(() => { const box = (s) => { const n = document.querySelector(s); if (!n || !n.classList.contains("show")) return null; const r = n.getBoundingClientRect(); return { t: n.textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), x: !!n.querySelector(".toast-x") }; };
      return { err: box("#toast"), over: box("#toast-over") }; });
    const b1 = await both();
    check("toast: a notice does not take an unread error away, and stands above it", !!b1.err && b1.err.t === "Zz failed." && b1.err.x && !!b1.over && b1.over.t === "Zz saved." && b1.over.bottom <= b1.err.top && b1.over.top > 0, JSON.stringify(b1));
    await page.evaluate(() => toast("Zz saved again."));
    check("toast: the next notice takes the place of the notice, not of the error", (await both()).over.t === "Zz saved again." && (await both()).err.t === "Zz failed.");
    await page.clock.fastForward(3100);
    const b2 = await both();
    check("toast: the notice goes by itself, the error stays", !b2.over && !!b2.err && b2.err.t === "Zz failed.", JSON.stringify(b2));
    await page.evaluate(() => toast("Zz failed again.", true));
    check("toast: the next error takes the place of the error", (await both()).err.t === "Zz failed again.");
    await page.click("#toast .toast-x"); await page.evaluate(() => toast("Zz saved."));
    const b3 = await both();
    check("toast: the error closed, a notice stands in its usual place", !b3.over && !!b3.err && b3.err.t === "Zz saved." && !b3.err.x, JSON.stringify(b3));
    await page.clock.fastForward(3100);
    check("toast: and goes by itself", !(await shown()));
    // on a phone with a question open both are at the top, one under the other
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => { kitConfirm({ title: "Zz?", ok: "Zz it", lang: "en" }); toast("Zz failed.", true); toast("Zz saved."); });
    await page.waitForSelector(".kit-dlg");
    const b4 = await both();
    check("toast: a phone with a question open: neither lies over the other nor over the question's buttons", !!b4.err && !!b4.over && b4.over.top >= b4.err.bottom && b4.over.bottom < 400, JSON.stringify(b4));
    await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".kit-dlg"));
    // the question opens after the notice: its sheet comes from the bottom, where the notice stands over the error
    await page.evaluate(() => { toast("Zz failed.", true); toast("Zz saved."); }); await page.waitForTimeout(250);
    const over = () => page.evaluate(() => { const n = document.querySelector("#toast-over"), r = n.getBoundingClientRect(), lies = [...document.querySelectorAll(".kit-dlg button")].some((b) => { const q = b.getBoundingClientRect(); return q.width && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top; }); return { seen: n.classList.contains("show") && getComputedStyle(n).opacity !== "0", lies }; });
    const b5 = await over();
    await page.evaluate(() => { kitConfirm({ title: "Zz?", ok: "Zz it", lang: "en" }); }); await page.waitForSelector(".kit-dlg"); await page.waitForTimeout(400);
    const b6 = await over();
    check("toast: a phone, the question opens after the notice: the notice is not seen over its buttons", b5.seen && !b6.seen, JSON.stringify([b5, b6]));
    await page.evaluate(() => toast("Zz saved again.")); await page.waitForTimeout(250);
    const b7 = await over(), b8 = await both();
    check("toast: a notice that comes while the question is open is seen, clear of its buttons and of the error", b7.seen && !b7.lies && b8.over.top >= b8.err.bottom, JSON.stringify([b7, b8]));
    await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".kit-dlg"));
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.click("#toast .toast-x"); await page.clock.fastForward(3100);
    await page.evaluate(() => { toast("Zz saved."); }); await page.clock.fastForward(2000);
    await page.evaluate(() => { toast("Zz failed.", true); }); await page.clock.fastForward(5000);
    check("toast: the time of the notice before it does not take the error away", await shown());
    // beside an open panel the error can be closed too: the panel stays, and the keyboard stays in it
    await page.evaluate(() => {
      const wrap = el("div", { class: "modal-wrap", id: "zz-panel" }, el("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "Zz" }, el("input", { id: "zz-in" })));
      document.body.append(wrap); window.__zz = kitLayer(wrap, {});
    });
    await page.click("#toast .toast-x");
    check("toast: an error over an open panel is closed with its button, the panel stays", !(await shown()) && await page.evaluate(() => kitLayerOpen() && !!document.activeElement.closest("#zz-panel")), await page.evaluate(() => document.activeElement.outerHTML.slice(0, 80)));
    await page.evaluate(() => { __zz.close(); toast("Zz failed.", true); kitConfirm({ title: "Zz?", ok: "Zz it", lang: "en" }); });
    await page.waitForSelector(".kit-dlg");
    check("toast: while a question is open the error stays but shows no button to tap", (await shown()) && await page.evaluate(() => getComputedStyle(document.querySelector("#toast .toast-x")).visibility === "hidden"));
    await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".kit-dlg"));
    check("toast: the question answered, the error can be closed again", (await shown()) && await page.evaluate(() => getComputedStyle(document.querySelector("#toast .toast-x")).visibility === "visible"));
    // Training and the lock take an error away
    await page.click("#train-toggle"); await page.waitForFunction(() => S.training);
    check("toast: the Training switch takes an error of the other mode away", (await text()) !== "Zz failed." || !(await shown()));
    await settled(page);
    await page.evaluate(() => { toast("Zz failed.", true); toast("Zz saved."); lockDown(); });
    check("toast: the lock takes an open error off the page", !(await text()).includes("Zz failed.") && !(await page.$("#toast .toast-x")), await text());
    check("toast: and the notice over it", await page.evaluate(() => { const o = document.querySelector("#toast-over"); return !!o && !o.classList.contains("show") && !o.textContent; }));
    check("toast: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // Everything open over the page: a redraw leaves it alone, the lock and the Training switch close it.
  await run("open panels", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const openPanel = () => page.evaluate(() => {
      const wrap = el("div", { class: "modal-wrap", id: "zz-panel" }, el("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": "Zz" }, el("input", { id: "zz-in" })));
      document.body.append(wrap); window.__left = [];
      window.__zz = kitLayer(wrap, { onClose: (why) => window.__left.push(why) });
    });
    const shut = () => page.evaluate(() => ({ inert: document.querySelector("#app").inert, typed: (document.querySelector("#zz-in") || {}).value, focus: document.activeElement.id }));
    await openPanel(); await page.fill("#zz-in", "Zz typed");
    await page.evaluate(() => renderAll());
    let st = await shut();
    check("panel: a redraw behind an open panel keeps the page shut, the text and the focus", st.inert === true && st.typed === "Zz typed" && st.focus === "zz-in", JSON.stringify(st));
    await page.evaluate(() => __zz.close());
    st = await shut();
    check("panel: closed, the page is free again", st.inert === false && !(await page.$("#zz-panel")), JSON.stringify(st));

    const closed = () => page.evaluate(() => !document.querySelector("#zz-panel, .kit-confirm, #kit-menu, #facet-pop") && !kitLayerOpen());
    await openPanel();
    await page.evaluate(() => { window.__ans = "open"; kitConfirm({ title: "Zz question", ok: "Zz yes", cancel: "Zz no", lang: "en" }).then((a) => { window.__ans = a; }); });
    await page.waitForSelector(".kit-confirm");
    await page.evaluate(() => setTraining(true));
    await page.waitForFunction(() => S.training && window.__ans !== "open");
    check("panel: the Training switch closes the panel and the question over it, as Cancel", (await closed()) && await page.evaluate(() => __left.length === 1 && !__ans && document.querySelector("#app").inert === false), JSON.stringify(await page.evaluate(() => [__left, __ans])));
    await settled(page);
    await page.click('.th-filter[data-facet="state"]'); await page.waitForSelector("#facet-pop");
    await page.evaluate(() => setTraining(false));
    check("panel: the Training switch closes an open checklist", await closed());
    await settled(page);
    await openPanel();
    await page.evaluate(() => lockDown());
    check("panel: the lock closes the panel through the kit, without asking", (await closed()) && await page.evaluate(() => __left.length === 1 && S.locked && document.querySelector("#app").inert === true), JSON.stringify(await page.evaluate(() => __left)));
    await login(page); await settled(page);
    await page.click('.th-filter[data-facet="state"]'); await page.waitForSelector("#facet-pop");
    await page.evaluate(() => lockDown());
    check("panel: the lock closes an open checklist", await closed());
    check("panel: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("error panel", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const look = await page.evaluate(() => {
      window.__again = 0; const p = errorPanel("Zz title", "Zz text", () => { window.__again++; }); document.querySelector("#main").append(p);
      const c = getComputedStyle(p), h = getComputedStyle(p.querySelector(".err-h")), b = p.querySelector("button"); b.click();
      const out = { role: p.getAttribute("role"), line: c.borderLeftWidth + c.borderLeftColor + c.borderTopWidth, bg: c.backgroundColor, h: h.fontFamily.split(",")[0] + h.fontWeight, tap: b.getBoundingClientRect().height, label: b.textContent, again: window.__again }; p.remove(); return out; });
    check("error panel: white, a 2 px alert line at the left, a Palatino title that is not bold, Try again", look.role === "alert" && look.line === "2pxrgb(140, 47, 47)0px" && look.bg === "rgb(255, 255, 255)" && /Palatino/.test(look.h) && /400$/.test(look.h) && look.tap >= 44 && look.label === "Try again" && look.again === 1, JSON.stringify(look));
    check("error panel: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // A sum: a space that does not break between its thousands and before its unit, and a true minus
  await run("sums", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const s = await page.evaluate(() => [fmtUZS(31500000), fmtUZS(-1234567), fmtUZS(0), fmtUZS(null), fmtMoney(-500), fmtMoney(1000), fmtAmount(12345.5), fmtAmount(-12345), fmtAmount(7)].join("|"));
    check("sums: thousands, minus, unit", s === "31\u00a0500\u00a0000|\u22121\u00a0234\u00a0567|0|\u2014|\u2212500\u00a0so'm|1\u00a0000\u00a0so'm|12\u00a0345.50|\u221212\u00a0345|7", JSON.stringify(s));
    const m = await page.evaluate(() => originBody({ receipt: {} }, { match_quality: "exact", vat_pct: 12, invoice_price: 12500, currency: "EUR", margin_uzs: -1000000, margin_pct: -5.2 }).map((n) => n.textContent).join(" "));
    check("sums: a loss on the cost tab, the share too", m.includes("\u22121\u00a0000\u00a0000\u00a0so'm \u00b7 \u22125.2%") && m.includes("12\u00a0500\u00a0EUR"), m);
    const cell = await page.$eval("#rows td.c-price", (n) => n.textContent);
    check("sums: in the list too, the unit with its number", /^[\d\u00a0]+\u00a0so'm$/.test(cell), JSON.stringify(cell));
    check("sums: no script errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // One Russian word for a thing: each source file adds its own words, and a key stands in one of them, once.
  await run("one translation a key", async () => {
    const fs = require("fs"), path = require("path"), vm = require("vm"), dir = path.join(__dirname, "..");
    const read = (names) => names.map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]);
    const twice = (files) => {
      const at = {}; let blocks = 0, keys = 0;
      for (const [f, src] of files) for (const m of src.matchAll(/(?:const RU = |Object\.assign\(RU, )(\{[\s\S]*?\n\})/g)) {
        blocks++;
        const real = Object.keys(vm.runInNewContext("(" + m[1] + ")")).length, own = new Set();
        // the keys as they are written, so that one written twice in the same list is seen too
        for (const k of m[1].replace(/^\s*\/\/.*$/gm, "").replace(/"((?:[^"\\]|\\.)*)"\s*(?=[,}\n])/g, "0").matchAll(/(?:"((?:[^"\\]|\\.)*)"|([A-Za-z_]\w*))\s*:/g)) { const key = k[1] === undefined ? k[2] : JSON.parse('"' + k[1] + '"'); own.add(key); (at[key] = at[key] || []).push(f); }
        if (own.size !== real) return { bad: [f + ": " + own.size + " keys read, " + real + " there"], blocks, keys };
        keys += real;
      }
      return { bad: Object.keys(at).filter((k) => at[k].length > 1).map((k) => k + " (" + at[k].join(", ") + ")"), blocks, keys };
    };
    const names = fs.readdirSync(dir).filter((f) => f.endsWith(".js")), files = read(names), now = twice(files);
    check("words: no key has two translations", now.keys > 400 && now.blocks >= 10 && now.bad.length === 0, now.bad.join() + " " + now.blocks + "/" + now.keys);
    const plus = (src) => twice(files.concat([["zz.js", src]])).bad.join();
    check("words: the check sees a key given a second time, in another file or in the same list", plus('Object.assign(RU, {\n  "Close": "Зз",\n});') === "Close (app.js, zz.js)" && plus('Object.assign(RU, {\n  "Zz": "а",\n  "Zz": "б",\n});') === "Zz (zz.js, zz.js)", plus('Object.assign(RU, {\n  "Zz": "а",\n  "Zz": "б",\n});'));
    const { ctx, page } = await setup(browser, { width: 1024, height: 768 });
    await settled(page);
    const t = await page.evaluate(() => { setLang("ru"); const r = [tr("Load"), tr("Load date"), tr("Arrival date")].join(); setLang("en"); return r; });
    check("words: Load is the button, Load date the column, Arrival date the word of the file", t === "Загрузить,Дата загрузки,Дата прихода", t);
    await ctx.close();
  });

  // ------------------------------------------------------------ the states of qa/states.js (pictures, the shared v4 checks)
  await run("states", async () => {
    const T = require("../../../qa/lib/v4tools.cjs"), lost = [];
    const states = require("./states");
    for (const state of states) {
      try {
        const o = await T.open(browser, { tool: "inventory", state, lang: "ru", w: 1024, h: 768 });
        for (const sel of [].concat(state.here)) if (!(await o.page.isVisible(sel))) lost.push(state.name + ": " + sel + " is not drawn");
        const tab = await o.page.evaluate(() => { const t = document.querySelector(".kit-tab[aria-current=page]"); return t && t.getAttribute("href"); });
        if (tab !== state.tab) lost.push(state.name + ": the tab " + tab);
        if (o.errors.length) lost.push(state.name + ": " + o.errors.join(" | "));
        await o.close();
      } catch (e) { lost.push(state.name + ": " + e.message.split("\n")[0]); }
    }
    check("states: every screen of qa/states.js is reached and drawn, with no script error", states.length > 20 && lost.length === 0, lost.join(" || "));
  });
};
