// The CRM's checks, the list in Russian, on a phone and an iPad, Insights and the Cockpit, the look and the size of the page.
// Run by qa/test.js: node qa/test.js phone
const { path, os, BUILT, handedOver, check, setup, settled, cardTab, noHScroll, norm, barParts, barTitle, openMenu,
  closeMenu, measure, execFileSync } = require("./lib");

module.exports = async (run, browser) => {
  // ------------------------------------------------------------- Russian
  await run("phone 1: Russian", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 1440, height: 900 }, { locale: "ru-RU" });
    await settled(page);
    check("ru: the add button", (await page.textContent('.toolbar [data-act="add-client"]')).includes("Добавить клиента"));
    await page.click('.toolbar [data-act="add-client"]');
    await page.waitForSelector("#addwrap .addbox");
    const t = await page.textContent("#addwrap");
    check("ru: the form", ["Добавить клиента", "Номер телефона", "Как познакомились", "Пришёл(ла) в бутик", "Ответственный"].every((x) => t.includes(x)), t.slice(0, 200));
    await page.keyboard.press("Escape");
    check("ru: Escape closes it", !(await page.$("#addwrap")));
    const ruPills = await page.evaluate(async () => { setFilter({ status: "lead" }); return true; });
    await page.waitForSelector("#list-host[aria-busy='false']");
    const ruPill = await page.textContent("#fpills .fpill");
    check("ru: the pill", ruPills && /Статус/.test(ruPill) && /Обращения из Telegram/.test(ruPill), ruPill);
    check("ru: the filters button counts in Russian", (await page.textContent(".filters-toggle")).includes("Фильтры (1)"),
      await page.textContent(".filters-toggle"));
    await page.click(".filters-toggle");
    await page.waitForSelector(".toolbar.open #filters select");
    const ruPanel = await page.textContent("#filters");
    check("ru: the panel", ["Статус", "Ответственный", "Записи", "Сортировка"].every((x) => ruPanel.includes(x)), ruPanel.slice(0, 160));
    await page.keyboard.press("Escape");
    await page.evaluate(() => resetFilters());
    await page.waitForSelector("#list-host[aria-busy='false']");
    await page.click('.toolbar [data-act="export"]');
    await page.waitForSelector("#expwrap .expbox");
    const te = await page.textContent("#expwrap");
    check("ru: the download dialog", ["Скачать .xlsx", "Включить номера телефонов", "Будет скачано записей"].every((x) => te.includes(x)), te.slice(0, 200));
    await page.keyboard.press("Escape");
    check("ru: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  // --------------------------------------------------------------- a phone
  await run("phone 2: a phone", async () => {
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await settled(page);
    check("phone: the add button is in the search row", await page.isVisible('.toolbar [data-act="add-client"]'));
    check("phone: no sideways scroll", await noHScroll(page));
    await page.click('.toolbar [data-act="add-client"]');
    await page.waitForSelector("#addwrap .addbox");
    check("phone: the form fills the screen", await page.$eval("#addwrap .addbox", (n) => n.getBoundingClientRect().width > 380));
    const m = await measure(page, "#addwrap");
    check("phone: every tap target at least 44 px", m.small.length === 0, m.small.join(", "));
    check("phone: no text under 12 px", m.tiny.length === 0, [...new Set(m.tiny)].join(", "));
    check("phone: nothing overflows sideways", await page.$eval("#addwrap .addbox", (n) => n.scrollWidth <= n.clientWidth + 1));
    await page.click("#addwrap .close");
    check("phone: the close button works", !(await page.$("#addwrap")));
    await page.click(".filters-toggle");
    await page.waitForSelector(".toolbar.open");
    // the CRM's own menu went on 24 Dec 2026 (slice 6.5b): both are in the search bar, the filters open under it
    check("phone: adding a client is beside the search", (await page.textContent('.toolbar [data-act="add-client"]')).includes("Add a client"));
    check("phone: so is the download", (await page.textContent('.toolbar [data-act="export"]')).includes("Download .xlsx"));
    check("phone: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("phone 3: the cockpit", async () => {
    // the cockpit: a rep's own cabinet beside the list of all clients
    const { ctx, page, calls, errors } = await setup(browser, { width: 1180, height: 820 }, { pass: "rep" });
    await settled(page);
    const tabs = await page.$$eval(".kit-top .kit-tab", (ts) => ts.map((t) => t.textContent.trim()));
    check("cockpit: a rep has All clients and My clients side by side", tabs[0] === "All clients" && tabs[1] === "My clients", tabs.join("|"));
    await page.click('.kit-tab[data-view="cockpit"]');
    await page.waitForSelector("#ck-dates");
    const txt = async (sel) => (await page.textContent(sel)).replace(/\s+/g, " ").trim();
    check("cockpit: opens on the rep's own cabinet, with no rep picker", (await txt("#ck-title")) === "Zz Rep A. · my clients" && !(await page.$("#ck-rep"))
      && calls.some((c) => c.action === "cockpit" && !c.rep), await txt("#ck-title"));
    check("cockpit: the headline figures", /My clients\s*\d+/.test(await txt("#ck-kpi-clients")) && /To contact\s*4/.test(await txt("#ck-kpi-contact"))
      && /3 never approached · 1 not for 230 days/.test(await txt("#ck-kpi-contact")) && /Dates, next 30 days\s*2/.test(await txt("#ck-kpi-dates")) && /Contacted, last 30 days\s*2/.test(await txt("#ck-kpi-touched")),
      await txt("#ck-kpis"));
    const drows = await page.$$eval("#ck-dates tbody tr", (rs) => rs.map((r) => r.textContent.replace(/\s+/g, " ").trim()));
    check("cockpit dates: missed, today, ahead, in that order, with what each is", drows.length === 4 && /3 days ago/.test(drows[0]) && /Child's birthday/.test(drows[0])
      && /today/.test(drows[1]) && /Birthday · turns 40/.test(drows[1]) && /in 11 days/.test(drows[2]) && /Wedding · 12 years/.test(drows[2]) && /do not contact/.test(drows[2])
      && /date to confirm/.test(drows[3]), drows.join(" || "));
    const crows = await page.$$eval("#ck-contact tbody tr", (rs) => rs.map((r) => r.textContent.replace(/\s+/g, " ").trim()));
    check("cockpit to contact: why each is listed, and the value behind them", crows.length === 4 && /not approached for 301 days/.test(crows[0]) && /412/.test(crows[0])
      && /never approached/.test(crows[1]) && /Prospect/.test(crows[2]), crows.join(" || "));
    const frows = await page.$$eval("#ck-follow tbody tr", (rs) => rs.map((r) => r.textContent.replace(/\s+/g, " ").trim()));
    check("cockpit follow-ups: thank-you after two days, next idea after two months", frows.length === 2 && /Thank-you/.test(frows[0]) && /3 days ago/.test(frows[0])
      && /Next idea/.test(frows[1]), frows.join(" || "));
    check("cockpit requests: what the client asked for", /Asked for the bracelet in size 17\./.test(await txt("#ck-missed")) && /Zz Brand/.test(await txt("#ck-missed")));
    // that client does not want to be contacted: said beside the name, as in the dates; the request stays; nothing in the row calls or writes
    // (that its page has no way either: points.js, which opens every row)
    const mrow = await page.$eval("#ck-missed tbody tr", (r) => ({ who: r.querySelector("td, th").textContent.replace(/\s+/g, " ").trim(), ways: r.querySelectorAll('a, [href^="tel:"], [href*="t.me/"], [href*="wa.me/"]').length, presses: [...r.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent) }));
    check("cockpit requests: a client who is not to be contacted is marked, as in the dates", / · do not contact$/.test(mrow.who) && / · do not contact/.test(drows[2]), mrow.who);
    check("cockpit requests: nothing in that row calls or writes", mrow.ways === 0 && mrow.presses.every((x) => /^Open /.test(x)), JSON.stringify(mrow));
    await page.evaluate(() => setLang("ru")); await page.waitForSelector("#ck-missed"); check("cockpit requests (RU): marked", / · не беспокоить$/.test((await txt("#ck-missed tbody tr td, #ck-missed tbody tr th"))), await txt("#ck-missed tbody tr td, #ck-missed tbody tr th"));
    // the database from before slice 6.7 sends no word of it: no mark, no fault
    await page.evaluate(() => { setLang("en"); for (const r of S.ck.doc.missed) delete r.do_not_contact; renderCockpit(); });
    check("cockpit requests: not told, no mark and no fault", !/contact|undefined/.test(await txt("#ck-missed tbody")) && (await page.$$("#ck-missed tbody tr")).length === 1 && errors.length === 0, await txt("#ck-missed tbody"));
    check("cockpit: the rep's clients, highest spend first, with a way to the full list", (await page.$$("#ck-clients tbody tr")).length > 0
      && calls.some((c) => c.action === "clients" && c.client_owner === "Zz Rep A." && c.record_type === "client" && !c.type && c.limit === 25) && /Open all \d+ in the list/.test(await txt("#ck-clients-all")));
    // a row opens the client card
    await page.click("#ck-contact tbody tr:first-child");
    await page.waitForSelector("#drawer[aria-busy='false']");
    check("cockpit: a row opens the client's card", calls.some((c) => c.action === "client"));
    await page.click("#card-back");
    await page.waitForFunction(() => !document.querySelector("#drawer.open"));
    await page.click("#ck-clients-all");
    await settled(page);
    check("cockpit: the full list opens filtered to the rep", (await page.getAttribute('.kit-tab[data-view="clients"]', "aria-current")) === "page"
      && calls.filter((c) => c.action === "clients").pop().client_owner === "Zz Rep A.");
    check("cockpit: no sideways scroll and no errors", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("phone 4: someone who is not a rep chooses whose cockpit to look at", async () => {
    // someone who is not a rep chooses whose cockpit to look at
    const { ctx, page, calls, errors } = await setup(browser, { width: 1180, height: 820 }, { view: "cockpit" });
    await page.waitForSelector("#ck-rep");
    const tabs = await page.$$eval(".kit-top .kit-tab", (ts) => ts.map((t) => t.textContent.trim()));
    check("cockpit: without a book of their own the tab is called Cockpit and asks whose", tabs[1] === "Cockpit" && !(await page.$("#ck-dates"))
      && (await page.$$eval("#ck-rep option", (os) => os.map((o) => o.textContent.trim()).join("|"))) === "Choose a sales rep|Zz Rep A.|Zz Rep B.");
    await page.selectOption("#ck-rep", "Zz Rep B.");
    await page.waitForSelector("#ck-dates");
    check("cockpit: the chosen rep's cabinet loads", (await page.textContent("#ck-title")).trim() === "Zz Rep B. · clients" && calls.some((c) => c.action === "cockpit" && c.rep === "Zz Rep B."));
    await page.click('.kit-lang button[lang="ru"], .lang button[lang="ru"], button[data-lang="ru"]').catch(() => {});
    check("cockpit: no errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("phone 5: phone", async () => {
    // phone
    const { ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { pass: "rep", view: "cockpit", touch: true });
    await page.waitForSelector("#ck-dates");
    check("cockpit phone: fits the screen, every row a 44 px target", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1
      && [...document.querySelectorAll("#cockpit-host tbody tr, #cockpit-host button, #cockpit-host select")].every((n) => n.getBoundingClientRect().height >= 44)),
      await page.evaluate(() => document.documentElement.scrollWidth + " / " + [...document.querySelectorAll("#cockpit-host tbody tr, #cockpit-host button, #cockpit-host select")].filter((n) => n.getBoundingClientRect().height < 44).map((n) => n.id || n.className || n.tagName).join(",")));
    check("cockpit phone: no errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("phone 6: the shared design", async () => {
    // the shared design (guideline v2): the kit's top bar and menu (ui/shell.js kitHeader), one look
    const { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { dark: true });
    await settled(page);
    const h = await page.evaluate(() => { const cs = (q) => getComputedStyle(document.querySelector(q)); return {
      head: cs("header.kit-head").backgroundColor, body: cs("body").backgroundColor, theme: document.documentElement.getAttribute("data-theme"),
      bars: document.querySelectorAll("header.kit-head.kit-bar").length, old: !!document.querySelector(".top-row, .lock-state, .kit-tool-wrap, [data-kit-menu], .kit-head > .kit-lang"),
      title: document.title, themeBtn: !![...document.querySelectorAll(".kit-head button")].find((b) => /light and dark/i.test(b.title || "")), board: !!document.querySelector('.kit-head a[href="../board/"]'),
      radius: [...document.querySelectorAll(".btn, .stat, input, .toolbar")].every((n) => getComputedStyle(n).borderTopLeftRadius === "0px"),
      shadow: [...document.querySelectorAll(".btn, .stat, .list-wrap")].every((n) => getComputedStyle(n).boxShadow === "none"),
      tab: cs('.kit-tab[aria-current="page"]').borderBottomColor }; });
    check("bar: one kit bar, navy-deep, none of the CRM's own bar left", h.head === "rgb(0, 26, 74)" && h.bars === 1 && !h.old && h.title === "Delardi CRM" && !h.board, JSON.stringify(h));
    check("design: one look, even on a device set to dark, no theme switch", h.theme === null && h.body === "rgb(255, 255, 255)" && !h.themeBtn, JSON.stringify(h));
    check("design: square corners, no shadows, navy underline on the tab in use", h.radius && h.shadow && h.tab === "rgb(8, 41, 102)", JSON.stringify(h));
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(150);
    check("bar 1024: wordmark, rule, full name, person, Lock, burger", (await barParts(page)) === "brand,rule,title,person,lock,burger", await barParts(page));
    check("bar 1024: the full name and the person", (await barTitle(page)) === "CRM" && norm(await page.textContent("header.kit-head [data-part=person]")) === "Tester");
    // the amounts switch left the bar for the menu, at every width, on 24 Dec 2026 (slice 6.5b)
    await openMenu(page);
    const eye = "#kit-menu .discreet";
    check("menu: Hide amounts is a switch in it, and it works", (await page.getAttribute(eye, "aria-pressed")) === "false" && norm(await page.textContent(eye)) === "Hide amounts" && !(await page.$("header.kit-head :is([id], .discreet)")));
    await page.click(eye);
    await page.waitForFunction(() => S.discreet === true);
    check("menu: amounts hidden from it, the switch shows it", (await page.getAttribute(eye, "aria-pressed")) === "true");
    await page.click(eye);
    await page.waitForFunction(() => S.discreet === false);
    check("menu: the person and the note (can edit)", norm(await page.textContent("#kit-menu .kit-p-who")) === "Tester" && norm(await page.textContent("#kit-menu .kit-p-note")) === "can edit");
    const items = await page.$$eval("#kit-menu [data-part=tools] li", (ls) => ls.map((l) => l.textContent.trim()).join("|"));
    check("menu: the registry's tools, this one marked", items === "Registry|Inventory|CRM|Catalogue|Tasks|Performance|Labels|Access" && (await page.textContent('#kit-menu [data-part=tools] [aria-current="page"]')).trim() === "CRM", items);
    const secs = () => page.$$eval("#kit-menu [data-part=sections] a", (ns) => ns.map((n) => n.textContent + (n.getAttribute("aria-current") === "page" ? "*" : "")).join());
    check("menu: this tool's sections are its tabs, All clients current", (await secs()) === "All clients*,Cockpit,Insights", await secs());
    await page.evaluate(() => { window.__same = 1; });
    await page.click("#kit-menu [data-part=sections] a >> text=Insights");
    await page.waitForSelector("#ins-host");
    check("menu: a section chosen in it is shown in place, without reloading the page", await page.evaluate(() => window.__same === 1 && S.view === "insights" && !document.querySelector("#kit-menu"))
      && (await page.getAttribute('.kit-tab[data-view="insights"]', "aria-current")) === "page");
    await openMenu(page);
    check("menu: and is marked next time", (await secs()) === "All clients,Cockpit,Insights*", await secs());
    // opened as crm/index.html, the sections ("./") are still this page: shown in place
    await page.evaluate(() => history.replaceState(history.state, "", location.pathname + "index.html" + location.search));
    await page.click("#kit-menu [data-part=sections] a >> text=All clients");
    await settled(page);
    check("menu: opened as crm/index.html, a section is still shown in place", await page.evaluate(() => window.__same === 1 && S.view === "clients" && /\/crm\/index\.html$/.test(location.pathname)),
      await page.evaluate(() => ({ same: window.__same, view: typeof S === "undefined" ? null : S.view, url: location.href })));
    await page.evaluate(() => history.replaceState(history.state, "", location.pathname.replace(/index\.html$/, "") + location.search));
    await page.setViewportSize({ width: 768, height: 1024 }); await page.waitForTimeout(150);
    check("bar 768: wordmark, rule, full name, Lock, burger", (await barParts(page)) === "brand,rule,title,lock,burger", await barParts(page));
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(150);
    check("bar 390: wordmark, short name, burger", (await barParts(page)) === "brand,title,burger", await barParts(page));
    for (const w of [390, 768, 1024]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(80);
      check(`bar ${w}: one 56 px row, a 44 px burger for the kit's menu, no sideways scroll`, await page.evaluate(() => { const b = document.querySelector("header.kit-head .kit-burger"); if (!b) return false;
        const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && b.getAttribute("aria-controls") === "kit-menu" && Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56
          && document.documentElement.scrollWidth <= innerWidth + 1; }));
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(80);
    await openMenu(page);
    check("menu 390: the amounts switch is in the menu on a phone", await page.isVisible("#kit-menu .discreet"));
    await page.click('#kit-menu [data-kit-key="lang:ru"]');
    await page.waitForFunction(() => document.documentElement.lang === "ru");
    check("menu 390: a language change keeps one menu open", (await page.$$("#kit-menu")).length === 1 && norm(await page.textContent("#kit-menu .kit-p-note")) === "может редактировать");
    await closeMenu(page);
    for (const w of [360, 768]) {
      await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(80);
      check(`bar RU ${w}: Клиенты, one 56 px row, no sideways scroll`, (await barTitle(page)) === "Клиенты" && await page.title() === "Delardi Клиенты"
        && await page.evaluate(() => Math.round(document.querySelector("header.kit-head").getBoundingClientRect().height) === 56 && document.documentElement.scrollWidth <= innerWidth + 1), await barTitle(page));
    }
    await page.evaluate(() => setLang("en"));
    // Lock from the menu: the menu goes, the page hands over
    await page.setViewportSize({ width: 1024, height: 768 }); await page.waitForTimeout(80);
    await openMenu(page);
    await page.click("#kit-menu .kit-p-lock");
    await handedOver(page);
    check("menu: Lock in it closes and removes the menu and hands over", !(await page.$("#kit-menu")) && await page.evaluate(() => S.locked));
    check("design: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("phone 7: a view-only person", async () => {
    // a view-only person: the note says so
    const { ctx, page, errors } = await setup(browser, { width: 1024, height: 768 }, { pass: "viewer" });
    await settled(page);
    await openMenu(page);
    check("menu: view only, said under the person", norm(await page.textContent("#kit-menu .kit-p-note")) === "view only" && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
  await run("phone 8: no dark mode left anywhere", async () => {
    // no dark mode left anywhere: not in the built page, and a theme remembered from before changes nothing
    check("theme: the built page has no dark theme (data-theme, prefers-color-scheme, sysdark, board_theme)", !/data-theme|prefers-color-scheme|sysdark|board_theme/.test(BUILT),
      (BUILT.match(/.{40}(data-theme|prefers-color-scheme|sysdark|board_theme).{40}/) || [""])[0]);
    // none at all since 23 Dec 2026 (slice 6.5a): the navy one lay over the figures, and went too
    check("theme: no second (white) monogram for a dark page", (BUILT.match(/class="watermark/g) || []).length === 0);
    const look = async (stored) => {
      const { ctx, page } = await setup(browser, { width: 1280, height: 800 }, { dark: !!stored });
      if (stored) { await page.evaluate(() => localStorage.setItem("board_theme", "dark")); await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && !S.locked); }
      await settled(page); await page.waitForTimeout(300);
      const png = await page.screenshot();
      await ctx.close();
      return png;
    };
    const plain = await look(false), dark = await look(true);
    check("theme: the page looks the same with board_theme = dark stored as with nothing stored", plain.equals(dark));
    // The CRM's own part of the page: template.html, the styles (css/) and the scripts of this folder, written as the build
    // writes them (ui/strip_comments.py). The kit (ui/), the brand marks and the Christmas pictures are not counted: every
    // tool carries them, and a change to them never moves this check. Nothing breaks above the limit; it is there so that
    // the page does not grow unnoticed. Set on 24 Dec 2026 at the end of the new look (slice 6.5b), when the old styles, the unused code and the words
    // written twice had gone: 407 040 bytes then (424 748 before the new look), and about 15 000 more for repairs. These were
    // used up on 25 Dec 2026: 416 680 bytes before the saves that arrive late (slice 6.7, second round), 425 509 with them. 428 000 until the reservations (26 Dec 2026). 442 000 since.
    const own = Number(execFileSync("python3", ["-c", "import pathlib, sys\nsys.path.insert(0, sys.argv[1])\nfrom strip_comments import strip_page\nsrc = pathlib.Path(sys.argv[2])\nread = lambda f: f.read_text(encoding='utf-8')\npage = read(src / 'template.html').replace('/*__TOOL_CSS__*/', '\\n'.join(read(f).removesuffix('\\n') for f in sorted((src / 'css').glob('*.css')))).replace('__SCRIPT__', '\\n'.join(read(f) for f in sorted(src.glob('*.js'))))\nprint(len(strip_page(page).encode('utf-8')))",
      path.join(__dirname, "..", "..", "..", "ui"), path.join(__dirname, "..")], { encoding: "utf8" }));
    check("size: the CRM's own part of the page stays under its limit", own > 300000 && own < 442000, { own, page: Buffer.byteLength(BUILT, "utf8") });
  });
  await run("phone 10: the details are edited on a phone too", async () => {
    // the details are edited on a phone too
    const { ctx, page, calls, errors } = await setup(browser, { width: 390, height: 844 }, { touch: true });
    await page.waitForSelector("#list-host .mrow, #list-host tbody tr, #list-host [data-id]");
    await page.click("#list-host [data-id]");
    await page.waitForSelector("#drawer[aria-busy='false']");
    await cardTab(page, "cleanup");
    const btn = await page.$('#drawer table.compare button[data-field="name"]');
    const box = btn ? await btn.boundingBox() : null;
    check("phone: every detail has its Edit button in view, a 44 px target", !!box && box.width > 0 && box.height >= 44
      && (await page.$$eval("#drawer table.compare button[data-field]", (bs) => bs.filter((b) => b.getBoundingClientRect().width > 0).length)) === 4, JSON.stringify(box));
    check("phone details: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("phone 11: the seasonal mark", async () => {
    // the seasonal mark
    let { ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { season: "christmas" });
    await settled(page);
    const mark = () => page.evaluate(() => { const m = document.querySelector(".kit-tabs .season-mark"); if (!m) return null; const a = m.getBoundingClientRect();
      const hit = (n) => { const b = n.getBoundingClientRect(); return !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom); };
      return { kinds: [...m.querySelectorAll("img")].map((i) => i.dataset.k + ":" + Math.round(i.getBoundingClientRect().width) + ":" + i.getAttribute("alt")).join(","),
        hidden: m.getAttribute("aria-hidden"), pe: getComputedStyle(m).pointerEvents, count: document.querySelectorAll(".season-mark").length,
        clear: [...document.querySelectorAll(".kit-top .kit-tab, .kit-head, main button, main input, main select, main table, .stat")].every((n) => !hit(n)) }; });
    let m = await mark();
    check("season: one snowflake pair at the end of the tab row, decorative only", !!m && m.kinds === "flake:20:,mini:14:" && m.hidden === "true" && m.pe === "none" && m.count === 1, JSON.stringify(m));
    check("season: clear of the tabs, the header, the figures and the controls", !!m && m.clear, JSON.stringify(m));
    for (const v of ["cockpit", "insights"]) { await page.click('.kit-tab[data-view="' + v + '"]'); await page.waitForTimeout(400); m = await mark();
      check("season " + v + ": the same mark in the same place", !!m && m.count === 1 && m.clear, JSON.stringify(m)); }
    await page.click('.kit-tab[data-view="clients"]'); await settled(page);
    await page.click("#list-host tbody tr"); await page.waitForSelector("#drawer[aria-busy='false']");
    check("season: the client card carries none", !(await page.$("#drawer .season-mark")));
    check("season: no console errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { season: "", now: "2026-11-10T09:00:00" }));
    check("season: nothing before 20 November", !(await page.$(".season-mark")));
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 1280, height: 800 }, { season: "", now: "2026-11-24T09:00:00" }));
    check("season: on by itself from 20 November", (await page.$$(".season-mark")).length === 1);
    await ctx.close();
    ({ ctx, page, errors } = await setup(browser, { width: 390, height: 844 }, { season: "christmas", touch: true }));
    check("season phone: none where space is tight", !(await page.$(".season-mark")) && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });

  await run("phone 12: who may choose whose cockpit", async () => {
    // who may choose whose cockpit: a rep sees her own, a manager who is also a rep starts on her own and may switch,
    // a login with neither has none
    let { ctx, page, calls, errors } = await setup(browser, { width: 1180, height: 820 }, { pass: "manager", view: "cockpit" });
    await page.waitForSelector("#ck-dates");
    check("cockpit manager: opens on her own clients, with the rep picker set to her", (await page.textContent("#ck-title")).trim() === "Zz Rep A. · my clients"
      && (await page.$eval("#ck-rep", (s) => s.value)) === "Zz Rep A." && (await page.$$eval(".kit-top .kit-tab", (ts) => ts[1].textContent.trim())) === "My clients");
    await page.selectOption("#ck-rep", "Zz Rep B.");
    await page.waitForFunction(() => { const t = document.querySelector("#ck-title"); return !!t && /Zz Rep B\. · clients/.test(t.textContent); });
    const place = async () => { const tab = await page.$eval('.kit-tab[data-view="cockpit"]', (n) => n.textContent.trim()); await openMenu(page);
      const inMenu = await page.$eval('#kit-menu a[href="./?view=cockpit"]', (n) => n.textContent.trim()); await closeMenu(page); return tab + "|" + inMenu; };
    check("cockpit manager: with a colleague's clients on screen the tab and the menu say Cockpit", (await place()) === "Cockpit|Cockpit", await place());
    await page.click('.kit-tab[data-view="clients"]'); await settled(page);
    check("cockpit manager: and still do from the list, where the tab leads back to the colleague's", (await place()) === "Cockpit|Cockpit", await place());
    await page.evaluate(() => refreshBehind()); await settled(page);        // after a save, or the line coming back: the colleague's is let go
    check("cockpit manager: once a save has let the colleague's go, both say My clients, which is what opens", (await place()) === "My clients|My clients", await place());
    await page.click('.kit-tab[data-view="cockpit"]'); await page.waitForSelector("#ck-rep");
    await page.selectOption("#ck-rep", "Zz Rep B.");
    await page.waitForFunction(() => { const t = document.querySelector("#ck-title"); return !!t && /Zz Rep B\. · clients/.test(t.textContent); });
    await page.selectOption("#ck-rep", "Zz Rep A.");
    await page.waitForFunction(() => { const t = document.querySelector("#ck-title"); return !!t && /Zz Rep A\. · my clients/.test(t.textContent); });
    check("cockpit manager: back on her own it is My clients again", (await place()) === "My clients|My clients", await place());
    await page.selectOption("#ck-rep", "Zz Rep B.");
    await page.waitForFunction(() => { const t = document.querySelector("#ck-title"); return !!t && /Zz Rep B\. · clients/.test(t.textContent); });
    check("cockpit manager: can look at a colleague's", calls.some((c) => c.action === "cockpit" && c.rep === "Zz Rep B.") && !!(await page.$("#ck-rep")) && errors.length === 0, errors.join(" | "));
    await ctx.close();
    ({ ctx, page, calls, errors } = await setup(browser, { width: 1180, height: 820 }, { pass: "rep", view: "cockpit" }));
    await page.waitForSelector("#ck-dates");
    check("cockpit rep: her own only, no picker", !(await page.$("#ck-rep")) && (await page.textContent("#ck-title")).trim() === "Zz Rep A. · my clients");
    await ctx.close();
    ({ ctx, page, calls, errors } = await setup(browser, { width: 1180, height: 820 }, { pass: "viewer", view: "cockpit" }));
    await page.waitForSelector("#ck-none");
    check("cockpit viewer: no cockpit and no picker, said plainly", !(await page.$("#ck-rep")) && !(await page.$("#ck-dates"))
      && /for sales reps and their managers/.test(await page.textContent("#ck-none")) && errors.length === 0, errors.join(" | "));
    await ctx.close();
  });
};
